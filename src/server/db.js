import 'server-only';
import { createClient } from '@supabase/supabase-js';

// A business error raised by fail() in the database: safe to show to the user.
export class RuleError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

let client;

function supabase(url, key) {
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (!error) return data;
    if (error.code === 'P0001' && error.details) throw new RuleError(error.details, error.message);
    throw new Error(`${fn}: ${error.code || ''} ${error.message}`);
  };
}

// Calls one Postgres function. Only the server uses this; see docs/db-contract.md.
export async function rpc(fn, args = {}) {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  if (url && key) return supabase(url, key)(fn, args);
  if (process.env.NODE_ENV !== 'production') {
    const { localRpc } = await import('./local-db.js');
    try {
      return await localRpc(fn, args);
    } catch (e) {
      if (e.code === 'P0001' && e.detail) throw new RuleError(e.detail, e.message);
      throw e;
    }
  }
  throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are not set');
}
