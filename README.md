# RackVol2 (RackVol)

Aplicación web 3D interactiva (construida con **Three.js**, **React**, **TypeScript** y **Tailwind CSS**) para calcular el **volumen neto** de una sala de servidores o recinto cerrado (*terrario*), ordenar racks sin colisiones y preparar datos para pruebas de integridad de envolvente (*Fan Test Integrity* / *Blower Door*) con **agentes limpios** —gases inertes (`IG-541`, `IG-55`, `IG-100`, `IG-01`) y halocarbonos (`FK-5-1-12`, `HFC-227ea`, `HFC-125`, `HFC-23`, `HFC-236fa`, `HCFC-Blend-A`).

- **Repositorio:** `https://github.com/CoipoNorte/RackVol2.git`
- **Sitio en GitHub Pages:** `https://coiponorte.github.io/RackVol2/`

---

## Características principales

- **Geometría y volúmenes en tiempo real:** área de planta (`m²`), perímetro, área envolvente, volumen bruto, volumen ocupado por racks, **volumen neto**, **volumen neto protegido** y altura protegida efectiva.
- **Piso falso y cielo falso:**
  - Plenums inferior y superior con volúmenes propios y opción de incluirlos o no en el volumen bruto/protegido.
  - La altura del cielo falso se mide desde el piso terminado y la altura protegida se limita a la altura útil, con advertencias visibles en la ficha y el panel inferior.
  - Racks, cotas y anotaciones se apoyan en el piso terminado.
- **Visor 3D (Three.js):**
  - Ejes **X** (Ancho, rojo), **Y** (Alto, verde) y **Z** (Largo, azul), cotas, altura protegida y resaltado del rack más alto.
  - Puntos cardinales `N/S/E/O`, puerta/equipo Fan Test con ventilador y manómetro animados.
  - Estructura 3D de piso falso y cielo falso (plenums, retícula, difusores y marcas de cota), ventanas, fugas inventariadas, equipos HVAC y rejillas PRV.
  - Simulación animada de descarga de gas y de presurización/despresurización (`+Pa` / `-Pa`).
  - Mobiliario y equipos del recinto renderizados en 3D con etiquetas, elevación, capa visible propia, selección con marco, arrastre con snap/guías/HUD y colisión exacta (SAT, huellas L/círculo y solapamiento vertical).
  - Tema claro/oscuro y capas configurables (cotas, grilla, boquillas, cielo/piso falso, ventanas, fugas, HVAC, PRV y mobiliario).
- **Plantillas de recinto listas:** en **Proyectos** o en la tarjeta de bienvenida elige **Sala de servidores**, **Oficina administrativa**, **Laboratorio de análisis**, **Biblioteca y archivo**, **Bodega de evidencia** o **Sala vacía**. Cada plantilla crea un proyecto nuevo con recinto, puerta, racks y mobiliario de ejemplo, sin lecturas de ensayo ni datos de campo fabricados.
- **Laboratorio de presiones:** botón **Presiones**. Mueve el ventilador de 0 a 60 Pa, sella o abre cada fuga, mira por dónde pasa el aire en planta y en 3D, y predice el resultado antes de probarlo. Sellar ahí no modifica el proyecto.
- **Después de la descarga:** en **Presiones → Descarga**, reproduce cómo sale el gas y entra el aire, con el plano neutro y la presión según la altura. Mueve cada fuga de altura para ver cuánto cambia la retención.
- **Ensayo guiado:** en **Aprender → Ensayo guiado**, ensaya tu sala paso a paso y descubre la falla escondida: damper abierto, viento, puerta mal cerrada, clima encendido, manguera, anillo o ninguna.
- **Retos mineros:** en **Aprender → Retos mineros**, 24 ejercicios sobre las ocho salas, con corrección inmediata y avance guardado.
- **Práctica de minería chilena:** ocho salas ficticias (concentradora, E-House, sala de control, centro integrado de operaciones, sala de datos en faena, interior mina, rectificadores SX-EW y puerto) con altitud y clima representativos, fugas supuestas por inspeccionar y un reto por sala. Guía en [`doc/PRACTICA_MINERIA_CHILE.md`](./doc/PRACTICA_MINERIA_CHILE.md).
- **Inventario de racks y mobiliario/equipos:**
  - Modal **Inventario** con pestañas **Racks** y **Mobiliario y equipos**: catálogo de más de 50 presets (oficina, cómputo, electrodomésticos, laboratorio, biblioteca, bodega y minería) con búsqueda y filtro por categoría.
  - Edición numérica de dimensiones, posición, rotación, elevación, modo/volumen y notas; duplicar, eliminar y vaciar por pestaña.
  - El volumen desplazado del mobiliario se resta del volumen neto y del neto protegido (respetando la altura de la base); los objetos se reajustan al cambiar el tamaño del recinto.
