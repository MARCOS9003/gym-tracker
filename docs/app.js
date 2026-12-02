import {endpoint} from './config.js';
import {state,id,dateKey,dateAt,epley,commit,change,compress,sync,syncing,syncError,pendingCount,imageData} from './data.js';
import {muscles,anatomy,radar,line,colors} from './charts.js';

const $ = selector => document.querySelector(selector);
const content = $('#content'), dialog = $('#dialog'), modal = $('#modal-content');
const setSheet = $('#set-sheet');
const setTypes = {
  calentamiento: {symbol:'W', label:'Serie de Calentamiento'},
  normal: {symbol:'1', label:'Serie Normal'},
  fallo: {symbol:'F', label:'Serie al Fallo'},
  drop: {symbol:'D', label:'Serie Drop'}
};
const setType = set => Object.hasOwn(setTypes,set.tipo_serie) ? set.tipo_serie : 'normal';
function setLabels(sets) {
  let number = 0;
  return sets.map(set => {
    const type = setType(set);
    if (type !== 'calentamiento') number++;
    return type === 'normal' ? number : setTypes[type].symbol;
  });
}
function badge(type,label) {
  return '<span class="set-badge set-' + type + '">' + label + '</span>';
}
const pages = {inicio:'Inicio', entrenar:'Entrenar', estadisticas:'Estadísticas', salud:'Salud'};
const paths = {
  inicio:'M3 11 12 3l9 8v9h-6v-6H9v6H3z', entrenar:'M2 12h20M6 7v10M3 9v6M18 7v10m3-8v6',
  estadisticas:'M4 20V4m0 16h16M8 16v-4m5 4V8m5 8V5',
  salud:'M12 21S2 15 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 7-10 13-10 13Z',
  gold:'M8 4h8v6a4 4 0 0 1-8 0zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8'
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const num = new Intl.NumberFormat('es-ES',{maximumFractionDigits:2});
const fullDate = new Intl.DateTimeFormat('es-ES',{dateStyle:'long'});
const relative = new Intl.RelativeTimeFormat('es',{numeric:'auto'});
const fmt = value => num.format(+value);
const displayDate = date => Number.isFinite(+dateAt(date)) ? fullDate.format(dateAt(date)) : date;
const order = (a,b) => b.fecha.localeCompare(a.fecha);
const byId = (table,key) => state.data[table].find(row => row.id === key);
const library = table => state.data[table].filter(row => !row.eliminado);
const exerciseName = key => byId('Ejercicios',key)?.nombre || 'Ejercicio';
const page = () => Object.hasOwn(pages,location.hash.slice(1)) ? location.hash.slice(1) : 'inicio';
const medal = '<span class="gold" title="Récord personal" aria-label="Récord personal">' + icon('gold') + '</span>';
const action = (name,label,value='',css='secondary') => '<button type="button" class="' + css + '" data-action="' + name + '" data-value="' + esc(value) + '">' + label + '</button>';
const heading = (title,subtitle,button='') => '<div class="intro"><div><h1>' + title + '</h1><p class="muted">' + subtitle + '</p></div>' + button + '</div>';
const emptyCard = (title,description) => '<div class="card empty"><h2>' + title + '</h2><p>' + description + '</p></div>';
const metric = (label,value) => '<div><span class="label">' + label + '</span><strong>' + value + '</strong></div>';
const thumb = url => url ? '<img class="thumb" alt="" data-photo="' + esc(url) + '">' : '<span class="thumb">' + icon('entrenar') + '</span>';
const duration = n => n >= 60 ? Math.floor(n/60) + ' h ' + n%60 + ' min' : n + ' min';
const split = value => String(value || '').split(',').map(x => x.trim()).filter(Boolean);
let selectedMuscle = '', statsExercise = '', compare = ['',''], toastTimer;

function toast(text) {
  $('#toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {$('#toast').textContent = '';},4500);
}
function showModal(title,html) {
  $('#modal-title').textContent = title;
  modal.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  hydrate(modal);
}
function hydrate(root) {
  root.querySelectorAll('img[data-photo]').forEach(image => {
    imageData(image.dataset.photo).then(data => {image.src = data;}).catch(() => {image.alt = 'Foto no disponible';});
  });
}
function updateSync() {
  const count = pendingCount(), button = $('#sync');
  button.dataset.status = syncError ? 'error' : 'normal';
  button.innerHTML = '<i aria-hidden="true"></i>' + (syncing ? 'Sincronizando' : !navigator.onLine ? 'Sin conexión' :
    !state.key ? 'Conectar Google' : syncError ? 'Reintentar sync' : count ? count + ' pendiente' + (count === 1 ? '' : 's') : state.last ? 'Sincronizado' : 'Sincronizar');
  button.title = syncError || 'Sincronizar ahora o configurar la conexión';
}
async function startSync(manual = false) {
  if (syncing || !state.key || !navigator.onLine) {updateSync(); return;}
  let attempts = 0;
  do {
    const work = sync();
    updateSync();
    await work;
    attempts++;
  } while (!syncError && pendingCount() && attempts < 5);
  updateSync();
  if (manual) toast(syncError || (pendingCount() ? 'Quedan cambios pendientes.' : 'Datos sincronizados.'));
  if (!syncError && !state.live && !dialog.open && !content.contains(document.activeElement)) render();
}
function sessionRows(key) {
  const groups = new Map();
  for (const row of state.data.Historial.filter(row => row.id_sesion === key)) {
    if (!groups.has(row.ejercicio_id)) groups.set(row.ejercicio_id,[]);
    groups.get(row.ejercicio_id).push(row);
  }
  return [...groups].map(([key,rows]) => [key,rows.sort((a,b) => a.serie_num - b.serie_num)]);
}
function recentDays(count = 7, offset = 0) {
  return Array.from({length:count},(_,index) => {
    const date = new Date();
    date.setDate(date.getDate() - offset - count + index + 1);
    return date;
  });
}
function relativeDate(value) {
  const delta = Math.round((dateAt(value) - dateAt(dateKey())) / 86400000);
  return Math.abs(delta) <= 7 ? relative.format(delta,'day') : displayDate(value);
}
function sessionMetrics(row) {
  return '<div class="metrics">' + metric('Tiempo',duration(+row.duracion_min)) +
    metric('Volumen',fmt(row.volumen_total_kg) + ' kg') + metric('Récords',(+row.num_records ? medal + ' ' : '') + fmt(row.num_records)) + '</div>';
}
function exerciseEntry(key,sub) {
  return '<div class="entry">' + thumb(byId('Ejercicios',key)?.imagen_url) + '<div><strong>' + esc(exerciseName(key)) +
    '</strong><small class="subline">' + esc(sub) + '</small></div></div>';
}
function home() {
  const sessions = [...state.data.Sesiones].reverse().sort(order);
  const week = recentDays().map(dateKey);
  const recent = sessions.filter(row => week.includes(row.fecha));
  const sum = field => recent.reduce((acc,row) => acc + (+row[field] || 0),0);
  return heading('Inicio','Tu registro de entrenamiento',action('train',state.live ? 'Continuar' : 'Entrenar','','primary')) +
    '<section class="card hero stack"><h2>Últimos 7 días</h2><div class="metrics">' + metric('Sesiones',fmt(recent.length)) +
    metric('Volumen',fmt(sum('volumen_total_kg')) + ' kg') + metric('Récords',medal + ' ' + fmt(sum('num_records'))) +
    '</div></section><h2 class="section">Entrenamientos</h2><div class="grid desktop">' +
    (sessions.length ? sessions.map(row => {
      const blocks = sessionRows(row.id_sesion);
      return '<article class="card clickable" role="button" tabindex="0" data-action="session" data-value="' + esc(row.id_sesion) +
        '"><div class="between"><h3>' + esc(row.titulo) + '</h3><small>' + esc(relativeDate(row.fecha)) + '</small></div><hr class="divider">' +
        sessionMetrics(row) + '<hr class="divider"><div class="stack">' + blocks.slice(0,3).map(([key,sets]) =>
          exerciseEntry(key,sets.length + (sets.length === 1 ? ' serie' : ' series'))).join('') +
        (blocks.length > 3 ? '<span class="text-button">Ver ' + (blocks.length-3) + ' ejercicios más</span>' : '') + '</div></article>';
    }).join('') : emptyCard('Aún no hay entrenamientos','Crea tu primer ejercicio en Entrenar para empezar a registrar series.')) + '</div>';
}
function sessionDetail(key) {
  const row = state.data.Sesiones.find(item => item.id_sesion === key);
  if (!row) return;
  showModal(row.titulo,'<div class="stack"><p class="muted">' + esc(displayDate(row.fecha)) + '</p>' + sessionMetrics(row) +
    (row.notas ? '<p class="notes">' + esc(row.notas) + '</p>' : '') + sessionRows(key).map(([exercise,sets]) => {
      const volume = sets.reduce((sum,set) => sum + set.peso_kg * set.reps,0);
      return '<section class="card stack">' + exerciseEntry(exercise,fmt(volume) + ' kg de volumen') +
        renderPastSets(sets) + '</section>';
    }).join('') + '</div>');
}
const field = (label,html) => '<label class="field">' + label + html + '</label>';
const input = (name,value='',attr='') => '<input name="' + name + '" value="' + esc(value) + '" ' + attr + '>';
const area = (name,value) => '<textarea name="' + name + '">' + esc(value) + '</textarea>';
const choices = (values,chosen) => values.map(([value,name]) => '<option value="' + esc(value) + '"' +
  (value === chosen ? ' selected' : '') + '>' + esc(name) + '</option>').join('');
const check = (name,value,label,checked = false) => '<label class="check"><input type="checkbox" name="' + name + '" value="' +
  esc(value) + '"' + (checked ? ' checked' : '') + '>' + esc(label) + '</label>';
const group = (name,html) => '<fieldset><legend>' + name + '</legend>' + html + '</fieldset>';
const form = (kind,key,fields,label='Guardar') => '<form class="stack" data-form="' + kind + '" data-key="' + esc(key) + '">' +
  fields + '<p class="form-error" aria-live="polite"></p><button class="primary" type="submit">' + label + '</button></form>';
const numberField = (name,value,min,max,step='1',required=false) => input(name,value,'type="number" inputmode="decimal" min="' +
  min + '" max="' + max + '" step="' + step + '"' + (required ? ' required' : ''));
function photoFields() {
  return '<div class="grid">' + field('Galería','<input type="file" name="gallery" accept="image/*">') +
    field('Cámara','<input type="file" name="camera" accept="image/*" capture="environment">') + '</div>';
}
function exerciseForm(key) {
  const row = byId('Ejercicios',key) || {};
  showModal(key ? 'Editar ejercicio' : 'Nuevo ejercicio',form('exercise',key,
    field('Nombre',input('nombre',row.nombre,'required maxlength="100"')) +
    field('Grupo muscular','<select name="grupo_muscular">' + choices(muscles.map(name => [name,name]),row.grupo_muscular) + '</select>') +
    group('Músculos secundarios','<div class="grid">' + muscles.map(name => check('secondary',name,name,split(row.musculos_secundarios).includes(name))).join('') + '</div>') +
    field('Máquina o equipo',input('maquina_o_equipo',row.maquina_o_equipo,'maxlength="100"')) +
    field('Notas de ajuste',area('notas_ajuste',row.notas_ajuste)) + photoFields()));
}
function routineExercises(row) {
  return [...new Set(split(row.ejercicios_ids))].filter(key => {
    const exercise = byId('Ejercicios',key);
    return exercise && !exercise.eliminado;
  });
}
function setTarget(row,key) {
  let targets = row.series_objetivo;
  if (typeof targets === 'string' && targets.startsWith('{')) {
    try {targets = JSON.parse(targets)[key];}
    catch {targets = undefined;}
  }
  const count = Number(targets);
  return Number.isInteger(count) && count >= 1 && count <= 100 ? count : 3;
}
function routineForm(key) {
  const available = library('Ejercicios');
  if (!key && !available.length) {exerciseForm(''); return;}
  const row = byId('Rutinas',key) || {};
  const configured = routineExercises(row);
  const exercises = [...configured.map(id => byId('Ejercicios',id)), ...available.filter(ex => !configured.includes(ex.id))];
  showModal(key ? 'Editar rutina' : 'Nueva rutina',form('routine',key,
    field('Nombre',input('nombre_rutina',row.nombre_rutina,'required maxlength="100"')) +
    field('Descanso en segundos',numberField('descanso_segundos',row.descanso_segundos ?? 90,0,1800,'1',true)) +
    group('Ejercicios',exercises.map(ex => {
      const selected = configured.includes(ex.id);
      return '<div class="routine-exercise">' + check('exercise',ex.id,ex.nombre,selected) +
        '<label class="field routine-target"' + (selected ? '' : ' hidden') + '>Series' +
        input('sets-' + esc(ex.id),setTarget(row,ex.id),'type="number" inputmode="numeric" min="1" max="100" step="1" required aria-label="Series de ' +
          esc(ex.nombre) + '"' + (selected ? '' : ' disabled')) + '</label></div>';
    }).join('') || '<p class="muted">No hay ejercicios disponibles.</p>')));
}
function training() {
  if (state.live) return liveView();
  const exerciseList = library('Ejercicios').map(ex => '<article class="card stack">' +
    exerciseEntry(ex.id,[ex.grupo_muscular,ex.maquina_o_equipo].filter(Boolean).join(' · ')) +
    '<div class="row wrap">' + action('exercise','Editar',ex.id,'text-button') +
      action('deleteExercise','Eliminar',ex.id,'text-button danger') + '</div></article>').join('');
  return heading('Entrenar','Rutinas, ejercicios y registro de series',action('start','Sesión libre','','primary')) +
    '<div class="grid desktop"><section class="stack"><div class="between"><h2>Rutinas</h2>' + action('routine','Nueva rutina') + '</div>' +
    (library('Rutinas').map(row => {
      const keys = routineExercises(row);
      return '<div class="card stack"><h3>' + esc(row.nombre_rutina) + '</h3><div class="row wrap">' +
        action('routine','Editar',row.id,'text-button') + action('deleteRoutine','Eliminar',row.id,'text-button danger') +
        '</div><p class="muted">' + (keys.map(key => esc(exerciseName(key)) + ' · ' + setTarget(row,key) + ' series').join('<br>') || 'Sin ejercicios') +
        '</p>' + action('start','Iniciar rutina',row.id,'primary') + '</div>';
    }).join('') || emptyCard('Sin rutinas','Agrupa tus ejercicios para repetir un entrenamiento.')) +
    '</section><section class="stack"><div class="between"><h2>Ejercicios</h2>' + action('exercise','Nuevo ejercicio') + '</div>' +
    (exerciseList || emptyCard('Sin ejercicios','Añade un ejercicio y guarda sus ajustes para la próxima sesión.')) + '</section></div>';
}
const newSet = () => ({kg:'',reps:'',done:false,completedAt:0,tipo_serie:'normal'});
function begin(key) {
  if (state.live) return;
  const routine = byId('Rutinas',key);
  const keys = routine ? routineExercises(routine) : [];
  const live = {
    id:id(), title:routine?.nombre_rutina || 'Entrenamiento libre', start:Date.now(), restUntil:0, rest:routine?.descanso_segundos ?? 90,
    blocks:keys.map(key => ({key,sets:Array.from({length:setTarget(routine,key)},newSet)}))
  };
  change(() => {state.live = live;});
  dialog.close();
  location.hash = 'entrenar';
  render();
}
function validSet(set) {
  return set.kg !== '' && set.reps !== '' && Number.isFinite(+set.kg) && +set.kg >= 0 && +set.kg <= 9999 &&
    Number.isInteger(+set.reps) && +set.reps > 0 && +set.reps <= 999;
}
function records(block) {
  let kg = 0, rm = 0;
  for (const row of state.data.Historial) {
    if (row.ejercicio_id !== block.key || setType(row) === 'calentamiento') continue;
    kg = Math.max(kg,+row.peso_kg);
    rm = Math.max(rm,epley(row.peso_kg,row.reps));
  }
  const result = new Set();
  block.sets.map((set,index) => ({set,index})).filter(({set}) => set.done && validSet(set) && setType(set) !== 'calentamiento')
    .sort((a,b) => a.set.completedAt - b.set.completedAt).forEach(({set,index}) => {
      const estimate = epley(set.kg,set.reps);
      if (+set.kg > kg || estimate > rm + 1e-8) result.add(index);
      kg = Math.max(+set.kg,kg);
      rm = Math.max(estimate,rm);
    });
  return result;
}
function clock(ms) {
  const total = Math.max(0,Math.floor(ms/1000));
  return [Math.floor(total/60),total%60].map(value => String(value).padStart(2,'0')).join(':');
}
function tick() {
  if (!state.live || !$('#elapsed')) return;
  $('#elapsed').textContent = clock(Date.now() - state.live.start);
  $('#rest').textContent = state.live.restUntil > Date.now() ? 'Descanso ' + clock(state.live.restUntil - Date.now() + 999) : 'Descanso disponible';
}
function liveView() {
  const live = state.live;
  const prs = live.blocks.reduce((sum,block) => sum + records(block).size,0);
  return heading('En curso',esc(live.title),action('finish','Finalizar','','primary')) +
    '<div class="card hero between"><div><span class="label">Tiempo total</span><strong class="timer" id="elapsed">' + clock(Date.now()-live.start) +
    '</strong></div><div class="stack"><span id="rest" class="rest"></span><strong class="gold">' + medal + ' ' + prs + ' récords</strong></div></div><div class="grid desktop">' +
    live.blocks.map((block,blockIndex) => {
      const ex = byId('Ejercicios',block.key);
      const last = [...state.data.Historial].reverse().filter(row => row.ejercicio_id === block.key).sort(order)[0];
      const marks = records(block), labels = setLabels(block.sets);
      return '<section class="card stack"><div class="between">' +
        exerciseEntry(block.key,last ? 'Última serie · ' + fmt(last.peso_kg) + ' kg × ' + fmt(last.reps) : 'Primera sesión') +
        removeButton('removeBlock',blockIndex,'Quitar ' + exerciseName(block.key) + ' del entrenamiento') + '</div>' +
        (ex?.notas_ajuste ? '<p class="notes muted">' + esc(ex.notas_ajuste) + '</p>' : '') +
        (block.sets.length ? '<div class="sets muted"><small>#</small><small>kg</small><small>Reps</small><small>✓</small><small>PR</small></div>' : '') +
        block.sets.map((set,index) => {
          const attr = 'data-block="' + blockIndex + '" data-set="' + index + '"';
          const type = setType(set), location = blockIndex + ':' + index;
          return '<div class="sets ' + (set.done ? 'complete' : '') + '">' +
            '<button type="button" class="set-trigger" data-action="setMenu" data-value="' + location +
            '" aria-haspopup="dialog" aria-label="Fila ' + (index+1) + ': ' + setTypes[type].label + '">' +
            badge(type,labels[index]) + '</button>' +
            input('kg',set.kg,'type="number" min="0" max="9999" step="any" inputmode="decimal" aria-label="Peso de la serie ' + (index+1) + '" ' + attr + (set.done ? ' readonly' : '')) +
            input('reps',set.reps,'type="number" min="1" max="999" step="1" inputmode="numeric" aria-label="Repeticiones de la serie ' + (index+1) + '" ' + attr + (set.done ? ' readonly' : '')) +
            '<input type="checkbox" name="done" aria-label="Completar serie ' + (index+1) + '" ' + attr + (set.done ? ' checked' : '') + '><span>' +
            (marks.has(index) ? medal : '') + '</span></div>';
        }).join('') + action('addSet','Añadir serie',blockIndex,'text-button') + '</section>';
    }).join('') + '</div>' + (live.blocks.length ? '' : emptyCard('Sesión vacía','Añade un ejercicio y las series que quieras registrar.')) +
    '<div class="section row wrap">' + action('addExercise','Añadir ejercicio') + action('cancel','Descartar sesión') + '</div>';
}
function renderPastSets(sets) {
  const labels = setLabels(sets);
  return sets.map((set,index) => {
    const type = setType(set);
    return '<div class="between"><span title="' + setTypes[type].label + '" aria-label="' + setTypes[type].label + ' ' + labels[index] + '">' +
      badge(type,labels[index]) + '</span><strong>' + fmt(set.peso_kg) + ' kg × ' + fmt(set.reps) + ' ' +
      (type !== 'calentamiento' && set.es_record === true ? medal : '') + '</strong></div>';
  }).join('');
}
function openSetMenu(value) {
  const [blockIndex,setIndex] = value.split(':').map(Number);
  const type = setType(state.live.blocks[blockIndex].sets[setIndex]);
  $('#set-options').innerHTML = Object.entries(setTypes).map(([key,{symbol,label}]) =>
    '<button type="button" class="set-option" data-action="setType" data-value="' + value + ':' + key +
    '" aria-pressed="' + (key === type) + '">' + badge(key,symbol) + '<span>' + label +
    '</span><span class="set-option-check" aria-hidden="true">' + (key === type ? '✓' : '') + '</span></button>').join('') +
    action('removeSet',badge('fallo','✕') + '<span>Eliminar Serie</span>',value,'set-option set-option-delete');
  setSheet.showModal();
}
function updateSetFromMenu(value) {
  const [block,set,type] = value.split(':');
  if (!Object.hasOwn(setTypes,type)) return;
  change(() => {state.live.blocks[+block].sets[+set].tipo_serie = type;});
  setSheet.close();
  render();
  content.querySelector('[data-action="setMenu"][data-value="' + block + ':' + set + '"]')?.focus({preventScroll:true});
}
function removeButton(actionName,value,label) {
  return '<button type="button" class="remove-button" data-action="' + actionName + '" data-value="' + value +
    '" aria-label="' + esc(label) + '" title="' + esc(label) + '">×</button>';
}
function removeFromWorkout(blockIndex,setIndex) {
  change(() => {
    const live = state.live;
    const block = live.blocks[blockIndex];
    const removed = setIndex === undefined ? live.blocks.splice(blockIndex,1)[0].sets : block.sets.splice(setIndex,1);
    if (removed.some(set => set.done && set.completedAt + live.rest*1000 === live.restUntil)) live.restUntil = 0;
  });
  render();
}
function finishForm() {
  if (!state.live.blocks.some(block => block.sets.some(set => set.done && validSet(set)))) throw new Error('Completa al menos una serie antes de guardar.');
  showModal('Guardar entrenamiento',form('finish','',field('Título',input('titulo',state.live.title,'required maxlength="100"')) + field('Notas',area('notas',''))));
}
function finish(values) {
  const live = state.live, fecha = dateKey(new Date(live.start));
  const rows = live.blocks.flatMap(block => {
    const marks = records(block);
    return block.sets.flatMap((set,index) => set.done && validSet(set) ? [{
      id_sesion:live.id,fecha,ejercicio_id:block.key,serie_num:index+1,peso_kg:+set.kg,reps:+set.reps,es_record:marks.has(index),tipo_serie:setType(set)
    }] : []);
  });
  const session = {
    id_sesion:live.id,fecha,titulo:values.titulo,duracion_min:Math.max(1,Math.round((Date.now()-live.start)/60000)),
    volumen_total_kg:Math.round(rows.reduce((sum,row) => sum + row.peso_kg * row.reps,0)*100)/100,
    num_records:rows.filter(row => row.es_record).length,notas:values.notas
  };
  commit({Sesiones:[session],Historial:rows},() => {state.live = null;});
  location.hash = 'inicio';
}
function counts(keys) {
  const groups = Object.fromEntries(muscles.map(name => [name,0])), volume = {...groups};
  for (const row of state.data.Historial) {
    if (!keys.includes(row.fecha)) continue;
    const ex = byId('Ejercicios',row.ejercicio_id);
    if (!ex) continue;
    for (const muscle of new Set([ex.grupo_muscular,...split(ex.musculos_secundarios)])) {
      if (!Object.hasOwn(groups,muscle)) continue;
      if (setType(row) !== 'calentamiento') groups[muscle]++;
      volume[muscle] += row.peso_kg * row.reps;
    }
  }
  return {groups,volume};
}
const shortWeekday = new Intl.DateTimeFormat('es-ES',{weekday:'short'});
const muscleSummary = ({groups,volume}) => selectedMuscle + ' · ' + groups[selectedMuscle] + ' series · ' + fmt(volume[selectedMuscle]) + ' kg';
function statistics() {
  const week = recentDays(), {groups,volume} = counts(week.map(dateKey));
  const previous = counts(recentDays(7,7).map(dateKey)).groups;
  const days = new Set(state.data.Sesiones.map(row => row.fecha));
  const max = Math.max(1,...Object.values(groups));
  const exercise = byId('Ejercicios',statsExercise) || state.data.Ejercicios.find(ex => state.data.Historial.some(row => row.ejercicio_id === ex.id)) || state.data.Ejercicios[0];
  const timeline = new Map();
  for (const row of state.data.Historial.filter(row => row.ejercicio_id === exercise?.id && setType(row) !== 'calentamiento')) {
    const point = timeline.get(row.fecha) || {date:row.fecha,weight:0,rm:0};
    point.weight = Math.max(point.weight,+row.peso_kg);
    point.rm = Math.max(point.rm,epley(row.peso_kg,row.reps));
    timeline.set(row.fecha,point);
  }
  return heading('Estadísticas','Carga muscular y evolución de tus marcas') +
    '<section class="card stack"><div class="between"><h2>Mapa muscular</h2><small>Últimos 7 días</small></div><div class="week">' +
    week.map(date => '<div class="day" aria-label="' + esc(displayDate(dateKey(date))) + (days.has(dateKey(date)) ? ', entrenamiento' : '') +
      '"><small>' + shortWeekday.format(date).replace('.','') + '</small><strong class="' + (days.has(dateKey(date)) ? 'worked ' : '') +
      (dateKey(date) === dateKey() ? 'today' : '') + '">' + date.getDate() + '</strong></div>').join('') +
    '</div><div class="bodymaps">' + [false,true].map(reversed => '<figure>' + anatomy(reversed,groups,selectedMuscle,max) +
      '<figcaption class="muted">' + (reversed ? 'Espalda' : 'Frente') + '</figcaption></figure>').join('') +
    '</div><p id="muscle-summary" class="muted" aria-live="polite">' + (selectedMuscle ? muscleSummary({groups,volume}) : 'Toca un músculo para ver sus series y su volumen.') + '</p></section>' +
    '<h2 class="section">Estadísticas avanzadas</h2><div class="grid desktop"><section class="card stack"><h3>Series por grupo muscular</h3>' +
    [...muscles].sort((a,b) => groups[b] - groups[a]).map(name => '<div><div class="between"><small>' + name + '</small><small>' + groups[name] +
      '</small></div><div class="bar"><div style="width:' + groups[name]/max*100 + '%"></div></div></div>').join('') +
    '</section><section class="card stack"><h3>Distribución muscular</h3><div class="legend"><span><b style="color:' + colors[0] +
    '">●</b> Últimos 7 días</span><span><b style="color:' + colors[1] + '">●</b> 7 días anteriores</span></div>' + radar(groups,previous) +
    '</section></div><section class="card stack section"><h3>Evolución por ejercicio</h3>' + (exercise ? field('Ejercicio','<select id="stats-exercise">' +
    choices(state.data.Ejercicios.map(ex => [ex.id,ex.nombre]),exercise.id) + '</select>') : '') +
    line([...timeline.values()].sort((a,b) => a.date.localeCompare(b.date)),[{name:'Peso máximo (kg)',key:'weight'},{name:'1RM estimado (kg)',key:'rm'}],
      'Peso máximo y 1RM estimado') + '</section>';
}
const healthFields = [
  ['peso_kg','Peso (kg)',1,1000,'.1'],['grasa_corporal_pct','Grasa corporal (%)',0,100,'.1'],['cintura_cm','Cintura (cm)',1,500,'.1'],
  ['sueno_horas','Sueño (h)',0,24,'.1'],['energia_1_5','Energía (1–5)',1,5,'1']
];
function healthForm(key) {
  const row = byId('Salud',key) || {};
  showModal(key ? 'Editar entrada' : 'Nueva entrada',form('health',key,
    field('Fecha',input('fecha',row.fecha || dateKey(),'type="date" required')) + '<div class="grid">' +
    healthFields.map(([key,label,min,max,step]) => field(label,numberField(key,row[key],min,max,step))).join('') +
    '</div>' + field('Notas',area('notas',row.notas)) + photoFields()));
}
const healthSummary = row => healthFields.filter(([key]) => row[key] !== '' && row[key] != null).map(([key,label]) => esc(label) + ' ' + fmt(row[key])).join(' · ');
function health() {
  const rows = [...state.data.Salud].reverse().sort(order);
  const photos = rows.filter(row => row.foto_url);
  const chosen = [photos.find(row => row.id === compare[0]) || photos[0],photos.find(row => row.id === compare[1]) || photos[1] || photos[0]];
  return heading('Salud','Diario corporal',action('health','Nueva entrada','','primary')) +
    '<section class="card stack"><h2>Evolución corporal</h2>' + line(rows.map(row => ({...row,date:row.fecha})).reverse(),[
      {name:'Peso (kg)',key:'peso_kg'},{name:'Grasa corporal (%)',key:'grasa_corporal_pct'}],'Evolución de peso y grasa corporal',true) + '</section>' +
    '<h2 class="section">Comparar fotos</h2>' + (photos.length ? '<div class="grid">' + chosen.map((row,index) =>
      '<section class="card comparison stack">' + field('Fecha ' + (index+1),'<select data-compare="' + index + '">' +
        choices(photos.map(item => [item.id,displayDate(item.fecha)]),row.id) + '</select>') + '<img class="progress-photo" alt="Foto de progreso" data-photo="' +
        esc(row.foto_url) + '"><small class="diary-summary">' + healthSummary(row) + '</small></section>').join('') + '</div>' :
      emptyCard('Aún no hay fotos','Añade una foto a una entrada para comparar tu progreso.')) +
    '<h2 class="section">Historial</h2><div class="stack">' + (rows.map(row => '<article class="card stack"><div class="between"><h3>' +
      esc(displayDate(row.fecha)) + '</h3>' + action('health','Editar',row.id,'text-button') + '</div><p class="muted diary-summary">' +
      healthSummary(row) + '</p>' + (row.notas ? '<p class="notes">' + esc(row.notas) + '</p>' : '') + '</article>').join('') ||
      emptyCard('Aún no hay entradas','Registra tus medidas, sueño o energía para seguir su evolución.')) + '</div>';
}
function render() {
  const current = page();
  $('#nav').innerHTML = Object.entries(pages).map(([key,label]) => '<button type="button" class="nav-btn" data-action="navigate" data-value="' + key +
    '"' + (key === current ? ' aria-current="page"' : '') + '>' + icon(key) + '<span>' + label + '</span></button>').join('');
  content.innerHTML = {inicio:home,entrenar:training,estadisticas:statistics,salud:health}[current]();
  hydrate(content);
  tick();
  updateSync();
}
function syncDialog() {
  showModal('Sincronizar con Google',form('sync','',
    '<p class="muted">' + (endpoint ? 'Introduce tu clave personal para vincular este dispositivo.' : 'La dirección de Google Apps Script está pendiente de configurar.') +
    '</p>' + field('Clave personal',input('key','','type="password" autocomplete="off" placeholder="' +
      (state.key ? 'Clave guardada en este dispositivo' : 'Pega tu clave') + '"')) +
    (syncError ? '<p class="form-error">' + esc(syncError) + '</p>' : '') +
    (state.key ? action('disconnect','Desconectar este dispositivo','','text-button') : ''),'Sincronizar ahora'));
}
function confirmLibraryDeletion(table,key) {
  const row = byId(table,key);
  if (!row || row.eliminado) return;
  const exercise = table === 'Ejercicios';
  const name = exercise ? row.nombre : row.nombre_rutina;
  showModal(exercise ? 'Eliminar ejercicio' : 'Eliminar rutina',form('deleteLibrary',key,
    input('table',table,'type="hidden"') + '<p>¿Eliminar <strong>' + esc(name) + '</strong>?</p>' +
    (exercise ? '<p class="muted">Dejará de aparecer en la biblioteca y en las rutinas. Podrás seguir consultando sus entrenamientos guardados.</p>' : '') +
    action('closeDialog','Cancelar'),'Eliminar'));
}
const actions = {
  navigate(value) {location.hash = value;},
  train() {location.hash = 'entrenar';},
  session:sessionDetail, exercise:exerciseForm, routine:routineForm, start:begin, finish:finishForm, health:healthForm,
  deleteExercise(key) {confirmLibraryDeletion('Ejercicios',key);},
  deleteRoutine(key) {confirmLibraryDeletion('Rutinas',key);},
  closeDialog() {dialog.close();},
  addSet(value) {change(() => state.live.blocks[+value].sets.push(newSet())); render();},
  setMenu:openSetMenu,
  setType:updateSetFromMenu,
  removeSet(value) {
    removeFromWorkout(...value.split(':').map(Number));
    setSheet.close();
    const [block] = value.split(':');
    (content.querySelector('[data-action="setMenu"][data-value="' + value + '"]') ||
      content.querySelector('[data-action="addSet"][data-value="' + block + '"]'))?.focus({preventScroll:true});
  },
  removeBlock(value) {removeFromWorkout(+value);},
  addExercise() {
    const available = library('Ejercicios');
    if (!available.length) {exerciseForm(''); return;}
    const options = available.filter(ex => !state.live.blocks.some(block => block.key === ex.id));
    if (!options.length) {toast('Ya has añadido todos tus ejercicios.'); return;}
    showModal('Añadir ejercicio',form('addExercise','',field('Ejercicio','<select name="exercise">' + choices(options.map(ex => [ex.id,ex.nombre])) + '</select>')));
  },
  cancel() {showModal('Descartar sesión',form('cancel','','<p>Se perderán las series de esta sesión que está en curso.</p>','Descartar sesión'));},
  disconnect() {change(() => {state.key = ''; state.last = 0;}); dialog.close(); updateSync();}
};
$('#close-set-sheet').addEventListener('click',() => setSheet.close());
setSheet.addEventListener('click',event => {
  if (event.target !== setSheet) return;
  const {left,right,top,bottom} = setSheet.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) setSheet.close();
});
$('#close').addEventListener('click',() => dialog.close());
$('#sync').addEventListener('click',syncDialog);
function selectMuscle(element) {
  selectedMuscle = element.dataset.muscle;
  for (const region of content.querySelectorAll('[data-muscle]')) {
    region.setAttribute('aria-pressed',String(region.dataset.muscle === selectedMuscle));
  }
  $('#muscle-summary').textContent = muscleSummary(counts(recentDays().map(dateKey)));
}
document.addEventListener('click',event => {
  const node = event.target.closest('[data-action], [data-muscle]');
  if (!node) return;
  try {
    if (node.dataset.muscle) selectMuscle(node);
    else actions[node.dataset.action]?.(node.dataset.value);
  } catch (error) {toast(error.message);}
});
document.addEventListener('keydown',event => {
  const target = event.target;
  if (['Enter',' '].includes(event.key) && (target.dataset.muscle || target.matches('article[data-action]'))) {
    event.preventDefault();
    target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  }
});
content.addEventListener('input',event => {
  const el = event.target;
  if (!el.matches('input[data-set]:not([type=checkbox])')) return;
  try {change(() => {state.live.blocks[+el.dataset.block].sets[+el.dataset.set][el.name] = el.value;});}
  catch (error) {toast(error.message); render();}
});
content.addEventListener('change',event => {
  const el = event.target;
  if (el.id === 'stats-exercise') {statsExercise = el.value; render(); return;}
  if (el.dataset.compare !== undefined) {compare[+el.dataset.compare] = el.value; render(); return;}
  if (!el.matches('input[type=checkbox][data-set]')) return;
  const set = state.live.blocks[+el.dataset.block].sets[+el.dataset.set];
  if (el.checked && !validSet(set)) {el.checked = false; toast('Introduce un peso y un número de repeticiones válidos.'); return;}
  try {
    change(() => {
      set.done = el.checked;
      set.completedAt = el.checked ? Date.now() : 0;
      if (el.checked) state.live.restUntil = set.completedAt + state.live.rest*1000;
    });
  } catch (error) {toast(error.message);}
  render();
  content.querySelector('input[type=checkbox][data-block="' + el.dataset.block + '"][data-set="' + el.dataset.set + '"]')?.focus({preventScroll:true});
});
async function saveEntry(kind,key,data,values) {
  const isExercise = kind === 'exercise';
  const table = isExercise ? 'Ejercicios' : 'Salud';
  const imageField = isExercise ? 'imagen_url' : 'foto_url';
  const file = [data.get('camera'),data.get('gallery')].find(item => item?.size);
  const image = file ? await compress(file) : byId(table,key)?.[imageField] || '';
  const row = {id:key || id(),[imageField]:image};
  if (isExercise) {
    for (const item of ['nombre','grupo_muscular','maquina_o_equipo','notas_ajuste']) row[item] = values[item].trim();
    if (!row.nombre) throw new Error('Introduce un nombre.');
    row.musculos_secundarios = data.getAll('secondary').filter(value => value !== row.grupo_muscular).join(',');
  } else {
    row.fecha = values.fecha;
    row.notas = values.notas.trim();
    for (const [field] of healthFields) row[field] = values[field] === '' ? '' : +values[field];
    if (!image && !row.notas && healthFields.every(([name]) => row[name] === '')) throw new Error('Añade al menos una medida, nota o foto.');
  }
  commit({[table]:[row]});
}
const submitters = {
  async sync(key,data,values) {
    if (!endpoint) throw new Error('Falta configurar la URL de Apps Script.');
    if (values.key.trim()) {
      const chosen = values.key.trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(chosen)) throw new Error('La clave debe tener 64 caracteres hexadecimales.');
      change(() => {state.key = chosen; state.last = 0;});
    }
    if (!state.key) throw new Error('Introduce tu clave personal.');
    if (!navigator.onLine) throw new Error('Conéctate a internet para sincronizar.');
    dialog.close();
    await startSync(true);
  },
  deleteLibrary(key,data,values) {
    if (!['Ejercicios','Rutinas'].includes(values.table)) throw new Error('Biblioteca desconocida.');
    const row = byId(values.table,key);
    if (!row || row.eliminado) return;
    const archive = {...row,eliminado:true};
    if (archive.imagen_url?.startsWith('data:')) archive.imagen_url = '';
    commit({[values.table]:[archive]});
  },
  exercise:saveEntry.bind(null,'exercise'), health:saveEntry.bind(null,'health'),
  routine(key,data,values) {
    const selected = data.getAll('exercise'), title = values.nombre_rutina.trim();
    if (!selected.length || !title) throw new Error('Introduce un nombre y elige al menos un ejercicio.');
    const targets = Object.fromEntries(selected.map(exerciseId => [exerciseId,Number(values['sets-' + exerciseId])]));
    if (Object.values(targets).some(count => !Number.isInteger(count) || count < 1 || count > 100)) {
      throw new Error('Introduce un número de series entre 1 y 100 para cada ejercicio seleccionado.');
    }
    commit({Rutinas:[{
      id:key || id(),nombre_rutina:title,ejercicios_ids:selected.join(','),
      series_objetivo:JSON.stringify(targets),descanso_segundos:+values.descanso_segundos
    }]});
  },
  addExercise(key,data,values) {change(() => state.live.blocks.push({key:values.exercise,sets:[]}));},
  finish(key,data,values) {
    values.titulo = values.titulo.trim();
    if (!values.titulo) throw new Error('Introduce un título.');
    finish(values);
  },
  cancel() {change(() => {state.live = null;});}
};
modal.addEventListener('change',event => {
  const checkbox = event.target;
  const row = checkbox.closest('.routine-exercise');
  if (!row || checkbox.name !== 'exercise') return;
  const target = row.querySelector('.routine-target');
  target.hidden = !checkbox.checked;
  target.querySelector('input').disabled = !checkbox.checked;
});
modal.addEventListener('submit',async event => {
  event.preventDefault();
  const el = event.target, kind = el.dataset.form, key = el.dataset.key;
  const data = new FormData(el), values = Object.fromEntries(data);
  const submit = el.querySelector('button[type=submit]');
  submit.disabled = true;
  try {
    await submitters[kind](key,data,values);
    if (kind === 'sync') return;
    dialog.close();
    render();
    if (kind === 'deleteLibrary') toast('Eliminado de la biblioteca.');
    else if (!['cancel','addExercise'].includes(kind)) toast('Guardado en este dispositivo.');
    void startSync();
  } catch (error) {
    el.querySelector('.form-error').textContent = error.name === 'QuotaExceededError' ? 'El almacenamiento local está lleno. Sincroniza los cambios pendientes.' : error.message;
  } finally {submit.disabled = false;}
});
window.addEventListener('hashchange',() => {window.scrollTo(0,0); render();});
window.addEventListener('online',() => {updateSync(); void startSync();});
window.addEventListener('offline',updateSync);
document.addEventListener('visibilitychange',() => {if (!document.hidden) void startSync();});
setInterval(tick,500);
setInterval(() => {if (!document.hidden) void startSync();},60000);
render();
void startSync();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./service-worker.js').catch(() => {});
