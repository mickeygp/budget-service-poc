# Project Request Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a manager request all the budget of one project in one document, and turn it into plan, adjustment and transfer requests when the Approver approves it.

**Architecture:** Rules live in Postgres functions in one new migration. A project keeps its header and lines as jsonb with immutable versions, like plans. `approve_project` creates the follow-up requests in one transaction by calling the existing `submit_plan` and `submit_adjustment` as the manager who sent the project, so their rules apply unchanged. No ledger entry is written by a project.

**Tech Stack:** Next.js (App Router), React, JavaScript, Postgres (Supabase; PGlite in tests), bun.

**Spec:** `docs/superpowers/specs/2026-12-28-project-request-design.md`

## Global Constraints

- Use bun only. Never npm, yarn or pnpm. No new dependencies.
- Work on branch `project-request`. Never push: a push to `main` deploys production.
- Never edit migrations `0001`–`0008`. All SQL goes in `supabase/migrations/0009_project_requests.sql`.
- UI text, code, comments and commit messages are in English. `CLAUDE.md` is in Thai.
- Decreases are `#A3231B`, increases `#117A45`, always with + or −.
- Every new SQL function: `set search_path = public, pg_temp`. API functions are also `security definer`, revoked from `public, anon, authenticated, service_role`, then granted to `service_role`. Helpers are revoked from all four. New tables have RLS enabled and no policy.
- Lock order: year, `lock_budgets()`, document row. Check status, version and balances only after locking.
- Business errors use `fail(code, message)`.
- Only sample data. No real names, customers or amounts.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. Two approvals of the same project (double click, two tabs): the second is refused with `WRONG_STATUS` and creates nothing. (Task 2)
2. Two transfers out of one budget that each fit but together do not: refused at submit. (Task 1)
3. A line whose action was switched still carries fields of the old action: the database drops them. (Task 1)
4. An amount typed as `-`, `-50000` or pasted as `−50,000`: the minus is never lost silently. (Tasks 3 and 4)
5. A refresh or late save arrives while the manager types in the title or a line: the typing stays. (Task 4)

## File Structure

| File | Responsibility |
|---|---|
| Create `supabase/migrations/0009_project_requests.sql` | Tables, `project_id` links, functions, snapshot, reset, sample data |
| Create `src/project.js` | Pure rules for the screen: totals, margin, line errors, target document, follow-up status |
| Create `src/ProjectRequest.jsx` | List, edit, review and view screens |
| Modify `src/BudgetApp.jsx` | State, draft saving, view model `pq`, inbox, versions, badges |
| Modify `src/View.jsx` | Mount the screen, inbox filter option, project badges |
| Modify `src/snapshot.js`, `src/server/functions.js` | Draft merge, allow-list |
| Create `tests/db/project.test.js`, `tests/app/project.test.js`, `tests/app/project-screens.test.js` | Tests |
| Modify `tests/db/fixtures/seed.json`, `tests/app/snapshot.test.js`, `docs/db-contract.md`, `CLAUDE.md` | Fixture, draft test, docs |

## Shared shapes

```text
head     {title, desc, start, end, proj, cost}   start/end 'YYYY-MM-DD' or absent, proj/cost number or absent
line     NEW       {id, act, name, type?, cat, amt, note}      type only when 'POOL'
         CHANGE    {id, act, b, amt, note}                     amt is a difference, may be negative
         TRANSFER  {id, act, from, b, amt, note}               b receives
         USE       {id, act, b, amt, note}
project  {id, y, co, dept, by, st, at, dBy?, dAt?, note?, head, lines, vers}
version  {n, at, by, st, dBy?, dAt?, note?, head, lines}
```

In a draft, `b`, `from`, `name` may be `''` and `amt` may be 0. `plans`, `adjs` and `transfers` in the snapshot get `prj` (the project ID) when they come from a project.

---

### Task 1: Project documents in the database

**Files:**
- Create: `supabase/migrations/0009_project_requests.sql`, `tests/db/project.test.js`
- Modify: `src/server/functions.js`, `tests/db/fixtures/seed.json`

**Interfaces:**
- Consumes: `plan_department`, `plan_check_scope`, `plan_check_status`, `plan_lock_year`, `plan_check_budget`, `plan_number`, `plan_check_lines`, `core_check_live`, `core_check_amount`, `core_text`, `split_in`, `budget_balance`, `protect_version`
- Produces (API):
  - `create_project(p_actor text, p_company text, p_year int)` → `{id}`
  - `save_project(p_actor text, p_project text, p_head jsonb, p_lines jsonb)` → `{id}`
  - `submit_project(p_actor text, p_project text, p_head jsonb, p_lines jsonb)` → `{id, version}`
  - `delete_project(p_actor text, p_project text)` → `{}`
- Produces (helpers for Task 2):
  - `project_get(p_project text) returns project_requests` (locks the row, `NOT_FOUND`)
  - `project_budget_ids(p_lines jsonb) returns text[]` (every `b` and `from`)
  - `project_in_plan(p_budget text, p_year int) returns boolean`: true when `base + split_in() = 0`
  - `project_check(p_department text, p_year int, p_head jsonb, p_lines jsonb) returns void`

- [ ] **Step 1: Create branch `project-request` and commit the spec and this plan**

```bash
git switch -c project-request
git add docs/superpowers/specs/2026-12-28-project-request-design.md docs/superpowers/plans/2026-12-28-project-request.md
git commit -m "Add the project request design and plan"
```

- [ ] **Step 2: Write the failing tests** in `tests/db/project.test.js`, with the `t`, `refused`, `close` setup of `tests/db/planning.test.js`

