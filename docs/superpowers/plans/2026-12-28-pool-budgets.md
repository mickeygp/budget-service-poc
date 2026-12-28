# Pool Budgets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `Pool` budget type that holds money without a G/L account and cannot be spent until Accounting splits it into Standard budgets.

**Architecture:** Rules live in Postgres functions in one new migration. A split writes the existing `TRANSFER_OUT` / `TRANSFER_IN` ledger types with an `SPL-…` reference, so the balance formula does not change. The browser gets `type` and `splits` in the snapshot; the split screen is a new component with its checks in a small pure module.

**Tech Stack:** Next.js (App Router), React, JavaScript, Postgres (Supabase; PGlite in tests), bun.

**Spec:** `docs/superpowers/specs/2026-12-28-pool-budget-design.md`

## Global Constraints

- Use bun only. Never npm, yarn or pnpm.
- Work on branch `pool-budgets`. Never push: a push to `main` deploys production.
- Never edit migrations `0001`–`0006`. All SQL goes in `supabase/migrations/0007_pool_budgets.sql`.
- UI text, code, comments and commit messages are in English.
- Decreases are `#A3231B`, increases `#117A45`, always with + or −.
- Every new SQL function: `set search_path = public, pg_temp`. API functions are also `security definer`, revoked from `public, anon, authenticated, service_role`, then granted to `service_role`. Helpers are revoked from all four.
- Lock order: `lock_year()`, `lock_budgets()`, document row. Money moves only through `add_entry()`.
- Only Accounting splits. No Approver step.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. The same split sent twice (double click): the second is refused and moves nothing. (Task 2)
2. A transfer out of the pool is pending, then the pool is split: approving the transfer is refused with `INSUFFICIENT`. (Task 2)
3. A pool has money in 2026 and 2027: a 2026 split cannot use 2027 money. (Task 2)
4. Amounts with satang, e.g. `0.10` + `0.20` from a pool of `0.30`: leaves exactly 0. (Task 2)
5. Someone picks the Reservations tab on a budget, then opens a pool: the page shows a valid tab, not a blank one. (Task 5)

## File Structure

| File | Responsibility |
|---|---|
| Create `supabase/migrations/0007_pool_budgets.sql` | Type, split tables, `split_pool`, changed functions, sample pool |
| Create `src/split.js` | Pure checks and totals for the split screen |
| Create `src/SplitPool.jsx` | Split screen |
| Create `tests/db/pool.test.js`, `tests/app/split.test.js` | Tests |
| Modify `src/server/functions.js` | Allow-list |
| Modify `src/snapshot.js`, `src/export.js` | Keep `type` during review; `Type` column |
| Modify `src/BudgetApp.jsx`, `src/View.jsx`, `src/BudgetTable.jsx` | Form, list, detail, history, plan review, fiscal year |
| Modify `docs/db-contract.md`, `CLAUDE.md` | Rules |

---

### Task 1: Pool type in the database

**Files:**
- Create: `supabase/migrations/0007_pool_budgets.sql`, `tests/db/pool.test.js`
- Modify: `src/server/functions.js`, `docs/db-contract.md`

**Interfaces:**
- Produces: `budgets.type text not null default 'STANDARD'`; `create_budget(…, p_amount numeric, p_type text default 'STANDARD')`; `core_save_details(…, p_new boolean, p_type text default 'STANDARD')`; snapshot budgets carry `type: 'POOL'` for pools and no `type` key for Standard; pools have no `gl`.

- [ ] **Step 1: Create the branch**

Run: `git switch -c pool-budgets`

- [ ] **Step 2: Write the failing tests** in `tests/db/pool.test.js`, with the `beforeAll` / `beforeEach` / `refused` setup of `tests/db/core.test.js`

