import { expect, test } from 'bun:test';
import { sourceError } from '../../src/sources.js';

const ok = { p_source_system: 'ProcureApp', p_type: 'Purchase Request' };

test('only known providers and types pass', () => {
  expect(sourceError('reserve_budget', ok)).toBe('');
  expect(sourceError('reserve_budget', { ...ok, p_source_system: 'Peak' })).toBe('Unknown provider');
  expect(sourceError('reserve_budget', { ...ok, p_type: null })).toBe('Unknown type');
  for (const fn of ['settle_reservation', 'update_reservation']) {
    expect(sourceError(fn, { p_provider: 'D365BC' })).toBe('');
    expect(sourceError(fn, {})).toBe('Unknown provider');
  }
  expect(sourceError('release_reservation', {})).toBe(''); // Accounting releases by hand
  expect(sourceError('release_reservation', { p_provider: 'x' })).toBe('Unknown provider');
  expect(sourceError('create_transfer', {})).toBe('');
});
