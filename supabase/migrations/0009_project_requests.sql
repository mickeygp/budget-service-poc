-- A project request asks for all the budget of one project in one document. An approved project
-- becomes a plan, an adjustment and transfers, which are decided as usual. It never moves money itself.
-- See docs/db-contract.md. Every function takes its locks first, then checks, then writes.

create sequence project_no;
create table project_requests (
  id text primary key,
  department_id text not null references departments,
  year int not null check (year between 2000 and 2100),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED')),
  head jsonb not null default '{}' check (jsonb_typeof(head) = 'object'),
  lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array'),
  created_by text not null,
  submitted_at timestamptz,
  decided_by text,
  decided_at timestamptz,
  note text,
  seq bigint generated always as identity
);

create table project_request_versions (
  project_id text not null references project_requests on delete cascade,
  number int not null check (number > 0),
  submitted_at timestamptz not null default now(),
  submitted_by text not null,
  -- The requests that follow from the project are sent as this actor.
  actor_id text not null references actors,
  head jsonb not null,
  lines jsonb not null,
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'RETURNED', 'APPROVED')),
  decided_by text,
  decided_at timestamptz,
  note text,
  primary key (project_id, number)
);

create trigger project_version_locked before update or delete on project_request_versions for each row execute function protect_version();

alter table plans add column project_id text references project_requests;
alter table adjustments add column project_id text references project_requests;
alter table transfers add column project_id text references project_requests;
create index plans_project on plans (project_id);
create index adjustments_project on adjustments (project_id);
create index transfers_project on transfers (project_id);

alter table project_requests enable row level security;
alter table project_request_versions enable row level security;
revoke all on project_requests, project_request_versions from public, anon, authenticated, service_role;
revoke all on sequence project_no from public, anon, authenticated, service_role;

/* ---------- helpers ---------- */

create function project_get(p_project text) returns project_requests language plpgsql set search_path = public, pg_temp as $$
declare x project_requests;
begin
  select * into x from project_requests where id = p_project for update;
  if x.id is null then
    perform fail('NOT_FOUND', 'Project request not found');
  end if;
  return x;
end $$;

create function project_budget_ids(p_lines jsonb) returns text[] language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct id), '{}')
  from jsonb_array_elements(p_lines) x, unnest(array[x ->> 'b', x ->> 'from']) id
  where id <> ''
$$;

-- Without an amount of its own in that year a budget cannot be adjusted, so its first amount is planned.
create function project_in_plan(p_budget text, p_year int) returns boolean language sql stable set search_path = public, pg_temp as $$
  select base + split_in(p_budget, p_year) = 0 from budget_balance(p_budget, p_year)
$$;

create function project_date(p_value text) returns date language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    perform fail('INVALID', 'Enter a valid date');
  end if;
  return p_value::date;
exception when datetime_field_overflow or invalid_datetime_format then
  perform fail('INVALID', 'Enter a valid date');
end $$;

-- Keeps only the known fields. Missing ones are fine here, because a draft may be unfinished.
create function project_head(p_head jsonb) returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  v_title text := btrim(coalesce(p_head ->> 'title', ''));
  v_desc text := btrim(coalesce(p_head ->> 'desc', ''));
begin
  if coalesce(jsonb_typeof(p_head), '') <> 'object' then
    perform fail('INVALID', 'The project details are not valid');
  elsif length(v_title) > 200 then
    perform fail('INVALID', 'Use a shorter title');
  elsif length(v_desc) > 4000 then
    perform fail('INVALID', 'Use a shorter description');
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'title', nullif(v_title, ''),
    'desc', nullif(v_desc, ''),
    'start', project_date(nullif(p_head ->> 'start', '')),
    'end', project_date(nullif(p_head ->> 'end', '')),
    'proj', case when p_head ->> 'proj' is not null then plan_number(p_head -> 'proj') end,
    'cost', case when p_head ->> 'cost' is not null then plan_number(p_head -> 'cost') end));
