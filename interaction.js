// Pointer capture keeps a placement provisional until the last single-pointer action ends.
export function bindScene(canvas, api) {
  const vp = api.viewport,
    pointers = new Map();
  let action = null,
    cameraPair = false,
    heldSpace = false,
    frame = 0,
    pressTimer;
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pair = () => {
    const [a, b] = Array.from(pointers.values());
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, dist(a, b)) };
  };
  let previousPair = null;
  // A modal opened on pointerup can receive the legacy click from the same tap.
  // A new press always starts a fresh gesture, even inside that modal.
  let suppressCanvasClick = false;
  document.addEventListener(
    'pointerdown',
    (e) => {
      suppressCanvasClick = false;
      // A second finger may land on a HUD button or panel just outside the canvas.
      if (pointers.size && e.pointerType === 'touch' && e.target !== canvas) {
        e.preventDefault();
        e.stopPropagation();
        startPointer(e);
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    (event) => {
      if (!suppressCanvasClick || event.detail === 0) return;
      suppressCanvasClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  function stopTimer() {
    clearTimeout(pressTimer);
  }
  function cancel() {
    stopTimer();
    if (action?.ghost || action?.changed) api.preview(null, []);
    action = null;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }
  function cancelAll() {
    cancel();
    if (pointers.size) suppressCanvasClick = true;
    for (const id of pointers.keys()) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    pointers.clear();
    cameraPair = false;
    previousPair = null;
    heldSpace = false;
  }
  function current(a, s) {
    if (!a?.source) return true;
    return a.source === s.objects && a.mode === s.mode && a.selection === s.selected;
  }
  function dragAt(p, s = api.state()) {
    const a = action;
    if (!a) return;
    if (!current(a, s)) {
      cancel();
      return;
    }
    const step = s.snap ? s.step : 0;
    if (a.type === 'place') {
      const position = vp.place(p.x, p.y, a.original.position.z, [], step);
      a.ghost = { ...a.original, position };
      api.preview(a.ghost, []);
    } else if (a.type === 'move') {
      const position = vp.place(
        a.anchor.x + p.x - a.start.x,
        a.anchor.y + p.y - a.start.y,
        a.original.position.z,
        a.ids,
        step,
        a.original.position.y,
      );
      a.changed = a.items.map((o) => ({
        ...o,
        position: {
          ...o.position,
          x: o.position.x + position.x - a.original.position.x,
          y: o.position.y + position.y - a.original.position.y,
        },
      }));
      api.preview(null, a.changed);
    } else if (a.type === 'resize') {
      const axis = a.axis;
      let { x: dx, y: dy } = a.direction;
      const projectedLength = Math.hypot(dx, dy);
      if (projectedLength < 0.01) {
        dx = axis === 'y' ? 0 : 24;
        dy = axis === 'y' ? -24 : 0;
      } else if (projectedLength < 4) {
        dx *= 4 / projectedLength;
        dy *= 4 / projectedLength;
      }
      const travel = ((p.x - a.start.x) * dx + (p.y - a.start.y) * dy) / (dx * dx + dy * dy);
      // Width and depth grow on both sides of the pivot; height grows upwards.
      const size = a.original.size[axis];
      const target = size + travel * (axis === 'y' ? 1 : 2);
      const delta = (step ? Math.round(target / step) * step : target) - size;
      a.changed = a.items.map((o) => ({
        ...o,
        size: { ...o.size, [axis]: Math.max(0.000001, o.size[axis] + delta) },
      }));
      api.preview(null, a.changed);
    }
  }
  function startPointer(e) {
    if (e.pointerType === 'mouse' && e.button > 2) return;
    e.preventDefault();
    if (!pointers.size) canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size >= 2) {
      cancel();
      cameraPair = true;
      if (pointers.size === 2) previousPair = pair();
      return;
    }
    if (cameraPair) return;
    const s = api.state();
    if (heldSpace || e.button === 1 || s.mode === 'pan' || s.mode === 'orbit' || e.button === 2) {
      action = { type: (s.mode === 'orbit' || e.button === 2) && !heldSpace ? 'orbit' : 'pan', last: p };
      return;
    }
    if (s.mode === 'place') {
      if (s.locked[s.layer] || !s.visible[s.layer]) {
        api.notify('表示中でロックされていないレイヤーを選んでください');
        return;
      }
      const original = api.newObject();
      action = { type: 'place', original, start: p, source: s.objects, mode: s.mode, selection: s.selected };
      dragAt(p);
      return;
    }
    const editable = (o) => o && s.visible[o.layer] && !s.locked[o.layer];
    const byId = s.objectsById;
    const hits = vp.hit(p.x, p.y).filter((id) => editable(byId.get(id)));
    const selected = new Set(s.selected);
    const original = byId.get(hits.find((id) => selected.has(id)));
    const items = s.selected.map((id) => byId.get(id)).filter(editable);
    action = {
      type: 'tap',
      original,
      items,
      ids: items.map((o) => o.id),
      source: s.objects,
      mode: s.mode,
      selection: s.selected,
      hits,
      start: p,
      last: p,
      extend: e.shiftKey || s.multi,
      axis: s.resizeMode,
    };
    const target = hits[0];
    if (target && e.pointerType !== 'mouse') {
      pressTimer = setTimeout(() => {
        if (action?.type === 'tap' && current(action, api.state()) && pointers.size === 1) {
          action = { type: 'done' };
          if (!original) api.select([target]);
          api.inspect();
        }
      }, 570);
    }
  }
  canvas.addEventListener('pointerdown', startPointer);
  canvas.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (!pointers.has(e.pointerId)) {
      if (!pointers.size && e.pointerType === 'mouse') api.cursor(p);
      return;
    }
    pointers.set(e.pointerId, p);
    if (cameraPair) {
      if (pointers.size === 2) {
        const next = pair();
        if (previousPair) {
          vp.pan(next.x - previousPair.x, next.y - previousPair.y);
          vp.zoom(next.d / previousPair.d, next.x, next.y);
          api.draw();
        }
        previousPair = next;
      }
      return;
    }
    const a = action;
    if (!a) return;
    if (a.type === 'pan' || a.type === 'orbit') {
      vp[a.type](p.x - a.last.x, p.y - a.last.y);
      a.last = p;
      api.draw();
      return;
    }
    if (a.type === 'tap' && dist(a.start, p) > 5) {
      stopTimer();
      a.type = a.original ? (a.axis ? 'resize' : 'move') : 'done';
      if (a.type === 'move') a.anchor = vp.project(a.original.position);
      if (a.type === 'resize') a.direction = vp.axisVector(a.original, a.axis);
    }
    if (['move', 'place', 'resize'].includes(a.type)) {
      a.last = p;
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (action === a) dragAt(a.last);
        });
    }
  });
  function finish(e, aborted) {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.delete(e.pointerId);
    stopTimer();
    if (e.pointerType !== 'mouse' && !aborted) suppressCanvasClick = true;
    if (cameraPair) {
      if (pointers.size < 2) previousPair = null;
      if (pointers.size === 0) cameraPair = false;
      else if (pointers.size === 2) previousPair = pair();
      return;
    }
    const a = action;
    const s = api.state();
    if (!aborted && a && current(a, s)) {
      if (a.type === 'place') {
        dragAt(p, s);
        api.add(a.ghost);
      }
      if (a.type === 'move' || a.type === 'resize') {
        dragAt(p, s);
        api.replace(a.changed);
      }
      if (a.type === 'tap') api.pick(a.hits, a.extend);
    }
    cancel();
  }
  canvas.addEventListener('pointerup', (e) => finish(e, false));
  canvas.addEventListener('pointercancel', (e) => finish(e, true));
  canvas.addEventListener('lostpointercapture', (e) => finish(e, true));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (pointers.size) cancelAll();
      const p = local(e);
      vp.zoom(Math.exp(-Math.max(-400, Math.min(400, e.deltaY)) * 0.0016), p.x, p.y);
      api.draw();
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    if (
      e.code === 'Space' &&
      !document.querySelector('dialog[open]') &&
      e.target instanceof Element &&
      !e.target.closest('input,textarea,select,button,[contenteditable]:not([contenteditable="false"])')
    ) {
      heldSpace = true;
      e.preventDefault();
    }
    if (e.key === 'Escape') cancelAll();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') heldSpace = false;
  });
  window.addEventListener('blur', cancelAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAll();
  });
  return cancelAll;
}