```js
const TRAVEL = 'bgt_m0a7x4jp', BRAND = 'bgt_5fj0y7ke', EVENT = 'bgt_x81bs4mg', LAUNCH = 'bgt_2tr9e5cd', ETRAVEL = 'bgt_h6q3w0vn';
const LAPTOPS = 'bgt_w5n2c7bq', POOL = 'bgt_r8p5k3vd', COMPANY = 'bgt_7k2m9qxa';
const head = { title: 'Songkran', desc: 'New customers', start: '2026-03-01', end: '2027-06-30', proj: 3000000, cost: 2000000 };
const lines = [
  { id: 1, act: 'NEW', name: 'Songkran event', cat: 'Advertising', amt: 500000, note: '' },
  { id: 2, act: 'CHANGE', b: LAUNCH, amt: 200000, note: 'More ads' },
  { id: 3, act: 'TRANSFER', from: BRAND, b: TRAVEL, amt: 100000, note: '' },
  { id: 4, act: 'USE', b: ETRAVEL, amt: 50000, note: '' },
];
const make = async (o = {}) => (await t.rpc('create_project', { ...mkt, p_company: 'Company A', p_year: 2026, ...o })).id;
const args = (id, h = head, l = lines) => ({ ...mkt, p_project: id, p_head: J(h), p_lines: J(l) });
const project = async (id) => (await t.snap()).projects.find((x) => x.id === id);

test('draft, saved, sent, locked', async () => {
  const id = await make();
  expect(id).toBe('PRJ-003');
  expect(await project(id)).toMatchObject({ st: 'DRAFT', dept: 'MKT', co: 'Company A', y: 2026, by: 'Siriporn Chaiwat', lines: [], vers: [] });
  await t.rpc('save_project', args(id));
  expect(await project(id)).toMatchObject({ head, lines });
  expect(await t.rpc('submit_project', args(id))).toEqual({ id, version: 1 });
  expect(await project(id)).toMatchObject({ st: 'SUBMITTED', vers: [{ n: 1, st: 'SUBMITTED', head, lines }] });
  await refused('save_project', args(id), 'WRONG_STATUS');
  await refused('delete_project', { ...mkt, p_project: id }, 'WRONG_STATUS');
});

test('a draft may be unfinished, a sent project may not', async () => {
  const id = await make();
  const half = [{ id: 1, act: 'NEW', name: '', cat: '', amt: 0, note: '' }, { id: 2, act: 'TRANSFER', from: '', b: '', amt: 0, note: '' }];
  await t.rpc('save_project', args(id, {}, half));
  for (const [h, l] of [
    [{ ...head, title: ' ' }, lines],
    [{ ...head, desc: '' }, lines],
    [{ ...head, end: '2026-02-28' }, lines],
    [head, []],
    ...half.map((x) => [head, [x]]),
    [head, [{ ...lines[1], b: '' }]],
    [head, [{ ...lines[1], amt: 0 }]],
    [head, [{ ...lines[2], b: BRAND }]],
  ])
    await refused('submit_project', args(id, h, l), 'INVALID');
  await t.rpc('submit_project', args(id, { title: 'T', desc: 'D' }, lines)); // dates, projection and cost are optional
});

test('refuses header values that are not valid, also in a draft', async () => {
  const id = await make();
  for (const h of [{ proj: -1 }, { cost: 'x' }, { start: '2026-02-30' }, { title: 'x'.repeat(201) }, { desc: 'x'.repeat(4001) }])
    await refused('save_project', args(id, h), 'INVALID');
});

test('fields of another action are dropped', async () => {
  const id = await make();
  await t.rpc('save_project', args(id, head, [{ id: 1, act: 'USE', b: ETRAVEL, from: BRAND, name: 'x', type: 'POOL', cat: 'Travel', gl: 'x', amt: 5, note: '' }]));
  expect((await project(id)).lines).toEqual([{ id: 1, act: 'USE', b: ETRAVEL, amt: 5, note: '' }]);
});

test('only budgets of the own department, for both sides of a transfer', async () => {
  const id = await make();
  for (const l of [{ ...lines[1], b: LAPTOPS }, { ...lines[2], from: LAPTOPS }, { ...lines[2], b: LAPTOPS }, { ...lines[3], b: COMPANY }])
    await refused('submit_project', args(id, head, [l]), 'INVALID');
});

test('a budget gives or receives, once per action', async () => {
  const id = await make();
  for (const l of [
    [lines[2], { id: 9, act: 'CHANGE', b: BRAND, amt: 1000, note: '' }],
    [lines[2], { id: 9, act: 'CHANGE', b: TRAVEL, amt: -1000, note: '' }],
    [lines[2], { id: 9, act: 'TRANSFER', from: TRAVEL, b: LAUNCH, amt: 1000, note: '' }],
    [lines[1], { ...lines[1], id: 9 }],
    [lines[2], { ...lines[2], id: 9 }],
    [lines[3], { ...lines[3], id: 9 }],
  ])
    await refused('submit_project', args(id, head, l), 'INVALID');
});

test('everything a budget gives must be available together', async () => {
  // Brand has 294,500 available in 2026.
  const id = await make();
  const give = (a, b, c) => [
    { id: 1, act: 'CHANGE', b: BRAND, amt: -a, note: '' },
    { id: 2, act: 'TRANSFER', from: BRAND, b: TRAVEL, amt: b, note: '' },
    { id: 3, act: 'TRANSFER', from: BRAND, b: EVENT, amt: c, note: '' },
  ];
  await refused('submit_project', args(id, head, give(100000, 100000, 94501)), 'INSUFFICIENT');
  await t.rpc('submit_project', args(id, head, give(100000, 100000, 94500)));
});

test('names, pools, pending requests and ended budgets', async () => {
  const id = await make();
  await refused('submit_project', args(id, head, [{ ...lines[0], name: ' brand ' }]), 'NAME_TAKEN');
  await refused('submit_project', args(id, head, [lines[0], { ...lines[0], id: 2, name: 'SONGKRAN EVENT' }]), 'NAME_TAKEN');
  await t.db.query("update budget_owners set department_id = (select department_id from project_requests where id = $1) where budget_id = $2", [id, POOL]);
  await refused('submit_project', args(id, head, [{ ...lines[3], b: POOL }]), 'INVALID');
  await t.rpc('set_budget_end', { ...acc, p_budget: LAUNCH, p_last: 2027 });
  const late = await make({ p_year: 2028 });
  await refused('submit_project', args(late, head, [lines[1]]), 'INVALID');
  // IT has ADJ-001 waiting with Laptops in 2026.
  const { id: it2 } = await t.rpc('create_project', { ...it_, p_company: 'Company A', p_year: 2026 });
  await refused('submit_project', { ...args(it2, head, [{ ...lines[1], b: LAPTOPS }]), ...it_ }, 'IN_USE');
});

test('using more than is available is allowed, because nothing is held', async () => {
  const id = await make();
  await t.rpc('submit_project', args(id, head, [{ ...lines[3], amt: 99000000 }]));
});

test('a year that does not exist yet only takes new money', async () => {
  const id = await make({ p_year: 2028 });
  await refused('submit_project', args(id, head, [{ ...lines[1], amt: -1 }]), 'INVALID');
  await refused('submit_project', args(id, head, [lines[2]]), 'INVALID');
  await refused('submit_project', args(id, head, [lines[3]]), 'INVALID');
  await t.rpc('submit_project', args(id, head, [lines[0], lines[1]]));
  expect((await t.snap()).years[2028]).toBeUndefined();
});

test('roles, departments and closed years', async () => {
  const id = await make();
  await refused('create_project', { ...it_, p_company: 'Company B', p_year: 2026 }, 'FORBIDDEN');
  for (const a of ['accounting', 'owner', 'approver', 'viewer'])
    await refused('create_project', { p_actor: a, p_company: 'Company A', p_year: 2026 }, 'FORBIDDEN');
  for (const fn of ['save_project', 'submit_project']) await refused(fn, { ...args(id), ...it_ }, 'FORBIDDEN');
  await refused('delete_project', { ...it_, p_project: id }, 'FORBIDDEN');
  await refused('create_project', { ...mkt, p_company: 'Company A', p_year: 2025 }, 'YEAR_NOT_OPEN');
  await close(2026);
  await refused('submit_project', args(id), 'YEAR_NOT_OPEN');
  await t.rpc('delete_project', { ...mkt, p_project: id });
  expect(await project(id)).toBeUndefined();
});

test('a sent version is locked', async () => {
  for (const q of ["update project_request_versions set head = '{}'", 'delete from project_request_versions'])
    expect(await t.db.exec(q).then(() => 'ok', (e) => e.detail)).toBe('IMMUTABLE');
});
```

