-- Requests from managers (plans and adjustments), preparing a year, and attributes.
-- See docs/db-contract.md. Every function takes its locks first, then checks, then writes.

/* ---------- helpers ---------- */

create function plan_number(p_value jsonb) returns numeric language plpgsql set search_path = public, pg_temp as $$
declare n numeric;
begin
  if p_value is null or jsonb_typeof(p_value) <> 'number' then
    perform fail('INVALID', 'Enter an amount');
  end if;
  n := p_value::numeric;
  if n < 0 or n >= 1e13 or n <> round(n, 2) then
    perform fail('INVALID', 'Enter an amount');
  end if;
  return trim_scale(n);
end $$;

create function plan_check_lines(p_lines jsonb) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(jsonb_typeof(p_lines), '') <> 'array' or jsonb_array_length(p_lines) > 500
    or exists (select 1 from jsonb_array_elements(p_lines) x where jsonb_typeof(x) <> 'object') then
    perform fail('INVALID', 'The list of budgets is not valid');
  end if;
end $$;

create function plan_budget_ids(p_lines jsonb) returns text[] language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct x ->> 'b') filter (where x ->> 'b' is not null), '{}') from jsonb_array_elements(p_lines) x
$$;

-- The department this manager plans for in a company.
create function plan_department(p_actor actors, p_company text) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare v_id text;
begin
  select d.id into v_id from actor_scopes s join departments d on d.id = s.department_id join companies c on c.id = d.company_id
  where s.actor_id = p_actor.id and c.name = p_company order by d.seq limit 1;
  if v_id is null then
    perform fail('FORBIDDEN', 'You do not manage a department in this company');
  end if;
  return v_id;
end $$;

create function plan_check_scope(p_actor actors, p_department text) returns void
language plpgsql stable set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from actor_scopes where actor_id = p_actor.id and department_id = p_department) then
    perform fail('FORBIDDEN', 'This request belongs to another department');
  end if;
end $$;

-- A new year may only follow the last one. It is created when something is approved for it.
create function plan_lock_year(p_year int, p_create boolean) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from fiscal_years where year = p_year) then
    if p_year is distinct from (select max(year) + 1 from fiscal_years) then
      perform fail('INVALID', 'Choose an open year or the next new year');
    elsif not p_create then
      return;
    end if;
    insert into fiscal_years (year, status) values (p_year, 'OPEN') on conflict do nothing;
  end if;
  perform lock_year(p_year, 'OPEN');
end $$;

create function plan_check_budget(p_budget text, p_department text) returns void
language plpgsql stable set search_path = public, pg_temp as $$
declare b budgets;
begin
  select * into b from budgets where id = p_budget;
  if b.id is null then
    perform fail('NOT_FOUND', 'Budget not found');
  elsif b.department_id is distinct from p_department then
    perform fail('INVALID', b.name || ' does not belong to this department');
  end if;
end $$;

-- Keeps only the fields a manager may set.
create function plan_clean(p_lines jsonb, p_department text) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  l jsonb;
  res jsonb := '[]';
  ids int[] := '{}';
  used text[] := '{}';
  v_id int;
  k text;
begin
  perform plan_check_lines(p_lines);
  for l in select x from jsonb_array_elements(p_lines) with ordinality t (x, i) order by i loop
    if coalesce(l ->> 'id', '') !~ '^[1-9][0-9]{0,6}$' or (l ->> 'id')::int = any (ids) then
      perform fail('INVALID', 'The list of budgets is not valid');
    end if;
    v_id := (l ->> 'id')::int;
    ids := ids || v_id;
    if l ->> 'b' is not null then
      if l ->> 'b' = any (used) then
        perform fail('INVALID', 'A budget can be in the list only once');
      end if;
      used := used || (l ->> 'b');
      perform plan_check_budget(l ->> 'b', p_department);
      res := res || jsonb_build_object('id', v_id, 'b', l ->> 'b', 'amt', plan_number(l -> 'amt'), 'reason', core_text(l ->> 'reason', null));
    else
      foreach k in array array['cat', 'cost'] loop
        if coalesce(l ->> k, '') <> '' and not exists (
          select 1 from attribute_definitions
          where key = case k when 'cat' then 'category' else 'costType' end and l ->> k = any (options)
        ) then
          perform fail('INVALID', (l ->> k) || ' is not an option');
        end if;
      end loop;
      if length(l ->> 'name') > 200 then
        perform fail('INVALID', 'Use a shorter budget name');
      end if;
      res := res || jsonb_build_object('id', v_id, 'name', coalesce(l ->> 'name', ''), 'cat', coalesce(l ->> 'cat', ''),
        'cost', coalesce(l ->> 'cost', ''), 'amt', plan_number(l -> 'amt'), 'reason', core_text(l ->> 'reason', null));
    end if;
  end loop;
  return res;
