// The 3D scenes: the lathe from its CAD, moved by the recorded LinuxCNC run, and the part.
import { Piece, Stock } from './bar.js';
import { chipShape, chipTable, flying } from './chips.js';
import { lightCurtain } from './curtain.js';
import { radiusAt } from './profile.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a + (b - a) * k;
const get = (u, how = 'json') => fetch(u).then(r => { if (!r.ok) throw Error(u); return r[how](); });

const BRASS = { color: 0xf3cd7c, metalness: 1, roughness: 0.27 };
// looks only: which bodies shine; every other finish comes with the CAD
const BRIGHT = /rail|screw|ball|chuck|turret_disc|spindle_shaft|quill|nut|bar$|arm|dial_ring|name_plate|^t:(wedge|shaft|tool)/;
const GLOSS = /glass|bezel|balls|knob|stop_button/;

const TURRET = 0.4;          // s shown for one tool change; the run changes tools at once
// cameras: from, to, what they look at (from the middle of the part, or from its front face), angle
const VIEWS = {
  wide: [V(175, 120, 250), V(135, 95, 235), V(4, 3, 0), 26],
  close: [V(80, 62, 132), V(58, 70, 124), V(8, 2, 0), 26],
  finish: [V(100, 50, 215), V(20, 74, 200), V(4, 1, 0), 24],
  thread: [V(62, 48, 104), V(44, 58, 98), V(9, 3, 0), 26],
  mouth: [V(92, 120, 150), V(62, 126, 142), V(-6, 0, 0), 25],
  off: [V(40, 105, 215), V(85, 95, 190), V(2, -4, 0), 26],
};

