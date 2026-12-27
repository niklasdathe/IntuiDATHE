import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipTable, chipShape, flying, CUT_LENGTH, G, LAMBDA } from './chips.js';

// A straight turning cut made by hand: Ø25 to Ø22.4 at 3000 rpm and 0.2 mm/rev, for half a second.
const STEP = 0.02, RPM = 3000, F = 0.2, R1 = 12.5, R2 = 11.2, N = 26;
function straight(kind = 'Rough turning', internal = false) {
  const motion = new Float32Array(N * 6), rev = RPM / 60 * STEP;
  let volume = 1e4;
  for (let i = 0; i < N; i++) {
    if (i) volume -= Math.PI * (R1 ** 2 - R2 ** 2) * F * rev;
    motion.set([R2, -i * F * rev, 1, i * rev, RPM, volume], i * 6);
  }
  return [{ frames: N, step: STEP, operations: [{ kind, tool: 1, internal, from: 0, to: (N - 1) * STEP }] }, motion];
}

test('the chip has the section and the thickness of ISO 3002-3', () => {
  // Reference: ISO 3002-3, A = ap · f and h = f · sin κr, for a straight cut with κr = 93°
  const table = chipTable(...straight()), row = table.rows[5], ap = R1 - R2;
  assert.ok(Math.abs(row.feed - F) < 1e-4);
  assert.ok(Math.abs(row.h - F * Math.sin(93 * Math.PI / 180)) < 1e-4);
  // the speed is taken at the turned radius, the section over the mean one: ap/(2·r) apart
  assert.ok(Math.abs(row.area / (ap * F) - (R1 + R2) / 2 / R2) < 1e-2, String(row.area));
});

test('as much brass flies away as is cut off', () => {
  // Reference: conservation of mass; the volume cut is the Pappus volume of the ring
  const [cut, motion] = straight(), table = chipTable(cut, motion);
  const ring = Math.PI * (R1 ** 2 - R2 ** 2) * F * RPM / 60 * STEP * (N - 1);
  const flown = table.rows.reduce((s, r) => s + r.chips * r.one, 0);
  assert.ok(Math.abs(flown / ring - 1) < 1e-2);
  for (const r of table.rows) {
    const { width, thickness, length } = chipShape(r);
    assert.ok(Math.abs(width * thickness * length / r.one - 1) < 1e-6);
  }
});

test('a chip leaves slower than the work by the ratio it is thicker', () => {
  // Reference: Merchant, constant volume at constant width: v_chip / vc = h / h_chip
  const row = chipTable(...straight()).rows[3];
  assert.ok(Math.abs(row.vc - 2 * Math.PI * R2 * RPM / 60) < 0.05);
  assert.ok(Math.abs(row.speed - row.vc / LAMBDA) < 1e-9);
});

test('chips are born at the edge and fall as fast as everything does', () => {
  // Reference: s = v·t + g·t²/2; every chip in the air was cut within its life
  const [cut, motion] = straight(), table = chipTable(cut, motion), up = [Math.SQRT1_2, Math.SQRT1_2, 0];
  const at = time => { const all = new Map(); flying(table, cut, motion, time, up, z => z, c => all.set(c.n, { ...c, p: [...c.p] })); return all; };
  const t = 0.3, d = 0.01, [a, b, c] = [t, t + d, t + 2 * d].map(at);
  let seen = 0;
  for (const [n, q] of a) {
    if (!b.has(n) || !c.has(n)) continue;
    seen++;
    const bend = [0, 1, 2].map(j => (c.get(n).p[j] - 2 * b.get(n).p[j] + q.p[j]) / d ** 2);
    assert.ok(Math.abs(bend[0] + G * up[0]) < 1 && Math.abs(bend[1] + G * up[1]) < 1 && Math.abs(bend[2]) < 1, String(bend));
  }
  assert.ok(seen > 100, String(seen));
  const rate = table.rows[3].chips / STEP;
  assert.ok(Math.abs(rate - table.rows[3].vc / CUT_LENGTH) < 1e-6 * rate);
});

test('nothing flies where nothing is cut', () => {
  // Reference: none needed; a run without a cut has no chips
  const [cut, motion] = straight();
  for (let i = 0; i < N; i++) motion[i * 6 + 5] = 1e4;
  assert.equal(chipTable(cut, motion).rows.length, 0);
});
