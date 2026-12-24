// The archive's data model and evidence rules. Used by the browser, the server and the checker.
export const GRADES = {
  Proven: { symbol: '✓', hint: 'An original record states it directly and nothing credible conflicts.' },
  Probable: { symbol: '≈', hint: 'Original records support it strongly, with a small gap.' },
  Possible: { symbol: '?', hint: 'An original record fits, but so could another explanation.' },
  Unresolved: { symbol: '○', hint: 'No original record has been seen yet.' },
  Disproven: { symbol: '✕', hint: 'Evidence contradicts it. Kept so it is not repeated.' },
};
export const SOURCE_KINDS = {
  original: 'Original record or register image',
  derivative: 'Transcript, index or abstract',
  authored: 'Book, article or someone else’s tree',
  family: 'Family knowledge',
};
export const FACT_TYPES = ['Birth', 'Baptism', 'Marriage', 'Residence', 'Emigration', 'Immigration', 'Naturalization',
  'Name change', 'Occupation', 'Religion', 'Education', 'Military', 'Death', 'Burial', 'Other'];
export const RESULTS = ['Found', 'Not found', 'Inconclusive', 'Blocked: needs you'];
export const COLLECTIONS = ['people', 'facts', 'links', 'sources', 'places', 'documents', 'narratives', 'research'];

export const emptyArchive = () => ({
  version: 1, title: 'Family Archive', rootPersonId: null,
  ...Object.fromEntries(COLLECTIONS.map(c => [c, []])),
});
export const newId = prefix => `${prefix}_${globalThis.crypto.randomUUID().slice(0, 12)}`;
export const byId = (list, id) => list.find(x => x.id === id);

const blank = v => typeof v !== 'string' || !v.trim();

