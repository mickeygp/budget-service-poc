import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CARD, FRAME, layout, linePath } from './chart.js';

const PAD = 40;
const clamp = (n, a, b) => Math.min(Math.max(n, a), b);
const soft = { fontSize: '12px', color: '#5A6771' };
const cut = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

// The badge of a card: letters, background, text.
const badge = (n, root) => {
  const k = n.kind || '';
  if (root) return ['B', '#1E4B7A', '#FFFFFF'];
  if (k === 'Project') return ['PJ', '#EAE4F7', '#4B2E83'];
  if (k === 'Order') return ['PO', '#E2ECF6', '#1E4B7A'];
  if (k === 'Receipt') return ['GR', '#DFF1E7', '#0E5A34'];
  if (k === 'Invoice') return ['IN', '#FCEACB', '#5E3600'];
  if (k === 'Request' || k === 'Purchase Request') return ['PR', '#DDF0EE', '#0F5650'];
  if (k.includes(', to ') || k.includes(', from ')) return ['B', '#E4E8EB', '#2F3B45'];
  if (n.delta) return ['฿', '#E4E8EB', '#2F3B45'];
  return ['RQ', '#DDF0EE', '#0F5650'];
};

function Card({ c, moved, toggle }) {
  const { node: n, root } = c;
  const at = { position: 'absolute', left: c.x, top: c.y, width: CARD.w, height: c.h };
  if (n.empty)
    return (
      <div
        style={{
          ...at,
          display: 'grid',
          placeItems: 'center',
          border: '1.5px dashed #94A1AB',
          borderRadius: '14px',
          ...soft,
          fontSize: '13px',
        }}
      >
        {n.title}
      </div>
    );
  const [letters, bg, fg] = badge(n, root);
  const face = {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    width: '100%',
    height: '100%',
    padding: '12px',
    border: root ? '2px solid #1E4B7A' : '1px solid #D5DCE0',
    borderRadius: '14px',
    background: '#FFFFFF',
    boxShadow: '0 1px 3px rgba(21, 34, 45, .1)',
    textAlign: 'left',
    color: '#15222D',
  };
  const body = (
    <>
      <span style={{ display: 'flex', gap: '10px', width: '100%' }}>
        <span
          aria-hidden="true"
          style={{
            flex: 'none',
            display: 'grid',
            placeItems: 'center',
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            background: bg,
            color: fg,
            fontSize: '12px',
            fontWeight: '600',
          }}
        >
          {letters}
        </span>
        <span style={{ minWidth: 0, flex: 1, lineHeight: 1.35 }}>
          <span title={n.title} style={{ ...cut, fontSize: '14px', fontWeight: '600', color: n.open ? '#1E4B7A' : undefined }}>
            {n.title}
          </span>
          {n.sub ? (
            <span title={n.sub} style={{ ...cut, fontSize: '12.5px' }}>
              {n.sub}
            </span>
          ) : null}
          <span title={n.note || n.kind} style={{ ...cut, ...soft }}>
            {n.kind}
            {n.note ? '. ' + n.note : ''}
          </span>
        </span>
      </span>
      {n.facts?.map(([k, x]) => (
        <span key={k} style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginTop: '-3px', fontSize: '13px' }}>
          <span style={{ color: '#5A6771' }}>{k}</span>
          <span style={{ fontWeight: '600' }}>{x}</span>
        </span>
      ))}
      {n.delta ? <span style={{ fontWeight: '600', color: n.dc }}>{n.delta}</span> : null}
      {n.extra || n.shared ? (
        <span style={{ display: 'flex', gap: '4px', whiteSpace: 'nowrap' }}>
          {n.extra ? <span className={`c ${n.cls}`}>{n.extra}</span> : null}
          {n.shared ? <span className="c amber">{n.shared}</span> : null}
        </span>
      ) : null}
    </>
  );
  const Fold = ({ id, shut, top, what }) => (
    <button
      aria-expanded={!shut}
      aria-label={`${shut ? 'Show' : 'Hide'} ${what} ${n.title}`}
      onClick={() => moved() || toggle(id)}
      style={{
        position: 'absolute',
        left: '50%',
        [top ? 'top' : 'bottom']: '-13px',
        transform: 'translateX(-50%)',
        width: '26px',
        height: '26px',
        padding: 0,
        border: '1px solid #C3CCD2',
        borderRadius: '50%',
        background: '#FFFFFF',
        color: '#15222D',
        lineHeight: 1,
      }}
    >
      <svg
        aria-hidden="true"
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        style={{ display: 'block', margin: 'auto' }}
      >
        <path d={shut ? (top ? 'M2 8l4-4 4 4' : 'M2 4l4 4 4-4') : 'M2 6h8'} />
      </svg>
    </button>
  );
  return (
    <div style={at} data-card={c.id}>
      {n.open ? (
        <button style={face} onClick={() => moved() || n.open()}>
          {body}
        </button>
      ) : (
        <div style={face}>{body}</div>
      )}
      {c.up ? <Fold id={c.id + '^'} shut={c.upShut} top what="where the money comes from for" /> : null}
      {c.kids ? <Fold id={c.id} shut={c.shut} what="what follows" /> : null}
    </div>
  );
}