- [ ] **Step 3: Run `bun test tests/db/project.test.js`.** Expected: FAIL, `create_project` does not exist

- [ ] **Step 4: Create the tables in `0009_project_requests.sql`**

```sql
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
  actor_id text not null references actors,   -- the follow-up requests are sent as this actor
  head jsonb not null,
  lines jsonb not null,
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'RETURNED', 'APPROVED')),
  decided_by text,
  decided_at timestamptz,
  note text,
  primary key (project_id, number)
);
alter table plans add column project_id text references project_requests;
alter table adjustments add column project_id text references project_requests;
alter table transfers add column project_id text references project_requests;
```

Add the `protect_version` trigger to the versions table and enable RLS on both. Index the three `project_id` columns.

- [ ] **Step 5: Write the helpers and the four API functions**

  - `project_head(p_head jsonb) returns jsonb` keeps only the six head keys, drops empty ones, trims `title` (at most 200) and `desc` (at most 4,000), checks amounts with `plan_number`, and turns a bad date into `INVALID`.
  - `project_clean(p_lines jsonb, p_department text) returns jsonb` keeps only the fields of "Shared shapes" for each `act`, requires unique numeric `id`s like `plan_clean`, checks `cat` against the category options and `type` against `STANDARD`/`POOL`, and calls `plan_check_budget` for every non-empty `b` and `from`. An unknown `act` is `INVALID`. A negative `amt` is allowed only for `CHANGE`.
  - `project_check` holds every rule that applies when sending: the spec's "การเช็ก" list, the once-per-action rule and the give-or-receive rule. A budget gives when it is the source of a transfer or has a negative `CHANGE`. It receives when it is the target of a transfer or has a positive `CHANGE`. `USE` counts as neither.
  - `CHANGE` with `project_in_plan()` true: `amt` must be positive and the budget must not be in a `SUBMITTED` plan of the year. Otherwise: current amount + `amt` must be positive and the budget must not be in a `SUBMITTED` adjustment of the year.
  - In a year that is not in `fiscal_years`, only `NEW` and positive `CHANGE` are allowed (`INVALID`: `<year> is not open yet, so only new money can be requested`).
  - `submit_project` follows `submit_plan`: `plan_lock_year(year, false)`, `lock_budgets`, `project_get`, status, clean, `project_check`, new version.

- [ ] **Step 6: Extend `get_snapshot()`, `reset_sample_data()` and `sample_data()`**

  - Copy both functions from `0008` with `create or replace`. The snapshot gets `projects` (same style as `plans`, ordered by `seq`) and `prj` on plans, adjs and transfers.
  - Reset deletes the project tables after `plans`, `adjustments` and `transfers`, and before `actors` and `departments`. It loads `projects` and sets `project_no`. A sample version finds `actor_id` by its `by` name in `actors`.
  - Rename `sample_data()` to `sample_data_0008()` and wrap it, as `0008` does with `0007`. Add:
    - `PRJ-001`, 2026, Company A, MKT, by Siriporn Chaiwat, `SUBMITTED`, v1 sent `2026-12-22 10:00`. Head: `Year-end roadshow`, `Meet existing customers in three cities before renewals.`, 2026-12-26 to 2027-01-31, projection 1,500,000, cost 900,000. Lines: NEW `Roadshow venues` / Advertising / 200,000; CHANGE `bgt_2tr9e5cd` +100,000; TRANSFER `bgt_5fj0y7ke` → `bgt_m0a7x4jp` 60,000; USE `bgt_h6q3w0vn` 50,000.
    - `PRJ-002`, 2027, Company A, IT, by Anan Phromsiri, `RETURNED`, v1 sent `2026-12-18 14:00`, returned by Wipa Chanpen `2026-12-21 09:30` with `Explain what happens if we wait a year.` Head: `Backup site`, `Keep systems running when the main site is down.`, no dates or amounts. Line: NEW `Backup site`, POOL, 800,000.
  - Add the same two projects to `tests/db/fixtures/seed.json` as `projects`.

