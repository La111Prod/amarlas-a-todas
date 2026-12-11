/* Contador de escuchas: cuenta cuántas veces alguien toca reproducir el álbum.
   Usa el servicio público Abacus (https://abacus.jasoncameron.dev), que guarda un número por clave.
   No hay cuenta ni clave secreta: cualquiera que conozca la dirección puede sumar al contador,
   así que es un número orientativo, no una auditoría.
   Para empezar de cero antes del lanzamiento, cambiá KEY por otro nombre (por ejemplo 'oficial-1').
   Si el servicio no responde, el número simplemente no se muestra: nunca se inventa. */
(function () {
  'use strict';
  var A = window.Ares = window.Ares || {};
  var cfg = {
    base: 'https://abacus.jasoncameron.dev',
    ns: 'la111prod-amarlas-a-todas',
    key: 'escuchas',
    /* no cuenta cuando se prueba en la propia computadora */
    enabled: !!window.__ARES_COUNTER_TEST || (location.protocol !== 'file:' && !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname))
  };

  function call(path) {
    if (!cfg.enabled || !window.fetch) return Promise.resolve(null);
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 7000);
    var url = cfg.base + '/' + path + '/' + encodeURIComponent(cfg.ns) + '/' + encodeURIComponent(cfg.key);
    return fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      clearTimeout(timer);
      if (r.status === 404 && path === 'get') return { value: 0 };   /* todavía no se creó la clave: 0 escuchas */
      if (!r.ok) return null;
      return r.json();
    }).then(function (j) {
      if (!j) return null;
      var n = Number(j.value);
      return isFinite(n) && n >= 0 ? Math.floor(n) : null;
    }).catch(function () { clearTimeout(timer); return null; });
  }

  A.Plays = {
    cfg: cfg,
    get: function () { return call('get'); },
    hit: function () { return call('hit'); }
  };
}());
