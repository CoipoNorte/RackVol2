# Modelos Físicos, Fórmulas y Catálogo de Agentes

Todas las ecuaciones aquí documentadas reflejan la implementación exacta en `src/utils/` y `src/types/rackvol.ts`. Los resultados de `Hold Time`, plano neutro, sobrepresión pico y `PRV` tienen carácter **educativo y de pre-diseño** (no sustituyen **FanTestic Integrity**, listados UL/FM ni aprobación del AHJ).

---

## 1. Geometría del recinto (`src/utils/calculations.ts`)

- $A_{\text{planta}} = W \cdot L$ (`m²`)
- $P = 2(W + L)$ (`m`)
- $A_{\text{envolvente}} = 2 A_{\text{planta}} + P \cdot H$ (`m²`)
- $V_{\text{bruto}} = W \cdot L \cdot H$ (`m³`)
- $V_{\text{racks}} = \sum (w_i \cdot d_i \cdot h_i)$ (`m³`)
- $V_{\text{neto}} = \max(0,\; V_{\text{bruto}} - V_{\text{racks}} - V_{\text{HVAC}} - V_{\text{objetos}})$ (`m³`; ver §5 para plenums, HVAC y objetos)
- **Zona protegida** ($H_p = \text{clamp}(H_p, 0, H)$):
  - $V_{\text{prot,bruto}} = W \cdot L \cdot H_p$
  - $V_{\text{prot,racks}} = \sum w_i \cdot d_i \cdot \min(h_i, H_p)$
  - $V_{\text{prot,neto}} = \max(0,\; V_{\text{prot,bruto}} - V_{\text{prot,racks}} - V_{\text{HVAC}} - V_{\text{objetos,prot}})$

---

## 2. Propiedades del aire húmedo (`src/utils/physics.ts`)

Usa elevación `h` (`msnm`, clamped `[-500, 9000]`), temperatura actual `tC` (`°C`, `[-50, 70]`) y humedad relativa `rh` (`[0, 100]`):

- **Presión barométrica ISA (`Pa`):**
  $$P = 101325 \cdot (1 - 2.25577 \times 10^{-5} \cdot h)^{5.25588}$$
- **Presión de vapor saturado (Tetens, `kPa`):**
  $$P_{\text{sat}} = 0.61078 \cdot \exp\left(\frac{17.27 \cdot t_C}{t_C + 237.3}\right), \quad P_v = \frac{RH}{100} P_{\text{sat}}$$
- **Densidad aire húmedo (`kg/m³`):**
  $$\rho_{\text{air}} = \frac{P - 1000 P_v}{287.058 \cdot T_K} + \frac{1000 P_v}{461.495 \cdot T_K}$$
- **Factores de corrección:**
  - `altitudeFactor` ($\text{ACF}$) $= \frac{P_{\text{kPa}}}{101.325}$
  - `tempFactor` $= \frac{293.15}{T_K}$

---

## 3. Regresión multipunto *Fan Test* (`src/utils/fanTestAnalysis.ts`)

Constantes de referencia: $C_d = 0.61$, $\rho_{\text{ref}} = 1.2\ \text{kg/m}^3$, $P_{\text{ref}} = 10\ \text{Pa}$.

- Se ajusta por separado **presurización (`+`)** y **despresurización (`−`)** en ejes log-log:
  $$\ln Q = \ln k_1 + n \ln \Delta P \implies Q = k_1 \cdot \Delta P^n$$
  (`Q` en `m³/h`, `ΔP` en `Pa`, `k₁` en `(m³/h)/Paⁿ`).
- **Áreas equivalentes y efectivas:**
  - $\text{EqLA}_{10}\ (\text{cm}^2) = \frac{Q_{10}/3600}{0.61 \sqrt{2 \cdot 10 / 1.2}} \cdot 10^4$
  - $\text{EqLA}_{125}\ (\text{cm}^2) = \frac{Q_{125}/3600}{0.61 \sqrt{2 \cdot 125 / 1.2}} \cdot 10^4$ (referencia para `PRV`)
  - $\text{EfLA}_{4}\ (\text{cm}^2) = \frac{Q_{4}/3600}{\sqrt{2 \cdot 4 / 1.2}} \cdot 10^4$ (referencia ASTM E779, `Cd = 1.0`)
