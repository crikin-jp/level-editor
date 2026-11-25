import { catalog, makeObject, newStage, sampleStage, validateStage } from './model.js';
import {
  saveStage,
  loadStage,
  listStages,
  loadLastStage,
  downloadStage,
  shareStage,
  registerOffline,
} from './storage.js';
import { createViewport } from './viewport.js';
import { bindScene } from './interaction.js';
import { icons, thumbnail } from './icons.js';

const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icon = (n) => '<i data-icon="' + n + '"></i>';
const act = (a, n, label, extra = '') =>
  '<button type="button" data-act="' + a + '" ' + extra + '>' + icon(n) + esc(label) + '</button>';
const names = { front: '前景', play: 'プレイ領域', back: '背景' },
  colors = { front: '#80b3c8', play: '#e7bb70', back: '#ab9cc7' };
const axes = ['x', 'y', 'z'],
  axisColors = ['#df9b86', '#a8c99a', '#91b5d4'];
const defaults = () => ({
  visible: { front: true, play: true, back: true },
  locked: { front: false, play: false, back: false },
  z: { front: 3, play: 0, back: -3 },
});
const state = {
  stage: sampleStage(),
  selected: [],
  mode: 'select',
  layer: 'play',
  type: 'enemy:slime',
  multi: false,
  repeat: false,
  grid: true,
  snap: true,
  step: 0.5,
  markers: true,
  shadows: true,
  quality: 'high',
  resizeMode: null,
};
let prefs = defaults(),
  ghost = null,
  overlays = [],
  renderId = 0,
  undo = [],
  redo = [],
  sequence = 0,
  writeQueue = Promise.resolve(),
  saveFailed = false,
  offline = false,
  updateWorker = null,
  ready = false,
  toastTimer,
  installEvent,
  dialogPage = '',
  pendingSelect = null,
  storeChoice = [],
  menuDialogSnapshot = null;
const dialog = $('#dialog'),
  canvas = $('#scene'),
  vp = createViewport(canvas);
const objects = () => state.stage.objects;
const selected = () =>
  objects().filter(
    (o) => state.selected.includes(o.id) && prefs.visible[o.layer] && !prefs.locked[o.layer],
  );
const available = (o) => prefs.visible[o.layer] && !prefs.locked[o.layer];
const snapshot = () => ({ stage: state.stage, selected: [...state.selected] });
const round = (v) => Math.round(v * 1e6) / 1e6;
const signature = (o) =>
  catalog.find((t) => t.typeId === o.typeId) || catalog.find((t) => t.kind === o.kind);
