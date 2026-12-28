-- A pool holds money before its G/L accounts are known. Nobody can reserve from it.
-- Accounting splits it into standard budgets, and the money moves with them.

alter table budgets add column type text not null default 'STANDARD' check (type in ('STANDARD', 'POOL'));
alter table budgets alter column gl_account_id drop not null;
alter table budgets add constraint budgets_gl_by_type check ((type = 'POOL') = (gl_account_id is null));

create sequence split_no;
create table budget_splits (
  id text primary key,
  pool_id text not null references budgets,
  year int not null references fiscal_years,
  note text,
  created_by text not null,
  created_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create index budget_splits_pool on budget_splits (pool_id);

-- The budgets that a split created. A budget comes from at most one split.
create table budget_split_lines (
  budget_id text primary key references budgets,
  split_id text not null references budget_splits,
  amount numeric(18, 2) not null check (amount > 0),
  seq bigint generated always as identity
);
create index budget_split_lines_split on budget_split_lines (split_id);

alter table budget_splits enable row level security;
alter table budget_split_lines enable row level security;
revoke all on budget_splits, budget_split_lines from public, anon, authenticated, service_role;
revoke all on sequence split_no from public, anon, authenticated, service_role;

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
  if exists (select 1 from budget_splits where pool_id = p_budget)
    and (o.name, o.company) is distinct from (btrim(p_name), p_company) then
    perform fail('LOCKED', 'This pool is already split, so its name and company are fixed');
  end if;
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

-- What a budget got from pools in one year. This is part of its amount, although the ledger holds it as a transfer.
create function split_in(p_budget text, p_year int) returns numeric language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(l.amount), 0)
  from budget_split_lines l
  join budget_splits s on s.id = l.split_id
  where l.budget_id = p_budget and s.year = p_year
$$;

create or replace function set_budget_amount(p_actor text, p_budget text, p_year int, p_amount numeric, p_expected numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  s record;
  v_reason text := core_text(p_reason, null);
  v_type text;
  v_now numeric;
begin
  perform lock_year(p_year, 'OPEN', 'CLOSING');
  perform lock_budgets(array[p_budget]);
  perform core_check_live(p_budget, p_year);
  if p_amount is distinct from 0 then
    perform core_check_amount(p_amount);
  end if;
  select * into s from budget_balance(p_budget, p_year);
  v_now := s.base + split_in(p_budget, p_year);
  if v_now is distinct from p_expected then
    perform fail('STALE', 'The amount changed to ' || trim(to_char(v_now, 'FM999,999,999,999,990')) || ' in the meantime. Check it and try again.');
  elsif p_amount = v_now then
    perform fail('INVALID', 'The amount is the same as before');
  elsif s.available + p_amount - v_now < 0 then
    perform fail('INSUFFICIENT', case when (select type from budgets where id = p_budget) = 'POOL'
      then 'The new amount is below what was already split or transferred out'
      else 'The new amount is below what is already reserved and consumed' end);
  end if;
  v_type := case when v_now = 0 then 'ALLOCATE' else 'ADJUST' end;
  perform add_entry(p_budget, p_year, v_type, p_amount - v_now, coalesce(nullif(v_reason, ''), 'FY' || p_year), a.name);
  return jsonb_build_object('type', v_type, 'diff', p_amount - v_now);
end $$;

-- Same as in 0004, but a budget that got its money from a pool can be adjusted too.
create or replace function submit_adjustment(p_actor text, p_adjustment text, p_lines jsonb, p_reason text)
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
    if s.base + split_in(l ->> 'b', x.year) = 0 then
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

/* ---------- split ---------- */

-- p_lines: [{name, gl, owners: [{t, n}], amt}]. Every line becomes a standard budget of the same company.
-- No approval: the money stays in the company and its total does not change.
create function split_pool(p_actor text, p_budget text, p_year int, p_lines jsonb, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_note text := core_text(p_note, null);
  p record;
  s record;
  l jsonb;
  v_attrs jsonb;
  v_amount numeric;
  v_total numeric := 0;
  v_split text;
  v_budget text;
  v_ids text[] := '{}';
begin
  perform plan_check_lines(p_lines);
  if jsonb_array_length(p_lines) = 0 then
    perform fail('INVALID', 'Add at least one budget');
  end if;
  perform lock_year(p_year, 'OPEN');
  perform lock_budgets(array[p_budget]);
  select b.type, c.name as company into p from budgets b join companies c on c.id = b.company_id where b.id = p_budget;
  if p.type <> 'POOL' then
    perform fail('INVALID', 'Only a pool can be split');
  end if;
  perform core_check_live(p_budget, p_year);
  for l in select e from jsonb_array_elements(p_lines) e loop
    v_amount := plan_number(l -> 'amt');
    perform core_check_amount(v_amount);
    v_total := v_total + v_amount;
  end loop;
  select * into s from budget_balance(p_budget, p_year);
  if v_total > s.available then
    perform fail('INSUFFICIENT', 'The pool does not have enough available');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('k', key, 'v', value)), '[]') into v_attrs from budget_attributes where budget_id = p_budget;
  v_split := 'SPL-' || to_char(nextval('split_no'), 'FM9999999000');
  insert into budget_splits (id, pool_id, year, note, created_by) values (v_split, p_budget, p_year, nullif(v_note, ''), a.name);
  for l in select e from jsonb_array_elements(p_lines) with ordinality t (e, i) order by i loop
    v_amount := plan_number(l -> 'amt');
    v_budget := new_budget_id();
    perform core_save_details(v_budget, l ->> 'name', p.company, l ->> 'gl', l -> 'owners', v_attrs, true);
    insert into budget_split_lines (budget_id, split_id, amount) values (v_budget, v_split, v_amount);
    perform add_entry(p_budget, p_year, 'TRANSFER_OUT', v_amount, v_split, a.name);
    perform add_entry(v_budget, p_year, 'TRANSFER_IN', v_amount, v_split, a.name);
    v_ids := v_ids || v_budget;
  end loop;
  return jsonb_build_object('id', v_split, 'total', v_total, 'budgets', to_jsonb(v_ids));
