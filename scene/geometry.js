export const DEG = Math.PI / 180;
export const terrainKinds = new Set(['ground', 'wall', 'block', 'highland', 'platform', 'slope']);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const mul = (a, k) => a.map((x) => x * k);
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
export const vec = (p) => [p.x, p.y, p.z];
export const xyz = (p) => ({ x: p[0], y: p[1], z: p[2] });
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Column vectors of Basis.from_euler(..., EULER_ORDER_YXZ).
export function basis(rotation) {
  const [x, y, z] = vec(rotation).map((v) => v * DEG);
  const a = Math.cos(x),
    b = Math.sin(x),
    c = Math.cos(y),
    d = Math.sin(y),
    e = Math.cos(z),
    f = Math.sin(z);
  return [
    [c * e + d * b * f, a * f, -d * e + c * b * f],
    [-c * f + d * b * e, a * e, d * f + c * b * e],
    [d * a, -b, c * a],
  ];
}
export const rotate = (p, b) => [0, 1, 2].map((i) => p[0] * b[0][i] + p[1] * b[1][i] + p[2] * b[2][i]);
export const unrotate = (p, b) => b.map((axis) => dot(axis, p));

export function random(seed) {
  let state = 2166136261;
  for (const c of String(seed)) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function rgba(hex, level = 1, alpha = 1) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [
    clamp(((n >> 16) * level) / 255, 0, 1),
    clamp((((n >> 8) & 255) * level) / 255, 0, 1),
    clamp(((n & 255) * level) / 255, 0, 1),
    alpha,
  ];
}
export function makeMesh() {
  const faces = [];
  function face(points, color) {
    const normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    for (let i = 1; i + 1 < points.length; i++)
      faces.push({
        p: [points[0], points[i], points[i + 1]],
        n: normal,
        c: typeof color === 'string' ? rgba(color) : color,
      });
  }
  // Rings follow +X → +Z, seen clockwise from above.
  function connect(lower, upper, color) {
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length;
      face(
        [lower[i], upper[i], upper[j], lower[j]],
        Array.isArray(color) && Array.isArray(color[0]) ? color[i] : color,
      );
    }
  }
  function solid(rings, color, top = color) {
    for (let i = 0; i < rings.length - 1; i++) connect(rings[i], rings[i + 1], color);
    face([...rings.at(-1)].reverse(), top);
    face(rings[0], color);
  }
  function cylinder(x, z, levels, n, color, top = color, angle = 0) {
    const rings = levels.map(([y, rx, rz = rx]) =>
      Array.from({ length: n }, (_, i) => {
        const t = (i * Math.PI * 2) / n + angle;
        return [x + Math.cos(t) * rx, y, z + Math.sin(t) * rz];
      }),
    );
    solid(rings, color, top);
  }
  function box(x, y, z, w, h, d, color, top = color) {
    const ring = (yy) => [
      [x - w / 2, yy, z - d / 2],
      [x + w / 2, yy, z - d / 2],
      [x + w / 2, yy, z + d / 2],
      [x - w / 2, yy, z + d / 2],
    ];
    solid([ring(y), ring(y + h)], color, top);
  }
  return { faces, face, connect, solid, cylinder, box };
}

export function localCorners(o) {
  const { x: w, y: h, z: d } = o.size;
  return [0, h].flatMap((y) => [
    [-w / 2, y, -d / 2],
    [w / 2, y, -d / 2],
    [w / 2, y, d / 2],
    [-w / 2, y, d / 2],
  ]);
}
export const toWorld = (p, o, b) => add(rotate(p, b), vec(o.position));

// Clips a ray to the box or ramp in local space. The camera ray points toward the scene.
export function intersect(o, b, origin, direction) {
  const pos = unrotate(sub(origin, vec(o.position)), b),
    dir = unrotate(direction, b);
  const { x: w, y: h, z: d } = o.size;
  const planes = [
    [[1, 0, 0], w / 2],
    [[-1, 0, 0], w / 2],
    [[0, -1, 0], 0],
    [[0, 0, 1], d / 2],
    [[0, 0, -1], d / 2],
  ];
  planes.push(o.kind === 'slope' ? [[-h / w, 1, 0], h / 2] : [[0, 1, 0], h]);
  let lo = -Infinity,
    hi = Infinity;
  for (const [n, k] of planes) {
    const directionN = dot(n, dir),
      distance = k - dot(n, pos);
    if (Math.abs(directionN) < 1e-9) {
      if (distance < -1e-6) return null;
      continue;
    }
    const t = distance / directionN;
    if (directionN < 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
    if (lo > hi + 1e-6) return null;
  }
  return lo;
}
