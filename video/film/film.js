import { previewScenes } from './preview.js';
// The film as a function of time: draw(t) shows the picture at t seconds. render.js asks for
// one picture after another, so every render of the same material is the same film.
import { Stage } from './stage.js';
import { sketch } from './sketch.js';
import { sensorPicture } from './sensor.js';

const $ = id => document.getElementById(id);
const json = u => fetch(u).then(r => { if (!r.ok) throw Error(u); return r.json(); });
export const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const pad = n => String(n).padStart(5, '0');

const preview = new URLSearchParams(location.search).has('preview');
const story = await json('/story.json'), facts = preview ? {} : await json('/work/facts.json');
if (preview) {
  story.scenes = previewScenes(story.scenes);
}
const beat = 60 / story.bpm;
let at = 0;
for (const s of story.scenes) { s.from = at; s.s = s.beats * beat; at += s.s; }
const fill = t => t.replace(/\{(\w+)\}/g, (_, k) => { if (!(k in facts)) throw Error(`no fact ${k}`); return facts[k]; });

const shots = {};
for (const s of story.scenes) for (const n of [s.shot, ...(s.cards ?? []).map(c => c[0])]) if (n) shots[n] ??= await json(`/work/shots/${n}/shot.json`);
const stage = new Stage($('gl'));
if (preview) {
  const { previewProfile } = await import('./profile.js');
  stage.outline = previewProfile(await json('/assets/pawn.json'));
  stage.cut = { length: -stage.outline.at(-1)[0] };
  stage.buildPart();
} else await stage.load();
await Promise.all(['400 20px Inter', '700 20px Inter', '20px InterExt', '500 20px Caveat'].map(f => document.fonts.load(f, 'aµ')));

// one decoded picture per element; the same frame is not loaded twice
async function picture(img, name, frame) {
  const url = `/work/shots/${name}/${pad(frame)}.jpg`;
  if (img.dataset.url === url) return;
  img.dataset.url = url;
  img.src = url;
  await img.decode();
}
// a shot longer than its scene is sped up evenly, a shorter one holds its last frame
function frameOf(shot, t, seconds) {
  const own = shot.frames / shot.fps, rate = Math.max(1, own / (seconds - 0.25));
  return Math.min(shot.frames - 1, Math.floor(t * rate * shot.fps));
}

// in plain words: what each kind of tool of the standard set is for
const JOBS = { parting: 'Grooves and cuts off', boring: 'Bores to size', turning: 'Turns the outside', centre: 'Centres long parts', drill: 'Drills', threading: 'Threads outside', threading_in: 'Threads inside' };
const tool = n => `<b>${JOBS[n.name] ?? n.name}</b><span>T${n.tool}</span><span>${n.count.join(' of ')}</span>`;
// the numbers of the recorded run at this moment, and how fast its time passes here
function pace(rate) {
  if (rate < 0.9) return `Slow motion 1:${Math.round(1 / rate)}`;
  return rate < 1.15 ? 'Real time' : `${rate < 10 ? rate.toFixed(1).replace('.0', '') : Math.round(rate)} × faster`;
}
function cutting(n) {
  const chips = [`<span class="time">${pace(n.rate)}</span>`, `<span>T${n.op.tool}</span>`, `<span>${Math.round(n.rpm / 10) * 10} rpm</span>`];
  if (n.row && !/thread/i.test(n.op.kind)) chips.push(`<span>${n.row.feed.toFixed(2)} mm per turn</span>`);
  return `<b>${n.op.kind}</b>${chips.join('')}`;
}

