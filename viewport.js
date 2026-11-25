import {
  add,
  sub,
  mul,
  dot,
  unit,
  clamp,
  basis,
  rotate,
  vec,
  intersect,
  localCorners,
  toWorld,
  terrainKinds,
} from './scene/geometry.js';
import { buildModel } from './scene/models.js';
import { drawBackdrop } from './scene/backdrop.js';

const DEFAULT = { x: 0, y: 1.05, z: 0, yaw: 0.2, pitch: 0.355, scale: 1, view: 'default' };
const BOX_EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];
const LIGHT = unit([-0.62, 1, 0.46]);
const EMPTY_VERTICES = new Float32Array(0);
const vert = `
  attribute vec3 a_pos;
  attribute vec4 a_color;
  uniform vec3 origin,right,up,nearAxis,localOffset;
  uniform vec2 scale;
  uniform float depthScale,localMesh;
  varying lowp vec4 color;
  void main(){
    vec3 p=a_pos+(localMesh>.5?localOffset:-origin);
    gl_Position=vec4(dot(right,p)*scale.x, dot(up,p)*scale.y-.08, -dot(nearAxis,p)*depthScale,1.);
    color=a_color;
  }`;
const frag = `precision mediump float;varying lowp vec4 color;void main(){gl_FragColor=color;}`;

