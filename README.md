# RackVol

Aplicación web 3D interactiva (construida con **Three.js**, **React**, **TypeScript** y **Tailwind CSS**) para calcular el **volumen neto** de una sala de servidores o recinto cerrado (*terrario*), orientada a sistemas de **supresión de incendios con agentes limpios** —tanto **gases inertes** (`IG-541`, `IG-55`, `IG-100`, `IG-01`) como **halocarbonos** (`FK-5-1-12`, `HFC-227ea`, `HFC-125`, `HFC-23`, `HFC-236fa`, `HCFC-Blend-A`)— y pruebas de integridad de envolvente (*Fan Test Integrity* / *Blower Door*).

- **Repositorio:** `https://github.com/CoipoNorte/RackVol.git`
- **Sitio en GitHub Pages:** `https://coiponorte.github.io/RackVol/`

---

## Características principales

- **Cálculo automático en tiempo real:** Área de planta (`m²`), perímetro, área envolvente, volumen bruto (`m³`), volumen ocupado por racks (`m³`), **volumen neto** (`m³`) y volumen neto dentro de la **altura protegida** (`m³`).
- **Persistencia local con `IndexedDB`:** Guarda automáticamente en el navegador las medidas del recinto, la altura protegida, la posición de la puerta, todos los racks y los parámetros ambientales (elevación, temperaturas y humedades). Incluye respaldo automático en `localStorage` si `IndexedDB` no estuviera disponible. Desde **Ajustes** puedes **copiar, descargar o importar el proyecto completo en JSON** (sala, racks, puerta, preferencias, parámetros y lecturas Q-P).
- **Visor 3D optimizado (Three.js):**
  - Ejes **X** (Ancho, rojo), **Y** (Alto, verde) y **Z** (Largo, azul) visibles desde la esquina de origen `(0, 0, 0)` con cotas directas en escena.
  - **Altura protegida** destacada con franja perimetral, plano horizontal discontinuo en color esmeralda y cota vertical independiente.
  - Resaltado y cotas del **rack más alto** (Ancho × Largo × Alto), con alerta visual si supera la altura protegida.
  - **Puntos cardinales (`N`, `S`, `E`, `O`)** ubicados en un anillo exterior alejado del perímetro para no obstruir la vista ni la manipulación.
  - **Puerta y equipo *Fan Test*:** Ubicable en cualquiera de las cuatro paredes, representada con marco telescópico de aluminio, **tela alumínica roja**, **ventilador amarillo** giratorio en la parte inferior y manómetro digital.
  - **Simulación animada de gas inerte:** Animación en 3 fases para demostraciones (descarga desde boquillas del techo, retención en la franja de altura protegida y disipación).
- **Gestión y distribución de racks sin colisiones:**
  - El primer rack se crea con medidas estándar **42U** (`0.60 × 1.00 × 2.00 m`) y los siguientes **heredan por defecto** las medidas del último rack creado.
  - Edición individual mediante **ventana modal** al hacer clic sobre cualquier rack.
  - Movimiento interactivo por arrastre sobre el piso (con deslizamiento sin solapamientos) y rotación libre o en pasos de `90°`.
  - Ordenamiento automático sin colisiones en **filas**, **columnas**, **cuadrícula** (izquierda a derecha y arriba abajo, estilo escritorio) y **dispersión aleatoria**.
- **Barra superior en carrusel simple sin título:** Una sola fila compacta, táctil y arrastrable (deslizar con el dedo, arrastrar con ratón con inercia o usar la rueda del ratón sin retardo), con desvanecimiento suave en los bordes y un indicador sutil de posición en la base. Se centra automáticamente cuando caben todas las herramientas en pantallas amplias.
- **Panel inferior arrastrable y ocultable:** Desliza hacia abajo la pestaña superior del panel inferior (o tócala) para ocultarlo y aprovechar toda el área del visor 3D; en estado oculto mantiene visibles el volumen neto (con botón de copiar), la altura protegida y el *Hold Time* estimado.
- **Simulación de presurizar (`+Pa`) y despresurizar (`-Pa`):** Visualiza el flujo de aire entrando o saliendo a través del ventilador amarillo (con inversión de giro de aspas), líneas de corriente curvas, anillos de fuga/infiltración y manómetro HUD en vivo (`Q`, `ACH₅₀`, `ELA`, `Hold Time`).
- **Laboratorio profesional de *Fan Test*, PRV y agentes limpios (inertes y halocarbonos):**
  - **Comparativa simultánea de Hold Time** (interfase afilada NFPA, difusa ISO y mezcla continua) con **curva de decaimiento SVG**, cálculo de **`EqLA₁₀` máxima admisible** y corte vertical interactivo del **plano neutro (`H_np`)** y distribución de fugas (`F` / `BCLA`).
  - **Screening de sobrepresión pico y PRV** (`ΔP_peak`, `EqLA₁₂₅`, `EfLA₄`, área mínima requerida y PRV adicional en `cm²`), incluyendo advertencia de pico negativo en halocarbonos.
  - **Protocolo NFPA 2001 / ISO 14520 y matriz QA**: validación automática de baseline (`P_bt`), cobertura de puntos, rango `Pmax/Pmin`, exponente `n`, `R²` y acuerdo direccional (`+ vs −`); asistente `BCLA → F`, predictor `Q = k₁·ΔPⁿ` e **importación/exportación CSV y TSV**.
  - **Catálogo y tabla comparativa de 10 agentes** (4 inertes en `Nm³` y 6 halocarbonos en `kg`) para el volumen actual de la sala.
  - **Academia práctica**: **6 casos prácticos de campo** cargables en 1 clic, **quiz diagnóstico de 10 preguntas** con explicación técnica y récord local, y **glosario técnico buscable** (14 términos).
