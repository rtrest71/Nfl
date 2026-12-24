// npm run check: verifies data/archive.json against the evidence rules after a hand edit.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { validate, openSlots } from '../shared/model.js';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const store = openStore(path.resolve(process.env.ARCHIVE_DATA || path.join(root, 'data')));
const { archive } = await store.read();
const problems = validate(archive);
if (!problems.length) {
  const files = new Set(await store.files());
  for (const d of archive.documents) if (!files.has(d.file)) problems.push(`${d.title}: file data/documents/${d.file} is missing.`);
}
if (problems.length) { console.error(problems.map(p => `✕ ${p}`).join('\n')); process.exit(1); }
console.log(`✓ ${archive.people.length} people, ${archive.facts.length} facts, ${archive.links.length} links, ${archive.sources.length} sources. All rules pass.`);
for (const s of openSlots(archive)) console.log(`○ Gen ${s.gen} · ${s.name}: ${s.what}. Next: ${s.next}`);
