/* Bramador by Escuela de Wingfoil — el viento del Río de la Plata.
 *
 * Una sola página: cada pantalla se pinta desde una función según el #/hash.
 * Todo lo que se muestra sale de fuentes públicas leídas desde el navegador
 * (Open-Meteo, ThingSpeak del CNSI) o desde funciones propias del sitio
 * (/api/norden, /api/bramador-enso). Cada dato se guarda
 * en el teléfono para que la app abra al toque y siga andando sin señal.
 */
(function(){
'use strict';

// ─────────────────────────────── Configuración ───────────────────────────────
var TZ = 'America/Argentina/Buenos_Aires';

// Spots del río. La costa mira al NE: sirve el viento que viene del agua
// (N a SSE). Con viento de tierra (S, SO, O, NO) llega rachado y te aleja de
// la orilla, así que no se marca como bueno. "arco" es ese sector, en grados.
var SPOTS = [
  {id:'sanisidro', n:'San Isidro',  sub:'Náutico · CNSI',  lat:-34.4678, lng:-58.5086, plat:-34.457, plng:-58.497, arco:[350,170], cam:'1735938641', foto:'wf-14740926'},
  {id:'peru',      n:'Perú Beach',  sub:'Acassuso',        lat:-34.4790, lng:-58.4985, plat:-34.468, plng:-58.487, arco:[350,170], cam:'1735938641', foto:'wf-18388624'},
  {id:'martinez',  n:'Martínez',    sub:'La Plazita',      lat:-34.4885, lng:-58.4905, plat:-34.478, plng:-58.479, arco:[350,170], cam:'1601563134', foto:'wf-15151064'},
  {id:'olivos',    n:'Olivos',      sub:'Vicente López',   lat:-34.5075, lng:-58.4770, plat:-34.497, plng:-58.465, arco:[350,170], cam:'1577126865', foto:'wf-38774856'},
  {id:'quilmes',   n:'Quilmes',     sub:'Costanera',       lat:-34.7135, lng:-58.2385, plat:-34.703, plng:-58.227, arco:[340,160], foto:'wf-14447118'},
  {id:'puntalara', n:'Punta Lara',  sub:'Ensenada',        lat:-34.8180, lng:-57.9690, plat:-34.807, plng:-57.957, arco:[340,160], foto:'wf-17901682'}
];
// Cámaras de Windy que mira al río (las mismas que ya usa el sitio).
var CAMS = [
  {id:'1793908523', n:'Perú Beach',           sub:'La Pocho Bay · mira al noreste', spot:'peru'},
  {id:'1577126865', n:'Vicente López · Olivos', sub:'Mira al río desde Olivos',    spot:'olivos'},
  {id:'1601563134', n:'Martínez · al río',    sub:'Martínez Oeste, de frente al río', spot:'martinez'},
  {id:'1745449788', n:'Paseo del Viento',     sub:'La Lucila · parque natural',     spot:'olivos'}
];
// Pilote Norden: mareógrafo en el medio del río (Canal Martín García).
var NORDEN = {lat:-34.6297, lng:-57.9204};
// Rango de nudos según nivel.
var NIVELES = {
  principiante: {n:'Principiante', min:12, max:20},
  intermedio:   {n:'Intermedio',   min:12, max:28},
  avanzado:     {n:'Avanzado',     min:11, max:35}
};
var FOTOS = {
  hoy:'wf-14740926', rio:'wf-18388624', spot:'wf-14740926', mas:'wf-38774856',
  temporada:'wf-38774856', alertas:'wf-17901682', pregunta:'wf-15151064', equipate:'wf-15151231',
  opinion:'wf-14447118', instalar:'wf-38774856', perfil:'wf-18388624', dia:'wf-14740926'
};
function foto(id, grande){ return '/assets/img/' + id + (grande ? '' : '-800') + '.jpg'; }

// ─────────────────────────────── Utilidades ───────────────────────────────
var $app = document.getElementById('app');
function esc(t){ return String(t == null ? '' : t).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
var RUMBOS16 = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSO','SO','OSO','O','ONO','NO','NNO'];
function rumbo(g){ return RUMBOS16[Math.round((((g % 360) + 360) % 360) / 22.5) % 16]; }
var RUMBOS8 = ['N','NE','E','SE','S','SO','O','NO'];
function rumbo8(g){ return RUMBOS8[Math.round((((g % 360) + 360) % 360) / 45) % 8]; }
function kclase(kn){ return kn < 8 ? 'k0' : kn < 12 ? 'k1' : kn < 16 ? 'k2' : kn < 20 ? 'k3' : kn < 25 ? 'k4' : 'k5'; }
var KCOLOR = {k0:'#22303F', k1:'#2F7FD1', k2:'#22C3A6', k3:'#A6E22E', k4:'#FFC531', k5:'#D6336C'};
function kcolor(kn){ return KCOLOR[kclase(kn)]; }
function r0(x){ return Math.round(x); }
// Flecha que apunta hacia donde VA el viento (la dirección dice de dónde viene).
function flecha(deg, cls){
  return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(' + r0(deg) + 'deg)"><path d="M12 4v16M5 13l7 7 7-7"/></svg>';
}
// Brújula: N/S/E/O, sector bueno del spot y un triangulito del lado de donde viene el viento.
function brujula(deg, arco, tam){
  tam = tam || 112;
  var c = 66, r = 44;
  function pto(a, rad){ var t = (a - 90) * Math.PI / 180; return [c + rad * Math.cos(t), c + rad * Math.sin(t)]; }
  var sector = '';
  if (arco) {
    var a0 = arco[0], a1 = arco[1], largo = ((a1 - a0) + 360) % 360;
    var p0 = pto(a0, r), p1 = pto(a1, r);
    sector = '<path d="M ' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + ' A ' + r + ' ' + r + ' 0 ' + (largo > 180 ? 1 : 0) + ' 1 ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) + '" fill="none" stroke="#22C3A6" stroke-width="8" opacity=".55"/>';
  }
  // Un triangulito junto al borde, del lado de donde viene el viento, apuntando al centro.
  var flechaG = deg == null ? '' :
    '<g transform="rotate(' + r0(deg) + ' 66 66)"><path d="M53 29 L79 29 L66 52 Z" fill="#FF5A2C" stroke="#0B1A22" stroke-width="2" stroke-linejoin="round"/></g>';
  return '<svg class="brujula" width="' + tam + '" height="' + tam + '" viewBox="0 0 132 132" role="img" aria-label="' + (deg == null ? 'Brújula' : 'El viento viene del ' + rumbo(deg)) + '">' +
    '<circle cx="66" cy="66" r="62" fill="rgba(11,26,34,.75)" stroke="rgba(255,255,255,.25)" stroke-width="2"/>' + sector +
    '<text x="66" y="17" text-anchor="middle" fill="#EAF2F8" font-family="DM Sans" font-weight="800" font-size="13">N</text>' +
    '<text x="66" y="125" text-anchor="middle" fill="#EAF2F8" font-family="DM Sans" font-weight="800" font-size="13">S</text>' +
    '<text x="121" y="70" text-anchor="middle" fill="#EAF2F8" font-family="DM Sans" font-weight="800" font-size="13">E</text>' +
    '<text x="11" y="70" text-anchor="middle" fill="#EAF2F8" font-family="DM Sans" font-weight="800" font-size="13">O</text>' +
    flechaG + '</svg>';
}
var PAJARO = '<rect width="36" height="36" rx="8" fill="#0B1A22"/><g transform="translate(-1.8 2.6) scale(1.1)" fill="#F7F4EC">' +
  '<path d="M18 16 C14 10 7 8 2 10 C7 11 12 13 15 17 Z" opacity=".95"/><path d="M18 16 C22 10 29 8 34 10 C29 11 24 13 21 17 Z" opacity=".8"/>' +
  '<path d="M15 17 C16 19 18 20 20 19 L21 17 C20 18 18 18.5 16 17.5 Z"/><circle cx="21.5" cy="16" r="2"/></g>';
function marca(){
  return '<a class="marca" href="#/"><svg viewBox="0 0 36 36" aria-hidden="true">' + PAJARO + '</svg>' +
    '<span><b>BRAMADOR</b><small>BY ESCUELA DE WINGFOIL</small></span></a>';
}
function rachas(dirDeg){
  // Las rachas cruzan la foto en el sentido del viento real.
  var giro = dirDeg == null ? -22 : ((dirDeg + 90) % 180) - 90;
  var tops = [90,140,190,240,290,340,390], anchos = [120,80,150,90,130,70,110], delays = [0,.6,1.2,.3,1.7,.9,2];
  return '<div class="rachas" style="--giro:' + r0(giro) + 'deg">' + tops.map(function(t, i){
    return '<div class="racha" style="top:' + t + 'px;width:' + anchos[i] + 'px;animation-delay:' + delays[i] + 's"></div>';
  }).join('') + '</div>';
}

// Fechas: Open-Meteo devuelve la hora local de Buenos Aires sin zona ("2026-10-25T14:00").
// Argentina no tiene horario de verano: siempre UTC−3.
function msDe(t){ return Date.parse(t.length <= 10 ? t + 'T00:00:00-03:00' : t + ':00-03:00'); }
function partes(ms){
  var g = {};
  new Intl.DateTimeFormat('en-CA', {timeZone: TZ, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', weekday:'short', hourCycle:'h23'})
    .formatToParts(new Date(ms)).forEach(function(x){ g[x.type] = x.value; });
  return g;
}
function hoyISO(ms){ var g = partes(ms == null ? Date.now() : ms); return g.year + '-' + g.month + '-' + g.day; }
function hhmm(ms){ var g = partes(ms); return g.hour + ':' + g.minute; }
var DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
var DIAS3 = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
var MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function diaSemana(iso){ return new Date(msDe(iso) + 12 * 3600e3).getUTCDay(); }
function nombreDia(iso){
  var hoy = hoyISO(), man = hoyISO(Date.now() + 864e5);
  if (iso === hoy) return 'hoy';
  if (iso === man) return 'mañana';
  var d = new Date(msDe(iso) + 12 * 3600e3);
  return DIAS[d.getUTCDay()] + ' ' + d.getUTCDate();
}
function sumarDias(iso, n){ var d = new Date(msDe(iso) + 12 * 3600e3 + n * 864e5); return d.toISOString().slice(0, 10); }
function difAng(a, b){ var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
function enArco(deg, arco){
  var d = ((deg % 360) + 360) % 360, a = arco[0], b = arco[1];
  return a <= b ? (d >= a && d <= b) : (d >= a || d <= b);
}

// ─────────────────────────────── Perfil (en el teléfono) ───────────────────────────────
function leer(k, def){ try { var v = localStorage.getItem('bram_' + k); return v == null ? def : JSON.parse(v); } catch(e){ return def; } }
function guardar(k, v){ try { localStorage.setItem('bram_' + k, JSON.stringify(v)); } catch(e){} }
function perfil(){
  var p = leer('perfil', {});
  return { nombre: p.nombre || '', mail: p.mail || '', novedades: p.novedades !== false, peso: p.peso || 75, spot: p.spot || 'sanisidro', nivel: p.nivel || 'intermedio' };
}
function spotPorId(id){ for (var i = 0; i < SPOTS.length; i++) if (SPOTS[i].id === id) return SPOTS[i]; return SPOTS[0]; }
function rango(){ return NIVELES[perfil().nivel] || NIVELES.intermedio; }

// ─────────────────────────────── Datos ───────────────────────────────
// Pide JSON y lo guarda. Si la red falla, devuelve lo último guardado.
var memoria = {};
function traer(url, clave, vida){
  var ahora = Date.now();
  var g = memoria[clave] || leer('d_' + clave, null);
  if (g && ahora - g.t < vida) return Promise.resolve(g.d);
  if (memoria['p_' + clave]) return memoria['p_' + clave];
  var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  var corte = setTimeout(function(){ if (ctrl) ctrl.abort(); }, 15000);
  var p = fetch(url, ctrl ? {signal: ctrl.signal} : {}).then(function(r){
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(d){
    var e = {t: Date.now(), d: d};
    memoria[clave] = e;
    try { localStorage.setItem('bram_d_' + clave, JSON.stringify(e)); } catch(err){ /* lleno: queda en memoria */ }
    return d;
  }).catch(function(err){
    if (g) return g.d;
    throw err;
  }).finally(function(){ clearTimeout(corte); delete memoria['p_' + clave]; });
  memoria['p_' + clave] = p;
  return p;
}

var OM = 'https://api.open-meteo.com/v1/forecast';
function pronostico(){
  // El pronóstico se pide 1-2 km río adentro (plat/plng) y eligiendo la celda de agua
  // del modelo: en la costa el modelo mezcla tierra y daba menos viento del real.
  var url = OM + '?latitude=' + SPOTS.map(function(s){ return s.plat; }).join(',') +
    '&longitude=' + SPOTS.map(function(s){ return s.plng; }).join(',') + '&cell_selection=sea' +
    '&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,weather_code' +
    '&minutely_15=wind_speed_10m,wind_direction_10m,wind_gusts_10m&forecast_minutely_15=192' +
    '&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,precipitation_probability,weather_code,temperature_2m' +
    '&daily=sunrise,sunset,weather_code,precipitation_sum' +
    '&wind_speed_unit=kn&timezone=' + encodeURIComponent(TZ) + '&forecast_days=16';
  return traer(url, 'pron', 15 * 60e3).then(function(d){
    var arr = Array.isArray(d) ? d : [d];
    var porSpot = {};
    SPOTS.forEach(function(s, i){ if (arr[i]) porSpot[s.id] = arr[i]; });
    return porSpot;
  });
}
function pronosticoPunto(lat, lng){
  var url = OM + '?latitude=' + lat.toFixed(3) + '&longitude=' + lng.toFixed(3) +
    '&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=wind_speed_10m,wind_direction_10m,weather_code' +
    '&wind_speed_unit=kn&timezone=' + encodeURIComponent(TZ) + '&forecast_days=1';
  return traer(url, 'pt_' + lat.toFixed(2) + '_' + lng.toFixed(2), 30 * 60e3);
}
// Agua: temperatura de la superficie en la boca del río (modelo marino).
function agua(){
  var url = 'https://marine-api.open-meteo.com/v1/marine?latitude=-35.0&longitude=-57.0&current=sea_surface_temperature&timezone=' + encodeURIComponent(TZ);
  return traer(url, 'agua', 3 * 3600e3).then(function(d){
    var t = d && d.current && d.current.sea_surface_temperature;
    return isFinite(t) ? t : null;
  });
}
// Agua medida por satélite frente a cada spot (GOES-19, cada hora, sin nubes).
// El número que se muestra es el promedio de las últimas 24 h: así no salta entre
// la siesta (el agua de arriba se calienta) y la madrugada. Si no hay dato del
// satélite en 3 días (nublado), queda el modelo marino de la boca del río.
function aguaSat(){ return traer('/api/agua', 'aguasat', 30 * 60e3); }
function aguaSpot(id){
  return Promise.all([aguaSat().catch(function(){ return null; }), agua().catch(function(){ return null; })]).then(function(r){
    var x = r[0] && r[0].spots && r[0].spots[id];
    if (x && isFinite(x.c) && Date.now() - x.t < 72 * 3600e3) {
      var c = isFinite(x.dia) && x.dia != null ? x.dia : x.c, dif = x.dia != null && x.antes != null ? x.dia - x.antes : 0;
      return {c: c, t: x.t, fuente: 'sat', tend: dif >= 0.8 ? 'sube' : dif <= -0.8 ? 'baja' : null};
    }
    return r[1] != null ? {c: r[1], t: null, fuente: 'modelo', tend: null} : null;
  });
}
function aguaHtml(spot, a){
  if (!a) return '';
  var cuando = a.t ? (hoyISO(a.t) === hoyISO() ? 'hoy ' : nombreDia(hoyISO(a.t)) + ' ') + hhmm(a.t).slice(0, 2) + ' h' : '';
  return '<div class="agua vidrio"><div class="agua__n"><small>AGUA</small><b>' + String(Math.round(a.c * 10) / 10).replace('.', ',') + '°</b></div>' +
    '<div class="agua__txt"><b>' + esc(traje(a.c)) + (a.tend ? ' · <span class="' + (a.tend === 'sube' ? 'sube' : 'baja') + '">' + (a.tend === 'sube' ? '▲ se está calentando' : '▼ se está enfriando') + '</span>' : '') + '</b>' +
    '<span>' + (a.fuente === 'sat' ? 'Medida por satélite frente a ' + esc(spot.n) + ' · promedio del día · último dato ' + cuando : 'Estimada por modelo (el satélite no ve el agua por las nubes)') + '</span></div></div>';
}
// Clima de 20 años en San Isidro (ERA5): base de la tendencia del mes y de Temporada.
function climatologia(){
  var fin = (new Date().getFullYear() - 1) + '-12-31', ini = (new Date().getFullYear() - 20) + '-01-01';
  var url = 'https://archive-api.open-meteo.com/v1/archive?latitude=-34.4678&longitude=-58.5086&start_date=' + ini + '&end_date=' + fin +
    '&daily=wind_speed_10m_max,wind_direction_10m_dominant&wind_speed_unit=kn&timezone=' + encodeURIComponent(TZ);
  return traer(url, 'clima', 30 * 864e5).then(function(d){
    var t = d.daily.time, v = d.daily.wind_speed_10m_max, dir = d.daily.wind_direction_10m_dominant;
    var porDia = {}, porMes = [];
    for (var m = 0; m < 12; m++) porMes.push({n:0, buenos:0, suma:0});
    for (var i = 0; i < t.length; i++) {
      if (!isFinite(v[i])) continue;
      var mm = +t[i].slice(5, 7) - 1, md = t[i].slice(5);
      porMes[mm].n++; porMes[mm].suma += v[i]; if (v[i] >= 12) porMes[mm].buenos++;
      (porDia[md] = porDia[md] || []).push({kn: v[i], dir: dir[i]});
    }
    return {porDia: porDia, porMes: porMes, anios: 20};
  });
}
// Para un día del calendario: qué suele pasar (±7 días alrededor, 20 años).
function tendenciaDia(clima, iso){
  var muestras = [];
  for (var k = -7; k <= 7; k++) {
    var md = sumarDias(iso, k).slice(5);
    (clima.porDia[md] || []).forEach(function(x){ muestras.push(x); });
  }
  if (!muestras.length) return null;
  var buenos = muestras.filter(function(x){ return x.kn >= 12; }).length;
  var prom = muestras.reduce(function(a, x){ return a + x.kn; }, 0) / muestras.length;
  var cuenta = {};
  muestras.forEach(function(x){ if (isFinite(x.dir)) { var r = rumbo8(x.dir); cuenta[r] = (cuenta[r] || 0) + 1; } });
  var dirTipica = Object.keys(cuenta).sort(function(a, b){ return cuenta[b] - cuenta[a]; })[0];
  return {prob: buenos / muestras.length, prom: prom, dir: dirTipica, n: muestras.length};
}
// Viento medido en el Náutico San Isidro (estación del club, publicada en ThingSpeak).
function cnsi(){
  return traer('https://api.thingspeak.com/channels/1506798/feeds.json?results=24', 'cnsi', 2 * 60e3).then(function(d){
    var f = (d.feeds || []).map(function(x){
      return {t: Date.parse(x.created_at), kn: parseFloat(x.field3), raf: parseFloat(x.field2), dir: parseFloat(x.field4), temp: parseFloat(x.field5)};
    }).filter(function(x){ return isFinite(x.t) && isFinite(x.kn) && isFinite(x.dir); });
    return f.length ? f[f.length - 1] : null;
  });
}
// Mareas del SHN para San Isidro (pleamar y bajamar), publicadas por el CNSI.
function mareas(){
  return traer('https://api.thingspeak.com/channels/3447831/feeds.json?results=24', 'mareas', 3 * 3600e3).then(function(d){
    var vistos = {};
    return (d.feeds || []).map(function(f){
      return {t: parseInt(f.field2, 10) * 1000, m: parseFloat(f.field1), alta: f.field3 === '1'};
    }).filter(function(x){
      if (!isFinite(x.t) || !isFinite(x.m) || vistos[x.t]) return false;
      vistos[x.t] = 1; return true;
    }).sort(function(a, b){ return a.t - b.t; });
  });
}
// Altura estimada de la marea en un momento: entre una pleamar y una bajamar la
// curva sigue un coseno (así lo dibujan las tablas). Devuelve null fuera de los datos.
function alturaMarea(mar, ms){
  for (var i = 0; i + 1 < mar.length; i++) {
    var a = mar[i], b = mar[i + 1];
    if (ms >= a.t && ms <= b.t) { var f = (ms - a.t) / (b.t - a.t); return a.m + (b.m - a.m) * (1 - Math.cos(Math.PI * f)) / 2; }
  }
  return null;
}
// Gráfico de marea: 24 horas desde 6 atrás (o desde el primer dato), la parte pasada pintada, una línea
// en la hora actual y las pleamares/bajamares marcadas.
function curvaMarea(mar, ahora){
  if (!mar.length || mar[0].t > ahora || mar[mar.length - 1].t < ahora + 3600e3) return '';
  var t0 = Math.max(ahora - 6 * 3600e3, mar[0].t), t1 = t0 + 24 * 3600e3;
  t1 = Math.min(t1, mar[mar.length - 1].t);
  var W = 320, H = 150, iz = 30, de = 8, ar = 22, ab = 26, pts = [];
  for (var ms = t0; ms <= t1; ms += 10 * 60e3) pts.push([ms, alturaMarea(mar, ms)]);
  var ext = mar.filter(function(x){ return x.t >= t0 && x.t <= t1; });
  var ms_ = pts.map(function(p){ return p[1]; }), lo = Math.min.apply(null, ms_), hi = Math.max.apply(null, ms_);
  lo = Math.floor((lo - 0.1) * 5) / 5; hi = Math.ceil((hi + 0.1) * 5) / 5;
  function X(ms){ return iz + (ms - t0) / (t0 + 24 * 3600e3 - t0) * (W - iz - de); }
  function Y(m){ return ar + (hi - m) / (hi - lo) * (H - ar - ab); }
  function linea(arr){ return arr.map(function(p, k){ return (k ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join(' '); }
  var pasado = pts.filter(function(p){ return p[0] <= ahora; }).concat([[ahora, alturaMarea(mar, ahora)]]);
  var futuro = [[ahora, alturaMarea(mar, ahora)]].concat(pts.filter(function(p){ return p[0] > ahora; }));
  var g = '';
  for (var m = lo; m <= hi + 1e-6; m += (hi - lo > 1.2 ? 0.5 : 0.2)) {
    g += '<line x1="' + iz + '" x2="' + (W - de) + '" y1="' + Y(m).toFixed(1) + '" y2="' + Y(m).toFixed(1) + '" stroke="rgba(255,255,255,.08)"/>' +
      '<text x="' + (iz - 4) + '" y="' + (Y(m) + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="#8FA9BF">' + String(Math.round(m * 10) / 10).replace('.', ',') + '</text>';
  }
  for (var h = Math.ceil(t0 / (3 * 3600e3)) * 3 * 3600e3; h <= t0 + 24 * 3600e3; h += 3 * 3600e3) {
    g += '<text x="' + X(h).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9" fill="#8FA9BF">' + hhmm(h).slice(0, 2) + '</text>';
  }
  var marcas = ext.map(function(x){
    var y = Y(x.m), arriba = x.alta;
    return '<circle cx="' + X(x.t).toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.5" fill="' + (x.alta ? '#5BC0F8' : '#FF8A3D') + '"/>' +
      '<text x="' + X(x.t).toFixed(1) + '" y="' + (arriba ? y - 8 : y + 15).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="800" fill="#EAF2F8">' +
      String(Math.round(x.m * 100) / 100).replace('.', ',') + ' m ' + hhmm(x.t) + '</text>';
  }).join('');
  var base = Y(lo).toFixed(1), xa = X(ahora).toFixed(1);
  return '<svg class="curva-marea" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Curva de marea de las próximas horas">' +
    '<defs><linearGradient id="gMarea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5BC0F8" stop-opacity=".75"/><stop offset="1" stop-color="#5BC0F8" stop-opacity=".08"/></linearGradient></defs>' + g +
    '<path d="' + linea(pasado) + ' L' + xa + ' ' + base + ' L' + X(t0).toFixed(1) + ' ' + base + ' Z" fill="url(#gMarea)"/>' +
    '<path d="' + linea(pasado) + '" fill="none" stroke="#5BC0F8" stroke-width="2"/>' +
    '<path d="' + linea(futuro) + '" fill="none" stroke="#FF8A3D" stroke-width="2" stroke-dasharray="4 3"/>' +
    '<line x1="' + xa + '" x2="' + xa + '" y1="' + (ar - 6) + '" y2="' + base + '" stroke="#EAF2F8" stroke-width="1.5"/>' +
    '<text x="' + xa + '" y="' + (ar - 9) + '" text-anchor="middle" font-size="9" font-weight="800" fill="#EAF2F8">AHORA</text>' + marcas + '</svg>';
}
// Salida y puesta del sol de hoy sobre el río (del pronóstico del spot).
function solTira(d){
  var sr = d.daily && d.daily.sunrise && d.daily.sunrise[0], ss = d.daily && d.daily.sunset && d.daily.sunset[0];
  if (!sr || !ss) return '';
  return '<div class="sol-tira"><span>🌅 Sale el sol <b>' + hhmm(msDe(sr)) + '</b></span><span>🌇 Se pone <b>' + hhmm(msDe(ss)) + '</b></span></div>';
}
function norden(){ return traer('/api/norden', 'norden', 5 * 60e3); }
// Altura REAL del río (mareógrafo del SHN en San Fernando) contra la marea de la
// tabla. La diferencia la hace el viento: sudestada = río crecido; viento del
// oeste = bajante.
function rioReal(){ return traer('/api/rio', 'rio', 10 * 60e3); }
function interp(serie, ms){
  for (var i = 0; i + 1 < serie.length; i++) {
    var a = serie[i], b = serie[i + 1];
    if (ms >= a.t && ms <= b.t) return b.t === a.t ? a.m : a.m + (b.m - a.m) * (ms - a.t) / (b.t - a.t);
  }
  return null;
}
function rioEstado(d){
  if (!d || !d.lecturas || !d.lecturas.length) return null;
  var ult = d.lecturas[d.lecturas.length - 1];
  if (Date.now() - ult.t > 3 * 3600e3) return null;
  var tabla = interp(d.astronomica || [], ult.t);
  if (tabla == null) return {real: ult.m, t: ult.t, tabla: null, dif: null, tipo: null};
  var dif = ult.m - tabla;
  return {real: ult.m, t: ult.t, tabla: tabla, dif: dif, tipo: dif >= 0.5 ? 'crecido' : dif <= -0.5 ? 'bajante' : null};
}
function metros(m){ return String(Math.round(m * 100) / 100).replace('.', ','); }
function cm(m){ return (m > 0 ? '+' : m < 0 ? '−' : '') + Math.abs(Math.round(m * 100)) + ' cm'; }
function rioAvisoHtml(x){
  if (!x || !x.tipo) return '';
  return '<a class="rio-aviso rio-aviso--' + x.tipo + '" href="#/spot/' + perfil().spot + '"><b>' +
    (x.tipo === 'bajante' ? '▼ Bajante: el río está ' + Math.abs(Math.round(x.dif * 100)) + ' cm por debajo de la marea' : '▲ Río crecido: ' + Math.round(x.dif * 100) + ' cm por encima de la marea') + '</b><span>' +
    (x.tipo === 'bajante' ? 'Ojo con la poca agua al entrar y salir: el foil puede tocar fondo.' : 'Es la sudestada: la playa puede estar tapada y entra agua a las bajadas.') + ' Medido en San Fernando.</span></a>';
}
// Gráfico: las últimas 24 h de altura real (línea llena) sobre la marea de la tabla
// (punteada), y la tabla de las 12 h que vienen.
function curvaRio(d, ahora){
  var re = (d.lecturas || []).filter(function(x){ return x.t >= ahora - 24 * 3600e3; }), as = (d.astronomica || []).filter(function(x){ return x.t >= ahora - 24 * 3600e3 && x.t <= ahora + 12 * 3600e3; });
  if (re.length < 2 || as.length < 2) return '';
  var t0 = ahora - 24 * 3600e3, t1 = ahora + 12 * 3600e3, W = 320, H = 150, iz = 30, de = 8, ar = 18, ab = 24;
  var todos = re.concat(as).map(function(x){ return x.m; }), lo = Math.min.apply(null, todos), hi = Math.max.apply(null, todos);
  lo = Math.floor((lo - 0.1) * 5) / 5; hi = Math.ceil((hi + 0.1) * 5) / 5;
  function X(ms){ return iz + (ms - t0) / (t1 - t0) * (W - iz - de); }
  function Y(m){ return ar + (hi - m) / (hi - lo) * (H - ar - ab); }
  function linea(arr){ return arr.map(function(p, k){ return (k ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.m).toFixed(1); }).join(' '); }
  var g = '', paso = hi - lo > 1.6 ? 0.5 : 0.2;
  for (var m = lo; m <= hi + 1e-6; m += paso) {
    g += '<line x1="' + iz + '" x2="' + (W - de) + '" y1="' + Y(m).toFixed(1) + '" y2="' + Y(m).toFixed(1) + '" stroke="rgba(255,255,255,.08)"/>' +
      '<text x="' + (iz - 4) + '" y="' + (Y(m) + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="#8FA9BF">' + metros(m) + '</text>';
  }
  for (var h = Math.ceil(t0 / (6 * 3600e3)) * 6 * 3600e3; h <= t1; h += 6 * 3600e3) {
    g += '<text x="' + X(h).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="9" fill="#8FA9BF">' + hhmm(h).slice(0, 2) + 'h</text>';
  }
  var xa = X(ahora).toFixed(1), base = Y(lo).toFixed(1);
  return '<svg class="curva-marea" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Altura real del río contra la marea de la tabla">' +
    '<defs><linearGradient id="gRio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5BC0F8" stop-opacity=".6"/><stop offset="1" stop-color="#5BC0F8" stop-opacity=".05"/></linearGradient></defs>' + g +
    '<path d="' + linea(re) + ' L' + X(re[re.length - 1].t).toFixed(1) + ' ' + base + ' L' + X(re[0].t).toFixed(1) + ' ' + base + ' Z" fill="url(#gRio)"/>' +
    '<path d="' + linea(as) + '" fill="none" stroke="#EAF2F8" stroke-opacity=".6" stroke-width="1.6" stroke-dasharray="4 3"/>' +
    '<path d="' + linea(re) + '" fill="none" stroke="#5BC0F8" stroke-width="2.4"/>' +
    '<line x1="' + xa + '" x2="' + xa + '" y1="' + (ar - 4) + '" y2="' + base + '" stroke="#EAF2F8" stroke-width="1.2"/>' +
    '<text x="' + xa + '" y="' + (ar - 7) + '" text-anchor="middle" font-size="9" font-weight="800" fill="#EAF2F8">AHORA</text></svg>';
}
function rioHtml(d){
  var x = rioEstado(d); if (!x) return '';
  return '<div class="tarj vidrio"><p class="tit">El río real · San Fernando</p>' +
    '<div class="rio-nums"><div><small>MEDIDO</small><b style="color:#5BC0F8">' + metros(x.real) + ' m</b></div>' +
    (x.tabla != null ? '<div><small>TABLA</small><b>' + metros(x.tabla) + ' m</b></div><div><small>DIFERENCIA</small><b class="' + (x.tipo || '') + '">' + cm(x.dif) + '</b></div>' : '') + '</div>' +
    curvaRio(d, Date.now()) +
    '<p style="margin:6px 0 0;font-size:12px;line-height:1.35;color:#8FA9BF">Línea azul: lo que mide el mareógrafo del SHN · punteada: la marea de la tabla. ' +
    (x.tipo === 'bajante' ? 'Hay bajante: el viento empuja el agua afuera.' : x.tipo === 'crecido' ? 'Hay sudestada: el viento mete agua al río.' : 'Hoy el río va con la tabla.') + ' Medido a las ' + hhmm(x.t) + '.</p></div>';
}
function enso(){ return traer('/api/bramador-enso', 'enso', 24 * 3600e3); }

// ─────────────────────────────── Lógica del viento ───────────────────────────────
function tormenta(code){ return code >= 95; }
function evaluar(spot, kn, deg, code){
  var r = rango();
  if (tormenta(code)) return {ok:false, m:'tormenta eléctrica', tipo:'rayo'};
  if (kn < r.min) return {ok:false, m:'poco viento', tipo:'poco'};
  if (kn > r.max) return {ok:false, m:'demasiado viento para tu nivel', tipo:'mucho'};
  if (!enArco(deg, spot.arco)) return {ok:false, m:'viento de tierra (del ' + rumbo(deg) + ')', tipo:'tierra'};
  return {ok:true, m:'', tipo:'ok'};
}
// Serie de 15 min desde ahora hasta que se va el sol, con la evaluación de cada tramo.
function serieHoy(spot, d){
  var hoy = hoyISO(), puesta = msDe(d.daily.sunset[0]), ahora = Date.now();
  var m = d.minutely_15, h = d.hourly, out = [];
  // Código de tiempo por hora, para marcar tormentas dentro de cada tramo.
  var codPorHora = {};
  h.time.forEach(function(t, i){ codPorHora[t.slice(0, 13)] = h.weather_code[i]; });
  if (m && m.time) {
    for (var i = 0; i < m.time.length; i++) {
      var ms = msDe(m.time[i]);
      if (ms < ahora - 15 * 60e3 || ms > puesta || m.time[i].slice(0, 10) !== hoy) continue;
      var kn = m.wind_speed_10m[i], deg = m.wind_direction_10m[i], code = codPorHora[m.time[i].slice(0, 13)] || 0;
      if (!isFinite(kn)) continue;
      out.push({ms: ms, kn: kn, deg: deg, raf: m.wind_gusts_10m ? m.wind_gusts_10m[i] : null, code: code, ev: evaluar(spot, kn, deg, code)});
    }
  }
  if (!out.length) {
    for (var j = 0; j < h.time.length; j++) {
      var ms2 = msDe(h.time[j]);
      if (ms2 < ahora - 3600e3 || ms2 > puesta || h.time[j].slice(0, 10) !== hoy) continue;
      out.push({ms: ms2, kn: h.wind_speed_10m[j], deg: h.wind_direction_10m[j], raf: h.wind_gusts_10m[j], code: h.weather_code[j],
                ev: evaluar(spot, h.wind_speed_10m[j], h.wind_direction_10m[j], h.weather_code[j])});
    }
  }
  return {serie: out, puesta: puesta};
}
// ¿Salgo? Para un spot: si se puede ahora y hasta cuándo, o desde cuándo.
function salgo(spot, d){
  var s = serieHoy(spot, d), serie = s.serie;
  var cur = d.current || {};
  var res = {kn: r0(cur.wind_speed_10m), deg: cur.wind_direction_10m, raf: r0(cur.wind_gusts_10m), code: cur.weather_code,
             puesta: s.puesta, serie: serie};
  res.ev = evaluar(spot, cur.wind_speed_10m, cur.wind_direction_10m, cur.weather_code || 0);
  if (Date.now() > s.puesta) { res.estado = 'noche'; return res; }
  var i0 = -1, i1 = -1;
  for (var i = 0; i < serie.length; i++) { if (serie[i].ev.ok) { i0 = i; break; } }
  if (i0 >= 0) { i1 = i0; while (i1 + 1 < serie.length && serie[i1 + 1].ev.ok) i1++; }
  if (res.ev.ok && i0 === 0) {
    res.estado = 'sali';
    res.hasta = i1 === serie.length - 1 ? s.puesta : serie[i1].ms + 15 * 60e3;
    res.hastaSol = i1 === serie.length - 1;
  } else if (i0 >= 0) {
    res.estado = 'espera';
    res.desde = serie[i0].ms;
    res.hasta = i1 === serie.length - 1 ? s.puesta : serie[i1].ms + 15 * 60e3;
  } else {
    res.estado = 'no';
    // El motivo que más se repite en lo que queda del día.
    var cuenta = {};
    serie.forEach(function(x){ cuenta[x.ev.m] = (cuenta[x.ev.m] || 0) + 1; });
    res.motivo = Object.keys(cuenta).sort(function(a, b){ return cuenta[b] - cuenta[a]; })[0] || res.ev.m;
    res.hayRayos = serie.some(function(x){ return tormenta(x.code); });
  }
  return res;
}
// El mejor momento del día (de luz) para un spot y una fecha.
function picoDia(spot, d, iso){
  var h = d.hourly, best = null;
  var sr = msDe(d.daily.sunrise[d.daily.time.indexOf(iso)] || iso + 'T07:00');
  var ss = msDe(d.daily.sunset[d.daily.time.indexOf(iso)] || iso + 'T19:30');
  for (var i = 0; i < h.time.length; i++) {
    if (h.time[i].slice(0, 10) !== iso) continue;
    var ms = msDe(h.time[i]);
    if (ms < sr || ms > ss) continue;
    var ev = evaluar(spot, h.wind_speed_10m[i], h.wind_direction_10m[i], h.weather_code[i]);
    var x = {ms: ms, kn: h.wind_speed_10m[i], deg: h.wind_direction_10m[i], raf: h.wind_gusts_10m ? h.wind_gusts_10m[i] : null, ev: ev, code: h.weather_code[i]};
    if (!best || (ev.ok && !best.ev.ok) || (ev.ok === best.ev.ok && x.kn > best.kn)) best = x;
  }
  return best;
}
// Resumen diario (horas de luz) para el calendario.
// Clima del día en un emoji, para el calendario del mes.
function iconoDia(dd){
  var c = dd.code || 0, mm = dd.lluvia || 0;
  return dd.rayos ? '⛈️' : mm >= 5 ? '🌧️' : mm >= 0.5 ? '🌦️' : c <= 1 ? '☀️' : c === 2 ? '⛅' : '☁️';
}
function resumenDias(spot, d){
  var h = d.hourly, dias = {};
  d.daily.time.forEach(function(iso, k){
    dias[iso] = {iso: iso, max: 0, raf: 0, deg: null, horasOk: 0, rayos: tormenta(d.daily.weather_code[k]), code: d.daily.weather_code[k], lluvia: d.daily.precipitation_sum[k],
                 sr: msDe(d.daily.sunrise[k]), ss: msDe(d.daily.sunset[k])};
  });
  for (var i = 0; i < h.time.length; i++) {
    var x = dias[h.time[i].slice(0, 10)];
    if (!x) continue;
    var ms = msDe(h.time[i]);
    if (ms < x.sr || ms > x.ss) continue;
    var kn = h.wind_speed_10m[i];
    if (kn > x.max) { x.max = kn; x.deg = h.wind_direction_10m[i]; }
    if (h.wind_gusts_10m && h.wind_gusts_10m[i] > x.raf) x.raf = h.wind_gusts_10m[i];
    if (evaluar(spot, kn, h.wind_direction_10m[i], h.weather_code[i]).ok) x.horasOk++;
  }
  return d.daily.time.map(function(iso){ return dias[iso]; });
}
// Rachado: las ráfagas le sacan 10 kn o más al viento medio.
function rachado(kn, raf){ return isFinite(raf) && raf - kn >= 10; }
// Ala recomendada: m² ≈ peso / nudos (75 kg con 15 kn → 5 m).
function ala(kn, peso){
  if (!isFinite(kn) || kn < 6) return null;
  var m = Math.max(2.5, Math.min(7, peso / kn));
  return Math.round(m * 2) / 2;
}
function traje(t){
  if (t == null) return null;
  return t >= 23 ? 'lycra' : t >= 19 ? '3/2' : t >= 15 ? '4/3' : '5/4 + botas';
}
// Del medio del río (Norden) a tu orilla: con viento del agua llega casi
// entero; de costado, un poco menos; de tierra, la mitad y rachado.
function aLaOrilla(kn, deg, spot){
  if (enArco(deg, spot.arco)) {
    var centro = (spot.arco[0] + ((spot.arco[1] - spot.arco[0] + 360) % 360) / 2) % 360;
    return kn * (difAng(deg, centro) < 50 ? 0.85 : 0.75);
  }
  return kn * 0.55;
}

// ─────────────────────────────── Pintado común ───────────────────────────────
function fondo(clave){ document.getElementById('fondo').style.backgroundImage = 'url(' + foto(FOTOS[clave] || FOTOS.hoy) + ')'; }
function pintar(html){ $app.innerHTML = html; }
// Cada cambio de pantalla suma un turno. Lo que llega tarde de una pantalla que ya
// dejaste (el pronóstico de Hoy, por ejemplo) no se dibuja encima de la nueva.
var turno = 0;
function pintarEn(t, html){ if (t === turno) pintar(html); }
function error(msg){
  return '<div class="tarj vidrio vacio">' + esc(msg || 'No pudimos traer el pronóstico. Revisá la conexión y volvé a intentar.') +
    '<br><br><button class="btn btn--chico" type="button" data-accion="reintentar">Reintentar</button></div>';
}
function evento(nombre, extra){ try { if (typeof gtag === 'function') gtag('event', nombre, extra || {}); } catch(e){} }

// ─────────────────────────────── HOY ───────────────────────────────
function vistaHoy(){ var t = turno;
  fondo('hoy');
  var p = perfil(), spot = spotPorId(p.spot);
  pintar('<section class="hero"><div class="hero__foto" style="background-image:url(' + foto(spot.foto) + ')"></div>' + rachas(null) +
    '<div class="hero__velo"></div><div class="hero__top">' + marca() + '</div>' +
    '<div class="hero__pie"><p class="veredicto veredicto--no" style="opacity:.4">···</p></div></section>' +
    '<p class="cargando">Leyendo el viento del río…</p>');
  Promise.all([pronostico(), aguaSpot(spot.id).catch(function(){ return null; }), mareas().catch(function(){ return []; }),
               spot.id === 'sanisidro' || spot.id === 'peru' || spot.id === 'martinez' ? cnsi().catch(function(){ return null; }) : Promise.resolve(null),
               rayos().catch(function(){ return null; }), rioReal().catch(function(){ return null; })])
  .then(function(r){
    var todo = r[0], d = todo[spot.id];
    if (!d) throw new Error('sin datos');
    var s = salgo(spot, d), aguaT = r[1], mar = r[2], medido = r[3];
    // Si el Náutico midió hace poco, manda lo medido: el número grande, las ráfagas, la brújula y el veredicto de ahora.
    // El pronóstico queda chico al lado, para comparar.
    var med = medido && Date.now() - medido.t < 40 * 60e3 ? medido : null, pronKn = s.kn;
    if (med) {
      s.kn = r0(med.kn); s.deg = med.dir; s.raf = isFinite(med.raf) ? r0(med.raf) : s.raf;
      var evMed = evaluar(spot, med.kn, med.dir, s.code || 0);
      if (s.estado !== 'noche') {
        if (evMed.ok && s.estado !== 'sali') { s.estado = 'sali'; s.ahoraMedido = true; s.hasta = null; }
        else if (!evMed.ok && s.estado === 'sali') { s.estado = 'no'; s.motivo = evMed.m; s.ahoraMedido = true; }
      }
    }
    // Rayos a menos de 15 km (o hace menos de 30 min): no se sale, diga lo que diga el viento.
    var ray = rayosSpot(spot, r[4]);
    if (ray && (ray.nivel === 'peligro' || ray.nivel === 'espera') && s.estado !== 'noche') {
      s.estado = 'no'; s.motivo = ray.nivel === 'peligro' ? 'rayos a ' + kmTxt(ray.km) + ', salí del agua' : 'hubo rayos cerca, esperá ' + ray.libre + ' min'; s.hayRayos = false; s.ahoraMedido = true;
    }
    // Sin veredicto por viento (SALÍ / ESPERÁ / HOY NO): el rider mira los nudos y decide.
    // El cartel grande queda solo para la noche y para tormenta eléctrica, que es seguridad.
    var verd = '', linea;
    var porRayos = !!(ray && (ray.nivel === 'peligro' || ray.nivel === 'espera') && s.estado !== 'noche');
    if (s.estado === 'sali') {
      linea = s.ahoraMedido ? 'Lo mide el Náutico ahora · el pronóstico no lo vio' : s.hastaSol ? 'Hasta que se va el sol · ' + hhmm(s.puesta) : 'Hasta las ' + hhmm(s.hasta);
    } else if (s.estado === 'espera') {
      linea = 'Entra a las ' + hhmm(s.desde) + ' · hasta las ' + hhmm(s.hasta);
    } else if (s.estado === 'noche') {
      verd = '<p class="veredicto veredicto--no">YA ES DE NOCHE.</p>';
      linea = 'Mirá mañana en Mi spot';
    } else {
      if (porRayos || s.hayRayos) verd = '<p class="veredicto veredicto--no">HOY NO.</p>';
      linea = s.hayRayos ? 'Hay tormenta eléctrica: no salgas' : (s.ahoraMedido ? 'Ahora: ' : 'Hoy: ') + s.motivo;
    }
    var sigMarea = mar.filter(function(x){ return x.t > Date.now(); })[0];
    var luzMin = Math.max(0, r0((s.puesta - Date.now()) / 60e3));
    var alaHoy = ala(s.estado === 'espera' ? s.serie.filter(function(x){ return x.ev.ok; })[0].kn : s.kn, p.peso);
    var pico = picoDia(spot, d, hoyISO());
    var html = '<section class="hero"><div class="hero__foto" style="background-image:url(' + foto(spot.foto) + ')"></div>' + rachas(s.deg) +
      '<div class="hero__velo"></div>' +
      '<div class="hero__top">' + marca() + '<div class="hero__acc">' +
        '<a class="pildora" href="#/equipate"><svg viewBox="0 0 24 24" style="stroke:#FF5A2C"><path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>Equipate</a></div></div>' +
      '<div class="hero__spot"><a class="pildora" href="#/spot/' + spot.id + '"><span class="punto vivo-dot"></span>' + esc(spot.n) + ' ▾</a>' +
        '<button class="pildora pildora--historia" type="button" data-accion="compartir" aria-label="Tarjeta para historias"><svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 7v7M9 10l3-3 3 3"/></svg>Historia</button>' +
        (med ? '<span class="pildora">Pronóstico: ' + pronKn + ' kn</span>' : medido && Date.now() - medido.t < 3 * 3600e3 ? '<span class="pildora">Náutico a las ' + hhmm(medido.t) + ': ' + r0(medido.kn) + ' kn ' + rumbo(medido.dir) + '</span>' : '') + '</div>' +
      '<div class="hero__pie">' + verd +
        (med ? '<div class="hero__fuente"><i class="vivo-dot"></i> MEDIDO EN EL NÁUTICO · ' + hhmm(med.t) + '</div>' : '<div class="hero__fuente hero__fuente--pron">PRONÓSTICO</div>') +
        '<div class="hero__fila"><div><div class="hero__kn">' + s.kn + '<small> kn</small>' +
          (isFinite(s.raf) ? '<span class="hero__raf"><small>RÁFAGAS</small>' + s.raf + '<small> kn</small></span>' : '') + '</div>' +
        '<div class="hero__dir">del ' + rumbo(s.deg) + (rachado(s.kn, s.raf) ? ' · <span class="rachado">⚠ Rachado</span>' : '') + '</div>' +
        '<div class="hero__hasta">' + esc(linea) + '</div></div>' + brujula(s.deg, spot.arco, 112) + '</div></div></section>' +
      '<div id="rayosBox">' + rayosHtml(spot, ray) + '</div><div id="cambioBox"></div><div id="llegaBox"></div>' + rioAvisoHtml(rioEstado(r[5])) +
      '<div id="patrocina" class="patrocina" hidden></div><div id="tripBox"></div>' +
      '<div class="datos">' +
        '<a class="dato" href="#/spot/' + spot.id + '"><small>AGUA</small><b>' + (aguaT ? r0(aguaT.c) + '° · ' + traje(aguaT.c) : '—') + '</b></a>' +
        '<a class="dato" href="#/spot/' + spot.id + '"><small>MAREA</small><b>' + (sigMarea ? (sigMarea.alta ? '▲ ' : '▼ ') + hhmm(sigMarea.t) : '—') + '</b></a>' +
        '<div class="dato"><small>LUZ</small><b>' + (luzMin > 0 ? Math.floor(luzMin / 60) + ' h ' + String(luzMin % 60).padStart(2, '0') : 'de noche') + '</b></div>' +
        '<a class="dato" href="#/perfil"><small>ALA HOY</small><b>' + (alaHoy ? alaHoy + ' m' : '—') + '</b></a>' +
      '</div>' + comunidadHtml() +
      solTira(d) +
      (pico ? '<div class="tarj vidrio pico">' + flecha(pico.deg, '') .replace('<svg', '<svg width="28" height="28" style="flex-shrink:0;fill:none;stroke:#FF5A2C;stroke-width:3;stroke-linecap:round;transform:rotate(' + r0(pico.deg) + 'deg)"') +
        '<div><b>Pico del día: ' + hhmm(pico.ms) + ' · ' + r0(pico.kn) + ' kn ' + rumbo(pico.deg) + (isFinite(pico.raf) ? ' · ráfagas ' + r0(pico.raf) : '') + '</b><p>' +
        (pico.ev.ok ? 'Llevá un ala de ' + ala(pico.kn, p.peso) + ' m' : 'Ni en el pico da: ' + esc(pico.ev.m)) + '</p></div></div>' : '') +
      '<a class="radar-boton vidrio" href="#/radar"><span>🌩️</span><div><b>Radar de tormentas</b><small>Lluvia, rayos y viento en el mapa, hora por hora</small></div><i>→</i></a>' +
      '<div class="subt"><h2>Todo el río ahora</h2><span>color = fuerza</span></div><div class="mosaico">' +
      SPOTS.map(function(sp){
        var dd = todo[sp.id]; if (!dd) return '';
        var c = dd.current, ev = evaluar(sp, c.wind_speed_10m, c.wind_direction_10m, c.weather_code || 0);
        return '<a class="tesela ' + kclase(c.wind_speed_10m) + '" href="#/spot/' + sp.id + '"><div class="tesela__n"><b>' + r0(c.wind_speed_10m) + '</b>' +
          flecha(c.wind_direction_10m) + '</div><strong>' + esc(sp.n) + '</strong><span>' + (ev.ok ? (s.estado === 'noche' ? 'Buen viento' : 'Salí') : esc(ev.tipo === 'tierra' ? 'De tierra' : ev.tipo === 'poco' ? 'Poco' : ev.tipo === 'rayo' ? 'Tormenta' : 'Mucho')) + '</span></a>';
      }).join('') + '</div>' +
      '<div class="subt"><h2>El río en vivo</h2><a href="#/rio">Cámaras →</a></div>' +
      '<p class="nota">Pronóstico de modelos públicos, actualizado cada hora. Medido: estación del Náutico San Isidro y Pilote Norden.</p>';
    if (t !== turno) return; // ya te fuiste de Hoy
    pintar(html);
    // El sponsor llega después que el viento: nunca demora el vistazo.
    pintarSponsors(spot.id, t);
    tripTarjeta();
    comunidadContar(t);
    compartirDatos = {spot: spot, s: s, linea: linea, medido: !!med};
    avisarAlertas(todo);
    if (t === turno) { ultimoPron = todo; vigilar(); }
  }).catch(function(){ pintarEn(t, '<div class="cab">' + marca() + '</div>' + error()); });
}
var compartirDatos = null;
// ─────────────────────────────── COMUNIDAD ───────────────────────────────
// Pedido de Francisco (9/12): el total de personas que usan Bramador con un efecto de
// contador, y un gracias por confiar en los datos. Cuenta personas (mails distintos),
// no celulares: lo da el RPC bram_comunidad() con solo dos números, sin datos de nadie.
function comunidadHtml(){
  var c = leer('comunidad', null), nom = (perfil().nombre || '').trim().split(' ')[0];
  return '<div class="comu" id="comu"' + (c ? '' : ' hidden') + '>' +
    '<div class="comu__n"><b data-cuenta>' + (c ? c.total : 0) + '</b><small>RIDERS</small></div>' +
    '<div class="comu__tx"><b>Gracias' + (nom ? ', ' + esc(nom) : '') + ', por confiar en estos datos.</b>' +
    '<span>Somos <i data-total>' + (c ? c.total : '') + '</i> mirando el río con Bramador' +
    '<em data-mes' + (c && c.mes > 0 ? '' : ' hidden') + '>+' + (c ? c.mes : 0) + ' este mes</em></span></div></div>';
}
function comunidadContar(t){
  rpc('bram_comunidad').then(function(c){
    if (!c || !c.total) return;
    guardar('comunidad', c);
    if (t !== turno) return;
    var box = document.getElementById('comu'); if (!box) return;
    box.hidden = false;
    box.querySelector('[data-total]').textContent = c.total;
    var mes = box.querySelector('[data-mes]'); mes.textContent = '+' + c.mes + ' este mes'; mes.hidden = !(c.mes > 0);
    var n = box.querySelector('[data-cuenta]');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { n.textContent = c.total; return; }
    // Cuenta de 0 al total cuando la tarjeta aparece en pantalla, frenando al final.
    var arrancar = function(){
      var t0 = null, dur = 1600;
      box.classList.add('comu--va');
      (function paso(ts){
        if (t0 === null) t0 = ts;
        var x = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - x, 4);
        n.textContent = Math.round(c.total * e);
        if (x < 1) requestAnimationFrame(paso); else box.classList.add('comu--listo');
      })(performance.now());
    };
    n.textContent = 0;
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function(es){ if (es[0].isIntersecting) { io.disconnect(); arrancar(); } }, {threshold: .6});
      io.observe(box);
    } else arrancar();
  }).catch(function(){});
}
// ─────────────────────────────── TARJETA PARA HISTORIAS ───────────────────────────────
// El botón de compartir de Hoy arma una imagen vertical (1080×1920, el tamaño de las
// historias de Instagram y WhatsApp) con la foto del spot, los nudos, la dirección y
// la marca. Se dibuja en el teléfono: no sale nada a ningún servidor.
// Primero se arma y se muestra; recién al tocar "Compartir" se abre el menú del
// teléfono, porque iPhone solo deja compartir archivos en el mismo toque.
var tarjetaArchivo = null;
function cargarImg(src){
  return new Promise(function(ok, mal){ var im = new Image(); im.onload = function(){ ok(im); }; im.onerror = mal; im.src = src; });
}
function fuentesListas(){
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all(['800 100px "Bricolage Grotesque"', '900 100px "DM Sans"', '700 40px "DM Sans"', '500 30px "DM Mono"'].map(function(f){
    return document.fonts.load(f).catch(function(){});
  })).then(function(){}, function(){});
}
function dibujarTarjeta(c){
  var W = 1080, H = 1920, s = c.s, spot = c.spot;
  return Promise.all([cargarImg(foto(spot.foto, true)).catch(function(){ return null; }), fuentesListas()]).then(function(r){
    var im = r[0], cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    // Foto del spot, cubriendo todo
    g.fillStyle = '#0B1A22'; g.fillRect(0, 0, W, H);
    if (im) {
      var esc_ = Math.max(W / im.width, H / im.height), iw = im.width * esc_, ih = im.height * esc_;
      g.drawImage(im, (W - iw) / 2, (H - ih) / 2, iw, ih);
    }
    // Velo: oscuro arriba (marca) y bien oscuro abajo (los números)
    var v = g.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, 'rgba(11,26,34,.78)'); v.addColorStop(.18, 'rgba(11,26,34,.18)');
    v.addColorStop(.42, 'rgba(11,26,34,.10)'); v.addColorStop(.66, 'rgba(11,26,34,.72)'); v.addColorStop(1, 'rgba(11,26,34,.97)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    // Rachas blancas en el sentido del viento
    // Hacia dónde va el viento, visto en el mapa (norte arriba)
    var rad = s.deg * Math.PI / 180;
    g.save(); g.translate(W / 2, H * .38); g.rotate(Math.atan2(Math.cos(rad), -Math.sin(rad)));
    g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineCap = 'round';
    [[-420, -260, 300, 5], [-80, -170, 220, 3], [120, -60, 360, 6], [-360, 40, 260, 4], [60, 150, 200, 3], [-200, 260, 340, 5]].forEach(function(l){
      g.lineWidth = l[3]; g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(l[0] + l[2], l[1]); g.stroke();
    });
    g.restore();
    // Marca arriba: pájaro + BRAMADOR
    var pj = new Image();
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">' + PAJARO + '</svg>';
    return cargarImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)).catch(function(){ return null; }).then(function(logo){
      var x0 = 72;
      if (logo) g.drawImage(logo, x0, 96, 96, 96);
      g.fillStyle = '#F7F4EC'; g.textBaseline = 'alphabetic';
      g.font = '800 58px "Bricolage Grotesque", sans-serif'; g.fillText('BRAMADOR', x0 + 120, 152);
      g.font = '500 22px "DM Mono", monospace'; g.fillStyle = 'rgba(247,244,236,.85)';
      g.fillText('BY ESCUELA DE WINGFOIL', x0 + 122, 186);
      // Spot + fecha
      var ahora = Date.now(), dia = nombreDia(hoyISO(ahora));
      g.font = '800 40px "DM Sans", sans-serif';
      var etq = spot.n.toUpperCase(), aw = g.measureText(etq).width;
      g.fillStyle = 'rgba(11,26,34,.7)'; redondo(g, x0, 250, aw + 96, 76, 38); g.fill();
      g.fillStyle = '#22C3A6'; g.beginPath(); g.arc(x0 + 40, 288, 11, 0, 7); g.fill();
      g.fillStyle = '#F7F4EC'; g.fillText(etq, x0 + 66, 302);
      g.font = '700 32px "DM Sans", sans-serif'; g.fillStyle = 'rgba(247,244,236,.9)';
      g.fillText(dia.charAt(0).toUpperCase() + dia.slice(1) + ' · ' + hhmm(ahora) + ' h', x0 + aw + 120, 300);
      // Veredicto
      var verd = s.estado === 'sali' ? 'SALÍ.' : s.estado === 'espera' ? 'ESPERÁ.' : s.estado === 'noche' ? 'DE NOCHE.' : 'HOY NO.';
      var yv = 1150;
      g.fillStyle = s.estado === 'sali' ? '#FF5A2C' : s.estado === 'espera' ? '#FFC531' : '#EAF2F8';
      g.font = '800 ' + (verd.length > 6 ? 168 : 210) + 'px "Bricolage Grotesque", sans-serif';
      g.fillText(verd, x0 - 8, yv);
      // Fuente del dato
      g.font = '500 28px "DM Mono", monospace'; g.fillStyle = c.medido ? '#38E1B8' : 'rgba(234,242,248,.7)';
      g.fillText(c.medido ? '● MEDIDO EN EL NÁUTICO' : 'PRONÓSTICO', x0, yv + 72);
      // Nudos gigantes
      var yk = yv + 400;
      g.fillStyle = '#FFFFFF'; g.font = '900 330px "DM Sans", sans-serif';
      var kTxt = String(s.kn), kw = g.measureText(kTxt).width;
      g.fillText(kTxt, x0 - 14, yk);
      g.font = '800 72px "DM Sans", sans-serif'; g.fillText('kn', x0 + kw, yk);
      // Ráfagas
      if (isFinite(s.raf)) {
        var xr = x0 + kw + 120;
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(xr, yk - 220, 4, 220);
        g.fillStyle = '#FFC531'; g.font = '800 30px "DM Sans", sans-serif'; g.fillText('RÁFAGAS', xr + 32, yk - 168);
        g.font = '900 128px "DM Sans", sans-serif'; g.fillText(String(s.raf), xr + 26, yk - 40);
      }
      // Barra de color de la fuerza
      g.fillStyle = kcolor(s.kn); redondo(g, x0, yk + 44, 260, 14, 7); g.fill();
      // Dirección + brújula
      g.fillStyle = '#F7F4EC'; g.font = '800 64px "DM Sans", sans-serif';
      g.fillText('del ' + rumbo(s.deg), x0, yk + 160);
      brujulaCanvas(g, W - 72 - 118, yk + 36, 118, s.deg, spot.arco);
      // Pie: la invitación
      g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x0, H - 190, W - 2 * x0, 2);
      g.fillStyle = '#FF5A2C'; g.font = '800 40px "DM Sans", sans-serif';
      g.fillText('El viento del río, gratis', x0, H - 128);
      g.fillStyle = 'rgba(247,244,236,.9)'; g.font = '500 30px "DM Mono", monospace';
      g.fillText('escueladewingfoil.com.ar/bramador', x0, H - 80);
      return new Promise(function(ok){ cv.toBlob(function(b){ ok(b); }, 'image/png'); });
    });
  });
}
function redondo(g, x, y, w, h, r){
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
// La misma brújula de la app (sector bueno en verde, triangulito de donde viene), en el canvas.
function brujulaCanvas(g, cx, cy, R, deg, arco){
  g.save(); g.translate(cx, cy);
  g.fillStyle = 'rgba(11,26,34,.8)'; g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 4;
  g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.stroke();
  if (arco) {
    g.strokeStyle = 'rgba(34,195,166,.6)'; g.lineWidth = 18;
    g.beginPath(); g.arc(0, 0, R * .68, (arco[0] - 90) * Math.PI / 180, (arco[1] - 90) * Math.PI / 180); g.stroke();
  }
  g.fillStyle = '#EAF2F8'; g.font = '800 30px "DM Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 ' + Math.round(R * .22) + 'px "DM Sans", sans-serif';
  g.fillText('N', 0, -R + R * .2); g.fillText('S', 0, R - R * .19); g.fillText('E', R - R * .18, 2); g.fillText('O', -R + R * .18, 2);
  g.rotate(deg * Math.PI / 180);
  g.fillStyle = '#FF5A2C'; g.strokeStyle = '#0B1A22'; g.lineWidth = 4; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(-R * .2, -R * .56); g.lineTo(R * .2, -R * .56); g.lineTo(0, -R * .2); g.closePath(); g.fill(); g.stroke();
  g.restore(); g.textAlign = 'start'; g.textBaseline = 'alphabetic';
}
function cerrarTarjeta(){
  var h = document.getElementById('hojaTarjeta'); if (h) h.remove();
  if (tarjetaArchivo && tarjetaArchivo.url) URL.revokeObjectURL(tarjetaArchivo.url);
  tarjetaArchivo = null;
}
function compartir(){
  var c = compartirDatos;
  evento('bramador_compartir');
  if (!c) return compartirTexto();
  cerrarTarjeta();
  var hoja = document.createElement('div');
  hoja.id = 'hojaTarjeta'; hoja.className = 'hoja-tarjeta'; hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-label', 'Tarjeta para historias');
  hoja.innerHTML = '<div class="hoja-tarjeta__caja"><div class="hoja-tarjeta__img"><p>Armando tu tarjeta…</p></div>' +
    '<div class="hoja-tarjeta__bot"><button class="btn" type="button" data-accion="tarjeta-compartir" disabled>Compartir en historias</button>' +
    '<div class="hoja-tarjeta__fila"><button class="btn btn--vidrio btn--chico" type="button" data-accion="tarjeta-guardar" disabled>Guardar imagen</button>' +
    '<button class="btn btn--vidrio btn--chico" type="button" data-accion="compartir-texto">Mandar texto</button></div>' +
    '<button class="hoja-tarjeta__x" type="button" data-accion="tarjeta-cerrar" aria-label="Cerrar">✕</button></div></div>';
  document.body.appendChild(hoja);
  dibujarTarjeta(c).then(function(blob){
    if (!blob || !document.getElementById('hojaTarjeta')) return;
    var nombre = 'bramador-' + c.spot.id + '-' + hoyISO() + '.png';
    var url = URL.createObjectURL(blob);
    tarjetaArchivo = {blob: blob, url: url, nombre: nombre};
    hoja.querySelector('.hoja-tarjeta__img').innerHTML = '<img src="' + url + '" alt="Tarjeta de Bramador: ' + esc(c.spot.n) + ', ' + c.s.kn + ' nudos del ' + rumbo(c.s.deg) + '">';
    hoja.querySelectorAll('[disabled]').forEach(function(b){ b.disabled = false; });
    evento('bramador_tarjeta_armada', {spot: c.spot.id});
  }).catch(function(){
    hoja.querySelector('.hoja-tarjeta__img').innerHTML = '<p>No pudimos armar la imagen. Podés mandar el texto.</p>';
  });
}
function compartirTarjeta(){
  var a = tarjetaArchivo; if (!a) return;
  var f = null;
  try { f = new File([a.blob], a.nombre, {type: 'image/png'}); } catch(e){}
  var url = 'https://www.escueladewingfoil.com.ar/bramador/';
  if (f && navigator.canShare && navigator.canShare({files: [f]})) {
    evento('bramador_tarjeta_compartir', {spot: compartirDatos ? compartirDatos.spot.id : ''});
    navigator.share({files: [f], title: 'Bramador', text: 'El viento del río en Bramador: ' + url}).catch(function(){});
  } else guardarTarjeta();
}
function guardarTarjeta(){
  var a = tarjetaArchivo; if (!a) return;
  evento('bramador_tarjeta_guardar');
  var l = document.createElement('a'); l.href = a.url; l.download = a.nombre;
  document.body.appendChild(l); l.click(); l.remove();
}
function compartirTexto(){
  var c = compartirDatos;
  var txt = c ? (c.s.estado === 'sali' ? '¡SALÍ! ' : c.s.estado === 'espera' ? 'Hoy entra: ' : 'Hoy no da: ') + c.spot.n + ' · ' + c.s.kn + ' kn del ' + rumbo(c.s.deg) + ' · ' + c.linea + ' — Bramador'
              : 'Bramador: el viento del Río de la Plata';
  var url = 'https://www.escueladewingfoil.com.ar/bramador/';
  if (navigator.share) { navigator.share({title: 'Bramador', text: txt, url: url}).catch(function(){}); return; }
  location.href = 'https://wa.me/?text=' + encodeURIComponent(txt + ' ' + url);
}

// ─────────────────────────────── EL RÍO ───────────────────────────────
var camActual = 0, windyCargado = false;
function montarCam(){
  var box = document.getElementById('camBox'); if (!box) return;
  var cam = CAMS[camActual];
  // El reproductor de Windy pasa la cámara adentro de la página: no te saca de la app.
  box.innerHTML = '<a name="windy-webcam-timelapse-player" data-id="' + cam.id + '" data-play="live" data-loop="0" data-auto-play="1" ' +
    'data-force-full-screen-on-overlay-play="0" data-interactive="1" href="#" onclick="return false"></a>';
  if (window.WindyWebcamTimelapsePlayer && window.WindyWebcamTimelapsePlayer.init) {
    try { window.WindyWebcamTimelapsePlayer.init(); } catch(e){}
  }
  var sc = document.createElement('script');
  sc.async = true;
  sc.src = 'https://webcams.windy.com/webcams/public/embed/v2/script/player.js?v=' + (windyCargado ? Date.now() : 1);
  windyCargado = true;
  document.body.appendChild(sc);
  document.getElementById('camNom').textContent = cam.n;
  document.getElementById('camSub').textContent = cam.sub;
  document.querySelectorAll('.cam').forEach(function(b, i){ b.setAttribute('aria-pressed', i === camActual ? 'true' : 'false'); });
  // Cartelito de la cámara: si el spot está cerca del Náutico y su anemómetro midió
  // hace menos de 40 min, mostramos ESE dato (el mismo que abajo). Si no, el
  // pronóstico, pero avisando que es pronóstico, para que no choque con lo medido.
  var kn = document.getElementById('camKn');
  var t = ultimoPron && ultimoPron[cam.spot], m = ultimoMedido;
  if (m && CERCA_CNSI.indexOf(cam.spot) >= 0 && Date.now() - m.t < 40 * 60e3) {
    kn.innerHTML = r0(m.kn) + ' kn ' + flecha(m.dir) + ' ' + rumbo(m.dir) + '<small>medido · Náutico</small>';
  } else if (t) {
    kn.innerHTML = r0(t.current.wind_speed_10m) + ' kn ' + flecha(t.current.wind_direction_10m) + ' ' + rumbo(t.current.wind_direction_10m) + '<small>pronóstico</small>';
  } else kn.textContent = '';
}
var ultimoPron = null, ultimoMedido = null;
function vistaRio(){
  fondo('rio');
  var spot = spotPorId(perfil().spot);
  pintar('<div class="cab"><div><h1>El río en vivo</h1><p>Cámaras al río y viento medido</p></div></div>' +
    '<div class="player"><div class="player__cam" id="camBox"></div><div class="player__badge"><i class="vivo-dot"></i>EN VIVO</div>' +
    '<div class="player__kn" id="camKn"></div><div class="player__pie"><b id="camNom"></b><span id="camSub"></span></div></div>' +
    '<div class="camaras">' + CAMS.map(function(c, i){
      return '<button class="cam" type="button" data-cam="' + i + '" aria-pressed="false"><b>' + esc(c.n) + '</b><span>Ver acá</span></button>';
    }).join('') + '</div>' +
    '<p class="nota">No hay cámaras públicas en los pilotes: del medio del río está el viento medido.</p>' +
    '<div class="subt"><h2>Viento medido ahora</h2><span>cada 10 min</span></div>' +
    '<div class="estaciones" id="estaciones"><div class="est vidrio"><small>Cargando…</small></div></div>' +
    '<div class="tarj vidrio" id="orilla"></div>');
  Promise.all([pronostico().catch(function(){ return null; }), cnsi().catch(function(){ return null; })]).then(function(r){
    if (r[0]) ultimoPron = r[0]; ultimoMedido = r[1]; montarCam();
  });
  Promise.all([cnsi().catch(function(){ return null; }), norden().catch(function(){ return null; })]).then(function(r){
    var c = r[0], n = r[1] && isFinite(r[1].kn) ? r[1] : null;
    var h = '';
    if (n) h += '<div class="est est--norden"><small>Pilote Norden · medio del río</small><b>' + r0(n.kn) + '</b> kn ' + flecha(n.grados) + ' ' + esc(n.rumbo || rumbo(n.grados)) +
      (isFinite(n.alturaCm) ? '<small>Río a ' + (n.alturaCm / 100).toFixed(2) + ' m</small>' : '') + '</div>';
    if (c) h += '<div class="est vidrio"><small>Náutico San Isidro</small><b>' + r0(c.kn) + '</b> kn ' + flecha(c.dir) + ' ' + rumbo(c.dir) +
      '<small>ráfaga ' + r0(c.raf) + ' · ' + hhmm(c.t) + '</small></div>';
    if (!h) h = '<div class="est vidrio" style="grid-column:1/-1"><small>Las estaciones no contestaron ahora. Probá en un rato.</small></div>';
    var est = document.getElementById('estaciones'); if (est) est.innerHTML = h;
    var or = document.getElementById('orilla');
    if (or) or.innerHTML = n ? '<p class="tit">Del medio del río a tu orilla</p><div class="orilla"><div><b>' + r0(n.kn) + '</b><small>kn en Norden</small></div>' +
      '<svg width="80" height="20" viewBox="0 0 90 20" fill="none" stroke="#FF5A2C" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M2 10h84M78 3l8 7-8 7"/></svg>' +
      '<div><b style="color:#FF5A2C">~' + r0(aLaOrilla(n.kn, n.grados, spot)) + '</b><small>kn en ' + esc(spot.n) + '</small></div></div>' +
      '<p style="margin:8px 0 0;font-size:12px;line-height:1.35;color:#8FA9BF">Estimado: con viento del agua llega casi todo; de tierra, la mitad y rachado.</p>'
      : '<p class="tit">Del medio del río a tu orilla</p><p style="margin:0;font-size:13px;color:#8FA9BF">Esperando el dato del Pilote Norden.</p>';
  });
}

// ─────────────────────────────── MI SPOT ───────────────────────────────
function vistaSpot(id){ var t = turno;
  fondo('spot');
  var p = perfil(), spot = spotPorId(id || p.spot);
  var sel = '<div class="selspot">' + SPOTS.map(function(s){
    return '<a class="chip" href="#/spot/' + s.id + '" aria-pressed="' + (s.id === spot.id) + '" style="display:flex;align-items:center;text-decoration:none">' + esc(s.n) + '</a>';
  }).join('') + '</div>';
  pintar('<div class="spot-cab"><div class="hero__foto" style="background-image:url(' + foto(spot.foto) + ')"></div><div class="hero__velo"></div>' +
    '<div class="spot-cab__txt"><div><h1>' + esc(spot.n) + '</h1><p>' + esc(spot.sub) + '</p></div></div></div>' + sel + '<p class="cargando">Cargando…</p>');
  Promise.all([pronostico(), mareas().catch(function(){ return []; }), climatologia().catch(function(){ return null; }), aguaSpot(spot.id).catch(function(){ return null; }), rioReal().catch(function(){ return null; })]).then(function(r){
    var d = r[0][spot.id], mar = r[1], clima = r[2], aguaS = r[3], rioD = r[4];
    if (!d) throw new Error();
    var cur = d.current, pico = picoDia(spot, d, hoyISO());
    repSpot = spot.id; repKn = cur.wind_speed_10m;
    var ahora = Date.now(), h = d.hourly, barras = [];
    for (var i = 0; i < h.time.length && barras.length < 24; i++) {
      var ms = msDe(h.time[i]); if (ms < ahora - 3600e3) continue;
      barras.push({ms: ms, kn: h.wind_speed_10m[i], raf: h.wind_gusts_10m ? h.wind_gusts_10m[i] : null, deg: h.wind_direction_10m[i], code: h.weather_code[i], pp: h.precipitation_probability[i]});
    }
    var maxKn = Math.max(25, Math.max.apply(null, barras.map(function(b){ return Math.max(b.kn, b.raf || 0); })));
    var dias = resumenDias(spot, d);
    var cal = '', inicio = hoyISO(), sem0 = diaSemana(inicio);
    ['L','M','M','J','V','S','D'].forEach(function(x){ cal += '<div class="cal__sem">' + x + '</div>'; });
    var vacio = (sem0 + 6) % 7;
    for (var v = 0; v < vacio; v++) cal += '<div></div>';
    for (var k = 0; k < 30; k++) {
      var iso = sumarDias(inicio, k), dd = dias[k], dnum = +iso.slice(8);
      if (dd && k < 16) {
        cal += '<a class="cal__dia ' + kclase(dd.max) + '" href="#/dia/' + spot.id + '/' + iso + '" aria-label="' + esc(nombreDia(iso)) + ': ' + r0(dd.max) + ' nudos">' +
          '<small>' + dnum + '</small><span class="cal__ico" aria-hidden="true">' + iconoDia(dd) + '</span><b>' + r0(dd.max) + '</b>' + flecha(dd.deg || 0) + '</a>';
      } else {
        var td = clima ? tendenciaDia(clima, iso) : null;
        cal += '<a class="cal__dia cal__dia--trend ' + (td ? kclase(td.prom) : 'k0') + '" href="#/dia/' + spot.id + '/' + iso + '" aria-label="' + esc(nombreDia(iso)) + ': tendencia">' +
          '<small>' + dnum + '</small><b>' + (td ? r0(td.prob * 100) + '%' : '·') + '</b></a>';
      }
    }
    var marHtml = mar.filter(function(x){ return x.t > ahora - 3600e3; }).slice(0, 4).map(function(x){
      return '<div class="marea"><small>' + (x.alta ? '▲ PLEAMAR' : '▼ BAJAMAR') + ' · ' + esc(nombreDia(hoyISO(x.t))) + '</small><b>' + hhmm(x.t) + ' · ' + x.m.toFixed(2) + ' m</b></div>';
    }).join('');
    // Altura ahora y si sube o baja (cm por hora), arriba de la curva.
    var mAhora = alturaMarea(mar, ahora), mLuego = alturaMarea(mar, ahora + 3600e3), marAhora = '';
    if (mAhora != null && mLuego != null) {
      var cmh = Math.round((mLuego - mAhora) * 100);
      marAhora = '<div class="marea-ahora"><div><small>AHORA</small><b>' + String(Math.round(mAhora * 100) / 100).replace('.', ',') + ' m</b></div>' +
        '<span class="' + (cmh >= 0 ? 'sube' : 'baja') + '">' + (cmh >= 0 ? '▲ subiendo' : '▼ bajando') + ' · ' + Math.abs(cmh) + ' cm/h</span></div>' + curvaMarea(mar, ahora);
    }
    pintarEn(t, '<div class="spot-cab"><div class="hero__foto" style="background-image:url(' + foto(spot.foto) + ')"></div><div class="hero__velo"></div>' +
      '<div class="spot-cab__txt"><div><h1>' + esc(spot.n) + '</h1>' +
      '<div class="spot-ahora"><b>' + r0(cur.wind_speed_10m) + '</b> kn ' + rumbo(cur.wind_direction_10m) + ' <span>· ráfagas <b>' + r0(cur.wind_gusts_10m) + '</b></span>' +
        (rachado(cur.wind_speed_10m, cur.wind_gusts_10m) ? ' <em class="rachado">⚠ Rachado</em>' : '') + '</div><p>' + (pico ? 'Pico del día: ' + hhmm(pico.ms) + ' · ' + r0(pico.kn) + ' kn' + (pico.ev.ok ? ' · ala de ' + ala(pico.kn, p.peso) + ' m' : '') : esc(spot.sub)) + '</p></div>' +
      brujula(cur.wind_direction_10m, spot.arco, 96) + '</div></div>' + sel +
      '<div id="rayosBox"></div><div id="cambioBox"></div>' + mapaLlegaHtml() + aguaHtml(spot, aguaS) +
      solTira(d) +
      '<div class="tarj vidrio"><p class="tit">Próximas 24 horas</p><div class="barras">' + barras.map(function(b, j){
        return '<div class="barra">' + (tormenta(b.code) ? '<small>⚡</small>' : b.pp >= 50 ? '<small>💧</small>' : '') +
          (b.raf != null ? '<small class="barra__raf">' + r0(b.raf) + '</small>' : '') + '<b>' + r0(b.kn) + '</b>' +
          (b.raf != null && b.raf > b.kn ? '<i class="barra__rafi" style="height:' + r0((b.raf - b.kn) / maxKn * 80) + 'px;border-color:' + kcolor(b.kn) + '"></i>' : '') +
          '<i style="height:' + Math.max(4, r0(b.kn / maxKn * 80)) + 'px;background:' + kcolor(b.kn) + '"></i>' + flecha(b.deg) +
          '<small>' + (j % 3 === 0 ? hhmm(b.ms).slice(0, 2) : '&nbsp;') + '</small></div>';
      }).join('') + '</div><p style="margin:8px 0 0;font-size:12px;color:#8FA9BF">Arriba en amarillo y punteado: las ráfagas. Verde: viene del agua y alcanza. El arco verde de la brújula es el viento que sirve acá.</p></div>' +
      rioHtml(rioD) +
      '<div class="tarj vidrio"><p class="tit">Mareas · San Isidro</p>' + marAhora + '<div class="mareas">' + (marHtml || '<span style="color:#8FA9BF;font-size:13px">Sin datos de marea ahora.</span>') + '</div></div>' +
      '<div class="tarj vidrio"><p class="tit">El mes · tocá un día</p><div class="cal">' + cal + '</div>' +
      '<p style="margin:10px 0 0;font-size:12px;line-height:1.35;color:#8FA9BF">Los primeros 16 días: nudos máximos con luz. Los punteados: tendencia (probabilidad de un día de +12 kn según los últimos 20 años).</p></div>' +
      '<div style="padding:12px 16px 0"><a class="btn btn--vidrio" href="#/alertas">🔔 Avisame cuando haya viento acá</a></div>');
    if (t === turno) { ultimoPron = r[0]; vigilar(); }
  }).catch(function(){ pintarEn(t, sel + error()); });
}

// ─────────────────────────────── UN DÍA ───────────────────────────────
function vistaDia(id, iso){ var t = turno;
  fondo('dia');
  var spot = spotPorId(id), p = perfil();
  pintar('<p class="cargando">Cargando…</p>');
  Promise.all([pronostico(), mareas().catch(function(){ return []; }), climatologia().catch(function(){ return null; })]).then(function(r){
    var d = r[0][spot.id], mar = r[1], clima = r[2];
    var cab = '<div class="cab"><div><h1 style="text-transform:capitalize">' + esc(nombreDia(iso)) + '</h1><p>' + esc(spot.n) + ' · ' + (+iso.slice(8)) + ' de ' + MESES[+iso.slice(5, 7) - 1] + '</p></div>' +
      '<a class="pildora" href="#/spot/' + spot.id + '">← Mes</a></div>';
    var k = d ? d.daily.time.indexOf(iso) : -1;
    if (k < 0) {
      var td = clima ? tendenciaDia(clima, iso) : null;
      pintarEn(t, cab + '<div class="tarj vidrio" style="text-align:center">' +
        (td ? '<p class="tit">Tendencia · faltan ' + r0((msDe(iso) - msDe(hoyISO())) / 864e5) + ' días</p>' +
          '<div style="font-family:Bricolage Grotesque,sans-serif;font-size:64px;font-weight:800;color:' + kcolor(td.prom) + '">' + r0(td.prob * 100) + '%</div>' +
          '<p style="margin:0;font-size:15px;font-weight:700">de chances de un día de +12 kn</p>' +
          '<p style="margin:8px 0 0;color:#8FA9BF;font-size:13px">En estas fechas el viento máximo ronda los ' + r0(td.prom) + ' kn y suele venir del ' + esc(td.dir || '—') + '.</p>'
          : '<p class="vacio">Todavía no hay datos para este día.</p>') +
        '</div><p class="nota">Nadie puede pronosticar hora por hora a más de 2 semanas. Esto sale de lo que pasó estos mismos días en los últimos 20 años. Cuando falten 16 días o menos, acá aparece el pronóstico de verdad.</p>');
      return;
    }
    var h = d.hourly, sr = msDe(d.daily.sunrise[k]), ss = msDe(d.daily.sunset[k]), filas = [], domDeg = null, maxKn = 0, hayRayo = false;
    for (var i = 0; i < h.time.length; i++) {
      if (h.time[i].slice(0, 10) !== iso) continue;
      var hr = +h.time[i].slice(11, 13);
      if (hr < 7 || hr > 21) continue;
      var kn = h.wind_speed_10m[i], deg = h.wind_direction_10m[i], code = h.weather_code[i], ev = evaluar(spot, kn, deg, code);
      if (kn > maxKn) { maxKn = kn; domDeg = deg; }
      if (tormenta(code)) hayRayo = true;
      var mareaH = mar.filter(function(x){ var g = partes(x.t); return g.year + '-' + g.month + '-' + g.day === iso && +g.hour === hr; })[0];
      filas.push('<div class="fila ' + (tormenta(code) ? 'fila--malo' : ev.ok ? 'fila--ok' : '') + '"><span class="fila__h">' + h.time[i].slice(11, 16) + '</span>' + flecha(deg) +
        '<div><div class="fila__bar" style="width:' + Math.min(100, r0(kn / 30 * 100)) + '%;background:' + kcolor(kn) + '"></div>' +
        (h.precipitation_probability[i] >= 40 ? '<span class="tag tag--lluvia">lluvia ' + h.precipitation_probability[i] + '%</span>' : '') +
        (tormenta(code) ? '<span class="tag tag--rayo">⚡ rayos</span>' : '') +
        (mareaH ? '<span class="tag tag--marea">' + (mareaH.alta ? '▲ pleamar ' : '▼ bajamar ') + hhmm(mareaH.t) + '</span>' : '') + '</div>' +
        '<span class="fila__kn">' + r0(kn) + ' kn<small>' + rumbo(deg) + ' · r ' + r0(h.wind_gusts_10m[i]) + '</small></span></div>');
    }
    var pico = picoDia(spot, d, iso);
    var titulo = hayRayo ? 'TORMENTA' : pico && pico.ev.ok && pico.kn >= 18 ? 'DÍA BRAMADOR' : pico && pico.ev.ok ? 'DÍA PARA SALIR' : 'DÍA FLOJO';
    pintarEn(t, cab + '<div class="tarj vidrio" style="display:flex;gap:14px;align-items:center">' + brujula(domDeg, spot.arco, 120) +
      '<div><div style="font-family:Bricolage Grotesque,sans-serif;font-size:26px;font-weight:800;line-height:1;color:' + (hayRayo ? '#FFD23F' : '#FF5A2C') + '">' + titulo + '</div>' +
      '<div style="font-size:30px;font-weight:900;margin-top:6px">' + r0(maxKn) + ' kn <small style="font-size:14px">' + (domDeg != null ? rumbo(domDeg) : '') + '</small></div>' +
      (pico && pico.ev.ok ? '<div style="font-size:13px;font-weight:700;color:#FFC531">Mejor: ' + hhmm(pico.ms) + ' · ala de ' + ala(pico.kn, p.peso) + ' m</div>' : '') +
      '<div style="font-size:12px;color:#8FA9BF;margin-top:4px">Sol: ' + hhmm(sr) + ' a ' + hhmm(ss) + '</div></div></div>' +
      '<div class="tarj vidrio"><p class="tit">Hora por hora</p><div class="filas">' + filas.join('') + '</div></div>' +
      (k > 6 ? '<p class="nota">A más de una semana el pronóstico puede cambiar: miralo de nuevo unos días antes.</p>' : ''));
  }).catch(function(){ pintarEn(t, error()); });
}

// ─────────────────────────────── MÁS ───────────────────────────────
// Las mismas preguntas están en index.html (texto y datos para Google): cambiar en los dos lados.
var FAQ = [["¿Qué es Bramador?", "Una app gratis de la Escuela de Wingfoil que te dice si conviene salir a navegar hoy en el Río de la Plata, spot por spot y hasta qué hora."], ["¿Para qué deportes sirve?", "Para wingfoil, kitesurf, windsurf y foil: muestra nudos, ráfagas, dirección del viento, tormentas, mareas y el ala recomendada según tu peso."], ["¿Qué spots cubre?", "San Isidro, Perú Beach, Martínez, Olivos, Quilmes y Punta Lara, con el pronóstico de 16 días y la tendencia del mes."], ["¿De dónde salen los datos?", "De modelos públicos de pronóstico actualizados cada hora, la estación del Náutico San Isidro, el Pilote Norden en el medio del río, las mareas del SHN y cámaras en vivo de Windy."], ["¿Cómo la instalo?", "Abrí escueladewingfoil.com.ar/bramador en el teléfono. En Android tocá Instalar; en iPhone, desde Safari, tocá Compartir y Agregar a pantalla de inicio. No hace falta Play Store ni App Store."], ["¿Cuesta algo?", "No. Bramador es gratis."]];
function vistaMas(){
  fondo('mas');
  function item(href, icono, t, s){ return '<a class="vidrio" href="' + href + '"><svg viewBox="0 0 24 24">' + icono + '</svg><b>' + t + '</b><span>' + s + '</span></a>'; }
  pintar('<div class="cab">' + marca() + '</div><div class="cab" style="padding-top:4px"><div><h1>Más</h1></div></div><div class="menu">' +
    item('#/temporada', '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>', 'Temporada', 'Mes por mes y El Niño') +
    item('#/alertas', '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"/>', 'Alertas', 'Avisame cuando haya viento') +
    item('#/pregunta', '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>', 'Preguntá', '¿Salgo el sábado? ¿Qué ala?') +
    item('#/equipate', '<path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/>', 'Equipate', 'Precios, notas y clases') +
    item('#/perfil', '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 'Tu perfil', perfil().mail ? 'Mail, peso, nivel y spot' : '<b style="font-size:12px;color:#FF5A2C">Dejá tu mail</b> · peso y spot') +
    item('#/opinion', '<path d="M12 21l-8-8a5 5 0 0 1 8-6 5 5 0 0 1 8 6z"/>', 'Tu opinión', '¿Qué le agregarías?') +
    item('#/instalar', '<path d="M12 3v12M6 10l6 6 6-6M4 20h16"/>', 'Instalar', 'Android y iPhone') +
    item('/bramador/sponsors/', '<path d="M3 11v2l13 5V6L3 11z"/><path d="M7 14.5V19h3l-1-3.5M19 9a3 3 0 0 1 0 6"/>', 'Sé sponsor', '¿Tenés una marca? Mostrala acá') +
    item('/', '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', 'Escuela de Wingfoil', 'Volver al sitio') +
    '</div><div class="subt"><h2>Preguntas frecuentes</h2></div><div class="tarj vidrio faq">' + FAQ.map(function(x){
      return '<details><summary>' + esc(x[0]) + '</summary><p>' + esc(x[1]) + '</p></details>';
    }).join('') + '</div>' +
    '<p class="nota">Bramador es gratis. Datos: modelos públicos de pronóstico, estación del Náutico San Isidro, Pilote Norden (CARP), mareas del SHN y cámaras de Windy.</p>');
}

// ─────────────────────────────── ALERTAS ───────────────────────────────
function alertas(){ return leer('alertas', []); }
function coincidencias(todo){
  var res = [];
  alertas().forEach(function(a, ia){
    var spot = spotPorId(a.spot), d = todo[a.spot]; if (!d) return;
    var h = d.hourly, porDia = {};
    for (var i = 0; i < h.time.length; i++) {
      var ms = msDe(h.time[i]); if (ms < Date.now()) continue;
      var iso = h.time[i].slice(0, 10), k = d.daily.time.indexOf(iso);
      if (k < 0 || k > 7 || ms < msDe(d.daily.sunrise[k]) || ms > msDe(d.daily.sunset[k])) continue;
      if (a.finde && [0, 6].indexOf(diaSemana(iso)) < 0) continue;
      var kn = h.wind_speed_10m[i], deg = h.wind_direction_10m[i];
      if (kn < a.min || tormenta(h.weather_code[i]) || a.dirs.indexOf(rumbo8(deg)) < 0) continue;
      if (!porDia[iso]) porDia[iso] = {ia: ia, spot: spot, iso: iso, desde: ms, max: kn, deg: deg};
      if (kn > porDia[iso].max) { porDia[iso].max = kn; porDia[iso].deg = deg; }
    }
    Object.keys(porDia).forEach(function(k){ res.push(porDia[k]); });
  });
  return res.sort(function(a, b){ return a.desde - b.desde; });
}
function avisarAlertas(todo){
  if (!alertas().length || !('Notification' in window) || Notification.permission !== 'granted') return;
  var avisadas = leer('avisadas', {});
  coincidencias(todo).forEach(function(c){
    var clave = c.spot.id + c.iso;
    if (avisadas[clave]) return;
    avisadas[clave] = Date.now();
    var txt = c.spot.n + ': ' + r0(c.max) + ' kn del ' + rumbo(c.deg) + ' ' + nombreDia(c.iso) + ' desde las ' + hhmm(c.desde);
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      Promise.all([navigator.serviceWorker.ready, sponsorPara(c.spot.id, 'alerta').catch(function(){ return null; })]).then(function(r){
        var sp = r[1];
        r[0].showNotification('🌬️ Hay viento', {body: txt + (sp ? '\nPresentado por ' + sp.nombre : ''), icon: '/bramador/icons/icon-192.png', badge: '/bramador/icons/icon-192.png', tag: clave, data: {url: '/bramador/#/dia/' + c.spot.id + '/' + c.iso}});
        if (sp) contarImpresion(sp, 'alerta', c.spot.id);
      });
    }
  });
  guardar('avisadas', avisadas);
}
var borrador = {spot: null, min: 14, dirs: ['NE','E','SE'], finde: false};
function vistaAlertas(){
  fondo('alertas');
  if (!borrador.spot) borrador.spot = perfil().spot;
  var lista = alertas();
  var permiso = 'Notification' in window ? Notification.permission : 'no';
  pintar('<div class="cab"><div><h1>Alertas</h1><p>Te avisamos cuando se dé tu viento</p></div></div>' +
    '<div class="tarj vidrio"><div class="campo"><span class="lbl">Spot</span><div class="chips" style="padding:0;flex-wrap:wrap">' + SPOTS.map(function(s){
      return '<button class="chip" type="button" data-al-spot="' + s.id + '" aria-pressed="' + (s.id === borrador.spot) + '">' + esc(s.n) + '</button>';
    }).join('') + '</div></div>' +
    '<div class="campo"><span class="lbl">Avisame desde</span><div class="chips" style="padding:0">' + [10, 12, 14, 16, 18, 20].map(function(v){
      return '<button class="chip" type="button" data-al-min="' + v + '" aria-pressed="' + (v === borrador.min) + '">' + v + ' kn</button>';
    }).join('') + '</div></div>' +
    '<div class="campo"><span class="lbl">Si viene del</span><div class="grilla8">' + RUMBOS8.map(function(r){
      return '<button class="chip" type="button" data-al-dir="' + r + '" aria-pressed="' + (borrador.dirs.indexOf(r) >= 0) + '">' + r + '</button>';
    }).join('') + '</div></div>' +
    '<div class="campo"><span class="lbl">Cuándo</span><div class="seg"><button type="button" data-al-finde="0" aria-pressed="' + !borrador.finde + '">Todos los días</button>' +
    '<button type="button" data-al-finde="1" aria-pressed="' + borrador.finde + '">Fines de semana</button></div></div>' +
    '<button class="btn" type="button" data-accion="crear-alerta">Crear alerta</button></div>' +
    (lista.length ? '<div class="subt"><h2>Tus alertas</h2></div><div style="padding:0 16px;display:flex;flex-direction:column;gap:6px">' + lista.map(function(a, i){
      return '<div class="vidrio" style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-radius:14px"><div><b>' + esc(spotPorId(a.spot).n) + ' · +' + a.min + ' kn</b>' +
        '<div style="font-size:12px;color:#8FA9BF">del ' + a.dirs.join(', ') + (a.finde ? ' · fines de semana' : '') + '</div></div>' +
        '<button class="pildora" type="button" data-al-borrar="' + i + '" aria-label="Borrar alerta">Borrar</button></div>';
    }).join('') + '</div><div class="subt"><h2>Próximos días que se cumplen</h2></div><div id="coinc" style="padding:0 16px"><p class="nota" style="margin:0">Buscando…</p></div>' : '') +
    (permiso === 'granted' ? '<div class="aviso aviso--ok">Avisos activados en este teléfono. Te avisamos cuando se cumpla una alerta y, al toque, si en tu spot sube o baja el viento más de lo pronosticado, aunque tengas Bramador cerrado.</div>'
      : permiso === 'no' ? '<div class="aviso">Este navegador no permite avisos. En iPhone, primero instalá Bramador (Más → Instalar).</div>'
      : '<div style="padding:12px 16px 0"><button class="btn btn--vidrio" type="button" data-accion="permiso">🔔 Activar avisos en este teléfono</button></div>') +
    '<p class="nota">El aviso de "subió el viento" te llega aunque tengas Bramador cerrado, para tu spot y los spots de tus alertas. En iPhone, Bramador tiene que estar instalada en la pantalla de inicio.</p>');
  if (lista.length) pronostico().then(function(t){
    var c = coincidencias(t), box = document.getElementById('coinc'); if (!box) return;
    box.innerHTML = c.length ? c.slice(0, 8).map(function(x){
      return '<a class="vidrio" href="#/dia/' + x.spot.id + '/' + x.iso + '" style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-radius:14px;margin-bottom:6px;text-decoration:none;color:inherit">' +
        '<div><b style="text-transform:capitalize">' + esc(nombreDia(x.iso)) + '</b> · ' + esc(x.spot.n) + '<div style="font-size:12px;color:#8FA9BF">desde las ' + hhmm(x.desde) + '</div></div>' +
        '<b class="' + kclase(x.max) + '" style="padding:6px 10px;border-radius:10px">' + r0(x.max) + ' kn ' + rumbo8(x.deg) + '</b></a>';
    }).join('') : '<p class="nota" style="margin:0">Ninguna en la próxima semana. Te avisamos cuando aparezca.</p>';
  }).catch(function(){});
}

// ─────────────────────────────── TEMPORADA ───────────────────────────────
function vistaTemporada(){
  fondo('temporada');
  pintar('<div class="spot-cab"><div class="hero__foto" style="background-image:url(' + foto('wf-38774856') + ')"></div><div class="hero__velo"></div>' +
    '<div class="spot-cab__txt"><div><h1>Temporada</h1><p>20 años de viento en San Isidro, mes por mes</p></div></div></div>' +
    '<div class="tarj vidrio" id="enso"><p class="tit">El Niño / La Niña</p><p class="nota" style="margin:0">Cargando…</p></div>' +
    '<div class="tarj vidrio" id="meses"><p class="tit">Días con +12 kn, de cada 10</p><p class="nota" style="margin:0">Cargando…</p></div>');
  enso().then(function(e){
    var box = document.getElementById('enso'); if (!box) return;
    var txt = {
      nino: ['El Niño', '#FF5A2C', 'Suele traer más lluvia y más sudestadas en el Río de la Plata en primavera y verano: más días ventosos, también más tormentas.'],
      nina: ['La Niña', '#3EC6E0', 'Suele traer primaveras y veranos más secos en el Río de la Plata, con menos tormentas.'],
      neutral: ['Neutral', '#22C3A6', 'Ni El Niño ni La Niña: temporada dentro de lo normal.']
    }[e.fase] || null;
    if (!txt) throw new Error();
    box.innerHTML = '<p class="tit">El Niño / La Niña · ahora</p><div style="font-family:Bricolage Grotesque,sans-serif;font-size:34px;font-weight:800;color:' + txt[1] + '">' + txt[0] + '</div>' +
      '<p style="margin:6px 0 0;font-size:14px;line-height:1.45">' + txt[2] + '</p><p style="margin:6px 0 0;font-size:12px;color:#8FA9BF">Índice del Pacífico: ' + (e.anomalia > 0 ? '+' : '') + e.anomalia.toFixed(1) + ' °C (' + esc(e.trimestre) + ' ' + e.anio + ').</p>';
  }).catch(function(){ var b = document.getElementById('enso'); if (b) b.innerHTML = '<p class="tit">El Niño / La Niña</p><p class="nota" style="margin:0">No se pudo leer el dato ahora.</p>'; });
  climatologia().then(function(c){
    var box = document.getElementById('meses'); if (!box) return;
    var orden = [8, 9, 10, 11, 0, 1, 2, 3], et = ['Sep','Oct','Nov','Dic','Ene','Feb','Mar','Abr'], mesHoy = new Date().getMonth();
    var vals = orden.map(function(m){ var x = c.porMes[m]; return x.n ? x.buenos / x.n : 0; });
    var inv = [4, 5, 6, 7].reduce(function(a, m){ return a + c.porMes[m].buenos; }, 0) / Math.max(1, [4, 5, 6, 7].reduce(function(a, m){ return a + c.porMes[m].n; }, 0));
    vals.push(inv); et.push('Invierno');
    var max = Math.max.apply(null, vals);
    var mejor = et[vals.indexOf(max)];
    box.innerHTML = '<p class="tit">Días con +12 kn, de cada 10</p><div class="meses">' + vals.map(function(v, i){
      var esHoy = i < 8 ? orden[i] === mesHoy : [4, 5, 6, 7].indexOf(mesHoy) >= 0;
      return '<div class="mes' + (esHoy ? ' mes--hoy' : '') + '"><b>' + (v * 10).toFixed(0) + '</b><i style="height:' + Math.max(6, r0(v / max * 110)) + 'px;opacity:' + (0.45 + 0.55 * v / max) + '"></i><small>' + et[i] + '</small></div>';
    }).join('') + '</div><p style="margin:10px 0 0;font-size:14px;line-height:1.45">El mejor mes es <b>' + mejor.toLowerCase() + '</b>. Un día “de +12 kn” es uno en que el viento máximo pasó los 12 nudos.</p>';
  }).catch(function(){ var b = document.getElementById('meses'); if (b) b.innerHTML = '<p class="tit">Mes por mes</p><p class="nota" style="margin:0">No se pudo leer el historial ahora.</p>'; });
}

// ─────────────────────────────── PREGUNTÁ ───────────────────────────────
var charla = [];
function vistaPregunta(){
  fondo('pregunta');
  var chips = ['¿Salgo el sábado?', '¿Qué ala llevo hoy?', '¿Cómo viene el mes?', '¿Hay tormenta?', '¿Cuándo sube la marea?', '¿Cuál es el mejor mes?'];
  pintar('<div class="spot-cab" style="height:150px"><div class="hero__foto" style="background-image:url(' + foto('wf-38774856') + ')"></div><div class="hero__velo"></div>' +
    '<div class="spot-cab__txt"><div><h1>Preguntale<br>al Bramador</h1><p>Responde con los datos del río de hoy y de 20 años</p></div></div></div>' +
    '<div class="chips" style="flex-wrap:wrap;padding:12px 16px 0">' + chips.map(function(c){ return '<button class="chip" type="button" data-preg="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
    '<div class="chat" id="chat" style="padding-top:12px"></div>' +
    '<form class="preg" id="formPreg"><label class="sr" for="q">Tu pregunta</label><input id="q" type="text" placeholder="Escribí tu pregunta…" autocomplete="off">' +
    '<button type="submit" aria-label="Preguntar"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>');
  pintarCharla();
}
function pintarCharla(){
  var box = document.getElementById('chat'); if (!box) return;
  box.innerHTML = charla.map(function(m){
    return '<div class="burbuja ' + (m.yo ? 'burbuja--yo' : 'vidrio') + '">' + (m.yo ? esc(m.t) : m.t) + '</div>';
  }).join('');
  var u = box.lastElementChild; if (u) u.scrollIntoView({behavior: 'smooth', block: 'end'});
}
function diaPedido(txt){
  var t = txt.toLowerCase();
  if (/pasado ma[ñn]ana/.test(t)) return sumarDias(hoyISO(), 2);
  if (/ma[ñn]ana/.test(t)) return sumarDias(hoyISO(), 1);
  var nombres = ['domingo','lunes','martes','mi[eé]rcoles','jueves','viernes','s[aá]bado'];
  for (var i = 0; i < 7; i++) if (new RegExp(nombres[i]).test(t)) {
    for (var k = 0; k < 8; k++) { var iso = sumarDias(hoyISO(), k); if (diaSemana(iso) === i) return iso; }
  }
  if (/finde|fin de semana/.test(t)) { for (var j = 0; j < 8; j++) { var s = sumarDias(hoyISO(), j); if (diaSemana(s) === 6) return s; } }
  return hoyISO();
}
function barritas(serie){
  var mx = Math.max(20, Math.max.apply(null, serie.map(function(x){ return x.kn; })));
  return '<div class="barras" style="height:90px;margin-top:8px">' + serie.map(function(x){
    return '<div class="barra"><b>' + r0(x.kn) + '</b><i style="height:' + Math.max(4, r0(x.kn / mx * 60)) + 'px;background:' + kcolor(x.kn) + '"></i><small>' + x.et + '</small></div>';
  }).join('') + '</div>';
}
function responder(txt){
  charla.push({yo: true, t: txt}); charla.push({yo: false, t: '…'}); pintarCharla();
  var t = txt.toLowerCase(), p = perfil(), spot = spotPorId(p.spot);
  SPOTS.forEach(function(s){ if (t.indexOf(s.n.toLowerCase()) >= 0) spot = s; });
  var fin = function(html){ charla[charla.length - 1] = {yo: false, t: html}; pintarCharla(); };
  var datos = Promise.all([pronostico(), mareas().catch(function(){ return []; }), climatologia().catch(function(){ return null; })]);
  datos.then(function(r){
    var todo = r[0], d = todo[spot.id], mar = r[1], clima = r[2];
    if (/marea|pleamar|bajamar|bajante|creciente/.test(t)) {
      var prox = mar.filter(function(x){ return x.t > Date.now(); }).slice(0, 3);
      return fin(prox.length ? '<b>Mareas en San Isidro:</b><br>' + prox.map(function(x){ return (x.alta ? '▲ Pleamar ' : '▼ Bajamar ') + esc(nombreDia(hoyISO(x.t))) + ' a las ' + hhmm(x.t) + ' (' + x.m.toFixed(2) + ' m)'; }).join('<br>') +
        '<br><br>Con bajante fuerte el fondo queda cerca: ojo con el foil.' : 'Ahora no tengo el pronóstico de mareas. Probá en un rato.');
    }
    if (/mejor mes|temporada|cu[aá]ndo conviene/.test(t) && clima) {
      var m = clima.porMes.map(function(x, i){ return {i: i, v: x.n ? x.buenos / x.n : 0}; }).sort(function(a, b){ return b.v - a.v; });
      return fin('<b>El mejor mes en San Isidro es ' + MESES[m[0].i] + '</b>: ' + r0(m[0].v * 100) + '% de los días pasan los 12 kn. Le siguen ' + MESES[m[1].i] + ' y ' + MESES[m[2].i] + '.' +
        barritas([8, 9, 10, 11, 0, 1, 2, 3].map(function(i){ return {kn: clima.porMes[i].n ? clima.porMes[i].buenos / clima.porMes[i].n * 25 : 0, et: MESES[i].slice(0, 3)}; })).replace(/<b>\d+<\/b>/g, ''));
    }
    if (/mes|semana|pr[oó]ximos d[ií]as|cu[aá]ndo hay/.test(t)) {
      var dias = resumenDias(spot, d).slice(0, 14);
      var buenos = dias.filter(function(x){ return x.horasOk >= 2; });
      return fin('<b>Próximas 2 semanas en ' + esc(spot.n) + ':</b> ' + (buenos.length ? buenos.length + ' días para salir. Los mejores: ' +
        buenos.slice().sort(function(a, b){ return b.max - a.max; }).slice(0, 3).map(function(x){ return esc(nombreDia(x.iso)) + ' (' + r0(x.max) + ' kn)'; }).join(', ') + '.' : 'pocos días con viento que sirva.') +
        barritas(dias.map(function(x){ return {kn: x.max, et: DIAS3[diaSemana(x.iso)].slice(0, 2)}; })) + '<a href="#/spot/' + spot.id + '">Ver el mes completo →</a>');
    }
    var iso = diaPedido(t), k = d.daily.time.indexOf(iso);
    var horas = [];
    for (var i = 0; i < d.hourly.time.length; i++) {
      if (d.hourly.time[i].slice(0, 10) !== iso) continue;
      var hr = +d.hourly.time[i].slice(11, 13); if (hr < 9 || hr > 20) continue;
      horas.push({kn: d.hourly.wind_speed_10m[i], deg: d.hourly.wind_direction_10m[i], code: d.hourly.weather_code[i], et: hr, ms: msDe(d.hourly.time[i])});
    }
    if (/tormenta|rayo|lluvia|llueve/.test(t)) {
      var ray = horas.filter(function(x){ return tormenta(x.code); });
      var llu = k >= 0 ? d.daily.precipitation_sum[k] : 0;
      return fin(ray.length ? '<b>⚡ Sí: tormenta eléctrica ' + esc(nombreDia(iso)) + '</b> entre las ' + ray[0].et + ' y las ' + (ray[ray.length - 1].et + 1) + ' h. No salgas al agua.'
        : '<b>' + (llu > 1 ? 'Lluvia sí (' + llu.toFixed(0) + ' mm), rayos no' : 'Sin tormentas') + '</b> ' + esc(nombreDia(iso)) + ' en ' + esc(spot.n) + '.');
    }
    if (/ala|vela|tama[ñn]o|metros/.test(t)) {
      var pico = picoDia(spot, d, iso);
      if (!pico) return fin('No tengo el pronóstico de ese día todavía.');
      return fin('<b>Ala de ' + ala(pico.kn, p.peso) + ' m</b> para ' + esc(nombreDia(iso)) + ' a las ' + hhmm(pico.ms) + ' (' + r0(pico.kn) + ' kn), con tus ' + p.peso + ' kg.' +
        '<br><br>Si está rachado, un tamaño menos. <a href="#/perfil">Cambiar mi peso →</a>');
    }
    if (k < 0) return fin('Ese día está a más de 16 días: mirá la tendencia en <a href="#/spot/' + spot.id + '">el mes</a>.');
    var ok = horas.filter(function(x){ return evaluar(spot, x.kn, x.deg, x.code).ok; });
    var pk = picoDia(spot, d, iso);
    fin((ok.length ? '<b>Sí, salí ' + esc(nombreDia(iso)) + '</b> en ' + esc(spot.n) + ': de ' + ok[0].et + ' a ' + (ok[ok.length - 1].et + 1) + ' h. Pico a las ' + hhmm(pk.ms) + ' con ' + r0(pk.kn) + ' kn del ' + rumbo(pk.deg) + '. Ala de ' + ala(pk.kn, p.peso) + ' m.'
      : '<b>' + esc(nombreDia(iso)).replace(/^./, function(c){ return c.toUpperCase(); }) + ' no da</b> en ' + esc(spot.n) + (pk ? ': máximo ' + r0(pk.kn) + ' kn del ' + rumbo(pk.deg) + ' (' + esc(pk.ev.m) + ').' : '.')) +
      barritas(horas.map(function(x){ return {kn: x.kn, et: x.et}; })) + '<a href="#/dia/' + spot.id + '/' + iso + '">Ver hora por hora →</a>');
  }).catch(function(){ fin('No pude leer el pronóstico ahora. Revisá la conexión.'); });
}

// ─────────────────────────────── EQUIPATE ───────────────────────────────
function vistaEquipate(){
  fondo('equipate');
  var notas = [
    ['/blog/como-leer-el-viento', 'wf-14740926', 'VIENTO', 'Cómo leer el viento'],
    ['/blog/equipo-wingfoil-usado-que-revisar', 'wf-15151064', 'EQUIPO', 'Equipo usado: qué revisar'],
    ['/blog/errores-comunes-principiantes-wingfoil', 'wf-18388624', 'EMPEZAR', 'Errores de principiante'],
    ['/blog/como-elegir-tu-primer-foil', 'wf-17901682', 'EQUIPO', 'Cómo elegir tu primer foil']
  ];
  pintar('<div class="cab"><div><h1>Equipate y aprendé</h1><p>Se abre en escueladewingfoil.com.ar</p></div></div>' +
    '<div class="comp vidrio"><div class="comp__foto" style="background-image:url(' + foto('wf-15151231') + ')"><div><small>COMPARADOR DE PRECIOS</small><b>¿Te querés comprar un ala?</b></div></div>' +
    '<div style="padding:4px 14px 12px" id="precios"><p class="nota" style="margin:8px 0">Buscando los precios de hoy…</p></div></div>' +
    '<div class="subt"><h2>Notas</h2><a href="/articulos">Ver todas →</a></div><div class="notas">' + notas.map(function(n){
      return '<a href="' + n[0] + '" style="background-image:url(' + foto(n[1]) + ')"><div><small>' + n[2] + '</small><b>' + esc(n[3]) + '</b></div></a>';
    }).join('') + '</div>' +
    '<div style="display:flex;gap:8px;padding:12px 16px 0"><a class="vidrio" href="/instructores" style="flex:1;padding:12px;border-radius:14px;text-decoration:none;color:inherit"><b>Clases →</b><div style="font-size:11px;color:#8FA9BF">instructores por WhatsApp</div></a>' +
    '<a class="vidrio" href="/spots" style="flex:1;padding:12px;border-radius:14px;text-decoration:none;color:inherit"><b>Spots del país →</b><div style="font-size:11px;color:#8FA9BF">más de 20 guías</div></a></div>');
  traer('/mp-data.json', 'mp', 6 * 3600e3).then(function(mp){
    var tipos = [['Vela', 'Ala'], ['Tabla', 'Tabla'], ['Foil', 'Foil']];
    var html = tipos.map(function(t){
      var av = (mp.avisos || []).filter(function(a){ return a.tipo === t[0] && a.moneda === 'USD' && isFinite(a.precio); });
      if (!av.length) return '';
      var min = Math.min.apply(null, av.map(function(a){ return a.precio; }));
      return '<div class="comp__fila"><div><b>' + t[1] + '</b><small>' + av.length + ' avisos en Marketplace</small></div><div style="text-align:right"><small style="font-size:10px;color:#8FA9BF;font-weight:800">DESDE</small><strong>US$ ' + r0(min) + '</strong></div></div>';
    }).join('');
    var box = document.getElementById('precios'); if (!box) return;
    box.innerHTML = (html || '') + '<a class="btn btn--chico" href="/equipos#comparador-precios" style="width:100%;margin-top:6px" data-evento="bramador_comparador">Comparar todos los precios →</a>';
  }).catch(function(){
    var box = document.getElementById('precios');
    if (box) box.innerHTML = '<a class="btn btn--chico" href="/equipos#comparador-precios" style="width:100%;margin-top:10px">Ver el comparador de precios →</a>';
  });
}

// ─────────────────────────────── OPINIÓN ───────────────────────────────
var opinion = {voto: null, enviado: false};
function vistaOpinion(){
  fondo('opinion');
  if (opinion.enviado) {
    pintar('<div class="cab"><div><h1>¡Gracias!</h1><p>Lo leemos todo</p></div></div><div class="tarj vidrio vacio" style="font-size:16px">Tu opinión ya nos llegó. Con lo que nos cuentan vamos armando lo próximo de Bramador. 🤙</div>' +
      '<div style="padding:12px 16px 0"><a class="btn" href="#/">Volver al viento</a></div>');
    return;
  }
  pintar('<div class="cab"><div><h1>¿Te gusta Bramador?</h1><p>Tu opinión arma lo que viene</p></div></div>' +
    '<div class="tarj vidrio"><div class="votos">' + [['encanta', '😍', 'Me encanta'], ['bien', '🙂', 'Está bien'], ['no', '😕', 'No me sirve']].map(function(v){
      return '<button class="voto" type="button" data-voto="' + v[0] + '" aria-pressed="' + (opinion.voto === v[0]) + '"><span aria-hidden="true">' + v[1] + '</span>' + v[2] + '</button>';
    }).join('') + '</div>' +
    '<div class="campo" style="margin-top:14px"><label for="coment">¿Qué le agregarías o cambiarías?</label><textarea id="coment" maxlength="1500" placeholder="Contanos lo que quieras"></textarea></div>' +
    '<button class="btn" type="button" data-accion="enviar-opinion">Enviar</button>' +
    '<button class="btn btn--vidrio" type="button" data-accion="todo-ok" style="margin-top:8px">Todo OK, así está bien 👌</button>' +
    '<p id="opErr" class="nota" style="margin:10px 0 0" hidden></p></div>');
}
function enviarOpinion(todoOk){
  var com = document.getElementById('coment');
  var datos = {'form-name': 'opinion-bramador', voto: todoOk ? 'todo-ok' : (opinion.voto || ''), comentario: com ? com.value.trim() : '', casilla: '', pantalla: 'app'};
  if (!todoOk && !datos.voto && !datos.comentario) {
    var e = document.getElementById('opErr'); e.hidden = false; e.textContent = 'Elegí una carita o escribí algo.'; return;
  }
  var cuerpo = Object.keys(datos).map(function(k){ return encodeURIComponent(k) + '=' + encodeURIComponent(datos[k]); }).join('&');
  fetch('/', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: cuerpo}).then(function(r){
    if (!r.ok) throw new Error();
    opinion.enviado = true; evento('bramador_opinion', {voto: datos.voto}); vistaOpinion();
  }).catch(function(){
    var e = document.getElementById('opErr'); e.hidden = false; e.textContent = 'No se pudo enviar. Revisá la conexión y probá de nuevo.';
  });
}

// ─────────────────────────────── INSTALAR ───────────────────────────────
var pedidoInstalar = null;
window.addEventListener('beforeinstallprompt', function(e){ e.preventDefault(); pedidoInstalar = e; if (location.hash.indexOf('instalar') >= 0) vistaInstalar(); });
window.addEventListener('appinstalled', function(){ evento('bramador_instalada'); });
function esIOS(){ return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function instalada(){ return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
var osElegido = null;
function vistaInstalar(){
  fondo('instalar');
  var os = osElegido || (esIOS() ? 'ios' : 'android');
  var droid = '<svg viewBox="0 0 24 24"><path d="M17.6 9.5l1.6-2.8a.4.4 0 0 0-.7-.4l-1.7 2.8A9.8 9.8 0 0 0 12 8c-1.7 0-3.3.4-4.8 1.1L5.5 6.3a.4.4 0 0 0-.7.4l1.6 2.8A9 9 0 0 0 2 16.5h20a9 9 0 0 0-4.4-7zM7.5 14a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm9 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"/></svg>';
  var apple = '<svg viewBox="0 0 24 24"><path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.2-2.8.8-3.5.8-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2-1.1 2.8-2.3.9-1.3 1.2-2.5 1.2-2.6 0 0-2.4-.9-2.4-3.7zM14.1 5.8c.6-.8 1.1-1.8 1-2.8-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.7-1 2.7 1 .1 2-.5 2.7-1.3z"/></svg>';
  var pasos = os === 'ios' ? [
    ['Abrí esta página en Safari', 'escueladewingfoil.com.ar/bramador'],
    ['Tocá Compartir', 'el cuadradito con la flecha para arriba, abajo en la pantalla'],
    ['“Agregar a pantalla de inicio”', 'listo: el pájaro queda con tus apps']
  ] : [
    ['Abrí esta página en Chrome', 'escueladewingfoil.com.ar/bramador'],
    ['Tocá “Instalá Bramador”', 'el botón naranja de acá abajo'],
    ['Confirmá “Instalar”', 'listo: el pájaro queda con tus apps']
  ];
  pintar('<div class="spot-cab" style="height:240px"><div class="hero__foto" style="background-image:url(' + foto('wf-38774856') + ')"></div><div class="hero__velo"></div>' +
    '<div class="spot-cab__txt"><div><p style="font-size:11px;letter-spacing:.14em;font-weight:800;margin:0 0 6px">BRAMADOR BY ESCUELA DE WINGFOIL</p>' +
    '<h1>El Río de la Plata,<br>en tu bolsillo.</h1><p style="color:#FF5A2C">Gratis. Para toda la comunidad.</p></div></div></div>' +
    (instalada() ? '<div class="aviso aviso--ok">✓ Ya tenés Bramador instalada en este teléfono.</div>' : '') +
    '<div class="os"><div class="vidrio">' + droid + '<div><b>Android</b><small>✓ funciona</small></div></div><div class="vidrio">' + apple + '<div><b>iPhone</b><small>✓ funciona</small></div></div></div>' +
    '<p class="nota" style="text-align:center">Sin Play Store ni App Store: se instala desde la web en 3 pasos.</p>' +
    '<div class="tarj vidrio"><div class="seg"><button type="button" data-os="ios" aria-pressed="' + (os === 'ios') + '">iPhone</button><button type="button" data-os="android" aria-pressed="' + (os === 'android') + '">Android</button></div>' +
    '<ol class="pasos">' + pasos.map(function(x, i){ return '<li><span class="n">' + (i + 1) + '</span><div><b>' + x[0] + '</b><span>' + x[1] + '</span></div></li>'; }).join('') + '</ol>' +
    '<p style="margin:12px 0 0;font-size:12px;font-weight:700;color:#FFC531">' + (os === 'ios' ? 'En iPhone tiene que ser con Safari. Los avisos funcionan una vez instalada.' : 'En Android es un toque.') + '</p></div>' +
    (os === 'android' && !instalada() ? '<div style="padding:12px 16px 0"><button class="btn" type="button" data-accion="instalar"><svg viewBox="0 0 24 24"><path d="M12 3v12M6 10l6 6 6-6M4 20h16"/></svg>Instalá Bramador</button>' +
      (pedidoInstalar ? '' : '<p class="nota" style="margin:8px 0 0;text-align:center">Si el botón no abre nada: menú ⋮ de Chrome → “Instalar app”.</p>') + '</div>' : ''));
}

// ─────────────────────────────── PERFIL ───────────────────────────────
// El mail llega a la Escuela por Netlify Forms (formulario "mails-bramador").
function enviarMail(p){
  var datos = {'form-name': 'mails-bramador', mail: p.mail, nombre: p.nombre, spot: spotPorId(p.spot).n, nivel: p.nivel,
               novedades: p.novedades ? 'si' : 'no', casilla: ''};
  var cuerpo = Object.keys(datos).map(function(k){ return encodeURIComponent(k) + '=' + encodeURIComponent(datos[k]); }).join('&');
  fetch('/', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: cuerpo})
    .then(function(r){ if (r.ok) evento('bramador_mail'); }).catch(function(){});
}
function vistaPerfil(){
  fondo('perfil');
  var p = perfil();
  pintar('<div class="cab"><div><h1>Tu perfil</h1><p>Tu mail, tu peso y tu spot</p></div></div>' +
    '<form class="tarj vidrio" id="formPerfil">' +
    '<div class="campo"><label for="pNom">Nombre</label><input id="pNom" name="nombre" type="text" value="' + esc(p.nombre) + '" placeholder="Cómo te llamás" autocomplete="given-name"></div>' +
    '<div class="campo"><label for="pMail">Tu mail</label><input id="pMail" name="mail" type="email" inputmode="email" value="' + esc(p.mail) + '" placeholder="nombre@mail.com" autocomplete="email"></div>' +
    '<label class="tilde"><input id="pNov" type="checkbox"' + (p.novedades ? ' checked' : '') + '> Quiero enterarme de las novedades de Bramador</label>' +
    '<div class="campo"><label for="pPeso">Tu peso: <b id="pPesoV" style="color:#FF5A2C">' + p.peso + ' kg</b></label><input id="pPeso" name="peso" type="range" min="40" max="120" step="1" value="' + p.peso + '"></div>' +
    '<div class="campo"><span class="lbl">Tu nivel</span><div class="seg">' + Object.keys(NIVELES).map(function(k){
      return '<button type="button" data-nivel="' + k + '" aria-pressed="' + (k === p.nivel) + '">' + NIVELES[k].n + '</button>';
    }).join('') + '</div></div>' +
    '<div id="alasBox">' + alasHtml() + '</div>' +
    '<div class="campo"><span class="lbl">Tu spot</span><div class="chips" style="padding:0;flex-wrap:wrap">' + SPOTS.map(function(s){
      return '<button class="chip" type="button" data-pspot="' + s.id + '" aria-pressed="' + (s.id === p.spot) + '">' + esc(s.n) + '</button>';
    }).join('') + '</div></div>' +
    '<button class="btn" type="submit">Guardar</button><p class="nota" id="pOk" style="margin:10px 0 0;text-align:center" hidden>✓ Guardado</p></form>' +
    '<p class="nota">Tu mail queda en la Escuela de Wingfoil, solo para contarte novedades de Bramador. Nunca lo compartimos.</p>' +
    '<p class="nota">Con tu peso calculamos el ala; con tu nivel, cuánto viento es “salí” para vos (principiante: 12 a 20 kn).</p>');
}

// ─────────────────────────────── COMUNIDAD Y SPONSORS ───────────────────────────────
// Datos en Supabase (tablas bram_ del proyecto compartido con Sliabh). Sin cuentas: cada teléfono
// tiene un id y un token propios. Si Supabase no contesta, la app sigue igual sin esto.
var SB = 'https://pfwazngwcvirdeyamvsd.supabase.co', SB_KEY = 'sb_publishable_5wLxVtnFy4IMOAMK_rzZ-A_cZ1TSOeV';
function rpc(fn, args){
  return fetch(SB + '/rest/v1/rpc/' + fn, {method: 'POST', headers: {apikey: SB_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(args || {})})
    .then(function(r){ if (!r.ok) throw new Error(fn); return r.status === 204 ? null : r.json(); });
}
function azar(n){
  var a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.prototype.map.call(a, function(b){ return ('0' + b.toString(16)).slice(-2); }).join('');
}
function rider(){
  var r = leer('rider', null);
  if (!r) {
    var h = azar(16);
    r = {id: crypto.randomUUID ? crypto.randomUUID() : h.slice(0,8) + '-' + h.slice(8,12) + '-4' + h.slice(13,16) + '-a' + h.slice(17,20) + '-' + h.slice(20,32), token: azar(24), ok: false};
    guardar('rider', r);
  }
  return r;
}
function registrarRider(d){
  var r = rider(), p = perfil();
  d = d || {};
  return rpc('bram_registrar', {p_id: r.id, p_token: r.token, p_nombre: d.nombre || p.nombre || '', p_apellido: d.apellido || '', p_mail: d.mail || p.mail || ''})
    .then(function(ok){ if (ok) { r.ok = true; guardar('rider', r); } return ok; });
}
function asegurarRider(){ return rider().ok ? Promise.resolve(true) : registrarRider(); }

// Mis alas: se guardan en el teléfono y en Supabase (para las tendencias del spot).
var MARCAS_ALA = ['Airush','AK Durable Supply','Armstrong','Axis','Aztron','Cabrinha','Code Foils','Core','Crazyfly','Duotone','Eleveight','Ensis','F-One','Fanatic','Flysurfer','Gaastra','Go Foil','Gong','Indiana','Kalama','Lift','Liquid Force','Loftsails','Manera','Moses','Mystic','Naish','NeilPryde','Nobile','North','Ocean Rodeo','Ozone','PLKB','Point-7','Reedin','RRD','Sabfoil','Sector','Severne','Slingshot','Spleene','Sroka','Starboard','Takoon','Unifoil','Otra'];
function misAlas(){ return leer('alas', []); }
function guardarAlas(lista){
  guardar('alas', lista);
  asegurarRider().then(function(){ var r = rider(); return rpc('bram_guardar_alas', {p_id: r.id, p_token: r.token, p_alas: lista}); }).catch(function(){});
}
function alasHtml(){
  var l = misAlas(), medidas = [];
  for (var m = 2; m <= 8; m += 0.5) medidas.push(m);
  return '<div class="campo"><span class="lbl">Mis alas</span>' +
    (l.length ? '<div class="chips" style="padding:0;flex-wrap:wrap">' + l.map(function(a, i){
      return '<button class="chip" type="button" data-ala-del="' + i + '" aria-label="Sacar ' + esc(a.marca + ' ' + a.m) + ' m">' + esc(a.marca) + ' ' + String(a.m).replace('.', ',') + ' m ✕</button>';
    }).join('') + '</div>' : '<p class="nota" style="margin:0;padding:0">Guardalas una vez y en el spot marcás cuál usás con un toque.</p>') +
    '<div class="ala-nueva"><select id="alaMarca" aria-label="Marca">' + MARCAS_ALA.map(function(x){ return '<option>' + x + '</option>'; }).join('') + '</select>' +
    '<select id="alaM" aria-label="Medida">' + medidas.map(function(x){ return '<option value="' + x + '"' + (x === 5 ? ' selected' : '') + '>' + String(x).replace('.', ',') + ' m</option>'; }).join('') + '</select>' +
    '<button class="chip" type="button" data-ala-add>+ Agregar</button></div></div>';
}

// Reportes del spot ("el Waze del río"): toques de quien está ahí, últimas 2 horas.
var ETIQ = {subiendo: ['📈', 'Subió el viento'], bien: ['✅', 'Todo bien'], rachado: ['💨', 'Rachado'], pocaagua: ['🏝️', 'Poca agua'], gente: ['👥', 'Mucha gente'], bajando: ['📉', 'Bajando el viento']};
var repSpot = null, repKn = null, repEstadoAct = null;
function hace(seg){
  var m = Math.max(0, Math.round(seg / 60));
  return m < 1 ? 'recién' : m < 60 ? 'hace ' + m + ' min' : 'hace ' + Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0');
}
function reportesHtml(spot){
  return '<div class="tarj vidrio rep" id="repBox"><div class="rep__cab"><p class="tit" style="margin:0">En el spot ahora</p><span class="rep__vivo"><i class="vivo-dot"></i>en vivo</span></div>' +
    '<div class="rep__estado" id="repEstado"><span class="rep__gris">Leyendo reportes…</span></div>' +
    '<div class="rep__btns">' + Object.keys(ETIQ).map(function(k){
      return '<button type="button" data-rep="' + k + '"' + (k === 'subiendo' ? ' class="rep__sube"' : '') + '><span aria-hidden="true">' + ETIQ[k][0] + '</span>' + ETIQ[k][1] + '</button>';
    }).join('') + '<button type="button" data-rep="ala"><span aria-hidden="true">🪁</span>Mi ala</button></div>' +
    '<div id="repExtra"></div>' +
    '<p class="rep__nota">Cuenta solo si estás en ' + esc(spot.n) + ' o cerca (hasta 3 km). Vence a las 2 horas.</p></div>';
}
function pintarEstado(e){
  repEstadoAct = e;
  var box = document.getElementById('repEstado'); if (!box) return;
  if (!e) { box.innerHTML = '<span class="rep__gris">No pudimos leer los reportes ahora.</span>'; return; }
  var h = '';
  if (e.tag && ETIQ[e.tag]) {
    h += '<div class="rep__linea"><b>' + ETIQ[e.tag][0] + ' ' + ETIQ[e.tag][1] + '</b> · ' + e.riders + (e.riders === 1 ? ' rider' : ' riders') + ' · ' + hace(e.hace) + '</div>' +
      '<div class="rep__sigue"><span>¿Sigue así?</span><button type="button" data-rep="' + e.tag + '">Sigue así</button><button type="button" data-rep="no_' + e.tag + '">Ya no</button></div>';
  } else {
    h += '<div class="rep__linea rep__gris">Sin reportes en las últimas 2 horas. ¿Estás ahí? Contá cómo está.</div>';
  }
  if (e.alas_n > 0 && e.alas_rango != null) {
    h += '<div class="rep__alas">🪁 ' + (e.alas_n > 1 ? 'La mayoría con ' : 'Hoy con ') + e.alas_rango + '–' + (e.alas_rango + 1) + ' m' +
      (e.alas_marcas && e.alas_marcas.length ? ' · ' + e.alas_marcas.map(esc).join(', ') : '') + '</div>';
  }
  box.innerHTML = h;
}
function cargarEstado(spotId){
  rpc('bram_estado', {p_spot: spotId}).then(function(e){ if (repSpot === spotId) pintarEstado(e); }).catch(function(){ if (repSpot === spotId) pintarEstado(null); });
}
// Lo que contesta un botón aparece abajo de los botones. En el celular eso puede quedar fuera
// de la pantalla (o tapado por la barra de abajo) y parece que el botón no hizo nada: lo traemos a la vista.
function verExtra(){
  var x = document.getElementById('repExtra'); if (!x || !x.firstChild) return;
  var r = x.getBoundingClientRect(), alto = window.innerHeight - 90;
  if (r.bottom > alto || r.top < 0) { try { x.scrollIntoView({block: 'center', behavior: 'smooth'}); } catch(e){ x.scrollIntoView(); } }
}
function avisoRep(txt, tipo){
  var x = document.getElementById('repExtra'); if (!x) return;
  x.innerHTML = '<p class="rep__msj' + (tipo ? ' rep__msj--' + tipo : '') + '">' + txt + '</p>';
  verExtra();
}
function distanciaM(a, b, c, d){
  var R = 6371000, r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
  return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
}
function pedirPos(opc){
  return new Promise(function(ok, mal){
    navigator.geolocation.getCurrentPosition(function(p){ ok(p.coords); }, function(err){ mal(err && err.code === 1 ? 'negado' : 'error'); }, opc);
  });
}
function ubicacion(){
  if (!navigator.geolocation) return Promise.reject('sin');
  // Primero una ubicación rápida (la que el teléfono ya tiene, aunque sea de hace unos minutos):
  // para saber si estás en la costa alcanza y responde al instante. Si no hay, el GPS.
  return pedirPos({enableHighAccuracy: false, timeout: 6000, maximumAge: 10 * 60e3}).catch(function(e){
    if (e === 'negado') throw e;
    return pedirPos({enableHighAccuracy: true, timeout: 15000, maximumAge: 60e3});
  });
}
// Si la ubicación rápida no alcanza para decir que estás en el spot, una segunda con GPS.
function ubicacionPrecisa(){ return pedirPos({enableHighAccuracy: true, timeout: 15000, maximumAge: 0}); }
// Radio del spot: 2,7 km desde el punto del spot, más el margen de error que informa el teléfono
// (hasta 300 m). Antes eran 2 km y en el Náutico o Puerto Tablas a veces quedabas afuera: los
// puntos de cada spot no son exactos. El servidor acepta hasta 3 km (2,7 + 0,3), así nunca
// rechaza algo que la app aceptó.
var RADIO_SPOT = 2700, MARGEN_GPS = 300;
function cercaDe(c, spot){
  var d = distanciaM(c.latitude, c.longitude, spot.lat, spot.lng);
  return {d: d, ok: d - Math.min(c.accuracy || 0, MARGEN_GPS) <= RADIO_SPOT};
}
function spotMasCerca(c){
  var mejor = null;
  SPOTS.forEach(function(sp){ var x = cercaDe(c, sp); if (x.ok && (!mejor || x.d < mejor.d)) mejor = {spot: sp, d: x.d}; });
  return mejor;
}
function km(m){ return m < 1000 ? Math.round(m / 100) * 100 + ' m' : String(Math.round(m / 100) / 10).replace('.', ',') + ' km'; }
// Fuera del spot: decimos a qué distancia te ubicó y, si estás en otro spot, ofrecemos reportar ahí.
function lejosDe(spot, c, tag, ala){
  var x = document.getElementById('repExtra'); if (!x) return;
  var dato = ala ? ' data-rep-ala-geo="' + misAlas().indexOf(ala) + '"' : '';
  var otro = spotMasCerca(c), d = cercaDe(c, spot).d;
  if (otro && otro.spot.id !== spot.id) {
    x.innerHTML = '<div class="rep__geo"><p>📍 Te ubicamos en <b>' + esc(otro.spot.n) + '</b>, no en ' + esc(spot.n) + '.</p>' +
      '<button class="btn btn--chico" type="button" data-rep-geo="' + tag + '" data-rep-spot="' + otro.spot.id + '"' + dato + '>Reportar en ' + esc(otro.spot.n) + '</button></div>';
    verExtra(); return;
  }
  x.innerHTML = '<div class="rep__geo"><p>📍 Tu teléfono te ubica a <b>' + km(d) + '</b> de ' + esc(spot.n) + '. Para reportar tenés que estar en el spot.' +
    (c.accuracy > 500 ? ' La ubicación vino imprecisa: si estás ahí, prendé el GPS (ubicación precisa) y probá de nuevo.' : '') + '</p>' +
    '<button class="btn btn--chico" type="button" data-rep-geo="' + tag + '"' + dato + '>📍 Ubicarme de nuevo</button></div>';
  verExtra();
}
function esIphone(){ return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
// Cuando no hay ubicación: botón para pedirla de nuevo y, si está bloqueada, cómo activarla.
function sinUbicacion(tag, err, ala){
  var x = document.getElementById('repExtra'); if (!x) return;
  var dato = ala ? ' data-rep-ala-geo="' + misAlas().indexOf(ala) + '"' : '';
  var boton = '<button class="btn btn--chico" type="button" data-rep-geo="' + tag + '"' + dato + '>📍 Ubicarme y reportar</button>';
  var ayuda = function(bloq){
    if (!bloq) return '<p>📍 No pudimos saber dónde estás. Tocá el botón y, si el teléfono pregunta, elegí <b>Permitir</b>.</p>';
    return '<p>📍 La ubicación está bloqueada para Bramador. Activala y volvé a tocar el botón:</p>' +
      (esIphone()
        ? '<p class="rep__pasos">Ajustes del iPhone → Privacidad → Localización (que esté prendida) → Safari → <b>Al usar la app</b>.</p>'
        : '<p class="rep__pasos">Tocá el candado o los 3 puntos arriba del navegador → Permisos (o Configuración del sitio) → Ubicación → <b>Permitir</b>. Revisá también que la ubicación del teléfono esté prendida.</p>');
  };
  var pintar = function(bloq){ x.innerHTML = '<div class="rep__geo">' + ayuda(bloq) + boton + '</div>'; verExtra(); };
  pintar(err === 'negado');
}
function reportar(tag, ala, spotId){
  var spot = spotPorId(spotId || repSpot); if (!spot) return;
  var botones = document.querySelectorAll('#repBox button'); botones.forEach(function(b){ b.disabled = true; });
  var tocado = document.querySelector('#repBox [data-rep="' + tag + '"]'); if (tocado) tocado.classList.add('rep--esperando');
  avisoRep('Chequeando que estés en el spot…');
  var fin = function(){ document.querySelectorAll('#repBox button').forEach(function(b){ b.disabled = false; b.classList.remove('rep--esperando'); }); };
  ubicacion().then(function(c){
    if (cercaDe(c, spot).ok) return c;
    // La rápida dio lejos: puede ser vieja o de antena. Probamos con el GPS antes de decir que no.
    avisoRep('Afinando tu ubicación…');
    return ubicacionPrecisa().then(function(c2){ return c2; }, function(){ return c; });
  }).then(function(c){
    if (!cercaDe(c, spot).ok) {
      evento('bramador_reporte_lejos', {spot: spot.id, metros: Math.round(cercaDe(c, spot).d), precision: Math.round(c.accuracy || 0)});
      fin(); lejosDe(spot, c, tag, ala); return;
    }
    guardar('geo_ok', true);
    return asegurarRider().then(function(){
      var r = rider();
      return rpc('bram_reportar', {p_id: r.id, p_token: r.token, p_spot: spot.id, p_tag: tag, p_lat: c.latitude, p_lng: c.longitude,
        p_marca: ala ? ala.marca : null, p_m: ala ? ala.m : null, p_kn: repKn});
    }).then(function(res){
      fin();
      if (res && res.ok) {
        evento('bramador_reporte', {spot: spot.id, tag: tag});
        if (tag === 'subiendo' || tag === 'no_subiendo') revisarCambios();
        avisoRep(tag === 'ala' ? '✓ Anotado: ' + esc(ala.marca) + ' ' + String(ala.m).replace('.', ',') + ' m. ¡Buena sesión!' : '✓ Gracias, ya cuenta.', 'ok');
        if (spot.id === repSpot) pintarEstado(res.estado);
        else avisoRep('✓ Gracias, ya cuenta en ' + esc(spot.n) + '. <a href="#/spot/' + spot.id + '">Ver ' + esc(spot.n) + '</a>', 'ok');
      } else if (res && res.motivo === 'lejos') lejosDe(spot, c, tag, ala);
      else if (res && res.motivo === 'muchos') avisoRep('Ya reportaste mucho hoy. ¡Gracias!', 'mal');
      else avisoRep('No se pudo guardar. Probá de nuevo.', 'mal');
    });
  }).catch(function(err){
    fin();
    evento('bramador_reporte_sin_ubicacion', {spot: spot.id, motivo: String(err && err.message || err)});
    if (err === 'sin') avisoRep('Este navegador no da la ubicación. Probá desde Chrome o Safari.', 'mal');
    else sinUbicacion(tag, err, ala);
  });
}
function tocarRep(tag){
  if (tag !== 'ala' && !leer('geo_ok', false)) {
    // La primera vez explicamos por qué pedimos la ubicación.
    var x = document.getElementById('repExtra'); if (!x) return;
    x.innerHTML = '<div class="rep__geo"><p>📍 Para que los reportes sean reales, Bramador chequea que estés en el spot. Usa tu ubicación solo en ese momento.</p>' +
      '<button class="btn btn--chico" type="button" data-rep-ok="' + tag + '">Dale, reportar</button></div>';
    verExtra(); return;
  }
  if (tag === 'ala') {
    var l = misAlas();
    if (!l.length) { avisoRep('Primero guardá tus alas en <a href="#/perfil">tu perfil</a>. Es una sola vez.'); return; }
    if (l.length === 1) { reportar('ala', l[0]); return; }
    var x2 = document.getElementById('repExtra');
    x2.innerHTML = '<p class="rep__msj">¿Con cuál estás?</p><div class="chips" style="padding:0;flex-wrap:wrap">' + l.map(function(a, i){
      return '<button class="chip" type="button" data-rep-ala="' + i + '">' + esc(a.marca) + ' ' + String(a.m).replace('.', ',') + ' m</button>';
    }).join('') + '</div>';
    verExtra(); return;
  }
  reportar(tag);
}
document.addEventListener('click', function(e){
  if (e.target.id === 'hojaTarjeta') { cerrarTarjeta(); return; }
  var b = e.target.closest('[data-rep],[data-rep-ok],[data-rep-geo],[data-rep-ala],[data-ala-add],[data-ala-del]');
  if (!b) return;
  if (b.hasAttribute('data-rep-geo')) { var tg = b.getAttribute('data-rep-geo'), ia = b.getAttribute('data-rep-ala-geo'); reportar(tg, ia != null ? misAlas()[+ia] : undefined, b.getAttribute('data-rep-spot') || undefined); }
  else if (b.hasAttribute('data-rep')) tocarRep(b.getAttribute('data-rep'));
  else if (b.hasAttribute('data-rep-ok')) { guardar('geo_ok', true); var t = b.getAttribute('data-rep-ok'); t === 'ala' ? tocarRep('ala') : reportar(t); }
  else if (b.hasAttribute('data-rep-ala')) reportar('ala', misAlas()[+b.getAttribute('data-rep-ala')]);
  else if (b.hasAttribute('data-ala-add')) {
    var l = misAlas(), nueva = {marca: document.getElementById('alaMarca').value, m: +document.getElementById('alaM').value};
    if (!l.some(function(a){ return a.marca === nueva.marca && a.m === nueva.m; }) && l.length < 12) { l.push(nueva); guardarAlas(l); }
    document.getElementById('alasBox').innerHTML = alasHtml();
  } else if (b.hasAttribute('data-ala-del')) {
    var l2 = misAlas(); l2.splice(+b.getAttribute('data-ala-del'), 1); guardarAlas(l2);
    document.getElementById('alasBox').innerHTML = alasHtml();
  }
});

// Aviso con la app cerrada (web push): el teléfono se suscribe y le cuenta al servidor qué spots sigue
// (su spot + los de sus alertas). El servidor (función bramador-push, cada 3 min) manda el aviso.
// La llave pública se pide al servidor (bram_push_clave) y se guarda en el teléfono.
function clavePush(){
  var c = leer('push_pub', null);
  return c ? Promise.resolve(c) : rpc('bram_push_clave').then(function(k){ if (k) guardar('push_pub', k); return k; });
}
function spotsQueSigo(){
  var l = [perfil().spot]; alertas().forEach(function(a){ if (l.indexOf(a.spot) < 0) l.push(a.spot); });
  return l;
}
function claveB64(b64){
  var p = '='.repeat((4 - b64.length % 4) % 4), r = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  var u = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u;
}
function sincronizarPush(forzar){
  if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker || !('PushManager' in window)) return;
  Promise.all([navigator.serviceWorker.ready, clavePush()]).then(function(r){
    var reg = r[0], k = r[1]; if (!k) throw new Error('sin clave');
    var nueva = function(){ return reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: claveB64(k)}); };
    return reg.pushManager.getSubscription().then(function(s){
      if (!s) return nueva();
      // Si la suscripción es de otra llave, se rehace.
      var ask = s.options && s.options.applicationServerKey, mismo = true;
      if (ask) { var a = new Uint8Array(ask), b = claveB64(k); mismo = a.length === b.length && a.every(function(x, i){ return x === b[i]; }); }
      return mismo ? s : s.unsubscribe().then(nueva);
    });
  }).then(function(s){
    var sub = s.toJSON(), spots = spotsQueSigo(), k = sub.endpoint + '|' + spots.join(','), ant = leer('push_k', null);
    if (!forzar && ant && ant.k === k && Date.now() - ant.t < 864e5) return;
    return asegurarRider().then(function(){
      var r = rider();
      return rpc('bram_push_guardar', {p_id: r.id, p_token: r.token, p_sub: sub, p_spots: spots});
    }).then(function(ok){ if (ok) { guardar('push_k', {k: k, t: Date.now()}); evento('bramador_push_suscripto'); } });
  }).catch(function(){});
}

// ─────────────────────────────── CAMBIOS DE VIENTO ───────────────────────────────
// Si en un spot sopla bastante más (o menos) que lo pronosticado, que se sepa ya.
// Dos señales: la estación del Náutico mide 5 kn o más de diferencia con el pronóstico de ahora,
// o riders en el agua tocaron "Subió el viento" (últimos 45 min). Con la app abierta se revisa cada 2 min.
var CERCA_CNSI = ['sanisidro', 'peru', 'martinez'], DIF_KN = 5, CADA = 2 * 60e3;
var vigReloj = null, vigUltimo = {};
function cambiosDeViento(todo, medido, subidas){
  var res = [];
  SPOTS.forEach(function(sp){
    var c = todo && todo[sp.id] && todo[sp.id].current; if (!c || !isFinite(c.wind_speed_10m)) return;
    var x = {spot: sp, pron: c.wind_speed_10m, medido: null, riders: null};
    if (medido && CERCA_CNSI.indexOf(sp.id) >= 0 && Date.now() - medido.t < 30 * 60e3) {
      var dif = medido.kn - x.pron;
      if (dif >= DIF_KN && medido.kn >= 10) x.medido = {kn: medido.kn, dir: medido.dir, t: medido.t, sube: true};
      else if (dif <= -DIF_KN && x.pron >= 12) x.medido = {kn: medido.kn, dir: medido.dir, t: medido.t, sube: false};
    }
    var sb = subidas && subidas[sp.id];
    if (sb && sb.riders > 0) x.riders = {n: sb.riders, t: sb.t * 1000};
    if (x.medido || x.riders) res.push(x);
  });
  return res;
}
function sube(x){ return !!(x.riders || (x.medido && x.medido.sube)); }
function textoCambio(x){
  var partes = [];
  if (x.medido) partes.push('el Náutico mide <b>' + r0(x.medido.kn) + ' kn</b> del ' + rumbo(x.medido.dir) + ' y el pronóstico decía ' + r0(x.pron));
  if (x.riders) partes.push('<b>' + x.riders.n + (x.riders.n === 1 ? ' rider' : ' riders') + '</b> en el agua ' + (x.riders.n === 1 ? 'dice' : 'dicen') + ' que subió · ' + hace((Date.now() - x.riders.t) / 1000));
  var t = partes.join('. ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function pintarCambios(lista){
  var box = document.getElementById('cambioBox'); if (!box) return;
  var enSpot = /^#\/spot/.test(location.hash) ? repSpot : null, mio = perfil().spot;
  var ver = lista.filter(function(x){ return !enSpot || x.spot.id === enSpot; })
    .sort(function(a, b){ return (b.spot.id === mio) - (a.spot.id === mio); });
  if (!ver.length) { box.innerHTML = ''; return; }
  // En Hoy: el cartel grande para el primero (tu spot si cambió) y el resto en chips, para no ocupar la pantalla.
  var resto = ver.slice(1);
  box.innerHTML = ver.slice(0, 1).map(function(x){
    var up = sube(x);
    return '<a class="cambio' + (up ? '' : ' cambio--baja') + '" href="#/spot/' + x.spot.id + '" role="status">' +
      '<span class="cambio__ico" aria-hidden="true">' + (up ? '⚡' : '📉') + '</span><span><b class="cambio__tit">' + (up ? 'Subió el viento' : 'Bajó el viento') + ' en ' + esc(x.spot.n) + '</b>' +
      '<span class="cambio__txt">' + textoCambio(x) + '</span><small><i class="vivo-dot"></i> En vivo · se revisa cada 2 min</small></span></a>';
  }).join('') + (resto.length ? '<div class="cambio-otros"><span>También:</span>' + resto.map(function(x){
    return '<a class="cambio-chip' + (sube(x) ? '' : ' cambio-chip--baja') + '" href="#/spot/' + x.spot.id + '">' + (sube(x) ? '⚡ ' : '📉 ') + esc(x.spot.n) + '</a>';
  }).join('') + '</div>' : '');
}
// ─── El viento viene llegando ───
// Si una estación que está viento arriba de tu spot (aeródromos, Pilote Norden,
// Náutico) ya mide bastante más que tu spot, ese viento está en camino.
// Se estima cuándo llega con la distancia y la velocidad a la que viaja el aire.
// Las mismas reglas, si algún día se avisan con la app cerrada, van en la función del servidor.
var LLEGA_DIF = 5, LLEGA_MIN = 12, LLEGA_FRESCO = 75 * 60e3, LLEGA_CONO = 45;
function metar(){ return traer('/api/metar', 'metar', 5 * 60e3).then(function(d){ return (d && d.estaciones) || []; }); }
function nordenFecha(s){ // "13-11-2026 11:40" hora argentina
  var m = /^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2})/.exec(s || ''); if (!m) return NaN;
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] + 3, +m[5]);
}
function estacionesVivas(){
  return Promise.all([metar().catch(function(){ return []; }), norden().catch(function(){ return null; }), cnsi().catch(function(){ return null; })]).then(function(r){
    var l = r[0].slice();
    var n = r[1];
    if (n && !n.vencido && isFinite(n.kn)) l.push({id: 'norden', n: 'Pilote Norden', lat: NORDEN.lat, lng: NORDEN.lng, kn: n.kn, dir: n.grados, t: nordenFecha(n.medidoEn) || Date.now()});
    var c = r[2];
    if (c) l.push({id: 'cnsi', n: 'Náutico', lat: -34.4678, lng: -58.5086, kn: c.kn, raf: c.raf, dir: c.dir, t: c.t});
    var ahora = Date.now();
    return l.filter(function(e){ return isFinite(e.kn) && isFinite(e.t) && ahora - e.t < LLEGA_FRESCO; });
  });
}
function rumboA(lat1, lng1, lat2, lng2){
  var r = Math.PI / 180, y = Math.sin((lng2 - lng1) * r) * Math.cos(lat2 * r),
      x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lng2 - lng1) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
function difAng(a, b){ var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
function vieneLlegando(todo, est, medido){
  var res = [];
  SPOTS.forEach(function(sp){
    var c = todo && todo[sp.id] && todo[sp.id].current; if (!c || !isFinite(c.wind_speed_10m)) return;
    var lat = sp.plat || sp.lat, lng = sp.plng || sp.lng;
    var ahoraKn = c.wind_speed_10m, fuente = 'pronóstico';
    if (medido && CERCA_CNSI.indexOf(sp.id) >= 0 && Date.now() - medido.t < 40 * 60e3) { ahoraKn = medido.kn; fuente = 'Náutico'; }
    var cand = est.filter(function(e){
      if (e.id === 'cnsi' && CERCA_CNSI.indexOf(sp.id) >= 0) return false; // es el mismo lugar
      var dKm = distanciaM(lat, lng, e.lat, e.lng) / 1000;
      if (dKm < 4 || dKm > 70) return false;
      var dir = isFinite(e.dir) ? e.dir : c.wind_direction_10m;
      if (!isFinite(dir)) return false;
      // Viento arriba: la estación está hacia donde viene el viento.
      if (difAng(rumboA(lat, lng, e.lat, e.lng), dir) > LLEGA_CONO) return false;
      if (e.kn < LLEGA_MIN || e.kn - ahoraKn < LLEGA_DIF) return false;
      // El frente viaja a una velocidad parecida a la del viento (algo menos).
      e._km = dKm; e._min = Math.max(5, Math.round(dKm / (e.kn * 1.852 * 0.8) * 60));
      return e._min <= 120;
    }).map(function(e){ return {id: e.id, n: e.n, kn: e.kn, dir: e.dir, km: e._km, min: e._min}; });
    if (!cand.length) return;
    var fuerte = cand.slice().sort(function(a, b){ return b.kn - a.kn || a.min - b.min; })[0];
    // Solo las estaciones del mismo viento (misma dirección que el más fuerte).
    var cadena = cand.filter(function(e){ return !isFinite(e.dir) || !isFinite(fuerte.dir) || difAng(e.dir, fuerte.dir) <= LLEGA_CONO; })
      .sort(function(a, b){ return b.km - a.km; }).slice(-2);
    res.push({spot: sp, ahora: ahoraKn, fuente: fuente, kn: fuerte.kn, dir: isFinite(fuerte.dir) ? fuerte.dir : c.wind_direction_10m, min: fuerte.min, cadena: cadena});
  });
  return res;
}
function pintarLlega(lista){
  var box = document.getElementById('llegaBox'); if (!box) return;
  var enSpot = /^#\/spot/.test(location.hash) ? repSpot : null, mio = perfil().spot;
  var x = lista.filter(function(v){ return enSpot ? v.spot.id === enSpot : v.spot.id === mio; })[0] || (enSpot ? null : lista[0]);
  if (!x) { box.innerHTML = ''; return; }
  box.innerHTML = '<a class="llega" href="#/spot/' + x.spot.id + '" role="status">' +
    '<span class="llega__k"><i class="vivo-dot"></i> El viento viene llegando</span>' +
    '<b class="llega__t">' + r0(x.kn) + ' kn del ' + rumbo(x.dir) + ' en ~' + x.min + ' min</b>' +
    '<span class="llega__est">' + x.cadena.map(function(e){ return '<span><b>' + r0(e.kn) + '</b>' + esc(e.n) + '</span><i></i>'; }).join('') +
    '<span class="llega__yo"><b>' + r0(x.ahora) + '</b>' + esc(x.spot.n) + '</span></span>' +
    '<small>' + (x.fuente === 'Náutico' ? 'Ahora en ' + esc(x.spot.n) + ': medido en el Náutico' : 'Ahora en ' + esc(x.spot.n) + ': pronóstico') + ' · se revisa cada 2 min</small></a>';
}
// Mapa satelital por spot: el viento medido en las estaciones de alrededor y,
// si viene un viento más fuerte, la línea del frente acercándose al spot.
// Imagen: Copernicus Sentinel-2 (2/1/2025), en Mercator, guardada en el sitio.
var RIO_BB = [-58.85, -35.15, -57.80, -33.75], rioImg = null, mapaEstado = null, mapaReloj = 0;
function rioImagen(){
  if (!rioImg) { rioImg = new Image(); rioImg.decoding = 'async'; rioImg.src = '/bramador/rio-satelital.jpg'; }
  return rioImg;
}
function mercY(lat){ var r = lat * Math.PI / 180; return Math.log(Math.tan(Math.PI / 4 + r / 2)); }
function mapaLlegaHtml(){
  return '<div class="mapa-llega" id="mapaLlega"><canvas aria-label="Mapa satelital con el viento medido alrededor de tu spot"></canvas>' +
    '<div class="mapa-llega__pie" id="mapaLlegaPie"><span class="mapa-llega__k">Viento medido ahora</span><b class="mapa-llega__t">Buscando estaciones…</b></div>' +
    '<small class="mapa-llega__cred">Imagen Copernicus Sentinel-2</small></div>';
}
function actualizarMapaLlega(todo, est, medido, llega){
  var caja = document.getElementById('mapaLlega'); if (!caja || !repSpot) return;
  var sp = spotPorId(repSpot), d = todo && todo[sp.id], c = d && d.current;
  var x = llega.filter(function(v){ return v.spot.id === sp.id; })[0] || null;
  var lat = sp.plat || sp.lat, lng = sp.plng || sp.lng;
  var kn = c ? c.wind_speed_10m : null, dir = c ? c.wind_direction_10m : null;
  if (medido && CERCA_CNSI.indexOf(sp.id) >= 0 && Date.now() - medido.t < 40 * 60e3) { kn = medido.kn; if (isFinite(medido.dir)) dir = medido.dir; }
  if (x) { kn = x.ahora; dir = x.dir; }
  var lista = est.filter(function(e){ return distanciaM(lat, lng, e.lat, e.lng) > 2500; }); // el Náutico es el mismo spot
  var on = {};
  if (x) lista.forEach(function(e){ if (e.kn >= LLEGA_MIN && e.kn - x.ahora >= LLEGA_DIF && (!isFinite(e.dir) || difAng(e.dir, x.dir) <= LLEGA_CONO)) on[e.id] = 1; });
  var origen = x ? lista.filter(function(e){ return e.id === x.cadena[0].id; })[0] : null;
  var ray = rayosSpot(sp, ultimosRayos);
  mapaEstado = {spot: sp, lat: lat, lng: lng, kn: kn, dir: isFinite(dir) ? dir : 90, est: lista, on: on, x: x, origen: origen, caja: caja, base: null,
                rayos: ray && ray.lista ? ray.lista.filter(function(r){ return Date.now() - r.t <= 30 * 60e3; }).slice(-300) : []};
  var pie = document.getElementById('mapaLlegaPie');
  if (x) {
    pie.className = 'mapa-llega__pie mapa-llega__pie--on';
    pie.innerHTML = '<span class="mapa-llega__k"><i class="vivo-dot"></i> El viento viene llegando</span>' +
      '<b class="mapa-llega__t">' + r0(x.kn) + ' kn del ' + rumbo(x.dir) + ' en ~' + x.min + ' min</b>' +
      '<span class="mapa-llega__s">Ya sopla en ' + x.cadena.map(function(e){ return esc(e.n); }).join(' y ') + '.</span>' +
      '<span class="mapa-llega__barra"><i id="mapaBarra"></i></span>' +
      '<span class="mapa-llega__l">' + x.cadena.map(function(e){ return '<span>' + esc(e.n) + '</span>'; }).join('') + '<span>' + esc(sp.n) + '</span></span>';
  } else {
    pie.className = 'mapa-llega__pie';
    pie.innerHTML = '<span class="mapa-llega__k">Viento medido ahora</span><b class="mapa-llega__t">' + (lista.length ? 'Nada en camino' : 'Sin estaciones ahora') + '</b>' +
      '<span class="mapa-llega__s">' + (lista.length ? 'Ninguna estación de alrededor mide más que tu spot. Se revisa cada 2 minutos.' : 'Las estaciones no informaron en la última hora. Se revisa cada 2 minutos.') + '</span>';
  }
  var img = rioImagen();
  if (img.complete && img.naturalWidth) dibujarMapaLlega(); else img.onload = dibujarMapaLlega;
}
function dibujarMapaLlega(){
  var m = mapaEstado; if (!m || !document.body.contains(m.caja)) return;
  var cv = m.caja.querySelector('canvas'), IM = rioImg, rc = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (!rc.width) return;
  cv.width = Math.round(rc.width * dpr); cv.height = Math.round(rc.height * dpr);
  var x = cv.getContext('2d'), W = cv.width, H = cv.height, u = W / 322;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Encuadre: unos 0,75° de ancho; el spot corrido hacia donde va el viento,
  // así queda lugar para ver lo que viene.
  var s = W / (IM.naturalWidth * 0.75 / (RIO_BB[2] - RIO_BB[0])), iw = IM.naturalWidth * s, ih = IM.naturalHeight * s;
  var y0 = mercY(RIO_BB[3]), y1 = mercY(RIO_BB[1]);
  function P(lng, lat){ return [(lng - RIO_BB[0]) / (RIO_BB[2] - RIO_BB[0]) * iw, (y0 - mercY(lat)) / (y0 - y1) * ih]; }
  var ang = (m.dir + 180 - 90) * Math.PI / 180, ux = Math.cos(ang), uy = Math.sin(ang);
  var sp = P(m.lng, m.lat), ox = W * (0.5 + 0.18 * ux) - sp[0], oy = H * (0.36 + 0.12 * uy) - sp[1]; // abajo va la tarjeta
  ox = Math.min(0, Math.max(W - iw, ox)); oy = Math.min(0, Math.max(H - ih, oy));
  function Q(lng, lat){ var p = P(lng, lat); return [p[0] + ox, p[1] + oy]; }
  var base = document.createElement('canvas'); base.width = W; base.height = H; var b = base.getContext('2d');
  b.drawImage(IM, ox, oy, iw, ih);
  b.fillStyle = 'rgba(4,10,16,.36)'; b.fillRect(0, 0, W, H);
  var g = b.createRadialGradient(W / 2, H * .45, H * .2, W / 2, H * .5, Math.max(W, H) * .8);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); b.fillStyle = g; b.fillRect(0, 0, W, H);
  var tr = document.createElement('canvas'); tr.width = W; tr.height = H; var t = tr.getContext('2d');
  var parts = []; for (var i = 0; i < 260; i++) parts.push({x: Math.random() * W, y: Math.random() * H, a: 0, l: 30 + Math.random() * 50});
  var q0 = Q(m.lng, m.lat), activo = !!(m.x && m.origen), no = activo ? Q(m.origen.lng, m.origen.lat) : q0;
  function proy(px, py){ return (px - no[0]) * ux + (py - no[1]) * uy; }
  var dTot = Math.max(1, proy(q0[0], q0[1]));
  var yo = ++mapaReloj, barra = document.getElementById('mapaBarra');
  function frame(now){
    var ph = reduce ? .55 : ((now / 7000) % 1) * .92 + .05, fd = dTot * ph;
    x.drawImage(base, 0, 0);
    if (activo) {
      x.save(); x.translate(no[0], no[1]); x.rotate(ang);
      var gg = x.createLinearGradient(fd - 120 * u, 0, fd, 0); gg.addColorStop(0, 'rgba(56,225,184,0)'); gg.addColorStop(1, 'rgba(56,225,184,.2)');
      x.fillStyle = gg; x.fillRect(fd - 120 * u, -H * 3, 120 * u, H * 6);
      x.strokeStyle = 'rgba(56,225,184,.95)'; x.lineWidth = 2 * u; x.setLineDash([6 * u, 5 * u]);
      x.beginPath(); x.moveTo(fd, -H * 3); x.lineTo(fd, H * 3); x.stroke(); x.setLineDash([]); x.restore();
    }
    t.globalCompositeOperation = 'destination-out'; t.fillStyle = 'rgba(0,0,0,.14)'; t.fillRect(0, 0, W, H); t.globalCompositeOperation = 'source-over';
    t.lineCap = 'round'; t.lineWidth = 1.2 * u;
    var vel = Math.max(.6, Math.min(2.4, (m.kn || 8) / 8));
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], dentro = activo && proy(p.x, p.y) < fd;
      var v = (dentro ? 2.6 : vel) * u, a2 = ang + Math.sin(p.y / H * 6 + p.x / W * 4) * .12;
      var nx = p.x + Math.cos(a2) * v, ny = p.y + Math.sin(a2) * v;
      t.strokeStyle = dentro ? 'rgba(150,255,225,.75)' : 'rgba(255,255,255,.4)';
      t.beginPath(); t.moveTo(p.x, p.y); t.lineTo(nx, ny); t.stroke();
      p.x = nx; p.y = ny; p.a++;
      if (p.a > p.l || nx < -5 || ny < -5 || nx > W + 5 || ny > H + 5) { p.x = Math.random() * W; p.y = Math.random() * H; p.a = 0; }
    }
    x.drawImage(tr, 0, 0);
    // Rayos de la última media hora: los más nuevos, amarillos y titilando; los viejos se apagan.
    m.rayos.forEach(function(r, k){
      var q = Q(r.lng, r.lat); if (q[0] < -10 || q[0] > W + 10 || q[1] < -10 || q[1] > H + 10) return;
      var edad = (Date.now() - r.t) / (30 * 60e3), nuevo = edad < 1 / 6;
      var al = Math.max(.25, 1 - edad) * (nuevo && !reduce ? .6 + .4 * Math.abs(Math.sin(now / 160 + k)) : 1);
      x.save(); x.translate(q[0], q[1]); x.scale(u * (nuevo ? 1.15 : .8), u * (nuevo ? 1.15 : .8));
      x.fillStyle = 'rgba(255,210,63,' + al.toFixed(2) + ')'; x.strokeStyle = 'rgba(30,20,0,' + (al * .8).toFixed(2) + ')'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(1.5, -9); x.lineTo(-4.5, 1); x.lineTo(-0.5, 1); x.lineTo(-2, 9); x.lineTo(4.5, -2); x.lineTo(0.5, -2); x.closePath(); x.fill(); x.stroke();
      x.restore();
    });
    m.est.forEach(function(e){
      var q = Q(e.lng, e.lat); if (q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) return;
      var on = activo && m.on[e.id] && proy(q[0], q[1]) < fd + 4;
      x.save(); x.translate(q[0], q[1]);
      if (on) { var pul = reduce ? .5 : (now / 1400) % 1; x.strokeStyle = 'rgba(56,225,184,' + (1 - pul) + ')'; x.lineWidth = 1.6 * u; x.beginPath(); x.arc(0, 0, (9 + pul * 16) * u, 0, 7); x.stroke(); }
      x.fillStyle = on ? 'rgba(56,225,184,.95)' : 'rgba(10,18,24,.82)'; x.strokeStyle = on ? '#fff' : 'rgba(255,255,255,.35)'; x.lineWidth = 1.2 * u;
      x.beginPath(); x.arc(0, 0, 11 * u, 0, 7); x.fill(); x.stroke();
      x.fillStyle = on ? '#05211a' : '#fff';
      if (isFinite(e.dir)) {
        x.rotate((e.dir + 180 - 90) * Math.PI / 180);
        x.beginPath(); x.moveTo(6 * u, 0); x.lineTo(-4 * u, -4 * u); x.lineTo(-2 * u, 0); x.lineTo(-4 * u, 4 * u); x.closePath(); x.fill();
      } else { x.beginPath(); x.arc(0, 0, 3 * u, 0, 7); x.fill(); }
      x.restore();
      var tx = e.n, kn = r0(e.kn) + ' kn';
      x.font = '700 ' + (10 * u) + 'px "DM Sans",sans-serif'; var w1 = x.measureText(tx).width;
      x.font = '500 ' + (10 * u) + 'px "DM Mono",monospace'; var w2 = x.measureText(kn).width;
      var bw = w1 + w2 + 16 * u, bh = 18 * u, bx = q[0] + 14 * u, by = q[1] - bh / 2;
      if (bx + bw > W - 6 * u) bx = q[0] - 14 * u - bw;
      // Si la etiqueta tapa el spot, va arriba de la estación.
      if (Math.abs(q[1] - q0[1]) < 30 * u && q0[0] > Math.min(bx, q[0]) - 12 * u && q0[0] < Math.max(bx + bw, q[0]) + 12 * u) { bx = q[0] - bw / 2; by = q[1] - bh - 15 * u; }
      x.fillStyle = 'rgba(8,16,22,.8)'; x.beginPath(); if (x.roundRect) x.roundRect(bx, by, bw, bh, bh / 2); else x.rect(bx, by, bw, bh); x.fill();
      x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.92)'; x.font = '700 ' + (10 * u) + 'px "DM Sans",sans-serif'; x.fillText(tx, bx + 6 * u, by + 12.5 * u);
      x.fillStyle = on ? '#38E1B8' : '#cfd8de'; x.font = '500 ' + (10 * u) + 'px "DM Mono",monospace'; x.fillText(kn, bx + 10 * u + w1, by + 12.5 * u);
    });
    var pp = reduce ? .5 : (now / 1600) % 1;
    x.strokeStyle = 'rgba(255,90,44,' + (1 - pp) + ')'; x.lineWidth = 2 * u; x.beginPath(); x.arc(q0[0], q0[1], (8 + pp * 22) * u, 0, 7); x.stroke();
    x.fillStyle = '#FF5A2C'; x.beginPath(); x.arc(q0[0], q0[1], 7 * u, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2.2 * u; x.stroke();
    var et = m.spot.n + (m.kn != null ? ' · ' + r0(m.kn) + ' kn' : '');
    x.font = '800 ' + (12 * u) + 'px "DM Sans",sans-serif'; var we = x.measureText(et).width;
    x.textAlign = q0[0] + 12 * u + we > W - 6 * u ? 'right' : 'left';
    x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 6 * u;
    x.fillText(et, x.textAlign === 'right' ? q0[0] - 12 * u : q0[0] + 12 * u, q0[1] + 24 * u); x.shadowBlur = 0;
    if (barra) barra.style.width = (ph * 100).toFixed(0) + '%';
  }
  if (reduce) { frame(0); return; }
  (function loop(n){
    if (yo !== mapaReloj || !document.body.contains(cv)) return;
    frame(n); requestAnimationFrame(loop);
  })(0);
}
// ─────────────────────────────── RAYOS ───────────────────────────────
// Rayos reales del detector del satélite GOES-19 (cada 20 s, toda la región),
// que el sitio junta cada 2 minutos en /api/rayos. Regla de seguridad: con un
// rayo a menos de 15 km, afuera del agua hasta 30 minutos sin rayos.
var ultimosRayos = null;
var RAYO_PELIGRO = 15, RAYO_CERCA = 40, RAYO_LEJOS = 100; // km
function rayos(){ return traer('/api/rayos', 'rayos', 2 * 60e3); }
function rayosSpot(spot, d){
  if (!d || !d.datoHasta || Date.now() - d.datoHasta > 15 * 60e3) return null; // dato viejo: no se afirma nada
  var ahora = Date.now(), lat = spot.lat, lng = spot.lng, cerca = [];
  (d.rayos || []).forEach(function(r){
    if (ahora - r.t > 45 * 60e3) return;
    var km = distanciaM(lat, lng, r.lat, r.lng) / 1000;
    if (km <= RAYO_LEJOS) cerca.push({t: r.t, km: km, lat: r.lat, lng: r.lng});
  });
  if (!cerca.length) return {nivel: 'nada'};
  var ult20 = cerca.filter(function(r){ return ahora - r.t <= 20 * 60e3; });
  var base = ult20.length ? ult20 : cerca;
  var min = base.reduce(function(a, r){ return r.km < a.km ? r : a; });
  var ultimo = cerca.reduce(function(a, r){ return r.t > a.t ? r : a; });
  var nivel = !ult20.length ? (ahora - ultimo.t <= 30 * 60e3 && cerca.some(function(r){ return r.km <= RAYO_PELIGRO; }) ? 'espera' : 'nada')
            : min.km <= RAYO_PELIGRO ? 'peligro' : min.km <= RAYO_CERCA ? 'cerca' : 'lejos';
  // ¿Se acerca? Distancia media de los rayos de los últimos 10 min contra los de 20 a 30 min atrás.
  var nuevos = cerca.filter(function(r){ return ahora - r.t <= 10 * 60e3; }), viejos = cerca.filter(function(r){ return ahora - r.t > 20 * 60e3 && ahora - r.t <= 30 * 60e3; });
  var media = function(l){ return l.reduce(function(a, r){ return a + r.km; }, 0) / l.length; };
  var llegaMin = null;
  if (nuevos.length >= 3 && viejos.length >= 3) {
    var dn = media(nuevos), dv = media(viejos), vel = (dv - dn) / 20; // km por minuto
    if (vel > 0.15 && dn > RAYO_PELIGRO) llegaMin = Math.max(5, Math.round((dn - RAYO_PELIGRO) / vel / 5) * 5);
  }
  // Para qué lado está la tormenta: rumbo desde el spot al centro de los rayos recientes.
  var cLat = 0, cLng = 0; base.forEach(function(r){ cLat += r.lat; cLng += r.lng; });
  var hacia = rumboA(lat, lng, cLat / base.length, cLng / base.length);
  return {nivel: nivel, km: min.km, hace: Math.max(0, Math.round((ahora - (ult20.length ? min.t : ultimo.t)) / 60e3)), n: ult20.length,
          libre: nivel === 'espera' ? Math.max(1, 30 - Math.round((ahora - ultimo.t) / 60e3)) : null,
          lado: rumbo8(hacia), llegaMin: llegaMin, lista: cerca};
}
function kmTxt(km){ return km < 1 ? 'menos de 1 km' : r0(km) + ' km'; }
function rayosHtml(spot, x){
  if (!x || x.nivel === 'nada' || (x.nivel === 'lejos' && !x.llegaMin)) return '';
  var tit, sub, cls = 'rayos';
  if (x.nivel === 'peligro') {
    cls += ' rayos--peligro'; tit = '⚡ Rayos a ' + kmTxt(x.km) + ' de ' + spot.n;
    sub = 'Hace ' + x.hace + ' min. Salí del agua y esperá 30 minutos sin rayos para volver.';
  } else if (x.nivel === 'espera') {
    cls += ' rayos--espera'; tit = '⚡ Hubo rayos cerca de ' + spot.n;
    sub = 'Si no cae otro, en ' + x.libre + ' min ya se puede volver al agua.';
  } else {
    cls += x.nivel === 'cerca' ? ' rayos--cerca' : ''; tit = '⚡ Tormenta eléctrica a ' + kmTxt(x.km) + ' al ' + x.lado;
    sub = x.llegaMin ? 'Se está acercando: podría llegar a ' + spot.n + ' en ~' + x.llegaMin + ' min.' : 'Por ahora no se acerca. Si viene, te avisamos.';
  }
  return '<a class="' + cls + '" href="#/radar" role="status"><span class="rayos__k"><i class="vivo-dot"></i> Rayos en vivo · satélite · ver radar →</span><b class="rayos__t">' + esc(tit) + '</b><span class="rayos__s">' + esc(sub) + '</span></a>';
}
function pintarRayos(d){
  var box = document.getElementById('rayosBox'); if (!box) return;
  var id = /^#\/spot/.test(location.hash) ? repSpot : perfil().spot;
  box.innerHTML = rayosHtml(spotPorId(id), rayosSpot(spotPorId(id), d));
}
// Aviso al teléfono (app abierta o en segundo plano): tu spot y los de tus alertas,
// cuando hay rayos a menos de 15 km o una tormenta que se acerca. Uno por spot cada 45 min.
function avisarRayos(d){
  if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
  var sigo = {}; sigo[perfil().spot] = 1; alertas().forEach(function(a){ sigo[a.spot] = 1; });
  var hechos = leer('avisosrayos', {}), ahora = Date.now(), cambio = false;
  Object.keys(sigo).forEach(function(id){
    var spot = spotPorId(id), x = rayosSpot(spot, d);
    if (!x || !(x.nivel === 'peligro' || (x.llegaMin && x.nivel !== 'espera'))) return;
    if (hechos[id] && ahora - hechos[id] < 45 * 60e3) return;
    hechos[id] = ahora; cambio = true;
    var tit = x.nivel === 'peligro' ? '⚡ Rayos a ' + kmTxt(x.km) + ' de ' + spot.n : '⚡ Tormenta eléctrica acercándose a ' + spot.n;
    var txt = x.nivel === 'peligro' ? 'Salí del agua. Esperá 30 minutos sin rayos para volver.' : 'Está a ' + kmTxt(x.km) + ' al ' + x.lado + ' y podría llegar en ~' + x.llegaMin + ' min.';
    navigator.serviceWorker.ready.then(function(reg){
      reg.showNotification(tit, {body: txt, icon: '/bramador/icons/icon-192.png', badge: '/bramador/icons/icon-192.png',
        tag: 'rayos-' + id, renotify: true, requireInteraction: x.nivel === 'peligro', data: {url: '/bramador/#/spot/' + id}});
      evento('bramador_aviso_rayos', {spot: id, nivel: x.nivel});
    }).catch(function(){});
  });
  if (cambio) guardar('avisosrayos', hechos);
}
// ─────────────────────────────── RADAR DE TORMENTAS ───────────────────────────────
// Mapa satelital real del río (Sentinel-2) con la lluvia y las tormentas de las
// próximas 6 horas pintadas encima (pronóstico de una grilla de 48 puntos), los
// rayos reales de la última media hora (GOES-19) y el viento moviéndose.
// Tocás play y ves la tormenta avanzar hora por hora.
var RADAR_COLS = 6, RADAR_FILAS = 8, RADAR_HORAS = 7, radarEstado = null, radarReloj = 0;
function radarGrilla(){
  var p = [];
  for (var j = 0; j < RADAR_FILAS; j++) for (var i = 0; i < RADAR_COLS; i++) {
    p.push([RIO_BB[3] - (j + .5) / RADAR_FILAS * (RIO_BB[3] - RIO_BB[1]), RIO_BB[0] + (i + .5) / RADAR_COLS * (RIO_BB[2] - RIO_BB[0])]);
  }
  return p;
}
function radarPron(){
  var g = radarGrilla();
  var url = OM + '?latitude=' + g.map(function(x){ return x[0].toFixed(3); }).join(',') + '&longitude=' + g.map(function(x){ return x[1].toFixed(3); }).join(',') +
    '&hourly=precipitation,weather_code,wind_speed_10m,wind_direction_10m&forecast_hours=' + (RADAR_HORAS + 1) + '&past_hours=1' +
    '&wind_speed_unit=kn&timezone=' + encodeURIComponent(TZ);
  return traer(url, 'radar', 20 * 60e3).then(function(d){
    var arr = Array.isArray(d) ? d : [d];
    if (arr.length !== g.length) throw new Error('grilla');
    // horas[k][celda] = {p, c, kn, dir}, desde la hora actual
    var t = arr[0].hourly.time, ahora = Date.now(), k0 = 0;
    for (var k = 0; k < t.length; k++) if (msDe(t[k]) <= ahora) k0 = k;
    var horas = [];
    for (var h = 0; h < RADAR_HORAS && k0 + h < t.length; h++) {
      horas.push({ms: msDe(t[k0 + h]), celdas: arr.map(function(x){
        var hh = x.hourly, i = k0 + h;
        return {p: hh.precipitation[i] || 0, c: hh.weather_code[i] || 0, kn: hh.wind_speed_10m[i] || 0, dir: hh.wind_direction_10m[i] || 0};
      })});
    }
    return horas;
  });
}
// Colores de la lluvia (mm por hora), como los radares: celeste, verde, amarillo, naranja, rojo, violeta.
var LLUVIA = [[0.1, [47, 183, 255]], [1, [56, 225, 184]], [3, [255, 226, 122]], [6, [255, 122, 44]], [10, [255, 45, 111]], [20, [192, 60, 255]]];
function colorLluvia(mm){
  if (mm < 0.1) return null;
  for (var i = LLUVIA.length - 1; i >= 0; i--) if (mm >= LLUVIA[i][0]) {
    var a = LLUVIA[i], b = LLUVIA[i + 1];
    if (!b) return a[1];
    var f = (mm - a[0]) / (b[0] - a[0]);
    return [0, 1, 2].map(function(c){ return Math.round(a[1][c] + (b[1][c] - a[1][c]) * f); });
  }
  return LLUVIA[0][1];
}
// Lo que se viene para tu spot en las próximas 6 horas, en una frase.
function radarResumen(spot, horas, ray){
  if (ray && ray.nivel === 'peligro') return {ico: '⚡', t: 'Rayos a ' + kmTxt(ray.km), s: 'Salí del agua: cayó uno hace ' + ray.hace + ' min.', on: true};
  if (ray && ray.llegaMin) return {ico: '⚡', t: 'Tormenta en ~' + ray.llegaMin + ' min', s: 'Eléctrica · viene del ' + ray.lado + ' hacia ' + spot.n + '.', on: true, km: ray.km, n: ray.n};
  // celda de la grilla más cercana al spot
  var g = radarGrilla(), best = 0, bd = 1e9;
  g.forEach(function(p, i){ var dd = distanciaM(spot.lat, spot.lng, p[0], p[1]); if (dd < bd) { bd = dd; best = i; } });
  for (var h = 0; h < horas.length; h++) {
    var c = horas[h].celdas[best];
    if (c.c >= 95) return {ico: '⚡', t: h ? 'Tormenta eléctrica a las ' + hhmm(horas[h].ms).slice(0, 2) + ' h' : 'Tormenta eléctrica ahora', s: 'Pronóstico para ' + spot.n + '. Mirá el mapa y tocá play.', on: true};
  }
  if (ray && (ray.nivel === 'cerca' || ray.nivel === 'lejos')) return {ico: '⚡', t: 'Rayos a ' + kmTxt(ray.km) + ' al ' + ray.lado, s: 'Por ahora no se acercan a ' + spot.n + '. Si vienen, te avisamos.', on: true, km: ray.km, n: ray.n};
  for (var h2 = 0; h2 < horas.length; h2++) {
    var c2 = horas[h2].celdas[best];
    if (c2.p >= 0.3) return {ico: '🌧️', t: h2 ? 'Lluvia desde las ' + hhmm(horas[h2].ms).slice(0, 2) + ' h' : 'Llueve ahora', s: 'Hasta ' + String(Math.round(c2.p * 10) / 10).replace('.', ',') + ' mm por hora en ' + spot.n + '.', on: false};
  }
  return {ico: '☀️', t: 'Sin lluvia ni tormentas', s: 'Nada a la vista en ' + spot.n + ' en las próximas 6 horas.', on: false};
}
function vistaRadar(){ var t = turno;
  fondo('rio');
  var spot = spotPorId(perfil().spot);
  pintar('<div class="radar" id="radar"><canvas aria-label="Radar: mapa satelital del río con lluvia, tormentas, rayos y viento"></canvas>' +
    '<a class="radar__volver pildora" href="#/">← Volver</a>' +
    '<div class="radar__alerta" id="radarAlerta"><b class="radar__t">Leyendo el cielo…</b></div>' +
    '<div class="radar__ley"><span>Débil</span><i></i><span>Fuerte</span><span class="radar__ray">⚡ rayo</span></div>' +
    '<div class="radar__tl"><button class="radar__play" type="button" data-accion="radar-play" aria-label="Play"><svg viewBox="0 0 10 10"><path d="M2 1l7 4-7 4z"/></svg></button>' +
    '<div class="radar__pista"><input type="range" id="radarHora" min="0" max="6" value="0" step="1" aria-label="Hora del pronóstico"><div class="radar__horas" id="radarHoras"></div></div>' +
    '<b class="radar__hora" id="radarHoraTxt">Ahora</b></div>' +
    '<small class="radar__cred">Imagen Copernicus Sentinel-2 · rayos GOES-19 · pronóstico Open-Meteo</small></div>');
  Promise.all([radarPron(), rayos().catch(function(){ return null; })]).then(function(r){
    if (t !== turno) return;
    var horas = r[0], ray = rayosSpot(spot, r[1]), res = radarResumen(spot, horas, ray);
    var rec = r[1] && r[1].rayos ? r[1].rayos.filter(function(x){ return Date.now() - x.t <= 30 * 60e3; }) : [];
    var al = document.getElementById('radarAlerta');
    al.className = 'radar__alerta' + (res.on ? ' radar__alerta--on' : '');
    al.innerHTML = '<span class="radar__ico">' + res.ico + '</span><div><b class="radar__t">' + esc(res.t) + '</b><span class="radar__s">' + esc(res.s) + '</span></div>' +
      (res.km ? '<div class="radar__datos"><div>' + res.n + '<small>rayos en 20 min</small></div><div>' + kmTxt(res.km) + '<small>distancia</small></div></div>' : '');
    var inp = document.getElementById('radarHora'); inp.max = horas.length - 1;
    document.getElementById('radarHoras').innerHTML = horas.map(function(h, i){ return '<span>' + (i ? hhmm(h.ms).slice(0, 2) : 'Ya') + '</span>'; }).join('');
    radarEstado = {spot: spot, horas: horas, rayos: rec, h: 0, play: false, ultimoPaso: 0};
    evento('bramador_radar', {spot: spot.id, aviso: res.t});
    var img = rioImagen();
    if (img.complete && img.naturalWidth) dibujarRadar(); else img.onload = function(){ if (t === turno) dibujarRadar(); };
  }).catch(function(){
    var al = document.getElementById('radarAlerta'); if (al) al.innerHTML = '<b class="radar__t">No pudimos leer el pronóstico</b><span class="radar__s">Revisá la conexión y volvé a entrar.</span>';
  });
}
function radarHora(h){
  var e = radarEstado; if (!e) return;
  e.h = Math.max(0, Math.min(e.horas.length - 1, h));
  var inp = document.getElementById('radarHora'); if (inp) inp.value = e.h;
  var tx = document.getElementById('radarHoraTxt'); if (tx) tx.textContent = e.h ? '+' + e.h + ' h · ' + hhmm(e.horas[e.h].ms) : 'Ahora';
  e.capa = null; // se rehace la capa de lluvia
}
function dibujarRadar(){
  var e = radarEstado, caja = document.getElementById('radar'); if (!e || !caja) return;
  var cv = caja.querySelector('canvas'), IM = rioImg, rc = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (!rc.width) return;
  cv.width = Math.round(rc.width * dpr); cv.height = Math.round(rc.height * dpr);
  var x = cv.getContext('2d'), W = cv.width, H = cv.height, u = W / 360;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Toda la imagen a lo alto (es más alta que ancha), centrada en el spot a lo ancho.
  var s = Math.max(H / IM.naturalHeight, W / IM.naturalWidth), iw = IM.naturalWidth * s, ih = IM.naturalHeight * s;
  var y0 = mercY(RIO_BB[3]), y1 = mercY(RIO_BB[1]);
  function P(lng, lat){ return [(lng - RIO_BB[0]) / (RIO_BB[2] - RIO_BB[0]) * iw, (y0 - mercY(lat)) / (y0 - y1) * ih]; }
  var sp = P(e.spot.lng, e.spot.lat), ox = Math.min(0, Math.max(W - iw, W / 2 - sp[0])), oy = Math.min(0, Math.max(H - ih, H * .5 - sp[1]));
  function Q(lng, lat){ var p = P(lng, lat); return [p[0] + ox, p[1] + oy]; }
  var base = document.createElement('canvas'); base.width = W; base.height = H; var b = base.getContext('2d');
  b.drawImage(IM, ox, oy, iw, ih); b.fillStyle = 'rgba(4,10,16,.42)'; b.fillRect(0, 0, W, H);
  // Esquinas de la grilla en pantalla (para pintar la lluvia en su lugar)
  var g0 = Q(RIO_BB[0], RIO_BB[3]), g1 = Q(RIO_BB[2], RIO_BB[1]);
  function capaLluvia(hh){
    // Grilla chica interpolada (bilineal) y estirada: queda una mancha suave como en los radares.
    var cw = RADAR_COLS * 8, ch = RADAR_FILAS * 8, c = document.createElement('canvas'); c.width = cw; c.height = ch;
    var cx = c.getContext('2d'), im = cx.createImageData(cw, ch), cel = e.horas[hh].celdas;
    function v(i, j, k){ i = Math.max(0, Math.min(RADAR_COLS - 1, i)); j = Math.max(0, Math.min(RADAR_FILAS - 1, j)); return k(cel[j * RADAR_COLS + i]); }
    function bil(fx, fy, k){
      var i = Math.floor(fx), j = Math.floor(fy), a = fx - i, bb = fy - j;
      return v(i, j, k) * (1 - a) * (1 - bb) + v(i + 1, j, k) * a * (1 - bb) + v(i, j + 1, k) * (1 - a) * bb + v(i + 1, j + 1, k) * a * bb;
    }
    for (var py = 0; py < ch; py++) for (var px = 0; px < cw; px++) {
      var fx = (px + .5) / 8 - .5, fy = (py + .5) / 8 - .5;
      var mm = bil(fx, fy, function(q){ return q.p; }), tor = bil(fx, fy, function(q){ return q.c >= 95 ? 1 : 0; });
      var col = colorLluvia(mm), o = (py * cw + px) * 4;
      if (tor > .35) { col = col ? [Math.round((col[0] + 255) / 2), Math.round(col[1] * .6), Math.round(col[2] * .4)] : [255, 122, 44]; }
      if (!col) continue;
      im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2];
      im.data[o + 3] = Math.round(Math.min(.78, .3 + mm / 12 + tor * .3) * 255);
    }
    cx.putImageData(im, 0, 0);
    return c;
  }
  var tr = document.createElement('canvas'); tr.width = W; tr.height = H; var tc = tr.getContext('2d');
  var parts = []; for (var i = 0; i < 320; i++) parts.push({x: Math.random() * W, y: Math.random() * H, a: 0, l: 25 + Math.random() * 45});
  function vientoEn(px, py){
    var cel = e.horas[e.h].celdas, fi = Math.max(0, Math.min(RADAR_COLS - 1, Math.round((px - g0[0]) / (g1[0] - g0[0]) * RADAR_COLS - .5)));
    var fj = Math.max(0, Math.min(RADAR_FILAS - 1, Math.round((py - g0[1]) / (g1[1] - g0[1]) * RADAR_FILAS - .5)));
    return cel[fj * RADAR_COLS + fi];
  }
  var yo = ++radarReloj;
  function frame(now){
    if (e.play && now - e.ultimoPaso > 1100) { e.ultimoPaso = now; radarHora(e.h + 1 >= e.horas.length ? 0 : e.h + 1); }
    if (!e.capa) e.capa = capaLluvia(e.h);
    x.drawImage(base, 0, 0);
    x.imageSmoothingEnabled = true; x.drawImage(e.capa, g0[0], g0[1], g1[0] - g0[0], g1[1] - g0[1]);
    // viento
    tc.globalCompositeOperation = 'destination-out'; tc.fillStyle = 'rgba(0,0,0,.12)'; tc.fillRect(0, 0, W, H); tc.globalCompositeOperation = 'source-over';
    tc.lineCap = 'round'; tc.lineWidth = 1.1 * u; tc.strokeStyle = 'rgba(255,255,255,.42)';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], w = vientoEn(p.x, p.y), ang = (w.dir + 90) * Math.PI / 180, vel = Math.max(.5, Math.min(2.6, w.kn / 8)) * u;
      var nx = p.x + Math.cos(ang) * vel, ny = p.y + Math.sin(ang) * vel;
      tc.beginPath(); tc.moveTo(p.x, p.y); tc.lineTo(nx, ny); tc.stroke();
      p.x = nx; p.y = ny; p.a++;
      if (p.a > p.l || nx < -5 || ny < -5 || nx > W + 5 || ny > H + 5) { p.x = Math.random() * W; p.y = Math.random() * H; p.a = 0; }
    }
    x.drawImage(tr, 0, 0);
    // rayos reales: solo en "ahora"
    if (e.h === 0) e.rayos.forEach(function(r, k){
      var q = Q(r.lng, r.lat); if (q[0] < -10 || q[0] > W + 10 || q[1] < -10 || q[1] > H + 10) return;
      var edad = (Date.now() - r.t) / (30 * 60e3), nuevo = edad < 1 / 6;
      var al = Math.max(.3, 1 - edad) * (nuevo && !reduce ? .55 + .45 * Math.abs(Math.sin(now / 150 + k)) : 1);
      x.save(); x.translate(q[0], q[1]); x.scale(u * (nuevo ? 1.3 : .9), u * (nuevo ? 1.3 : .9));
      if (nuevo) { x.fillStyle = 'rgba(255,226,122,' + (al * .25).toFixed(2) + ')'; x.beginPath(); x.arc(0, 0, 14, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(255,226,122,' + al.toFixed(2) + ')'; x.strokeStyle = 'rgba(30,20,0,.8)'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(1.5, -9); x.lineTo(-4.5, 1); x.lineTo(-0.5, 1); x.lineTo(-2, 9); x.lineTo(4.5, -2); x.lineTo(0.5, -2); x.closePath(); x.fill(); x.stroke();
      x.restore();
    });
    // spots
    SPOTS.forEach(function(sp2){
      var q = Q(sp2.lng, sp2.lat), mio = sp2.id === e.spot.id; if (q[0] < 0 || q[0] > W || q[1] < 0 || q[1] > H) return;
      x.fillStyle = mio ? '#FF5A2C' : 'rgba(255,255,255,.85)'; x.strokeStyle = mio ? '#fff' : 'rgba(0,0,0,.5)'; x.lineWidth = 2 * u;
      x.beginPath(); x.arc(q[0], q[1], (mio ? 6 : 3.5) * u, 0, 7); x.fill(); x.stroke();
      if (mio || sp2.id === 'quilmes' || sp2.id === 'puntalara' || sp2.id === 'olivos') {
        x.font = (mio ? '800 ' + 12 * u : '700 ' + 10 * u) + 'px "DM Sans",sans-serif'; x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 5 * u;
        x.textAlign = 'right'; x.fillText(sp2.n, q[0] - 10 * u, q[1] + 4 * u); x.shadowBlur = 0;
      }
    });
  }
  if (reduce) { frame(0); e.redibujar = function(){ e.capa = null; frame(0); }; return; }
  e.redibujar = null;
  (function loop(n){
    if (yo !== radarReloj || !document.body.contains(cv)) return;
    frame(n); requestAnimationFrame(loop);
  })(0);
}
function avisarLlega(lista){
  if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
  var sigo = {}; sigo[perfil().spot] = 1; alertas().forEach(function(a){ sigo[a.spot] = 1; });
  var hechos = leer('avisosllega', {}), ahora = Date.now(), cambio = false;
  lista.forEach(function(x){
    if (!sigo[x.spot.id]) return;
    if (hechos[x.spot.id] && ahora - hechos[x.spot.id] < 2 * 3600e3) return;
    hechos[x.spot.id] = ahora; cambio = true;
    var txt = x.spot.n + ': sube a ' + r0(x.kn) + ' kn en ~' + x.min + ' min. Ya ' + (x.cadena.length > 1 ? 'pegó en ' + x.cadena.map(function(e){ return e.n; }).join(' y ') : 'pega en ' + x.cadena[0].n) + '.';
    Promise.all([navigator.serviceWorker.ready, sponsorPara(x.spot.id, 'alerta').catch(function(){ return null; })]).then(function(r){
      var sp = r[1];
      r[0].showNotification('🌬️ Viene llegando el viento', {body: txt + (sp ? '\nPresentado por ' + sp.nombre : ''), icon: '/bramador/icons/icon-192.png', badge: '/bramador/icons/icon-192.png',
        tag: 'llega-' + x.spot.id, renotify: true, data: {url: '/bramador/#/spot/' + x.spot.id}});
      if (sp) contarImpresion(sp, 'alerta', x.spot.id);
      evento('bramador_aviso_llega', {spot: x.spot.id, min: x.min});
    }).catch(function(){});
  });
  if (cambio) guardar('avisosllega', hechos);
}
// Aviso al teléfono para tu spot y los spots de tus alertas: uno por spot por hora (subida y bajada por separado).
function avisarCambios(lista){
  if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
  var sigo = {}; sigo[perfil().spot] = 1; alertas().forEach(function(a){ sigo[a.spot] = 1; });
  var hechos = leer('avisoscambio', {}), ahora = Date.now(), cambio = false;
  lista.forEach(function(x){
    if (!sigo[x.spot.id]) return;
    var clave = x.spot.id + (sube(x) ? '_sube' : '_baja');
    if (hechos[clave] && ahora - hechos[clave] < 3600e3) return;
    hechos[clave] = ahora; cambio = true;
    var tit = (sube(x) ? '⚡ Subió el viento en ' : '📉 Bajó el viento en ') + x.spot.n;
    var txt = textoCambio(x).replace(/<[^>]+>/g, '');
    Promise.all([navigator.serviceWorker.ready, sponsorPara(x.spot.id, 'alerta').catch(function(){ return null; })]).then(function(r){
      var sp = r[1];
      r[0].showNotification(tit, {body: txt + (sp ? '\nPresentado por ' + sp.nombre : ''), icon: '/bramador/icons/icon-192.png', badge: '/bramador/icons/icon-192.png',
        tag: 'cambio-' + x.spot.id, renotify: true, data: {url: '/bramador/#/spot/' + x.spot.id}});
      if (sp) contarImpresion(sp, 'alerta', x.spot.id);
      evento('bramador_aviso_cambio', {spot: x.spot.id, tipo: sube(x) ? 'sube' : 'baja'});
    }).catch(function(){});
  });
  if (cambio) guardar('avisoscambio', hechos);
}
function revisarCambios(){
  if (document.visibilityState === 'hidden') return;
  Promise.all([pronostico().catch(function(){ return ultimoPron; }), cnsi().catch(function(){ return null; }),
               rpc('bram_subidas').catch(function(){ return vigUltimo.subidas || {}; }),
               estacionesVivas().catch(function(){ return []; }),
               rayos().catch(function(){ return null; })]).then(function(r){
    if (r[0]) ultimoPron = r[0];
    ultimosRayos = r[4];
    pintarRayos(r[4]);
    avisarRayos(r[4]);
    vigUltimo.subidas = r[2] || {};
    var lista = cambiosDeViento(r[0], r[1], vigUltimo.subidas);
    pintarCambios(lista);
    avisarCambios(lista);
    var llega = vieneLlegando(r[0], r[3] || [], r[1]);
    pintarLlega(llega);
    actualizarMapaLlega(r[0], r[3] || [], r[1], llega);
    avisarLlega(llega);
    // En Mi spot, los reportes también se refrescan solos.
    if (/^#\/spot/.test(location.hash) && repSpot) cargarEstado(repSpot);
  });
}
function vigilar(){
  revisarCambios();
  if (!vigReloj) vigReloj = setInterval(revisarCambios, CADA);
}
document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'visible' && vigReloj) revisarCambios(); });

