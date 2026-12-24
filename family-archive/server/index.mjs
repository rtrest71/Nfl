import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = +(process.env.PORT || 4310);
const server = createApp({ dataDir: path.resolve(process.env.ARCHIVE_DATA || path.join(root, 'data')), distDir: path.join(root, 'dist') });
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. The archive may already be open; otherwise run: PORT=4311 npm start` : e.message); process.exit(1); });
server.listen(port, '127.0.0.1', () => console.log(`Family Archive: http://localhost:${port}  (this computer only; Ctrl-C to stop)`));
