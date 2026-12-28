# Usage Source Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record which system asked for budget, with its own ID, a document type and a free note, and let that system change the amount it reserved.

**Architecture:** Rules live in Postgres functions in one new migration. Changing an amount appends the difference to the ledger as `RESERVE` or `RELEASE`, so the balance formula does not change. The allowed providers and types are a list in `src/sources.js`, checked in the server action and never in the database.

**Tech Stack:** Next.js (App Router), React, JavaScript, Postgres (Supabase; PGlite in tests), bun.

**Spec:** `docs/superpowers/specs/2026-12-28-usage-source-design.md`

## Global Constraints

- Use bun only. Never npm, yarn or pnpm.
- Work on branch `usage-source`. Never push: a push to `main` deploys production.
- Never edit migrations `0001`–`0007`. All SQL goes in `supabase/migrations/0008_usage_source.sql`.
- UI text, code, comments and commit messages are in English.
- Decreases are `#A3231B`, increases `#117A45`, always with + or −.
- Every new SQL function: `set search_path = public, pg_temp`. API functions are also `security definer`, revoked from `public, anon, authenticated, service_role`, then granted to `service_role`. Helpers are revoked from all four.
- A function that gets a new parameter is dropped and created again, so no second version stays behind. New parameters come last and have defaults: the old app must keep working between migrate and deploy.
- Lock order: `lock_year()`, `lock_budgets()`, document row. Money moves only through `add_entry()`.
- Database names `source_system` and `source_ref` stay. They mean provider and providerId. The request ID is the reservation ID (`RSV-…`).
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. The provider raises the amount while the approver has the drawer open: approving is refused with `STALE`, never approves more than was shown. (Task 2)
2. A late retry of a reserve that was already released: reserves nothing, and the answer has `status: 'RELEASED'` so the provider can tell. (Task 1)
3. The amount goes down while part of it waits for approval: the waiting part shrinks first, and the reservation becomes `HELD` when nothing waits. (Task 2)
4. Release of a reservation that holds 0: no ledger row, but its note is still on the reservation. (Task 1)
5. Reservations from before the migration have no type: every screen shows them without `undefined` or `null`. (Task 4)

## File Structure

| File | Responsibility |
|---|---|
| Create `supabase/migrations/0008_usage_source.sql` | Columns, changed functions, `update_reservation`, sample data |
| Create `src/sources.js` | Allowed providers and types, and the check |
| Create `tests/db/usage.test.js`, `tests/app/sources.test.js`, `tests/app/usage-screens.test.js` | Tests |
| Modify `src/server/functions.js`, `src/server/actions.js` | Allow-list; run the check |
| Modify `src/BudgetApp.jsx`, `src/View.jsx`, `src/Summary.jsx`, `src/export.js` | Screens and Excel |
| Modify `docs/db-contract.md`, `CLAUDE.md` | Rules |

---

### Task 1: Type and note in the database

**Files:**
- Create: `supabase/migrations/0008_usage_source.sql`, `tests/db/usage.test.js`
- Modify: `src/server/functions.js`, `tests/db/core.test.js`, `docs/db-contract.md`

**Interfaces:**
- Produces:
  - Columns `reservations.type text`, `reservations.note text`, `ledger_entries.note text`, all nullable.
  - `add_entry(p_budget, p_year, p_type, p_amount, p_ref, p_by, p_note text default null)`
  - `reserve_budget(…, p_source_ref text, p_type text default null, p_note text default null)` returns `{id, held, over, status, duplicate}`
  - `settle_reservation(p_actor, p_reservation, p_actual, p_provider text default null, p_note text default null)`
  - `release_reservation(p_actor, p_reservation, p_provider text default null, p_note text default null)`
  - Snapshot: `type` and `note` in `resv`, `note` in `ledger`; the key is absent when empty.
  - Error code `CONFLICT`.

- [ ] **Step 1: Create the branch and commit the documents**

```bash
git switch -c usage-source
git add docs/superpowers/specs/2026-12-28-usage-source-design.md docs/superpowers/plans/2026-12-28-usage-source.md
git commit -m "Add the usage source design and plan"
```