// Sponsors: solo en Hoy, todas las marcas juntas rotando ("Patrocinan Bramador").
// No van por spot ni en los avisos (pedido de Francisco, 13/11).
var sponsorsMem = null, rotaReloj = null;
function sponsorsActivos(){
  if (sponsorsMem) return sponsorsMem;
  var c = leer('sponsors', null);
  // Se consulta una vez cada 6 horas; mientras tanto se usa lo guardado.
  if (c && Date.now() - c.t < 6 * 3600e3) { sponsorsMem = Promise.resolve(c.lista); return sponsorsMem; }
  sponsorsMem = rpc('bram_sponsors_activos').then(function(lista){ guardar('sponsors', {t: Date.now(), lista: lista || []}); return lista || []; })
    .catch(function(){ return c ? c.lista : []; });
  return sponsorsMem;
}
// Los avisos ya no llevan sponsor.
function sponsorPara(){ return Promise.resolve(null); }
function contarImpresion(sp, slot, spotId){ rpc('bram_impresion', {p_sponsor: sp.id, p_slot: slot, p_spot: spotId}).catch(function(){}); }
function marcasHoy(l){
  // Una por marca (las viejas por spot pueden tener varias filas).
  var vistas = {}, res = [];
  l.forEach(function(x){ if (x.slot === 'alerta') return; var k = String(x.nombre).toLowerCase(); if (vistas[k]) return; vistas[k] = 1; res.push(x); });
  return res;
}
function pintarSponsors(spotId, t){
  if (rotaReloj) { clearInterval(rotaReloj); rotaReloj = null; }
  sponsorsActivos().then(function(l){
    var el = document.getElementById('patrocina'); if (!el || t !== turno) return;
    var m = marcasHoy(l);
    if (!m.length) {
      el.innerHTML = '<a class="patrocina__vacio" href="/bramador/sponsors/"><span>Patrocinan Bramador</span><b>Tu marca acá →</b></a>';
      el.hidden = false; return;
    }
    el.innerHTML = '<div class="patrocina__tit"><span>Patrocinan Bramador</span>' + (m.length > 1 ? '<i>' + m.map(function(_, i){ return '<b' + (i ? '' : ' class="on"') + '></b>'; }).join('') + '</i>' : '') + '</div>' +
      '<div class="patrocina__marcas">' + m.map(function(x, i){
        return '<div class="patrocina__m' + (i ? '' : ' on') + '">' + (x.logo ? '<img src="' + esc(x.logo) + '" alt="" width="40" height="40">' : '<span class="patrocina__ini">' + esc(String(x.nombre).slice(0, 2).toUpperCase()) + '</span>') +
          '<b>' + esc(x.nombre) + '</b></div>';
      }).join('') + '</div>';
    el.hidden = false;
    m.forEach(function(x){ contarImpresion(x, 'hoy', spotId); });
    if (m.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var i = 0, cajas = el.querySelectorAll('.patrocina__m'), puntos = el.querySelectorAll('.patrocina__tit i b');
    rotaReloj = setInterval(function(){
      if (!document.body.contains(el)) { clearInterval(rotaReloj); rotaReloj = null; return; }
      cajas[i].classList.remove('on'); puntos[i].classList.remove('on');
      i = (i + 1) % cajas.length;
      cajas[i].classList.add('on'); puntos[i].classList.add('on');
    }, 3500);
  });
}

// ─────────────────────────────── BIENVENIDA ───────────────────────────────
// Nombre, apellido y mail son obligatorios para entrar (Netlify Forms "leads-bramador").
// Si ya los dejó en la web, el mismo navegador tiene bram_lead y no se piden de nuevo.
function enviarLead(d){
  var datos = {'form-name': 'leads-bramador', nombre: d.nombre, apellido: d.apellido, mail: d.mail, origen: 'app' + (instalada() ? ' instalada' : ''), 'bot-field': ''};
  var cuerpo = Object.keys(datos).map(function(k){ return encodeURIComponent(k) + '=' + encodeURIComponent(datos[k]); }).join('&');
  return fetch('/', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: cuerpo})
    .then(function(r){ if (!r.ok) throw new Error('form'); evento('bramador_lead'); });
}
// Respaldo: si el navegador borró localStorage (Safari lo hace a los 7 días sin uso),
// la cookie bram_lead que pone el servidor sigue ahí y no se vuelven a pedir los datos.
function cookieLead(){ return /(?:^|;\s*)bram_lead=1/.test(document.cookie); }
function recordarLead(){ fetch('/api/bramador-recordar', {method: 'POST', credentials: 'same-origin', keepalive: true}).catch(function(){}); }
function revisarLead(){
  if (cookieLead()) { if (!leer('lead', false)) { guardar('lead', 1); guardar('bienv', true); } }
  else if (leer('lead', false)) recordarLead();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch(e){}
}
function bienvenida(){
  revisarLead();
  var falta = !leer('lead', false);
  if (leer('bienv', false) && !falta) return;
  var p = perfil();
  var el = document.createElement('div');
  el.className = 'bienv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Bienvenida a Bramador');
  el.innerHTML = '<div class="bienv__fondo"></div><div class="bienv__luz"></div>' + rachas(null) +
    '<svg class="bienv__logo" viewBox="0 0 36 36" role="img" aria-label="Logo de Escuela de Wingfoil">' + PAJARO + '</svg>' +
    '<h1>BRAMADOR</h1><div class="bienv__by">BY ESCUELA DE WINGFOIL</div><p class="bienv__lema">El viento del Río de la Plata.</p>' +
    '<form class="bienv__form">' + (falta ?
      '<p class="bienv__pide">Para entrar, dejanos tus datos. Es gratis.</p>' +
      '<div class="bienv__fila"><div class="campo"><label for="bNom">Nombre</label><input id="bNom" name="nombre" required maxlength="60" autocomplete="given-name" value="' + esc(p.nombre) + '"></div>' +
      '<div class="campo"><label for="bApe">Apellido</label><input id="bApe" name="apellido" required maxlength="60" autocomplete="family-name"></div></div>' +
      '<div class="campo"><label for="bMail">Mail</label><input id="bMail" name="mail" type="email" inputmode="email" required maxlength="120" autocomplete="email" value="' + esc(p.mail) + '"></div>' : '') +
      '<div class="campo"><div class="bienv__peso"><label for="bPeso">Tu peso, para calcular tu ala</label><b id="bPesoV">' + p.peso + ' kg</b></div>' +
    '<input id="bPeso" type="range" min="40" max="120" step="1" value="' + p.peso + '"></div>' +
    (falta ? '<div class="campo" id="bCodC" hidden><label for="bCod">Código de 6 números que te mandamos por mail</label><input id="bCod" name="codigo" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code"></div>' +
      '<div class="bienv__cf"></div><p class="bienv__trampa" aria-hidden="true"><label>No completar <input name="sitio" tabindex="-1" autocomplete="off"></label></p>' : '') +
    '<p class="bienv__err" hidden></p>' +
    '<button class="btn" type="submit" id="bEntrar">Ver el viento de hoy <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>' +
    (falta ? '<button type="button" class="bienv__ya" id="bYa">¿Ya usás Bramador? Entrá solo con tu mail</button>' : '') +
    '<span class="bienv__chica">Gratis · Android y iPhone</span></form>';
  if (falta) el.classList.add('bienv--datos');
  document.body.appendChild(el);
  document.getElementById('nav').hidden = true;
  var r = el.querySelector('#bPeso');
  r.addEventListener('input', function(){ el.querySelector('#bPesoV').textContent = r.value + ' kg'; });
  function entrar(){
    var pp = leer('perfil', {}); pp.peso = +r.value; guardar('perfil', pp);
    guardar('bienv', true);
    if (falta) { var te = tripEstado(); te.dia = hoyISO(); guardar('trip', te); }
    el.remove(); document.getElementById('nav').hidden = false;
    router();
  }
  var f = el.querySelector('form');
  // Quien ya usa Bramador en otro equipo entra solo con el mail (se busca entre los riders registrados).
  var ya = false;
  function modo(v){
    ya = v; var fila = el.querySelector('.bienv__fila');
    fila.hidden = v; f.nombre.required = !v; f.apellido.required = !v;
    el.querySelector('.bienv__pide').textContent = v ? 'Poné el mail que usaste en Bramador.' : 'Para entrar, dejanos tus datos. Es gratis.';
    el.querySelector('#bYa').textContent = v ? 'Es mi primera vez' : '¿Ya usás Bramador? Entrá solo con tu mail';
    el.querySelector('.bienv__err').hidden = true;
    paso = 'datos'; el.querySelector('#bCodC').hidden = true; f.codigo.required = false;
  }
  if (falta) el.querySelector('#bYa').addEventListener('click', function(){ modo(!ya); (ya ? f.mail : f.nombre).focus(); });
  // Antispam (29/11): campo trampa, tiempo mínimo, captcha invisible y, si está prendido, código por mail.
  var abierto = Date.now(), paso = 'datos';
  if (falta && window.BramAlta) BramAlta.captcha(el.querySelector('.bienv__cf'));
  function falloAlta(r, btn, txt, err){
    btn.disabled = false; btn.innerHTML = txt;
    err.textContent = window.BramAlta ? BramAlta.mensaje(r) : 'No se pudo enviar. Probá de nuevo.'; err.hidden = false;
    if (r && r.motivo === 'mail' && r.sugerencia) f.mail.value = r.sugerencia;
    var campo = r && {nombre: f.nombre, apellido: f.apellido, mail: f.mail, desechable: f.mail, codigo: f.codigo}[r.motivo];
    if (campo) campo.focus();
  }
  f.addEventListener('submit', function(e){
    e.preventDefault();
    if (!falta) return entrar();
    var d = {nombre: f.nombre.value.trim(), apellido: f.apellido.value.trim(), mail: f.mail.value.trim()};
    var btn = el.querySelector('#bEntrar'), err = el.querySelector('.bienv__err'), txt = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Entrando…'; err.hidden = true;
    if (ya) {
      rpc('bram_mail_registrado', {p_mail: d.mail}).then(function(ok){
        btn.disabled = false; btn.innerHTML = txt;
        if (!ok) { modo(false); err.textContent = 'No encontramos ese mail en Bramador. Completá tu nombre y apellido.'; err.hidden = false; f.nombre.focus(); return; }
        guardar('lead', 1); recordarLead(); evento('bramador_lead_regreso');
        var pp = leer('perfil', {}); if (!pp.mail) pp.mail = d.mail; guardar('perfil', pp);
        entrar();
      }).catch(function(){
        btn.disabled = false; btn.innerHTML = txt;
        err.textContent = 'No se pudo revisar. Revisá tu conexión y probá de nuevo.'; err.hidden = false;
      });
      return;
    }
    d.mail = d.mail.toLowerCase();
    function seguir(){
      enviarLead(d).then(function(){
        guardar('lead', 1); recordarLead();
        registrarRider(d).catch(function(){});
        var pp = leer('perfil', {}); if (!pp.nombre) pp.nombre = d.nombre; if (!pp.mail) pp.mail = d.mail; guardar('perfil', pp);
        entrar();
      }).catch(function(){
        btn.disabled = false; btn.innerHTML = txt;
        err.textContent = 'No se pudo enviar. Revisá tu conexión y probá de nuevo.'; err.hidden = false;
      });
    }
    if (!window.BramAlta) return seguir();
    if (paso === 'codigo') {
      BramAlta.verificar(d.mail, f.codigo.value.replace(/\D/g, '')).then(function(r){
        if (r.ok) { evento('bramador_lead_codigo_ok'); return seguir(); }
        if (r.motivo === 'vencido') { paso = 'datos'; el.querySelector('#bCodC').hidden = true; f.codigo.required = false; }
        falloAlta(r, btn, txt, err);
      });
      return;
    }
    BramAlta.pedir({nombre: d.nombre, apellido: d.apellido, mail: d.mail, origen: 'app' + (instalada() ? ' instalada' : ''), sitio: f.sitio.value, ms: Date.now() - abierto}).then(function(r){
      if (!r.ok) { evento('bramador_lead_rechazo', {motivo: r.motivo || 'error'}); return falloAlta(r, btn, txt, err); }
      if (r.trampa) return entrar();
      if (r.codigo) {
        paso = 'codigo'; el.querySelector('#bCodC').hidden = false; f.codigo.required = true; f.codigo.value = '';
        btn.disabled = false; btn.textContent = 'Confirmar código';
        err.textContent = 'Te mandamos un código a ' + d.mail + '. Si no llega en un minuto, mirá en spam.'; err.hidden = false;
        f.codigo.focus(); return;
      }
      seguir();
    });
  });
}

