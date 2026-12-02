const SCHEMA = {
  Ejercicios: 'id nombre grupo_muscular musculos_secundarios maquina_o_equipo notas_ajuste imagen_url eliminado',
  Rutinas: 'id nombre_rutina ejercicios_ids series_objetivo descanso_segundos eliminado',
  Sesiones: 'id_sesion fecha titulo duracion_min volumen_total_kg num_records notas',
  Historial: 'id_sesion fecha ejercicio_id serie_num peso_kg reps es_record tipo_serie',
  Salud: 'id fecha peso_kg grasa_corporal_pct cintura_cm sueno_horas energia_1_5 notas foto_url'
};
const SET_TYPES = ['normal', 'calentamiento', 'fallo', 'drop'];
const PHOTO_FOLDERS = {Ejercicios: 'IronLog_Ejercicios', Salud: 'IronLog_Salud'};

function initialize() {
  const book = SpreadsheetApp.openById(JIM_SHEET);
  const tabs = {};
  for (const [name, columns] of Object.entries(SCHEMA)) {
    const headers = columns.split(' ');
    const sheet = book.getSheetByName(name) || book.insertSheet(name);
    if (!sheet.getLastRow()) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    } else if (['eliminado', 'tipo_serie'].includes(headers[headers.length - 1])) {
      const marker = sheet.getRange(1, headers.length);
      const header = headers[headers.length - 1];
      if (!marker.getValue()) marker.setValue(header);
      else if (marker.getValue() !== header) throw new Error('Unexpected column: ' + header);
    }
    tabs[name] = {sheet, headers};
  }
  return tabs;
}

function doGet() {
  return json({ok: true, service: 'JIM', revision: 3});
}

function doPost(event) {
  let lock;
  try {
    const input = JSON.parse(event.postData.contents);
    if (typeof input.key !== 'string' || input.key.length !== JIM_KEY.length) return json({error: 'Clave no válida'});
    let diff = 0;
    for (let i = 0; i < JIM_KEY.length; i++) diff |= input.key.charCodeAt(i) ^ JIM_KEY.charCodeAt(i);
    if (diff) return json({error: 'Clave no válida'});
    if (input.action === 'photo') return json({data: readPhoto(input.url)});
    if (input.action !== 'sync' && input.action !== 'syncV2' && input.action !== 'syncV3') return json({error: 'Acción desconocida'});
    lock = LockService.getScriptLock();
    lock.waitLock(20000);
    const tabs = initialize();
    for (const [name, tab] of Object.entries(tabs)) {
      applyRows(name, tab, input.changes?.[name] || []);
    }
    SpreadsheetApp.flush();
    const data = Object.fromEntries(Object.entries(tabs).map(([name, {sheet, headers}]) => [
      name, sheet.getDataRange().getValues().slice(1).map(row =>
        Object.fromEntries(headers.map((field, index) => [field, field === 'tipo_serie' ? normalizeSetType(row[index]) : cellValue(row[index])]))
      )
    ]));
    return json({data, revision: 3});
  } catch (error) {
    console.error(error);
    return json({error: 'No se pudo completar la operación en Google.'});
  } finally {
    if (lock?.hasLock()) lock.releaseLock();
  }
}

function normalizeSetType(value) {
  return SET_TYPES.includes(value) ? value : 'normal';
}

function cellValue(value) {
  return value instanceof Date ? Utilities.formatDate(value, 'Europe/Madrid', 'yyyy-MM-dd') : value;
}

function rowKey(name, values) {
  return name === 'Historial' ? [values[0], values[2], values[3]].join(':') : String(values[0]);
}

function applyRows(name, {sheet, headers}, changes) {
  if (!changes.length) return;
  const existing = sheet.getDataRange().getValues().slice(1);
  const lookup = new Map(existing.map((values, i) => [rowKey(name, values), i + 2]));
  for (const row of changes) {
    const values = headers.map(field => row[field] ?? '');
    const key = rowKey(name, values);
    if (!/^[\w:-]{1,160}$/.test(key)) throw new Error('Invalid row key');
    const index = lookup.get(key);
    const archiveColumn = headers.indexOf('eliminado') + 1;
    if (archiveColumn) {
      if (row.eliminado === true) {
        if (index) {
          sheet.getRange(index, archiveColumn).setValue(true);
        } else {
          values[archiveColumn - 1] = true;
          sheet.appendRow(values.map(safeCell));
          lookup.set(key, sheet.getLastRow());
        }
        continue;
      }
      // A stale device cannot restore an archived ID by uploading an old edit.
      if (index && sheet.getRange(index, archiveColumn).getValue() === true) continue;
    }
    if (name === 'Historial') {
      const col = headers.indexOf('tipo_serie');
      // Older clients omit the type, including when retrying a row they already sent.
      values[col] = normalizeSetType(row.tipo_serie ?? (index ? sheet.getRange(index, col + 1).getValue() : ''));
      if (values[col] === 'calentamiento') values[headers.indexOf('es_record')] = false;
    }
    const photoIndex = headers.findIndex(field => field === 'foto_url' || field === 'imagen_url');
    if (photoIndex >= 0 && String(values[photoIndex]).startsWith('data:')) {
      values[photoIndex] = savePhoto(name, key, values[photoIndex]);
    }
    const cells = values.map(safeCell);
    if (index) sheet.getRange(index, 1, 1, headers.length).setValues([cells]);
    else {
      sheet.appendRow(cells);
      lookup.set(key, sheet.getLastRow());
    }
  }
}

function safeCell(value) {
  return typeof value === 'string' && /^[=+\-@']/u.test(value) ? "'" + value : value;
}

function folderFor(name) {
  const properties = PropertiesService.getScriptProperties();
  const property = 'folder_' + name;
  const id = properties.getProperty(property);
  if (id) return DriveApp.getFolderById(id);
  const folder = DriveApp.createFolder(PHOTO_FOLDERS[name]);
  properties.setProperty(property, folder.getId());
  return folder;
}

function savePhoto(name, key, data) {
  if (data.length > 360000 || !/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(data)) throw new Error('Invalid JPEG');
  const bytes = Utilities.base64Decode(data.split(',')[1]);
  const hash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)).slice(0, 22);
  const filename = key + '-' + hash + '.jpg';
  const folder = folderFor(name);
  const matches = folder.getFilesByName(filename);
  const file = matches.hasNext() ? matches.next() : folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', filename));
  return 'https://drive.google.com/uc?export=view&id=' + file.getId();
}

function readPhoto(url) {
  const id = /^https:\/\/drive\.google\.com\/uc\?export=view&id=([\w-]+)$/.exec(url)?.[1];
  if (!id) throw new Error('Invalid URL');
  const properties = PropertiesService.getScriptProperties();
  const allowed = Object.keys(PHOTO_FOLDERS).map(name => properties.getProperty('folder_' + name));
  const file = DriveApp.getFileById(id);
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (allowed.includes(parents.next().getId())) {
      return 'data:image/jpeg;base64,' + Utilities.base64Encode(file.getBlob().getBytes());
    }
  }
  throw new Error('Invalid folder');
}

function json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
