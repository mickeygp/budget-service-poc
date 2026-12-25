-- Budget Service: tables, integrity rules, shared helpers and the read snapshot.
-- The browser never talks to the database. Only the Next.js server (service_role) may
-- call the functions, and nobody writes to a table except through a function.

create sequence reservation_no;
create sequence transfer_no;
create sequence plan_no;
create sequence adjustment_no;

/* ---------- reference data (comes from other systems) ---------- */

create table companies (
  id text primary key,
  name text not null unique,
  seq bigint generated always as identity
);

create table departments (
  id text primary key,
  company_id text not null references companies,
  code text not null,
  seq bigint generated always as identity,
  unique (company_id, code),
  unique (id, company_id)
);

create table people (
  id text primary key,
  name text not null unique,
  department_id text not null references departments,
  seq bigint generated always as identity
);

create table gl_accounts (
  id text primary key,
  company_id text not null references companies,
  source text not null,
  code text not null,
  name text not null,
  unique (company_id, source, code),
  unique (id, company_id)
);

-- "View as" identities. This simulates roles; it is not access control.
create table actors (
  id text primary key,
  role text not null check (role in ('accounting', 'manager', 'owner', 'approver', 'viewer')),
  name text not null
);

create table actor_scopes (
  actor_id text not null references actors,
  department_id text not null references departments,
  primary key (actor_id, department_id)
);

create table fiscal_years (
  year int primary key check (year between 2000 and 2100),
  status text not null check (status in ('OPEN', 'CLOSING', 'CLOSED'))
);

/* ---------- budgets ---------- */

create table attribute_definitions (
  key text primary key check (key ~ '^[A-Za-z][A-Za-z0-9_]*$'),
  type text not null check (type in ('list', 'text')),
  options text[] not null default '{}',
  is_default boolean not null default false,
  is_external boolean not null default false,
  seq bigint generated always as identity
);
create unique index attribute_definitions_key_ci on attribute_definitions (lower(key));

create table budgets (
  id text primary key,
  name text not null check (btrim(name) <> '' and length(name) <= 200),
  company_id text not null references companies,
  gl_account_id text not null,
  department_id text, -- the "department" attribute
  last_year int,
  created_at timestamptz not null default now(),
  seq bigint generated always as identity,
  foreign key (gl_account_id, company_id) references gl_accounts (id, company_id),
  foreign key (department_id, company_id) references departments (id, company_id)
);
create unique index budgets_name_per_company on budgets (company_id, lower(btrim(name)));

-- An owner is a person, department or company that may use the budget.
create table budget_owners (
  budget_id text not null references budgets on delete cascade,
  person_id text references people,
  department_id text references departments,
  company_id text references companies,
  seq bigint generated always as identity primary key,
  check (num_nonnulls(person_id, department_id, company_id) = 1),
  unique nulls not distinct (budget_id, person_id, department_id, company_id)
);

-- Every attribute except "department", which is budgets.department_id.
create table budget_attributes (
  budget_id text not null references budgets on delete cascade,
  key text not null references attribute_definitions on update cascade check (key <> 'department'),
  value text not null check (value <> '' and length(value) <= 200),
  primary key (budget_id, key)
);

/* ---------- money ---------- */

create table ledger_entries (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  budget_id text not null references budgets,
  year int not null references fiscal_years,
  type text not null check (type in ('ALLOCATE', 'ADJUST', 'TRANSFER_IN', 'TRANSFER_OUT', 'RESERVE', 'RELEASE', 'CONSUME')),
  amount numeric(18, 2) not null check (amount <> 0 and (type = 'ADJUST' or amount > 0)),
  ref text not null,
  actor text not null
);
create index ledger_entries_budget_year on ledger_entries (budget_id, year);

create table reservations (
  id text primary key,
  budget_id text not null references budgets,
  year int not null references fiscal_years,
  amount numeric(18, 2) not null check (amount > 0),
  held numeric(18, 2) not null check (held >= 0),
  over numeric(18, 2) not null default 0 check (over >= 0),
  actual numeric(18, 2) check (actual >= 0),
  status text not null check (status in ('HELD', 'PENDING_APPROVAL', 'SETTLED', 'RELEASED')),
  waiting_transfer boolean not null default false,
  source_system text not null check (source_system <> ''),
  source_ref text not null check (source_ref <> ''),
  requester text not null,
  currency_note text,
  requested_at timestamptz not null default now(),
  seq bigint generated always as identity,
  unique (source_system, source_ref),
  check ((status = 'PENDING_APPROVAL') = (over > 0)),
  check ((status = 'SETTLED') = (actual is not null))
);
create index reservations_budget_year on reservations (budget_id, year);

