import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const dir = join(import.meta.dir, '../../supabase/migrations');

// A private in-memory Postgres with every migration and the sample data. No Docker needed.
export async function freshDb() {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  for (const f of readdirSync(dir)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    try {
      await db.exec(readFileSync(join(dir, f), 'utf8'));
    } catch (e) {
      throw new Error(`${f}: ${e.message}`, { cause: e });
    }
  }
  await db.query('select reset_sample_data()');

  // Calls a function the way the server does: named arguments, as service_role.
  const rpc = async (fn, args = {}) => {
    const keys = Object.keys(args);
    const vals = keys.map((k) =>
      args[k] !== null && typeof args[k] === 'object' && !Array.isArray(args[k]) ? JSON.stringify(args[k]) : args[k],
    );
    await db.exec('set role service_role');
    try {
      const r = await db.query(`select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
      return r.rows[0].r;
    } finally {
      await db.exec('reset role');
    }
  };

  return {
    db,
    rpc,
    reset: () => db.query('select reset_sample_data()'),
    snap: () => rpc('get_snapshot'),
    // Resolves to the stable error code (or the raw message) of a call that must fail.
    code: (fn, args) =>
      rpc(fn, args).then(
        () => 'NO ERROR',
        (e) => e.detail || e.message,
      ),
    bal: async (b, y) => {
      const { rows } = await db.query('select * from budget_balance($1, $2)', [b, y]);
      return Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, Number(v)]));
    },
  };
}