end $$;

/* ---------- planning ---------- */

-- The manager chooses the type of a new budget. The cost type is for Accounting, so a line never keeps one from the manager.
create or replace function plan_clean(p_lines jsonb, p_department text) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  l jsonb;
  res jsonb := '[]';
  ids int[] := '{}';
  used text[] := '{}';
  v_id int;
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
      if coalesce(l ->> 'cat', '') <> '' and not exists (
        select 1 from attribute_definitions where key = 'category' and l ->> 'cat' = any (options)
      ) then
        perform fail('INVALID', (l ->> 'cat') || ' is not an option');
      elsif coalesce(l ->> 'type', 'STANDARD') not in ('STANDARD', 'POOL') then
        perform fail('INVALID', 'Choose Standard or Pool');
      end if;
      if length(l ->> 'name') > 200 then
        perform fail('INVALID', 'Use a shorter budget name');
      end if;
      res := res || (jsonb_build_object('id', v_id, 'name', coalesce(l ->> 'name', ''), 'cat', coalesce(l ->> 'cat', ''),
        'amt', plan_number(l -> 'amt'), 'reason', core_text(l ->> 'reason', null))
        || case when l ->> 'type' = 'POOL' then '{"type": "POOL"}' else '{}' end::jsonb);
    end if;
  end loop;
  return res;
end $$;

update plans set lines = (select coalesce(jsonb_agg(l - 'cost' order by i), '[]') from jsonb_array_elements(lines) with ordinality t (l, i))
where status <> 'APPROVED';

