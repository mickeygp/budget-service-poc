-- procureApp: purchase requests, orders and goods receipts around the Budget Service.
-- They will become separate programs. The Process part therefore has its own tables without foreign keys
-- to the budget tables, and it uses the Budget Service only through reserve_budget, release_reservation,
-- set_reservation_ref and reservation_state.

/* ========== Budget Service ========== */

/* ---------- a provider that signs in as itself ---------- */

alter table actors drop constraint actors_role_check;
alter table actors add constraint actors_role_check
  check (role in ('accounting', 'manager', 'owner', 'approver', 'viewer', 'procurement', 'provider'));

-- True when the provider itself made the reservation. Then only the provider may change or release it.
alter table reservations add column managed boolean not null default false;

-- Document numbers of the provider, such as an order, with the amount it expects. The Budget Service only shows them.
create table reservation_refs (
  reservation_id text not null references reservations on delete cascade,
  ref text not null check (ref <> ''),
  amount numeric(18, 2) not null check (amount > 0),
  primary key (reservation_id, ref)
);
alter table reservation_refs enable row level security;
revoke all on reservation_refs from public, anon, authenticated, service_role;

create function core_check_managed(p_actor actors, r reservations) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if r.managed and p_actor.role <> 'provider' then
    perform fail('FORBIDDEN', r.id || ' is managed by ' || r.source_system || '. Change or close it there.');
  end if;
end $$;

