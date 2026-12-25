import { beforeAll, expect, mock, spyOn, test } from 'bun:test';
import { FUNCTIONS } from '../../src/server/functions.js';
import { freshDb } from '../db/helper.js';

mock.module('server-only', () => ({}));

let t, fail, callDatabase, RuleError;
beforeAll(async () => {
  t = await freshDb();
  ({ RuleError } = await import('../../src/server/db.js'));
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