- [ ] **Step 2: Write the failing tests** in `tests/db/usage.test.js`, with the `beforeAll` / `beforeEach` / `afterEach` / `refused` / `resv` setup of `tests/db/core.test.js`

```js
const TRAVEL = 'bgt_m0a7x4jp'; // 146,400 available in 2026
const CLOUD = 'RSV-2160'; // 120,000 held, 60,000 waiting
const acc = { p_actor: 'accounting' };
let n = 0;
const reserve = (o = {}) => t.rpc('reserve_budget', args(o));
const args = (o = {}) => ({ p_actor: 'owner', p_requester: 'Pakorn Wattanakul', p_budget: TRAVEL, p_year: 2026, p_amount: 1000,
  p_source_system: 'ProcureApp', p_source_ref: 'pr_' + ++n, p_type: 'Purchase Request', p_note: 'Urgent', ...o });
const entries = async (id) => (await t.snap()).ledger.filter((e) => e.ref === id).map((e) => [e.t, e.amt, e.by, e.note]);

test('type and note are kept', async () => {
  const { id } = await reserve();
  expect(await resv(id)).toMatchObject({ sys: 'ProcureApp', type: 'Purchase Request', note: 'Urgent' });
  expect(await entries(id)).toEqual([['RESERVE', 1000, 'ProcureApp', 'Urgent']]);
});

test('the database takes any type, and none', async () => {
  expect(await resv((await reserve({ p_type: 'Anything' })).id)).toMatchObject({ type: 'Anything' });
  const { p_type, p_note, ...old } = args();
  expect(await resv((await t.rpc('reserve_budget', old)).id)).not.toHaveProperty('type');
});

test('a retry reserves once, a different request with the same ID is refused', async () => {
  const a = await reserve({ p_source_ref: 'pr_same' });
  expect(await reserve({ p_source_ref: 'pr_same', p_note: 'other' })).toEqual({ ...a, duplicate: true });
  await refused('reserve_budget', args({ p_source_ref: 'pr_same', p_amount: 9 }), 'CONFLICT');
  await refused('reserve_budget', args({ p_source_ref: 'pr_same', p_year: 2027 }), 'CONFLICT');
  await refused('reserve_budget', args({ p_source_ref: 'pr_same', p_budget: 'bgt_2tr9e5cd' }), 'CONFLICT');
});

test('a retry after a release says so and reserves nothing', async () => {
  const { id } = await reserve({ p_source_ref: 'pr_gone' });
  await t.rpc('release_reservation', { ...acc, p_reservation: id });
  expect(await reserve({ p_source_ref: 'pr_gone' })).toEqual({ id, held: 0, over: 0, status: 'RELEASED', duplicate: true });
});

test('settle and release name the provider that sent them', async () => {
  const a = await reserve();
  await t.rpc('settle_reservation', { ...acc, p_reservation: a.id, p_actual: 900, p_provider: 'D365BC', p_note: 'INV-1' });
  expect((await entries(a.id)).slice(1)).toEqual([['CONSUME', 900, 'D365BC', 'INV-1'], ['RELEASE', 100, 'D365BC', 'INV-1']]);
  const b = await reserve();
  await t.rpc('release_reservation', { ...acc, p_reservation: b.id });
  expect((await entries(b.id))[1].slice(0, 3)).toEqual(['RELEASE', 1000, 'Natcha Srisuk']);
  expect((await resv(b.id)).note).toBe('Urgent'); // no new note: the last one stays
});

test('the note of a release that held nothing is kept', async () => {
  await reserve({ p_amount: 146400 });
  const { id } = await reserve({ p_amount: 10 });
  await t.rpc('release_reservation', { ...acc, p_reservation: id, p_provider: 'ProcureApp', p_note: 'Cancelled' });
  expect(await entries(id)).toEqual([]);
  expect((await resv(id)).note).toBe('Cancelled');
});

test('a note has at most 500 characters', () => refused('reserve_budget', args({ p_note: 'x'.repeat(501) }), 'INVALID'));
```

- [ ] **Step 3: Run them.** `bun test tests/db/usage.test.js`. Expected: FAIL, no parameter `p_type`.

- [ ] **Step 4: Write the migration**

