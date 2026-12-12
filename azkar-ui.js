/* Pestaña Azkar: carpetas → grupos → azkar, con los textos de ZadAlQulub (azkar.json). */
(function () {
  var data = null, loading = false, path = [], ctx = { t: function (k) { return k; }, loc: function () { return 'es'; } };
  var KEY = 'athan-az', counts = load();
  function load() {
    var o = {}; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
    var today = new Date().toDateString();
    return o.day === today ? o : { day: today, c: {} };
  }
  function saveCounts() { try { localStorage.setItem(KEY, JSON.stringify(counts)); } catch (e) {} }
  var $ = function (id) { return document.getElementById(id); };
  function lang() { return ctx.loc(); }
  function suffix() { var l = lang(); return l === 'es' ? 'Es' : l === 'fr' ? 'Fr' : l === 'ar' ? 'Ar' : 'En'; }
  function pick(o, base) { return o[base + suffix()] || o[base + 'En'] || o[base + 'Es'] || ''; }
  function title(o) { return pick(o, 'title'); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  function ensure(cb) {
    if (data) return cb();
    if (loading) return;
    loading = true;
    fetch('azkar.json?v=47').then(function (r) { return r.json(); }).then(function (d) { data = d; loading = false; cb(); })
      .catch(function () { loading = false; $('az-body').textContent = '…'; });
  }

  function render() { ensure(draw); }

  function draw() {
    var body = $('az-body'), top = $('az-top'); body.textContent = '';
    var oldBack = $('az-back'); if (oldBack) oldBack.remove();
    $('az-title').textContent = ctx.t('tab_azkar');
    if (path.length) {
      var back = el('button', '', (document.documentElement.dir === 'rtl' ? '› ' : '‹ ') + (path.length === 1 ? ctx.t('tab_azkar') : title(data.folders.filter(function (f) { return f.id === path[0]; })[0])));
      back.id = 'az-back'; back.type = 'button';
      back.addEventListener('click', function () {
        var st = history.state;
        if (st && st.az && st.az.length === path.length) history.back();
        else { path.pop(); draw(); window.scrollTo(0, 0); }
      });
      top.appendChild(back);
    }
    if (!path.length) {
      var list = el('div', 'az-list');
      data.folders.forEach(function (f) { list.appendChild(row(f, f.children.length, function () { path = [f.id]; draw(); window.scrollTo(0, 0); nav(); })); });
      body.appendChild(list);
    } else if (path.length === 1) {
      var f = data.folders.filter(function (x) { return x.id === path[0]; })[0];
      body.appendChild(el('h3', 'sub', title(f)));
      var l2 = el('div', 'az-list');
      f.children.forEach(function (id) { var g = data.groups[id]; l2.appendChild(row(g, g.items.length, function () { path = [f.id, id]; draw(); window.scrollTo(0, 0); nav(); })); });
      body.appendChild(l2);
    } else {
      var g = data.groups[path[1]];
      body.appendChild(el('h3', 'sub', title(g)));
      g.items.forEach(function (it, i) { body.appendChild(item(path[1], it, i)); });
    }
  }

  function nav() { if (window.athanNavPush) window.athanNavPush(); }
  function row(o, n, fn) {
    var b = el('button'); b.type = 'button';
    var txt = el('span'); txt.appendChild(document.createTextNode(title(o)));
    if (lang() !== 'ar') { var ar = el('div', 'ar', o.titleAr); ar.setAttribute('dir', 'rtl'); txt.appendChild(ar); }
    b.appendChild(txt); b.appendChild(el('small', '', n));
    b.addEventListener('click', fn);
    return b;
  }

  function item(gid, it, i) {
    var card = el('div', 'card az-item'), l = lang();
    var sub = l === 'ar' ? it.subtitleAr : pick(it, 'subtitle'); if (sub) card.appendChild(el('div', 'az-sub', sub));
    var before = l === 'ar' ? it.noteBefore : pick(it, 'noteBefore'); if (before) card.appendChild(el('div', 'az-note', before));
    card.appendChild(el('div', 'az-ar', it.text || ''));
    if (l !== 'ar') {
      var lat = l === 'fr' ? (it.latinFr || it.latin) : l === 'es' ? it.latin : (it.latinEn || it.latin);
      if (lat) card.appendChild(el('div', 'az-lat', lat));
      var tr = pick(it, 'explanation'); if (tr) card.appendChild(el('div', 'az-tr', tr));
    }
    var after = l === 'ar' ? it.noteAfter : pick(it, 'noteAfter'); if (after) card.appendChild(el('div', 'az-note', after));
    var note = l === 'ar' ? it.note : pick(it, 'note'); if (note) card.appendChild(el('div', 'az-note', note));
    var max = it.count || 1;
    if (!it.noCounter) {
      var k = gid + ':' + i, wrap = el('div', 'az-count'), tap = el('button', 'tap'), rs = el('button', 'reset', ctx.t('az_reset'));
      tap.type = 'button'; rs.type = 'button';
      var show = function () { var n = counts.c[k] || 0; tap.textContent = n + ' / ' + max; tap.classList.toggle('done', n >= max); };
      tap.addEventListener('click', function () { var n = counts.c[k] || 0; if (n < max) { counts.c[k] = n + 1; saveCounts(); if (navigator.vibrate) navigator.vibrate(10); } show(); });
      rs.addEventListener('click', function () { delete counts.c[k]; saveCounts(); show(); });
      show(); wrap.appendChild(tap); wrap.appendChild(rs); card.appendChild(wrap);
    }
    return card;
  }

  window.AzkarUI = { init: function (c) { ctx = c; }, path: function () { return path.slice(); }, setPath: function (p) { path = p.slice(); draw(); window.scrollTo(0, 0); }, render: render, open: function () { counts = load(); render(); } };
})();
