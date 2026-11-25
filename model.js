const vector = (x, y, z) => ({ x, y, z });

function entry(kind, typeId, label, group, size, settings = {}) {
  return { kind, typeId, label, group, size: vector(...size), settings };
}

export const catalog = [
  entry('ground', 'ground:grass', '草地', '地形', [6, 2.4, 4]),
  entry('wall', 'wall:stone', '石壁', '地形', [1, 3, 3]),
  entry('block', 'block:stone', '石ブロック', '地形', [2, 1.4, 2.6]),
  entry('highland', 'highland:grass', '高台', '地形', [5, 3, 4]),
  entry('platform', 'platform:stone', '固定足場', '足場', [2.8, 0.45, 2.4]),
  entry('slope', 'slope:grass', '斜面', '足場', [3, 1.4, 3]),
  entry('enemy', 'enemy:slime', 'スライム', '敵', [1.15, 0.85, 0.95], { facing: 'left' }),
  entry('enemy', 'enemy:sentinel', '石の番兵', '敵', [0.95, 1.45, 0.85], { facing: 'left' }),
  entry('heal', 'heal:flask', '回復薬', 'アイテム', [0.55, 0.8, 0.55]),
  entry('collectible', 'collectible:amber', '琥珀のかけら', 'アイテム', [0.5, 0.65, 0.44]),
  entry('chest', 'chest:wood', '宝箱', 'アイテム', [1.05, 0.85, 0.82]),
  entry('start', 'start:flag', '開始地点', '進行地点', [0.85, 1.85, 0.5], { pointId: 'start' }),
  entry('goal', 'goal:gate', 'ゴール', '進行地点', [1.2, 2.15, 0.75], { pointId: 'goal' }),
  entry('checkpoint', 'checkpoint:beacon', 'チェックポイント', '進行地点', [0.7, 1.45, 0.65], {
    pointId: 'checkpoint',
  }),
  entry('door', 'door:stone', '扉', 'ギミック', [1.5, 2.2, 0.8], { linkId: '', initiallyOpen: false }),
  entry('switch', 'switch:floor', 'スイッチ', 'ギミック', [1, 0.28, 0.85], { linkId: '' }),
  entry('moving_platform', 'moving_platform:stone', '可動床', 'ギミック', [3, 0.5, 2.2], { speed: 1 }),
  entry('trap', 'trap:spikes', 'トラップ', 'ギミック', [1.45, 0.55, 1.35], { damage: 1 }),
];

const templates = new Map(catalog.map((item) => [item.typeId, item]));
const kinds = new Set(catalog.map((item) => item.kind));
const layers = new Set(['play', 'front', 'back']);
const clone = (value) => structuredClone(value);
export const freshId = () =>
  globalThis.crypto.randomUUID?.() ??
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

export function makeObject(typeId) {
  const template = templates.get(typeId);
  if (!template) throw new Error('パレットにない種類です。');
  return {
    id: freshId(),
    kind: template.kind,
    typeId,
    name: template.label,
    position: vector(0, 0, 0),
    size: clone(template.size),
    rotation: vector(0, 0, 0),
    layer: 'play',
    settings: clone(template.settings),
  };
}

export function newStage(name = '新しいステージ') {
  return { format: 'level-editor', version: 1, id: freshId(), name, objects: [] };
}

function sampleObject(id, typeId, x, y, z, dimensions, layer = 'play') {
  const template = templates.get(typeId);
  return {
    id,
    name: template.label,
    kind: template.kind,
    typeId,
    position: vector(x, y, z),
    rotation: vector(0, 0, 0),
    size: dimensions ? vector(...dimensions) : clone(template.size),
    layer,
    settings: clone(template.settings),
  };
}

