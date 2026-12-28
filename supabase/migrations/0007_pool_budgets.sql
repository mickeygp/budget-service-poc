-- A pool holds money before its G/L accounts are known. Nobody can reserve from it.
-- Accounting splits it into standard budgets, and the money moves with them.

alter table budgets add column type text not null default 'STANDARD' check (type in ('STANDARD', 'POOL'));
alter table budgets alter column gl_account_id drop not null;
alter table budgets add constraint budgets_gl_by_type check ((type = 'POOL') = (gl_account_id is null));

/* ---------- budgets ---------- */

-- Dropped, not replaced: a new parameter would leave the old version behind.
drop function create_budget(text, text, text, text, jsonb, jsonb, int, numeric);
drop function core_save_details(text, text, text, text, jsonb, jsonb, boolean);

-- p_type counts only for a new budget. The type never changes afterwards.
create function core_save_details(p_budget text, p_name text, p_company text, p_gl text, p_owners jsonb, p_attrs jsonb, p_new boolean, p_type text default 'STANDARD') returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  co companies;
  gl text;
  nm text := btrim(coalesce(p_name, ''));
  v_type text := coalesce(p_type, 'STANDARD');
begin
  if not p_new then
    select type into v_type from budgets where id = p_budget;
  end if;
  if v_type not in ('STANDARD', 'POOL') then
    perform fail('INVALID', 'Unknown budget type');
  end if;
  if nm = '' or length(nm) > 200 then
    perform fail('INVALID', 'Enter a budget name');
  end if;
  select * into co from companies where name = p_company;
  if co.id is null then
    perform fail('INVALID', 'Select a company');
  end if;
  if v_type = 'POOL' then
    if coalesce(p_gl, '') <> '' then
      perform fail('INVALID', 'A pool has no G/L account');
    end if;
  else
    select id into gl from gl_accounts where company_id = co.id and co.name || '|' || source || ':' || code = p_gl;
    if gl is null then
      perform fail('INVALID', 'Select a G/L source and account');
    end if;
  end if;
  begin
    if p_new then
      insert into budgets (id, name, company_id, gl_account_id, type) values (p_budget, nm, co.id, gl, v_type);
    else
      update budgets set name = nm, company_id = co.id, gl_account_id = gl where id = p_budget;
    end if;
  exception when unique_violation then
    if sqlerrm like '%budgets_name_per_company%' then
      perform fail('NAME_TAKEN', co.name || ' already has a budget with this name');
    end if;
    raise;
  end;
  perform set_owners(p_budget, p_owners);
  perform set_attributes(p_budget, p_attrs);
end $$;

create function create_budget(p_actor text, p_name text, p_company text, p_gl text, p_owners jsonb, p_attrs jsonb, p_year int, p_amount numeric,
  p_type text default 'STANDARD')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_id text := new_budget_id();
begin
  perform lock_year(p_year, 'OPEN');
  perform core_check_amount(p_amount);
  perform core_save_details(v_id, p_name, p_company, p_gl, p_owners, p_attrs, true, p_type);
  perform add_entry(v_id, p_year, 'ALLOCATE', p_amount, 'FY' || p_year, a.name);
  return jsonb_build_object('id', v_id);
end $$;

create or replace function update_budget(p_actor text, p_budget text, p_name text, p_company text, p_gl text, p_owners jsonb, p_attrs jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  o record;
begin
  perform lock_budgets(array[p_budget]);
  select b.name, c.name as company, c.name || '|' || g.source || ':' || g.code as gl into o
  from budgets b join companies c on c.id = b.company_id left join gl_accounts g on g.id = b.gl_account_id where b.id = p_budget;
  if exists (select 1 from reservations where budget_id = p_budget)
    and (o.name, o.company, o.gl) is distinct from (btrim(p_name), p_company, nullif(p_gl, '')) then
    perform fail('LOCKED', 'This budget is already used, so its name, company and G/L account are fixed');
  end if;
  perform core_save_details(p_budget, p_name, p_company, p_gl, p_owners, p_attrs, false);
  return jsonb_build_object('id', p_budget);
end $$;

create or replace function reserve_budget(p_actor text, p_requester text, p_budget text, p_year int, p_amount numeric, p_source_system text, p_source_ref text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
  v_sys text := core_text(p_source_system, 'Enter a source system');
  v_ref text := core_text(p_source_ref, 'Enter a reference');
  r reservations;
  s record;
  v_held numeric;
begin
  perform core_check_own(a, p_requester);
  -- Two copies of one request wait for each other here, so the second sees the first.
  perform pg_advisory_xact_lock(hashtextextended(v_sys || chr(31) || v_ref, 0));
  select * into r from reservations where source_system = v_sys and source_ref = v_ref;
  if r.id is not null then
    return jsonb_build_object('id', r.id, 'held', r.held, 'over', r.over, 'duplicate', true);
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
  insert into reservations (id, budget_id, year, amount, held, over, status, source_system, source_ref, requester)
  values ('RSV-' || nextval('reservation_no'), p_budget, p_year, p_amount, v_held, p_amount - v_held,
    case when v_held < p_amount then 'PENDING_APPROVAL' else 'HELD' end, v_sys, v_ref, p_requester)
  returning * into r;
  perform add_entry(p_budget, p_year, 'RESERVE', v_held, r.id, v_sys);
  return jsonb_build_object('id', r.id, 'held', r.held, 'over', r.over, 'duplicate', false);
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
      select coalesce(jsonb_agg(jsonb_build_object(
        'at', ts(at), 'b', budget_id, 'y', year, 't', type, 'amt', amount, 'ref', ref, 'by', actor) order by id), '[]')
      from ledger_entries),
    'resv', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'b', budget_id, 'y', year, 'amt', amount, 'held', held, 'over', over, 'act', actual, 'st', status,
        'wait', nullif(waiting_transfer, false), 'sys', source_system, 'ref', source_ref, 'by', requester,
        'fx', currency_note, 'at', dt(requested_at))) order by seq), '[]')
      from reservations),
    'transfers', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'from', from_budget_id, 'to', to_budget_id, 'y', year, 'amt', amount, 'reason', reason, 'st', status,
        'by', requested_by, 'at', dt(requested_at), 'dBy', decided_by, 'dAt', ts(decided_at), 'dNote', decision_note)) order by seq desc), '[]')
      from transfers),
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

revoke all on function create_budget(text, text, text, text, jsonb, jsonb, int, numeric, text) from public, anon, authenticated, service_role;
revoke all on function core_save_details(text, text, text, text, jsonb, jsonb, boolean, text) from public, anon, authenticated, service_role;
grant execute on function create_budget(text, text, text, text, jsonb, jsonb, int, numeric, text) to service_role;
