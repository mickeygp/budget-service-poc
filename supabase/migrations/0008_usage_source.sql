-- Usage comes from other systems. A reservation keeps its document type and note, and a provider can
-- change the amount it reserved. source_system is the provider, source_ref is the provider's own ID.
-- Which providers and types are allowed is checked in the app (src/sources.js), not here.

alter table reservations add column type text, add column note text;
alter table ledger_entries add column note text;

-- The actor of a RESERVE, CONSUME or RELEASE is the provider that sent it, or the person who did it by hand.
drop function add_entry(text, int, text, numeric, text, text);
create function add_entry(p_budget text, p_year int, p_type text, p_amount numeric, p_ref text, p_by text, p_note text default null) returns void
language sql set search_path = public, pg_temp as $$
  insert into ledger_entries (budget_id, year, type, amount, ref, actor, note)
  select p_budget, p_year, p_type, p_amount, p_ref, p_by, p_note where p_amount <> 0
$$;

/* ---------- reservations ---------- */

-- Only owners may use a budget.
create function core_check_owner(p_requester text, p_budget text) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if not exists (
    select 1 from people p
    join departments d on d.id = p.department_id
    join budget_owners o on o.budget_id = p_budget and (o.person_id = p.id or o.department_id = d.id or o.company_id = d.company_id)
    where p.name = p_requester
  ) then
    perform fail('NOT_FOUND', 'This person has no such budget');
  end if;
end $$;

