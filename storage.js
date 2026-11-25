import { assertStage, validateStage } from './model.js';

const databaseName = 'level-editor:' + new URL('.', import.meta.url).pathname;
let database;

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('stages', { keyPath: 'id' });
        db.createObjectStore('catalog', { keyPath: 'id' });
        db.createObjectStore('state');
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) {
          db.close();
          return;
        }
        db.onversionchange = () => {
          db.close();
          database = undefined;
        };
        db.onclose = () => {
          database = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('同じエディターを開いた別のタブを閉じて再試行してください。'));
      };
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

function completed(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error('端末への保存が中断されました。'));
  });
}

function read(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveStage(value) {
  // Callers may mutate their original as soon as this function returns.
  return saveStageSnapshot(validateStage(value));
}

/** Save a validated, immutable editor revision. IndexedDB snapshots it in put(). */
export async function saveStageSnapshot(stage) {
  const db = await openDatabase();
  const transaction = db.transaction(['stages', 'catalog', 'state'], 'readwrite');
  const done = completed(transaction);
  try {
    transaction.objectStore('stages').put(stage);
    transaction.objectStore('catalog').put({ id: stage.id, name: stage.name, updatedAt: Date.now() });
    transaction.objectStore('state').put(stage.id, 'last');
  } catch (error) {
    // A synchronous failure while queuing a later request must also roll back earlier puts.
    transaction.abort();
    await done.catch(() => {});
    throw error;
  }
  await done;
}

function checkedRecord(result) {
  if (!result) return null;
  // IndexedDB has already returned an isolated structured clone.
  assertStage(result);
  return result;
}

export async function loadStage(id) {
  const db = await openDatabase();
  return checkedRecord(await read(db.transaction('stages').objectStore('stages').get(id)));
}

export async function listStages() {
  const db = await openDatabase();
  const metadata = await read(db.transaction('catalog').objectStore('catalog').getAll());
  return metadata.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name, 'ja'));
}

export async function loadLastStage() {
  const db = await openDatabase();
  // Keep the pointer and its document in one read transaction if another tab is saving.
  const transaction = db.transaction(['state', 'stages']);
  const request = transaction.objectStore('state').get('last');
  const result = await new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (!request.result) return resolve(null);
      resolve(read(transaction.objectStore('stages').get(request.result)));
    };
  });
  return checkedRecord(result);
}

function exportData(stage) {
  assertStage(stage);
  const cleaned = Array.from(stage.name, (c) =>
    c.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(c) ? '_' : c,
  ).join('');
  const filename = (cleaned.trim().slice(0, 100) || 'stage') + '.json';
  const body = JSON.stringify(stage, null, 2) + '\n';
  return { filename, blob: new Blob([body], { type: 'application/json' }) };
}

function download({ blob, filename }) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  // Finish the originating tap before starting the download. Mobile engines can
  // suppress a nested activation dispatched during their synthetic click.
  link.hidden = true;
  document.body.append(link);
  setTimeout(() => {
    link.click();
    link.remove();
  }, 0);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function downloadStage(stage) {
  download(exportData(stage));
}

export async function shareStage(stage) {
  const data = exportData(stage);
  if (typeof File !== 'undefined' && navigator.share && navigator.canShare) {
    const file = new File([data.blob], data.filename, { type: 'application/json' });
    const payload = { files: [file] };
    try {
      if (navigator.canShare(payload)) {
        await navigator.share(payload);
        return 'shared';
      }
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  download(data);
  return 'downloaded';
}

function askWorker(worker) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const finish = (value) => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(value);
    };
    const timeout = setTimeout(() => finish(false), 5000);
    channel.port1.onmessage = (event) => finish(event.data?.ready === true);
    try {
      worker.postMessage('check-offline', [channel.port2]);
    } catch {
      finish(false);
    }
  });
}

function activate(worker) {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (!['activated', 'redundant'].includes(worker.state)) return;
      clearTimeout(timeout);
      worker.removeEventListener('statechange', check);
      if (worker.state === 'activated') resolve();
      else reject(new Error('更新を適用できませんでした。'));
    };
    const timeout = setTimeout(() => {
      worker.removeEventListener('statechange', check);
      reject(new Error('更新が完了しませんでした。もう一度お試しください。'));
    }, 20000);
    worker.addEventListener('statechange', check);
    worker.postMessage('activate-update');
    check();
  });
}

export async function registerOffline(callback) {
  callback({ ready: false });
  if (!globalThis.isSecureContext || !('serviceWorker' in navigator)) return;
  const script = new URL('./sw.js', import.meta.url);
  let registration;
  try {
    registration = await navigator.serviceWorker.register(script, { updateViaCache: 'none' });
  } catch {
    registration = await navigator.serviceWorker.getRegistration(script.href).catch(() => null);
  }
  if (!registration) return;

  let revision = 0, lastReady = false, lastWaiting = null, checkingWorker, check;
  const publish = async () => {
    const token = ++revision;
    const active = registration.active;
    // ready, controllerchange and statechange often announce the same activation together.
    if (active && active !== checkingWorker) {
      checkingWorker = active;
      check = askWorker(active).finally(() => {
        if (checkingWorker === active) checkingWorker = null;
      });
    }
    const ready = !!active && (await check);
    if (token !== revision) return;
    const waiting = registration.waiting;
    if (ready === lastReady && waiting === lastWaiting) return;
    lastReady = ready;
    lastWaiting = waiting;
    const update = active && waiting ? () => activate(waiting) : undefined;
    callback({ ready, update });
  };
  const observed = new WeakSet();
  function observe(worker) {
    if (!worker || observed.has(worker)) return;
    observed.add(worker);
    worker.addEventListener('statechange', () => {
      if (['installed', 'activated', 'redundant'].includes(worker.state)) void publish();
    });
  }
  registration.addEventListener('updatefound', () => observe(registration.installing));
  navigator.serviceWorker.addEventListener('controllerchange', publish);
  observe(registration.installing);
  observe(registration.waiting);
  void navigator.serviceWorker.ready.then(publish);
  await publish();
}