```js
const acc = { p_actor: 'accounting' };
const OPS = [{ t: 'department', n: 'OPS, Company A' }];
const FREIGHT = 'Company A|Peak:400100';
const make = async (o = {}) =>
  (await t.rpc('create_budget', { ...acc, p_name: 'Project X', p_company: 'Company A', p_gl: null,
    p_owners: JSON.stringify(OPS), p_attrs: '[]', p_year: 2026, p_amount: 1000000, p_type: 'POOL', ...o })).id;
const budget = async (id) => (await t.snap()).budgets.find((b) => b.id === id);

test('a pool has an amount and no G/L account', async () => {
  const b = await budget(await make());
  expect(b.type).toBe('POOL');
  expect(b.gl).toBeUndefined();
  expect((await t.bal(b.id, 2026)).available).toBe(1000000);
});
test('the type and the G/L account must match', async () => {
  const args = { ...acc, p_name: 'X', p_company: 'Company A', p_owners: JSON.stringify(OPS), p_attrs: '[]', p_year: 2026, p_amount: 1 };
  await refused('create_budget', { ...args, p_gl: null, p_type: 'STANDARD' }, 'INVALID');
  await refused('create_budget', { ...args, p_gl: null, p_type: null }, 'INVALID');
  await refused('create_budget', { ...args, p_gl: FREIGHT, p_type: 'POOL' }, 'INVALID');
  await refused('create_budget', { ...args, p_gl: FREIGHT, p_type: 'OTHER' }, 'INVALID');
});
test('create_budget still works without p_type', async () => {
  const { id } = await t.rpc('create_budget', { ...acc, p_name: 'Plain', p_company: 'Company A', p_gl: FREIGHT,
    p_owners: JSON.stringify(OPS), p_attrs: '[]', p_year: 2026, p_amount: 1 });
  expect((await budget(id)).type).toBeUndefined();
});
test('an owner cannot reserve from a pool', async () => {
  const id = await make();
  await refused('reserve_budget', { ...acc, p_requester: 'Kitti Saengthong', p_budget: id, p_year: 2026, p_amount: 1,
    p_source_system: 'Test', p_source_ref: 'P-1' }, 'INVALID');
});
test('a pool can be edited but never gets a G/L account', async () => {
  const id = await make();
  const args = { ...acc, p_budget: id, p_company: 'Company A', p_owners: JSON.stringify(OPS), p_attrs: '[]' };
  await t.rpc('update_budget', { ...args, p_name: 'Project Y', p_gl: '' });
  expect((await budget(id)).name).toBe('Project Y');
  await refused('update_budget', { ...args, p_name: 'Project Y', p_gl: FREIGHT }, 'INVALID');
});
```

- [ ] **Step 3: Run** `bun test tests/db/pool.test.js`. Expected: FAIL, `create_budget` has no parameter `p_type`.

- [ ] **Step 4: Implement in the migration**

- `budgets.type` with check `in ('STANDARD', 'POOL')`; drop `not null` on `gl_account_id`; add check `(type = 'POOL') = (gl_account_id is null)`.
- Drop and recreate `create_budget` and `core_save_details` with the new last parameter, so no overload is left. Treat null `p_type` as `STANDARD`. On update, `core_save_details` uses the stored type and ignores `p_type`. Treat `''` as no G/L account.
- Messages: `Unknown budget type`; `A pool has no G/L account`.
- `reserve_budget`: after the owner check, a pool fails `INVALID`, `This is a pool. Split it into budgets before using it.`
- `update_budget`, `get_snapshot`: `left join gl_accounts`. Snapshot field `'type', nullif(b.type, 'STANDARD')`.
- Copy each function from its newest version: `get_snapshot`, `core_save_details` from `0005`; `create_budget`, `update_budget`, `reserve_budget` from `0003`.
- Repeat revoke and grant for everything that was dropped.

- [ ] **Step 5:** Add `'p_type'` last in `create_budget` in `src/server/functions.js`.
- [ ] **Step 6:** Update the file table, `create_budget` row and G/L note in `docs/db-contract.md`.
- [ ] **Step 7: Run** `bun run test`. Expected: PASS, 0 fail (Supabase tests skip).
- [ ] **Step 8: Commit** `Add the pool budget type`

---

### Task 2: Split a pool

**Files:**
- Modify: `supabase/migrations/0007_pool_budgets.sql`, `src/server/functions.js`, `docs/db-contract.md`, `tests/db/fixtures/seed.json`, `tests/supabase/concurrency.test.js`
- Test: `tests/db/pool.test.js`

**Interfaces:**
- Consumes: Task 1.
- Produces: `split_pool(p_actor text, p_budget text, p_year int, p_lines jsonb, p_note text)` → `{id, total, budgets: [id, …]}`. `p_lines` is `[{name, gl, owners: [{t, n}], amt}]`. Snapshot key `splits: [{id, b, y, at, by, note?, lines: [{b, amt}]}]`, newest first; `at` uses `dt()`.

