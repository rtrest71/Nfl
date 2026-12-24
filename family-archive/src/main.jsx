import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, useArchive, snapshot } from './store.jsx';
import Tree from './tree.jsx';
import { PeopleList, Person, Documents, Timeline, Places, Chapters, Research } from './views.jsx';
import './style.css';

const NAV = [['tree', 'Tree', Tree], ['people', 'People', PeopleList], ['timeline', 'Timeline', Timeline], ['places', 'Places', Places], ['documents', 'Documents', Documents], ['chapters', 'Chapters', Chapters], ['research', 'Research', Research]];
const parse = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
const go = (view, id) => { location.hash = `/${view}${id ? `/${id}` : ''}`; };

function App() {
  const { ready, error, hidingLiving, toggleHidden } = useArchive();
  const [route, setRoute] = useState(parse);
  useEffect(() => { const f = () => { setRoute(parse()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [view, id] = route;
  const View = view === 'person' ? Person : (NAV.find(n => n[0] === view) || NAV[0])[2];
  const current = view === 'person' ? 'people' : view || 'tree';
  return <><nav aria-label="Main"><span className="brand">Family Archive</span>{NAV.map(([k, label]) => <a key={k} href={`#/${k}`} aria-current={current === k ? 'page' : undefined}>{label}</a>)}
    <label className="check hide"><input type="checkbox" checked={hidingLiving} onChange={toggleHidden} />Hide living people</label></nav>
    <main>{error ? <p className="problems" role="alert">{error}</p> : ready ? <View key={`${view}/${id || ''}`} id={id} go={go} /> : <p>Opening the archive…</p>}</main></>;
}
// Previews can resolve "#/…" links against another address, so move by hash directly.
if (snapshot) document.addEventListener('click', e => { const a = e.target.closest?.('a[href^="#/"]'); if (a && !e.defaultPrevented) { e.preventDefault(); location.hash = a.getAttribute('href').slice(1); } });
createRoot(document.getElementById('root')).render(<Provider><App /></Provider>);
