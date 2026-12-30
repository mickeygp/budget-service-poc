# Database contract

The browser calls Next.js Server Actions, those call Postgres functions, and after every
change the server sends back a new snapshot. Behaviour comes from `renderVals()` in
`src/BudgetApp.jsx` (as of commit `c9b14be`) and `CLAUDE.md`; this file fixes the names.

## Files

| File | Content |
|---|---|
| `supabase/migrations/0001_schema.sql` | Tables, helpers, `get_snapshot()`, privileges. Do not edit after the split. |
| `supabase/migrations/0002_sample_data.sql` | `reset_sample_data()` |
| `supabase/migrations/0003_core.sql` | Core functions |
| `supabase/migrations/0004_planning.sql` | Planning functions |
| `supabase/migrations/0005_department_from_owners.sql` | Removes the department and project attributes; managers follow the owners |
| `supabase/migrations/0006_sample_reservation_dates.sql` | Sample data: RSV-2015 is settled after it is reserved |
| `supabase/migrations/0007_pool_budgets.sql` | Pools: budgets without a G/L account, and splitting them |
| `supabase/migrations/0008_usage_source.sql` | Usage from other systems: document type, notes and changing a reserved amount |
| `supabase/migrations/0009_project_requests.sql` | Project requests, and the plan, adjustment and transfers they create |
| `supabase/migrations/0010_erp_invoices.sql` | ERP invoices: several actual amounts for one reservation |
| `supabase/migrations/0011_procure_app.sql` | procureApp: purchase requests, orders and receipts, the `procurement` role, and one invoice for several reservations |
| `tests/db/helper.js` | `freshDb()`: in-memory Postgres with all migrations. Run with `bun run test`. |

## Rules for every function

- `language plpgsql security definer set search_path = public, pg_temp`, returns `jsonb`.
- Then `revoke all on function … from public, anon, authenticated` and `grant execute … to service_role`. `foundation.test.js` checks this.
- First parameter `p_actor text`: `accounting`, `manager-mkt`, `manager-it`, `owner`, `approver`, `viewer`, `procurement` or `procure-app` (role `provider`, used only inside the database by the Process functions). Start with `require_role(p_actor, …)`; use the returned `name` as the person in the ledger and decisions. Managers are limited to `actor_scopes`.
- Lock in this order: `lock_year()`, `lock_budgets()`, the document row (`for update`). The Process functions lock purchase request lines (by ID), then the request or order, then what the Budget Service locks. Check status and balances only after locking.
- Money moves only through `add_entry()`. Amounts must be positive unless stated, with at most 2 decimals.
- Business errors use `fail(code, message)`. The message is English and shown to the user.
- Dates use `now()`.

Error codes: `FORBIDDEN`, `NOT_FOUND`, `INVALID`, `NAME_TAKEN`, `LOCKED` (field locked because the budget is used), `YEAR_NOT_OPEN`, `INSUFFICIENT`, `WRONG_STATUS`, `STALE` (someone changed it first), `CONFLICT` (this provider ID is already used for another request), `IN_USE`, `IMMUTABLE`.

## Read and reset

| Function | Returns |
|---|---|
| `get_snapshot()` | `{budgets, ledger, resv, invs, transfers, splits, projects, plans, adjs, adefs, years, prs, pos, grs}`: same shape as the old `seed()`; see `tests/db/fixtures/seed.json`. `done` is not included: it stays in browser state. |
| `reset_sample_data()` | `{}`. No actor. Waits for running changes; `require_role` holds the shared side of that lock. |

Owners are `[{t: 'person'|'department'|'company', n}]`, attributes `[{k, v}]`, a G/L account is `Company A|D365BC:10100`, a department is `MKT, Company A`.

A pool has `type: 'POOL'` and no `gl`. A standard budget has `gl` and no `type`.

## Core functions (0003)

