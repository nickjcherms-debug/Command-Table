-- Behaviour tests for platform.sql. Run by scripts/test-supabase.sh; any
-- failed assert aborts with a non-zero exit.
\set ON_ERROR_STOP 1

-- Fixed ids: owner (…1), friend (…2).
insert into public.invites (email, role, expires_at, accepted_at) values ('owner@x.com', 'owner', null, now());
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000001', 'owner@x.com');

create function pg_temp.fails(sql text) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return true;
end $$;

do $$ begin
  assert (select role from public.members where email = 'owner@x.com') = 'owner', 'owner member row from invite';
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000009', 'stranger@x.com');
  assert (select role || '/' || status from public.members where email = 'stranger@x.com') = 'player/active', 'open sign-up makes an active player';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.admin_invite('Friend@X.com');
reset request.jwt.claim.sub;
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000002', 'friend@x.com', '{"full_name":"Friend Person"}');

do $$ begin
  assert (select role || '/' || display_name from public.members where email = 'friend@x.com') = 'player/Friend Person', 'invite becomes a player';
  assert (select accepted_at is not null from public.invites where email = 'friend@x.com'), 'invite marked accepted';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$ begin
  assert pg_temp.fails($q$select public.admin_invite('other@x.com')$q$), 'players cannot invite';
  assert pg_temp.fails($q$select public.admin_set_status('00000000-0000-0000-0000-000000000001', 'disabled')$q$), 'players cannot manage';
end $$;
select public.friend_request('00000000-0000-0000-0000-000000000001');
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.friend_accept('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select status from public.friendships) = 'accepted', 'friend request accepted';
end $$;

insert into auth.sessions (user_id) values ('00000000-0000-0000-0000-000000000002');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select public.record_match('room1', 'mtg', 'commander', array['Owner'], 'won', now());
do $$ begin
  assert (select count(*) from public.members) = 1, 'players read only their own member row (no emails)';
  assert (select count(*) from public.member_directory()) = 3, 'players see every active member by name';
  assert (select count(*) from public.invites) = 0, 'players cannot read invites';
  assert (select count(*) from public.match_history) = 1, 'own history recorded';
end $$;
reset role;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.admin_set_status('00000000-0000-0000-0000-000000000002', 'disabled');
do $$ begin
  assert (select count(*) from auth.sessions) = 0, 'disabling ends sessions';
end $$;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from public.members) = 1, 'disabled member sees only their own row';
  assert (select count(*) from public.match_history) = 0, 'disabled member reads nothing else';
  assert pg_temp.fails($q$select public.friend_request('00000000-0000-0000-0000-000000000001')$q$), 'disabled member cannot act';
end $$;
reset role;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert pg_temp.fails($q$select public.admin_set_status('00000000-0000-0000-0000-000000000001', 'disabled')$q$), 'owner cannot disable themself';
end $$;
select public.admin_revoke('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select count(*) from auth.users) = 2, 'revoke deletes the account (owner and stranger remain)';
  assert (select count(*) from public.friendships) + (select count(*) from public.match_history) = 0, 'revoke cascades';
  assert not exists (select 1 from public.invites where email = 'friend@x.com'), 'revoke clears the invite';
end $$;
\echo platform tests passed
