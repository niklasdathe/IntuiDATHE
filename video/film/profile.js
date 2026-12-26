// Sample the three-point circular arcs in the pawn's SolidCraft sketch.
// Only the short preview uses this path. The full film uses IntuiCAM's profile.
function arc({ start: a, through: b, end: c }) {
  const x = b[0] - a[0], y = b[1] - a[1], u = c[0] - a[0], v = c[1] - a[1];
  const det = 2 * (x * v - y * u), p = x*x + y*y, q = u*u + v*v;
  if (!det) throw Error('Collinear sketch arc');
  const cx = a[0] + (p*v - q*y) / det, cy = a[1] + (q*x - p*u) / det;
  const angle = ([r, z]) => Math.atan2(z - cy, r - cx);
  const radius = Math.hypot(a[0] - cx, a[1] - cy);
  let sweep = angle(c) - angle(a);
  if (sweep * det < 0) sweep += Math.sign(det) * 2 * Math.PI;
  return Array.from({ length: 48 }, (_, i) => {
    if (i === 47) return c;
    const t = angle(a) + sweep * (i + 1) / 48;
    return [cx + radius * Math.cos(t), cy + radius * Math.sin(t)];
  });
}

export function previewProfile({ commands }) {
  const points = [];
  for (const { command, params } of commands) {
    if (command === 'sketch.line') points.push(...params.points.slice(points.length ? 1 : 0));
    else if (command === 'sketch.arc.three_point') points.push(...arc(params));
  }
  // The sketch starts at the top rim and runs down the axis, then up the outside.
  const bottom = points.findIndex(([r, z]) => r === 0 && z < 0);
  if (bottom < 0) throw Error('Expected the pawn sketch to include its axis');
  return [[0, 0], ...points.slice(bottom).reverse().map(([r, z]) => [z, r])];
}

export function radiusAt(outline, z) {
  let radius = 0;
  for (let i = 1; i < outline.length; i++) {
    const [a, r] = outline[i - 1], [b, q] = outline[i];
    if (a !== b && z <= a && z >= b) radius = Math.max(radius, r + (q - r) * (z - a) / (b - a));
  }
  return radius;
}