| Function | Role | Returns |
|---|---|---|
| `create_budget(p_actor, p_name, p_company, p_gl, p_owners jsonb, p_attrs jsonb, p_year int, p_amount numeric, p_type)` | accounting | `{id}` |
| `update_budget(p_actor, p_budget, p_name, p_company, p_gl, p_owners jsonb, p_attrs jsonb)` | accounting | `{id}` |
| `split_pool(p_actor, p_budget, p_year int, p_lines jsonb, p_note)` | accounting | `{id, total, budgets}` |
| `set_budget_amount(p_actor, p_budget, p_year int, p_amount numeric, p_expected numeric, p_reason text)` | accounting | `{type, diff}` |
| `set_budget_end(p_actor, p_budget, p_last int)`; null = continues | accounting | `{}` |
| `reserve_budget(p_actor, p_requester, p_budget, p_year int, p_amount numeric, p_source_system, p_source_ref, p_type, p_note)` | accounting, owner, provider | `{id, held, over, status, duplicate}` |
| `update_reservation(p_actor, p_reservation, p_amount numeric, p_provider, p_note)` | accounting, owner, provider | `{id, held, over}` |
| `release_reservation(p_actor, p_reservation, p_provider, p_note)` | accounting, owner, provider | `{id, released, status}` |
| `approve_over_budget(p_actor, p_reservation, p_note, p_expected numeric, p_expected_amount numeric)` | approver | `{id}` |
| `request_transfer_for(p_actor, p_reservation)` | approver | `{id}` |
| `reject_over_budget(p_actor, p_reservation, p_note)` | approver | `{id}` |
| `create_transfer(p_actor, p_from, p_to, p_year int, p_amount numeric, p_reason)` | accounting | `{id}` |
| `approve_transfer(p_actor, p_transfer, p_note)` | approver | `{id}` |
| `reject_transfer(p_actor, p_transfer, p_note)` | approver | `{id}` |
| `set_year_status(p_actor, p_year int, p_status, p_ack boolean)` | accounting | `{year, status}` |

- `create_budget`: `p_type` is `STANDARD` (default, also for null) or `POOL`. A pool needs an empty `p_gl`. The type never changes, and `reserve_budget` refuses a pool (`INVALID`).
- `split_pool`: `p_lines` is `[{name, gl, owners, amt}]`. Creates one standard budget per line in the pool's company, with the pool's attributes. The year must be `OPEN` and the total at most the pool's available amount. All lines succeed or none do. The ledger gets `TRANSFER_OUT` on the pool and `TRANSFER_IN` on each new budget with the split ID (`SPL-001`) as reference. No approval.
- The snapshot has `splits`, newest first: `{id, b, y, at, by, note?, lines: [{b, amt}]}`; `b` is the pool, and `b` in a line is the new budget.
- After the first split `update_budget` keeps the pool's name and company (`LOCKED`).
- `set_budget_amount`: `p_amount` is the new base amount (ALLOCATE + ADJUST, without transfers), 0 allowed. For a budget made by a split, the base includes what it got from the pool. `p_expected` is the base the user saw; `STALE` if it changed.
- `reserve_budget`: the requester must be an owner; the `owner` role may only act for itself. `p_source_system` is the provider and `p_source_ref` the provider's own ID; together they are unique. The same pair with the same budget, year and amount returns the first reservation with `duplicate: true` and its `status`, and reserves nothing. With another budget, year or amount it is refused (`CONFLICT`).
- The reservation ID is the request ID that providers use afterwards.
- `p_type`, `p_provider` and `p_note` are optional here. The database takes any provider and type; the server checks them against `src/sources.js`. A note has at most 500 characters. The reservation keeps the latest note, and every ledger entry keeps its own.
- The ledger actor of a release is `p_provider`, or the person without it.
- `update_reservation`: `p_amount` is the new total, not a difference. Only `HELD` and `PENDING_APPROVAL`. More holds what is available and sends the rest for approval, in an `OPEN` year only and while the requester is still an owner. Less first reduces what waits for approval, then releases; also in `CLOSING`. Budget, year and requester never change. The total cannot go below what invoices used (`INVALID`).
- `approve_over_budget`: `p_expected` is the waiting amount and `p_expected_amount` the total the approver saw; `STALE` if either changed.
- `release_reservation`: returns what is still held. Without an invoice the status becomes `RELEASED`. After an invoice this is how the provider closes the request: `SETTLED`, and `amount` drops what still waited for approval. `reject_over_budget` ends a request the same way. Allowed in every year status, as in the POC (open question).
- A reservation made by the role `provider` is `managed` (`mgd` in the snapshot): only that role updates or releases it (`FORBIDDEN` for people). The Approver still decides what is over budget.
- Approving needs an `OPEN` year. Rejecting works in any year.
- Reject notes are required.

