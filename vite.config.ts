import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * `vite-plugin-singlefile` deja el JS y el CSS dentro de <head>: el navegador no pinta nada
 * hasta bajarlos completos. Se mueven al final de <body> para mostrar antes la pantalla de carga.
 */
function bootSplashFirst(): Plugin {
  return {
    name: "rackvol-boot-splash-first",
    enforce: "post",
    generateBundle(_options, bundle) {
      const html = bundle["index.html"];
      if (html?.type !== "asset") return;
      const source = String(html.source);
      const start = source.indexOf('<script type="module"');
      const scriptEnd = source.indexOf("</script>", start);
      const headEnd = source.indexOf("</head>", scriptEnd);
      const bodyEnd = source.lastIndexOf("</body>");
      if (start < 0 || scriptEnd < 0 || headEnd < 0 || bodyEnd < headEnd) {
        this.error("No se encontró el código incrustado para moverlo tras la pantalla de carga.");
      }
      html.source =
        source.slice(0, start) +
        source.slice(headEnd, bodyEnd) +
        source.slice(start, headEnd) +
        source.slice(bodyEnd);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile(), bootSplashFirst()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
