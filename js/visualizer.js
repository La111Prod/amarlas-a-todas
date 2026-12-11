/* Visualizador: lee el AnalyserNode del motor. Solo anima mientras suena (y unos cuadros al pausar para
   que las barras bajen). Si el navegador no entrega señal de audio, avisa en lugar de inventar movimiento. */
(function () {
  'use strict';
  var Ares = window.Ares;
  /* colores: se leen de las variables CSS del tema activo (--viz-*) */
  var C = { bg: '#050505', lo: '#ff7a00', mid: '#ff9d00', hi: '#ffd400', peak: '#ff2a1a', grid: '#2a0a06', ring: '#d40000' };
  function refreshColors() {
    try {
      var cs = getComputedStyle(document.documentElement);
      var map = { bg: '--viz-bg', lo: '--viz-lo', mid: '--viz-mid', hi: '--viz-hi', peak: '--viz-peak', grid: '--viz-grid', ring: '--viz-ring' };
      for (var k in map) { var val = cs.getPropertyValue(map[k]).trim(); if (val) C[k] = val; }
    } catch (e) { /* se quedan los colores por defecto */ }
  }

  function Visualizer(canvas, engine) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.engine = engine;
    var m = Ares.store.get('vis', 'bars');
    this.mode = ['bars', 'wave', 'circle'].indexOf(m) >= 0 ? m : 'bars';
    this.raf = 0;
    this.peaks = [];
    this.levels = [];
    this.cover = null;
    this.w = 0; this.h = 0; this.dpr = 1;
    this.silent = 0;
    this.warned = false;
    this.rot = 0;
    this.onNoSignal = null;
    var self = this;
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(function () { self.resize(); self.draw(); });
      this.ro.observe(canvas.parentNode || canvas);
    } else {
      window.addEventListener('resize', function () { self.resize(); self.draw(); });
    }
    engine.on('state', function () { self.kick(); });
    engine.on('graph', function () { self.kick(); });
    document.addEventListener('visibilitychange', function () { self.kick(); });
    this.resize();
    this.draw();
  }

  Visualizer.prototype.setMode = function (m) {
    this.mode = m;
    Ares.store.set('vis', m);
    this.draw();
  };

  Visualizer.prototype.setCover = function (url) {
    var self = this;
    this.cover = null;
    if (!url) { this.draw(); return; }
    var im = new Image();
    im.onload = function () { self.cover = im; self.draw(); };
    im.onerror = function () { self.cover = null; };
    im.src = url;
  };

  Visualizer.prototype.resize = function () {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = Math.max(1, Math.round(this.c.clientWidth * this.dpr)), h = Math.max(1, Math.round(this.c.clientHeight * this.dpr));
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    this.w = w; this.h = h;
  };

  Visualizer.prototype.kick = function () {
    var self = this;
    if (this.raf) return;
    if (document.hidden) return;
    if (!this.engine.playing && !this._decaying()) { this.draw(); return; }
    var loop = function () {
      self.raf = 0;
      if (document.hidden) return;
      self.draw();
      if (self.engine.playing || self._decaying()) self.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  };

  Visualizer.prototype._decaying = function () {
    for (var i = 0; i < this.levels.length; i++) if (this.levels[i] > 0.02 || this.peaks[i] > 0.02) return true;
    return false;
  };

  Visualizer.prototype._data = function () {
    var e = this.engine, gr = e.graph;
    if (!gr || !e.playing) return null;
    gr.analyser.getByteFrequencyData(gr.freq);
    gr.analyser.getByteTimeDomainData(gr.wave);
    var mx = 0;
    for (var i = 0; i < gr.freq.length; i += 4) if (gr.freq[i] > mx) mx = gr.freq[i];
    if (mx === 0 && e.position() > 1.5) {
      if (++this.silent === 120 && this.onNoSignal) this.onNoSignal();
    } else this.silent = 0;
    return gr;
  };

  Visualizer.prototype.draw = function () {
    var g = this.g, w = this.w, h = this.h;
    if (!w || !h) return;
    g.fillStyle = C.bg;
    g.fillRect(0, 0, w, h);
    var data = this._data();
    if (this.mode === 'wave') this._wave(data);
    else if (this.mode === 'circle') this._circle(data);
    else this._bars(data);
  };

  /* Valores 0..1 por barra con escala logarítmica de frecuencia y caída suave */
  Visualizer.prototype._bandLevels = function (data, n) {
    var out = [], i;
    if (!data) { for (i = 0; i < n; i++) out.push(0); }
    else {
      var len = data.freq.length * 0.62;
      for (i = 0; i < n; i++) {
        var a = Math.floor(Math.pow(i / n, 1.7) * len), b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / n, 1.7) * len)), s = 0;
        for (var j = a; j < b; j++) s += data.freq[j];
        out.push(Math.pow(s / (b - a) / 255, 1.15));
      }
    }
    for (i = 0; i < n; i++) {
      var prev = this.levels[i] || 0;
      var v = out[i] > prev ? out[i] : prev * 0.86;
      this.levels[i] = v;
      var pk = this.peaks[i] || 0;
      this.peaks[i] = v > pk ? v : Math.max(0, pk - 0.012);
    }
    this.levels.length = n; this.peaks.length = n;
    return this.levels;
  };

  Visualizer.prototype._bars = function (data) {
    var g = this.g, w = this.w, h = this.h, d = this.dpr;
    var n = Math.max(16, Math.min(64, Math.floor(w / (11 * d))));
    var lv = this._bandLevels(data, n);
    var gap = 2 * d, bw = (w - gap * (n + 1)) / n, sh = 5 * d, sg = 2 * d, segs = Math.max(4, Math.floor((h - 8 * d) / (sh + sg)));
    for (var i = 0; i < n; i++) {
      var x = gap + i * (bw + gap), lit = Math.round(lv[i] * segs);
      for (var s = 0; s < lit; s++) {
        var f = s / segs;
        g.fillStyle = f < 0.55 ? C.lo : f < 0.8 ? C.mid : C.hi;
        g.fillRect(x, h - 4 * d - (s + 1) * (sh + sg) + sg, bw, sh);
      }
      var pk = Math.round(this.peaks[i] * segs);
      if (pk > 0) { g.fillStyle = C.peak; g.fillRect(x, h - 4 * d - (pk + 1) * (sh + sg) + sg, bw, sh); }
    }
  };

  Visualizer.prototype._wave = function (data) {
    var g = this.g, w = this.w, h = this.h, d = this.dpr, mid = h / 2;
    g.strokeStyle = C.grid;
    g.lineWidth = 1;
    for (var k = 1; k < 4; k++) { g.beginPath(); g.moveTo(0, (h / 4) * k + 0.5); g.lineTo(w, (h / 4) * k + 0.5); g.stroke(); }
    var step = 4 * d, pts = [];
    for (var x = 0; x <= w; x += step) {
      var v = 0;
      if (data) {
        var idx = Math.min(data.wave.length - 1, Math.floor((x / w) * data.wave.length));
        v = (data.wave[idx] - 128) / 128;
      }
      pts.push([x, mid + Math.round((v * h * 0.42) / (2 * d)) * 2 * d]);
    }
    function path(g2) { g2.beginPath(); pts.forEach(function (p, i) { if (i) { g2.lineTo(p[0], pts[i - 1][1]); g2.lineTo(p[0], p[1]); } else g2.moveTo(p[0], p[1]); }); g2.stroke(); }
    g.lineJoin = 'miter';
    g.lineWidth = 4 * d; g.strokeStyle = C.lo; path(g);
    g.lineWidth = 1.5 * d; g.strokeStyle = C.hi; path(g);
    this._bandLevels(data, 16);
  };

  Visualizer.prototype._circle = function (data) {
    var g = this.g, w = this.w, h = this.h, d = this.dpr;
    var n = 96, lv = this._bandLevels(data, n / 2);
    var r = Math.min(w, h) * 0.27, cx = w / 2, cy = h / 2;
    if (this.engine.playing) this.rot += 0.004;
    for (var i = 0; i < n; i++) {
      var k = i < n / 2 ? i : n - 1 - i, v = lv[k] || 0, len = 3 * d + v * r * 0.75;
      var ang = (i / n) * Math.PI * 2 + this.rot - Math.PI / 2, c = Math.cos(ang), s = Math.sin(ang);
      g.strokeStyle = v > 0.72 ? C.hi : v > 0.35 ? C.mid : C.lo;
      g.lineWidth = Math.max(2, 3 * d);
      g.beginPath(); g.moveTo(cx + c * (r + 5 * d), cy + s * (r + 5 * d)); g.lineTo(cx + c * (r + 5 * d + len), cy + s * (r + 5 * d + len)); g.stroke();
    }
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    var im = this.cover;
    if (im && im.naturalWidth) {
      var sc = Math.max((2 * r) / im.naturalWidth, (2 * r) / im.naturalHeight), dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
      g.drawImage(im, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      g.fillStyle = '#141414'; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
      g.fillStyle = '#7d8189'; g.font = Math.round(r * 0.28) + 'px VT323, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('SIN PORTADA', cx, cy);
    }
    g.restore();
    g.strokeStyle = C.ring; g.lineWidth = 3 * d;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  };

  Visualizer.refreshColors = refreshColors;
  Ares.Visualizer = Visualizer;
})();
