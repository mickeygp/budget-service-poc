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
  if not exists (
    select 1 from people p
    join departments d on d.id = p.department_id
    join budget_owners o on o.budget_id = p_budget and (o.person_id = p.id or o.department_id = d.id or o.company_id = d.company_id)
    where p.name = p_requester
  ) then
    perform fail('NOT_FOUND', 'This person has no such budget');
  end if;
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
create function approve_over_budget(p_actor text, p_reservation text, p_note text, p_expected numeric default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  r reservations := core_lock_reservation(p_reservation, 'OPEN');
begin
  if r.status <> 'PENDING_APPROVAL' then
    perform fail('WRONG_STATUS', r.id || ' is already ' || r.status);
  end if;
  -- The provider can change the amount while the approver is looking at it.
  if r.over <> p_expected then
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

/* ---------- privileges ---------- */

revoke all on function add_entry(text, int, text, numeric, text, text, text) from public, anon, authenticated, service_role;
revoke all on function reserve_budget(text, text, text, int, numeric, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function settle_reservation(text, text, numeric, text, text) from public, anon, authenticated, service_role;
revoke all on function release_reservation(text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function update_reservation(text, text, numeric, text, text) from public, anon, authenticated, service_role;
revoke all on function approve_over_budget(text, text, text, numeric) from public, anon, authenticated, service_role;
grant execute on function update_reservation(text, text, numeric, text, text) to service_role;
grant execute on function approve_over_budget(text, text, text, numeric) to service_role;
grant execute on function reserve_budget(text, text, text, int, numeric, text, text, text, text) to service_role;
grant execute on function settle_reservation(text, text, numeric, text, text) to service_role;
grant execute on function release_reservation(text, text, text, text) to service_role;
