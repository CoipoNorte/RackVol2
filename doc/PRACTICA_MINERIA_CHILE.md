# Práctica: salas de la minería chilena

Ocho recintos **ficticios** para entrenar la preparación de un ensayo de integridad (*door fan test*). Se crean desde **Proyectos → Minería chilena · práctica**.

> Medidas, clima, altitud y fugas son supuestos didácticos editables. No reproducen instalaciones de ninguna empresa, no contienen lecturas y no sustituyen FanTestic Integrity, la norma aplicable, al AHJ ni los procedimientos de la faena.

## Orden sugerido

| # | Sala | Altitud | Agente | Nivel | Qué entrena |
| --- | --- | --- | --- | --- | --- |
| 1 | Sala de datos en faena | 4000 msnm | HFC-227ea | Básico | Flujo completo en un CPD |
| 2 | Sala eléctrica de puerto | 10 msnm | HFC-227ea | Básico | Referencia a nivel del mar y viento |
| 3 | Sala eléctrica de concentradora | 3100 msnm | HFC-227ea | Intermedio | Volumen de gabinetes y canalizaciones |
| 4 | Centro integrado de operaciones | 570 msnm | IG-541 | Intermedio | Gran volumen y alivio de presión |
| 5 | Sala de control de planta | 2870 msnm | IG-541 | Avanzado | Piso falso, cielo falso y límite del recinto |
| 6 | Sala eléctrica modular (E-House) | 4400 msnm | FK-5-1-12 | Avanzado | Altitud extrema y segunda puerta |
| 7 | Sala eléctrica interior mina | 2200 msnm | FK-5-1-12 | Avanzado | Presión de fondo y fugas difusas |
| 8 | Sala de rectificadores SX-EW | 2300 msnm | IG-55 | Avanzado | Recinto alto y con muchas fugas |

## Método para cada sala

1. **Delimita:** define qué paredes, plenums y puertas forman la envolvente.
2. **Calcula:** compara volumen bruto, neto y protegido.
3. **Inspecciona:** revisa cada fuga y decide sellar, cerrar o dejar en su estado normal.
4. **Experimenta:** en **Presiones**, sella las fugas una a una y anota cuáles bajan más el caudal. En **Descarga**, reproduce la línea de tiempo y prueba qué fuga conviene cerrar según su altura.
5. **Prepara:** completa el checklist de **Pre-ensayo** y revisa los escenarios A/B/C.
6. **Simula:** genera lecturas DEMO y observa la curva Q–ΔP. Bórralas antes de ingresar datos reales.
7. **Concluye:** anota qué falta confirmar en terreno y qué recomendarías corregir.

## Retos con corrección

En **Aprender → Retos mineros** cada sala tiene tres ejercicios. Las respuestas se buscan en la app y se corrigen al momento, con pistas para los errores típicos (por ejemplo, confundir volumen bruto con neto). Tras dos errores se puede ver la respuesta, pero no suma. El avance se guarda en el navegador (`localStorage`, `rackvol_challenges_v1`).

Las soluciones no están escritas a mano: `src/utils/miningChallenges.ts` las calcula con la plantilla original y las mismas funciones de la interfaz. Se corrige contra la sala original, no contra los cambios del proyecto abierto.

## Cómo se usan los supuestos

- En la ficha y el pre-ensayo, las áreas de fuga son informativas: la retención usa el perfil de fuga supuesto de la plantilla.
- En el **laboratorio de presiones** sí participan: cada fuga aporta caudal y lo que falta para la fuga total se muestra como fuga difusa.
- La fracción inferior de fuga (`F`) sí parte del reparto inferior/superior de ese inventario.
- Los cilindros dibujados ocupan volumen, pero no son un dimensionamiento.
- El agente es un punto de partida; su idoneidad debe definirla el proyecto de extinción.

## Agregar otra sala

Añade el `id` en `RoomTemplateId`, la entrada en `src/data/miningTemplates.ts`, su icono y tono en `TemplateGallery.tsx`, sus tres ejercicios en `BUILDERS` y `CHALLENGE_ROOMS` (`src/utils/miningChallenges.ts`), y ajusta los conteos de `tests/logic.test.ts`. Usa nombres ficticios y rotula toda fuga como supuesto.