- [ ] **Step 7: Add privileges and the allow-list**

End the migration with a `do` block like the one in `0004`: `api` holds the function names of this feature, and it covers every function that starts with `project_`. Revoke `sample_data()` too. Add the four functions with their parameters to `src/server/functions.js`.

- [ ] **Step 8: Run `bun run test`.** Expected: PASS, including the fixture, privilege and allow-list tests

- [ ] **Step 9: Commit** `Add project requests to the database`

---

### Task 2: Approve a project into plan, adjustment and transfer requests

**Files:**
- Modify: `supabase/migrations/0009_project_requests.sql`, `src/server/functions.js`, `tests/db/project.test.js`

**Interfaces:**
- Consumes: Task 1 helpers, `submit_plan`, `submit_adjustment`, `core_check_transfer`
- Produces:
  - `return_project(p_actor text, p_project text, p_note text)` → `{id}`
  - `approve_project(p_actor text, p_project text, p_version int, p_note text)` → `{id, plan, adjustment, transfers}` where `plan` and `adjustment` are an ID or null, and `transfers` is an array of IDs
  - `core_insert_transfer(p_from text, p_to text, p_year int, p_amount numeric, p_reason text, p_by text, p_project text) returns text`

- [ ] **Step 1: Write the failing tests**

```js
const apr = { p_actor: 'approver' };
const send = async (l = lines, y = 2026) => {
  const id = await make({ p_year: y });
  await t.rpc('submit_project', args(id, head, l));
  return id;
};
const ok = (id, v = 1) => t.rpc('approve_project', { ...apr, p_project: id, p_version: v, p_note: '' });

test('approval creates the three requests and moves no money', async () => {
  const id = await send(), before = await t.snap();
  expect(await ok(id)).toEqual({ id, plan: 'PLN-004', adjustment: 'ADJ-003', transfers: ['TRF-015'] });
  const s = await t.snap(), by = 'Siriporn Chaiwat';
  expect(s.ledger).toEqual(before.ledger);
  expect(s.budgets).toEqual(before.budgets);
  expect(s.projects.find((x) => x.id === id)).toMatchObject({ st: 'APPROVED', dBy: 'Wipa Chanpen', vers: [{ st: 'APPROVED' }] });
  expect(s.plans.find((x) => x.id === 'PLN-004')).toMatchObject({
    prj: id, st: 'SUBMITTED', y: 2026, dept: 'MKT', by,
    lines: [{ id: 1, name: 'Songkran event', cat: 'Advertising', amt: 500000, reason: id + ': Songkran' }],
    vers: [{ n: 1, by }],
  });
  expect(s.adjs.find((x) => x.id === 'ADJ-003')).toMatchObject({
    prj: id, st: 'SUBMITTED', by, reason: id + ': Songkran', lines: [{ b: LAUNCH, from: 950000, amt: 1150000, note: 'More ads' }],
  });
  expect(s.transfers.find((x) => x.id === 'TRF-015')).toMatchObject({
    prj: id, st: 'PENDING_APPROVAL', from: BRAND, to: TRAVEL, amt: 100000, by, reason: id + ': Songkran',
  });
});

test('approving the follow-up requests gives what the project asked for', async () => {
  await ok(await send());
  const was = { launch: await t.bal(LAUNCH, 2026), brand: await t.bal(BRAND, 2026), travel: await t.bal(TRAVEL, 2026) };
  const { created } = await t.rpc('approve_plan', { ...acc, p_plan: 'PLN-004', p_version: 1, p_lines: J([{ id: 1, gl: 'Company A|D365BC:10100' }]), p_note: '' });
  expect(created).toBe(1);
  await t.rpc('approve_adjustment', { ...acc, p_adjustment: 'ADJ-003', p_version: 1, p_lines: '[]', p_note: '' });
  await t.rpc('approve_transfer', { ...apr, p_transfer: 'TRF-015', p_note: '' });
  const made = (await t.snap()).budgets.find((b) => b.name === 'Songkran event');
  expect((await t.bal(made.id, 2026)).amount).toBe(500000);
  expect((await t.bal(LAUNCH, 2026)).amount - was.launch.amount).toBe(200000);
  expect((await t.bal(BRAND, 2026)).amount - was.brand.amount).toBe(-100000);
  expect((await t.bal(TRAVEL, 2026)).amount - was.travel.amount).toBe(100000);
});

test('only the requests that are needed are created', async () => {
  expect(await ok(await send([lines[3]]))).toMatchObject({ plan: null, adjustment: null, transfers: [] });
  // Brand has no amount in 2027 yet, so its change goes into a plan.
  const r = await ok(await send([{ id: 1, act: 'CHANGE', b: BRAND, amt: 300000, note: '' }], 2027));
  expect(r).toMatchObject({ plan: 'PLN-004', adjustment: null });
  expect((await t.snap()).plans.find((x) => x.id === r.plan).lines).toMatchObject([{ id: 1, b: BRAND, amt: 300000 }]);
});

test('a new budget keeps its type, and a line note is added to the reason', async () => {
  const id = await send([{ ...lines[0], type: 'POOL', note: 'Venue unknown' }]);
  await ok(id);
  expect((await t.snap()).plans.find((x) => x.prj === id).lines[0]).toMatchObject({ type: 'POOL', reason: id + ': Songkran. Venue unknown' });
});

test('one line that is no longer possible stops everything', async () => {
  const id = await send();
  await t.db.query("select add_entry($1, 2026, 'ADJUST', -200000, 'x', 'x')", [BRAND]);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'INSUFFICIENT');
  expect((await project(id)).st).toBe('SUBMITTED');
});

test('a name taken or a year closed in the meantime stops the approval', async () => {
  const id = await send();
  await t.rpc('create_budget', { ...acc, p_name: 'songkran EVENT', p_company: 'Company A', p_gl: 'Company A|D365BC:10100',
    p_owners: J([{ t: 'company', n: 'Company A' }]), p_attrs: '[]', p_year: 2026, p_amount: 1 });
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'NAME_TAKEN');
  await close(2026);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'YEAR_NOT_OPEN');
  await t.rpc('return_project', { ...apr, p_project: id, p_note: 'Too late' }); // returning still works
});

test('a second approval creates nothing', async () => {
  const id = await send();
  await ok(id);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'WRONG_STATUS');
});

test('return needs a comment, and an old version cannot be approved', async () => {
  const id = await send();
  await refused('return_project', { ...apr, p_project: id, p_note: ' ' }, 'INVALID');
  await t.rpc('return_project', { ...apr, p_project: id, p_note: 'Too much' });
  await t.rpc('submit_project', args(id, head, [lines[0]]));
  expect((await project(id)).vers.map((v) => [v.n, v.st, v.lines.length])).toEqual([[1, 'RETURNED', 4], [2, 'SUBMITTED', 1]]);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'STALE');
  await ok(id, 2);
});

test('only the Approver decides', async () => {
  const id = await send();
  for (const a of ['accounting', 'manager-mkt', 'owner', 'viewer']) {
    await refused('approve_project', { p_actor: a, p_project: id, p_version: 1, p_note: '' }, 'FORBIDDEN');
    await refused('return_project', { p_actor: a, p_project: id, p_note: 'x' }, 'FORBIDDEN');
  }
  await refused('create_transfer', { ...mkt, p_from: BRAND, p_to: TRAVEL, p_year: 2026, p_amount: 1, p_reason: 'x' }, 'FORBIDDEN');
});

test('a returned follow-up plan stays linked when it is sent again', async () => {
  const id = await send(), { plan } = await ok(id);
  await t.rpc('return_plan', { ...acc, p_plan: plan, p_note: 'Lower' });
  await t.rpc('submit_plan', { ...mkt, p_plan: plan, p_lines: J([{ id: 1, name: 'Songkran event', cat: '', amt: 400000, reason: 'Lower' }]) });
  expect((await t.snap()).plans.find((x) => x.id === plan)).toMatchObject({ prj: id, st: 'SUBMITTED', vers: [{}, {}] });
});
```