## Invoice functions (0010, matching changed in 0011)

| Function | Role | Returns |
|---|---|---|
| `receive_invoice(p_actor, p_provider, p_company, p_external_id, p_number, p_vendor, p_date date, p_amount numeric, p_reference)` | accounting | `{id, duplicate}` |
| `match_invoice(p_actor, p_invoice, p_parts jsonb)` | accounting | `{id, parts: [{r, used, held}]}` |
| `unmatch_invoice(p_actor, p_invoice, p_reason)` | accounting | `{id, reservations}` |

- In a reservation `amount` is the request, `actual` what invoices used so far and `held` what is still reserved. While it is open, `amount = held + over + actual`. A finished one has `held = 0`.
- Amounts include VAT, before withholding tax. The database cannot check that.
- `receive_invoice` stands for the ERP adapter and moves no money. Provider, company and external ID together are unique: the same invoice again returns the first with `duplicate: true`, with other details it is refused (`CONFLICT`).
- `match_invoice`: `p_parts` is `[{r, amt, held}]`, one per reservation. The parts must add up to the invoice (`INVALID`), and all succeed or none do. Each reservation must be `HELD`, its year `OPEN` or `CLOSING`, and its budget in the company and G/L source of the invoice. `held` is the held amount on the screen (`STALE` if it changed). More than the held amount is refused (`INVALID`, open question). It writes one `CONSUME` per part by the provider and never ends a reservation: only the provider knows if more invoices come.
- `unmatch_invoice`: undoes every part. Writes a negative `CONSUME` by the person for each. A `SETTLED` reservation opens again and first reserves what it returned (`INSUFFICIENT` if that is in use). The year must be `OPEN` or `CLOSING`.
- Snapshot `invs`: `{id, co, sys, ext, no, vendor, on, amt, ref?, m?, by?, at?}`; `m` is `[{r, amt}]`, the matched reservations, `by` and `at` who matched it and when.
- `get_snapshot()` and `reset_sample_data()` in 0011 wrap `get_snapshot_0009()` and `reset_sample_data_0009()`.

## Process functions (0011)

Process becomes a separate app later. Its tables (`purchase_*`, `goods_*`) have no foreign key to the budget tables, and it uses the Budget Service only through `reserve_budget`, `release_reservation`, `set_reservation_ref` and `reservation_state`, as the actor `procure-app`. It also reads the names of budgets, companies and people.

| Function | Role | Returns |
|---|---|---|
| `submit_purchase_request(p_actor, p_title, p_vendor, p_year int, p_needed date, p_note, p_lines jsonb)` | owner | `{id, over}` |
| `approve_purchase_request(p_actor, p_request, p_note)` | manager | `{id}` |
| `reject_purchase_request(p_actor, p_request, p_note)`; note required | manager | `{id, returned}` |
| `drop_purchase_line(p_actor, p_line, p_note)`; note required | procurement | `{id, dropped, returned}` |
| `issue_purchase_order(p_actor, p_lines jsonb)` | procurement | `{id}` |
| `send_purchase_order(p_actor, p_order)` | procurement | `{id}` |
| `cancel_purchase_order(p_actor, p_order, p_note)`; note required | procurement | `{id}` |
| `receive_goods(p_actor, p_order, p_lines jsonb, p_note)` | owner, procurement | `{id, full}` |
| `close_purchase_order(p_actor, p_order, p_note)` | procurement | `{id, returned}` |

- `submit_purchase_request`: `p_lines` is `[{item, qty, price, b}]`, 1 to 50. Quantity is a whole number, price is for one with VAT. Each line is one reservation with the line ID (`PR-0403-1`) as provider ID. If one line cannot be reserved, nothing is. What is over budget waits for the Approver as usual.
- The manager decides requests of the departments in `actor_scopes`, never their own. Rejecting releases every line.
- `issue_purchase_order`: `p_lines` is `[{l, qty, price}]`; `l` is a request line. The request is `APPROVED`, the reservation `HELD`, and vendor, company and G/L source are the same on every line. Quantity and price stay within the request. The reservation does not change; `set_reservation_ref` stores the PO number and amount on it.
- `receive_goods`: `p_lines` is `[{l, qty}]`; `l` is an order line. The order is `SENT`. An owner receives only what they requested.
- `close_purchase_order`: needs a note unless everything is received and the invoices cover it. Invoices are known per request line, so with a line on several orders their received amounts count together. What was not received does not go back to To order.
- `cancel_purchase_order`: only without a receipt. The quantity can be ordered again.
- `drop_purchase_line` cancels what is not ordered yet. With nothing left it returns the budget of a line that an undone match opened again.
- A line returns its budget (`release_reservation`) when nothing is left to order and no order with it is `ISSUED` or `SENT`.
- Snapshot, newest first:

