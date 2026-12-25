import 'server-only';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

// Local development without Docker: Postgres in this process, stored in .pglite/.
// A change in supabase/migrations builds a new store with fresh sample data.
const root = join(process.cwd(), '.pglite');
const migrations = join(process.cwd(), 'supabase', 'migrations');

async function open() {
  const files = readdirSync(migrations)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const sql = files.map((f) => readFileSync(join(migrations, f), 'utf8'));
  const name = createHash('sha256').update(sql.join('\0')).digest('hex').slice(0, 12);
  const store = join(root, name);

  if (!existsSync(store)) {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    // Built under another name, so an interrupted start never leaves half a database.
    const building = join(root, 'building');
    const db = new PGlite(building);
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    for (const s of sql) await db.exec(s);
    await db.query('select reset_sample_data()');
    await db.close();
    renameSync(building, store);
  }
  const db = new PGlite(store);
  await db.waitReady;
  return db;
}

export async function localRpc(fn, args) {
  // One instance per process, also across hot reloads.
  globalThis.__budgetDb ??= open().catch((e) => {
    globalThis.__budgetDb = undefined;
    throw e;
  });
  const db = await globalThis.__budgetDb;
  const keys = Object.keys(args);
  const { rows } = await db.query(
    `select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`,
    keys.map((k) => args[k]),
  );
  return rows[0].r;
}
