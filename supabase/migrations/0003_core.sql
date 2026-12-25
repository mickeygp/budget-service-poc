-- Core rules: budgets, amounts, reservations, transfers and fiscal years.
-- See docs/db-contract.md. Every function takes its locks first, then checks, then writes.

/* ---------- helpers ---------- */

create function core_check_amount(p_amount numeric) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  -- NaN sorts above every number, so the upper limit also refuses it.
  if p_amount is null or p_amount <= 0 or p_amount >= 1e13 or p_amount <> round(p_amount, 2) then
    perform fail('INVALID', 'Enter an amount');
  end if;
end $$;

create function core_text(p_value text, p_missing text) returns text language plpgsql set search_path = public, pg_temp as $$
begin
  if btrim(coalesce(p_value, '')) = '' and p_missing is not null then
    perform fail('INVALID', p_missing);
  elsif length(p_value) > 500 then
    perform fail('INVALID', 'Use at most 500 characters');
  end if;
  return btrim(coalesce(p_value, ''));
end $$;

create function core_check_live(p_budget text, p_year int) returns void language plpgsql set search_path = public, pg_temp as $$
declare b budgets;
begin
  select * into b from budgets where id = p_budget;
  if b.last_year < p_year then
    perform fail('INVALID', b.name || ' ends after ' || b.last_year);
  end if;
end $$;

create function core_save_details(p_budget text, p_name text, p_company text, p_gl text, p_owners jsonb, p_attrs jsonb, p_new boolean) returns void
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
      update budgets set name = nm, company_id = co.id, gl_account_id = gl, department_id = null where id = p_budget;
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

-- Locks year, budget and reservation, and returns the reservation as it is after locking.
create function core_lock_reservation(p_reservation text, variadic p_year_status text[]) returns reservations
language plpgsql set search_path = public, pg_temp as $$
declare r reservations;
begin
  select * into r from reservations where id = p_reservation;
  if r.id is null then
    perform fail('NOT_FOUND', 'Reservation not found');
  end if;
  perform lock_year(r.year, variadic p_year_status);
  perform lock_budgets(array[r.budget_id]);
  select * into r from reservations where id = p_reservation for update;
  return r;
end $$;

create function core_lock_transfer(p_transfer text, variadic p_year_status text[]) returns transfers
language plpgsql set search_path = public, pg_temp as $$
declare t transfers;
begin
  select * into t from transfers where id = p_transfer;
  if t.id is null then
    perform fail('NOT_FOUND', 'Transfer not found');
  end if;
  perform lock_year(t.year, variadic p_year_status);
  perform lock_budgets(array[t.from_budget_id, t.to_budget_id]);
  select * into t from transfers where id = p_transfer for update;
  if t.status <> 'PENDING_APPROVAL' then
    perform fail('WRONG_STATUS', t.id || ' is already ' || t.status);
  end if;
  return t;
end $$;

-- The owner role acts only on its own reservations.
create function core_check_own(p_actor actors, p_requester text) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if p_actor.role = 'owner' and p_actor.name is distinct from p_requester then
    perform fail('FORBIDDEN', 'This reservation belongs to someone else');
  end if;
end $$;

/* ---------- budgets ---------- */

create function create_budget(p_actor text, p_name text, p_company text, p_gl text, p_owners jsonb, p_attrs jsonb, p_year int, p_amount numeric)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_id text := new_budget_id();
begin
  perform lock_year(p_year, 'OPEN');
  perform core_check_amount(p_amount);
  perform core_save_details(v_id, p_name, p_company, p_gl, p_owners, p_attrs, true);
  perform add_entry(v_id, p_year, 'ALLOCATE', p_amount, 'FY' || p_year, a.name);
  return jsonb_build_object('id', v_id);
end $$;