- **Indicadores derivados (`physics.ts`):**
  - `airflow50M3h` $= Q(50\ \text{Pa})$ (promedio direccional si hay curva utilizable).
  - `ach50` $= Q_{50} / \max(1, V_{\text{neto}})$ (`1/h`).
  - `specificLeakageM3hM2` $= Q_{50} / \max(1, A_{\text{envolvente}})$ (`m³/h·m²`).
- **Protocolos de referencia (`INTEGRITY_STANDARD_META`):**
  - `nfpa2001`: `baselineLimitPa = 5`, objetivos `[10, 50]` Pa (2 puntos por dirección).
  - `iso14520`: `baselineLimitPa = 3`, objetivos `[10, 22.5, 35, 47.5, 60]` Pa (5 puntos por dirección).
- **Criterios de validez de curva:**
  - `fit.valid`: `n ∈ [0.35, 1.1]` y `R² >= 0.9`.
  - `usableCurve`: `baselinePass && pressurize?.valid && depressurize?.valid && averageEla10Cm2 && averageExponent`.
  - Si `usableCurve` es falso, el simulador cae al perfil supuesto (`leakProfile` / `customElaCm2`) y marca `dataSource = 'assumed-leak-profile'`.
- **Matriz QA (`qaChecks`):**
  1. `Baseline (P_bt)`: `ok` si `< límite`, si no `fail`.
  2. `Cobertura (+ / −)`: verifica puntos dentro de `max(1.0 Pa, 5% objetivo)`.
  3. `Rango ΔP (Pmax/Pmin)`: `ok >= 4.5`, `warn >= 2.5`, `fail < 2.5`.
  4. `Exponente n medio`: `ok ∈ [0.48, 0.85]`, `warn ∈ [0.45, 1.0]`, si no `fail`.
  5. `Ajuste log-log (R²)`: `ok >= 0.99`, `warn >= 0.95`, `fail < 0.95`.
  6. `Acuerdo + vs −`: `ok <= 10%`, `warn <= 20%`, `fail > 20%`.

---

## 4. Modelos de *Hold Time* (`src/utils/holdTimeModel.ts`)

Alturas y volumen salen de `getGasColumn(metrics)`: $H_0$ es la altura **útil** (piso terminado a cielo falso o losa), $H_p$ la protegida efectiva y $V_{\text{capa}}$ el volumen neto sin plenums incluidos. La interfase usa $V_{\text{capa}}$; la mezcla continua usa $V_{\text{neto}}$.

Entradas: $V$, $H_0$, $H_p$, $c_i$, $c_{\min}$, $F \in [0.15, 0.50]$, $P_{bh}$ (`holdBiasPressurePa`), $k_1$ (`m³/s/Paⁿ`), $n \in [0.45, 1.0]$, $\rho_{\text{mix}} = \rho_{\text{air}}(1 + c_i (\rho_{\text{rel}} - 1))$.

