import { expect, test } from 'bun:test';
import { mergeSnapshot } from '../../src/snapshot.js';

const snap = (plans = [], adjs = []) => ({ budgets: ['new'], plans, adjs, projects: [] });
const plan = (o) => ({ id: 'P', st: 'DRAFT', vers: [], lines: [{ id: 1, amt: 1 }], ...o });

test('server data replaces what is not being edited', () => {
  const out = mergeSnapshot(snap([plan()]), snap([plan({ lines: [{ id: 1, amt: 2 }] })]), null);
  expect(out.budgets).toEqual(['new']);
  expect(out.plans[0].lines[0].amt).toBe(2);
});

test('typing in a draft survives a late response, and unsaved lines get their "from"', () => {
  const typed = plan({ lines: [{ id: 1, amt: 5, reason: 'half a ' }] });
  expect(mergeSnapshot(snap([typed]), snap([plan()]), { kind: 'plans', id: 'P' }).plans[0].lines).toEqual(typed.lines);
  const a = { id: 'A', st: 'DRAFT', vers: [], reason: 'typed ', lines: [{ b: 'x', amt: 5 }] };
  const out = mergeSnapshot(snap([], [a]), snap([], [{ ...a, reason: 'typed', lines: [{ b: 'x', amt: 4, from: 3 }] }]), {
    kind: 'adjs',
    id: 'A',
  });
  expect(out.adjs[0]).toMatchObject({ reason: 'typed ', lines: [{ b: 'x', amt: 5, from: 3 }] });
});

test('a draft that was sent or removed elsewhere is not kept', () => {
  const d = { kind: 'plans', id: 'P' };
  expect(mergeSnapshot(snap([plan({ lines: [] })]), snap([plan({ st: 'SUBMITTED' })]), d).plans[0].lines.length).toBe(1);
  expect(mergeSnapshot(snap([plan()]), snap([]), d).plans).toEqual([]);
});

test('review choices last until a new version arrives', () => {
  const old = plan({ st: 'SUBMITTED', vers: [1], lines: [{ id: 1, amt: 1, ok: false, appr: 0, gl: 'G', cost: 'CAPEX' }] });
  const same = plan({ st: 'SUBMITTED', vers: [1] });
  expect(mergeSnapshot(snap([old]), snap([same])).plans[0].lines[0]).toEqual({ id: 1, amt: 1, ok: false, appr: 0, gl: 'G', cost: 'CAPEX' });
  expect(mergeSnapshot(snap([old]), snap([{ ...same, vers: [1, 2] }])).plans[0].lines[0]).toEqual({ id: 1, amt: 1 });
});

test('typing in a project draft survives a late response', () => {
  const p = (o) => ({ id: 'R', st: 'DRAFT', vers: [], head: { title: 'old' }, lines: [], ...o });
  const typed = p({ head: { title: 'half a ' }, lines: [{ id: 1, act: 'USE', b: '', amt: 0 }] });
  const at = (now) =>
    mergeSnapshot({ ...snap(), projects: [typed] }, { ...snap(), projects: [now] }, { kind: 'projects', id: 'R' }).projects[0];
  expect(at(p())).toEqual(typed);
  expect(at(p({ st: 'SUBMITTED' })).head.title).toBe('old');
});