drop function reserve_budget(text, text, text, int, numeric, text, text);
create function reserve_budget(p_actor text, p_requester text, p_budget text, p_year int, p_amount numeric, p_source_system text, p_source_ref text,
  p_type text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
  v_sys text := core_text(p_source_system, 'Enter a source system');
  v_ref text := core_text(p_source_ref, 'Enter a reference');
  v_type text := nullif(core_text(p_type, null), '');
  v_note text := nullif(core_text(p_note, null), '');
  r reservations;
  s record;
  v_held numeric;
begin
  perform core_check_own(a, p_requester);
  -- Two copies of one request wait for each other here, so the second sees the first.
  perform pg_advisory_xact_lock(hashtextextended(v_sys || chr(31) || v_ref, 0));
  select * into r from reservations where source_system = v_sys and source_ref = v_ref;
  if r.id is not null then
    -- Returning the old one in silence would tell the provider that the new amount is reserved.
    if (r.budget_id, r.year, r.amount) is distinct from (p_budget, p_year, p_amount) then
      perform fail('CONFLICT', v_sys || ' ' || v_ref || ' is already ' || r.id || ' with other details. Update that reservation instead.');
    end if;
    return jsonb_build_object('id', r.id, 'held', r.held, 'over', r.over, 'status', r.status, 'duplicate', true);
  end if;

  perform core_check_amount(p_amount);
  perform lock_year(p_year, 'OPEN');
  perform lock_budgets(array[p_budget]);
  perform core_check_owner(p_requester, p_budget);
  if (select type from budgets where id = p_budget) = 'POOL' then
    perform fail('INVALID', 'This is a pool. Split it into budgets before using it.');
  end if;
  perform core_check_live(p_budget, p_year);
  select * into s from budget_balance(p_budget, p_year);
  if s.amount = 0 then
    perform fail('INVALID', 'No amount is set for this budget in ' || p_year);
  end if;

  v_held := least(p_amount, greatest(s.available, 0));
  insert into reservations (id, budget_id, year, amount, held, over, status, source_system, source_ref, requester, type, note)
  values ('RSV-' || nextval('reservation_no'), p_budget, p_year, p_amount, v_held, p_amount - v_held,
    case when v_held < p_amount then 'PENDING_APPROVAL' else 'HELD' end, v_sys, v_ref, p_requester, v_type, v_note)
  returning * into r;
  perform add_entry(p_budget, p_year, 'RESERVE', v_held, r.id, v_sys, v_note);
  return jsonb_build_object('id', r.id, 'held', r.held, 'over', r.over, 'status', r.status, 'duplicate', false);
end $$;

drop function settle_reservation(text, text, numeric);
create function settle_reservation(p_actor text, p_reservation text, p_actual numeric,
  p_provider text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
  v_by text := coalesce(nullif(core_text(p_provider, null), ''), 'ERP Adapter');
  v_note text := nullif(core_text(p_note, null), '');
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING');
begin
  perform core_check_own(a, r.requester);
  if r.status <> 'HELD' then
    perform fail('WRONG_STATUS', r.id || ' is ' || r.status);
  end if;
  perform core_check_amount(p_actual);
  -- Open question 1 in CLAUDE.md: the POC refuses an actual above the reserved amount.
  if p_actual > r.held then
    perform fail('INVALID', 'The actual is higher than the reserved amount. The rule for this case is not decided yet.');
  end if;
  update reservations set status = 'SETTLED', actual = p_actual, note = coalesce(v_note, note) where id = r.id;
  perform add_entry(r.budget_id, r.year, 'CONSUME', p_actual, r.id, v_by, v_note);
  perform add_entry(r.budget_id, r.year, 'RELEASE', r.held - p_actual, r.id, v_by, v_note);
  return jsonb_build_object('id', r.id, 'actual', p_actual, 'released', r.held - p_actual);
end $$;

drop function release_reservation(text, text);
create function release_reservation(p_actor text, p_reservation text, p_provider text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
  -- No provider: someone released it by hand.
  v_by text := coalesce(nullif(core_text(p_provider, null), ''), a.name);
  v_note text := nullif(core_text(p_note, null), '');
  -- Not confirmed yet: the POC also releases in a CLOSED year.
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING', 'CLOSED');
begin
  perform core_check_own(a, r.requester);
  if r.status not in ('HELD', 'PENDING_APPROVAL') then
    perform fail('WRONG_STATUS', r.id || ' is ' || r.status);
  end if;
  update reservations set status = 'RELEASED', held = 0, over = 0, waiting_transfer = false, note = coalesce(v_note, note) where id = r.id;
  perform add_entry(r.budget_id, r.year, 'RELEASE', r.held, r.id, v_by, v_note);
  return jsonb_build_object('id', r.id, 'released', r.held);
end $$;

-- p_amount is the new total, so the same request sent twice changes nothing.
create function update_reservation(p_actor text, p_reservation text, p_amount numeric,
  p_provider text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
  v_by text := coalesce(nullif(core_text(p_provider, null), ''), a.name);
  v_note text := nullif(core_text(p_note, null), '');
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING');
  s record;
  v_move numeric;
  v_over numeric;
begin
  perform core_check_own(a, r.requester);
  if r.status not in ('HELD', 'PENDING_APPROVAL') then
    perform fail('WRONG_STATUS', r.id || ' is ' || r.status);
  end if;
  perform core_check_amount(p_amount);
  if p_amount > r.amount then
    perform lock_year(r.year, 'OPEN');
    perform core_check_owner(r.requester, r.budget_id);
    select * into s from budget_balance(r.budget_id, r.year);
    v_move := least(p_amount - r.amount, greatest(s.available, 0));
    v_over := r.over + (p_amount - r.amount) - v_move;
    perform add_entry(r.budget_id, r.year, 'RESERVE', v_move, r.id, v_by, v_note);
  else
    -- What waits for approval goes first. Only the rest was held.
    v_over := greatest(r.over - (r.amount - p_amount), 0);
    v_move := (r.amount - p_amount) - (r.over - v_over);
    perform add_entry(r.budget_id, r.year, 'RELEASE', v_move, r.id, v_by, v_note);
  end if;
  update reservations set amount = p_amount, held = p_amount - v_over, over = v_over,
    status = case when v_over > 0 then 'PENDING_APPROVAL' else 'HELD' end,
    waiting_transfer = waiting_transfer and v_over > 0, note = coalesce(v_note, note)
  where id = r.id;
  return jsonb_build_object('id', r.id, 'held', p_amount - v_over, 'over', v_over);
end $$;

drop function approve_over_budget(text, text, text);
create function approve_over_budget(p_actor text, p_reservation text, p_note text, p_expected numeric default null,
  p_expected_amount numeric default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  r reservations := core_lock_reservation(p_reservation, 'OPEN');
begin
  if r.status <> 'PENDING_APPROVAL' then
    perform fail('WRONG_STATUS', r.id || ' is already ' || r.status);
  end if;
  -- The provider can change the amount while the approver is looking at it.
  if r.over <> p_expected or r.amount <> p_expected_amount then
    perform fail('STALE', 'The amount changed. Check the new amount before approving.');
  end if;
  update reservations set status = 'HELD', held = amount, over = 0, waiting_transfer = false where id = r.id;
  perform add_entry(r.budget_id, r.year, 'RESERVE', r.over, r.id, a.name);
  return jsonb_build_object('id', r.id);
end $$;

/* ---------- snapshot ---------- */

create or replace function get_snapshot() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'budgets', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', b.id, 'type', nullif(b.type, 'STANDARD'), 'co', c.name, 'name', b.name, 'gl', c.name || '|' || g.source || ':' || g.code, 'last', b.last_year,
        'owners', (
          select coalesce(jsonb_agg(jsonb_build_object(
            't', case when o.person_id is not null then 'person' when o.department_id is not null then 'department' else 'company' end,
            'n', coalesce(p.name, od.code || ', ' || odc.name, oc.name)) order by o.seq), '[]')
          from budget_owners o
          left join people p on p.id = o.person_id
          left join departments od on od.id = o.department_id
          left join companies odc on odc.id = od.company_id
          left join companies oc on oc.id = o.company_id
          where o.budget_id = b.id),
        'attrs', (
          select coalesce(jsonb_agg(jsonb_build_object('k', f.key, 'v', coalesce(a.value, '')) order by f.seq), '[]')
          from attribute_definitions f
          left join budget_attributes a on a.budget_id = b.id and a.key = f.key
          where f.is_default or a.value is not null)
      )) order by b.seq), '[]')
      from budgets b
      join companies c on c.id = b.company_id
      left join gl_accounts g on g.id = b.gl_account_id),
    'ledger', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'at', ts(at), 'b', budget_id, 'y', year, 't', type, 'amt', amount, 'ref', ref, 'by', actor, 'note', note)) order by id), '[]')
      from ledger_entries),
    'resv', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'b', budget_id, 'y', year, 'amt', amount, 'held', held, 'over', over, 'act', actual, 'st', status,
        'wait', nullif(waiting_transfer, false), 'sys', source_system, 'ref', source_ref, 'by', requester, 'type', type, 'note', note,
        'fx', currency_note, 'at', dt(requested_at))) order by seq), '[]')
      from reservations),
    'transfers', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'from', from_budget_id, 'to', to_budget_id, 'y', year, 'amt', amount, 'reason', reason, 'st', status,
        'by', requested_by, 'at', dt(requested_at), 'dBy', decided_by, 'dAt', ts(decided_at), 'dNote', decision_note)) order by seq desc), '[]')
      from transfers),
    'splits', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', x.id, 'b', x.pool_id, 'y', x.year, 'at', dt(x.created_at), 'by', x.created_by, 'note', x.note, 'lines', (
          select jsonb_agg(jsonb_build_object('b', l.budget_id, 'amt', l.amount) order by l.seq)
          from budget_split_lines l where l.split_id = x.id))) order by x.seq desc), '[]')
      from budget_splits x),
    'plans', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', x.id, 'y', x.year, 'co', c.name, 'dept', d.code, 'by', x.created_by, 'st', x.status, 'at', coalesce(dt(x.submitted_at), ''),
        'dBy', x.decided_by, 'dAt', ts(x.decided_at), 'note', x.note)) || jsonb_build_object('lines', x.lines, 'vers', (
          select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'n', v.number, 'at', ts(v.submitted_at), 'by', v.submitted_by, 'st', v.status, 'reason', v.reason,
            'dBy', v.decided_by, 'dAt', ts(v.decided_at), 'note', v.note)) || jsonb_build_object('lines', v.lines) order by v.number), '[]')
          from plan_versions v where v.plan_id = x.id)) order by x.seq), '[]')
      from plans x join departments d on d.id = x.department_id join companies c on c.id = d.company_id),
    'adjs', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', x.id, 'y', x.year, 'co', c.name, 'dept', d.code, 'by', x.created_by, 'st', x.status, 'at', coalesce(dt(x.submitted_at), ''),
        'reason', x.reason, 'dBy', x.decided_by, 'dAt', ts(x.decided_at), 'dNote', x.note)) || jsonb_build_object('lines', x.lines, 'vers', (
          select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'n', v.number, 'at', ts(v.submitted_at), 'by', v.submitted_by, 'st', v.status, 'reason', v.reason,
            'dBy', v.decided_by, 'dAt', ts(v.decided_at), 'note', v.note)) || jsonb_build_object('lines', v.lines) order by v.number), '[]')
          from adjustment_versions v where v.adjustment_id = x.id)) order by x.seq), '[]')
      from adjustments x join departments d on d.id = x.department_id join companies c on c.id = d.company_id),
    'adefs', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'k', f.key, 'type', f.type, 'sys', nullif(f.is_default, false), 'ext', nullif(f.is_external, false),
        'opts', to_jsonb(f.options))) order by f.seq), '[]')
      from attribute_definitions f),
    'years', (select coalesce(jsonb_object_agg(year, status), '{}') from fiscal_years)
  )