- [ ] **Step 1: Write the failing tests**

```js
const line = (name, amt, o = {}) => ({ name, gl: FREIGHT, owners: OPS, amt, ...o });
const split = (id, lines, o = {}) => ({ ...acc, p_budget: id, p_year: 2026, p_lines: JSON.stringify(lines), p_note: '', ...o });

test('a split creates budgets, moves the money and keeps the total', async () => {
  const id = await make({ p_attrs: JSON.stringify([{ k: 'costType', v: 'OPEX' }]) });
  const r = await t.rpc('split_pool', split(id, [line('Movers', 300000), line('Storage', 250000)], { p_note: 'Quotes in' }));
  expect(r).toMatchObject({ id: expect.stringMatching(/^SPL-\d{3,}$/), total: 550000 });
  expect((await t.bal(id, 2026)).available).toBe(450000);
  expect((await t.bal(r.budgets[0], 2026)).available).toBe(300000);
  expect((await t.bal(r.budgets[1], 2026)).available).toBe(250000);
  const s = await t.snap();
  expect(s.splits[0]).toMatchObject({ id: r.id, b: id, y: 2026, by: 'Natcha Srisuk', note: 'Quotes in',
    lines: [{ b: r.budgets[0], amt: 300000 }, { b: r.budgets[1], amt: 250000 }] });
  expect(await budget(r.budgets[0])).toMatchObject({ name: 'Movers', co: 'Company A', gl: FREIGHT, owners: OPS });
  expect((await budget(r.budgets[0])).attrs).toContainEqual({ k: 'costType', v: 'OPEX' });
  expect(s.ledger.filter((e) => e.ref === r.id).map((e) => e.t).sort()).toEqual(['TRANSFER_IN', 'TRANSFER_IN', 'TRANSFER_OUT', 'TRANSFER_OUT']);
});
test('a new budget can be used at once', async () => {
  const r = await t.rpc('split_pool', split(await make(), [line('Movers', 100)]));
  expect(await t.rpc('reserve_budget', { ...acc, p_requester: 'Kitti Saengthong', p_budget: r.budgets[0], p_year: 2026, p_amount: 100,
    p_source_system: 'Test', p_source_ref: 'P-2' })).toMatchObject({ held: 100, over: 0 });
});
test('a refused split leaves no trace', async () => {
  const id = await make();
  const bad = [
    [split(id, [line('A', 600000), line('B', 400001)]), 'INSUFFICIENT'],
    [split(id, []), 'INVALID'],
    [split(id, [line('A', 0)]), 'INVALID'],
    [split(id, [line('A', 1, { gl: '' })]), 'INVALID'],
    [split(id, [line('A', 1, { gl: 'Company B|Peak:400100' })]), 'INVALID'],
    [split(id, [line('A', 1, { owners: [] })]), 'INVALID'],
    [split(id, [line('A', 1), line(' a ', 1)]), 'NAME_TAKEN'],
    [split(id, [line('Project X', 1)]), 'NAME_TAKEN'],
    [split('bgt_m0a7x4jp', [line('A', 1)]), 'INVALID'], // not a pool
    [split(id, [line('A', 1)], { p_year: 2025 }), 'YEAR_NOT_OPEN'],
  ];
  for (const [args, code] of bad) await refused('split_pool', args, code);
  for (const p_actor of ['manager-mkt', 'owner', 'approver', 'viewer']) await refused('split_pool', split(id, [line('A', 1)], { p_actor }), 'FORBIDDEN');
});
test('the same split sent twice moves the money once', async () => {
  const id = await make();
  await t.rpc('split_pool', split(id, [line('Movers', 100)]));
  await refused('split_pool', split(id, [line('Movers', 100)]), 'NAME_TAKEN');
});
test('satang add up exactly', async () => {
  const id = await make({ p_amount: 0.3 });
  await t.rpc('split_pool', split(id, [line('A', 0.1), line('B', 0.2)]));
  expect((await t.bal(id, 2026)).available).toBe(0);
  await refused('split_pool', split(id, [line('C', 0.01)]), 'INSUFFICIENT');
});
test('a split uses only the money of its year', async () => {
  const id = await make({ p_amount: 100 });
  await t.rpc('set_budget_amount', { ...acc, p_budget: id, p_year: 2027, p_amount: 900, p_expected: 0, p_reason: '' });
  await refused('split_pool', split(id, [line('A', 101)]), 'INSUFFICIENT');
});
test('a pending transfer cannot take money that was split meanwhile', async () => {
  const id = await make({ p_amount: 100 });
  const tr = await t.rpc('create_transfer', { ...acc, p_from: id, p_to: 'bgt_m0a7x4jp', p_year: 2026, p_amount: 60, p_reason: 'x' });
  await t.rpc('split_pool', split(id, [line('A', 50)]));
  await refused('approve_transfer', { p_actor: 'approver', p_transfer: tr.id, p_note: '' }, 'INSUFFICIENT');
});
test('after a split the pool keeps its name, company and used amount', async () => {
  const id = await make();
  await t.rpc('split_pool', split(id, [line('A', 600000)]));
  const args = { ...acc, p_budget: id, p_gl: '', p_attrs: '[]' };
  await refused('update_budget', { ...args, p_name: 'Other', p_company: 'Company A', p_owners: JSON.stringify(OPS) }, 'LOCKED');
  await t.rpc('update_budget', { ...args, p_name: 'Project X', p_company: 'Company A', p_owners: JSON.stringify([{ t: 'company', n: 'Company A' }]) });
  await refused('set_budget_amount', { ...acc, p_budget: id, p_year: 2026, p_amount: 599999, p_expected: 1000000, p_reason: '' }, 'INSUFFICIENT');
});
```

