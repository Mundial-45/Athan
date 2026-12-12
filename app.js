(function () {
  'use strict';
  var PT = window.PrayerTimes, I = window.I18N, ADH = window.ADHKAR;
  var $ = function (id) { return document.getElementById(id); };
  var STORE = 'athan-v1', FIRED = 'athan-fired';

  // ---------- Estado ----------
  var DEF = { lang: null, place: null, method: 'mwl', asr: 'standard', highlats: 'angle', imsakMin: '', imsakShow: 'ramadan', cfajr: 18, cisha: 17, cishamin: 0,
    adj: {}, extra: [], hijri: 0, fmt: '24', notif: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, remind: 0, sound: 'chime', voice: 'athan_ma_1', voiceF: 'fajr_ma_1', al: {}, vol: 70, vib: true };
  var S = (function () {
    var s = {}; try { s = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) {}
    for (var k in DEF) if (s[k] === undefined) s[k] = DEF[k];
    if (s.lang && !I[s.lang]) s.lang = 'en'; // idioma retirado de la app
    return s;
  })();
  if (!Array.isArray(S.events)) S.events = [];
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} }

  // ---------- Idioma ----------
  function t(k, vars) {
    var s = (I[S.lang] && I[S.lang][k]) || I.es[k] || k;
    if (vars) for (var v in vars) s = s.replace('{' + v + '}', vars[v]);
    return s;
  }
  function loc() { return S.lang || 'es'; }
  var BASE = ['es', 'fr', 'en', 'ar']; // idiomas originales
  // Idioma para fechas y números: calendario gregoriano y cifras 0-9; inglés si el móvil no lo tiene
  function intlLoc() {
    var l = loc(); if (BASE.indexOf(l) >= 0) return l;
    return (Intl.DateTimeFormat.supportedLocalesOf([l]).length ? l : 'en') + '-u-ca-gregory-nu-latn';
  }
  function methodName(k) {
    var m = window.METHOD_NAMES[loc()];
    return (m && m[k]) || (loc() === 'es' ? PT.METHODS[k].name : window.METHOD_NAMES.en[k]);
  }
  function applyLang() {
    var l = loc();
    document.documentElement.lang = l; document.documentElement.dir = l === 'ar' || (I[l] && I[l]._rtl) ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i')); });
    document.querySelectorAll('[data-ph]').forEach(function (el) { el.placeholder = t(el.getAttribute('data-ph')); });
    buildSelects(); buildLists();
    if (window.AzkarUI && document.getElementById('tab-azkar').classList.contains('on')) window.AzkarUI.render();
  }

  // ---------- Zona horaria y cálculo ----------
  function tzOffset(tz, ref) {
    var parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ref);
    var v = {}; parts.forEach(function (p) { if (p.type !== 'literal') v[p.type] = parseInt(p.value, 10); });
    return (Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second) - Math.floor(ref.getTime() / 1000) * 1000) / 3600000;
  }
  function safeTz(ref, p) { p = p || S.place; if (window.HABOUS.gmt(p, ref)) return 0; try { return tzOffset(p.tz, ref); } catch (e) { return Math.round(p.lng / 15); } }
  function placeNow(p) { // fecha y hora decimal locales del lugar (por defecto, la ciudad predeterminada)
    var off = safeTz(new Date(), p), d = new Date(Date.now() + off * 3600e3);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 };
  }
  function addDays(o, n) { var d = new Date(Date.UTC(o.y, o.m - 1, o.d + n)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
  function ds(o) { return o.y + '-' + String(o.m).padStart(2, '0') + '-' + String(o.d).padStart(2, '0'); }

  function imsakMinutes(angle) {
    if (S.imsakMin !== '' && S.imsakMin != null && !isNaN(parseFloat(S.imsakMin))) return Math.max(0, parseFloat(S.imsakMin));
    var R = [[12, 20], [14, 15], [15, 10], [18, 5]], best = R[0];
    R.forEach(function (r) { if (Math.abs(r[0] - angle) < Math.abs(best[0] - angle)) best = r; });
    return best[1];
  }
  var KEYS = ['imsak', 'fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  // Ciudades: la predeterminada (S.place, S.method, S.adj) y las añadidas (S.extra).
  function cities() { return [{ place: S.place, method: S.method, adj: S.adj }].concat(S.extra); }
  function samePlace(a, b) { return Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lng - b.lng) < 0.01; }

  // Imsak: solo en Ramadán salvo que se elija «siempre» o «nunca» en Ajustes.
  function showImsak(o) { return S.imsakShow === 'always' || (S.imsakShow !== 'never' && hijriOf(o).month === 9); }
  // Jumu'a de cada ciudad: la elegida; si no, la de la hoja de la mezquita; si no, la del Dhuhr.
  function placeKey(p) { return p.name + '|' + Math.round(p.lat * 100) + '|' + Math.round(p.lng * 100); }
  function jumuaSet(p) { return (S.jumua || {})[placeKey(p)] || ''; }
  function jumuaFixed(p) { return jumuaSet(p) || (window.MOSQUE.matches(p) ? window.MOSQUE.jumua : ''); }
  function setJumua(p, v) { S.jumua = S.jumua || {}; if (v) S.jumua[placeKey(p)] = v; else delete S.jumua[placeKey(p)]; save(); renderAll(); }
  function jumuaText(n) { // n: ahora en la ciudad predeterminada
    var v = jumuaFixed(S.place);
    if (v) return fmt(parseInt(v.slice(0, 2), 10) + parseInt(v.slice(3), 10) / 60);
    var dow = new Date(Date.UTC(n.y, n.m - 1, n.d)).getUTCDay();
    return fmt(computeDay(addDays(n, (5 - dow + 7) % 7)).v.dhuhr);
  }
  function computeDay(o, c) {
    c = c || cities()[0];
    var P = c.place, method = c.method, adj = c.adj || {};
    var m = PT.METHODS[method] || PT.METHODS.mwl, fajrA = m.fajr, ishaA = m.isha, ishaMin = m.ishaMin || 0;
    if (method === 'custom') { fajrA = parseFloat(S.cfajr) || 18; ishaA = parseFloat(S.cisha) || 17; ishaMin = parseInt(S.cishamin, 10) || 0; }
    var tz = safeTz(new Date(Date.UTC(o.y, o.m - 1, o.d, 12)), P);
    var calc = function (lat, lng) {
      return PT.compute({ lat: lat, lng: lng, tz: tz, year: o.y, month: o.m, day: o.d, fajrAngle: fajrA, ishaAngle: ishaA,
        ishaMinutes: ishaMin, asr: S.asr, highLats: S.highlats });
    };
    var r = calc(P.lat, P.lng), source = null;
    // Marruecos con su método: manda la tabla oficial; lejos de una ciudad con tabla, se corrige el cálculo.
    var off = method === 'morocco' ? window.HABOUS.day(P, o) : null;
    if (off) {
      var ref = off.near ? null : calc(off.city.lat, off.city.lng), own = r;
      r = {};
      ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (k, i) {
        var h = off.min[i] / 60 + tz;
        r[k] = off.near ? h : own[k] + (h - ref[k]);
      });
      source = { near: off.near, city: off.city };
    }
    // Murillo de Río Leza: los horarios son los de la hoja de la mezquita, no los calculados.
    var table = window.MOSQUE.matches(P);
    if (table) {
      var sheet = window.MOSQUE.day(o.m, o.d); fajrA = 18; r = {};
      ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (k, i) { r[k] = (sheet[i] + (tz - 1) * 60) / 60; });
    }
    var v = {};
    KEYS.forEach(function (k) {
      var h = r[k]; if (k === 'imsak') h = NaN;
      if (h != null && !isNaN(h)) h += (parseInt(adj[k], 10) || 0) / 60;
      v[k] = h;
    });
    if (!isNaN(v.fajr)) v.imsak = v.fajr - imsakMinutes(fajrA) / 60 + (parseInt(adj.imsak, 10) || 0) / 60;
    if (!isNaN(v.maghrib) && !isNaN(v.fajr)) {
      var nl = ((v.fajr - v.maghrib) % 24 + 24) % 24;
      v.midnight = v.maghrib + nl / 2; v.lastthird = v.maghrib + 2 * nl / 3;
    }
    return { v: v, tz: tz, bad: isNaN(r.fajr) || isNaN(r.isha), source: source };
  }
  function habousNote(s) {
    if (!s) return '';
    var c = loc() === 'ar' ? s.city.ar : s.city.name;
    return s.near ? t('habous_official') + ' · ' + c : t('habous_approx', { c: c });
  }
  function mosqueNote() { return window.MOSQUE.note[loc()] || window.MOSQUE.note.en; }
  function fmt(h) {
    if (h == null || isNaN(h)) return '--:--';
    var m = Math.round(h * 60); m = ((m % 1440) + 1440) % 1440;
    var hh = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
    if (S.fmt === '12') { var ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12; return hh + ':' + mm + ' ' + ap; }
    return String(hh).padStart(2, '0') + ':' + mm;
  }
  function fmtDate(o, opts) {
    var date = new Date(Date.UTC(o.y, o.m - 1, o.d, 12)), f = Object.assign({ timeZone: 'UTC' }, opts);
    var s = new Intl.DateTimeFormat(intlLoc(), f).format(date);
    // sin los datos del idioma, algunos navegadores escriben «M12»: mejor en inglés
    return /\bM\d\d\b/.test(s) ? new Intl.DateTimeFormat('en', f).format(date) : s;
  }
  // Fecha hijri con los avistamientos anunciados por Arabia Saudí (API de AlAdhan, método HJCoSA).
  // Se guarda la diferencia en días con el calendario Umm al-Qura; sin red se usa este último.
  var HSTORE = 'athan-hijri', hBusy = {};
  var H = (function () { try { return JSON.parse(localStorage.getItem(HSTORE) || '{}') || {}; } catch (e) { return {}; } })();
  function uaqParts(date) {
    var v = {};
    new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' })
      .formatToParts(date).forEach(function (p) { v[p.type] = parseInt(p.value, 10); });
    return v;
  }
  function hijriOffsets(rows) {
    var off = {};
    rows.forEach(function (r) {
      var g = r.gregorian.date.split('-'), h = r.hijri; // DD-MM-YYYY
      var steps = [0, 1, -1, 2, -2];
      for (var i = 0; i < steps.length; i++) {
        var p = uaqParts(new Date(Date.UTC(+g[2], +g[1] - 1, +g[0] + steps[i], 12)));
        if (p.day === +h.day && p.month === +h.month.number) { off[+g[0]] = steps[i]; break; }
      }
    });
    return off;
  }
  function hijriMonth(y, m) {
    var key = y + '-' + m;
    if (hBusy[key]) return;
    hBusy[key] = true;
    fetch('https://api.aladhan.com/v1/gToHCalendar/' + m + '/' + y + '?calendarMethod=HJCoSA')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        H[key] = { at: Date.now(), off: hijriOffsets(d.data) };
        try { localStorage.setItem(HSTORE, JSON.stringify(H)); } catch (e) {}
        hBusy[key] = false; renderAll();
      })
      .catch(function () { setTimeout(function () { hBusy[key] = false; }, 600000); }); // reintentar en 10 min
  }
  // Mes actual y siguiente. Se vuelve a pedir cada semana y, a fin o principio de mes hijri, cada 6 horas.
  function refreshHijri() {
    if (!S.place) return;
    var n = placeNow(), day;
    try { day = uaqParts(new Date(Date.UTC(n.y, n.m - 1, n.d, 12))).day; } catch (e) { return; }
    var maxAge = (day >= 28 || day <= 2 ? 6 : 7 * 24) * 3600e3;
    var next = addDays({ y: n.y, m: n.m, d: 1 }, 32);
    [[n.y, n.m], [next.y, next.m]].forEach(function (ym) {
      var c = H[ym[0] + '-' + ym[1]];
      if (!c || Date.now() - c.at > maxAge) hijriMonth(ym[0], ym[1]);
    });
  }
  function hijriOf(o, place) {
    var official = window.HABOUS.hijri(place || S.place, o, parseInt(S.hijri, 10) || 0, uaqParts);
    if (official) return official;
    var c = H[o.y + '-' + o.m], sight = (c && c.off && c.off[o.d]) || 0;
    return uaqParts(new Date(Date.UTC(o.y, o.m - 1, o.d + sight + (parseInt(S.hijri, 10) || 0), 12)));
  }
  function hijriName(m) { return (window.HIJRI_MONTHS[loc()] || window.HIJRI_MONTHS.en)[m - 1]; }
  function fmtHijri(o) {
    try {
      var p = hijriOf(o);
      var l = loc(), month = hijriName(p.month);
      if (l === 'es') return p.day + ' de ' + month + ' de ' + p.year + ' AH';
      if (l === 'en') return month + ' ' + p.day + ', ' + p.year + ' AH';
      return p.day + ' ' + month + ' ' + p.year + (l === 'ar' || (I[l] && I[l]._rtl) ? ' هـ' : ' AH');
    } catch (e) { return ''; }
  }

  // ---------- País → método ----------
  var COUNTRY_METHOD = { FR: 'france', BE: 'france', MA: 'morocco', DZ: 'ministry', TN: 'tunisia', TR: 'diyanet',
    SA: 'ummqura', YE: 'ummqura', AE: 'dubai', QA: 'qatar', BH: 'gulf', OM: 'gulf', KW: 'kuwait',
    EG: 'egypt', SD: 'egypt', SY: 'egypt', IQ: 'egypt', JO: 'egypt', LB: 'egypt', PS: 'egypt', LY: 'egypt',
    PK: 'karachi', IN: 'karachi', BD: 'karachi', AF: 'karachi', MY: 'jakim', BN: 'jakim', SG: 'singapore', ID: 'indonesia',
    IR: 'tehran', RU: 'russia', US: 'isna', CA: 'isna' };
  var TZ_CC = { 'Europe/Paris': 'FR', 'Europe/Brussels': 'BE', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ', 'Africa/Tunis': 'TN', 'Europe/Istanbul': 'TR',
    'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Africa/Cairo': 'EG', 'Asia/Karachi': 'PK', 'Asia/Kolkata': 'IN',
    'Asia/Dhaka': 'BD', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Singapore': 'SG', 'Asia/Jakarta': 'ID', 'Asia/Tehran': 'IR', 'Europe/Moscow': 'RU',
    'America/New_York': 'US', 'America/Chicago': 'US', 'America/Los_Angeles': 'US', 'America/Toronto': 'CA' };
  function defaultMethod(p) { var cc = p.cc || TZ_CC[p.tz]; return (cc && COUNTRY_METHOD[cc]) || 'mwl'; }

  // ---------- Bienvenida ----------
  var pending = null, adding = false;
  function showOnb(step) {
    $('onb').classList.remove('hidden');
    $('step-lang').classList.toggle('hidden', step !== 'lang');
    $('step-city').classList.toggle('hidden', step !== 'city');
    $('confirm').classList.add('hidden'); $('results-list').textContent = '';
    $('btnOnbCancel').classList.toggle('hidden', !S.place);
    if (step === 'city') setTimeout(function () { $('q').focus(); }, 50);
  }
  Object.keys(I).forEach(function (k) {
    var b = document.createElement('button'); b.textContent = I[k]._name; if (k === 'ar') b.className = 'ar';
    b.addEventListener('click', function () { S.lang = k; save(); applyLang(); showOnb('city'); });
    $('lang-buttons').appendChild(b);
  });
  $('btnOnbCancel').addEventListener('click', function () { $('onb').classList.add('hidden'); });

  function search() {
    var q = $('q').value.trim(); if (!q) return;
    var ul = $('results-list'); ul.textContent = ''; $('confirm').classList.add('hidden');
    var li = document.createElement('li'); li.textContent = t('searching'); ul.appendChild(li);
    fetch('https://geocoding-api.open-meteo.com/v1/search?count=8&format=json&language=' + (BASE.concat('de', 'it', 'pt', 'ru', 'tr').indexOf(loc()) >= 0 ? loc() : 'en') + '&name=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        ul.textContent = '';
        if (!d.results || !d.results.length) { var n = document.createElement('li'); n.textContent = t('no_results'); ul.appendChild(n); return; }
        d.results.forEach(function (r) {
          var li = document.createElement('li');
          var name = document.createElement('span'); name.className = 'place'; name.textContent = r.name;
          var meta = document.createElement('span'); meta.className = 'meta'; meta.textContent = ' · ' + [r.admin1, r.country].filter(Boolean).join(', ');
          li.appendChild(name); li.appendChild(meta);
          li.addEventListener('click', function () {
            pick({ name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lng: r.longitude, tz: r.timezone, cc: r.country_code });
          });
          ul.appendChild(li);
        });
      })
      .catch(function () { ul.textContent = ''; var n = document.createElement('li'); n.textContent = t('search_fail'); ul.appendChild(n); });
  }
  $('btnSearch').addEventListener('click', search);
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter') search(); });
  $('btnGeo').addEventListener('click', function () {
    if (!navigator.geolocation) return alert(t('geo_fail'));
    navigator.geolocation.getCurrentPosition(function (p) {
      pick({ name: t('my_location'), region: p.coords.latitude.toFixed(3) + ', ' + p.coords.longitude.toFixed(3), lat: p.coords.latitude, lng: p.coords.longitude,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone, cc: null });
    }, function () { alert(t('geo_fail')); });
  });
  function pick(p) {
    pending = p; $('results-list').textContent = '';
    $('c-name').textContent = p.name; $('c-meta').textContent = p.region + ' · ' + p.tz;
    $('c-method').textContent = window.MOSQUE.matches(p) ? t('imam_method') : methodName(defaultMethod(p));
    $('btnStart').textContent = t(adding ? 'add_city' : 'start');
    $('confirm').classList.remove('hidden');
  }
  $('btnStart').addEventListener('click', function () {
    if (adding && S.place) {
      var found = -1; cities().forEach(function (c, i) { if (samePlace(c.place, pending)) found = i; });
      if (found < 0) { S.extra.push({ place: pending, method: defaultMethod(pending), adj: {} }); found = S.extra.length; }
      viewCity = found;
    } else {
      S.place = pending; S.method = defaultMethod(pending); viewCity = 0;
      S.extra = S.extra.filter(function (c) { return !samePlace(c.place, pending); });
    }
    save(); $('onb').classList.add('hidden'); viewDay = null; renderAll();
  });

  // ---------- Pestañas ----------
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      document.querySelectorAll('.tab').forEach(function (x) { x.classList.toggle('on', x.id === 'tab-' + b.getAttribute('data-tab')); });
      window.scrollTo(0, 0);
      compassTab(b.getAttribute('data-tab') === 'qibla');
      renderCalendar();
      if (b.getAttribute('data-tab') === 'azkar' && window.AzkarUI) window.AzkarUI.open();
      navPush();
      fitSoon();
    });
  });

  // ---------- Botón atrás: navega dentro de la app (pestaña, subpestaña de Ajustes, carpetas de Azkar) ----------
  var restoring = false;
  function navState() {
    var tb = document.querySelector('.tabs button.on'), sb = document.querySelector('#s-tabs button.on');
    return { tab: tb ? tb.getAttribute('data-tab') : 'home', s: sb ? sb.getAttribute('data-s') : null, az: window.AzkarUI ? window.AzkarUI.path() : [] };
  }
  function navPush() {
    if (restoring) return;
    var st = navState();
    try { if (JSON.stringify(history.state) !== JSON.stringify(st)) history.pushState(st, ''); } catch (e) {}
  }
  window.athanNavPush = navPush;
  try { history.replaceState(navState(), ''); } catch (e) {}
  window.addEventListener('popstate', function (ev) {
    var st = ev.state || { tab: 'home', s: null, az: [] };
    restoring = true;
    try {
      var tb = document.querySelector('.tabs button[data-tab="' + st.tab + '"]');
      if (tb) tb.click();
      var sb = st.s && document.querySelector('#s-tabs button[data-s="' + st.s + '"]');
      if (sb) sb.click();
      if (st.tab === 'azkar' && window.AzkarUI) window.AzkarUI.setPath(st.az || []);
    } finally { restoring = false; }
  });


  // ---------- Inicio, Horarios y Qibla: sin scroll, el contenido se ajusta a la pantalla ----------
  var fitBusy = false, fitQueued = false;
  function fitRun() {
    fitQueued = false; fitBusy = true;
    try {
      var root = document.documentElement, on = document.querySelector('.tab.on');
      var name = on ? on.id.replace('tab-', '') : '', isFit = name === 'home' || name === 'times' || name === 'qibla';
      document.querySelectorAll('.tab').forEach(function (x) { x.style.transform = ''; x.style.transformOrigin = ''; x.style.width = ''; x.style.height = ''; });
      var cw = document.querySelector('.compass-wrap'); if (cw) cw.style.maxWidth = '';
      root.classList.toggle('fit', isFit);
      if (!isFit) return;
      var nav = document.querySelector('.tabs');
      var avail = Math.floor((window.innerHeight || root.clientHeight) - (nav ? nav.offsetHeight : 0));
      if (avail < 100) return;
      var s = 1, MIN = 0.5, MAX = 1.6, h;
      // Se mide a su ancho/escala y se reduce o amplía con transform (igual en todos los navegadores, también iPhone).
      function measure() {
        on.style.transformOrigin = '0 0'; on.style.width = (100 / s) + '%'; on.style.height = 'auto';
        if (name === 'qibla' && cw) cw.style.maxWidth = Math.round(avail / s * 0.5) + 'px';
        return on.offsetHeight * s; // alto visible
      }
      for (var i = 0; i < 8; i++) {
        h = measure();
        var ns = Math.max(MIN, Math.min(MAX, s * Math.pow(avail / Math.max(1, h), 0.9)));
        if (Math.abs(ns - s) < 0.004) { s = ns; break; }
        s = ns;
      }
      h = measure();
      for (var j = 0; j < 8 && h > avail + 0.5 && s > MIN; j++) { s = Math.max(MIN, s * avail / h * 0.995); h = measure(); }
      on.style.height = (avail / s) + 'px';
      on.style.transform = 'scale(' + s + ')';
      window.scrollTo(0, 0);
    } catch (err) { /* sin ajuste: se queda con scroll normal */ }
    fitBusy = false;
  }
  function fitSoon() { if (fitBusy || fitQueued) return; fitQueued = true; requestAnimationFrame(fitRun); }
  window.athanFit = fitSoon;
  window.addEventListener('resize', fitSoon);
  window.addEventListener('orientationchange', fitSoon);
  window.addEventListener('load', fitSoon);
  window.addEventListener('pageshow', fitSoon);
  document.addEventListener('visibilitychange', fitSoon);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSoon);
  document.querySelectorAll('.tab').forEach(function (x) {
    new MutationObserver(fitSoon).observe(x, { childList: true, subtree: true, characterData: true });
  });
  new MutationObserver(fitSoon).observe($('h-ramadan'), { attributes: true, attributeFilter: ['class', 'style'] });

  // ---------- Inicio ----------
  var NEXT = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  // Aviso de una línea: ayunos recomendados de mañana y fechas cercanas.
  function homeNote(n) {
    var ev = eventsFrom(n, 31), name = function (e) { return t(e.key); }, i, e;
    for (i = 0; i < ev.length && ev[i].i === 0; i++)
      if (ev[i].eid || ev[i].key === 'mus_ramadan') return t('today') + ': ' + name(ev[i]);
    var tom = addDays(n, 1), h = hijriOf(tom), fast = function (x) { return t('rem_fast').replace('{x}', x); };
    for (i = 0; i < ev.length; i++) {
      e = ev[i];
      if (e.i === 1) return e.key === 'mus_ashura' || e.key === 'mus_arafat' ? fast(name(e)) : t('tomorrow') + ': ' + name(e);
    }
    // No se ayuna voluntariamente en Ramadán (ya es obligatorio), en los dos Aíd ni en los días de tashriq.
    var noFast = h.month === 9 || (h.month === 10 && h.day === 1) || (h.month === 12 && h.day >= 10 && h.day <= 13);
    if (!noFast) {
      if (h.month === 1 && h.day === 9) return fast("Tasu'a");
      if (h.day === 13) return t('rem_white_start');
      if (h.day === 14 || h.day === 15) return t('rem_white').replace('{n}', h.day);
      var wd = new Date(Date.UTC(tom.y, tom.m - 1, tom.d)).getUTCDay();
      if (wd === 1 || wd === 4) return fast(fmtDate(tom, { weekday: 'long' }));
    }
    for (i = 0; i < ev.length; i++) {
      e = ev[i];
      if (e.key !== 'mus_ramadan' && e.i > 1 && e.i <= 10) return name(e) + ' ' + inDaysText(e.i);
    }
    return '';
  }

  function renderHome() {
    if (!S.place) return;
    var n = placeNow(), today = computeDay(n);
    $('h-city').textContent = S.place.name;
    var hj = fmtHijri(n);
    var note = homeNote(n);
    note = note.charAt(0).toLocaleUpperCase(intlLoc()) + note.slice(1);
    $('h-note').textContent = note;
    $('h-note').classList.toggle('hidden', !note);
    $('brand-name').classList.toggle('hidden', !!note);
    $('h-dates').textContent = fmtDate(n, { weekday: 'long', day: 'numeric', month: 'long' }) + (hj ? ' · ' + hj : '');
    $('h-jumua').textContent = t('jumua') + ' · ' + jumuaText(n);
    var found = null, prev = null;
    for (var i = 0; i < NEXT.length; i++) {
      var v = today.v[NEXT[i]]; if (v == null || isNaN(v)) continue;
      if (v > n.h) { found = { k: NEXT[i], h: v, add: 0 }; break; }
      prev = v;
    }
    if (!found) { var tm = computeDay(addDays(n, 1)); found = { k: 'fajr', h: tm.v.fajr, add: 24 }; }
    var left = Math.max(0, Math.round((found.h + found.add - n.h) * 60));
    $('n-name').textContent = t(found.k) + (found.add ? ' · ' + t('tomorrow') : '');
    $('n-time').textContent = fmt(found.h);
    $('n-left').textContent = leftText(Math.floor(left / 60), left % 60);
    var start = prev != null ? prev : (found.add ? today.v.isha : found.h - 5);
    var span = found.h + found.add - start; if (span <= 0) span += 24;
    $('n-bar').style.width = Math.max(0, Math.min(100, (n.h - start) / span * 100)) + '%';
    renderStrip(found.add ? computeDay(addDays(n, 1)) : today, found.k);
    renderRamadan(n);
    renderZikr();
  }
  // Las cinco oraciones; tras Isha ya son las de mañana.
  function renderStrip(day, next) {
    var box = $('h-prayers'); box.textContent = '';
    ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (k) {
      var c = el('div', null, k === next ? 'next' : '');
      c.appendChild(el('span', t(k))); c.appendChild(el('b', fmt(day.v[k])));
      box.appendChild(c);
    });
  }
  // Cuenta atrás hasta Ramadán; durante el mes, el día en que estamos.
  var ramKey = '', ramHit = null;
  function renderRamadan(n) {
    var key = n.y + '-' + n.m + '-' + n.d + '-' + (S.hijri || 0), i = 0, h = hijriOf(n);
    if (h.month !== 9 && key !== ramKey) { while (i < 400 && hijriOf(addDays(n, i)).month !== 9) i++; ramKey = key; ramHit = { i: i, y: hijriOf(addDays(n, i)).year }; }
    var during = h.month === 9;
    var m = hijriName(9);
    $('r-name').textContent = m.charAt(0).toLocaleUpperCase(intlLoc()) + m.slice(1) + ' ' + (during ? h.year : ramHit.y);
    $('r-when').textContent = during ? h.day + ' ' + hijriName(9) : inDaysText(ramHit.i);
  }

  // ---------- Zikr (cambia solo cada 15 s; ‹ › o tocar para cambiar; en árabe y transliterado) ----------
  var zPos = 0, zBase = Math.floor(Date.now() / 1000) % ADH.length, zTimer = null, zGhostFor = '';
  function zIndex() { return (((zBase + zPos * 7) % ADH.length) + ADH.length) % ADH.length; }
  function zLabel(z) {
    var s = z.src, label;
    if (s[0] === 'q') label = t('src_quran') + ' ' + s[1];
    else label = s.slice(1).map(function (x) { return t('src_' + x); }).join(' · ');
    var tl = z[loc()] ? loc() : 'en';
    if (z.by && z.by[tl]) label += ' · ' + z.by[tl];
    return label;
  }
  function zFill(p, z) { $(p + '-ar').textContent = z.ar; $(p + '-lat').textContent = loc() === 'ar' ? '' : (z.lat || ''); $(p + '-src').textContent = zLabel(z); }
  function renderZikr() {
    var z = ADH[zIndex()];
    zFill('z', z);
    // El espacio lo marca el texto más largo, para que la tarjeta no cambie de tamaño al rotar.
    if (zGhostFor !== loc()) {
      zGhostFor = loc();
      var big = ADH.reduce(function (m, x) { return (x.ar.length * 1.6 + (x.lat || '').length) > (m.ar.length * 1.6 + (m.lat || '').length) ? x : m; }, ADH[0]);
      zFill('zg', big);
    }
  }
  function zMove(k) { zPos += k; renderZikr(); zRestart(); }
  function zRestart() { clearInterval(zTimer); zTimer = setInterval(function () { if (!document.hidden && $('tab-home').classList.contains('on')) { zPos++; renderZikr(); } }, 15000); }
  $('zikr').addEventListener('click', function (e) { if (e.target.closest('.znav')) return; zMove(1); });
  $('z-prev').addEventListener('click', function () { zMove(-1); });
  $('z-next').addEventListener('click', function () { zMove(1); });
  zRestart();

  // ---------- Horarios ----------
  var viewDay = null, PROWS = [['imsak', 'إمساك', 1], ['fajr', 'الفجر'], ['sunrise', 'الشروق', 1], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء'],
    ['midnight', 'منتصف الليل', 1], ['lastthird', 'الثلث الأخير', 1]];
  var viewCity = 0, shownDay = null;
  function renderCityBar(list) {
    $('citybar').classList.toggle('hidden', list.length < 2);
    $('city-name').textContent = list[viewCity].place.name;
    var dots = $('city-dots'); dots.textContent = '';
    list.forEach(function (c, i) {
      var d = el('button', null, i === viewCity ? 'on' : ''); d.type = 'button'; d.setAttribute('aria-label', c.place.name);
      d.addEventListener('click', function () { moveCity(i - viewCity); });
      dots.appendChild(d);
    });
  }
  function moveCity(k) {
    var i = Math.max(0, Math.min(cities().length - 1, viewCity + k));
    if (i === viewCity) return;
    viewCity = i; renderTimes();
    var p = $('plist'); p.classList.remove('from-left', 'from-right'); void p.offsetWidth;
    p.classList.add((k > 0) === (document.documentElement.dir !== 'rtl') ? 'from-right' : 'from-left');
  }
  (function () { // deslizar de un lado a otro cambia de ciudad
    var x = null, y = 0, box = $('tab-times');
    box.addEventListener('touchstart', function (e) { x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (x === null) return;
      var dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; x = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
      moveCity((dx < 0 ? 1 : -1) * (document.documentElement.dir === 'rtl' ? -1 : 1));
    }, { passive: true });
  })();

  function renderTimes() {
    if (!S.place) return;
    var list = cities(); if (viewCity >= list.length) viewCity = 0;
    var c = list[viewCity], P = c.place, n = placeNow(P), day = viewDay || { y: n.y, m: n.m, d: n.d };
    shownDay = day; renderCityBar(list);
    var r = computeDay(day, c), isToday = ds(day) === ds(n);
    $('dLabel').innerHTML = ''; var b = document.createElement('b'); b.textContent = fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' });
    var sp = document.createElement('span'); sp.textContent = fmtHijri(day); $('dLabel').appendChild(b); $('dLabel').appendChild(sp);
    $('mosque-note').textContent = window.MOSQUE.matches(P) ? mosqueNote() : habousNote(r.source);
    var box = $('plist'); box.textContent = '';
    var nextKey = null;
    if (isToday) for (var i = 0; i < NEXT.length; i++) { var v = r.v[NEXT[i]]; if (v != null && !isNaN(v) && v > n.h) { nextKey = NEXT[i]; break; } }
    var passed = true;
    var imsak = showImsak(day), night = null;
    PROWS.forEach(function (p) {
      if (p[0] === 'imsak' && !imsak) return;
      if (p[0] === 'midnight' || p[0] === 'lastthird') { // las dos en la misma línea
        if (!night) { night = el('div', null, 'prow minor night'); box.appendChild(night); }
        var cell = el('div', null, 'cell'); cell.appendChild(el('b', t(p[0])));
        if (loc() !== 'ar') { var ar = el('span', p[1], 'ar'); ar.lang = 'ar'; cell.appendChild(ar); }
        cell.appendChild(el('div', fmt(r.v[p[0]]), 'tm')); night.appendChild(cell); return;
      }
      var row = document.createElement('div'); row.className = 'prow' + (p[2] ? ' minor' : '');
      if (isToday && NEXT.indexOf(p[0]) >= 0) { if (p[0] === nextKey) { row.classList.add('now'); passed = false; } else if (passed) row.classList.add('past'); }
      var nm = document.createElement('div'); nm.className = 'nm';
      var bb = document.createElement('b'); bb.textContent = t(p[0]); nm.appendChild(bb);
      if (loc() !== 'ar') { var a = document.createElement('span'); a.className = 'ar'; a.lang = 'ar'; a.textContent = p[1]; nm.appendChild(a); }
      var tm = document.createElement('div'); tm.className = 'tm'; tm.textContent = fmt(r.v[p[0]]);
      var bell = viewCity === 0 && KEYS.indexOf(p[0]) >= 0 ? modeButton(p[0]) : el('span');
      row.appendChild(nm); row.appendChild(bell); row.appendChild(tm); box.appendChild(row);
    });
    $('qibla').textContent = t('qibla') + ': ' + t('qibla_txt', { n: PT.qibla(P.lat, P.lng).toFixed(1) });
    $('tzinfo').textContent = t('tz_txt', { tz: P.tz, off: (r.tz >= 0 ? '+' : '') + r.tz });
    $('latwarn').textContent = t('warn_lat'); $('latwarn').classList.toggle('hidden', !r.bad);
    $('btnToday').classList.toggle('hidden', isToday);
  }
  $('dPrev').addEventListener('click', function () { viewDay = addDays(shownDay, -1); renderTimes(); });
  $('dNext').addEventListener('click', function () { viewDay = addDays(shownDay, 1); renderTimes(); });
  $('btnToday').addEventListener('click', function () { viewDay = null; renderTimes(); });

  // ---------- Tabla del mes en imagen, como las hojas de la mezquita ----------
  function cap(x) { return x.charAt(0).toLocaleUpperCase(intlLoc()) + x.slice(1); }
  function two(n) { return String(n).padStart(2, '0'); }
  // Como en las hojas: reloj de 12 horas sin AM/PM.
  function sheetTime(h) {
    if (h == null || isNaN(h)) return '--:--';
    var m = ((Math.round(h * 60) % 1440) + 1440) % 1440;
    return two(Math.floor(m / 60) % 12 || 12) + ':' + two(m % 60);
  }
  function drawSheet(c, y, mo) {
    var W = 595, H = 842, S2 = 2.5, rtl = loc() === 'ar';
    var cv = document.createElement('canvas'); cv.width = W * S2; cv.height = H * S2;
    var g = cv.getContext('2d'); g.scale(S2, S2); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.direction = rtl ? 'rtl' : 'ltr'; g.textBaseline = 'middle';
    function text(str, x, yy, size, color, max, align) {
      g.fillStyle = color || '#000'; g.textAlign = align || 'center';
      do { g.font = 'bold ' + size + 'px "Times New Roman", Tinos, "Liberation Serif", serif'; size -= .5; } while (max && size > 6 && g.measureText(str).width > max);
      g.fillText(str, x, yy);
    }
    var days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), rows = [], months = [], prev = 0;
    for (var d = 1; d <= days; d++) {
      var o = { y: y, m: mo, d: d }, hj = hijriOf(o, c.place);
      if (hj.month !== prev) { prev = hj.month; months.push(cap(hijriName(hj.month)) + ' ' + hj.year); rows.push({ head: cap(hijriName(hj.month)) }); }
      var v = computeDay(o, c).v;
      rows.push({ cells: [two(d), two(hj.day), cap(fmtDate(o, { weekday: 'long' }))].concat(['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map(function (k) { return sheetTime(v[k]); })) });
    }
    var month = cap(fmtDate({ y: y, m: mo, d: 1 }, { month: 'long' }));
    text(mosqueTitle(c.place), W / 2, 34, 20, '#000', 535);
    text(month + ' ' + y, W / 2, 76, 40, '#000', 535);
    text(months.join(' – '), W / 2, 118, 24, '#000', 535);
    var widths = [52, 80, 68, 47, 52, 48, 44, 58, 44], total = widths.reduce(function (a, b) { return a + b; }), x = 30, cols = widths.map(function (w) {
      w = w * 535 / total; var col = { x: rtl ? W - x - w : x, w: w }; x += w; return col;
    });
    var rh = Math.min(19, 645 / rows.length), top = 145, n = 0;
    var names = [t('fajr'), loc() === 'ar' ? 'الشروق' : loc() === 'ru' ? t('sunrise') : 'Shuruq', t('dhuhr'), t('asr'), t('maghrib'), t('isha')];
    rows.forEach(function (r, i) {
      var yy = top + i * rh, mid = yy + rh / 2 + .5;
      if (r.head) { g.fillStyle = '#9bbb59'; g.fillRect(30, yy, 535, rh); n = 0; }
      else if (n++ % 2) { g.fillStyle = '#e4e4e4'; g.fillRect(30, yy, 535, rh); }
      (r.head ? [month, r.head, t('pdf_day')].concat(names) : r.cells).forEach(function (s, k) {
        var col = cols[k], left = k === 2;
        text(s, left ? (rtl ? col.x + col.w - 3 : col.x + 3) : col.x + col.w / 2, mid, 12, '#000', col.w - 3, left ? (rtl ? 'right' : 'left') : 'center');
      });
    });
    var j = jumuaFixed(c.place);
    var label = loc() === 'ar' || loc() === 'ru' ? t('jumua') : "Khutbatul Jumu'a";
    text(label + (j ? ' ' + j + (loc() === 'es' ? ' h.' : '') : ': ' + t('dhuhr')), W / 2, Math.min(815, top + rows.length * rh + 28), 14, '#c00000', 535);
    return cv;
  }
  var sheet = null; // la imagen del mes elegido, ya dibujada para que compartir sea inmediato
  function makeSheet(y, mo) {
    var c = cities()[viewCity] || cities()[0], url = drawSheet(c, y, mo).toDataURL('image/png');
    var bin = atob(url.split(',')[1]), data = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    var name = 'Athan ' + c.place.name.replace(/[^\p{L}\p{N} -]/gu, ' ') + ' ' + y + '-' + two(mo) + '.png';
    return new File([data], name, { type: 'image/png' });
  }
  function closePdf() { $('pdfdlg').classList.add('hidden'); sheet = null; }
  $('btnPdf').addEventListener('click', function () { // los doce meses desde el que se está viendo
    var box = $('pdf-months'); box.textContent = '';
    $('pdf-title').textContent = t('pdf_get');
    box.classList.remove('hidden'); $('pdf-actions').classList.add('hidden');
    for (var i = 0; i < 12; i++) (function (d) {
      var y = d.getUTCFullYear(), mo = d.getUTCMonth() + 1, label = cap(fmtDate({ y: y, m: mo, d: 1 }, { month: 'long' })) + ' ' + y;
      var b = el('button', label, 'secondary'); b.type = 'button';
      b.addEventListener('click', function () {
        hijriMonth(y, mo);
        window.HABOUS.ensure((cities()[viewCity] || cities()[0]).place, y, mo).then(function () {
        sheet = makeSheet(y, mo);
        $('pdf-title').textContent = label;
        box.classList.add('hidden'); $('pdf-actions').classList.remove('hidden');
        $('pdf-share').classList.toggle('hidden', !(navigator.canShare && navigator.canShare({ files: [sheet] })));
        });
      });
      box.appendChild(b);
    })(new Date(Date.UTC(shownDay.y, shownDay.m - 1 + i, 1)));
    $('pdfdlg').classList.remove('hidden');
  });
  $('pdf-save').addEventListener('click', function () {
    var a = document.createElement('a'), url = URL.createObjectURL(sheet);
    a.href = url; a.download = sheet.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    closePdf();
  });
  $('pdf-share').addEventListener('click', function () {
    navigator.share({ files: [sheet], title: sheet.name }).catch(function () {});
    closePdf();
  });
  $('pdf-cancel').addEventListener('click', closePdf);

  // ---------- Calendario ----------
  var calMonth = null, calSel = null;
  function same(a, b) { return a.y === b.y && a.m === b.m && a.d === b.d; }
  // Días señalados a partir de «from». Se comparan fechas hijri consecutivas para no saltarse ni repetir
  // ninguna si el avistamiento mueve un día.
  function eventsFrom(from, days) {
    var out = [], p = hijriOf(addDays(from, -1)), prev = p.year * 10000 + p.month * 100 + p.day;
    for (var i = 0; i < days; i++) {
      var o = addDays(from, i), h = hijriOf(o), cur = h.year * 10000 + h.month * 100 + h.day;
      window.MUS_EVENTS.forEach(function (ev) {
        var ord = h.year * 10000 + ev.m * 100 + ev.d;
        if (ord > prev && ord <= cur) out.push({ o: o, key: ev.key, eid: !!ev.eid, i: i });
      });
      prev = cur;
    }
    return out;
  }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  // Idiomas en los que "quedan" va detrás del tiempo, y su forma de decir "dentro de N días".
  var AFTER = { tr: 'sonra' };

  function leftText(h, m) {
    var x = (h ? h + ' ' + t('h') + ' ' : '') + m + ' ' + t('min');
    return AFTER[loc()] ? x + ' ' + t('in_') : t('in_') + ' ' + x;
  }

  function inDaysText(n) {
    var x = daysText(n);
    return AFTER[loc()] ? x + ' ' + AFTER[loc()] : t('in_') + ' ' + x;
  }

  // En árabe la palabra "día" cambia según el número.
  function daysText(n) {
    if (loc() !== 'ar') return n + ' ' + t('days');
    if (n === 2) return 'يومين';
    var r = n % 100;
    return n + ' ' + (r >= 3 && r <= 10 ? 'أيام' : r >= 11 ? 'يومًا' : 'يوم');
  }

  // ---------- Eventos propios (citas, ocasiones islámicas...) en fecha hijri o gregoriana ----------
  var PRESETS = [
    { m: 3, d: 12, ar: 'المولد النبوي', lat: 'Mawlid an-Nabawi' }, { m: 8, d: 15, ar: 'ليلة النصف من شعبان', lat: 'Laylat an-Nisf min Sha‘ban' },
    { m: 1, d: 9, ar: 'تاسوعاء', lat: 'Tasu‘a' }, { m: 7, d: 1, ar: 'غرة رجب', lat: 'Ghurrat Rajab' }, { m: 9, d: 17, ar: 'غزوة بدر', lat: 'Ghazwat Badr' },
    { m: 9, d: 21, ar: 'ليلة 21 رمضان', lat: 'Laylat 21 Ramadan' }, { m: 9, d: 23, ar: 'ليلة 23 رمضان', lat: 'Laylat 23 Ramadan' }, { m: 9, d: 25, ar: 'ليلة 25 رمضان', lat: 'Laylat 25 Ramadan' },
    { m: 9, d: 29, ar: 'ليلة 29 رمضان', lat: 'Laylat 29 Ramadan' }, { m: 12, d: 18, ar: 'عيد الغدير', lat: 'Ghadir' }
  ].filter(function (p) { return p.m !== 12; });
  function presetIndex(title) { for (var i = 0; i < PRESETS.length; i++) if (presetName(PRESETS[i]) === title) return i; return -1; }
  function presetName(p) { return loc() === 'ar' ? p.ar : p.lat + ' · ' + p.ar; }
  function evOn(ev, o, h) {
    if (ev.cal === 'g') return ev.m === o.m && ev.d === o.d && (ev.yearly || ev.y === o.y);
    h = h || hijriOf(o);
    return h.month === ev.m && h.day === ev.d && (ev.yearly || h.year === ev.y);
  }
  // Eventos propios entre "from" y los siguientes "days" días.
  function customFrom(from, days) {
    var out = [];
    if (!S.events.length) return out;
    for (var i = 0; i < days; i++) {
      var o = addDays(from, i), h = null;
      S.events.forEach(function (ev) {
        if (ev.cal === 'h' && !h) h = hijriOf(o);
        if (evOn(ev, o, h)) out.push({ o: o, ev: ev, i: i });
      });
    }
    return out.sort(function (x, y) { return x.i - y.i || (x.ev.time || '').localeCompare(y.ev.time || ''); });
  }
  function gregOf(hy, hm, hd) { // fecha gregoriana de una fecha hijri
    var est = new Date(Date.UTC(622, 6, 16) + ((hy - 1) * 354.367 + (hm - 1) * 29.53 + hd - 1) * 864e5), best = null;
    for (var k = -45; k <= 45; k++) {
      var o = addDays({ y: est.getUTCFullYear(), m: est.getUTCMonth() + 1, d: est.getUTCDate() }, k), h = hijriOf(o);
      if (h.year === hy && h.month === hm && h.day === hd) return o;
      if (!best && h.year === hy && h.month === hm) best = o;
    }
    return best || { y: est.getUTCFullYear(), m: est.getUTCMonth() + 1, d: est.getUTCDate() };
  }
  function evWhen(ev) { return ev.time ? ev.time + (ev.alarm ? ' 🔔' : '') : ''; }
  function evText(ev) { return ev.title; }
  var evSt = null;
  function openEvent(ev, o) {
    var today = placeNow(), base = o || today;
    var h0 = hijriOf(base);
    evSt = ev ? JSON.parse(JSON.stringify(ev)) : { id: 'e' + Date.now(), kind: 'p', title: '', cal: 'g', y: base.y, m: base.m, d: base.d, yearly: false, time: '', alarm: false, before: 0, isNew: true };
    var box = $('evbox'); box.textContent = '';
    function row(label, node) { var r = el('label', null, 'evf'); r.appendChild(el('span', label)); r.appendChild(node); box.appendChild(r); return r; }
    function inp(type, val) { var i = document.createElement('input'); i.type = type; if (val != null) i.value = val; return i; }
    box.appendChild(el('b', t(ev ? 'ev_edit' : 'ev_add'), 'evh'));
    var body = el('div'); box.appendChild(body);
    function draw() {
      body.textContent = '';
      function r2(label, node) { var r = el('label', null, 'evf'); r.appendChild(el('span', label)); r.appendChild(node); body.appendChild(r); return r; }
      var kseg = el('div', null, 'seg');
      [['p', 'ev_personal'], ['i', 'ev_islamic']].forEach(function (c) {
        var b = el('button', t(c[1]), (evSt.kind || 'p') === c[0] ? 'on' : ''); b.type = 'button';
        b.addEventListener('click', function () {
          if ((evSt.kind || 'p') === c[0]) return;
          evSt.kind = c[0];
          if (c[0] === 'i') {
            if (evSt.cal !== 'h') { var cur = { y: evSt.y, m: evSt.m, d: evSt.d }, hh = hijriOf(cur); evSt.cal = 'h'; evSt.y = hh.year; evSt.m = hh.month; evSt.d = hh.day; }
            evSt.yearly = true; evSt.title = '';
          } else if (presetIndex(evSt.title) >= 0) evSt.title = '';
          draw();
        });
        kseg.appendChild(b);
      });
      body.appendChild(kseg);
      var pIdx = presetIndex(evSt.title);
      if ((evSt.kind || 'p') === 'i') {
        var ps = document.createElement('select');
        ps.appendChild(new Option(t('ev_presets'), ''));
        PRESETS.forEach(function (p, i) { ps.appendChild(new Option(presetName(p), i)); });
        ps.appendChild(new Option(t('ev_other'), 'o'));
        ps.value = pIdx >= 0 ? String(pIdx) : (evSt.other || evSt.title ? 'o' : '');
        ps.addEventListener('change', function () {
          if (ps.value === '') { evSt.title = ''; evSt.other = false; }
          else if (ps.value === 'o') { evSt.other = true; if (presetIndex(evSt.title) >= 0) evSt.title = ''; }
          else { var p = PRESETS[+ps.value]; evSt.other = false; evSt.cal = 'h'; evSt.m = p.m; evSt.d = p.d; evSt.y = hijriOf(today).year; evSt.yearly = true; evSt.title = presetName(p); }
          draw();
        });
        r2(t('ev_islamic'), ps);
      }
      if ((evSt.kind || 'p') === 'p' || ps.value === 'o') {
        var ti = inp('text', evSt.title); ti.maxLength = 80; ti.addEventListener('input', function () { evSt.title = ti.value; }); r2(t('ev_title'), ti);
      }
      var seg = el('div', null, 'seg');
      [['h', 'ev_hijri'], ['g', 'ev_greg']].forEach(function (c) {
        var b = el('button', t(c[1]), evSt.cal === c[0] ? 'on' : ''); b.type = 'button';
        b.addEventListener('click', function () {
          if (evSt.cal === c[0]) return;
          var cur = evSt.cal === 'g' ? { y: evSt.y, m: evSt.m, d: evSt.d } : gregOf(evSt.y, evSt.m, evSt.d), hh = hijriOf(cur);
          if (c[0] === 'h') { evSt.cal = 'h'; evSt.y = hh.year; evSt.m = hh.month; evSt.d = hh.day; }
          else { evSt.cal = 'g'; evSt.y = cur.y; evSt.m = cur.m; evSt.d = cur.d; }
          draw();
        });
        seg.appendChild(b);
      });
      body.appendChild(seg);
      if (evSt.cal === 'g') {
        var di = inp('date', evSt.y + '-' + String(evSt.m).padStart(2, '0') + '-' + String(evSt.d).padStart(2, '0'));
        di.addEventListener('change', function () { var p = di.value.split('-'); if (p.length === 3) { evSt.y = +p[0]; evSt.m = +p[1]; evSt.d = +p[2]; } });
        r2(t('ev_date'), di);
      } else {
        var line = el('div', null, 'evdate');
        var dd = document.createElement('select'); for (var i = 1; i <= 30; i++) dd.appendChild(new Option(i, i)); dd.value = evSt.d;
        var mm = document.createElement('select'); for (var k = 1; k <= 12; k++) mm.appendChild(new Option(hijriName(k), k)); mm.value = evSt.m;
        var yy = inp('number', evSt.y); yy.min = 1300; yy.max = 1600;
        dd.addEventListener('change', function () { evSt.d = +dd.value; }); mm.addEventListener('change', function () { evSt.m = +mm.value; });
        yy.addEventListener('input', function () { evSt.y = +yy.value || evSt.y; });
        line.appendChild(dd); line.appendChild(mm); line.appendChild(yy);
        r2(t('ev_date'), line);
      }
      var yc = inp('checkbox'); yc.checked = !!evSt.yearly; yc.addEventListener('change', function () { evSt.yearly = yc.checked; });
      var yr = r2(t('ev_repeat'), yc); yr.className = 'evf chk';
      var ac = inp('checkbox'); ac.checked = !evSt.time;
      var tm = inp('time', evSt.time || ''); tm.addEventListener('input', function () { evSt.time = tm.value; });
      var ar = r2(t('ev_allday'), ac); ar.className = 'evf chk';
      var tr = r2(t('ev_time'), tm); tr.classList.toggle('hidden', ac.checked);
      ac.addEventListener('change', function () {
        if (ac.checked) { evSt.time = ''; evSt.alarm = false; } else { evSt.time = evSt.time || '08:00'; tm.value = evSt.time; }
        draw();
      });
      var al2 = inp('checkbox'); al2.checked = !!evSt.alarm;
      var alr = r2(t('ev_alarm'), al2); alr.className = 'evf chk';
      var bs = document.createElement('select');
      [[0, 'ev_b0'], [10, 'ev_b10'], [60, 'ev_b60'], [1440, 'ev_b1440']].forEach(function (b) { bs.appendChild(new Option(t(b[1]), b[0])); });
      bs.value = String(evSt.before || 0); bs.addEventListener('change', function () { evSt.before = +bs.value; });
      var br = r2(' ', bs); br.classList.toggle('hidden', !evSt.alarm);
      al2.addEventListener('change', function () {
        evSt.alarm = al2.checked;
        if (evSt.alarm && !evSt.time) evSt.time = '08:00';
        if (evSt.alarm && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(updateNotifState);
        draw();
      });
    }
    draw();
    var acts = el('div', null, 'row2 evact');
    var sv = el('button', t('ev_save'), 'primary'); sv.type = 'button';
    sv.addEventListener('click', function () {
      evSt.title = (evSt.title || '').trim(); if (!evSt.title) { var f = box.querySelector('input[type=text]') || box.querySelector('select'); if (f) f.focus(); return; }
      if (evSt.cal === 'g' && !(evSt.m >= 1 && evSt.d >= 1)) return;
      var rec = { id: evSt.id, kind: evSt.kind || 'p', title: evSt.title, cal: evSt.cal, y: evSt.y, m: evSt.m, d: evSt.d, yearly: !!evSt.yearly, time: evSt.time || '', alarm: !!(evSt.alarm && evSt.time), before: evSt.before || 0 };
      var idx = S.events.findIndex(function (x) { return x.id === rec.id; });
      if (idx >= 0) S.events[idx] = rec; else S.events.push(rec);
      save(); $('evdlg').classList.add('hidden');
      var g = rec.cal === 'g' ? { y: rec.y, m: rec.m, d: rec.d } : gregOf(rec.y, rec.m, rec.d);
      calSel = g; calMonth = { y: g.y, m: g.m }; renderCalendar();
    });
    acts.appendChild(sv);
    if (ev) {
      var dl = el('button', t('ev_delete'), 'secondary danger'); dl.type = 'button';
      dl.addEventListener('click', function () { S.events = S.events.filter(function (x) { return x.id !== ev.id; }); save(); $('evdlg').classList.add('hidden'); renderCalendar(); });
      acts.appendChild(dl);
    }
    var cn = el('button', t('ev_cancel'), 'secondary'); cn.type = 'button'; cn.addEventListener('click', function () { $('evdlg').classList.add('hidden'); });
    acts.appendChild(cn);
    box.appendChild(acts);
    $('evdlg').classList.remove('hidden');
  }
  $('cAdd').addEventListener('click', function () { openEvent(null, calSel || placeNow()); });
  $('evdlg').addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });

  function renderCalendar() {
    if (!S.place || !$('tab-cal').classList.contains('on')) return;
    var n = placeNow(), today = { y: n.y, m: n.m, d: n.d };
    if (!calSel) calSel = today;
    if (!calMonth) calMonth = { y: calSel.y, m: calSel.m };
    var first = { y: calMonth.y, m: calMonth.m, d: 1 }, len = new Date(Date.UTC(calMonth.y, calMonth.m, 0)).getUTCDate();
    if (!H[calMonth.y + '-' + calMonth.m]) hijriMonth(calMonth.y, calMonth.m);
    var a = hijriOf(first), z = hijriOf(addDays(first, len - 1));
    var range = a.month === z.month ? hijriName(a.month) + ' ' + a.year
      : hijriName(a.month) + (a.year === z.year ? '' : ' ' + a.year) + ' – ' + hijriName(z.month) + ' ' + z.year;
    var lab = $('cLabel'); lab.textContent = '';
    lab.appendChild(el('b', fmtDate(first, { month: 'long', year: 'numeric' }))); lab.appendChild(el('span', range));

    var grid = $('cgrid'); grid.textContent = '';
    var monday = { y: 2024, m: 1, d: 1 };
    for (var w = 0; w < 7; w++) grid.appendChild(el('div', fmtDate(addDays(monday, w), { weekday: loc() === 'ar' ? 'narrow' : 'short' }), 'dow'));
    var lead = (new Date(Date.UTC(calMonth.y, calMonth.m - 1, 1)).getUTCDay() + 6) % 7;
    for (var b = 0; b < lead; b++) grid.appendChild(el('div'));
    var events = eventsFrom(first, len), mineEv = customFrom(first, len);
    for (var d = 1; d <= len; d++) {
      (function (o) {
        var h = hijriOf(o), mine = events.filter(function (e) { return same(e.o, o); }), own = mineEv.some(function (e) { return same(e.o, o); });
        var cell = el('button', null, (mine.length ? 'ev' : '') + (own ? ' own' : '') + (mine.some(function (e) { return e.eid; }) ? ' eid' : '') + (same(o, today) ? ' today' : '') + (same(o, calSel) ? ' sel' : ''));
        cell.type = 'button';
        cell.setAttribute('aria-label', fmtDate(o, { day: 'numeric', month: 'long' }) + ', ' + fmtHijri(o));
        cell.appendChild(el('span', o.d)); cell.appendChild(el('small', h.day)); cell.appendChild(el('i'));
        cell.addEventListener('click', function () { calSel = o; renderCalendar(); });
        grid.appendChild(cell);
      })({ y: calMonth.y, m: calMonth.m, d: d });
    }

    var box = $('cday'); box.textContent = '';
    box.appendChild(el('b', fmtDate(calSel, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })));
    box.appendChild(el('span', fmtHijri(calSel)));
    eventsFrom(calSel, 1).forEach(function (e) { box.appendChild(el('em', t(e.key))); });
    customFrom(calSel, 1).forEach(function (c) {
      var b = el('button', null, 'myev'); b.type = 'button';
      b.appendChild(el('b', c.ev.title)); if (c.ev.time) b.appendChild(el('span', evWhen(c.ev)));
      b.addEventListener('click', function () { openEvent(c.ev, calSel); });
      box.appendChild(b);
    });

    var list = $('cnext'), seen = {}, rows = []; list.textContent = '';
    eventsFrom(today, 385).forEach(function (e) {
      if (seen[e.key]) return; seen[e.key] = true; // solo la próxima vez de cada uno
      rows.push({ i: e.i, o: e.o, name: t(e.key), eid: e.eid });
    });
    customFrom(today, 385).forEach(function (c) {
      if (seen[c.ev.id]) return; seen[c.ev.id] = true;
      rows.push({ i: c.i, o: c.o, name: c.ev.title, own: true, time: c.ev.time ? evWhen(c.ev) : '', ev: c.ev });
    });
    rows.sort(function (x, y) { return x.i - y.i; });
    rows.forEach(function (e) {
      var row = el('button', null, 'evrow' + (e.eid ? ' eid' : '') + (e.own ? ' own' : '')); row.type = 'button';
      var info = el('div'); info.appendChild(el('b', e.name));
      info.appendChild(el('span', fmtDate(e.o, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + (e.time ? ' · ' + e.time : '')));
      info.appendChild(el('span', fmtHijri(e.o)));
      row.appendChild(info);
      row.appendChild(el('em', e.i === 0 ? t('today') : e.i === 1 ? t('tomorrow') : inDaysText(e.i)));
      row.addEventListener('click', function () { calSel = e.o; calMonth = { y: e.o.y, m: e.o.m }; renderCalendar(); window.scrollTo(0, 0); });
      list.appendChild(row);
    });
    $('cToday').classList.toggle('hidden', same(calSel, today) && calMonth.y === today.y && calMonth.m === today.m);
  }
  function moveMonth(k) {
    var x = new Date(Date.UTC(calMonth.y, calMonth.m - 1 + k, 1));
    calMonth = { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1 }; calSel = { y: calMonth.y, m: calMonth.m, d: 1 };
    renderCalendar();
  }
  $('cPrev').addEventListener('click', function () { moveMonth(-1); });
  $('cNext').addEventListener('click', function () { moveMonth(1); });
  $('cToday').addEventListener('click', function () { calSel = null; calMonth = null; renderCalendar(); });

  // ---------- Ajustes ----------
  function buildSelects() {
    var sl = $('s-lang'); sl.textContent = '';
    Object.keys(I).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = I[k]._name; sl.appendChild(o); });
    sl.value = loc();
    var sm = $('s-method'); sm.textContent = '';
    Object.keys(PT.METHODS).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = methodName(k); sm.appendChild(o); });
    sm.value = S.method;
    // las <option> con data-i se traducen en applyLang; reasignar valores
    $('s-fmt').value = S.fmt; $('s-hijri').value = String(S.hijri); $('s-asr').value = S.asr; $('s-hl').value = S.highlats;
  }
  function buildLists() {
    var al = $('adj-list'); al.textContent = '';
    KEYS.forEach(function (k) {
      var row = document.createElement('div'); row.className = 'adjrow';
      var l = document.createElement('span'); l.textContent = t(k);
      var inp = document.createElement('input'); inp.type = 'number'; inp.step = '1'; inp.value = parseInt(S.adj[k], 10) || 0;
      inp.addEventListener('input', function () { S.adj[k] = parseInt(inp.value, 10) || 0; save(); renderAll(); });
      row.appendChild(l); row.appendChild(inp); al.appendChild(row);
    });
    renderAlerts();
    updateNotifState();
  }
  // Nombre que sale arriba en la tabla: el escrito; en Murillo, la mezquita; si no, la ciudad.
  function mosqueSet(p) { return (S.mosqueName || {})[placeKey(p)] || ''; }
  function mosqueTitle(p) { return mosqueSet(p) || (window.MOSQUE.matches(p) ? t('mosque_of', { c: p.name }) : p.name); }
  function renderJumua() {
    var box = $('jumua-list'); box.textContent = '';
    cities().forEach(function (c) {
      var row = el('div', null, 'cityrow'), info = el('div'), set = jumuaSet(c.place), v = jumuaFixed(c.place);
      info.appendChild(el('div', c.place.name, 'place')); if (!v) info.appendChild(el('div', t('jumua_auto'), 'meta'));
      var input = document.createElement('input'); input.type = 'time'; input.value = v; input.setAttribute('aria-label', t('jumua_title') + ' ' + c.place.name);
      input.addEventListener('change', function () { setJumua(c.place, input.value); });
      row.appendChild(info); row.appendChild(input);
      if (set) {
        var del = el('button', '✕', 'secondary'); del.type = 'button'; del.setAttribute('aria-label', t('jumua_auto'));
        del.addEventListener('click', function () { setJumua(c.place, ''); });
        row.appendChild(del);
      }
      box.appendChild(row);
      var name = document.createElement('input'); name.type = 'text'; name.className = 'mname'; name.maxLength = 60;
      name.value = mosqueSet(c.place); name.placeholder = window.MOSQUE.matches(c.place) ? mosqueTitle(c.place) : t('mosque_name');
      name.setAttribute('aria-label', t('mosque_name') + ' ' + c.place.name);
      name.addEventListener('change', function () {
        S.mosqueName = S.mosqueName || {};
        var v = name.value.trim(); if (v) S.mosqueName[placeKey(c.place)] = v; else delete S.mosqueName[placeKey(c.place)];
        save();
      });
      box.appendChild(name);
    });
  }
  function renderCities() {
    var box = $('city-list'); box.textContent = '';
    cities().forEach(function (c, i) {
      var row = el('div', null, 'cityrow'), info = el('div');
      info.appendChild(el('div', c.place.name, 'place')); info.appendChild(el('div', c.place.region, 'meta'));
      row.appendChild(info);
      if (i === 0) { if (S.extra.length) row.appendChild(el('em', t('default_city'))); }
      else {
        var up = el('button', t('make_default'), 'secondary'); up.type = 'button';
        up.addEventListener('click', function () { makeDefault(i - 1); });
        var del = el('button', '✕', 'secondary'); del.type = 'button'; del.setAttribute('aria-label', t('remove_city') + ' ' + c.place.name);
        del.addEventListener('click', function () { S.extra.splice(i - 1, 1); viewCity = 0; save(); renderAll(); });
        row.appendChild(up); row.appendChild(del);
      }
      box.appendChild(row);
    });
  }
  function makeDefault(i) {
    var old = { place: S.place, method: S.method, adj: S.adj }, c = S.extra.splice(i, 1)[0];
    S.place = c.place; S.method = c.method; S.adj = c.adj || {}; S.extra.unshift(old);
    try { localStorage.removeItem(FIRED); } catch (e) {} // las alertas pasan a la nueva ciudad
    viewCity = 0; viewDay = null; calSel = null; calMonth = null; save(); buildSelects(); buildLists(); renderAll();
  }
  function renderSettings() {
    if (!S.place) return;
    renderCities(); renderJumua(); renderAlerts();
    $('s-imsakshow').value = S.imsakShow || 'ramadan';
    $('s-cfajr').value = S.cfajr; $('s-cisha').value = S.cisha; $('s-cishamin').value = S.cishamin;
    $('s-imsak').value = S.imsakMin; $('s-vol').value = S.vol; $('s-vib').checked = !!S.vib;
    $('s-method').value = S.method; $('s-lang').value = loc(); $('s-fmt').value = S.fmt; $('s-hijri').value = String(S.hijri);
    $('s-asr').value = S.asr; $('s-hl').value = S.highlats;
    $('custom-angles').classList.toggle('hidden', S.method !== 'custom');
    var m = PT.METHODS[S.method];
    $('s-methodhint').textContent = (S.method === 'custom' ? '' : 'Fajr ' + m.fajr + '° · Isha ' + (m.ishaMin ? m.ishaMin + ' ' + t('min') : m.isha + '°') + ' — ') + t('method_hint');
    // En Murillo no hay método que elegir: mandan las hojas del imam.
    var imam = window.MOSQUE.matches(S.place), sel = $('s-method'), opt = sel.querySelector('option[value=imam]');
    if (opt) opt.remove();
    if (imam) { opt = document.createElement('option'); opt.value = 'imam'; opt.textContent = t('imam_method'); sel.appendChild(opt); sel.value = 'imam'; $('s-methodhint').textContent = mosqueNote(); }
    sel.disabled = imam;
    $('custom-angles').classList.toggle('hidden', imam || S.method !== 'custom');
    $('calc-only').classList.toggle('hidden', imam);
  }
  function bind(id, key, parse) {
    $(id).addEventListener('input', function () { S[key] = parse ? parse(this.value) : this.value; save(); if (key === 'method') renderSettings(); renderAll(); });
  }
  bind('s-fmt', 'fmt'); bind('s-hijri', 'hijri', Number); bind('s-method', 'method'); bind('s-asr', 'asr'); bind('s-hl', 'highlats');
  bind('s-cfajr', 'cfajr'); bind('s-cisha', 'cisha'); bind('s-cishamin', 'cishamin'); bind('s-imsak', 'imsakMin'); bind('s-imsakshow', 'imsakShow');
  bind('s-vol', 'vol', Number);
  document.querySelectorAll('#s-tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('#s-tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      document.querySelectorAll('.spane').forEach(function (x) { x.classList.toggle('on', x.id === 'sp-' + b.getAttribute('data-s')); });
      window.scrollTo(0, 0);
      navPush();
    });
  });
  $('s-vib').addEventListener('change', function () { S.vib = this.checked; save(); });
  $('s-lang').addEventListener('change', function () { S.lang = this.value; save(); applyLang(); renderAll(); });
  $('btnChangeCity').addEventListener('click', function () { adding = false; showOnb('city'); });
  $('btnAddCity').addEventListener('click', function () { adding = true; showOnb('city'); $('q').value = ''; });

  // ---------- Notificaciones y sonido ----------
  function updateNotifState() {
    var el = $('notif-state'), b = $('btnNotif');
    if (!('Notification' in window)) { el.textContent = t('notif_unsupported'); b.classList.add('hidden'); return; }
    var p = Notification.permission;
    el.textContent = p === 'granted' ? t('notif_granted') : p === 'denied' ? t('notif_denied') : '';
    b.classList.toggle('hidden', p !== 'default');
  }
  $('btnNotif').addEventListener('click', function () { Notification.requestPermission().then(updateNotifState); ensureAudio(); });
  var actx = null;
  function ensureAudio() {
    try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {}
  }
  document.addEventListener('pointerdown', ensureAudio, { once: true });
  function chime() {
    ensureAudio(); if (!actx) return;
    var vol = Math.max(0.05, S.vol / 100) * 0.35, t0 = actx.currentTime + 0.02;
    [[523.25, 0], [659.25, .35], [783.99, .7], [1046.5, 1.1]].forEach(function (n) {
      var o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = n[0];
      g.gain.setValueAtTime(0.0001, t0 + n[1]); g.gain.exponentialRampToValueAtTime(vol, t0 + n[1] + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + 1.6);
      o.connect(g); g.connect(actx.destination); o.start(t0 + n[1]); o.stop(t0 + n[1] + 1.7);
    });
  }
  var MAIN = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  function fire(title, body, tag, key, mode) {
    if (mode === 'athan') playAdhan(key); else chime(); if (S.vib && navigator.vibrate) navigator.vibrate([250, 120, 250]);
    if ('Notification' in window && Notification.permission === 'granted') {
      var opts = { body: body, icon: 'icon-192.png?v=2', tag: tag };
      if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(title, opts); }).catch(function () { new Notification(title, opts); });
      else new Notification(title, opts);
    }
  }
  $('btnTest').addEventListener('click', function () {
    var k = ['dhuhr', 'asr', 'maghrib', 'isha', 'fajr'].filter(function (x) { return al(x).m === 'athan'; })[0];
    ensureAudio(); fire(t('test_title'), S.place ? S.place.name : '', 'athan-test', k, k ? 'athan' : 'bell');
  });

  // grabaciones de audio/<nombre>.opus, agrupadas por país
  var ATHANS = ('af:1 bn:1 co:1 dz:3 eg:6 ge:1 iq:2 kw:2 ma:5 pk:1 ps:2 qa:5 sa:6 tn:1 tr:2 ye:1').split(' ');
  var FAJRS = ('dz:2 eg:2 iq:1 kw:3 ma:3 sa:3').split(' ');
  function expand(kind, list) {
    var out = [];
    list.forEach(function (x) { var p = x.split(':'); for (var n = 1; n <= +p[1]; n++) out.push({ id: kind + '_' + p[0] + '_' + n, cc: p[0].toUpperCase(), n: n }); });
    return out;
  }
  var SOUNDS = { voice: expand('athan', ATHANS).concat([{ id: 'takbeer_ma_1', cc: 'MA', n: 1, takbir: true }]), voiceF: expand('fajr', FAJRS) };
  var curAudio = null, curBtn = null, customUrl = null;
  function soundLabel(v) {
    var flag = String.fromCodePoint(0x1F1A5 + v.cc.charCodeAt(0), 0x1F1A5 + v.cc.charCodeAt(1)), name = v.cc;
    try { name = new Intl.DisplayNames([loc()], { type: 'region' }).of(v.cc); } catch (e) {}
    return flag + ' ' + name + (v.takbir ? ' · ' + (loc() === 'ar' ? 'تكبير' : 'Takbir') : ' ' + v.n);
  }

  // ---------- Aviso de cada oración: silencio, campana o athan ----------
  var ICONS = {
    off: '<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 15 6 10M10 20a2 2 0 0 0 4 0M4 3.5l16 17"/>',
    bell: '<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 15 6 10M10 20a2 2 0 0 0 4 0M12 4V2.5"/>',
    athan: '<path d="M3 21h18M5 21v-8M19 21v-8M5 13c0-4 4.500-4.500 7-8 2.500 3.500 7 4 7 8zM12 5V2.500M10 21v-3a2 2 0 0 1 4 0v3"/>'
  };
  var MODE_NAMES = { off: 'snd_silent', bell: 'snd_chime', athan: 'snd_adhan' };
  function modes(k) { return MAIN.indexOf(k) >= 0 ? ['off', 'bell', 'athan'] : ['off', 'bell']; }
  function voiceList(k) { return k === 'fajr' ? SOUNDS.voiceF : SOUNDS.voice; }
  function al(k) { // sin elegir nada: silencio
    var a = S.al[k] || {}, def = k === 'fajr' ? DEF.voiceF : DEF.voice;
    var v = a.v || (k === 'fajr' ? S.voiceF : S.voice);
    if (v !== 'custom' && !voiceList(k).some(function (x) { return x.id === v; })) v = def;
    return { m: modes(k).indexOf(a.m) >= 0 ? a.m : 'off', r: a.r != null ? a.r : (S.remind || 0), v: v };
  }
  function setAl(k, prop, val) {
    (S.al[k] = S.al[k] || {})[prop] = val; save(); stopAdhan();
    if (prop === 'm' && val !== 'off') {
      ensureAudio();
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(updateNotifState);
    }
    renderAlerts(); renderTimes();
  }
  // La primera vez que se activa un aviso: cómo ajustarlo y cambiar el athan.
  function alertTip() {
    if (S.tipAlerts) return;
    S.tipAlerts = true; save();
    $('tip-text').textContent = t('tip_text', { m: t('tab_settings') + ' > ' + t('s_alerts') });
    $('tip').classList.remove('hidden');
  }
  $('tip-ok').addEventListener('click', function () { $('tip').classList.add('hidden'); });
  $('tip-open').addEventListener('click', function () {
    $('tip').classList.add('hidden');
    document.querySelector('.tabs button[data-tab=settings]').click();
    document.querySelector('#s-tabs button[data-s=al]').click();
  });
  function modeButton(k) {
    var m = al(k).m, b = el('button', null, 'amode ' + m); b.type = 'button';
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[m] + '</svg>';
    b.setAttribute('aria-label', t(k) + ': ' + t(MODE_NAMES[m])); b.title = t(MODE_NAMES[m]);
    b.addEventListener('click', function () { var l = modes(k); var was = al(k).m; setAl(k, 'm', l[(l.indexOf(was) + 1) % l.length]); if (was === 'off') alertTip(); });
    return b;
  }
  // selector compacto: se ve «shown» (texto o icono) y al pulsar se abre la lista completa
  function field(label, options, value, onChange, shown, cls) {
    var box = el('label', null, 'pick ' + cls), face = el('span', null, 'face'), sel = document.createElement('select');
    box.appendChild(el('span', label, 'cap'));
    face.innerHTML = shown; box.appendChild(face);
    options.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    sel.value = value; sel.setAttribute('aria-label', label); sel.addEventListener('change', function () { onChange(this.value); });
    box.appendChild(sel); return box;
  }
  function icon(m) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[m] + '</svg>'; }
  function shortVoice(id) { // bandera y número; el nombre del país sale en la lista
    var v = SOUNDS.voice.concat(SOUNDS.voiceF).filter(function (x) { return x.id === id; })[0];
    return v ? String.fromCodePoint(0x1F1A5 + v.cc.charCodeAt(0), 0x1F1A5 + v.cc.charCodeAt(1)) + (v.takbir ? ' Takbir' : ' ' + v.n) : '🎵';
  }
  function renderAlerts() {
    var list = $('alert-list'); list.textContent = '';
    var custom = false;
    var imsak = !!S.place && showImsak(placeNow());
    KEYS.forEach(function (k) {
      if (k === 'imsak' && !imsak) return;
      var a = al(k), box = el('div', null, 'alrow'), row = el('label', null, 'sw');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = a.m !== 'off';
      cb.addEventListener('change', function () { setAl(k, 'm', cb.checked ? 'bell' : 'off'); });
      row.appendChild(el('span', t(k))); row.appendChild(cb); box.appendChild(row);
      if (a.m !== 'off') {
        var main = MAIN.indexOf(k) >= 0, opts = el('div', null, 'alopts');
        opts.appendChild(field(t('remind_before'), [0, 5, 10, 15, 30].map(function (n) { return [n, n ? t('min_before', { n: n }) : t('none')]; }), a.r,
          function (v) { setAl(k, 'r', Number(v)); }, a.r ? a.r + ' ' + t('min') : t('none'), 'prev'));
        opts.appendChild(field(t('sound'), modes(k).slice(1).map(function (m) { return [m, t(MODE_NAMES[m])]; }), a.m, function (v) { setAl(k, 'm', v); }, icon(a.m), 'snd'));
        if (main) {
          var names = voiceList(k).map(function (v) { return [v.id, soundLabel(v)]; })
            .sort(function (x, y) { return x[1].slice(4).localeCompare(y[1].slice(4), loc(), { numeric: true }); }).concat([['custom', t('voice_custom')]]);
          opts.appendChild(field(t(k === 'fajr' ? 'voice_fajr' : 'voice'), names, a.v, function (v) { (S.al[k] = S.al[k] || {}).v = v; setAl(k, 'm', 'athan'); }, shortVoice(a.v), 'voz'));
          var play = el('button', '▶', 'secondary'); play.type = 'button'; play.setAttribute('aria-label', t('play'));
          play.addEventListener('click', function () { if (curBtn === play) stopAdhan(); else { ensureAudio(); playAdhan(k, play); } });
          opts.appendChild(play);
          if (a.v === 'custom') custom = true;
        }
        box.appendChild(opts);
      }
      list.appendChild(box);
    });
    $('custom-box').classList.toggle('hidden', !custom);
  }
  // archivo propio guardado en IndexedDB
  function idb(mode, fn) {
    return new Promise(function (res, rej) {
      var rq = indexedDB.open('athan', 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore('f'); };
      rq.onerror = function () { rej(rq.error); };
      rq.onsuccess = function () { var tx = rq.result.transaction('f', mode), out = fn(tx.objectStore('f')); tx.oncomplete = function () { res(out && out.result); }; tx.onerror = function () { rej(tx.error); }; };
    });
  }
  function loadCustom() {
    return idb('readonly', function (st) { return st.get('custom'); }).then(function (f) {
      if (f && f.blob) { customUrl = URL.createObjectURL(f.blob); $('file-name').textContent = t('file_loaded', { n: f.name }); }
    }).catch(function () {});
  }
  $('btnFile').addEventListener('click', function () { $('s-file').click(); });
  $('s-file').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    idb('readwrite', function (st) { st.put({ name: f.name, blob: f }, 'custom'); }).then(loadCustom);
  });
  function stopAdhan() {
    if (curAudio) { try { curAudio.pause(); } catch (e) {} curAudio = null; }
    if (curBtn) curBtn.textContent = '▶';
    curBtn = null;
  }
  function playAdhan(key, button) {
    stopAdhan();
    var id = al(key).v, src = id === 'custom' ? customUrl : 'audio/' + id + '.opus';
    var a = new Audio(), failed = false;
    var fail = function () { if (failed || curAudio !== a) return; failed = true; stopAdhan(); chime(); };
    a.volume = Math.max(0.05, S.vol / 100); curAudio = a; curBtn = button || null;
    if (!src) { fail(); return; }
    a.addEventListener('error', fail); a.addEventListener('ended', function () { if (curAudio === a) stopAdhan(); });
    a.src = src; a.play().catch(fail); if (curBtn) curBtn.textContent = '■';
  }

  function checkAlerts() {
    if (!S.place) return;
    var n = placeNow(), day = ds(n), fired;
    try { fired = JSON.parse(localStorage.getItem(FIRED) || '{}'); } catch (e) { fired = {}; }
    if (fired.day !== day) fired = { day: day, k: {} };
    var r = computeDay(n), changed = false;
    KEYS.forEach(function (k) {
      var a = al(k); if (a.m === 'off' || isNaN(r.v[k]) || (k === 'imsak' && !showImsak(n))) return;
      var T = r.v[k];
      function due(at, id, title, mode) {
        var late = (n.h - at) * 3600;
        if (late >= 0 && late <= 90 && !fired.k[id]) { fired.k[id] = 1; changed = true; fire(title, S.place.name, id, k, mode); }
      }
      if (a.r > 0) due(T - a.r / 60, 'r-' + k, t('remind_title', { p: t(k), n: a.r }), 'bell');
      due(T, k, t(k) + ' · ' + fmt(T), a.m);
    });
    S.events.forEach(function (ev) {
      if (!ev.alarm || !ev.time) return;
      var hm = ev.time.split(':'), eh = (+hm[0]) + (+hm[1]) / 60;
      for (var df = 0; df <= 2; df++) {
        var o = addDays(n, df);
        if (!evOn(ev, o)) continue;
        var late = (n.h - (df * 24 + eh - (ev.before || 0) / 60)) * 3600, id = 'ev-' + ev.id + '-' + ds(o);
        if (late >= 0 && late <= 90 && !fired.k[id]) {
          fired.k[id] = 1; changed = true;
          fire(ev.title, ev.time + (ev.before ? ' · ' + t('ev_b' + ev.before) : ''), id, null, 'bell');
        }
      }
    });
    if (changed) try { localStorage.setItem(FIRED, JSON.stringify(fired)); } catch (e) {}
  }


  // ---------- Brújula Qibla ----------
  var KAABA = { lat: 21.4225, lng: 39.8262 }, heading = null, shown = null, listening = false, hasSensor = false, wasOk = false;
  (function () { // marcas del anillo
    var g = $('ticks'), s = '';
    for (var d = 0; d < 360; d += 10) { var long = d % 30 === 0, a = d * Math.PI / 180, r1 = long ? 80 : 85, r2 = 90;
      s += '<line x1="' + (Math.sin(a) * r1).toFixed(1) + '" y1="' + (-Math.cos(a) * r1).toFixed(1) + '" x2="' + (Math.sin(a) * r2).toFixed(1) + '" y2="' + (-Math.cos(a) * r2).toFixed(1) + '" stroke="rgba(255,255,255,' + (long ? .5 : .25) + ')" stroke-width="1"/>'; }
    g.innerHTML = s;
  })();
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function qiblaBearing() { return PT.qibla(S.place.lat, S.place.lng); }
  function distKm() {
    var R = 6371, f1 = S.place.lat * Math.PI / 180, f2 = KAABA.lat * Math.PI / 180, df = f2 - f1, dl = (KAABA.lng - S.place.lng) * Math.PI / 180;
    var a = Math.sin(df / 2) * Math.sin(df / 2) + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }
  function drawCompass() {
    if (!S.place) return;
    var q = qiblaBearing(), h = heading == null ? 0 : heading;
    $('ring').setAttribute('transform', 'rotate(' + (-h).toFixed(1) + ')');
    $('kaaba').setAttribute('transform', 'rotate(' + q.toFixed(1) + ')');
    $('q-deg').textContent = q.toFixed(1) + '°';
    $('q-dist').textContent = t('compass_dist', { n: distKm().toLocaleString(intlLoc()) });
    var ok = false;
    if (heading == null) $('q-status').textContent = hasSensor ? '' : t('compass_unsupported', { n: q.toFixed(1) });
    else {
      var diff = Math.abs(((q - heading) % 360 + 540) % 360 - 180);
      ok = diff <= 3; $('q-status').textContent = ok ? t('compass_aligned') : t('compass_turn');
    }
    $('compass').classList.toggle('ok', ok);
    if (ok && !wasOk && S.vib && navigator.vibrate) navigator.vibrate(60);
    wasOk = ok;
  }
  function onOrient(e) {
    var h = null;
    if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;               // iOS
    else if (e.absolute === true || e.type === 'deviceorientationabsolute') { if (e.alpha != null) h = (360 - e.alpha) % 360; } // Android
    if (h == null) return;
    var ang = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : 0;
    h = (h + ang + 360) % 360; hasSensor = true;
    if (shown == null) shown = h; else { var d = ((h - shown + 540) % 360) - 180; shown = (shown + d * 0.25 + 360) % 360; } // suavizado
    heading = shown; drawCompass();
  }
  function startCompass() {
    if (listening) return;
    var go = function () {
      listening = true; $('btnCompass').classList.add('hidden');
      window.addEventListener('deviceorientationabsolute', onOrient, true);
      window.addEventListener('deviceorientation', onOrient, true);
      setTimeout(function () { if (!hasSensor) { $('btnCompass').classList.remove('hidden'); drawCompass(); } }, 2500);
    };
    if (isIOS && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(function (r) { if (r === 'granted') go(); else $('q-status').textContent = t('compass_denied'); }).catch(function () { $('q-status').textContent = t('compass_denied'); });
    } else if ('DeviceOrientationEvent' in window) go();
    else drawCompass();
  }
  function stopCompass() {
    if (!listening) return; listening = false; hasSensor = false; heading = null; shown = null;
    window.removeEventListener('deviceorientationabsolute', onOrient, true); window.removeEventListener('deviceorientation', onOrient, true);
    $('btnCompass').classList.remove('hidden');
  }
  function compassTab(on) { if (on) { drawCompass(); if (!isIOS) startCompass(); } else stopCompass(); }
  $('btnCompass').addEventListener('click', startCompass);

  // ---------- Arranque ----------
  function renderAll() { if (!S.place) return; renderHome(); renderTimes(); renderCalendar(); renderSettings(); drawCompass(); }
  $('h-note').addEventListener('click', function () { document.querySelector('.tabs button[data-tab=cal]').click(); });
  applyLang(); loadCustom();
  if (!S.lang) showOnb('lang'); else if (!S.place) showOnb('city'); else renderAll();
  renderSettings();
  if (window.AzkarUI) window.AzkarUI.init({ t: t, loc: loc });
  window.HABOUS.onload(renderAll);
  refreshHijri();
  setInterval(function () { renderHome(); if (ds(placeNow()) !== ds(viewDay || placeNow())) {} checkAlerts(); refreshHijri(); }, 5000);
  setInterval(function () { if (S.place && $('tab-times').classList.contains('on') && !viewDay) renderTimes(); }, 30000);
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
