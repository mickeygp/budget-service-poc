import { expect, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';

// Needs `bunx supabase start`. It resets the data, so it only ever runs against this machine:
// LOCAL_SUPABASE_URL=http://127.0.0.1:54321 LOCAL_SUPABASE_KEY=<secret key> bun test tests/supabase
const { LOCAL_SUPABASE_URL: url, LOCAL_SUPABASE_KEY: key, LOCAL_SUPABASE_PUBLIC_KEY: publicKey } = process.env;
const local = /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(url || '') && !!key;
const EVENT = 'bgt_x81bs4mg';

const db = local && createClient(url, key, { auth: { persistSession: false } });
const rpc = async (fn, args) => {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.details });
  return data;
};
const reserve = (ref, amount) =>
  rpc('reserve_budget', {
    p_actor: 'accounting',
    p_requester: 'Pakorn Wattanakul',
    p_budget: EVENT,
    p_year: 2026,
    p_amount: amount,
    p_source_system: 'ProcureApp',
    p_type: 'Purchase Request',
    p_source_ref: ref,
  });
const balance = (s) => {
  const sum = (...t) => s.ledger.filter((e) => e.b === EVENT && e.y === 2026 && t.includes(e.t)).reduce((a, e) => a + e.amt, 0);
  const consumed = sum('CONSUME');
  const reserved = sum('RESERVE') - sum('RELEASE') - consumed;
  return { reserved, available: sum('ALLOCATE', 'ADJUST', 'TRANSFER_IN') - sum('TRANSFER_OUT') - reserved - consumed };
};

test.skipIf(!local)('30 reservations at once never hold more than the budget has', async () => {
  await rpc('reset_sample_data');
  const before = balance(await rpc('get_snapshot'));
  const amount = Math.ceil(before.available / 10);
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => reserve('RACE-' + i, amount)));
  const after = balance(await rpc('get_snapshot'));
  expect(after.available).toBe(0);
  expect(all.reduce((a, r) => a + r.held, 0)).toBe(before.available);
  await rpc('reset_sample_data');
});

test.skipIf(!local)('the same request sent 20 times at once is reserved once', async () => {
  await rpc('reset_sample_data');
  const all = await Promise.all(Array.from({ length: 20 }, () => reserve('RACE-SAME', 100)));
  expect(new Set(all.map((r) => r.id)).size).toBe(1);
  expect(all.filter((r) => !r.duplicate).length).toBe(1);
  await rpc('reset_sample_data');
});

test.skipIf(!local)('10 splits at once never take more than the pool has', async () => {
  await rpc('reset_sample_data');
  const POOL = 'bgt_r8p5k3vd'; // 700,000 available
  const all = await Promise.allSettled(
    Array.from({ length: 10 }, (_, i) =>
      rpc('split_pool', {
        p_actor: 'accounting',
        p_budget: POOL,
        p_year: 2026,
        p_lines: [{ name: 'Race ' + i, gl: 'Company A|Peak:400100', owners: [{ t: 'company', n: 'Company A' }], amt: 100000 }],
        p_note: '',
      }),
    ),
  );
  expect(all.filter((r) => r.status === 'fulfilled').length).toBe(7);
  const { ledger } = await rpc('get_snapshot');
  const left = ledger.filter((e) => e.b === POOL).reduce((a, e) => a + (e.t === 'TRANSFER_OUT' ? -e.amt : e.amt), 0);
  expect(left).toBe(0);
  await rpc('reset_sample_data');
});

test.skipIf(!local || !publicKey)('the public key reaches nothing', async () => {
  const anon = createClient(url, publicKey, { auth: { persistSession: false } });
  expect((await anon.rpc('get_snapshot')).error).toBeTruthy();
  expect((await anon.from('budgets').select()).error).toBeTruthy();
});

test.skipIf(!local)('resets, changes and page loads at once never fail or show empty data', async () => {
  await rpc('reset_sample_data');
  const jobs = Array.from({ length: 60 }, (_, i) =>
    i % 6 === 0 ? rpc('reset_sample_data') : i % 2 ? rpc('get_snapshot') : reserve('MIX-' + i, 100),
  );
  const all = await Promise.all(jobs);
  for (const s of all.filter((r) => r.budgets)) expect([s.budgets.length > 10, s.ledger.length > 20]).toEqual([true, true]);
  await rpc('reset_sample_data');
});
