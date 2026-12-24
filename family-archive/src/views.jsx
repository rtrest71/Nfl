import { useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { zoom, zoomIdentity } from 'd3-zoom';
import { select } from 'd3-selection';
import world from 'world-atlas/countries-50m.json';
import { useArchive, api, post } from './store.jsx';
import { Dialog, EntityForm, Problems, SCHEMAS } from './forms.jsx';
import { GRADES, SOURCE_KINDS, FACT_TYPES, byId, newId, dateKey, describe, factsOf, lifespan, openSlots, placeName, relatives } from '../shared/model.js';
import { LANGUAGES, lookup } from '../shared/glossary.js';
import { decodeGedcom, importGedcom } from '../shared/gedcom.js';

export const Grade = ({ x }) => <span className={`grade ${x.grade}`} title={x.reason}>{GRADES[x.grade].symbol} {x.grade}</span>;
/** Button that opens an add or edit form. Not shown while living people are hidden. */
export function Edit({ kind, record, defaults, children, className = 'quiet' }) {
  const [open, setOpen] = useState(false);
  const { hidden } = useArchive();
  if (hidden) return null;
  return <><button className={className} onClick={() => setOpen(true)}>{children || 'Edit'}</button>
    {open && <Dialog title={`${record ? 'Edit' : 'Add'} ${SCHEMAS[kind].noun}`} onClose={() => setOpen(false)}><EntityForm kind={kind} record={record} defaults={defaults} onDone={() => setOpen(false)} /></Dialog>}</>;
}
const People = ({ ids, go }) => { const { archive } = useArchive(); return ids.map((id, i) => <span key={id}>{i ? ', ' : ''}<a href={`#/person/${id}`} onClick={e => { e.preventDefault(); go('person', id); }}>{byId(archive.people, id)?.name}</a></span>); };
function Sources({ ids, go }) {
  const { archive } = useArchive();
  return <span className="sources">{ids.map(id => byId(archive.sources, id)).filter(Boolean).map(s => <span key={s.id}>{s.title}{s.url && <> · <a href={s.url} target="_blank" rel="noreferrer noopener">open link</a></>}{byId(archive.documents, s.documentId) && <> · <a href={`#/documents/${s.documentId}`}>see image</a></>}{s.reference && ` · ${s.reference}`} · {SOURCE_KINDS[s.kind].toLowerCase()}{s.kind !== 'family' && (s.viewed ? ', viewed' : ', not viewed')}</span>)}</span>;
}
const Head = ({ title, text, children }) => <header className="row between"><div><h1>{title}</h1>{text && <p className="muted">{text}</p>}</div><div className="row">{children}</div></header>;
const Empty = ({ children }) => <p className="empty">{children}</p>;
const Event = ({ f, go, who }) => { const { archive } = useArchive(); return <li><div className="when">{f.date || 'No date'}</div><div><strong>{f.type}</strong>{f.detail && `: ${f.detail}`}{f.placeId && `, ${placeName(archive, f.placeId)}`} <Grade x={f} />{who && <div><People ids={f.personIds} go={go} /></div>}<div className="muted">{f.reason}</div><Sources ids={f.sourceIds} go={go} /></div><Edit kind="facts" record={f} /></li>; };

export function PeopleList({ go }) {
  const { archive, mutate, reload, hidden } = useArchive();
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState([]);
  const [done, setDone] = useState('');
  const list = archive.people.filter(p => `${p.name} ${p.altNames}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const load = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    setDone('');
    try {
      const text = decodeGedcom(await file.arrayBuffer()); let n;
      const p = await mutate(a => { n = importGedcom(a, text, file.name).people; if (!a.rootPersonId && a.people[0]) a.rootPersonId = a.people[0].id; });
      setMsg(p); if (!p.length) setDone(`${n} people added, all marked Unresolved. Anyone already in your archive may now appear twice.`);
    } catch (err) { setMsg([err.message]); }
  };
  return <section><Head title="People" text={`${archive.people.length} recorded`}><Edit kind="people" className="primary">Add person</Edit>{!hidden && <label className="button">Import GEDCOM<input type="file" accept=".ged,.gedcom" className="sr" onChange={load} /></label>}</Head>
    <Problems list={msg} />{done && <p role="status">{done}</p>}
    <input aria-label="Search people" placeholder="Search names" value={q} onChange={e => setQ(e.target.value)} />
    {list.length ? <ul className="rows">{list.map(p => <li key={p.id}><a href={`#/person/${p.id}`}><strong>{p.name}</strong></a><span className="muted">{lifespan(archive, p.id)}{p.living ? ' · living' : ''}</span></li>)}</ul> : <Empty>No one matches.</Empty>}</section>;
}

export function Person({ id, go }) {
  const { archive, hidden, mutate } = useArchive();
  const p = byId(archive.people, id);
  if (!p) return <Empty>This person is not in the archive.</Empty>;
  const facts = factsOf(archive, id), rel = relatives(archive, id);
  const docs = archive.documents.filter(d => d.personIds.includes(id)), texts = archive.narratives.filter(n => n.personIds.includes(id));
  const locked = hidden && p.living;
  return <section><Head title={p.name} text={[lifespan(archive, id), p.altNames && `also ${p.altNames}`, p.living && 'living, kept private'].filter(Boolean).join(' · ')}>
      {!hidden && archive.rootPersonId !== id && <button onClick={() => mutate(a => { a.rootPersonId = id; })}>Make tree center</button>}<Edit kind="people" record={p} className="" /></Head>
    {locked ? <Empty>Details are hidden while “Hide living people” is on.</Empty> : <div className="columns"><div>
      <h2>Life summary</h2><p className="prose">{describe(archive, id) || 'Nothing recorded yet.'}</p>{p.notes && <p className="prose pre">{p.notes}</p>}<Sources ids={p.sourceIds} />
      <div className="row between"><h2>Timeline</h2><Edit kind="facts" defaults={{ personIds: [id] }}>+ Add event</Edit></div>
      {facts.length ? <ol className="events">{facts.map(f => <Event key={f.id} f={f} go={go} />)}</ol> : <Empty>No events yet.</Empty>}
      <div className="row between"><h2>Stories and chapters</h2><Edit kind="narratives" defaults={{ kind: 'story', personIds: [id] }}>+ Add story</Edit></div>
      {texts.length ? texts.map(n => <Narrative key={n.id} n={n} go={go} />) : <Empty>No stories yet.</Empty>}
    </div><aside>
      <div className="row between"><h2>Family</h2><Edit kind="links" defaults={{ to: id }}>+ Add link</Edit></div>
      {Object.entries(rel).map(([k, list]) => <div key={k}><h3>{k}</h3>{list.length ? <ul className="rows">{list.map(({ link, person }) => <li key={link.id}><div><a href={`#/person/${person.id}`}>{person.name}</a> <Grade x={link} /><div className="muted">{link.reason}</div><Sources ids={link.sourceIds} /></div><Edit kind="links" record={link} /></li>)}</ul> : <p className="muted">None recorded</p>}</div>)}
      <h2>Documents</h2>{docs.length ? <ul className="rows">{docs.map(d => <li key={d.id}><a href={`#/documents/${d.id}`}>{d.title}</a></li>)}</ul> : <p className="muted">None linked</p>}
    </aside></div>}</section>;
}

function Narrative({ n, go }) {
  return <article className="chapter"><div className="row between"><h3>{n.title}</h3><Edit kind="narratives" record={n} /></div><p className="prose pre">{n.body}</p><p className="muted">{n.kind === 'story' ? 'Family story' : 'Chapter'} · <People ids={n.personIds} go={go} /></p><Sources ids={n.sourceIds} /></article>;
}
export function Chapters({ go }) {
  const { archive, hidden } = useArchive();
  const [who, setWho] = useState('');
  const draft = who && byId(archive.people, who) && { title: byId(archive.people, who).name, body: describe(archive, who), personIds: [who], sourceIds: [...new Set(factsOf(archive, who).flatMap(f => f.sourceIds))] };
  return <section><Head title="Chapters" text="Each chapter cites its sources and keeps doubt visible."><Edit kind="narratives" className="primary">Write a chapter</Edit></Head>
    {!hidden && <div className="row"><label>Draft from recorded facts <select value={who} onChange={e => setWho(e.target.value)}><option value="">Choose a person</option>{archive.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{draft && <Edit key={who} kind="narratives" defaults={draft} className="">Open draft</Edit>}</div>}
    {archive.narratives.length ? archive.narratives.map(n => <Narrative key={n.id} n={n} go={go} />) : <Empty>No chapters yet. Start with a person who has a few recorded events.</Empty>}</section>;
}

export function Timeline({ go }) {
  const { archive } = useArchive();
  const [who, setWho] = useState(''), [type, setType] = useState('');
  const list = archive.facts.filter(f => (!who || f.personIds.includes(who)) && (!type || f.type === type)).map(f => ({ f, k: dateKey(f.date) }));
  const dated = list.filter(x => x.k).sort((a, b) => a.k.sort - b.k.sort), undated = list.filter(x => !x.k);
  const decades = Map.groupBy(dated, x => Math.floor(x.k.year / 10) * 10);
  return <section><Head title="Timeline"><label>Person <select value={who} onChange={e => setWho(e.target.value)}><option value="">Everyone</option>{archive.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>Event <select value={type} onChange={e => setType(e.target.value)}><option value="">All</option>{FACT_TYPES.map(t => <option key={t}>{t}</option>)}</select></label></Head>
    {!list.length && <Empty>No events match.</Empty>}
    {[...decades].map(([d, xs]) => <div key={d}><h2>{d}s</h2><ol className="events">{xs.map(({ f }) => <Event key={f.id} f={f} go={go} who />)}</ol></div>)}
    {undated.length > 0 && <><h2>Date unknown</h2><ol className="events">{undated.map(({ f }) => <Event key={f.id} f={f} go={go} who />)}</ol></>}</section>;
}

const land = feature(world, world.objects.countries).features;
const W = 960, H = 480;
const projection = geoNaturalEarth1().fitSize([W, H], { type: 'Sphere' });
const shapes = land.map(f => ({ d: geoPath(projection)(f), name: f.properties.name })).filter(s => s.d);
export function Places({ go }) {
  const { archive } = useArchive();
  const [t, setT] = useState(zoomIdentity), [sel, setSel] = useState(null);
  const ref = useRef(), z = useRef();
  const pins = useMemo(() => archive.places.filter(p => Number.isFinite(p.lat)).map(p => ({ p, xy: projection([p.lon, p.lat]) })), [archive.places]);
  const fit = () => {
    if (!pins.length) return select(ref.current).call(z.current.transform, zoomIdentity);
    const xs = pins.map(p => p.xy[0]), ys = pins.map(p => p.xy[1]), k = Math.min(14, 0.7 * Math.min(W / (Math.max(...xs) - Math.min(...xs) || 1), H / (Math.max(...ys) - Math.min(...ys) || 1)));
    select(ref.current).call(z.current.transform, zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(Math.min(...xs) + Math.max(...xs)) / 2, -(Math.min(...ys) + Math.max(...ys)) / 2));
  };
  useEffect(() => { z.current = zoom().scaleExtent([1, 60]).translateExtent([[0, 0], [W, H]]).on('zoom', e => setT(e.transform)); select(ref.current).call(z.current); }, []);
  useEffect(fit, [pins]);
  const by = k => select(ref.current).call(z.current.scaleBy, k);
  const count = id => archive.facts.filter(f => f.placeId === id).length;
  const chosen = byId(archive.places, sel);
  // Put each label where it touches no dot or earlier label; if nothing fits, leave it to zooming or selecting.
  const dots = pins.map(({ p, xy }) => { const [x, y] = t.apply(xy); return { p, x, y }; }), taken = dots.map(d => [d.x - 7, d.y - 7, d.x + 7, d.y + 7]);
  const labels = new Map([...dots].sort((a, b) => (b.p.id === sel) - (a.p.id === sel)).map(({ p, x, y }) => {
    const w = p.name.split(',')[0].length * 7.6;
    const spot = [[11, 4, 'start'], [-11, 4, 'end'], [0, -12, 'middle'], [0, 21, 'middle']].find(([dx, dy, anchor]) => {
      const x0 = x + dx - (anchor === 'end' ? w : anchor === 'middle' ? w / 2 : 0), box = [x0, y + dy - 11, x0 + w, y + dy + 3];
      if (taken.some(o => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) return false;
      taken.push(box); return true;
    });
    return [p.id, spot];
  }));
  return <section><Head title="Places" text="The map is stored on this computer, so no location is sent anywhere. Borders are modern."><button aria-label="Zoom in" onClick={() => by(2)}>+</button><button aria-label="Zoom out" onClick={() => by(0.5)}>−</button><button onClick={fit}>Fit places</button><Edit kind="places" className="primary">Add place</Edit></Head>
    <svg ref={ref} className="map" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Map of family places"><g transform={t}>{shapes.map((s, i) => <path key={i} d={s.d} vectorEffect="non-scaling-stroke"><title>{s.name}</title></path>)}</g>
      {dots.map(({ p, x, y }) => { const spot = labels.get(p.id); return <g key={p.id} className={`pin ${sel === p.id ? 'on' : ''}`} transform={`translate(${x} ${y})`} role="button" tabIndex={0} aria-label={`${p.name}, ${count(p.id)} events`} onClick={() => setSel(p.id)} onKeyDown={e => e.key === 'Enter' && setSel(p.id)}><circle r="16" className="hit" /><circle r="6" />{spot && <text x={spot[0]} y={spot[1]} textAnchor={spot[2]}>{p.name.split(',')[0]}</text>}</g>; })}</svg>
    {chosen && <><h2>{chosen.name}</h2><ol className="events">{archive.facts.filter(f => f.placeId === sel).map(f => <Event key={f.id} f={f} go={go} who />)}</ol></>}
    <h2>All places</h2>{archive.places.length ? <ul className="rows">{archive.places.map(p => <li key={p.id}><div><button className="link" onClick={() => setSel(p.id)}>{p.name}</button><div className="muted">{count(p.id)} event{count(p.id) === 1 ? '' : 's'} · {Number.isFinite(p.lat) ? `coordinates: ${p.coordinateSource}` : 'no coordinates, so not on the map'}</div></div><Edit kind="places" record={p} /></li>)}</ul> : <Empty>No places yet.</Empty>}</section>;
}

export function Documents({ id, go }) {
  const { archive, files, mutate, reload, hidden } = useArchive();
  const [problems, setProblems] = useState([]), [busy, setBusy] = useState(false);
  const doc = byId(archive.documents, id);
  const loose = hidden ? [] : files.filter(f => !archive.documents.some(d => d.file === f));
  const register = names => mutate(a => { for (const file of names) a.documents.push({ id: newId('d'), file, title: file.replace(/\.[^.]+$/, ''), date: '', lang: '', personIds: [], notes: '', transcription: '', transcriptionMethod: '', transcriptionReviewed: false, translation: '', translationMethod: '', translationReviewed: false }); });
  const upload = async e => {
    const list = [...e.target.files]; e.target.value = ''; setBusy(true); const names = [], bad = [];
    for (const f of list) try { names.push((await api(`/api/documents?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f })).file); } catch (err) { bad.push(`${f.name}: ${err.message}`); }
    const p = names.length ? await register(names) : [];
    await reload(); setBusy(false); setProblems([...bad, ...p]);
  };
  if (id) return doc ? <Document key={doc.id} doc={doc} /> : <Empty>This document is not in the archive, or it is hidden.</Empty>;
  return <section><Head title="Documents" text="Add scans here, or drop files into data/documents and reload.">{!hidden && <label className="button primary">{busy ? 'Adding…' : 'Add scans'}<input type="file" multiple accept="image/*,.tif,.tiff,.pdf" className="sr" disabled={busy} onChange={upload} /></label>}</Head>
    <Problems list={problems} />
    {loose.length > 0 && <div className="notice row between"><span>{loose.length} new file{loose.length > 1 ? 's' : ''} in the folder: {loose.slice(0, 5).join(', ')}</span><button onClick={async () => setProblems(await register(loose))}>Add to gallery</button></div>}
    {archive.documents.length ? <ul className="gallery">{archive.documents.map(d => <li key={d.id}><a href={`#/documents/${d.id}`}>{/\.(pdf|tiff?)$/i.test(d.file) ? <div className="thumb">{d.file.split('.').pop().toUpperCase()}</div> : <img className="thumb" src={`/files/${encodeURIComponent(d.file)}`} alt="" loading="lazy" />}<strong>{d.title}</strong><span className="muted">{[LANGUAGES[d.lang], d.transcription && (d.transcriptionReviewed ? 'transcribed' : 'needs review')].filter(Boolean).join(' · ') || 'not read yet'}</span></a></li>)}</ul> : <Empty>No documents yet. Certificates, letters, photos and register pages all belong here.</Empty>}</section>;
}
function Document({ doc }) {
  const { mutate, hidden } = useArchive();
  const [v, setV] = useState(doc), [models, setModels] = useState([]), [model, setModel] = useState(''), [busy, setBusy] = useState(''), [problems, setProblems] = useState([]), [saved, setSaved] = useState(false);
  useEffect(() => { api('/api/models').then(r => { setModels(r.models); setModel(r.models[0] || ''); }).catch(() => {}); }, []);
  const set = x => { setSaved(false); setV(o => ({ ...o, ...x })); };
  const run = async (mode, target) => {
    if (v[target].trim() && !confirm(`Replace the current ${target}?`)) return;
    setBusy(mode); setProblems([]);
    try { const r = await post('/api/read', { mode, file: doc.file, text: v.transcription, lang: v.lang, model }); set({ [target]: r.text, [`${target}Method`]: r.method, [`${target}Reviewed`]: false }); if (!r.text) setProblems(['No text was found in this image.']); }
    catch (e) { setProblems([e.message]); } setBusy('');
  };
  const save = async () => { const { lang, transcription, transcriptionMethod, transcriptionReviewed, translation, translationMethod, translationReviewed } = v; const p = await mutate(a => Object.assign(byId(a.documents, doc.id), { lang, transcription, transcriptionMethod, transcriptionReviewed, translation, translationMethod, translationReviewed })); setProblems(p); setSaved(!p.length); };
  const src = `/files/${encodeURIComponent(doc.file)}`, words = lookup(v.transcription, v.lang);
  const area = (k, label) => <div className="field"><label htmlFor={k}>{label}</label><small className="muted">{v[`${k}Method`] || 'Typed by hand'}{v[k] && !v[`${k}Reviewed`] && ' · not checked against the image, so do not cite it yet'}</small>
    <textarea id={k} rows={9} value={v[k]} readOnly={hidden} onChange={e => set({ [k]: e.target.value })} /><label className="check"><input type="checkbox" disabled={hidden || !v[k]} checked={v[`${k}Reviewed`]} onChange={e => set({ [`${k}Reviewed`]: e.target.checked })} />A person checked this against the image</label></div>;
  return <section><Head title={doc.title} text={[doc.date, doc.notes].filter(Boolean).join(' · ')}><a className="button" href="#/documents">All documents</a><Edit kind="documents" record={doc} className="">Edit details</Edit></Head>
    <div className="columns even"><div>{/\.pdf$/i.test(doc.file) ? <iframe className="scan" src={src} title={doc.title} /> : /\.tiff?$/i.test(doc.file) ? <Empty>Browsers cannot show TIFF. OCR still works.</Empty> : <a href={src} target="_blank" rel="noreferrer"><img className="scan" src={src} alt={`Scan: ${doc.title}`} /></a>}<p><a href={src} target="_blank" rel="noreferrer">Open full size</a></p></div><div>
      {!hidden && <><div className="row"><label>Language <select value={v.lang} onChange={e => set({ lang: e.target.value })}><option value="">Choose</option>{Object.entries(LANGUAGES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label><button disabled={!!busy || !v.lang} onClick={() => run('ocr', 'transcription')}>{busy === 'ocr' ? 'Reading…' : 'Read printed text'}</button></div>
      {models.length ? <div className="row"><label>Local model <select value={model} onChange={e => setModel(e.target.value)}>{models.map(m => <option key={m}>{m}</option>)}</select></label><button disabled={!!busy || !v.lang} onClick={() => run('handwriting', 'transcription')}>{busy === 'handwriting' ? 'Reading…' : 'Read handwriting'}</button><button disabled={!!busy || !v.transcription || !v.lang} onClick={() => run('translate', 'translation')}>{busy === 'translate' ? 'Translating…' : 'Translate'}</button></div>
        : <p className="muted">Handwriting and translation need a local AI model. Install Ollama with a vision model, then reload. You can also type or paste text below.</p>}</>}
      <Problems list={problems} />{area('transcription', 'Transcription')}{area('translation', 'English translation')}
      {!hidden && <div className="row"><button className="primary" disabled={!!busy} onClick={save}>Save text</button>{saved && <span role="status">Saved</span>}</div>}
      {words.length > 0 && <><h3>Register words found</h3><dl className="glossary">{words.map(([w, m]) => <div key={w}><dt>{w}</dt><dd>{m}</dd></div>)}</dl></>}
    </div></div></section>;
}

export function Research({ go }) {
  const { archive } = useArchive();
  const slots = openSlots(archive);
  return <section><Head title="Research" text="What is still open, and exactly what has been searched."><Edit kind="research" className="primary">Log a search</Edit></Head>
    <h2>Open slots</h2>{slots.length ? <div className="scroll"><table><thead><tr><th>Generation</th><th>Person</th><th>Open</th><th>Best next record</th></tr></thead><tbody>{slots.map((s, i) => <tr key={i}><td>{s.gen}</td><td><People ids={[s.personId]} go={go} /></td><td>{s.what}</td><td>{s.next}</td></tr>)}</tbody></table></div> : <Empty>Nothing is open.</Empty>}
    <h2>Search log</h2>{archive.research.length ? <ul className="rows">{[...archive.research].sort((a, b) => b.date.localeCompare(a.date)).map(r => <li key={r.id}><div><strong>{r.question}</strong> · {r.result}<div className="muted">{[r.date, r.site, r.collection, r.years, r.pages].filter(Boolean).join(' · ')}</div>{r.notes}</div><Edit kind="research" record={r} /></li>)}</ul> : <Empty>No searches logged yet.</Empty>}
    <div className="row between"><h2>Sources</h2><Edit kind="sources">+ Add source</Edit></div><ul className="rows">{archive.sources.map(s => <li key={s.id}><div><Sources ids={[s.id]} />{s.notes && <div className="muted">{s.notes}</div>}</div><Edit kind="sources" record={s} /></li>)}</ul></section>;
}