- **Modo oscuro y ajustes visuales:** Alterna entre modo claro y oscuro (UI + escena Three.js + cotas) y configura grilla, boquillas superiores y opacidad de paredes desde **Ajustes**, todo persistido en `IndexedDB`.
- **Diseño responsivo integral:** Probado desde pantallas ultra-estrechas (`280×653`, p. ej. Galaxy Fold) y móviles verticales (`320×568`, `360×740`, `390×844`), pasando por tablets (`640–1024 px`) y escritorios (`1280–2560 px`):
  - El panel inferior se **oculta/muestra arrastrando** su pestaña (táctil o ratón) y, en pantallas de poca altura (móvil apaisado o ventanas bajas), cambia automáticamente a un **carrusel horizontal de un solo renglón** con las 12 métricas.
  - Los tamaños de fuente, celdas y botones se reducen progresivamente en pantallas `< 400 px` y `< 340 px` sin truncar valores; las filas de chips se vuelven desplazables en lugar de recortarse.
  - La barra superior, los modales y los HUD del visor respetan `safe-area-inset` (muescas de móvil) y `100dvh` (barra de navegador dinámica).

---

## Guía de uso para el usuario final

### 1. Configurar el recinto (*Terrario*) y parámetros ambientales
1. Pulsa **Recinto** en la barra superior (o en la barra inferior en móvil), o haz clic sobre el nombre de la sala.
2. Ingresa el nombre del recinto y sus dimensiones en metros: **Ancho (X)**, **Largo (Z)** y **Alto (Y)**.
3. Define la **Altura protegida** (altura objetivo que debe cubrir el gas inerte).
4. Completa los parámetros de sitio y ambiente para *Fan Test Integrity*:
   - **Altura geológica** (elevación en `msnm`).
   - **Temperatura actual** y **Temperatura mediana anual** (`°C`).
   - **Humedad actual** y **Humedad mediana anual** (`%`).
5. Selecciona el **agente limpio** de referencia (**inerte** o **halocarbono**) y pulsa **Guardar cambios**. Al cambiar de agente se ajustan automáticamente sus concentraciones base y tiempo de descarga típico (`60 s` inerte / `10 s` halocarbono). Todo queda almacenado en `IndexedDB`.

> Si deseas volver a la sala inicial de demostración, usa **Restablecer ejemplo** dentro de la misma ventana modal.

### 2. Navegar en el visor 3D
- **Orbitar:** Arrastrar con clic izquierdo (o un dedo en móvil) sobre un área vacía.
- **Zoom:** Rueda del ratón (o pellizcar con dos dedos).
- **Desplazar cámara (pan):** Arrastrar con clic derecho (o dos dedos).
- **Vistas rápidas:** Usa los botones **3D** (isométrica) y **Planta** (vista superior, ideal para distribuir racks) en la esquina superior derecha del visor.
- **Cotas:** Activa o desactiva las anotaciones 3D con el botón **Cotas** (icono de ojo).

### 3. Ubicar la puerta y el equipo *Fan Test*
1. Pulsa **Puerta** (o haz clic directamente sobre la puerta roja en el visor 3D).
2. Elige la pared (**Norte**, **Sur**, **Este** u **Oeste**) en el mini plano.
3. Ajusta la **posición a lo largo de la pared** (deslizador o botones *Inicio / Centro / Final*), el **ancho**, el **alto** y si deseas mantener el **ventilador amarillo en marcha**.

