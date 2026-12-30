-- Actual amounts come from the ERP as invoices. Accounting matches each invoice to a reservation, and
-- one reservation can take several. What is left stays reserved until the provider that asked for it
-- closes the request, because only that provider knows whether more invoices will come.

/* ---------- reservations ---------- */

-- amount is what was requested, actual what the invoices used so far, held what is still reserved.
alter table reservations drop constraint reservations_check1;
update reservations set held = 0 where status = 'SETTLED';
alter table reservations
  add constraint reservations_actual_status check (case status when 'SETTLED' then actual is not null when 'RELEASED' then actual is null else true end),
  add constraint reservations_parts check (status in ('SETTLED', 'RELEASED') or amount = held + over + coalesce(actual, 0));

-- Undoing a match writes a negative CONSUME, because ledger entries never change.
alter table ledger_entries drop constraint ledger_entries_check;
alter table ledger_entries add constraint ledger_entries_check check (amount <> 0 and (type in ('ADJUST', 'CONSUME') or amount > 0));

create table erp_invoices (
  id text primary key,
  company_id text not null references companies,
  source text not null check (source <> ''),
  external_id text not null check (external_id <> ''), -- the ERP's own ID
  number text not null check (number <> ''),
  vendor text not null check (vendor <> ''),
  invoice_date date not null,
  amount numeric(18, 2) not null check (amount > 0), -- with VAT, before withholding tax
  reference text,
  received_at timestamptz not null default now(),
  reservation_id text references reservations,
  matched_by text,
  matched_at timestamptz,
  seq bigint generated always as identity,
  unique (source, company_id, external_id),
  check (num_nonnulls(reservation_id, matched_by, matched_at) in (0, 3))
);
create index erp_invoices_reservation on erp_invoices (reservation_id);
alter table erp_invoices enable row level security;
revoke all on erp_invoices from public, anon, authenticated, service_role;
create sequence invoice_no;
revoke all on sequence invoice_no from public, anon, authenticated, service_role;

/* ---------- invoices ---------- */

