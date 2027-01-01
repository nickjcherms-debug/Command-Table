-- CommandTable platform: open sign-up, admin controls, friends, presence and
-- match history.
--
-- Run after schema.sql, in the Supabase SQL editor or via the CLI. Idempotent.
-- Then seed the owner once (not committed, so no email lives in the repo):
--
--   insert into public.invites (email, role, expires_at, accepted_at)
--   values ('<owner email>', 'owner', null, now()) on conflict (email) do nothing;
--   insert into public.members (user_id, email, display_name, role)
--   select id, lower(email), split_part(email, '@', 1), 'owner'
--   from auth.users where lower(email) = '<owner email>'
--   on conflict (user_id) do update set role = 'owner', status = 'active';
--
-- Access model: anyone can sign in; a new account becomes an active player
-- (or the role an open invite gives it). Every table is RLS-scoped to ACTIVE
-- members; a disabled member keeps their account but reads and writes nothing.
-- Emails are visible only to admins: other members see names through
-- member_directory(). Admin actions go through security-definer functions that
-- check the caller's role.

-- ---------------------------------------------------------------- members --

create table if not exists public.members (
  user_id      uuid        primary key references auth.users (id) on delete cascade,
  email        text        not null unique check (email = lower(email)),
  display_name text        not null check (char_length(display_name) between 1 and 40),
  role         text        not null default 'player' check (role in ('owner', 'admin', 'player')),
  status       text        not null default 'active' check (status in ('active', 'disabled')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);
alter table public.members enable row level security;

-- Profile: how a member shows on their own player bar. The avatar is card art
-- (by card name: a curated pick or any card) or an image the member uploaded
-- to the avatars bucket, at a path under their own user id. Written only
-- through set_profile(), which validates the combination.
alter table public.members add column if not exists avatar_kind text
  check (avatar_kind in ('card', 'upload'));
alter table public.members add column if not exists avatar_card_name text
  check (char_length(avatar_card_name) between 1 and 200);
alter table public.members add column if not exists avatar_path text
  check (char_length(avatar_path) between 1 and 200);
alter table public.members add column if not exists seat_color text
  check (seat_color ~ '^#[0-9a-f]{6}$');
alter table public.members add column if not exists region text
  check (char_length(region) between 1 and 60);

-- "About me" and who else may open the member's card. Private until the member
-- chooses otherwise. Written only through set_profile_details().
alter table public.members add column if not exists bio text
  check (char_length(bio) between 1 and 200);
alter table public.members add column if not exists favorite_game text
  check (favorite_game in ('mtg', 'lorcana', 'onepiece', 'digimon', 'fab', 'swu', 'gundam'));
alter table public.members add column if not exists favorite_card text
  check (char_length(favorite_card) between 1 and 200);
alter table public.members add column if not exists profile_visibility text not null default 'private'
  check (profile_visibility in ('private', 'friends', 'members'));

create table if not exists public.invites (
  email       text        primary key check (email = lower(email)),
  role        text        not null default 'player' check (role in ('owner', 'admin', 'player')),
  invited_by  uuid        references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz,  -- null = never expires (the owner's seed row)
  accepted_at timestamptz
);
alter table public.invites enable row level security;

-- security definer: RLS policies call these, and they must read members
-- without recursing into members' own policy.
create or replace function public.is_active_member()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.status = 'active'
  );
$$;

create or replace function public.member_role()
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.members m
  where m.user_id = auth.uid() and m.status = 'active';
$$;

-- Sign-up is open, so the full rows (emails) are for admins only.
drop policy if exists members_read on public.members;
create policy members_read on public.members
  for select to authenticated using (public.member_role() in ('owner', 'admin'));

-- Names and status of active members, for the friends list.
create or replace function public.member_directory()
returns table (user_id uuid, display_name text, status text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.display_name, m.status from public.members m
  where public.is_active_member() and m.status = 'active'
  order by m.display_name;
$$;
-- Grants for member_directory are set with the other functions at the end.

-- A disabled member still reads their own row, so the app can say why.
drop policy if exists members_read_self on public.members;
create policy members_read_self on public.members
  for select to authenticated using (user_id = auth.uid());

drop policy if exists invites_admin_read on public.invites;
create policy invites_admin_read on public.invites
  for select to authenticated using (public.member_role() in ('owner', 'admin'));

grant select on public.members, public.invites to authenticated;

-- ------------------------------------------------------------ sign-up gate --

-- Sign-up used to require an invite; it is open now. Dropped so this file
-- also migrates a database that still has the gate.
drop trigger if exists enforce_invite on auth.users;
drop function if exists public.enforce_invite();

create or replace function public.accept_invite()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
begin
  update public.invites set accepted_at = now()
  where email = lower(new.email)
  returning role into v_role;

  insert into public.members (user_id, email, display_name, role)
  values (
    new.id,
    lower(new.email),
    left(coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      split_part(new.email, '@', 1)
    ), 40),
    coalesce(v_role, 'player')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists accept_invite on auth.users;
create trigger accept_invite
  after insert on auth.users
  for each row execute function public.accept_invite();

-- ----------------------------------------------------------- admin actions --

create or replace function public.admin_invite(p_email text, p_role text default 'player')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_caller text := public.member_role();
  v_email  text := lower(trim(p_email));
begin
  if v_caller is null or v_caller not in ('owner', 'admin') then
    raise exception 'forbidden';
  end if;
  if p_role not in ('admin', 'player') or (p_role = 'admin' and v_caller <> 'owner') then
    raise exception 'forbidden_role';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email';
  end if;
  if exists (select 1 from public.members m where m.email = v_email) then
    raise exception 'already_member';
  end if;
  insert into public.invites (email, role, invited_by, expires_at, accepted_at)
  values (v_email, p_role, auth.uid(), now() + interval '7 days', null)
  on conflict (email) do update
    set role = excluded.role, invited_by = excluded.invited_by,
        expires_at = excluded.expires_at, accepted_at = null, created_at = now();
end;
$$;

create or replace function public.admin_cancel_invite(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.member_role(), '') not in ('owner', 'admin') then
    raise exception 'forbidden';
  end if;
  delete from public.invites where email = lower(trim(p_email)) and accepted_at is null;
end;
$$;

-- Owner may act on anyone but themself; an admin only on players.
create or replace function public.can_manage(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user <> auth.uid() and exists (
    select 1 from public.members target
    where target.user_id = p_user
      and target.role <> 'owner'
      and (public.member_role() = 'owner'
           or (public.member_role() = 'admin' and target.role = 'player'))
  );
$$;

create or replace function public.admin_set_status(p_user uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('active', 'disabled') then raise exception 'invalid_status'; end if;
  if not public.can_manage(p_user) then raise exception 'forbidden'; end if;
  update public.members set status = p_status where user_id = p_user;
  if p_status = 'disabled' then
    -- End their sessions now: refresh tokens die, and RLS already denies the
    -- access token they hold until it expires.
    delete from auth.sessions where user_id = p_user;
  end if;
end;
$$;

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.member_role() is distinct from 'owner' then raise exception 'forbidden'; end if;
  if p_role not in ('admin', 'player') then raise exception 'invalid_role'; end if;
  if not public.can_manage(p_user) then raise exception 'forbidden'; end if;
  update public.members set role = p_role where user_id = p_user;
end;
$$;

-- Revoke = the account and everything it owns are deleted (cascades).
create or replace function public.admin_revoke(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage(p_user) then raise exception 'forbidden'; end if;
  delete from public.invites
  where email = (select m.email from public.members m where m.user_id = p_user);
  delete from auth.users where id = p_user;
end;
$$;

create or replace function public.set_display_name(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception 'forbidden'; end if;
  update public.members set display_name = left(trim(p_name), 40)
  where user_id = auth.uid() and char_length(trim(p_name)) > 0;
end;
$$;

-- The caller's own profile, replaced as a whole. A null avatar kind means
-- "no avatar of my own" (the game assigns one); a null colour or region clears it.
create or replace function public.set_profile(
  p_display_name text,
  p_avatar_kind text,
  p_avatar_card_name text,
  p_avatar_path text,
  p_seat_color text,
  p_region text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_card  text := nullif(trim(coalesce(p_avatar_card_name, '')), '');
  v_path  text := nullif(trim(coalesce(p_avatar_path, '')), '');
  v_color text := nullif(lower(trim(coalesce(p_seat_color, ''))), '');
begin
  if not public.is_active_member() then raise exception 'forbidden'; end if;
  if char_length(trim(coalesce(p_display_name, ''))) = 0 then raise exception 'invalid_name'; end if;
  if p_avatar_kind is not null and p_avatar_kind not in ('card', 'upload') then
    raise exception 'invalid_avatar';
  end if;
  if p_avatar_kind = 'card' and (v_card is null or char_length(v_card) > 200) then
    raise exception 'invalid_avatar';
  end if;
  -- An uploaded avatar must be one of the caller's own files.
  if p_avatar_kind = 'upload' and (
    v_path is null or char_length(v_path) > 200 or split_part(v_path, '/', 1) <> auth.uid()::text
  ) then
    raise exception 'invalid_avatar';
  end if;
  if v_color is not null and v_color !~ '^#[0-9a-f]{6}$' then raise exception 'invalid_color'; end if;
  update public.members set
    display_name     = left(trim(p_display_name), 40),
    avatar_kind      = p_avatar_kind,
    avatar_card_name = case when p_avatar_kind = 'card' then v_card end,
    avatar_path      = case when p_avatar_kind = 'upload' then v_path end,
    seat_color       = v_color,
    region           = nullif(left(trim(coalesce(p_region, '')), 60), '')
  where user_id = auth.uid();
end;
$$;

-- The caller's own "about me", replaced as a whole.
create or replace function public.set_profile_details(
  p_bio text, p_favorite_game text, p_favorite_card text, p_visibility text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception 'forbidden'; end if;
  if p_visibility is null or p_visibility not in ('private', 'friends', 'members') then
    raise exception 'invalid_visibility';
  end if;
  -- An unknown game fails the column's own check.
  update public.members set
    bio                = nullif(left(trim(coalesce(p_bio, '')), 200), ''),
    favorite_game      = p_favorite_game,
    favorite_card      = nullif(left(trim(coalesce(p_favorite_card, '')), 200), ''),
    profile_visibility = p_visibility
  where user_id = auth.uid();
end;
$$;

create or replace function public.touch_last_seen()
returns void language sql security definer set search_path = '' as $$
  update public.members set last_seen_at = now()
  where user_id = auth.uid() and status = 'active';
$$;

-- ---------------------------------------------------------------- friends --

create table if not exists public.friendships (
  user_a       uuid        not null references public.members (user_id) on delete cascade,
  user_b       uuid        not null references public.members (user_id) on delete cascade,
  requested_by uuid        not null,
  status       text        not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
alter table public.friendships enable row level security;

drop policy if exists friendships_read on public.friendships;
create policy friendships_read on public.friendships
  for select to authenticated
  using (public.is_active_member() and auth.uid() in (user_a, user_b));
grant select on public.friendships to authenticated;

create or replace function public.friend_request(p_other uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if not public.is_active_member() or p_other = v_me
     or not exists (select 1 from public.members m where m.user_id = p_other and m.status = 'active') then
    raise exception 'forbidden';
  end if;
  insert into public.friendships (user_a, user_b, requested_by)
  values (least(v_me, p_other), greatest(v_me, p_other), v_me)
  on conflict (user_a, user_b) do update
    -- Both asked each other: that is acceptance.
    set status = 'accepted'
    where public.friendships.requested_by <> v_me;
end;
$$;

create or replace function public.friend_accept(p_other uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception 'forbidden'; end if;
  update public.friendships set status = 'accepted'
  where user_a = least(auth.uid(), p_other) and user_b = greatest(auth.uid(), p_other)
    and requested_by = p_other;
end;
$$;

-- Decline, cancel or unfriend.
create or replace function public.friend_remove(p_other uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception 'forbidden'; end if;
  delete from public.friendships
  where user_a = least(auth.uid(), p_other) and user_b = greatest(auth.uid(), p_other);
end;
$$;

-- One member's card, for someone that member lets see it: no row otherwise.
-- Never returns an email, a role or any match.
create or replace function public.member_card(p_user uuid)
returns table (
  display_name text, avatar_kind text, avatar_card_name text, avatar_path text,
  region text, bio text, favorite_game text, favorite_card text, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select m.display_name, m.avatar_kind, m.avatar_card_name, m.avatar_path,
         m.region, m.bio, m.favorite_game, m.favorite_card, m.created_at
  from public.members m
  where public.is_active_member() and m.user_id = p_user and m.status = 'active'
    and (
      m.user_id = auth.uid()
      or m.profile_visibility = 'members'
      or (m.profile_visibility = 'friends' and exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and ((f.user_a = auth.uid() and f.user_b = p_user)
            or (f.user_b = auth.uid() and f.user_a = p_user))
      ))
    );
$$;

-- ---------------------------------------------------------- match history --

-- Each player's own record of a finished match. Kept 90 days.
create table if not exists public.match_history (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references public.members (user_id) on delete cascade,
  room_code  text        not null,
  game       text        not null check (game in ('mtg', 'lorcana', 'onepiece', 'digimon', 'fab', 'swu', 'gundam')),
  format     text        not null check (char_length(format) <= 40),
  opponents  text[]      not null default '{}',
  outcome    text        not null check (outcome in ('won', 'lost', 'draw', 'left')),
  started_at timestamptz,
  ended_at   timestamptz not null default now(),
  unique (user_id, room_code)
);
alter table public.match_history enable row level security;

drop policy if exists match_history_own on public.match_history;
create policy match_history_own on public.match_history
  for select to authenticated
  using (public.is_active_member() and user_id = auth.uid());
grant select on public.match_history to authenticated;

create or replace function public.record_match(
  p_room text, p_game text, p_format text, p_opponents text[],
  p_outcome text, p_started_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception 'forbidden'; end if;
  insert into public.match_history (user_id, room_code, game, format, opponents, outcome, started_at)
  values (auth.uid(), left(p_room, 64), p_game, p_format,
          coalesce(p_opponents[1:8], '{}'), p_outcome, p_started_at)
  on conflict (user_id, room_code) do nothing;
  -- shortcut: retention is trimmed on write, per player; switch to pg_cron if
  -- someone stops playing but their old rows must still expire on time.
  delete from public.match_history
  where user_id = auth.uid() and ended_at < now() - interval '90 days';
end;
$$;

-- ---------------------------------------------------------------- presence --

-- Presence rides a PRIVATE Realtime channel; only active members may join it.
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists members_presence_read on realtime.messages';
    execute $p$create policy members_presence_read on realtime.messages
      for select to authenticated
      using (public.is_active_member() and realtime.topic() = 'presence:members')$p$;
    execute 'drop policy if exists members_presence_write on realtime.messages';
    execute $p$create policy members_presence_write on realtime.messages
      for insert to authenticated
      with check (public.is_active_member() and realtime.topic() = 'presence:members')$p$;
  end if;
end $$;

-- ----------------------------------------------------------------- avatars --

-- Uploaded avatars: public-read images (the bar loads them by URL), at most
-- 512 KB, PNG/JPEG/WebP. A member writes only inside a folder named for
-- their own user id. Skipped where there is no Storage schema (plain Postgres
-- in CI).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists avatars_own_read on storage.objects';
    execute $p$create policy avatars_own_read on storage.objects
      for select to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute 'drop policy if exists avatars_own_insert on storage.objects';
    execute $p$create policy avatars_own_insert on storage.objects
      for insert to authenticated
      with check (bucket_id = 'avatars' and public.is_active_member()
        and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute 'drop policy if exists avatars_own_update on storage.objects';
    execute $p$create policy avatars_own_update on storage.objects
      for update to authenticated
      using (bucket_id = 'avatars' and public.is_active_member()
        and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute 'drop policy if exists avatars_own_delete on storage.objects';
    execute $p$create policy avatars_own_delete on storage.objects
      for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  end if;
end $$;

-- --------------------------------------------------- existing sync tables --

-- Cloud backups also require an active membership.
drop policy if exists own_backup on public.user_backups;
create policy own_backup on public.user_backups
  for all
  using (auth.uid() = user_id and public.is_active_member())
  with check (auth.uid() = user_id and public.is_active_member());

drop policy if exists own_revision on public.user_backup_revisions;
create policy own_revision on public.user_backup_revisions
  for all
  using (auth.uid() = user_id and public.is_active_member())
  with check (auth.uid() = user_id and public.is_active_member());

-- ------------------------------------------------------------------ grants --

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.is_active_member()', 'public.member_role()', 'public.can_manage(uuid)',
    'public.admin_invite(text, text)', 'public.admin_cancel_invite(text)',
    'public.admin_set_status(uuid, text)', 'public.admin_set_role(uuid, text)',
    'public.admin_revoke(uuid)', 'public.set_display_name(text)', 'public.touch_last_seen()',
    'public.set_profile(text, text, text, text, text, text)',
    'public.set_profile_details(text, text, text, text)', 'public.member_card(uuid)',
    'public.friend_request(uuid)', 'public.friend_accept(uuid)', 'public.friend_remove(uuid)',
    'public.record_match(text, text, text, text[], text, timestamptz)', 'public.member_directory()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- Trigger functions are never called directly.
  revoke execute on function public.accept_invite() from public, anon, authenticated;
end $$;