end $$;

-- Keeps only the fields that belong to the action of a line.
create function project_clean(p_lines jsonb, p_department text) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  l jsonb;
  k jsonb;
  res jsonb := '[]';
  ids int[] := '{}';
  v_budget text;
  v_amt numeric;
begin
  perform plan_check_lines(p_lines);
  for l in select x from jsonb_array_elements(p_lines) with ordinality t (x, i) order by i loop
    if coalesce(l ->> 'id', '') !~ '^[1-9][0-9]{0,6}$' or (l ->> 'id')::int = any (ids) then
      perform fail('INVALID', 'The list of budgets is not valid');
    end if;
    ids := ids || (l ->> 'id')::int;
    case l ->> 'act'
      when 'NEW' then
        if coalesce(l ->> 'cat', '') <> '' and not exists (
          select 1 from attribute_definitions where key = 'category' and l ->> 'cat' = any (options)
        ) then
          perform fail('INVALID', (l ->> 'cat') || ' is not an option');
        elsif coalesce(l ->> 'type', 'STANDARD') not in ('STANDARD', 'POOL') then
          perform fail('INVALID', 'Choose Standard or Pool');
        elsif length(l ->> 'name') > 200 then
          perform fail('INVALID', 'Use a shorter budget name');
        end if;
        k := jsonb_build_object('name', coalesce(l ->> 'name', ''), 'cat', coalesce(l ->> 'cat', ''))
          || case when l ->> 'type' = 'POOL' then '{"type": "POOL"}' else '{}' end::jsonb;
      when 'TRANSFER' then
        k := jsonb_build_object('from', coalesce(l ->> 'from', ''), 'b', coalesce(l ->> 'b', ''));
      when 'CHANGE', 'USE' then
        k := jsonb_build_object('b', coalesce(l ->> 'b', ''));
      else
        perform fail('INVALID', 'The list of budgets is not valid');
    end case;
    foreach v_budget in array project_budget_ids(jsonb_build_array(k)) loop
      perform plan_check_budget(v_budget, p_department);
    end loop;
    -- Only a change can be negative: it is a difference.
    if l ->> 'act' = 'CHANGE' and jsonb_typeof(l -> 'amt') = 'number' and (l ->> 'amt')::numeric < 0 then
      v_amt := -plan_number(to_jsonb(-(l ->> 'amt')::numeric));
    else
      v_amt := plan_number(l -> 'amt');
    end if;
    res := res || (jsonb_build_object('id', (l ->> 'id')::int, 'act', l ->> 'act', 'amt', v_amt, 'note', core_text(l ->> 'note', null)) || k);
  end loop;
  return res;
end $$;

-- Everything that must be true to send a project, and again to approve it. Takes cleaned values.
create function project_check(p_department text, p_year int, p_head jsonb, p_lines jsonb) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  co companies;
  l jsonb;
  s record;
  v_act text;
  v_b text;
  v_from text;
  v_name text;
  v_amt numeric;
  v_known boolean := exists (select 1 from fiscal_years where year = p_year);
  names text[] := '{}';
  seen text[] := '{}';
  gives text[] := '{}';
  takes text[] := '{}';
  other text;