Copy the current bodies (`reserve_budget`, `get_snapshot` from `0007`; the others from `0003` and `0001`) and change only this:

- `reserve_budget`: an existing row with another budget, year or `amount` fails with `CONFLICT`, message `<provider> <providerId> is already <RSV id> with other details. Update that reservation instead.` Requester, type and note are not compared.
- Notes go through `core_text(p_note, null)`; empty becomes null. A given note replaces `reservations.note`, an empty one keeps it. Settle puts the same note on both entries.
- Ledger actor: settle uses the provider or `'ERP Adapter'`; release uses the provider or the person's name.
- `get_snapshot`: wrap the ledger object in `jsonb_strip_nulls`.

- [ ] **Step 5:** Add the new parameters to `FUNCTIONS` in the same order as in the database. In `tests/db/core.test.js`, change the `SAME` test: a retry with the same amount returns `duplicate: true`.

- [ ] **Step 6: Run** `bun run test`. Expected: PASS.

- [ ] **Step 7:** Update `docs/db-contract.md`: file table, `CONFLICT`, the three signatures and their rules. **Commit:** `Keep the type and note of a reservation`

---

### Task 2: Update a reservation

**Files:** Modify `0008_usage_source.sql`, `tests/db/usage.test.js`, `src/server/functions.js`, `docs/db-contract.md`

**Interfaces:**
- Produces:
  - `update_reservation(p_actor text, p_reservation text, p_amount numeric, p_provider text default null, p_note text default null)` returns `{id, held, over}`; roles accounting, owner (own reservations only). `p_amount` is the new total.
  - `approve_over_budget(p_actor, p_reservation, p_note, p_expected numeric default null)`: `STALE` when `p_expected` is given and differs from `over`.

- [ ] **Step 1: Write the failing tests**

```js
const update = (id, p_amount, o = {}) =>
  t.rpc('update_reservation', { ...acc, p_reservation: id, p_amount, p_provider: 'ProcureApp', p_note: null, ...o });

test('the new total holds or returns only the difference', async () => {
  const { id } = await reserve({ p_amount: 100000 });
  const steps = [
    [140000, 140000, 0, 'HELD', 6400],
    [200000, 146400, 53600, 'PENDING_APPROVAL', 0],
    [160000, 146400, 13600, 'PENDING_APPROVAL', 0],
    [120000, 120000, 0, 'HELD', 26400],
    [120000, 120000, 0, 'HELD', 26400], // sent twice
  ];
  for (const [amount, held, over, st, available] of steps) {
    expect(await update(id, amount)).toEqual({ id, held, over });
    expect(await resv(id)).toMatchObject({ amt: amount, held, over, st });
    expect((await t.bal(TRAVEL, 2026)).available).toBe(available);
  }
  expect((await entries(id)).map((e) => e.slice(0, 3))).toEqual([
    ['RESERVE', 100000, 'ProcureApp'], ['RESERVE', 40000, 'ProcureApp'], ['RESERVE', 6400, 'ProcureApp'], ['RELEASE', 26400, 'ProcureApp'],
  ]);
});

test('a note alone changes no money', async () => {
  const { id } = await reserve();
  await update(id, 1000, { p_note: 'Added a file' });
  expect((await resv(id)).note).toBe('Added a file');
  expect((await entries(id)).length).toBe(1);
});

test('nothing waits any more: the transfer request is gone too', async () => {
  await t.rpc('request_transfer_for', { p_actor: 'approver', p_reservation: CLOUD });
  await update(CLOUD, 120000);
  expect(await resv(CLOUD)).not.toHaveProperty('wait');
});

test('an approval never covers more than the approver saw', async () => {
  await update(CLOUD, 500000);
  await refused('approve_over_budget', { p_actor: 'approver', p_reservation: CLOUD, p_note: '', p_expected: 60000 }, 'STALE');
  await t.rpc('approve_over_budget', { p_actor: 'approver', p_reservation: CLOUD, p_note: '', p_expected: 380000 });
  expect(await resv(CLOUD)).toMatchObject({ st: 'HELD', held: 500000, over: 0 });
});

test('finished reservations, bad amounts and other people are refused', async () => {
  const { id } = await reserve();
  for (const p_amount of [0, -1, 1.001, null]) await refused('update_reservation', { ...acc, p_reservation: id, p_amount }, 'INVALID');
  await refused('update_reservation', { p_actor: 'owner', p_reservation: 'RSV-2129', p_amount: 1 }, 'FORBIDDEN');
  await refused('update_reservation', { p_actor: 'viewer', p_reservation: id, p_amount: 1 }, 'FORBIDDEN');
  await t.rpc('release_reservation', { ...acc, p_reservation: id });
  await refused('update_reservation', { ...acc, p_reservation: id, p_amount: 1 }, 'WRONG_STATUS');
  await refused('update_reservation', { ...acc, p_reservation: 'RSV-2011', p_amount: 1 }, 'WRONG_STATUS'); // settled
});

test('CLOSING takes a lower amount only, CLOSED takes nothing', async () => {
  const { id } = await reserve();
  const year = (p_status) => t.rpc('set_year_status', { ...acc, p_year: 2026, p_status, p_ack: true });
  await year('CLOSING');
  await refused('update_reservation', { ...acc, p_reservation: id, p_amount: 1001 }, 'YEAR_NOT_OPEN');
  await update(id, 900);
  await year('CLOSED');
  await refused('update_reservation', { ...acc, p_reservation: id, p_amount: 800 }, 'YEAR_NOT_OPEN');
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, `update_reservation` does not exist.

- [ ] **Step 3: Implement both functions.** Lock with `core_lock_reservation(p_reservation, 'OPEN', 'CLOSING')`; a higher amount then also calls `lock_year(r.year, 'OPEN')`. The amounts:

```sql
if p_amount > r.amount then
  v_move := least(p_amount - r.amount, greatest(s.available, 0));  -- RESERVE
  v_over := r.over + (p_amount - r.amount) - v_move;
