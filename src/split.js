// Pools: budgets that hold money before their G/L accounts are known, and the splits that turn them into budgets.

export const isPool = (b) => b.type === 'POOL';