create table transfers (
  id text primary key,
  from_budget_id text not null references budgets,
  to_budget_id text not null references budgets,
  year int not null references fiscal_years,
  amount numeric(18, 2) not null check (amount > 0),
  reason text not null check (btrim(reason) <> ''),
  status text not null default 'PENDING_APPROVAL' check (status in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
  requested_by text not null,
  requested_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  decision_note text,
  seq bigint generated always as identity,
  check (from_budget_id <> to_budget_id),
  check ((status = 'PENDING_APPROVAL') = (decided_by is null))
);

/* ---------- requests from managers ---------- */

-- lines (plan):       [{id, b?, name?, cat?, cost?, amt, reason, ok?, appr?, src?, gl?, wasNew?}]
-- lines (adjustment): [{b, from, amt, note, ok?, appr?, done?}]
create table plans (
  id text primary key,
  department_id text not null references departments,
  year int not null check (year between 2000 and 2100),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED')),
  lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array'),
  created_by text not null,
  submitted_at timestamptz,
  decided_by text,
  decided_at timestamptz,
  note text,
  seq bigint generated always as identity
);

create table adjustments (
  id text primary key,
  department_id text not null references departments,
  year int not null references fiscal_years,
  reason text not null default '',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED')),
  lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array'),
  created_by text not null,
  submitted_at timestamptz,
  decided_by text,
  decided_at timestamptz,
  note text,
  seq bigint generated always as identity
);

create table plan_versions (
  plan_id text not null references plans on delete cascade,
  number int not null check (number > 0),
  submitted_at timestamptz not null default now(),
  submitted_by text not null,
  lines jsonb not null,
  reason text not null default '',
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'RETURNED', 'APPROVED')),
  decided_by text,
  decided_at timestamptz,
  note text,
  primary key (plan_id, number)
);

create table adjustment_versions (
  adjustment_id text not null references adjustments on delete cascade,
  number int not null check (number > 0),
  submitted_at timestamptz not null default now(),
  submitted_by text not null,
  lines jsonb not null,
  reason text not null default '',
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'RETURNED', 'APPROVED')),
  decided_by text,
  decided_at timestamptz,
  note text,
  primary key (adjustment_id, number)
);

/* ---------- immutability ---------- */

create function forbid_change() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' and current_setting('app.resetting', true) = 'on' then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using detail = 'IMMUTABLE';
end $$;

create trigger ledger_append_only before update or delete on ledger_entries for each row execute function forbid_change();
create trigger ledger_no_truncate before truncate on ledger_entries for each statement execute function forbid_change();

-- A sent version never changes. Its decision is written once.
create function protect_version() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' and current_setting('app.resetting', true) = 'on' then
    return old;
  end if;
  if tg_op = 'DELETE' or old.status <> 'SUBMITTED'
    or (to_jsonb(new) - array['status', 'decided_by', 'decided_at', 'note'])
       is distinct from (to_jsonb(old) - array['status', 'decided_by', 'decided_at', 'note']) then
    raise exception 'A sent version cannot be changed' using detail = 'IMMUTABLE';
  end if;
  return new;
end $$;

create trigger plan_version_locked before update or delete on plan_versions for each row execute function protect_version();
create trigger adjustment_version_locked before update or delete on adjustment_versions for each row execute function protect_version();

/* ---------- shared helpers ---------- */

-- Business errors: the message is shown to the user, the detail is a stable code.
create function fail(p_code text, p_message text) returns void language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = p_message, detail = p_code;
end $$;

create function require_role(p_actor text, variadic p_roles text[]) returns actors
language plpgsql set search_path = public, pg_temp as $$
declare a actors;
begin
  -- Changes share this lock and reset_sample_data() takes it alone, so a reset never runs in the middle of a change.
  perform pg_advisory_xact_lock_shared(hashtextextended('reset', 0));
  select * into a from actors where id = p_actor;
  if a.id is null or not a.role = any (p_roles) then
    perform fail('FORBIDDEN', 'This role cannot do that');
  end if;
  return a;
end $$;

-- Lock order everywhere: fiscal year, then budgets by id, then the document row.
create function lock_year(p_year int, variadic p_allowed text[]) returns text
language plpgsql set search_path = public, pg_temp as $$
declare s text;
begin
  select status into s from fiscal_years where year = p_year for share;
  if s is null then
    perform fail('NOT_FOUND', 'Fiscal year ' || coalesce(p_year::text, '') || ' does not exist');
  elsif not s = any (p_allowed) then
    perform fail('YEAR_NOT_OPEN', p_year || ' is ' || s || ', so this is no longer allowed');
  end if;
  return s;
end $$;

create function lock_budgets(p_ids text[]) returns void
language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  perform 1 from budgets where id = any (p_ids) order by id for update;
  select count(*) into n from budgets where id = any (p_ids);
  if n <> (select count(distinct x) from unnest(p_ids) x) or array_position(p_ids, null) is not null then
    perform fail('NOT_FOUND', 'Budget not found');
  end if;
end $$;

create function budget_balance(p_budget text, p_year int,
  out base numeric, out transfers numeric, out amount numeric, out reserved numeric, out consumed numeric, out available numeric)
