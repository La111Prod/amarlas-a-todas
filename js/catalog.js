/* Catálogo: metadatos de álbumes y pistas (catalog.json). El audio y las portadas son archivos aparte. */
(function () {
  'use strict';
  var Ares = window.Ares;

  var DEFAULT_INTRO = { enabled: true, text: 'Iniciando el virus del perreo' };

  Ares.emptyAlbum = function (title, artist) {
    return {
      slug: Ares.slugify(title) || 'album-' + Ares.uid(),
      title: title || '', artist: artist || '', year: '', description: '',
      status: 'ARCHIVO', cover: '',
      intro: { enabled: false, text: '' },
      tracks: []
    };
  };

  Ares.normalizeCatalog = function (raw) {
    var cat = { version: 1, site: { name: 'Ares Argentino', url: '' }, albums: [] };
    if (!raw || typeof raw !== 'object') return cat;
    var s = raw.site || {};
    cat.site.name = String(s.name || cat.site.name).slice(0, 80);
    cat.site.url = /^https?:\/\//i.test(s.url || '') ? String(s.url) : '';
    var seen = {};
    (Array.isArray(raw.albums) ? raw.albums : []).forEach(function (a) {
      if (!a || typeof a !== 'object') return;
      var slug = Ares.slugify(a.slug || a.title) || 'album-' + Ares.uid();
      while (seen[slug]) slug += '-2';
      seen[slug] = 1;
      var intro = a.intro && typeof a.intro === 'object' ? a.intro : DEFAULT_INTRO;
      var tracks = (Array.isArray(a.tracks) ? a.tracks : []).map(function (t, i) {
        t = t || {};
        var d = Number(t.duration);
        return {
          title: String(t.title || '').slice(0, 160),
          artist: String(t.artist || '').slice(0, 160),
          file: Ares.safePath(t.file),
          duration: isFinite(d) && d > 0 ? d : 0,
          size: Number(t.size) > 0 ? Number(t.size) : 0,
          n: i + 1
        };
      }).filter(function (t) { return t.file; });
      cat.albums.push({
        slug: slug,
        title: String(a.title || 'Sin título').slice(0, 120),
        artist: String(a.artist || '').slice(0, 120),
        year: String(a.year || '').slice(0, 4),
        release: /^\d{4}-\d{2}-\d{2}$/.test(String(a.release || '')) ? a.release : '',
        links: (function (l) {
          l = l || {};
          function ok(u) { return typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u.trim()) ? u.trim() : ''; }
          return { spotify: ok(l.spotify), youtube: ok(l.youtube) };
        }(a.links)),
        description: String(a.description || '').slice(0, 1200),
        status: String(a.status || '').slice(0, 24),
        cover: Ares.safePath(a.cover),
        intro: { enabled: !!intro.enabled, text: String(intro.text || '').slice(0, 80) },
        tracks: tracks
      });
    });
    return cat;
  };

  Ares.loadCatalog = function () {
    return fetch('catalog.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(Ares.normalizeCatalog);
  };

  /* Catálogo listo para guardar: solo campos públicos, sin estado del editor */
  Ares.serializeCatalog = function (cat) {
    var out = { version: 1, site: { name: cat.site.name, url: cat.site.url }, albums: [] };
    cat.albums.forEach(function (a) {
      out.albums.push({
        slug: a.slug, title: a.title, artist: a.artist, year: a.year, release: a.release || '', links: a.links || {}, description: a.description,
        status: a.status, cover: a.cover, intro: { enabled: !!a.intro.enabled, text: a.intro.text },
        tracks: a.tracks.map(function (t) {
          return { title: t.title, artist: t.artist, file: t.file, duration: Math.round(t.duration * 100) / 100, size: t.size || 0 };
        })
      });
    });
    return JSON.stringify(out, null, 2) + '\n';
  };
})();