### 4. Agregar, editar, mover, rotar y ordenar racks
- **Agregar rápido:** Pulsa **+ Rack**. Si la sala está vacía se crea un rack estándar `42U` (`0.60 × 1.00 × 2.00 m`); si ya existen racks, hereda las medidas del **último rack creado**.
- **Agregar con medidas personalizadas / ver inventario:** Pulsa **Racks** para abrir la ventana modal de gestión, elegir *presets* (`24U`, `42U`, `45U`, `47U`), duplicar, eliminar o vaciar la sala.
- **Editar un rack:** Haz **clic (o toque corto)** sobre cualquier rack en el visor 3D para abrir su modal de edición (**Alto**, **Ancho**, **Largo**, **Rotación** y **Posición X/Z**). Si editas el último rack creado, sus nuevas medidas pasan a ser la plantilla del siguiente rack.
- **Mover:** Mantén presionado un rack y arrástralo sobre el piso. El sistema impide que salga del recinto o se superponga con otros racks.
- **Rotar:** Con un rack seleccionado, usa los botones **-90° / +90°** de la barra flotante inferior del visor, presiona la tecla **`R`** (o `Shift + R`), o define un ángulo exacto en su modal de edición.
- **Ordenar automáticamente (10 modalidades sin colisiones):** Pulsa **Ordenar**, ajusta separación, pasillo, despeje de puerta, racks por isla o inclinación diagonal, y elige:
  - **Clásicas:** **En filas**, **En columnas**, **Cuadrícula** (izquierda a derecha y arriba abajo) y **Dispersión aleatoria** (repetible).
  - **Avanzadas:** **Perimetral (U)** con el centro de la sala libre; **Espina dorsal** (pares de filas espalda contra espalda con pasillos anchos, base de contención fría/caliente); **Escalonada** (filas impares desplazadas media celda); **Diagonal** (±30° / ±45°); **Islas** (clústeres de 4–9 racks); **Compacta** (máxima densidad, orientación óptima 0°/90°).
  - Cada tarjeta incluye **mini-plano esquemático**, y tras aplicar puedes probar otra modalidad o **Deshacer** para volver a la distribución anterior sin cerrar el modal.

### 5. Simular la descarga de gas inerte
Pulsa **Simular gas** (o **Gas** en móvil) para ejecutar la animación demostrativa:
1. **Descarga desde el techo:** el agente sale por las boquillas superiores y desciende por el recinto.
2. **Retención en altura protegida:** la capa de gas permanece estable unos instantes cubriendo la franja `0 → Altura protegida`.
3. **Disipación:** el gas se adelgaza y desaparece gradualmente.

Puedes detener la animación en cualquier momento con **Detener gas**.

### 6. Copiar datos para *Fan Test Integrity*
- **Dato individual:** Haz clic en el icono de copiar junto a cualquier métrica de los paneles inferiores. Se copia el **valor numérico limpio** (con punto decimal, sin unidad) para pegarlo directamente en formularios técnicos.
- **Reporte completo:** Pulsa **Ficha** en la barra superior para copiar todos los parámetros en formato **Texto**, **Tabla TSV (Excel)** o **JSON**.

### Atajos de teclado
| Tecla | Acción |
| --- | --- |
| `R` | Rotar el rack seleccionado `+90°` |
| `Shift + R` | Rotar el rack seleccionado `-90°` |
| `←` / `→` / `Inicio` / `Fin` | Navegar entre botones enfocados de la barra superior |
| `Esc` | Cerrar la ventana modal abierta |

---

## Desarrollo local

Requisitos: **Node.js 18+** y **npm**.

```bash
git clone https://github.com/CoipoNorte/RackVol.git
cd RackVol
npm install
npm run dev
```

Para generar la compilación de producción:

```bash
npm run build
npm run preview
```

---

## Despliegue en GitHub y GitHub Pages (`gh-pages`)

El proyecto incluye el script ejecutable `deploy.sh`, que verifica tipos con TypeScript, compila la aplicación con `--base=/RackVol/`, realiza `commit` y `push` al repositorio `https://github.com/CoipoNorte/RackVol.git` y publica la carpeta `dist/` en la rama `gh-pages`.

```bash
# Dar permisos de ejecución (solo la primera vez)
chmod +x deploy.sh

# Commit, push a main y despliegue en gh-pages
./deploy.sh "feat: actualización de RackVol"

# Solo compilar y publicar en gh-pages (sin commit/push de código fuente)
./deploy.sh --deploy-only

# Especificar otra rama de origen
./deploy.sh --branch main "chore: release"
```

Una vez ejecutado por primera vez, en GitHub ve a **Settings → Pages** y confirma que **Source** esté configurado en **Deploy from a branch** → rama **`gh-pages`** / carpeta **`/ (root)`**.

---

## Documentación técnica (`doc/`)

Para arquitectura, referencia de módulos, modelos matemáticos, escena 3D, esquema de `IndexedDB` y guía para continuar desarrollando con Claude, consulta [`doc/INDEX.md`](./doc/INDEX.md).

---

## Nota técnica

Los cálculos de volumen de `RackVol` y la animación de gas inerte constituyen una herramienta de apoyo geométrico, registro de parámetros y demostración visual. El diseño definitivo de concentración, cantidad de agente y tiempo de retención debe validarse conforme a la normativa aplicable (por ejemplo, **NFPA 2001** o **ISO 14520**) y al software certificado del equipo de prueba *Fan Test Integrity*.
