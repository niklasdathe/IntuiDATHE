// The bar as the run leaves it at one moment: outside, bore and threads, whole or cut open.
import * as THREE from 'three';

const TAU = 2 * Math.PI;

export class Stock {
  constructor(cut, stock, threads) {
    this.cut = cut; this.data = stock;
    this.threads = cut.threads.map(t => ({ ...t, data: threads }));
  }
  outer(i) { const n = this.cut.bins; return this.data.subarray(i * n, (i + 1) * n); }
  inner(i) { const n = this.cut.bins; return this.data.subarray((this.cut.frames + i) * n, (this.cut.frames + i + 1) * n); }
  // the threads as cut by picture i: radii by [angle on the part][bin]
  thread(i, internal) {
    const t = this.threads.find(q => q.internal === internal), k = t ? t.frames.findLastIndex(f => f <= i) : -1;
    return k < 0 ? null : { first: t.first, bins: t.bins, r: t.data.subarray(t.start + k * this.cut.turn * t.bins, t.start + (k + 1) * this.cut.turn * t.bins) };
  }
  // the outline seen from the side at angle w (rad, from the tool towards the turning way), after `turns`
  radius(i, bin, w, turns) {
    const r = this.outer(i)[bin] ?? 0, t = this.thread(i, false);
    if (!t || bin < t.first || bin >= t.first + t.bins) return r;
    return Math.min(r, around(t, bin - t.first, w, turns, this.cut.turn));
  }
}

// A thread stands still on the part; the part has turned by `turns`. Side n met the tool (w = 0)
// when the spindle stood at n / turn.
function around(t, b, w, turns, n) {
  let k = ((turns - w / TAU) * n) % n;
  if (k < 0) k += n;
  const a = Math.floor(k), f = k - a;
  return t.r[a * t.bins + b] * (1 - f) + t.r[((a + 1) % n) * t.bins + b] * f;
}

// One piece of the bar, from bin a to bin b, in lathe coordinates.
export class Piece {
  constructor(stock, a, b, material, face, toLathe) {
    Object.assign(this, { stock, a, b, toLathe, S: 96, rows: b - a + 3 });
    const { rows, S } = this, grid = rows * (S + 1);
    const mesh = this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.pos = new THREE.BufferAttribute(new Float32Array(grid * 6), 3);
    this.nor = new THREE.BufferAttribute(new Float32Array(grid * 6), 3);
    mesh.geometry.setAttribute('position', this.pos); mesh.geometry.setAttribute('normal', this.nor);
    const index = [];
    for (let side = 0; side < 2; side++) for (let q = 0; q < rows - 1; q++) for (let j = 0; j < S; j++) {
      const p = side * grid + q * (S + 1) + j, o = p + S + 1;
      index.push(p, p + 1, o, p + 1, o + 1, o);
    }
    mesh.geometry.setIndex(index);
    // the two faces of the cut when it is open
    const flat = this.face = new THREE.Mesh(new THREE.BufferGeometry(), face), fi = [];
    this.fpos = new THREE.BufferAttribute(new Float32Array(rows * 4 * 3), 3);
    this.fnor = new THREE.BufferAttribute(new Float32Array(rows * 4 * 3), 3);
    flat.geometry.setAttribute('position', this.fpos); flat.geometry.setAttribute('normal', this.fnor);
    for (let s = 0; s < 2; s++) for (let q = 0; q < rows - 1; q++) { const p = (s * rows + q) * 2; fi.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
    flat.geometry.setIndex(fi);
    mesh.castShadow = mesh.receiveShadow = flat.receiveShadow = true;
    mesh.frustumCulled = flat.frustumCulled = false;
    this.group = new THREE.Group(); this.group.add(mesh, flat);
  }

  // picture i, turned by `turns`; open: the half towards +Y is taken away
  update(i, turns, open = false) {
    const { stock, a, b, S, rows, pos, nor } = this, ro = stock.outer(i), ri = stock.inner(i), dz = stock.cut.dz, n = stock.cut.turn;
    let lo = a, hi = b;
    while (lo < b && ro[lo] <= ri[lo] + 0.01) lo++;
    while (hi > a && ro[hi] <= ri[hi] + 0.01) hi--;
    this.group.visible = hi > lo;
    if (hi <= lo) return;
    const w0 = open ? Math.PI : 0, w1 = TAU, grid = rows * (S + 1), threads = [stock.thread(i, false), stock.thread(i, true)];
    const cos = [], sin = [];
    for (let j = 0; j <= S; j++) { const w = w0 + (w1 - w0) * j / S; cos.push(Math.cos(w)); sin.push(Math.sin(w)); }
    for (let side = 0; side < 2; side++) {
      const base = side ? ri : ro, t = threads[side], pick = side ? Math.max : Math.min;
      for (let q = 0; q < rows; q++) {
        // the first and the last row close the ends: from the outside to the bore
        const end = q === 0 || q === rows - 1, bin = Math.min(hi, Math.max(lo, a + q - 1)), z = this.toLathe(stock.cut.z0 + bin * dz);
        // the slope over a few bins, for a smooth shine, but not across a step
        let e = 4;
        while (e > 1 && Math.abs(base[Math.min(hi, bin + e)] - 2 * base[bin] + base[Math.max(lo, bin - e)]) > 0.03 * e) e--;
        const p = Math.max(lo, bin - e), o = Math.min(hi, bin + e), threaded = t && bin > t.first && bin < t.first + t.bins - 1;
        const plain = end ? ri[bin] : base[bin], slope = (base[o] - base[p]) / ((o - p || 1) * dz);
        for (let j = 0; j <= S; j++) {
          let r = plain, s = slope;
          if (threaded && !end) {
            const w = w0 + (w1 - w0) * j / S, k = bin - t.first;
            r = pick(r, around(t, k, w, turns, n));
            s = (pick(base[bin + 1], around(t, k + 1, w, turns, n)) - pick(base[bin - 1], around(t, k - 1, w, turns, n))) / (2 * dz);
          }
          const at = (side * grid + q * (S + 1) + j) * 3, sign = side ? -1 : 1, l = Math.hypot(1, s);
          pos.array[at] = r * cos[j]; pos.array[at + 1] = r * sin[j]; pos.array[at + 2] = z;
          if (end) { nor.array[at] = nor.array[at + 1] = 0; nor.array[at + 2] = q ? 1 : -1; }
          else { nor.array[at] = sign * cos[j] / l; nor.array[at + 1] = sign * sin[j] / l; nor.array[at + 2] = -sign * s / l; }
        }
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    this.face.visible = open;
    if (!open) return;
    for (let s = 0; s < 2; s++) for (let q = 0; q < rows; q++) for (let e = 0; e < 2; e++) {
      const from = ((e ? grid : 0) + Math.min(rows - 2, Math.max(1, q)) * (S + 1) + (s ? S : 0)) * 3, at = ((s * rows + q) * 2 + e) * 3;
      for (let j = 0; j < 3; j++) { this.fpos.array[at + j] = pos.array[from + j]; this.fnor.array[at + j] = j === 1 ? 1 : 0; }
    }
    this.fpos.needsUpdate = this.fnor.needsUpdate = true;
  }
}
