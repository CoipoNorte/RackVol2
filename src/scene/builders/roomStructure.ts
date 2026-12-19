import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { RoomConfig, RoomFeaturesConfig } from '../../types/rackvol';
import { RoomFeatureSummary } from '../../utils/roomFeatures';
import { fmtNum } from '../../utils/calculations';

export interface RoomStructureMeshes {
  /** Grupo raíz con toda la estructura (piso falso, cielo falso y cotas) */
  group: THREE.Group;
  /** Plenum del piso falso (baldosas elevadas) */
  raisedFloorPlenum: THREE.Group | null;
  /** Plenum del cielo falso (losa/retícula suspendida) */
  falseCeilingPlenum: THREE.Group | null;
  /** Retícula y plano del cielo falso suspendido */
  ceilingGrid: THREE.Group | null;
  /** Marcadores de cotas Y */
  elevationMarkers: THREE.Group | null;
  dispose: () => void;
}

function makeStructureLabel(html: string, position: THREE.Vector3): CSS2DObject {
  const el = document.createElement('div');
  el.className = 'rv-dim-pill rv-structure-label';
  el.innerHTML = html;
  const obj = new CSS2DObject(el);
  obj.position.copy(position);
  return obj;
}

/**
 * Construye la geometría 3D de los elementos estructurales del recinto:
 * - Piso falso (raised floor) con plenum visible, deck de baldosas y retícula
 * - Cielo falso (false ceiling) con plenum superior, losa/retícula suspendida y difusores
 * - Marcadores de cota (finishedFloorY, ceilingBottomY)
 *
 * Las capas se construyen siempre que la opción esté habilitada en el recinto y su
 * visibilidad se controla luego con `updateRoomStructureVisibility`.
 */