$$;

/* ---------- sample data ---------- */

create or replace function reset_sample_data() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s jsonb := sample_data();
  x jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('reset', 0));
  perform set_config('app.resetting', 'on', true);
  -- Not truncate: someone who opens the page during a reset must see the old data, not empty tables.
  -- "where true" because Supabase refuses a delete without a condition.
  delete from adjustment_versions where true;
  delete from adjustments where true;
  delete from plan_versions where true;
  delete from plans where true;
  delete from transfers where true;
  delete from reservations where true;
  delete from ledger_entries where true;
  delete from budget_split_lines where true;
  delete from budget_splits where true;
  delete from budget_attributes where true;
  delete from budget_owners where true;
  delete from budgets where true;
  delete from attribute_definitions where true;
  delete from fiscal_years where true;
  delete from actor_scopes where true;
  delete from actors where true;
  delete from gl_accounts where true;
  delete from people where true;
  delete from departments where true;
  delete from companies where true;
  perform set_config('app.resetting', 'off', true);

  insert into companies (id, name) select v ->> 'id', v ->> 'name' from jsonb_array_elements(s -> 'companies') with ordinality t (v, i) order by i;
  insert into departments (id, company_id, code)
    select v ->> 'id', c.id, v ->> 'code' from jsonb_array_elements(s -> 'departments') with ordinality t (v, i)
    join companies c on c.name = v ->> 'company' order by i;
  insert into people (id, name, department_id)
    select v ->> 'id', v ->> 'name', d.id from jsonb_array_elements(s -> 'people') with ordinality t (v, i)
    join (departments d join companies c on c.id = d.company_id) on d.code || ', ' || c.name = v ->> 'department' order by i;
  insert into gl_accounts (id, company_id, source, code, name)
    select c.id || ':' || (v ->> 'source') || ':' || (v ->> 'code'), c.id, v ->> 'source', v ->> 'code', v ->> 'name'
    from jsonb_array_elements(s -> 'gl') v join companies c on c.name = v ->> 'company';
  insert into actors (id, role, name) select v ->> 'id', v ->> 'role', v ->> 'name' from jsonb_array_elements(s -> 'actors') v;
  insert into actor_scopes (actor_id, department_id)
    select v ->> 'id', d.id from jsonb_array_elements(s -> 'actors') v, jsonb_array_elements_text(v -> 'scopes') n
    join (departments d join companies c on c.id = d.company_id) on d.code || ', ' || c.name = n;
  insert into fiscal_years (year, status) select key::int, value from jsonb_each_text(s -> 'years');
  insert into attribute_definitions (key, type, options, is_default, is_external)
    select v ->> 'k', v ->> 'type',
      case when v ? 'ext' then '{}' else array(select jsonb_array_elements_text(v -> 'opts')) end,
      coalesce((v ->> 'sys')::boolean, false), coalesce((v ->> 'ext')::boolean, false)
    from jsonb_array_elements(s -> 'adefs') with ordinality t (v, i) order by i;

  for x in select v from jsonb_array_elements(s -> 'budgets') with ordinality t (v, i) order by i loop
    insert into budgets (id, name, company_id, gl_account_id, type)
      select x ->> 'id', x ->> 'name', c.id, g.id, coalesce(x ->> 'type', 'STANDARD') from companies c
      left join gl_accounts g on g.company_id = c.id and c.name || '|' || g.source || ':' || g.code = x ->> 'gl'
      where c.name = x ->> 'co';
    perform set_owners(x ->> 'id', x -> 'owners');
    perform set_attributes(x ->> 'id', x -> 'attrs');
  end loop;

  insert into ledger_entries (at, budget_id, year, type, amount, ref, actor, note)
    select bkk(v ->> 'at'), v ->> 'b', (v ->> 'y')::int, v ->> 't', (v ->> 'amt')::numeric, v ->> 'ref', v ->> 'by', v ->> 'note'
    from jsonb_array_elements(s -> 'ledger') with ordinality t (v, i) order by i;
  insert into reservations (id, budget_id, year, amount, held, over, actual, status, source_system, source_ref, requester, type, note, currency_note, requested_at)
    select v ->> 'id', v ->> 'b', (v ->> 'y')::int, (v ->> 'amt')::numeric, (v ->> 'held')::numeric, (v ->> 'over')::numeric,
      (v ->> 'act')::numeric, v ->> 'st', v ->> 'sys', v ->> 'ref', v ->> 'by', v ->> 'type', v ->> 'note', v ->> 'fx', bkk(v ->> 'at')
    from jsonb_array_elements(s -> 'resv') with ordinality t (v, i) order by i;
  insert into transfers (id, from_budget_id, to_budget_id, year, amount, reason, status, requested_by, requested_at, decided_by, decided_at, decision_note)
    select v ->> 'id', v ->> 'from', v ->> 'to', (v ->> 'y')::int, (v ->> 'amt')::numeric, v ->> 'reason', v ->> 'st', v ->> 'by',
      bkk(v ->> 'at'), v ->> 'dBy', bkk(v ->> 'dAt'), v ->> 'dNote'
    from jsonb_array_elements(s -> 'transfers') with ordinality t (v, i) order by i desc;

  insert into budget_splits (id, pool_id, year, note, created_by, created_at)
    select v ->> 'id', v ->> 'b', (v ->> 'y')::int, v ->> 'note', v ->> 'by', bkk(v ->> 'at')
    from jsonb_array_elements(s -> 'splits') with ordinality t (v, i) order by i desc;
  insert into budget_split_lines (budget_id, split_id, amount)
    select n ->> 'b', v ->> 'id', (n ->> 'amt')::numeric
    from jsonb_array_elements(s -> 'splits') v, jsonb_array_elements(v -> 'lines') with ordinality t (n, i) order by i;

  insert into plans (id, department_id, year, status, lines, created_by, submitted_at, decided_by, decided_at, note)
    select v ->> 'id', d.id, (v ->> 'y')::int, v ->> 'st', v -> 'lines', v ->> 'by', bkk(v ->> 'at'), v ->> 'dBy', bkk(v ->> 'dAt'), v ->> 'note'
    from jsonb_array_elements(s -> 'plans') with ordinality t (v, i)
    join (departments d join companies c on c.id = d.company_id) on d.code = v ->> 'dept' and c.name = v ->> 'co' order by i;
  insert into plan_versions (plan_id, number, submitted_at, submitted_by, lines, reason, status, decided_by, decided_at, note)
    select v ->> 'id', (n ->> 'n')::int, bkk(n ->> 'at'), n ->> 'by', n -> 'lines', n ->> 'reason', n ->> 'st', n ->> 'dBy', bkk(n ->> 'dAt'), n ->> 'note'
    from jsonb_array_elements(s -> 'plans') v, jsonb_array_elements(v -> 'vers') n;
  insert into adjustments (id, department_id, year, reason, status, lines, created_by, submitted_at, decided_by, decided_at, note)
    select v ->> 'id', d.id, (v ->> 'y')::int, v ->> 'reason', v ->> 'st', v -> 'lines', v ->> 'by', bkk(v ->> 'at'), v ->> 'dBy', bkk(v ->> 'dAt'), v ->> 'dNote'
    from jsonb_array_elements(s -> 'adjs') with ordinality t (v, i)
    join (departments d join companies c on c.id = d.company_id) on d.code = v ->> 'dept' and c.name = v ->> 'co' order by i;
  insert into adjustment_versions (adjustment_id, number, submitted_at, submitted_by, lines, reason, status, decided_by, decided_at, note)
    select v ->> 'id', (n ->> 'n')::int, bkk(n ->> 'at'), n ->> 'by', n -> 'lines', n ->> 'reason', n ->> 'st', n ->> 'dBy', bkk(n ->> 'dAt'), n ->> 'note'
    from jsonb_array_elements(s -> 'adjs') v, jsonb_array_elements(v -> 'vers') n;

  perform setval('reservation_no', (select max(substr(id, 5)::int) from reservations));
  perform setval('transfer_no', (select max(substr(id, 5)::int) from transfers));
  perform setval('split_no', (select max(substr(id, 5)::int) from budget_splits));
  perform setval('plan_no', (select max(substr(id, 5)::int) from plans));
  perform setval('adjustment_no', (select max(substr(id, 5)::int) from adjustments));
  return '{}';
