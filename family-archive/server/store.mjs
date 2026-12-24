import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { emptyArchive, validate } from '../shared/model.js';

export const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.pdf': 'application/pdf' };

export function openStore(dir) {
  const file = path.join(dir, 'archive.json');
  const docs = path.join(dir, 'documents');
  const backups = path.join(dir, 'backups');
  let queue = Promise.resolve();
  const revOf = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
  const text = async () => { try { return await fs.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

  async function read() {
    const t = await text();
    if (t === null) return { archive: emptyArchive(), rev: 'new' };
    let archive;
    try { archive = JSON.parse(t); } catch (e) { throw new Error(`data/archive.json is not valid JSON: ${e.message}. Earlier copies are in data/backups.`); }
    return { archive, rev: revOf(t) };
  }
  async function write(archive, rev) {
    const problems = validate(archive);
    if (problems.length) return { status: 422, problems };
    const current = await text();
    if ((current === null ? 'new' : revOf(current)) !== rev) return { status: 409, problems: ['The archive changed on disk since this page loaded. The newest version has been loaded; please redo your change.'] };
    await fs.mkdir(backups, { recursive: true });
    if (current !== null) {
      await fs.writeFile(path.join(backups, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`), current);
      const old = (await fs.readdir(backups)).filter(f => f.endsWith('.json')).sort().slice(0, -200);
      for (const f of old) await fs.rm(path.join(backups, f));
    }
    const next = JSON.stringify(archive, null, 2) + '\n';
    const tmp = `${file}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, next, { mode: 0o600 });
    await fs.rename(tmp, file);
    return { status: 200, rev: revOf(next) };
  }
  const docPath = name => {
    if (name !== path.basename(name) || name.startsWith('.') || !TYPES[path.extname(name).toLowerCase()]) return null;
    return path.join(docs, name);
  };
  return {
    dir, read, docPath,
    write: (archive, rev) => (queue = queue.catch(() => {}).then(() => write(archive, rev))),
    async addDocument(name, bytes) {
      const ext = path.extname(name).toLowerCase();
      if (!TYPES[ext]) return null;
      await fs.mkdir(docs, { recursive: true });
      const base = path.basename(name, path.extname(name)).normalize('NFC').replace(/[^\p{L}\p{N} _-]+/gu, '_').slice(0, 80) || 'scan';
      for (let i = 0; ; i++) {
        const candidate = `${base}${i ? `-${i + 1}` : ''}${ext}`;
        try { await fs.writeFile(path.join(docs, candidate), bytes, { flag: 'wx', mode: 0o600 }); return candidate; }
        catch (e) { if (e.code !== 'EEXIST') throw e; }
      }
    },
    async files() { try { return (await fs.readdir(docs)).filter(docPath).sort(); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } },
  };
}
