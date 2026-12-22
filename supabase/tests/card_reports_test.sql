-- Behaviour tests for card_reports.sql (run after platform_test.sql, which
-- leaves the owner …1 active).
\set ON_ERROR_STOP 1

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.admin_invite('reporter@x.com');
reset request.jwt.claim.sub;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000003', 'reporter@x.com');

create function pg_temp.fails_as(role_name text, sql text) returns boolean language plpgsql as $$
begin
  execute format('set local role %I', role_name);
  execute sql;
  reset role;
  return false;
exception when others then
  reset role;
  return true;
end $$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select public.report_card('mtg', 'Mana Drain', 'oid-1', '', 'game', 'Stack', 4, 'Commander', 2, 3, 'no mana next turn', 'T4: cast Mana Drain');
select public.report_card('mtg', 'Mana Drain', 'oid-1', '', 'game', 'Stack', 5, 'Commander', 2, 3, 'still broken', '');
do $$ begin
  assert (select count(*) from public.card_reports) = 1, 'an unchecked repeat updates the first report';
  assert (select note from public.card_reports) = 'still broken', 'the repeat keeps the newest note';
  assert (select log from public.card_reports) = 'T4: cast Mana Drain', 'an empty log keeps the old one';
end $$;
reset role;

do $$ begin
  assert not pg_temp.fails_as('anon', 'select 1'), 'fails_as itself works';
  assert pg_temp.fails_as('anon', $q$select public.report_card('mtg','X','','','game','',null,'',null,null,'','')$q$), 'anon cannot report';
  assert pg_temp.fails_as('anon', $q$select * from public.report_worker_claim('wrong')$q$), 'wrong worker key is refused';
  assert pg_temp.fails_as('authenticated', $q$select key from private.report_worker$q$), 'members cannot read the worker key';
end $$;

-- 20 a day.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  for i in 1..19 loop
    perform public.report_card('mtg', 'Card ' || i, '', '', 'viewer', '', null, '', null, null, '', '');
  end loop;
  assert pg_temp.fails_as('authenticated', $q$select public.report_card('mtg','Card 21','','','viewer','',null,'',null,null,'','')$q$), 'the 21st report in a day is refused';
end $$;
reset role;

-- The nightly job claims, then confirms one.
create temp table claimed as
  select * from public.report_worker_claim((select key from private.report_worker));
do $$ begin
  assert (select count(*) from claimed) = 20, 'every received report is claimed';
  assert (select count(*) from public.card_reports where status = 'checking') = 20, 'claimed reports are checking';
end $$;
select public.report_worker_update((select key from private.report_worker),
  array(select id from claimed where card_name = 'Mana Drain'), 'confirmed', 'Delayed mana missing', 51, null);
do $$ begin
  assert (select status || '/' || issue_number from public.card_reports where card_name = 'Mana Drain') = 'confirmed/51', 'confirmed with its issue';
  assert (select count(*) from public.report_worker_open((select key from private.report_worker))) = 1, 'open reports for status sync';
end $$;

-- A reporter sees only their own reports; the owner sees all.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from public.card_reports) = 20, 'owner sees every report';
end $$;
reset role;

-- Other games send the card's own text with the report; the nightly job gets it back.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.report_card('lorcana', 'Elsa - Spirit of Winter', 'ELS-1', '', 'game', '', 3, 'vs AI', null, null,
  'shift cost 7', '', 'Shift 6 DEEP FREEZE When you play this character, exert up to 2 chosen characters.');
reset role;
create temp table claimed_text as
  select * from public.report_worker_claim((select key from private.report_worker));
do $$ begin
  assert (select card_text from claimed_text where game = 'lorcana') like 'Shift 6%', 'the claim carries the card text';
  assert (select card_text from public.card_reports where card_name = 'Mana Drain') = '', 'Magic reports leave it empty';
end $$;