- [ ] **Step 2: Run `bun test tests/db/project.test.js`.** Expected: the new tests FAIL, `approve_project` does not exist

- [ ] **Step 3: Extract `core_insert_transfer`** from `create_transfer` (check with `core_check_transfer`, take the next `TRF-` number, insert, return the ID) and replace `create_transfer` with the same behaviour on top of it. Its role check stays `accounting`.

- [ ] **Step 4: Write `return_project` and `approve_project`**

  - `return_project` follows `return_plan`, with role `approver`.
  - `approve_project` order: role; read the project; `WRONG_STATUS` check; `plan_lock_year(year, false)`; `lock_budgets(project_budget_ids(lines))`; `project_get`; status; `plan_check_version`; `project_check`; create the follow-ups; set the project and its version to `APPROVED`.
  - Insert the plan and the adjustment as `DRAFT` rows with the project's `department_id`, `project_id` and the sender's name, then call `submit_plan` and `submit_adjustment` with the version's `actor_id`. Do not use `create_plan`: it picks the first department of the manager.
  - Plan lines keep the project line `id`. A `CHANGE` line in a plan has `amt` = the difference. In an adjustment `amt` = current amount + the difference.
  - Reason: `<id>: <title>`, plus `. <note>` for plan lines and transfers when the line has a note. The adjustment's line note is the line's note.
  - Do not create the fiscal year. `approve_plan` does that.

- [ ] **Step 5: Add both functions to the `api` list in the migration and to `src/server/functions.js`**

- [ ] **Step 6: Run `bun run test`.** Expected: PASS

- [ ] **Step 7: Commit** `Turn an approved project into plan, adjustment and transfer requests`

---

### Task 3: Rules the screen needs

**Files:**
- Create: `src/project.js`, `tests/app/project.test.js`

**Interfaces:**
- Produces:
  - `ACTIONS = [['NEW', 'New budget'], ['CHANGE', 'Change amount'], ['TRANSFER', 'Transfer in'], ['USE', 'Use as is']]`
  - `parseSigned(text) → number`: keeps digits, negative when the first non-space character is `-` or `−`
  - `margin(head) → number | null`
  - `projectTotals(lines) → {fresh, moved, have, uses, reduced}`, all zero or positive
  - `targetOf(line, inPlan) → 'Plan' | 'Adjust' | 'Transfer' | ''`, where `inPlan(budgetId) → boolean`
  - `projectErrors(head, lines, ctx) → {title, desc, dates, lines: string[], ok}`, with `ctx = {balance(id) → {al, av}, inPlan(id), taken(name), yearExists}`
  - `followUps(state, project) → [{id, kind: 'Plan' | 'Adjust' | 'Transfer', st, asked, now, lines: [{name, asked, now}]}]`

- [ ] **Step 1: Write the failing tests**

