# Documentación Técnica de RackVol2 (`doc/`)

Esta carpeta concentra la referencia técnica completa de **RackVol2** para retomar el desarrollo, auditar cálculos o ampliar funcionalidades rápidamente (especialmente en sesiones futuras con **Claude**).

> **Para empezar una sesión con Claude:** pide leer `doc/GUIA_CLAUDE.md` y `doc/ARQUITECTURA.md`. Si la tarea toca cálculos de supresión o *Fan Test*, añade `doc/MODELOS_Y_FORMULAS.md`. Si toca Three.js o distribución de racks, añade `doc/ESCENA_3D_Y_LAYOUT.md`.

---

## Resumen rápido del proyecto

- **Propósito:** Aplicación web 3D interactiva para calcular el volumen neto de salas de servidores (*terrario*), modelar y ordenar racks sin colisiones, definir estructura del recinto (piso/cielo falso), preparar datos para *Fan Test Integrity* y aprender/simular supresión con **gases inertes** y **halocarbonos** (`NFPA 2001` / `ISO 14520`).
- **Repositorio:** `https://github.com/CoipoNorte/RackVol2.git`
- **Despliegue:** GitHub Pages (`https://coiponorte.github.io/RackVol2/`) vía `./deploy.sh` con `--base=/RackVol2/`.
- **Stack (`package.json`):**
  - React `19.2.6` + TypeScript `5.9.3` (strict, `noUnusedLocals`, `noUnusedParameters`)
  - Vite `7.3.7` + `vite-plugin-singlefile` `2.3.0` (genera un único `dist/index.html`)
  - Tailwind CSS `4.1.17` (`@tailwindcss/vite`, `@custom-variant dark`)
  - Three.js `0.187.0` (`OrbitControls`, `RoomEnvironment`, `CSS2DRenderer`)
  - `lucide-react` `^1.93.0`, `clsx`, `tailwind-merge`, `gh-pages` `^6.3.0`
- **Pruebas:** `npm test` ejecuta `tests/logic.test.ts` con `esbuild` + `node --test` (lógica pura, sin runner pesado). CI en `.github/workflows/ci.yml`.
- **Idioma de UI y comentarios:** Español.

---

## Índice de documentos

| Archivo | Contenido | Cuándo leerlo |
| --- | --- | --- |
| [`ARQUITECTURA.md`](./ARQUITECTURA.md) | Árbol de archivos, flujo de estado, HUD, modales, tema oscuro y responsive. | Al inicio de cualquier tarea estructural o de UI. |
| [`FUNCIONES_Y_MODULOS.md`](./FUNCIONES_Y_MODULOS.md) | Referencia de funciones, clases y contratos exportados por módulo. | Al refactorizar, reutilizar utilidades o conectar nuevos componentes. |
| [`MODELOS_Y_FORMULAS.md`](./MODELOS_Y_FORMULAS.md) | Ecuaciones exactas, constantes, unidades, catálogo de 10 agentes, QA, límites y traspaso FanTestic. | Al tocar física, `Hold Time`, `PRV`, `Q-P`, agentes, plenums o reportes. |
| [`ESCENA_3D_Y_LAYOUT.md`](./ESCENA_3D_Y_LAYOUT.md) | Coordenadas Three.js, texturas procedurales, shaders, puerta *Fan Test*, estructura del recinto y 10 layouts SAT. | Al modificar el visor 3D, animaciones o algoritmos de ordenamiento. |
| [`DATOS_Y_PERSISTENCIA.md`](./DATOS_Y_PERSISTENCIA.md) | Esquema `WorkspaceState` v4, `IndexedDB`, `localStorage`, sanitización, objetos del recinto, metadatos y JSON/CSV/TSV. | Al añadir/cambiar campos persistentes o formatos de import/export. |
| [`PRACTICA_MINERIA_CHILE.md`](./PRACTICA_MINERIA_CHILE.md) | Guía de práctica con las ocho salas mineras ficticias: orden sugerido, método y límites. | Al practicar o ampliar las plantillas de minería. |
| [`PLAN_OBJETOS_Y_PREENSATO.md`](./PLAN_OBJETOS_Y_PREENSATO.md) | Plan de objetos modelados (mobiliario/equipos), plantillas de terrario y módulo de pre-ensayo; estado por entrega. | Al continuar la capa de objetos y pre-simulación Fan Test. |
| [`GUIA_CLAUDE.md`](./GUIA_CLAUDE.md) | Reglas de producto, invariantes, deuda técnica conocida, recetas y roadmap. | Antes de implementar cualquier cambio o nueva funcionalidad. |
| [`PLAN_EVOLUCION.md`](./PLAN_EVOLUCION.md) | Checklist maestro por segmentos: recinto avanzado (cielo/piso falso, ventanas, fugas, HVAC, PRV), teclado, ayudas de posicionamiento y Configuración. | Al planificar y ejecutar la evolución del producto. |

---

## Comandos principales

```bash
npm install              # Instalar dependencias
npm run dev              # Servidor de desarrollo Vite
npx tsc --noEmit         # Verificación estricta de tipos
npm test                 # Pruebas de lógica pura
npm run build            # Compila bundle único en dist/index.html
npm run preview          # Previsualiza el build de producción
./deploy.sh "mensaje"    # tsc + build (--base=/RackVol2/) + commit/push + gh-pages
./deploy.sh --deploy-only
```

---

## Principios de diseño no negociables

1. **Honestidad técnica:** los cálculos de `Hold Time`, plano neutro, sobrepresión pico y `PRV` son *screening* / apoyo educativo; **nunca** deben etiquetarse como `PASS/FAIL` certificado ni como sustituto de **FanTestic Integrity** o del **AHJ**. La integración FanTestic es un traspaso de campos/lecturas, no un `.fxml` certificado.
2. **Separación de datos:** las lecturas sintéticas (`DEMO`) y las ingresadas (`MANUAL`) siempre permanecen etiquetadas y diferenciadas; el traspaso a FanTestic excluye las DEMO.
3. **UI limpia y directa:** la barra superior (`TopBar.tsx`) se mantiene como **una sola fila simple sin título del proyecto**, en formato **carrusel táctil arrastrable**.
4. **Visor siempre priorizado:** el panel inferior (`TelemetryDock.tsx`) es arrastrable/ocultable y colapsa a un carrusel horizontal en pantallas bajas (`max-height: 479.5px`).