// ─────────────────────────────── Router y eventos ───────────────────────────────
function router(){
  turno++;
  cerrarTarjeta();
  var h = (location.hash || '#/').replace(/^#\/?/, '').split('/');
  var ruta = h[0] || 'hoy';
  var nav = {hoy:'hoy', rio:'rio', radar:'rio', mapa:'hoy', spot:'spot', dia:'spot'}[ruta] || 'mas';
  document.querySelectorAll('.nav a').forEach(function(a){
    if (a.getAttribute('data-ruta') === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  switch (ruta) {
    case 'rio': vistaRio(); break;
    case 'radar': vistaRadar(); break;
    case 'spot': vistaSpot(h[1]); break;
    case 'dia': vistaDia(h[1], h[2] || hoyISO()); break;
    case 'mas': vistaMas(); break;
    case 'alertas': vistaAlertas(); break;
    case 'temporada': vistaTemporada(); break;
    case 'pregunta': vistaPregunta(); break;
    case 'equipate': vistaEquipate(); break;
    case 'opinion': vistaOpinion(); break;
    case 'instalar': vistaInstalar(); break;
    case 'perfil': vistaPerfil(); break;
    default: vistaHoy();
  }
  try { if (typeof gtag === 'function') gtag('event', 'page_view', {page_location: location.href, page_title: 'Bramador · ' + ruta}); } catch(e){}
}

document.addEventListener('click', function(e){
  var b = e.target.closest('[data-accion],[data-cam],[data-al-spot],[data-al-min],[data-al-dir],[data-al-finde],[data-al-borrar],[data-preg],[data-voto],[data-os],[data-nivel],[data-pspot],[data-evento]');
  if (!b) return;
  var a = b.getAttribute('data-accion');
  if (b.hasAttribute('data-evento')) evento(b.getAttribute('data-evento'));
  if (a === 'reintentar') { memoria = {}; router(); }
  else if (a === 'compartir') compartir();
  else if (a === 'tarjeta-compartir') compartirTarjeta();
  else if (a === 'tarjeta-guardar') guardarTarjeta();
  else if (a === 'compartir-texto') { evento('bramador_compartir_texto'); compartirTexto(); }
  else if (a === 'tarjeta-cerrar') cerrarTarjeta();
  else if (a === 'radar-play' && radarEstado) { radarEstado.play = !radarEstado.play; b.classList.toggle('on', radarEstado.play); b.setAttribute('aria-label', radarEstado.play ? 'Pausa' : 'Play'); if (radarEstado.redibujar) { radarHora(radarEstado.h + 1 >= radarEstado.horas.length ? 0 : radarEstado.h + 1); radarEstado.redibujar(); } evento('bramador_radar_play'); }
  else if (a === 'permiso') { Notification.requestPermission().then(function(){ sincronizarPush(true); vistaAlertas(); }); }
  else if (a === 'crear-alerta') {
    if (!borrador.dirs.length) return;
    var l = alertas(); l.push({spot: borrador.spot, min: borrador.min, dirs: borrador.dirs.slice(), finde: borrador.finde}); guardar('alertas', l); sincronizarPush();
    evento('bramador_alerta_creada'); vistaAlertas();
  }
  else if (a === 'enviar-opinion') enviarOpinion(false);
  else if (a === 'todo-ok') enviarOpinion(true);
  else if (a === 'instalar') {
    evento('bramador_instalar_click', {origen: 'app'});
    if (pedidoInstalar) { pedidoInstalar.prompt(); pedidoInstalar.userChoice.finally(function(){ pedidoInstalar = null; vistaInstalar(); }); }
  }
  else if (b.hasAttribute('data-cam')) { camActual = +b.getAttribute('data-cam'); montarCam(); }
  else if (b.hasAttribute('data-al-spot')) { borrador.spot = b.getAttribute('data-al-spot'); vistaAlertas(); }
  else if (b.hasAttribute('data-al-min')) { borrador.min = +b.getAttribute('data-al-min'); vistaAlertas(); }
  else if (b.hasAttribute('data-al-dir')) { var r = b.getAttribute('data-al-dir'), i = borrador.dirs.indexOf(r); if (i >= 0) borrador.dirs.splice(i, 1); else borrador.dirs.push(r); vistaAlertas(); }
  else if (b.hasAttribute('data-al-finde')) { borrador.finde = b.getAttribute('data-al-finde') === '1'; vistaAlertas(); }
  else if (b.hasAttribute('data-al-borrar')) { var l2 = alertas(); l2.splice(+b.getAttribute('data-al-borrar'), 1); guardar('alertas', l2); sincronizarPush(); vistaAlertas(); }
  else if (b.hasAttribute('data-preg')) responder(b.getAttribute('data-preg'));
  else if (b.hasAttribute('data-voto')) { opinion.voto = b.getAttribute('data-voto'); document.querySelectorAll('[data-voto]').forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); }
  else if (b.hasAttribute('data-os')) { osElegido = b.getAttribute('data-os'); vistaInstalar(); }
  else if (b.hasAttribute('data-nivel')) { document.querySelectorAll('[data-nivel]').forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); }
  else if (b.hasAttribute('data-pspot')) { document.querySelectorAll('[data-pspot]').forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); }
});
document.addEventListener('keydown', function(e){ if (e.key === 'Escape') cerrarTarjeta(); });
document.addEventListener('input', function(e){
  if (e.target.id === 'radarHora' && radarEstado) { radarEstado.play = false; radarHora(+e.target.value); if (radarEstado.redibujar) radarEstado.redibujar(); var pb = document.querySelector('[data-accion="radar-play"]'); if (pb) pb.classList.remove('on'); }
  if (e.target.id === 'pPeso') document.getElementById('pPesoV').textContent = e.target.value + ' kg';
});
document.addEventListener('submit', function(e){
  if (e.target.id === 'formPreg') {
    e.preventDefault();
    var q = document.getElementById('q'), v = q.value.trim(); if (!v) return;
    q.value = ''; responder(v);
  } else if (e.target.id === 'formPerfil') {
    e.preventDefault();
    var niv = document.querySelector('[data-nivel][aria-pressed="true"]'), sp = document.querySelector('[data-pspot][aria-pressed="true"]');
    var antes = perfil(), mail = document.getElementById('pMail').value.trim().toLowerCase(), ok = document.getElementById('pOk');
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) { ok.hidden = false; ok.textContent = 'Revisá el mail: parece que le falta algo.'; return; }
    var nuevo = {nombre: document.getElementById('pNom').value.trim(), mail: mail, novedades: document.getElementById('pNov').checked,
                 peso: +document.getElementById('pPeso').value,
                 nivel: niv ? niv.getAttribute('data-nivel') : 'intermedio', spot: sp ? sp.getAttribute('data-pspot') : 'sanisidro'};
    guardar('perfil', nuevo); sincronizarPush();
    if (mail && (mail !== antes.mail || nuevo.novedades !== antes.novedades)) enviarMail(nuevo);
    ok.hidden = false; ok.textContent = '✓ Guardado';
  }
});