-- As in 0008, and a provider may reserve as itself.
create or replace function reserve_budget(p_actor text, p_requester text, p_budget text, p_year int, p_amount numeric, p_source_system text, p_source_ref text,
  p_type text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner', 'provider');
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
  insert into reservations (id, budget_id, year, amount, held, over, status, source_system, source_ref, requester, type, note, managed)
  values ('RSV-' || nextval('reservation_no'), p_budget, p_year, p_amount, v_held, p_amount - v_held,
    case when v_held < p_amount then 'PENDING_APPROVAL' else 'HELD' end, v_sys, v_ref, p_requester, v_type, v_note, a.role = 'provider')
  returning * into r;
  perform add_entry(p_budget, p_year, 'RESERVE', v_held, r.id, v_sys, v_note);
  return jsonb_build_object('id', r.id, 'held', r.held, 'over', r.over, 'status', r.status, 'duplicate', false);
end $$;

-- As in 0010, and only the provider releases what it manages.
create or replace function release_reservation(p_actor text, p_reservation text, p_provider text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner', 'provider');
  -- No provider: someone released it by hand.
  v_by text := coalesce(nullif(core_text(p_provider, null), ''), a.name);
  v_note text := nullif(core_text(p_note, null), '');
  -- Not confirmed yet: the POC also releases in a CLOSED year.
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING', 'CLOSED');
begin
  perform core_check_own(a, r.requester);
  perform core_check_managed(a, r);
  if r.status not in ('HELD', 'PENDING_APPROVAL') then
    perform fail('WRONG_STATUS', r.id || ' is ' || r.status);
  end if;
  return jsonb_build_object('id', r.id, 'released', r.held, 'status', core_end_reservation(r, v_by, v_note));
end $$;

-- As in 0010, and only the provider changes what it manages.
create or replace function update_reservation(p_actor text, p_reservation text, p_amount numeric,
  p_provider text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting', 'owner', 'provider');
  v_by text := coalesce(nullif(core_text(p_provider, null), ''), a.name);
  v_note text := nullif(core_text(p_note, null), '');
  r reservations := core_lock_reservation(p_reservation, 'OPEN', 'CLOSING');
  v_used numeric := coalesce(r.actual, 0);
  s record;
  v_move numeric;
  v_over numeric;
begin
  perform core_check_own(a, r.requester);
  perform core_check_managed(a, r);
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

-- p_amount null removes the document number again.
create function set_reservation_ref(p_actor text, p_reservation text, p_ref text, p_amount numeric) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'provider');
  v_ref text := core_text(p_ref, 'Enter a reference');
begin
  if not exists (select 1 from reservations where id = p_reservation) then
    perform fail('NOT_FOUND', 'Reservation not found');
  elsif p_amount is null then
    delete from reservation_refs where reservation_id = p_reservation and ref = v_ref;
  else
    insert into reservation_refs (reservation_id, ref, amount) values (p_reservation, v_ref, p_amount)
    on conflict (reservation_id, ref) do update set amount = excluded.amount;
  end if;
end $$;

-- What a provider may read about its request.
create function reservation_state(p_reservation text, out status text, out used numeric, out held numeric)
language sql stable set search_path = public, pg_temp as $$
  select r.status, coalesce(r.actual, 0), r.held from reservations r where r.id = p_reservation
$$;

/* ---------- one invoice for several reservations ---------- */

create table erp_invoice_matches (
  invoice_id text not null references erp_invoices on delete cascade,
  reservation_id text not null references reservations,
  amount numeric(18, 2) not null check (amount > 0),
  primary key (invoice_id, reservation_id)
);
create index erp_invoice_matches_reservation on erp_invoice_matches (reservation_id);
alter table erp_invoice_matches enable row level security;
revoke all on erp_invoice_matches from public, anon, authenticated, service_role;

insert into erp_invoice_matches select id, reservation_id, amount from erp_invoices where reservation_id is not null;
-- This also drops the check that compared the three columns.
alter table erp_invoices drop column reservation_id;
alter table erp_invoices add constraint erp_invoices_matched check ((matched_by is null) = (matched_at is null));

-- p_parts: [{r, amt, held}]. held is what was still reserved on the screen. The parts add up to the invoice.
drop function match_invoice(text, text, text, numeric);
create function match_invoice(p_actor text, p_invoice text, p_parts jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_ids text[];
  v_year int;
  v_sum numeric := 0;
  i erp_invoices;
  x record;
begin
  if coalesce(jsonb_typeof(p_parts), '') <> 'array' or jsonb_array_length(p_parts) = 0 then
    perform fail('INVALID', 'Select a reservation');
  end if;
  select array_agg(distinct v ->> 'r') into v_ids from jsonb_array_elements(p_parts) v;
  if cardinality(v_ids) <> jsonb_array_length(p_parts) then
    perform fail('INVALID', 'Select each reservation once');
  elsif (select count(*) from reservations where id = any (v_ids)) <> cardinality(v_ids) then
    perform fail('NOT_FOUND', 'Reservation not found');
  end if;
  for v_year in select distinct year from reservations where id = any (v_ids) order by 1 loop
    perform lock_year(v_year, 'OPEN', 'CLOSING');
  end loop;
  perform lock_budgets(array(select distinct budget_id from reservations where id = any (v_ids)));
  perform 1 from reservations where id = any (v_ids) order by id for update;
  select * into i from erp_invoices where id = p_invoice for update;
  if i.id is null then
    perform fail('NOT_FOUND', 'Invoice not found');
  elsif i.matched_at is not null then
    perform fail('WRONG_STATUS', i.number || ' is already matched');
  end if;
  for x in
    select r.id, r.budget_id, r.year, r.status, r.held, (v ->> 'amt')::numeric as amt, (v ->> 'held')::numeric as expected,
      b.company_id = i.company_id and g.source = i.source as fits
    from jsonb_array_elements(p_parts) v
    join reservations r on r.id = v ->> 'r'
    join budgets b on b.id = r.budget_id
    join gl_accounts g on g.id = b.gl_account_id
    order by r.id
  loop
    perform core_check_amount(x.amt);
    if x.status <> 'HELD' then
      perform fail('WRONG_STATUS', x.id || ' is ' || x.status);
    elsif not x.fits then
      perform fail('INVALID', 'The company and G/L source of the invoice and the budget must be the same');
    elsif x.held <> x.expected then
      perform fail('STALE', 'The reserved amount changed. Check it before matching.');
    elsif x.amt > x.held then
      -- Open question 1 in CLAUDE.md: the POC refuses an actual above the reserved amount.
      perform fail('INVALID', 'The invoice is higher than what is still reserved. The rule for this case is not decided yet.');
    end if;
    v_sum := v_sum + x.amt;
    insert into erp_invoice_matches (invoice_id, reservation_id, amount) values (i.id, x.id, x.amt);
    update reservations set held = held - x.amt, actual = coalesce(actual, 0) + x.amt where id = x.id;
    perform add_entry(x.budget_id, x.year, 'CONSUME', x.amt, x.id, i.source, 'Invoice ' || i.number);
  end loop;
  if v_sum <> i.amount then
    perform fail('INVALID', 'The parts must add up to the invoice amount');
  end if;
  update erp_invoices set matched_by = a.name, matched_at = now() where id = i.id;
  return jsonb_build_object('id', i.id, 'parts', (
    select jsonb_agg(jsonb_build_object('r', r.id, 'used', r.actual, 'held', r.held) order by r.id) from reservations r where r.id = any (v_ids)));
end $$;

-- The whole invoice waits again. Closed requests open again, with what they gave back at the end.
create or replace function unmatch_invoice(p_actor text, p_invoice text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'accounting');
  v_reason text := core_text(p_reason, 'Enter a reason');
  v_ids text[];
  v_year int;
  v_back numeric;
  i erp_invoices;
  x record;
  s record;
begin
  if not exists (select 1 from erp_invoices where id = p_invoice) then
    perform fail('NOT_FOUND', 'Invoice not found');
  end if;
  select array_agg(reservation_id order by reservation_id) into v_ids from erp_invoice_matches where invoice_id = p_invoice;
  if v_ids is null then
    perform fail('WRONG_STATUS', 'This invoice is not matched');
  end if;
  for v_year in select distinct year from reservations where id = any (v_ids) order by 1 loop
    perform lock_year(v_year, 'OPEN', 'CLOSING');
  end loop;
  perform lock_budgets(array(select distinct budget_id from reservations where id = any (v_ids)));
  perform 1 from reservations where id = any (v_ids) order by id for update;
  select * into i from erp_invoices where id = p_invoice for update;
  if v_ids is distinct from (select array_agg(reservation_id order by reservation_id) from erp_invoice_matches where invoice_id = p_invoice) then
    perform fail('STALE', 'Someone changed this match first');
  end if;
  for x in
    select r.*, m.amount as part from erp_invoice_matches m join reservations r on r.id = m.reservation_id where m.invoice_id = i.id order by r.id
  loop
    v_back := 0;
    if x.status = 'SETTLED' then
      v_back := x.amount - x.actual;
      select * into s from budget_balance(x.budget_id, x.year);
      if v_back > greatest(s.available, 0) then
        perform fail('INSUFFICIENT', 'What ' || x.id || ' returned is already in use, so it cannot be opened again');
      end if;
      perform add_entry(x.budget_id, x.year, 'RESERVE', v_back, x.id, a.name, 'Opened again');
    end if;
    perform add_entry(x.budget_id, x.year, 'CONSUME', -x.part, x.id, a.name, 'Undo invoice ' || i.number || ': ' || v_reason);
    update reservations set status = case when x.status = 'SETTLED' then 'HELD' else x.status end,
      held = x.held + v_back + x.part, actual = nullif(x.actual - x.part, 0)
    where id = x.id;
  end loop;
  delete from erp_invoice_matches where invoice_id = i.id;
  update erp_invoices set matched_by = null, matched_at = null where id = i.id;
  return jsonb_build_object('id', i.id, 'reservations', to_jsonb(v_ids));
end $$;

/* ========== Process ========== */

create sequence purchase_request_no;
create sequence purchase_order_no;
create sequence goods_receipt_no;

create table purchase_requests (
  id text primary key,
  year int not null,
  department_id text not null, -- of the requester
  requester text not null,
  title text not null check (title <> ''),
  vendor text not null check (vendor <> ''),
  needed_on date,
  note text,
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'APPROVED', 'REJECTED')),
  submitted_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  decision_note text,
  seq bigint generated always as identity,
  check ((status = 'SUBMITTED') = (decided_at is null))
);

-- One reservation per line, because lines can use different budgets and go to different orders.
create table purchase_request_lines (
  id text primary key, -- also the provider ID in the Budget Service
  request_id text not null references purchase_requests on delete cascade,
  item text not null check (item <> ''),
  qty int not null check (qty > 0),
  price numeric(18, 2) not null check (price > 0), -- with VAT
  budget_id text not null,
  company text not null, -- company and source decide which lines fit in one order
  source text not null,
  reservation_id text not null unique,
  dropped int not null default 0 check (dropped between 0 and qty), -- will not be ordered
  drop_note text,
  seq bigint generated always as identity
);

create table purchase_orders (
  id text primary key,
  vendor text not null,
  company text not null,
  source text not null,
  status text not null default 'ISSUED' check (status in ('ISSUED', 'SENT', 'CLOSED', 'CANCELLED')),
  issued_by text not null,
  issued_at timestamptz not null default now(),
  sent_at timestamptz,
  ended_by text,
  ended_at timestamptz,
  end_note text,
  seq bigint generated always as identity,
  check ((status in ('CLOSED', 'CANCELLED')) = (ended_at is not null))
);

create table purchase_order_lines (
  id text primary key,
  order_id text not null references purchase_orders on delete cascade,
  request_line_id text not null references purchase_request_lines,
  qty int not null check (qty > 0),
  price numeric(18, 2) not null check (price > 0),
  seq bigint generated always as identity,
  unique (order_id, request_line_id)
);
create index purchase_order_lines_request on purchase_order_lines (request_line_id);

create table goods_receipts (
  id text primary key,
  order_id text not null references purchase_orders on delete cascade,
  received_by text not null,
  received_at timestamptz not null default now(),
  note text,
  seq bigint generated always as identity
);

create table goods_receipt_lines (
  receipt_id text not null references goods_receipts on delete cascade,
  order_line_id text not null references purchase_order_lines on delete cascade,
  qty int not null check (qty > 0),
  primary key (receipt_id, order_line_id)
);

do $$
declare t text;
begin
  foreach t in array array['purchase_requests', 'purchase_request_lines', 'purchase_orders', 'purchase_order_lines', 'goods_receipts', 'goods_receipt_lines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated, service_role', t);
  end loop;
  foreach t in array array['purchase_request_no', 'purchase_order_no', 'goods_receipt_no'] loop
    execute format('revoke all on sequence %I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

/* ---------- helpers ---------- */

-- A whole number above 0, or an error. p_value comes from the browser.
create function process_qty(p_value jsonb) returns int language plpgsql set search_path = public, pg_temp as $$
declare n numeric := case when jsonb_typeof(p_value) = 'number' then (p_value #>> '{}')::numeric end;
begin
  if n is null or n <= 0 or n > 1000000 or n <> trunc(n) then
    perform fail('INVALID', 'Enter a whole quantity above 0');
  end if;
  return n::int;
end $$;

create function process_price(p_value jsonb) returns numeric language plpgsql set search_path = public, pg_temp as $$
declare n numeric := case when jsonb_typeof(p_value) = 'number' then (p_value #>> '{}')::numeric end;
begin
  perform core_check_amount(n);
  return n;
end $$;

create function process_check_lines(p_lines jsonb) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(jsonb_typeof(p_lines), '') <> 'array' or jsonb_array_length(p_lines) not between 1 and 50 then
    perform fail('INVALID', 'Add 1 to 50 lines');
  end if;
end $$;

-- What can still go to an order. A cancelled order gives its quantity back, a closed one does not.
create function process_left(p_line text) returns int language sql stable set search_path = public, pg_temp as $$
  select l.qty - l.dropped - coalesce((
    select sum(x.qty)::int from purchase_order_lines x join purchase_orders o on o.id = x.order_id
    where x.request_line_id = l.id and o.status <> 'CANCELLED'), 0)
  from purchase_request_lines l where l.id = p_line
$$;

create function process_received(p_order_line text) returns int language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(qty), 0)::int from goods_receipt_lines where order_line_id = p_order_line
$$;

create function process_lock_order(p_order text, variadic p_status text[]) returns purchase_orders
language plpgsql set search_path = public, pg_temp as $$
declare
  o purchase_orders;
begin
  -- Request lines before the order, everywhere.
  perform 1 from purchase_request_lines where id in (select request_line_id from purchase_order_lines where order_id = p_order) order by id for update;
  select * into o from purchase_orders where id = p_order for update;
  if o.id is null then
    perform fail('NOT_FOUND', 'Purchase order not found');
  elsif not o.status = any (p_status) then
    perform fail('WRONG_STATUS', o.id || ' is ' || o.status);
  end if;
  return o;
end $$;

-- Gives back the budget of the lines that have nothing left to order and no open order. Returns the total.
create function process_finish(p_lines text[], p_note text) returns numeric language plpgsql set search_path = public, pg_temp as $$
declare
  l record;
  s record;
  v_total numeric := 0;
begin
  for l in select id, reservation_id from purchase_request_lines where id = any (p_lines) order by budget_id, id loop
    select * into s from reservation_state(l.reservation_id);
    if process_left(l.id) = 0 and s.status in ('HELD', 'PENDING_APPROVAL') and not exists (
      select 1 from purchase_order_lines x join purchase_orders o on o.id = x.order_id
      where x.request_line_id = l.id and o.status in ('ISSUED', 'SENT')
    ) then
      v_total := v_total + (release_reservation('procure-app', l.reservation_id, 'ProcureApp', left(p_note, 500)) ->> 'released')::numeric;
    end if;
  end loop;
  return v_total;
end $$;

/* ---------- purchase requests ---------- */

-- p_lines: [{item, qty, price, b}]. Every line is reserved, or none is.
create function submit_purchase_request(p_actor text, p_title text, p_vendor text, p_year int, p_needed date, p_note text, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'owner');
  v_title text := core_text(p_title, 'Enter a title');
  v_vendor text := core_text(p_vendor, 'Select a vendor');
  v_note text := nullif(core_text(p_note, null), '');
  v_dep text;
  v_id text;
  v_line text;
  v_qty int;
  v_price numeric;
  v_res jsonb;
  v_done jsonb := '{}';
  v_over numeric := 0;
  x record;
begin
  perform process_check_lines(p_lines);
  select department_id into v_dep from people where name = a.name;
  if v_dep is null then
    perform fail('FORBIDDEN', 'Only a person in a department can request');
  end if;
  v_id := 'PR-' || lpad(nextval('purchase_request_no')::text, 4, '0');
  -- Reserved in the order of the budgets, so two requests never wait for each other.
  for x in select v, i from jsonb_array_elements(p_lines) with ordinality t (v, i) order by v ->> 'b', i loop
    perform core_text(x.v ->> 'item', 'Enter an item on every line');
    v_qty := process_qty(x.v -> 'qty');
    v_price := process_price(x.v -> 'price');
    v_line := v_id || '-' || x.i;
    v_res := reserve_budget('procure-app', a.name, x.v ->> 'b', p_year, v_qty * v_price, 'ProcureApp', v_line, 'Purchase Request', v_title);
    v_done := v_done || jsonb_build_object(x.i::text, v_res ->> 'id');
    v_over := v_over + (v_res ->> 'over')::numeric;
  end loop;
  insert into purchase_requests (id, year, department_id, requester, title, vendor, needed_on, note)
  values (v_id, p_year, v_dep, a.name, v_title, v_vendor, p_needed, v_note);
  insert into purchase_request_lines (id, request_id, item, qty, price, budget_id, company, source, reservation_id)
  select v_id || '-' || i, v_id, btrim(v ->> 'item'), (v ->> 'qty')::numeric::int, (v ->> 'price')::numeric, b.id, c.name, g.source, v_done ->> i::text
  from jsonb_array_elements(p_lines) with ordinality t (v, i)
  join budgets b on b.id = v ->> 'b' join companies c on c.id = b.company_id join gl_accounts g on g.id = b.gl_account_id
  order by i;
  return jsonb_build_object('id', v_id, 'over', v_over);
end $$;

create function process_decide(p_actor text, p_request text) returns purchase_requests language plpgsql set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'manager');
  r purchase_requests;
begin
  perform 1 from purchase_request_lines where request_id = p_request order by id for update;
  select * into r from purchase_requests where id = p_request for update;
  if r.id is null then
    perform fail('NOT_FOUND', 'Purchase request not found');
  elsif not exists (select 1 from actor_scopes where actor_id = a.id and department_id = r.department_id) then
    perform fail('FORBIDDEN', 'This request belongs to another department');
  elsif r.requester = a.name then
    perform fail('FORBIDDEN', 'Someone else must decide your request');
  elsif r.status <> 'SUBMITTED' then
    perform fail('WRONG_STATUS', r.id || ' is already ' || r.status);
  end if;
  return r;
end $$;

create function approve_purchase_request(p_actor text, p_request text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := nullif(core_text(p_note, null), '');
  r purchase_requests := process_decide(p_actor, p_request);
begin
  update purchase_requests set status = 'APPROVED', decided_by = (select name from actors where id = p_actor), decided_at = now(), decision_note = v_note
  where id = r.id;
  return jsonb_build_object('id', r.id);
end $$;

create function reject_purchase_request(p_actor text, p_request text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := core_text(p_note, 'Enter a reason before rejecting');
  r purchase_requests := process_decide(p_actor, p_request);
begin
  update purchase_requests set status = 'REJECTED', decided_by = (select name from actors where id = p_actor), decided_at = now(), decision_note = v_note
  where id = r.id;
  update purchase_request_lines set dropped = qty, drop_note = v_note where request_id = r.id;
  return jsonb_build_object('id', r.id, 'returned',
    process_finish(array(select id from purchase_request_lines where request_id = r.id), r.id || ' rejected: ' || v_note));
end $$;

-- Cancels what is not ordered yet. With nothing left it only returns the budget, for a request that an undone match opened again.
create function drop_purchase_line(p_actor text, p_line text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'procurement');
  v_note text := core_text(p_note, 'Enter a reason');
  v_left int;
  v_back numeric;
  l purchase_request_lines;
begin
  select * into l from purchase_request_lines where id = p_line for update;
  if l.id is null then
    perform fail('NOT_FOUND', 'Request line not found');
  elsif (select status from purchase_requests where id = l.request_id) <> 'APPROVED' then
    perform fail('WRONG_STATUS', l.request_id || ' is not approved');
  end if;
  v_left := process_left(l.id);
  if v_left > 0 then
    update purchase_request_lines set dropped = dropped + v_left, drop_note = v_note where id = l.id;
  end if;
  v_back := process_finish(array[l.id], v_note);
  if v_left = 0 and v_back = 0 then
    perform fail('WRONG_STATUS', 'Nothing is left to cancel on ' || l.id);
  end if;
  return jsonb_build_object('id', l.id, 'dropped', v_left, 'returned', v_back);
end $$;

/* ---------- purchase orders ---------- */

-- p_lines: [{l, qty, price}]. l is a request line. The reserved amount does not change.
create function issue_purchase_order(p_actor text, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'procurement');
  v_ids text[];
  v_id text;
  v_qty int;
  v_price numeric;
  v_groups int;
  x record;
begin
  perform process_check_lines(p_lines);
  select array_agg(distinct v ->> 'l') into v_ids from jsonb_array_elements(p_lines) v;
  if cardinality(v_ids) <> jsonb_array_length(p_lines) then
    perform fail('INVALID', 'Use each request line once in an order');
  end if;
  perform 1 from purchase_request_lines where id = any (v_ids) order by id for update;
  if (select count(*) from purchase_request_lines where id = any (v_ids)) <> cardinality(v_ids) then
    perform fail('NOT_FOUND', 'Request line not found');
  end if;
  select count(distinct (r.vendor, l.company, l.source)) into v_groups
  from purchase_request_lines l join purchase_requests r on r.id = l.request_id where l.id = any (v_ids);
  if v_groups <> 1 then
    perform fail('INVALID', 'One order needs the same vendor, company and G/L source on every line');
  end if;
  v_id := 'PO-' || lpad(nextval('purchase_order_no')::text, 4, '0');
  insert into purchase_orders (id, vendor, company, source, issued_by)
  select v_id, r.vendor, l.company, l.source, a.name
  from purchase_request_lines l join purchase_requests r on r.id = l.request_id where l.id = v_ids[1];
  for x in
    select v, i, l.id, l.price, l.reservation_id, r.id as request, r.status
    from jsonb_array_elements(p_lines) with ordinality t (v, i)
    join purchase_request_lines l on l.id = v ->> 'l' join purchase_requests r on r.id = l.request_id order by i
  loop
    v_qty := process_qty(x.v -> 'qty');
    v_price := process_price(x.v -> 'price');
    if x.status <> 'APPROVED' then
      perform fail('WRONG_STATUS', x.request || ' is not approved');
    elsif (select status from reservation_state(x.reservation_id)) <> 'HELD' then
      perform fail('WRONG_STATUS', 'The budget of ' || x.id || ' is not reserved in full');
    elsif v_qty > process_left(x.id) then
      perform fail('INVALID', x.id || ' has only ' || process_left(x.id) || ' left to order');
    elsif v_price > x.price then
      perform fail('INVALID', 'The price of ' || x.id || ' is higher than the request. Cancel the line and send a new request.');
    end if;
    insert into purchase_order_lines (id, order_id, request_line_id, qty, price) values (v_id || '-' || x.i, v_id, x.id, v_qty, v_price);
    perform set_reservation_ref('procure-app', x.reservation_id, v_id, v_qty * v_price);
  end loop;
  return jsonb_build_object('id', v_id);
end $$;

create function send_purchase_order(p_actor text, p_order text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'procurement');
  o purchase_orders := process_lock_order(p_order, 'ISSUED');
begin
  update purchase_orders set status = 'SENT', sent_at = now() where id = o.id;
  return jsonb_build_object('id', o.id);
end $$;

create function cancel_purchase_order(p_actor text, p_order text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'procurement');
  v_note text := core_text(p_note, 'Enter a reason before cancelling');
  o purchase_orders := process_lock_order(p_order, 'ISSUED', 'SENT');
  x record;
begin
  if exists (select 1 from goods_receipts where order_id = o.id) then
    perform fail('WRONG_STATUS', o.id || ' already has a goods receipt. Close it instead.');
  end if;
  update purchase_orders set status = 'CANCELLED', ended_by = a.name, ended_at = now(), end_note = v_note where id = o.id;
  for x in
    select l.reservation_id from purchase_order_lines p join purchase_request_lines l on l.id = p.request_line_id where p.order_id = o.id
  loop
    perform set_reservation_ref('procure-app', x.reservation_id, o.id, null);
  end loop;
  return jsonb_build_object('id', o.id);
end $$;

-- p_lines: [{l, qty}]. l is an order line. An owner receives only what they requested, Procurement receives for anyone.
create function receive_goods(p_actor text, p_order text, p_lines jsonb, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'owner', 'procurement');
  v_note text := nullif(core_text(p_note, null), '');
  o purchase_orders := process_lock_order(p_order, 'SENT');
  v_id text;
  v_qty int;
  v_out int;
  v_full boolean;
  x record;
  k purchase_order_lines;
begin
  perform process_check_lines(p_lines);
  v_id := 'GR-' || lpad(nextval('goods_receipt_no')::text, 4, '0');
  insert into goods_receipts (id, order_id, received_by, note) values (v_id, o.id, a.name, v_note);
  for x in select v from jsonb_array_elements(p_lines) v loop
    select * into k from purchase_order_lines where id = x.v ->> 'l' and order_id = o.id;
    if k.id is null then
      perform fail('NOT_FOUND', 'Order line not found');
    elsif a.role = 'owner' and a.name is distinct from (
      select r.requester from purchase_request_lines l join purchase_requests r on r.id = l.request_id where l.id = k.request_line_id
    ) then
      perform fail('FORBIDDEN', k.id || ' was requested by someone else');
    end if;
    v_qty := process_qty(x.v -> 'qty');
    -- Counts this receipt too, so a line that comes twice cannot go over.
    v_out := k.qty - process_received(k.id);
    if v_qty > v_out then
      perform fail('INVALID', k.id || ' has only ' || v_out || ' left to receive');
    end if;
    insert into goods_receipt_lines (receipt_id, order_line_id, qty) values (v_id, k.id, v_qty)
    on conflict (receipt_id, order_line_id) do update set qty = goods_receipt_lines.qty + excluded.qty;
  end loop;
  select bool_and(process_received(id) = qty) into v_full from purchase_order_lines where order_id = o.id;
  return jsonb_build_object('id', v_id, 'full', v_full);
end $$;

-- True when everything arrived and the invoices cover what arrived.
create function process_complete(p_order text) returns boolean language sql stable set search_path = public, pg_temp as $$
  select bool_and(process_received(p.id) = p.qty and (select used from reservation_state(l.reservation_id)) >= (
    select sum(process_received(x.id) * x.price) from purchase_order_lines x where x.request_line_id = l.id))
  from purchase_order_lines p join purchase_request_lines l on l.id = p.request_line_id where p.order_id = p_order
$$;

create function close_purchase_order(p_actor text, p_order text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a actors := require_role(p_actor, 'procurement');
  v_note text := nullif(core_text(p_note, null), '');
  o purchase_orders := process_lock_order(p_order, 'SENT');
begin
  if v_note is null and not process_complete(o.id) then
    perform fail('INVALID', 'Not everything is received and invoiced. Enter a reason to close it anyway.');
  end if;
  update purchase_orders set status = 'CLOSED', ended_by = a.name, ended_at = now(), end_note = v_note where id = o.id;
  return jsonb_build_object('id', o.id, 'returned',
    process_finish(array(select request_line_id from purchase_order_lines where order_id = o.id), o.id || ' closed' || coalesce(': ' || v_note, '')));
end $$;

/* ========== snapshot and sample data ========== */

drop function get_snapshot();
create function get_snapshot() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select s || jsonb_build_object(
    'resv', (
      select coalesce(jsonb_agg(v || jsonb_strip_nulls(jsonb_build_object('mgd', nullif(r.managed, false), 'refs', (
        select jsonb_agg(jsonb_build_object('ref', f.ref, 'amt', f.amount) order by f.ref) from reservation_refs f where f.reservation_id = r.id))) order by i), '[]')
      from jsonb_array_elements(s -> 'resv') with ordinality t (v, i) join reservations r on r.id = v ->> 'id'),
    'invs', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', i.id, 'co', c.name, 'sys', i.source, 'ext', i.external_id, 'no', i.number, 'vendor', i.vendor, 'on', i.invoice_date::text,
        'amt', i.amount, 'ref', i.reference, 'by', i.matched_by, 'at', ts(i.matched_at), 'm', (
          select jsonb_agg(jsonb_build_object('r', m.reservation_id, 'amt', m.amount) order by m.reservation_id)
          from erp_invoice_matches m where m.invoice_id = i.id))) order by i.seq), '[]')
      from erp_invoices i join companies c on c.id = i.company_id),
    'prs', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'y', p.year, 'co', c.name, 'dept', d.code, 'by', p.requester, 'title', p.title, 'vendor', p.vendor, 'need', p.needed_on::text,
        'note', p.note, 'st', p.status, 'at', ts(p.submitted_at), 'dBy', p.decided_by, 'dAt', ts(p.decided_at), 'dNote', p.decision_note,
        'lines', (
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'item', l.item, 'qty', l.qty, 'price', l.price, 'b', l.budget_id,
            'co', l.company, 'src', l.source, 'r', l.reservation_id, 'drop', nullif(l.dropped, 0), 'why', l.drop_note)) order by l.seq)
          from purchase_request_lines l where l.request_id = p.id))) order by p.seq desc), '[]')
      from purchase_requests p join departments d on d.id = p.department_id join companies c on c.id = d.company_id),
    'pos', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', o.id, 'vendor', o.vendor, 'co', o.company, 'src', o.source, 'st', o.status, 'by', o.issued_by, 'at', ts(o.issued_at),
        'sAt', ts(o.sent_at), 'dBy', o.ended_by, 'dAt', ts(o.ended_at), 'dNote', o.end_note,
        'lines', (
          select jsonb_agg(jsonb_build_object('id', x.id, 'l', x.request_line_id, 'qty', x.qty, 'price', x.price) order by x.seq)
          from purchase_order_lines x where x.order_id = o.id))) order by o.seq desc), '[]')
      from purchase_orders o),
    'grs', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', g.id, 'po', g.order_id, 'by', g.received_by, 'at', ts(g.received_at), 'note', g.note,
        'lines', (
          select jsonb_agg(jsonb_build_object('l', x.order_line_id, 'qty', x.qty) order by x.order_line_id)
          from goods_receipt_lines x where x.receipt_id = g.id))) order by g.seq desc), '[]')
      from goods_receipts g))
  from get_snapshot_0009() s