end $$;

-- "from" is what the amount was when the line was added; the database sets it, never the browser.
create function adjust_clean(p_lines jsonb, p_old jsonb, p_department text, p_year int) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  l jsonb;
  res jsonb := '[]';
  used text[] := '{}';
  v_from numeric;
begin
  perform plan_check_lines(p_lines);
  for l in select x from jsonb_array_elements(p_lines) with ordinality t (x, i) order by i loop
    if l ->> 'b' = any (used) then
      perform fail('INVALID', 'A budget can be in the list only once');
    end if;
    used := used || (l ->> 'b');
    perform plan_check_budget(l ->> 'b', p_department);
    select (x ->> 'from')::numeric into v_from from jsonb_array_elements(p_old) x where x ->> 'b' = l ->> 'b';
    if v_from is null then
      select amount into v_from from budget_balance(l ->> 'b', p_year);
    end if;
    res := res || jsonb_build_object('b', l ->> 'b', 'from', trim_scale(v_from), 'amt', plan_number(l -> 'amt'), 'note', core_text(l ->> 'note', null));
  end loop;
  return res;
end $$;

create function plan_get(p_plan text) returns plans language plpgsql set search_path = public, pg_temp as $$
declare x plans;
begin
  select * into x from plans where id = p_plan for update;
  if x.id is null then
    perform fail('NOT_FOUND', 'Plan not found');
  end if;
  return x;
end $$;

create function adjust_get(p_adjustment text) returns adjustments language plpgsql set search_path = public, pg_temp as $$
declare x adjustments;
begin
  select * into x from adjustments where id = p_adjustment for update;
  if x.id is null then
    perform fail('NOT_FOUND', 'Adjustment not found');
  end if;
  return x;
end $$;

create function plan_check_status(p_id text, p_status text, variadic p_allowed text[]) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if not p_status = any (p_allowed) then
    perform fail('WRONG_STATUS', p_id || ' is ' || p_status);
  end if;
end $$;

create function plan_check_version(p_id text, p_current int, p_version int) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_current is distinct from p_version then
    perform fail('STALE', p_id || ' has a newer version. Check it again before you decide.');
  end if;
end $$;

/* ---------- plans ---------- */

