// The idea: the part's own outline, drawn as by hand on squared paper.
const wob = (i, k) => Math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1;

function line(c, pts, share, seed, rough = 1.6) {
  // the pencil passes twice, never quite in the same place
  for (const pass of [0, 1]) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let left = total * Math.min(1, share * (pass ? 1.04 : 1)), n = 0;
    c.beginPath();
    c.moveTo(...pts[0]);
    for (let i = 1; i < pts.length && left > 0; i++) {
      const [a, b] = [pts[i - 1], pts[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.round(d / 22));
      for (let j = 1; j <= steps && left > 0; j++) {
        const f = j / steps, w = rough * (pass ? 1 : 0.6);
        c.lineTo(a[0] + (b[0] - a[0]) * f + wob(++n, seed + pass) * w, a[1] + (b[1] - a[1]) * f + wob(n, seed + pass + 9) * w);
        left -= d / steps;
      }
    }
    c.stroke();
  }
}

export function sketch(c, outline, t, preview) {
  const s = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  c.fillStyle = '#f4efe4'; c.fillRect(0, 0, 1920, 1080);
  c.lineWidth = 1; c.strokeStyle = '#c9d3dc88';
  c.beginPath();
  for (let x = 0; x <= 1920; x += 40) { c.moveTo(x + .5, 0); c.lineTo(x + .5, 1080); }
  for (let y = 0; y <= 1080; y += 40) { c.moveTo(0, y + .5); c.lineTo(1920, y + .5); }
  c.stroke();
  const L = -outline.at(-1)[0], R = Math.max(...outline.map(p => p[1])), k = 700 / L, cx = 1280, top = 130, move = 1 + 0.05 * t;
  c.save();
  c.translate(960, 540); c.scale(move, move); c.rotate(-0.012); c.translate(-960, -540);
  const side = q => outline.map(([z, r]) => [cx + q * r * k, top - z * k]);
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = '#59606b'; c.lineWidth = 1.6;
  c.setLineDash([26, 9, 5, 9]); line(c, [[cx, top - 45], [cx, top + 745]], s(0, .12), 1, 1); c.setLineDash([]);
  c.strokeStyle = '#2b2f36'; c.lineWidth = 3.4;
  line(c, side(1), s(.08, .4), 2);
  line(c, side(-1), s(.26, .58), 3);
  // Close the flat faces even if the exported outline stops at the rim.
  for (const [z, r] of [outline[0], outline.at(-1)]) {
    if (r > 0) line(c, [[cx - r*k, top - z*k], [cx + r*k, top - z*k]], s(.55, .63), 11);
  }
  // edges seen from the side, and hatching for the shade
  c.lineWidth = 1.8; c.strokeStyle = '#59606b';
  const wide = z => { let r = 0; for (let i = 1; i < outline.length; i++) { const [a, b] = [outline[i - 1], outline[i]]; if (z <= a[0] && z >= b[0] && a[0] !== b[0]) r = a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); } return r; };
  const n = 46;
  for (let i = 0; i < n * s(.52, .74); i++) { const z = -L * (i + .5) / n, r = wide(z) * k; line(c, [[cx + r * .97, top - z * k - 9], [cx + r * .97 - Math.min(80, r * .42), top - z * k + 12]], 1, 20 + i, 1); }
  // sizes, in a hand's writing
  c.strokeStyle = '#a5482e'; c.fillStyle = '#a5482e'; c.lineWidth = 2.2; c.font = '600 58px Caveat';
  const arrow = (a, b, share, seed) => { line(c, [a, b], share, seed, 1); if (share >= 1) for (const [p, q] of [[a, b], [b, a]]) { const w = Math.atan2(q[1] - p[1], q[0] - p[0]); for (const e of [.35, -.35]) line(c, [p, [p[0] + 20 * Math.cos(w + e), p[1] + 20 * Math.sin(w + e)]], 1, seed + 1, .6); } };
  const y1 = top + L * k + 48, x1 = cx + R * k + 80;
  arrow([cx - R * k, y1], [cx + R * k, y1], s(.6, .7), 70);
  arrow([x1, top], [x1, top + L * k], s(.68, .78), 80);
  c.globalAlpha = s(.7, .73); c.fillText(`Ø ${(2 * R).toFixed(0)}`, cx + R * k + 26, y1 + 18);
  c.globalAlpha = s(.78, .81); c.fillText(`${L.toFixed(0)}`, x1 + 22, top + L * k / 2);
  c.restore();

  // Keep the title still while the drawing moves closer.
  c.save();
  c.translate(138, 0);
  c.fillStyle = '#984125';
  c.font = '700 26px Inter';
  c.fillText('INTUI    /    DESIGN STUDY', 0, 310);
  c.fillRect(0, 342, 440 * s(0, .22), 4);
  c.fillStyle = '#202d3b';
  c.font = '750 112px Inter';
  c.fillText('A brass', 0, 480);
  c.fillText('chess pawn', 0, 596);
  c.globalAlpha = s(.32, .48);
  c.font = '500 37px Inter';
  c.fillText(preview ? 'From sketch to 3D model' : 'From sketch to simulated cut', 2, 682);
  c.globalAlpha = s(.72, .82);
  c.font = '600 25px Inter';
  c.fillStyle = '#984125';
  c.fillText('DIMENSIONS IN MILLIMETRES', 2, 850);
  c.restore();
}