```js
const L = [
  { id: 1, act: 'NEW', name: 'A', amt: 500000 },
  { id: 2, act: 'CHANGE', b: 'x', amt: 200000 },
  { id: 3, act: 'CHANGE', b: 'y', amt: -30000 },
  { id: 4, act: 'TRANSFER', from: 'z', b: 'w', amt: 100000 },
  { id: 5, act: 'USE', b: 'v', amt: 150000 },
];

test('a minus survives typing and pasting', () => {
  expect(['-', '-50000', '−50,000', '50,000', '', '+7'].map(parseSigned)).toEqual([0, -50000, -50000, 50000, 0, 7]);
});

test('totals count every baht once', () => {
  expect(projectTotals(L)).toEqual({ fresh: 700000, moved: 100000, have: 150000, uses: 950000, reduced: 30000 });
});

test('margin needs both numbers and may be negative', () => {
  expect([margin({ proj: 3, cost: 2 }), margin({ proj: 0, cost: 2 }), margin({ proj: 3 }), margin({})]).toEqual([1, -2, null, null]);
});

test('the target follows the action and the yearly amount', () => {
  const inPlan = (id) => id === 'x';
  expect(L.map((l) => targetOf(l, inPlan))).toEqual(['Plan', 'Plan', 'Adjust', 'Transfer', '']);
});

test('errors match the database rules', () => {
  const ctx = { balance: () => ({ al: 100, av: 100 }), inPlan: () => false, taken: (n) => n === 'Taken', yearExists: true };
  const at = (lines, c = {}) => projectErrors({ title: 'T', desc: 'D' }, lines, { ...ctx, ...c }).lines;
  expect(projectErrors({ title: ' ', desc: '', start: '2026-02-02', end: '2026-02-01' }, [], ctx)).toMatchObject({
    title: 'Enter a title', desc: 'Describe why this project is needed', dates: 'The end date is before the start date', ok: false,
  });
  expect(at([{ id: 1, act: 'NEW', name: '', amt: 1 }])).toEqual(['Enter a name']);
  expect(at([{ id: 1, act: 'NEW', name: 'Taken', amt: 1 }])).toEqual(['This name is already used in the company']);
  expect(at([{ id: 1, act: 'CHANGE', b: '', amt: 1 }])).toEqual(['Select a budget']);
  expect(at([{ id: 1, act: 'TRANSFER', from: '', b: 'x', amt: 1 }])).toEqual(['Select a source budget']);
  expect(at([{ id: 1, act: 'USE', b: 'x', amt: 0 }])).toEqual(['Enter an amount']);
  expect(at([{ id: 1, act: 'TRANSFER', from: 'x', b: 'y', amt: 60 }, { id: 2, act: 'TRANSFER', from: 'x', b: 'z', amt: 60 }])).toEqual([
    'The source does not have enough available', 'The source does not have enough available',
  ]);
  expect(at([{ id: 1, act: 'CHANGE', b: 'x', amt: 5 }, { id: 2, act: 'TRANSFER', from: 'x', b: 'y', amt: 5 }])[1]).toBe(
    'A budget cannot give and receive money in the same project',
  );
  expect(at([{ id: 1, act: 'USE', b: 'x', amt: 5 }], { yearExists: false })).toEqual(['Only new money can be requested for this year']);
  expect(at([{ id: 1, act: 'USE', b: 'x', amt: 500 }])).toEqual(['']);
});

test('follow-ups show what was asked and what it is now', () => {
  const project = { id: 'PRJ-1', vers: [{ lines: L }] };
  const state = {
    budgets: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }, { id: 'w', name: 'W' }],
    plans: [{ id: 'PLN-1', prj: 'PRJ-1', st: 'APPROVED', lines: [{ id: 1, name: 'A', amt: 500000, appr: 450000, ok: true }] }, { id: 'PLN-2', lines: [] }],
    adjs: [{ id: 'ADJ-1', prj: 'PRJ-1', st: 'SUBMITTED', lines: [{ b: 'x', from: 1000, amt: 201000 }, { b: 'y', from: 50000, amt: 20000 }] }],
    transfers: [{ id: 'TRF-1', prj: 'PRJ-1', st: 'REJECTED', to: 'w', amt: 100000 }],
  };
  expect(followUps(state, project).map((f) => [f.id, f.kind, f.asked, f.now])).toEqual([
    ['PLN-1', 'Plan', 500000, 450000], ['ADJ-1', 'Adjust', 170000, 170000], ['TRF-1', 'Transfer', 100000, 0],
  ]);
});
```

- [ ] **Step 2: Run `bun test tests/app/project.test.js`.** Expected: FAIL, module not found

- [ ] **Step 3: Implement `src/project.js`** without React or app imports. `followUps` takes `asked` from the first version of each follow-up when it has versions, and otherwise from the row itself. `now` for an approved plan is the sum of `appr` of lines with `ok !== false`, for an approved adjustment the sum of `done`, for a rejected transfer 0.

- [ ] **Step 4: Run it again.** Expected: PASS

- [ ] **Step 5: Commit** `Add the project rules for the screen`

---

### Task 4: Project Request screen

**Files:**
- Create: `src/ProjectRequest.jsx`, `tests/app/project-screens.test.js`
- Modify: `src/BudgetApp.jsx`, `src/View.jsx`, `src/snapshot.js`, `tests/app/snapshot.test.js`

**Interfaces:**
- Consumes: Task 3 functions; `act`, `go`, `touch`, `flush` in `BudgetApp.jsx`
- Produces:
  - Screen key `project`, state keys `pqId`, `pqCo`, `pqY`, `pqNote`, `pqErr`, `pqTry`, and draft kind `projects`
  - View model `v.pq`: `{mode: 'list' | 'edit' | 'review' | 'view', isMgr, rows, create, head, lines, totals, margin, tried, submit, del, note, setNote, approve, back, ret, err}`
  - `<ProjectRequest s={v.pq} />`

- [ ] **Step 1: Write the failing tests**

In `tests/app/snapshot.test.js`, give `snap` a `projects = []` part, and add:

```js
test('typing in a project draft survives a late response', () => {
  const p = (o) => ({ id: 'R', st: 'DRAFT', vers: [], head: { title: 'old' }, lines: [], ...o });
  const typed = p({ head: { title: 'half a ' }, lines: [{ id: 1, act: 'USE', b: '', amt: 0 }] });
  const at = (now) => mergeSnapshot({ ...snap(), projects: [typed] }, { ...snap(), projects: [now] }, { kind: 'projects', id: 'R' }).projects[0];
  expect(at(p())).toEqual(typed);
  expect(at(p({ st: 'SUBMITTED' })).head.title).toBe('old');
});
```

In `tests/app/project-screens.test.js`, with the `view` helper of `pool-screens.test.js`:

