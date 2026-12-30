import React from 'react';
import BudgetTable from './BudgetTable.jsx';
import { BudgetMap, GoodsReceipts, PurchaseOrders, PurchaseRequests } from './Process.jsx';
import ProjectRequest, { ProjectBadge } from './ProjectRequest.jsx';
import Settle, { InvoiceForm } from './Settle.jsx';
import SplitPool from './SplitPool.jsx';
import Summary from './Summary.jsx';

const navItem = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  minHeight: '44px',
  padding: '0 12px',
  border: '0',
  borderRadius: '6px',
  textAlign: 'left',
  fontWeight: '500',
};
const Count = ({ n }) =>
  n ? (
    <span style={{ background: '#F2A93B', color: '#14222E', borderRadius: '4px', padding: '0 7px', fontSize: '12.5px', fontWeight: '600' }}>
      {n}
    </span>
  ) : null;
const NavItem = ({ n, inside }) => (
  <button onClick={n.go} aria-current={n.cur} style={{ ...navItem, paddingLeft: inside ? '30px' : '12px', color: n.fg, background: n.bg }}>
    <span>{n.label}</span>
    <Count n={n.count} />
  </button>
);

// Presentational layer. Every value and handler comes from BudgetApp.renderVals().
export default function View({ v }) {
  return (
    <div
      className="bs"
      aria-busy={v.busy}
      style={{
        position: 'relative',
        display: 'flex',
        flexWrap: 'wrap',
        minHeight: '100vh',
        background: '#ECF0F2',
        color: '#15222D',
        fontFamily: "var(--font-sans), 'Noto Sans Thai', sans-serif",
        fontSize: '14.5px',
        lineHeight: '1.5',
      }}
    >
      <div
        style={{
          flex: '1 0 212px',
          background: '#14222E',
          color: '#C9D4DB',
          padding: '20px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
        }}
      >
        <div style={{ padding: '0 12px', fontSize: '17px', fontWeight: '600', color: '#FFFFFF' }}>procureApp</div>
        <nav aria-label="Main menu" style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {v.menus.map((m) =>
            m.label ? (
              <React.Fragment key={m.label}>
                <button
                  onClick={m.toggle}
                  aria-expanded={m.open}
                  style={{
                    ...navItem,
                    marginTop: '8px',
                    color: m.cur ? '#FFFFFF' : '#C9D4DB',
                    background: m.cur ? '#2C4252' : 'transparent',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600' }}>
                    <svg
                      aria-hidden="true"
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                      style={{ transform: m.open ? 'rotate(90deg)' : 'none' }}
                    >
                      <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    </svg>
                    {m.label}
                  </span>
                  <Count n={m.count} />
                </button>
                {m.open ? m.items.map((n) => <NavItem key={n.label} n={n} inside />) : null}
              </React.Fragment>
            ) : (
              m.items.map((n) => <NavItem key={n.label} n={n} />)
            ),
          )}
        </nav>
      </div>
      <main style={{ flex: '999 1 560px', minWidth: '0', padding: '0 32px 40px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div
          style={{
            margin: '0 -32px',
            padding: '8px 32px',
            background: '#FFFFFF',
            borderBottom: '1px solid #D5DCE0',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '8px 16px',
          }}
        >
          <label htmlFor="role" style={{ fontSize: '13px', color: '#44515B' }}>
            View as
          </label>
          <select id="role" className="f" value={v.roleId} onChange={v.setRole} style={{ width: '190px' }}>
            <option value="manager-mkt">Marketing Manager</option>
            <option value="manager-it">IT Manager</option>
            <option value="accounting">Accounting</option>
            <option value="owner">Budget Owner</option>
            <option value="approver">Approver</option>
            <option value="procurement">Procurement</option>
            <option value="viewer">Viewer / Auditor</option>
          </select>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              aria-hidden="true"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: '#1E4B7A',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '13.5px',
                fontWeight: '600',
              }}
            >
              {v.initials}
            </span>
            <div style={{ lineHeight: '1.3' }}>
              <div style={{ fontWeight: '500' }}>{v.me}</div>
              <div style={{ fontSize: '12.5px', color: '#44515B' }}>{v.roleLabel}</div>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 16px', fontSize: '13px', color: '#44515B' }}>
          <span>Public demo with sample data. Everyone who opens this page shares it and can change it.</span>
          <button className="l" style={{ padding: '4px 0' }} onClick={v.reset.go}>
            {v.reset.ask ? 'Yes, undo all changes for everyone' : 'Reset sample data'}
          </button>
          {v.reset.ask ? (
            <button className="l" style={{ padding: '4px 0' }} onClick={v.reset.no}>
              Cancel
            </button>
          ) : null}
        </div>
        {v.toast ? (
          <div
            role="status"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '16px',
              background: '#15222D',
              color: '#FFFFFF',
              borderRadius: '6px',
              padding: '8px 16px',
            }}
          >
            <span>{v.toast}</span>
            <button
              onClick={v.clearToast}
              style={{ border: '0', background: 'none', color: '#FFFFFF', height: '32px', textDecoration: 'underline' }}
            >
              Close
            </button>
          </div>
        ) : null}
        {v.is.pr ? <PurchaseRequests s={v.pc} /> : null}
        {v.is.po ? <PurchaseOrders s={v.pc} /> : null}
        {v.is.gr ? <GoodsReceipts s={v.pc} /> : null}
        {v.is.list ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Budget</h1>
              {v.can.acc ? (
                <button className="b p" onClick={v.newBudget}>
                  Create budget
                </button>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px' }}>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="q" style={{ fontSize: '13px' }}>
                  Search
                </label>
                <input id="q" className="f" placeholder="Name, company, G/L account, owner or attribute" value={v.q} onChange={v.setQ} />
              </div>
              <div style={{ flex: '0 1 120px' }}>
                <label htmlFor="ly" style={{ fontSize: '13px' }}>
                  Budget year
                </label>
                <select id="ly" className="f" value={v.ly} onChange={v.setLy}>
                  <option value="">All</option>
                  {v.yrs.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.y}>{o.y}</option>
                    </React.Fragment>
                  ))}
                </select>
              </div>
              <div style={{ flex: '0 1 140px' }}>
                <label htmlFor="lco" style={{ fontSize: '13px' }}>
                  Company
                </label>
                <select id="lco" className="f" value={v.lco} onChange={v.setLco}>
                  <option value="">All</option>
                  {v.cos.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.v}>{o.v}</option>
                    </React.Fragment>
                  ))}
                </select>
              </div>
              <div style={{ flex: '0 1 160px' }}>
                <label htmlFor="lsrc" style={{ fontSize: '13px' }}>
                  G/L account source
                </label>
                <select id="lsrc" className="f" value={v.lsrc} onChange={v.setLsrc}>
                  <option value="">All</option>
                  {v.srcs.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.v}>{o.v}</option>
                    </React.Fragment>
                  ))}
                </select>
              </div>
              <div style={{ flex: '0 1 120px' }}>
                <label htmlFor="lc" style={{ fontSize: '13px' }}>
                  Cost type
                </label>
                <select id="lc" className="f" value={v.cost} onChange={v.setCost}>
                  <option value="">All</option>
                  <option value="OPEX">OPEX</option>
                  <option value="CAPEX">CAPEX</option>
                  <option value="none">Not set</option>
                </select>
              </div>
              {v.hasEnded ? (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '40px' }}>
                  <input type="checkbox" checked={v.showEnded} onChange={v.setShowEnded} style={{ width: '18px', height: '18px' }} />
                  Show ended
                </label>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 20px', fontSize: '13px', color: '#44515B' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <i style={{ width: '14px', height: '10px', background: '#1E4B7A' }}></i>Consumed
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <i
                  style={{ width: '14px', height: '10px', background: 'repeating-linear-gradient(135deg, #E8982B 0 3px, #FBD9A3 3px 6px)' }}
                ></i>
                Reserved
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <i style={{ width: '14px', height: '10px', background: '#D9E0E4' }}></i>Available
              </span>
              <span style={{ marginLeft: 'auto', display: 'flex', gap: '16px' }}>
                <button className="l" onClick={v.expandAll} style={{ padding: '4px 0' }}>
                  Expand all
                </button>
                <button className="l" onClick={v.collapseAll} style={{ padding: '4px 0' }}>
                  Collapse all
                </button>
              </span>
            </div>
            <BudgetTable rows={v.rows} />
            {v.noRows ? (
              <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>
                No budgets match these filters{' '}
                <button className="l" onClick={v.clearFilter}>
                  Clear filters
                </button>
              </div>
            ) : null}
          </>
        ) : null}
        {v.is.summary ? <Summary s={v.su} /> : null}
        {v.is.settle ? <Settle s={v.st} /> : null}
        {v.is.split ? <SplitPool s={v.sp} /> : null}
        {v.is.project ? <ProjectRequest s={v.pq} /> : null}
        {v.is.detail ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: '12px' }}>
              <div>
                <button className="l" onClick={v.goList}>
                  Back to budget list
                </button>
                <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>{v.b.name}</h1>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 12px' }}>
                  <span style={{ fontWeight: '500' }}>{v.b.co}</span>
                  <span className="m">{v.b.id}</span>
                  <button className="l" onClick={v.b.copy} style={{ fontSize: '13px', padding: '4px 0' }}>
                    Copy ID
                  </button>
                  {v.b.isPool ? <span className="c blue">Pool</span> : <span style={{ fontSize: '13.5px' }}>G/L {v.b.gl}</span>}
                  {v.b.from ? (
                    <span style={{ fontSize: '13.5px' }}>
                      Split from{' '}
                      {v.b.from.open ? (
                        <button className="l" onClick={v.b.from.open} style={{ fontSize: '13.5px', padding: '4px 0' }}>
                          {v.b.from.name}
                        </button>
                      ) : (
                        v.b.from.name
                      )}{' '}
                      ({v.b.from.id})
                    </span>
                  ) : null}
                  {v.b.ended ? <span className="c grey">{v.b.ended}</span> : null}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '8px' }}>
                <div>
                  <label htmlFor="dy" style={{ fontSize: '13px' }}>
                    Budget year
                  </label>
                  <select id="dy" className="f" value={v.y} onChange={v.setY}>
                    {v.yrs.map((o, i) => (
                      <React.Fragment key={i}>
                        <option value={o.y}>{o.y}</option>
                      </React.Fragment>
                    ))}
                  </select>
                </div>
                {v.can.acc ? (
                  <>
                    <button className="b" onClick={v.b.edit}>
                      Edit details
                    </button>
                    <button className="b" onClick={v.b.alloc} disabled={v.b.amtOff} aria-expanded={v.b.amtOpen}>
                      Change amount
                    </button>
                  </>
                ) : null}
                {v.can.acc && v.b.isPool ? (
                  <button className="b p" onClick={v.b.split} disabled={v.b.splitOff}>
                    Split
                  </button>
                ) : null}
                {v.b.canTransfer ? (
                  <button className={v.b.isPool ? 'b' : 'b p'} onClick={v.b.transfer}>
                    Transfer in
                  </button>
                ) : null}
              </div>
            </div>
            {v.b.lockNote ? <div style={{ fontSize: '13.5px', color: '#44515B' }}>{v.b.lockNote}</div> : null}
            {v.b.amtOpen ? (
              <section
                aria-label="Change amount"
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #1E4B7A',
                  borderRadius: '8px',
                  padding: '20px 24px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '16px 32px',
                }}
              >
                <div style={{ flex: '1 1 280px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <label htmlFor="aa" style={{ fontWeight: '500' }}>
                      New {v.y} amount (THB)
                    </label>
                    <input
                      id="aa"
                      className="f"
                      inputMode="numeric"
                      value={v.al.amt}
                      onChange={v.al.setAmt}
                      style={{ fontSize: '18px', height: '48px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                    />
                  </div>
                  <div>
                    <label htmlFor="ar" style={{ fontWeight: '500' }}>
                      Reason
                    </label>
                    <input id="ar" className="f" value={v.al.reason} onChange={v.al.setReason} placeholder="Kept in the ledger" />
                  </div>
                </div>
                <div style={{ flex: '1 1 280px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 16px', fontVariantNumeric: 'tabular-nums' }}>
                    <span>Current amount</span>
                    <span style={{ textAlign: 'right' }}>{v.al.now}</span>
                    <span>Change</span>
                    <span style={{ textAlign: 'right', fontWeight: '600', color: v.al.dc }}>{v.al.diff}</span>
                    <span>{v.al.usedL}</span>
                    <span style={{ textAlign: 'right' }}>{v.al.used}</span>
                    <span style={{ fontWeight: '600' }}>Available after saving</span>
                    <span style={{ textAlign: 'right', fontWeight: '600' }}>{v.al.after}</span>
                  </div>
                  <div role="alert" style={{ color: '#A3231B', fontSize: '13.5px' }}>
                    {v.al.err}
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="b p" onClick={v.al.save} disabled={v.al.off}>
                      Save amount
                    </button>
                    <button className="b" onClick={v.b.alloc}>
                      Cancel
                    </button>
                  </div>
                </div>
              </section>
            ) : null}
            <section
              aria-label="Balance"
              style={{
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: '12px 32px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <div>
                  <div style={{ fontSize: '13px' }}>
                    {v.b.isPool ? 'Left to split' : 'Available'} in {v.y} <span className={`c ${v.yearCls}`}>{v.yearStatus}</span>
                  </div>
                  <div style={{ fontSize: '34px', lineHeight: '1.3', fontWeight: '600', color: v.b.avc }}>
                    {v.b.av} <span style={{ fontSize: '15px', fontWeight: '500' }}>THB</span>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 32px', alignItems: 'end' }}>
                  {v.b.isPool ? (
                    <>
                      <div>
                        <div style={{ fontSize: '13px' }}>Set aside</div>
                        <div style={{ fontSize: '18px', fontWeight: '500' }}>{v.b.aside}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '13px' }}>− Split out</div>
                        <div style={{ fontSize: '18px', fontWeight: '500' }}>{v.b.splitOut}</div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <div style={{ fontSize: '13px' }}>Amount ± transfers</div>
                        <div style={{ fontSize: '18px', fontWeight: '500' }}>{v.b.al}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '13px' }}>− Reserved</div>
                        <div style={{ fontSize: '18px', fontWeight: '500' }}>{v.b.res}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '13px' }}>− Consumed</div>
                        <div style={{ fontSize: '18px', fontWeight: '500' }}>{v.b.con}</div>
                      </div>
                    </>
                  )}
                </div>
              </div>
              <div
                role="img"
                aria-label={`Used ${v.b.pct}`}
                style={{ display: 'flex', height: '18px', background: '#D9E0E4', borderRadius: '3px', overflow: 'hidden' }}
              >
                <div style={{ width: v.b.wc, background: '#1E4B7A' }}></div>
                <div style={{ width: v.b.wr, background: 'repeating-linear-gradient(135deg, #E8982B 0 4px, #FBD9A3 4px 8px)' }}></div>
              </div>
              {v.b.pend ? (
                <div style={{ background: '#FCEACB', color: '#5E3600', borderRadius: '6px', padding: '8px 14px' }}>
                  An over-budget request for {v.b.pend} THB is awaiting approval. It is not yet deducted from Available.
                </div>
              ) : null}
            </section>
            <div role="tablist" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', borderBottom: '1px solid #A9B4BC' }}>
              {v.tabs.map((t, i) => (
                <React.Fragment key={i}>
                  <button
                    role="tab"
                    aria-selected={t.on}
                    onClick={t.go}
                    style={{ height: '44px', padding: '0 16px', border: '0', background: 'none', fontWeight: t.w, boxShadow: t.sh }}
                  >
                    {t.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
            {v.tab.overview ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '760px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '12%' }}>
                        Budget year
                      </th>
                      <th scope="col" style={{ width: '13%' }}>
                        Status
                      </th>
                      <th scope="col" className="n" style={{ width: '15%' }}>
                        Amount + adjustments
                      </th>
                      <th scope="col" className="n" style={{ width: '15%' }}>
                        Net transfers
                      </th>
                      <th scope="col" className="n" style={{ width: '15%' }}>
                        Reserved
                      </th>
                      <th scope="col" className="n" style={{ width: '15%' }}>
                        Consumed
                      </th>
                      <th scope="col" className="n" style={{ width: '15%' }}>
                        Available
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.yearsOf.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr>
                          <th scope="row">
                            <button className="l" style={{ padding: '0' }} onClick={r.pick}>
                              {r.y}
                            </button>
                          </th>
                          <td>
                            <span className={`c ${r.cls}`}>{r.st}</span>
                          </td>
                          <td className="n">{r.base}</td>
                          <td className="n" style={{ color: r.trc }}>
                            {r.tr}
                          </td>
                          <td className="n">{r.res}</td>
                          <td className="n">{r.con}</td>
                          <td className="n" style={{ fontWeight: '600' }}>
                            {r.av}
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {v.tab.map ? <BudgetMap m={v.tab.map} /> : null}
            {v.tab.ledger ? (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
                  <label htmlFor="lt" style={{ fontSize: '13px' }}>
                    Entry type
                  </label>
                  <select id="lt" className="f" style={{ width: '200px' }} value={v.ltype} onChange={v.setLtype}>
                    <option value="">All</option>
                    <option value="ALLOCATE">ALLOCATE</option>
                    <option value="ADJUST">ADJUST</option>
                    <option value="TRANSFER_IN">TRANSFER_IN</option>
                    <option value="TRANSFER_OUT">TRANSFER_OUT</option>
                    <option value="RESERVE">RESERVE</option>
                    <option value="CONSUME">CONSUME</option>
                    <option value="RELEASE">RELEASE</option>
                  </select>
                  <span style={{ fontSize: '13px', color: '#44515B' }}>
                    The ledger is append-only. Entries cannot be edited or deleted.
                  </span>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table className="t" style={{ minWidth: '760px' }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '17%' }}>
                          Recorded at
                        </th>
                        <th scope="col" style={{ width: '16%' }}>
                          Type
                        </th>
                        <th scope="col" style={{ width: '17%' }}>
                          Reference
                        </th>
                        <th scope="col" style={{ width: '20%' }}>
                          By
                        </th>
                        <th scope="col" className="n" style={{ width: '14%' }}>
                          Amount
                        </th>
                        <th scope="col" className="n" style={{ width: '16%' }}>
                          Available after
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {v.ledger.map((r, i) => (
                        <React.Fragment key={i}>
                          <tr>
                            <td className="m">{r.at}</td>
                            <td>
                              <span className={`c ${r.cls}`}>{r.t}</span>
                            </td>
                            <td>
                              <span className="m">{r.ref}</span>
                              {r.note ? <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.note}</div> : null}
                            </td>
                            <td>{r.by}</td>
                            <td className="n" style={{ fontWeight: '600', color: r.ac }}>
                              {r.amt}
                            </td>
                            <td className="n" style={{ fontWeight: '500' }}>
                              {r.run}
                            </td>
                          </tr>
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
            {v.tab.reservations ? (
              <>
                <div style={{ overflowX: 'auto' }}>
                  <table className="t" style={{ minWidth: '760px' }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '12%' }}>
                          Reservation
                        </th>
                        <th scope="col" style={{ width: '18%' }}>
                          Consumer reference
                        </th>
                        <th scope="col" style={{ width: '18%' }}>
                          Requester
                        </th>
                        <th scope="col" style={{ width: '12%' }}>
                          Reserved on
                        </th>
                        <th scope="col" className="n" style={{ width: '12%' }}>
                          Requested
                        </th>
                        <th scope="col" className="n" style={{ width: '10%' }}>
                          Used
                        </th>
                        <th scope="col" style={{ width: '18%' }}>
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {v.resv.map((r, i) => (
                        <React.Fragment key={i}>
                          <tr>
                            <th scope="row" className="m">
                              {r.id}
                            </th>
                            <td>
                              {r.type ? <div>{r.type}</div> : null}
                              {r.sys}
                              <div className="m">{r.ref}</div>
                              {r.memo ? <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.memo}</div> : null}
                            </td>
                            <td>{r.by}</td>
                            <td>{r.at}</td>
                            <td className="n">
                              {r.amt}
                              {r.fx ? <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.fx}</div> : null}
                            </td>
                            <td className="n">{r.act}</td>
                            <td>
                              <span className={`c ${r.cls}`}>{r.st}</span>
                              {r.note ? <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.note}</div> : null}
                            </td>
                          </tr>
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ fontSize: '13px', color: '#44515B' }}>Reservations are created by consumer systems through the API only.</div>
              </>
            ) : null}
            {v.tab.splits && v.b.fromSplits.length ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '760px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '26%' }}>
                        Budget
                      </th>
                      <th scope="col" style={{ width: '26%' }}>
                        G/L account
                      </th>
                      <th scope="col" style={{ width: '14%' }}>
                        Split
                      </th>
                      <th scope="col" className="n" style={{ width: '14%' }}>
                        Amount (THB)
                      </th>
                      <th scope="col" style={{ width: '20%' }}>
                        Note
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.b.fromSplits.map((r, i) => (
                      <tr key={i}>
                        <th scope="row">
                          {r.open ? (
                            <button className="l" onClick={r.open} style={{ padding: '0' }}>
                              {r.name}
                            </button>
                          ) : (
                            r.name
                          )}
                        </th>
                        <td>{r.gl}</td>
                        <td className="m">
                          {r.id}
                          <div>{r.at}</div>
                        </td>
                        <td className="n" style={{ fontWeight: '600' }}>
                          {r.amt}
                        </td>
                        <td>
                          {r.note}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>by {r.by}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {v.tab.info ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))',
                  gap: '24px',
                  background: '#FFFFFF',
                  border: '1px solid #D5DCE0',
                  borderRadius: '8px',
                  padding: '20px 24px',
                }}
              >
                <div>
                  <h2 style={{ margin: '0', fontSize: '16px' }}>Owners</h2>
                  <div style={{ fontSize: '13px', color: '#44515B', marginBottom: '4px' }}>{v.b.ownNote}</div>
                  {v.b.ownerList.map((o, i) => (
                    <React.Fragment key={i}>
                      <div style={{ display: 'flex', gap: '16px', padding: '6px 0' }}>
                        <span style={{ flex: '0 0 90px', color: '#44515B' }}>{o.tl}</span>
                        <span>{o.n}</span>
                      </div>
                    </React.Fragment>
                  ))}
                </div>
                <div>
                  <h2 style={{ margin: '0 0 8px', fontSize: '16px' }}>G/L account</h2>
                  <div style={{ padding: '6px 0' }}>{v.b.gl}</div>
                  <h2 style={{ margin: '16px 0 8px', fontSize: '16px' }}>Lifecycle</h2>
                  <div>{v.b.lifeText}</div>
                  {v.b.isAcc ? (
                    <button className="b" onClick={v.b.lifeGo} disabled={v.b.lifeOff} style={{ marginTop: '10px' }}>
                      {v.b.lifeCta}
                    </button>
                  ) : null}
                </div>
                <div>
                  <h2 style={{ margin: '0 0 8px', fontSize: '16px' }}>Attributes</h2>
                  {v.b.attrs.map((a, i) => (
                    <React.Fragment key={i}>
                      <div style={{ display: 'flex', gap: '16px', padding: '6px 0' }}>
                        <span style={{ flex: '0 0 110px', color: '#44515B' }}>{a.k}</span>
                        <span>{a.v}</span>
                      </div>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            ) : null}
            {v.tabEmpty ? (
              <div style={{ padding: '20px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>No entries in {v.y}</div>
            ) : null}
          </>
        ) : null}
        {v.is.form ? (
          <>
            <div>
              <button className="l" onClick={v.goList}>
                Back to budget list
              </button>
              <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>{v.form.title}</h1>
            </div>
            <div
              style={{
                maxWidth: '720px',
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '20px',
              }}
            >
              {v.form.used ? (
                <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>
                  This budget is in use. Only its owners and attributes can be changed.
                </div>
              ) : null}
              {v.form.isNew ? (
                <fieldset style={{ margin: '0', padding: '0', border: '0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <legend style={{ padding: '0', fontWeight: '500' }}>Type</legend>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '32px' }}>
                    <input type="radio" name="ftype" checked={!v.form.isPool} onChange={() => v.form.setPool(false)} />
                    <span>
                      <b>Standard</b> Ready to spend. Needs a G/L account.
                    </span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '32px' }}>
                    <input type="radio" name="ftype" checked={v.form.isPool} onChange={() => v.form.setPool(true)} />
                    <span>
                      <b>Pool</b> Set money aside. Split it into budgets before anyone can spend.
                    </span>
                  </label>
                </fieldset>
              ) : (
                <div>
                  <div style={{ fontWeight: '500' }}>Type</div>
                  <div>{v.form.isPool ? 'Pool' : 'Standard'}</div>
                </div>
              )}
              <div>
                <label htmlFor="fn" style={{ fontWeight: '500' }}>
                  Budget name
                </label>
                <input
                  id="fn"
                  className="f"
                  value={v.form.name}
                  onChange={v.form.setName}
                  disabled={v.form.used}
                  placeholder="e.g. Marketing travel"
                />
                <div role="alert" style={{ color: '#A3231B', fontSize: '13px' }}>
                  {v.form.eName}
                </div>
              </div>
              <div>
                <label htmlFor="fco" style={{ fontWeight: '500' }}>
                  Company
                </label>
                <select id="fco" className="f" value={v.form.co} onChange={v.form.setCo} disabled={v.form.used}>
                  <option value="">Select a company</option>
                  {v.cos.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.v}>{o.v}</option>
                    </React.Fragment>
                  ))}
                </select>
                <div style={{ fontSize: '13px', color: '#44515B' }}>
                  Whose budget this is. It decides which G/L accounts you can choose. Owners can come from any company.
                </div>
                <div role="alert" style={{ color: '#A3231B', fontSize: '13px' }}>
                  {v.form.eCo}
                </div>
              </div>
              <div>
                <div style={{ fontWeight: '500' }}>Budget ID</div>
                <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '9px 12px', minHeight: '40px', color: '#44515B' }}>
                  {v.form.locked ? (
                    <span className="m" style={{ fontSize: '14px' }}>
                      {v.form.id}
                    </span>
                  ) : null}
                  {v.form.isNew ? <>Generated by the system when you create the budget</> : null}
                </div>
              </div>
              {v.form.isPool ? null : (
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                    <div style={{ flex: '1 1 170px' }}>
                      <label htmlFor="fsrc" style={{ fontWeight: '500' }}>
                        G/L account source
                      </label>
                      <select id="fsrc" className="f" value={v.form.src} onChange={v.form.setSrc} disabled={v.form.srcOff}>
                        <option value="">Select a source</option>
                        {v.srcs.map((o, i) => (
                          <React.Fragment key={i}>
                            <option value={o.v}>{o.v}</option>
                          </React.Fragment>
                        ))}
                      </select>
                    </div>
                    <div style={{ flex: '2 1 260px' }}>
                      <label htmlFor="fg" style={{ fontWeight: '500' }}>
                        G/L account code
                      </label>
                      <select id="fg" className="f" value={v.form.gl} onChange={v.form.setGl} disabled={v.form.glOff}>
                        <option value="">Select an account</option>
                        {v.form.gls.map((g, i) => (
                          <React.Fragment key={i}>
                            <option value={g.c}>{g.label}</option>
                          </React.Fragment>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>{v.form.glHint}</div>
                  <div role="alert" style={{ color: '#A3231B', fontSize: '13px' }}>
                    {v.form.eGl}
                  </div>
                </div>
              )}
              {v.form.isNew ? (
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                    <div style={{ flex: '1 1 170px' }}>
                      <label htmlFor="fy" style={{ fontWeight: '500' }}>
                        Budget year
                      </label>
                      <select id="fy" className="f" value={v.form.y} onChange={v.form.setY}>
                        {v.openYrs.map((o, i) => (
                          <React.Fragment key={i}>
                            <option value={o.y}>{o.y}</option>
                          </React.Fragment>
                        ))}
                      </select>
                    </div>
                    <div style={{ flex: '2 1 260px' }}>
                      <label htmlFor="famt" style={{ fontWeight: '500' }}>
                        Amount (THB)
                      </label>
                      <input
                        id="famt"
                        className="f"
                        inputMode="numeric"
                        value={v.form.amt}
                        onChange={v.form.setAmt}
                        style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                      />
                    </div>
                  </div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>{v.form.amtHint}</div>
                  <div role="alert" style={{ color: '#A3231B', fontSize: '13px' }}>
                    {v.form.eAmt}
                  </div>
                </div>
              ) : null}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontWeight: '500' }}>{v.form.ownTitle}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px' }}>
                  <div style={{ flex: '1 1 170px' }}>
                    <label htmlFor="fot" style={{ fontSize: '13px' }}>
                      Owner type
                    </label>
                    <select id="fot" className="f" value={v.form.ot} onChange={v.form.setOt}>
                      <option value="person">Person</option>
                      <optgroup label="Group">
                        <option value="department">Department</option>
                        <option value="company">Company</option>
                      </optgroup>
                      <option value="level" disabled>
                        Level (later)
                      </option>
                    </select>
                  </div>
                  <div style={{ flex: '2 1 260px' }}>
                    <label htmlFor="fo" style={{ fontSize: '13px' }}>
                      Add {v.form.ot}
                    </label>
                    <select id="fo" className="f" value="" onChange={v.form.addOwner}>
                      <option value="">Select a {v.form.ot}</option>
                      {v.form.choices.map((p, i) => (
                        <React.Fragment key={i}>
                          <option value={p.n}>{p.n}</option>
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {v.form.owners.map((o, i) => (
                    <React.Fragment key={i}>
                      <span className={`c ${o.cls}`} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 0 0 10px' }}>
                        <span style={{ fontWeight: '400' }}>{o.tl}</span>
                        {o.n}
                        <button
                          onClick={o.rm}
                          aria-label={`Remove ${o.n}`}
                          style={{ width: '32px', height: '32px', border: '0', background: 'none', fontSize: '17px' }}
                        >
                          ×
                        </button>
                      </span>
                    </React.Fragment>
                  ))}
                </div>
                <div style={{ fontSize: '13px', color: '#44515B' }}>{v.form.ownHint} The list is loaded from connected systems.</div>
                <div role="alert" style={{ color: '#A3231B', fontSize: '13px' }}>
                  {v.form.eOwner}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ fontWeight: '500' }}>Attributes (optional)</div>
                <div style={{ fontSize: '13px', color: '#44515B', marginTop: '-8px' }}>
                  You can fill these in later, even after the budget is in use.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '12px' }}>
                  {v.form.fields.map((a, i) => (
                    <React.Fragment key={i}>
                      <div>
                        <label htmlFor={a.fid} style={{ fontSize: '13px' }}>
                          {a.label}
                        </label>
                        {a.isList ? (
                          <select id={a.fid} className="f" value={a.v} onChange={a.set}>
                            <option value="">Not set</option>
                            {a.opts.map((o, i) => (
                              <React.Fragment key={i}>
                                <option value={o.o}>{o.o}</option>
                              </React.Fragment>
                            ))}
                          </select>
                        ) : null}
                        {a.isText ? <input id={a.fid} className="f" value={a.v} onChange={a.set} /> : null}
                      </div>
                    </React.Fragment>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="b p" onClick={v.form.save}>
                  {v.form.cta}
                </button>
                <button className="b" onClick={v.goList}>
                  Cancel
                </button>
              </div>
            </div>
          </>
        ) : null}
        {v.is.transfer ? (
          <>
            <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Transfer</h1>
            {v.needs.map((n, i) => (
              <React.Fragment key={i}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px 16px',
                    background: '#FCEACB',
                    color: '#5E3600',
                    borderRadius: '6px',
                    padding: '8px 16px',
                  }}
                >
                  <span>
                    The approver asked for {n.amt} THB to be transferred into {n.b} {n.y} before approving {n.id}
                  </span>
                  <button className="b" onClick={n.fill}>
                    Fill in the form
                  </button>
                </div>
              </React.Fragment>
            ))}
            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>New request</h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'flex-start' }}>
                <div style={{ flex: '0 1 110px' }}>
                  <label htmlFor="ty">Budget year</label>
                  <select id="ty" className="f" value={v.tf.y} onChange={v.tf.setY}>
                    {v.openYrs.map((o, i) => (
                      <React.Fragment key={i}>
                        <option value={o.y}>{o.y}</option>
                      </React.Fragment>
                    ))}
                  </select>
                </div>
                <div style={{ flex: '0 1 150px' }}>
                  <label htmlFor="tco">Company</label>
                  <select id="tco" className="f" value={v.tf.co} onChange={v.tf.setCo}>
                    {v.cos.map((o, i) => (
                      <React.Fragment key={i}>
                        <option value={o.v}>{o.v}</option>
                      </React.Fragment>
                    ))}
                  </select>
                </div>
                <div style={{ flex: '1 1 210px' }}>
                  <label htmlFor="tf1">From</label>
                  <select id="tf1" className="f" value={v.tf.from} onChange={v.tf.setFrom}>
                    <option value="">Select a source budget</option>
                    {v.tf.sources.map((o, i) => (
                      <React.Fragment key={i}>
                        <option value={o.id}>{o.name}</option>
                      </React.Fragment>
                    ))}
                  </select>
                  <div style={{ fontSize: '13px', color: '#44515B', fontVariantNumeric: 'tabular-nums' }}>
                    {v.tf.fromBal} <span style={{ fontWeight: '600', color: '#A3231B' }}>{v.tf.fromNew}</span>
                  </div>
                </div>
                <div style={{ flex: '1 1 210px' }}>
                  <label htmlFor="tf2">To</label>
                  <select id="tf2" className="f" value={v.tf.to} onChange={v.tf.setTo}>
                    <option value="">Select a target budget</option>
                    {v.tf.targets.map((o, i) => (
                      <React.Fragment key={i}>
                        <option value={o.id}>{o.name}</option>
                      </React.Fragment>
                    ))}
                  </select>
                  <div style={{ fontSize: '13px', color: '#44515B', fontVariantNumeric: 'tabular-nums' }}>
                    {v.tf.toBal} <span style={{ fontWeight: '600', color: '#117A45' }}>{v.tf.toNew}</span>
                  </div>
                </div>
                <div style={{ flex: '0 1 140px' }}>
                  <label htmlFor="tfa">Amount (THB)</label>
                  <input
                    id="tfa"
                    className="f"
                    inputMode="numeric"
                    value={v.tf.amt}
                    onChange={v.tf.setAmt}
                    style={{ textAlign: 'right' }}
                  />
                </div>
              </div>
              <div style={{ fontSize: '13px', color: '#44515B', marginTop: '-8px' }}>
                Money can move only between budgets of the same company.
              </div>
              <div>
                <label htmlFor="tfr">Reason</label>
                <input id="tfr" className="f" value={v.tf.reason} onChange={v.tf.setReason} />
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
                <button className="b p" onClick={v.tf.send} disabled={v.tf.off}>
                  Submit for approval
                </button>
                <span role="alert" style={{ color: '#A3231B', fontSize: '13.5px' }}>
                  {v.tf.err}
                </span>
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '820px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '11%' }}>
                      Transfer
                    </th>
                    <th scope="col" style={{ width: '27%' }}>
                      From / To
                    </th>
                    <th scope="col" style={{ width: '8%' }}>
                      Year
                    </th>
                    <th scope="col" className="n" style={{ width: '13%' }}>
                      Amount
                    </th>
                    <th scope="col" style={{ width: '26%' }}>
                      Reason
                    </th>
                    <th scope="col" style={{ width: '15%' }}>
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.transfers.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <th scope="row" className="m">
                          {r.id}
                        </th>
                        <td>
                          <div>
                            From {r.fromN}{' '}
                            {r.moved ? <span style={{ fontWeight: '600', color: '#A3231B', whiteSpace: 'nowrap' }}>{r.outA}</span> : null}
                          </div>
                          <div>
                            To {r.toN}{' '}
                            {r.moved ? <span style={{ fontWeight: '600', color: '#117A45', whiteSpace: 'nowrap' }}>{r.inA}</span> : null}
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.co}</div>
                        </td>
                        <td>{r.y}</td>
                        <td className="n">{r.amt}</td>
                        <td>
                          {r.reason}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>Requested by {r.by}</div>
                          <ProjectBadge p={r.project} />
                        </td>
                        <td>
                          <span className={`c ${r.cls}`}>{r.st}</span>
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
        {v.is.approval ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: '12px' }}>
              <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Approval inbox</h1>
              <div>
                <label htmlFor="at" style={{ fontSize: '13px' }}>
                  Request type
                </label>
                <select id="at" className="f" value={v.atype} onChange={v.setAtype}>
                  <option value="">All</option>
                  <option value="over">Over budget</option>
                  <option value="transfer">Transfer</option>
                  <option value="project">Project</option>
                </select>
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '720px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '17%' }}>
                      Type
                    </th>
                    <th scope="col" style={{ width: '27%' }}>
                      Budget
                    </th>
                    <th scope="col" style={{ width: '21%' }}>
                      Requester
                    </th>
                    <th scope="col" className="n" style={{ width: '17%' }}>
                      Amount to approve
                    </th>
                    <th scope="col" style={{ width: '18%' }}>
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.inbox.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <td>
                          <span className={`c ${r.cls}`}>{r.kind}</span>
                        </td>
                        <th scope="row">
                          {r.name}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.sub}</div>
                        </th>
                        <td>
                          {r.by}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.at}</div>
                        </td>
                        <td className="n" style={{ fontWeight: '600' }}>
                          {r.amt}
                        </td>
                        <td>
                          <button className="l" onClick={r.open} aria-label={`Review ${r.id}`}>
                            Review
                          </button>
                          {r.wait ? <div style={{ fontSize: '12.5px', color: '#744300' }}>Waiting for transfer</div> : null}
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {v.inboxEmpty ? (
              <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>
                Nothing is waiting for approval
              </div>
            ) : null}
            {v.hasDone ? (
              <>
                <h2 style={{ margin: '8px 0 0', fontSize: '16px', fontWeight: '600' }}>Decided</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {v.done.map((d, i) => (
                    <React.Fragment key={i}>
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '4px 16px',
                          background: '#FFFFFF',
                          borderRadius: '6px',
                          padding: '10px 14px',
                        }}
                      >
                        <span className="m">{d.id}</span>
                        <span>{d.what}</span>
                        <span style={{ color: '#44515B' }}>{d.note}</span>
                      </div>
                    </React.Fragment>
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : null}
        {v.is.fiscal ? (
          <>
            <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Fiscal year</h1>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px 24px',
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '16px 24px',
              }}
            >
              <div>
                <div style={{ fontSize: '18px', fontWeight: '600' }}>Prepare {v.pr.y}</div>
                <div>{v.pr.progress}</div>
              </div>
              <button className="b p" onClick={v.pr.open}>
                Prepare {v.pr.y}
              </button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '760px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '12%' }}>
                      Year
                    </th>
                    <th scope="col" style={{ width: '14%' }}>
                      Status
                    </th>
                    <th scope="col" style={{ width: '16%' }}>
                      New reserves
                    </th>
                    <th scope="col" style={{ width: '20%' }}>
                      Actuals on existing reservations
                    </th>
                    <th scope="col" className="n" style={{ width: '18%' }}>
                      Amount
                    </th>
                    <th scope="col" className="n" style={{ width: '20%' }}>
                      Open reservations
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.fy.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <th scope="row" style={{ background: r.bg }}>
                          <button className="l" onClick={r.pick} style={{ padding: '0', fontSize: '16px' }}>
                            {r.y}
                          </button>
                        </th>
                        <td style={{ background: r.bg }}>
                          <span className={`c ${r.cls}`}>{r.st}</span>
                        </td>
                        <td style={{ background: r.bg }}>{r.a}</td>
                        <td style={{ background: r.bg }}>{r.b}</td>
                        <td className="n" style={{ background: r.bg }}>
                          {r.al}
                        </td>
                        <td className="n" style={{ background: r.bg }}>
                          {r.out}
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <section
              style={{
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>{v.fx.title}</h2>
              <div>{v.fx.desc}</div>
              {v.fx.ack ? (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '40px' }}>
                  <input type="checkbox" checked={v.fx.acked} onChange={v.fx.setAck} style={{ width: '18px', height: '18px' }} />
                  Accounting will handle the open items manually
                </label>
              ) : null}
              {v.fx.pools ? (
                <div style={{ background: '#FCEACB', color: '#5E3600', borderRadius: '6px', padding: '8px 14px' }}>
                  {v.fx.pools.text}
                  <ul style={{ margin: '4px 0 0', paddingLeft: '20px' }}>
                    {v.fx.pools.list.map((r) => (
                      <li key={r.co + r.name}>
                        {r.name}, {r.co}: {r.left} THB
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {v.fx.invs ? (
                <div style={{ background: '#FCEACB', color: '#5E3600', borderRadius: '6px', padding: '8px 14px' }}>
                  {v.fx.invs.text}{' '}
                  <button className="l" style={{ padding: '0' }} onClick={v.fx.invs.open}>
                    Open Settle
                  </button>
                </div>
              ) : null}
              {v.fx.next ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button className="b p" onClick={v.fx.go} disabled={v.fx.off}>
                    {v.fx.cta}
                  </button>
                  {v.fx.confirm ? (
                    <button className="b" onClick={v.fx.cancel}>
                      Cancel
                    </button>
                  ) : null}
                </div>
              ) : null}
            </section>
            {v.fx.has ? (
              <>
                <h2 style={{ margin: '0', fontSize: '16px', fontWeight: '600' }}>Open reservations in {v.y}</h2>
                <div style={{ overflowX: 'auto' }}>
                  <table className="t" style={{ minWidth: '760px' }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '15%' }}>
                          Reservation
                        </th>
                        <th scope="col" style={{ width: '22%' }}>
                          Budget
                        </th>
                        <th scope="col" style={{ width: '22%' }}>
                          Consumer reference
                        </th>
                        <th scope="col" className="n" style={{ width: '13%' }}>
                          Held
                        </th>
                        <th scope="col" style={{ width: '16%' }}>
                          Status
                        </th>
                        <th scope="col" style={{ width: '12%' }}>
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {v.fx.list.map((r, i) => (
                        <React.Fragment key={i}>
                          <tr>
                            <th scope="row" className="m">
                              {r.id}
                            </th>
                            <td>
                              {r.bn}
                              <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.co}</div>
                            </td>
                            <td>
                              {r.sys}
                              <div className="m">{r.ref}</div>
                            </td>
                            <td className="n">{r.held}</td>
                            <td>
                              <span className={`c ${r.cls}`}>{r.st}</span>
                            </td>
                            <td>
                              {r.rel ? (
                                <button className="l" onClick={r.rel} aria-label={`${r.end} ${r.id}`}>
                                  {r.end}
                                </button>
                              ) : (
                                'Close it in Process'
                              )}
                            </td>
                          </tr>
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </>
        ) : null}
        {v.is.attributes ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Attributes</h1>
              <button className="b p" onClick={v.at.add}>
                New attribute
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'flex-start' }}>
              <div style={{ flex: '3 1 520px', minWidth: '0', overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '600px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '25%' }}>
                        Name
                      </th>
                      <th scope="col" style={{ width: '11%' }}>
                        Type
                      </th>
                      <th scope="col" style={{ width: '45%' }}>
                        Options
                      </th>
                      <th scope="col" style={{ width: '19%' }}>
                        Used by
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.at.rows.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr>
                          <th scope="row" style={{ background: r.bg }}>
                            <button className="l" onClick={r.pick} style={{ padding: '0' }}>
                              {r.k}
                            </button>
                            <div>
                              <span className={`c ${r.cls}`}>{r.kind}</span>
                            </div>
                          </th>
                          <td style={{ background: r.bg }}>{r.type}</td>
                          <td style={{ background: r.bg, fontSize: '13.5px' }}>{r.opts}</td>
                          <td style={{ background: r.bg, whiteSpace: 'nowrap' }}>{r.n}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div
                style={{
                  flex: '2 1 340px',
                  background: '#FFFFFF',
                  border: '1px solid #D5DCE0',
                  borderRadius: '8px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                }}
              >
                <div>
                  <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>{v.at.title}</h2>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>{v.at.lockNote}</div>
                </div>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <div style={{ flex: '2 1 0', minWidth: '0' }}>
                    <label htmlFor="atk" style={{ fontWeight: '500' }}>
                      Name
                    </label>
                    <input id="atk" className="f" value={v.at.k} onChange={v.at.setK} disabled={v.at.locked} placeholder="e.g. region" />
                  </div>
                  <div style={{ flex: '1 1 0', minWidth: '0' }}>
                    <label htmlFor="att" style={{ fontWeight: '500' }}>
                      Type
                    </label>
                    <select id="att" className="f" value={v.at.type} onChange={v.at.setType} disabled={v.at.locked}>
                      <option value="list">List</option>
                      <option value="text">Text</option>
                    </select>
                  </div>
                </div>
                {v.at.isExt ? (
                  <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>
                    Options are loaded from connected systems and cannot be changed here.
                  </div>
                ) : null}
                {v.at.isList ? (
                  <div>
                    <div style={{ fontWeight: '500' }}>Options</div>
                    {v.at.opts.map((o, i) => (
                      <React.Fragment key={i}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            minHeight: '40px',
                            borderBottom: '1px solid #E3E8EB',
                          }}
                        >
                          <span style={{ flex: '1' }}>{o.o}</span>
                          <span style={{ fontSize: '13px', color: '#44515B' }}>{o.n}</span>
                          <button className="l" onClick={o.rm} disabled={o.off} aria-label={`Remove ${o.o}`}>
                            Remove
                          </button>
                        </div>
                      </React.Fragment>
                    ))}
                    <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                      <input className="f" aria-label="New option" value={v.at.nw} onChange={v.at.setNw} placeholder="New option" />
                      <button className="b" onClick={v.at.addOpt}>
                        Add
                      </button>
                    </div>
                  </div>
                ) : null}
                <div role="alert" style={{ color: '#A3231B', fontSize: '13.5px' }}>
                  {v.at.err}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button className="b p" onClick={v.at.save} disabled={v.at.off}>
                    Save attribute
                  </button>
                  {v.at.canRm ? (
                    <button className="b d" onClick={v.at.rm} disabled={v.at.rmOff}>
                      Remove attribute
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </>
        ) : null}
        {v.is.prep ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: '12px' }}>
              <div>
                <button className="l" onClick={v.pr.back}>
                  Back to fiscal year
                </button>
                <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Prepare {v.pr.y}</h1>
              </div>
              <div>
                <label htmlFor="py" style={{ fontSize: '13px' }}>
                  Year to prepare
                </label>
                <select id="py" className="f" value={v.pr.y} onChange={v.pr.setY}>
                  {v.pr.years.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.y}>{o.y}</option>
                    </React.Fragment>
                  ))}
                </select>
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'end',
                gap: '12px',
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '16px 20px',
              }}
            >
              <div style={{ flex: '0 1 280px' }}>
                <label htmlFor="pm" style={{ fontWeight: '500' }}>
                  Fill amounts from
                </label>
                <select id="pm" className="f" value={v.pr.mode} onChange={v.pr.setMode}>
                  <option value="same">Same amount as {v.pr.prev}</option>
                  <option value="pct">{v.pr.prev} amount plus or minus %</option>
                  <option value="used">Amount used in {v.pr.prev}</option>
                  <option value="zero">Start from zero</option>
                </select>
              </div>
              {v.pr.isPct ? (
                <div style={{ flex: '0 1 120px' }}>
                  <label htmlFor="pp" style={{ fontWeight: '500' }}>
                    Change %
                  </label>
                  <input
                    id="pp"
                    className="f"
                    value={v.pr.pct}
                    onChange={v.pr.setPct}
                    placeholder="5 or -5"
                    style={{ textAlign: 'right' }}
                  />
                </div>
              ) : null}
              <button className="b" onClick={v.pr.apply} disabled={v.pr.applyOff}>
                {v.pr.applyLabel}
              </button>
              <span style={{ fontSize: '13px', color: '#44515B', paddingBottom: '10px' }}>
                Replaces the amounts below. You can still edit each one.
              </span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '980px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '23%' }}>
                      Budget
                    </th>
                    <th scope="col" className="n" style={{ width: '12%' }}>
                      {v.pr.prev} amount
                    </th>
                    <th scope="col" className="n" style={{ width: '13%' }}>
                      {v.pr.prev} used
                    </th>
                    <th scope="col" style={{ width: '17%' }}>
                      Plan for {v.pr.y}
                    </th>
                    <th scope="col" className="n" style={{ width: '16%' }}>
                      {v.pr.y} amount
                    </th>
                    <th scope="col" className="n" style={{ width: '19%' }}>
                      Change
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.pr.rows.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <th scope="row">
                          {r.name}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.co}</div>
                        </th>
                        <td className="n">{r.prev}</td>
                        <td className="n">
                          {r.used}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.pct}</div>
                        </td>
                        <td>
                          {r.isOpen ? (
                            <select className="f" aria-label={`Plan for ${r.name}, ${r.co}`} value={r.act} onChange={r.setAct}>
                              <option value="go">Continue</option>
                              <option value="skip">Skip this year</option>
                              <option value="end">End budget</option>
                            </select>
                          ) : null}
                          {r.isSet ? <span className="c green">Already set</span> : null}
                        </td>
                        <td className="n">
                          {r.isGo ? (
                            <input
                              className="f"
                              aria-label={`Amount for ${r.name}, ${r.co}`}
                              inputMode="numeric"
                              value={r.amt}
                              onChange={r.setAmt}
                              style={{ textAlign: 'right', borderColor: r.bc }}
                            />
                          ) : null}
                          {r.notGo ? <>{r.shown}</> : null}
                        </td>
                        <td className="n" style={{ color: r.dc }}>
                          {r.diff}
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td>
                    <td className="n">{v.pr.tPrev}</td>
                    <td className="n">{v.pr.tUsed}</td>
                    <td>
                      <br />
                    </td>
                    <td className="n">{v.pr.tNew}</td>
                    <td className="n" style={{ color: v.pr.tdc }}>
                      {v.pr.tDiff}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <section
              style={{
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 28px' }}>
                {v.pr.summary.map((x, i) => (
                  <React.Fragment key={i}>
                    <span>{x.t}</span>
                  </React.Fragment>
                ))}
              </div>
              {v.pr.confirm ? (
                <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>
                  Amounts are written to the ledger and {v.pr.y} opens for reservations. {v.pr.prev} stays as it is until you change it to
                  CLOSING.
                </div>
              ) : null}
              <div role="alert" style={{ color: '#A3231B', fontSize: '13.5px' }}>
                {v.pr.err}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
                <button className="b p" onClick={v.pr.go} disabled={v.pr.off}>
                  {v.pr.cta}
                </button>
                {v.pr.confirm ? (
                  <button className="b" onClick={v.pr.cancel}>
                    Keep editing
                  </button>
                ) : null}
                <span style={{ fontSize: '13px', color: '#44515B' }}>Your draft is kept if you leave this page.</span>
              </div>
            </section>
          </>
        ) : null}
        {v.is.use ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: '12px' }}>
              <div style={{ flex: '1 1 380px' }}>
                <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Try a budget</h1>
                <div style={{ color: '#44515B' }}>
                  Test page that stands in for a consumer system. It follows the same rules as the API.
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                {v.us.pickWho ? (
                  <div>
                    <label htmlFor="uw" style={{ fontSize: '13px' }}>
                      Requester
                    </label>
                    <select id="uw" className="f" value={v.us.who} onChange={v.us.setWho}>
                      {v.us.people.map((o, i) => (
                        <React.Fragment key={i}>
                          <option value={o.n}>{o.n}</option>
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                ) : null}
                <div>
                  <label htmlFor="uy" style={{ fontSize: '13px' }}>
                    Budget year
                  </label>
                  <select id="uy" className="f" value={v.y} onChange={v.us.setY}>
                    {v.yrs.map((o, i) => (
                      <React.Fragment key={i}>
                        <option value={o.y}>{o.y}</option>
                      </React.Fragment>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'flex-start' }}>
              <section style={{ flex: '1 1 380px', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>
                  <h2 style={{ margin: '0', fontSize: '16px', fontWeight: '600' }}>Budgets {v.us.who} can use</h2>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>{v.us.dept}</div>
                </div>
                {v.us.list.map((b, i) => (
                  <React.Fragment key={i}>
                    <button
                      onClick={b.pick}
                      aria-pressed={b.on}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        textAlign: 'left',
                        padding: '12px 16px',
                        borderRadius: '8px',
                        border: `1px solid ${b.bd}`,
                        background: b.bg,
                      }}
                    >
                      <span style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', width: '100%' }}>
                        <span>
                          <span style={{ fontWeight: '500' }}>{b.name}</span>
                          <br />
                          <span style={{ fontSize: '12.5px', color: '#44515B' }}>{b.co}</span>
                        </span>
                        <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          <span style={{ fontWeight: '600', color: b.avc }}>{b.av}</span>
                          <br />
                          <span style={{ fontSize: '12.5px', color: '#44515B' }}>available</span>
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          display: 'flex',
                          width: '100%',
                          height: '8px',
                          background: '#D9E0E4',
                          borderRadius: '2px',
                          overflow: 'hidden',
                        }}
                      >
                        <span style={{ width: b.wc, background: '#1E4B7A' }}></span>
                        <span
                          style={{ width: b.wr, background: 'repeating-linear-gradient(135deg, #E8982B 0 3px, #FBD9A3 3px 6px)' }}
                        ></span>
                      </span>
                    </button>
                  </React.Fragment>
                ))}
                {v.us.empty ? (
                  <div style={{ padding: '20px', background: '#FFFFFF', borderRadius: '8px' }}>
                    No budget is available to this person in {v.y}.
                  </div>
                ) : null}
              </section>
              <section
                style={{
                  flex: '1 1 380px',
                  minWidth: '0',
                  background: '#FFFFFF',
                  border: '1px solid #D5DCE0',
                  borderRadius: '8px',
                  padding: '20px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div>
                  <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>Reserve from {v.us.name}</h2>
                  <div style={{ fontSize: '12.5px', color: '#44515B' }}>
                    {v.us.co} · {v.y}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ flex: '1 1 160px' }}>
                    <label htmlFor="us1">Provider</label>
                    <select id="us1" className="f" value={v.us.sys} onChange={v.us.setSys}>
                      {v.us.syss.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: '1 1 160px' }}>
                    <label htmlFor="us5">Type</label>
                    <select id="us5" className="f" value={v.us.type} onChange={v.us.setType}>
                      {v.us.types.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: '1 1 140px' }}>
                    <label htmlFor="us2">Provider ID</label>
                    <input id="us2" className="f" value={v.us.ref} onChange={v.us.setRef} />
                  </div>
                </div>
                <div>
                  <label htmlFor="us6">Note (optional)</label>
                  <input id="us6" className="f" maxLength={500} value={v.us.memo} onChange={v.us.setMemo} />
                </div>
                <div>
                  <label htmlFor="us3" style={{ fontWeight: '500' }}>
                    Amount (THB)
                  </label>
                  <input
                    id="us3"
                    className="f"
                    inputMode="numeric"
                    value={v.us.amt}
                    onChange={v.us.setAmt}
                    style={{ height: '48px', fontSize: '18px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 16px', fontVariantNumeric: 'tabular-nums' }}>
                  <span>Available now</span>
                  <span style={{ textAlign: 'right' }}>{v.us.now}</span>
                  <span>Held immediately</span>
                  <span style={{ textAlign: 'right', fontWeight: '600', color: v.us.hc }}>{v.us.hold}</span>
                  <span>Needs approval</span>
                  <span style={{ textAlign: 'right' }}>{v.us.over}</span>
                  <span style={{ fontWeight: '600' }}>Available after reserving</span>
                  <span style={{ textAlign: 'right', fontWeight: '600' }}>{v.us.left}</span>
                </div>
                <div role="status" style={{ background: v.us.mbg, color: v.us.mfg, borderRadius: '6px', padding: '10px 14px' }}>
                  {v.us.msg}
                </div>
                <button className="b p" onClick={v.us.go} disabled={v.us.off}>
                  {v.us.cta}
                </button>
              </section>
            </div>
            <h2 style={{ margin: '4px 0 0', fontSize: '16px', fontWeight: '600' }}>
              Reservations by {v.us.who} in {v.y}
            </h2>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '920px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '11%' }}>
                      Reservation
                    </th>
                    <th scope="col" style={{ width: '26%' }}>
                      Budget
                    </th>
                    <th scope="col" className="n" style={{ width: '11%' }}>
                      Requested
                    </th>
                    <th scope="col" className="n" style={{ width: '11%' }}>
                      Held
                    </th>
                    <th scope="col" className="n" style={{ width: '11%' }}>
                      Used
                    </th>
                    <th scope="col" style={{ width: '15%' }}>
                      Status
                    </th>
                    <th scope="col" style={{ width: '15%' }}>
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.us.rows.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <th scope="row" className="m" style={{ background: r.bg }}>
                          {r.id}
                        </th>
                        <td style={{ background: r.bg }}>
                          {r.name}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.ref}</div>
                        </td>
                        <td className="n" style={{ background: r.bg }}>
                          {r.amt}
                        </td>
                        <td className="n" style={{ background: r.bg }}>
                          {r.held}
                        </td>
                        <td className="n" style={{ background: r.bg }}>
                          {r.act}
                        </td>
                        <td style={{ background: r.bg }}>
                          <span className={`c ${r.cls}`}>{r.st}</span>
                        </td>
                        <td style={{ background: r.bg }}>
                          <div style={{ display: 'flex', gap: '16px' }}>
                            {r.canE ? (
                              <button className="l" onClick={r.edit} aria-label={`Update ${r.id}`}>
                                Update
                              </button>
                            ) : null}
                            {r.canR ? (
                              <button className="l" onClick={r.rel} aria-label={`${r.end} ${r.id}`}>
                                {r.end}
                              </button>
                            ) : null}
                            {r.mgd ? 'In Process' : null}
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {v.us.noRows ? null : (
              <div style={{ fontSize: '13px', color: '#44515B' }}>
                Update, Release and Close simulate the provider. It closes a request when no more invoices will come, for example when the
                PO is complete.
              </div>
            )}
            {v.us.noRows ? (
              <div style={{ padding: '16px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>
                No reservations yet. Reserve an amount above to start.
              </div>
            ) : null}
            {v.us.eOn ? (
              <section
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #D5DCE0',
                  borderRadius: '8px',
                  padding: '16px 24px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'end',
                  gap: '12px 16px',
                }}
              >
                <div style={{ flex: '1 1 240px' }}>
                  <div style={{ fontWeight: '600' }}>Update {v.us.eId}</div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>
                    Simulates the provider changing its request. {v.us.eNow} is requested now.
                  </div>
                </div>
                <div style={{ flex: '0 1 180px' }}>
                  <label htmlFor="us7">New total (THB)</label>
                  <input id="us7" className="f" inputMode="numeric" value={v.us.eAmt} onChange={v.us.setE} style={{ textAlign: 'right' }} />
                </div>
                <div style={{ flex: '1 1 200px' }}>
                  <label htmlFor="us8">Note (optional)</label>
                  <input id="us8" className="f" maxLength={500} value={v.us.eNote} onChange={v.us.setENote} />
                </div>
                <button className="b p" onClick={v.us.eGo} disabled={v.us.eOff}>
                  Update
                </button>
                <button className="b" onClick={v.us.eClose}>
                  Cancel
                </button>
                <div role="status" style={{ flex: '1 0 100%', fontSize: '13.5px', color: v.us.ec }}>
                  {v.us.eMsg}
                </div>
              </section>
            ) : null}
            {v.us.inv ? <InvoiceForm f={v.us.inv} /> : null}
          </>
        ) : null}
        {v.is.history ? (
          <>
            <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>History</h1>
            <div role="tablist" style={{ display: 'flex', gap: '4px', borderBottom: '1px solid #A9B4BC' }}>
              {v.hi.tabs.map((t, i) => (
                <React.Fragment key={i}>
                  <button
                    role="tab"
                    aria-selected={t.on}
                    onClick={t.go}
                    style={{ height: '44px', padding: '0 20px', border: '0', background: 'none', fontWeight: t.w, boxShadow: t.sh }}
                  >
                    {t.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px' }}>
              <div style={{ flex: '2 1 240px' }}>
                <label htmlFor="hq" style={{ fontSize: '13px' }}>
                  Search
                </label>
                <input
                  id="hq"
                  className="f"
                  placeholder="Budget, provider ID, person, note or G/L account"
                  value={v.hi.q}
                  onChange={v.hi.setQ}
                />
              </div>
              <div style={{ flex: '0 1 140px' }}>
                <label htmlFor="hco" style={{ fontSize: '13px' }}>
                  Company
                </label>
                <select id="hco" className="f" value={v.hi.co} onChange={v.hi.setCo}>
                  <option value="">All</option>
                  {v.cos.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.v}>{o.v}</option>
                    </React.Fragment>
                  ))}
                </select>
              </div>
              <div style={{ flex: '0 1 120px' }}>
                <label htmlFor="hy" style={{ fontSize: '13px' }}>
                  Budget year
                </label>
                <select id="hy" className="f" value={v.hi.y} onChange={v.hi.setY}>
                  <option value="">All</option>
                  {v.yrs.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.y}>{o.y}</option>
                    </React.Fragment>
                  ))}
                </select>
              </div>
              <div style={{ flex: '0 1 170px' }}>
                <label htmlFor="he" style={{ fontSize: '13px' }}>
                  {v.hi.evLabel}
                </label>
                <select id="he" className="f" value={v.hi.e} onChange={v.hi.setE}>
                  <option value="">All</option>
                  {v.hi.evs.map((o, i) => (
                    <React.Fragment key={i}>
                      <option value={o.v}>{o.t}</option>
                    </React.Fragment>
                  ))}
                </select>
              </div>
              {v.hi.isTr ? null : (
                <>
                  <div style={{ flex: '0 1 160px' }}>
                    <label htmlFor="hp" style={{ fontSize: '13px' }}>
                      Provider
                    </label>
                    <select id="hp" className="f" value={v.hi.p} onChange={v.hi.setP}>
                      <option value="">All</option>
                      {v.hi.ps.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: '0 1 160px' }}>
                    <label htmlFor="hty" style={{ fontSize: '13px' }}>
                      Type
                    </label>
                    <select id="hty" className="f" value={v.hi.ty} onChange={v.hi.setTy}>
                      <option value="">All</option>
                      {v.hi.tys.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div style={{ flex: '0 1 150px' }}>
                <label htmlFor="hf" style={{ fontSize: '13px' }}>
                  From
                </label>
                <input id="hf" className="f" type="date" value={v.hi.from} onChange={v.hi.setFrom} />
              </div>
              <div style={{ flex: '0 1 150px' }}>
                <label htmlFor="ht" style={{ fontSize: '13px' }}>
                  To
                </label>
                <input id="ht" className="f" type="date" value={v.hi.to} onChange={v.hi.setTo} />
              </div>
              {v.hi.filtered ? (
                <button className="l" onClick={v.hi.clear}>
                  Clear filters
                </button>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 28px', fontVariantNumeric: 'tabular-nums' }}>
              {v.hi.sums.map((x, i) => (
                <React.Fragment key={i}>
                  <span>
                    <span style={{ color: '#44515B' }}>{x.k}</span> <span style={{ fontWeight: '600' }}>{x.v}</span>
                  </span>
                </React.Fragment>
              ))}
              <span style={{ marginLeft: 'auto', fontSize: '13px', color: '#44515B' }}>{v.hi.count}</span>
            </div>
            {v.hi.isUse ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '1080px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '10%' }}>
                        Requested on
                      </th>
                      <th scope="col" style={{ width: '24%' }}>
                        Request
                      </th>
                      <th scope="col" style={{ width: '16%' }}>
                        Budget
                      </th>
                      <th scope="col" style={{ width: '5%' }}>
                        Year
                      </th>
                      <th scope="col" style={{ width: '14%' }}>
                        Requester
                      </th>
                      <th scope="col" className="n" style={{ width: '9%' }}>
                        Requested
                      </th>
                      <th scope="col" className="n" style={{ width: '9%' }}>
                        Held
                      </th>
                      <th scope="col" className="n" style={{ width: '9%' }}>
                        Used
                      </th>
                      <th scope="col" style={{ width: '14%' }}>
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.hi.use.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr>
                          <td className="m">{r.at}</td>
                          <td>
                            <button className="l" onClick={r.pick} aria-label={`Show the log of ${r.id}`} style={{ padding: '0' }}>
                              {r.id}
                            </button>
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.doc}</div>
                            {r.note ? <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.note}</div> : null}
                          </td>
                          <th scope="row">
                            <button className="l" onClick={r.open} style={{ padding: '0' }}>
                              {r.name}
                            </button>
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.co}</div>
                          </th>
                          <td>{r.y}</td>
                          <td>{r.who}</td>
                          <td className="n">{r.amt}</td>
                          <td className="n">{r.held}</td>
                          <td className="n">{r.act}</td>
                          <td>
                            <span className={`c ${r.cls}`}>{r.st}</span>
                            {r.over ? <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.over}</div> : null}
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {v.hi.isLog ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '1020px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '14%' }}>
                        Date
                      </th>
                      <th scope="col" style={{ width: '10%' }}>
                        Event
                      </th>
                      <th scope="col" style={{ width: '20%' }}>
                        Budget
                      </th>
                      <th scope="col" style={{ width: '6%' }}>
                        Year
                      </th>
                      <th scope="col" style={{ width: '21%' }}>
                        Reservation
                      </th>
                      <th scope="col" style={{ width: '17%' }}>
                        Requester
                      </th>
                      <th scope="col" className="n" style={{ width: '12%' }}>
                        Amount (THB)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.hi.log.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr>
                          <td className="m">{r.at}</td>
                          <td>
                            <span className={`c ${r.cls}`}>{r.ev}</span>
                          </td>
                          <th scope="row">
                            <button className="l" onClick={r.open} style={{ padding: '0' }}>
                              {r.name}
                            </button>
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.co}</div>
                          </th>
                          <td>{r.y}</td>
                          <td>
                            <button className="l" onClick={r.pick} aria-label={`Show all events of ${r.id}`} style={{ padding: '0' }}>
                              {r.id}
                            </button>
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.doc}</div>
                            {r.note ? <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.note}</div> : null}
                          </td>
                          <td>
                            {r.who}
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>via {r.by}</div>
                          </td>
                          <td className="n" style={{ fontWeight: '600', color: r.ac }}>
                            {r.amt}
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {v.hi.isTr ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '1020px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '11%' }}>
                        Transfer
                      </th>
                      <th scope="col" style={{ width: '17%' }}>
                        From
                      </th>
                      <th scope="col" style={{ width: '17%' }}>
                        To
                      </th>
                      <th scope="col" style={{ width: '6%' }}>
                        Year
                      </th>
                      <th scope="col" className="n" style={{ width: '11%' }}>
                        Amount (THB)
                      </th>
                      <th scope="col" style={{ width: '19%' }}>
                        Reason
                      </th>
                      <th scope="col" style={{ width: '19%' }}>
                        Decision
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.hi.tr.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr>
                          <th scope="row" className="m">
                            {r.id}
                            <div>{r.at}</div>
                          </th>
                          <td>
                            {r.fromN}
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.fromC}</div>
                            {r.moved ? <div style={{ fontWeight: '600', color: r.outC }}>{r.outA}</div> : null}
                          </td>
                          <td>
                            {r.toN}
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.toC}</div>
                            {r.moved ? <div style={{ fontWeight: '600', color: r.inC }}>{r.inA}</div> : null}
                          </td>
                          <td>{r.y}</td>
                          <td className="n" style={{ fontWeight: '600' }}>
                            {r.amt}
                          </td>
                          <td>
                            {r.reason}
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.byL}</div>
                            <ProjectBadge p={r.project} />
                          </td>
                          <td>
                            <span className={`c ${r.cls}`}>{r.st}</span>
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.dBy}</div>
                            <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.dAt}</div>
                            <div style={{ fontSize: '13px' }}>{r.dNote}</div>
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {v.hi.empty ? (
              <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>
                Nothing matches these filters.
              </div>
            ) : null}
            {v.hi.more ? (
              <div>
                <button className="b" onClick={v.hi.moreGo}>
                  Show 15 more
                </button>
              </div>
            ) : null}
          </>
        ) : null}
        {v.pl.isList ? (
          <>
            <div>
              <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Plan budget</h1>
              <div style={{ color: '#44515B' }}>{v.pl.intro}</div>
            </div>
            {v.pl.isMgr ? (
              <section
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #D5DCE0',
                  borderRadius: '8px',
                  padding: '20px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>Start a plan</h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px' }}>
                  {v.pl.manyCo ? (
                    <div style={{ flex: '0 1 150px' }}>
                      <label htmlFor="pnc">Company</label>
                      <select id="pnc" className="f" value={v.pl.nCo} onChange={v.pl.setNCo}>
                        {v.pl.cos.map((o, i) => (
                          <React.Fragment key={i}>
                            <option value={o.v}>{o.v}</option>
                          </React.Fragment>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <div style={{ flex: '0 1 110px' }}>
                    <label htmlFor="pny">Year</label>
                    <select id="pny" className="f" value={v.pl.nY} onChange={v.pl.setNY}>
                      {v.pl.years.map((o, i) => (
                        <React.Fragment key={i}>
                          <option value={o.y}>{o.y}</option>
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: '1 1 230px' }}>
                    <label htmlFor="pnm">Start from</label>
                    <select id="pnm" className="f" value={v.pl.nM} onChange={v.pl.setNM}>
                      <option value="last">My {v.pl.nPrev} budgets</option>
                      <option value="blank">Empty plan</option>
                    </select>
                  </div>
                  {v.pl.nLast ? (
                    <div style={{ flex: '1 1 230px' }}>
                      <label htmlFor="pna">Amounts</label>
                      <select id="pna" className="f" value={v.pl.nA} onChange={v.pl.setNA}>
                        <option value="same">Same as {v.pl.nPrev}</option>
                        <option value="used">Amount used in {v.pl.nPrev}</option>
                        <option value="pct">{v.pl.nPrev} plus or minus %</option>
                      </select>
                    </div>
                  ) : null}
                  {v.pl.nPct ? (
                    <div style={{ flex: '0 1 100px' }}>
                      <label htmlFor="pnp">Change %</label>
                      <input id="pnp" className="f" value={v.pl.nP} onChange={v.pl.setNP} style={{ textAlign: 'right' }} />
                    </div>
                  ) : null}
                  <button className="b p" onClick={v.pl.create} disabled={v.pl.nOff}>
                    Start plan
                  </button>
                </div>
                <div style={{ fontSize: '13.5px', color: '#44515B' }}>{v.pl.nInfo}</div>
              </section>
            ) : null}
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '940px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '11%' }}>
                      Plan
                    </th>
                    <th scope="col" style={{ width: '8%' }}>
                      Year
                    </th>
                    <th scope="col" style={{ width: '22%' }}>
                      Requested by
                    </th>
                    <th scope="col" style={{ width: '9%' }}>
                      Budgets
                    </th>
                    <th scope="col" className="n" style={{ width: '13%' }}>
                      Requested
                    </th>
                    <th scope="col" className="n" style={{ width: '12%' }}>
                      Approved
                    </th>
                    <th scope="col" style={{ width: '12%' }}>
                      Status
                    </th>
                    <th scope="col" style={{ width: '13%' }}>
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.pl.rows.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <th scope="row" className="m">
                          {r.id} <span style={{ fontWeight: '600' }}>{r.ver}</span>
                          <ProjectBadge p={r.project} />
                        </th>
                        <td>{r.y}</td>
                        <td>
                          {r.by}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>
                            {r.dept} · {r.at}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{r.n}</td>
                        <td className="n" style={{ fontWeight: '600' }}>
                          {r.req}
                        </td>
                        <td className="n">{r.ap}</td>
                        <td>
                          <span className={`c ${r.cls}`}>{r.st}</span>
                        </td>
                        <td>
                          <button className="l" onClick={r.open} aria-label={`${r.act} ${r.id}`}>
                            {r.act}
                          </button>
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {v.pl.empty ? (
              <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>No plans yet.</div>
            ) : null}
          </>
        ) : null}
        {v.pl.isOpen ? (
          <>
            <div>
              <button className="l" onClick={v.pl.back}>
                Back to plans
              </button>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' }}>
                <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>
                  {v.pl.dept} plan {v.pl.y}
                </h1>
                <span className={`c ${v.pl.cls}`}>{v.pl.st}</span>
                <span style={{ fontSize: '16px', fontWeight: '600', color: '#44515B' }}>{v.pl.ver}</span>
              </div>
              <div style={{ color: '#44515B' }}>
                <span className="m">{v.pl.id}</span> · {v.pl.co} · {v.pl.by} · {v.pl.sent}
              </div>
              <ProjectBadge p={v.pl.project} />
            </div>
            {v.pl.decided ? (
              <div style={{ background: v.pl.noteBg, borderRadius: '6px', padding: '10px 14px' }}>
                <span style={{ fontWeight: '600' }}>{v.pl.decided}</span>
                <div>{v.pl.noteOut}</div>
              </div>
            ) : null}
            {v.pl.isEdit ? (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px' }}>
                  <button className="b" onClick={v.pl.addNew}>
                    Add new budget
                  </button>
                  <div style={{ flex: '0 1 280px' }}>
                    <select className="f" aria-label="Add an existing budget" value="" onChange={v.pl.addOld}>
                      <option value="">Add an existing budget</option>
                      {v.pl.more.map((o, i) => (
                        <React.Fragment key={i}>
                          <option value={o.id}>{o.name}</option>
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label htmlFor="ppc">Change all by %</label>
                    <input id="ppc" className="f" value={v.pl.pct} onChange={v.pl.setPct} style={{ width: '72px', textAlign: 'right' }} />
                    <button className="b" onClick={v.pl.pctGo} disabled={v.pl.pctOff}>
                      Apply
                    </button>
                  </div>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table className="t" style={{ minWidth: '1060px' }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '20%' }}>
                          Budget
                        </th>
                        <th scope="col" style={{ width: '20%' }}>
                          Category and type
                        </th>
                        <th scope="col" className="n" style={{ width: '9%' }}>
                          {v.pl.prev} amount
                        </th>
                        <th scope="col" className="n" style={{ width: '8%' }}>
                          {v.pl.prev} used
                        </th>
                        <th scope="col" className="n" style={{ width: '12%' }}>
                          {v.pl.y} request
                        </th>
                        <th scope="col" style={{ width: '24%' }}>
                          Reason
                        </th>
                        <th scope="col" style={{ width: '7%' }}>
                          <br />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {v.pl.lines.map((r, i) => (
                        <React.Fragment key={i}>
                          <tr>
                            <th scope="row">
                              {r.isOld ? <>{r.name}</> : null}
                              {r.isNew ? (
                                <>
                                  <input
                                    className="f"
                                    aria-label="New budget name"
                                    value={r.name}
                                    onChange={r.setName}
                                    placeholder="New budget name"
                                  />
                                  <span className="c blue" style={{ marginTop: '4px' }}>
                                    New
                                  </span>
                                </>
                              ) : null}
                              <div role="alert" style={{ color: '#A3231B', fontSize: '12.5px' }}>
                                {r.err}
                              </div>
                              <div style={{ color: '#744300', fontSize: '12.5px' }}>{r.cur}</div>
                            </th>
                            <td>
                              {r.isOld ? <>{r.cc}</> : null}
                              {r.isNew ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  <select
                                    className="f"
                                    aria-label="Category"
                                    value={r.cat}
                                    onChange={r.setCat}
                                    style={{ padding: '0 6px' }}
                                  >
                                    <option value="">Category</option>
                                    {v.pl.cats.map((o, i) => (
                                      <React.Fragment key={i}>
                                        <option value={o.o}>{o.o}</option>
                                      </React.Fragment>
                                    ))}
                                  </select>
                                  <select className="f" aria-label="Type" value={r.type} onChange={r.setType} style={{ padding: '0 6px' }}>
                                    <option value="STANDARD">Standard</option>
                                    <option value="POOL">Pool</option>
                                  </select>
                                </div>
                              ) : null}
                              {r.isNew ? (
                                <div style={{ fontSize: '12.5px', color: '#44515B' }}>
                                  {r.isPool
                                    ? 'Set aside only. Accounting splits it later.'
                                    : 'Accounting sets the G/L account and cost type.'}
                                </div>
                              ) : null}
                            </td>
                            <td className="n">{r.prev}</td>
                            <td className="n">{r.used}</td>
                            <td className="n">
                              <input
                                className="f"
                                aria-label="Requested amount"
                                inputMode="numeric"
                                value={r.amt}
                                onChange={r.setAmt}
                                style={{ textAlign: 'right', borderColor: r.bc }}
                              />
                              <div style={{ fontSize: '12.5px', fontWeight: '500', color: r.dc }}>{r.diff}</div>
                            </td>
                            <td>
                              <input className="f" aria-label="Reason" value={r.reason} onChange={r.setReason} />
                            </td>
                            <td>
                              <button className="l" onClick={r.rm} aria-label="Remove this budget from the plan">
                                Remove
                              </button>
                            </td>
                          </tr>
                        </React.Fragment>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Total</td>
                        <td>
                          <br />
                        </td>
                        <td className="n">{v.pl.tPrev}</td>
                        <td>
                          <br />
                        </td>
                        <td className="n">{v.pl.tReq}</td>
                        <td style={{ whiteSpace: 'nowrap', color: v.pl.tdc }}>{v.pl.tDiff}</td>
                        <td>
                          <br />
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
                  <button className="b p" onClick={v.pl.submit}>
                    Send to Accounting
                  </button>
                  {v.pl.canDel ? (
                    <button className="b d" onClick={v.pl.del}>
                      Delete draft
                    </button>
                  ) : null}
                  <span style={{ fontSize: '13px', color: '#44515B' }}>Changes are saved as you type.</span>
                  <span role="alert" style={{ color: '#A3231B' }}>
                    {v.pl.err}
                  </span>
                </div>
              </>
            ) : null}
            {v.pl.isReview ? (
              <>
                <div style={{ overflowX: 'auto' }}>
                  <table className="t" style={{ minWidth: '1040px' }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '8%' }}>
                          Approve
                        </th>
                        <th scope="col" style={{ width: '25%' }}>
                          Budget
                        </th>
                        <th scope="col" className="n" style={{ width: '11%' }}>
                          {v.pl.prev} amount
                        </th>
                        <th scope="col" className="n" style={{ width: '13%' }}>
                          Requested
                        </th>
                        <th scope="col" className="n" style={{ width: '14%' }}>
                          Approved amount
                        </th>
                        <th scope="col" style={{ width: '29%' }}>
                          G/L account and cost type
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {v.pl.lines.map((r, i) => (
                        <React.Fragment key={i}>
                          <tr style={{ opacity: r.op }}>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Approve ${r.name}`}
                                checked={r.ok}
                                onChange={r.setOk}
                                style={{ width: '20px', height: '20px' }}
                              />
                            </td>
                            <th scope="row">
                              <span style={{ fontWeight: '500' }}>{r.name}</span> {r.isNew ? <span className="c blue">New</span> : null}
                              <div style={{ fontSize: '13px', color: '#44515B' }}>{r.cc}</div>
                              <div style={{ fontSize: '13px' }}>{r.reason}</div>
                              <div style={{ color: '#1E4B7A', fontWeight: '500', fontSize: '12.5px' }}>{r.vn}</div>
                              <div style={{ color: '#744300', fontSize: '12.5px' }}>{r.cur}</div>
                            </th>
                            <td className="n">{r.prev}</td>
                            <td className="n" style={{ fontWeight: '600' }}>
                              {r.amtF}
                              <div style={{ fontSize: '12.5px', fontWeight: '500', color: r.dc }}>{r.diff}</div>
                            </td>
                            <td className="n">
                              <input
                                className="f"
                                aria-label={`Approved amount for ${r.name}`}
                                inputMode="numeric"
                                value={r.ap}
                                onChange={r.setAp}
                                disabled={r.offIn}
                                style={{ textAlign: 'right' }}
                              />
                            </td>
                            <td>
                              {r.isOld ? <div style={{ fontSize: '13px' }}>{r.gl}</div> : null}
                              {r.isNew ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  {r.isPool ? (
                                    <div style={{ fontSize: '13px' }}>No G/L account. Split it before anyone can spend.</div>
                                  ) : (
                                    <div style={{ display: 'flex', gap: '6px' }}>
                                      <select
                                        className="f"
                                        aria-label="G/L account source"
                                        value={r.src}
                                        onChange={r.setSrc}
                                        disabled={r.offIn}
                                        style={{ padding: '0 6px', maxWidth: '104px' }}
                                      >
                                        <option value="">Source</option>
                                        {v.srcs.map((o, i) => (
                                          <React.Fragment key={i}>
                                            <option value={o.v}>{o.v}</option>
                                          </React.Fragment>
                                        ))}
                                      </select>
                                      <select
                                        className="f"
                                        aria-label="G/L account code"
                                        value={r.glv}
                                        onChange={r.setGl}
                                        disabled={r.glOff}
                                        style={{ padding: '0 6px' }}
                                      >
                                        <option value="">G/L account</option>
                                        {r.gls.map((o, i) => (
                                          <React.Fragment key={i}>
                                            <option value={o.c}>{o.label}</option>
                                          </React.Fragment>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                  <select
                                    className="f"
                                    aria-label={`Cost type of ${r.name}`}
                                    value={r.cost}
                                    onChange={r.setCost}
                                    disabled={r.offIn}
                                    style={{ padding: '0 6px', maxWidth: '140px' }}
                                  >
                                    <option value="">Cost type</option>
                                    {v.pl.costs.map((o) => (
                                      <option key={o.o} value={o.o}>
                                        {o.o}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : null}
                              <div role="alert" style={{ color: '#A3231B', fontSize: '12.5px' }}>
                                {r.err}
                              </div>
                            </td>
                          </tr>
                        </React.Fragment>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Total</td>
                        <td>
                          <br />
                        </td>
                        <td className="n">{v.pl.tPrev}</td>
                        <td className="n">{v.pl.tReq}</td>
                        <td className="n">{v.pl.tAp}</td>
                        <td>
                          <br />
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <section
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #D5DCE0',
                    borderRadius: '8px',
                    padding: '20px 24px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ fontWeight: '600' }}>{v.pl.sum}</div>
                  <div>
                    <label htmlFor="pln">Comment to the manager</label>
                    <textarea
                      id="pln"
                      className="f"
                      value={v.pl.note}
                      onChange={v.pl.setNote}
                      placeholder="Required when returning the plan or rejecting an item"
                    ></textarea>
                  </div>
                  {v.pl.confirm ? (
                    <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>
                      New budgets get an ID in {v.pl.co}, and {v.pl.dept} becomes their owner. Amounts can be used as soon as you confirm.
                    </div>
                  ) : null}
                  <div role="alert" style={{ color: '#A3231B' }}>
                    {v.pl.err}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button className="b p" onClick={v.pl.approve} disabled={v.pl.noOk}>
                      {v.pl.cta}
                    </button>
                    {v.pl.confirm ? (
                      <button className="b" onClick={v.pl.cancel}>
                        Keep reviewing
                      </button>
                    ) : null}
                    <button className="b d" onClick={v.pl.ret}>
                      Return for changes
                    </button>
                  </div>
                </section>
              </>
            ) : null}
            {v.pl.isView ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '860px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '27%' }}>
                        Budget
                      </th>
                      <th scope="col" style={{ width: '18%' }}>
                        Category / cost type
                      </th>
                      <th scope="col" className="n" style={{ width: '13%' }}>
                        Requested
                      </th>
                      <th scope="col" className="n" style={{ width: '13%' }}>
                        Approved
                      </th>
                      <th scope="col" style={{ width: '12%' }}>
                        Result
                      </th>
                      <th scope="col" style={{ width: '17%' }}>
                        Reason
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.pl.lines.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr>
                          <th scope="row">
                            {r.canOpen ? (
                              <button className="l" onClick={r.open} style={{ padding: '0' }}>
                                {r.name}
                              </button>
                            ) : null}
                            {r.plain ? <>{r.name}</> : null}
                          </th>
                          <td>{r.cc}</td>
                          <td className="n">{r.amtF}</td>
                          <td className="n" style={{ fontWeight: '600' }}>
                            {r.apF}
                          </td>
                          <td>{r.res ? <span className={`c ${r.rcls}`}>{r.res}</span> : null}</td>
                          <td>{r.reason}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        ) : null}
        {v.ad.isList ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: '12px' }}>
              <div style={{ flex: '1 1 380px' }}>
                <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Adjust budget</h1>
                <div style={{ color: '#44515B' }}>{v.ad.intro}</div>
              </div>
              {v.ad.isMgr ? (
                <div style={{ display: 'flex', alignItems: 'end', gap: '8px' }}>
                  {v.ad.manyCo ? (
                    <div>
                      <label htmlFor="adc" style={{ fontSize: '13px' }}>
                        Company
                      </label>
                      <select id="adc" className="f" value={v.ad.nCo} onChange={v.ad.setNCo}>
                        {v.ad.cos.map((o, i) => (
                          <React.Fragment key={i}>
                            <option value={o.v}>{o.v}</option>
                          </React.Fragment>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <div>
                    <label htmlFor="ady" style={{ fontSize: '13px' }}>
                      Year
                    </label>
                    <select id="ady" className="f" value={v.ad.nY} onChange={v.ad.setNY}>
                      {v.openYrs.map((o, i) => (
                        <React.Fragment key={i}>
                          <option value={o.y}>{o.y}</option>
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                  <button className="b p" onClick={v.ad.create}>
                    New adjustment
                  </button>
                </div>
              ) : null}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '940px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '11%' }}>
                      Request
                    </th>
                    <th scope="col" style={{ width: '7%' }}>
                      Year
                    </th>
                    <th scope="col" style={{ width: '20%' }}>
                      Requested by
                    </th>
                    <th scope="col" style={{ width: '24%' }}>
                      Reason
                    </th>
                    <th scope="col" className="n" style={{ width: '13%' }}>
                      Net change
                    </th>
                    <th scope="col" style={{ width: '12%' }}>
                      Status
                    </th>
                    <th scope="col" style={{ width: '13%' }}>
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.ad.rows.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <th scope="row" className="m">
                          {r.id} <span style={{ fontWeight: '600' }}>{r.ver}</span>
                          <ProjectBadge p={r.project} />
                        </th>
                        <td>{r.y}</td>
                        <td>
                          {r.by}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>
                            {r.dept} · {r.at}
                          </div>
                        </td>
                        <td>
                          {r.reason}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.n}</div>
                        </td>
                        <td className="n" style={{ fontWeight: '600', color: r.dc }}>
                          {r.net}
                        </td>
                        <td>
                          <span className={`c ${r.cls}`}>{r.st}</span>
                        </td>
                        <td>
                          <button className="l" onClick={r.open} aria-label={`${r.act} ${r.id}`}>
                            {r.act}
                          </button>
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {v.ad.empty ? (
              <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>
                No adjustment requests yet.
              </div>
            ) : null}
          </>
        ) : null}
        {v.ad.isOpen ? (
          <>
            <div>
              <button className="l" onClick={v.ad.back}>
                Back to adjustments
              </button>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' }}>
                <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>
                  Adjust {v.ad.dept} budgets {v.ad.y}
                </h1>
                <span className={`c ${v.ad.cls}`}>{v.ad.st}</span>
                <span style={{ fontSize: '16px', fontWeight: '600', color: '#44515B' }}>{v.ad.ver}</span>
              </div>
              <div style={{ color: '#44515B' }}>
                <span className="m">{v.ad.id}</span> · {v.ad.co} · {v.ad.by} · {v.ad.sent}
              </div>
              <ProjectBadge p={v.ad.project} />
            </div>
            {v.ad.decided ? (
              <div style={{ background: v.ad.noteBg, borderRadius: '6px', padding: '10px 14px' }}>
                <span style={{ fontWeight: '600' }}>{v.ad.decided}</span>
                <div>{v.ad.noteOut}</div>
              </div>
            ) : null}
            {v.ad.isEdit ? (
              <>
                <div>
                  <label htmlFor="adr" style={{ fontWeight: '500' }}>
                    Reason for the adjustment
                  </label>
                  <input
                    id="adr"
                    className="f"
                    value={v.ad.reason}
                    onChange={v.ad.setReason}
                    placeholder="e.g. Mid-year review: move unused budget to events"
                  />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px 16px' }}>
                  <span style={{ color: '#44515B' }}>
                    Type a new amount for each budget you want to change. Budgets you leave alone are not sent.
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label htmlFor="adp">{v.ad.selText} by %</label>
                    <input id="adp" className="f" value={v.ad.pct} onChange={v.ad.setPct} style={{ width: '72px', textAlign: 'right' }} />
                    <button className="b" onClick={v.ad.pctGo} disabled={v.ad.pctOff}>
                      Apply
                    </button>
                  </div>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table className="t" style={{ minWidth: '1040px' }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '5%' }}>
                          <input
                            type="checkbox"
                            aria-label="Select all budgets"
                            checked={v.ad.all}
                            onChange={v.ad.setAll}
                            style={{ width: '18px', height: '18px' }}
                          />
                        </th>
                        <th scope="col" style={{ width: '20%' }}>
                          Budget
                        </th>
                        <th scope="col" className="n" style={{ width: '11%' }}>
                          Current
                        </th>
                        <th scope="col" className="n" style={{ width: '13%' }}>
                          Used + reserved
                        </th>
                        <th scope="col" className="n" style={{ width: '13%' }}>
                          New amount
                        </th>
                        <th scope="col" className="n" style={{ width: '14%' }}>
                          Change
                        </th>
                        <th scope="col" style={{ width: '24%' }}>
                          Note (optional)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {v.ad.lines.map((r, i) => (
                        <React.Fragment key={i}>
                          <tr>
                            <td style={{ background: r.bg }}>
                              <input
                                type="checkbox"
                                aria-label={`Select ${r.name}`}
                                checked={r.sel}
                                onChange={r.setSel}
                                disabled={r.busy}
                                style={{ width: '18px', height: '18px' }}
                              />
                            </td>
                            <th scope="row" style={{ background: r.bg }}>
                              {r.name}
                            </th>
                            <td className="n" style={{ background: r.bg }}>
                              {r.cur}
                            </td>
                            <td className="n" style={{ background: r.bg }}>
                              {r.used}
                              <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.pct}</div>
                            </td>
                            <td className="n" style={{ background: r.bg }}>
                              <input
                                className="f"
                                aria-label={`New amount for ${r.name}`}
                                inputMode="numeric"
                                value={r.amt}
                                onChange={r.setAmt}
                                disabled={r.busy}
                                style={{ textAlign: 'right', borderColor: r.bc }}
                              />
                            </td>
                            <td className="n" style={{ background: r.bg, fontWeight: '600', color: r.dc }}>
                              {r.diff}
                              <div style={{ color: '#A3231B', fontWeight: '400', fontSize: '12.5px', whiteSpace: 'normal' }}>{r.err}</div>
                              <div style={{ color: '#744300', fontWeight: '400', fontSize: '12.5px' }}>{r.busy}</div>
                            </td>
                            <td style={{ background: r.bg }}>
                              <input
                                className="f"
                                aria-label={`Note for ${r.name}`}
                                value={r.note}
                                onChange={r.setNote}
                                disabled={r.noNote}
                              />
                            </td>
                          </tr>
                        </React.Fragment>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>
                          <br />
                        </td>
                        <td>Total</td>
                        <td className="n">{v.ad.tCur}</td>
                        <td className="n">{v.ad.tUsed}</td>
                        <td className="n">{v.ad.tNew}</td>
                        <td className="n" style={{ color: v.ad.netC }}>
                          {v.ad.net}
                        </td>
                        <td>
                          <br />
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            ) : null}
            {v.ad.isRead ? (
              <div style={{ background: '#FFFFFF', border: '1px solid #D5DCE0', borderRadius: '8px', padding: '12px 20px' }}>
                <div style={{ fontSize: '13px', color: '#44515B' }}>Reason</div>
                <div>{v.ad.reason}</div>
              </div>
            ) : null}
            {v.ad.isReview ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '1000px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '8%' }}>
                        Approve
                      </th>
                      <th scope="col" style={{ width: '25%' }}>
                        Budget
                      </th>
                      <th scope="col" className="n" style={{ width: '12%' }}>
                        Current
                      </th>
                      <th scope="col" className="n" style={{ width: '13%' }}>
                        Used + reserved
                      </th>
                      <th scope="col" className="n" style={{ width: '14%' }}>
                        Requested change
                      </th>
                      <th scope="col" className="n" style={{ width: '14%' }}>
                        New amount
                      </th>
                      <th scope="col" className="n" style={{ width: '14%' }}>
                        Available after
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.ad.lines.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr style={{ opacity: r.op }}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Approve ${r.name}`}
                              checked={r.ok}
                              onChange={r.setOk}
                              style={{ width: '20px', height: '20px' }}
                            />
                          </td>
                          <th scope="row">
                            <span style={{ fontWeight: '500' }}>{r.name}</span>
                            <div style={{ fontSize: '13px' }}>{r.note}</div>
                            <div style={{ color: '#1E4B7A', fontWeight: '500', fontSize: '12.5px' }}>{r.vn}</div>
                            <div style={{ color: '#744300', fontSize: '12.5px' }}>{r.moved}</div>
                          </th>
                          <td className="n">{r.cur}</td>
                          <td className="n">{r.used}</td>
                          <td className="n" style={{ fontWeight: '600', color: r.rc }}>
                            {r.req}
                          </td>
                          <td className="n">
                            <input
                              className="f"
                              aria-label={`Approved new amount for ${r.name}`}
                              inputMode="numeric"
                              value={r.ap}
                              onChange={r.setAp}
                              disabled={r.offIn}
                              style={{ textAlign: 'right', borderColor: r.bc }}
                            />
                            <div style={{ color: '#A3231B', fontSize: '12.5px', whiteSpace: 'normal' }}>{r.err}</div>
                          </td>
                          <td className="n">{r.after}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {v.ad.isView ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="t" style={{ minWidth: '860px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '26%' }}>
                        Budget
                      </th>
                      <th scope="col" className="n" style={{ width: '14%' }}>
                        Before
                      </th>
                      <th scope="col" className="n" style={{ width: '16%' }}>
                        Requested change
                      </th>
                      <th scope="col" className="n" style={{ width: '16%' }}>
                        Applied change
                      </th>
                      <th scope="col" style={{ width: '12%' }}>
                        Result
                      </th>
                      <th scope="col" style={{ width: '16%' }}>
                        Note
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.ad.lines.map((r, i) => (
                      <React.Fragment key={i}>
                        <tr>
                          <th scope="row">
                            <button className="l" onClick={r.open} style={{ padding: '0' }}>
                              {r.name}
                            </button>
                          </th>
                          <td className="n">{r.before}</td>
                          <td className="n" style={{ color: r.rc }}>
                            {r.req}
                          </td>
                          <td className="n" style={{ fontWeight: '600', color: r.apc }}>
                            {r.applied}
                          </td>
                          <td>{r.res ? <span className={`c ${r.rcls}`}>{r.res}</span> : null}</td>
                          <td>{r.note}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <section
              aria-label="Summary"
              style={{
                background: '#FFFFFF',
                border: '1px solid #D5DCE0',
                borderRadius: '8px',
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 40px', fontVariantNumeric: 'tabular-nums' }}>
                <div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>Budgets changed</div>
                  <div style={{ fontSize: '18px', fontWeight: '600' }}>{v.ad.count}</div>
                </div>
                <div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>Increase</div>
                  <div style={{ fontSize: '18px', fontWeight: '600', color: '#117A45' }}>{v.ad.up}</div>
                </div>
                <div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>Decrease</div>
                  <div style={{ fontSize: '18px', fontWeight: '600', color: '#A3231B' }}>{v.ad.down}</div>
                </div>
                <div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>Net change</div>
                  <div style={{ fontSize: '18px', fontWeight: '600', color: v.ad.netC }}>{v.ad.net}</div>
                  <div style={{ fontSize: '13px', color: '#44515B' }}>{v.ad.netNote}</div>
                </div>
              </div>
              {v.ad.isReview ? (
                <div>
                  <label htmlFor="adn">Comment to the manager</label>
                  <textarea
                    id="adn"
                    className="f"
                    value={v.ad.note}
                    onChange={v.ad.setNote}
                    placeholder="Required when returning the request or rejecting a budget"
                  ></textarea>
                </div>
              ) : null}
              {v.ad.confirm ? (
                <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>
                  The new amounts take effect as soon as you confirm. Each change is written to the budget ledger as ADJUST.
                </div>
              ) : null}
              {v.ad.err ? (
                <div role="alert" style={{ color: '#A3231B' }}>
                  {v.ad.err}
                </div>
              ) : null}
              {v.ad.isEdit ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
                  <button className="b p" onClick={v.ad.submit}>
                    Send to Accounting
                  </button>
                  {v.ad.canDel ? (
                    <button className="b d" onClick={v.ad.del}>
                      Delete draft
                    </button>
                  ) : null}
                  <span style={{ fontSize: '13px', color: '#44515B' }}>Changes are saved as you type.</span>
                </div>
              ) : null}
              {v.ad.isReview ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button className="b p" onClick={v.ad.approve} disabled={v.ad.noOk}>
                    {v.ad.cta}
                  </button>
                  {v.ad.confirm ? (
                    <button className="b" onClick={v.ad.cancel}>
                      Keep reviewing
                    </button>
                  ) : null}
                  <button className="b d" onClick={v.ad.ret}>
                    Return for changes
                  </button>
                </div>
              ) : null}
            </section>
          </>
        ) : null}
        {v.vc.on ? (
          <section
            aria-label="Versions"
            style={{
              background: '#FFFFFF',
              border: '1px solid #D5DCE0',
              borderRadius: '8px',
              padding: '20px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>Versions</h2>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ minWidth: '860px' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '9%' }}>
                      Version
                    </th>
                    <th scope="col" style={{ width: '21%' }}>
                      Sent
                    </th>
                    <th scope="col" style={{ width: '11%' }}>
                      Budgets
                    </th>
                    <th scope="col" className="n" style={{ width: '14%' }}>
                      {v.vc.totLabel}
                    </th>
                    <th scope="col" style={{ width: '45%' }}>
                      Decision
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.vc.rows.map((r, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <th scope="row" style={{ fontWeight: '600' }}>
                          {r.v}
                        </th>
                        <td>
                          {r.at}
                          <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.by}</div>
                        </td>
                        <td>{r.n}</td>
                        <td className="n" style={{ fontWeight: '600' }}>
                          {r.tot}
                        </td>
                        <td>
                          <span className={`c ${r.cls}`}>{r.st}</span> <span style={{ fontSize: '13px', color: '#44515B' }}>{r.out}</span>
                          <div>{r.note}</div>
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {v.vc.canCmp ? (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label htmlFor="vcl">Compare</label>
                    <select id="vcl" className="f" value={v.vc.l} onChange={v.vc.setL} style={{ width: '160px' }}>
                      {v.vc.lefts.map((o, i) => (
                        <React.Fragment key={i}>
                          <option value={o.v}>{o.t}</option>
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label htmlFor="vcr">With</label>
                    <select id="vcr" className="f" value={v.vc.r} onChange={v.vc.setR} style={{ width: '160px' }}>
                      {v.vc.rights.map((o, i) => (
                        <React.Fragment key={i}>
                          <option value={o.v}>{o.t}</option>
                        </React.Fragment>
                      ))}
                    </select>
                  </div>
                  <span style={{ paddingBottom: '9px', color: '#44515B' }}>{v.vc.sum}</span>
                  {v.vc.canRestore ? (
                    <button className="b" onClick={v.vc.restore} style={{ marginLeft: 'auto' }}>
                      {v.vc.restoreCta}
                    </button>
                  ) : null}
                  {v.vc.ask ? (
                    <button className="b" onClick={v.vc.askNo}>
                      Keep my draft
                    </button>
                  ) : null}
                </div>
                {v.vc.reason ? <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>{v.vc.reason}</div> : null}
                {v.vc.hasDiff ? (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="t" style={{ minWidth: '860px' }}>
                      <thead>
                        <tr>
                          <th scope="col" style={{ width: '26%' }}>
                            Budget
                          </th>
                          <th scope="col" style={{ width: '11%' }}>
                            Change
                          </th>
                          <th scope="col" className="n" style={{ width: '13%' }}>
                            {v.vc.lName}
                          </th>
                          <th scope="col" className="n" style={{ width: '13%' }}>
                            {v.vc.rName}
                          </th>
                          <th scope="col" className="n" style={{ width: '13%' }}>
                            Difference
                          </th>
                          <th scope="col" style={{ width: '24%' }}>
                            Other edits
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {v.vc.diff.map((r, i) => (
                          <React.Fragment key={i}>
                            <tr>
                              <th scope="row">{r.name}</th>
                              <td>
                                <span className={`c ${r.cls}`}>{r.tag}</span>
                              </td>
                              <td className="n">{r.a}</td>
                              <td className="n">{r.b}</td>
                              <td className="n" style={{ fontWeight: '600', color: r.dc }}>
                                {r.d}
                              </td>
                              <td style={{ fontSize: '13px' }}>{r.what}</td>
                            </tr>
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}
      </main>
      {v.dr.show ? (
        <>
          <div style={{ position: 'absolute', inset: '0', background: 'rgba(20, 34, 46, 0.45)' }}></div>
          <aside
            role="dialog"
            aria-label="Request details"
            style={{
              position: 'absolute',
              top: '0',
              right: '0',
              bottom: '0',
              width: 'min(500px, 100%)',
              overflowY: 'auto',
              background: '#FFFFFF',
              padding: '24px 28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <span className={`c ${v.dr.cls}`}>{v.dr.kind}</span>
                <h2 style={{ margin: '6px 0 0', fontSize: '21px', fontWeight: '600' }}>{v.dr.title}</h2>
                <div style={{ fontSize: '13px', color: '#44515B' }}>{v.dr.sub}</div>
              </div>
              <button className="b" onClick={v.dr.close}>
                Close
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr auto',
                gap: '8px 16px',
                fontVariantNumeric: 'tabular-nums',
                borderTop: '1px solid #D5DCE0',
                borderBottom: '1px solid #D5DCE0',
                padding: '14px 0',
              }}
            >
              {v.dr.lines.map((l, i) => (
                <React.Fragment key={i}>
                  <>
                    <span style={{ fontWeight: l.w }}>{l.k}</span>
                    <span style={{ textAlign: 'right', fontWeight: l.w, color: l.c }}>{l.v}</span>
                  </>
                </React.Fragment>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: '6px 12px', fontSize: '14px' }}>
              <span style={{ color: '#44515B' }}>Requester</span>
              <span>{v.dr.by}</span>
              <span style={{ color: '#44515B' }}>Reference</span>
              <span>{v.dr.ref}</span>
              {v.dr.project ? (
                <>
                  <span style={{ color: '#44515B' }}>Project</span>
                  <ProjectBadge p={v.dr.project} />
                </>
              ) : null}
              {v.dr.memo ? (
                <>
                  <span style={{ color: '#44515B' }}>Note</span>
                  <span>{v.dr.memo}</span>
                </>
              ) : null}
              <span style={{ color: '#44515B' }}>Sent to</span>
              <span>Approver role (amount matrix is mocked)</span>
            </div>
            {v.dr.info ? <div style={{ background: '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>{v.dr.info}</div> : null}
            <div>
              <label htmlFor="dn" style={{ fontWeight: '500' }}>
                Comment
              </label>
              <textarea id="dn" className="f" value={v.dr.note} onChange={v.dr.setNote} placeholder="Required when rejecting"></textarea>
              <div role="alert" style={{ color: '#A3231B', fontSize: '13.5px' }}>
                {v.dr.err}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button className="b p" onClick={v.dr.ok} disabled={v.dr.off}>
                {v.dr.cta}
              </button>
              {v.dr.canAsk ? (
                <button className="b" onClick={v.dr.ask}>
                  Ask for a transfer first
                </button>
              ) : null}
              <button className="b d" onClick={v.dr.no}>
                {v.dr.rejectCta}
              </button>
            </div>
          </aside>
        </>
      ) : null}
    </div>
  );
}
