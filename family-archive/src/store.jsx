import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { emptyArchive, redact, validate } from '../shared/model.js';

const Ctx = createContext(null);
export const useArchive = () => useContext(Ctx);
/** Set only in the single-file copy made by `npm run snapshot`: the data travels inside the page and nothing can be edited. */
const embedded = document.getElementById('snapshot');
export const snapshot = embedded && JSON.parse(embedded.textContent);
// Storage can be refused when a page is opened from a file or a preview.
const remember = { get: () => { try { return localStorage.getItem('hideLiving') === '1'; } catch { return false; } }, set: v => { try { localStorage.setItem('hideLiving', v ? '1' : '0'); } catch { /* not remembered */ } } };
const headers = { 'x-family-archive': '1' };
export async function api(path, options = {}) {
  let r;
  try { r = await fetch(path, { ...options, headers: { ...headers, ...options.headers } }); }
  catch { throw new Error('The archive server is not running. Start it again and reload this page.'); }
  const data = await r.json();
  if (!r.ok && !data.problems) throw new Error(data.error || 'Something went wrong.');
  return data;
}
export const post = (path, data) => api(path, { method: 'POST', body: JSON.stringify(data) });

export function Provider({ children }) {
  const [state, setState] = useState(snapshot ? { archive: snapshot, rev: 'snapshot', files: [] } : { archive: emptyArchive(), rev: null, files: [] });
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState(remember.get);
  const latest = useRef(state); latest.current = state;
  const reload = useCallback(async () => {
    try { setState(await api('/api/archive')); setError(''); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { if (!snapshot) reload(); }, [reload]);
  /** Applies `change` to a copy, checks it against the rules, then saves. Returns a list of problems (empty = saved). */
  const mutate = useCallback(async change => {
    const draft = structuredClone(latest.current.archive);
    try {
      change(draft);
      const problems = validate(draft);
      if (problems.length) return problems;
      const r = await api('/api/archive', { method: 'PUT', body: JSON.stringify({ archive: draft, rev: latest.current.rev }) });
      if (r.problems) { await reload(); return r.problems; }
      const next = { ...latest.current, archive: draft, rev: r.rev };
      latest.current = next; setState(next);
      return [];
    } catch (e) { return [e.message]; }
  }, [reload]);
  const archive = useMemo(() => hidden ? redact(state.archive) : state.archive, [state.archive, hidden]);
  const toggleHidden = () => { remember.set(!hidden); setHidden(!hidden); };
  return <Ctx.Provider value={{ archive, files: state.files, ready: state.rev !== null, error, mutate, reload, hidden: hidden || !!snapshot, hidingLiving: hidden, toggleHidden }}>{children}</Ctx.Provider>;
}
