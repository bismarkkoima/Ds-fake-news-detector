// IndexedDB storage for games, record stores (RMS), save states, and settings.
const STORES = ['games', 'rms', 'states', 'settings'];
const memory = new Map(STORES.map((s) => [s, new Map()]));
let opening;

/** True when data cannot outlive the tab (private mode or a sandboxed frame). */
export let volatile = false;

function open() {
  return (opening ??= new Promise((resolve) => {
    const fail = () => { volatile = true; resolve(null); };
    try {
      const r = indexedDB.open('glassme', 1);
      r.onupgradeneeded = () => STORES.forEach((s) => r.result.createObjectStore(s));
      r.onsuccess = () => resolve(r.result);
      r.onerror = r.onblocked = fail;
    } catch { fail(); }
  }));
}
async function run(store, mode, fn, fallback) {
  const db = await open();
  if (!db) return fallback(memory.get(store));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode), req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error?.name === 'QuotaExceededError' ? new Error('Device storage is full.') : tx.error ?? new Error('Storage failed.'));
  });
}
export const get = (store, key) => run(store, 'readonly', (s) => s.get(key), (m) => m.get(key));
export const put = (store, key, value) => run(store, 'readwrite', (s) => { s.put(value, key); }, (m) => { m.set(key, value); });
export const remove = (store, key) => run(store, 'readwrite', (s) => { s.delete(key); }, (m) => { m.delete(key); });
export const all = (store) => run(store, 'readonly', (s) => s.getAll(), (m) => [...m.values()]);

// ---- save states: key "<gameId>#<slot>" ----
export const saveState = (id, slot, state, thumb, resolution) => put('states', `${id}#${slot}`, { id, slot, state, thumb, resolution, time: Date.now() });
export const loadState = (id, slot) => get('states', `${id}#${slot}`);
export const deleteState = (id, slot) => remove('states', `${id}#${slot}`);
export async function listStates(id) { return (await all('states')).filter((s) => s.id === id); }

export async function deleteGame(id) {
  for (const s of await listStates(id)) await deleteState(id, s.slot);
  await remove('rms', id);
  await remove('games', id);
}