const mobile = () => matchMedia('(max-width:900px),(max-height:550px) and (pointer:coarse)').matches;
function toast(s) {
  const el = $('#toast');
  el.hidden = false;
  el.textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3000);
}
function draw() {
  if (renderId || document.hidden) return;
  renderId = requestAnimationFrame(() => {
    renderId = 0;
    const replacements = new Map(overlays.map((o) => [o.id, o]));
    vp.draw(replacements.size ? objects().map((o) => replacements.get(o.id) || o) : objects(), {
      selected: state.selected,
      ghost,
      grid: state.grid,
      markers: state.markers,
      visible: prefs.visible,
      quality: state.quality,
      shadows: state.shadows,
      resizeMode: state.resizeMode,
    });
    $('#zoom').textContent = Math.round(vp.camera.scale * 100) + '%';
    $('#view-label').textContent =
      { default: '3D 横視点', side: '真横', top: '真上', custom: '自由視点' }[vp.camera.view] ||
      '自由視点';
  });
}
function thumbnails(root) {
  for (const c of root.querySelectorAll('canvas[data-kind]'))
    thumbnail(c, c.dataset.kind, c.dataset.type);
}
function catalogView() {
  const term = $('#search').value.trim().toLowerCase(),
    root = $('#catalog');
  const closed = new Set([...root.querySelectorAll('details:not([open])')].map((d) => d.dataset.group));
  root.innerHTML = '';
  for (const group of [...new Set(catalog.map((t) => t.group))]) {
    const entries = catalog.filter(
      (t) => t.group === group && (!term || (t.label + t.group + t.typeId).toLowerCase().includes(term)),
    );
    if (!entries.length) continue;
    const tiles = entries
      .map(
        (t) =>
          '<button class="tile" data-template="' +
          esc(t.typeId) +
          '" aria-label="' +
          esc(t.label) +
          'を配置"><canvas class="mini" data-kind="' +
          t.kind +
          '" data-type="' +
          esc(t.typeId) +
          '"></canvas><span>' +
          esc(t.label) +
          '</span></button>',
      )
      .join('');
    root.insertAdjacentHTML(
      'beforeend',
      '<details class="group" data-group="' +
        group +
        '" ' +
        (!closed.has(group) || term ? 'open' : '') +
        '><summary>' +
        icon('down') +
        group +
        '<small>' +
        entries.length +
        '</small></summary><div class="tiles">' +
        tiles +
        '</div></details>',
    );
  }
  if (!root.children.length) root.innerHTML = '<p class="hint">一致する配置物がありません。</p>';
  thumbnails(root);
  icons(root);
  syncButtons();
}
function heading(n, t, unit = '') {
  return '<h3 class="prop-head">' + icon(n) + t + '<small class="unit">' + unit + '</small></h3>';
}
function vector(o, key, label, n, unit) {
  return (
    '<section class="prop-section">' +
    heading(n, label, unit) +
    '<div class="axis-line">' +
    axes
      .map((a, i) => {
        const id = key + '-' + a,
          title = label + ' ' + a.toUpperCase(),
          val = round(o[key][a]);
        return (
          '<div class="axis-field" style="--axis:' +
          axisColors[i] +
          '"><label for="' +
          id +
          '"><b>' +
          a.toUpperCase() +
          '</b><input aria-label="' +
          title +
          '" id="' +
          id +
          '" data-vector="' +
          key +
          '" data-axis="' +
          a +
          '" type="number" step="any" ' +
          (key === 'size' ? 'min="0.000001"' : '') +
          ' value="' +
          val +
          '"></label><div class="stepper"><button data-step="' +
          key +
          '" data-axis="' +
          a +
          '" data-dir="-1" aria-label="' +
          title +
          'を減らす">−</button><button data-step="' +
          key +
          '" data-axis="' +
          a +
          '" data-dir="1" aria-label="' +
          title +
          'を増やす">＋</button></div></div>'
        );
      })
      .join('') +
    '</div>' +
    (key === 'size'
      ? '<div class="resize-options">' +
        axes
          .map(
            (a) =>
              '<button data-resize="' +
              a +
              '" class="' +
              (state.resizeMode === a ? 'on' : '') +
              '" title="選択物をドラッグして変更">' +
              { x: '幅', y: '高さ', z: '奥行き' }[a] +
              'をドラッグ</button>',
          )
          .join('') +
        '</div>'
      : '') +
    '</section>'
  );
}
function settingsView(o) {
  let s = '<section class="prop-section">' + heading('settings', '個別設定');
  if (o.kind === 'enemy')
    s +=
      '<label class="field">向き<select data-field="facing"><option value="left" ' +
      (o.settings.facing === 'left' ? 'selected' : '') +
      '>左向き</option><option value="right" ' +
      (o.settings.facing === 'right' ? 'selected' : '') +
      '>右向き</option></select></label>';
  const labels = {
    pointId: '地点ID',
    linkId: '接続先ID',
    speed: '速度',
    damage: 'ダメージ',
    initiallyOpen: '初期状態で開く',
  };
  for (const [key, label] of Object.entries(labels)) {
    if (!(key in o.settings)) continue;
    const val = o.settings[key];
    s +=
      '<label class="field">' +
      label +
      (typeof val === 'boolean'
        ? '<select data-setting="' +
          key +
          '"><option value="false" ' +
          (!val ? 'selected' : '') +
          '>いいえ</option><option value="true" ' +
          (val ? 'selected' : '') +
          '>はい</option></select>'
        : '<input data-setting="' +
          key +
          '" type="' +
          (typeof val === 'number' ? 'number' : 'text') +
          '" value="' +
          esc(val) +
          '">') +
      '</label>';
  }
  return (
    s +
    '<details><summary class="hint">設定JSON</summary><label class="field"><textarea data-field="settings" rows="5" aria-label="個別設定JSON">' +
    esc(JSON.stringify(o.settings, null, 2)) +
    '</textarea></label></details></section>'
  );
}
function inspector() {
  const root = $('#properties'),
    items = selected(),
    o = items[0];
  if (!o) {
    root.innerHTML =
      '<p class="empty-inspector">ステージ上の物体を選ぶと、位置や寸法を編集できます。</p>';
    syncButtons();
    return;
  }
  const multi = items.length > 1,
    t = signature(o);
  let s =
    '<div class="obj-card"><canvas class="mini" data-kind="' +
    o.kind +
    '" data-type="' +
    esc(o.typeId) +
    '"></canvas><div><h3>' +
    esc(multi ? items.length + '個を選択中' : o.name) +
    '</h3><small>' +
    esc(multi ? '複数選択' : o.typeId) +
    '</small><div class="tag">' +
    esc(multi ? 'まとめて編集' : t?.group || o.kind) +
    '</div></div></div>';
  if (!multi) {
    s +=
      '<label class="field">名前<input data-field="name" value="' +
      esc(o.name) +
      '"></label><div class="control-pair"><label class="field">レイヤー<select data-field="layer">' +
      Object.entries(names)
        .map(
          ([k, v]) =>
            '<option value="' + k + '" ' + (k === o.layer ? 'selected' : '') + '>' + v + '</option>',
        )
        .join('') +
      '</select></label><label class="field">種類ID<input data-field="typeId" value="' +
      esc(o.typeId) +
      '"></label></div>';
  } else s += '<p class="hint">数値を変えると、選択した物体すべてに同じ差分が加わります。</p>';
  s +=
    vector(o, 'position', '位置', 'move', 'm') +
    vector(o, 'size', '寸法', 'scale', 'm') +
    vector(o, 'rotation', '回転', 'orbit', '°');
  if (!multi) s += settingsView(o);
  root.innerHTML = s;
  thumbnails(root);
  icons(root);
  syncButtons();
}
function rows() {
  return Object.keys(names)
    .map((k) => {
      const count = objects().filter((o) => o.layer === k).length;
      return (
        '<div class="layer-row ' +
        (state.layer === k ? 'current' : '') +
        '"><button class="layer-pick" data-layer="' +
        k +
        '" aria-label="' +
        names[k] +
        'を編集"><b style="background:' +
        colors[k] +
        '"></b>' +
        names[k] +
        '</button><small>' +
        count +
        '</small><button class="icon-only ' +
        (!prefs.visible[k] ? 'muted' : '') +
        '" data-layertoggle="visible" data-key="' +
        k +
        '" aria-label="' +
        names[k] +
        'の表示を切替" aria-pressed="' +
        prefs.visible[k] +
        '">' +
        icon(prefs.visible[k] ? 'eye' : 'hidden') +
        '</button><button class="icon-only ' +
        (!prefs.locked[k] ? 'muted' : '') +
        '" data-layertoggle="locked" data-key="' +
        k +
        '" aria-label="' +
        names[k] +
        'のロックを切替" aria-pressed="' +
        prefs.locked[k] +
        '">' +
        icon(prefs.locked[k] ? 'lock' : 'unlock') +
        '</button></div>'
      );
    })
    .join('');
}
function layers() {
  const html = rows();
  $('#layer-rows').innerHTML = html;
  icons($('#layer-rows'));
  $('#object-count').textContent = objects().length + ' オブジェクト';
  $('#active-layer').textContent = '編集レイヤー　' + names[state.layer];
  if (dialog.open && dialogPage === 'layers') {
    const root = $('.layer-dialog');
    root.innerHTML = html;
    icons(root);
  }
}
function syncButtons() {
  for (const el of $$('[data-act^="mode-"]')) {
    const on = el.dataset.act === 'mode-' + state.mode;
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', on);
  }
  for (const k of ['multi', 'grid', 'snap'])
    for (const el of $$('[data-act="' + k + '"]')) {
      el.classList.toggle('on', state[k]);
      el.setAttribute('aria-pressed', state[k]);
    }
  for (const t of $$('.tile'))
    t.classList.toggle('active', t.dataset.template === state.type && state.mode === 'place');
  for (const name of ['delete', 'duplicate', 'undo', 'redo'])
    for (const b of $$('[data-act="' + name + '"]'))
      b.disabled = name === 'undo' ? !undo.length : name === 'redo' ? !redo.length : !selected().length;
  canvas.style.cursor = {
    pan: 'grab',
    orbit: 'grab',
    place: 'crosshair',
    select: state.resizeMode ? 'nwse-resize' : 'default',
  }[state.mode];
}
function refresh() {
  state.selected = selected().map((o) => o.id);
  $('#stage-name').textContent = state.stage.name;
  layers();
  inspector();
  syncButtons();
  draw();
}
function save() {
  const s = state.stage,
    ticket = ++sequence,
    el = $('#saved');
  el.textContent = '保存中';
  el.dataset.error = 'false';
  const task = writeQueue.then(() => saveStage(s));
  writeQueue = task.catch(() => {});
  return task
    .then(() => {
      if (ticket === sequence) {
        saveFailed = false;
        el.dataset.error = 'false';
        el.textContent = '端末に保存済み';
      }
    })
    .catch((err) => {
      if (ticket === sequence) {
        saveFailed = true;
        el.dataset.error = 'true';
        el.textContent = '保存できません';
        toast('保存できません。ファイルから再試行またはJSON書き出しを選べます。');
      }
      throw err;
    });
}
function autosave() {
  void save().catch(() => {});
}
function change(next, ids = state.selected) {
  if (JSON.stringify(next) === JSON.stringify(state.stage)) {
    setSelection(ids);
    return;
  }
  try {
    validateStage(next);
  } catch (error) {
    toast(error.message);
    inspector();
    return;
  }
  undo.push(snapshot());
  if (undo.length > 100) undo.shift();
  redo = [];
  state.stage = next;
  state.selected = [...ids];
  refresh();
  autosave();
}
function changeObjects(items, ids = state.selected) {
  change({ ...state.stage, objects: items }, ids);
}
function setSelection(ids) {
  state.selected = ids.filter((id) => objects().some((o) => o.id === id && available(o)));
  state.resizeMode = null;
  inspector();
  draw();
}
function replace(items) {
  if (!items?.length) return;
  const map = new Map(items.map((o) => [o.id, o]));
  changeObjects(objects().map((o) => map.get(o.id) || o));
}
function mode(which) {
  state.mode = which;
  state.resizeMode = null;
  syncButtons();
  draw();
}
function switchStage(next) {
  state.stage = next;
  state.selected = [];
  state.resizeMode = null;
  state.layer = 'play';
  undo = [];
  redo = [];
  prefs = defaults();
  mode('select');
  vp.view('default');
  closePanel();
  dialog.close();
  refresh();
  autosave();
}
function panel(which) {
  for (const el of $$('.side')) el.classList.toggle('open', el.id === which);
  for (const b of $$('.mobile-nav button')) b.classList.toggle('on', b.dataset.act === which);
}
function closePanel() {
  panel('');
}
function history(back) {
  const source = back ? undo : redo,
    dest = back ? redo : undo;
  const past = source.pop();
  if (!past) return;
  dest.push(snapshot());
  state.stage = past.stage;
  state.selected = past.selected;
  refresh();
  autosave();
}
function popup(page, title, content) {
  dialogPage = page;
  $('#dialog-title').textContent = title;
  $('#dialog-body').innerHTML = content;
  icons(dialog);
  if (!dialog.open) dialog.showModal();
}
function menu(title, page, buttons) {
  popup(page, title, '<div class="menu-list">' + buttons + '</div>');
}
function pick(hits, extend) {
  if (!hits.length) {
    if (!extend) setSelection([]);
    return;
  }
  const use = (id) =>
    setSelection(
      extend
        ? state.selected.includes(id)
          ? state.selected.filter((i) => i !== id)
          : [...state.selected, id]
        : [id],
    );
  if (hits.length === 1) {
    use(hits[0]);
    return;
  }
  pendingSelect = use;
  menu(
    '重なっている配置物',
    'pick',
    hits
      .map((id) => {
        const o = objects().find((x) => x.id === id);
        return (
          '<button data-pick="' +
          esc(id) +
          '">' +
          icon('cube') +
          esc(o.name) +
          '<small>' +
          esc(names[o.layer]) +
          '</small></button>'
        );
      })
      .join(''),
  );
}
function duplicate() {
  const items = selected().map((o) => {
    const item = structuredClone(o);
    item.id = makeObject('ground:grass').id;
    item.position.x = round(item.position.x + state.step);
    return item;
  });
  if (items.length)
    changeObjects(
      [...objects(), ...items],
      items.map((o) => o.id),
    );
}
function remove() {
  const ids = new Set(selected().map((o) => o.id));
  if (ids.size)
    changeObjects(
      objects().filter((o) => !ids.has(o.id)),
      [],
    );
}
function setVector(key, a, value) {
  const items = selected(),
    base = items[0];
  if (!base || !Number.isFinite(value)) {
    inspector();
    return;
  }
  const delta = value - base[key][a];
  replace(
    items.map((o) => ({
      ...o,
      [key]: {
        ...o[key],
        [a]: key === 'size' ? Math.max(0.000001, round(o[key][a] + delta)) : round(o[key][a] + delta),
      },
    })),
  );
}
function objectEdit(fn) {
  const first = selected()[0];
  if (first) replace([fn(first)]);
}
function stageForm(creating) {
  popup(
    creating ? 'new' : 'rename',
    creating ? '新規ステージ' : 'ステージ名を変更',
    '<form id="stage-form"><label class="field">ステージ名<input class="form-input" id="name-input" required maxlength="180" value="' +
      esc(creating ? '新しいステージ' : state.stage.name) +
      '"></label><button class="dialog-cta" type="submit">' +
      (creating ? '作成' : '変更を保存') +
      '</button></form>',
  );
  $('#stage-form').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#name-input').value.trim();
    if (!name) return;
    if (creating) {
      guardSwitch(() => switchStage(newStage(name)));
    } else {
      change({ ...state.stage, name });
      dialog.close();
    }
  };
  $('#name-input').select();
}
async function guardSwitch(go) {
  try {
    await save();
    go();
  } catch {
    popup(
      'save-fail',
      '端末に保存できません',
      '<p class="hint">現在の編集をJSONに書き出してからステージを切り替えられます。</p>' +
        act('export-before-switch', 'download', '書き出して切り替える') +
        act('retry', 'save', '再試行'),
    );
    menuDialogSnapshot = go;
  }
}
function fileMenu() {
  menu(
    'ファイル',
    'file',
    act('new', 'plus', '新規ステージ') +
      act('saved-stages', 'folder', '保存済みステージ') +
      act('import', 'upload', 'JSONを読み込む') +
      '<hr>' +
      act('export', 'download', 'JSONを書き出す') +
      act('share', 'share', 'JSONを共有') +
      '<a class="menu-download" href="./godot-example.zip" download>' +
      icon('cube') +
      'Godot用プロジェクト</a>' +
      (saveFailed ? act('retry', 'save', '端末への保存を再試行') : '') +
      '<hr>' +
      act('home', 'mountain', '起動画面') +
      act('help', 'keyboard', '操作ガイド'),
  );
}
function home() {
  popup(
    'home',
    '起動画面',
    '<div class="home-logo"><span class="brandmark" data-icon="mountain"></span><div><strong>LEVEL EDITOR</strong><small>RIDGELINE · 2.5D Stage Builder</small></div></div><div class="menu-list">' +
      act('continue', 'play', '前回の編集を続ける') +
      act('new', 'plus', '新規ステージ') +
      act('saved-stages', 'folder', '保存済みステージ') +
      act('import', 'upload', 'JSONを読み込む') +
      act('display', 'sliders', '設定') +
      '</div><p class="home-state">' +
      (offline ? 'オフライン利用可' : 'オフライン準備中') +
      '</p>',
  );
}
function showDisplay() {
  const toggle = (k, l) =>
    '<label><input type="checkbox" data-pref="' +
    k +
    '" ' +
    (state[k] ? 'checked' : '') +
    '>' +
    l +
    '</label>';
  popup(
    'display',
    '表示と配置の設定',
    '<div class="checks">' +
      toggle('grid', 'グリッドを表示') +
      toggle('snap', 'グリッドに吸着') +
      toggle('markers', '配置マーカーを表示') +
      toggle('shadows', '影を表示') +
      '<label>描画品質<select id="quality"><option value="high">標準</option><option value="low" ' +
      (state.quality === 'low' ? 'selected' : '') +
      '>軽量</option></select></label><label>グリッド間隔<select id="step">' +
      [0.1, 0.25, 0.5, 1, 2]
        .map(
          (n) =>
            '<option value="' +
            n +
            '" ' +
            (state.step === n ? 'selected' : '') +
            '>' +
            n +
            ' m</option>',
        )
        .join('') +
      '</select></label><label>配置するZ座標 <input id="layer-z" type="number" step="any" value="' +
      prefs.z[state.layer] +
      '"> m</label>' +
      (updateWorker ? act('update', 'download', '保存して更新を適用') : '') +
      (installEvent ? act('install', 'plus', 'ホーム画面に追加') : '') +
      '</div><p class="home-state">' +
      (offline ? 'オフライン利用可' : 'オフライン準備中') +
      '</p>',
  );
}
function guide() {
  popup(
    'guide',
    '操作ガイド',
    '<dl class="guide"><dt>配置</dt><dd>パレットで種類を選び、床や足場に置きます。指を離すまで位置を調整できます。</dd><dt>移動</dt><dd>選んだ物体をドラッグ。寸法欄で幅・高さ・奥行きを選ぶとドラッグでサイズを変えられます。</dd><dt>カメラ</dt><dd>2本指で移動・ピンチでズーム。回転は専用ボタンを使います。マウスはホイールでズーム、右ドラッグで回転できます。</dd><dt>複数選択</dt><dd>設定の「複数選択」か Shift＋クリックで追加。重なった物体は一覧から選べます。</dd><dt>キー操作</dt><dd>V 選択 ／ P 配置 ／ H カメラ ／ R 回転<br>Ctrl＋D 複製 ／ Delete 削除<br>Ctrl＋Z 元に戻す ／ Ctrl＋Shift＋Z やり直す</dd><dt>持ち運び</dt><dd>ファイルからJSONを書き出し、別の端末やGodotで開きます。</dd><dt>ホーム画面</dt><dd>AndroidはChromeのメニューからインストール。iPhoneはSafariの共有から「ホーム画面に追加」を選び、Webアプリで開きます。</dd></dl>',
  );
}

