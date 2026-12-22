-- Card reports: members flag a card that plays wrong; a nightly job checks
-- each report and the fixer patches the engine (scripts/card-reports/).
-- Apply after platform.sql (needs is_active_member / member_role).
--
-- Who touches what:
--   * members file reports through report_card() and read their own rows;
--     the owner and admins read every row.
--   * the nightly job (GitHub Actions) has no Supabase account. It calls the
--     report_worker_* functions with the key in private.report_worker, which
--     only the database owner can read (SQL editor:
--     `select key from private.report_worker;`). Store the same value as the
--     REPORT_WORKER_KEY secret in GitHub and in the commandtable-reports Worker.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.report_worker (
  id boolean primary key default true check (id),
  key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.report_worker default values on conflict do nothing;

create table if not exists public.card_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
  game text not null default 'mtg'
    check (game in ('mtg', 'lorcana', 'onepiece', 'digimon', 'fab', 'swu', 'gundam')),
  card_name text not null check (char_length(card_name) between 1 and 200),
  oracle_id text not null default '' check (char_length(oracle_id) <= 64),
  face_name text not null default '' check (char_length(face_name) <= 200),
  source text not null check (source in ('game', 'viewer', 'deck_builder')),
  zone text not null default '' check (char_length(zone) <= 32),
  turn integer,
  game_mode text not null default '' check (char_length(game_mode) <= 64),
  supported integer,
  total integer,
  note text not null default '' check (char_length(note) <= 500),
  log text not null default '' check (char_length(log) <= 8000),
  -- received → checking → confirmed → fixing → fixed
  --                     ↘ not_a_bug          ↘ needs_owner (the fixer gave up)
  status text not null default 'received'
    check (status in ('received', 'checking', 'confirmed', 'not_a_bug', 'fixing', 'fixed', 'needs_owner')),
  verdict text not null default '' check (char_length(verdict) <= 2000),
  issue_number integer,
  pr_number integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- The card's own text, sent by games whose card data lives in their engine
-- (all but Magic, whose text the nightly job reads from Scryfall). Untrusted.
alter table public.card_reports add column if not exists card_text text not null default ''
  check (char_length(card_text) <= 4000);
create index if not exists card_reports_status on public.card_reports (status);
create index if not exists card_reports_reporter on public.card_reports (reporter, created_at desc);

alter table public.card_reports enable row level security;
drop policy if exists card_reports_read on public.card_reports;
create policy card_reports_read on public.card_reports
  for select to authenticated
  using ((reporter = auth.uid() and public.is_active_member()) or public.member_role() in ('owner', 'admin'));
grant select on public.card_reports to authenticated;

-- A member files a report. 20 a day each keeps the free tiers (and the
-- nightly fixer) from being flooded. A second report of the same card that
-- has not been checked yet updates the first instead of piling up.
drop function if exists public.report_card(text, text, text, text, text, text, integer, text, integer, integer, text, text);
create or replace function public.report_card(
  p_game text, p_card_name text, p_oracle_id text, p_face_name text, p_source text,
  p_zone text, p_turn integer, p_game_mode text, p_supported integer, p_total integer,
  p_note text, p_log text, p_card_text text default ''
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
begin
  if not public.is_active_member() then raise exception 'not an active member'; end if;
  select id into v_id from public.card_reports
  where reporter = auth.uid() and status = 'received'
    and game = p_game and coalesce(nullif(oracle_id, ''), card_name) = coalesce(nullif(p_oracle_id, ''), p_card_name);
  if v_id is not null then
    update public.card_reports
    set note = coalesce(nullif(p_note, ''), note), log = coalesce(nullif(p_log, ''), log),
        card_text = coalesce(nullif(left(p_card_text, 4000), ''), card_text), updated_at = now()
    where id = v_id;
    return v_id;
  end if;
  if (select count(*) from public.card_reports
      where reporter = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'report limit reached';
  end if;
  insert into public.card_reports
    (game, card_name, oracle_id, face_name, source, zone, turn, game_mode, supported, total, note, log, card_text)
  values
    (p_game, p_card_name, coalesce(p_oracle_id, ''), coalesce(p_face_name, ''), p_source,
     coalesce(p_zone, ''), p_turn, coalesce(p_game_mode, ''), p_supported, p_total,
     coalesce(p_note, ''), coalesce(p_log, ''), coalesce(left(p_card_text, 4000), ''))
  returning id into v_id;
  return v_id;
end $$;

create or replace function private.check_worker_key(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or p_key <> (select key from private.report_worker) then
    raise exception 'forbidden';
  end if;
end $$;

-- Hands the nightly job every report not checked yet. Reports left in
-- 'checking' by a run that died are handed out again. No reporter ids.
drop function if exists public.report_worker_claim(text);
create or replace function public.report_worker_claim(p_key text)
returns table (
  id bigint, game text, card_name text, oracle_id text, face_name text, source text,
  zone text, turn integer, game_mode text, supported integer, total integer, note text, log text,
  card_text text
) language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_worker_key(p_key);
  return query
  update public.card_reports r set status = 'checking', updated_at = now()
  where r.status in ('received', 'checking')
  returning r.id, r.game, r.card_name, r.oracle_id, r.face_name, r.source,
            r.zone, r.turn, r.game_mode, r.supported, r.total, r.note, r.log, r.card_text;
end $$;

-- Reports whose GitHub issue may have moved on (status sync).
create or replace function public.report_worker_open(p_key text)
returns table (id bigint, status text, issue_number integer)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_worker_key(p_key);
  return query
  select r.id, r.status, r.issue_number from public.card_reports r
  where r.issue_number is not null and r.status in ('confirmed', 'fixing', 'needs_owner');
end $$;

create or replace function public.report_worker_update(
  p_key text, p_ids bigint[], p_status text, p_verdict text, p_issue integer, p_pr integer
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_worker_key(p_key);
  update public.card_reports
  set status = p_status,
      verdict = coalesce(left(p_verdict, 2000), verdict),
      issue_number = coalesce(p_issue, issue_number),
      pr_number = coalesce(p_pr, pr_number),
      updated_at = now()
  where id = any(p_ids);
end $$;

revoke execute on function private.check_worker_key(text) from public, anon, authenticated;
revoke execute on function public.report_card(text, text, text, text, text, text, integer, text, integer, integer, text, text, text) from public, anon;
grant execute on function public.report_card(text, text, text, text, text, text, integer, text, integer, integer, text, text, text) to authenticated;
-- The nightly job calls these with the publishable (anon) key; the worker key is the gate.
revoke execute on function public.report_worker_claim(text) from public;
revoke execute on function public.report_worker_open(text) from public;
revoke execute on function public.report_worker_update(text, bigint[], text, text, integer, integer) from public;
grant execute on function public.report_worker_claim(text) to anon;
grant execute on function public.report_worker_open(text) to anon;
grant execute on function public.report_worker_update(text, bigint[], text, text, integer, integer) to anon;
