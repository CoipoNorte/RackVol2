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
  /** Ventanas documentadas (marco + vidrio translúcido) */
  windowsGroup: THREE.Group | null;
  /** Marcadores 3D de fugas inventariadas */
  leaksGroup: THREE.Group | null;
  /** Equipos de climatización (HVAC) documentados */
  hvacGroup: THREE.Group | null;
  /** Válvulas de alivio de presión (PRV) documentadas */
  prvGroup: THREE.Group | null;
  dispose: () => void;
}

function makeSafeLabel(html: string, position: THREE.Vector3): CSS2DObject {
  const el = document.createElement('div');
  el.className = 'rv-dim-pill rv-structure-label';
  el.textContent = html;
  const obj = new CSS2DObject(el);
  obj.position.copy(position);
  return obj;
}

function clampValue(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wallLenFor(wall: 'north' | 'south' | 'east' | 'west', room: RoomConfig): number {
  return wall === 'north' || wall === 'south' ? room.width : room.length;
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

  // ------------------------------------------------------------------
  // 4. VENTANAS — marco + vidrio translúcido sobre la pared (sin CSG)
  // ------------------------------------------------------------------
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'room-windows';
  group.add(windowsGroup);

  if (features.windows.length > 0) {
    const frameMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#cbd5e1' : '#475569',
        metalness: 0.55,
        roughness: 0.35,
      })
    );
    const glassMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#7dd3fc' : '#38bdf8',
        metalness: 0.1,
        roughness: 0.12,
        transparent: true,
        opacity: isDark ? 0.34 : 0.28,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const barT = 0.05;
    const frameDepth = 0.07;

    for (const win of features.windows) {
      const wallLen = wallLenFor(win.wall, room);
      const w = Math.max(0.05, Math.min(win.width, wallLen - 0.05));
      const h = Math.max(0.05, Math.min(win.height, Math.max(0.05, summary.usableHeight)));
      const offMax = Math.max(0, wallLen / 2 - w / 2 - 0.05);
      const offset = clampValue(win.offset, -offMax, offMax);
      const u = wallLen / 2 + offset;
      const yCenter = floorY + win.sillHeight + h / 2;
      const winGroup = new THREE.Group();
      winGroup.name = `window-${win.id}`;

      const addFrameBar = (bw: number, bh: number, x: number, y: number) => {
        const bar = new THREE.Mesh(
          track(new THREE.BoxGeometry(bw, bh, frameDepth)),
          frameMat
        );
        bar.position.set(x, y, 0);
        winGroup.add(bar);
      };
      addFrameBar(barT, h, -w / 2 + barT / 2, 0);
      addFrameBar(barT, h, w / 2 - barT / 2, 0);
      addFrameBar(Math.max(0.05, w - barT * 2), barT, 0, h / 2 - barT / 2);
      addFrameBar(Math.max(0.05, w - barT * 2), barT, 0, -h / 2 + barT / 2);
      // Parteluz central discreto
      addFrameBar(0.03, Math.max(0.05, h - barT * 2), 0, 0);

      const glass = new THREE.Mesh(
        track(new THREE.BoxGeometry(Math.max(0.05, w - barT * 2), Math.max(0.05, h - barT * 2), 0.018)),
        glassMat
      );
      glass.renderOrder = 4;
      winGroup.add(glass);

      const sill = new THREE.Mesh(
        track(new THREE.BoxGeometry(w + 0.08, 0.035, 0.11)),
        frameMat
      );
      sill.position.set(0, -h / 2 - 0.018, 0.02);
      winGroup.add(sill);

      const inset = 0.045;
      if (win.wall === 'north') {
        winGroup.position.set(u, yCenter, inset);
      } else if (win.wall === 'south') {
        winGroup.position.set(u, yCenter, L - inset);
      } else if (win.wall === 'west') {
        winGroup.rotation.y = Math.PI / 2;
        winGroup.position.set(inset, yCenter, u);
      } else {
        winGroup.rotation.y = Math.PI / 2;
        winGroup.position.set(W - inset, yCenter, u);
      }
      windowsGroup.add(winGroup);

      const winLabel = makeSafeLabel(
        `${win.label} · ${fmtNum(w)}×${fmtNum(h)} m`,
        new THREE.Vector3(u, yCenter + h / 2 + 0.14, win.wall === 'north' ? inset : win.wall === 'south' ? L - inset : win.wall === 'west' ? inset : W - inset)
      );
      labels.push(winLabel);
      windowsGroup.add(winLabel);
    }
  }

  // ------------------------------------------------------------------
  // 5. FUGAS — marcadores discretos por área y zona (inferior/superior)
  // ------------------------------------------------------------------
  const leaksGroup = new THREE.Group();
  leaksGroup.name = 'room-leaks';
  group.add(leaksGroup);

  if (features.leaks.length > 0) {
    const sphereGeo = track(new THREE.SphereGeometry(1, 14, 10));
    const lowerMat = track(
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#b45309',
        emissiveIntensity: isDark ? 0.6 : 0.25,
        roughness: 0.4,
        metalness: 0.1,
      })
    );
    const upperMat = track(
      new THREE.MeshStandardMaterial({
        color: '#a855f7',
        emissive: '#7e22ce',
        emissiveIntensity: isDark ? 0.6 : 0.25,
        roughness: 0.4,
        metalness: 0.1,
      })
    );

    for (const leak of features.leaks) {
      const radius = clampValue(0.045 + Math.sqrt(Math.max(0, leak.areaCm2)) * 0.0035, 0.045, 0.14);
      let px = W / 2;
      let py = floorY + clampValue(leak.height, 0.08, Math.max(0.08, H - 0.08));
      let pz = L / 2;

      if (leak.surface === 'wall' && leak.wall) {
        const wallLen = wallLenFor(leak.wall, room);
        const offMax = Math.max(0, wallLen / 2 - 0.05);
        const u = wallLen / 2 + clampValue(leak.offset, -offMax, offMax);
        const inset = 0.075;
        if (leak.wall === 'north') {
          px = u;
          pz = inset;
        } else if (leak.wall === 'south') {
          px = u;
          pz = L - inset;
        } else if (leak.wall === 'west') {
          px = inset;
          pz = u;
        } else {
          px = W - inset;
          pz = u;
        }
        py = floorY + clampValue(leak.height, 0.08, Math.max(0.08, summary.usableHeight - 0.08));
      } else if (leak.surface === 'ceiling') {
        px = W / 2 + clampValue(leak.offset, -(W / 2 - 0.08), W / 2 - 0.08);
        py = ceilingY - 0.09;
      } else {
        px = W / 2 + clampValue(leak.offset, -(W / 2 - 0.08), W / 2 - 0.08);
        py = floorY + 0.09;
      }

      const marker = new THREE.Mesh(sphereGeo, leak.side === 'lower' ? lowerMat : upperMat);
      marker.position.set(px, py, pz);
      marker.scale.setScalar(radius);
      marker.renderOrder = 6;
      leaksGroup.add(marker);

      const leakLabel = makeSafeLabel(
        `${leak.label} · ${fmtNum(leak.areaCm2, 1)} cm² · ${leak.side === 'lower' ? 'inf.' : 'sup.'}`,
        new THREE.Vector3(px, py + radius + 0.12, pz)
      );
      labels.push(leakLabel);
      leaksGroup.add(leakLabel);
    }
  }

  // ------------------------------------------------------------------
  // 6. CLIMATIZACIÓN (HVAC) — cajas volumétricas con etiqueta
  // ------------------------------------------------------------------
  const hvacGroup = new THREE.Group();
  hvacGroup.name = 'room-hvac';
  group.add(hvacGroup);

  if (features.hvacUnits.length > 0) {
    const hvacBodyMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#5eead4' : '#0d9488',
        metalness: 0.35,
        roughness: 0.45,
        transparent: true,
        opacity: 0.78,
      })
    );
    const hvacTrimMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#e2e8f0' : '#334155',
        metalness: 0.5,
        roughness: 0.4,
      })
    );

    for (const unit of features.hvacUnits) {
      const w = Math.max(0.05, unit.width);
      const d = Math.max(0.05, unit.depth);
      const h = Math.max(0.05, unit.height);
      const halfX = (w / 2) * Math.abs(Math.cos((unit.rotation * Math.PI) / 180)) +
        (d / 2) * Math.abs(Math.sin((unit.rotation * Math.PI) / 180));
      const halfZ = (w / 2) * Math.abs(Math.sin((unit.rotation * Math.PI) / 180)) +
        (d / 2) * Math.abs(Math.cos((unit.rotation * Math.PI) / 180));
      const cx = clampValue(unit.x, Math.min(halfX, W / 2), Math.max(W - halfX, W / 2));
      const cz = clampValue(unit.z, Math.min(halfZ, L / 2), Math.max(L - halfZ, L / 2));
      const usable = Math.max(0.05, ceilingY - floorY);
      const clampedH = Math.min(h, usable);
      let centerY: number;
      if (unit.mount === 'ceiling') {
        centerY = ceilingY - clampedH / 2;
      } else if (unit.mount === 'floor') {
        centerY = floorY + clampedH / 2;
      } else {
        const maxCenter = ceilingY - clampedH / 2;
        const minCenter = floorY + clampedH / 2;
        centerY = clampValue(floorY + unit.mountHeight, Math.min(minCenter, maxCenter), Math.max(maxCenter, minCenter));
      }

      const unitGroup = new THREE.Group();
      unitGroup.name = `hvac-${unit.id}`;
      unitGroup.position.set(cx, centerY, cz);
      unitGroup.rotation.y = THREE.MathUtils.degToRad(unit.rotation);

      const body = new THREE.Mesh(
        track(new THREE.BoxGeometry(w, clampedH, d)),
        hvacBodyMat
      );
      body.renderOrder = 4;
      unitGroup.add(body);

      // Rejilla frontal discreta para orientar visualmente la descarga
      const grille = new THREE.Mesh(
        track(new THREE.BoxGeometry(Math.max(0.05, w * 0.8), Math.max(0.03, clampedH * 0.5), 0.02)),
        hvacTrimMat
      );
      grille.position.set(0, 0, d / 2 + 0.012);
      unitGroup.add(grille);

      hvacGroup.add(unitGroup);

      const hvacLabel = makeSafeLabel(
        `${unit.label} · ${fmtNum(w)}×${fmtNum(d)}×${fmtNum(clampedH)} m${unit.subtractVolume ? ' · resta vol.' : ''}`,
        new THREE.Vector3(cx, centerY + clampedH / 2 + 0.14, cz)
      );
      labels.push(hvacLabel);
      hvacGroup.add(hvacLabel);
    }
  }

  // ------------------------------------------------------------------
  // 7. PRV — rejillas/compuertas de alivio sobre pared o techo
  // ------------------------------------------------------------------
  const prvGroup = new THREE.Group();
  prvGroup.name = 'room-prv';
  group.add(prvGroup);

  if (features.prvs.length > 0) {
    const prvFrameMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#c7d2fe' : '#4338ca',
        metalness: 0.5,
        roughness: 0.35,
      })
    );
    const prvBladeMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? '#818cf8' : '#6366f1',
        metalness: 0.3,
        roughness: 0.5,
      })
    );

    for (const prv of features.prvs) {
      const areaM2 = Math.max(1, prv.areaCm2) / 10000;
      const side = clampValue(Math.sqrt(areaM2) * 2.2, 0.18, 0.75);
      const panel = new THREE.Group();
      panel.name = `prv-${prv.id}`;

      const frame = new THREE.Mesh(
        track(new THREE.BoxGeometry(side, side, 0.035)),
        prvFrameMat
      );
      panel.add(frame);

      // Lamas horizontales estilizadas
      const blades = Math.max(2, Math.min(6, Math.round(side / 0.1)));
      for (let i = 0; i < blades; i++) {
        const t = (i + 0.5) / blades - 0.5;
        const blade = new THREE.Mesh(
          track(new THREE.BoxGeometry(side * 0.82, 0.02, 0.05)),
          prvBladeMat
        );
        blade.position.set(0, t * side * 0.82, 0.012);
        panel.add(blade);
      }

      let px = W / 2;
      let py = floorY + 1.5;
      let pz = L / 2;
      if (prv.mount === 'wall') {
        const wall = prv.wall ?? 'north';
        const wallLen = wallLenFor(wall, room);
        const offMax = Math.max(0, wallLen / 2 - side / 2 - 0.05);
        const u = wallLen / 2 + clampValue(prv.offset, -offMax, offMax);
        py =
          floorY +
          clampValue(
            prv.height,
            side / 2 + 0.05,
            Math.max(side / 2 + 0.05, summary.usableHeight - side / 2 - 0.05)
          );
        const inset = 0.07;
        if (wall === 'north') {
          px = u;
          pz = inset;
          panel.rotation.y = 0;
        } else if (wall === 'south') {
          px = u;
          pz = L - inset;
          panel.rotation.y = Math.PI;
        } else if (wall === 'west') {
          px = inset;
          pz = u;
          panel.rotation.y = Math.PI / 2;
        } else {
          px = W - inset;
          pz = u;
          panel.rotation.y = -Math.PI / 2;
        }
      } else {
        px = clampValue(W / 2 + prv.offset, side / 2 + 0.05, Math.max(side / 2 + 0.05, W - side / 2 - 0.05));
        py = ceilingY - 0.05;
        pz = L / 2;
        panel.rotation.x = Math.PI / 2;
      }
      panel.position.set(px, py, pz);
      prvGroup.add(panel);

      const prvLabel = makeSafeLabel(
        `${prv.label} · ${prv.count}×${fmtNum(prv.areaCm2, 0)} cm² · ${fmtNum(prv.openPressurePa, 0)} Pa`,
        new THREE.Vector3(px, py + (prv.mount === 'wall' ? side / 2 + 0.12 : 0.16), pz)
      );
      labels.push(prvLabel);
      prvGroup.add(prvLabel);
    }
  }

  return {
    group,
    raisedFloorPlenum,
    falseCeilingPlenum,
    ceilingGrid,
    elevationMarkers,
    windowsGroup,
    leaksGroup,
    hvacGroup,
    prvGroup,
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
  prefs: {
    showRaisedFloor: boolean;
    showFalseCeiling: boolean;
    showWindows?: boolean;
    showLeaks?: boolean;
    showHvac?: boolean;
    showPrv?: boolean;
  }
): void {
  if (meshes.windowsGroup) {
    meshes.windowsGroup.visible = prefs.showWindows ?? true;
  }
  if (meshes.leaksGroup) {
    meshes.leaksGroup.visible = prefs.showLeaks ?? true;
  }
  if (meshes.hvacGroup) {
    meshes.hvacGroup.visible = prefs.showHvac ?? true;
  }
  if (meshes.prvGroup) {
    meshes.prvGroup.visible = prefs.showPrv ?? true;
  }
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
