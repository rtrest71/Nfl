import { useEffect, useRef, useState } from 'react';
import { useArchive } from './store.jsx';
import { GRADES, SOURCE_KINDS, FACT_TYPES, RESULTS, newId, byId } from '../shared/model.js';
import { LANGUAGES } from '../shared/glossary.js';

const opts = o => Object.entries(o).map(([value, label]) => ({ value, label }));
const same = a => a.map(v => ({ value: v, label: v }));
const evidence = [
  { k: 'grade', label: 'Grade', type: 'select', options: Object.entries(GRADES).map(([v, g]) => ({ value: v, label: `${g.symbol} ${v}: ${g.hint}` })), init: 'Unresolved' },
  { k: 'reason', label: 'Why this grade?', type: 'area', init: 'No original record viewed yet.' },
  { k: 'sourceIds', label: 'Sources', type: 'sources', init: [] },
];
export const SCHEMAS = {
  people: { noun: 'person', prefix: 'p', fields: [
    { k: 'name', label: 'Full name' },
    { k: 'altNames', label: 'Other names and spellings' },
    { k: 'sex', label: 'Sex recorded', type: 'select', options: [{ value: '', label: 'Not recorded' }, { value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }] },
    { k: 'living', label: 'Living, or not known to have died', type: 'check', init: true },
    { k: 'notes', label: 'Notes', type: 'area' },
    { k: 'sourceIds', label: 'Where does this person come from?', type: 'sources', init: [] }] },
  facts: { noun: 'event', prefix: 'f', fields: [
    { k: 'type', label: 'Event', type: 'select', options: same(FACT_TYPES), init: 'Birth' },
    { k: 'date', label: 'Date, as written in the source', hint: 'For example: 12 Mar 1890, abt 1890' },
    { k: 'placeId', label: 'Place', type: 'place' },
    { k: 'detail', label: 'Detail', hint: 'Occupation, ship, new name…' },
    { k: 'personIds', label: 'People in this event', type: 'people', init: [] }, ...evidence] },
  links: { noun: 'relationship', prefix: 'l', fields: [
    { k: 'type', label: 'Relationship', type: 'select', options: [{ value: 'parent', label: 'Parent → child' }, { value: 'partner', label: 'Partners' }], init: 'parent' },
    { k: 'from', label: 'Parent (or first partner)', type: 'person' },
    { k: 'to', label: 'Child (or second partner)', type: 'person' }, ...evidence] },
  sources: { noun: 'source', prefix: 's', fields: [
    { k: 'title', label: 'Title' },
    { k: 'kind', label: 'Kind', type: 'select', options: opts(SOURCE_KINDS), init: 'original' },
    { k: 'viewed', label: 'I (or Claude) viewed this record itself', type: 'check', init: false },
    { k: 'url', label: 'Link' },
    { k: 'reference', label: 'Archive reference', hint: 'Archive, book, year, page, entry number' },
    { k: 'documentId', label: 'Image in this archive', type: 'document' },
    { k: 'notes', label: 'Notes', type: 'area' }] },
  places: { noun: 'place', prefix: 'pl', fields: [
    { k: 'name', label: 'Place, with region and country' },
    { k: 'lat', label: 'Latitude', type: 'number', init: null }, { k: 'lon', label: 'Longitude', type: 'number', init: null },
    { k: 'coordinateSource', label: 'Where the coordinates came from' },
    { k: 'notes', label: 'Notes', type: 'area', hint: 'Former names, parish, changes of border' }] },
  documents: { noun: 'document', prefix: 'd', fields: [
    { k: 'title', label: 'Title' }, { k: 'date', label: 'Date on the document' },
    { k: 'lang', label: 'Language', type: 'select', options: [{ value: '', label: 'Not chosen' }, ...opts(LANGUAGES)] },
    { k: 'personIds', label: 'People mentioned', type: 'people', init: [] },
    { k: 'notes', label: 'Where it came from, and notes', type: 'area' }] },
  narratives: { noun: 'chapter or story', prefix: 'n', fields: [
    { k: 'kind', label: 'Kind', type: 'select', options: [{ value: 'chapter', label: 'Chapter' }, { value: 'story', label: 'Family story' }], init: 'chapter' },
    { k: 'title', label: 'Title' }, { k: 'body', label: 'Text', type: 'area', big: true },
    { k: 'personIds', label: 'People in it', type: 'people', init: [] }, { k: 'sourceIds', label: 'Sources', type: 'sources', init: [] }] },
  research: { noun: 'search', prefix: 'r', fields: [
    { k: 'date', label: 'Date searched', init: () => new Date().toLocaleDateString('en-CA') },
    { k: 'personId', label: 'About', type: 'person' }, { k: 'question', label: 'Question' },
    { k: 'site', label: 'Site or archive' }, { k: 'collection', label: 'Collection' }, { k: 'years', label: 'Years covered' },
    { k: 'pages', label: 'Pages or images checked' },
    { k: 'result', label: 'Result', type: 'select', options: same(RESULTS), init: 'Inconclusive' },
    { k: 'notes', label: 'What was seen, and what to check next', type: 'area' }] },
};