begin
  if p_head ->> 'title' is null then
    perform fail('INVALID', 'Enter a title');
  elsif p_head ->> 'desc' is null then
    perform fail('INVALID', 'Describe why this project is needed');
  elsif (p_head ->> 'end')::date < (p_head ->> 'start')::date then
    perform fail('INVALID', 'The end date is before the start date');
  elsif jsonb_array_length(p_lines) = 0 then
    perform fail('INVALID', 'Add at least one budget');
  end if;
  select c.* into co from companies c join departments d on d.company_id = c.id where d.id = p_department;

  for l in select x from jsonb_array_elements(p_lines) with ordinality t (x, i) order by i loop
    v_act := l ->> 'act';
    v_b := l ->> 'b';
    v_from := l ->> 'from';
    v_amt := (l ->> 'amt')::numeric;
    if v_act <> 'NEW' and v_b = '' then
      perform fail('INVALID', 'Select a budget');
    elsif v_from = '' then
      perform fail('INVALID', 'Select a source budget');
    elsif v_from = v_b then
      perform fail('INVALID', 'Source and target must be different');
    elsif v_amt = 0 then
      perform fail('INVALID', 'Enter an amount');
    elsif not v_known and not (v_act = 'NEW' or (v_act = 'CHANGE' and v_amt > 0)) then
      perform fail('INVALID', p_year || ' is not open yet, so only new money can be requested');
    end if;

    if v_act = 'NEW' then
      v_name := lower(btrim(l ->> 'name'));
      if v_name = '' then
        perform fail('INVALID', 'Enter a name');
      elsif v_name = any (names) or exists (select 1 from budgets where company_id = co.id and lower(btrim(name)) = v_name) then
        perform fail('NAME_TAKEN', co.name || ' already has a budget with the name ' || btrim(l ->> 'name'));
      end if;
      select p.id into other from plans p
      join departments d on d.id = p.department_id and d.company_id = co.id
      cross join lateral jsonb_array_elements(p.lines) x
      where p.status = 'SUBMITTED' and coalesce(x ->> 'b', '') = '' and lower(btrim(x ->> 'name')) = v_name limit 1;
      if other is not null then
        perform fail('IN_USE', btrim(l ->> 'name') || ' is already in ' || other || ', which is not decided yet');
      end if;
      names := names || v_name;
      continue;
    end if;

    select name, type into s from budgets where id = v_b;
    v_name := s.name;
    if concat_ws(' ', v_act, v_from, v_b) = any (seen) then
      perform fail('INVALID', v_name || ' is in the list twice with the same action');
    end if;
    seen := seen || concat_ws(' ', v_act, v_from, v_b);
    perform core_check_live(v_b, p_year);

    if v_act = 'USE' then
      if s.type = 'POOL' then
        perform fail('INVALID', v_name || ' is a pool, so its money cannot be used before it is split');
      end if;
    elsif v_act = 'TRANSFER' then
      perform core_check_live(v_from, p_year);
      gives := gives || v_from;
      takes := takes || v_b;
    else
      if v_amt < 0 then
        gives := gives || v_b;
      else
        takes := takes || v_b;
      end if;
      other := null;
      if project_in_plan(v_b, p_year) then
        if v_amt < 0 then
          perform fail('INVALID', v_name || ' has no amount in ' || p_year);
        end if;
      else
        if (select amount from budget_balance(v_b, p_year)) + v_amt <= 0 then
          perform fail('INVALID', 'The new amount of ' || v_name || ' must be more than 0');
        end if;
      end if;
      -- Both kinds: a plan sets the whole amount, so it would undo a change that is applied before it.
      select r.id into other from (
        select id, year, status, lines from plans union all select id, year, status, lines from adjustments
      ) r
      where r.year = p_year and r.status = 'SUBMITTED' and v_b = any (plan_budget_ids(r.lines)) limit 1;
      if other is not null then
        perform fail('IN_USE', v_name || ' is already in ' || other || ', which is not decided yet');
      end if;
    end if;
  end loop;

  -- A budget that gives and receives would be counted twice in the total of the project.
  select name into v_name from budgets where id = any (gives) and id = any (takes) limit 1;
  if v_name is not null then
    perform fail('INVALID', v_name || ' cannot give and receive money in the same project');
  end if;
  for s in
    select b.name, sum(case when x ->> 'act' = 'CHANGE' then -(x ->> 'amt')::numeric else (x ->> 'amt')::numeric end) as total,
      (select available from budget_balance(b.id, p_year)) as available
    from jsonb_array_elements(p_lines) x
    join budgets b on b.id = case when x ->> 'act' = 'CHANGE' and (x ->> 'amt')::numeric < 0 then x ->> 'b' else x ->> 'from' end
    group by b.id, b.name
  loop
    if s.total > s.available then
      perform fail('INSUFFICIENT', s.name || ' does not have enough available');
    end if;
  end loop;
