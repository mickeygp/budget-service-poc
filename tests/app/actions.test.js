import { beforeAll, expect, mock, spyOn, test } from 'bun:test';
import { FUNCTIONS } from '../../src/server/functions.js';
import { freshDb } from '../db/helper.js';

mock.module('server-only', () => ({}));

let t, fail, callDatabase, RuleError, realRpc;
beforeAll(async () => {
  t = await freshDb();
  ({ RuleError, rpc: realRpc } = { ...(await import('../../src/server/db.js')) });
  mock.module('../../src/server/db.js', () => ({
    RuleError,
    rpc: async (fn, args) => {
      if (fail) throw fail;
      return t.rpc(fn, args).catch((e) => {
        throw e.detail ? new RuleError(e.detail, e.message) : e;
      });
    },
  }));
  ({ callDatabase } = await import('../../src/server/actions.js'));
}, 30000);

test('the allow-list is exactly what the database offers', async () => {
  const { rows } = await t.db.query(`
    select proname as f, coalesce(proargnames, '{}') as a from pg_proc
    where pronamespace = 'public'::regnamespace and has_function_privilege('service_role', oid, 'execute')`);
  expect(Object.fromEntries(rows.map((r) => [r.f, r.a]))).toEqual(FUNCTIONS);
});

test('a refused change returns its reason and the current data', async () => {
  const r = await callDatabase('approve_transfer', { p_actor: 'viewer', p_transfer: 'TRF-014' });
  expect(r).toMatchObject({ ok: false, code: 'FORBIDDEN', message: 'This role cannot do that' });
  expect(r.snapshot.transfers.length).toBe(3);
});

test('an unknown type is refused before the database', async () => {
  const before = (await t.snap()).resv.length;
  const r = await callDatabase('reserve_budget', {
    p_actor: 'accounting',
    p_requester: 'Pakorn Wattanakul',
    p_budget: 'bgt_m0a7x4jp',
    p_year: 2026,
    p_amount: 1,
    p_source_system: 'ProcureApp',
    p_source_ref: 'pr_1',
    p_type: 'x',
  });
  expect(r).toMatchObject({ ok: false, code: 'INVALID', message: 'Unknown type' });
  expect(r.snapshot.resv.length).toBe(before);
});

test('unknown functions never reach the database', async () => {
  for (const fn of ['add_entry', 'constructor', 'get_snapshot; drop table budgets', null, {}])
    expect(await callDatabase(fn, {})).toMatchObject({ ok: false, code: 'NOT_FOUND' });
});

test('internal errors are not shown', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  fail = new Error('password=secret');
  const r = await callDatabase('get_snapshot');
  fail = null;
  log.mockRestore();
  expect(r).toMatchObject({ ok: false, code: 'UNEXPECTED' });
  expect(JSON.stringify(r)).not.toContain('secret');
});

test('Supabase is called with the secret key, and its errors are told apart', async () => {
  const seen = [];
  const server = Bun.serve({
    port: 0,
    async fetch(q) {
      const fn = new URL(q.url).pathname.split('/').at(-1);
      seen.push([q.method, new URL(q.url).pathname, q.headers.get('apikey'), await q.json()]);
      if (fn === 'refused') return Response.json({ code: 'P0001', details: 'LOCKED', message: 'No' }, { status: 400 });
      if (fn === 'broken') return Response.json({ code: '42883', details: null, message: 'x' }, { status: 404 });
      return Response.json({ id: 1 });
    },
  });
  const old = { ...process.env };
  Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${server.port}`, SUPABASE_SECRET_KEY: 'test-key' });
  try {
    expect(await realRpc('fine', { p_end: ['a'], p_x: null })).toEqual({ id: 1 });
    expect(seen[0]).toEqual(['POST', '/rest/v1/rpc/fine', 'test-key', { p_end: ['a'], p_x: null }]);
    expect(await realRpc('refused').catch((e) => [e instanceof RuleError, e.code, e.message])).toEqual([true, 'LOCKED', 'No']);
    expect(await realRpc('broken').catch((e) => e instanceof RuleError)).toBe(false);
  } finally {
    for (const k of ['SUPABASE_URL', 'SUPABASE_SECRET_KEY']) old[k] === undefined ? delete process.env[k] : (process.env[k] = old[k]);
    server.stop(true);
  }
});
