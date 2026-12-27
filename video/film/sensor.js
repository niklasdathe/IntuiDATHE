// What the scanner has seen so far: the part's shadow, up to where the light curtain stands,
// and the edge read from it. The readings are the simulated scan (work/part/scan.json).
const W = 760, H = 330, PAD = 34;

export function sensorPicture(c, scan, length, beam, on) {
  if (c.canvas.width !== W) { c.canvas.width = W; c.canvas.height = H; }
  c.globalAlpha = 1;
  c.clearRect(0, 0, W, H);
  const s = scan.samples.filter(q => q.z <= 0.3 && q.z >= -length - 0.3), high = Math.max(...s.map(q => q.r_mean)) + 2.2;
  const x = z => PAD + (z + length) / length * (W - 2 * PAD), y = r => H - 58 - r / high * (H - 58 - 26);
  c.fillStyle = '#0b1210e8'; c.beginPath(); c.roundRect(0, 0, W, H, 14); c.fill();
  // light where the curtain has been, shadow where the part stopped it
  const seen = s.filter(q => q.z >= beam).sort((a, b) => b.z - a.z), right = x(0) + 10, left = Math.max(x(-length), Math.min(right, x(Math.min(beam, 0.6))));
  c.fillStyle = '#2f9d55'; c.fillRect(left, y(high), right - left, y(0) - y(high));
  if (seen.length) {
    c.fillStyle = '#07100c'; c.beginPath(); c.moveTo(x(seen[0].z), y(0));
    for (const q of seen) c.lineTo(x(q.z), y(q.r_mean));
    c.lineTo(x(seen.at(-1).z), y(0)); c.fill();
    c.strokeStyle = '#ffc85c'; c.lineWidth = 3; c.beginPath();
    seen.forEach((q, i) => i ? c.lineTo(x(q.z), y(q.r_mean)) : c.moveTo(x(q.z), y(q.r_mean)));
    c.stroke();
  }
  if (on > 0.5 && beam > -length) { c.fillStyle = '#c9ffd6'; c.fillRect(left - 1.5, y(high), 3, y(0) - y(high)); }
  const q = seen.at(-1);
  c.fillStyle = '#f3f1ec'; c.font = '600 25px Inter'; c.textBaseline = 'middle';
  c.fillText('Shadow edge', PAD, H - 28);
  c.textAlign = 'right';
  c.fillText(q ? `Ø ${(2 * q.r_mean).toFixed(3)} mm` : '', W - PAD, H - 28);
  c.textAlign = 'left';
}
