import { buildModel } from './scene/models.js';
import { catalog } from './model.js';
const paths = {
  mountain: 'M2 16L9 5l4 6 3-4 6 9H2z M5 19h14 M9 12l2-3',
  map: 'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2z M9 3v15 M15 6v15',
  edit: 'M4 15L15 4l4 4L8 19l-5 1z M13 6l4 4',
  folder: 'M2 7V5h7l2 3h10v12H2z',
  down: 'M5 9l7 6 7-6',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',
  blocks: 'M3 5h7v7H3z M14 3h7v7h-7z M12 15h7v7h-7z',
  close: 'M5 5l14 14 M19 5L5 19',
  search: 'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  viewport: 'M3 4h18v15H3z M8 22h8 M8 15l3-5 3 3 2-3 3 5',
  grid: 'M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18',
  magnet: 'M4 3h5v10a3 3 0 0 0 6 0V3h5v10a8 8 0 0 1-16 0z M4 8h5 M15 8h5',
  sliders: 'M3 5h5m5 0h8 M3 12h10m5 0h3 M3 19h3m5 0h10 M8 3h4v4H8z M13 10h4v4h-4z M6 17h4v4H6z',
  cube: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
  focus: 'M8 3H3v5 M16 3h5v5 M3 16v5h5 M21 16v5h-5 M9 12h6 M12 9v6',
  cursor: 'M5 2l14 12-7 1-3 7z',
  addbox: 'M2 7l7-4 7 4v8l-7 4-7-4z M2 7l7 4 7-4 M9 11v8 M19 14v8 M15 18h8',
  hand: 'M7 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v7c0 5-2 7-6 7h-1c-3 0-4-1-6-4l-3-5c-1-2 1-3 2-2z',
  orbit: 'M5 7c5-4 15-1 16 4s-7 9-14 7-8-7-4-9 M3 5l2 3 3-2 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  minus: 'M5 12h14',
  plus: 'M4 12h16 M12 4v16',
  undo: 'M8 5L3 10l5 5 M3 10h11c8 0 8 10 0 10',
  redo: 'M16 5l5 5-5 5 M21 10H10c-8 0-8 10 0 10',
  layers: 'M2 8l10-5 10 5-10 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 11v5 M12 7v1',
  multi: 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6 M9 9h6v6H9z',
  copy: 'M8 8h12v13H8z M5 16H3V3h12v2',
  trash: 'M3 6h18 M8 6V3h8v3 M6 7l1 14h10l1-14 M10 10v7 M14 10v7',
  keyboard: 'M2 6h20v13H2z M5 10h1m3 0h1m3 0h1m3 0h1 M7 15h10',
  eye: 'M2 12Q12-2 22 12Q12 26 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  hidden: 'M2 3l20 18 M5 8l-3 4q9 12 17 3 M9 6q7-3 13 6l-2 3',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
  unlock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0',
  move: 'M12 2v20 M2 12h20 M8 6l4-4 4 4 M8 18l4 4 4-4 M6 8l-4 4 4 4 M18 8l4 4-4 4',
  scale: 'M3 14V3h11 M3 3l17 17 M11 21h10V11',
  tag: 'M3 3h9l9 9-9 9-9-9z M8 8h1',
  upload: 'M12 17V3 M7 8l5-5 5 5 M4 17v4h16v-4',
  share:
    'M8 12l10-6 M8 12l10 6 M7 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M21 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M21 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  play: 'M6 3l15 9-15 9z',
  file: 'M5 2h9l5 5v15H5z M14 2v6h5',
  check: 'M3 12l6 6L21 5',
  save: 'M3 3h15l3 3v15H3z M7 3v6h9V3 M7 21v-8h10v8',
  settings: 'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',
  side: 'M2 8h20v8H2z',
  top: 'M3 3h18v18H3z M7 7h10v10H7z',
};
const glyphs = new Map();
export function icons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]:not([data-drawn])')) {
    const d = paths[el.dataset.icon];
    if (!d) continue;
    let mask = glyphs.get(d);
    if (!mask) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.scale(64 / 24, 64 / 24);
      g.strokeStyle = 'white';
      g.lineWidth = 1.7;
      g.lineCap = g.lineJoin = 'round';
      g.stroke(new Path2D(d));
      mask = 'url(' + c.toDataURL() + ') center/contain no-repeat';
      glyphs.set(d, mask);
    }
    const shape = document.createElement('span');
    shape.className = 'glyph';
    shape.style.mask = mask;
    shape.style.webkitMask = mask;
    el.append(shape);
    el.dataset.drawn = '1';
  }
}

const previews = new Map();
export function thumbnail(canvas, kind, typeId) {
  const template = catalog.find((t) => t.typeId === typeId) || catalog.find((t) => t.kind === kind);
  if (!template) return;
  const key = template.typeId;
  canvas.width = 152;
  canvas.height = 92;
  const context = canvas.getContext('2d');
  if (previews.has(key)) {
    context.drawImage(previews.get(key), 0, 0);
    return;
  }
  const model = { ...template, id: key, position: { x: 0, y: 0, z: 0 } };
  const faces = buildModel(model);
  const project = ([x, y, z]) => ({
    x: 0.87 * x - 0.49 * z,
    y: 0.22 * x - 0.89 * y + 0.39 * z,
    depth: 0.44 * x + 0.45 * y + 0.78 * z,
  });
  const triangles = faces.map((f) => ({ points: f.p.map(project), normal: f.n, color: f.c }));
  const points = triangles.flatMap((t) => t.points);
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const scale = Math.min(125 / (x1 - x0), 69 / (y1 - y0));
  const depth = (t) => t.points.reduce((s, p) => s + p.depth, 0);
  triangles.sort((a, b) => depth(a) - depth(b));
  context.fillStyle = '#141b2073';
  context.beginPath();
  context.ellipse(76, 82, Math.min(48, (x1 - x0) * scale * 0.46), 5, 0, 0, Math.PI * 2);
  context.fill();
  for (const {
    points,
    normal: [nx, ny, nz],
    color,
  } of triangles) {
    const shade = 0.74 + 0.35 * Math.max(0, -0.55 * nx + 0.8 * ny + 0.3 * nz);
    const rgb = color.slice(0, 3).map((c) => Math.round(Math.min(1, c * shade) * 255));
    context.fillStyle = 'rgb(' + rgb.join(',') + ')';
    context.strokeStyle = context.fillStyle;
    context.lineWidth = 0.5;
    context.beginPath();
    points.forEach((p, i) =>
      context[i ? 'lineTo' : 'moveTo'](
        76 + (p.x - (x1 + x0) / 2) * scale,
        44 + (p.y - (y1 + y0) / 2) * scale,
      ),
    );
    context.closePath();
    context.fill();
    context.stroke();
  }
  const copy = document.createElement('canvas');
  copy.width = 152;
  copy.height = 92;
  copy.getContext('2d').drawImage(canvas, 0, 0);
  previews.set(key, copy);
}