// The tinted area of a purchase request, behind the lines and the cards.
const frameBox = (f) => ({
  position: 'absolute',
  left: f.x,
  top: f.y,
  width: f.w,
  height: f.h,
  border: '1px solid #9CC9C4',
  borderRadius: '18px',
  background: '#EDF7F5',
});

function FrameName({ f, moved }) {
  const id = { flex: 'none', fontSize: '14px', fontWeight: '600', color: f.open ? '#1E4B7A' : '#15222D' };
  return (
    <div
      data-frame={f.id}
      style={{
        position: 'absolute',
        left: f.x,
        top: f.y,
        width: f.w,
        height: FRAME.top,
        padding: '0 16px',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        color: '#44515B',
        fontSize: '12.5px',
      }}
    >
      {f.open ? (
        <button
          aria-label={`Open ${f.name}`}
          onClick={() => moved() || f.open()}
          style={{ ...id, padding: 0, border: 0, background: 'none' }}
        >
          {f.name}
        </button>
      ) : (
        <span style={id}>{f.name}</span>
      )}
      <span title={f.title} style={{ ...cut, flex: 1, minWidth: 0 }}>
        {f.title}
      </span>
      <span style={{ flex: 'none' }}>{f.text}</span>
    </div>
  );
}

// A canvas to drag and zoom. roots: see chart.js.
export function Chart({ roots, height = 600 }) {
  const box = useRef(null),
    drag = useRef(null),
    dragged = useRef(false);
  const [folds, setFolds] = useState({}),
    [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const place = (f) => layout(roots, (id, start) => f[id] ?? start),
    now = place(folds);

  // Shows the whole chart. On opening it stays readable instead, with the budget in the middle.
  const fit = (min) => {
    const { clientWidth: w, clientHeight: h } = box.current;
    const whole = Math.min((w - PAD * 2) / now.w, (h - PAD * 2) / now.h, 1),
      k = Math.max(whole, min),
      first = now.cards.find((c) => c.root),
      mid = k > whole && roots.length === 1 ? first.x + CARD.w / 2 : now.x + now.w / 2;
    setView({
      k,
      x: k > whole && roots.length > 1 ? PAD - now.x * k : w / 2 - mid * k,
      y: now.h * k > h - PAD * 2 ? PAD - now.y * k : h / 2 - (now.y + now.h / 2) * k,
    });
  };
  useLayoutEffect(() => fit(0.65), []);

  const zoom = (by, px, py) =>
    setView((v) => {
      const k = clamp(v.k * by, 0.2, 2),
        x = px ?? box.current.clientWidth / 2,
        y = py ?? box.current.clientHeight / 2;
      return { k, x: x - ((x - v.x) / v.k) * k, y: y - ((y - v.y) / v.k) * k };
    });
  // A plain wheel still scrolls the page. Pinch, Ctrl or Cmd with the wheel zooms.
  useEffect(() => {
    const el = box.current;
    const wheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-clamp(e.deltaY, -50, 50) * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  // The card that was pressed stays where it is.
  const toggle = (id) => {
    const own = id.replace(/\^$/, ''),
      start = now.cards.find((c) => c.id === own),
      f = { ...folds, [id]: !(id === own ? start.shut : start.upShut) },
      end = place(f).cards.find((c) => c.id === own);
    setFolds(f);
    setView((v) => ({ ...v, x: v.x + (start.x - end.x) * v.k, y: v.y + (start.y - end.y) * v.k }));
  };

  const down = (e) => {
    dragged.current = false;
    if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, view };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!dragged.current && Math.hypot(dx, dy) < 5) return;
    if (!dragged.current) e.currentTarget.setPointerCapture(e.pointerId);
    dragged.current = true;
    setView({ ...d.view, x: d.view.x + dx, y: d.view.y + dy });
  };
  const up = () => {
    drag.current = null;
    // After the click that ends a drag, so that a key press later still opens a card.
    setTimeout(() => (dragged.current = false));
  };
  // Tab can reach a card outside the canvas: bring it in.
  const focus = (e) => {
    if (drag.current) return;
    const a = e.target.getBoundingClientRect(),
      b = box.current.getBoundingClientRect();
    const into = (lo, hi, from, to) => (lo < from ? from - lo + 16 : hi > to ? to - hi - 16 : 0);
    const dx = into(a.left, a.right, b.left, b.right),
      dy = into(a.top, a.bottom, b.top, b.bottom);
    if (dx || dy) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };

  const tool = {
    height: '36px',
    minWidth: '36px',
    padding: '0 10px',
    border: '1px solid #A9B4BC',
    borderRadius: '6px',
    background: '#FFFFFF',
  };
  return (
    <div style={{ position: 'relative' }}>
      <div
        ref={box}
        data-chart=""
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onFocus={focus}
        style={{
          position: 'relative',
          height,
          overflow: 'clip',
          border: '1px solid #D5DCE0',
          borderRadius: '8px',
          backgroundColor: '#E3E8EB',
          backgroundImage: 'radial-gradient(#B9C4CB 1px, transparent 1px)',
          backgroundSize: `${20 * view.k}px ${20 * view.k}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
          cursor: 'grab',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            transformOrigin: '0 0',
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
          }}
        >
          {now.frames.map((f) => (
            <div key={f.id} style={frameBox(f)} />
          ))}
          <svg aria-hidden="true" width="1" height="1" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
            {now.lines.map((l) => (
              <path key={l.id} d={linePath(l)} fill="none" stroke="#94A1AB" strokeWidth="1.5" />
            ))}
          </svg>
          {now.frames.map((f) => (
            <FrameName key={f.id} f={f} moved={() => dragged.current} />
          ))}
          {now.cards.map((c) => (
            <Card key={c.id} c={c} moved={() => dragged.current} toggle={toggle} />
          ))}
        </div>
      </div>
      <div
        role="group"
        aria-label="Zoom"
        style={{ position: 'absolute', right: '12px', bottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
      >
        <button style={tool} aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>
          −
        </button>
        <span style={{ minWidth: '44px', textAlign: 'center', fontSize: '13px' }}>{Math.round(view.k * 100)}%</span>
        <button style={tool} aria-label="Zoom in" onClick={() => zoom(1.25)}>
          +
        </button>
        <button style={tool} onClick={() => fit(0.2)}>
          Fit
        </button>
      </div>
    </div>
  );
}