language sql stable set search_path = public, pg_temp as $$
  select b, t, b + t, r, c, b + t - r - c
  from (
    select
      coalesce(sum(l.amount) filter (where l.type in ('ALLOCATE', 'ADJUST')), 0) as b,
      coalesce(sum(case l.type when 'TRANSFER_IN' then l.amount when 'TRANSFER_OUT' then -l.amount end), 0) as t,
      coalesce(sum(case l.type when 'RESERVE' then l.amount when 'RELEASE' then -l.amount when 'CONSUME' then -l.amount end), 0) as r,
      coalesce(sum(l.amount) filter (where l.type = 'CONSUME'), 0) as c
    from ledger_entries l
    where l.budget_id = p_budget and l.year = p_year
  ) s
$$;

create function add_entry(p_budget text, p_year int, p_type text, p_amount numeric, p_ref text, p_by text) returns void
language sql set search_path = public, pg_temp as $$
  insert into ledger_entries (budget_id, year, type, amount, ref, actor)
  select p_budget, p_year, p_type, p_amount, p_ref, p_by where p_amount <> 0
$$;

create function new_budget_id() returns text language sql volatile as $$
  select 'bgt_' || string_agg(substr('0123456789abcdefghjkmnpqrstvwxyz', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 8)
$$;

-- Replaces all owners. Input: [{"t": "person|department|company", "n": "display name"}]
create function set_owners(p_budget text, p_owners jsonb) returns void
language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  if coalesce(jsonb_typeof(p_owners), '') <> 'array' or jsonb_array_length(p_owners) = 0 then
    perform fail('INVALID', 'Add at least one owner');
  end if;
  delete from budget_owners where budget_id = p_budget;
  insert into budget_owners (budget_id, person_id, department_id, company_id)
  select p_budget, p.id, d.id, c.id
  from jsonb_array_elements(p_owners) with ordinality o (v, i)
  left join people p on v ->> 't' = 'person' and p.name = v ->> 'n'
  left join (departments d join companies dc on dc.id = d.company_id)
    on v ->> 't' = 'department' and d.code || ', ' || dc.name = v ->> 'n'
  left join companies c on v ->> 't' = 'company' and c.name = v ->> 'n'
  where num_nonnulls(p.id, d.id, c.id) = 1
  order by i;
  get diagnostics n = row_count;
  if n <> jsonb_array_length(p_owners) then
    perform fail('INVALID', 'Unknown owner');
  end if;
end $$;

-- Replaces all attributes. Input: [{"k": "category", "v": "Travel"}]; empty values are dropped.
create function set_attributes(p_budget text, p_attrs jsonb) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  a record;
  dep text;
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
    elsif a.k = 'department' then
      select d.id into dep from departments d join budgets b on b.company_id = d.company_id
      where b.id = p_budget and d.code = a.v;
      if dep is null then
        perform fail('INVALID', 'Unknown department ' || a.v);
      end if;
    elsif a.type = 'list' and not a.v = any (a.options) then
      perform fail('INVALID', a.v || ' is not an option of ' || a.k);
    else
      insert into budget_attributes (budget_id, key, value) values (p_budget, a.k, a.v);
    end if;
  end loop;
  update budgets set department_id = dep where id = p_budget;
end $$;

/* ---------- snapshot: everything the UI needs, in the shape of the old seed() ---------- */

create function ts(p timestamptz) returns text language sql immutable as $$
  select to_char(p at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI')
$$;
create function dt(p timestamptz) returns text language sql immutable as $$
  select to_char(p at time zone 'Asia/Bangkok', 'YYYY-MM-DD')
$$;

create function get_snapshot() returns jsonb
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
          select coalesce(jsonb_agg(jsonb_build_object('k', f.key, 'v', coalesce(case when f.key = 'department' then d.code else a.value end, '')) order by f.seq), '[]')
          from attribute_definitions f
          left join budget_attributes a on a.budget_id = b.id and a.key = f.key
          where f.is_default or a.value is not null)
      )) order by b.seq), '[]')
      from budgets b
      join companies c on c.id = b.company_id
      join gl_accounts g on g.id = b.gl_account_id
      left join departments d on d.id = b.department_id),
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
        'opts', case when f.key = 'department'
          then (select jsonb_agg(code order by s) from (select code, min(seq) as s from departments group by code) q)
          else to_jsonb(f.options) end)) order by f.seq), '[]')
      from attribute_definitions f),
    'years', (select coalesce(jsonb_object_agg(year, status), '{}') from fiscal_years)
  )
$$;

/* ---------- privileges ---------- */

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

revoke all on all tables in schema public from public, anon, authenticated, service_role;
revoke all on all sequences in schema public from public, anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated, service_role;
alter default privileges in schema public revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
-- EXECUTE for PUBLIC is a global default, so it can only be revoked globally.
alter default privileges revoke execute on functions from public;

grant execute on function get_snapshot() to service_role;