```js
const nav = (v) => v.nav.map((n) => n.label);

test('managers, Accounting and the Approver have the menu', async () => {
  for (const role of ['manager-mkt', 'accounting', 'approver']) expect(nav(await view({ role }))).toContain('Project Request');
  for (const role of ['owner', 'viewer']) expect(nav(await view({ role }))).not.toContain('Project Request');
});

test('everyone sees the right projects', async () => {
  const ids = async (role) => (await view({ role, screen: 'project' })).pq.rows.map((r) => r.id);
  expect(await ids('manager-mkt')).toEqual(['PRJ-001']);
  expect(await ids('manager-it')).toEqual(['PRJ-002']);
  expect(await ids('approver')).toEqual(['PRJ-002', 'PRJ-001']);
  const { id } = await t.rpc('create_project', { p_actor: 'manager-it', p_company: 'Company A', p_year: 2026 });
  expect(await ids('accounting')).not.toContain(id); // drafts stay with the manager
});

test('the mode follows the role and the status', async () => {
  const mode = async (role, pqId) => (await view({ role, screen: 'project', pqId })).pq.mode;
  expect(await mode('manager-it', 'PRJ-002')).toBe('edit');
  expect(await mode('manager-mkt', 'PRJ-001')).toBe('view');
  expect(await mode('approver', 'PRJ-001')).toBe('review');
  expect(await mode('approver', 'PRJ-002')).toBe('view');
  expect(await mode('accounting', 'PRJ-001')).toBe('view');
});

test('the page shows totals, targets and margin', async () => {
  const { pq } = await view({ role: 'approver', screen: 'project', pqId: 'PRJ-001' });
  expect(pq.totals).toMatchObject({ fresh: '300,000', moved: '60,000', have: '50,000', uses: '410,000', reduced: '' });
  expect(pq.margin).toBe('600,000');
  expect(pq.lines.map((l) => [l.budget, l.amt, l.creates])).toEqual([
    ['Roadshow venues', '+200,000', 'Plan'], ['Product A launch', '+100,000', 'Adjust'],
    ['Marketing travel', '+60,000', 'Transfer'], ['Event travel', '50,000', '–'],
  ]);
  expect(pq.lines[2].from).toBe('Brand');
});

test('a manager only picks budgets of the department, and never a pool to use as is', async () => {
  const { pq } = await view({ role: 'manager-it', screen: 'project', pqId: 'PRJ-002' });
  expect(pq.lines[0].budgets.map((b) => b.name).sort()).toEqual(['Cloud infrastructure', 'ERP upgrade', 'Laptops', 'Software licenses']);
});
```

- [ ] **Step 2: Run `bun test tests/app`.** Expected: the new tests FAIL

- [ ] **Step 3: Save and merge project drafts**

  - `snapshot.js`: a third kind `projects` that keeps `head` and `lines` from the screen under the same draft condition. No review merge.
  - `flush()`: replace the plan/adjustment ternaries with a map from draft kind to `[function, args(x)]`, adding `projects: ['save_project', {p_project, p_head, p_lines}]`.
  - `run()`: extend the `closes` pattern to `(plan|adjustment|project)`.

- [ ] **Step 4: Add the screen to `BudgetApp.jsx`**

  - `allow.project` for manager, accounting and approver. `navDef` entry `['project', 'Project Request', n]` before `plan`, where `n` counts the manager's `RETURNED` projects and is 0 for the other roles.
  - Rows newest first. Drafts are visible to the manager only.
  - A comment block `/* project request */` builds `pq`. `inPlan(id)` is `bal(id, y).set === 0`. Budget choices are `inDept` budgets of the company that are still live in the year, without pools for `USE`.
  - Changing `act` keeps `id`, `amt` and `note`, and clears the other fields.
  - Submit shows errors only after the first try (`pqTry`), then calls `submit_project` with the lines on the screen. Approve sends `p_version` = the number of versions on the screen. Success toast: `<id> approved. Created PLN-004, ADJ-003, TRF-015`, or `<id> approved` when nothing was created.
  - `go()` resets `pqErr`, `pqNote`, `pqTry`.

- [ ] **Step 5: Build `src/ProjectRequest.jsx`** after the sketches in spec section 4, with the existing classes (`t`, `f`, `b p`, `b d`, `l`, `c`, `m`) and patterns from `SplitPool.jsx`

  - `New project request` on the list asks for company (only when the manager has several) and year.
  - Edit: labelled inputs, `type="date"` for dates, errors with `role="alert"`, `Delete draft` only for `DRAFT`, `Submit for approval`.
  - The amount of `CHANGE` is a small `SignedAmount` component. It keeps its own text while focused, so a lone `-` stays visible, and reports `parseSigned(text)`. Other amounts use the same input as the plan screen.
  - A `USE` amount above available shows `More than the 113,700 available now` as a warning, not an error.
  - Margin has a neutral colour: it is not a change of budget. `Reduced` is shown only when it is above 0.
  - Review: each line also shows the budget's current Amount and Available, then a comment box, `Return` and `Approve`.
  - Helper text on the edit page: `Approving a project does not move money yet. It creates requests that Accounting and the Approver decide.`

- [ ] **Step 6: Mount it in `View.jsx`** next to `SplitPool`: `{v.is.project ? <ProjectRequest s={v.pq} /> : null}`

- [ ] **Step 7: Run `bun run test`.** Expected: PASS

- [ ] **Step 8: Check in the browser** with `bun run dev`: as Marketing Manager create a project with all four actions, type `-` and then `-5000` in a Change amount, reload and see the draft again, submit; as Approver approve it. No console errors.

- [ ] **Step 9: Commit** `Add the Project Request screen`

---

### Task 5: Inbox, created requests, links and versions

**Files:**
- Modify: `src/BudgetApp.jsx`, `src/View.jsx`, `src/ProjectRequest.jsx`, `tests/app/project-screens.test.js`

