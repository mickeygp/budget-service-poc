// Pools: budgets that hold money before their G/L accounts are known, and the splits that turn them into budgets.

export const isPool = (b) => b.type === 'POOL';

const norm = (name) => name.trim().toLowerCase();
const cents = (n) => Math.round(n * 100) / 100;

// rows: [{name, src, gl, owners, amt}]. taken(name): a budget of the company already has this name.
export function splitCheck(rows, available, taken) {
  const errors = rows.map((r, i) =>
    !r.name.trim()
      ? 'Enter a budget name'
      : taken(r.name)
        ? 'This name is already used in the company'
        : rows.slice(0, i).some((x) => norm(x.name) === norm(r.name))
          ? 'This name is already used in this split'
          : !r.gl
            ? 'Select a G/L source and account'
            : !r.owners.length
              ? 'Add at least one owner'
              : !r.amt
                ? 'Enter an amount'
                : '',
  );
  const total = cents(rows.reduce((a, r) => a + r.amt, 0)),
    left = cents(available - total);
  return { errors, total, left, ok: rows.length > 0 && left >= 0 && errors.every((e) => !e) };
}

// What a pool held in one year, what was split out of it, and what is left. balance: the result of bal().
export function poolTotals(balance, splits, poolId, year) {
  const split = splits
    .filter((s) => s.b === poolId && s.y === year)
    .flatMap((s) => s.lines)
    .reduce((a, l) => a + l.amt, 0);
  return { aside: cents(balance.av + split), split: cents(split), left: balance.av };
}

// The split and the pool that a budget came from.
export function poolOf(splits, budgetId) {
  const s = splits.find((x) => x.lines.some((l) => l.b === budgetId));
  return s ? { id: s.id, pool: s.b } : null;
}

// What splits added to a budget's own amount in one year: minus for the pool, plus for a new budget.
export const splitNet = (splits, id, year) =>
  cents(
    splits
      .filter((s) => s.y === year)
      .flatMap((s) => s.lines.map((l) => (l.b === id ? l.amt : s.b === id ? -l.amt : 0)))
      .reduce((a, n) => a + n, 0),
  );
