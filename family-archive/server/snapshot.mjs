// Writes the built app and the current archive into one read-only HTML file.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const data = read('data/archive.json');
let html = read('dist/index.html'), script = '';
html = html.replace(/<link rel="stylesheet"[^>]*href="\/([^"]+)"[^>]*>/g, (_, f) => `<style>${read(`dist/${f}`)}</style>`)
  .replace(/<script type="module"[^>]*src="\/([^"]+)"[^>]*><\/script>/g, (_, f) => { script = read(`dist/${f}`); return ''; });
if (!script) throw new Error('The built app was not found. Run: npm run snapshot');
const json = JSON.stringify(JSON.parse(data)).replaceAll('<', '\\u003c');
html = html.replace('</body>', () => `<script type="application/json" id="snapshot">${json}</script><script type="module">${script.replaceAll('</script', '<\\/script')}</script></body>`);
const out = path.join(root, 'data/family-archive.html');
fs.writeFileSync(out, html);
console.log(`Wrote ${out} (${Math.round(html.length / 1024)} KB)`);