export function Dialog({ title, onClose, children, wide }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}>
    <header className="row between"><h2>{title}</h2><button className="quiet" onClick={onClose}>Close</button></header>{children}</dialog>;
}
export const Problems = ({ list }) => list?.length ? <ul className="problems" role="alert">{list.slice(0, 8).map((p, i) => <li key={i}>{p}</li>)}</ul> : null;

function Checks({ items, value, onChange, empty }) {
  const [q, setQ] = useState('');
  const shown = items.filter(i => value.includes(i.id) || i.label.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return <div className="checks">
    {items.length > 8 && <input aria-label="Filter list" placeholder="Filter" value={q} onChange={e => setQ(e.target.value)} />}
    {!items.length && <span className="muted">{empty}</span>}
    {shown.map(i => <label key={i.id} className="check"><input type="checkbox" checked={value.includes(i.id)}
      onChange={e => onChange(e.target.checked ? [...value, i.id] : value.filter(x => x !== i.id))} />{i.label}</label>)}
  </div>;
}
function Nested({ kind, label, onSaved }) {
  const [open, setOpen] = useState(false);
  return open ? <div className="nested"><EntityForm kind={kind} onDone={id => { setOpen(false); if (id) onSaved(id); }} /></div>
    : <button type="button" className="quiet" onClick={() => setOpen(true)}>+ {label}</button>;
}

/** One form for every kind of record. onDone(id) after saving, onDone() on cancel or delete. */
export function EntityForm({ kind, record, defaults, onDone }) {
  const { archive, mutate } = useArchive();
  const { fields, noun, prefix } = SCHEMAS[kind];
  const [v, setV] = useState(() => ({ ...Object.fromEntries(fields.map(f => [f.k, typeof f.init === 'function' ? f.init() : f.init ?? ''])), ...defaults, ...record }));
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const save = async () => {
    setBusy(true);
    const id = record?.id || newId(prefix);
    const p = await mutate(a => {
      const clean = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? x.trim() : x]));
      if (record) Object.assign(byId(a[kind], id), clean);
      else { a[kind].push({ ...clean, id }); if (kind === 'people' && !a.rootPersonId) a.rootPersonId = id; }
    });
    setBusy(false); setProblems(p); if (!p.length) onDone(id);
  };
  const remove = async () => {
    if (!sure) return setSure(true);
    const id = record.id;
    const p = await mutate(a => {
      a[kind] = a[kind].filter(x => x.id !== id);
      if (kind === 'people') {
        a.links = a.links.filter(l => l.from !== id && l.to !== id);
        a.facts = a.facts.map(f => ({ ...f, personIds: f.personIds.filter(x => x !== id) })).filter(f => f.personIds.length);
        for (const c of ['documents', 'narratives']) for (const x of a[c]) x.personIds = x.personIds.filter(y => y !== id);
        for (const r of a.research) if (r.personId === id) r.personId = '';
        if (a.rootPersonId === id) a.rootPersonId = null;
      }
    });
    setProblems(p); if (!p.length) onDone();
  };
  const people = archive.people.map(p => ({ id: p.id, label: p.name }));
  const pick = (f, list, none) => <select id={`${prefix}-${f.k}`} value={v[f.k]} onChange={e => set(f.k, e.target.value)}><option value="">{none}</option>{list.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>;
  const control = f => {
    const id = `${prefix}-${f.k}`;
    switch (f.type) {
      case 'area': return <textarea id={id} rows={f.big ? 14 : 3} value={v[f.k]} onChange={e => set(f.k, e.target.value)} />;
      case 'select': return <select id={id} value={v[f.k]} onChange={e => set(f.k, e.target.value)}>{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
      case 'number': return <input id={id} type="number" step="any" value={v[f.k] ?? ''} onChange={e => set(f.k, e.target.value === '' ? null : +e.target.value)} />;
      case 'person': return pick(f, people, 'Choose a person');
      case 'document': return pick(f, archive.documents.map(d => ({ id: d.id, label: d.title })), 'None');
      case 'place': return <>{pick(f, archive.places.map(p => ({ id: p.id, label: p.name })), 'Not known')}<Nested kind="places" label="New place" onSaved={x => set(f.k, x)} /></>;
      case 'people': return <Checks items={people} value={v[f.k]} onChange={x => set(f.k, x)} empty="No people yet." />;
      case 'sources': return <><Checks items={archive.sources.map(s => ({ id: s.id, label: `${s.title} (${SOURCE_KINDS[s.kind].toLowerCase()}${s.viewed ? ', viewed' : ', not viewed'})` }))} value={v[f.k]} onChange={x => set(f.k, x)} empty="No sources yet." />
        <Nested kind="sources" label="New source" onSaved={x => setV(o => ({ ...o, [f.k]: [...o[f.k], x] }))} /></>;
      default: return <input id={id} value={v[f.k]} onChange={e => set(f.k, e.target.value)} />;
    }
  };
  return <div className="form">
    {fields.map(f => f.type === 'check'
      ? <label key={f.k} className="check"><input type="checkbox" checked={v[f.k]} onChange={e => set(f.k, e.target.checked)} />{f.label}</label>
      : <div className="field" key={f.k}><label htmlFor={`${prefix}-${f.k}`}>{f.label}</label>{f.hint && <small className="muted">{f.hint}</small>}{control(f)}</div>)}
    <Problems list={problems} />
    <div className="row"><button className="primary" disabled={busy} onClick={save}>Save {noun}</button><button onClick={() => onDone()}>Cancel</button>
      {record && <button className="danger" onClick={remove}>{sure ? `Confirm: delete this ${noun}` : 'Delete'}</button>}</div>
  </div>;
}

/** Adds a relative from what someone in the family remembers. */
export function RelativeForm({ childId, sex, onDone }) {
  const { mutate } = useArchive();
  const [v, setV] = useState({ name: '', birth: '', place: '', living: false, story: '', teller: '' });
  const [problems, setProblems] = useState([]);
  const input = (k, label, hint) => <div className="field"><label htmlFor={`r-${sex}-${k}`}>{label}</label><input id={`r-${sex}-${k}`} placeholder={hint} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></div>;
  const save = async () => {
    if (!v.name.trim() || !v.teller.trim()) return setProblems(['Give the name, and who told you.']);
    const id = newId('p');
    const p = await mutate(a => {
      const title = `Told by ${v.teller.trim()}`;
      let s = a.sources.find(x => x.kind === 'family' && x.title === title);
      if (!s) a.sources.push(s = { id: newId('s'), title, kind: 'family', viewed: false, url: '', reference: '', documentId: '', notes: '' });
      const claim = { grade: 'Unresolved', reason: 'Family knowledge; no original record viewed yet.', sourceIds: [s.id] };
      a.people.push({ id, name: v.name.trim(), altNames: '', sex, living: v.living, notes: v.story.trim(), sourceIds: [s.id] });
      if (childId) a.links.push({ id: newId('l'), type: 'parent', from: id, to: childId, ...claim });
      else a.rootPersonId = id;
      let placeId = '';
      if (v.place.trim()) {
        let pl = a.places.find(x => x.name.toLowerCase() === v.place.trim().toLowerCase());
        if (!pl) a.places.push(pl = { id: newId('pl'), name: v.place.trim(), lat: null, lon: null, coordinateSource: '', notes: '' });
        placeId = pl.id;
      }
      if (v.birth.trim() || placeId) a.facts.push({ id: newId('f'), type: 'Birth', personIds: [id], date: v.birth.trim(), placeId, detail: '', ...claim });
    });
    setProblems(p); if (!p.length) onDone(id);
  };
  return <div className="form">
    {input('name', 'Full name')}{input('birth', 'Born (leave blank if unknown)', 'abt 1940')}{input('place', 'Birthplace', 'Town, region, country')}
    <label className="check"><input type="checkbox" checked={v.living} onChange={e => setV({ ...v, living: e.target.checked })} />Living</label>
    <div className="field"><label htmlFor={`r-${sex}-story`}>Anything else you were told</label><textarea id={`r-${sex}-story`} rows={3} value={v.story} onChange={e => setV({ ...v, story: e.target.value })} /></div>
    {input('teller', 'Who told you?')}
    <Problems list={problems} /><div className="row"><button className="primary" onClick={save}>Add to the tree</button><button onClick={() => onDone()}>Cancel</button></div>
  </div>;
}