-- In the POC Accounting sends these by hand, in place of the adapter. No money moves yet.
create function receive_invoice(p_actor text, p_provider text, p_company text, p_external_id text, p_number text,
  p_vendor text, p_date date, p_amount numeric, p_reference text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_src text := core_text(p_provider, 'Select a source');
  v_ext text := core_text(p_external_id, 'Enter the ERP ID');
  v_no text := core_text(p_number, 'Enter an invoice number');
  v_vendor text := core_text(p_vendor, 'Enter a vendor');
  v_ref text := nullif(core_text(p_reference, null), '');
  v_co text;
  i erp_invoices;
begin
  select id into v_co from companies where name = p_company;
  if v_co is null then
    perform fail('INVALID', 'Select a company');
  elsif p_date is null then
    perform fail('INVALID', 'Enter the invoice date');
  end if;
  perform core_check_amount(p_amount);
  -- Two copies of one invoice wait for each other here, so the second sees the first.
  perform pg_advisory_xact_lock(hashtextextended('invoice' || chr(31) || v_src || chr(31) || v_co || chr(31) || v_ext, 0));
  select * into i from erp_invoices where source = v_src and company_id = v_co and external_id = v_ext;
  if i.id is not null then
    if (i.number, i.vendor, i.invoice_date, i.amount, i.reference) is distinct from (v_no, v_vendor, p_date, p_amount, v_ref) then
      perform fail('CONFLICT', v_src || ' ' || v_ext || ' was already received with other details');
    end if;
    return jsonb_build_object('id', i.id, 'duplicate', true);
  end if;
  insert into erp_invoices (id, company_id, source, external_id, number, vendor, invoice_date, amount, reference)
  values ('ACT-' || lpad(nextval('invoice_no')::text, 3, '0'), v_co, v_src, v_ext, v_no, v_vendor, p_date, p_amount, v_ref)
  returning * into i;
  return jsonb_build_object('id', i.id, 'duplicate', false);
end $$;

-- p_expected is what was still reserved on the screen.
create function match_invoice(p_actor text, p_invoice text, p_reservation text, p_expected numeric)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING');
  i erp_invoices;
begin
  select * into i from erp_invoices where id = p_invoice for update;
  if i.id is null then
    perform fail('NOT_FOUND', 'Invoice not found');
  elsif i.reservation_id is not null then
    perform fail('WRONG_STATUS', i.number || ' is already matched to ' || i.reservation_id);
  elsif r.status <> 'HELD' then
    perform fail('WRONG_STATUS', r.id || ' is ' || r.status);
  elsif not exists (
    select 1 from budgets b join gl_accounts g on g.id = b.gl_account_id
    where b.id = r.budget_id and b.company_id = i.company_id and g.source = i.source
  ) then
    perform fail('INVALID', 'The company and G/L source of the invoice and the budget must be the same');
  elsif r.held <> p_expected then
    perform fail('STALE', 'The reserved amount changed. Check it before matching.');
  elsif i.amount > r.held then
    -- Open question 1 in CLAUDE.md: the POC refuses an actual above the reserved amount.
    perform fail('INVALID', 'The invoice is higher than what is still reserved. The rule for this case is not decided yet.');
  end if;
  update erp_invoices set reservation_id = r.id, matched_by = a.name, matched_at = now() where id = i.id;
  update reservations set held = r.held - i.amount, actual = coalesce(r.actual, 0) + i.amount where id = r.id;
  perform add_entry(r.budget_id, r.year, 'CONSUME', i.amount, r.id, i.source, 'Invoice ' || i.number);
  return jsonb_build_object('id', i.id, 'reservation', r.id, 'used', coalesce(r.actual, 0) + i.amount, 'held', r.held - i.amount);
end $$;

-- The invoice waits again. A closed request opens again, with what it gave back at the end.
create function unmatch_invoice(p_actor text, p_invoice text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_reason text := core_text(p_reason, 'Enter a reason');
  v_id text;
  v_back numeric := 0;
  i erp_invoices;
  r reservations;
  s record;
begin
  select reservation_id into v_id from erp_invoices where id = p_invoice;
  if not found then
    perform fail('NOT_FOUND', 'Invoice not found');
  elsif v_id is null then
    perform fail('WRONG_STATUS', 'This invoice is not matched');
  end if;
  r := core_lock_reservation(v_id, 'OPEN', 'CLOSING');
  select * into i from erp_invoices where id = p_invoice for update;
  if i.reservation_id is distinct from r.id then
    perform fail('STALE', 'Someone changed this match first');
  end if;
  if r.status = 'SETTLED' then
    v_back := r.amount - r.actual;
    select * into s from budget_balance(r.budget_id, r.year);
    if v_back > greatest(s.available, 0) then
      perform fail('INSUFFICIENT', 'What ' || r.id || ' returned is already in use, so it cannot be opened again');
    end if;
    perform add_entry(r.budget_id, r.year, 'RESERVE', v_back, r.id, a.name, 'Opened again');
  end if;
  perform add_entry(r.budget_id, r.year, 'CONSUME', -i.amount, r.id, a.name, 'Undo invoice ' || i.number || ': ' || v_reason);
  update reservations set status = case when r.status = 'SETTLED' then 'HELD' else r.status end,
    held = case when r.status = 'SETTLED' then 0 else r.held end + v_back + i.amount, actual = nullif(r.actual - i.amount, 0)
  where id = r.id;
  update erp_invoices set reservation_id = null, matched_by = null, matched_at = null where id = i.id;
  return jsonb_build_object('id', i.id, 'reservation', r.id, 'held', v_back + i.amount + case when r.status = 'SETTLED' then 0 else r.held end);
end $$;

/* ---------- the functions that end or change a reservation ---------- */

-- Actual amounts come in one way only: match_invoice.
drop function settle_reservation(text, text, numeric, text, text);

-- Returns what is still reserved. After an invoice the request is SETTLED, and what never got an approval is dropped from it.
create function core_end_reservation(r reservations, p_by text, p_note text) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v_status text := case when r.actual is null then 'RELEASED' else 'SETTLED' end;
begin
  update reservations set status = v_status, held = 0, over = 0, waiting_transfer = false, note = coalesce(p_note, note),
    amount = case when r.actual is null then amount else amount - r.over end
  where id = r.id;
  perform add_entry(r.budget_id, r.year, 'RELEASE', r.held, r.id, p_by, p_note);
  return v_status;
end $$;

create or replace function release_reservation(p_actor text, p_reservation text, p_provider text default null, p_note text default null)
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
  return jsonb_build_object('id', r.id, 'released', r.held, 'status', core_end_reservation(r, v_by, v_note));
end $$;

create or replace function reject_over_budget(p_actor text, p_reservation text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'approver');
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING', 'CLOSED');
begin
  perform core_text(p_note, 'Enter a reason before rejecting');
  if r.status <> 'PENDING_APPROVAL' then
    perform fail('WRONG_STATUS', r.id || ' is already ' || r.status);
  end if;
  perform core_end_reservation(r, a.name, null);
  return jsonb_build_object('id', r.id);
end $$;

-- As in 0008, but the new total also covers what the invoices used.
create or replace function update_reservation(p_actor text, p_reservation text, p_amount numeric,
  p_provider text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner');
  v_by text := coalesce(nullif(core_text(p_provider, null), ''), a.name);
  v_note text := nullif(core_text(p_note, null), '');
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING');
  v_used numeric := coalesce(r.actual, 0);
  s record;
  v_move numeric;
  v_over numeric;
begin
  perform core_check_own(a, r.requester);
  if r.status not in ('HELD', 'PENDING_APPROVAL') then
    perform fail('WRONG_STATUS', r.id || ' is ' || r.status);
  end if;
  perform core_check_amount(p_amount);
  if p_amount < v_used then
    perform fail('INVALID', 'Invoices already used ' || to_char(v_used, 'FM999,999,999,999,990.00') || ' of this request');
  end if;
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
  update reservations set amount = p_amount, held = p_amount - v_over - v_used, over = v_over,
    status = case when v_over > 0 then 'PENDING_APPROVAL' else 'HELD' end,
    waiting_transfer = waiting_transfer and v_over > 0, note = coalesce(v_note, note)
  where id = r.id;
  return jsonb_build_object('id', r.id, 'held', p_amount - v_over - v_used, 'over', v_over);
end $$;

create or replace function approve_over_budget(p_actor text, p_reservation text, p_note text, p_expected numeric default null,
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
  update reservations set status = 'HELD', held = r.held + r.over, over = 0, waiting_transfer = false where id = r.id;
  perform add_entry(r.budget_id, r.year, 'RESERVE', r.over, r.id, a.name);
  return jsonb_build_object('id', r.id);
end $$;

/* ---------- snapshot and sample data ---------- */

alter function get_snapshot() rename to get_snapshot_0009;
create function get_snapshot() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select get_snapshot_0009() || jsonb_build_object('invs', (
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', i.id, 'co', c.name, 'sys', i.source, 'ext', i.external_id, 'no', i.number, 'vendor', i.vendor, 'on', i.invoice_date::text,
      'amt', i.amount, 'ref', i.reference, 'r', i.reservation_id, 'by', i.matched_by, 'at', ts(i.matched_at))) order by i.seq), '[]')
    from erp_invoices i join companies c on c.id = i.company_id))