### Interfase descendente (`sharp` y `wide`)
Basada en la forma publicada de dos zonas de fuga (NFPA 2001 Annex C / ISO 14520 Annex E):
$$k_2 = k_1 \left(\frac{\rho_{\text{air}}}{2}\right)^n, \quad r = \left(\frac{F_{\text{lado}}}{1-F_{\text{lado}}}\right)^{1/n}, \quad k_3 = \frac{2g|\rho_{\text{mix}} - \rho_{\text{air}}|}{\rho_{\text{mix}} + \rho_{\text{air}}\,r}, \quad k_4 = \frac{2|P_{bh}|}{\rho_{\text{mix}} + \rho_{\text{air}}\,r}$$
- $r$ sale de igualar caudales, $F_{\text{lado}}(\Delta P_s/\rho_{\text{mix}})^n = (1-F_{\text{lado}})(\Delta P_e/\rho_{\text{air}})^n$, y pondera solo la densidad del aire entrante. Una prueba contrasta `sharp` con el balance numérico de `dischargeSim.ts` (fugas en piso y techo).
- Si es gas pesado ($\rho_{\text{mix}} > \rho_{\text{air}}$): `leakageSideFraction = F`, altura inferior en `sharp` = $H_p$.
- Si es gas liviano ($\rho_{\text{mix}} < \rho_{\text{air}}$): `leakageSideFraction = 1 - F`, altura simétrica en `sharp` = $H_0 - H_p$.
- En **`wide`** (difusa, conservadora):
  $$r = \min\left(1, \frac{c_i}{2 c_{\min}}\right)$$
  - Pesado: $H_{\text{low}} = \text{clamp}(H_0 - r(H_0 - H_p),\; H_p, H_0)$
  - Liviano: $H_{\text{low}} = \text{clamp}(H_0 - r H_p,\; H_0 - H_p, H_0)$
  *(Simetría corregida para que `wide <= sharp` incluso en `IG-100` con bias.)*
- Integral:
  $$t_s = \frac{V_{\text{capa}}}{H_0} \cdot \frac{I(k_3 H_0 + k_4,\; k_3 H_{\text{low}} + k_4,\; n)}{k_2 \cdot F_{\text{lado}} \cdot k_3}, \quad I(a,b,n) = \begin{cases} \ln(a/b) & |1-n|<10^{-5} \\ \frac{a^{1-n}-b^{1-n}}{1-n} & \text{otros} \end{cases}$$
- Acotado visualmente a `[0.25, 240]` min.

### Mezcla continua (`continuous`)
Integración numérica en `600` pasos logarítmicos entre $c_i$ y $c_{\min}$ con $\Delta P = |\rho_{\text{mix}}(c) - \rho_{\text{air}}| g H_0 + |P_{bh}|$ y $Q_{\text{out}} = k_1 F_{\text{lado}} \left(\Delta P \cdot \frac{\rho_{\text{air}}}{\rho_{\text{mix}} + \rho_{\text{air}}\,r}\right)^n$, el mismo reparto de la interfase (`computeTwoZoneBalance`). Con $F$ bajo o gas denso difiere bastante de suponer media columna en cada lado.

---

## 5. Plano neutro, `EqLA₁₀` máxima y screening `PRV` (`src/utils/ventingModel.ts`)

- **Plano neutro (`computeNeutralPlane`):**
  - $P_{\text{col}} = |\rho_{\text{mix}} - \rho_{\text{air}}| g H_0$
  - Mismo equilibrio de caudales que la retención (`computeTwoZoneBalance`): la parte de la presión en el lado de salida es $s = \rho_{\text{mix}} / (\rho_{\text{mix}} + \rho_{\text{air}}\,r)$.
    (Pesado: $H_{np}/H_0 = s$; Liviano: $H_{np}/H_0 = 1 - s$, desplazado didácticamente por `holdBiasPressurePa`.) Presión en el piso $P_{\text{col}} H_{np}/H_0$ y en el techo el resto.
- **Bisección `EqLA₁₀` máxima (`solveMaxAllowableEla10`):** 24 iteraciones en `[5, 15000] cm²` hasta que `computeHoldTimeEstimate()` iguale `requiredHoldTimeMin`.
- **Screening `PRV` (`computeVentingEstimate`):**
  - Flujo de pico: `peakFactor = 1.45` (inertes) o `1.35` (halocarbonos) sobre el volumen añadido dividido por `dischargeTimeSec`.
  - $\Delta P_{\text{pico}} = (Q_{\text{pico}} / k_{1,\text{m}^3/\text{s}})^{1/n}$ (acotado `[5, 5000] Pa`).
  - `requiredVentArea125Cm2` $= \frac{Q_{\text{pico}}}{0.61\sqrt{2 P_{\text{lim}}/\rho_{\text{air}}}} \cdot 10^4$.
  - `additionalPrvCm2` $= \max(0, A_{\text{req}} - \text{EqLA}_{125})$.
  - `negativePeakWarning = true` para halocarbonos (descarga rápida `≤ 10 s` provoca pico negativo por enfriamiento seguido de expansión).