- **Gestión de racks sin colisiones:**
  - Alta con preset o medidas heredadas, edición individual, duplicado, borrado y arrastre con deslizamiento.
  - Rotación libre o en pasos de `90°`.
  - **11 modalidades de ordenamiento automático:** filas, columnas, cuadrícula, aleatorio, perimetral, espina dorsal, escalonada, diagonal, islas, pasillo central y compacta, con validación SAT de colisiones y despeje de puerta.
- **Fan Test y dominio de agentes limpios:**
  - Lecturas Q-P manuales o DEMO diferenciadas, ajuste log-log, `EqLA₁₀`, `EqLA₁₂₅`, `EfLA₄`, exponente `n`, `R²` y matriz QA automática.
  - Protocolos **NFPA 2001** e **ISO 14520**.
  - Tres modelos educativos de Hold Time (`sharp`, `wide`, `continuous`), comparativa, curva de decaimiento, plano neutro y `EqLA₁₀` máxima admisible.
  - Screening de sobrepresión pico y **PRV** (sin etiquetas PASS/FAIL certificadas).
  - Catálogo de **10 agentes**, dimensionamiento, cilindros, concentraciones y cálculo de aire húmedo por elevación/temperatura/humedad.
  - Academia con **8 casos prácticos**, **quiz de 15 preguntas** y **glosario de 19 términos**.
  - **Pre-ensayo (screening):** pestaña propia con escenarios comparables **A/B/C**, curva Q–ΔP esperada con banda de incertidumbre según el origen de datos, checklist de preparación/riesgos y plan de medición exportable (copiar/`.txt`). También se integra en el informe HTML y en el handoff FanTestic.
- **Traspaso a FanTestic Integrity:**
  - Guía de campos copiable / `.txt`, JSON `rackvol-fantestic-handoff/3` y CSV de lecturas manuales con signo FanTestic (`−` al despresurizar).
  - Solo se traspasan lecturas `manual`; las DEMO se excluyen y se contabilizan.
  - Metadatos del proyecto editables desde la ficha (edificio, dirección, cliente, operador, fecha/hora, ubicación del operador, base del volumen inundado y método de hold).
  - **No genera `.fxml`**: ese archivo debe crearlo y validarlo FanTestic Integrity; RackVol no sustituye al software licenciado ni al AHJ.
