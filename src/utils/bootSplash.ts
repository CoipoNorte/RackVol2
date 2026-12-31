/** Pantalla de carga definida en `index.html`: se pinta antes de que baje la aplicación. */

/** Tiempo mínimo desde que abre la página, para que no sea un parpadeo. */
const MIN_VISIBLE_MS = 700;
const FADE_MS = 500;
const THEME_HINT_KEY = 'rackvol_theme_hint';

let finished = false;

/** Retira la pantalla de carga con un fundido. Se llama con el proyecto guardado ya aplicado. */
export function finishBootSplash(): void {
  const splash = document.getElementById('rv-boot');
  if (!splash || finished) return;
  finished = true;
  // Margen para que la escena 3D dibuje el proyecto cargado antes de mostrarla.
  const wait = Math.max(250, MIN_VISIBLE_MS - performance.now());
  window.setTimeout(() => {
    splash.classList.add('rv-boot-out');
    window.setTimeout(() => splash.remove(), FADE_MS + 50);
  }, wait);
}

/** Recuerda el tema para que la próxima carga abra con el fondo correcto. */
export function rememberThemeHint(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_HINT_KEY, theme);
  } catch {
    // Sin almacenamiento local solo se pierde la pista de color.
  }
}