end $$;

-- What the old rows called the source system was the document type.
alter function sample_data() rename to sample_data_0007;
create function sample_data() returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select s || jsonb_build_object(
    'resv', (
      select jsonb_agg(v || jsonb_build_object(
          'type', v ->> 'sys',
          'sys', case v ->> 'sys' when 'Travel Request' then 'TravelApp' else 'ProcureApp' end,
          'ref', lower(replace(v ->> 'ref', '-', '_')))
        || case when v ->> 'id' = 'RSV-2160' then '{"note": "Extra storage"}' else '{}' end::jsonb order by i)
      from jsonb_array_elements(s -> 'resv') with ordinality t (v, i)),
    'ledger', (
      select jsonb_agg(v || jsonb_build_object('by', case v ->> 'by'
            when 'Travel Request' then 'TravelApp'
            when 'Purchase Request' then 'ProcureApp'
            when 'ERP Adapter' then (
              select split_part(split_part(b ->> 'gl', '|', 2), ':', 1) from jsonb_array_elements(s -> 'budgets') b where b ->> 'id' = v ->> 'b')
            else v ->> 'by' end)
        || case when v ->> 'ref' = 'RSV-2160' then '{"note": "Extra storage"}' else '{}' end::jsonb order by i)
      from jsonb_array_elements(s -> 'ledger') with ordinality t (v, i)))
  from sample_data_0007() s
$$;

/* ---------- privileges ---------- */

revoke all on function sample_data() from public, anon, authenticated, service_role;
revoke all on function add_entry(text, int, text, numeric, text, text, text) from public, anon, authenticated, service_role;
revoke all on function reserve_budget(text, text, text, int, numeric, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function settle_reservation(text, text, numeric, text, text) from public, anon, authenticated, service_role;
revoke all on function release_reservation(text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function update_reservation(text, text, numeric, text, text) from public, anon, authenticated, service_role;
revoke all on function core_check_owner(text, text) from public, anon, authenticated, service_role;
revoke all on function approve_over_budget(text, text, text, numeric, numeric) from public, anon, authenticated, service_role;
grant execute on function update_reservation(text, text, numeric, text, text) to service_role;
grant execute on function approve_over_budget(text, text, text, numeric, numeric) to service_role;
grant execute on function reserve_budget(text, text, text, int, numeric, text, text, text, text) to service_role;
grant execute on function settle_reservation(text, text, numeric, text, text) to service_role;
grant execute on function release_reservation(text, text, text, text) to service_role;