**Interfaces:**
- Consumes: `followUps`, `projectTotals`, `v.pq` from Task 4
- Produces: `v.pq.created: [{id, kind, st, cls, asked, now, lines, open?}]`; `project: {text, open?}` on plan, adjustment, transfer, history and drawer rows that have `prj`

- [ ] **Step 1: Write the failing tests**

```js
const approve = () => t.rpc('approve_project', { p_actor: 'approver', p_project: 'PRJ-001', p_version: 1, p_note: '' });

test('a waiting project is in the inbox and counted', async () => {
  const v = await view({ role: 'approver', screen: 'approval' });
  expect(v.inbox.find((r) => r.id === 'PRJ-001')).toMatchObject({ kind: 'Project', name: 'Year-end roadshow', amt: '410,000' });
  expect(v.nav.find((n) => n.label === 'Approval inbox').count).toBe(String(v.inbox.length));
  const only = await view({ role: 'approver', screen: 'approval', atype: 'project' });
  expect(only.inbox.map((r) => r.id)).toEqual(['PRJ-001']);
});

test('an approved project lists what it created', async () => {
  await approve();
  const at = async (role) => (await view({ role, screen: 'project', pqId: 'PRJ-001' })).pq.created;
  expect((await at('accounting')).map((c) => [c.kind, c.st, c.asked, c.now])).toEqual([
    ['Plan', 'SUBMITTED', '+200,000', '+200,000'], ['Adjust', 'SUBMITTED', '+100,000', '+100,000'], ['Transfer', 'PENDING_APPROVAL', '60,000', '60,000'],
  ]);
  // A link only where the role can open the page.
  expect((await at('accounting')).map((c) => !!c.open)).toEqual([true, true, true]);
  expect((await at('approver')).map((c) => !!c.open)).toEqual([false, false, true]);
  expect((await at('manager-mkt')).map((c) => !!c.open)).toEqual([true, true, false]);
});

test('follow-up requests name their project', async () => {
  await approve();
  const text = 'PRJ-001 Year-end roadshow';
  expect((await view({ screen: 'plan' })).pl.rows.find((r) => r.id === 'PLN-004').project.text).toBe(text);
  expect((await view({ screen: 'adjust' })).ad.rows.find((r) => r.id === 'ADJ-003').project.text).toBe(text);
  const tr = (await view({ screen: 'transfer' })).transfers;
  expect(tr.find((r) => r.id === 'TRF-015').project.text).toBe(text);
  expect(tr.find((r) => r.id === 'TRF-014').project).toBeUndefined();
});

test('versions compare the header and the lines', async () => {
  const { head, lines } = (await t.snap()).projects.find((p) => p.id === 'PRJ-002');
  await t.rpc('submit_project', { p_actor: 'manager-it', p_project: 'PRJ-002', p_head: J({ ...head, title: 'Second site' }), p_lines: J([{ ...lines[0], amt: 700000 }]) });
  const { vc } = await view({ role: 'approver', screen: 'project', pqId: 'PRJ-002' });
  expect(vc.reason).toBe('Title: Backup site → Second site');
  expect(vc.diff).toMatchObject([{ name: 'Backup site', tag: 'Changed', a: '800,000', b: '700,000', d: '−100,000' }]);
  expect(vc.rows[0].out).toBe('Waiting for the Approver');
});
```

- [ ] **Step 2: Run `bun test tests/app/project-screens.test.js`.** Expected: the new tests FAIL

- [ ] **Step 3: Inbox.** Add `SUBMITTED` projects to `reqs` with type `project` and chip `green`. Opening one goes to the project page, not the drawer, so exclude the type from `cur`. Add the `Project` option to the type filter in `View.jsx`. A decision adds a row to `done` like the others.

- [ ] **Step 4: Created requests and badges.** Show the `Created requests` table from spec section 4 on an approved project, with its lines expandable. For each `prj`, show the badge on the plan and adjustment lists and pages, the transfer list, the transfer tab of History and the approval drawer. The badge is a button for manager, accounting and approver, and plain text for the others. In the created table the transfer link goes to `transfer` for Accounting and to its drawer in the inbox for the Approver while it waits.

- [ ] **Step 5: Versions.** Let `VO` also be the open project. Its line value is `amt`, its key is `id`, and its version total is `Project uses`. A transfer line is named `<target> from <source>`. The header differences go into `vc.reason`, joined with `. `, with labels Title, Description, Start date, End date, Projection, Cost. Restore brings back `head` and `lines` and calls `touch('projects', …)`. The plan and adjustment behaviour does not change.

- [ ] **Step 6: Run `bun run test`.** Expected: PASS. If an older test counts inbox rows, correct its expected value for `PRJ-001` only.

- [ ] **Step 7: Commit** `Link projects with their requests, the inbox and versions`

---

### Task 6: Documentation and final check

**Files:**
- Modify: `docs/db-contract.md`, `CLAUDE.md`

- [ ] **Step 1: Update `docs/db-contract.md`:** the file table, `projects` and `prj` in the snapshot, a "Project functions (0009)" table with the six functions, the line shapes from this plan, and what approval creates.

- [ ] **Step 2: Update `CLAUDE.md`** in Thai, with the labels of the spec (`[ยืนยัน]` for confirmed decisions, `[สมมติ]` for what the spec marks `[เสนอ]`): terms and domain model, roles (the Approver approves projects, the Manager can ask for a transfer only through a project), a Project Request flow, the screen table, the code table, and `pq` in the list of view model objects. Keep the rule that the `project` attribute must not come back, and add that a project is a request, not an attribute.

- [ ] **Step 3: Run `bun run test` and `bun run build` at the same time.** Expected: both pass

- [ ] **Step 4: Go through the `CLAUDE.md` checklist in the browser** as Accounting, Marketing Manager, IT Manager and Approver: approve `PRJ-001`, then its plan, adjustment and transfer, and compare list, detail and ledger. Check Reset sample data afterwards. No console errors.

- [ ] **Step 5: Commit** `Document project requests`

Pushing the migration to Supabase and pushing to `main` are not part of this plan. Both need the owner's permission, and the migration must be there before the new app is deployed.
