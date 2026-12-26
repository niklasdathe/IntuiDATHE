// The 3D scenes: the lathe from its CAD, moved by the recorded LinuxCNC run, and the part.
import { lightCurtain } from './curtain.js';
import { radiusAt } from './profile.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a + (b - a) * k;
const rand = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const get = (u, how = 'json') => fetch(u).then(r => { if (!r.ok) throw Error(u); return r[how](); });

const BRASS = { color: 0xf3cd7c, metalness: 1, roughness: 0.27 };
// looks only: which bodies shine; every other finish comes with the CAD
const BRIGHT = /rail|screw|ball|chuck|turret_disc|spindle_shaft|quill|nut|bar$|arm|dial_ring|name_plate|^t:(wedge|shaft|tool)/;
const GLOSS = /glass|bezel|balls|knob|stop_button/;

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
    const [part, lathe, cut, mesh, stock, motion] = await Promise.all([
      get('/work/part/part.json'), get('/work/lathe/lathe.json'), get('/work/part/cut.json'),
      get('/work/lathe/lathe.bin', 'arrayBuffer'), get('/work/part/stock.bin', 'arrayBuffer'), get('/work/part/motion.bin', 'arrayBuffer')]);
    this.outline = (part.finished ?? part.profile).outer.map(p => [p.z, p.r]);
    this.cut = cut; this.info = lathe;
    this.stock = new Float32Array(stock); this.motion = new Float32Array(motion);
    this.operations = part.operations;
    this.screen = await new THREE.TextureLoader().loadAsync('/work/shots/gui/start/00000.jpg');
    this.screen.colorSpace = THREE.SRGBColorSpace;
    this.screen.anisotropy = 8;
    this.buildLathe(lathe, new Float32Array(mesh));
    this.buildPart();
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
      const alone = b.stretch || /^scan|^lid|window|name_plate|glass/.test(b.name);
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

    // the bar in the chuck, its shape taken from the run
    const SEG = 72, N = this.cut.bins;
    this.seg = SEG; this.rows = N + 1;
    this.barGeo = new THREE.BufferGeometry();
    this.barGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.rows * SEG * 3), 3));
    this.barGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.rows * SEG * 3), 3));
    const index = [];
    for (let i = 0; i < this.rows - 1; i++) for (let j = 0; j < SEG; j++) { const p = i * SEG + j, q = i * SEG + (j + 1) % SEG; index.push(p, q, p + SEG, q, q + SEG, p + SEG); }
    this.barGeo.setIndex(index);
    this.brass = new THREE.MeshPhysicalMaterial({ ...BRASS, side: THREE.DoubleSide });
    this.bar = new THREE.Mesh(this.barGeo, this.brass);
    this.bar.castShadow = this.bar.receiveShadow = true;
    this.bar.frustumCulled = false;
    frame.add(this.bar);
    const inJaws = new THREE.Mesh(new THREE.CylinderGeometry(this.cut.bar, this.cut.bar, 60, SEG), this.brass);
    inJaws.rotation.x = Math.PI / 2;
    inJaws.position.z = this.toLathe(this.cut.z0) - 30;
    frame.add(inJaws);

    // chips, thrown off the edge
    const chip = new THREE.TorusGeometry(1.1, 0.2, 5, 12, 4.4);
    this.chips = new THREE.InstancedMesh(chip, new THREE.MeshStandardMaterial({ ...BRASS, roughness: 0.35 }), 500);
    this.chips.frustumCulled = false; this.chips.castShadow = true;
    frame.add(this.chips);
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

  // everything on the machine at `time` seconds of the run
  pose(time) {
    const f = Math.min(this.cut.frames - 1.001, Math.max(0, time / this.cut.step)), i = Math.floor(f), k = f - i, m = this.motion;
    const at = j => mix(m[i * 5 + j], m[(i + 1) * 5 + j], k), x = at(0), z = at(1) + 100 + this.info.jaw_z, tool = m[i * 5 + 2] || m[(i + 40) * 5 + 2];
    const n = this.station(tool), tip = this.info.stations[n].tip;
    this.slides(x + tip[0] - this.info.tip_r, z - tip[1], n);
    this.turnBar(i);
    this.throwChips(time);
    return { x, z, tool };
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

  turnBar(i) {
    const { bins: N, z0, dz } = this.cut, S = this.seg, r = this.stock.subarray(i * N, (i + 1) * N);
    const pos = this.barGeo.attributes.position, nor = this.barGeo.attributes.normal;
    // the front end closes on the axis
    let last = N - 1;
    while (last > 0 && r[last] < 0.05) last--;
    for (let q = 0; q < this.rows; q++) {
      const e = Math.min(q, last), rad = q > last ? 0 : r[e], z = this.toLathe(z0 + e * dz);
      const a = r[Math.max(0, e - 1)], b = q > last ? 0 : r[Math.min(last, e + 1)], slope = q > last ? 1e3 : -(b - a) / (2 * dz), l = Math.hypot(1, slope);
      for (let j = 0; j < S; j++) {
        const w = j / S * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w), o = (q * S + j) * 3;
        pos.array[o] = rad * c; pos.array[o + 1] = rad * s; pos.array[o + 2] = z;
        nor.array[o] = c / l; nor.array[o + 1] = s / l; nor.array[o + 2] = slope / l;
      }
    }
    this.barRadii = r;
    pos.needsUpdate = nor.needsUpdate = true;
  }

  // chips leave where the bar is being cut, one every 12 ms of the film, and fall
  throwChips(time) {
    const { frames, step, bins, dz } = this.cut, m = this.motion, M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), rate = this.rate ?? 4, life = 0.75;
    const now = time / rate, every = 0.012;
    let n = 0;
    for (let b = Math.floor(now / every); b * every > now - life && b > 0 && n < 500; b--) {
      const born = b * every, i = Math.floor(born * rate / step), age = now - born;
      if (i < 1 || i >= frames - 1) continue;
      let gone = 0;
      for (let q = 0; q < bins; q += 4) gone += this.stock[(i - 1) * bins + q] - this.stock[(i + 1) * bins + q];
      if (gone * dz * 4 < 0.02) continue;
      const a = rand(b), c = rand(b + .3), d = rand(b + .7), up = 90 + 160 * a, out = 60 + 150 * c, side = -40 + 130 * d;
      // X up-and-back, Y up-and-front in the lathe's frame; gravity pulls along both
      const fall = -1500 * age * age / 2 * Math.SQRT1_2;
      E.set(age * 21 * a + b, age * 17 * c, age * 19 * d);
      M.compose(V(m[i * 5] + (up - out) * age * Math.SQRT1_2 + fall, (up + out) * age * Math.SQRT1_2 + fall, m[i * 5 + 1] + 100 + this.info.jaw_z + side * age), Q.setFromEuler(E), V(1, 1, 1).multiplyScalar(0.5 + 0.8 * d));
      this.chips.setMatrixAt(n++, M);
    }
    this.chips.count = n;
    this.chips.instanceMatrix.needsUpdate = true;
  }

  lathe(scene, t) {
    const b = this.bodies, inside = scene.view !== 'reveal', k = t / scene.s, key = this.shop.userData.key;
    for (const n of ['lid', 'window', 'window_frame', 'name_plate', 'lid_bar', 'lid_balls']) if (b[n]) b[n].visible = !inside;
    for (const n in b) if (n.startsWith('scan')) b[n].visible = scene.view !== 'rough' && scene.view !== 'finish' && scene.view !== 'partoff';
    if (b.scan_beam) b.scan_beam.visible = scene.view === 'scan';
    this.brass.color.set(BRASS.color);
    const jaw = this.info.jaw_z, part = this.toLathe(0), mid = this.toLathe(-this.cut.length / 2);
    // close up, the machine behind the cut sinks into the dark
    Object.assign(this.shop.fog, scene.view === 'scan' ? { near: 420, far: 1500 } : inside ? { near: 230, far: 900 } : { near: 3200, far: 8000 });
    this.renderer.toneMappingExposure = inside ? 0.72 : 0.95;
    const light = (size, to) => { Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size }); key.shadow.camera.updateProjectionMatrix(); key.target.position.copy(to); key.position.copy(to).add(V(-420, 900, 760)); key.target.updateMatrixWorld(); };

    if (scene.view === 'reveal') {
      this.chips.count = 0; this.rate = 1;
      this.pose(0); this.chips.count = 0; this.slides(55, 300, 2);
      this.g.lid.rotation.z = -smooth((k - 0.52) / 0.36) * 78 * Math.PI / 180 * (this.lidSign ?? 1);
      const a = mix(-0.62, 0.30, smooth(k)), d = mix(2700, 2250, smooth(k)), c = V(180, 60, 0);
      this.set(V(c.x + Math.sin(a) * d, c.y + mix(420, 900, smooth((k - .3) / .6)), c.z + Math.cos(a) * d), c.add(V(-190, 45, 0)), 27);
      light(760, V(180, 0, 0));
    } else if (scene.view === 'scan') {
      this.turnBar(this.cut.operations.at(-1).from / this.cut.step | 0);
      this.chips.count = 0;
      // the beam runs along the finished part with the turret clear of it
      const push = smooth(k / .36);
      const beam = mix(part + 7, this.toLathe(-this.cut.length), smooth((k - .24) / .71));
      if (b.scan_beam) {
        const bin = Math.round((beam - part - this.cut.z0) / this.cut.dz);
        b.scan_beam.position.z = beam;
        b.scan_beam.material.uniforms.power.value = smooth((k - .12) / .12) * (1 - smooth((k - .94) / .06));
        b.scan_beam.material.uniforms.radius.value = this.barRadii[bin] ?? 0;
      }
      this.slides(65, beam - this.info.beam_dz, this.station(this.motion[2] || 1));
      const aim = V(mid + 8, 12, 0);
      this.set(aim.clone().add(V(135 + 42 * push, 234 - 139 * push, 382 - 218 * push)), aim, 32);
      light(260, V(mid, 0, 0));
    } else {
      const ops = this.cut.operations.filter(o => o.kind === scene.op), from = ops[0].from - 0.4, to = ops.at(scene.view === 'rough' ? 0 : -1).to + (scene.view === 'partoff' ? 0.35 : 0.2);
      this.rate = (to - from) / scene.s;
      this.pose(mix(from, to, k));
      const views = {
        rough: [V(mid + 175, 120, 250), V(mid + 135, 95, 235), V(mid + 4, 3, 0), 26],
        finish: [V(mid + 100, 50, 215), V(mid + 20, 74, 200), V(mid + 4, 1, 0), 24],
        partoff: [V(mid + 40, 105, 215), V(mid + 85, 95, 190), V(mid + 2, 0, 0), 25],
      }[scene.view];
      this.set(views[0].clone().lerp(views[1], smooth(k)), views[2], views[3]);
      light(170, V(mid, 0, 0));
    }
    // the chuck turns too fast for a camera; it is shown slowed down
    this.g.spindle.rotation.z = scene.view === 'reveal' ? 0.5 : t * (scene.view === 'scan' ? 0 : 11.3);
    this.renderer.render(this.shop, this.camera);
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
