import {endpoint} from './config.js';

const storage = 'jim-v1';
const tables = ['Ejercicios', 'Rutinas', 'Sesiones', 'Historial', 'Salud'];
const empty = () => Object.fromEntries(tables.map(table => [table, []]));
export const state = JSON.parse(localStorage.getItem(storage) || 'null') || {
  data: empty(), pending: empty(), live: null, key: '', last: 0
};
export let syncing = false;
export let syncError = '';
export const pendingCount = () => Object.values(state.pending).flat().length;
export const id = () => crypto.randomUUID();
export const rowId = (table, row) => table === 'Historial'
  ? [row.id_sesion, row.ejercicio_id, row.serie_num].join(':') : row.id_sesion || row.id;
export const dateKey = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
export const dateAt = key => new Date(key + 'T12:00:00');
export const epley = (kg, reps) => reps === 1 ? +kg : +kg * (1 + reps / 30);

function persist() {
  localStorage.setItem(storage, JSON.stringify(state));
}

export function change(update) {
  const snapshot = JSON.stringify(state);
  try {
    update();
    persist();
  } catch (error) {
    Object.assign(state, JSON.parse(snapshot));
    throw error;
  }
}

function upsert(table, rows, row, mergeLocal = false) {
  const idx = rows.findIndex(old => rowId(table, old) === rowId(table, row));
  if (idx === -1) rows.push(row);
  else if (!mergeLocal) rows[idx] = row;
  else if (!rows[idx].eliminado) rows[idx] = row.eliminado ? {...rows[idx], ...row} : row;
}

export function commit(changes, extra = () => {}) {
  change(() => {
    for (const [table, rows] of Object.entries(changes)) {
      for (const row of rows) {
        upsert(table, state.data[table], row, true);
        upsert(table, state.pending[table], row);
      }
    }
    extra();
  });
}

async function request(action, payload = {}, key = state.key) {
  const response = await fetch(endpoint, {
    method: 'POST', credentials: 'omit', cache: 'no-store',
    body: JSON.stringify({action, key, ...payload}), signal: AbortSignal.timeout(45000)
  });
  const result = await response.json();
  if (result.error) throw new Error(result.error);
  return result;
}

export async function sync() {
  if (!endpoint || !state.key || !navigator.onLine || syncing) return;
  syncing = true;
  syncError = '';
  const key = state.key;
  const changes = empty();
  // Bound photo batches so retries remain small.
  let photos = 0;
  for (const table of tables) for (const row of state.pending[table]) {
    const hasPhoto = (row.foto_url || row.imagen_url || '').startsWith('data:');
    if (hasPhoto && photos >= 4) continue;
    changes[table].push(row);
    if (hasPhoto) photos++;
  }
  try {
    const hasDeletions = ['Ejercicios', 'Rutinas'].some(table => changes[table].some(row => row.eliminado));
    const hasSetTypes = changes.Historial.some(row => row.tipo_serie !== undefined);
    const action = hasSetTypes ? 'syncV3' : hasDeletions ? 'syncV2' : 'sync';
    const {data, revision} = await request(action, {changes}, key);
    if (hasSetTypes && !(revision >= 3)) {
      throw new Error('Google aún no admite los tipos de serie. Se conservan en este dispositivo.');
    }
    if (hasDeletions && !(revision >= 2)) {
      throw new Error('Google aún no admite los borrados. Se conservan en este dispositivo.');
    }
    if (state.key !== key) return;
    change(() => {
      for (const table of tables) {
        const sent = new Set(changes[table]);
        state.pending[table] = state.pending[table].filter(row => !sent.has(row));
        state.data[table] = data[table];
        for (const row of state.pending[table]) upsert(table, state.data[table], row, true);
      }
      state.last = Date.now();
    });
  } catch (error) {
    syncError = error instanceof SyntaxError ? 'Google requiere autorización del propietario.' : error.message;
  } finally {
    syncing = false;
  }
}

const photoCache = new Map();
async function photoStore() {
  try { return await globalThis.caches?.open('jim-private-photos-v1'); }
  catch { return undefined; }
}

async function loadPhoto(url) {
  const cache = await photoStore();
  const cached = await cache?.match(url);
  if (cached) return cached.text();
  if (!state.key || !navigator.onLine) throw new Error('Foto no disponible sin conexión');
  const {data} = await request('photo', {url});
  if (!data?.startsWith('data:image/jpeg;base64,')) throw new Error('Foto no válida');
  try { await cache?.put(url, new Response(data)); }
  catch { /* The photo can still be displayed if storage is full. */ }
  return data;
}

export function imageData(url) {
  if (url.startsWith('data:image/jpeg;base64,')) return Promise.resolve(url);
  if (!photoCache.has(url)) {
    if (photoCache.size >= 24) photoCache.delete(photoCache.keys().next().value);
    photoCache.set(url, loadPhoto(url).catch(error => {
      photoCache.delete(url);
      throw error;
    }));
  }
  return photoCache.get(url);
}

export async function compress(file) {
  if (!file?.size) return '';
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 960 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [.78, .62, .46, .30, .14]) {
      const result = canvas.toDataURL('image/jpeg', quality);
      if (result.length <= 135000) return result;
    }
    throw new Error('La foto es demasiado grande.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
