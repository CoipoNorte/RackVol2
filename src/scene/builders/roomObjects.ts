import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { OBJECT_CATEGORY_META, getObjectPreset } from '../../data/objectCatalog';
import { RoomObject } from '../../types/rackvol';
import { computeObjectDisplacedVolume, getObjectFootprintRects } from '../../utils/objectGeometry';

export interface ObjectVisual {
  id: string;
  group: THREE.Group;
  signature: string;
  setHighlight: (opts: { selected: boolean; hovered: boolean; blocked: boolean }) => void;
  dispose: () => void;
}

export function getObjectVisualSignature(obj: RoomObject, isDark: boolean): string {
  return [
    obj.presetId,
    obj.label,
    obj.category,
    obj.footprint,
    obj.width.toFixed(3),
    obj.depth.toFixed(3),
    obj.height.toFixed(3),
    obj.rotation.toFixed(1),
    obj.elevation.toFixed(3),
    obj.volumeMode,
    obj.volumeM3.toFixed(3),
    isDark ? 'd' : 'l',
  ].join('|');
}

function isDeskLike(obj: RoomObject): boolean {
  if (obj.footprint === 'l-shape') return true;
  return (
    obj.presetId.startsWith('escritorio-') ||
    obj.presetId.startsWith('mesa-') ||
    obj.presetId === 'meson-lineal' ||
    obj.presetId === 'meson-isla'
  );
}

function isShelfLike(obj: RoomObject): boolean {
  return (
    obj.presetId.startsWith('estanteria-') ||
    obj.presetId === 'librero' ||
    obj.presetId === 'archivador' ||
    obj.presetId === 'armario-evidencia' ||
    obj.presetId === 'taquilla' ||
    obj.presetId === 'carro-archivo'
  );
}

/** Gabinetes eléctricos autosoportados: frente con puertas, manillas y pilotos. */
const CABINET_PRESETS = new Set([
  'celda-media-tension',
  'ccm-3-columnas',
  'variador-frecuencia',
  'tablero-distribucion',
  'tablero-plc',
  'transformador-seco',
  'rectificador-industrial',
  'ups-industrial',
  'panel-incendio',
]);

/** Cilindros macizos (no mesas redondas). */
const SOLID_CYLINDER_PRESETS = new Set(['cilindro-agente', 'extintor-co2', 'bidon-industrial']);

/**
 * Construye la representación 3D procedural de un objeto del recinto.
 * El grupo se posiciona en el origen local (base en y = 0); la escena lo ubica
 * en (x, finishedFloorY + elevation, z) y aplica la rotación.
 */