end $$;

/* ---------- requests from managers ---------- */

create function create_project(p_actor text, p_company text, p_year int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  v_dep text := plan_department(a, p_company);
  v_id text;
begin
  perform plan_lock_year(p_year, false);
  v_id := 'PRJ-' || to_char(nextval('project_no'), 'FM9999999000');
  insert into project_requests (id, department_id, year, created_by) values (v_id, v_dep, p_year, a.name);
  return jsonb_build_object('id', v_id);
end $$;

create function save_project(p_actor text, p_project text, p_head jsonb, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x project_requests := project_get(p_project);
begin
  perform plan_check_scope(a, x.department_id);
  perform plan_check_status(x.id, x.status, 'DRAFT', 'RETURNED');
  update project_requests set head = project_head(p_head), lines = project_clean(p_lines, x.department_id) where id = x.id;
  return jsonb_build_object('id', x.id);
end $$;

create function delete_project(p_actor text, p_project text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x project_requests := project_get(p_project);
begin
  perform plan_check_scope(a, x.department_id);
  perform plan_check_status(x.id, x.status, 'DRAFT');
  delete from project_requests where id = x.id;
  return '{}';
end $$;

create function submit_project(p_actor text, p_project text, p_head jsonb, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  x project_requests;
  v_head jsonb;
  v_lines jsonb;
  v int;
begin
  perform plan_check_lines(p_lines);
  select * into x from project_requests where id = p_project;
  if x.id is null then
    perform fail('NOT_FOUND', 'Project request not found');
  end if;
  perform plan_check_scope(a, x.department_id);
  perform plan_lock_year(x.year, false);
  perform lock_budgets(project_budget_ids(p_lines));
  x := project_get(p_project);
  perform plan_check_status(x.id, x.status, 'DRAFT', 'RETURNED');

  v_head := project_head(p_head);
  v_lines := project_clean(p_lines, x.department_id);
  perform project_check(x.department_id, x.year, v_head, v_lines);

  select count(*) + 1 into v from project_request_versions where project_id = x.id;
  insert into project_request_versions (project_id, number, submitted_by, actor_id, head, lines) values (x.id, v, a.name, a.id, v_head, v_lines);
  update project_requests set status = 'SUBMITTED', head = v_head, lines = v_lines, submitted_at = now(),
    decided_by = null, decided_at = null, note = null where id = x.id;
  return jsonb_build_object('id', x.id, 'version', v);
end $$;

/* ---------- decisions of the Approver ---------- */

-- The caller holds the locks of the year and both budgets.
create function core_insert_transfer(p_from text, p_to text, p_year int, p_amount numeric, p_reason text, p_by text, p_project text) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v_id text;
begin
  perform core_check_transfer(p_from, p_to, p_year, p_amount);
  v_id := 'TRF-' || to_char(nextval('transfer_no'), 'FM9999999000');
  insert into transfers (id, from_budget_id, to_budget_id, year, amount, reason, requested_by, project_id)
  values (v_id, p_from, p_to, p_year, p_amount, p_reason, p_by, p_project);
  return v_id;
end $$;

-- Same as in 0003, on top of the function above.
create or replace function create_transfer(p_actor text, p_from text, p_to text, p_year int, p_amount numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_reason text := core_text(p_reason, 'Enter a reason');
begin
  perform core_check_amount(p_amount);
  if p_from = p_to then
    perform fail('INVALID', 'Source and target must be different');
  end if;
  perform lock_year(p_year, 'OPEN');
  perform lock_budgets(array[p_from, p_to]);
  return jsonb_build_object('id', core_insert_transfer(p_from, p_to, p_year, p_amount, v_reason, a.name, null));
end $$;

create function return_project(p_actor text, p_project text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  v_note text := core_text(p_note, 'Write what the manager should change');
  x project_requests := project_get(p_project);
begin
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  update project_requests set status = 'RETURNED', decided_by = a.name, decided_at = now(), note = v_note where id = x.id;
  update project_request_versions set status = 'RETURNED', decided_by = a.name, decided_at = now(), note = v_note
  where project_id = x.id and status = 'SUBMITTED';
  return jsonb_build_object('id', x.id);
end $$;

-- Creates the requests that follow from the project, all of them or none. The ledger does not change here.
create function approve_project(p_actor text, p_project text, p_version int, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  v_note text := core_text(p_note, null);
  x project_requests;
  v project_request_versions;
  l jsonb;
  v_reason text;
  v_why text;
  v_amount numeric;
  v_plan jsonb := '[]';
  v_adjust jsonb := '[]';
  v_plan_id text;
  v_adjust_id text;
  v_transfers text[] := '{}';
begin
  select * into x from project_requests where id = p_project;
  if x.id is null then
    perform fail('NOT_FOUND', 'Project request not found');
  end if;
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  perform plan_lock_year(x.year, false);
  perform lock_budgets(project_budget_ids(x.lines));
  x := project_get(p_project);
  perform plan_check_status(x.id, x.status, 'SUBMITTED');
  select * into v from project_request_versions where project_id = x.id order by number desc limit 1;
  perform plan_check_version(x.id, v.number, p_version);
  -- The owners of a budget may have changed since the project was sent.
  perform project_check(x.department_id, x.year, x.head, project_clean(x.lines, x.department_id));

  v_reason := x.id || ': ' || (x.head ->> 'title');
  for l in select e from jsonb_array_elements(x.lines) with ordinality t (e, i) order by i loop
    v_why := v_reason || case when l ->> 'note' <> '' then '. ' || (l ->> 'note') else '' end;
    -- A reason has at most 500 characters. The project keeps the whole note.
    if length(v_why) > 500 then
      v_why := left(v_why, 499) || '…';
    end if;
    if l ->> 'act' = 'NEW' then
      v_plan := v_plan || jsonb_build_array((l - 'act' - 'note') || jsonb_build_object('reason', v_why));
    elsif l ->> 'act' = 'CHANGE' and project_in_plan(l ->> 'b', x.year) then
      v_plan := v_plan || jsonb_build_array(jsonb_build_object('id', l -> 'id', 'b', l ->> 'b', 'amt', l -> 'amt', 'reason', v_why));
    elsif l ->> 'act' = 'CHANGE' then
      select amount into v_amount from budget_balance(l ->> 'b', x.year);
      v_adjust := v_adjust || jsonb_build_array(jsonb_build_object('b', l ->> 'b', 'amt', v_amount + (l ->> 'amt')::numeric, 'note', l ->> 'note'));
    elsif l ->> 'act' = 'TRANSFER' then
      v_transfers := v_transfers
        || core_insert_transfer(l ->> 'from', l ->> 'b', x.year, (l ->> 'amt')::numeric, v_why, v.submitted_by, x.id);
    end if;
  end loop;
  -- Not create_plan() and create_adjustment(): those choose the department from the manager, not from the project.
  if v_plan <> '[]' then
    v_plan_id := 'PLN-' || to_char(nextval('plan_no'), 'FM9999999000');
    insert into plans (id, department_id, year, created_by, project_id) values (v_plan_id, x.department_id, x.year, v.submitted_by, x.id);
    perform submit_plan(v.actor_id, v_plan_id, v_plan);
  end if;
  if v_adjust <> '[]' then
    v_adjust_id := 'ADJ-' || to_char(nextval('adjustment_no'), 'FM9999999000');
    insert into adjustments (id, department_id, year, created_by, project_id) values (v_adjust_id, x.department_id, x.year, v.submitted_by, x.id);
    perform submit_adjustment(v.actor_id, v_adjust_id, v_adjust, v_reason);
  end if;

  update project_requests set status = 'APPROVED', decided_by = a.name, decided_at = now(), note = v_note where id = x.id;
  update project_request_versions set status = 'APPROVED', decided_by = a.name, decided_at = now(), note = v_note
  where project_id = x.id and number = v.number;
  return jsonb_build_object('id', x.id, 'plan', v_plan_id, 'adjustment', v_adjust_id, 'transfers', to_jsonb(v_transfers));
end $$;

/* ---------- snapshot and sample data ---------- */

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
        'by', requested_by, 'at', dt(requested_at), 'dBy', decided_by, 'dAt', ts(decided_at), 'dNote', decision_note, 'prj', project_id)) order by seq desc), '[]')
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
        'dBy', x.decided_by, 'dAt', ts(x.decided_at), 'note', x.note, 'prj', x.project_id)) || jsonb_build_object('lines', x.lines, 'vers', (
          select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'n', v.number, 'at', ts(v.submitted_at), 'by', v.submitted_by, 'st', v.status, 'reason', v.reason,
            'dBy', v.decided_by, 'dAt', ts(v.decided_at), 'note', v.note)) || jsonb_build_object('lines', v.lines) order by v.number), '[]')
          from plan_versions v where v.plan_id = x.id)) order by x.seq), '[]')
      from plans x join departments d on d.id = x.department_id join companies c on c.id = d.company_id),
    'adjs', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', x.id, 'y', x.year, 'co', c.name, 'dept', d.code, 'by', x.created_by, 'st', x.status, 'at', coalesce(dt(x.submitted_at), ''),
        'reason', x.reason, 'dBy', x.decided_by, 'dAt', ts(x.decided_at), 'dNote', x.note, 'prj', x.project_id)) || jsonb_build_object('lines', x.lines, 'vers', (
          select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'n', v.number, 'at', ts(v.submitted_at), 'by', v.submitted_by, 'st', v.status, 'reason', v.reason,
            'dBy', v.decided_by, 'dAt', ts(v.decided_at), 'note', v.note)) || jsonb_build_object('lines', v.lines) order by v.number), '[]')
          from adjustment_versions v where v.adjustment_id = x.id)) order by x.seq), '[]')
      from adjustments x join departments d on d.id = x.department_id join companies c on c.id = d.company_id),
    'projects', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', x.id, 'y', x.year, 'co', c.name, 'dept', d.code, 'by', x.created_by, 'st', x.status, 'at', coalesce(dt(x.submitted_at), ''),
        'dBy', x.decided_by, 'dAt', ts(x.decided_at), 'note', x.note)) || jsonb_build_object('head', x.head, 'lines', x.lines, 'vers', (
          select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'n', v.number, 'at', ts(v.submitted_at), 'by', v.submitted_by, 'st', v.status,
            'dBy', v.decided_by, 'dAt', ts(v.decided_at), 'note', v.note)) || jsonb_build_object('head', v.head, 'lines', v.lines)
            order by v.number), '[]')
          from project_request_versions v where v.project_id = x.id)) order by x.seq), '[]')
      from project_requests x join departments d on d.id = x.department_id join companies c on c.id = d.company_id),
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
  delete from project_request_versions where true;
  delete from project_requests where true;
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

  insert into project_requests (id, department_id, year, status, head, lines, created_by, submitted_at, decided_by, decided_at, note)
    select v ->> 'id', d.id, (v ->> 'y')::int, v ->> 'st', v -> 'head', v -> 'lines', v ->> 'by', bkk(v ->> 'at'), v ->> 'dBy', bkk(v ->> 'dAt'), v ->> 'note'
    from jsonb_array_elements(s -> 'projects') with ordinality t (v, i)
    join (departments d join companies c on c.id = d.company_id) on d.code = v ->> 'dept' and c.name = v ->> 'co' order by i;
  -- Every sample project was sent once, so its version is the project as it is.
  insert into project_request_versions (project_id, number, submitted_at, submitted_by, actor_id, head, lines, status, decided_by, decided_at, note)
    select v ->> 'id', (n ->> 'n')::int, bkk(n ->> 'at'), n ->> 'by', a.id, v -> 'head', v -> 'lines', n ->> 'st', n ->> 'dBy', bkk(n ->> 'dAt'), n ->> 'note'
    from jsonb_array_elements(s -> 'projects') v, jsonb_array_elements(v -> 'vers') n join actors a on a.name = n ->> 'by';

  perform setval('project_no', (select max(substr(id, 5)::int) from project_requests));
  perform setval('reservation_no', (select max(substr(id, 5)::int) from reservations));
  perform setval('transfer_no', (select max(substr(id, 5)::int) from transfers));
  perform setval('split_no', (select max(substr(id, 5)::int) from budget_splits));
  perform setval('plan_no', (select max(substr(id, 5)::int) from plans));
  perform setval('adjustment_no', (select max(substr(id, 5)::int) from adjustments));
  return '{}';