```text
prs  {id, y, co, dept, by, title, vendor, need?, note?, st, at, dBy?, dAt?, dNote?, lines: [{id, item, qty, price, b, co, src, r, drop?, why?}]}
pos  {id, vendor, co, src, st, by, at, sAt?, dBy?, dAt?, dNote?, lines: [{id, l, qty, price}]}
grs  {id, po, by, at, note?, lines: [{l, qty}]}
resv …, mgd?, refs?: [{ref, amt}]
```

## Planning functions (0004)

| Function | Role | Returns |
|---|---|---|
| `create_plan(p_actor, p_company, p_year int, p_lines jsonb)` | manager | `{id}` |
| `save_plan(p_actor, p_plan, p_lines jsonb)` | manager | `{id}` |
| `delete_plan(p_actor, p_plan)`; DRAFT only | manager | `{}` |
| `submit_plan(p_actor, p_plan, p_lines jsonb)` | manager | `{id, version}` |
| `return_plan(p_actor, p_plan, p_note)` | accounting | `{id}` |
| `approve_plan(p_actor, p_plan, p_version int, p_lines jsonb, p_note)` | accounting | `{id, created, updated, total}` |
| `create_adjustment(p_actor, p_company, p_year int)` | manager | `{id}` |
| `save_adjustment(p_actor, p_adjustment, p_lines jsonb, p_reason)` | manager | `{id}` |
| `delete_adjustment(p_actor, p_adjustment)`; DRAFT only | manager | `{}` |
| `submit_adjustment(p_actor, p_adjustment, p_lines jsonb, p_reason)` | manager | `{id, version}` |
| `return_adjustment(p_actor, p_adjustment, p_note)` | accounting | `{id}` |
| `approve_adjustment(p_actor, p_adjustment, p_version int, p_lines jsonb, p_note)` | accounting | `{id, changed, net}` |
| `prepare_year(p_actor, p_year int, p_amounts jsonb, p_end text[])` | accounting | `{year, set, ended}` |
| `save_attribute(p_actor, p_key, p_definition jsonb)`; `p_key` null = new | accounting | `{key}` |
| `remove_attribute(p_actor, p_key)` | accounting | `{}` |

Line shapes, identical in the snapshot and in the parameters:

```text
plan        {id, b?, name?, cat?, cost?, amt, reason, ok?, appr?, src?, gl?, type?, wasNew?}
adjustment  {b, from, amt, note, ok?, appr?, done?}
```

- The database never trusts derived values from the browser. It keeps only the fields the role may set: a manager sets `id, b, name, cat, type, amt, reason` or `b, amt, note`; Accounting sets only `ok, appr, src, gl, cost` (plan) or `ok, appr` (adjustment) on the submitted lines, matched by `id` or `b`.
- `save_*` accepts unfinished lines (empty name, amount 0). `submit_*` validates everything and creates the next version.
- `submit_adjustment` refuses a budget whose base amount is 0. Money from a split counts as base amount here too.
- `from` (adjustment) is the budget amount including transfers. On `save_adjustment` a line keeps its stored `from`, and a new line gets the current amount. On `submit_adjustment` every `from` becomes the current amount. Returning a request keeps `from`; that fixes the `NaN` bug.
- `approve_adjustment`: without `appr`, the new amount is the current amount + (`amt` − `from`). With `appr`, it is `appr`. `done` stores the applied difference. The ledger entry is `ADJUST` with the request ID as reference.
- `approve_*` needs `p_version` to be the latest version (`STALE` otherwise), a note when a line is rejected, and at least one approved line.
- `approve_plan` creates the new budgets (owner = the department of the plan, attributes category, costType), uses `ALLOCATE` when the year had no base amount and `ADJUST` for the difference otherwise, creates the fiscal year as `OPEN` if it is missing, and stores `b`, `ok`, `appr`, `wasNew` on the lines. The manager chooses `type`: a new line with `type: 'POOL'` becomes a pool and needs no `gl`, and Accounting cannot change it. Accounting chooses `cost` (the cost type, optional); a `cost` from a manager is dropped.
- `prepare_year`: `p_amounts` is `{budgetId: amount}` for budgets without a base amount in that year (`STALE` if one has it already); `p_end` budgets get `last = p_year - 1`.
- `save_attribute` definition: `{k, type, opts}`. Default attributes keep name and type, used ones too. A used option cannot be removed (`IN_USE`).
- A manager plans a budget when `budget_in_department()` is true: the department, or a person in it, owns it and it is in the same company. A budget owned by a whole company belongs to no manager. `inDept` in `BudgetApp.jsx` is the same rule.