// WebGL supplies depth-tested geometry, including intersections between large terraces.
// Canvas paths also keep the editor usable when the browser denies a GPU context.
function makeGPU(surface) {
  const gl = surface.getContext('webgl', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    depth: true,
  });
  if (!gl) return null;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vert));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const attrPos = gl.getAttribLocation(program, 'a_pos'),
    attrColor = gl.getAttribLocation(program, 'a_color');
  const u = Object.fromEntries(
    ['origin', 'right', 'up', 'nearAxis', 'scale', 'depthScale', 'localOffset', 'localMesh'].map((k) => [
      k,
      gl.getUniformLocation(program, k),
    ]),
  );
  const stream = gl.createBuffer();
  function send(vertices, primitive, buffer, usage) {
    if (!vertices.length) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (usage) gl.bufferData(gl.ARRAY_BUFFER, vertices, usage);
    gl.vertexAttribPointer(attrPos, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(attrColor, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(primitive, 0, vertices.length / 7);
  }
  function setOffset(rec, cam) {
    gl.uniform3f(u.localOffset, rec.x - cam.x, rec.y - cam.y, rec.z - cam.z);
  }
  function opaque(rec, cam) {
    setOffset(rec, cam);
    if (!rec.buffer) {
      rec.buffer = gl.createBuffer();
      send(rec.verts, gl.TRIANGLES, rec.buffer, gl.STATIC_DRAW);
    } else send(rec.verts, gl.TRIANGLES, rec.buffer);
  }
  return {
    clear(rec) {
      if (rec.buffer) gl.deleteBuffer(rec.buffer);
      rec.buffer = null;
    },
    draw(list, ghost, grid, shadow, frame, cam) {
      if (gl.isContextLost()) return false;
      gl.viewport(0, 0, surface.width, surface.height);
      gl.clearColor(0, 0, 0, 0);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      gl.enableVertexAttribArray(attrPos);
      gl.enableVertexAttribArray(attrColor);
      gl.uniform3fv(u.origin, vec(cam));
      gl.uniform3fv(u.right, frame.right);
      gl.uniform3fv(u.up, frame.up);
      gl.uniform3fv(u.nearAxis, frame.near);
      gl.uniform2f(u.scale, (2 * frame.ppu) / frame.w, (2 * frame.ppu) / frame.h);
      gl.uniform1f(u.depthScale, 1 / frame.depthSpan);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.uniform1f(u.localMesh, 1);
      for (const rec of list) opaque(rec, cam);
      gl.uniform1f(u.localMesh, 0);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      send(grid, gl.LINES, stream, gl.STREAM_DRAW);
      send(shadow, gl.TRIANGLES, stream, gl.STREAM_DRAW);
      if (ghost) {
        // Only front surfaces contribute to the translucent preview.
        gl.uniform1f(u.localMesh, 1);
        setOffset(ghost, cam);
        gl.depthMask(true);
        gl.colorMask(false, false, false, false);
        send(ghost.verts, gl.TRIANGLES, stream, gl.STREAM_DRAW);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        send(ghost.verts, gl.TRIANGLES, stream);
      }
      gl.depthMask(true);
      return true;
    },
  };
}
function bounds(o) {
  const b = basis(o.rotation),
    corners = localCorners(o).map((p) => rotate(p, b));
  return {
    o,
    b,
    corners,
    id: o.id,
    kind: o.kind,
    typeId: o.typeId,
    facing: o.settings?.facing,
    sx: o.size.x,
    sy: o.size.y,
    sz: o.size.z,
    rx: o.rotation.x,
    ry: o.rotation.y,
    rz: o.rotation.z,
    x: o.position.x,
    y: o.position.y,
    z: o.position.z,
    buffer: null,
    verts: null,
    minX: Math.min(...corners.map((p) => p[0])),
    maxX: Math.max(...corners.map((p) => p[0])),
    minZ: Math.min(...corners.map((p) => p[2])),
    maxZ: Math.max(...corners.map((p) => p[2])),
  };
}
function sameModel(rec, o) {
  return (
    rec.kind === o.kind &&
    rec.typeId === o.typeId &&
    rec.facing === o.settings?.facing &&
    rec.sx === o.size.x &&
    rec.sy === o.size.y &&
    rec.sz === o.size.z &&
    rec.rx === o.rotation.x &&
    rec.ry === o.rotation.y &&
    rec.rz === o.rotation.z
  );
}
function buildVertices(rec, ghost = false) {
  const { o, b } = rec,
    faces = buildModel(o),
    verts = new Float32Array(faces.length * 21);
  let i = 0;
  for (const face of faces) {
    const normal = rotate(face.n, b),
      shade = 0.77 + 0.31 * Math.max(0, dot(normal, LIGHT)) + 0.04 * Math.max(0, normal[1]);
    const color = [
      clamp(face.c[0] * shade, 0, 1),
      clamp(face.c[1] * shade + 0.014, 0, 1),
      clamp(face.c[2] * shade + 0.026, 0, 1),
    ];
    if (ghost) {
      color[0] = color[0] * 0.54 + 0.42;
      color[1] = color[1] * 0.54 + 0.38;
      color[2] = color[2] * 0.54 + 0.17;
    }
    for (const p of face.p) {
      for (let axis = 0; axis < 3; axis++)
        verts[i++] = p[0] * b[0][axis] + p[1] * b[1][axis] + p[2] * b[2][axis];
      verts[i++] = color[0];
      verts[i++] = color[1];
      verts[i++] = color[2];
      verts[i++] = ghost ? 0.58 : 1;
    }
  }
  rec.verts = verts;
  return rec;
}
function hull(points) {
  const pts = Array.from(points).sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const half = (arr) => {
    const h = [];
    for (const p of arr) {
      while (h.length > 1 && turn(h.at(-2), h.at(-1), p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half(pts.reverse())];
}
function outline(ctx, points, color, fill) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = color;
  ctx.stroke();
}
function colorCSS(v, i) {
  return (
    'rgba(' + [v[i], v[i + 1], v[i + 2]].map((x) => Math.round(255 * x)).join(',') + ',' + v[i + 3] + ')'
  );
}
export function createViewport(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const surface = document.createElement('canvas');
  const landscape = document.createElement('canvas'),
    landscapeCtx = landscape.getContext('2d', { alpha: false });
  // Keep the stage pixels independent of the selection and marker overlays.
  const stageCanvas = document.createElement('canvas'),
    stageCtx = stageCanvas.getContext('2d', { alpha: false });
  let backdropKey = '';
  let stageKey = '',
    stamp = 0,
    lastGhost = null,
    preview = null;
  let gpu;
  try {
    gpu = makeGPU(surface);
  } catch {
    gpu = null;
  }
  const camera = { ...DEFAULT },
    cache = new Map(),
    frame = {};
  let active = [],
    pixelRatio = 1,
    lastOptions = {},
    lastObjects = [];
  surface.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    stageKey = '';
    if (!document.hidden) draw(lastObjects, lastOptions);
  });
  surface.addEventListener('webglcontextrestored', () => {
    for (const r of cache.values()) r.buffer = null;
    stageKey = '';
    gpu = makeGPU(surface);
    draw(lastObjects, lastOptions);
  });
  function frameUpdate() {
    const box = canvas.getBoundingClientRect(),
      w = Math.max(1, box.width),
      h = Math.max(1, box.height);
    const cy = Math.cos(camera.yaw),
      sy = Math.sin(camera.yaw),
      cp = Math.cos(camera.pitch),
      sp = Math.sin(camera.pitch);
    Object.assign(frame, {
      w,
      h,
      right: [cy, 0, -sy],
      up: [-sy * sp, cp, -cy * sp],
      near: [sy * cp, sp, cy * cp],
      ppu: Math.min(w / (w < 550 ? 17.5 : 26.8), h / 9.6) * camera.scale,
    });
  }
  function projectXYZ(x, y, z) {
    x -= camera.x;
    y -= camera.y;
    z -= camera.z;
    const { right, up, near, ppu, w, h } = frame;
    return {
      x: w * 0.5 + (x * right[0] + y * right[1] + z * right[2]) * ppu,
      y: h * 0.54 - (x * up[0] + y * up[1] + z * up[2]) * ppu,
      depth: x * near[0] + y * near[1] + z * near[2],
    };
  }
  const projectVec = (p) => projectXYZ(p[0], p[1], p[2]);
  const projectCorner = (p, rec) => projectXYZ(p[0] + rec.x, p[1] + rec.y, p[2] + rec.z);
  function ray(x, y) {
    const horizontal = (x - frame.w * 0.5) / frame.ppu,
      vertical = (frame.h * 0.54 - y) / frame.ppu;
    return add(vec(camera), add(mul(frame.right, horizontal), mul(frame.up, vertical)));
  }
  function inRange(o) {
    // The Manhattan radius contains all eight rotated corners about the bottom-center pivot.
    // Distant objects require no cached record, basis, projected corner or GPU allocation.
    const p = o.position,
      s = o.size,
      x = p.x - camera.x,
      y = p.y - camera.y,
      z = p.z - camera.z;
    const reach = (s.x + s.z) * 0.5 + s.y;
    const horizontal = x * frame.right[0] + z * frame.right[2];
    if (Math.abs(horizontal) > frame.xLimit + reach) return false;
    const up = frame.up,
      vertical = x * up[0] + y * up[1] + z * up[2];
    return vertical + reach >= frame.yLow && vertical - reach <= frame.yHigh;
  }
  function screenBounds(rec) {
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity,
      depth = 0;
    for (const p of rec.corners) {
      const q = projectCorner(p, rec);
      left = Math.min(left, q.x);
      right = Math.max(right, q.x);
      top = Math.min(top, q.y);
      bottom = Math.max(bottom, q.y);
      depth = Math.max(depth, Math.abs(q.depth));
    }
    Object.assign(rec, { left, right, top, bottom, depth });
    return right >= -24 && left <= frame.w + 24 && bottom >= -24 && top <= frame.h + 24;
  }
  function rayHits(x, y, records) {
    const from = ray(x, y),
      dir = mul(frame.near, -1);
    const hits = [];
    for (const rec of records) {
      if (x < rec.left - 0.0001 || x > rec.right + 0.0001 || y < rec.top - 0.0001 || y > rec.bottom + 0.0001)
        continue;
      const t = intersect(rec.o, rec.b, from, dir);
      if (t !== null) hits.push({ rec, t });
    }
    return hits.sort((a, b) => a.t - b.t);
  }
  function heightAt(rec, x, z) {
    const dx = x - rec.x,
      dz = z - rec.z;
    if (
      dx < rec.minX - 0.000001 ||
      dx > rec.maxX + 0.000001 ||
      dz < rec.minZ - 0.000001 ||
      dz > rec.maxZ + 0.000001
    )
      return null;
    const t = intersect(rec.o, rec.b, [x, 0, z], [0, -1, 0]);
    return t === null ? null : -t;
  }
  function hit(x, y) {
    const exact = rayHits(x, y, active),
      halo = [];
    const minR = matchMedia('(pointer: coarse)').matches ? 19 : 9;
    for (const rec of active) {
      if (terrainKinds.has(rec.o.kind) || exact.some((item) => item.rec === rec)) continue;
      const dx = Math.max(rec.left - x, x - rec.right, 0),
        dy = Math.max(rec.top - y, y - rec.bottom, 0);
      if (Math.hypot(dx, dy) <= minR) halo.push({ rec, dist: Math.hypot(dx, dy) });
    }
    halo.sort((a, b) => a.dist - b.dist);
    return [...exact, ...halo].map(({ rec }) => rec.o.id);
  }
  function plane(x, y, z = 0) {
    const point = ray(x, y),
      near = frame.near;
    const xx =
      camera.x +
      ((x - frame.w * 0.5) / frame.ppu + (z - camera.z) * Math.sin(camera.yaw)) / Math.cos(camera.yaw);
    const yy = Math.abs(near[2]) > 0.001 ? point[1] + (near[1] * (z - point[2])) / near[2] : 0;
    return { x: xx, y: yy, z };
  }
  function place(x, y, z = 0, excludeIds = [], gridStep = 0, freeY = 0) {
    const point = plane(x, y, z);
    const snap = (v) => (gridStep > 0 ? Math.round(v / gridStep) * gridStep : v);
    const xx = snap(point.x),
      yy = Math.abs(frame.near[2]) <= 0.001 ? freeY : snap(point.y);
    const exclude = new Set(excludeIds),
      solids = active
        .filter((r) => terrainKinds.has(r.o.kind) || r.o.kind === 'moving_platform')
        .filter((r) => !exclude.has(r.o.id));
    for (const { rec } of rayHits(x, y, solids)) {
      const top = heightAt(rec, xx, z);
      if (top !== null) return { x: xx, y: top, z };
    }
    let nearest = null,
      dist = 14;
    for (const rec of solids) {
      const top = heightAt(rec, xx, z);
      if (top === null) continue;
      const delta = Math.abs(projectVec([xx, top, z]).y - y);
      if (delta <= dist) {
        dist = delta;
        nearest = top;
      }
    }
    return { x: xx, y: nearest ?? yy, z };
  }
  function axisVector(o, axis) {
    const direction = basis(o.rotation)[{ x: 0, y: 1, z: 2 }[axis]];
    return { x: dot(direction, frame.right) * frame.ppu, y: -dot(direction, frame.up) * frame.ppu };
  }
  function gridData(options) {
    if (!options.grid) return EMPTY_VERTICES;
    const step = frame.ppu > 15 ? 1 : frame.ppu > 6 ? 2 : 5;
    const extent = Math.min(240, Math.ceil(((frame.w / frame.ppu) * 0.84) / step) * step);
    const xc = Math.floor(camera.x / step) * step,
      zc = Math.floor(camera.z / step) * step;
    const line = (a, b, major) => {
        const c = [0.28, 0.38, 0.33, major ? 0.17 : 0.09];
        arr.push(...a, ...c, ...b, ...c);
      },
      arr = [];
    for (let i = -extent / step; i <= extent / step; i++) {
      const x = xc + i * step;
      line([x, 0.014, zc - 5 * step], [x, 0.014, zc + 5 * step], x % (5 * step) === 0);
    }
    for (let i = -5; i <= 5; i++) {
      const z = zc + i * step;
      line([xc - extent, 0.014, z], [xc + extent, 0.014, z], z % (5 * step) === 0);
    }
    return new Float32Array(arr);
  }
  function shadows(list) {
    const arr = [],
      solids = list.filter((r) => terrainKinds.has(r.o.kind) || r.o.kind === 'moving_platform');
    for (const { o } of list) {
      if (terrainKinds.has(o.kind) && o.kind !== 'platform') continue;
      const p = o.position,
        s = o.size;
      let floor = -Infinity;
      for (const r of solids) {
        if (r.o === o) continue;
        const h = heightAt(r, p.x, p.z);
        if (h !== null && h <= p.y + 0.04) floor = Math.max(floor, h);
      }
      if (!Number.isFinite(floor) || p.y - floor > 8) continue;
      const rise = Math.max(0, p.y - floor),
        x = p.x + 0.11 * s.y + rise * 0.14,
        z = p.z + 0.033 * s.y,
        yy = floor + 0.018;
      for (let j = 0; j < 14; j++) {
        const segment = (t) => [
          x + (s.x * 0.56 + rise * 0.05) * Math.cos(t),
          yy,
          z + (s.z * 0.54 + rise * 0.05) * Math.sin(t),
        ];
        const a = segment((j * 2 * Math.PI) / 14),
          b = segment(((j + 1) * 2 * Math.PI) / 14);
        arr.push(
          x,
          yy,
          z,
          0.14,
          0.24,
          0.22,
          0.22 / (1 + rise * 0.12),
          ...a,
          0.16,
          0.24,
          0.21,
          0.095,
          ...b,
          0.16,
          0.24,
          0.21,
          0.095,
        );
      }
    }
    return new Float32Array(arr);
  }
  function fallback(ctx, list, grid, shade) {
    // Project every triangle in the same camera basis as the GPU path.
    const triangles = [];
    const collect = (v, x = 0, y = 0, z = 0) => {
      for (let i = 0; i < v.length; i += 21) {
        const pts = [i, i + 7, i + 14].map((j) => projectXYZ(v[j] + x, v[j + 1] + y, v[j + 2] + z));
        triangles.push({
          p: pts,
          z: pts.reduce((v, p) => v + p.depth, 0) / 3,
          color: colorCSS(v, i + 3),
        });
      }
    };
    list.forEach((r) => collect(r.verts, r.x, r.y, r.z));
    collect(shade);
    for (let i = 0; i < grid.length; i += 14) {
      const a = projectVec(grid.subarray(i, i + 3)),
        b = projectVec(grid.subarray(i + 7, i + 10));
      triangles.push({ p: [a, b], z: (a.depth + b.depth) * 0.5, color: colorCSS(grid, i + 3) });
    }
    triangles.sort((a, b) => a.z - b.z);
    ctx.lineWidth = 0.56;
    for (const t of triangles) {
      ctx.beginPath();
      ctx.moveTo(t.p[0].x, t.p[0].y);
      ctx.lineTo(t.p[1].x, t.p[1].y);
      if (t.p.length === 2) {
        ctx.strokeStyle = t.color;
        ctx.stroke();
        continue;
      }
      ctx.lineTo(t.p[2].x, t.p[2].y);
      ctx.closePath();
      ctx.fillStyle = t.color;
      ctx.fill();
      ctx.strokeStyle = t.color;
      ctx.stroke();
    }
  }
  function selectedOutline(rec, ghost, axis) {
    const pts = rec.corners.map((p) => projectCorner(p, rec)),
      outlinePts = hull(pts);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    outline(ctx, outlinePts, 'rgba(45,51,41,.67)');
    ctx.lineWidth = 1.4;
    outline(ctx, outlinePts, ghost ? '#fff9c2' : '#ffd663');
    ctx.strokeStyle = ghost ? 'rgba(255,249,194,.58)' : 'rgba(255,230,137,.68)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 0.85;
    for (const [a, b] of BOX_EDGES) {
      ctx.beginPath();
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (ghost || axis) {
      const p = rec.o.position,
        size = rec.o.size;
      const get = (local) => projectVec(toWorld(local, rec.o, rec.b));
      const handles = ghost
        ? [projectVec(vec(p))]
        : axis === 'x'
          ? [get([size.x / 2, size.y * 0.5, 0])]
          : axis === 'y'
            ? [get([0, size.y, 0])]
            : [get([0, size.y * 0.5, size.z / 2])];
      for (const q of handles) {
        ctx.fillStyle = '#ffda70';
        ctx.strokeStyle = '#594c34';
        ctx.fillRect(q.x - 3.5, q.y - 3.5, 7, 7);
        ctx.strokeRect(q.x - 3.5, q.y - 3.5, 7, 7);
      }
    }
  }
  function updateRecord(rec, o) {
    if (!rec || !sameModel(rec, o) || rec.id !== o.id) {
      if (rec && gpu) gpu.clear(rec);
      rec = bounds(o);
      rec.changed = stamp;
    } else if (rec.x !== o.position.x || rec.y !== o.position.y || rec.z !== o.position.z) {
      // The painted path on wide grass terrain follows world X. All other translated
      // objects retain the same local mesh and GPU buffer throughout a drag.
      if (
        rec.x !== o.position.x &&
        rec.sx > 3 &&
        rec.sz > 1 &&
        ['ground', 'highland', 'slope'].includes(o.kind)
      ) {
        rec.verts = null;
        if (gpu) gpu.clear(rec);
      }
      rec.x = o.position.x;
      rec.y = o.position.y;
      rec.z = o.position.z;
      rec.changed = stamp;
    }
    rec.o = o;
    rec.seen = stamp;
    return rec;
  }
  function draw(objects = [], options = {}) {
    lastObjects = objects;
    lastOptions = options;
    if (document.hidden) return;
    stamp++;
    frameUpdate();
    const nativeRatio = window.devicePixelRatio || 1;
    pixelRatio = options.quality === 'low' ? Math.min(1, nativeRatio * 0.75) : Math.min(2, nativeRatio);
    frame.xLimit = (frame.w * 0.5 + 24) / frame.ppu;
    frame.yLow = (-frame.h * 0.46 - 24) / frame.ppu;
    frame.yHigh = (frame.h * 0.54 + 24) / frame.ppu;
    const w = Math.max(1, Math.round(frame.w * pixelRatio)),
      h = Math.max(1, Math.round(frame.h * pixelRatio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (surface.width !== w || surface.height !== h) {
      surface.width = w;
      surface.height = h;
    }
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const bgState = [
      w,
      h,
      frame.w,
      frame.h,
      pixelRatio,
      camera.yaw,
      camera.pitch,
      camera.x,
      camera.y,
      options.visible?.back !== false,
    ].join('|');
    if (bgState !== backdropKey) {
      if (landscape.width !== w || landscape.height !== h) {
        landscape.width = w;
        landscape.height = h;
      }
      landscapeCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      drawBackdrop(landscapeCtx, frame.w, frame.h, camera, options.visible?.back !== false);
      backdropKey = bgState;
    }
    const visible = [];
    for (const o of objects) {
      if (options.visible?.[o.layer] === false || !inRange(o)) continue;
      const old = cache.get(o.id),
        rec = updateRecord(old, o);
      if (old !== rec) cache.set(o.id, rec);
      if (screenBounds(rec)) {
        if (!rec.verts) buildVertices(rec);
        visible.push(rec);
      }
    }
    for (const [id, rec] of cache) {
      if (stamp - rec.seen > 3) {
        if (gpu) gpu.clear(rec);
        cache.delete(id);
      }
    }
    if (options.ghost) {
      preview = updateRecord(preview, options.ghost);
      if (!preview.verts) buildVertices(preview, true);
      screenBounds(preview);
    } else preview = null;
    const nextKey = [bgState, camera.z, camera.scale, !!options.grid, options.shadows !== false].join('|');
    const redrawBody =
      nextKey !== stageKey ||
      preview !== lastGhost ||
      preview?.changed === stamp ||
      visible.length !== active.length ||
      visible.some((r, i) => r !== active[i] || r.changed === stamp);
    active = visible;
    const ghost = preview;
    if (redrawBody) {
      if (stageCanvas.width !== w || stageCanvas.height !== h) {
        stageCanvas.width = w;
        stageCanvas.height = h;
      }
      stageCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      stageCtx.drawImage(landscape, 0, 0, frame.w, frame.h);
      const grid = gridData(options),
        shade = options.shadows === false ? EMPTY_VERTICES : shadows(visible);
      frame.depthSpan = Math.max(120, ghost ? ghost.depth + 2 : 0);
      for (const r of visible) frame.depthSpan = Math.max(frame.depthSpan, r.depth + 2);
      if (gpu && gpu.draw(visible, ghost, grid, shade, frame, camera))
        stageCtx.drawImage(surface, 0, 0, frame.w, frame.h);
      else fallback(stageCtx, ghost ? [...visible, ghost] : visible, grid, shade);
      stageKey = nextKey;
      lastGhost = ghost;
    }
    ctx.drawImage(stageCanvas, 0, 0, frame.w, frame.h);
    const selected = new Set(options.selected ?? []);
    for (const rec of visible) {
      if (selected.has(rec.o.id)) selectedOutline(rec, false, options.resizeMode);
      if (options.markers && rec.o.kind === 'enemy') {
        const dir = rec.o.settings?.facing === 'right' ? 1 : -1;
        const p = projectVec(
          toWorld([dir * (rec.o.size.x * 0.5 + 0.12), rec.o.size.y * 0.48, 0], rec.o, rec.b),
        );
        const q = projectVec(
          toWorld([dir * (rec.o.size.x * 0.5 + 0.36), rec.o.size.y * 0.48, 0], rec.o, rec.b),
        );
        const dx = q.x - p.x,
          dy = q.y - p.y,
          length = Math.hypot(dx, dy);
        if (length > 0.01) {
          const a = dx / length,
            b = dy / length;
          ctx.beginPath();
          ctx.moveTo(p.x + 5 * a, p.y + 5 * b);
          ctx.lineTo(p.x - 2 * a - 3 * b, p.y - 2 * b + 3 * a);
          ctx.lineTo(p.x - 2 * a + 3 * b, p.y - 2 * b - 3 * a);
          ctx.closePath();
          ctx.fillStyle = selected.has(rec.o.id) ? '#ffd663' : '#f5e5bb';
          ctx.strokeStyle = 'rgba(71,66,52,.78)';
          ctx.lineWidth = 1;
          ctx.fill();
          ctx.stroke();
        }
      } else if (
        !selected.has(rec.o.id) &&
        options.markers &&
        ['start', 'checkpoint', 'goal'].includes(rec.o.kind)
      ) {
        const q = projectVec(toWorld([0, rec.o.size.y + 0.14, 0], rec.o, rec.b));
        ctx.fillStyle = '#eff6df';
        ctx.strokeStyle = 'rgba(60,86,71,.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y - 4);
        ctx.lineTo(q.x + 3, q.y - 1);
        ctx.lineTo(q.x, q.y + 2);
        ctx.lineTo(q.x - 3, q.y - 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    if (ghost) selectedOutline(ghost, true);
  }
  function pan(dx, dy) {
    const deltaH = -dx / frame.ppu,
      deltaV = dy / frame.ppu;
    const move = add(mul(frame.right, deltaH), mul(frame.up, deltaV));
    camera.x += move[0];
    camera.y += move[1];
    camera.z += move[2];
    camera.view = 'custom';
  }
  function zoom(factor, px = frame.w / 2, py = frame.h * 0.54) {
    const before = ray(px, py);
    camera.scale = clamp(camera.scale * factor, 0.16, 9);
    frameUpdate();
    const diff = sub(before, ray(px, py));
    camera.x += diff[0];
    camera.y += diff[1];
    camera.z += diff[2];
  }
  function orbit(dx, dy) {
    camera.yaw = clamp(camera.yaw - dx * 0.006, -1.17, 1.17);
    camera.pitch = clamp(camera.pitch + dy * 0.006, 0, Math.PI / 2);
    camera.view = 'custom';
    frameUpdate();
  }
  function view(mode) {
    if (mode === 'default') Object.assign(camera, DEFAULT);
    else if (mode === 'side' || mode === 'top') {
      camera.yaw = 0;
      camera.pitch = mode === 'side' ? 0 : Math.PI / 2;
      camera.view = mode;
    }
    frameUpdate();
  }
  frameUpdate();
  return {
    draw,
    hit,
    place,
    plane,
    axisVector,
    pan,
    zoom,
    orbit,
    view,
    camera,
    project: (p) => projectVec(vec(p)),
  };
}
