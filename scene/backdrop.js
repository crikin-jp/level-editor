import { random, clamp } from './geometry.js';

function poly(ctx, points, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}
function fir(ctx, x, y, height, seed, near) {
  const rng = random(seed),
    trunk = near ? '#677a67' : '#7e9382';
  const shadow = near ? '#597c6f' : '#799784',
    mid = near ? '#709382' : '#89a38e',
    light = near ? '#91ab90' : '#a1b59d';
  const w = height * (0.16 + rng() * 0.065),
    lean = (rng() - 0.5) * w * 0.4;
  const base = y - height * 0.06;
  poly(
    ctx,
    [
      [x - w * 0.11, y],
      [x - w * 0.052, y - height * 0.8],
      [x + w * 0.04, y - height * 0.88],
      [x + w * 0.12, y],
    ],
    trunk,
  );
  for (let j = 0; j < 3; j++) {
    const level = j / 3,
      by = base - height * level * 0.76,
      ty = by - height * (0.49 - j * 0.045),
      width = w * (1 - j * 0.22);
    const tip = x + lean * (0.43 + j * 0.24),
      edge = x + width * 0.98,
      center = x + width * 0.18;
    poly(
      ctx,
      [
        [tip, ty],
        [x + width * 0.62, by - height * 0.15],
        [edge, by - height * 0.035],
        [x + width * 0.62, by],
        [center, by - height * 0.023],
        [x - width * 0.28, by + height * 0.007],
        [x - width * 0.94, by - height * 0.052],
        [x - width * 0.68, by - height * 0.13],
      ],
      mid,
    );
    poly(
      ctx,
      [
        [tip, ty],
        [x + width * 0.59, by - height * 0.14],
        [edge, by - height * 0.035],
        [x + width * 0.57, by],
        [center, by - height * 0.025],
        [x - width * 0.13, by + height * 0.004],
      ],
      shadow,
    );
    poly(
      ctx,
      [
        [tip, ty],
        [x - width * 0.47, by - height * 0.064],
        [x - width * 0.94, by - height * 0.052],
        [x - width * 0.69, by - height * 0.14],
      ],
      light,
    );
  }
}
// Broken rock shoulders and fir groves sit behind the editable play strip.
function foothills(ctx, x, y, w, h) {
  const rng = random('fells');
  const shape = [
    [0, 0.1],
    [0.045, 0.07],
    [0.102, 0.038],
    [0.14, 0.045],
    [0.177, 0.074],
    [0.21, 0.077],
    [0.246, 0.11],
    [0.29, 0.116],
    [0.345, 0.18],
    [0.403, 0.2],
    [0.46, 0.251],
    [0.51, 0.241],
    [0.537, 0.21],
    [0.572, 0.197],
    [0.63, 0.135],
    [0.693, 0.11],
    [0.747, 0.063],
    [0.804, 0.059],
    [0.848, 0.027],
    [0.899, 0.054],
    [0.93, 0.045],
    [0.965, 0.071],
    [1, 0.1],
  ];
  const line = shape.map(([a, b]) => [x + a * w, y + b * h]);
  poly(ctx, [[x, y + h * 0.66], ...line, [x + w, y + h * 0.66]], '#9fb3a0');
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i],
      b = line[i + 1],
      drop = h * (0.09 + rng() * 0.12),
      dx = (rng() - 0.28) * w * 0.023;
    const base = [a[0] + dx, a[1] + drop],
      edge = [b[0] + dx, b[1] + drop * 0.79];
    poly(ctx, [a, b, edge, base], i % 4 === 0 ? '#8fa89a' : i % 4 === 1 ? '#96ad9c' : '#90a798');
    poly(ctx, [a, b, [b[0], b[1] + h * 0.018], [a[0], a[1] + h * 0.031]], '#a4b49b');
    if (i % 3 === 1) poly(ctx, [b, edge, [base[0] + w * 0.014, base[1] + h * 0.06]], '#859e91');
  }
  const profileY = (tx) => {
    const i = shape.findIndex((p) => p[0] > tx) - 1;
    if (i < 0) return y + h * 0.1;
    const a = shape[i],
      b = shape[i + 1];
    return y + h * (a[1] + ((b[1] - a[1]) * (tx - a[0])) / (b[0] - a[0]));
  };
  for (const [anchor, count, scale] of [
    [0.015, 4, 0.72],
    [0.105, 7, 1.1],
    [0.17, 5, 0.63],
    [0.219, 3, 0.7],
    [0.32, 4, 0.6],
    [0.411, 2, 0.49],
    [0.59, 6, 0.71],
    [0.691, 5, 0.56],
    [0.767, 8, 1.03],
    [0.856, 4, 0.68],
    [0.931, 8, 1.13],
  ]) {
    const positions = Array.from({ length: count }, () => ({
      s: 0.54 + rng() * 0.85,
      t: anchor + (rng() - 0.5) * 0.079,
    })).sort((a, b) => a.s - b.s);
    for (const { t, s } of positions)
      fir(
        ctx,
        x + t * w,
        profileY(t) + h * 0.007,
        h * 0.129 * s * scale,
        Math.round(t * 9951),
        s * scale > 0.85,
      );
  }
}
function cloud(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  poly(
    ctx,
    [
      [-54, 4],
      [-45, 0],
      [-32, 0],
      [-24, -7],
      [-11, -7],
      [-2, -16],
      [12, -17],
      [20, -11],
      [33, -10],
      [40, -4],
      [53, -1],
      [58, 3],
      [32, 4],
      [21, 7],
      [-36, 7],
    ],
    'rgba(249,251,245,.67)',
  );
  poly(
    ctx,
    [
      [-47, 8],
      [-10, 7],
      [16, 6],
      [43, 4],
      [33, 8],
      [-5, 10],
      [-43, 9],
    ],
    'rgba(235,246,243,.48)',
  );
  ctx.restore();
}
const profile = [
  [0, 0.54],
  [0.07, 0.44],
  [0.12, 0.49],
  [0.2, 0.32],
  [0.245, 0.41],
  [0.28, 0.38],
  [0.36, 0.52],
  [0.44, 0.45],
  [0.52, 0.51],
  [0.59, 0.46],
  [0.66, 0.53],
  [0.73, 0.41],
  [0.76, 0.44],
  [0.84, 0.29],
  [0.91, 0.42],
  [0.94, 0.4],
  [1, 0.54],
];
function mountain(ctx, x, y, w, h, palette, seed) {
  const rng = random(seed);
  const ridge = profile.map(([xx, yy]) => [x + xx * w, y + yy * h]);
  const base = y + 0.91 * h;
  poly(ctx, [[x, base], ...ridge, [x + w, base]], palette.main);
  for (let i = 1; i < ridge.length - 1; i++) {
    const [px, py] = ridge[i],
      prev = ridge[i - 1],
      next = ridge[i + 1];
    if (py > prev[1] || py > next[1]) continue;
    const left = [(prev[0] + px) * 0.5, py + (prev[1] - py) * 0.49],
      right = [(next[0] + px) * 0.5, py + (next[1] - py) * 0.5];
    const rift = [px + (rng() - 0.16) * w * 0.038, py + (base - py) * (0.38 + rng() * 0.17)];
    const foot = [rift[0] + w * (0.03 + rng() * 0.06), base];
    poly(
      ctx,
      [[px, py], next, [next[0] + w * 0.025, py + (base - py) * 0.62], foot, rift],
      palette.shade,
    );
    poly(ctx, [[px, py], rift, foot, [prev[0] + w * 0.015, base], left], palette.light);
    poly(ctx, [rift, [next[0] + w * 0.012, py + (base - py) * 0.65], foot], palette.facet);
    if (py < y + 0.405 * h) {
      const snowY = py + h * 0.061;
      const edge = [px + (right[0] - px) * 0.56, py + (right[1] - py) * 0.56];
      poly(
        ctx,
        [
          [px, py],
          edge,
          [px + w * 0.008, snowY - h * 0.018],
          [px + w * 0.001, snowY],
          [px - w * 0.007, snowY - h * 0.021],
          [px - w * 0.014, snowY - h * 0.012],
          [left[0] + (px - left[0]) * 0.49, left[1] + (py - left[1]) * 0.49],
        ],
        palette.snow,
      );
    }
  }
}
function ridge(ctx, x, y, w, h, seed, paint, trees) {
  const rng = random(seed),
    pts = [];
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      bump = Math.sin(t * 14 + 0.5) * 0.032 + Math.sin(t * 23) * 0.016 + Math.cos(t * 7.5) * 0.034;
    pts.push([x + t * w, y + (bump + (rng() - 0.5) * 0.015) * h]);
  }
  poly(ctx, [[x, y + h], ...pts, [x + w, y + h]], paint);
  if (!trees) return;
  for (let i = 1; i < n; i++) {
    const [xx, yy] = pts[i];
    for (let k = 0; k < 4; k++) {
      const j = rng(),
        tx = xx + (pts[i - 1][0] - xx) * j,
        ty = yy + (pts[i - 1][1] - yy) * j;
      const size = h * (0.0045 + rng() * 0.011) * trees;
      poly(
        ctx,
        [
          [tx - size * 0.35, ty + 1],
          [tx + 0.5, ty - size],
          [tx + size * 0.33, ty + 1],
        ],
        paint,
      );
    }
  }
}
export function drawBackdrop(ctx, w, h, camera, scenery = true) {
  // Distant features move only a fraction of one world unit as the camera pans.
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#78bace');
  sky.addColorStop(0.42, '#c0dada');
  sky.addColorStop(0.67, '#e8e6cc');
  sky.addColorStop(1, '#cbdad1');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const world = Math.max(w, h * 1.65),
    ox = w * 0.5 - world * 0.5;
  const horizon = clamp((camera.pitch - 0.36) * -0.23 + (camera.y - 1.4) * 0.009, -0.22, 0.18) * h;
  const travel = camera.x + camera.yaw * 16;
  const lightX = w * 0.76 - travel * world * 0.0007,
    lightY = h * 0.2 + horizon;
  const glow = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, 0.38 * world);
  glow.addColorStop(0, 'rgba(255,244,203,.34)');
  glow.addColorStop(1, 'rgba(255,244,203,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  // A very high camera angle leaves only an atmospheric ground plane.
  if (camera.pitch > 1.37) {
    ctx.fillStyle = '#cfddd1';
    ctx.fillRect(0, 0, w, h);
    return;
  }
  ctx.beginPath();
  ctx.arc(lightX, lightY, Math.max(6, h * 0.028), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(250,246,216,.74)';
  ctx.fill();
  const drift = (v) => ((((travel * world * v + world * 0.5) % world) + world) % world) - world * 0.5;
  for (let tile = -1; tile <= 1; tile++) {
    const cx = ox + tile * world - drift(0.0009);
    for (const [x, y, s] of [
      [0.06, 0.23, 0.55],
      [0.24, 0.16, 0.7],
      [0.52, 0.255, 0.49],
      [0.68, 0.12, 0.59],
      [0.93, 0.21, 0.79],
    ]) {
      cloud(ctx, cx + x * world, y * h + horizon, (world * s) / 690);
    }
  }
  const sets = [
    {
      offset: 0.19,
      dy: -0.015,
      v: 0.0011,
      colors: { main: '#bad1cf', shade: '#aec9c9', light: '#c8d9d3', facet: '#b5cdca', snow: '#dfebe1' },
    },
    {
      offset: -0.036,
      dy: 0.066,
      v: 0.0018,
      colors: { main: '#a5c1bd', shade: '#91b1b0', light: '#b6cbc2', facet: '#a0bbb5', snow: '#dce6d8' },
    },
  ];
  sets.forEach(({ offset, dy, v, colors }, k) => {
    const x = ox + offset * world - drift(v);
    for (let j = -2; j <= 2; j++) {
      if (x + (j + 1) * world < 0 || x + j * world > w) continue;
      mountain(ctx, x + j * world, h * dy + horizon, world + 0.5, h, colors, 182 + k);
    }
  });
  const bands = [
    [0.55, '#a6c2b5', 0.0025, 0.7],
    [0.616, '#8fab9e', 0.0045, 1.1],
    [0.737, '#819f8f', 0.0065, 1.6],
  ];
  for (const [y, col, v, trees] of bands) {
    const x = ox - drift(v);
    for (let j = -1; j <= 1; j++) {
      if (x + (j + 1) * world < 0 || x + j * world > w) continue;
      ridge(ctx, x + j * world, h * y + horizon, world + 1, h, Math.round(y * 571), col, trees);
    }
  }
  if (scenery) {
    const x = ox - drift(0.0087);
    for (let j = -1; j <= 1; j++) {
      if (x + (j + 1) * world < 0 || x + j * world > w) continue;
      foothills(ctx, x + j * world, 0.468 * h + horizon, world + 0.5, h);
    }
  }
  const mist = ctx.createLinearGradient(0, h * 0.55 + horizon, 0, h);
  mist.addColorStop(0, 'rgba(216,228,209,0)');
  mist.addColorStop(0.55, 'rgba(210,226,214,.52)');
  mist.addColorStop(1, 'rgba(195,215,206,.91)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, h * 0.55 + horizon, w, h);
  if (scenery) {
    const x = ox - drift(0.011);
    for (let j = -1; j <= 1; j++) {
      const left = x + j * world;
      if (left + world < 0 || left > w) continue;
      const coords = (pts) => pts.map(([px, py]) => [left + px * world, py * h + horizon * 0.48]);
      poly(
        ctx,
        coords([
          [0.45, 0.79],
          [0.5, 0.8],
          [0.484, 0.821],
          [0.55, 0.843],
          [0.54, 0.861],
          [0.43, 0.884],
          [0.47, 0.916],
          [0.645, 1.01],
          [0.54, 1.01],
          [0.384, 0.919],
          [0.39, 0.879],
          [0.516, 0.85],
          [0.466, 0.822],
          [0.487, 0.804],
        ]),
        'rgba(206,225,213,.64)',
      );
      const nearline = (t) =>
        h * (0.926 + 0.054 * Math.sin(t * 8.8 - 0.3) + 0.024 * Math.sin(t * 21)) + 0.48 * horizon;
      const line = Array.from({ length: 56 }, (_, i) => [left + (i * world) / 55, nearline(i / 55)]);
      poly(ctx, [[left, h * 1.34], ...line, [left + world, h * 1.34]], '#a3baaa');
      const rng = random('low woodland');
      for (let k = 0; k < 140; k++) {
        const t = rng(),
          p = nearline(t),
          height = h * (0.012 + rng() * 0.051),
          px = left + t * world;
        poly(
          ctx,
          [
            [px - height * 0.19, p + 1],
            [px, p - height],
            [px + height * 0.2, p + 1],
          ],
          '#a3baaa',
        );
      }
    }
  }
}