create function update_budget(p_actor text, p_budget text, p_name text, p_company text, p_gl text, p_owners jsonb, p_attrs jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  o record;
begin
  perform lock_budgets(array[p_budget]);
  select b.name, c.name as company, c.name || '|' || g.source || ':' || g.code as gl into o
  from budgets b join companies c on c.id = b.company_id join gl_accounts g on g.id = b.gl_account_id where b.id = p_budget;
  if exists (select 1 from reservations where budget_id = p_budget)
    and (o.name, o.company, o.gl) is distinct from (btrim(p_name), p_company, p_gl) then
    perform fail('LOCKED', 'This budget is already used, so its name, company and G/L account are fixed');
  end if;
  perform core_save_details(p_budget, p_name, p_company, p_gl, p_owners, p_attrs, false);
  return jsonb_build_object('id', p_budget);
end $$;

create function set_budget_amount(p_actor text, p_budget text, p_year int, p_amount numeric, p_expected numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  s record;
  v_reason text := core_text(p_reason, null);
  v_type text;
begin
  perform lock_year(p_year, 'OPEN', 'CLOSING');
  perform lock_budgets(array[p_budget]);
  perform core_check_live(p_budget, p_year);
  if p_amount is distinct from 0 then
    perform core_check_amount(p_amount);
  end if;
  select * into s from budget_balance(p_budget, p_year);
  if s.base is distinct from p_expected then
    perform fail('STALE', 'The amount changed to ' || trim(to_char(s.base, 'FM999,999,999,999,990')) || ' in the meantime. Check it and try again.');
  elsif p_amount = s.base then
    perform fail('INVALID', 'The amount is the same as before');
  elsif s.available + p_amount - s.base < 0 then
    perform fail('INSUFFICIENT', 'The new amount is below what is already reserved and consumed');
  end if;
  v_type := case when s.base = 0 then 'ALLOCATE' else 'ADJUST' end;
  perform add_entry(p_budget, p_year, v_type, p_amount - s.base, coalesce(nullif(v_reason, ''), 'FY' || p_year), a.name);
  return jsonb_build_object('type', v_type, 'diff', p_amount - s.base);
end $$;

create function set_budget_end(p_actor text, p_budget text, p_last int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  y int;
begin
  perform lock_budgets(array[p_budget]);
  if p_last is not null then
    if not exists (select 1 from fiscal_years where year = p_last) then
      perform fail('INVALID', 'Fiscal year ' || p_last || ' does not exist');
    end if;
    select min(f.year) into y from fiscal_years f, budget_balance(p_budget, f.year) s
    where f.year > p_last and (s.base, s.transfers, s.reserved, s.consumed) <> (0, 0, 0, 0);
    if y is not null then
      perform fail('IN_USE', 'This budget cannot end after ' || p_last || ' because ' || y || ' already has an amount');
    end if;
  end if;
  update budgets set last_year = p_last where id = p_budget;
  return '{}';
end $$;

/* ---------- reservations ---------- */

create function reserve_budget(p_actor text, p_requester text, p_budget text, p_year int, p_amount numeric, p_source_system text, p_source_ref text)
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

create function settle_reservation(p_actor text, p_reservation text, p_actual numeric)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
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
  update reservations set status = 'SETTLED', actual = p_actual where id = r.id;
  perform add_entry(r.budget_id, r.year, 'CONSUME', p_actual, r.id, 'ERP Adapter');
  perform add_entry(r.budget_id, r.year, 'RELEASE', r.held - p_actual, r.id, 'ERP Adapter');
  return jsonb_build_object('id', r.id, 'actual', p_actual, 'released', r.held - p_actual);
end $$;

create function release_reservation(p_actor text, p_reservation text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
  -- Not confirmed yet: the POC also releases in a CLOSED year.
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING', 'CLOSED');
begin
  perform core_check_own(a, r.requester);
  if r.status not in ('HELD', 'PENDING_APPROVAL') then
    perform fail('WRONG_STATUS', r.id || ' is ' || r.status);
  end if;
  update reservations set status = 'RELEASED', held = 0, over = 0, waiting_transfer = false where id = r.id;
  perform add_entry(r.budget_id, r.year, 'RELEASE', r.held, r.id, a.name);
  return jsonb_build_object('id', r.id, 'released', r.held);
end $$;

/* ---------- over-budget decisions ---------- */

create function approve_over_budget(p_actor text, p_reservation text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  r reservations := core_lock_reservation(p_reservation, 'OPEN');
begin
  if r.status <> 'PENDING_APPROVAL' then
    perform fail('WRONG_STATUS', r.id || ' is already ' || r.status);
  end if;
  update reservations set status = 'HELD', held = amount, over = 0, waiting_transfer = false where id = r.id;
  perform add_entry(r.budget_id, r.year, 'RESERVE', r.over, r.id, a.name);
  return jsonb_build_object('id', r.id);
end $$;

create function request_transfer_for(p_actor text, p_reservation text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  r reservations := core_lock_reservation(p_reservation, 'OPEN');
  s record;
begin
  if r.status <> 'PENDING_APPROVAL' or r.waiting_transfer then
    perform fail('WRONG_STATUS', r.id || case when r.waiting_transfer then ' already waits for a transfer' else ' is already ' || r.status end);
  end if;
  select * into s from budget_balance(r.budget_id, r.year);
  if s.available >= r.over then
    perform fail('INVALID', 'There is now enough budget to approve this without a transfer');
  end if;
  update reservations set waiting_transfer = true where id = r.id;
  return jsonb_build_object('id', r.id);
end $$;

create function reject_over_budget(p_actor text, p_reservation text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING', 'CLOSED');
begin
  perform core_text(p_note, 'Enter a reason before rejecting');
  if r.status <> 'PENDING_APPROVAL' then
    perform fail('WRONG_STATUS', r.id || ' is already ' || r.status);
  end if;
  update reservations set status = 'RELEASED', held = 0, over = 0, waiting_transfer = false where id = r.id;
  perform add_entry(r.budget_id, r.year, 'RELEASE', r.held, r.id, a.name);
  return jsonb_build_object('id', r.id);
end $$;

/* ---------- transfers ---------- */

create function core_check_transfer(p_from text, p_to text, p_year int, p_amount numeric) returns void
language plpgsql set search_path = public, pg_temp as $$
declare s record;
begin
  if (select count(distinct company_id) from budgets where id in (p_from, p_to)) <> 1 then
    perform fail('INVALID', 'Both budgets must belong to the same company');
  end if;
  perform core_check_live(p_from, p_year);
  perform core_check_live(p_to, p_year);
  select * into s from budget_balance(p_from, p_year);
  if s.available < p_amount then
    perform fail('INSUFFICIENT', 'The source does not have enough available');
  end if;
end $$;

create function create_transfer(p_actor text, p_from text, p_to text, p_year int, p_amount numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_reason text := core_text(p_reason, 'Enter a reason');
  v_id text;
begin
  perform core_check_amount(p_amount);
  if p_from = p_to then
    perform fail('INVALID', 'Source and target must be different');
  end if;
  perform lock_year(p_year, 'OPEN');
  perform lock_budgets(array[p_from, p_to]);
  perform core_check_transfer(p_from, p_to, p_year, p_amount);
  v_id := 'TRF-' || to_char(nextval('transfer_no'), 'FM9999999000');
  insert into transfers (id, from_budget_id, to_budget_id, year, amount, reason, requested_by)
  values (v_id, p_from, p_to, p_year, p_amount, v_reason, a.name);
  return jsonb_build_object('id', v_id);
end $$;

create function approve_transfer(p_actor text, p_transfer text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  v_note text := core_text(p_note, null);
  t transfers := core_lock_transfer(p_transfer, 'OPEN');
begin
  perform core_check_transfer(t.from_budget_id, t.to_budget_id, t.year, t.amount);
  update transfers set status = 'APPROVED', decided_by = a.name, decided_at = now(), decision_note = v_note where id = t.id;
  perform add_entry(t.from_budget_id, t.year, 'TRANSFER_OUT', t.amount, t.id, a.name);
  perform add_entry(t.to_budget_id, t.year, 'TRANSFER_IN', t.amount, t.id, a.name);
  return jsonb_build_object('id', t.id);
end $$;

create function reject_transfer(p_actor text, p_transfer text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  v_note text := core_text(p_note, 'Enter a reason before rejecting');
  t transfers := core_lock_transfer(p_transfer, 'OPEN', 'CLOSING', 'CLOSED');
begin
  update transfers set status = 'REJECTED', decided_by = a.name, decided_at = now(), decision_note = v_note where id = t.id;
  return jsonb_build_object('id', t.id);
end $$;

/* ---------- fiscal years ---------- */

create function set_year_status(p_actor text, p_year int, p_status text, p_ack boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  s text;
  n int;
begin
  -- Waits for every running change in this year, because those hold a share lock.
  select status into s from fiscal_years where year = p_year for update;
  if s is null then
    perform fail('NOT_FOUND', 'Fiscal year ' || coalesce(p_year::text, '') || ' does not exist');
  elsif (s, p_status) not in (('OPEN', 'CLOSING'), ('CLOSING', 'CLOSED')) or p_status is null then
    perform fail('WRONG_STATUS', p_year || ' is ' || s || ' and cannot change to ' || coalesce(p_status, 'nothing'));
  end if;
  if p_status = 'CLOSED' and not coalesce(p_ack, false) then
    select count(*) into n from reservations where year = p_year and status in ('HELD', 'PENDING_APPROVAL');
    if n > 0 then
      perform fail('INVALID', n || ' reservations are still open. Release them, or confirm manual handling, before closing.');
    end if;
  end if;
  update fiscal_years set status = p_status where year = p_year;
  return jsonb_build_object('year', p_year, 'status', p_status);
end $$;

/* ---------- privileges ---------- */

do $$
declare
  f record;
  api text[] := array['create_budget', 'update_budget', 'set_budget_amount', 'set_budget_end', 'reserve_budget', 'settle_reservation',
    'release_reservation', 'approve_over_budget', 'request_transfer_for', 'reject_over_budget', 'create_transfer', 'approve_transfer',
    'reject_transfer', 'set_year_status'];
begin
  for f in select oid::regprocedure as sig, proname from pg_proc
    where pronamespace = 'public'::regnamespace and (proname = any (api) or starts_with(proname, 'core_')) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname = any (api) then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;