- [ ] **Step 2: Run** `bun test tests/db/pool.test.js`. Expected: FAIL, `split_pool` does not exist.

- [ ] **Step 3: Implement**

- Tables, both with RLS on and all privileges revoked as in `0001`:
  - `budget_splits(id text primary key, pool_id → budgets, year → fiscal_years, note text, created_by text not null, created_at timestamptz default now(), seq identity)`
  - `budget_split_lines(budget_id text primary key → budgets, split_id → budget_splits, amount numeric(18,2) check (> 0), seq identity)`
- Sequence `split_no`; ID format `'SPL-' || to_char(nextval('split_no'), 'FM9999999000')`.
- `split_pool`: `plan_check_lines(p_lines)`, `lock_year(p_year, 'OPEN')`, `lock_budgets(array[p_budget])`, then type, `core_check_live`, amounts through `plan_number` and `core_check_amount`, total against `budget_balance(...).available`. For each line: `new_budget_id()`, `core_save_details` with the pool's company and attributes, split line, `TRANSFER_OUT` on the pool, `TRANSFER_IN` on the new budget.
- Messages: `Only a pool can be split`; `Add at least one budget`; `The pool does not have enough available`.
- `update_budget`: a pool with a split fails `LOCKED`, `This pool is already split, so its name and company are fixed`.
- `set_budget_amount`: for a pool the `INSUFFICIENT` message is `The new amount is below what was already split or transferred out`.
- `get_snapshot`: add `splits`.
- `reset_sample_data`: delete `budget_split_lines`, then `budget_splits`, before `budgets`; load the new `type` and `splits`; `left join` the G/L account; set `split_no`.
- `sample_data()`: rename the current one to `sample_data_0006`, wrap it, and append:

| Item | Values |
|---|---|
| Pool | `bgt_r8p5k3vd`, Company A, `Office relocation`, owner `OPS, Company A`, no attributes |
| New budget | `bgt_n6j2f9sw`, Company A, `Relocation movers`, `Company A\|Peak:400100`, owner `OPS, Company A` |
| Ledger | pool `ALLOCATE` 1000000, `2026-06-01 09:00`, ref `FY2026`; pool `TRANSFER_OUT` and new budget `TRANSFER_IN` 300000, `2026-07-15 10:30`, ref `SPL-001`; all by `Natcha Srisuk` |
| Split | `SPL-001`, 2026, `2026-07-15 10:30`, by `Natcha Srisuk`, note `Mover selected` |

- [ ] **Step 4:** Add the same rows to `tests/db/fixtures/seed.json`, with a new top-level `splits` key in snapshot shape.
- [ ] **Step 5:** Add `split_pool: ['p_actor', 'p_budget', 'p_year', 'p_lines', 'p_note']` to `functions.js`, and `split_pool`, `splits`, `SPL-` to `docs/db-contract.md`.
- [ ] **Step 6:** Add a skipped-without-Supabase test to `tests/supabase/concurrency.test.js`: 10 parallel splits of 100000 with different names on `bgt_r8p5k3vd` (700000 available); assert exactly 7 succeed and the pool ends at 0.
- [ ] **Step 7: Run** `bun run test`. Expected: PASS, 0 fail.
- [ ] **Step 8: Commit** `Split a pool into budgets`

