export const muscles = ['Pecho','Espalda','Hombros','Bíceps','Tríceps','Antebrazos','Abdomen','Glúteos','Cuádriceps','Isquios','Gemelos'];
export const colors = ['#479dff','#ffbf62'];
const bands = ['#28364a','#19497b','#1468bd','#0a84ff','#63bbff'];
const shared = [
  ['Hombros','M48 44Q31 43 26 59L28 74Q40 75 47 61Z'],
  ['Antebrazos','M25 92Q17 100 19 124L16 139Q18 148 24 141L29 124 35 98Z'],
  ['Gemelos','M44 183Q34 197 39 224L40 239 48 235 54 205 52 185Z']
];
const front = [
  ['Pecho','M49 45Q60 43 69 50L68 74Q57 81 44 69Z'],
  ['Bíceps','M42 70Q39 83 36 96L25 92 28 76Z'],
  ['Abdomen','M45 73Q57 80 68 77L68 131Q54 123 48 106Z'],
  ['Cuádriceps','M47 111Q54 126 68 135L63 147Q65 174 52 186L43 181Q35 161 41 143Z']
];
const rear = [
  ['Espalda','M52 39L65 32 69 43 68 114 60 124Q49 112 46 99L43 75Z'],
  ['Tríceps','M43 69Q43 88 34 99L25 93 29 76Z'],
  ['Glúteos','M48 108Q56 123 68 122L68 143Q58 157 43 145Z'],
  ['Isquios','M43 145Q56 155 63 148L60 169 53 187 42 181Q38 164 43 145Z']
];
const outline = 'M70 6Q53 6 54 24L59 36Q53 41 42 44 27 46 24 67L21 99 16 127 14 140 18 149 25 147 32 132 38 102 45 85Q46 105 41 129L35 155Q35 170 41 184 35 202 38 219L38 239 32 247Q29 252 37 253L51 250 51 228 57 210 56 184 64 163 68 145 70 143 72 145 76 163 84 184 83 210 89 228 89 250 103 253Q111 252 108 247L102 239 102 219Q105 202 99 184 105 170 105 155L99 129Q94 105 95 85L102 102 108 132 115 147 122 149 126 140 124 127 119 99 116 67Q113 46 98 44 87 41 81 36L86 24Q87 6 70 6Z';

export function anatomy(reversed, scores, selected, maximum) {
  const regions = [...shared, ...(reversed ? rear : front)];
  const side = regions.map(([name, path]) => {
    const score = scores[name] || 0;
    const level = score ? Math.ceil(score / maximum * 4) : 0;
    return '<path d="' + path + '" fill="' + bands[level] + '" data-muscle="' + name + '" role="button" tabindex="0" aria-label="' + name + '" aria-pressed="' + (selected === name) + '"/>';
  }).join('');
  return '<svg class="anatomy" viewBox="0 0 140 260" role="group" aria-label="' + (reversed ? 'Vista posterior' : 'Vista frontal') + '"><path d="' + outline + '" fill="#1a2433" stroke="#516178" stroke-width="1.25"/>' + side + '<g transform="translate(140 0) scale(-1 1)">' + side + '</g><path d="M70 36V133M44 185l8 3m36 0 8-3" stroke="#7186a1" opacity=".45"/></svg>';
}

export function radar(current, previous) {
  const center = 180, radius = 101;
  const max = Math.max(1, ...Object.values(current), ...Object.values(previous));
  const position = (i, factor) => {
    const angle = 2 * Math.PI * i / muscles.length - Math.PI / 2;
    return [center + Math.cos(angle) * radius * factor, 133 + Math.sin(angle) * radius * factor];
  };
  const points = factor => muscles.map((name,i) => position(i, factor(name)).join(',')).join(' ');
  return '<svg class="chart" viewBox="0 0 360 266" role="img" aria-label="Radar de series por grupo muscular">' +
    [.25,.5,.75,1].map(level => '<polygon points="' + points(() => level) + '" fill="none" stroke="#343e4c"/>').join('') +
    muscles.map((name,i) => {
      const [x,y] = position(i,1), [lx,ly] = position(i,1.17);
      return '<path d="M180 133L' + x + ' ' + y + '" stroke="#303b4b"/><text x="' + lx + '" y="' + ly + '" text-anchor="middle" dominant-baseline="middle">' + name + '</text>';
    }).join('') +
    [current,previous].map((data,i) => '<polygon points="' + points(name => (data[name] || 0) / max) + '" fill="' + colors[i] + '" fill-opacity=".15" stroke="' + colors[i] + '" stroke-width="2"/>').join('') +
    '</svg>';
}

const number = new Intl.NumberFormat('es-ES', {maximumFractionDigits: 1});
export function line(rows, series, label, independent = false) {
  rows = rows.filter(row => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(Date.parse(row.date)) && series.some(({key}) => row[key] !== '' && Number.isFinite(+row[key])));
  if (!rows.length) return '<p class="muted">Todavía no hay datos para esta gráfica.</p>';
  const dates = rows.map(row => Date.parse(row.date));
  const from = Math.min(...dates), to = Math.max(...dates);
  const x = date => from === to ? 184 : 46 + (date - from) / (to - from) * 276;
  const allValues = keys => rows.flatMap(row => keys.filter(key => row[key] !== '' && Number.isFinite(+row[key])).map(key => +row[key]));
  const labels = series.map(({name},i) => '<span><b style="color:' + colors[i] + '">●</b>' + name + '</span>').join('');
  const plots = series.map(({name,key},i) => {
    const values = allValues(independent ? [key] : series.map(item => item.key));
    if (!values.length) return '';
    const min = Math.min(...values), max = Math.max(...values);
    const padding = Math.max(.5, (max - min) * .1);
    const low = Math.max(0, min - padding), high = max + padding;
    const coords = rows.flatMap((row,idx) => row[key] === '' || !Number.isFinite(+row[key]) ? [] :
      [[x(dates[idx]), 148 - (+row[key] - low) / (high - low) * 124, row[key], row.date]]);
    const axisX = independent && i === 1 ? 326 : 42;
    const axis = (i === 0 || independent) ? [0,.5,1].map(t => '<text x="' + axisX + '" y="' + (152 - t*124) + '" text-anchor="' + (axisX === 42 ? 'end' : 'start') + '">' + number.format(low + t*(high-low)) + '</text>').join('') : '';
    return axis + '<polyline points="' + coords.map(([px,py]) => px + ',' + py).join(' ') + '" fill="none" stroke="' + colors[i] + '" stroke-width="2.5"/>' +
      coords.map(([px,py,value,date]) => '<circle cx="' + px + '" cy="' + py + '" r="3.7" fill="' + colors[i] + '"><title>' + date + ' · ' + name + ' ' + number.format(value) + '</title></circle>').join('');
  }).join('');
  const ticks = [...new Set([0, Math.floor((rows.length-1)/2), rows.length-1])].filter((i,j,idx) => !j || dates[i] - dates[idx[j-1]] >= (to-from)*.18 && dates[i] !== dates[idx[j-1]]);
  return '<div class="legend">' + labels + '</div><svg viewBox="0 0 370 184" class="chart" role="img" aria-label="' + label + '"><path d="M46 24H322M46 86H322M46 148H322" stroke="#303b4b"/>' +
    plots + ticks.map(i => '<text x="' + x(dates[i]) + '" y="172" text-anchor="middle">' + rows[i].date.slice(5) + '</text>').join('') + '</svg>';
}
