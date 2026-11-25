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
    () => {
      suppressCanvasClick = false;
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
    action = null;
    api.preview(null, []);
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }
  function cancelAll() {
    cancel();
    pointers.clear();
    cameraPair = false;
    previousPair = null;
    heldSpace = false;
  }
  function land(p, o, ids = []) {
    return vp.place(p.x, p.y, o.position.z, ids, api.state().snap ? api.state().step : 0);
  }
  function dragAt(p) {
    const a = action;
    if (!a) return;
    if (a.type === 'place') {
      const position = land(p, a.original);
      a.ghost = { ...a.original, position };
      api.preview(a.ghost, []);
    } else if (a.type === 'move') {
      const anchor = vp.project(a.original.position);
      const position = land(
        { x: anchor.x + p.x - a.start.x, y: anchor.y + p.y - a.start.y },
        a.original,
        a.items.map((o) => o.id),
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
      const origin = vp.project(a.original.position),
        axis = a.axis,
        offset = { ...a.original.position };
      offset[axis] += 1;
      const end = vp.project(offset);
      let dx = end.x - origin.x,
        dy = end.y - origin.y;
      if (dx * dx + dy * dy < 16) {
        dx = axis === 'y' ? 0 : 24;
        dy = axis === 'y' ? -24 : 0;
      }
      const delta = ((p.x - a.start.x) * dx + (p.y - a.start.y) * dy) / (dx * dx + dy * dy);
      const step = api.state().snap ? api.state().step : 0.01;
      a.changed = a.items.map((o) => ({
        ...o,
        size: { ...o.size, [axis]: Math.max(0.05, Math.round((o.size[axis] + delta) / step) * step) },
      }));
      api.preview(null, a.changed);
    }
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button > 2) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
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
    const s = api.state(),
      hits = vp
        .hit(p.x, p.y)
        .filter((id) => s.objects.some((o) => o.id === id && s.visible[o.layer] && !s.locked[o.layer]));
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
      action = { type: 'place', original, start: p };
      dragAt(p);
      return;
    }
    const original = s.objects.find((o) => s.selected.includes(o.id) && hits.includes(o.id));
    action = {
      type: 'tap',
      original,
      items: s.objects.filter(
        (o) => s.selected.includes(o.id) && s.visible[o.layer] && !s.locked[o.layer],
      ),
      hits,
      start: p,
      last: p,
      extend: e.shiftKey || s.multi,
      axis: s.resizeMode,
    };
    const target = hits[0];
    if (target && e.pointerType !== 'mouse') {
      pressTimer = setTimeout(() => {
        if (action?.type === 'tap' && pointers.size === 1) {
          action = { type: 'done' };
          api.select([target]);
          api.inspect();
        }
      }, 570);
    }
  });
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
    if (!aborted && a) {
      if (a.type === 'place') {
        dragAt(p);
        api.add(a.ghost);
      }
      if (a.type === 'move' || a.type === 'resize') {
        dragAt(p);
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
      !e.target.closest('input,textarea,select,button')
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