const kinds = {
  async sketch(s, t) { show('paper'); sketch($('paper').getContext('2d'), stage.outline, t / s.s, preview); },
  async revolve(s, t) { show('gl'); stage.revolve(t, s.s); },
  async lathe(s, t) {
    show('gl');
    const now = stage.lathe(s, t);
    if (now?.name) { $('hud').hidden = false; $('hud').innerHTML = now.count ? tool(now) : cutting(now); }
    if (now && 'beam' in now) { $('sensor').hidden = false; $('sensor').style.opacity = ease((t - 0.8) / 0.5); sensorPicture($('sensor').getContext('2d'), stage.scan, stage.cut.length, now.beam, now.on); }
    if (s.facts) {
      $('facts').hidden = false;
      $('facts').innerHTML = s.facts.map((f, i) => { const k = ease((t - 1.6 - i * 0.55) / 0.45); return `<div style="opacity:${k};transform:translateX(${(k - 1) * 30}px)">${fill(f)}</div>`; }).join('');
    }
  },
  async curtain(s, t) { show('gl'); stage.scanDetail(t, s.s); },
  async pawn(s, t) { show('gl'); stage.pawns(t, s.s); },
  async parts(s, t) { show('gl'); stage.finished(t, s.s); },
  async app(s, t) {
    show('app');
    const shot = shots[s.shot], f = frameOf(shot, t, s.s), W = 1520, H = 855;
    await picture($('shot'), s.shot, f);
    // the zoom starts a little after the scene and keeps moving, so the picture never stands still
    const [z0, z1] = s.zoom ?? [1, 1], [ax, ay] = s.at ?? [0.5, 0.5], k = ease((t - 0.5) / Math.max(1, s.s - 1.2));
    const z = z0 + (z1 - z0) * k, ox = -(z - 1) * W * ax, oy = -(z - 1) * H * ay;
    $('shot').style.transform = `translate(${ox}px,${oy}px) scale(${z})`;
    const p = shot.pointer[f], k1 = W / shot.size[0] * z, x = ox + p[0] * k1, y = oy + p[1] * k1;
    $('hand').style.transform = `translate(${x - 5}px,${y - 3}px)`;
    let since = 99;
    for (let i = f; i >= Math.max(0, f - 14); i--) if (shot.pointer[i][2]) { since = f - i; break; }
    $('ring').style.transform = `translate(${x}px,${y}px) scale(${0.5 + since / 14})`;
    $('ring').style.opacity = Math.max(0, 1 - since / 14);
    if (s.checks) {
      $('checks').hidden = false;
      $('checks').innerHTML = s.checks.map((c, i) => { const k = ease((t - 0.7 - i * beat) / 0.35); return `<div style="opacity:${k};transform:translateX(${(1 - k) * 40}px)"><i></i>${fill(c)}</div>`; }).join('');
    }
  },
  async cards(s, t) {
    show('cards');
    const box = $('cards');
    if (!box.children.length) box.innerHTML = s.cards.map(c => `<div class="card"><div class="pic"><img></div><p>${c[1]}</p></div>`).join('');
    await Promise.all(s.cards.map(async ([name], i) => {
      const c = box.children[i], k = ease((t - 0.2 - i * beat * 0.5) / 0.45), shot = shots[name];
      c.style.opacity = k; c.style.transform = `translateY(${(1 - k) * 26}px)`;
      const [zoom, x, y] = s.cards[i][2] ?? [1.45, 0.4, 0.45], img = c.querySelector('img');
      img.style.transform = `scale(${zoom})`; img.style.transformOrigin = `${x * 100}% ${y * 100}%`;
      await picture(img, name, frameOf(shot, Math.max(0, t - i * beat * 0.5), s.s - 1));
    }));
  },
  async end(s, t) {
    show('end');
    const k = i => ease((t - 0.2 - i * beat) / 0.6), fade = (i, h) => h.replace('>', ` style="opacity:${k(i)}">`);
    $('end').innerHTML = fade(0, `<h1>${s.head}</h1>`) + fade(1, `<h2>${s.sub}</h2>`) + s.links.map(l => fade(3, `<p>${l}</p>`)).join('') + fade(4, `<small>${s.note}</small>`);
  },
};
const layers = ['gl', 'paper', 'app', 'cards', 'end'];
function show(name) { for (const l of layers) $(l).style.display = l === name ? '' : 'none'; }

window.duration = at;
window.scenes = story.scenes.map(s => ({ id: s.id, from: s.from, s: s.s }));
window.draw = async time => {
  const i = Math.max(0, story.scenes.findLastIndex(s => s.from <= time + 1e-6)), s = story.scenes[i], t = Math.max(0, time - s.from);
  for (const n of ['facts', 'hud', 'sensor', 'checks']) $(n).hidden = true;
  await kinds[s.kind](s, t);
  // pictures of the same kind of scene are cut, all others fade through the background
  const soft = n => n && !(n.kind === s.kind && ['lathe', 'app'].includes(s.kind));
  let o = 1;
  if (soft(story.scenes[i - 1]) || i === 0) o = Math.min(o, ease(t / 0.3));
  if (soft(story.scenes[i + 1]) || i === story.scenes.length - 1) o = Math.min(o, ease((s.s - t) / (s.kind === 'end' ? 0.9 : 0.22)));
  $('stage').style.opacity = o;
  const words = !['end', 'sketch'].includes(s.kind), k = Math.min(ease((t - 0.15) / 0.4), ease((s.s - t) / 0.2));
  $('words').style.opacity = words ? k : 0;
  $('words').style.transform = `translateY(${(1 - ease((t - 0.15) / 0.5)) * 18}px)`;
  $('words').classList.toggle('low', ['curtain', 'lathe', 'parts', 'pawn', 'revolve', 'sketch'].includes(s.kind));
  $('head').textContent = words ? fill(s.head) : '';
  $('sub').textContent = words ? fill(s.sub ?? '') : '';
  $('sub').style.opacity = ease((t - 0.55) / 0.4);
  $('shade').style.opacity = ['curtain', 'lathe', 'parts', 'pawn'].includes(s.kind) ? o : 0;
  $('tag').classList.toggle('top', s.kind === 'app');
  $('tag').textContent = s.tag ?? '';
  for (const n of ['hud', 'facts']) $(n).style.opacity = o;
  $('tag').style.opacity = Math.min(ease(t / 0.3), ease((s.s - t) / 0.2));
};
window.ready = true;
