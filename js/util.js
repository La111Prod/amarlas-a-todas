/* Utilidades comunes. Todo cuelga del espacio de nombres global Ares. */
(function () {
  'use strict';
  var Ares = (window.Ares = window.Ares || {});

  Ares.$ = function (s, r) { return (r || document).querySelector(s); };
  Ares.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* h('div', {class:'x', onclick:fn}, 'texto', otroNodo) */
  Ares.h = function (tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'value') el.value = v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x != null) el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
      else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  };

  Ares.fmt = function (s) {
    if (s == null || !isFinite(s) || s < 0) return '--:--';
    s = Math.floor(s);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    var mm = h ? (m < 10 ? '0' + m : '' + m) : (m < 10 ? '0' + m : '' + m);
    return (h ? h + ':' : '') + mm + ':' + (r < 10 ? '0' + r : r);
  };

  Ares.fmtBytes = function (b) {
    if (b == null) return '';
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(0) + ' KB';
    return (b / 1048576).toFixed(1) + ' MB';
  };

  Ares.store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('ares:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem('ares:' + k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }
  };

  /* "--" está reservado para separar álbum y pista en los enlaces */
  Ares.slugify = function (s) {
    s = String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    s = s.replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    return s.slice(0, 48).replace(/-$/, '');
  };

  Ares.uid = function () { return Math.random().toString(36).slice(2, 8); };

  /* #slug  o  #slug--3  (pista 3). Solo letras, números y guiones: es lo que admite la plataforma. */
  Ares.parseHash = function (h) {
    h = String(h || '').replace(/^#/, '');
    if (!h) return { slug: '', track: null };
    var i = h.indexOf('--');
    if (i < 0) return { slug: h, track: null };
    var n = parseInt(h.slice(i + 2), 10);
    return { slug: h.slice(0, i), track: isFinite(n) && n > 0 ? n : null };
  };
  Ares.buildHash = function (slug, n) { return slug + (n ? '--' + n : ''); };

  /* Solo rutas relativas dentro de audio/ y covers/ */
  Ares.safePath = function (p) {
    p = String(p || '');
    if (!/^(audio|covers)\/[A-Za-z0-9._\-\/ ()]+$/.test(p) || p.indexOf('..') >= 0) return '';
    return p;
  };
  Ares.fileUrl = function (p) { return p.split('/').map(encodeURIComponent).join('/'); };

  Ares.copyText = function (text, inputEl) {
    function fallback() {
      try {
        var el = inputEl || Ares.h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;left:-9999px' });
        if (!inputEl) { el.value = text; document.body.appendChild(el); }
        el.focus(); el.select();
        var ok = document.execCommand && document.execCommand('copy');
        if (!inputEl) el.remove();
        return Promise.resolve(!!ok);
      } catch (e) { return Promise.resolve(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    }
    return fallback();
  };
})();