- **Volumen HVAC, objetos y comparativa PRV instalada (`src/utils/roomFeatures.ts`, `src/utils/objectGeometry.ts`, `src/utils/calculations.ts`):**
  - $V_{\text{HVAC}} = \sum_{u \in \text{hvacUnits},\ u.\text{subtractVolume}} w_u \cdot d_u \cdot h_u$ (`m³`, acotado a valores positivos).
  - Volumen desplazado de cada objeto $i$: $V_i = 0$ si `volumeMode='none'`; $w_i d_i h_i$ si es `solid`; o `volumeM3` editable si es `preset`/`custom`.
  - $V_{\text{objetos}} = \sum_i V_i$. Para la zona protegida se aplica la fracción vertical dentro de $H_p$ respetando la base $e_i$ (`elevation`): $V_{i,\text{prot}} = V_i \cdot \frac{\max(0,\ \min(e_i+h_i,\ H_p) - e_i)}{h_i}$ (si $h_i > 0$; si $e_i \ge H_p$, $0$). $V_{\text{objetos,prot}} = \sum_i V_{i,\text{prot}}$.
  - $V_{\text{neto}} = \max(0,\ V_{\text{bruto}} - V_{\text{racks}} - V_{\text{HVAC}} - V_{\text{objetos}})$ y $V_{\text{prot,neto}} = \max(0,\ V_{\text{prot,bruto}} - V_{\text{prot,racks}} - V_{\text{HVAC}} - V_{\text{objetos,prot}})$.
  - La ocupación mostrada es $\min(100,\ 100\cdot(V_{\text{racks}} + V_{\text{HVAC}} + V_{\text{objetos}})/V_{\text{bruto}})$.
  - $A_{\text{PRV,inst}} = \sum_{p \in \text{prvs}} \max(0,\ \text{areaCm2}_p) \cdot \left\lfloor \max(0,\ \text{count}_p) \right\rfloor$ (`cm²`).
  - Comparativa educativa (sin `PASS/FAIL`): `déficit = max(0, requiredVentArea125Cm2 − A_PRV,inst)` y `superávit = max(0, A_PRV,inst − requiredVentArea125Cm2)`. El área efectiva real depende del fabricante y de la aprobación del AHJ; no sustituye el cálculo de FanTestic Integrity.
  - Posición HVAC: el centro se acota dentro de la sala según su huella girada (`hvacHalfExtents`/`clampHvacUnitToRoom`); la altura de montaje aplica a `mount: 'wall'` y se acota a la altura útil entre piso terminado y cielo falso.
  - Colisión de mobiliario/equipos (`src/utils/objectGeometry.ts`): huellas exactas `box` (rectángulo orientado SAT), `l-shape` (dos rectángulos) y `cylinder` (círculo `r = min(w, d)/2`), con separación mínima `0.04 m` y margen de pared `0.04 m`; dos elementos solo colisionan si se solapan horizontalmente **y** verticalmente (`[elevation, elevation + height]`). Al rotar o editar, si la posición colisiona se busca el hueco válido más cercano (`findNearestValidObjectPlacement`) y se avisa al usuario; si no existe, se rechaza el cambio.

---

## 6. Catálogo de 10 agentes (`src/types/rackvol.ts`) y dimensionamiento