end $$;

alter function sample_data() rename to sample_data_0008;
create function sample_data() returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select s || jsonb_build_object('projects', '[
    {"id": "PRJ-001", "y": 2026, "co": "Company A", "dept": "MKT", "by": "Siriporn Chaiwat", "st": "SUBMITTED", "at": "2026-12-22",
      "head": {"title": "Year-end roadshow", "desc": "Meet existing customers in three cities before renewals.",
        "start": "2026-12-26", "end": "2027-01-31", "proj": 1500000, "cost": 900000},
      "lines": [
        {"id": 1, "act": "NEW", "name": "Roadshow venues", "cat": "Advertising", "amt": 200000, "note": "Three venues"},
        {"id": 2, "act": "CHANGE", "b": "bgt_2tr9e5cd", "amt": 100000, "note": "Demo units"},
        {"id": 3, "act": "TRANSFER", "from": "bgt_5fj0y7ke", "b": "bgt_m0a7x4jp", "amt": 60000, "note": ""},
        {"id": 4, "act": "USE", "b": "bgt_h6q3w0vn", "amt": 50000, "note": ""}],
      "vers": [{"n": 1, "at": "2026-12-22 10:00", "by": "Siriporn Chaiwat", "st": "SUBMITTED"}]},
    {"id": "PRJ-002", "y": 2027, "co": "Company A", "dept": "IT", "by": "Anan Phromsiri", "st": "RETURNED", "at": "2026-12-18",
      "dBy": "Wipa Chanpen", "dAt": "2026-12-21 09:30", "note": "Explain what happens if we wait a year.",
      "head": {"title": "Backup site", "desc": "Keep systems running when the main site is down."},
      "lines": [{"id": 1, "act": "NEW", "name": "Backup site", "type": "POOL", "cat": "", "amt": 800000, "note": ""}],
      "vers": [{"n": 1, "at": "2026-12-18 14:00", "by": "Anan Phromsiri", "st": "RETURNED",
        "dBy": "Wipa Chanpen", "dAt": "2026-12-21 09:30", "note": "Explain what happens if we wait a year."}]}
  ]'::jsonb)
  from sample_data_0008() s
$$;

/* ---------- privileges ---------- */

revoke all on function sample_data(), core_insert_transfer(text, text, int, numeric, text, text, text) from public, anon, authenticated, service_role;
do $$
declare
  f record;
  api text[] := array['create_project', 'save_project', 'delete_project', 'submit_project', 'return_project', 'approve_project'];
begin
  for f in select oid::regprocedure as sig, proname from pg_proc
    where pronamespace = 'public'::regnamespace and (proname = any (api) or starts_with(proname, 'project_')) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname = any (api) then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;