else
  v_over := greatest(r.over - (r.amount - p_amount), 0);
  v_move := (r.amount - p_amount) - (r.over - v_over);             -- RELEASE
end if;
-- held = p_amount - v_over; PENDING_APPROVAL when v_over > 0, else HELD and waiting_transfer = false
```

- [ ] **Step 4:** Add both to `FUNCTIONS`. Run `bun run test`. Expected: PASS.

- [ ] **Step 5:** Document both in `docs/db-contract.md`. **Commit:** `Let a provider change the amount it reserved`

---

### Task 3: Allowed providers and types, and sample data

**Files:**
- Create: `src/sources.js`, `tests/app/sources.test.js`
- Modify: `src/server/actions.js`, `0008_usage_source.sql`, `tests/db/fixtures/seed.json`, `tests/supabase/concurrency.test.js`

**Interfaces:**
- Produces, from `src/sources.js`:

```js
export const REQUESTERS = ['ProcureApp', 'TravelApp']; // systems that reserve
export const ERPS = ['D365BC', 'Peak']; // systems that send actuals
export const TYPES = ['Purchase Request', 'Travel Request', 'Expense Claim'];
export function sourceError(fn, args) // message, or '' when fine
```

- [ ] **Step 1: Write the failing tests**

```js
const ok = { p_source_system: 'ProcureApp', p_type: 'Purchase Request' };
test('only known providers and types pass', () => {
  expect(sourceError('reserve_budget', ok)).toBe('');
  expect(sourceError('reserve_budget', { ...ok, p_source_system: 'Peak' })).toBe('Unknown provider');
  expect(sourceError('reserve_budget', { ...ok, p_type: null })).toBe('Unknown type');
  for (const fn of ['settle_reservation', 'update_reservation']) {
    expect(sourceError(fn, { p_provider: 'D365BC' })).toBe('');
    expect(sourceError(fn, {})).toBe('Unknown provider');
  }
  expect(sourceError('release_reservation', {})).toBe(''); // Accounting releases by hand
  expect(sourceError('release_reservation', { p_provider: 'x' })).toBe('Unknown provider');
  expect(sourceError('create_transfer', {})).toBe('');
});
```

In `tests/app/actions.test.js`: `callDatabase('reserve_budget', { p_type: 'x', p_source_system: 'ProcureApp' })` gives `{ ok: false, code: 'INVALID', message: 'Unknown type' }` with a snapshot, and the number of reservations is unchanged.

- [ ] **Step 2: Run them.** Expected: FAIL, module not found.

- [ ] **Step 3:** Implement `sourceError`. In `callDatabase`, a message throws `new RuleError('INVALID', message)` inside the existing `try`, before `rpc`.

- [ ] **Step 4: Sample data.** Rename `sample_data()` to `sample_data_0007()` and wrap it, as `0007` does. In `reset_sample_data()` insert `type` and `note` for reservations and `note` for ledger entries.

| Was | Becomes |
|---|---|
| `sys` "Purchase Request" / "Travel Request" | `type` is that text; `sys` is `ProcureApp` / `TravelApp` |
| `ref` `PR-26-0391` | `pr_26_0391` (lower case, `-` to `_`) |
| Ledger `RESERVE` `by` | `ProcureApp` / `TravelApp` |
| Ledger `by` "ERP Adapter" | G/L source of the budget: `D365BC` or `Peak` |
| `RSV-2160` | also `note: "Extra storage"`, on its `RESERVE` entry too |

Change every other mention of an old reference (`grep -rnE "(PR|TR)-2[56]" src supabase tests`; old migrations stay, wrap their data) so that they match. Update `seed.json` the same way.

- [ ] **Step 5:** In `tests/supabase/concurrency.test.js` use `ProcureApp` and add `p_type: 'Purchase Request'`. Run `bun run test`. Expected: PASS, including `the snapshot equals the sample data fixture`.

- [ ] **Step 6: Commit:** `Check providers and types on the server`

---

### Task 4: Show provider, type and note

**Files:**
- Modify: `src/BudgetApp.jsx`, `src/View.jsx`, `src/Summary.jsx`, `src/export.js`, `tests/app/export.test.js`
- Create: `tests/app/usage-screens.test.js`

**Interfaces:**
- Produces, in `BudgetApp.jsx`: `docOf(r)` returns `[r.type, r.sys, r.ref].filter(Boolean).join(' · ')`.
- View model: `v.hi.use[]` gets `doc` and `note`; `v.hi` gets `p`, `setP`, `ps`, `ty`, `setTy`, `tys`; `v.su.log[]` gets `type`, `prov`, `pid`, `note`; `v.resv[]` gets `type`, `memo`; `v.ledger[]` gets `note`; `v.dr` gets `memo`.

- [ ] **Step 1: Write the failing tests** in `tests/app/usage-screens.test.js`, with the `view()` setup of `tests/app/pool-screens.test.js`

```js
test('history shows and filters by provider and type', async () => {
  const all = (await view({ screen: 'history', hn: 999 })).hi.use;
  expect(all.find((r) => r.id === 'RSV-2160')).toMatchObject({ doc: 'Purchase Request · ProcureApp · pr_26_0422', note: 'Extra storage' });
  const travel = (await view({ screen: 'history', hn: 999, hp: 'TravelApp' })).hi.use;
  expect(travel.length).toBeGreaterThan(0);
  expect(travel.every((r) => r.doc.startsWith('Travel Request · TravelApp'))).toBe(true);
  expect((await view({ screen: 'history', hn: 999, hty: 'Travel Request' })).hi.use).toHaveLength(travel.length);
  expect((await view({ screen: 'history', hn: 999, hq: 'extra storage' })).hi.use.map((r) => r.id)).toEqual(['RSV-2160']);
});

