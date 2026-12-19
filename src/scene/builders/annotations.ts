import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { RackItem, RoomConfig } from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { getRectAABBHalfExtents } from '../../utils/rackLayout';

export interface DisposableGroup {
  group: THREE.Group;
  dispose: () => void;
}

function makeLabel(className: string, html: string, pos: THREE.Vector3): CSS2DObject {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  const obj = new CSS2DObject(el);
  obj.position.copy(pos);
  return obj;
}

function addDimensionLine(
  parent: THREE.Group,
  start: THREE.Vector3,
  end: THREE.Vector3,
  extDir: THREE.Vector3,
  extLen: number,
  color: string,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[]
): void {
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
  mats.push(mat);

  const a = start.clone().addScaledVector(extDir, extLen);
  const b = end.clone().addScaledVector(extDir, extLen);
  const over = 0.12;
  const aOver = start.clone().addScaledVector(extDir, extLen + over);
  const bOver = end.clone().addScaledVector(extDir, extLen + over);
  const aStart = start.clone().addScaledVector(extDir, 0.08);
  const bStart = end.clone().addScaledVector(extDir, 0.08);

  const pts = [a, b, aStart, aOver, bStart, bOver];
  const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
  geos.push(lineGeo);
  parent.add(new THREE.LineSegments(lineGeo, mat));

  // Puntas de flecha cónicas en ambos extremos
  const dir = b.clone().sub(a);
  const len = dir.length();
  if (len > 0.35) {
    dir.normalize();
    const coneMat = new THREE.MeshBasicMaterial({ color });
    mats.push(coneMat);
    const coneH = 0.14;
    const coneR = 0.042;
    const coneGeo = new THREE.ConeGeometry(coneR, coneH, 10);
    geos.push(coneGeo);

    const up = new THREE.Vector3(0, 1, 0);
    const cEnd = new THREE.Mesh(coneGeo, coneMat);
    cEnd.quaternion.setFromUnitVectors(up, dir);
    cEnd.position.copy(b).addScaledVector(dir, -coneH * 0.5);

    const cStart = new THREE.Mesh(coneGeo, coneMat);
    cStart.quaternion.setFromUnitVectors(up, dir.clone().negate());
    cStart.position.copy(a).addScaledVector(dir, coneH * 0.5);

    parent.add(cStart, cEnd);
  }
}

/**
 * Construye:
 * - Ejes X, Y, Z desde la esquina de origen (0, 0, 0)
 * - Cotas de Ancho (X), Largo (Z), Alto (Y) y Altura protegida
 * - Puntos cardinales N, S, E, O alejados del perímetro en un anillo de brújula exterior
 */
