/* Aplicación pública: carga el catálogo, muestra el álbum y controla el reproductor.
   El editor (js/editor.js) solo se descarga si la plataforma confirma que quien mira puede editar. */
(function () {
  'use strict';
  var Ares = window.Ares, $ = Ares.$, h = Ares.h, fmt = Ares.fmt;

  var ICON_PLAY = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5l11 6.5-11 6.5z" fill="currentColor"/></svg>';
  var ICON_DOWN = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 1h4v6h3L8 13 3 7h3z" fill="currentColor"/><rect x="2" y="14" width="12" height="2" fill="currentColor"/></svg>';
  var ICON_PAUSE = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="4" height="12" fill="currentColor"/><rect x="9" y="2" width="4" height="12" fill="currentColor"/></svg>';

  function App() {
    var self = this;
    this.catalog = null;
    this.album = null;
    this.mode = 'player';
    this.preview = false;
    this.introShown = {};
    this.introRun = 0;
    this.dragging = false;
    this.selfHash = null;
    this.canEdit = false;
    this.engine = new Ares.Engine();
    /* En celulares el visualizador (Web Audio) arranca apagado: algunos sistemas cortan el sonido al apagar la pantalla si pasa por ahí */
    var isTouch = !!((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)));
    this.engine.noGraph = Ares.store.get('vizaudio', isTouch ? 'off' : 'on') === 'off';
    this.viz = new Ares.Visualizer($('#viz'), this.engine);
    this.viz.setMode(this.viz.mode);
    this.bindUI();
    this.bindEngine();
    this.viz.onNoSignal = function () { self.say('El navegador no entrega señal de audio al visualizador. La música suena igual.', true); };
    this.syncTransport();
    this.loadAll();
  }

  /* ---------- carga ---------- */
  App.prototype.loadAll = function () {
    var self = this;
    this.setState('loading');
    Ares.loadCatalog().then(function (cat) {
      self.catalog = cat;
      var t = $('#tbConn'); t.textContent = 'CONECTADO'; t.dataset.ok = 'true';
      self.route();
      self.detectEditor();
    }).catch(function () {
      var t = $('#tbConn'); t.textContent = 'SIN CONEXIÓN'; t.dataset.ok = 'false';
      self.setState('error');
    });
  };

  App.prototype.setState = function (kind, extra) {
    var box = $('#stateBox'), pv = $('#playerView');
    box.textContent = '';
    if (kind === 'ok') { box.hidden = true; pv.hidden = this.mode === 'editor'; return; }
    pv.hidden = true;
    $('#transport').hidden = true;
    box.hidden = false;
    var self = this;
    if (kind === 'loading') box.append(h('div', { class: 'big', text: 'Conectando…' }), h('p', { text: 'Buscando el catálogo de álbumes.' }));
    else if (kind === 'error') box.append(h('div', { class: 'big', text: 'Sin conexión' }), h('p', { text: 'No se pudo cargar el catálogo. Revisá tu conexión e intentá de nuevo.' }), h('button', { class: 'btn', type: 'button', text: 'Reintentar', onclick: function () { self.loadAll(); } }));
    else if (kind === 'notfound') box.append(h('div', { class: 'big', text: 'Álbum no encontrado' }), h('p', { text: 'No existe ningún álbum con el identificador «' + extra + '».' }), this.catalog && this.catalog.albums.length ? h('a', { href: '#' + this.catalog.albums[0].slug, text: 'Ir a ' + this.catalog.albums[0].title }) : null);
    else if (kind === 'empty') box.append(h('div', { class: 'big', text: 'Sin álbumes' }), h('p', { text: 'Todavía no hay álbumes publicados.' }));
  };

  /* ---------- rutas por hash: #album  y  #album--3 ---------- */
  App.prototype.route = function () {
    var cat = this.catalog;
    if (!cat || this.mode === 'editor' || this.preview) return;
    var p = Ares.parseHash(location.hash);
    if (!cat.albums.length) { this.setState('empty'); return; }
    var album = p.slug ? cat.albums.filter(function (a) { return a.slug === p.slug; })[0] : cat.albums[0];
    if (!album) { this.album = null; this.engine.setTracks([]); this.setState('notfound', p.slug); return; }
    if (!this.album || this.album.slug !== album.slug) this.showAlbum(album, {});
    else this.setState('ok');
    if (p.track && p.track <= album.tracks.length && this.engine.index !== p.track - 1) {
      this.engine.select(p.track - 1, {});
      this.say('Tema ' + p.track + ' listo: «' + this.engine.tracks[p.track - 1].title + '». Tocá reproducir.');
    }
  };

  App.prototype.writeHash = function () {
    if (this.preview || !this.album || this.engine.index < 0) return;
    var hs = Ares.buildHash(this.album.slug, this.engine.index + 1);
    if (location.hash === '#' + hs) return;
    this.selfHash = '#' + hs;
    try { history.replaceState(null, '', '#' + hs); } catch (e) { try { location.hash = hs; } catch (e2) { /* nada */ } }
  };

  /* ---------- álbum ---------- */
  App.prototype.showAlbum = function (album, opts) {
    var self = this;
    this.album = album;
    this.preview = !!opts.preview;
    var tracks = album.tracks.map(function (t, i) {
      return { n: i + 1, title: t.title || 'Tema ' + (i + 1), artist: t.artist || album.artist, duration: t.duration || 0, src: t.src || Ares.fileUrl(t.file) };
    });
    this.engine.setTracks(tracks);
    this.setState('ok');
    $('#transport').hidden = false;
    document.title = album.title + (album.artist ? ' — ' + album.artist : '');
    $('#tbTitle').textContent = album.title + (album.artist ? ' — ' + album.artist : '') + '  ·  ' + this.catalog.site.name;
    $('#albTitle').textContent = album.title;
    $('#albArtist').textContent = album.artist;
    var relTxt = '';
    if (album.release) {
      var rp = album.release.split('-'), rd = new Date(+rp[0], +rp[1] - 1, +rp[2]), today = new Date(); today.setHours(0, 0, 0, 0);
      relTxt = (rd > today ? 'Sale el ' : 'Salió el ') + rp[2] + '/' + rp[1] + '/' + rp[0];
    } else if (album.year) relTxt = 'Año ' + album.year;
    $('#albYear').textContent = relTxt;
    $('#albYear').hidden = !relTxt;
    this.loadPlays();
    this.renderLinks(album);
    $('#albStatus').textContent = album.status || '';
    $('#albStatus').parentNode.hidden = !album.status;
    $('#albDesc').textContent = album.description || '';
    $('#albDesc').hidden = !album.description;
    $('#ovArtist').textContent = album.artist;
    $('#ovTitle').textContent = album.title;
    var coverUrl = album.coverSrc || (album.cover ? Ares.fileUrl(album.cover) : '');
    var img = $('#coverImg');
    img.hidden = true; $('#coverEmpty').hidden = false;
    if (coverUrl) {
      img.onload = function () { img.hidden = false; $('#coverEmpty').hidden = true; };
      img.onerror = function () { img.hidden = true; $('#coverEmpty').hidden = false; };
      img.src = coverUrl;
    } else img.removeAttribute('src');
    this.viz.setCover(coverUrl);
    this.coverUrl = coverUrl;
    this.renderOthers();
    this.renderRows();
    this.syncDownBtn();
    this.syncNow();
    this.syncTransport();
    this.introRun++; $('#warn').hidden = true;
    this.say(tracks.length ? 'Álbum cargado: ' + tracks.length + (tracks.length === 1 ? ' tema.' : ' temas.') : 'Este álbum todavía no tiene temas publicados.');
  };

  App.prototype.renderOthers = function () {
    var self = this, cat = this.catalog, list = $('#othersList');
    list.textContent = '';
    var show = cat.albums.length > 1 && !this.preview;
    $('#others').hidden = !show;
    if (!show) return;
    cat.albums.forEach(function (a) {
      var link = h('a', { href: '#' + a.slug, text: a.title + (a.artist ? ' — ' + a.artist : '') });
      if (self.album && a.slug === self.album.slug) link.setAttribute('aria-current', 'true');
      list.appendChild(h('li', null, link));
    });
  };

  App.prototype.renderRows = function () {
    var self = this, tb = $('#rows'), e = this.engine;
    tb.textContent = '';
    if (!e.tracks.length) {
      tb.appendChild(h('tr', null, h('td', { colspan: '5', style: 'padding:14px;text-align:center;color:#4c4f55', text: 'Todavía no hay temas publicados en este álbum.' })));
    }
    e.tracks.forEach(function (t, i) {
      var btn = h('button', { class: 'tbtn', type: 'button', 'aria-label': 'Reproducir tema ' + t.n + ': ' + t.title, onclick: function () { self.pick(i); } }, t.title, t.artist && t.artist !== self.album.artist ? h('small', { text: t.artist }) : null);
      var tr = h('tr', { class: 'row', 'data-i': i, onclick: function (ev) { if (ev.target.closest('button, a')) return; self.pick(i); } },
        h('td', { class: 'c-n', text: String(t.n) }),
        h('td', { class: 'c-t' }, btn),
        h('td', { class: 'c-d', text: t.duration ? fmt(t.duration) : '--:--' }),
        h('td', { class: 'c-s' }),
        h('td', { class: 'c-dl' }, h('a', { class: 'dl', href: t.src, download: self.fileName(t), 'aria-label': 'Descargar ' + t.title, title: 'Descargar mp3' })));
      tr.querySelector('.dl').innerHTML = ICON_DOWN;
      tb.appendChild(tr);
    });
    this.syncRows();
    this.syncStats();
  };

  /* nombre del archivo descargado: «01 - TITULO - Artista.mp3» */
  App.prototype.fileName = function (t) {
    var ext = (String(t.src).split('?')[0].match(/\.([a-z0-9]{2,5})$/i) || [null, 'mp3'])[1].toLowerCase();
    var clean = function (s) { return String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim(); };
    var n = (t.n < 10 ? '0' : '') + t.n;
    return n + ' - ' + clean(t.title) + (this.album && this.album.artist ? ' - ' + clean(this.album.artist) : '') + '.' + ext;
  };

  /* Descarga del álbum completo: arma el zip en el navegador con los mismos mp3 del sitio */
  App.prototype.downloadAlbum = function () {
    var self = this, btn = $('#bDownAlbum'), tracks = this.engine.tracks.slice();
    if (this.zipping || !tracks.length) return;
    this.zipping = true; btn.disabled = true;
    var label = function (t) { btn.innerHTML = ICON_DOWN + '<span>' + t + '</span>'; };
    var fail = function (m) { self.zipping = false; btn.disabled = false; self.syncDownBtn(); self.say(m, true); };
    label('Preparando…');
    var loadZip = window.JSZip ? Promise.resolve() : new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      s.onload = res; s.onerror = function () { rej(new Error('zip')); };
      document.head.appendChild(s);
    });
    loadZip.then(function () {
      var zip = new window.JSZip(), i = 0, base = self.album.title + (self.album.artist ? ' - ' + self.album.artist : '');
      function next() {
        if (i >= tracks.length) return Promise.resolve();
        var t = tracks[i];
        label('Descargando ' + (i + 1) + '/' + tracks.length);
        return fetch(t.src).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
          zip.file(self.fileName(t), buf, { compression: 'STORE' }); i++; return next();
        });
      }
      return next().then(function () {
        var cov = self.album.cover ? Ares.fileUrl(self.album.cover) : '';
        return cov ? fetch(cov).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) { if (b) zip.file('Portada.jpg', b, { compression: 'STORE' }); }).catch(function () { /* sin portada */ }) : null;
      }).then(function () { label('Armando el zip…'); return zip.generateAsync({ type: 'blob' }); }).then(function (blob) {
        var a = document.createElement('a'), u = URL.createObjectURL(blob);
        a.href = u; a.download = base.replace(/[\\/:*?"<>|]+/g, ' ') + '.zip';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
        self.zipping = false; btn.disabled = false; self.syncDownBtn();
        self.say('Descarga lista: ' + a.download);
      });
    }).catch(function () { fail('No se pudo armar la descarga del álbum. Probá bajar los temas de a uno con el botón de la lista.'); });
  };
  App.prototype.syncDownBtn = function () {
    var b = $('#bDownAlbum');
    b.innerHTML = ICON_DOWN + '<span>Descargar álbum</span>';
    b.disabled = !this.engine.tracks.length;
  };

  /* Spotify y YouTube: aparecen el día del lanzamiento, y solo si hay link cargado */
  App.prototype.renderLinks = function (album) {
    var box = $('#listenOn'), list = $('#listenLinks'), l = album.links || {}, released = true;
    list.textContent = '';
    if (album.release) {
      var p = album.release.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]), t = new Date(); t.setHours(0, 0, 0, 0);
      released = d <= t;
    }
    [['spotify', 'Spotify'], ['youtube', 'YouTube']].forEach(function (x) {
      if (released && l[x[0]]) list.appendChild(h('a', { class: 'btn big', href: l[x[0]], target: '_blank', rel: 'noopener noreferrer', text: x[1] }));
    });
    box.hidden = !list.children.length;
  };

  App.prototype.pick = function (i) {
    var e = this.engine;
    if (i === e.index) { e.toggle(); return; }
    e.clearError(i);
    e.select(i, { play: true });
  };

  App.prototype.syncRows = function () {
    var e = this.engine, rows = $('#rows').children;
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i];
      if (!tr.classList.contains('row')) continue;
      var cur = i === e.index, err = !!e.errors[i], st = tr.querySelector('.c-s');
      tr.classList.toggle('cur', cur);
      tr.classList.toggle('err', err);
      tr.classList.toggle('done', !cur && !!e.played[i] && !err);
      var btn = tr.querySelector('.tbtn');
      if (cur) btn.setAttribute('aria-current', 'true'); else btn.removeAttribute('aria-current');
      st.textContent = '';
      if (err) st.textContent = 'Error';
      else if (cur && e.playing) { st.appendChild(h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))); st.appendChild(document.createTextNode('Sonando')); }
      else if (cur && e.loading) st.textContent = 'Cargando';
      else if (cur) st.textContent = 'Pausa';
      else if (e.played[i]) st.textContent = 'Escuchado';
    }
  };

  App.prototype.syncStats = function () {
    var t = this.engine.tracks, tot = 0, n = t.length;
    t.forEach(function (x) { tot += x.duration || 0; });
    $('#stats').textContent = n + (n === 1 ? ' tema' : ' temas') + (tot ? ' · ' + fmt(tot) : '');
  };

  App.prototype.syncNow = function () {
    var e = this.engine, t = e.tracks[e.index];
    $('#nowTitle').textContent = t ? t.title : (this.album ? this.album.title : '');
    $('#nowArtist').textContent = t ? t.artist : (this.album ? this.album.artist : '');
    $('#lcdName').textContent = t ? t.n + '. ' + t.title : 'Sin reproducir';
    if (t) { $('#ovTitle').textContent = t.title; $('#ovArtist').textContent = t.artist; }
    else if (this.album) { $('#ovTitle').textContent = this.album.title; $('#ovArtist').textContent = this.album.artist; }
  };

  /* ---------- barra inferior ---------- */
  App.prototype.syncTransport = function () {
    var e = this.engine, has = e.tracks.length > 0;
    var play = $('#tPlay');
    var on = e.playing || e.wantPlay;
    play.innerHTML = on ? ICON_PAUSE : ICON_PLAY;
    play.setAttribute('aria-label', on ? 'Pausar' : 'Reproducir');
    var pa = $('#bPlayAlbum');
    pa.innerHTML = (on ? ICON_PAUSE : ICON_PLAY) + '<span>' + (on ? 'Pausar álbum' : 'Reproducir álbum') + '</span>';
    pa.disabled = !has;
    ['#tPrev', '#tPlay', '#tStop', '#tNext', '#tShuf', '#tRep'].forEach(function (s) { $(s).disabled = !has; });
    $('#seek').disabled = !has || e.index < 0;
    $('#tShuf').setAttribute('aria-pressed', String(e.shuffle));
    $('#tRep').textContent = e.repeat === 'off' ? 'Rep: no' : e.repeat === 'one' ? 'Rep: 1' : 'Rep: todo';
    $('#tRep').setAttribute('aria-label', 'Repetición: ' + (e.repeat === 'off' ? 'desactivada' : e.repeat === 'one' ? 'una canción' : 'todo el álbum'));
    $('#tMute').setAttribute('aria-pressed', String(e.muted));
    $('#tMute').textContent = e.muted ? 'Mute' : 'Vol';
    $('#vol').value = e.muted ? 0 : e.volume;
  };

  App.prototype.syncTime = function () {
    var e = this.engine, pos = e.position(), dur = e.duration();
    if (!this.dragging) $('#seek').value = dur ? Math.round((pos / dur) * 1000) : 0;
    $('#lcdTime').textContent = (e.index < 0 ? '--:--' : fmt(this.dragging ? ($('#seek').value / 1000) * dur : pos)) + ' / ' + (dur ? fmt(dur) : '--:--');
  };

  App.prototype.say = function (msg, bad) {
    var el = $('#status');
    el.textContent = msg;
    el.className = bad ? 'err' : '';
  };

  /* ---------- eventos del motor ---------- */
  App.prototype.bindEngine = function () {
    var self = this, e = this.engine;
    e.on('track', function (i) {
      self.syncNow(); self.syncRows(); self.syncTime(); self.syncTransport(); self.writeHash(); self.mediaSession();
      var row = $('#rows').children[i];
      if (row) { row.classList.remove('change'); void row.offsetWidth; row.classList.add('change'); var lw = row.closest ? row.closest('.listwrap') : null; if (lw) { var rt = row.offsetTop, rb = rt + row.offsetHeight; if (rt < lw.scrollTop + 30) lw.scrollTop = Math.max(0, rt - 30); else if (rb > lw.scrollTop + lw.clientHeight) lw.scrollTop = rb - lw.clientHeight; } }
    });
    e.on('state', function () {
      self.syncRows(); self.syncTransport();
      if (e.playing) {
        var t = e.tracks[e.index];
        self.say('Sonando: ' + (t ? t.title : ''));
        if (self.album && !self.introShown[self.album.slug]) { self.introShown[self.album.slug] = true; self.showIntro(self.album); }
        self.countPlay();
      } else if (e.index >= 0 && !e.loading) {
        if (!e.errors[e.index]) self.say('En pausa.');
      }
      if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = e.playing ? 'playing' : 'paused'; } catch (x) { /* nada */ } }
    });
    e.on('time', function () { self.syncTime(); });
    e.on('loading', function (on) { if (on) self.say('Cargando el tema…'); self.syncRows(); });
    e.on('duration', function (i) {
      var row = $('#rows').children[i];
      if (row && row.querySelector('.c-d')) row.querySelector('.c-d').textContent = fmt(e.tracks[i].duration);
      self.syncStats(); self.syncTime();
    });
    e.on('error', function (d) {
      var t = e.tracks[d.index];
      self.syncRows();
      self.say('No se pudo reproducir «' + (t ? t.title : '') + '». El archivo puede faltar o tener un formato que este navegador no reproduce.', true);
    });
    e.on('blocked', function () { self.say('El navegador bloqueó la reproducción automática. Tocá reproducir.', true); self.syncTransport(); });
    e.on('albumend', function () { self.say('Fin del álbum.'); });
    e.on('volume', function () { self.syncTransport(); });
    e.on('mode', function () { self.syncTransport(); });
    e.on('tracks', function () { self.syncTransport(); self.syncTime(); });
  };

  /* ---------- advertencia de inicio ---------- */
  App.prototype.showIntro = function (album) {
    if (!album.intro || !album.intro.enabled || !album.intro.text) return;
    var self = this, el = $('#warn'), my = ++this.introRun, t0 = performance.now(), D = 3600;
    $('#warnText').textContent = album.intro.text;
    el.querySelector('.warn-bar').textContent = (album.artist || 'ares') + '.exe — advertencia';
    $('#warnSub').textContent = album.title;
    $('#warnFill').style.width = '0%'; $('#warnPct').textContent = '0%';
    el.hidden = false;
    function step(now) {
      if (my !== self.introRun) return;
      var p = Math.min(1, (now - t0) / D);
      $('#warnFill').style.width = (p * 100).toFixed(1) + '%';
      $('#warnPct').textContent = Math.floor(p * 100) + '%';
      if (p < 1) requestAnimationFrame(step);
      else setTimeout(function () { if (my === self.introRun) el.hidden = true; }, 500);
    }
    requestAnimationFrame(step);
  };
  App.prototype.hideIntro = function () { this.introRun++; $('#warn').hidden = true; };

  /* ---------- diálogos ---------- */
  App.prototype.dialog = function (opts) {
    var m = $('#modal'), prev = document.activeElement, self = this;
    return new Promise(function (resolve) {
      function close(v) { m.hidden = true; m.textContent = ''; self._dlgClose = null; if (prev && prev.focus) { try { prev.focus(); } catch (e) { /* nada */ } } resolve(v); }
      self._dlgClose = close;
      var btns = (opts.buttons || [{ label: 'Cerrar', value: true, primary: true }]).map(function (b) {
        return h('button', { class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''), type: 'button', text: b.label, onclick: function () { close(b.value); } });
      });
      var dlg = h('div', { class: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title },
        h('div', { class: 'dlg-t', text: opts.title }),
        h('div', { class: 'dlg-b' }, opts.body),
        h('div', { class: 'dlg-f' }, btns));
      m.textContent = ''; m.appendChild(dlg); m.hidden = false;
      m.onmousedown = function (ev) { if (ev.target === m) close(opts.cancelValue === undefined ? null : opts.cancelValue); };
      self._dlgCancel = opts.cancelValue === undefined ? null : opts.cancelValue;
      var first = opts.focusLast ? btns[btns.length - 1] : (dlg.querySelector('input,button'));
      if (first) first.focus();
    });
  };

  App.prototype.share = function () {
    var self = this;
    if (this.preview) { this.say('Compartir no está disponible en la vista previa.'); return; }
    if (!this.album) return;
    var site = this.catalog.site.url, base = site || location.href.split('#')[0];
    var albumLink = base + '#' + this.album.slug;
    var e = this.engine, trackLink = e.index >= 0 ? base + '#' + Ares.buildHash(this.album.slug, e.index + 1) : '';
    function row(label, url) {
      var inp = h('input', { class: 'txt', type: 'text', readonly: true, value: url, 'aria-label': label });
      var btn = h('button', { class: 'btn', type: 'button', text: 'Copiar', onclick: function () {
        Ares.copyText(url, inp).then(function (ok) { btn.textContent = ok ? 'Copiado' : 'Seleccionado'; self.say(ok ? 'Enlace copiado.' : 'Copialo con Ctrl+C.'); });
      } });
      return h('div', { class: 'field' }, h('label', { text: label }), h('div', { class: 'copyrow' }, inp, btn));
    }
    var body = [row('Enlace del álbum', albumLink)];
    if (trackLink) body.push(row('Enlace directo a «' + e.tracks[e.index].title + '»', trackLink));
    if (!site) body.push(h('p', { class: 'hint', text: 'Este es el enlace de la página tal como la ves ahora. Quien publica puede fijar la dirección pública definitiva desde el editor.' }));
    var buttons = [{ label: 'Cerrar', value: true, primary: true }];
    if (navigator.share) buttons.unshift({ label: 'Compartir…', value: 'native' });
    this.dialog({ title: 'Compartir', body: body, buttons: buttons }).then(function (v) {
      if (v === 'native') {
        navigator.share({ title: self.album.title + ' — ' + self.album.artist, url: albumLink }).catch(function () {
          Ares.copyText(albumLink).then(function () { self.say('Tu navegador no pudo abrir el menú de compartir. Copié el enlace.'); });
        });
      }
    });
  };

  /* Botón "Compartir álbum": copia directo el enlace del álbum; si no puede, abre el cuadro */
  App.prototype.copyAlbumLink = function () {
    var self = this;
    if (this.preview || !this.album) { this.share(); return; }
    var base = this.catalog.site.url || location.href.split('#')[0];
    var link = base + '#' + this.album.slug, btn = $('#bShare');
    Ares.copyText(link).then(function (ok) {
      if (!ok) { self.share(); return; }
      var old = btn.getAttribute('data-label') || btn.textContent;
      btn.setAttribute('data-label', old);
      btn.textContent = '¡Enlace copiado!';
      self.say('Enlace del álbum copiado: ' + link);
      clearTimeout(self._shT);
      self._shT = setTimeout(function () { btn.textContent = old; }, 2200);
    });
  };

  App.prototype.keysHelp = function () {
    var rows = [['Espacio', 'Reproducir / pausar'], ['← →', 'Retroceder / avanzar 5 s'], ['Mayús + ← →', 'Tema anterior / siguiente'], ['N · P', 'Siguiente · anterior'], ['↑ ↓', 'Volumen'], ['M', 'Silenciar'], ['S', 'Azar'], ['R', 'Repetición'], ['F', 'Pantalla completa']];
    var g = h('div', { class: 'keys' });
    rows.forEach(function (r) { g.append(h('span', null, h('kbd', { text: r[0] })), h('span', { text: r[1] })); });
    this.dialog({ title: 'Atajos de teclado', body: g });
  };

  /* ---------- pantalla completa, interferencia, visualizador ---------- */
  App.prototype.toggleFullscreen = function () {
    var self = this, st = $('#stage');
    try {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (st.requestFullscreen) st.requestFullscreen().catch(function () { self.say('El navegador no permitió la pantalla completa.', true); });
      else self.say('Este navegador no permite pantalla completa aquí.', true);
    } catch (e) { self.say('Este navegador no permite pantalla completa aquí.', true); }
  };

  App.prototype.makeNoise = function () {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d'), im = g.createImageData(128, 128);
    for (var i = 0; i < im.data.length; i += 4) { var v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
    $('#noiseLayer').style.backgroundImage = 'url(' + c.toDataURL() + ')';
  };

  /* ---------- Media Session (pantalla de bloqueo) ---------- */
  App.prototype.mediaSession = function () {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    var e = this.engine, t = e.tracks[e.index], self = this;
    if (!t) return;
    try {
      var art = [];
      if (this.coverUrl && this.coverUrl.indexOf('blob:') !== 0) art.push({ src: new URL(this.coverUrl, location.href).href });
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: this.album.title, artwork: art });
      navigator.mediaSession.setActionHandler('play', function () { e.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { e.pause(); });
      navigator.mediaSession.setActionHandler('previoustrack', function () { e.prev(); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { e.next(false); });
      navigator.mediaSession.setActionHandler('seekto', function (d) { if (d && d.seekTime != null) e.seek(d.seekTime); });
    } catch (x) { /* nada */ }
  };

  /* ---------- editor ---------- */
  App.prototype.detectEditor = function () {
    var self = this;
    function enable(on) { self.canEdit = on; $('#mEditor').hidden = !on; if (on) self.say('Tenés permiso de edición: usá el botón Editor.'); }
    if (!window.claude || !window.claude.use) {
      /* sitio estático: sin editor */
      return;
    }
    window.claude.use('user').then(function (u) {
      if (!u) return false;
      return u.canEdit();
    }).then(function (ok) { enable(!!ok); }, function () { enable(false); });
  };

  /* ---------- escuchas ---------- */
  App.prototype.renderPlays = function (n) {
    var el = $('#tbPlays');
    if (n === null || n === undefined || !isFinite(n)) { el.hidden = true; return; }
    el.textContent = '\u25B6 ' + n.toLocaleString('es-AR') + (n === 1 ? ' ESCUCHA' : ' ESCUCHAS');
    el.title = 'Veces que se tocó reproducir el álbum';
    el.hidden = false;
  };
  App.prototype.loadPlays = function () {
    var self = this;
    this.renderPlays(null);
    if (!window.Ares.Plays || this.preview) return;
    window.Ares.Plays.get().then(function (n) { if (!self.countedNow) self.renderPlays(n); });
  };
  /* Suma una escucha la primera vez que empieza a sonar el álbum en esta visita */
  App.prototype.countPlay = function () {
    var self = this, slug = this.album && this.album.slug;
    if (!slug || this.preview || !window.Ares.Plays) return;
    this.counted = this.counted || {};
    if (this.counted[slug]) return;
    var k = 'ares:escucha:' + slug;
    try { if (sessionStorage.getItem(k)) { this.counted[slug] = true; return; } } catch (x) { /* nada */ }
    this.counted[slug] = true;
    this.countedNow = true;
    window.Ares.Plays.hit().then(function (n) {
      if (n !== null) { try { sessionStorage.setItem(k, '1'); } catch (x) { /* nada */ } self.renderPlays(n); }
      else { self.counted[slug] = false; self.countedNow = false; }
    });
  };

  App.prototype.setMode = function (m) {
    this.mode = m;
    $('#win').dataset.mode = m;
    var ed = m === 'editor';
    $('#editorView').hidden = !ed;
    $('#previewBar').hidden = m !== 'preview';
    $('#playerView').hidden = ed || !this.album;
    $('#transport').hidden = ed || !this.album;
    $('#stateBox').hidden = ed ? true : $('#stateBox').hidden;
  };

  App.prototype.openEditor = function () {
    var self = this;
    if (!this.canEdit) return;
    this.engine.stop(); this.hideIntro();
    function go() { self.setMode('editor'); window.Ares.Editor.mount(self, $('#editorView')); }
    if (window.Ares.Editor) { go(); return; }
    var s = document.createElement('script');
    s.src = 'js/editor.js';
    s.onload = go;
    s.onerror = function () { self.say('No se pudo cargar el editor.', true); };
    document.head.appendChild(s);
  };

  /* El editor llama a esto cuando termina */
  App.prototype.closeEditor = function (newCatalog) {
    this.engine.stop();
    this.preview = false;
    if (newCatalog) { this.catalog = Ares.normalizeCatalog(newCatalog); this.album = null; }
    this.setMode('player');
    this.route();
    if (!this.album && this.catalog.albums.length) this.showAlbum(this.catalog.albums[0], {});
  };

  App.prototype.enterPreview = function (album) {
    this.engine.stop(); this.hideIntro();
    this.introShown = {};
    this.preview = true;
    this.setMode('preview');
    this.showAlbum(album, { preview: true });
    window.scrollTo(0, 0);
  };
  App.prototype.exitPreview = function () {
    this.engine.stop(); this.hideIntro();
    this.preview = false;
    this.album = null;
    this.setMode('editor');
  };

  /* ---------- enlaces entre controles y acciones ---------- */
  App.prototype.bindUI = function () {
    var self = this, e = this.engine;
    $('#tPlay').addEventListener('click', function () { e.toggle(); });
    $('#tStop').addEventListener('click', function () { e.stop(); self.say('Detenido.'); });
    $('#tNext').addEventListener('click', function () { e.next(false); });
    $('#tPrev').addEventListener('click', function () { e.prev(); });
    $('#tShuf').addEventListener('click', function () { e.toggleShuffle(); self.say(e.shuffle ? 'Reproducción aleatoria activada.' : 'Reproducción aleatoria desactivada.'); });
    $('#tRep').addEventListener('click', function () { e.cycleRepeat(); self.say(e.repeat === 'off' ? 'Sin repetición.' : e.repeat === 'one' ? 'Repite el tema actual.' : 'Repite todo el álbum.'); });
    $('#tMute').addEventListener('click', function () { e.toggleMute(); });
    $('#vol').addEventListener('input', function (ev) { e.setVolume(parseFloat(ev.target.value)); });
    var seek = $('#seek');
    seek.addEventListener('input', function () { self.dragging = true; self.syncTime(); });
    seek.addEventListener('change', function () { e.seek((seek.value / 1000) * e.duration()); self.dragging = false; self.syncTime(); });

    $('#mShare').addEventListener('click', function () { self.share(); });
    $('#bShare').addEventListener('click', function () { self.copyAlbumLink(); });
    $('#bDownAlbum').addEventListener('click', function () { self.downloadAlbum(); });
    $('#bPlayAlbum').addEventListener('click', function () {
      var e = self.engine;
      if (e.playing || e.wantPlay) e.pause();
      else if (e.index < 0) e.select(e.order[0] || 0, { play: true });
      else e.play();
    });
    $('#mKeys').addEventListener('click', function () { self.keysHelp(); });
    $('#mFs').addEventListener('click', function () { self.toggleFullscreen(); });
    $('#mEditor').addEventListener('click', function () { self.openEditor(); });
    $('#bBackEditor').addEventListener('click', function () { self.exitPreview(); });
    $('#warn').addEventListener('click', function () { self.hideIntro(); });

    Ares.$$('[data-vis]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.vis === self.viz.mode));
      b.addEventListener('click', function () {
        self.viz.setMode(b.dataset.vis);
        Ares.$$('[data-vis]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });

    this.makeNoise();
    var noisy = !!Ares.store.get('noise', false);
    var noiseBtn = $('#mNoise');
    function applyNoise() { $('#stage').classList.toggle('noisy', noisy); noiseBtn.setAttribute('aria-pressed', String(noisy)); }
    applyNoise();
    noiseBtn.addEventListener('click', function () { noisy = !noisy; Ares.store.set('noise', noisy); applyNoise(); });

    var THEMES = [{ id: 'clasico', name: 'Clásico' }, { id: 'amarlas', name: 'Amarlas' }, { id: 'emergencia', name: 'Emergencia' }, { id: 'rosas', name: 'Rosas' }];
    var themeId = Ares.store.get('theme', 'clasico');
    if (!THEMES.some(function (t) { return t.id === themeId; })) themeId = 'clasico';
    var themeBtn = $('#mTheme');
    function applyTheme() {
      var t = THEMES.filter(function (x) { return x.id === themeId; })[0];
      if (themeId === 'clasico') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', themeId);
      themeBtn.textContent = 'Tema: ' + t.name;
      themeBtn.setAttribute('aria-label', 'Cambiar el tema de color. Actual: ' + t.name);
      if (Ares.Visualizer && Ares.Visualizer.refreshColors) Ares.Visualizer.refreshColors();
      if (self.viz) self.viz.draw();
    }
    applyTheme();
    themeBtn.addEventListener('click', function () {
      var i = THEMES.map(function (x) { return x.id; }).indexOf(themeId);
      themeId = THEMES[(i + 1) % THEMES.length].id;
      Ares.store.set('theme', themeId); applyTheme();
    });

    var vizBtn = $('#mViz');
    function syncViz() {
      var off = self.engine.noGraph;
      vizBtn.textContent = 'Visualizador: ' + (off ? 'no' : 'sí');
      vizBtn.setAttribute('aria-pressed', String(!off));
      vizBtn.title = off ? 'Encenderlo hace que el audio pase por el visualizador' : 'Apagarlo recarga la página';
      $('#vizOff').hidden = !off;
    }
    function setViz(on) {
      Ares.store.set('vizaudio', on ? 'on' : 'off');
      if (on) { self.engine.noGraph = false; self.engine._tried = false; if (self.engine.playing) self.engine._ensureGraph(); syncViz(); self.say('Visualizador encendido. Con la pantalla apagada puede cortarse el sonido en algunos celulares.'); }
      else if (self.engine.graph) location.reload();
      else { self.engine.noGraph = true; syncViz(); }
    }
    syncViz();
    vizBtn.addEventListener('click', function () { setViz(self.engine.noGraph); });
    $('#vizOn').addEventListener('click', function () { setViz(true); });

    var mBtn = $('#mMascot');
    if (Ares.Mascot) {
      var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.mascot = new Ares.Mascot(this);
      var mOn = Ares.store.get('mascot', !reduce);
      var applyMascot = function () { mBtn.setAttribute('aria-pressed', String(mOn)); self.mascot.setEnabled(mOn); };
      applyMascot();
      mBtn.addEventListener('click', function () { mOn = !mOn; Ares.store.set('mascot', mOn); applyMascot(); self.say(mOn ? 'Don Bigote vuelve a aparecer mientras suena un tema.' : 'Don Bigote descansa.'); });
    } else { mBtn.hidden = true; }

    document.addEventListener('fullscreenchange', function () {
      $('#mFs').textContent = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa';
      self.viz.resize(); self.viz.draw();
    });
    window.addEventListener('hashchange', function () {
      if (self.selfHash && location.hash === self.selfHash) { self.selfHash = null; return; }
      self.route();
    });
    document.addEventListener('keydown', function (ev) { self.onKey(ev); });
  };

  App.prototype.onKey = function (ev) {
    var e = this.engine;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (!$('#modal').hidden) { if (ev.key === 'Escape' && this._dlgClose) this._dlgClose(this._dlgCancel); return; }
    if (!$('#warn').hidden && (ev.key === 'Escape' || ev.key === 'Enter')) { this.hideIntro(); return; }
    if (this.mode === 'editor') return;
    var t = ev.target, tag = t && t.tagName, isRange = tag === 'INPUT' && t.type === 'range';
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !isRange) || (t && t.isContentEditable)) return;
    var k = ev.key;
    if (k === ' ') { if (tag === 'BUTTON') return; ev.preventDefault(); e.toggle(); return; }
    if (isRange && (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown')) return;
    switch (k) {
      case 'ArrowRight': ev.preventDefault(); if (ev.shiftKey) e.next(false); else e.seekBy(5); break;
      case 'ArrowLeft': ev.preventDefault(); if (ev.shiftKey) e.prev(); else e.seekBy(-5); break;
      case 'ArrowUp': ev.preventDefault(); e.setVolume(e.volume + 0.05); break;
      case 'ArrowDown': ev.preventDefault(); e.setVolume(e.volume - 0.05); break;
      case 'n': case 'N': e.next(false); break;
      case 'p': case 'P': e.prev(); break;
      case 'm': case 'M': e.toggleMute(); break;
      case 's': case 'S': e.toggleShuffle(); break;
      case 'r': case 'R': e.cycleRepeat(); break;
      case 'f': case 'F': this.toggleFullscreen(); break;
      case '?': this.keysHelp(); break;
    }
  };

  Ares.app = new App();
})();
