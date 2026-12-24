// Every name here is an obvious placeholder. No family data belongs in tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { emptyArchive, validate, lifespan, parentSlots, openSlots, redact, dateKey } from '../shared/model.js';
import { importGedcom, decodeGedcom } from '../shared/gedcom.js';
import { createApp } from '../server/app.mjs';

const sample = () => ({ ...emptyArchive(), rootPersonId: 'a',
  sources: [{ id: 'fam', title: 'Told by X', kind: 'family', viewed: true }, { id: 'reg', title: 'Register', kind: 'original', viewed: true, reference: 'Book 1, p. 2' }],
  people: ['a', 'b', 'c'].map((id, i) => ({ id, name: `Test ${id}`, sex: i ? 'M' : 'F', living: id === 'a', sourceIds: ['fam'] })),
  facts: [{ id: 'f', type: 'Birth', personIds: ['a'], date: '1 Jan 2000', grade: 'Unresolved', reason: 'told', sourceIds: ['fam'] }],
  links: [{ id: 'l', type: 'parent', from: 'b', to: 'a', grade: 'Unresolved', reason: 'told', sourceIds: ['fam'] }] });
const broken = change => { const a = sample(); change(a); return validate(a).join(' '); };

test('evidence rules', () => {
  assert.deepEqual(validate(sample()), []);
  assert.match(broken(a => { a.facts[0].sourceIds = []; }), /at least one source/);
  assert.match(broken(a => { a.links[0].reason = ' '; }), /explain why/);
  for (const g of ['Proven', 'Probable', 'Possible', 'Disproven']) assert.match(broken(a => { a.links[0].grade = g; }), /actually viewed/);
  assert.equal(broken(a => { a.links[0].grade = 'Proven'; a.links[0].sourceIds = ['reg']; }), '');
  assert.match(broken(a => { a.links[0].grade = 'Proven'; a.links[0].sourceIds = ['reg']; a.sources[1].viewed = false; }), /actually viewed/);
  assert.match(broken(a => a.research.push({ id: 'r', question: 'q', result: 'Not found', site: 's' })), /missing: collection, years, pages/);
  assert.match(broken(a => a.links.push({ ...a.links[0], id: 'm', from: 'a', to: 'b' })), /own ancestor/);
  assert.match(broken(a => { a.sources[1].url = 'javascript:alert(1)'; }), /http/);
  assert.match(broken(a => { a.facts[0].personIds = ['zz']; }), /missing entry/);
});
test('tree slots, open work and privacy', () => {
  const a = sample();
  a.links.push({ ...a.links[0], id: 'm', from: 'c', grade: 'Proven', sourceIds: ['reg'] });
  assert.equal(parentSlots(a, 'a')[0].person.id, 'c');
  assert.equal(parentSlots(a, 'a')[1].person.id, 'b');
  assert.ok(openSlots(a).some(s => s.personId === 'b' && s.what === 'Mother unknown'));
  const r = redact(a);
  assert.ok(!JSON.stringify(r).includes('Test a') && !JSON.stringify(r).includes('2000'));
  assert.equal(dateKey('12 Mar 1890').sort, 18900312);
  assert.equal(dateKey('abt 1890').year, 1890);
  assert.equal(dateKey('1920s').year, 1920);
  assert.equal(dateKey('unknown'), null);
  assert.equal(lifespan(a, 'a'), 'b. 2000');
  a.facts[0].date = 'Sep, 1940 or 1944';
  assert.equal(lifespan(a, 'a'), 'b. c. 1940');
});
const GED = `0 HEAD\n1 CHAR UTF-8\n0 @S1@ SOUR\n1 TITL Parish book\n0 @I1@ INDI\n1 NAME Tést /One/\n1 SEX M\n1 BIRT\n2 DATE ABT 1850\n2 PLAC Testville\n3 MAP\n4 LATI S10.5\n4 LONG W68\n2 SOUR @S1@\n3 PAGE 4\n0 @I2@ INDI\n1 NAME Test /Two/\n1 NOTE first\n2 CONT second\n0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I2@\n0 TRLR`;
test('GEDCOM arrives unresolved and living by default', () => {
  const a = emptyArchive();
  assert.equal(importGedcom(a, decodeGedcom(new TextEncoder().encode(GED)), 't.ged').people, 2);
  assert.deepEqual(validate(a), []);
  assert.deepEqual(a.people.map(p => p.living), [false, true]);
  assert.equal(a.people[0].name, 'Tést One');
  assert.equal(a.people[1].notes, 'first\nsecond');
  assert.deepEqual([a.places[0].lat, a.places[0].lon], [-10.5, -68]);
  assert.match(a.facts[0].reason, /Parish book, 4/);
  assert.ok([...a.facts, ...a.links].every(x => x.grade === 'Unresolved'));
  assert.throws(() => importGedcom(a, GED, 't.ged'), /already imported/);
  assert.throws(() => decodeGedcom(new TextEncoder().encode('0 HEAD\n1 CHAR ANSEL')), /ANSEL/);
});
test('server: local only, conflict safe, contained', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fa-'));
  const server = createApp({ dataDir: dir, distDir: dir });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); await fs.rm(dir, { recursive: true }); });
  const base = `http://127.0.0.1:${server.address().port}`, h = { 'x-family-archive': '1' };
  const put = (archive, rev) => fetch(`${base}/api/archive`, { method: 'PUT', headers: h, body: JSON.stringify({ archive, rev }) });
  assert.equal((await put(sample(), 'new')).status, 200);
  assert.equal((await put(sample(), 'new')).status, 409);
  const { rev } = await (await fetch(`${base}/api/archive`)).json();
  const bad = sample(); bad.facts[0].grade = 'Proven';
  assert.equal((await put(bad, rev)).status, 422);
  assert.equal((await put(sample(), rev)).status, 200);
  assert.equal((await fs.readdir(path.join(dir, 'backups'))).length, 1);
  assert.equal((await fetch(`${base}/api/archive`, { method: 'PUT', body: '{}' })).status, 403);
  assert.equal((await fetch(`${base}/api/archive`, { method: 'PUT', headers: { ...h, origin: 'https://evil.test' }, body: '{}' })).status, 403);
  const status = await new Promise(r => http.get({ port: server.address().port, host: '127.0.0.1', path: '/api/archive', headers: { host: 'evil.test' } }, x => { x.resume(); r(x.statusCode); }));
  assert.equal(status, 403);
  const up = async name => (await fetch(`${base}/api/documents?name=${encodeURIComponent(name)}`, { method: 'POST', headers: h, body: 'x' }));
  assert.equal((await (await up('../../a.png')).json()).file, 'a.png');
  assert.equal((await (await up('a.png')).json()).file, 'a-2.png');
  assert.equal((await up('x.html')).status, 415);
  assert.equal((await fetch(`${base}/files/..%2Farchive.json`)).status, 404);
  assert.equal((await fetch(`${base}/files/a.png`)).status, 200);
});