/** Returns plain-language problems. An archive with any problem is never written to disk. */
export function validate(a) {
  if (!a || a.version !== 1) return ['This is not a version 1 archive.'];
  const errors = [];
  const ids = {};
  for (const c of COLLECTIONS) {
    if (!Array.isArray(a[c])) return [`"${c}" must be a list.`];
    ids[c] = new Set();
    for (const x of a[c]) {
      if (!x || blank(x.id)) { errors.push(`An entry in ${c} has no id.`); continue; }
      if (ids[c].has(x.id)) errors.push(`Duplicate id ${x.id} in ${c}.`);
      ids[c].add(x.id);
    }
  }
  if (errors.length) return errors;
  const name = id => byId(a.people, id)?.name || id;
  const refs = (label, list, c, required) => {
    if (!Array.isArray(list)) return errors.push(`${label}: ${c} must be a list.`);
    if (required && !list.length) errors.push(`${label}: add at least one ${c === 'sources' ? 'source' : 'person'}.`);
    for (const id of list) if (!ids[c].has(id)) errors.push(`${label}: refers to a missing entry in ${c} (${id}).`);
  };
  const graded = (label, x) => {
    refs(label, x.sourceIds, 'sources', true);
    if (!Object.hasOwn(GRADES, x.grade)) return errors.push(`${label}: choose a grade.`);
    if (blank(x.reason)) errors.push(`${label}: explain why it is graded ${x.grade}.`);
    if (x.grade !== 'Unresolved' && Array.isArray(x.sourceIds)) {
      const seen = x.sourceIds.some(id => { const s = byId(a.sources, id); return s?.kind === 'original' && s.viewed === true; });
      if (!seen) errors.push(`${label}: “${x.grade}” needs an original record that someone has actually viewed. Until then it stays Unresolved.`);
    }
  };

  if (a.rootPersonId && !ids.people.has(a.rootPersonId)) errors.push('The person at the center of the tree does not exist.');
  for (const p of a.people) {
    if (blank(p.name)) errors.push('A person needs a name.');
    if (typeof p.living !== 'boolean') errors.push(`${p.name}: say whether they are living.`);
    refs(p.name, p.sourceIds, 'sources', true);
  }
  for (const f of a.facts) {
    const label = `${f.type || 'Fact'} (${(f.personIds || []).map(name).join(', ')})`;
    if (!FACT_TYPES.includes(f.type)) errors.push(`${label}: unknown event type.`);
    refs(label, f.personIds, 'people', true);
    if (f.placeId && !ids.places.has(f.placeId)) errors.push(`${label}: its place is missing.`);
    if (blank(f.date) && blank(f.detail) && !f.placeId) errors.push(`${label}: give a date, a place or a detail.`);
    graded(label, f);
  }
  const seenLinks = new Set();
  for (const l of a.links) {
    const label = l.type === 'parent' ? `${name(l.from)} as parent of ${name(l.to)}` : `${name(l.from)} and ${name(l.to)} as partners`;
    if (!['parent', 'partner'].includes(l.type)) errors.push(`${label}: unknown relationship.`);
    if (!ids.people.has(l.from) || !ids.people.has(l.to)) errors.push(`${label}: a person is missing.`);
    if (l.from === l.to) errors.push(`${label}: a person cannot be related to themselves.`);
    const key = l.type + (l.type === 'partner' ? [l.from, l.to].sort() : [l.from, l.to]).join('>');
    if (seenLinks.has(key)) errors.push(`${label}: this relationship is already recorded.`);
    seenLinks.add(key);
    graded(label, l);
  }
  const parents = new Map();
  for (const l of a.links) if (l.type === 'parent' && l.grade !== 'Disproven') parents.set(l.to, [...(parents.get(l.to) || []), l.from]);
  const state = new Map();
  const loops = id => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    const hit = (parents.get(id) || []).some(loops);
    state.set(id, 2);
    return hit;
  };
  const bad = a.people.find(p => loops(p.id));
  if (bad) errors.push(`${bad.name} would become their own ancestor.`);
  for (const s of a.sources) {
    if (blank(s.title)) errors.push('A source needs a title.');
    if (!Object.hasOwn(SOURCE_KINDS, s.kind)) errors.push(`${s.title}: choose what kind of source it is.`);
    if (s.url && !/^https?:\/\//i.test(s.url)) errors.push(`${s.title}: the link must start with http:// or https://.`);
    if (s.documentId && !ids.documents.has(s.documentId)) errors.push(`${s.title}: its document is missing.`);
    if (s.kind !== 'family' && !s.url && !s.documentId && blank(s.reference)) errors.push(`${s.title}: add a link, an archive reference or an image.`);
  }
  for (const p of a.places) {
    if (blank(p.name)) errors.push('A place needs a name.');
    const has = v => v !== null && v !== undefined && v !== '';
    if (has(p.lat) !== has(p.lon)) errors.push(`${p.name}: give both latitude and longitude, or neither.`);
    if (has(p.lat) && !(Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180)) errors.push(`${p.name}: coordinates are out of range.`);
    if (has(p.lat) && blank(p.coordinateSource)) errors.push(`${p.name}: say where the coordinates came from.`);
  }
  for (const d of a.documents) {
    if (blank(d.title) || blank(d.file)) errors.push('A document needs a title and a file.');
    refs(d.title, d.personIds, 'people', false);
  }
  for (const n of a.narratives) {
    if (blank(n.title)) errors.push('A chapter or story needs a title.');
    refs(n.title, n.personIds, 'people', false);
    refs(n.title, n.sourceIds, 'sources', true);
  }
  for (const r of a.research) {
    const label = `Research “${r.question || ''}”`;
    if (blank(r.question)) errors.push('A research entry needs a question.');
    if (r.personId && !ids.people.has(r.personId)) errors.push(`${label}: its person is missing.`);
    if (!RESULTS.includes(r.result)) errors.push(`${label}: choose a result.`);
    const missing = ['site', 'collection', 'years', 'pages'].filter(k => blank(r[k]));
    if (r.result === 'Not found' && missing.length) errors.push(`${label}: before “Not found”, record exactly what was searched (missing: ${missing.join(', ')}).`);
  }
  return errors;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Sort key only. The date exactly as written is always what is displayed. */
export function dateKey(text) {
  const s = String(text || '').toLowerCase();
  const iso = s.match(/\b(\d{4})-(\d{2})(?:-(\d{2}))?\b/);
  if (iso) return { year: +iso[1], sort: +iso[1] * 10000 + +iso[2] * 100 + +(iso[3] || 0) };
  const y = s.match(/\b(1\d{3}|20\d{2})s?\b/);
  if (!y) return null;
  const m = MONTHS.findIndex(k => new RegExp(`\\b${k}[a-z]*\\b`).test(s)) + 1;
  const d = m ? +(s.replace(y[0], '').match(/\b(\d{1,2})\b/)?.[1] || 0) : 0;
  return { year: +y[1], sort: +y[1] * 10000 + m * 100 + d };
}
export const factsOf = (a, id) => a.facts.filter(f => f.personIds.includes(id))
  .sort((x, y) => (dateKey(x.date)?.sort ?? Infinity) - (dateKey(y.date)?.sort ?? Infinity) || 0);
export const placeName = (a, id) => byId(a.places, id)?.name || '';
export function lifespan(a, id) {
  const year = type => {
    const date = a.facts.find(f => f.type === type && f.grade !== 'Disproven' && f.personIds.includes(id) && dateKey(f.date))?.date;
    const vague = /\b(abt|about|around|circa|ca|c|est|cal|or|bef|before|aft|after|bet|between)\b|[~?]/i.test(date || '');
    return date && `${vague ? 'c. ' : ''}${dateKey(date).year}`;
  };
  const b = year('Birth'), d = year('Death');
  return b && d ? `${b} – ${d}` : b ? `b. ${b}` : d ? `d. ${d}` : '';
}

const RANK = ['Proven', 'Probable', 'Possible', 'Unresolved'];
/** [father slot, mother slot]; each is { link, person, rivals } or null. */
export function parentSlots(a, id) {
  const all = a.links.filter(l => l.type === 'parent' && l.to === id && l.grade !== 'Disproven')
    .map(link => ({ link, person: byId(a.people, link.from), rivals: 0 }))
    .sort((x, y) => RANK.indexOf(x.link.grade) - RANK.indexOf(y.link.grade));
  const slots = [null, null];
  const spare = [];
  for (const p of all) {
    const i = p.person.sex === 'M' ? 0 : p.person.sex === 'F' ? 1 : -1;
    if (i >= 0 && !slots[i]) slots[i] = p; else spare.push([p, i]);
  }
  for (const [p, i] of spare) {
    const free = slots.indexOf(null);
    if (free >= 0) slots[free] = p; else slots[Math.max(i, 0)].rivals++;
  }
  return slots;
}
export function relatives(a, id) {
  const pick = (test, other) => a.links.filter(test).map(link => ({ link, person: byId(a.people, link[other(link)]) }));
  return {
    Parents: pick(l => l.type === 'parent' && l.to === id, () => 'from'),
    Partners: pick(l => l.type === 'partner' && (l.from === id || l.to === id), l => (l.from === id ? 'to' : 'from')),
    Children: pick(l => l.type === 'parent' && l.from === id, () => 'to'),
  };
}

/** Everything still unknown or unproven among the root's ancestors, nearest generation first. */
export function openSlots(a) {
  const out = [];
  const seen = new Set();
  let level = a.rootPersonId ? [a.rootPersonId] : [];
  for (let gen = 0; level.length; gen++) {
    const next = [];
    for (const id of level) {
      if (seen.has(id)) continue;
      seen.add(id);
      const p = byId(a.people, id);
      const facts = a.facts.filter(f => f.personIds.includes(id) && f.grade !== 'Disproven');
      const birth = facts.find(f => f.type === 'Birth') || facts.find(f => f.type === 'Baptism');
      const where = placeName(a, birth?.placeId);
      const when = birth?.date;
      const scope = [where && `for ${where}`, when && `dated ${when}`].filter(Boolean).join(', ');
      const add = (what, next) => out.push({ gen, personId: id, name: p.name, what, next });
      if (!when) add('Birth date unknown', p.living ? 'Ask them, or use a certificate they already hold.' : 'Family papers, gravestone or death record. Any of them can give an age to search from.');
      if (!where) add('Birthplace unknown', p.living ? 'Ask them, or use a certificate they already hold.' : 'Naturalization, passenger, military or marriage records. These often name the exact town.');
      if (birth && birth.grade === 'Unresolved') add('Birth not yet backed by an original record', `Civil birth or baptism register ${scope || '(place and date needed first)'}.`);
      parentSlots(a, id).forEach((slot, i) => {
        if (!slot) add(`${i ? 'Mother' : 'Father'} unknown`, `Birth or baptism entry ${scope || '(place and date needed first)'}, then the marriage record. Both usually name the parents.`);
        else {
          if (slot.link.grade !== 'Proven') add(`Link to parent ${slot.person.name} is ${slot.link.grade}`, `A birth, baptism or marriage record of ${p.name} that names the parent.`);
          if (slot.rivals) add('More than one candidate for the same parent', 'Compare ages, witnesses and residences to rule one out.');
          next.push(slot.person.id);
        }
      });
    }
    level = next;
  }
  return out;
}

/** Plain sentences built only from recorded facts. Never adds anything. */
export function describe(a, id) {
  return factsOf(a, id).filter(f => f.grade !== 'Disproven').map(f => {
    const place = placeName(a, f.placeId);
    return `${f.type}${f.detail ? `: ${f.detail}` : ''}${f.date ? `, ${f.date}` : ''}${place ? `, ${place}` : ''} (${f.grade.toLowerCase()}).`;
  }).join(' ');
}

/** A display copy without living people, for showing the screen to someone else. */
export function redact(a) {
  const living = new Set(a.people.filter(p => p.living).map(p => p.id));
  const clear = ids => !ids.some(id => living.has(id));
  const out = {
    ...a,
    people: a.people.map(p => living.has(p.id) ? { id: p.id, name: 'Living person', sex: p.sex, living: true, altNames: '', notes: '', sourceIds: [] } : p),
    facts: a.facts.filter(f => clear(f.personIds)),
    links: a.links.map(l => clear([l.from, l.to]) ? l : { ...l, reason: 'Hidden', sourceIds: [] }),
    documents: a.documents.filter(d => clear(d.personIds)),
    narratives: a.narratives.filter(n => clear(n.personIds)),
    research: a.research.filter(r => !living.has(r.personId)),
    sources: a.sources.map(s => s.kind === 'family' ? { ...s, title: 'Family knowledge', notes: '' } : s),
  };
  const used = new Set(out.facts.map(f => f.placeId));
  out.places = a.places.filter(p => used.has(p.id));
  return out;
}