### Gases inertes (`category: 'inert'`, descarga típica `60 s`)
Fórmula educativa: $V_g = V \cdot \frac{C}{100-C} \cdot \text{ACF} \cdot \frac{293.15}{T_K}$ (`Nm³`), cilindros $= \lceil V_g / \text{approxNm3} \rceil$.
Cilindros (`CYLINDER_SPECS`): `80L-200` (`15.6 Nm³`), `80L-300` (`22.8 Nm³`), `140L-300` (`39.8 Nm³`).

| ID | Nombre | Composición | PM | C típ. | NOAEL / LOAEL | ρ rel. | CO₂ | GWP / ODP |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: | --- |
| `IG-541` | Inergen | `52% N₂ · 40% Ar · 8% CO₂` | 34.00 | 40.4% | 43 / 52% | 1.19× | 8% | 0 / 0 |
| `IG-55` | Argonite | `50% N₂ · 50% Ar` | 33.98 | 37.9% | 43 / 52% | 1.17× | 0% | 0 / 0 |
| `IG-100` | Nitrógeno | `100% N₂` | 28.02 | 40.3% | 43 / 52% | 0.97× | 0% | 0 / 0 |
| `IG-01` | Argón | `100% Ar` | 39.95 | 38.0% | 43 / 52% | 1.38× | 0% | 0 / 0 |

### Halocarbonos (`category: 'halocarbon'`, descarga típica `10 s`)
Fórmula NFPA 2001 / ISO 14520: $S(T) = k_1 + k_2 \cdot t_C$ (`m³/kg`), $W = \frac{V}{S(T)} \cdot \frac{C}{100-C} \cdot \text{ACF}$ (`kg`).

| ID | Nombre | PM | C típ. (A / B / C) | NOAEL / LOAEL | `k₁` / `k₂` | ρ líq. (kg/m³) | ρ rel. | GWP / ODP |
| --- | --- | ---: | --- | --- | --- | ---: | ---: | --- |
| `FK-5-1-12` | Novec 1230 | 316.04 | 4.5% (4.5 / 5.9 / 4.7) | 10.0 / >10.0% | `0.0664` / `0.0002741` | 1616 | 11.55× | 1 / 0 |
| `HFC-227ea` | FM-200 | 170.03 | 7.0% (7.0 / 8.7 / 7.0) | 9.0 / 10.5% | `0.1269` / `0.000513` | 1410 | 6.05× | 3220 / 0 |
| `HFC-125` | FE-25 | 120.02 | 8.7% (8.7 / 11.3 / 9.0) | 7.5 / 10.0% | `0.1825` / `0.0007` | 1218 | 4.23× | 3500 / 0 |
| `HFC-23` | FE-13 | 70.01 | 16.2% (16.2 / 16.4 / 16.2) | 30.0 / >50.0% | `0.3164` / `0.00122` | 807 | 2.44× | 14800 / 0 |
| `HFC-236fa` | FE-36 | 152.04 | 8.8% (8.8 / 9.8 / 8.8) | 10.0 / 15.0% | `0.1413` / `0.00057` | 1377 | 5.44× | 9810 / 0 |
| `HCFC-Blend-A` | NAF S-III (legado) | 92.90 | 8.6% (8.6 / 10.2 / 8.6) | 10.0 / >10.0% | `0.2413` / `0.00088` | 1200 | 3.21× | 1546 / 0.048 |

> Referencia de verificación incluida en pruebas anteriores: a nivel del mar y `20 °C`, `HFC-227ea` al `7.0%` arroja `W/V = 0.5488 kg/m³` y `FK-5-1-12` al `4.5%` arroja `0.6555 kg/m³`.

---

## 7. Traspaso a FanTestic Integrity (`src/utils/fantestic.ts`)

