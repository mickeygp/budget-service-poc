import { connection } from 'next/server';
import BudgetApp from '../BudgetApp.jsx';
import { rpc } from '../server/db.js';

export default async function Page() {
  await connection(); // the data is read for every request, never at build time
  let snapshot;
  try {
    snapshot = await rpc('get_snapshot');
  } catch (e) {
    console.error(e);
    return (
      <main style={{ fontFamily: 'var(--font-sans), sans-serif', padding: '48px 32px', color: '#15222D' }}>
        <h1 style={{ fontSize: '26px', fontWeight: '600' }}>Budget Service is not available</h1>
        <p>The database cannot be reached right now. Wait a moment, then reload this page.</p>
      </main>
    );
  }
  return <BudgetApp snapshot={snapshot} />;
}
