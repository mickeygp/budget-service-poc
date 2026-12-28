'use server';

import { rpc, RuleError } from './db.js';
import { FUNCTIONS } from './functions.js';
import { sourceError } from '../sources.js';

const BROKEN = 'Something went wrong. Try again in a moment.';

// Runs one operation and returns the data as it is afterwards, also when it was refused.
export async function callDatabase(fn, args) {
  if (typeof fn !== 'string' || !Object.hasOwn(FUNCTIONS, fn)) return { ok: false, code: 'NOT_FOUND', message: BROKEN };
  const params = Object.fromEntries(FUNCTIONS[fn].map((k) => [k, args?.[k] ?? null]));
  const out = { ok: true };
  try {
    const wrong = sourceError(fn, params);
    if (wrong) throw new RuleError('INVALID', wrong);
    out.result = await rpc(fn, params);
  } catch (e) {
    if (!(e instanceof RuleError)) console.error(e);
    out.ok = false;
    out.code = e instanceof RuleError ? e.code : 'UNEXPECTED';
    out.message = e instanceof RuleError ? e.message : BROKEN;
  }
  try {
    out.snapshot = fn === 'get_snapshot' ? out.result : await rpc('get_snapshot');
  } catch (e) {
    console.error(e);
  }
  return out;
}