-- Same as before, but a new line can be a pool, and the cost type comes from Accounting with the G/L account.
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
  v_type text;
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
      v_type := coalesce(l ->> 'type', 'STANDARD');
      if v_type <> 'POOL' and coalesce(o ->> 'gl', '') = '' then
        perform fail('INVALID', 'Choose the G/L account');
      end if;
      perform core_save_details(v_budget, l ->> 'name', d.company, o ->> 'gl',
        jsonb_build_array(jsonb_build_object('t', 'department', 'n', d.label)),
        jsonb_build_array(jsonb_build_object('k', 'category', 'v', l ->> 'cat'),
          jsonb_build_object('k', 'costType', 'v', coalesce(o ->> 'cost', ''))), true, v_type);
      perform add_entry(v_budget, x.year, 'ALLOCATE', v_appr, x.id, a.name);
      l := l || jsonb_strip_nulls(jsonb_build_object('gl', nullif(o ->> 'gl', ''), 'cost', nullif(o ->> 'cost', ''), 'wasNew', true));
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

  insert into ledger_entries (at, budget_id, year, type, amount, ref, actor)
    select bkk(v ->> 'at'), v ->> 'b', (v ->> 'y')::int, v ->> 't', (v ->> 'amt')::numeric, v ->> 'ref', v ->> 'by'
    from jsonb_array_elements(s -> 'ledger') with ordinality t (v, i) order by i;
  insert into reservations (id, budget_id, year, amount, held, over, actual, status, source_system, source_ref, requester, currency_note, requested_at)
    select v ->> 'id', v ->> 'b', (v ->> 'y')::int, (v ->> 'amt')::numeric, (v ->> 'held')::numeric, (v ->> 'over')::numeric,
      (v ->> 'act')::numeric, v ->> 'st', v ->> 'sys', v ->> 'ref', v ->> 'by', v ->> 'fx', bkk(v ->> 'at')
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

alter function sample_data() rename to sample_data_0006;
create function sample_data() returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select s || jsonb_build_object(
    'budgets', (s -> 'budgets') || '[
      {"id": "bgt_r8p5k3vd", "type": "POOL", "co": "Company A", "name": "Office relocation",
        "owners": [{"t": "department", "n": "OPS, Company A"}], "attrs": []},
      {"id": "bgt_n6j2f9sw", "co": "Company A", "name": "Relocation movers", "gl": "Company A|Peak:400100",
        "owners": [{"t": "department", "n": "OPS, Company A"}], "attrs": []}
    ]',
    'ledger', (s -> 'ledger') || '[
      {"at": "2026-06-01 09:00", "b": "bgt_r8p5k3vd", "y": 2026, "t": "ALLOCATE", "amt": 1000000, "ref": "FY2026", "by": "Natcha Srisuk"},
      {"at": "2026-07-15 10:30", "b": "bgt_r8p5k3vd", "y": 2026, "t": "TRANSFER_OUT", "amt": 300000, "ref": "SPL-001", "by": "Natcha Srisuk"},
      {"at": "2026-07-15 10:30", "b": "bgt_n6j2f9sw", "y": 2026, "t": "TRANSFER_IN", "amt": 300000, "ref": "SPL-001", "by": "Natcha Srisuk"}
    ]',
    -- The requests of 0002 had a cost type. Only Accounting sets it now.
    'plans', replace((s -> 'plans')::text, '"cost": "OPEX", ', '')::jsonb,
    'splits', '[
      {"id": "SPL-001", "b": "bgt_r8p5k3vd", "y": 2026, "at": "2026-07-15 10:30", "by": "Natcha Srisuk", "note": "Mover selected",
        "lines": [{"b": "bgt_n6j2f9sw", "amt": 300000}]}
    ]'::jsonb)
  from sample_data_0006() s
$$;

/* ---------- privileges ---------- */

revoke all on function create_budget(text, text, text, text, jsonb, jsonb, int, numeric, text) from public, anon, authenticated, service_role;
revoke all on function core_save_details(text, text, text, text, jsonb, jsonb, boolean, text) from public, anon, authenticated, service_role;
revoke all on function split_pool(text, text, int, jsonb, text), sample_data(), split_in(text, int) from public, anon, authenticated, service_role;
grant execute on function split_pool(text, text, int, jsonb, text) to service_role;
grant execute on function create_budget(text, text, text, text, jsonb, jsonb, int, numeric, text) to service_role;
