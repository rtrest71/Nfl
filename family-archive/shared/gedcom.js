import { newId, dateKey, FACT_TYPES } from './model.js';

const EVENTS = { BIRT: 'Birth', BAPM: 'Baptism', CHR: 'Baptism', RESI: 'Residence', EMIG: 'Emigration', IMMI: 'Immigration',
  NATU: 'Naturalization', OCCU: 'Occupation', RELI: 'Religion', EDUC: 'Education', DEAT: 'Death', BURI: 'Burial', EVEN: 'Other' };

export function decodeGedcom(buffer) {
  const b = new Uint8Array(buffer);
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b);
  const head = new TextDecoder('latin1').decode(b.slice(0, 4000));
  const charset = head.match(/^\s*1 CHAR (\S+)/m)?.[1]?.toUpperCase();
  if (charset === 'ANSEL') throw new Error('This GEDCOM uses the old ANSEL encoding, which would garble accented names. Export it again as UTF-8.');
  if (charset === 'ANSI' || charset === 'WINDOWS-1252') return new TextDecoder('windows-1252').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
  catch { throw new Error('This GEDCOM is not valid UTF-8. Export it again as UTF-8 so accented names survive.'); }
}

function parse(text) {
  const root = { children: [] };
  const stack = [root];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    if (!raw.trim()) continue;
    const m = raw.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\w+)(?: (.*))?$/);
    if (!m || +m[1] >= stack.length) {
      if (stack.length === 1) throw new Error('This does not look like a GEDCOM file.');
      const last = stack.at(-1); last.value += '\n' + raw; continue;
    }
    const node = { id: m[2], tag: m[3], value: m[4] || '', children: [] };
    stack.length = +m[1] + 1;
    const parent = stack.at(-1);
    if (node.tag === 'CONT') parent.value += '\n' + node.value;
    else if (node.tag === 'CONC') parent.value += node.value;
    else parent.children.push(node);
    stack.push(node);
  }
  if (root.children[0]?.tag !== 'HEAD') throw new Error('This does not look like a GEDCOM file.');
  return root.children;
}
const all = (n, tag) => n.children.filter(c => c.tag === tag);
const val = (n, tag) => all(n, tag)[0]?.value.trim() || '';

/** Adds a GEDCOM to `archive` in place. Everything arrives Unresolved, whatever the file claims. */
export function importGedcom(archive, text, fileName, now = new Date()) {
  const title = `GEDCOM file: ${fileName}`;
  if (archive.sources.some(s => s.title === title)) throw new Error('A GEDCOM with this file name was already imported. Rename the file if this one is different.');
  const records = parse(text);
  const cited = new Map(records.filter(r => r.tag === 'SOUR').map(r => [r.id, val(r, 'TITL') || r.id]));
  const source = { id: newId('s'), title, kind: 'authored', reference: fileName, url: '', documentId: '', viewed: true,
    notes: `Imported ${now.toISOString().slice(0, 10)}. A compiled tree, not an original record.` };
  archive.sources.push(source);
  const claim = node => {
    const cites = all(node, 'SOUR').map(s => [cited.get(s.value.trim()) || s.value.trim(), val(s, 'PAGE')].filter(Boolean).join(', ')).filter(Boolean);
    return { grade: 'Unresolved', sourceIds: [source.id],
      reason: `Copied from ${fileName}; no original record viewed.${cites.length ? ` The file cites: ${cites.join('; ')}.` : ' The file cites no source here.'}` };
  };
  const place = node => {
    const p = all(node, 'PLAC')[0];
    const name = p?.value.trim();
    if (!name) return '';
    let hit = archive.places.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!hit) {
      const map = all(p, 'MAP')[0];
      const coord = (t, neg) => { const v = map && val(map, t).match(/^([NSEW]?)(-?[\d.]+)$/); return v ? +v[2] * (v[1] === neg ? -1 : 1) : NaN; };
      const lat = coord('LATI', 'S'), lon = coord('LONG', 'W');
      const ok = Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
      hit = { id: newId('pl'), name, lat: ok ? lat : null, lon: ok ? lon : null, coordinateSource: ok ? title : '', notes: '' };
      archive.places.push(hit);
    }
    return hit.id;
  };
  const addFact = (type, node, personIds, detail = '') => {
    const date = val(node, 'DATE'), placeId = place(node);
    if (!date && !placeId && !detail) return;
    archive.facts.push({ id: newId('f'), type, personIds, date, placeId, detail, ...claim(node) });
  };

  const map = new Map();
  for (const r of records.filter(r => r.tag === 'INDI')) {
    const names = all(r, 'NAME').map(n => n.value.replace(/\//g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const person = { id: newId('p'), name: names[0] || `Unnamed (${r.id})`, altNames: names.slice(1).join('; '), sex: ['M', 'F'].includes(val(r, 'SEX')) ? val(r, 'SEX') : '',
      notes: all(r, 'NOTE').map(n => n.value).filter(v => v && !/^@.+@$/.test(v)).join('\n'), sourceIds: [source.id], living: true };
    const birth = dateKey(all(r, 'BIRT').map(b => val(b, 'DATE')).find(Boolean));
    if (all(r, 'DEAT').length || all(r, 'BURI').length || (birth && birth.year < now.getFullYear() - 110)) person.living = false;
    archive.people.push(person);
    map.set(r.id, person);
    for (const n of r.children) if (EVENTS[n.tag]) {
      const value = n.value.trim() === 'Y' ? '' : n.value.trim();
      const kind = val(n, 'TYPE');
      addFact(FACT_TYPES.includes(kind) && n.tag === 'EVEN' ? kind : EVENTS[n.tag], n, [person.id], [n.tag === 'EVEN' && !FACT_TYPES.includes(kind) ? kind : '', value].filter(Boolean).join(': '));
    }
  }
  const link = (type, from, to, node) => {
    if (from && to && from !== to && !archive.links.some(l => l.type === type && l.from === from.id && l.to === to.id))
      archive.links.push({ id: newId('l'), type, from: from.id, to: to.id, ...claim(node) });
  };
  for (const r of records.filter(r => r.tag === 'FAM')) {
    const parents = [...all(r, 'HUSB'), ...all(r, 'WIFE')].map(n => map.get(n.value.trim())).filter(Boolean);
    if (parents.length === 2) link('partner', parents[0], parents[1], r);
    for (const m of all(r, 'MARR')) if (parents.length) addFact('Marriage', m, parents.map(p => p.id));
    for (const c of all(r, 'CHIL')) for (const p of parents) link('parent', p, map.get(c.value.trim()), r);
  }
  return { people: map.size };
}