$$;

-- Two approved requests with one vendor, so they can be combined in an order. Their reservations were already in the sample.
alter function sample_data() rename to sample_data_0010;
create function sample_data() returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select s || jsonb_build_object(
    'actors', (s -> 'actors') || '[
      {"id": "procurement", "role": "procurement", "name": "Preecha Lertwong"},
      {"id": "procure-app", "role": "provider", "name": "ProcureApp"}]'::jsonb,
    'resv', (
      select jsonb_agg(v || case v ->> 'id' when 'RSV-2136' then '{"ref": "PR-0366-1"}' when 'RSV-2151' then '{"ref": "PR-0402-1"}' else '{}' end::jsonb order by i)
      from jsonb_array_elements(s -> 'resv') with ordinality t (v, i)),
    'prs', '[
      {"id": "PR-0366", "y": 2026, "dep": "company-a-mkt", "by": "Pakorn Wattanakul", "title": "Launch booth screens", "vendor": "Vendor A", "need": "2027-01-15",
        "at": "2026-11-04 10:20", "dBy": "Siriporn Chaiwat", "dAt": "2026-11-05 09:30",
        "item": "Display screen", "qty": 5, "price": 30000, "b": "bgt_2tr9e5cd", "r": "RSV-2136"},
      {"id": "PR-0402", "y": 2026, "dep": "company-a-it", "by": "Teerapat Sukjai", "title": "Design licenses", "vendor": "Vendor A", "need": "2027-01-10",
        "at": "2026-12-02 10:20", "dBy": "Anan Phromsiri", "dAt": "2026-12-03 14:05",
        "item": "Design license, 1 year", "qty": 10, "price": 7000, "b": "bgt_p93dz6hw", "r": "RSV-2151"}]'::jsonb)
  from sample_data_0010() s
