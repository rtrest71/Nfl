import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { emptyArchive, redact, validate } from '../shared/model.js';

const Ctx = createContext(null);
export const useArchive = () => useContext(Ctx);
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
  const [state, setState] = useState({ archive: emptyArchive(), rev: null, files: [] });
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState(() => localStorage.getItem('hideLiving') === '1');
  const latest = useRef(state); latest.current = state;
  const reload = useCallback(async () => {
    try { setState(await api('/api/archive')); setError(''); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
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
  const toggleHidden = () => { localStorage.setItem('hideLiving', hidden ? '0' : '1'); setHidden(!hidden); };
  return <Ctx.Provider value={{ archive, files: state.files, ready: state.rev !== null, error, mutate, reload, hidden, toggleHidden }}>{children}</Ctx.Provider>;
}