const demo = {
  format: 'level-editor',
  version: 1,
  id: 'windward-ruins',
  name: '風渡りの遺跡',
  objects: [
    sampleObject('western-terrace', 'ground:grass', -9.1, -2.4, 0, [8.4, 2.4, 4.8]),
    sampleObject('central-terrace', 'ground:grass', -0.9, -2.4, 0, [6.8, 2.9, 4.3]),
    sampleObject('eastern-terrace', 'highland:grass', 8.55, -2.4, 0, [9.3, 3.55, 4.8]),
    sampleObject('first-step', 'platform:stone', -4.65, 1.08, 0, [2.65, 0.45, 2.1]),
    sampleObject('second-step', 'platform:stone', 2.85, 2.15, 0, [2.5, 0.45, 2.1]),
    sampleObject('west-flag', 'start:flag', -11.25, 0, 0),
    sampleObject('moss-slime', 'enemy:slime', -7, 0, 0),
    sampleObject('first-amber', 'collectible:amber', -4.7, 1.9, 0),
    sampleObject('midpoint', 'checkpoint:beacon', -1.55, 0.5, 0),
    sampleObject('second-amber', 'collectible:amber', 2.85, 3.03, 0),
    sampleObject('cliff-sentinel', 'enemy:sentinel', 6.6, 1.15, 0),
    sampleObject('old-chest', 'chest:wood', 9.35, 1.15, -0.6),
    sampleObject('east-gate', 'goal:gate', 11.7, 1.15, 0),
    sampleObject('ruined-wall', 'wall:stone', -8.75, 0, -1.85, [1.05, 1.55, 0.8], 'back'),
    sampleObject('fallen-stone', 'block:stone', 7.85, 1.15, 1.85, [1.15, 0.48, 0.6], 'front'),
  ],
};

export const sampleStage = () => clone(demo);

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const axes = ['x', 'y', 'z'];
function validVector(value, positive = false) {
  return (
    record(value) &&
    axes.every((axis) => {
      if (typeof value[axis] !== 'number') return false;
      const godotValue = Math.fround(value[axis]);
      return Number.isFinite(godotValue) && (!positive || godotValue > 0);
    })
  );
}

function invalidObject(index, message) {
  throw new Error('配置物 ' + (index + 1) + '　' + message);
}

function checkJsonNumbers(value, previous) {
  if (value === previous) return;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    // JSON.parse accepts 1e400 as Infinity, but JSON.stringify silently writes null.
    throw new Error('JSONに書き出せる範囲を超えた数値があります。');
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) checkJsonNumbers(value[key], previous?.[key]);
  }
}

/** Check a candidate without cloning. Only pass a previous stage when its records are immutable and validated. */
export function assertStage(value, previous) {
  if (!record(value) || value.format !== 'level-editor')
    throw new Error('レベルエディターのステージJSONを選んでください。');
  if (value.version !== 1) throw new Error('このステージのバージョンには対応していません。');
  if (!text(value.id) || !text(value.name) || !Array.isArray(value.objects))
    throw new Error('ステージ名・ID・配置物を確認してください。');
  for (const key of Object.keys(value)) {
    if (key !== 'objects') checkJsonNumbers(value[key], previous?.[key]);
  }
  const prior = previous?.objects;
  if (value.objects === prior) return;
  const ids = new Set();
  let priorRecords;
  for (let index = 0; index < value.objects.length; index++) {
    const object = value.objects[index];
    if (!record(object)) invalidObject(index, '配置物のデータを確認してください。');
    if (ids.has(object.id)) invalidObject(index, 'IDが重複しています。');
    ids.add(object.id);
    if (prior?.[index] === object) continue;
    // A removal or reorder shifts existing records. Build the lookup only in that case.
    if (prior && index < prior.length && prior[index].id !== object.id) {
      priorRecords ??= new Set(prior);
      if (priorRecords.has(object)) continue;
    }
    if (!text(object.id) || !text(object.name) || !text(object.typeId))
      invalidObject(index, '名前・ID・種類IDが必要です。');
    if (!kinds.has(object.kind) || !layers.has(object.layer)) invalidObject(index, '分類またはレイヤーが不明です。');
    if (!validVector(object.position) || !validVector(object.rotation))
      invalidObject(index, '位置と回転には3軸の数値が必要です。');
    if (!validVector(object.size, true)) invalidObject(index, '幅・高さ・奥行きには正の数値が必要です。');
    if (!record(object.settings)) invalidObject(index, '個別設定を読み取れません。');
    checkJsonNumbers(object, prior?.[index]);
  }
}

export function validateStage(value) {
  assertStage(value);
  return clone(value);
}