test('a reservation without a type shows no empty parts', async () => {
  await t.rpc('reserve_budget', { ...acc, p_requester: 'Pakorn Wattanakul', p_budget: 'bgt_m0a7x4jp', p_year: 2026, p_amount: 1,
    p_source_system: 'Old', p_source_ref: 'X-1' });
  const row = (await view({ screen: 'history', hn: 999, hq: 'X-1' })).hi.use[0];
  expect([row.doc, row.note]).toEqual(['Old · X-1', '']);
});
```

In `tests/app/export.test.js`, give the log row `type: 'Purchase Request', prov: 'ProcureApp', pid: 'pr_1', note: '=1+1'` instead of `ref`, and expect the Log header to be: Date, Event, Budget ID, Budget, Company, Request ID, Type, Provider, Provider ID, By, Via, Note, Amount, Effect on available, On this day. The note cell has `type: String`.

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement**

- **History, tab Use:** `doc` replaces the reference line, `note` is a small line under it. Selects `Provider` (matches the system that reserved) and `Type` show only on this tab. Their options come from the data, so old values can be found. State keys `hp` and `hty` count as filters, are cleared by `Clear filters` and by a tab change. Search includes type and note.
- **Budget detail:** Reservations has the type above provider and ID, and the note in small text below. The Ledger tab shows the note under the reference.
- **Approval:** the drawer uses `docOf(o) + ' (' + o.id + ')'`, and has a `Note` line when there is one. `approve_over_budget` sends `p_expected: o.over`.
- **Budget Summary:** the log has `docOf(r)` under the reference and the note below it. Entries that are not a reservation have empty strings.

- [ ] **Step 4: Run** `bun run test`. Expected: PASS. **Commit:** `Show provider, type and note`

---

### Task 5: Try a budget

**Files:** Modify `src/BudgetApp.jsx`, `src/View.jsx`, `tests/app/usage-screens.test.js`

**Interfaces:**
- Consumes: `REQUESTERS`, `TYPES` from `src/sources.js`; `update_reservation` from Task 2.
- State keys: `uSys` (default `ProcureApp`), `uType` (default `Purchase Request`), `uNote`, `eId`, `eAmt`, `eNote`.

- [ ] **Step 1: Write the failing tests**, with `callDatabase` mocked to record its calls

- Reserve sends `p_source_system: 'ProcureApp'`, `p_type: 'Purchase Request'` and the typed `p_note`.
- `rows[].canE` is true for `HELD` and `PENDING_APPROVAL` in an `OPEN` or `CLOSING` year, and false for `SETTLED`, `RELEASED` and any row in a `CLOSED` year.
- Update of a 1,000 reservation to 1,500 sends `update_reservation` with `p_amount: 1500` and the provider of the reservation.
- Settle sends the G/L source of the budget as `p_provider` (`Peak` for a Peak budget).

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement**

- Fields: `Provider` and `Type` (selects), `Provider ID`, `Note (optional)`. The note clears after a reserve.
- Row action `Update` opens a panel like Settle: `New total (THB)`, `Note (optional)`, `Update`, `Cancel`. Opening one panel closes the other.
- The panel says what will happen: `500 more will be held`, `500 will be returned`, `300 more will be held, 200 goes to the approver`, or `The amount stays the same`. A higher amount in a `CLOSING` year disables the button: `2026 is CLOSING, so the amount can only go down`.
- Release from this page sends the provider of the reservation. Release from Fiscal year sends none, so the log shows the person.

- [ ] **Step 4: Run** `bun run test && bun run build`. Expected: both PASS. **Commit:** `Try updates and notes on the test page`

---

### Task 6: Documentation and check

**Files:** Modify `CLAUDE.md`; review `docs/db-contract.md`

- [ ] **Step 1: Update `CLAUDE.md`:** section 3 (terms provider, providerId, requestId), 4 (`Reservation` and `LedgerEntry` fields), 6 (reserve, update, settle; the rule about `sourceSystem + sourceRef`), 7 (History filters), 8 (`src/sources.js`; providers and types are checked in the app, not in the database), 10 (question 2: the ERP must send back the `requestId`). Mark what the owner decided as **[ยืนยัน]** and the rest of the spec's **[เสนอ]** items as **[สมมติ]**.

- [ ] **Step 2: Check in the browser** with `bun run dev`: reserve, raise over the budget, approve, lower, settle. The amounts agree in list, detail, ledger, History and Budget Summary. Switch between Accounting, Marketing Manager, IT Manager and Approver. The console has no errors.

- [ ] **Step 3: Run** `bun run test && bun run build`. Expected: both PASS. **Commit:** `Document providers, types and updates`

- [ ] **Step 4: Stop.** Do not push. When the owner asks for a release: push the migration to Supabase, deploy, then press `Reset sample data`. Until that reset, old reservations show without a type.
