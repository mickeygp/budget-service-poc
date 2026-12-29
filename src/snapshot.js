// Puts fresh data from the server under the work in progress in this browser.

const REVIEW = ['ok', 'appr', 'src', 'gl', 'cost'];

// Accounting's choices stay in the browser until the request is decided.
const keepReview = (key) => (now, old) => {
  const was = old.find((x) => x.id === now.id);
  if (!was || now.st !== 'SUBMITTED' || was.st !== 'SUBMITTED' || was.vers.length !== now.vers.length) return now;
  return {
    ...now,
    lines: now.lines.map((l) => {
      const w = was.lines.find((x) => x[key] === l[key]) || {};
      return { ...l, ...Object.fromEntries(REVIEW.filter((k) => w[k] !== undefined).map((k) => [k, w[k]])) };
    }),
  };
};

const typing = (draft, kind, now) => draft && draft.kind === kind && draft.id === now.id && (now.st === 'DRAFT' || now.st === 'RETURNED');

// draft: {kind: 'plans' | 'adjs' | 'projects', id} of the request being typed in; the screen wins over the server there.
export function mergeSnapshot(state, snap, draft) {
  const next = { ...snap };
  for (const [kind, key] of [
    ['plans', 'id'],
    ['adjs', 'b'],
  ])
    next[kind] = snap[kind].map((now) => {
      const old = state[kind].find((x) => x.id === now.id);
      if (typing(draft, kind, now) && old)
        return kind === 'plans'
          ? { ...now, lines: old.lines }
          : {
              ...now,
              reason: old.reason,
              lines: old.lines.map((l) => ({ ...l, from: l.from ?? now.lines.find((k) => k.b === l.b)?.from })),
            };
      return keepReview(key)(now, state[kind]);
    });
  next.projects = snap.projects.map((now) => {
    const old = state.projects.find((x) => x.id === now.id);
    return typing(draft, 'projects', now) && old ? { ...now, head: old.head, lines: old.lines } : now;
  });
  return next;
}
