/**
 * DEV ONLY — serves <workDir>/out the way the production server will.
 *   node scripts/hifz/recitations/serve.mjs <workDir>/out [--port 8091]
 *   adb reverse tcp:8091 tcp:8091      EXPO_PUBLIC_HIFZ_AUDIO_URL=http://localhost:8091
 * While it runs: /__ctl?down=1|0  ·  /__ctl?kbps=512 (kilobytes a second for each request, 0 = no limit)  ·  /__ctl (counters)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? '');
const at = process.argv.indexOf('--port');
const port = at > 0 ? Number(process.argv[at + 1]) : 8091;
if (!fs.existsSync(path.join(root, 'catalog.json'))) throw new Error('usage: serve.mjs <workDir>/out [--port 8091]');
const ctl = { down: false, kbps: 512, served: 0, bytes: 0, last: '' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__ctl') {
    if (url.searchParams.has('down')) ctl.down = url.searchParams.get('down') === '1';
    if (url.searchParams.has('kbps')) ctl.kbps = Number(url.searchParams.get('kbps'));
    return void res.end(JSON.stringify(ctl));
  }
  if (ctl.down) return void req.socket.destroy();
  const file = path.join(root, path.normalize(url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return void res.writeHead(404).end();
  const b = fs.readFileSync(file);
  Object.assign(ctl, { served: ctl.served + 1, bytes: ctl.bytes + b.length, last: url.pathname });
  res.writeHead(200, { 'Content-Length': b.length, 'Content-Type': file.endsWith('.json') ? 'application/json' : 'audio/mpeg', 'Cache-Control': file.endsWith('catalog.json') ? 'no-cache' : 'public, max-age=31536000, immutable' });
  for (let i = 0; i < b.length && !req.socket.destroyed; i += 65536) {
    res.write(b.subarray(i, i + 65536));
    if (ctl.kbps) await wait(65536 / ctl.kbps);
  }
  res.end();
}).listen(port, () => console.log(`recitations on ${port}`));
