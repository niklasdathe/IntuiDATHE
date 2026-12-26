// Renders the film's pictures: node render.js <video dir> <out dir> [from s] [to s] [step] [workers]
//   node render.js .. stills 40       one picture, at 40 s
//   node render.js .. frames          the whole film; pictures already there are kept
import { previewScenes } from './preview.js';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');

const preview = process.argv.includes('--preview');
const [root, out, from, to, step, jobs = 4] = process.argv.slice(2).filter(arg => arg !== '--preview');
const base = path.resolve(root), story = JSON.parse(fs.readFileSync(path.join(base, 'story.json')));
if (preview) story.scenes = previewScenes(story.scenes);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => {
  const f = path.join(base, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); r.end(d); });
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
fs.mkdirSync(out, { recursive: true });

const length = story.scenes.reduce((s, q) => s + q.beats, 0) * 60 / story.bpm;
const a = Number(from ?? 0), b = from === undefined ? length : Number(to ?? a), each = Number(step ?? 1 / story.fps);
const times = [];
for (let n = 0; a + n * each < b - 1e-6 || n === 0; n++) times.push(a + n * each);
// a browser each: pages of one browser would share one graphics process, and so one core
const launch = () => chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let next = 0, done = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.min(Number(jobs), times.length) }, async () => {
  const browser = await launch(), page = await browser.newPage({ viewport: { width: story.size[0], height: story.size[1] } });
  const wrong = new Promise((_, no) => page.on('pageerror', no));
  wrong.catch(() => {});
  page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/film/index.html${preview ? '?preview' : ''}`);
  await Promise.race([wrong, page.waitForFunction(() => window.ready, null, { timeout: 180000 })]);
  // each worker takes a run of pictures at a time: neighbours share what is loaded
  while (next < times.length) {
    const run = times.slice(next, next + 15), at = next;
    next += run.length;
    for (const [i, t] of run.entries()) {
      const file = path.join(out, `${String(at + i).padStart(5, '0')}.jpg`);
      if (fs.existsSync(file)) continue;
      await page.evaluate(t => window.draw(t), t);
      await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
      if (++done % 150 === 0) console.log(`${done} of ${times.length} pictures, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  }
  await browser.close();
}));
console.log(`${times.length} pictures in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
server.close();
