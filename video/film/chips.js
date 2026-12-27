// The chips of a recorded run: how many, how large, how fast and where they fly.
//
// Taken from the run: the volume cut away, the feed per turn, the speed of the edge.
//   section   A = volume rate / cutting speed         (the material passes the edge at vc)
//   thickness h = f · sin κr, width b = A / h         (ISO 3002-3)
//   after the cut the chip is λ times thicker and leaves λ times slower and shorter, since the
//   volume stays the same and its width hardly changes (Merchant)
// Leaded brass breaks into separate short segments at every speed: Johansson et al., "On the
// function of lead (Pb) in machining brass alloys", Int J Adv Manuf Technol 120 (2022), Figs. 8, 9.
//
// Assumed, no source found for this alloy: λ (1.25 to 2.75 is measured on brass without lead,
// Int J Adv Manuf Technol 2023, doi 10.1007/s00170-023-12440-8, section 4.2), the length of a
// chip, the spread of the directions, how it curls and tumbles, how loosely chips lie in a flute.
export const LAMBDA = 1.5;
export const CUT_LENGTH = 4.5;       // mm of cut in one chip, on average
export const G = 9810;               // mm/s², ISO 80000-3 (9.806 65 m/s² rounded)
const BULK = 4, FLUTES = 0.45;       // loose chips take BULK times the room; share of a drill's section that is flute

const hash = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

// what cuts how: thickness of the chip per feed, and the way the chip leaves over the edge
const KINDS = [
  [/drill|centre|spot/i, { drill: true, h: f => f / 2 * Math.sin(65 * Math.PI / 180) }],
  [/thread/i, { out: 1, along: 0, h: () => 0 }],
  [/part|groov|undercut|relief/i, { out: 1, along: 0, h: f => f }],
  [/./, { out: 0.45, along: 0.75, h: f => f * Math.sin(93 * Math.PI / 180) }],
];
const how = kind => KINDS.find(([k]) => k.test(kind))[1];

// One row for each step of the run in which something is cut.
// motion: rows of x, z, tool, spindle turns, rpm, volume left
export function chipTable(cut, motion, W = 6) {
  const rows = [], rowOf = new Int32Array(cut.frames).fill(-1), dt = cut.step;
  let count = 0;
  cut.operations.forEach((op, n) => {
    const own = how(op.kind);
    for (let i = Math.max(1, Math.floor(op.from / dt)); i <= Math.min(cut.frames - 1, Math.ceil(op.to / dt)); i++) {
      const a = (i - 1) * W, b = i * W, volume = motion[a + 5] - motion[b + 5], turns = Math.abs(motion[b + 3] - motion[a + 3]);
      if (volume < 1e-3 || turns < 1e-6 || rowOf[i] >= 0) continue;
      const feed = Math.hypot(motion[b] - motion[a], motion[b + 1] - motion[a + 1]) / turns;
      // where the edge is: a drill's cuts over its radius, on average at half of it
      const drilled = own.drill ? Math.sqrt(volume / Math.PI / Math.max(1e-6, Math.abs(motion[b + 1] - motion[a + 1]))) : 0;
      const r = own.drill ? drilled / 2 : Math.max(0.3, Math.abs(motion[b]));
      const vc = 2 * Math.PI * r * turns / dt, area = volume / dt / vc;
      // a threading tool cuts with one flank and the tip: a chip about six times as wide as thick
      const h = Math.min(0.6, Math.max(0.01, own.h(feed) || Math.sqrt(area / 6)));
      const width = Math.min(6, area / h), one = area * CUT_LENGTH;
      const row = { i, op: n, volume, feed, vc, area, h, width, one, speed: vc / LAMBDA, r, drilled, first: count, chips: volume / one };
      if (own.drill) row.speed = Math.min(row.speed, volume / dt * BULK / (FLUTES * Math.PI * drilled ** 2));
      count += row.chips;
      rowOf[i] = rows.length;
      rows.push(row);
    }
  });
  return { rows, rowOf, step: dt, chips: count };
}

// The chips in the air at `time` of the run, as calls of put({...}): place and way in the
// lathe's frame (X radial towards the tool, Y, Z along the spindle), mm and seconds.
// `up` is the direction against gravity in that frame.
export function flying(table, cut, motion, time, up, toLathe, put, life = 0.16, W = 6) {
  const last = Math.min(cut.frames - 1, Math.ceil(time / table.step));
  for (let i = last; i >= 1 && (i - 1) * table.step > time - life * 3; i--) {
    const row = table.rows[table.rowOf[i]];
    if (!row) continue;
    const op = cut.operations[row.op], own = how(op.kind), lives = own.drill || op.internal ? life * 3 : life;
    for (let n = Math.ceil(row.first); n < row.first + row.chips; n++) {
      const k = (n - row.first) / row.chips, born = (i - 1 + k) * table.step, age = time - born;
      if (age < 0 || age > lives) continue;
      const at = j => motion[(i - 1) * W + j] + (motion[i * W + j] - motion[(i - 1) * W + j]) * k;
      const a = hash(n), b = hash(n + 0.37), c = hash(n + 0.71), d = hash(n + 0.13);
      const x = at(0), z = toLathe(at(1));
      const p = [x, 0, z], v = [0, 0, 0];
      if (own.drill) {
        // along one of the two flutes, which stand still, and out of the hole's mouth
        const s = n & 1 ? 1 : -1, mouth = toLathe(0, true), away = Math.max(0, age - Math.max(0, mouth - z) / row.speed);
        p[0] = 0; p[1] = s * row.drilled * 0.62;
        v[2] = row.speed;
        const side = [60 * (a - 0.5), s * (60 + 90 * b), 0];
        const q = [0, 1, 2].map(j => p[j] + v[j] * age + side[j] * away - up[j] * G * away * away / 2);
        put({ n, age, p: q, v: v.map((e, j) => e + (away ? side[j] : 0)), row, spin: 8 + 14 * c, axis: [a - .5, b - .5, c - .5], size: 0.6 + 0.8 * d });
        continue;
      }
      // over the rake face (it looks to −Y, the work runs into it from there), off the edge
      const inside = op.internal, wide = 0.55;
      const dir = [(inside ? -1 : 1) * own.out + wide * (a - 0.5), -0.55 + wide * (b - 0.5), (inside ? 1 : own.along) + wide * (c - 0.5)];
      const l = Math.hypot(...dir), speed = row.speed * (0.75 + 0.5 * d);
      for (let j = 0; j < 3; j++) { v[j] = dir[j] / l * speed; p[j] += v[j] * age - up[j] * G * age * age / 2; }
      if (inside) {
        // it cannot leave through the wall of the bore
        const mouth = toLathe(0, true), room = Math.max(0.5, Math.abs(x) - 0.6), q = Math.hypot(p[0], p[1]);
        if (p[2] < mouth && q > room) { p[0] *= room / q; p[1] *= room / q; }
      }
      put({ n, age, p, v, row, spin: speed / 2.2, axis: [a - .5, b - .5, c - .5], size: 0.6 + 0.8 * d });
    }
  }
}

// a chip's own measures, mm; size is its length against the average
export function chipShape(row, size = 1) {
  return { width: row.width, thickness: row.h * LAMBDA, length: CUT_LENGTH / LAMBDA * size };
}
