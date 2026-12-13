# Amarlas a todas — Afaisthemen

Reproductor estilo Ares Argentino con el álbum completo (11 temas). Sitio estático para GitHub Pages.

- `index.html` página
- `catalog.json` datos del álbum (títulos, orden, duraciones, rutas)
- `audio/` los 11 temas en mp3 (192 kbps)
- `covers/` portada
- `css/`, `js/` estilo y código del reproductor

Enlace al álbum: `https://la111prod.github.io/amarlas-a-todas/`
Enlace directo a un tema: `…/#amarlas-a-todas--3` (abre el tema 3 listo para reproducir).

Cualquiera que abra la página puede descargar los audios; no hay protección contra copias.

## Descargas y links
- Botón de descarga por tema y «Descargar álbum» (zip armado en el navegador con los mismos mp3).
- Spotify y YouTube: se cargan en `catalog.json` → `links` (`"spotify"`, `"youtube"`, solo https). Aparecen solos desde la fecha de lanzamiento (`release`).