export function buildObjectVisual(obj: RoomObject, isDark: boolean): ObjectVisual {
  const group = new THREE.Group();
  group.name = `room-object-${obj.id}`;
  group.userData.objectId = obj.id;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const labels: CSS2DObject[] = [];

  const preset = getObjectPreset(obj.presetId);
  const categoryMeta = OBJECT_CATEGORY_META[obj.category];
  const color = preset?.color ?? categoryMeta?.color ?? '#94a3b8';
  const isComputo = obj.category === 'computo';
  const isUtility = obj.category === 'laboratorio' || obj.category === 'bodega' || obj.category === 'mineria' || isComputo;
  const ghosted = obj.volumeMode === 'none';

  const baseMat = new THREE.MeshStandardMaterial({
    color,
    roughness: isComputo ? 0.48 : 0.68,
    metalness: isComputo ? 0.35 : isUtility ? 0.22 : 0.06,
    transparent: ghosted,
    opacity: ghosted ? 0.45 : 1,
  });
  mats.push(baseMat);

  const accentColor = new THREE.Color(color).multiplyScalar(isDark ? 0.7 : 0.82);
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.62,
    metalness: isUtility ? 0.25 : 0.05,
    transparent: ghosted,
    opacity: ghosted ? 0.4 : 1,
  });
  mats.push(accentMat);

  const edgeMat = new THREE.LineBasicMaterial({
    color: isDark ? '#e2e8f0' : '#334155',
    transparent: true,
    opacity: ghosted ? 0.28 : 0.42,
  });
  mats.push(edgeMat);

  const footprintMat = new THREE.LineBasicMaterial({
    color: categoryMeta?.color ?? '#0ea5e9',
    transparent: true,
    opacity: ghosted ? 0.35 : 0.7,
  });
  mats.push(footprintMat);

  const w = Math.max(0.02, obj.width);
  const d = Math.max(0.02, obj.depth);
  const h = Math.max(0.02, obj.height);

  const addBox = (
    bw: number,
    bh: number,
    bd: number,
    px: number,
    py: number,
    pz: number,
    mat: THREE.Material = baseMat,
    showEdges = true
  ) => {
    const geo = new THREE.BoxGeometry(bw, bh, bd);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(px, py, pz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.objectId = obj.id;
    group.add(mesh);
    if (showEdges) {
      const edgeGeo = new THREE.EdgesGeometry(geo);
      geos.push(edgeGeo);
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.position.set(px, py, pz);
      edges.userData.ignoreRaycast = true;
      group.add(edges);
    }
    return mesh;
  };

  // Huella en el piso (contorno de categoría)
  for (const rect of getObjectFootprintRects(obj)) {
    const hw = rect.width / 2;
    const hd = rect.depth / 2;
    const pts = [
      new THREE.Vector3(rect.cx - hw, 0.008, rect.cz - hd),
      new THREE.Vector3(rect.cx + hw, 0.008, rect.cz - hd),
      new THREE.Vector3(rect.cx + hw, 0.008, rect.cz + hd),
      new THREE.Vector3(rect.cx - hw, 0.008, rect.cz + hd),
    ];
    const loopGeo = new THREE.BufferGeometry().setFromPoints(pts);
    geos.push(loopGeo);
    const loop = new THREE.LineLoop(loopGeo, footprintMat);
    loop.userData.ignoreRaycast = true;
    group.add(loop);
  }

  if (obj.footprint === 'cylinder' && SOLID_CYLINDER_PRESETS.has(obj.presetId)) {
    const radius = Math.max(0.02, Math.min(w, d) / 2);
    const hasValve = obj.presetId !== 'bidon-industrial';
    const bodyH = hasValve ? h * 0.88 : h;
    const bodyGeo = new THREE.CylinderGeometry(radius, radius, bodyH, 24);
    geos.push(bodyGeo);
    const body = new THREE.Mesh(bodyGeo, baseMat);
    body.position.y = bodyH / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.objectId = obj.id;
    group.add(body);
    if (hasValve) {
      const valveGeo = new THREE.CylinderGeometry(radius * 0.25, radius * 0.45, h - bodyH, 16);
      geos.push(valveGeo);
      const valve = new THREE.Mesh(valveGeo, accentMat);
      valve.position.y = bodyH + (h - bodyH) / 2;
      valve.userData.objectId = obj.id;
      group.add(valve);
    }
  } else if (obj.footprint === 'cylinder') {
    // Mesa redonda: tablero, pedestal y base.
    const radius = Math.max(0.04, Math.min(w, d) / 2);
    const topT = Math.min(0.06, h * 0.2);
    const topGeo = new THREE.CylinderGeometry(radius, radius, topT, 28);
    geos.push(topGeo);
    const top = new THREE.Mesh(topGeo, baseMat);
    top.position.y = h - topT / 2;
    top.castShadow = true;
    top.receiveShadow = true;
    top.userData.objectId = obj.id;
    group.add(top);

    const edgeGeo = new THREE.EdgesGeometry(topGeo);
    geos.push(edgeGeo);
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    edges.position.y = h - topT / 2;
    edges.userData.ignoreRaycast = true;
    group.add(edges);

    const stemH = Math.max(0.02, h - topT);
    const stemGeo = new THREE.CylinderGeometry(0.045, 0.06, stemH, 16);
    geos.push(stemGeo);
    const stem = new THREE.Mesh(stemGeo, accentMat);
    stem.position.y = stemH / 2;
    stem.castShadow = true;
    stem.userData.objectId = obj.id;
    group.add(stem);

    const baseGeo = new THREE.CylinderGeometry(radius * 0.42, radius * 0.46, 0.035, 20);
    geos.push(baseGeo);
    const base = new THREE.Mesh(baseGeo, accentMat);
    base.position.y = 0.0175;
    base.receiveShadow = true;
    base.userData.objectId = obj.id;
    group.add(base);
  } else if (obj.footprint === 'l-shape') {
    // Escritorio en L: dos tableros + soportes verticales.
    const topT = Math.min(0.06, h * 0.2);
    const rects = getObjectFootprintRects(obj);
    for (const rect of rects) {
      addBox(rect.width, topT, rect.depth, rect.cx, h - topT / 2, rect.cz, baseMat);
    }
    const supportH = Math.max(0.02, h - topT);
    const legT = Math.min(0.07, Math.max(0.04, Math.min(w, d) * 0.08));
    const positions: Array<[number, number]> = [
      [-w / 2 + legT, -d / 2 + legT],
      [w / 2 - legT, -d / 2 + legT],
      [w / 2 - legT, d / 2 - legT],
      [-w / 2 + legT, d / 2 - legT],
    ];
    for (const [lx, lz] of positions) {
      addBox(legT, supportH, legT, lx, supportH / 2, lz, accentMat);
    }
  } else if (isDeskLike(obj)) {
    // Escritorio/mesa rectangular: tablero con patas o paneles laterales.
    const topT = Math.min(0.06, h * 0.2);
    addBox(w, topT, d, 0, h - topT / 2, 0, baseMat);
    const supportH = Math.max(0.02, h - topT);
    const legT = Math.min(0.075, Math.max(0.04, Math.min(w, d) * 0.12));
    const isMeson = obj.presetId.startsWith('meson-');
    if (isMeson) {
      // Mesón de laboratorio: cuerpo inferior tipo gabinete.
      const bodyD = Math.max(0.08, d - 0.08);
      addBox(w - 0.12, supportH, bodyD, 0, supportH / 2, 0, accentMat);
      const drawerT = Math.min(0.025, supportH * 0.15);
      addBox(w * 0.42, drawerT, 0.015, 0, supportH * 0.72, bodyD / 2 + 0.008, baseMat, false);
      addBox(w * 0.42, drawerT, 0.015, 0, supportH * 0.38, bodyD / 2 + 0.008, baseMat, false);
    } else {
      const px = w / 2 - legT;
      const pz = d / 2 - legT;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(legT, supportH, legT, sx * px, supportH / 2, sz * pz, accentMat);
        }
      }
      if (obj.presetId === 'escritorio-individual' || obj.presetId === 'escritorio-dual') {
        // Panel pasacables / respaldo frontal sutil.
        const panelD = 0.025;
        addBox(w * 0.82, supportH * 0.35, panelD, 0, supportH * 0.62, -d / 2 + panelD, accentMat, false);
      }
    }
  } else if (obj.presetId === 'consola-operacion') {
    // Consola: cuerpo bajo y línea de monitores al fondo, con pantallas hacia el operador (+Z).
    const deskH = h * 0.68;
    addBox(w, 0.05, d, 0, deskH - 0.025, 0, baseMat);
    addBox(w * 0.94, deskH - 0.05, d * 0.55, 0, (deskH - 0.05) / 2, -d * 0.18, accentMat);
    const screenMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#0ea5e9',
      emissiveIntensity: 0.22,
      roughness: 0.3,
    });
    mats.push(screenMat);
    for (const i of [-1, 0, 1]) {
      addBox(w * 0.29, h - deskH, 0.04, i * w * 0.32, deskH + (h - deskH) / 2, -d * 0.25, screenMat);
    }
  } else {
    // Volumen principal para el resto de objetos.
    addBox(w, h, d, 0, h / 2, 0, baseMat);

    if (CABINET_PRESETS.has(obj.presetId)) {
      const frontZ = d / 2 + 0.006;
      const doors = Math.max(1, Math.round(w / 0.6));
      const doorW = w / doors;
      const pilotMat = new THREE.MeshStandardMaterial({
        color: '#22c55e',
        emissive: '#22c55e',
        emissiveIntensity: 0.5,
      });
      mats.push(pilotMat);
      for (let i = 0; i < doors; i++) {
        const cx = -w / 2 + doorW * (i + 0.5);
        if (i > 0) addBox(0.012, h * 0.94, 0.012, cx - doorW / 2, h / 2, frontZ, accentMat, false);
        addBox(0.02, h * 0.1, 0.025, cx + doorW * 0.34, h * 0.5, frontZ, accentMat, false);
        addBox(0.03, 0.03, 0.014, cx, h * 0.84, frontZ, pilotMat, false);
      }
    } else if (obj.presetId === 'videowall') {
      const screenMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: '#0284c7',
        emissiveIntensity: 0.28,
        roughness: 0.3,
      });
      mats.push(screenMat);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 2; r++) {
          addBox(w * 0.24, h * 0.47, 0.012, w * (c - 1.5) * 0.248, h * (0.255 + r * 0.49), d / 2 + 0.007, screenMat, false);
        }
      }
    } else if (obj.presetId === 'banco-baterias') {
      for (const level of [0.2, 0.52, 0.84]) {
        addBox(w * 0.94, h * 0.2, 0.014, 0, h * level, d / 2 + 0.007, accentMat);
      }
    } else if (isShelfLike(obj)) {
      // Líneas de entrepaños y frente diferenciado.
      const shelfCount = Math.max(2, Math.min(6, Math.floor(h / 0.38)));
      const frontZ = d / 2 + 0.006;
      const shelfH = 0.018;
      for (let i = 1; i < shelfCount; i++) {
        const y = (h * i) / shelfCount;
        addBox(w * 0.9, shelfH, 0.014, 0, y, frontZ, accentMat, false);
      }
      if (
        obj.presetId === 'archivador' ||
        obj.presetId === 'armario-evidencia' ||
        obj.presetId === 'taquilla'
      ) {
        const handleH = Math.min(0.12, h * 0.14);
        const handleY = h * 0.55;
        addBox(0.018, handleH, 0.025, w * 0.28, handleY, frontZ + 0.01, accentMat, false);
        if (obj.presetId === 'armario-evidencia') {
          addBox(0.018, handleH, 0.025, -w * 0.28, handleY, frontZ + 0.01, accentMat, false);
          addBox(0.012, h * 0.92, 0.018, 0, h / 2, frontZ + 0.004, accentMat, false);
        }
      }
    } else if (
      obj.presetId === 'refrigerador-pequeno' ||
      obj.presetId === 'refrigerador-muestras'
    ) {
      const frontZ = d / 2 + 0.01;
      addBox(0.02, h * 0.18, 0.03, w * 0.34, h * 0.58, frontZ, accentMat, false);
      addBox(w * 0.92, 0.012, 0.018, 0, h * 0.36, frontZ - 0.002, accentMat, false);
    } else if (obj.presetId === 'dispensador-agua') {
      // Botellón superior translúcido simplificado, dentro de la caja envolvente.
      const bottleH = Math.min(0.26, h * 0.28);
      const bottleGeo = new THREE.CylinderGeometry(w * 0.3, w * 0.26, bottleH, 16);
      geos.push(bottleGeo);
      const bottleMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        roughness: 0.25,
        metalness: 0.05,
        transparent: true,
        opacity: 0.58,
      });
      mats.push(bottleMat);
      const bottle = new THREE.Mesh(bottleGeo, bottleMat);
      bottle.position.y = h - bottleH / 2;
      bottle.userData.objectId = obj.id;
      group.add(bottle);
    } else if (obj.presetId === 'monitor' || obj.presetId === 'all-in-one') {
      const screenMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        roughness: 0.3,
        metalness: 0.2,
      });
      mats.push(screenMat);
      const screenH = h * 0.72;
      addBox(w * 0.94, screenH, 0.012, 0, h * 0.62, d / 2 + 0.007, screenMat, false);
    } else if (obj.presetId === 'impresora-multifuncional') {
      const paperMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.85 });
      mats.push(paperMat);
      addBox(w * 0.72, 0.01, d * 0.5, 0, h + 0.006, -d * 0.08, paperMat, false);
      addBox(w * 0.9, 0.02, 0.02, 0, h * 0.55, d / 2 + 0.01, accentMat, false);
    } else if (obj.presetId === 'silla-oficina' || obj.presetId === 'silla-laboratorio') {
      // Respaldo visual sobre el asiento (dentro de la caja).
      addBox(w * 0.88, h * 0.42, 0.05, 0, h * 0.78, -d / 2 + 0.06, accentMat, false);
    } else if (obj.presetId === 'microondas' || obj.presetId === 'cafetera') {
      addBox(w * 0.62, h * 0.52, 0.012, -w * 0.1, h * 0.5, d / 2 + 0.006, accentMat, false);
    }
  }

  // Marco de selección/colisión (aristas de la caja envolvente, sin añadir geometría al raycast).
  const highlightSrcGeo = new THREE.BoxGeometry(w + 0.035, h + 0.035, d + 0.035);
  const highlightGeo = new THREE.EdgesGeometry(highlightSrcGeo);
  highlightSrcGeo.dispose();
  geos.push(highlightGeo);
  const highlightMat = new THREE.LineBasicMaterial({
    color: '#0284c7',
    transparent: true,
    opacity: 0.95,
    depthTest: false,
  });
  mats.push(highlightMat);
  const highlightBox = new THREE.LineSegments(highlightGeo, highlightMat);
  highlightBox.position.y = h / 2;
  highlightBox.renderOrder = 30;
  highlightBox.visible = false;
  highlightBox.userData.ignoreRaycast = true;
  group.add(highlightBox);

  // Etiqueta CSS2D con punto de color de categoría.
  const labelEl = document.createElement('div');
  labelEl.className = 'rv-object-label';
  const dot = document.createElement('span');
  dot.className = 'rv-object-label-dot';
  dot.style.backgroundColor = categoryMeta?.color ?? color;
  const text = document.createElement('span');
  text.textContent = obj.label;
  labelEl.append(dot, text);
  labelEl.title = `${obj.label} · ${categoryMeta?.short ?? obj.category} · ${computeObjectDisplacedVolume(obj).toFixed(3)} m³`;
  const label = new CSS2DObject(labelEl);
  label.position.set(0, h + 0.14, 0);
  labels.push(label);
  group.add(label);

  const baseFootprintColor = categoryMeta?.color ?? '#0ea5e9';
  const setHighlight: ObjectVisual['setHighlight'] = ({ selected, hovered, blocked }) => {
    highlightBox.visible = selected || hovered || blocked;
    labelEl.classList.toggle('is-selected', selected && !blocked);
    labelEl.classList.toggle('is-blocked', blocked);
    if (blocked) {
      highlightMat.color.set('#ef4444');
      footprintMat.color.set('#ef4444');
      footprintMat.opacity = 1;
    } else if (selected) {
      highlightMat.color.set('#0284c7');
      footprintMat.color.set('#0284c7');
      footprintMat.opacity = 1;
    } else if (hovered) {
      highlightMat.color.set('#38bdf8');
      footprintMat.color.set('#38bdf8');
      footprintMat.opacity = 0.95;
    } else {
      footprintMat.color.set(baseFootprintColor);
      footprintMat.opacity = ghosted ? 0.35 : 0.7;
    }
  };
  setHighlight({ selected: false, hovered: false, blocked: false });

  return {
    id: obj.id,
    group,
    signature: getObjectVisualSignature(obj, isDark),
    setHighlight,
    dispose: () => {
      for (const l of labels) {
        l.removeFromParent();
        l.element.remove();
      }
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