---

### Task 3: Pools in Plan, Adjust and year preparation

**Files:**
- Modify: `supabase/migrations/0007_pool_budgets.sql`, `src/snapshot.js`, `src/BudgetApp.jsx` (`lineErr`, plan `lines`, `approve`), `src/View.jsx` (plan review G/L cell), `docs/db-contract.md`
- Test: `tests/db/pool.test.js`, `tests/app/snapshot.test.js`

**Interfaces:**
- Produces: Accounting's plan review line accepts `type: 'POOL'`. The approved line stores `type` for pools only.

- [ ] **Step 1: Write the failing tests**

```js
test('Accounting can approve a new plan line as a pool', async () => {
  const lines = JSON.stringify([{ id: 1, name: 'Expo 2027', cat: 'Advertising', cost: 'OPEX', amt: 500000, reason: 'Not detailed yet' }]);
  const { id } = await t.rpc('create_plan', { p_actor: 'manager-mkt', p_company: 'Company A', p_year: 2027, p_lines: lines });
  await t.rpc('submit_plan', { p_actor: 'manager-mkt', p_plan: id, p_lines: lines });
  const a = { ...acc, p_plan: id, p_version: 1, p_note: '' };
  await refused('approve_plan', { ...a, p_lines: JSON.stringify([{ id: 1 }]) }, 'INVALID');
  await t.rpc('approve_plan', { ...a, p_lines: JSON.stringify([{ id: 1, type: 'POOL' }]) });
  const s = await t.snap();
  expect(s.budgets.at(-1)).toMatchObject({ name: 'Expo 2027', type: 'POOL' });
  expect(s.plans.find((p) => p.id === id).lines[0].type).toBe('POOL');
});
test('prepare next year sets a pool amount', async () => {
  const id = await make();
  await t.rpc('prepare_year', { ...acc, p_year: 2027, p_amounts: { [id]: 5 }, p_end: [] });
  expect((await t.bal(id, 2027)).available).toBe(5);
});
test('an adjustment changes what is left in a pool, never below zero', async () => {
  const id = await make({ p_owners: JSON.stringify([{ t: 'department', n: 'MKT, Company A' }]) });
  await t.rpc('split_pool', split(id, [line('A', 600000)]));
  const m = { p_actor: 'manager-mkt' };
  const x = await t.rpc('create_adjustment', { ...m, p_company: 'Company A', p_year: 2026 });
  const p_lines = JSON.stringify([{ b: id, amt: 100000, note: '' }]);
  await t.rpc('submit_adjustment', { ...m, p_adjustment: x.id, p_lines, p_reason: 'Smaller office' });
  const a = { ...acc, p_adjustment: x.id, p_version: 1, p_note: '' };
  await refused('approve_adjustment', { ...a, p_lines: JSON.stringify([{ b: id, appr: -1 }]) }, 'INVALID');
  await t.rpc('approve_adjustment', { ...a, p_lines: '[]' });
  expect((await t.bal(id, 2026)).available).toBe(100000);
});
```

In `snapshot.test.js`, extend `review choices last until a new version arrives` so the old line has `type: 'POOL'` and the merged line keeps it.

- [ ] **Step 2: Run** `bun test tests/db/pool.test.js tests/app/snapshot.test.js`. Expected: the plan test and snapshot test FAIL; the other two PASS already.
- [ ] **Step 3: Implement** `approve_plan` (copy from `0005`): read `o ->> 'type'`; for `POOL` skip the G/L check and pass the type on; other values than `POOL`, `STANDARD` or none fail `INVALID`. Add `'type'` to `REVIEW` in `src/snapshot.js`.
- [ ] **Step 4: Implement the review UI:** for a new line, a `Type` select (`Standard`, `Pool`) above the G/L selects. `Pool` hides them and clears `src` and `gl`. `lineErr` skips the G/L check for `POOL`. Send `type` in `p_lines`.
- [ ] **Step 5: Run** `bun run test`. Expected: PASS.
- [ ] **Step 6: Commit** `Let Accounting approve a planned budget as a pool`