create function create_plan(p_actor text, p_company text, p_year int, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  v_dep text := plan_department(a, p_company);
  v_id text;
begin
  perform plan_lock_year(p_year, false);
  v_id := 'PLN-' || to_char(nextval('plan_no'), 'FM9999999000');
  insert into plans (id, department_id, year, lines, created_by) values (v_id, v_dep, p_year, plan_clean(p_lines, v_dep), a.name);
  return jsonb_build_object('id', v_id);
end $$;

create function save_plan(p_actor text, p_plan text, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x plans := plan_get(p_plan);
begin
  perform plan_check_scope(a, x.department_id);
  perform plan_check_status(x.id, x.status, 'DRAFT', 'RETURNED');
  update plans set lines = plan_clean(p_lines, x.department_id) where id = x.id;
  return jsonb_build_object('id', x.id);
end $$;

create function delete_plan(p_actor text, p_plan text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x plans := plan_get(p_plan);
begin
  perform plan_check_scope(a, x.department_id);
  perform plan_check_status(x.id, x.status, 'DRAFT');
  delete from plans where id = x.id;
  return '{}';
end $$;

create function submit_plan(p_actor text, p_plan text, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x plans;
  co companies;
  v_lines jsonb;
  v_ids text[];
  l jsonb;
  v_name text;
  names text[] := '{}';
  other text;
  v int;
begin
  perform plan_check_lines(p_lines);
  select * into x from plans where id = p_plan;
  if x.id is null then
    perform fail('NOT_FOUND', 'Plan not found');
  end if;
  perform plan_check_scope(a, x.department_id);
  v_ids := plan_budget_ids(p_lines);
  perform plan_lock_year(x.year, false);
  perform lock_budgets(v_ids);
  x := plan_get(p_plan);
  perform plan_check_status(x.id, x.status, 'DRAFT', 'RETURNED');

  v_lines := plan_clean(p_lines, x.department_id);
  if jsonb_array_length(v_lines) = 0 then
    perform fail('INVALID', 'Add at least one budget');
  end if;
  select c.* into co from companies c join departments d on d.company_id = c.id where d.id = x.department_id;
  for l in select e from jsonb_array_elements(v_lines) e loop
    if l ->> 'b' is not null then
      perform core_check_live(l ->> 'b', x.year);
    else
      v_name := lower(btrim(l ->> 'name'));
      if v_name = '' then
        perform fail('INVALID', 'Enter a name');
      elsif v_name = any (names) or exists (select 1 from budgets where company_id = co.id and lower(btrim(name)) = v_name) then
        perform fail('NAME_TAKEN', co.name || ' already has a budget with this name');
      elsif l ->> 'reason' = '' then
        perform fail('INVALID', 'Give a reason for a new budget');
      end if;
      names := names || v_name;
    end if;
    perform core_check_amount((l ->> 'amt')::numeric);
  end loop;
  select p.id into other from plans p
  where p.id <> x.id and p.year = x.year and p.status = 'SUBMITTED' and plan_budget_ids(p.lines) && v_ids limit 1;
  if other is not null then
    perform fail('IN_USE', 'Some budgets are already in ' || other);
  end if;

  select count(*) + 1 into v from plan_versions where plan_id = x.id;
  insert into plan_versions (plan_id, number, submitted_by, lines) values (x.id, v, a.name, v_lines);
  update plans set status = 'SUBMITTED', lines = v_lines, submitted_at = now(), decided_by = null, decided_at = null, note = null where id = x.id;
  return jsonb_build_object('id', x.id, 'version', v);
end $$;

create function return_plan(p_actor text, p_plan text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_note text := core_text(p_note, 'Write what the manager should change');
  x plans := plan_get(p_plan);
begin
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  update plans set status = 'RETURNED', decided_by = a.name, decided_at = now(), note = v_note where id = x.id;
  update plan_versions set status = 'RETURNED', decided_by = a.name, decided_at = now(), note = v_note
  where plan_id = x.id and status = 'SUBMITTED';
  return jsonb_build_object('id', x.id);
end $$;

create function approve_plan(p_actor text, p_plan text, p_version int, p_lines jsonb, p_note text)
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
        jsonb_build_array(jsonb_build_object('k', 'department', 'v', d.code), jsonb_build_object('k', 'category', 'v', l ->> 'cat'),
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

/* ---------- adjustments ---------- */

create function create_adjustment(p_actor text, p_company text, p_year int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  v_dep text := plan_department(a, p_company);
  v_id text;
begin
  perform lock_year(p_year, 'OPEN');
  v_id := 'ADJ-' || to_char(nextval('adjustment_no'), 'FM9999999000');
  insert into adjustments (id, department_id, year, created_by) values (v_id, v_dep, p_year, a.name);
  return jsonb_build_object('id', v_id);
end $$;

create function save_adjustment(p_actor text, p_adjustment text, p_lines jsonb, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x adjustments := adjust_get(p_adjustment);
begin
  perform plan_check_scope(a, x.department_id);
  perform plan_check_status(x.id, x.status, 'DRAFT', 'RETURNED');
  update adjustments set lines = adjust_clean(p_lines, x.lines, x.department_id, x.year), reason = core_text(p_reason, null) where id = x.id;
  return jsonb_build_object('id', x.id);
end $$;

create function delete_adjustment(p_actor text, p_adjustment text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x adjustments := adjust_get(p_adjustment);
begin
  perform plan_check_scope(a, x.department_id);
  perform plan_check_status(x.id, x.status, 'DRAFT');
  delete from adjustments where id = x.id;
  return '{}';
end $$;

create function submit_adjustment(p_actor text, p_adjustment text, p_lines jsonb, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x adjustments;
  v_reason text;
  v_lines jsonb := '[]';
  l jsonb;
  s record;
  nm text;
  other text;
  v int;
begin
  perform plan_check_lines(p_lines);
  select * into x from adjustments where id = p_adjustment;
  if x.id is null then
    perform fail('NOT_FOUND', 'Adjustment not found');
  end if;
  perform plan_check_scope(a, x.department_id);
  perform lock_year(x.year, 'OPEN');
  perform lock_budgets(plan_budget_ids(p_lines));
  x := adjust_get(p_adjustment);
  perform plan_check_status(x.id, x.status, 'DRAFT', 'RETURNED');

  for l in select e from jsonb_array_elements(adjust_clean(p_lines, '[]', x.department_id, x.year)) with ordinality t (e, i) order by i loop
    -- With no old lines, "from" is the current amount. Lines without a change are left out.
    continue when l -> 'amt' = l -> 'from';
    select name into nm from budgets where id = l ->> 'b';
    select * into s from budget_balance(l ->> 'b', x.year);
    perform core_check_live(l ->> 'b', x.year);
    if s.base = 0 then
      perform fail('INVALID', nm || ' has no amount in ' || x.year);
    end if;
    perform core_check_amount((l ->> 'amt')::numeric);
    if (l ->> 'amt')::numeric < s.reserved + s.consumed then
      perform fail('INSUFFICIENT', 'The new amount of ' || nm || ' is below what is already used');
    end if;
    v_lines := v_lines || l;
  end loop;
  if jsonb_array_length(v_lines) = 0 then
    perform fail('INVALID', 'Change at least one amount');
  end if;
  v_reason := core_text(p_reason, 'Enter a reason for the adjustment');
  select o.id into other from adjustments o
  where o.id <> x.id and o.year = x.year and o.status = 'SUBMITTED' and plan_budget_ids(o.lines) && plan_budget_ids(v_lines) limit 1;
  if other is not null then
    perform fail('IN_USE', 'Some budgets are already in ' || other);
  end if;

  select count(*) + 1 into v from adjustment_versions where adjustment_id = x.id;
  insert into adjustment_versions (adjustment_id, number, submitted_by, lines, reason) values (x.id, v, a.name, v_lines, v_reason);
  update adjustments set status = 'SUBMITTED', lines = v_lines, reason = v_reason, submitted_at = now(),
    decided_by = null, decided_at = null, note = null where id = x.id;
  return jsonb_build_object('id', x.id, 'version', v);
end $$;

create function return_adjustment(p_actor text, p_adjustment text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_note text := core_text(p_note, 'Write what the manager should change');
  x adjustments := adjust_get(p_adjustment);
begin
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  update adjustments set status = 'RETURNED', decided_by = a.name, decided_at = now(), note = v_note where id = x.id;
  update adjustment_versions set status = 'RETURNED', decided_by = a.name, decided_at = now(), note = v_note
  where adjustment_id = x.id and status = 'SUBMITTED';
  return jsonb_build_object('id', x.id);
end $$;

create function approve_adjustment(p_actor text, p_adjustment text, p_version int, p_lines jsonb, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_note text := core_text(p_note, null);
  x adjustments;
  l jsonb;
  o jsonb;
  s record;
  res jsonb := '[]';
  v_to numeric;
  v_diff numeric;
  v_net numeric := 0;
  n_ok int := 0;
  n_changed int := 0;
  n_rej int := 0;
begin
  perform plan_check_lines(p_lines);
  select * into x from adjustments where id = p_adjustment;
  if x.id is null then
    perform fail('NOT_FOUND', 'Adjustment not found');
  end if;
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  perform lock_year(x.year, 'OPEN');
  perform lock_budgets(plan_budget_ids(x.lines));
  x := adjust_get(p_adjustment);
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  perform plan_check_version(x.id, (select max(number) from adjustment_versions where adjustment_id = x.id), p_version);

  for l in select e from jsonb_array_elements(x.lines) with ordinality t (e, i) order by i loop
    o := coalesce((select e from jsonb_array_elements(p_lines) e where e ->> 'b' = l ->> 'b' limit 1), '{}');
    if o -> 'ok' = 'false' then
      n_rej := n_rej + 1;
      res := res || (l || '{"ok": false, "done": 0}');
      continue;
    end if;
    perform core_check_live(l ->> 'b', x.year);
    select * into s from budget_balance(l ->> 'b', x.year);
    if coalesce(o -> 'appr', 'null') <> 'null' then
      v_to := plan_number(o -> 'appr');
      l := l || jsonb_build_object('appr', v_to);
    else
      -- The request is a difference, so it applies to the amount as it is now.
      v_to := s.amount + (l ->> 'amt')::numeric - (l ->> 'from')::numeric;
    end if;
    if v_to < s.reserved + s.consumed then
      perform fail('INSUFFICIENT', 'The new amount of ' || (select name from budgets where id = l ->> 'b') || ' is below what is already used');
    end if;
    v_diff := trim_scale(v_to - s.amount);
    perform add_entry(l ->> 'b', x.year, 'ADJUST', v_diff, x.id, a.name);
    n_ok := n_ok + 1;
    n_changed := n_changed + (v_diff <> 0)::int;
    v_net := v_net + v_diff;
    res := res || (l || jsonb_build_object('ok', true, 'done', v_diff));
  end loop;
  if n_ok = 0 then
    perform fail('INVALID', 'Nothing is approved. Return the request instead.');
  elsif n_rej > 0 and v_note = '' then
    perform fail('INVALID', 'Write a comment to explain the rejected budgets');
  end if;

  update adjustments set status = 'APPROVED', lines = res, decided_by = a.name, decided_at = now(), note = v_note where id = x.id;
  update adjustment_versions set status = 'APPROVED', decided_by = a.name, decided_at = now(), note = v_note
  where adjustment_id = x.id and number = p_version;
  return jsonb_build_object('id', x.id, 'changed', n_changed, 'net', v_net);
end $$;

/* ---------- prepare next year ---------- */

create function prepare_year(p_actor text, p_year int, p_amounts jsonb, p_end text[])
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_end text[] := coalesce(p_end, '{}');
  v_set text[];
  v_id text;
  s record;
begin
  if coalesce(jsonb_typeof(p_amounts), '') <> 'object' then
    perform fail('INVALID', 'The list of amounts is not valid');
  end if;
  v_set := array(select jsonb_object_keys(p_amounts));
  if cardinality(v_set) + cardinality(v_end) = 0 then
    perform fail('INVALID', 'Set at least one amount');
  elsif v_set && v_end then
    perform fail('INVALID', 'A budget cannot continue and end at the same time');
  end if;
  perform plan_lock_year(p_year, true);
  perform lock_budgets(v_set || v_end);
  foreach v_id in array v_set || v_end loop
    perform core_check_live(v_id, p_year);
    select * into s from budget_balance(v_id, p_year);
    if s.base <> 0 then
      perform fail('STALE', (select name from budgets where id = v_id) || ' already has an amount for ' || p_year || '. Check the list again.');
    end if;
  end loop;
  foreach v_id in array v_set loop
    perform core_check_amount(plan_number(p_amounts -> v_id));
    perform add_entry(v_id, p_year, 'ALLOCATE', (p_amounts ->> v_id)::numeric, 'FY' || p_year, a.name);
  end loop;
  foreach v_id in array v_end loop
    perform set_budget_end(p_actor, v_id, p_year - 1);
  end loop;
  return jsonb_build_object('year', p_year, 'set', cardinality(v_set), 'ended', cardinality(v_end));
end $$;

/* ---------- attributes ---------- */

create function save_attribute(p_actor text, p_key text, p_definition jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  f attribute_definitions;
  k text := btrim(coalesce(p_definition ->> 'k', ''));
  v_type text := p_definition ->> 'type';
  v_opts text[] := '{}';
  used boolean;
  missing text;
begin
  if p_key is not null then
    select * into f from attribute_definitions where key = p_key for update;
    if f.key is null then
      perform fail('NOT_FOUND', 'Attribute not found');
    elsif f.is_external then
      perform fail('LOCKED', 'This list comes from connected systems');
    end if;
    used := exists (select 1 from budget_attributes where key = p_key);
    if (f.is_default or used) and (k, v_type) is distinct from (f.key, f.type) then
      perform fail('LOCKED', 'The name and type of this attribute are fixed');
    end if;
  end if;
  if k !~ '^[A-Za-z][A-Za-z0-9_]*$' or length(k) > 60 then
    perform fail('INVALID', 'Name: start with a letter, then letters, numbers or underscores');
  elsif exists (select 1 from attribute_definitions where lower(key) = lower(k) and key is distinct from p_key) then
    perform fail('NAME_TAKEN', 'An attribute with this name already exists');
  elsif v_type is null or v_type not in ('list', 'text') then
    perform fail('INVALID', 'Choose a type');
  end if;
  if v_type = 'list' then
    if coalesce(jsonb_typeof(p_definition -> 'opts'), '') <> 'array' then
      perform fail('INVALID', 'Add at least one option');
    end if;
    v_opts := array(select btrim(o) from jsonb_array_elements_text(p_definition -> 'opts') with ordinality t (o, i) order by i);
    if cardinality(v_opts) = 0 or cardinality(v_opts) > 500 then
      perform fail('INVALID', 'Add at least one option');
    elsif exists (select 1 from unnest(v_opts) o where o is null or o = '' or length(o) > 200) then
      perform fail('INVALID', 'An option is empty or too long');
    elsif (select count(distinct lower(o)) from unnest(v_opts) o) <> cardinality(v_opts) then
      perform fail('INVALID', 'An option is in the list twice');
    end if;
    select value into missing from budget_attributes where key = p_key and not value = any (v_opts) limit 1;
    if missing is not null then
      perform fail('IN_USE', missing || ' is used by a budget and cannot be removed');
    end if;
  end if;
  begin
    if p_key is null then
      insert into attribute_definitions (key, type, options) values (k, v_type, v_opts);
    else
      update attribute_definitions set key = k, type = v_type, options = v_opts where key = p_key;
    end if;
  exception when unique_violation then
    perform fail('NAME_TAKEN', 'An attribute with this name already exists');
  end;
  return jsonb_build_object('key', k);
end $$;

create function remove_attribute(p_actor text, p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  f attribute_definitions;
begin
  select * into f from attribute_definitions where key = p_key for update;
  if f.key is null then
    perform fail('NOT_FOUND', 'Attribute not found');
  elsif f.is_default then
    perform fail('LOCKED', 'Default attributes cannot be removed');
  elsif exists (select 1 from budget_attributes where key = p_key) then
    perform fail('IN_USE', 'This attribute is used by a budget');
  end if;
  delete from attribute_definitions where key = p_key;
  return '{}';
end $$;

/* ---------- privileges ---------- */

do $$
declare
  f record;
  api text[] := array['create_plan', 'save_plan', 'delete_plan', 'submit_plan', 'return_plan', 'approve_plan', 'create_adjustment',
    'save_adjustment', 'delete_adjustment', 'submit_adjustment', 'return_adjustment', 'approve_adjustment', 'prepare_year',
    'save_attribute', 'remove_attribute'];
begin
  for f in select oid::regprocedure as sig, proname from pg_proc
    where pronamespace = 'public'::regnamespace
      and (proname = any (api) or starts_with(proname, 'plan_') or starts_with(proname, 'adjust_')) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname = any (api) then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;
