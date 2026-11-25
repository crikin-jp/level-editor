import { makeMesh, random, rgba, terrainKinds } from './geometry.js';

const stone = ['#8c9991', '#a8ac98', '#87968e', '#a0a997', '#829489', '#b1b39b'];
const green = ['#9ebf68', '#a9c976', '#b4ce77', '#96b864', '#bbcc7b'];
function terrain(mesh, o, rng) {
  const { x: w, y: h, z: d } = o.size;
  const grassy = ['ground', 'highland', 'slope'].includes(o.kind);
  const ramp = o.kind === 'slope';
  const height = (x) => (ramp ? Math.max(0, h * (0.5 + x / w)) : h);
  const corner = Math.min(0.3, w * 0.12, d * 0.15);
  const outline = [
    [-w / 2 + corner, -d / 2],
    [w / 2 - corner, -d / 2],
    [w / 2, -d / 2 + corner],
    [w / 2, d / 2 - corner],
    [w / 2 - corner, d / 2],
    [-w / 2 + corner, d / 2],
    [-w / 2, d / 2 - corner],
    [-w / 2, -d / 2 + corner],
  ];
  const edge = [];
  outline.forEach(([x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length];
    const count = Math.min(
      16,
      Math.max(1, Math.round(Math.hypot(nx - x, nz - z) / (grassy ? 1.03 : 1.35))),
    );
    for (let k = 0; k < count; k++) {
      const t = k / count;
      edge.push([x + (nx - x) * t, z + (nz - z) * t]);
    }
  });
  const rings = [[], [], [], [], []];
  edge.forEach(([x, z], i) => {
    const y = height(x),
      cap = Math.min(y * 0.24, grassy ? 0.24 : 0.092),
      irregular = (grassy ? 0.86 : 0.92) + rng() * 0.071;
    rings[0].push([x * irregular, 0, z * irregular]);
    rings[1].push([x * (0.955 + rng() * 0.04), y * (0.22 + rng() * 0.21), z * (0.96 + rng() * 0.037)]);
    rings[2].push([x * 0.995, Math.max(0, y - cap * (1 + rng() * 0.72)), z * 0.995]);
    rings[3].push([x, y - cap * 0.39, z]);
    rings[4].push([x * 0.99, y, z * 0.99]);
  });
  for (let i = 0; i < edge.length; i++) {
    const j = (i + 1) % edge.length;
    for (let k = 0; k < 4; k++) {
      const a = rings[k],
        b = rings[k + 1];
      const swatch =
        grassy && k >= 2
          ? k === 3
            ? '#abc46e'
            : ['#7c9b56', '#728957', '#92a462'][i % 3]
          : stone[Math.floor(rng() * stone.length)];
      mesh.face([a[i], b[i], b[j]], rgba(swatch, 0.98));
      mesh.face([a[i], b[j], a[j]], rgba(swatch, 0.92 + rng() * 0.07));
    }
    const top = rings[4];
    mesh.face([top[j], top[i], [0, height(0), 0]], grassy ? '#aec776' : '#b3b7a3');
  }
  mesh.face(rings[0], stone[0]);
  if (grassy && w > 3 && d > 1) {
    const count = Math.min(35, Math.ceil(w * 1.5)),
      path = [];
    for (let i = 0; i <= count; i++) {
      const x = (-0.493 + (i / count) * 0.986) * w,
        wx = x + o.position.x;
      const z = Math.sin(wx * 0.56) * Math.min(0.26, d * 0.095) + Math.sin(wx * 1.04) * 0.045;
      const half = Math.min(0.4, d * 0.16) * (0.84 + rng() * 0.24);
      path.push([
        [x, height(x) + 0.01, z - half],
        [x, height(x) + 0.01, z + half],
      ]);
    }
    for (let i = 1; i < path.length; i++) {
      const prev = path[i - 1],
        next = path[i];
      mesh.face([prev[0], prev[1], next[1], next[0]], '#c0c18a');
      const along = (a, side, dy) => [a[0], a[1] + dy, a[2] + side];
      mesh.face(
        [along(prev[1], 0.06, 0), along(next[1], 0.15, 0), along(next[1], -0.09, 0.002)],
        '#b7be82',
      );
    }
  }
  // Small chips and tufted grass give the cap a visible surface at a shallow camera angle.
  const n = Math.min(88, Math.ceil(w * d * (grassy ? 0.88 : 0.62)));
  for (let i = 0; i < n; i++) {
    const x = (rng() - 0.5) * w * 0.88,
      z = (rng() - 0.5) * d * 0.86;
    const s = Math.min(w, d, 0.82) * (0.04 + rng() * 0.18),
      top = (dx, dz) => [x + dx, height(x + dx) + 0.007, z + dz];
    const swatch = grassy
      ? green[Math.floor(rng() * green.length)]
      : ['#9ea893', '#c7c7ae', '#b9bca5'][i % 3];
    mesh.face(
      [top(-s, 0), top(-s * 0.18, s * 0.49), top(s * 0.83, s * 0.13), top(s * 1.15, -s * 0.38)],
      swatch,
    );
    if (grassy && i % 5 === 0) {
      const y = height(x);
      for (let j = 0; j < 3; j++) {
        const dx = j * 0.038;
        mesh.face(
          [
            [x + dx - 0.036, y, z],
            [x + dx + 0.027, y + 0.08 + rng() * 0.08, z - 0.015],
            [x + dx + 0.04, y, z + 0.014],
          ],
          '#81a158',
        );
      }
    }
    if (grassy && i % 16 === 3 && Math.abs(z) > 0.43) {
      const y = height(x),
        r = 0.08 + rng() * 0.075;
      mesh.cylinder(
        x,
        z,
        [
          [y, r * 1.07, r * 0.66],
          [y + r * 0.46, r * 0.87, r * 0.62],
          [y + r * 0.67, r * 0.42, r * 0.29],
        ],
        5,
        '#a1a992',
        '#c6c3a5',
      );
    }
    if (grassy && i % 12 === 1 && Math.abs(z) > 0.45) {
      const y = height(x);
      for (let j = 0; j < 3; j++) {
        const dx = (rng() - 0.5) * 0.19,
          dz = (rng() - 0.5) * 0.11,
          yy = y + 0.085 + rng() * 0.065;
        mesh.face(
          [
            [x + dx - 0.018, y, z + dz],
            [x + dx, yy, z + dz],
            [x + dx + 0.021, y, z + dz],
          ],
          '#719051',
        );
        mesh.face(
          [
            [x + dx - 0.031, yy, z + dz],
            [x + dx, yy + 0.032, z + dz],
            [x + dx + 0.034, yy, z + dz],
            [x + dx, yy - 0.022, z + dz + 0.008],
          ],
          '#eee9b1',
        );
      }
    }
  }
  if (grassy && w > 2 && h > 0.45) {
    const count = Math.min(22, Math.round(w * 1.8));
    for (let i = 0; i < count; i++) {
      const x = (rng() - 0.5) * w * 0.87,
        y = height(x),
        z = d * 0.499,
        width = (w / count) * (0.21 + 0.27 * rng()),
        drop = Math.min(y * 0.41, 0.22 + rng() * 0.48);
      const top = y * 0.99 - 0.037;
      const p = [
        [x - width, top, z],
        [x + width, top, z],
        [x + width * 0.57, top - drop * 0.44, z + 0.009],
        [x + width * 0.11, top - drop, z - 0.005],
        [x - width * 0.14, top - drop * 0.65, z + 0.005],
        [x - width * 0.55, top - drop * 0.66, z + 0.003],
      ];
      mesh.face([...p].reverse(), ['#89a55c', '#7a965d', '#99ad62'][i % 3]);
    }
  }
}
function crystal(m, x, z, y, w, h, d, color) {
  m.cylinder(
    x,
    z,
    [
      [y, 0.014 * w, 0.014 * d],
      [y + h * 0.38, w * 0.46, d * 0.46],
      [y + h * 0.67, w * 0.4, d * 0.4],
      [y + h, 0.018 * w, 0.018 * d],
    ],
    6,
    color,
    color,
    0.24,
  );
}
function slime(m, w, h, d, o) {
  const facing = o.settings?.facing === 'right' ? 1 : -1;
  m.cylinder(
    0,
    0,
    [
      [0, w * 0.38, d * 0.39],
      [h * 0.15, w * 0.5, d * 0.5],
      [h * 0.47, w * 0.43, d * 0.44],
      [h * 0.74, w * 0.29, d * 0.32],
      [h * 0.81, w * 0.09, d * 0.14],
    ],
    10,
    '#628bbd',
    '#abc8d6',
    0.15,
  );
  for (const x of [-0.21, 0.13]) {
    m.cylinder(
      x * w,
      -d * 0.08,
      [
        [h * 0.65, w * 0.095, d * 0.1],
        [h * 0.84, w * 0.07, d * 0.08],
        [h, w * 0.008, d * 0.008],
      ],
      5,
      '#90b8cb',
    );
  }
  for (const e of [-0.16, 0.13]) {
    const x = (e + 0.06 * facing) * w;
    m.box(x, h * 0.33, d * 0.417, w * 0.088, h * 0.17, d * 0.065, '#34435e');
    m.box(x - w * 0.01, h * 0.428, d * 0.457, w * 0.038, h * 0.053, d * 0.018, '#ecf3db');
  }
  m.box(w * 0.31, h * 0.24, d * 0.31, w * 0.102, h * 0.075, d * 0.071, '#a0b4cf');
}
function sentinel(m, w, h, d, o) {
  for (const side of [-1, 1]) {
    m.box(side * w * 0.22, 0, 0, w * 0.28, h * 0.2, d * 0.72, '#514f58');
    m.box(side * w * 0.385, h * 0.23, 0, w * 0.22, h * 0.35, d * 0.48, '#947e75');
    m.box(side * w * 0.37, h * 0.51, 0, w * 0.26, h * 0.16, d * 0.62, '#bb856a');
  }
  m.box(0, h * 0.17, 0, w * 0.55, h * 0.45, d * 0.72, '#826f66');
  m.box(0, h * 0.49, 0, w * 0.69, h * 0.32, d * 0.77, '#baa088');
  m.box(0, h * 0.58, d * 0.397, w * 0.5, h * 0.087, d * 0.032, '#494b4c');
  m.box(
    (o.settings?.facing === 'right' ? 0.085 : -0.085) * w,
    h * 0.598,
    d * 0.418,
    w * 0.18,
    h * 0.045,
    d * 0.026,
    '#ffd57b',
  );
  m.cylinder(
    0,
    0,
    [
      [h * 0.8, w * 0.32, d * 0.36],
      [h * 0.88, w * 0.2, d * 0.24],
      [h, w * 0.045, d * 0.08],
    ],
    5,
    '#c58a66',
  );
}
function flag(m, w, h, d, goal) {
  const x = -w * 0.32;
  m.cylinder(
    x,
    0,
    [
      [0, w * 0.17, d * 0.35],
      [h * 0.09, w * 0.14, d * 0.28],
    ],
    6,
    '#8d9682',
  );
  m.cylinder(
    x,
    0,
    [
      [h * 0.04, w * 0.039, d * 0.067],
      [h * 0.99, w * 0.039, d * 0.067],
    ],
    6,
    '#805c44',
  );
  m.cylinder(
    x,
    0,
    [
      [h * 0.95, w * 0.07, d * 0.1],
      [h, w * 0.055, d * 0.08],
    ],
    6,
    '#e4b968',
  );
  const banner = goal ? '#d68e45' : '#43a69e',
    shadow = goal ? '#b77848' : '#368982';
  const a = [x, h * 0.92, 0],
    b = [w * 0.1, h * 0.9, d * 0.08],
    c = [w * 0.48, h * 0.83, -d * 0.03],
    e = [w * 0.31, h * 0.7, 0],
    f = [w * 0.44, h * 0.57, -d * 0.03],
    g = [w * 0.065, h * 0.63, d * 0.07],
    j = [x, h * 0.65, 0];
  m.face([a, b, g, j], banner);
  m.face([b, c, e, g], shadow);
  m.face([e, f, g], shadow);
  m.face(
    [
      [x + w * 0.06, h * 0.8, d * 0.023],
      [x + w * 0.13, h * 0.85, d * 0.044],
      [x + w * 0.21, h * 0.79, d * 0.064],
      [x + w * 0.13, h * 0.73, d * 0.044],
    ],
    '#ede5c0',
  );
}
function arch(m, w, h, d, goal) {
  for (const s of [-1, 1]) {
    m.box(s * w * 0.369, 0, 0, 0.262 * w, h * 0.13, d, '#888e82');
    for (let i = 0; i < 3; i++)
      m.box(
        s * w * 0.36,
        h * (0.13 + i * 0.212),
        0,
        w * 0.227,
        h * 0.209,
        d * 0.77,
        ['#a1a798', '#919c92', '#b2b3a0'][i],
      );
    m.box(s * w * 0.36, h * 0.76, 0, w * 0.28, h * 0.1, d * 0.91, '#b6b49b');
  }
  m.box(0, h * 0.856, 0, w, h * 0.125, d * 0.87, '#a3aa98');
  m.box(0, h * 0.808, d * 0.3, w * 0.19, h * 0.192, d * 0.42, goal ? '#d4ab62' : '#a19b82');
  if (!goal) m.box(0, 0, -d * 0.14, w * 0.57, h * 0.84, d * 0.22, '#8c7658');
}
function chest(m, w, h, d) {
  m.box(0, 0, 0, w * 0.9, h * 0.51, d * 0.86, '#94704d');
  m.box(0, h * 0.43, 0, w, h * 0.1, d, '#515f59');
  m.cylinder(
    0,
    0,
    [
      [h * 0.5, w * 0.52, d * 0.51],
      [h * 0.76, w * 0.52, d * 0.49],
      [h * 0.99, w * 0.44, d * 0.28],
    ],
    8,
    '#ac7e42',
    '#c99751',
    Math.PI / 8,
  );
  for (const x of [-0.32, 0.32])
    m.box(x * w, h * 0.04, d * 0.445, 0.095 * w, h * 0.67, d * 0.048, '#d6ae62');
  m.box(0, h * 0.35, d * 0.48, w * 0.18, h * 0.28, d * 0.055, '#e7bd64');
}
export function buildModel(o) {
  const m = makeMesh(),
    { x: w, y: h, z: d } = o.size,
    rng = random(o.id);
  if (terrainKinds.has(o.kind)) terrain(m, o, rng);
  else
    switch (o.kind) {
      case 'enemy':
        if (/sentinel|golem/i.test(o.typeId)) sentinel(m, w, h, d, o);
        else slime(m, w, h, d, o);
        break;
      case 'start':
        flag(m, w, h, d, false);
        break;
      case 'goal':
        arch(m, w, h, d, true);
        break;
      case 'door':
        arch(m, w, h, d, false);
        break;
      case 'collectible':
        crystal(m, 0, 0, 0, w, h, d, '#f2bd4e');
        break;
      case 'heal':
        m.cylinder(
          0,
          0,
          [
            [0, 0.23 * w, 0.25 * d],
            [0.16 * h, 0.45 * w, 0.46 * d],
            [0.49 * h, 0.48 * w, 0.47 * d],
            [0.68 * h, 0.22 * w, 0.21 * d],
            [0.79 * h, 0.2 * w, 0.2 * d],
          ],
          8,
          '#ce7267',
        );
        m.cylinder(
          0,
          0,
          [
            [0.76 * h, 0.26 * w, 0.26 * d],
            [0.94 * h, 0.24 * w, 0.24 * d],
            [h, 0.21 * w, 0.21 * d],
          ],
          8,
          '#d7ae73',
        );
        m.box(0, 0.2 * h, 0.44 * d, 0.11 * w, 0.29 * h, 0.035 * d, '#ffe6be');
        m.box(0, 0.29 * h, 0.445 * d, 0.34 * w, 0.096 * h, 0.035 * d, '#ffe6be');
        break;
      case 'checkpoint':
        m.cylinder(
          0,
          0,
          [
            [0, w * 0.5, d * 0.5],
            [h * 0.12, w * 0.46, d * 0.46],
            [h * 0.2, w * 0.33, d * 0.33],
          ],
          6,
          '#8b9c91',
          '#b8c1a4',
        );
        m.cylinder(
          0,
          0,
          [
            [h * 0.12, w * 0.23, d * 0.23],
            [h * 0.51, w * 0.17, d * 0.17],
          ],
          5,
          '#949e8d',
        );
        crystal(m, 0, 0, h * 0.49, w * 0.84, h * 0.51, d * 0.8, '#59b8ad');
        break;
      case 'chest':
        chest(m, w, h, d);
        break;
      case 'switch':
        m.box(0, 0, 0, w, h * 0.32, d, '#879993');
        m.box(0, h * 0.3, 0, w * 0.6, h * 0.22, d * 0.61, '#a98b63');
        m.cylinder(
          0,
          0,
          [
            [h * 0.45, w * 0.06, d * 0.06],
            [h * 0.83, w * 0.06, d * 0.06],
          ],
          6,
          '#646e67',
        );
        m.cylinder(
          0,
          0,
          [
            [h * 0.76, w * 0.16, d * 0.17],
            [h, w * 0.11, d * 0.11],
          ],
          6,
          '#ce805e',
        );
        break;
      case 'moving_platform':
        m.box(0, 0, 0, w * 0.95, h * 0.74, d * 0.94, '#526b78');
        m.box(0, h * 0.67, 0, w, h * 0.33, d, '#a2b9ad');
        for (const x of [-0.34, 0, 0.34])
          m.box(w * x, h * 0.25, d * 0.472, w * 0.105, h * 0.22, d * 0.025, '#ecc179');
        break;
      case 'trap':
        m.box(0, 0, 0, w, h * 0.16, d, '#7b7b71');
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 2; j++)
            m.cylinder(
              w * ((i + 0.5) / 4 - 0.5),
              d * ((j + 0.5) / 2 - 0.5),
              [
                [h * 0.13, w * 0.097, d * 0.19],
                [h, w * 0.003, d * 0.004],
              ],
              4,
              '#ac8b74',
            );
        break;
      default:
        crystal(m, 0, 0, 0, w, h, d, '#a398be');
    }
  return m.faces;
}