async function action(a) {
  if (!ready) return;
  if (a === 'close-dialog' || a === 'continue') {
    dialog.close();
    return;
  }
  if (a.startsWith('mode-')) {
    closePanel();
    mode(a.slice(5));
    return;
  }
  if (a === 'palette' || a === 'inspector') {
    panel($('#' + a).classList.contains('open') ? '' : a);
    return;
  }
  if (a === 'close-panel') {
    closePanel();
    return;
  }
  if (a === 'export') {
    downloadStage(state.stage);
    if (dialog.open) dialog.close();
    toast('ステージを書き出しました');
    return;
  }
  if (a === 'share') {
    const result = await shareStage(state.stage);
    dialog.close();
    if (result !== 'cancelled')
      toast(result === 'shared' ? 'ステージを共有しました' : 'JSONを書き出しました');
    return;
  }
  if (a === 'export-before-switch') {
    downloadStage(state.stage);
    const go = menuDialogSnapshot;
    menuDialogSnapshot = null;
    go?.();
    return;
  }
  if (a === 'retry') {
    await save();
    if (dialog.open) dialog.close();
    return;
  }
  if (a === 'duplicate') {
    duplicate();
    return;
  }
  if (a === 'delete') {
    remove();
    return;
  }
  if (a === 'undo' || a === 'redo') {
    history(a === 'undo');
    return;
  }
  if (['multi', 'grid', 'snap'].includes(a)) {
    state[a] = !state[a];
    syncButtons();
    draw();
    if (a === 'multi') toast(state.multi ? '複数選択中。物体を順に選べます' : '複数選択を解除しました');
    return;
  }
  if (a === 'layers') {
    closePanel();
    popup('layers', 'レイヤー', '<div class="layer-dialog">' + rows() + '</div>');
    return;
  }
  if (a === 'layerhelp') {
    popup(
      'layer-info',
      'レイヤー',
      '<p class="hint">名前を押すと配置先が切り替わります。目のボタンで表示、鍵で編集ロックを切り替えます。配置時のZ座標は表示設定から変更できます。</p>',
    );
    return;
  }
  if (a === 'file') {
    fileMenu();
    return;
  }
  if (a === 'home') {
    home();
    return;
  }
  if (a === 'help') {
    guide();
    return;
  }
  if (a === 'display') {
    showDisplay();
    return;
  }
  if (a === 'new' || a === 'rename') {
    stageForm(a === 'new');
    return;
  }
  if (a === 'import') {
    if (dialog.open) dialog.close();
    $('#file-input').click();
    return;
  }
  if (a === 'saved-stages') {
    storeChoice = await listStages();
    menu(
      '保存済みステージ',
      'saved-stages',
      storeChoice
        .map(
          (o, i) =>
            '<button data-open-stage="' +
            i +
            '">' +
            icon('map') +
            esc(o.name) +
            '<small>' +
            esc(new Date(o.updatedAt).toLocaleDateString('ja-JP')) +
            '</small></button>',
        )
        .join('') || '<p class="hint">保存済みのステージはありません。</p>',
    );
    return;
  }
  if (a === 'views') {
    menu(
      '視点',
      'views',
      act('view-default', 'cube', '3D 横視点') +
        act('view-side', 'side', '真横') +
        act('view-top', 'top', '真上'),
    );
    return;
  }
  if (a === 'reset' || a.startsWith('view-')) {
    vp.view(a === 'reset' ? 'default' : a.slice(5));
    if (dialog.open) dialog.close();
    draw();
    return;
  }
  if (a === 'zoom-in' || a === 'zoom-out') {
    vp.zoom(a === 'zoom-in' ? 1.2 : 1 / 1.2);
    draw();
    return;
  }
  if (a === 'update' && updateWorker) {
    await save();
    await updateWorker();
    location.reload();
    return;
  }
  if (a === 'install' && installEvent) {
    await installEvent.prompt();
    installEvent = null;
    showDisplay();
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!ready || !b || b.disabled) return;
  try {
    if (b.dataset.act) {
      await action(b.dataset.act);
      return;
    }
    if (b.dataset.template) {
      state.type = b.dataset.template;
      mode('place');
      closePanel();
      return;
    }
    if (b.dataset.resize) {
      const v = b.dataset.resize;
      state.mode = 'select';
      state.resizeMode = state.resizeMode === v ? null : v;
      inspector();
      if (state.resizeMode) {
        closePanel();
        toast('選択物をドラッグして寸法を変更');
      }
      draw();
      return;
    }
    if (b.dataset.step) {
      const o = selected()[0];
      if (o)
        setVector(
          b.dataset.step,
          b.dataset.axis,
          o[b.dataset.step][b.dataset.axis] +
            Number(b.dataset.dir) * (b.dataset.step === 'rotation' ? 5 : state.step),
        );
      return;
    }
    if (b.dataset.layer) {
      state.layer = b.dataset.layer;
      layers();
      return;
    }
    if (b.dataset.layertoggle) {
      const field = b.dataset.layertoggle,
        k = b.dataset.key;
      prefs[field][k] = !prefs[field][k];
      refresh();
      return;
    }
    if (b.dataset.pick) {
      const cb = pendingSelect;
      pendingSelect = null;
      dialog.close();
      cb?.(b.dataset.pick);
      return;
    }
    if (b.dataset.openStage !== undefined) {
      const stage = await loadStage(storeChoice[Number(b.dataset.openStage)].id);
      if (stage) await guardSwitch(() => switchStage(stage));
      return;
    }
  } catch (error) {
    toast(error.message || '操作を完了できませんでした');
  }
});
document.addEventListener('change', (e) => {
  if (!ready) return;
  const el = e.target;
  if (el.id === 'repeat') {
    state.repeat = el.checked;
    return;
  }
  if (el.dataset.pref) {
    state[el.dataset.pref] = el.checked;
    syncButtons();
    draw();
    return;
  }
  if (el.id === 'quality') {
    state.quality = el.value;
    draw();
    return;
  }
  if (el.id === 'step') {
    state.step = Number(el.value);
    return;
  }
  if (el.id === 'layer-z') {
    if (el.value !== '' && Number.isFinite(el.valueAsNumber)) prefs.z[state.layer] = el.valueAsNumber;
    else el.value = prefs.z[state.layer];
    return;
  }
  if (el.dataset.vector) {
    setVector(el.dataset.vector, el.dataset.axis, el.valueAsNumber);
    return;
  }
  const key = el.dataset.field,
    sk = el.dataset.setting;
  if (key === 'settings') {
    try {
      const settings = JSON.parse(el.value);
      if (!settings || Array.isArray(settings) || typeof settings !== 'object') throw Error();
      objectEdit((o) => ({ ...o, settings }));
    } catch {
      toast('個別設定はJSONオブジェクトで入力してください');
      inspector();
    }
    return;
  }
  if (key === 'facing') {
    objectEdit((o) => ({ ...o, settings: { ...o.settings, facing: el.value } }));
    return;
  }
  if (key === 'name' || key === 'typeId' || key === 'layer') {
    if (!el.value.trim()) {
      inspector();
      return;
    }
    objectEdit((o) => ({ ...o, [key]: el.value.trim() }));
    return;
  }
  if (sk) {
    objectEdit((o) => {
      const old = o.settings[sk],
        val =
          typeof old === 'boolean'
            ? el.value === 'true'
            : typeof old === 'number'
              ? el.valueAsNumber
              : el.value;
      if (typeof val === 'number' && !Number.isFinite(val)) return o;
      return { ...o, settings: { ...o.settings, [sk]: val } };
    });
  }
});
$('#file-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const value = validateStage(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
    await guardSwitch(() => {
      switchStage(value);
      toast('「' + value.name + '」を読み込みました');
    });
  } catch (err) {
    popup(
      'import-error',
      '読み込みできません',
      '<p class="form-error">' +
        esc(err instanceof SyntaxError ? 'JSONの構文に誤りがあります。' : err.message) +
        '</p><p class="hint">現在のステージはそのまま編集できます。</p>' +
        act('close-dialog', 'check', '編集に戻る'),
    );
  }
});
$('#saved').addEventListener('click', () => {
  if (saveFailed) fileMenu();
});
$('#search').addEventListener('input', catalogView);
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
});
dialog.addEventListener('close', () => {
  pendingSelect = null;
  dialogPage = '';
});
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
});
window.addEventListener('appinstalled', () => {
  installEvent = null;
});
const abortGesture = bindScene(canvas, {
  viewport: vp,
  state: () => ({ ...state, objects: objects(), visible: prefs.visible, locked: prefs.locked }),
  notify: toast,
  draw,
  select: setSelection,
  pick,
  inspect: () => {
    if (mobile()) panel('inspector');
    else $('#properties input')?.focus();
  },
  newObject: () => {
    const o = makeObject(state.type);
    o.layer = state.layer;
    o.position.z = prefs.z[state.layer];
    return o;
  },
  preview: (g, arr) => {
    ghost = g;
    overlays = arr;
    draw();
  },
  add: (o) => {
    if (!ready || !o || !available(o)) return;
    changeObjects([...objects(), o], [o.id]);
    if (!state.repeat) mode('select');
  },
  replace,
  cursor: (p) => {
    const pos = vp.plane(p.x, p.y, prefs.z[state.layer]);
    $('#cursor-pos').textContent =
      'X ' + pos.x.toFixed(1) + '　 Y ' + pos.y.toFixed(1) + '　 Z ' + pos.z.toFixed(1);
  },
});
document.addEventListener('keydown', (e) => {
  if (!ready || dialog.open || e.target.closest('input,textarea,select,[contenteditable=true]')) return;
  const key = e.key.toLowerCase(),
    mod = e.ctrlKey || e.metaKey;
  if (key === 'escape') {
    abortGesture();
    closePanel();
    mode('select');
    return;
  }
  if (mod && ['z', 'y', 'd', 's'].includes(key)) {
    e.preventDefault();
    if (key === 'd') duplicate();
    else if (key === 's') downloadStage(state.stage);
    else history(key === 'z' && !e.shiftKey);
    return;
  }
  if (mod || e.altKey) return;
  if (key === 'delete' || key === 'backspace') {
    e.preventDefault();
    remove();
    return;
  }
  if (key === '/') {
    e.preventDefault();
    if (mobile()) panel('palette');
    $('#search').focus();
    return;
  }
  const m = { v: 'select', p: 'place', h: 'pan', r: 'orbit' }[key];
  if (m) mode(m);
});
new ResizeObserver(draw).observe(canvas);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) draw();
});
icons();
catalogView();
async function start() {
  let restored = null,
    canSave = true;
  try {
    restored = await loadLastStage();
  } catch (err) {
    canSave = false;
    saveFailed = true;
    $('#saved').dataset.error = 'true';
    $('#saved').textContent = '保存できません';
    toast(err.message);
  }
  if (restored) state.stage = restored;
  state.selected = objects().some((o) => o.id === 'moss-slime') ? ['moss-slime'] : [];
  ready = true;
  refresh();
  if (canSave) {
    if (!restored) autosave();
    else $('#saved').textContent = '端末に保存済み';
  }
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) home();
  registerOffline(({ ready: ok, update }) => {
    offline = ok;
    updateWorker = update;
    const el = $('#offline');
    el.classList.toggle('ready', ok);
    el.innerHTML = '<b></b>' + (ok ? 'オフライン利用可' : 'オフライン準備中');
    if (dialogPage === 'home') home();
    if (dialogPage === 'display') showDisplay();
    if (update) {
      toast('更新があります。表示設定から保存して適用できます。');
      $('#saved').title = '表示設定から更新できます';
    }
  });
}
start();
