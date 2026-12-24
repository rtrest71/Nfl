import { useState } from 'react';
import { useArchive } from './store.jsx';
import { Dialog, RelativeForm } from './forms.jsx';
import { GRADES, byId, lifespan, parentSlots, openSlots } from '../shared/model.js';

const SPAN = 220, CENTER = 74;
const relation = (gen, i) => gen === 1 ? (i ? 'Mother' : 'Father') : `${gen > 3 ? `${gen - 2}× ` : ''}${gen > 2 ? 'great-' : ''}${i % 2 ? 'grandmother' : 'grandfather'}`.replace(/^./, c => c.toUpperCase());
const xy = (r, deg) => { const t = (deg - 90) * Math.PI / 180; return [r * Math.cos(t), r * Math.sin(t)]; };
const arc = (r0, r1, a0, a1) => {
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${xy(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${xy(r1, a1)}L${xy(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${xy(r0, a0)}Z`;
};
const fit = (s, px, size) => { const n = Math.max(3, Math.floor(px / (size * 0.56))); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

export default function Tree({ go }) {
  const { archive, hidden } = useArchive();
  const [center, setCenter] = useState(null);
  const [depth, setDepth] = useState(3);
  const [focus, setFocus] = useState(null);
  const [adding, setAdding] = useState(null);
  const rootId = byId(archive.people, center)?.id || archive.rootPersonId;
  const root = byId(archive.people, rootId);
  if (!root) return <section className="welcome"><h1>Start with one person</h1><p>Add yourself, then work outward one generation at a time.</p>
    <button className="primary" onClick={() => setAdding({ childId: null, sex: '' })}>Add the first person</button>
    {adding && <Dialog title="First person" onClose={() => setAdding(null)}><RelativeForm {...adding} onDone={() => setAdding(null)} /></Dialog>}</section>;

  const cells = [];
  let level = [{ person: root }];
  let r0 = CENTER;
  for (let gen = 1; gen <= depth; gen++) {
    const h = gen <= 2 ? 72 : gen === 3 ? 84 : 132, step = SPAN / 2 ** gen;
    level = level.flatMap((n, i) => (n?.person ? parentSlots(archive, n.person.id) : [null, null]).map((s, k) => {
      const index = i * 2 + k;
      const cell = { gen, index, r0, r1: r0 + h, a0: -SPAN / 2 + index * step, a1: -SPAN / 2 + (index + 1) * step, child: n?.person, person: s?.person, link: s?.link, rivals: s?.rivals || 0 };
      cells.push(cell);
      return cell;
    }));
    r0 += h;
  }
  const R = r0 + 6, bottom = Math.max(CENTER, -xy(R, 110)[1] * -1) + 10;
  const activate = c => c.person ? go('person', c.person.id) : c.child && !hidden && setAdding({ childId: c.child.id, sex: c.index % 2 ? 'F' : 'M', title: `${c.index % 2 ? 'Mother' : 'Father'} of ${c.child.name}` });
  const hot = focus && cells.find(c => c.gen === focus[0] && c.index === focus[1]);
  const slots = openSlots(archive);

  return <section>
    <header className="row between"><div><h1>{root.name}</h1><p className="muted">Ancestors, nearest generation at the center. Select a name to open its profile{hidden ? '' : ', or an empty space to add someone'}.</p></div>
      <div className="row"><label>Center on <select value={rootId} onChange={e => setCenter(e.target.value)}>{archive.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Generations <select value={depth} onChange={e => setDepth(+e.target.value)}>{[2, 3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}</select></label></div></header>
    <ul className="legend" aria-label="Evidence grades">{Object.entries(GRADES).filter(([g]) => g !== 'Disproven').map(([g, x]) => <li key={g}><span className={`grade ${g}`}>{x.symbol} {g}</span></li>)}</ul>
    <div className="fan-wrap"><svg className="fan" viewBox={`${-R} ${-R} ${2 * R} ${R + bottom}`} role="group" aria-label={`Fan chart of the ancestors of ${root.name}`}>
      {cells.map(c => {
        const mid = (c.a0 + c.a1) / 2, rm = (c.r0 + c.r1) / 2, key = `${c.gen}-${c.index}`, h = c.r1 - c.r0;
        const label = c.person ? c.person.name : c.child ? (c.gen > 2 ? (c.index % 2 ? 'Mother' : 'Father') : relation(c.gen, c.index)) : '';
        const years = c.person && lifespan(archive, c.person.id);
        const curved = c.gen <= 3, length = curved ? rm * (c.a1 - c.a0) * Math.PI / 180 - 14 : h - 14, size = c.gen <= 2 ? 15 : c.gen === 3 ? 12.5 : c.gen === 4 ? 12 : c.gen === 5 ? 11 : 10;
        const words = label.split(' ');
        const mark = c.link ? `${GRADES[c.link.grade].symbol} ` : c.child ? '+ ' : '';
        // Keep given names together, unless that line would be cut off.
        const longest = k => Math.max(mark.length + words.slice(0, k).join(' ').length, words.slice(k).join(' ').length);
        const half = Math.ceil(words.length / 2);
        const cut = longest(half) <= Math.floor(length / (size * 0.56)) ? half : words.slice(1).reduce((best, _, i) => longest(i + 1) < longest(best) ? i + 1 : best, half);
        const lines = [...(c.person && words.length > (c.gen > 2 ? 1 : 2) && c.gen < 5 ? [words.slice(0, cut).join(' '), words.slice(cut).join(' ')] : [label]), ...(c.gen < 5 && years ? [years] : [])];
        const active = c.person || (c.child && !hidden);
        return <g key={key} className={`cell ${c.link?.grade || (c.child ? 'open' : 'void')}`} {...(active && { role: 'button', tabIndex: 0, 'aria-label': c.person ? `${relation(c.gen, c.index)}: ${label}, link ${c.link.grade}` : `Add the ${label.toLowerCase()}, through ${c.child.name}`,
          onClick: () => activate(c), onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(c); } }, onMouseEnter: () => setFocus([c.gen, c.index]), onFocus: () => setFocus([c.gen, c.index]) })}>
          <path d={arc(c.r0 + 1, c.r1 - 1, c.a0 + 60 / c.r1, c.a1 - 60 / c.r1)} />
          {lines.map((t, i) => {
            const off = (i - (lines.length - 1) / 2) * (size + 3.5);
            const text = fit(i ? t : mark + t, length, size);
            if (curved) { const r = rm - off - size * 0.35, id = `t${key}-${i}`; return <g key={i}><path id={id} d={`M${xy(r, c.a0)}A${r} ${r} 0 0 1 ${xy(r, c.a1)}`} className="guide" /><text fontSize={size}><textPath href={`#${id}`} startOffset="50%" textAnchor="middle">{text}</textPath></text></g>; }
            const left = mid < 0;
            return <text key={i} fontSize={size} textAnchor="middle" transform={`rotate(${left ? mid + 90 : mid - 90}) translate(${left ? -rm : rm} ${off + size * 0.35})`}>{text}</text>;
          })}
        </g>;
      })}
      <g className="cell center" role="button" tabIndex={0} aria-label={`Open ${root.name}`} onClick={() => go('person', rootId)} onKeyDown={e => e.key === 'Enter' && go('person', rootId)}>
        <circle r={CENTER - 3} />{(() => { const w = root.name.split(' '), k = Math.ceil(w.length / 2); const lines = [...(w.length > 1 ? [w.slice(0, k).join(' '), w.slice(k).join(' ')] : w), lifespan(archive, rootId)].filter(Boolean); return lines.map((t, i) => <text key={i} fontSize={13.5} textAnchor="middle" y={(i - (lines.length - 1) / 2) * 18 + 5}>{fit(t, 134, 11)}</text>); })()}</g>
    </svg></div>
    <p className="readout" aria-live="polite">{!hot ? 'Point at a space to see the evidence for that link.' : hot.person ? <><strong>{hot.person.name}</strong>, {relation(hot.gen, hot.index).toLowerCase()}. Link to {hot.child.name}: <span className={`grade ${hot.link.grade}`}>{GRADES[hot.link.grade].symbol} {hot.link.grade}</span> {hot.link.reason}{hot.rivals ? ` ${hot.rivals} other candidate(s) recorded.` : ''}</> : <>{relation(hot.gen, hot.index)}: not known yet. Select to add what your family remembers.</>}</p>
    {slots.length > 0 && <><h2>Best next steps</h2><ol className="plain">{slots.slice(0, 4).map((s, i) => <li key={i}><strong>{s.name}: {s.what}.</strong> {s.next}</li>)}</ol><button onClick={() => go('research')}>See all {slots.length} open slots</button></>}
    {adding && <Dialog title={adding.title || 'First person'} onClose={() => setAdding(null)}><RelativeForm childId={adding.childId} sex={adding.sex} onDone={() => setAdding(null)} /></Dialog>}
  </section>;
}