$$;

create function process_sample_data() returns void language plpgsql set search_path = public, pg_temp as $$
begin
  insert into purchase_requests (id, year, department_id, requester, title, vendor, needed_on, status, submitted_at, decided_by, decided_at)
    select v ->> 'id', (v ->> 'y')::int, v ->> 'dep', v ->> 'by', v ->> 'title', v ->> 'vendor', (v ->> 'need')::date, 'APPROVED', bkk(v ->> 'at'),
      v ->> 'dBy', bkk(v ->> 'dAt')
    from jsonb_array_elements(sample_data() -> 'prs') with ordinality t (v, i) order by i;
  insert into purchase_request_lines (id, request_id, item, qty, price, budget_id, company, source, reservation_id)
    select v ->> 'id' || '-1', v ->> 'id', v ->> 'item', (v ->> 'qty')::int, (v ->> 'price')::numeric, v ->> 'b', 'Company A', 'D365BC', v ->> 'r'
    from jsonb_array_elements(sample_data() -> 'prs') with ordinality t (v, i) order by i;
  update reservations set managed = true where id in (select reservation_id from purchase_request_lines);
  perform setval('purchase_request_no', (select max(substr(id, 4)::int) from purchase_requests));
  perform setval('purchase_order_no', 1, false);
  perform setval('goods_receipt_no', 1, false);