- FanTestic Integrity (Retrotec) guarda sus ensayos en `.fxml` (XML abierto propio), pero RackVol **no** fabrica ni importa `.fxml` porque no puede validar el esquema contra el software licenciado; la ficha (`SummaryModal`) ofrece una guía de traspaso y lecturas para transcripción manual.
- La guía mapea las etiquetas de la interfaz de FanTestic: `Building description`, `Enclosure Description`, `Building Address`, `Customer details`, `Elevation above sea level`, `Maximum flooded volume` (según `project.floodedVolumeBasis`: volumen neto protegido por defecto, neto total o bruto total), `Maximum flooded height` (= altura útil), `Required protected height` (= altura protegida efectiva, con aviso de override del 90 %), `Design temperature`, `Bias pressure during hold time`, agente equivalente de `AgentData.xml`, concentraciones, `Specified hold time`, método de hold (`Continuous Mixing` / `Descending Interface` / `Extended Discharge`; automático desde `fanTest.holdModel` o explícito en `project.fanTesticHoldCalculation`), `Test date/time`, `Operator`, `Bias pressure during fan test`, temperaturas iniciales interior/exterior, ubicación del operador y presión atmosférica ISA (`computeAirProperties`).
- Las lecturas Q-P exportadas a FanTestic usan **solo** `source: 'manual'`, con signo negativo en despresurización (`inducedPressurePaSigned`); las lecturas DEMO se excluyen y se contabilizan en la guía. Se advierte no aplicar doble corrección de baseline si el manómetro ya restó `[Baseline]`.
- `F` y `BCLA` se incluyen como referencias de RackVol (`lowerLeaksReference`), no sustituyen la pestaña `Add Lower leaks Test` de FanTestic.
- El handoff `rackvol-fantestic-handoff/3` añade `preTest` (resumen de escenarios A/B/C, checklist, riesgos y plan de medición) y filas de la sección `Pre-ensayo (screening)`; sigue sin generar `.fxml`.

---

## 8. Pre-ensayo de screening (`src/utils/preTest.ts`)

- **Escenarios comparables:** parten de la curva efectiva `Q = k₁·ΔPⁿ` y de `EqLA₁₀` del ensayo; escalan `k₁` y `EqLA₁₀` por un factor de fuga manteniendo `n`:
  - **A · Base actual:** ×1,0.
  - **B · Fuga +50 %:** ×1,5 (escenario de campo desfavorable).
  - **C · Sellado −35 %:** ×0,65 (mitigación de envolvente, sin PRV adicional).
- Cada escenario recalcula `computeHoldTimeEstimate()` (con el `k₁` escalado), `computeVentingEstimate()`, déficit de PRV `max(0, A_req − A_PRVs instalada)` y `holdMeetsTarget`.
- **Banda de incertidumbre de screening (no estadística):** según `dataSource` de `computeFanTestResults()`: `manual-curve` ±12 %, `mixed-curve` ±20 %, `simulated-curve` ±25 % y `assumed-leak-profile` ±35 %. La curva esperada se genera en log-espacio (24 pasos, 4–100 Pa) con `Q_inf = Q·(1−b)` y `Q_sup = Q·(1+b)`.
- **Viabilidad de screening:** `datos-insuficientes` si no hay hold; `revisar` si hold < meta o falla alivio estructural; `holgura` si hold ≥ 1,2× meta y (`pico ≤ 0,8× límite` o PRV instalada ≥ 1,1× requerida); en el resto `atencion`. Las etiquetas son de screening, nunca `PASS/FAIL`.
- **Checklist y plan:** 12 ítems en grupos `preparacion`, `medicion` y `riesgo` con estados `ok | warn | fail | pending`; el plan de medición (`buildPreTestPlanText`) se exporta en `.txt` y se reutiliza en el informe HTML (sección 6) y en la guía/JSON del handoff.

## Laboratorio de presiones (`src/utils/pressureLab.ts`)

Modelo educativo que conecta el inventario de fugas con el caudal:

- `k_cm² = k₁ / EqLA₁₀` y `Q_i = k_cm² · A_i · ΔPⁿ`: todas las fugas comparten `n` y su área se interpreta como EqLA₁₀.
- **Fuga difusa** = `max(0, EqLA₁₀ total − Σ A_i)`. Con todo abierto, y si el inventario no supera la fuga total, `Q` coincide con `computeFanTestResults`.
- Con curva de lecturas usable, la fuga medida manda: si el inventario la supera, sus áreas se escalan en proporción. Con perfil supuesto no se escala y el total pasa a ser la suma del inventario.
- **Retención** con sellos: `computeFanTestResults` con `EqLA₁₀` = área abierta y `F` = fracción baja abierta (el modelo la acota a `0.15–0.50`). Con menos de 10 cm² devuelve `null`.
- Magnitudes: `v = √(2ΔP/ρ)` (velocidad ideal), `F_puerta = ΔP · A`, columna de agua `ΔP / g` en mm.

El estado (`PressureLabState`) es efímero: sellar no modifica el inventario, las lecturas ni la persistencia. En 3D, `RackVolScene.setAirflowLeaks()` reparte partículas, flechas y anillos según el caudal; sin inventario usa puntos representativos.

## Después de la descarga (`src/utils/dischargeSim.ts`)

Modelo educativo cuasi-estático de flotabilidad, independiente de `computeHoldTimeEstimate()`:

- `ρ_mix = ρ_aire · (1 + c · (ρ_rel − 1))` y `Δp(z) = p_piso − g · (ρ_mix − ρ_aire) · (altura de gas bajo z)`.
- En cada paso se resuelve `p_piso` por bisección para que `Σ Q_i = 0`, con `Q_i = signo(Δp) · k_i · (|Δp| · ρ_aire / ρ_flujo)ⁿ`. El **plano neutro** es la cota donde `Δp = 0`.
- **Por capas** (`interface`): lo que sale reduce la zona con gas y mueve la frontera. **Mezcla** (`mixed`): `dc/dt = −c · Q_sale / V`.
- Retención: minutos hasta que la concentración a la altura protegida baja del mínimo; `null` si no ocurre en 240 min. Fugas a una sola altura no intercambian.
- `V` es el volumen neto (sin plenums en el modo por capas) y `H` la altura útil, igual que el modelo general. Las áreas vienen de `computePressureLab()` y la fuga difusa se reparte en 8 puntos parejos en altura.
- **Diferencia con el modelo general:** este ubica toda la fuga en piso y techo (peor caso); por eso suele dar menos tiempo. La interfaz muestra ambos y recomienda decidir con el menor.
- No incluye viento, enfriamiento, difusión ni CFD. Alturas y sellos de prueba son efímeros.

## Ensayo guiado con falla oculta (`src/utils/guidedTest.ts`)

Lecturas sintéticas (`source: 'simulated'`), efímeras y reproducibles por semilla. Parten de la curva real `Q = k·ΔPⁿ` de la sala (±6 %) y se analizan con `analyzeFanTestReadings()`:

| Falla | Alteración |
|---|---|
| Damper abierto | Suma `Q_d ∝ ΔP^0,5`, con 0,8–1,1 veces el caudal propio a 10 Pa. |
| Viento | Error de presión de ±4–6,5 Pa por punto; línea base con ráfagas. |
| Puerta o panel | Al presurizar suma 50–70 % a 30 Pa, creciente con la presión; 3 % al despresurizar. |
| Clima encendido | Inyecta `Q₀ = k·P₀ⁿ` con `P₀` de 6–8 Pa: `Q₊ = k(P₀+ΔP)ⁿ − Q₀`, `Q₋ = k(ΔP−P₀)ⁿ + Q₀`. |
| Manguera con fuga | El manómetro indica 42–52 % de la presión real. |
| Anillo mal configurado | Indica 42–55 % del caudal real. |

Son magnitudes didácticas, elegidas para que cada huella sea reconocible; no provienen de mediciones. Se usan cinco puntos por sentido también en NFPA porque con dos el ajuste siempre es perfecto. El avance se guarda en `localStorage` (`rackvol_guided_test_v1`), fuera de `WorkspaceState`.
