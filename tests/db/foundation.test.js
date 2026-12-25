import { beforeAll, expect, test } from 'bun:test';
import { freshDb } from './helper.js';
import seed from './fixtures/seed.json';

let t;
beforeAll(async () => {
  t = await freshDb();
}, 30000);

// Empty values and missing values mean the same thing to the UI.
const norm = (v) =>
  Array.isArray(v)
    ? v.map(norm)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([k, x]) => x !== '' && !(k === 'vers' && !x.length))
            .map(([k, x]) => [k, norm(x)]),
        )
      : v;

test('the snapshot equals the old in-browser sample data', async () => {
  const s = await t.snap();
  expect(Object.keys(s).sort()).toEqual(Object.keys(seed).sort());
  for (const k of Object.keys(seed)) expect(norm(s[k])).toEqual(norm(seed[k]));
});

test('balances follow the ledger for every budget and year', async () => {
  for (const b of seed.budgets)
    for (const y of [2025, 2026, 2027]) {
      const sum = (...types) => seed.ledger.filter((e) => e.b === b.id && e.y === y && types.includes(e.t)).reduce((a, e) => a + e.amt, 0);
      const amount = sum('ALLOCATE', 'ADJUST', 'TRANSFER_IN') - sum('TRANSFER_OUT');
      const consumed = sum('CONSUME');
      const reserved = sum('RESERVE') - sum('RELEASE') - consumed;
      expect(await t.bal(b.id, y)).toMatchObject({ amount, consumed, reserved, available: amount - reserved - consumed });
    }
});

test('the ledger is append-only and sent versions are locked', async () => {
  for (const q of [
    'update ledger_entries set amount = 1',
    'delete from ledger_entries',
    'truncate ledger_entries',
    "update adjustment_versions set reason = 'x'",
    "update plan_versions set note = 'x' where status = 'RETURNED'",
    'delete from plan_versions',
  ])
    expect(
      await t.db.exec(q).then(
        () => 'ok',
        (e) => e.detail,
      ),
    ).toBe('IMMUTABLE');
});

test('public roles reach nothing, and the server only reaches its functions', async () => {
  const { rows: tables } = await t.db.query("select tablename as n, rowsecurity as rls from pg_tables where schemaname = 'public'");
  expect(tables.length).toBeGreaterThan(15);
  for (const { n, rls } of tables) {
    expect(rls).toBe(true);
    for (const r of ['anon', 'authenticated', 'service_role']) {
      const q = await t.db.query('select has_table_privilege($1, $2, $3) as p', [
        r,
        `public.${n}`,
        'select, insert, update, delete, truncate',
      ]);
      expect([n, r, q.rows[0].p]).toEqual([n, r, false]);
    }
  }
  const { rows: open } = await t.db.query(`
    select p.oid::regprocedure::text as f, r.rolname from pg_proc p, pg_roles r
    where p.pronamespace = 'public'::regnamespace and r.rolname in ('anon', 'authenticated') and has_function_privilege(r.oid, p.oid, 'execute')`);
  expect(open).toEqual([]);
  // Whatever the server may call must run as its owner with a fixed search_path.
  const { rows: weak } = await t.db.query(`
    select p.oid::regprocedure::text as f from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('service_role', p.oid, 'execute')
      and (not p.prosecdef or p.proconfig is null)`);
  expect(weak).toEqual([]);
});

test('reset restores the sample data', async () => {
  const before = await t.snap();
  await t.db.query("select add_entry('bgt_m0a7x4jp', 2026, 'ADJUST', 5, 'x', 'x')");
  expect((await t.snap()).ledger.length).toBe(before.ledger.length + 1);
  await t.rpc('reset_sample_data');
  expect(await t.snap()).toEqual(before);
});
