// Temporary: how long the real pictures take, with a pretend CDN that saves one file at a time (0.18 s each, as measured).
import http from 'node:http'; import { spawn } from 'node:child_process'; import { writeFileSync, mkdirSync } from 'node:fs';
let n = 0, bytes = 0, lock = Promise.resolve(); const save = () => (lock = lock.then(() => new Promise((r) => setTimeout(r, 180))));
const up = (filename, type = 'image/png') => ({ id: `id${++n}`, filename, content_type: type, url: `https://cdn.hackclub.com/id${n}/${encodeURIComponent(filename)}` });
const srv = http.createServer(async (q, r) => { const b = []; for await (const c of q) b.push(c); const body = Buffer.concat(b); const j = (s, o) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (q.url === '/me') return j(200, { storage_used: 0, storage_limit: 2 ** 36, quota_tier: 'test' });
  if (q.url === '/uploads') { bytes += body.length; const names = [...body.toString('latin1').matchAll(/form-data; name="files\[\]"; filename="([^"]*)"/g)].map((m) => Buffer.from(m[1], 'latin1').toString()); const out = []; for (const x of names) { await save(); out.push(up(x)); } return j(201, { uploads: out, failed: [] }); }
  if (q.url === '/upload_from_url') { const { url } = JSON.parse(body); try { const f = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (!f.ok) return j(422, { code: 'upload_failed', message: `Failed to download: ${f.status}` }); const a = await f.arrayBuffer(); await save(); return j(201, up(new URL(url).pathname.split('/').pop(), f.headers.get('content-type'))); } catch (e) { return j(422, { code: 'upload_failed', message: `Could not resolve hostname (${e.cause?.code ?? e.message})` }); } }
  return j(200, {}); });
await new Promise((r) => srv.listen(0, r)); const t = Date.now(); let log = '';
const p = spawn('node', ['scripts/upload-images.mjs', '--remote'], { env: { ...process.env, CDN_API_KEY: 'none', CDN_API_URL: `http://127.0.0.1:${srv.address().port}` } });
const add = (d) => { log += d; process.stdout.write(d); }; p.stdout.on('data', add); p.stderr.on('data', add);
p.on('close', (code) => { const line = `exit ${code}, ${((Date.now() - t) / 60000).toFixed(1)} minutes, ${n} saved, ${(bytes / 2 ** 20).toFixed(0)} MB`; console.log(line); mkdirSync('timing/out', { recursive: true }); writeFileSync('timing/out/log.txt', log + '\n' + line); srv.close(); process.exit(0); });