## Project functions (0009)

| Function | Role | Returns |
|---|---|---|
| `create_project(p_actor, p_company, p_year int)` | manager | `{id}` |
| `save_project(p_actor, p_project, p_head jsonb, p_lines jsonb)` | manager | `{id}` |
| `delete_project(p_actor, p_project)`; DRAFT only | manager | `{}` |
| `submit_project(p_actor, p_project, p_head jsonb, p_lines jsonb)` | manager | `{id, version}` |
| `return_project(p_actor, p_project, p_note)`; note required | approver | `{id}` |
| `approve_project(p_actor, p_project, p_version int, p_note)` | approver | `{id, plan, adjustment, transfers}` |

One project is for one company, one department and one year. Shapes in the snapshot and in the parameters:

```text
project   {id, y, co, dept, by, st, at, dBy?, dAt?, note?, head, lines, vers}
version   {n, at, by, st, dBy?, dAt?, note?, head, lines}
head      {title, desc, start, end, proj, cost}    dates are YYYY-MM-DD, proj and cost are information only
NEW       {id, act, name, type?, cat, amt, note}   type only when 'POOL'
CHANGE    {id, act, b, amt, note}                  amt is a difference and may be negative
TRANSFER  {id, act, from, b, amt, note}            b receives
USE       {id, act, b, amt, note}                  reserves nothing
```

- `save_project` accepts unfinished lines and an empty header. It keeps only the fields of the line's own action.
- `submit_project` and `approve_project` run the same checks: every budget belongs to the department (`budget_in_department()`), new names are free, a budget that changes is not in a plan or adjustment of that year that waits for approval, a new name is not in a plan of the company that waits, a budget does not both give and receive, and everything a budget gives (reductions and transfers out together) fits in its available amount. More than the available amount in a `USE` line is not an error.
- `approve_project` needs the latest version (`STALE` otherwise). It writes no ledger entry. In one transaction it creates, in the name of the manager who sent the project:
  - one plan (`SUBMITTED`) from the `NEW` lines and the `CHANGE` lines of budgets without a base amount in that year,
  - one adjustment (`SUBMITTED`) from the other `CHANGE` lines,
  - one transfer (`PENDING_APPROVAL`) per `TRANSFER` line.
  `plan` and `adjustment` are null and `transfers` is empty when there is nothing to create. If one check fails, nothing is created and the project stays `SUBMITTED`.
- The reason of what it creates is `PRJ-001: Title`, with the note of the line, cut at 500 characters. Those requests then follow their own flow and do not change the status of the project.
- `plans`, `adjs` and `transfers` in the snapshot have `prj`, the project ID, when a project created them.
- `create_transfer` is still for Accounting only. A manager gets a transfer only through a project.

## Server module (`src/server/`)

- `db.js` (`import 'server-only'`) exports `rpc(name, args)`. With `SUPABASE_URL` and `SUPABASE_SECRET_KEY` it uses `@supabase/supabase-js`. Without them, and only outside production, it uses PGlite with the files in `supabase/migrations`, stored in `.pglite/` (git-ignored), so `bun run dev` works without Docker. In production missing variables are an error.
- `actions.js` (`'use server'`) has one exported action per user operation, or one dispatcher with an explicit allow-list of the functions above. It returns `{ok: true, result, snapshot}` or `{ok: false, code, message, snapshot}`. Unexpected errors are logged on the server and shown as a generic message.
