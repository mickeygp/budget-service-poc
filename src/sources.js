// The systems and document types this service knows. Add new ones here: the database takes any text.

export const REQUESTERS = ['ProcureApp', 'TravelApp']; // reserve budget
export const ERPS = ['D365BC', 'Peak']; // send the invoices
export const TYPES = ['Purchase Request', 'Travel Request', 'Expense Claim'];

const known = (provider) => REQUESTERS.includes(provider) || ERPS.includes(provider);

// What is wrong with the source of a request, or '' when it is fine.
export function sourceError(fn, args) {
  if (fn === 'reserve_budget') {
    if (!REQUESTERS.includes(args.p_source_system)) return 'Unknown provider';
    return TYPES.includes(args.p_type) ? '' : 'Unknown type';
  }
  if (fn === 'receive_invoice') return ERPS.includes(args.p_provider) ? '' : 'Unknown provider';
  if (fn === 'update_reservation') return known(args.p_provider) ? '' : 'Unknown provider';
  // Accounting also releases by hand, without a provider.
  if (fn === 'release_reservation') return !args.p_provider || known(args.p_provider) ? '' : 'Unknown provider';
  return '';
}
