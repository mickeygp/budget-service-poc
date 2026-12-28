-- Removes the "department" and "project" attributes.
-- The owners of a budget now decide which department manager can see it and plan it.

-- True when the department, or a person in it, owns a budget of the same company.
-- A budget owned by a whole company belongs to no department.
create function budget_in_department(p_budget text, p_department text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select exists (
    select 1 from budgets b
    join departments d on d.id = p_department and d.company_id = b.company_id
    join budget_owners o on o.budget_id = b.id
    left join people p on p.id = o.person_id
    where b.id = p_budget and d.id in (o.department_id, p.department_id))
$$;

create or replace function plan_check_budget(p_budget text, p_department text) returns void
language plpgsql stable set search_path = public, pg_temp as $$
declare b budgets;
begin
  select * into b from budgets where id = p_budget;
  if b.id is null then
    perform fail('NOT_FOUND', 'Budget not found');
  elsif not budget_in_department(p_budget, p_department) then
    perform fail('INVALID', b.name || ' does not belong to this department');
  end if;
end $$;

create or replace function set_attributes(p_budget text, p_attrs jsonb) returns void
language plpgsql set search_path = public, pg_temp as $$
declare a record;
begin
  delete from budget_attributes where budget_id = p_budget;
  for a in
    select x ->> 'k' as k, btrim(x ->> 'v') as v, d.type, d.options, d.key as known
    from jsonb_array_elements(coalesce(p_attrs, '[]')) x
    left join attribute_definitions d on d.key = x ->> 'k'
    where btrim(coalesce(x ->> 'v', '')) <> ''
  loop
    if a.known is null then
      perform fail('INVALID', 'Unknown attribute ' || coalesce(a.k, ''));
    elsif a.type = 'list' and not a.v = any (a.options) then
      perform fail('INVALID', a.v || ' is not an option of ' || a.k);
    else
      insert into budget_attributes (budget_id, key, value) values (p_budget, a.k, a.v);
    end if;
  end loop;
end $$;

create or replace function core_save_details(p_budget text, p_name text, p_company text, p_gl text, p_owners jsonb, p_attrs jsonb, p_new boolean) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  co companies;
  gl text;
  nm text := btrim(coalesce(p_name, ''));
begin
  if nm = '' or length(nm) > 200 then
    perform fail('INVALID', 'Enter a budget name');
  end if;
  select * into co from companies where name = p_company;
  if co.id is null then
    perform fail('INVALID', 'Select a company');
  end if;
  select id into gl from gl_accounts where company_id = co.id and co.name || '|' || source || ':' || code = p_gl;
  if gl is null then
    perform fail('INVALID', 'Select a G/L source and account');
  end if;
  begin
    if p_new then
      insert into budgets (id, name, company_id, gl_account_id) values (p_budget, nm, co.id, gl);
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

-- Same as before, without the department attribute on new budgets. Their owner is the department.
create or replace function approve_plan(p_actor text, p_plan text, p_version int, p_lines jsonb, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_note text := core_text(p_note, null);
  x plans;
  d record;
  l jsonb;
  o jsonb;
  s record;
  res jsonb := '[]';
  v_appr numeric;
  v_budget text;
  v_total numeric := 0;
  n_new int := 0;
  n_old int := 0;
  n_rej int := 0;
begin
  perform plan_check_lines(p_lines);
  select * into x from plans where id = p_plan;
  if x.id is null then
    perform fail('NOT_FOUND', 'Plan not found');
  end if;
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  perform plan_lock_year(x.year, true);
  perform lock_budgets(plan_budget_ids(x.lines));
  x := plan_get(p_plan);
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  perform plan_check_version(x.id, (select max(number) from plan_versions where plan_id = x.id), p_version);
  select dp.code, c.name as company, dp.code || ', ' || c.name as label into d
  from departments dp join companies c on c.id = dp.company_id where dp.id = x.department_id;

  for l in select e from jsonb_array_elements(x.lines) with ordinality t (e, i) order by i loop
    o := coalesce((select e from jsonb_array_elements(p_lines) e where e ->> 'id' = l ->> 'id' limit 1), '{}');
    if o -> 'ok' = 'false' then
      n_rej := n_rej + 1;
      res := res || (l || '{"ok": false}');
      continue;
    end if;
    v_appr := plan_number(coalesce(nullif(o -> 'appr', 'null'), l -> 'amt'));
    perform core_check_amount(v_appr);
    v_budget := l ->> 'b';
    if v_budget is null then
      v_budget := new_budget_id();
      if coalesce(o ->> 'gl', '') = '' then
        perform fail('INVALID', 'Choose the G/L account');
      end if;
      perform core_save_details(v_budget, l ->> 'name', d.company, o ->> 'gl',
        jsonb_build_array(jsonb_build_object('t', 'department', 'n', d.label)),
        jsonb_build_array(jsonb_build_object('k', 'category', 'v', l ->> 'cat'),
          jsonb_build_object('k', 'costType', 'v', l ->> 'cost')), true);
      perform add_entry(v_budget, x.year, 'ALLOCATE', v_appr, x.id, a.name);
      l := l || jsonb_build_object('gl', o ->> 'gl', 'wasNew', true);
      n_new := n_new + 1;
    else
      perform core_check_live(v_budget, x.year);
      select * into s from budget_balance(v_budget, x.year);
      if v_appr < s.reserved + s.consumed - s.transfers then
        perform fail('INSUFFICIENT', 'An amount is below what is already used in ' || x.year);
      end if;
      perform add_entry(v_budget, x.year, case when s.base = 0 then 'ALLOCATE' else 'ADJUST' end, v_appr - s.base, x.id, a.name);
      l := l || '{"wasNew": false}';
      n_old := n_old + 1;
    end if;
    v_total := v_total + v_appr;
    res := res || (l || jsonb_build_object('b', v_budget, 'ok', true, 'appr', v_appr));
  end loop;
  if n_new + n_old = 0 then
    perform fail('INVALID', 'Nothing is approved. Return the plan instead.');
  elsif n_rej > 0 and v_note = '' then
    perform fail('INVALID', 'Write a comment to explain the rejected items');
  end if;

  update plans set status = 'APPROVED', lines = res, decided_by = a.name, decided_at = now(), note = v_note where id = x.id;
  update plan_versions set status = 'APPROVED', decided_by = a.name, decided_at = now(), note = v_note
  where plan_id = x.id and number = p_version;
  return jsonb_build_object('id', x.id, 'created', n_new, 'updated', n_old, 'total', v_total);
end $$;

create or replace function get_snapshot() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'budgets', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', b.id, 'co', c.name, 'name', b.name, 'gl', c.name || '|' || g.source || ':' || g.code, 'last', b.last_year,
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
      join gl_accounts g on g.id = b.gl_account_id),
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

/* ---------- data ---------- */

delete from budget_attributes where key in ('department', 'project');
delete from attribute_definitions where key in ('department', 'project');
alter table budget_attributes drop constraint budget_attributes_key_check;
alter table budgets drop column department_id;

-- reset_sample_data() reads sample_data(), so it must not bring the two attributes back.
alter function sample_data() rename to sample_data_0002;
create function sample_data() returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select s || jsonb_build_object(
    'adefs', (
      select jsonb_agg(v order by i) from jsonb_array_elements(s -> 'adefs') with ordinality t (v, i)
      where v ->> 'k' not in ('department', 'project')),
    'budgets', (
      select jsonb_agg(v || jsonb_build_object('attrs', (
        select coalesce(jsonb_agg(a order by n), '[]') from jsonb_array_elements(v -> 'attrs') with ordinality u (a, n)
        where a ->> 'k' not in ('department', 'project'))) order by i)
      from jsonb_array_elements(s -> 'budgets') with ordinality t (v, i)))
  from sample_data_0002() s
$$;

revoke all on function budget_in_department(text, text), sample_data() from public, anon, authenticated, service_role;
