// Splitting one invoice over reservations. match_invoice() in the database decides.

export const cents = (n) => Math.round(n * 100) / 100;
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

// The reference of the invoice names this reservation: its ID, the request, or an order of the provider.
export const sameRef = (inv, r) => [r.id, r.ref, ...(r.refs || []).map((x) => x.ref)].some((k) => same(k, inv.ref));

// {reservation: amount}, filled in when the reference is an order. The provider said how much it expects on each.
export function suggestParts(inv, resv) {
  let rest = inv.amt;
  const parts = {};
  for (const r of resv) {
    const ref = (r.refs || []).find((x) => same(x.ref, inv.ref)),
      amt = ref ? Math.min(rest, r.held, ref.amt) : 0;
    if (amt > 0) {
      parts[r.id] = amt;
      rest = cents(rest - amt);
    }
  }
  return parts;
}

// Says why the parts do not fit, or '' when they do.
export function partsError(inv, parts, resv) {
  const ids = Object.keys(parts);
  if (!ids.length) return 'Select the reservation this invoice uses. Select several to split it.';
  for (const id of ids) {
    const r = resv.find((x) => x.id === id);
    if (!parts[id]) return 'Enter an amount for ' + id;
    if (parts[id] > r.held)
      return (
        'The amount for ' +
        id +
        ' is higher than the ' +
        r.held.toLocaleString('en-US') +
        ' still reserved. The rule for this case is not decided yet.'
      );
  }
  const diff = cents(inv.amt - ids.reduce((a, id) => a + parts[id], 0));
  if (diff > 0) return diff.toLocaleString('en-US') + ' of the invoice is not placed yet';
  if (diff < 0) return 'The parts are ' + (-diff).toLocaleString('en-US') + ' higher than the invoice';
  return '';
}