$$;

alter function sample_data() rename to sample_data_0009;
create function sample_data() returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select s || jsonb_build_object(
    'resv', (
      select jsonb_agg(v || case when v ->> 'st' = 'SETTLED' then '{"held": 0}' else '{}' end::jsonb order by i)
      from jsonb_array_elements(s -> 'resv') with ordinality t (v, i)),
    'invs', '[
      {"id": "ACT-001", "co": "Company A", "sys": "D365BC", "ext": "bc_70311", "no": "INV-0940", "vendor": "Vendor D", "on": "2026-07-28", "amt": 405500, "ref": "PO-26-0098", "r": "RSV-2040", "by": "Natcha Srisuk", "at": "2026-07-31 11:20"},
      {"id": "ACT-002", "co": "Company A", "sys": "D365BC", "ext": "bc_70988", "no": "INV-2201", "vendor": "Vendor A", "on": "2026-12-10", "amt": 100000, "ref": "PO-26-0211"},
      {"id": "ACT-003", "co": "Company A", "sys": "D365BC", "ext": "bc_71020", "no": "INV-2264", "vendor": "Vendor A", "on": "2026-12-22", "amt": 95000, "ref": "PO-26-0211"},
      {"id": "ACT-004", "co": "Company B", "sys": "Peak", "ext": "pk_5521", "no": "B-3308", "vendor": "Vendor B", "on": "2026-12-18", "amt": 28500, "ref": "RSV-2148"},
      {"id": "ACT-005", "co": "Company A", "sys": "D365BC", "ext": "bc_71044", "no": "INV-0077", "vendor": "Vendor C", "on": "2026-12-23", "amt": 42000, "ref": "pr_26_0384"}
    ]'::jsonb)
  from sample_data_0009() s
$$;

alter function reset_sample_data() rename to reset_sample_data_0009;
create function reset_sample_data() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('reset', 0));
  delete from erp_invoices where true;
  perform reset_sample_data_0009();
  insert into erp_invoices (id, company_id, source, external_id, number, vendor, invoice_date, amount, reference, received_at, reservation_id, matched_by, matched_at)
    select v ->> 'id', c.id, v ->> 'sys', v ->> 'ext', v ->> 'no', v ->> 'vendor', (v ->> 'on')::date, (v ->> 'amt')::numeric, v ->> 'ref',
      bkk(v ->> 'on'), v ->> 'r', v ->> 'by', bkk(v ->> 'at')
    from jsonb_array_elements(sample_data() -> 'invs') with ordinality t (v, i) join companies c on c.name = v ->> 'co' order by i;
  perform setval('invoice_no', (select max(substr(id, 5)::int) from erp_invoices));
  return '{}';
end $$;

/* ---------- privileges ---------- */

do $$
declare f regprocedure;
begin
  foreach f in array array[
    'receive_invoice(text, text, text, text, text, text, date, numeric, text)', 'match_invoice(text, text, text, numeric)',
    'unmatch_invoice(text, text, text)', 'core_end_reservation(reservations, text, text)', 'sample_data()',
    'get_snapshot()', 'get_snapshot_0009()', 'reset_sample_data()', 'reset_sample_data_0009()']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function receive_invoice(text, text, text, text, text, text, date, numeric, text) to service_role;
grant execute on function match_invoice(text, text, text, numeric) to service_role;
grant execute on function unmatch_invoice(text, text, text) to service_role;
grant execute on function get_snapshot() to service_role;
grant execute on function reset_sample_data() to service_role;