end $$;

drop function reset_sample_data();
create function reset_sample_data() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('reset', 0));
  delete from purchase_orders where true;
  delete from purchase_requests where true;
  delete from erp_invoices where true;
  perform reset_sample_data_0009();
  insert into erp_invoices (id, company_id, source, external_id, number, vendor, invoice_date, amount, reference, received_at, matched_by, matched_at)
    select v ->> 'id', c.id, v ->> 'sys', v ->> 'ext', v ->> 'no', v ->> 'vendor', (v ->> 'on')::date, (v ->> 'amt')::numeric, v ->> 'ref',
      bkk(v ->> 'on'), v ->> 'by', bkk(v ->> 'at')
    from jsonb_array_elements(sample_data() -> 'invs') with ordinality t (v, i) join companies c on c.name = v ->> 'co' order by i;
  insert into erp_invoice_matches (invoice_id, reservation_id, amount)
    select v ->> 'id', v ->> 'r', (v ->> 'amt')::numeric from jsonb_array_elements(sample_data() -> 'invs') v where v ? 'r';
  perform setval('invoice_no', (select max(substr(id, 5)::int) from erp_invoices));
  perform process_sample_data();
  return '{}';
end $$;

-- A database that already has data gets the new people without a reset.
insert into actors (id, role, name)
select v ->> 'id', v ->> 'role', v ->> 'name' from jsonb_array_elements(sample_data() -> 'actors') v
where exists (select 1 from actors)
on conflict (id) do nothing;

/* ========== privileges ========== */

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    'core_check_managed', 'set_reservation_ref', 'reservation_state', 'process_qty', 'process_price', 'process_check_lines', 'process_left',
    'process_received', 'process_lock_order', 'process_finish', 'process_decide', 'process_complete', 'process_sample_data', 'sample_data')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  -- What the server may call.
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    'match_invoice', 'submit_purchase_request', 'approve_purchase_request', 'reject_purchase_request', 'drop_purchase_line',
    'issue_purchase_order', 'send_purchase_order', 'cancel_purchase_order', 'receive_goods', 'close_purchase_order', 'get_snapshot', 'reset_sample_data')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