export function buildRoomStructure(
  room: RoomConfig,
  features: RoomFeaturesConfig,
  summary: RoomFeatureSummary,
  preferences: { theme: 'light' | 'dark' }
): RoomStructureMeshes {
  const isDark = preferences.theme === 'dark';
  const W = room.width;
  const L = room.length;
  const H = room.height;
  const floorY = summary.finishedFloorY;
  const ceilingY = summary.ceilingBottomY;

  const group = new THREE.Group();
  group.name = 'room-structure';

  const disposables: Array<{ dispose: () => void }> = [];
  const labels: CSS2DObject[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // ------------------------------------------------------------------
  // 1. PISO FALSO (Raised Floor) — plenum bajo el piso terminado
  // ------------------------------------------------------------------
  let raisedFloorPlenum: THREE.Group | null = null;
  if (features.raisedFloor.enabled) {
    raisedFloorPlenum = new THREE.Group();
    raisedFloorPlenum.name = 'raised-floor-plenum';
    const plenumH = Math.max(0.02, floorY);

    // Volumen del plenum (caja semitransparente)
    const plenumGeo = track(new THREE.BoxGeometry(W, plenumH, L));
    const plenumMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#334155' : '#94a3b8',
        metalness: 0.15,
        roughness: 0.85,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const plenumMesh = new THREE.Mesh(plenumGeo, plenumMat);
    plenumMesh.position.set(W / 2, plenumH / 2, L / 2);
    plenumMesh.renderOrder = 1;
    raisedFloorPlenum.add(plenumMesh);

    // Deck del piso terminado (baldosas técnicas a Y = finishedFloorY)
    const deckGeo = track(new THREE.PlaneGeometry(W, L));
    deckGeo.rotateX(-Math.PI / 2);
    const deckMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#1e293b' : '#cbd5e1',
        metalness: 0.25,
        roughness: 0.72,
        side: THREE.DoubleSide,
      })
    );
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(W / 2, floorY + 0.002, L / 2);
    deck.receiveShadow = true;
    deck.renderOrder = 1;
    raisedFloorPlenum.add(deck);

    // Retícula de baldosas 0.60 × 0.60 m sobre el piso terminado
    const tileSize = 0.6;
    const gridPts: THREE.Vector3[] = [];
    for (let x = 0; x <= W + 1e-4; x += tileSize) {
      gridPts.push(new THREE.Vector3(x, floorY + 0.008, 0));
      gridPts.push(new THREE.Vector3(x, floorY + 0.008, L));
    }
    for (let z = 0; z <= L + 1e-4; z += tileSize) {
      gridPts.push(new THREE.Vector3(0, floorY + 0.008, z));
      gridPts.push(new THREE.Vector3(W, floorY + 0.008, z));
    }
    const tileGridGeo = track(new THREE.BufferGeometry().setFromPoints(gridPts));
    const tileGridMat = track(
      new THREE.LineBasicMaterial({
        color: isDark ? '#475569' : '#94a3b8',
        transparent: true,
        opacity: 0.42,
      })
    );
    const tileGrid = new THREE.LineSegments(tileGridGeo, tileGridMat);
    tileGrid.renderOrder = 2;
    raisedFloorPlenum.add(tileGrid);

    // Rejillas de ventilación perimetrales del plenum (cada ~1.2 m)
    const grillMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#475569' : '#64748b',
        metalness: 0.6,
        roughness: 0.4,
      })
    );
    const grillGeo = track(new THREE.BoxGeometry(0.35, 0.02, 0.12));
    const spacing = 1.2;
    for (let x = spacing / 2; x < W; x += spacing) {
      const gn = new THREE.Mesh(grillGeo, grillMat);
      gn.position.set(x, Math.min(0.02, plenumH * 0.5), 0.06);
      raisedFloorPlenum.add(gn);
      const gs = new THREE.Mesh(grillGeo, grillMat);
      gs.position.set(x, Math.min(0.02, plenumH * 0.5), L - 0.06);
      raisedFloorPlenum.add(gs);
    }
    for (let z = spacing / 2; z < L; z += spacing) {
      const gw = new THREE.Mesh(grillGeo, grillMat);
      gw.rotation.y = Math.PI / 2;
      gw.position.set(0.06, Math.min(0.02, plenumH * 0.5), z);
      raisedFloorPlenum.add(gw);
      const ge = new THREE.Mesh(grillGeo, grillMat);
      ge.rotation.y = Math.PI / 2;
      ge.position.set(W - 0.06, Math.min(0.02, plenumH * 0.5), z);
      raisedFloorPlenum.add(ge);
    }

    // Línea de cota discontinua en Y = finishedFloorY
    const lineMat = track(
      new THREE.LineDashedMaterial({
        color: isDark ? '#34d399' : '#059669',
        dashSize: 0.25,
        gapSize: 0.12,
        transparent: true,
        opacity: 0.85,
      })
    );
    const outlinePts = [
      new THREE.Vector3(0, floorY + 0.01, 0),
      new THREE.Vector3(W, floorY + 0.01, 0),
      new THREE.Vector3(W, floorY + 0.01, L),
      new THREE.Vector3(0, floorY + 0.01, L),
      new THREE.Vector3(0, floorY + 0.01, 0),
    ];
    const lineGeo = track(new THREE.BufferGeometry().setFromPoints(outlinePts));
    const line = new THREE.Line(lineGeo, lineMat);
    line.computeLineDistances();
    line.renderOrder = 3;
    raisedFloorPlenum.add(line);

    // Cota H. piso falso
    const floorLabel = makeStructureLabel(
      `<span class="rv-dim-key">H. piso falso</span><span>+${fmtNum(floorY)} m</span>`,
      new THREE.Vector3(W, floorY + 0.02, L)
    );
    labels.push(floorLabel);
    raisedFloorPlenum.add(floorLabel);

    group.add(raisedFloorPlenum);
  }

  // ------------------------------------------------------------------
  // 2. CIELO FALSO (False Ceiling) — plenum sobre la losa suspendida
  // ------------------------------------------------------------------
  let falseCeilingPlenum: THREE.Group | null = null;
  let ceilingGrid: THREE.Group | null = null;

  if (features.falseCeiling.enabled) {
    // Grupo para el plenum superior
    falseCeilingPlenum = new THREE.Group();
    falseCeilingPlenum.name = 'false-ceiling-plenum';
    const plenumH = Math.max(0.02, H - ceilingY);

    // Volumen del plenum superior
    const plenumGeo = track(new THREE.BoxGeometry(W, plenumH, L));
    const plenumMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#1e293b' : '#cbd5e1',
        metalness: 0.1,
        roughness: 0.9,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const plenumMesh = new THREE.Mesh(plenumGeo, plenumMat);
    plenumMesh.position.set(W / 2, ceilingY + plenumH / 2, L / 2);
    plenumMesh.renderOrder = 1;
    falseCeilingPlenum.add(plenumMesh);

    // Conductos genéricos en el plenum (representación esquemática)
    const ductMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#475569' : '#94a3b8',
        metalness: 0.5,
        roughness: 0.5,
      })
    );
    if (plenumH > 0.2) {
      const ductGeo = track(new THREE.CylinderGeometry(0.08, 0.08, L - 0.6, 8));
      const duct = new THREE.Mesh(ductGeo, ductMat);
      duct.rotation.x = Math.PI / 2;
      duct.position.set(W * 0.3, ceilingY + Math.min(0.15, plenumH * 0.5), L / 2);
      falseCeilingPlenum.add(duct);

      const ductGeo2 = track(new THREE.CylinderGeometry(0.06, 0.06, W - 0.6, 8));
      const duct2 = new THREE.Mesh(ductGeo2, ductMat);
      duct2.rotation.z = Math.PI / 2;
      duct2.position.set(W / 2, ceilingY + Math.min(0.25, plenumH * 0.7), L * 0.7);
      falseCeilingPlenum.add(duct2);
    }

    group.add(falseCeilingPlenum);

    // Grupo para la losa/retícula suspendida visible (cara inferior del cielo falso)
    ceilingGrid = new THREE.Group();
    ceilingGrid.name = 'ceiling-grid';

    const panelGeo = track(new THREE.PlaneGeometry(W, L));
    panelGeo.rotateX(-Math.PI / 2);
    const panelMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#0f172a' : '#f1f5f9',
        metalness: 0.05,
        roughness: 0.92,
        transparent: true,
        opacity: isDark ? 0.24 : 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.set(W / 2, ceilingY - 0.002, L / 2);
    panel.renderOrder = 2;
    ceilingGrid.add(panel);

    const tileSize = 0.6; // módulo 600×600 mm
    const gridMat = track(
      new THREE.LineBasicMaterial({
        color: isDark ? '#64748b' : '#94a3b8',
        transparent: true,
        opacity: 0.6,
      })
    );

    // Perfil T de aluminio (geometría simple: líneas)
    const lines: THREE.Vector3[] = [];
    for (let x = 0; x <= W + 1e-4; x += tileSize) {
      lines.push(new THREE.Vector3(x, ceilingY - 0.006, 0));
      lines.push(new THREE.Vector3(x, ceilingY - 0.006, L));
    }
    for (let z = 0; z <= L + 1e-4; z += tileSize) {
      lines.push(new THREE.Vector3(0, ceilingY - 0.006, z));
      lines.push(new THREE.Vector3(W, ceilingY - 0.006, z));
    }
    const gridGeo = track(new THREE.BufferGeometry().setFromPoints(lines));
    const gridLines = new THREE.LineSegments(gridGeo, gridMat);
    gridLines.renderOrder = 3;
    ceilingGrid.add(gridLines);

    // Difusores / luminarias (cada 3 baldosas)
    const diffuserMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#e2e8f0' : '#f8fafc',
        metalness: 0.05,
        roughness: 0.95,
        emissive: isDark ? '#1e293b' : '#f1f5f9',
        emissiveIntensity: 0.3,
      })
    );
    const diffuserGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16));
    for (let gx = tileSize * 1.5; gx < W; gx += tileSize * 3) {
      for (let gz = tileSize * 1.5; gz < L; gz += tileSize * 3) {
        const diff = new THREE.Mesh(diffuserGeo, diffuserMat);
        diff.position.set(gx, ceilingY - 0.035, gz);
        ceilingGrid.add(diff);
      }
    }

    // Línea de cota en Y = ceilingBottomY
    const cLineMat = track(
      new THREE.LineDashedMaterial({
        color: isDark ? '#fbbf24' : '#d97706',
        dashSize: 0.25,
        gapSize: 0.12,
        transparent: true,
        opacity: 0.8,
      })
    );
    const cCorners = [
      new THREE.Vector3(0, ceilingY - 0.008, 0),
      new THREE.Vector3(W, ceilingY - 0.008, 0),
      new THREE.Vector3(W, ceilingY - 0.008, L),
      new THREE.Vector3(0, ceilingY - 0.008, L),
      new THREE.Vector3(0, ceilingY - 0.008, 0),
    ];
    const cLineGeo = track(new THREE.BufferGeometry().setFromPoints(cCorners));
    const cLine = new THREE.Line(cLineGeo, cLineMat);
    cLine.computeLineDistances();
    cLine.renderOrder = 4;
    ceilingGrid.add(cLine);

    // Cota H. cielo falso (relativa al piso terminado)
    const ceilingLabel = makeStructureLabel(
      `<span class="rv-dim-key">H. cielo falso</span><span>+${fmtNum(summary.usableHeight)} m</span>`,
      new THREE.Vector3(0, ceilingY - 0.02, 0)
    );
    labels.push(ceilingLabel);
    ceilingGrid.add(ceilingLabel);

    group.add(ceilingGrid);
  }

  // ------------------------------------------------------------------
  // 3. MARCADORES DE COTA (elevation markers) — líneas verticales en esquinas
  // ------------------------------------------------------------------
  const elevationMarkers = new THREE.Group();
  elevationMarkers.name = 'elevation-markers';
  const corners = [
    [0, 0],
    [W, 0],
    [W, L],
    [0, L],
  ];
  const markerMat = track(
    new THREE.LineDashedMaterial({
      color: isDark ? '#22d3ee' : '#06b6d4',
      dashSize: 0.12,
      gapSize: 0.08,
      transparent: true,
      opacity: 0.5,
    })
  );
  for (const [cx, cz] of corners) {
    const pts = [
      new THREE.Vector3(cx, 0, cz),
      new THREE.Vector3(cx, H, cz),
    ];
    const geo = track(new THREE.BufferGeometry().setFromPoints(pts));
    const line = new THREE.Line(geo, markerMat);
    line.computeLineDistances();
    line.renderOrder = 5;
    elevationMarkers.add(line);
  }
  elevationMarkers.visible =
    features.raisedFloor.enabled || features.falseCeiling.enabled;
  group.add(elevationMarkers);

  return {
    group,
    raisedFloorPlenum,
    falseCeilingPlenum,
    ceilingGrid,
    elevationMarkers,
    dispose: () => {
      for (const l of labels) {
        l.removeFromParent();
        l.element.remove();
      }
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Actualiza visibilidad de capas según preferencias (sin reconstruir geometría).
 */
export function updateRoomStructureVisibility(
  meshes: RoomStructureMeshes,
  prefs: { showRaisedFloor: boolean; showFalseCeiling: boolean }
): void {
  if (meshes.raisedFloorPlenum) {
    meshes.raisedFloorPlenum.visible = prefs.showRaisedFloor;
  }
  if (meshes.falseCeilingPlenum) {
    meshes.falseCeilingPlenum.visible = prefs.showFalseCeiling;
  }
  if (meshes.ceilingGrid) {
    meshes.ceilingGrid.visible = prefs.showFalseCeiling;
  }
  if (meshes.elevationMarkers) {
    const hasVisibleRaised = Boolean(meshes.raisedFloorPlenum) && prefs.showRaisedFloor;
    const hasVisibleCeiling =
      (Boolean(meshes.falseCeilingPlenum) || Boolean(meshes.ceilingGrid)) &&
      prefs.showFalseCeiling;
    meshes.elevationMarkers.visible = hasVisibleRaised || hasVisibleCeiling;
  }
}
