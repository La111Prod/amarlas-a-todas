/* Motor de reproducción. Un solo elemento <audio> hace streaming del archivo (el navegador pide solo
   lo que necesita). Web Audio se usa únicamente para analizar el sonido que ya está sonando:
   si no está disponible, la música suena igual y solo falta el visualizador. */
(function () {
  'use strict';
  var Ares = window.Ares;

  function Engine() {
    this.a = new Audio();
    this.a.preload = 'metadata';
    this.a.setAttribute('playsinline', '');
    this.tracks = [];
    this.index = -1;
    this.order = [];
    this.played = {};
    this.errors = {};
    this.shuffle = !!Ares.store.get('shuffle', false);
    this.repeat = Ares.store.get('repeat', 'off');
    if (['off', 'one', 'all'].indexOf(this.repeat) < 0) this.repeat = 'off';
    var v = Number(Ares.store.get('vol', 0.9));
    this.volume = isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.9;
    this.muted = false;
    this.playing = false;
    this.loading = false;
    this.wantPlay = false;
    this.consecErrors = 0;
    this.graph = null;
    this._tried = false;
    this.ls = {};
    this._bind();
    this._applyVolume();
  }

  Engine.prototype.on = function (ev, fn) { (this.ls[ev] = this.ls[ev] || []).push(fn); };
  Engine.prototype.emit = function (ev, data) {
    (this.ls[ev] || []).slice().forEach(function (fn) { try { fn(data); } catch (e) { if (window.console) console.error(e); } });
  };

  Engine.prototype._bind = function () {
    var self = this, a = this.a;
    a.addEventListener('playing', function () { self._preloadNext(); self.playing = true; self.loading = false; self.consecErrors = 0; self.played[self.index] = true; self.emit('loading', false); self.emit('state'); });
    a.addEventListener('pause', function () { if (a.ended) return; self.playing = false; self.emit('state'); });
    a.addEventListener('ended', function () { self.playing = false; self.emit('state'); self.next(true); });
    a.addEventListener('timeupdate', function () { self.emit('time'); });
    a.addEventListener('seeked', function () { self.emit('time'); });
    a.addEventListener('waiting', function () { if (self.wantPlay) { self.loading = true; self.emit('loading', true); } });
    a.addEventListener('stalled', function () { if (self.wantPlay && !self.playing) { self.loading = true; self.emit('loading', true); } });
    a.addEventListener('canplay', function () { self.loading = false; self.emit('loading', false); });
    a.addEventListener('loadedmetadata', function () {
      var t = self.tracks[self.index];
      if (t && isFinite(a.duration) && a.duration > 0 && Math.abs((t.duration || 0) - a.duration) > 1) {
        t.duration = a.duration;
        self.emit('duration', self.index);
      }
      self.emit('time');
    });
    a.addEventListener('error', function () { self._fail(); });
    a.addEventListener('volumechange', function () { self.emit('volume'); });
  };

  /* Baja por adelantado el próximo tema para que el cambio con la pantalla apagada sea inmediato */
  Engine.prototype._preloadNext = function () {
    try {
      if (navigator.connection && navigator.connection.saveData) return;
      var pos = this.order.indexOf(this.index), nx = pos >= 0 && pos < this.order.length - 1 ? this.order[pos + 1] : (this.repeat === 'all' ? this.order[0] : -1);
      var t = nx >= 0 && nx !== this.index ? this.tracks[nx] : null;
      if (!t) return;
      if (!this._pre) { this._pre = new Audio(); this._pre.preload = 'auto'; this._pre.muted = true; }
      if (this._pre.getAttribute('data-src') !== t.src) { this._pre.setAttribute('data-src', t.src); this._pre.src = t.src; try { this._pre.load(); } catch (x) { /* nada */ } }
    } catch (x) { /* nada */ }
  };

  Engine.prototype._ensureGraph = function () {
    if (this._tried || this.noGraph) return;
    this._tried = true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var src = ctx.createMediaElementSource(this.a);
      var an = ctx.createAnalyser();
      an.fftSize = 1024;
      an.smoothingTimeConstant = 0.78;
      src.connect(an);
      an.connect(ctx.destination);
      var self = this;
      /* si el sistema suspende el audio (pantalla apagada, otra app), intentar retomarlo */
      ctx.onstatechange = function () { if ((ctx.state === 'suspended' || ctx.state === 'interrupted') && self.wantPlay) { try { ctx.resume().catch(function () { /* nada */ }); } catch (x) { /* nada */ } } };
      this.graph = { ctx: ctx, analyser: an, freq: new Uint8Array(an.frequencyBinCount), wave: new Uint8Array(an.fftSize) };
      this.emit('graph');
    } catch (e) {
      this.graph = null;
    }
  };

  Engine.prototype._applyVolume = function () {
    this.a.volume = this.muted ? 0 : this.volume;
  };

  Engine.prototype.buildOrder = function (keepCurrent) {
    var n = this.tracks.length, o = [], i;
    for (i = 0; i < n; i++) o.push(i);
    if (this.shuffle) {
      for (i = n - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1)), t = o[i]; o[i] = o[j]; o[j] = t;
      }
      if (keepCurrent && this.index >= 0) {
        o.splice(o.indexOf(this.index), 1);
        o.unshift(this.index);
      }
    }
    this.order = o;
  };

  Engine.prototype.setTracks = function (tracks) {
    this.stop();
    this.tracks = tracks || [];
    this.index = -1;
    this.played = {};
    this.errors = {};
    this.consecErrors = 0;
    this.a.removeAttribute('src');
    try { this.a.load(); } catch (e) { /* nada */ }
    this.buildOrder(false);
    this.emit('tracks');
    this.emit('track', -1);
    this.emit('time');
  };

  Engine.prototype.select = function (i, opts) {
    opts = opts || {};
    if (i < 0 || i >= this.tracks.length) return;
    if (i === this.index && !opts.force) {
      if (opts.play) this.play();
      return;
    }
    if (i === this.index) {
      try { this.a.currentTime = 0; } catch (e) { /* nada */ }
    } else {
      this.index = i;
      this.a.src = this.tracks[i].src;
      this.emit('track', i);
    }
    this.emit('time');
    if (opts.play) this.play();
  };

  Engine.prototype.play = function () {
    var self = this;
    if (!this.tracks.length) return Promise.resolve(false);
    if (this.index < 0) this.select(this.order[0] || 0, {});
    this.wantPlay = true;
    this._ensureGraph();
    if (this.graph && this.graph.ctx.state === 'suspended') this.graph.ctx.resume().catch(function () { /* nada */ });
    var p = this.a.play();
    if (p && p.then) {
      return p.then(function () { return true; }, function (e) {
        if (e && e.name === 'NotAllowedError') { self.wantPlay = false; self.emit('blocked'); }
        else if (e && e.name !== 'AbortError') self._fail();
        return false;
      });
    }
    return Promise.resolve(true);
  };

  Engine.prototype.pause = function () { this.wantPlay = false; this.a.pause(); };
  Engine.prototype.toggle = function () { if (this.playing || this.wantPlay) this.pause(); else this.play(); };

  Engine.prototype.stop = function () {
    this.wantPlay = false;
    this.a.pause();
    try { this.a.currentTime = 0; } catch (e) { /* nada */ }
    this.playing = false;
    this.loading = false;
    this.emit('loading', false);
    this.emit('state');
    this.emit('time');
  };

  Engine.prototype.next = function (auto) {
    if (!this.tracks.length) return;
    var pos = this.order.indexOf(this.index), n = this.order.length;
    var keep = auto ? true : (this.playing || this.wantPlay);
    if (auto && this.repeat === 'one' && this.index >= 0) {
      try { this.a.currentTime = 0; } catch (e) { /* nada */ }
      this.play();
      return;
    }
    if (pos < 0) this.select(this.order[0], { play: keep });
    else if (pos < n - 1) this.select(this.order[pos + 1], { play: keep });
    else if (this.repeat === 'all') {
      if (this.shuffle) this.buildOrder(false);
      this.select(this.order[0], { play: keep, force: this.order[0] === this.index });
    } else if (auto) {
      this.stop();
      this.emit('albumend');
    }
  };

  Engine.prototype.prev = function () {
    if (!this.tracks.length) return;
    var pos = this.order.indexOf(this.index), keep = this.playing || this.wantPlay;
    if (this.a.currentTime > 3 || pos < 0) {
      try { this.a.currentTime = 0; } catch (e) { /* nada */ }
      if (pos < 0) this.select(this.order[0], { play: keep });
      return;
    }
    if (pos > 0) this.select(this.order[pos - 1], { play: keep });
    else if (this.repeat === 'all') this.select(this.order[this.order.length - 1], { play: keep });
    else { try { this.a.currentTime = 0; } catch (e) { /* nada */ } }
  };

  Engine.prototype.seek = function (sec) {
    var d = this.duration();
    if (!isFinite(d) || d <= 0) return;
    try { this.a.currentTime = Math.min(Math.max(0, sec), d); } catch (e) { /* nada */ }
  };
  Engine.prototype.seekBy = function (delta) { this.seek(this.a.currentTime + delta); };

  Engine.prototype.position = function () { return this.a.currentTime || 0; };
  Engine.prototype.duration = function () {
    var d = this.a.duration;
    if (isFinite(d) && d > 0) return d;
    var t = this.tracks[this.index];
    return t && t.duration ? t.duration : 0;
  };

  Engine.prototype.setVolume = function (v) {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.volume > 0) this.muted = false;
    Ares.store.set('vol', this.volume);
    this._applyVolume();
    this.emit('volume');
  };
  Engine.prototype.toggleMute = function () { this.muted = !this.muted; this._applyVolume(); this.emit('volume'); };

  Engine.prototype.toggleShuffle = function () {
    this.shuffle = !this.shuffle;
    Ares.store.set('shuffle', this.shuffle);
    this.buildOrder(true);
    this.emit('mode');
  };
  Engine.prototype.cycleRepeat = function () {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    Ares.store.set('repeat', this.repeat);
    this.emit('mode');
  };

  Engine.prototype._fail = function () {
    var i = this.index;
    if (i < 0) return;
    this.errors[i] = true;
    this.playing = false;
    this.loading = false;
    this.emit('loading', false);
    this.emit('error', { index: i });
    this.emit('state');
    this.consecErrors++;
    if (this.wantPlay && this.consecErrors < this.tracks.length) this.next(true);
    else { this.wantPlay = false; }
  };

  /* Quita el error de una pista (por ejemplo al reintentar) */
  Engine.prototype.clearError = function (i) { delete this.errors[i]; };

  Ares.Engine = Engine;
})();