- **Persistencia, multi-proyecto y respaldo:**
  - Autoguardado en `IndexedDB` (con fallback a `localStorage`) bajo esquema `WorkspaceState` v4 (incluye `objects` para mobiliario y equipos del recinto).
  - Cartera de proyectos: crear, abrir, renombrar, duplicar y eliminar proyectos desde **Proyectos** en la barra superior.
  - Historial global **Deshacer/Rehacer** (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y`) hasta 50 pasos de contenido.
  - Importación/exportación del proyecto completo en JSON y **Informe técnico HTML** autocontenido e imprimible/guardable como PDF desde la ficha.
- **Interfaz y accesibilidad:**
  - Barra superior en carrusel táctil sin título del proyecto.
  - Panel inferior flotante, arrastrable, colapsable y configurable (12 métricas visibles).
  - Avisos de estructura visibles también en móvil y en panel colapsado.
  - Configuración por secciones: **Apariencia**, **Panel inferior**, **Ayuda**, **Teclado** y **Datos**.
  - Atajos globales y ayuda rápida (`?` / `F1`).
  - Responsive extremo (`280×653` a escritorio) con `safe-area-inset` y `100dvh`.

---

## Guía rápida de uso

### 1. Configurar el recinto y su estructura
1. Pulsa **Recinto** en la barra superior o en el panel inferior.
2. En **Dimensiones y Gas** define nombre, **Ancho (X)**, **Largo (Z)**, **Alto (Y)**, altura protegida y agente.
3. En **Estructura** activa **cielo falso** y/o **piso falso**, ajusta sus alturas y decide si los plenums se incluyen en el volumen. La vista previa muestra volumen útil, plenums, piso terminado y cara inferior del cielo falso.
4. En **Ambiente (Fan Test)** completa elevación, temperaturas y humedades.
5. Pulsa **Guardar cambios**. Los racks se reacomodan si el cambio de dimensiones lo requiere.

### 2. Navegar y editar en el visor 3D
- **Orbitar / zoom / pan:** arrastre, rueda o gesto de dos dedos; botones **3D** y **Planta** para vistas rápidas.
- **Cotas:** activa/desactiva las anotaciones 3D desde la barra o con `3`.
- **Puerta Fan Test:** pulsa **Puerta** o la puerta roja del visor para cambiar pared, offset, dimensiones y animación del ventilador.
- **Racks:** clic en un rack para editarlo; arrástralo para moverlo; usa `R`/`Shift+R` para rotarlo o **Ordenar** para aplicar una de las 10 distribuciones.
- **Mobiliario y equipos:** abre **Inventario** en la barra superior, pestaña **Mobiliario y equipos**, agrega presets del catálogo. En el visor, un clic selecciona el objeto (marco azul), arrástralo para moverlo con snap/guías/HUD, usa la barra flotante o `R`/`Shift+R` para rotarlo, flechas/`Shift` para ajustar, `D` para duplicar y doble clic o `Enter` para abrir su edición numérica. La colisión usa la huella real (caja, L o círculo) y permite equipos elevados sobre escritorios/mesones.
- **Simulaciones:** **Simular gas** para la descarga; `P`/`Shift+P` para presurizar/despresurizar.

### 3. Laboratorio Fan Test y agentes
- Pulsa **Simulador** / **Fan Test** para abrir las pestañas de ensayo, lecturas Q-P, agentes y aprendizaje.
- Ingresa lecturas manuales, pega CSV/TSV o genera un set DEMO de práctica (siempre etiquetado como simulado).
- Revisa QA, curva Q-P, Hold Time estimado, plano neutro y screening PRV. Los resultados son **estimaciones educativas de screening**.

### 4. Copiar datos y preparar FanTestic Integrity
- **Dato individual:** botón de copiar junto a cada métrica.
- **Ficha Fan Test:** botones para copiar/exportar **Texto**, **TSV (Excel)** y **JSON**.
- **Traspaso a FanTestic:** en la ficha, completa los **Datos del proyecto para el traspaso** y usa **Copiar guía FanTestic**, **Guía .txt**, **Campos .json** o **Lecturas CSV**. Verifica siempre los valores en FanTestic antes de calcular.

### Atajos de teclado activos
| Tecla | Acción |
| --- | --- |
| `R` / `Shift + R` | Rotar el rack u objeto seleccionado `+90°` / `-90°` |
| `Tab` / `Shift + Tab` | Seleccionar siguiente / anterior rack (u objeto si hay mobiliario seleccionado) |
| `Enter` | Editar el rack u objeto seleccionado |
| `D` | Duplicar el rack u objeto seleccionado |
| `1` / `2` / `3` | Vista 3D / Planta / alternar cotas |
| `+` / `-` | Acercar / alejar cámara |
| `G` | Iniciar/detener simulación de gas |
| `P` / `Shift + P` | Presurizar / despresurizar |
| `Ctrl / Cmd + Z` | Deshacer el último cambio de contenido |
| `Ctrl / Cmd + Shift + Z` o `Ctrl / Cmd + Y` | Rehacer |
| `C` | Centrar/encuadrar la vista |
| `↑` / `↓` / `←` / `→` | Mover el rack u objeto seleccionado (`Shift` = paso grande) |
| `?` / `F1` | Abrir/cerrar ayuda de atajos |
| `Esc` | Cerrar modal o ayuda |

> Los atajos solo se ejecutan fuera de campos de texto y con `preferences.keyboard.enabled` activo. En **Configuración → Teclado** puedes activar o desactivar grupos completos, reasignar la tecla principal de cada atajo (con detección de conflictos) y restaurar los valores por defecto. En **Configuración → Ayuda** se controlan los tooltips, las pistas del visor y la tarjeta de bienvenida.

### Accesibilidad y responsive
- Modales con foco inicial en el diálogo, trampa de `Tab`, cierre con `Esc` y restauración del foco previo.
- Interfaz utilizable sin overflow horizontal desde `280×653` (móvil compacto) y `390×844` hasta escritorio; el panel inferior cambia a carrusel de chips con poca altura.
- Controles icónicos con `aria-label` y estados `aria-pressed`/`aria-selected`.

---

## Desarrollo local

Requisitos: **Node.js 18+** y **npm**.

```bash
git clone https://github.com/CoipoNorte/RackVol2.git
cd RackVol2
npm install
npm run dev
```

Verificación y compilación:

```bash
npx tsc --noEmit   # Verificación estricta de tipos
npm test           # Pruebas de lógica pura (esbuild + node --test)
npm run build      # Bundle único en dist/index.html
npm run preview
```

---

## Despliegue en GitHub Pages (`gh-pages`)

`deploy.sh` ejecuta la verificación de tipos, compila con `--base=/RackVol2/`, hace commit y push forzado de la rama actual a `origin` y publica `dist/` en la rama `gh-pages` sin historial.

```bash
# Commit, push a main y despliegue en gh-pages
./deploy.sh "feat: actualización de RackVol2"

# Solo compilar y publicar (sin commit/push de código)
./deploy.sh --deploy-only
```

Repositorio: `https://github.com/CoipoNorte/RackVol2.git` · URL publicada: `https://coiponorte.github.io/RackVol2/`

---

## Documentación técnica (`doc/`)

Consulta [`doc/INDEX.md`](./doc/INDEX.md) para arquitectura, módulos, modelos matemáticos, escena 3D, esquema de persistencia y guía de desarrollo.

---

## Nota técnica

Los cálculos de volumen, Hold Time, plano neutro, sobrepresión pico y PRV de RackVol son herramientas de apoyo geométrico y **estimaciones educativas/de screening**. No constituyen un `PASS/FAIL` certificado ni sustituyen **FanTestic Integrity**, listados UL/FM ni la aprobación de la autoridad competente (AHJ).
