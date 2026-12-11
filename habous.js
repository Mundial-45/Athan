/* Marruecos: tablas oficiales del Ministerio de Habous (habous.gov.ma), descargadas a habous/ por la tarea de GitHub. */
(function () {
  'use strict';
  var NEAR = 8, FAR = 150; // km: hasta NEAR vale la tabla; hasta FAR se usa para corregir el cálculo
  var villes = null, hj = null, months = {}, busy = {}, ready = function () {};

  function morocco(p) { return !!p && (p.tz === 'Africa/Casablanca' || p.tz === 'Africa/El_Aaiun'); }
  function load(name, done) {
    if (!busy[name]) {
      busy[name] = fetch('habous/' + name + '.json').then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d) { done(d); ready(); } })
        .catch(function () { busy[name] = null; }); // sin red: se volverá a intentar
    }
    return busy[name];
  }
  function monthKey(y, m) { return y + '-' + String(m).padStart(2, '0'); }
  function keepVilles(d) { villes = d; }
  function km(p, v) { return 111 * Math.hypot(p.lat - v[3], (p.lng - v[4]) * Math.cos(p.lat * Math.PI / 180)); }

  window.HABOUS = {
    morocco: morocco,
    // Fecha hijri anunciada por el Ministerio (habous/hijri.json: [inicio, mes, año, duración|null]).
    // Pasado el último mes anunciado se sigue Umm al-Qura con la corrección del último inicio oficial.
    hijri: function (p, o, adj, uaq) {
      if (!morocco(p)) return null;
      if (!hj) { load('hijri', function (d) { hj = d; }); return null; }
      var t = Date.UTC(o.y, o.m - 1, o.d + adj), i = hj.length - 1, DAY = 864e5;
      function start(r) { var a = r[0].split('-'); return Date.UTC(+a[0], +a[1] - 1, +a[2]); }
      while (i >= 0 && start(hj[i]) > t) i--;
      if (i < 0) return null;
      var r = hj[i], n = Math.round((t - start(r)) / DAY) + 1;
      if (r[3] !== null && n <= r[3]) return { day: n, month: r[1], year: r[2] };
      var k = [0, 1, -1, 2, -2];
      for (var j = 0; j < k.length; j++) {
        var u = uaq(new Date(start(r) + k[j] * DAY + 12 * 36e5));
        if (u.day === 1 && u.month === r[1]) return uaq(new Date(t + k[j] * DAY + 12 * 36e5));
      }
      return null;
    },
    onload: function (f) { ready = f; },
    // Marruecos volvió a GMT el 20/09/2026 (decreto 2.26.530); hay móviles que aún le suman una hora.
    gmt: function (p, date) { return morocco(p) && date.getTime() >= Date.UTC(2026, 8, 20, 2); },
    // Promesa que termina cuando el mes está cargado (o se sabe que no está).
    ensure: function (p, y, m) {
      if (!morocco(p)) return Promise.resolve();
      var key = monthKey(y, m);
      return Promise.all([load('villes', keepVilles), load(key, function (d) { months[key] = d; })]);
    },
    // La ciudad oficial más cercana y, si el mes está publicado, sus minutos GMT de ese día.
    day: function (p, o) {
      if (!morocco(p)) return null;
      if (!villes) { load('villes', keepVilles); return null; }
      var best = null, dist = 1e9;
      villes.forEach(function (v) { var d = km(p, v); if (d < dist) { dist = d; best = v; } });
      if (!best || dist > FAR) return null;
      var key = monthKey(o.y, o.m);
      if (!months[key]) { load(key, function (d) { months[key] = d; }); return null; }
      var rows = months[key].h[best[0]];
      return rows ? { city: { code: best[0], name: best[1], ar: best[2], lat: best[3], lng: best[4] }, near: dist <= NEAR, min: rows[o.d - 1] } : null;
    }
  };
})();