// a short piece of chip, curled across its width (x: width, the arc lies in y and z)
function curl({ width, thickness, length }) {
  const R = Math.max(0.9, length * 0.45), a = length / R, N = 7, pos = [], idx = [];
  for (let j = 0; j <= N; j++) { const w = -a / 2 + a * j / N; for (const r of [R, R - thickness]) for (const x of [-width / 2, width / 2]) pos.push(x, r * Math.sin(w), r * Math.cos(w) - R); }
  const quad = (p, q, r, s) => idx.push(p, q, r, q, s, r);
  for (let j = 0; j < N; j++) { const p = j * 4, q = p + 4; quad(p, p + 1, q, q + 1); quad(p + 2, q + 2, p + 3, q + 3); quad(p, q, p + 2, q + 2); quad(p + 1, p + 3, q + 1, q + 3); }
  quad(0, 2, 1, 3); quad(N * 4, N * 4 + 1, N * 4 + 2, N * 4 + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  return flat;
}

export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    r.setSize(1920, 1080, false);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture;
    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 5, 9000);
  }

  async load() {
    const [part, lathe, cut, mesh, stock, motion, threads, scan] = await Promise.all([
      get('/work/part/part.json'), get('/work/lathe/lathe.json'), get('/work/part/cut.json'),
      get('/work/lathe/lathe.bin', 'arrayBuffer'), get('/work/part/stock.bin', 'arrayBuffer'), get('/work/part/motion.bin', 'arrayBuffer'),
      get('/work/part/threads.bin', 'arrayBuffer'), get('/work/part/scan.json')]);
    this.cut = cut; this.info = lathe; this.scan = scan;
    this.stock = new Stock(cut, new Float32Array(stock), new Float32Array(threads)); this.motion = new Float32Array(motion);
    this.chipTable = chipTable(cut, this.motion);
    this.operations = part.operations;
    this.screen = await new THREE.TextureLoader().loadAsync('/work/shots/gui/start/00000.jpg');
    this.screen.colorSpace = THREE.SRGBColorSpace;
    this.screen.anisotropy = 8;
    this.buildLathe(lathe, new Float32Array(mesh));
    this.buildTurned();
  }

  set(at, to, fov = 30) {
    this.camera.fov = fov; this.camera.position.copy(at); this.camera.lookAt(to); this.camera.updateProjectionMatrix();
  }

  studio(floorY, size, back = 0x15191e, ground = 0x23282e) {
    const s = new THREE.Scene();
    s.background = new THREE.Color(back);
    s.fog = new THREE.Fog(back, size * 3.2, size * 8);
    s.environment = this.env; s.environmentIntensity = 0.55;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(size * 12, 64), new THREE.MeshStandardMaterial({ color: ground, roughness: 0.62, metalness: 0.1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = floorY; floor.receiveShadow = true;
    s.add(floor);
    const key = new THREE.DirectionalLight(0xfff1dd, 2.6), rim = new THREE.DirectionalLight(0x9fc3ff, 1.5);
    key.position.set(-0.7 * size, 1.5 * size, 1.1 * size); rim.position.set(1.2 * size, 0.9 * size, -1.3 * size);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = size * 0.0006;
    Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: size * 5 });
    s.add(key, rim);
    s.userData = { key, floor };
    return s;
  }

  // ---- the lathe ------------------------------------------------------------------------
  buildLathe(info, data) {
    const a = info.slant_deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    // the lathe's X (radial), Y, Z (spindle) in the picture: Z to the right, up is up
    const frame = new THREE.Group();
    frame.matrixAutoUpdate = false;
    frame.matrix.makeBasis(V(0, s, -c), V(0, c, s), V(1, 0, 0));
    const g = this.g = Object.fromEntries(['static', 'spindle', 'z', 'x', 'turret', 'disc', 'lid'].map(n => [n, new THREE.Group()]));
    frame.add(g.static, g.spindle, g.z, g.lid); g.z.add(g.x); frame.add(g.turret); g.turret.add(g.disc);
    g.lid.position.set(info.hinge.x, info.hinge.y, 0);
    this.stretched = []; this.bodies = {};
    let low = 0;
    // bodies that look and move alike become one mesh
    const batches = new Map();
    for (const b of info.bodies) {
      const glass = b.opacity < 1, look = GLOSS.test(b.name) ? 'gloss' : BRIGHT.test(b.name) ? 'bright' : 'paint';
      const alone = b.stretch || b.name === 'chuck' || /^scan|^lid|window|name_plate|glass/.test(b.name);
      const key = alone ? b.name : [b.moves, b.color, look].join();
      if (!batches.has(key)) batches.set(key, { b, look, glass, alone, ranges: [] });
      batches.get(key).ranges.push(b);
    }
    for (const { b, look, glass, alone, ranges } of batches.values()) {
      const n = ranges.reduce((q, r) => q + r.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      let k = 0;
      for (const r of ranges) for (let i = r.start; i < r.start + r.count; i++, k++) for (let j = 0; j < 3; j++) { pos[k * 3 + j] = data[i * 6 + j]; nor[k * 3 + j] = data[i * 6 + 3 + j]; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      const m = new THREE.MeshPhysicalMaterial({ color: b.color, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
      if (look === 'bright') { m.metalness = 0.9; m.roughness = 0.32; }
      if (look === 'gloss') { m.roughness = 0.12; m.clearcoat = 1; }
      if (glass) { m.transparent = true; m.opacity = Math.min(b.opacity, 0.3); m.depthWrite = false; m.roughness = 0.05; }
      if (b.name === 'scan_beam') {
        // Replace the CAD clearance volume with the light in the actual scan plane.
        this.bodies.scan_beam = lightCurtain();
        // scanner_head.yaml mounts the transmitter on machine −X.
        this.bodies.scan_beam.rotation.y = Math.PI;
        frame.add(this.bodies.scan_beam);
        continue;
      }
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = !glass; mesh.receiveShadow = !glass;
      if (b.moves === 'lid') mesh.position.set(-info.hinge.x, -info.hinge.y, 0);
      g[b.moves].add(mesh);
      if (alone) this.bodies[b.name] = mesh;
      if (b.stretch) this.stretched.push({ mesh, ...b.stretch });
      if (b.moves === 'static') for (let i = 0; i < n; i += 9) low = Math.min(low, s * pos[i * 3] + c * pos[i * 3 + 1]);
    }
    // the machine's screen shows IntuiGUI, as recorded
    const glass = this.bodies.display_glass;
    if (glass) {
      const p = glass.geometry.attributes.position, box = new THREE.Box3().setFromBufferAttribute(p), size = box.getSize(V(0, 0, 0)), uv = new Float32Array(p.count * 2);
      // Z runs along the screen; what is up on it runs along the longer of the other two
      const up = size.x > size.y ? 'x' : 'y', get = { x: q => p.getX(q), y: q => p.getY(q) }[up];
      for (let q = 0; q < p.count; q++) { uv[q * 2] = (p.getZ(q) - box.min.z) / size.z; uv[q * 2 + 1] = (get(q) - box.min[up]) / size[up]; }
      glass.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      glass.material = new THREE.MeshBasicMaterial({ map: this.screen, toneMapped: false, side: THREE.DoubleSide });
      glass.castShadow = false;
    }
    this.shop = this.studio(low, 1000);
    this.shop.add(frame);
    this.frame = frame;

    // the bar in the chuck, its shape taken from the run; the part is a piece of its own, which
    // falls once it is cut through
    const { bins, z0, dz, length, bar: R } = this.cut, last = this.stock.outer(this.cut.frames - 1), hole = this.stock.inner(this.cut.frames - 1);
    this.brass = new THREE.MeshPhysicalMaterial({ ...BRASS, side: THREE.DoubleSide });
    const section = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.25, roughness: 0.75, side: THREE.DoubleSide });
    let split = Math.round((-length - z0) / dz);
    while (split > 0 && last[split] > hole[split] + 0.01) split--;
    this.split = split;
    this.left = new Piece(this.stock, 0, split, this.brass, section, z => this.toLathe(z));
    this.turned = new Piece(this.stock, split, bins - 1, this.brass, section, z => this.toLathe(z));
    frame.add(this.left.group, this.turned.group);
    // from which picture on the part is free
    this.free = 0;
    while (this.free < this.cut.frames && this.stock.outer(this.free)[split] > this.stock.inner(this.free)[split] + 0.01) this.free++;
    const inJaws = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 60, 72), this.brass);
    inJaws.rotation.x = Math.PI / 2;
    inJaws.position.z = this.toLathe(z0) - 30;
    frame.add(inJaws);

    // against gravity, in the lathe's frame
    this.up = [s, c, 0];
    this.chipLooks = new THREE.MeshStandardMaterial({ ...BRASS, roughness: 0.3, side: THREE.DoubleSide });
    this.chips = new Map(); this.frameGroup = frame;

    // jaws turning too fast to see: the room they sweep, between solid and air
    const chuck = this.bodies.chuck;
    if (chuck) {
      const p = chuck.geometry.attributes.position, at = q => Math.hypot(p.getX(q), p.getY(q));
      let body = 0, wide = 0, step = 0;
      for (let q = 0; q < p.count; q++) body = Math.max(body, at(q));
      let end = 0;
      for (let q = 0; q < p.count; q++) if (at(q) > body - 1) end = Math.max(end, p.getZ(q));
      for (let q = 0; q < p.count; q++) if (p.getZ(q) > end + 1) { wide = Math.max(wide, at(q)); }
      for (let q = 0; q < p.count; q++) if (at(q) > wide - 1 && p.getZ(q) < info.jaw_z - 1) step = Math.max(step, at(q) < body - 1 ? p.getZ(q) : 0);
      const ring = (r, from, to, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, to - from, 96), mat); m.rotation.x = Math.PI / 2; m.position.z = (from + to) / 2; return m; };
      const steel = chuck.material.clone(), haze = chuck.material.clone();
      Object.assign(haze, { transparent: true, opacity: 0.3, depthWrite: false });
      this.blur = new THREE.Group();
      this.blur.add(ring(body, 0, end, steel), ring(wide, end, Math.max(end + 1, step), haze), ring(R + 13.5, end, info.jaw_z, haze));
      frame.add(this.blur); this.blur.visible = false;
    }
  }

  // part Z -> Z from the spindle nose: the controller's zero is 100 mm in front of the jaws
  toLathe(z) { return z + this.cut.g54 + 100 + this.info.jaw_z; }

  // the turret station of a tool: its own, else (another tool set) one that holds the same kind
  station(tool) {
    const at = f => this.info.stations.findIndex(s => s && f(s)), own = at(s => s.t === tool);
    if (own >= 0) return own;
    const kind = this.operations.find(o => o.tool === tool)?.kind ?? '';
    return Math.max(0, at(s => s.kind === (/part|groov/i.test(kind) ? 'parting' : /thread/i.test(kind) ? 'threading' : 'turning')));
  }

  // the turret station at `time`, on its way from one to the next just after a tool change
  index(time, tool) {
    const i = Math.min(this.cut.frames - 1, Math.floor(time / this.cut.step)), W = 6;
    let from = i;
    while (from > 0 && i - from < TURRET / this.cut.step && this.motion[from * W + 2] === tool) from--;
    const before = this.motion[from * W + 2], to = this.station(tool);
    if (!before || before === tool) return to;
    const a = this.station(before), way = ((to - a + 12) % 8) - 4;
    return a + way * smooth((time - (from + 1) * this.cut.step) / TURRET);
  }

  // everything on the machine at `time` seconds of the run
  pose(time, { open = false, chips = true, slow = false } = {}) {
    const f = Math.min(this.cut.frames - 1.001, Math.max(0, time / this.cut.step)), i = Math.floor(f), k = f - i, m = this.motion, W = 6;
    const at = j => mix(m[i * W + j], m[(i + 1) * W + j], k), x = at(0), z = this.toLathe(0) - this.cut.g54 + at(1);
    let next = i;
    while (!m[next * W + 2] && next < this.cut.frames - 1) next++;
    const tool = m[next * W + 2] || 1, n = this.index(time, tool), tip = this.info.stations[this.station(tool)].tip;
    const turns = at(3), fast = Math.abs(at(4)) / 60;
    this.slides(x + tip[0] - this.info.tip_r, z - tip[1], n);
    this.turnBar(i, turns, open);
    this.throwChips(chips ? time : null);
    // free, the part keeps turning and falls
    const free = Math.max(0, time - this.free * this.cut.step), g = this.turned.group;
    g.position.set(-this.up[0] * 4905 * free * free, -this.up[1] * 4905 * free * free, 0);
    this.g.spindle.rotation.z = turns * 2 * Math.PI;
    if (this.blur) { this.blur.visible = !slow && fast > 2; this.bodies.chuck.visible = !this.blur.visible; }
    const row = this.chipTable.rows[this.chipTable.rowOf[Math.min(this.cut.frames - 1, i + 1)]];
    const op = this.cut.operations.findLast(o => o.from <= time + 0.05) ?? this.cut.operations[0];
    return { x, z, tool, op, rpm: Math.abs(at(4)), row };
  }

  slides(x, z0, station) {
    const p = this.info.pose, g = this.g;
    g.z.position.z = z0 - p.z; g.x.position.x = x - p.x;
    g.turret.position.set(x + this.info.tip_r, 0, z0);
    g.disc.rotation.z = -station * Math.PI / 4;
    for (const s of this.stretched) {
      const j = s.axis, by = j === 'z' ? z0 - p.z : x - p.x, k = (s.free + by - s.fixed) / (s.free - s.fixed);
      s.mesh.scale[j] = k; s.mesh.position[j] = s.fixed * (1 - k);
    }
  }

  turnBar(i, turns, open) {
    this.left.update(i, turns, open); this.turned.update(i, turns, open);
    this.now = { i, turns };
  }

  // the chips in the air, from the run (chips.js)
  throwChips(time) {
    for (const c of this.chips.values()) c.count = 0;
    if (time === null) return;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), axis = V(0, 0, 0), jaw = this.toLathe(0) - this.cut.g54 - 100;
    flying(this.chipTable, this.cut, this.motion, time, this.up, (z, part) => part ? this.toLathe(z) : z - this.cut.g54 + this.toLathe(0), c => {
      if (Math.hypot(...c.p) > 420 || c.p[2] < jaw - 60) return;
      const w = Math.max(0.1, Math.round(c.row.width * 5) / 5), h = Math.max(0.04, Math.round(c.row.h * 25) / 25), key = `${w} ${h}`;
      let mesh = this.chips.get(key);
      if (!mesh) {
        mesh = new THREE.InstancedMesh(curl(chipShape({ width: w, h }, 1)), this.chipLooks, 1500);
        mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true;
        this.chips.set(key, mesh); this.frameGroup.add(mesh);
      }
      if (mesh.count >= 1500) return;
      axis.set(...c.axis).normalize(); Q.setFromAxisAngle(axis, c.spin * c.age + c.n);
      mesh.setMatrixAt(mesh.count++, M.compose(V(...c.p), Q, V(1, c.size, c.size)));
    });
    for (const c of this.chips.values()) c.instanceMatrix.needsUpdate = true;
  }

  // the run's time shown at t seconds of a scene: slow motion from a point of the operation, or
  // the stretch between two points in the scene's length. `rate` is run seconds per film second.
  clock(scene, t) {
    const ops = this.cut.operations.filter(o => o.kind === scene.op);
    if (!ops.length) throw Error(`the run has no operation "${scene.op}": ${this.cut.operations.map(o => o.kind)}`);
    const o = ops[Math.min(scene.nth ?? 0, ops.length - 1)], span = o.to - o.from, [a, b] = scene.part ?? [0, 1];
    if (scene.slow) return { time: (scene.free ? this.free * this.cut.step - 0.02 : o.from + span * a) + t / scene.slow, rate: 1 / scene.slow, op: o };
    const from = o.from + span * a - 0.15, to = o.from + span * b + 0.1;
    return { time: mix(from, to, t / scene.s), rate: (to - from) / scene.s, op: o };
  }

  lathe(scene, t) {
    const b = this.bodies, inside = scene.view !== 'reveal', k = t / scene.s, key = this.shop.userData.key, scanning = scene.view === 'scan';
    for (const n of ['lid', 'window', 'window_frame', 'name_plate', 'lid_bar', 'lid_balls']) if (b[n]) b[n].visible = !inside;
    for (const n in b) if (n.startsWith('scan')) b[n].visible = !inside || scanning;
    if (b.scan_beam) b.scan_beam.visible = scanning;
    if (this.glow) this.glow.visible = scanning;
    this.turned.group.position.set(0, 0, 0);
    const part = this.toLathe(0), mid = this.toLathe(-this.cut.length / 2);
    // close up, the machine behind the cut sinks into the dark
    Object.assign(this.shop.fog, scanning ? { near: 420, far: 1500 } : scene.view === 'tools' ? { near: 420, far: 1300 } : inside ? { near: 230, far: 900 } : { near: 3200, far: 8000 });
    this.shop.environmentIntensity = inside ? 0.34 : 0.55;
    this.renderer.toneMappingExposure = inside ? 0.86 : 0.95;
    const light = (size, to) => { Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size }); key.shadow.camera.updateProjectionMatrix(); key.target.position.copy(to); key.position.copy(to).add(V(-420, 900, 760)); key.target.updateMatrixWorld(); };
    let hud = null;

    if (scene.view === 'reveal') {
      this.pose(0, { chips: false }); this.slides(55, 300, 2);
      this.g.spindle.rotation.z = 0.5;
      this.g.lid.rotation.z = -smooth((k - 0.52) / 0.36) * 78 * Math.PI / 180 * (this.lidSign ?? 1);
      const a = mix(-0.62, 0.30, smooth(k)), d = mix(2700, 2250, smooth(k)), c = V(180, 60, 0);
      this.set(V(c.x + Math.sin(a) * d, c.y + mix(420, 900, smooth((k - .3) / .6)), c.z + Math.cos(a) * d), c.add(V(-190, 45, 0)), 27);
      light(760, V(180, 0, 0));
    } else if (scene.view === 'tools') {
      // every tool of the turret comes to the work once
      const order = this.info.stations.filter(Boolean).map(o => o.t), q = Math.min(order.length - 1e-6, k * order.length), n = Math.floor(q), f = q - n;
      const at = o => this.station(order[o]), a = at(Math.max(0, n - 1)), way = n ? ((at(n) - a + 12) % 8) - 4 : 0;
      this.pose(0, { chips: false });
      this.slides(34, part + 62, a + way * smooth(f / 0.45));
      const c = V(part + 60, 78, -78);
      this.set(V(part - 60 + 40 * k, 175, 330), c, 34);
      light(300, c);
      hud = { tool: order[n], name: this.info.stations[at(n)].kind, count: [n + 1, order.length] };
    } else if (scanning) {
      // the scanner's own pace: the part turns while the beam runs along it, both sped up alike
      const from = this.cut.operations.findLast(o => !/part/i.test(o.kind)).to, i = Math.min(this.cut.frames - 1, Math.ceil(from / this.cut.step) + 2);
      const push = smooth(k / .36), beam = mix(part + 7, this.toLathe(-this.cut.length), smooth((k - .2) / .74));
      this.throwChips(null);
      const turns = t * 0.7;
      this.turnBar(i, turns, false);
      this.g.spindle.rotation.z = turns * 2 * Math.PI;
      if (this.blur) { this.blur.visible = false; this.bodies.chuck.visible = true; }
      const bin = Math.round((beam - part - this.cut.z0) / this.cut.dz), r = this.stock.radius(i, bin, Math.PI / 2, turns), on = smooth((k - .1) / .1) * (1 - smooth((k - .95) / .05));
      b.scan_beam.position.z = beam;
      b.scan_beam.material.uniforms.power.value = on;
      b.scan_beam.material.uniforms.radius.value = r;
      // where the light ends on the brass: the side towards the transmitter, up to the edge
      if (!this.glow) { this.glow = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x9dffb0, toneMapped: false, transparent: true, side: THREE.DoubleSide })); this.glow.frustumCulled = false; this.frame.add(this.glow); }
      this.glow.visible = r > 0.5 && on > 0.02;
      if (this.glow.visible) {
        const pos = [], idx = [], end = Math.PI + Math.asin(Math.min(1, 8 / r));
        for (let j = 0; j <= 48; j++) { const w = Math.PI / 2 + (end - Math.PI / 2) * j / 48; for (const e of [-0.22, 0.22]) pos.push((r + 0.03) * Math.cos(w), (r + 0.03) * Math.sin(w), beam + e); if (j) { const q = 2 * j; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); } }
        this.glow.geometry.dispose(); this.glow.geometry = new THREE.BufferGeometry();
        this.glow.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.glow.geometry.setIndex(idx);
        this.glow.material.opacity = 0.9 * on;
      }
      this.slides(65, beam - this.info.beam_dz, this.station(this.motion[2] || 1));
      const aim = V(mid + 26, 6, 0);
      this.set(aim.clone().add(V(135 + 42 * push, 234 - 139 * push, 382 - 218 * push)), aim, 32);
      light(260, V(mid, 0, 0));
      hud = { beam: beam - part, on };
    } else {
      const { time, rate, op } = this.clock(scene, t), at = this.pose(time, { open: scene.open, slow: rate < 0.2 });
      const [p, q, to, fov] = VIEWS[scene.view], base = V(scene.view === 'mouth' ? part : mid, 0, 0);
      this.set(p.clone().lerp(q, smooth(k)).add(base), to.clone().add(base), fov);
      light(170, base);
      hud = { ...at, op, rate, name: this.operations.find(o => o.tool === op.tool).tool_name };
    }
    this.renderer.render(this.shop, this.camera);
    return hud;
  }

  // ---- the finished parts, as the run left them -------------------------------------------
  buildTurned() {
    const i = this.free > 0 && this.free < this.cut.frames ? this.free : this.cut.frames - 1;
    this.turned.update(i, 0, false);
    const g = this.turned.mesh.geometry.clone(), L = this.length = this.cut.length;
    // standing on its front face would hide the thread: it stands on the wide end
    g.translate(0, 0, L - this.toLathe(0)); g.rotateX(-Math.PI / 2);
    const s = this.tray = this.studio(0, 210, 0x12161a, 0x1b2026);
    s.fog.near = 300; s.fog.far = 850; s.environmentIntensity = 0.8;
    const brass = new THREE.MeshPhysicalMaterial({ ...BRASS, roughness: 0.22, side: THREE.DoubleSide });
    const put = (x, z, turn) => { const p = new THREE.Mesh(g, brass); p.position.set(x, 0, z); p.rotation.y = turn; p.castShadow = p.receiveShadow = true; s.add(p); return p; };
    put(0, 0, 0);
    for (let q = 1; q < 28; q++) { const row = Math.floor((q - 1) / 9), col = (q - 1) % 9 - 4; put(col * 40 + (row % 2) * 20, -52 - row * 42, q); }
  }

  finished(t, s) {
    const k = smooth(t / s), a = mix(-0.5, 0.35, k), d = mix(105, 205, k), c = V(0, this.length * 0.46, 0);
    this.set(V(Math.sin(a) * d, mix(58, 92, k), Math.cos(a) * d), c.add(V(mix(-10, -14, k), mix(-3, 2, k), 0)), 28);
    this.renderer.toneMappingExposure = 1;
    this.renderer.render(this.tray, this.camera);
  }

  // ---- the part alone -------------------------------------------------------------------
  buildPart() {
    const L = this.length = this.cut.length, pts = [];
    for (const [z, r] of this.outline) pts.push(new THREE.Vector2(r, z + L));
    this.profile = pts;
    this.whole = this.revolved(2 * Math.PI, 160);
    this.base = Math.max(...pts.map(p => p.x));

    // CAD
    this.cadScene = this.studio(0, 70, 0x14181d, 0x1d2228);
    this.cadScene.fog.near = 260; this.cadScene.fog.far = 700;
    const grid = new THREE.GridHelper(400, 80, 0x3a4149, 0x2a3037);
    grid.position.y = 0.02; this.cadScene.add(grid);
    const blue = new THREE.MeshPhysicalMaterial({ color: 0x9fb4cc, roughness: 0.42, metalness: 0.15, side: THREE.DoubleSide });
    this.solid = new THREE.Mesh(this.whole, blue); this.solid.castShadow = this.solid.receiveShadow = true;
    const face = new THREE.Shape([new THREE.Vector2(0, L), ...pts, new THREE.Vector2(0, 0)].reverse());
    this.section = new THREE.Mesh(new THREE.ShapeGeometry(face), new THREE.MeshBasicMaterial({ color: 0xe0ac4a, side: THREE.DoubleSide, transparent: true }));
    const loop = [new THREE.Vector2(0, L), ...pts, new THREE.Vector2(0, 0), new THREE.Vector2(0, L)].map(p => V(p.x, p.y, 0));
    const path = new THREE.CurvePath();
    for (let i = 1; i < loop.length; i++) if (loop[i].distanceTo(loop[i - 1]) > 1e-6) path.add(new THREE.LineCurve3(loop[i - 1], loop[i]));
    this.wire = path.getSpacedPoints(400);
    this.wireMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffc85c }));
    this.cadScene.add(this.solid, this.section, this.wireMesh);

    // the finished pawns on a board
    const s = this.boardScene = this.studio(-6, 210, 0x14110f, 0x1a1613);
    s.fog.near = 330; s.fog.far = 900; s.environmentIntensity = 0.75;
    const SQ = 38;
    this.sq = SQ;
    const box = new THREE.BoxGeometry(SQ, 6, SQ), light = [], dark = [];
    for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) ((i + j) & 1 ? light : dark).push([i, j]);
    for (const [cells, color] of [[light, 0xcdb48c], [dark, 0x4a2f20]]) {
      const m = new THREE.InstancedMesh(box, new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 }), cells.length);
      cells.forEach(([i, j], n) => m.setMatrixAt(n, new THREE.Matrix4().makeTranslation((i + .5) * SQ, -3, (j + .5) * SQ)));
      m.receiveShadow = true; s.add(m);
    }
    const brass = new THREE.MeshPhysicalMaterial({ ...BRASS, roughness: 0.2 });
    // eight of them in a row, one already a square ahead
    for (let i = -4; i < 4; i++) {
      const p = new THREE.Mesh(this.whole, brass);
      p.position.set((i + .5) * SQ, 0, (i === 0 ? .5 : -.5) * SQ);
      p.castShadow = p.receiveShadow = true; s.add(p);
    }
  }

  revolved(angle, segments) {
    // smooth over the finely divided curves, sharp at real edges
    const pts = this.profile, g = new THREE.BufferGeometry(), pos = [], nor = [], idx = [], n = [];
    for (let i = 1; i < pts.length; i++) { const d = pts[i].clone().sub(pts[i - 1]); n.push(new THREE.Vector2(-d.y, d.x).normalize()); }
    const S = Math.max(2, Math.ceil(segments * angle / (2 * Math.PI)));
    for (let i = 1; i < pts.length; i++) {
      const own = n[i - 1], near = q => q && q.dot(own) > 0.92 ? q.clone().add(own).normalize() : own, ends = [near(n[i - 2]), near(n[i])];
      const o = pos.length / 3;
      for (const [e, p] of [pts[i - 1], pts[i]].entries()) for (let j = 0; j <= S; j++) {
        const w = angle * j / S, c = Math.cos(w), s = Math.sin(w);
        pos.push(p.x * c, p.y, p.x * s); nor.push(ends[e].x * c, ends[e].y, ends[e].x * s);
      }
      for (let j = 0; j < S; j++) { const a = o + j, b = a + S + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    return g;
  }

  revolve(t, s) {
    const k = t / s, drawn = smooth((k - 0.03) / 0.3), turned = smooth((k - 0.4) / 0.36), L = this.length;
    this.wireMesh.geometry.dispose();
    const n = Math.max(2, Math.round(this.wire.length * drawn));
    this.wireMesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(this.wire.slice(0, n), false, 'catmullrom', 0), n * 2, 0.13, 6);
    this.wireMesh.visible = k < 0.85;
    this.section.visible = drawn > 0.98 && turned < 1;
    this.section.material.opacity = 0.55 * smooth((k - 0.33) / 0.06);
    this.solid.visible = turned > 0.002;
    if (this.solid.visible) { if (this.solid.geometry !== this.whole) this.solid.geometry.dispose(); this.solid.geometry = turned < 1 ? this.revolved(turned * 2 * Math.PI, 160) : this.whole; }
    const a = mix(0.1, 0.75, smooth(k));
    this.set(V(Math.sin(a) * 125 + 0, L * 0.5 + mix(8, 46, smooth(k)), Math.cos(a) * 125), V(-9 * Math.cos(a), L * 0.44, 9 * Math.sin(a)), 28);
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.render(this.cadScene, this.camera);
  }

  scanDetail(t, s) {
    if (!this.detail) {
      const scene = this.detail = this.studio(-10, 100);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 10, 64),
        new THREE.MeshStandardMaterial({ color: 0x29323a, metalness: .7, roughness: .4 }));
      stand.position.y = -5;
      scene.add(stand);
      const pawn = new THREE.Mesh(this.whole, new THREE.MeshStandardMaterial(BRASS));
      pawn.castShadow = true;
      const head = this.head = new THREE.Group();
      const sheet = this.sheet = lightCurtain();
      head.add(sheet);
      // A section through the two window faces, looking down the spindle.
      for (const sign of [-1, 1]) {
        const housing = new THREE.Mesh(new RoundedBoxGeometry(16, 80, 12, 3, 1.4),
          new THREE.MeshStandardMaterial({ color: 0x37434e, metalness: .6, roughness: .35 }));
        housing.position.set(sign * 74.6, 23, 0);
        const window = new THREE.Mesh(new THREE.BoxGeometry(.2, 64, 5),
          new THREE.MeshStandardMaterial({ color: 0x10251a, roughness: .15 }));
        window.position.set(sign * 66.6, 23.5, 0);
        head.add(housing, window);
        for (const y of [-12, 58]) {
          const screw = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, .35, 24),
            new THREE.MeshStandardMaterial({ color: 0x818991, metalness: .8, roughness: .35 }));
          screw.rotation.x = Math.PI / 2;
          screw.position.set(sign * 74.6, y, 6);
          const socket = new THREE.Mesh(new THREE.CircleGeometry(.76, 6),
            new THREE.MeshBasicMaterial({ color: 0x171b21 }));
          socket.position.copy(screw.position);
          socket.position.z += .19;
          head.add(screw, socket);
        }
      }
      head.rotation.x = -Math.PI / 2;
      scene.add(pawn, head);
    }
    const z = mix(3, -this.length + 2, smooth(t / s));
    this.head.position.y = this.length + z;
    this.sheet.material.uniforms.radius.value = radiusAt(this.outline, z);
    this.set(V(-31, 155, 151), V(0, 20, -12), 31);
    this.renderer.toneMappingExposure = 1;
    this.renderer.render(this.detail, this.camera);
  }

  pawns(t, s) {
    const k = smooth(t / s * 0.9 + 0.05), a = mix(-0.55, 0.12, k), q = this.sq, c = V(q / 2, 17, q / 2);
    const d = mix(118, 190, k);
    this.set(V(c.x + Math.sin(a) * d, mix(26, 62, k), c.z + Math.cos(a) * d), c.clone().add(V(-mix(20, 26, k), mix(3, -3, k), 0)), 28);
    this.renderer.toneMappingExposure = 1;
    this.renderer.render(this.boardScene, this.camera);
  }
}