export function buildRoomAnnotations(
  room: RoomConfig,
  doorTagAnchor: THREE.Vector3,
  isDark = false,
  options?: {
    finishedFloorY?: number;
    effectiveProtectedHeight?: number;
  }
): DisposableGroup {
  const group = new THREE.Group();
  group.name = 'room-annotations';
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const labels: CSS2DObject[] = [];

  const addLbl = (cls: string, html: string, pos: THREE.Vector3) => {
    const l = makeLabel(cls, html, pos);
    labels.push(l);
    group.add(l);
  };

  const W = room.width;
  const L = room.length;
  const H = room.height;
  const finishedFloorY = options?.finishedFloorY ?? 0;
  const Hp =
    options?.effectiveProtectedHeight ?? Math.min(room.protectedHeight, H);

  // 1. Ejes X, Y, Z visibles desde la esquina de origen (0, 0, 0)
  const origin = new THREE.Vector3(-0.12, 0.03, -0.12);
  const originMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.5, roughness: 0.3 });
  const originGeo = new THREE.SphereGeometry(0.068, 14, 14);
  mats.push(originMat);
  geos.push(originGeo);
  const originDot = new THREE.Mesh(originGeo, originMat);
  originDot.position.copy(origin);
  group.add(originDot);

  const makeAxis = (dir: THREE.Vector3, length: number, color: string, letter: string, badgeCls: string) => {
    const mat = new THREE.MeshBasicMaterial({ color });
    mats.push(mat);
    const shaftLen = Math.max(0.4, length - 0.22);
    const shaftGeo = new THREE.CylinderGeometry(0.026, 0.026, shaftLen, 10);
    const headGeo = new THREE.ConeGeometry(0.072, 0.22, 12);
    geos.push(shaftGeo, headGeo);

    const up = new THREE.Vector3(0, 1, 0);
    const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);

    const shaft = new THREE.Mesh(shaftGeo, mat);
    shaft.quaternion.copy(quat);
    shaft.position.copy(origin).addScaledVector(dir, shaftLen * 0.5);

    const head = new THREE.Mesh(headGeo, mat);
    head.quaternion.copy(quat);
    head.position.copy(origin).addScaledVector(dir, shaftLen + 0.11);

    group.add(shaft, head);
    addLbl(`rv-axis-badge ${badgeCls}`, letter, origin.clone().addScaledVector(dir, length + 0.26));
  };

  const axisLen = Math.max(1.25, Math.min(1.9, Math.min(W, L, H) * 0.48));
  makeAxis(new THREE.Vector3(1, 0, 0), axisLen, '#dc2626', 'X', 'rv-axis-x');
  makeAxis(new THREE.Vector3(0, 1, 0), H + 0.58, '#16a34a', 'Y', 'rv-axis-y');
  makeAxis(new THREE.Vector3(0, 0, 1), axisLen, '#2563eb', 'Z', 'rv-axis-z');

  // 2. Cotas exteriores del recinto (Ancho X, Largo Z, Alto Y)
  const dimOffset = 0.72;
  const floorY = 0.015;

  // Ancho (X) — a lo largo del borde Sur (frente-derecha desde la vista 3/4)
  addDimensionLine(
    group,
    new THREE.Vector3(0, floorY, L),
    new THREE.Vector3(W, floorY, L),
    new THREE.Vector3(0, 0, 1),
    dimOffset,
    '#dc2626',
    geos,
    mats
  );
  addLbl(
    'rv-dim-pill rv-dim-x',
    `<span class="rv-dim-key">Ancho X</span><span>${fmtNum(W)} m</span>`,
    new THREE.Vector3(W / 2, 0.08, L + dimOffset)
  );

  // Largo (Z) — a lo largo del borde Oeste (frente-izquierda desde la vista 3/4)
  addDimensionLine(
    group,
    new THREE.Vector3(0, floorY, 0),
    new THREE.Vector3(0, floorY, L),
    new THREE.Vector3(-1, 0, 0),
    dimOffset,
    '#2563eb',
    geos,
    mats
  );
  addLbl(
    'rv-dim-pill rv-dim-z',
    `<span class="rv-dim-key">Largo Z</span><span>${fmtNum(L)} m</span>`,
    new THREE.Vector3(-dimOffset, 0.08, L / 2)
  );

  // Alto (Y) — en la esquina de origen NO (0, 0..H, 0), desplazada hacia el exterior izquierdo
  const hExtDir = new THREE.Vector3(-0.88, 0, -0.47).normalize();
  addDimensionLine(
    group,
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, H, 0),
    hExtDir,
    0.92,
    '#16a34a',
    geos,
    mats
  );
  addLbl(
    'rv-dim-pill rv-dim-y',
    `<span class="rv-dim-key">Alto Y</span><span>${fmtNum(H)} m</span>`,
    new THREE.Vector3(0, H * 0.5, 0).addScaledVector(hExtDir, 1.02)
  );

  // 3. Cota de Altura protegida — en la esquina SE, medida desde el piso terminado
  const pExtDir = new THREE.Vector3(0.8, 0, 0.6).normalize();
  addDimensionLine(
    group,
    new THREE.Vector3(W, finishedFloorY, L),
    new THREE.Vector3(W, finishedFloorY + Hp, L),
    pExtDir,
    0.66,
    '#059669',
    geos,
    mats
  );
  addLbl(
    'rv-dim-pill rv-dim-prot',
    `<span class="rv-dim-key">H. prot.</span><span>${fmtNum(Hp)} m</span>`,
    new THREE.Vector3(W, finishedFloorY + Hp * 0.4, L).addScaledVector(pExtDir, 0.86)
  );

  // 4. Etiqueta compacta de la puerta Fan Test
  addLbl('rv-door-tag', 'Fan Test', doorTagAnchor);

  // 5. Puntos cardinales ALEJADOS del perímetro y con depthTest real en 3D
  //    para que nunca se superpongan ni obstruyan la vista o manipulación del recinto.
  const cx = W / 2;
  const cz = L / 2;
  const halfDiag = Math.hypot(W / 2, L / 2);
  const compassRadius = Math.max(halfDiag + 4.6, Math.max(W, L) * 0.5 + H * 1.55 + 1.0);
  const ringY = -0.11;

  const ringPts: THREE.Vector3[] = [];
  const segs = 112;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(cx + Math.cos(a) * compassRadius, ringY, cz + Math.sin(a) * compassRadius));
  }
  const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
  const ringMat = new THREE.LineDashedMaterial({
    color: isDark ? '#94a3b8' : '#64748b',
    dashSize: 0.34,
    gapSize: 0.28,
    transparent: true,
    opacity: isDark ? 0.38 : 0.32,
  });
  geos.push(ringGeo);
  mats.push(ringMat);
  const ringLine = new THREE.Line(ringGeo, ringMat);
  ringLine.computeLineDistances();
  group.add(ringLine);

  const makeCardinalSprite = (letter: string, isNorth: boolean): THREE.Sprite => {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 50, 0, Math.PI * 2);
    ctx.fillStyle = isNorth
      ? 'rgba(225, 29, 72, 0.94)'
      : isDark
        ? 'rgba(15, 23, 42, 0.9)'
        : 'rgba(248, 250, 252, 0.88)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = isNorth
      ? 'rgba(255, 255, 255, 0.92)'
      : isDark
        ? 'rgba(148, 163, 184, 0.55)'
        : 'rgba(100, 116, 139, 0.5)';
    ctx.stroke();

    ctx.fillStyle = isNorth ? '#ffffff' : isDark ? '#e2e8f0' : '#334155';
    ctx.font = '700 54px "Space Grotesk", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, size / 2, size / 2 + 3);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    textures.push(tex);

    const sMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: false,
    });
    mats.push(sMat);
    const sprite = new THREE.Sprite(sMat);
    sprite.scale.set(0.84, 0.84, 1);
    sprite.renderOrder = 1;
    return sprite;
  };

  // Marcas triangulares en el suelo y medallones N / S / E / O bien alejados del perímetro
  const cardinals: Array<{ key: string; dx: number; dz: number; north?: boolean }> = [
    { key: 'N', dx: 0, dz: -1, north: true },
    { key: 'S', dx: 0, dz: 1 },
    { key: 'E', dx: 1, dz: 0 },
    { key: 'O', dx: -1, dz: 0 },
  ];

  const tickGeo = new THREE.ConeGeometry(0.18, 0.44, 3);
  tickGeo.rotateX(Math.PI / 2);
  geos.push(tickGeo);
  const northMat = new THREE.MeshBasicMaterial({ color: '#be123c', transparent: true, opacity: 0.85 });
  const otherMat = new THREE.MeshBasicMaterial({ color: '#64748b', transparent: true, opacity: 0.5 });
  mats.push(northMat, otherMat);

  for (const c of cardinals) {
    const tick = new THREE.Mesh(tickGeo, c.north ? northMat : otherMat);
    tick.position.set(cx + c.dx * (compassRadius - 0.25), ringY + 0.02, cz + c.dz * (compassRadius - 0.25));
    tick.scale.set(1, 0.2, 1);
    tick.lookAt(cx + c.dx * (compassRadius + 2), ringY + 0.02, cz + c.dz * (compassRadius + 2));
    group.add(tick);

    const badge = makeCardinalSprite(c.key, Boolean(c.north));
    badge.position.set(
      cx + c.dx * (compassRadius + 0.55),
      ringY + 0.26,
      cz + c.dz * (compassRadius + 0.55)
    );
    group.add(badge);
  }

  return {
    group,
    dispose: () => {
      for (const l of labels) {
        l.removeFromParent();
        l.element.remove();
      }
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

/**
 * Construye las cotas 3D y etiqueta del rack más alto (Alto, Ancho y Largo).
 */
export function buildTallestRackAnnotation(
  rack: RackItem | null,
  protectedHeight: number,
  tiedCount: number,
  baseY = 0
): DisposableGroup {
  const group = new THREE.Group();
  group.name = 'tallest-rack-annotation';
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const labels: CSS2DObject[] = [];

  if (!rack) {
    return { group, dispose: () => {} };
  }

  const exceeds = rack.height > protectedHeight + 1e-4;
  const color = exceeds ? '#dc2626' : '#d97706';

  // Cota vertical pegada a la esquina exterior izquierda-frontal del AABB del rack
  const half = getRectAABBHalfExtents(rack);
  const cornerX = rack.x - half.x;
  const cornerZ = rack.z + half.z;
  const extDir = new THREE.Vector3(-0.7, 0, 0.7).normalize();

  addDimensionLine(
    group,
    new THREE.Vector3(cornerX, baseY, cornerZ),
    new THREE.Vector3(cornerX, baseY + rack.height, cornerZ),
    extDir,
    0.22,
    color,
    geos,
    mats
  );

  // Cotas superiores finas de Ancho y Largo en el marco local del rack más alto
  const localGroup = new THREE.Group();
  localGroup.position.set(rack.x, baseY, rack.z);
  localGroup.rotation.y = THREE.MathUtils.degToRad(rack.rotation);
  const topY = rack.height + 0.04;
  const hw = rack.width / 2;
  const hd = rack.depth / 2;

  const topLineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
  mats.push(topLineMat);
  const topPts = [
    // Cota ancho (frente)
    new THREE.Vector3(-hw, topY, hd + 0.1),
    new THREE.Vector3(hw, topY, hd + 0.1),
    new THREE.Vector3(-hw, topY, hd + 0.03),
    new THREE.Vector3(-hw, topY, hd + 0.15),
    new THREE.Vector3(hw, topY, hd + 0.03),
    new THREE.Vector3(hw, topY, hd + 0.15),
    // Cota largo (lateral izquierdo)
    new THREE.Vector3(-hw - 0.1, topY, -hd),
    new THREE.Vector3(-hw - 0.1, topY, hd),
    new THREE.Vector3(-hw - 0.03, topY, -hd),
    new THREE.Vector3(-hw - 0.15, topY, -hd),
    new THREE.Vector3(-hw - 0.03, topY, hd),
    new THREE.Vector3(-hw - 0.15, topY, hd),
  ];
  const topGeo = new THREE.BufferGeometry().setFromPoints(topPts);
  geos.push(topGeo);
  localGroup.add(new THREE.LineSegments(topGeo, topLineMat));
  group.add(localGroup);

  // Línea guía vertical corta hacia la etiqueta sobre el rack
  const stemTop = rack.height + 0.42;
  const stemGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(rack.x, baseY + rack.height + 0.04, rack.z),
    new THREE.Vector3(rack.x, baseY + stemTop - 0.06, rack.z),
  ]);
  geos.push(stemGeo);
  group.add(new THREE.Line(stemGeo, topLineMat));

  const tieNote = tiedCount > 1 ? ` (×${tiedCount})` : '';
  const warnNote = exceeds ? ' · ⚠ > H. prot.' : '';
  const html = `
    <span><strong>Máx. ${rack.label}</strong>${tieNote}: ${fmtNum(rack.height)} m${warnNote}</span>
    <span class="rv-dim-tallest-sub">An ${fmtNum(rack.width)} × La ${fmtNum(rack.depth)} × Al ${fmtNum(rack.height)} m</span>
  `;
  const lbl = makeLabel(
    `rv-dim-pill rv-dim-tallest${exceeds ? ' is-warning' : ''}`,
    html,
    new THREE.Vector3(rack.x, baseY + stemTop + 0.08, rack.z)
  );
  labels.push(lbl);
  group.add(lbl);

  return {
    group,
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