---

### Task 4: Create, list, Summary and export

**Files:**
- Modify: `src/BudgetApp.jsx` (`glName`, `tree`, `saveForm`, `form`, `uList`, Summary `save`), `src/View.jsx` (form), `src/BudgetTable.jsx` (header), `src/export.js`
- Test: `tests/app/export.test.js`

**Interfaces:**
- Consumes: snapshot `type`, `create_budget` `p_type`.
- Produces: `isPool(b)` = `b.type === 'POOL'`, exported from new file `src/split.js`; export rows take `type: 'Standard' | 'Pool'`.

- [ ] **Step 1: Write the failing test:** in `export.test.js` add `type: 'Standard'` to `b1` and make `b2` a pool with `type: 'Pool'` and empty `src`, `code`, `gl`. Expect `'Standard'` after the name in the `b1` row, `cells(budgets.data[2]).slice(2, 7)` to equal `['Pool', 'Company A', null, null, null]`, and the pending column index to move from 13 to 14.
- [ ] **Step 2: Run** `bun test tests/app/export.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement the export:** column `Type` after `Budget`, width 11; Summary passes `type`.
- [ ] **Step 4: Implement the form:** radio group `Type`, new budgets only; editing shows the type as text.
  - `Standard`: `Ready to spend. Needs a G/L account.`
  - `Pool`: `Set money aside. Split it into budgets before anyone can spend.`
  - Pool hides the G/L block, clears `gl` and `src`, skips the `gl` error and sends `p_gl: ''`, `p_type: 'POOL'`.
  - For a pool the owners label is `Owners (who can see this pool)` with hint `They cannot spend from it. New budgets start with the same owners.`, and the amount hint is `Full-year amount. Split it before anyone can spend.`
- [ ] **Step 5: Implement the list:** in `tree`, before the G/L sources of each company, a level 2 group `Pools (no G/L account)` with key `yy|co|pool`, its budgets sorted by name. Reuse one leaf function for pools and G/L budgets. `glName(undefined)` returns `No G/L account`. A G/L source filter hides pools. Header text: `Year / company / source or pools / G/L account / budget`.
- [ ] **Step 6:** Leave pools out of `uList` in Try a budget.
- [ ] **Step 7: Run** `bun run test && bun run build`. Expected: PASS, build succeeds.
- [ ] **Step 8: Check in the browser** (`bun run dev`): the list and Summary show `Office relocation` with 700,000 under Company A, and Company A's total equals the sum of its groups; create a pool; Try a budget does not offer it.
- [ ] **Step 9: Commit** `Create and list pools`

---

### Task 5: Split screen, detail, history and year closing

**Files:**
- Create: `src/SplitPool.jsx`, `tests/app/split.test.js`
- Modify: `src/split.js`, `src/BudgetApp.jsx` (`allow`, `nav`, `isUsed`, `b`, `tabs`, `hi`, `fx`, Summary `log`), `src/View.jsx`

**Interfaces:**
- Consumes: `split_pool`, snapshot `splits`, `isPool`.
- Produces in `src/split.js`:
  - `splitCheck(rows, available, taken) → {errors: string[], total, left, ok}`. `rows` are `{name, src, gl, owners, amt}`; `taken(name) → boolean`; `errors` has one entry per row, `''` when fine.
  - `poolTotals(balance, splits, poolId, year) → {aside, split, left}`, where `balance` is the result of `bal()`, `left = balance.av`, `split` is the sum of that pool's split lines in the year, `aside = left + split`.
  - `poolOf(splits, budgetId) → {id, pool} | null`.

- [ ] **Step 1: Write the failing tests** in `tests/app/split.test.js`

```js
const row = (o) => ({ name: 'A', src: 'Peak', gl: 'G', owners: [{ t: 'company', n: 'C' }], amt: 10, ...o });
const none = () => false;
test('checks every row and the total', () => {
  expect(splitCheck([row(), row({ name: 'B', amt: 20 })], 50, none)).toEqual({ errors: ['', ''], total: 30, left: 20, ok: true });
  expect(splitCheck([row({ name: ' ' })], 50, none).errors).toEqual(['Enter a budget name']);
  expect(splitCheck([row()], 50, () => true).errors).toEqual(['This name is already used in the company']);
  expect(splitCheck([row(), row({ name: ' a ' })], 50, none).errors).toEqual(['', 'This name is already used in this split']);
  expect(splitCheck([row({ gl: '' })], 50, none).errors).toEqual(['Select a G/L source and account']);
  expect(splitCheck([row({ owners: [] })], 50, none).errors).toEqual(['Add at least one owner']);
  expect(splitCheck([row({ amt: 0 })], 50, none).errors).toEqual(['Enter an amount']);
  expect(splitCheck([row({ amt: 51 })], 50, none)).toMatchObject({ left: -1, ok: false });
  expect(splitCheck([], 50, none).ok).toBe(false);
});
test('totals and origin of a split', () => {
  const splits = [{ id: 'SPL-001', b: 'p', y: 2026, lines: [{ b: 'x', amt: 300 }] }, { id: 'SPL-002', b: 'p', y: 2027, lines: [{ b: 'z', amt: 5 }] }];
  expect(poolTotals({ av: 700 }, splits, 'p', 2026)).toEqual({ aside: 1000, split: 300, left: 700 });
  expect(poolOf(splits, 'x')).toEqual({ id: 'SPL-001', pool: 'p' });
  expect(poolOf(splits, 'p')).toBeNull();
});
```

- [ ] **Step 2: Run** `bun test tests/app/split.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Build the split screen:** screen key `split`, Accounting only, `Budget list` stays highlighted. Title `Split {name}, {year}`. One row per budget: name, G/L source, G/L account, owners (add and remove, starting from the pool's owners), amount, remove. Then `+ Add budget`, Total, Left (red when negative), `Note (optional)`, `Cancel`, `Split`. Row errors show after the first try. `Split` is disabled while `S.busy`, when `left < 0`, or when the year is not `OPEN`. On success go to the pool with toast `{id}: {n} budgets created, {total} THB`. A refusal keeps everything typed and shows the message.
- [ ] **Step 5: Detail of a pool:** chip `Pool` instead of the G/L text; `Split` button for Accounting, disabled when the year is not `OPEN` or nothing is left; figures `Set aside`, `Split out`, `Left to split`; tab `Budgets from this pool` (budget, split ID, date, amount, opens the budget) in place of `Reservations`. If the remembered tab does not exist for this budget, show `overview`. `isUsed` is also true for a pool with splits; lock note `This pool is already split, so its name and company are locked.` A budget from a split shows a link `Split from {pool name}`; plain text if this role cannot see the pool.
- [ ] **Step 6: History and Summary:** the Transfer tab lists one row per split line with chip `Split`, status filter `Split` and its own sum. Sort the tab by date, then ID, newest first. In the Summary log, `SPL-` entries read `Split out` and `Split in`.
- [ ] **Step 7: Fiscal year:** while `OPEN`, list pools with money left in that year above the button: `{n} pools still have {sum} THB that is not split. It cannot be split after this change and does not carry over.` It never blocks the change.
- [ ] **Step 8: Run** `bun run test && bun run build`. Expected: PASS, build succeeds.
- [ ] **Step 9: Check in the browser:** split 300,000 and 250,000 out of a new 1,000,000 pool and see 450,000 left in list, detail and ledger; try too much, a duplicate name and an empty row; open a budget's Reservations tab, then a pool; check History and the fiscal year warning.
- [ ] **Step 10: Commit** `Add the split screen and pool details`

---

### Task 6: Rules and final check

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1:** Update `CLAUDE.md` in Thai: terms (Pool, Split), domain model (`type`, `BudgetSplit`), the G/L rule (Standard needs one, Pool has none), Split flow and that it needs no Approver **[ยืนยัน]**, year closing, screens table, file table (`src/split.js`, `src/SplitPool.jsx`), and section 9 row on the G/L account. Mark design choices that the owner did not decide as **[สมมติ]**.
- [ ] **Step 2: Run** `bun run test && bun run build`. Expected: PASS.
- [ ] **Step 3: Check in the browser** as Accounting, Marketing Manager, IT Manager, Budget Owner, Approver and Viewer: only Accounting sees `Split`; managers see only pools of their departments; no console errors.
- [ ] **Step 4: Commit** `Document pools and splits`
- [ ] **Step 5: Stop.** Report the result. Applying `0007` to Supabase and pushing need the owner's approval. The order is migration first, then push: the old app works with the new database, but the new app does not work with the old one.
