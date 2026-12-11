/* Don Bigote: mascota decorativa (un broche de carpeta rojo con bigote).
   Personaje original, dibujado por código en píxeles. Aparece y desaparece solo mientras suena un tema,
   camina por los elementos de la página, perrea al ritmo del bajo real, se cuelga de los bordes
   y se puede agarrar con el mouse. No toca ningún control del reproductor.

   Para cambiar el dibujo por un sprite sheet propio, completá SHEET (más abajo) con una imagen PNG
   y la tabla de animaciones. Si SHEET es null se usa el dibujo por código. */
(function () {
  'use strict';
  var A = window.Ares = window.Ares || {};

  /* Ejemplo de SHEET:
     { src: 'covers/bigote.png', fw: 32, fh: 40,
       anims: { idle: {row: 0, n: 2, fps: 2}, walk: {row: 1, n: 4, fps: 8}, perreo: {row: 2, n: 4, fps: 6},
                jump: {row: 3, n: 1, fps: 1}, fall: {row: 3, n: 1, fps: 1}, hang: {row: 4, n: 2, fps: 3} } } */
  var SHEET = null;

  var W = 22, H = 25;                 /* tamaño lógico del dibujo en píxeles */
  var G = 1900;                       /* gravedad en px/s² */
  var LINES_APPEAR = ['¡Perreo!', '¿Me extrañaron?', 'Dale que va', 'Subí el volumen', 'Soy el broche del barrio', 'A mover el bigote'];
  var LINES_POKE = ['¡Ay!', '¡Soltame!', 'Cuidado con el bigote', '¿Qué mirás?', '¡Sin tocar!'];

  var C = {
    k: '#0b0b0d', red: '#d40000', redHi: '#ff4a3a', redLo: '#8e0000', s: '#d4d7dc', sLo: '#7d828a',
    w: '#ffffff', y: '#ffd400', o: '#ff7a00'
  };

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function Mascot(app) {
    var self = this;
    this.app = app;
    this.engine = app.engine;
    this.enabled = false;
    this.visible = false;
    this.st = 'none'; this.stT = 0; this.t = 0;
    this.x = 0; this.y = 0; this.vy = 0; this.dir = 1;
    this.surf = null; this.surfs = []; this.edges = []; this.ground = 0;
    this.mouse = { x: -999, y: -999 };
    this.timers = {};
    this.raf = 0; this.last = 0; this.lastSurf = 0;
    this.bass = 0; this.prevBass = 0; this.punch = 0;
    this.fbuf = null;
    this.sheet = null;
    this.drag = null;
    this.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.build();
    this.bind();
    if (SHEET) this.loadSheet();
    self.sc = self.scale();
  }

  Mascot.prototype.scale = function () { return window.innerWidth <= 480 ? 2 : 3; };

  Mascot.prototype.build = function () {
    var o = document.createElement('div');
    o.className = 'bigote'; o.hidden = true; o.setAttribute('aria-hidden', 'true');
    var inner = document.createElement('div'); inner.className = 'bigote-in';
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var bub = document.createElement('div'); bub.className = 'bigote-bub'; bub.hidden = true;
    inner.appendChild(cv); o.appendChild(inner); o.appendChild(bub);
    document.body.appendChild(o);
    this.el = o; this.inner = inner; this.cv = cv; this.ctx = cv.getContext('2d'); this.bub = bub;
  };

  Mascot.prototype.loadSheet = function () {
    var self = this, img = new Image();
    img.onload = function () { self.sheet = { img: img, cfg: SHEET }; self.cv.width = SHEET.fw; self.cv.height = SHEET.fh; };
    img.onerror = function () { self.sheet = null; };
    img.src = SHEET.src;
  };

  /* ---------- eventos ---------- */
  Mascot.prototype.bind = function () {
    var self = this, e = this.engine;
    e.on('state', function () { self.sync(); });
    e.on('track', function () {
      if (self.visible && Math.random() < 0.5) {
        var t = e.tracks[e.index];
        if (t && t.title) self.say('Ahora: ' + t.title, 2600);
      }
    });
    document.addEventListener('mousemove', function (ev) { self.mouse.x = ev.clientX; self.mouse.y = ev.clientY; }, { passive: true });
    window.addEventListener('resize', function () { self.sc = self.scale(); self.layout(); if (self.visible) self.refresh(true); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && self.visible && !self.raf) { self.last = 0; self.raf = requestAnimationFrame(self.tick.bind(self)); } });
    this.el.addEventListener('pointerdown', function (ev) { self.pdown(ev); });
    this.el.addEventListener('pointermove', function (ev) { self.pmove(ev); });
    this.el.addEventListener('pointerup', function (ev) { self.pup(ev); });
    this.el.addEventListener('pointercancel', function (ev) { self.pup(ev); });
  };

  Mascot.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (!on) { this.cancelTimers(); if (this.visible) this.vanish(true); }
    else this.sync();
  };

  Mascot.prototype.canShow = function () {
    var app = this.app;
    return this.enabled && this.engine.playing && app.mode !== 'editor' && !document.hidden;
  };

  /* Llamado cuando cambia la reproducción */
  Mascot.prototype.sync = function () {
    if (!this.enabled) return;
    if (this.engine.playing) {
      if (!this.visible && !this.timers.spawn) this.schedule(rnd(5000, 10000));
    } else {
      this.cancelTimers();
      if (this.visible) this.vanish(false);
    }
  };

  Mascot.prototype.schedule = function (ms) {
    var self = this;
    clearTimeout(this.timers.spawn);
    this.timers.spawn = setTimeout(function () {
      self.timers.spawn = 0;
      var warn = document.getElementById('warn');
      if (!self.canShow() || (warn && !warn.hidden) || !document.getElementById('modal').hidden) { if (self.enabled && self.engine.playing) self.schedule(3000); return; }
      self.appear();
    }, ms);
  };

  Mascot.prototype.cancelTimers = function () {
    clearTimeout(this.timers.spawn); clearTimeout(this.timers.life); clearTimeout(this.timers.bub);
    this.timers = {};
  };

  /* ---------- superficies ---------- */
  function vis(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 6) return null;
    if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
    return r;
  }

  Mascot.prototype.refresh = function (force) {
    var now = performance.now();
    if (!force && now - this.lastSurf < 350) return;
    this.lastSurf = now;
    var vw = window.innerWidth, vh = window.innerHeight, list = [], edges = [], i;
    var tr = vis(document.getElementById('transport'));
    var st = vis(document.querySelector('.statusbar'));
    this.ground = tr ? tr.top : (st ? st.top : vh);
    list.push({ el: null, x1: 0, x2: vw, y: this.ground });
    var tops = ['.cover', '.albinfo', '#stage', '.listwrap', '.now', '#bShare', '#mShare', '.statebox', '.others'];
    for (i = 0; i < tops.length; i++) {
      var el = document.querySelector(tops[i]), r = vis(el);
      if (r && !el.hidden && r.top > 60 && r.top < this.ground - 30) list.push({ el: el, x1: Math.max(0, r.left), x2: Math.min(vw, r.right), y: r.top });
    }
    var eds = ['.titlebar', '.menubar', '.now', '#stage'];
    for (i = 0; i < eds.length; i++) {
      var e2 = document.querySelector(eds[i]), r2 = vis(e2);
      if (r2 && r2.bottom > 20 && r2.bottom < this.ground - H * this.sc - 10) edges.push({ el: e2, x1: Math.max(20, r2.left + 10), x2: Math.min(vw - 20, r2.right - 10), y: r2.bottom });
    }
    this.surfs = list; this.edges = edges;
    if (this.surf) {
      var found = null;
      for (i = 0; i < list.length; i++) if (list[i].el === this.surf.el) { found = list[i]; break; }
      if (found) {
        this.surf = found;
        if (this.st === 'idle' || this.st === 'walk' || this.st === 'perreo' || this.st === 'land') { this.y = found.y; this.x = clamp(this.x, found.x1 + 20, found.x2 - 20); }
      } else if (this.st === 'idle' || this.st === 'walk' || this.st === 'perreo' || this.st === 'land') { this.surf = null; this.go('fall'); }
    }
  };

  Mascot.prototype.surfAt = function (x, yMin, yMax) {
    var best = null;
    for (var i = 0; i < this.surfs.length; i++) {
      var s = this.surfs[i];
      if (x >= s.x1 + 6 && x <= s.x2 - 6 && s.y >= yMin && s.y <= yMax && (!best || s.y < best.y)) best = s;
    }
    return best;
  };

  /* ---------- ciclo de vida ---------- */
  Mascot.prototype.appear = function () {
    var self = this;
    this.sc = this.scale(); this.layout();
    this.refresh(true);
    var s = pick(this.surfs);
    this.surf = s;
    this.x = rnd(Math.max(s.x1 + 40, 80), Math.max(Math.min(s.x2 - 40, window.innerWidth - 80), 120));
    this.x = clamp(this.x, 70, window.innerWidth - 70);
    this.y = s.y;
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.visible = true; this.el.hidden = false;
    this.puff();
    this.go('appear');
    if (Math.random() < 0.7) this.say(pick(LINES_APPEAR), 2200);
    clearTimeout(this.timers.life);
    this.timers.life = setTimeout(function () { self.timers.life = 0; self.vanish(false); }, rnd(14000, 26000));
    this.last = 0;
    if (!this.raf) this.raf = requestAnimationFrame(this.tick.bind(this));
  };

  Mascot.prototype.vanish = function (instant) {
    clearTimeout(this.timers.life); this.timers.life = 0;
    if (!this.visible) return;
    if (instant) { this.hide(); return; }
    if (this.st === 'leave') return;
    this.drag = null;
    this.go('leave');
  };

  Mascot.prototype.hide = function () {
    this.puff();
    this.visible = false; this.el.hidden = true; this.st = 'none'; this.bub.hidden = true;
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    if (this.enabled && this.engine.playing) this.schedule(rnd(9000, 28000));
  };

  Mascot.prototype.go = function (s) { this.st = s; this.stT = 0; this.stN = 0; };

  /* Elige qué hacer a continuación */
  Mascot.prototype.next = function () {
    var r = Math.random();
    if (!this.surf) { this.go('fall'); return; }
    if (r < 0.34) { this.dur = rnd(3, 6); this.go('perreo'); }
    else if (r < 0.58) { this.tx = rnd(this.surf.x1 + 30, this.surf.x2 - 30); this.tx = clamp(this.tx, 70, window.innerWidth - 70); this.dir = this.tx > this.x ? 1 : -1; this.go('walk'); }
    else if (r < 0.80 && this.surfs.length > 1) this.startJump(false);
    else if (r < 0.95 && this.edges.length) this.startJump(true);
    else { this.dur = rnd(1, 2.4); this.go('idle'); }
  };

  Mascot.prototype.startJump = function (toEdge) {
    var dest, tx, ty, vw = window.innerWidth;
    if (toEdge) {
      var ed = pick(this.edges);
      tx = rnd(ed.x1, Math.max(ed.x1 + 1, ed.x2)); tx = clamp(tx, 70, vw - 70);
      ty = ed.y - 3 * this.sc + H * this.sc;
      dest = { hang: true, edge: ed };
    } else {
      var cands = this.surfs.filter(function (s) { return s !== this.surf; }, this);
      var s = pick(cands);
      tx = clamp(rnd(s.x1 + 30, Math.max(s.x1 + 31, s.x2 - 30)), 70, vw - 70);
      ty = s.y; dest = { hang: false, surf: s };
    }
    this.jx0 = this.x; this.jy0 = this.y; this.jx1 = tx; this.jy1 = ty; this.jdest = dest;
    this.jT = clamp(0.45 + Math.abs(tx - this.x) / 900 + Math.abs(ty - this.y) / 1200, 0.5, 1.1);
    this.jh = 50 + Math.abs(ty - this.y) * 0.25;
    this.dir = tx >= this.x ? 1 : -1;
    this.surf = null;
    this.go('jump');
  };

  /* ---------- actualización ---------- */
  Mascot.prototype.audio = function (dt) {
    var g = this.engine.graph, bass = 0;
    if (g && g.analyser && this.engine.playing) {
      var n = g.analyser.frequencyBinCount;
      if (!this.fbuf || this.fbuf.length !== n) this.fbuf = new Uint8Array(n);
      g.analyser.getByteFrequencyData(this.fbuf);
      var sum = 0, cnt = 0;
      for (var i = 1; i < 8 && i < n; i++) { sum += this.fbuf[i]; cnt++; }
      bass = cnt ? sum / cnt / 255 : 0;
    }
    this.punch = Math.max(0, this.punch - dt * 6);
    if (bass - this.prevBass > 0.08 && bass > 0.45) this.punch = 1;
    this.prevBass = this.prevBass * 0.8 + bass * 0.2;
    this.bass = bass;
  };

  Mascot.prototype.tick = function (ts) {
    this.raf = 0;
    if (!this.visible) return;
    if (!this.last) this.last = ts;
    var dt = Math.min(0.05, (ts - this.last) / 1000); this.last = ts;
    this.t += dt; this.stT += dt;
    if (this.app.mode === 'editor' && this.st !== 'leave') this.vanish(true);
    if (this.visible) {
      this.refresh(false);
      this.audio(dt);
      this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(this.tick.bind(this));
    }
  };

  Mascot.prototype.update = function (dt) {
    var vw = window.innerWidth, s = this.st;
    if (s === 'appear') { if (this.stT > 0.3) this.next(); }
    else if (s === 'leave') { if (this.stT > 0.3) this.hide(); }
    else if (s === 'idle') { if (this.stT > (this.dur || 1.5)) this.next(); }
    else if (s === 'land') { if (this.stT > 0.18) this.next(); }
    else if (s === 'walk') {
      this.x += this.dir * 70 * dt;
      if (this.surf) this.x = clamp(this.x, this.surf.x1 + 20, this.surf.x2 - 20);
      this.x = clamp(this.x, 70, vw - 70);
      if ((this.dir > 0 && this.x >= this.tx) || (this.dir < 0 && this.x <= this.tx) || this.stT > 6) this.next();
    }
    else if (s === 'perreo') {
      if (this.stT > this.dur) this.next();
      if (this.punch > 0.9 && this.stT > 0.3 && Math.random() < 0.08) this.dir = -this.dir;
    }
    else if (s === 'jump') {
      var u = clamp(this.stT / this.jT, 0, 1);
      this.x = this.jx0 + (this.jx1 - this.jx0) * u;
      this.y = this.jy0 + (this.jy1 - this.jy0) * u - this.jh * 4 * u * (1 - u);
      if (u >= 1) {
        var d = this.jdest;
        if (d.hang) { this.hedge = d.edge; this.dur = rnd(3, 6); this.go('hang'); this.say(pick(['¡Agarrado!', 'Colgado', 'Uy, qué alto']), 1600); }
        else { this.surf = d.surf; this.y = d.surf.y; this.go('land'); }
      }
    }
    else if (s === 'hang') {
      if (this.hedge) {
        var ed = null;
        for (var i = 0; i < this.edges.length; i++) if (this.edges[i].el === this.hedge.el) ed = this.edges[i];
        if (!ed) { this.go('fall'); return; }
        this.y = ed.y - 3 * this.sc + H * this.sc;
      }
      if (this.stT > this.dur) { this.hedge = null; this.vy = -120; this.go('fall'); }
    }
    else if (s === 'fall') {
      this.vy += G * dt;
      var ny = this.y + this.vy * dt;
      var hit = this.vy > 0 ? this.surfAt(this.x, this.y - 1, ny) : null;
      if (hit) { this.surf = hit; this.y = hit.y; this.vy = 0; this.go('land'); }
      else this.y = ny;
      if (this.y > this.ground + 4) { this.y = this.ground; this.surf = this.surfs[0]; this.vy = 0; this.go('land'); }
    }
    else if (s === 'drag') { /* lo mueve el puntero */ }
  };

  /* ---------- puntero ---------- */
  Mascot.prototype.pdown = function (ev) {
    if (!this.visible || this.st === 'leave') return;
    ev.preventDefault();
    try { this.el.setPointerCapture(ev.pointerId); } catch (x) { /* nada */ }
    this.drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, moved: false, ox: this.x - ev.clientX, oy: this.y - ev.clientY, lx: ev.clientX, vx: 0 };
  };
  Mascot.prototype.pmove = function (ev) {
    var d = this.drag;
    if (!d || d.id !== ev.pointerId) return;
    if (!d.moved && Math.abs(ev.clientX - d.sx) + Math.abs(ev.clientY - d.sy) > 5) { d.moved = true; this.surf = null; this.hedge = null; this.go('drag'); }
    if (d.moved) {
      d.vx = ev.clientX - d.lx; d.lx = ev.clientX;
      this.x = clamp(ev.clientX + d.ox, 30, window.innerWidth - 30);
      this.y = clamp(ev.clientY + d.oy + H * this.sc * 0.45, 40, window.innerHeight);
      this.swingV = d.vx;
    }
  };
  Mascot.prototype.pup = function (ev) {
    var d = this.drag;
    if (!d || d.id !== ev.pointerId) return;
    this.drag = null;
    try { this.el.releasePointerCapture(ev.pointerId); } catch (x) { /* nada */ }
    if (d.moved) { this.vy = 0; this.go('fall'); this.say(pick(['¡Wooo!', '¡Cuidado!', 'Aterrizo bien']), 1400); }
    else { this.say(pick(LINES_POKE), 1800); if (this.st === 'idle' || this.st === 'walk') { this.dur = 2; this.go('perreo'); } }
  };

  /* ---------- globo de texto ---------- */
  Mascot.prototype.say = function (text, ms) {
    var self = this;
    this.bub.textContent = text; this.bub.hidden = false;
    clearTimeout(this.timers.bub);
    this.timers.bub = setTimeout(function () { self.bub.hidden = true; }, ms || 2000);
  };

  /* ---------- dibujo ---------- */
  Mascot.prototype.layout = function () {
    var sc = this.sc || this.scale();
    var w = (this.sheet ? this.sheet.cfg.fw : W) * sc, h = (this.sheet ? this.sheet.cfg.fh : H) * sc;
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.el.style.width = w + 'px'; this.el.style.height = h + 'px';
  };

  Mascot.prototype.pose = function () {
    var s = this.st, t = this.t, p = { sway: 0, squat: 0, ll: 0, lr: 0, hl: 0, hr: 0, ex: 0, ey: 0, blink: false, mouth: 0, wide: false, rot: 0, scale: 1 };
    var mdx = this.mouse.x - this.x, mdy = this.mouse.y - (this.y - H * this.sc / 2);
    p.ex = Math.abs(mdx) > 30 ? (mdx > 0 ? 1 : -1) * (this.dir > 0 ? 1 : -1) : 0;
    p.ey = Math.abs(mdy) > 30 ? (mdy > 0 ? 1 : -1) : 0;
    if ((t % 3.2) < 0.12) p.blink = true;
    if (s === 'walk') {
      var ph = Math.floor(t * 9) % 2;
      p.ll = ph ? 2 : 0; p.lr = ph ? 0 : 2; p.squat = ph; p.hl = ph ? -1 : 0; p.hr = ph ? 0 : -1;
    } else if (s === 'perreo') {
      var f = 2.1, phs = this.stT * Math.PI * 2 * f, amp = 0.55 + this.bass * 0.9 + this.punch * 0.6;
      var beat = 0.5 + 0.5 * Math.sin(phs);
      p.squat = Math.round(beat * 3 * amp); if (p.squat > 3) p.squat = 3;
      p.sway = Math.round(Math.sin(phs * 0.5) * 2.2 * amp);
      p.hl = Math.round(Math.sin(phs)); p.hr = -p.hl;
      p.ll = beat > 0.6 ? 1 : 0; p.lr = beat > 0.6 ? 0 : 1;
      p.mouth = beat > 0.5 ? 1 : 0; p.blink = false;
      if (this.punch > 0.5) p.wide = true;
    } else if (s === 'jump') {
      p.hl = p.hr = -1; p.ll = p.lr = 1; p.wide = true; p.squat = -1 + 0;
    } else if (s === 'fall') {
      p.hl = p.hr = -1; p.ll = Math.floor(t * 12) % 2 ? 1 : 0; p.lr = 1 - p.ll; p.wide = true; p.mouth = 2;
    } else if (s === 'land') {
      p.squat = 2;
    } else if (s === 'hang') {
      p.rot = Math.sin(this.stT * 3.2) * 14 * Math.max(0.3, 1 - this.stT / (this.dur + 2));
      p.ll = Math.round(Math.sin(this.stT * 5)) + 1; p.lr = Math.round(-Math.sin(this.stT * 5)) + 1; p.mouth = 1;
    } else if (s === 'drag') {
      p.rot = clamp((this.swingV || 0) * -2, -25, 25);
      p.ll = Math.floor(t * 10) % 2 ? 2 : 0; p.lr = 2 - p.ll; p.wide = true; p.mouth = 2;
    } else if (s === 'appear') {
      p.scale = clamp(this.stT / 0.28, 0.05, 1);
    } else if (s === 'leave') {
      p.scale = clamp(1 - this.stT / 0.28, 0.05, 1);
    }
    return p;
  };

  Mascot.prototype.render = function () {
    var p = this.pose(), sc = this.sc;
    var w = (this.sheet ? this.sheet.cfg.fw : W) * sc, h = (this.sheet ? this.sheet.cfg.fh : H) * sc;
    if (this.sheet) this.drawSheet(p); else this.draw(p);
    var tx = Math.round(this.x - w / 2), ty = Math.round(this.y - h + (this.sheet ? 0 : sc));
    if (this.st === 'hang') ty = Math.round(this.y - h + (this.sheet ? 0 : sc));
    this.el.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
    var flip = this.dir < 0 ? -1 : 1;
    var origin = (this.st === 'hang' || this.st === 'drag') ? '50% ' + (3 * sc) + 'px' : '50% 100%';
    this.inner.style.transformOrigin = origin;
    this.inner.style.transform = 'rotate(' + p.rot.toFixed(1) + 'deg) scale(' + (flip * p.scale).toFixed(2) + ',' + p.scale.toFixed(2) + ')';
  };

  Mascot.prototype.drawSheet = function (p) {
    var sh = this.sheet, c = sh.cfg, an;
    var map = { drag: 'hang', land: 'idle', appear: 'idle', leave: 'idle', jump: c.anims.jump ? 'jump' : 'fall' };
    an = c.anims[this.st] || c.anims[map[this.st]] || c.anims.idle;
    var i = Math.floor(this.t * an.fps) % an.n;
    this.ctx.clearRect(0, 0, c.fw, c.fh);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(sh.img, i * c.fw, an.row * c.fh, c.fw, c.fh, 0, 0, c.fw, c.fh);
  };

  Mascot.prototype.draw = function (p) {
    var ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    ctx.save(); ctx.translate(1, 1);
    var hang = this.st === 'hang' || this.st === 'drag';
    function R(x, y, w, h, col, lowPart) {
      /* lowPart: la parte de abajo se mueve con la cintura; el bigote y la cara siguen al cuerpo */
      var dx = Math.round(p.sway * (y - 11) / 8);
      ctx.fillStyle = col;
      ctx.fillRect(x + dx, y, w, h);
    }
    var q = p.squat, b = 0; /* desplazamiento hacia abajo de todo lo que está sobre las piernas */
    b = q;
    /* manijas (brazos del broche) */
    var hl = hang ? 0 : p.hl, hr = hang ? 0 : p.hr;
    var ly = 1 + b + hl, ry = 1 + b + hr;
    drawLoop(3, ly, p.wide);
    drawLoop(12, ry, p.wide);
    function drawLoop(x, y) {
      var bot = 6 + b, hgt = Math.max(3, bot - y);
      R(x, y, 6, 1, C.s);
      R(x, y + 1, 1, hgt - 1, C.s);
      R(x + 5, y + 1, 1, hgt - 1, C.s);
      R(x + 1, y + 1, 1, 1, C.w);
    }
    /* cuerpo */
    for (var y = 6; y <= 17; y++) {
      var hw = 4 + Math.floor((y - 6) * 0.45), x0 = 10 - hw, ww = hw * 2, yy = y + b;
      R(x0, yy, ww, 1, C.k);
      if (y > 6 && y < 17) {
        R(x0 + 1, yy, ww - 2, 1, C.red);
        R(x0 + 1, yy, 1, 1, C.redHi);
        R(x0 + ww - 3, yy, 2, 1, C.redLo);
      }
    }
    R(7, 6 + b, 6, 2, '#2c2c33'); R(9, 6 + b, 2, 1, C.s);
    /* ojos */
    var ey = 9 + b;
    if (p.blink) { R(6, ey + 1, 3, 1, C.k); R(11, ey + 1, 3, 1, C.k); }
    else {
      var h3 = p.wide ? 4 : 3;
      R(6, ey, 3, h3, C.w); R(11, ey, 3, h3, C.w);
      var px = 7 + clamp(p.ex, -1, 1), py = ey + (p.wide ? 1 : 1) + clamp(p.ey, -1, 0 + 1) * (p.wide ? 1 : 0);
      R(px, py, 1, 1, C.k); R(px + 5, py, 1, 1, C.k);
    }
    /* cejas enojadas, leve */
    /* bigote manubrio sobre un hocico claro */
    var my = 13 + b;
    R(4, my - 1, 12, 3, '#f0e2c0');
    R(9, my - 1, 2, 1, C.k);
    R(5, my, 6, 1, C.k); R(10, my, 5, 1, C.k);
    R(4, my + 1, 3, 1, C.k); R(13, my + 1, 3, 1, C.k);
    R(2, my, 2, 1, C.k); R(16, my, 2, 1, C.k);
    R(1, my - 1, 1, 1, C.k); R(18, my - 1, 1, 1, C.k);
    /* boca */
    if (p.mouth === 1) { R(8, my + 3, 4, 1, C.k); }
    else if (p.mouth === 2) { R(8, my + 3, 4, 2, C.k); R(9, my + 4, 2, 1, C.red); }
    /* piernas y zapatos */
    var legTop = 18 + b;
    function leg(x, lift) {
      var len = Math.max(0, 3 - q - lift);
      R(x, legTop, 2, len, C.k);
      R(x - 1, legTop + len, 4, 2, C.y);
      R(x - 1, legTop + len + 2 - 1, 4, 1, C.o);
    }
    leg(6, p.ll); leg(12, p.lr);
    ctx.restore();
    this.outline();
  };

  /* contorno blanco de 1 píxel para que se vea sobre fondos negros */
  Mascot.prototype.outline = function () {
    var ctx = this.ctx, im = ctx.getImageData(0, 0, W, H), d = im.data, o = new Uint8Array(W * H), x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 0) continue;
      if ((x > 0 && d[(y * W + x - 1) * 4 + 3] > 0) || (x < W - 1 && d[(y * W + x + 1) * 4 + 3] > 0) ||
          (y > 0 && d[((y - 1) * W + x) * 4 + 3] > 0) || (y < H - 1 && d[((y + 1) * W + x) * 4 + 3] > 0)) o[y * W + x] = 1;
    }
    ctx.fillStyle = '#f4f4f4';
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (o[y * W + x]) ctx.fillRect(x, y, 1, 1);
  };

  /* ---------- efecto de humo ---------- */
  Mascot.prototype.puff = function () {
    if (this.reduced) return;
    var el = document.createElement('div'); el.className = 'bigote-puff';
    var cols = [C.y, C.red, C.w, C.o, C.k];
    for (var i = 0; i < 9; i++) {
      var s = document.createElement('i'), a = i / 9 * Math.PI * 2 + Math.random() * 0.5, r = rnd(24, 54);
      s.style.setProperty('--dx', Math.cos(a) * r + 'px'); s.style.setProperty('--dy', Math.sin(a) * r + 'px');
      s.style.background = cols[i % cols.length];
      el.appendChild(s);
    }
    el.style.left = Math.round(this.x) + 'px'; el.style.top = Math.round(this.y - H * this.sc / 2) + 'px';
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 650);
  };

  A.Mascot = Mascot;
}());