// ─────────────────────────────── ACTUALIZACIONES ───────────────────────────────
// Cada vez que se publica una mejora: sumar una entrada arriba de todo, cambiar VERSION en sw.js
// y poner el mismo número en version.json.
// La app se actualiza sola al abrirla; la primera vez que abre la versión nueva, muestra qué cambió.
// ─────────────────────── ESCAPADA MAR Y CAMPO (La Olita) ───────────────────────
// Pop-up del trip a Chapadmalal (Escuela de Wingfoil × La Olita), pedido por Francisco el 2/12.
// Reglas: 1 vez por día, la primera vez que abre la app ese día. Si tocó WhatsApp, 30 días sin mostrar.
// Si cerró 3 veces seguidas sin consultar, pasa a 1 vez por semana. Nunca el día que se registra,
// nunca encima de la bienvenida y solo si entra a Hoy (no cuando abre desde un aviso a otra pantalla).
// Al cerrarlo queda una tarjetita en Hoy. WhatsApp: el mismo link que el botón de /trips.
var TRIP_WA = 'https://wa.me/5491138101625?text=Hola%20La%20Olita%2C%20vengo%20de%20la%20web%20Escuela%20de%20Wingfoil.%20Estoy%20interesado%20en%20el%20trip%20a%20Chapadmalal%20y%20me%20gustar%C3%ADa%20saber%20m%C3%A1s%20sobre%20precios%2C%20fechas%20y%20actividades.%20%C2%BFMe%20podr%C3%ADan%20pasar%20un%20resumen%3F';
var TRIP_IMG = '/assets/img/trips/';
var TRIP_FOTOS = [['hero.jpg', 'Las olas de Chapadmalal'], ['aerea-800.jpg', 'Mar y campo, desde el aire'], ['frente-800.jpg', 'Tu cabaña en La Olita']];
var WA_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.2-.3-.2-.5-.3Z"/></svg>';
// 5/12 (Bramador 1.37): se alterna con la Casa en Las Lomas de Miramar (Vicky). Un día una, al otro la otra.
// Los toques a WhatsApp de la casa NO van al informe de La Olita: quedan solo en GA4 (bramador_miramar_whatsapp).
var MIRA_WA = 'https://wa.me/5492235428546?text=' + encodeURIComponent('Hola Vicky, vi esta casa en escueladewingfoil.com.ar y estoy interesado.');
var MIRA_IMG = '/assets/img/trips/miramar/';
var MIRA_FOTOS = [['aerea.jpg', 'La casa desde el aire'], ['frente.jpg', 'Galería y parque'], ['living.jpg', 'Living'], ['comedor.jpg', 'Comedor'], ['cocina.jpg', 'Cocina con isla'], ['quincho.jpg', 'Quincho con parrilla'], ['dormitorio.jpg', 'Dormitorio principal'], ['cuarto-simples.jpg', 'Cuarto con camas simples'], ['bano-madera.jpg', 'Baño'], ['bano-ducha.jpg', 'Baño con ducha']];
function tripEstado(){ var e = leer('trip', {}); return {dia: e.dia || '', wa: e.wa || 0, waM: e.waM || 0, no: e.no || 0, visto: e.visto || 0, ult: e.ult || ''}; }
// Al informe diario solo van los toques a WhatsApp de La Olita (pedido de Francisco, 2/12). Las vistas quedan solo en GA4.
function tripContar(tipo, lugar){
  evento(tipo === 'vista' ? 'bramador_trip_vista' : 'bramador_trip_whatsapp', {lugar: lugar});
  if (tipo !== 'whatsapp') return;
  try { fetch(SB + '/rest/v1/rpc/sitio_trip_click', {method: 'POST', keepalive: true, headers: {'Content-Type': 'application/json', apikey: SB_KEY},
    body: JSON.stringify({p_tipo: tipo, p_lugar: lugar, p_via: null, p_disp: 'celu'})}).catch(function(){}); } catch(e){}
}
function tripVerano(){
  var g = partes(Date.now()), y = +g.year, hoy = Date.UTC(y, +g.month - 1, +g.day), ver = Date.UTC(y, 11, 21);
  var d = Math.round((ver - hoy) / 864e5);
  if (d > 0 && d <= 60) return 'Faltan ' + d + (d === 1 ? ' día' : ' días') + ' para el verano';
  if (d <= 0 || hoy < Date.UTC(y, 2, 21)) return 'Temporada de verano';
  return '';
}
var MES = 30 * 864e5;
function tripTocoWa(cual, lugar){
  var e = tripEstado(); e.no = 0;
  if (cual === 'm') { e.waM = Date.now(); guardar('trip', e); evento('bramador_miramar_whatsapp', {lugar: lugar}); }
  else { e.wa = Date.now(); guardar('trip', e); tripContar('whatsapp', lugar); }
}
// Cuál toca: rota casa Miramar → Mar y campo → fotos de Pedro (11/12); si ya consultó por un trip
// en los últimos 30 días, ese se saltea.
function tripToca(){
  var e = tripEstado(), ahora = Date.now(), orden = ['m', 'o', 'p'];
  var ok = {m: ahora - e.waM >= MES, o: ahora - e.wa >= MES, p: true};
  var k = orden.indexOf(e.ult);
  for (var n = 1; n <= 3; n++) { var c = orden[(k + n + 3) % 3]; if (ok[c]) return c; }
  return '';
}
function tripTarjeta(){
  var el = document.getElementById('tripBox'); if (!el) return;
  var e = tripEstado(), ahora = Date.now(), cual = e.ult || 'o';
  if (cual === 'p') { el.innerHTML = '<button class="pd-ban" type="button"><span class="pd-ban__fs">' + PD_FOTOS.map(function(f){ return '<img src="' + PD_IMG + f[0] + '-600.jpg" alt="" loading="lazy">'; }).join('') + '</span>' +
    '<span class="pd-ban__tx"><b>Fotografía de autor</b><small>Pedro Demarchi · el mar en tu pared</small></span><em>Ver</em></button>';
    el.querySelector('button').onclick = function(){ fotoAbrir('tarjeta'); }; return; }
  if (cual === 'm' ? ahora - e.waM < MES : ahora - e.wa < MES) cual = cual === 'm' ? 'o' : 'm';
  if (cual === 'm' ? ahora - e.waM < MES : ahora - e.wa < MES) { el.innerHTML = ''; return; }
  el.innerHTML = cual === 'm'
    ? '<button class="trip-ban" type="button"><img src="' + MIRA_IMG + 'aerea.jpg" alt="" width="58" height="58" loading="lazy"><span><b>Casa en Miramar</b><small>Para 8 a 10 · Las Lomas de Miramar</small></span><em>Ver</em></button>'
    : '<button class="trip-ban" type="button"><img src="' + TRIP_IMG + 'aerea-800.jpg" alt="" width="58" height="58" loading="lazy"><span><b>Escapada mar y campo</b><small>Chapadmalal · Escuela de Wingfoil × La Olita</small></span><em>Ver</em></button>';
  el.querySelector('button').onclick = function(){ tripAbrir('tarjeta', cual); };
}
function tripDebeMostrar(){
  if (!leer('bienv', false) || !leer('lead', false) || document.querySelector('.bienv')) return false;
  var ruta = (location.hash || '#/').replace(/^#\/?/, '').split('/')[0] || 'hoy';
  if (ruta !== 'hoy') return false;
  var e = tripEstado(), ahora = Date.now();
  if (e.dia === hoyISO()) return false;
  if (!tripToca()) return false;
  if (e.no >= 3 && ahora - e.visto < 7 * 864e5) return false;
  return true;
}
function tripAbrir(origen, cual){
  if (document.querySelector('.trip')) return;
  cual = cual || tripToca() || 'o';
  var e = tripEstado(); e.dia = hoyISO(); e.visto = Date.now(); e.ult = cual; guardar('trip', e);
  if (cual === 'p') { fotoAbrir(origen); return; }
  var lugar = origen === 'tarjeta' ? 'bramador_tarjeta' : 'bramador';
  if (cual === 'm') evento('bramador_miramar_vista', {lugar: lugar}); else tripContar('vista', lugar);
  var m = cual === 'm', base = m ? MIRA_IMG : TRIP_IMG, fotos = m ? MIRA_FOTOS : TRIP_FOTOS;
  var ver = tripVerano(), i = 0, timer = null;
  var el = document.createElement('div');
  el.className = 'trip' + (m ? ' trip--m' : ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', m ? 'Casa en Las Lomas de Miramar' : 'Escapada mar y campo a Chapadmalal');
  el.innerHTML = '<div class="trip__st">' +
    fotos.map(function(f, k){ return '<div class="trip__f' + (k ? '' : ' on') + '" style="background-image:url(' + base + f[0] + ')"></div>'; }).join('') +
    '<div class="trip__bar">' + fotos.map(function(_, k){ return '<i' + (k ? '' : ' class="va"') + '><b></b></i>'; }).join('') + '</div>' +
    (ver ? '<span class="trip__ver">' + ver + '</span>' : '') +
    '<button class="trip__zona trip__zona--izq" type="button" aria-label="Foto anterior"></button><button class="trip__zona trip__zona--der" type="button" aria-label="Foto siguiente"></button>' +
    '<button class="trip__x" type="button" data-cerrar aria-label="Cerrar">×</button>' +
    (m ? '<div class="trip__th">' + fotos.map(function(f, k){ return '<button type="button" data-i="' + k + '"' + (k ? '' : ' class="on"') + ' aria-label="' + f[1] + '"><img src="' + base + f[0] + '" alt=""></button>'; }).join('') + '</div>'
       : '<div class="trip__cap">' + fotos[0][1] + '</div>') + '</div>' +
    '<div class="trip__ho">' +
    (m ? '<div class="trip__lg">Escuela de Wingfoil recomienda</div>' +
         '<h2>Casa en Miramar<small>Las Lomas · alquiler temporario</small></h2>' +
         '<div class="trip__dat trip__dat--3"><div><strong>8-10</strong>personas</div><div><strong>4</strong>dormitorios</div><div><strong>3</strong>baños</div></div>' +
         '<div class="trip__chs"><span>A estrenar</span><span>Parque 3000 m²</span><span>Parrilla</span><span>Starlink</span><span>Mascotas</span></div>' +
         '<a class="trip__wa" href="' + MIRA_WA + '" target="_blank" rel="noopener">' + WA_ICO + '<span>WhatsApp a Vicky<small>223 542-8546</small></span></a>' +
         '<button class="trip__cr" type="button" data-otro>¿Son 2 a 4? Mirá las cabañas en Chapadmalal</button>'
       : '<div class="trip__lg"><img src="' + TRIP_IMG + 'la-olita-logo.png" alt="La Olita" width="34" height="34">Escuela de Wingfoil × La Olita</div>' +
         '<h2>Mar y campo<small>Escapada a Chapadmalal</small></h2>' +
         '<div class="trip__dat"><div><strong>Cabañas</strong>para 2, 3 o 4</div><div><strong>3 cuadras</strong>de Playa Cruz del Sur</div></div>' +
         '<div class="trip__chs"><span>Surf</span><span>Wingfoil</span><span>Surffoil</span><span>Kitesurf</span></div>' +
         '<a class="trip__wa" href="' + TRIP_WA + '" target="_blank" rel="noopener">' + WA_ICO + 'Consultar precios</a>' +
         '<button class="trip__cr" type="button" data-otro>¿Son 8 a 10? Mirá la casa en Miramar</button>') +
    '<button class="trip__no" type="button" data-cerrar>Ahora no</button></div>';
  document.body.appendChild(el);
  var fs = el.querySelectorAll('.trip__f'), bs = el.querySelectorAll('.trip__bar i'), cap = el.querySelector('.trip__cap'), ths = el.querySelectorAll('.trip__th button');
  function foto(n){
    i = (n + fs.length) % fs.length;
    fs.forEach(function(f, k){ f.classList.remove('on'); if (k === i) { void f.offsetWidth; f.classList.add('on'); } });
    bs.forEach(function(b, k){ b.className = k < i ? 'ya' : ''; }); void bs[i].offsetWidth; bs[i].className = 'va';
    if (cap) cap.textContent = fotos[i][1];
    ths.forEach(function(b, k){ b.classList.toggle('on', k === i); });
    if (ths[i]) try { ths[i].scrollIntoView({block: 'nearest', inline: 'center'}); } catch(e){}
  }
  timer = setInterval(function(){ foto(i + 1); }, 4200);
  el.querySelector('.trip__zona--izq').onclick = function(){ clearInterval(timer); foto(i - 1); };
  el.querySelector('.trip__zona--der').onclick = function(){ clearInterval(timer); foto(i + 1); };
  ths.forEach(function(b){ b.onclick = function(){ clearInterval(timer); foto(+b.getAttribute('data-i')); }; });
  var habia = document.activeElement;
  function quitar(){ clearInterval(timer); document.removeEventListener('keydown', tecla); el.remove(); }
  function cerrar(consulto){
    quitar();
    if (!consulto) { var s = tripEstado(); s.no++; guardar('trip', s); }
    tripTarjeta(); try { habia && habia.focus(); } catch(e){}
  }
  function tecla(ev){ if (ev.key === 'Escape') cerrar(false); }
  document.addEventListener('keydown', tecla);
  el.querySelectorAll('[data-cerrar]').forEach(function(b){ b.onclick = function(){ cerrar(false); }; });
  el.querySelector('[data-otro]').onclick = function(){ evento('bramador_trip_cambio', {a: m ? 'chapadmalal' : 'miramar'}); quitar(); tripAbrir(origen, m ? 'o' : 'm'); };
  el.querySelector('.trip__wa').onclick = function(){ tripTocoWa(cual, lugar); setTimeout(function(){ cerrar(true); }, 300); };
  el.tabIndex = -1; el.focus({preventScroll: true});
}
// ─────────────────────── FOTOGRAFÍA DE AUTOR (Pedro Demarchi) ───────────────────────
// 11/12 (Bramador 1.39), pedido por Francisco: promocionar la venta de fotos de Pedro Demarchi.
// Entra en la rotación del pop-up diario (Miramar → Mar y campo → Pedro); al cerrarlo queda su tarjeta en Hoy. WhatsApp de Pedro, con la foto elegida en el mensaje.
var PD_TEL = '5491123183320', PD_IMG = '/assets/img/trips/pedro/';
var PD_FOTOS = [['acantilado', 'Acantilados y mar verde'], ['atardecer', 'Atardecer sobre los acantilados'], ['ola', 'La ola, en blanco y negro']];
function pdWa(foto){ return 'https://wa.me/' + PD_TEL + '?text=' + encodeURIComponent(foto ? 'Hola Pedro, vi tus fotos en Bramador (Escuela de Wingfoil) y me interesa la foto “' + foto + '”.' : 'Hola Pedro, vi tus fotos en Bramador (Escuela de Wingfoil) y me interesa comprar una.'); }
function fotoAbrir(origen){
  if (document.querySelector('.trip')) return;
  evento('bramador_pedro_vista', {lugar: origen === 'tarjeta' ? 'bramador_tarjeta' : 'bramador'});
  var i = 0, timer = null, el = document.createElement('div'), n = PD_FOTOS.length;
  el.className = 'trip trip--pd'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Fotografía de autor, Pedro Demarchi');
  el.innerHTML = '<div class="pdv">' +
    PD_FOTOS.map(function(f, k){ return '<div class="pdv__f' + (k ? '' : ' on') + '"><img class="pdv__bg" src="' + PD_IMG + f[0] + '-600.jpg" alt=""><img class="pdv__img" src="' + PD_IMG + f[0] + '-xl.jpg" alt="' + f[1] + '"></div>'; }).join('') +
    '<div class="pdv__top"><img src="' + PD_IMG + 'pedro.jpg" alt=""><span>Pedro Demarchi<small>Fotografía de autor 📸</small></span><span class="pdv__n">1/' + n + '</span></div>' +
    '<button class="pdv__x" type="button" data-cerrar aria-label="Cerrar">×</button>' +
    '<div class="pdv__ui"><h2>Llevate el mar a casa<small class="pdv__t">' + PD_FOTOS[0][1] + ' · copia Fine Art</small></h2>' +
    '<div class="pdv__th">' + PD_FOTOS.map(function(f, k){ return '<button type="button" data-i="' + k + '"' + (k ? '' : ' class="on"') + ' aria-label="' + f[1] + '"><img src="' + PD_IMG + f[0] + '-600.jpg" alt=""></button>'; }).join('') + '</div>' +
    '<a class="trip__wa" href="' + pdWa(PD_FOTOS[0][1]) + '" target="_blank" rel="noopener">' + WA_ICO + '<span>Quiero esta foto<small>WhatsApp de Pedro</small></span></a>' +
    '<div class="pdv__acc"><a class="pdv__ig" href="https://www.instagram.com/pedroart.photo/" target="_blank" rel="noopener">@pedroart.photo</a><a class="pdv__ig" href="https://www.instagram.com/pitartstore/" target="_blank" rel="noopener">Tienda @pitartstore</a></div>' +
    '<span class="pdv__hint">Tocá la foto para verla sola · deslizá para ver otra</span></div></div>';
  document.body.appendChild(el);
  var v = el.querySelector('.pdv'), fs = el.querySelectorAll('.pdv__f'), ths = el.querySelectorAll('.pdv__th button'), wa = el.querySelector('.trip__wa');
  function foto(k){
    i = (k + n) % n;
    fs.forEach(function(f, j){ f.classList.toggle('on', j === i); });
    ths.forEach(function(b, j){ b.classList.toggle('on', j === i); });
    el.querySelector('.pdv__n').textContent = (i + 1) + '/' + n;
    el.querySelector('.pdv__t').textContent = PD_FOTOS[i][1] + ' · copia Fine Art';
    wa.href = pdWa(PD_FOTOS[i][1]);
  }
  function para(){ clearInterval(timer); }
  timer = setInterval(function(){ foto(i + 1); }, 5000);
  fs.forEach(function(f){ f.onclick = function(){ para(); v.classList.toggle('pdv--limpia'); }; });
  ths.forEach(function(b){ b.onclick = function(){ para(); foto(+b.getAttribute('data-i')); }; });
  var x0 = null;
  v.addEventListener('touchstart', function(e){ x0 = e.touches[0].clientX; }, {passive: true});
  v.addEventListener('touchend', function(e){ if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 45) { para(); foto(i + (dx < 0 ? 1 : -1)); } }, {passive: true});
  var habia = document.activeElement;
  function cerrar(){ para(); document.removeEventListener('keydown', tecla); el.remove(); tripTarjeta(); try { habia && habia.focus(); } catch(e){} }
  function tecla(ev){ if (ev.key === 'Escape') cerrar(); else if (ev.key === 'ArrowRight') { para(); foto(i + 1); } else if (ev.key === 'ArrowLeft') { para(); foto(i - 1); } }
  document.addEventListener('keydown', tecla);
  el.querySelectorAll('[data-cerrar]').forEach(function(b){ b.onclick = cerrar; });
  wa.onclick = function(){ evento('bramador_pedro_whatsapp', {foto: PD_FOTOS[i][1]}); setTimeout(cerrar, 300); };
  el.tabIndex = -1; el.focus({preventScroll: true});
}

function tripAlAbrir(){
  // ?pedro en la dirección abre las fotos de Pedro aunque hoy ya haya salido otro pop-up
  if (/[?&]pedro\b/.test(location.search)) { setTimeout(function(){ if (!document.querySelector('.bienv')) { history.replaceState(null, '', location.pathname + location.hash); fotoAbrir('link'); } }, 1200); return; }
  setTimeout(function(){ if (tripDebeMostrar()) tripAbrir('app'); }, 1800);
}

var NOVEDADES = [
  {v: '1.42', fecha: '19/12', cambios: ['La pantalla de Hoy ya no dice SALÍ, ESPERÁ ni HOY NO por el viento: mirás los nudos y decidís vos. Con tormenta eléctrica el aviso sigue.']},
  {v: '1.41', fecha: '11/12', cambios: ['Las fotos de Pedro Demarchi también se abren con un link directo, sin esperar el pop-up del día.']},
  {v: '1.40', fecha: '11/12', cambios: ['Las fotos de Pedro Demarchi ahora se ven a pantalla completa: tocá la foto para verla sola, deslizá para pasar a otra y cerrá con la X de arriba.']},
  {v: '1.39', fecha: '11/12', cambios: ['Nuevo: Fotografía de autor de Pedro Demarchi. Se suma a las escapadas que ves al abrir la app: mirá sus fotos del mar y pedí la tuya por WhatsApp.']},
  {v: '1.38', fecha: '9/12', cambios: ['Nuevo en Hoy: cuántos riders usan Bramador, y un gracias a cada uno por confiar en estos datos.']},
  {v: '1.37', fecha: '5/12', cambios: ['Nuevo: Casa en Las Lomas de Miramar, para 8 a 10. Se alterna con Mar y campo: un día ves una y al otro la otra.']},
  {v: '1.36', fecha: '3/12', cambios: ['El río: el cartel de viento arriba de la cámara ahora muestra el viento medido en el Náutico (el mismo de abajo). Si no hay dato medido, dice que es pronóstico.']},
  {v: '1.35', fecha: '3/12', cambios: ['Mi spot más directo: sacamos la tarjeta "En el spot ahora" para que veas el viento más rápido.']},
  {v: '1.34', fecha: '03/12', cambios: ['Nuevo: Escapada mar y campo a Chapadmalal con La Olita. Lo ves una vez por día al abrir Bramador y queda en Hoy.']},
  {v: '1.33', fecha: '29/11', cambios: ['Registro más seguro: ahora revisamos que el nombre y el mail sean reales para frenar los registros falsos.']},
  {v: '1.32', fecha: '20/11', cambios: ['Nuevo: Radar de tormentas. Sobre el mapa satelital del río ves la lluvia y las tormentas de las próximas 6 horas, los rayos que están cayendo y el viento moviéndose. Tocá play y mirá cómo avanza. Lo abrís desde Hoy.']},
  {v: '1.31', fecha: '19/11', cambios: ['La altura real del río, medida en San Fernando, contra la marea de la tabla. En Mi spot ves las dos curvas y la diferencia; en Hoy te avisa si hay bajante o río crecido por sudestada.']},
  {v: '1.30', fecha: '18/11', cambios: ['Temperatura del agua medida por satélite frente a cada spot, con el traje que conviene y si el agua se está calentando o enfriando. La ves en Hoy y en Mi spot.']},
  {v: '1.29', fecha: '17/11', cambios: ['Rayos en vivo: Bramador mira los rayos que detecta el satélite cada 20 segundos. Si caen a menos de 15 km de tu spot te dice que salgas del agua, y si una tormenta eléctrica se acerca te avisa cuánto falta.', 'En el mapa de Mi spot ves los rayos de la última media hora.']},
  {v: '1.28', fecha: '16/11', cambios: ['Nuevo en Hoy: botón Historia. Arma una imagen lista para Instagram o WhatsApp con la foto de tu spot, los nudos, las ráfagas y de dónde viene el viento.']},
  {v: '1.27', fecha: '13/11', cambios: ['Nuevo en Mi spot: mapa satelital con el viento medido en las estaciones de alrededor y, si viene más viento, la línea del frente acercándose a tu spot.']},
  {v: '1.26', fecha: '13/11', cambios: ['Las marcas que patrocinan Bramador ahora aparecen todas juntas en Hoy.', 'En El río queda una sola cámara de Perú Beach.', 'Las actualizaciones ya no muestran cartel ni aviso.']},
  {v: '1.25', fecha: '15/11', cambios: ['Nuevo: "El viento viene llegando". Si en los aeropuertos, el Pilote Norden o el Náutico ya sopla fuerte del lado de donde viene el viento, Bramador te avisa cuánto llega a tu spot y en cuántos minutos.', 'Cámaras ordenadas: la de La Pocho Bay ahora figura como Perú Beach, y la de Náutica como San Isidro.']},
  {v: '1.24', fecha: '14/11', cambios: ['Nueva cámara en El río: La Pocho Bay, en Acassuso. Y la del Paseo del Viento de La Lucila ahora tiene su nombre.']},
  {v: '1.23', fecha: '12/11', cambios: ['Reportes en el spot arreglados: ahora te toma la ubicación al toque y cuenta en toda la zona (hasta 3 km), también desde el Náutico y Puerto Tablas.']},
  {v: '1.22', fecha: '4/11', cambios: ['Ahora el aviso de "subió el viento" te llega aunque tengas Bramador cerrado. Activá los avisos en Más → Alertas.']},
  {v: '1.21', fecha: '4/11', cambios: ['En Hoy, si el Náutico está midiendo, el número grande es el viento medido de verdad, y el pronóstico queda chico al lado.', 'Si en tu spot sopla más (o menos) de lo pronosticado, Bramador te avisa al toque: lo mide el Náutico o lo cuentan los riders en el agua.', 'Nuevo botón en Mi spot: "📈 Subió el viento". Con un toque avisás a todos los que siguen ese spot.', 'Con la app abierta, el viento se revisa solo cada 2 minutos.']},
  {v: '1.20', fecha: '2/11', cambios: ['Arreglado: al cambiar de pantalla rápido ya no aparece de golpe otra pantalla ni texto de fondo.']},
  {v: '1.19', fecha: '2/11', cambios: ['¿Ya usás Bramador en el celular? En otro equipo entrás solo con tu mail.']},
  {v: '1.18', fecha: '31/10', cambios: ['Pronóstico más real: ahora el viento se calcula sobre el agua, río adentro, y no en la costa (ahí daba de menos).']},
  {v: '1.17', fecha: '31/10', cambios: ['Reportes en vivo más fáciles: ahora cuentan en toda la zona del spot (2 km) y, si estás en otro spot, te ofrece reportar ahí.']},
  {v: '1.16', fecha: '31/10', cambios: ['Arreglado: los reportes en vivo ya toman tu ubicación. Si no la encuentra, te aparece un botón para ubicarte.']},
  {v: '1.15', fecha: '28/10', cambios: ['Bramador te recuerda mejor: si ya dejaste tus datos, no te los vuelve a pedir.']},
  {v: '1.14', fecha: '28/10', cambios: ['Nuevo en Más: "Sé sponsor", para las marcas que quieran aparecer en Bramador.']},
  {v: '1.13', fecha: '28/10', cambios: ['Más marcas de alas para elegir en tu perfil.']},
  {v: '1.12', fecha: '28/10', cambios: ['Nuevo en Mi spot: contá cómo está el río con un toque (rachado, poca agua, mucha gente…) y mirá qué alas se están usando.', 'En tu perfil guardá tus alas una vez.']},
  {v: '1.11', fecha: '27/10', cambios: ['Nuevo en Más: preguntas frecuentes sobre Bramador.']},
  {v: '1.10', fecha: '26/10', cambios: ['Ráfagas a la vista: en Hoy y en Mi spot ves las rachas al lado del viento, hora por hora, y un aviso cuando está rachado.']},
  {v: '1.9', fecha: '26/10', cambios: ['Para entrar a Bramador te pedimos nombre, apellido y mail, una sola vez.']},
  {v: '1.8', fecha: '26/10', cambios: ['Ahora ves a qué hora sale y se pone el sol en el río, en Hoy y en Mi spot.']},
  {v: '1.7', fecha: '26/10', cambios: ['Nuevo en Mi spot: la curva de la marea con la altura de ahora y si está subiendo o bajando.']},
  {v: '1.6', fecha: '26/10', cambios: ['La brújula ahora marca con un triangulito rojo de dónde viene el viento, en vez de la flecha larga.']},
  {v: '1.5', fecha: '26/10', cambios: ['Bramador más simple: sacamos la sección Mapa. El pronóstico día por día, con clima, viento y mareas, está en Mi spot.']},
  {v: '1.4', fecha: '26/10', cambios: ['El calendario del mes en Mi spot ahora muestra el clima de cada día (sol, nubes, lluvia o tormenta) junto al viento.', 'El selector de días del mapa queda más limpio, sin íconos de clima.']},
  {v: '1.3', fecha: '26/10', cambios: ['Arreglado: al tocar play en Lluvia o Tormentas ahora se ven los colores hora por hora, también las lluvias débiles.', 'Arreglado: en Mi spot y en el mes, las flechas ahora apuntan hacia donde va el viento (si dice ENE, la flecha baja hacia el oeste-suroeste).']},
  {v: '1.2', fecha: '26/10', cambios: ['Nuevo en el mapa: botón Foto satelital y, abajo, el resumen del día con mareas, vientos, lluvias y temperaturas.', 'Mapa nuevo estilo Windy: todo el río pintado con la lluvia, las tormentas o el viento, y líneas que muestran cómo se mueve el viento. Tocá play y mirá cómo avanza.', 'El mapa arranca sobre el Río de la Plata y lo podés alejar hasta ver todo el país o el continente.']},
  {v: '1.1', fecha: '26/10', cambios: ['Ahora podés dejar tu mail en Tu perfil para enterarte de lo nuevo.', 'Bramador se actualiza sola: no hace falta bajarla de nuevo.']}
];
// Las actualizaciones entran en silencio: sin cartel ni notificación (pedido de
// Francisco, 13/11: muchos avisos molestan). La lista queda como historial.
function novedades(){
  var ultima = NOVEDADES[0], vista = leer('version', null);
  guardar('version', ultima.v);
  if (vista && vista !== ultima.v) evento('bramador_actualizada', {version: ultima.v});
}

window.addEventListener('hashchange', router);
if ('serviceWorker' in navigator) {
  var teniaVersion = !!navigator.serviceWorker.controller, recargada = false;
  // Cuando entra una versión nueva, la app se recarga sola una vez (sin reinstalar nada).
  navigator.serviceWorker.addEventListener('controllerchange', function(){
    if (!teniaVersion || recargada) return;
    recargada = true; location.reload();
  });
  window.addEventListener('load', function(){
    navigator.serviceWorker.register('/bramador/sw.js', {scope: '/bramador/'}).catch(function(){});
  });
}
// Control extra, aparte del service worker: al abrir la app (y al volver a ella) pregunta qué
// versión está publicada. Si es otra, borra lo guardado y recarga: el usuario no hace nada.
function buscarVersion(){
  fetch('/bramador/version.json?t=' + Date.now(), {cache: 'no-store'}).then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
    if (!d || !d.v || d.v === NOVEDADES[0].v) return;
    try { if (sessionStorage.getItem('bram_recargo') === d.v) return; sessionStorage.setItem('bram_recargo', d.v); } catch(e){}
    var pasos = [];
    if (navigator.serviceWorker) pasos.push(navigator.serviceWorker.getRegistration('/bramador/').then(function(reg){ return reg && reg.update(); }).catch(function(){}));
    if (window.caches) pasos.push(caches.keys().then(function(ks){ return Promise.all(ks.filter(function(k){ return k.indexOf('bramador-') === 0; }).map(function(k){ return caches.delete(k); })); }).catch(function(){}));
    Promise.all(pasos).then(function(){ location.reload(); });
  }).catch(function(){});
}
buscarVersion();
document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'visible') { buscarVersion(); tripAlAbrir(); } });
novedades();
bienvenida();
if (leer('lead', false) && !rider().ok) registrarRider().catch(function(){});
if (leer('bienv', false)) router();
sincronizarPush();
tripAlAbrir();
})();
