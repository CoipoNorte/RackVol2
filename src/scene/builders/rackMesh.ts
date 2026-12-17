import * as THREE from 'three';
import { RackItem } from '../../types/rackvol';
import { createRackBadgeTexture, RackSharedTextures } from '../textures';

export interface RackMaterialPool {
  side: THREE.MeshStandardMaterial;
  top: THREE.MeshStandardMaterial;
  bottom: THREE.MeshStandardMaterial;
  front: THREE.MeshStandardMaterial;
  rear: THREE.MeshStandardMaterial;
  foot: THREE.MeshStandardMaterial;
  frontArrow: THREE.MeshBasicMaterial;
  edgeDefault: THREE.LineBasicMaterial;
  edgeTallest: THREE.LineBasicMaterial;
  edgeWarning: THREE.LineBasicMaterial;
  edgeSelected: THREE.LineBasicMaterial;
  dispose: () => void;
}

export function createRackMaterialPool(tex: RackSharedTextures): RackMaterialPool {
  const side = new THREE.MeshStandardMaterial({
    map: tex.sideMap,
    metalness: 0.42,
    roughness: 0.52,
  });
  const top = new THREE.MeshStandardMaterial({
    map: tex.topMap,
    metalness: 0.45,
    roughness: 0.48,
  });
  const bottom = new THREE.MeshStandardMaterial({
    color: '#111827',
    metalness: 0.3,
    roughness: 0.7,
  });
  const front = new THREE.MeshStandardMaterial({
    map: tex.frontMap,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: tex.frontEmissive,
    emissiveIntensity: 0.9,
    bumpMap: tex.frontBump,
    bumpScale: 0.006,
    metalness: 0.38,
    roughness: 0.46,
  });
  const rear = new THREE.MeshStandardMaterial({
    map: tex.rearMap,
    metalness: 0.4,
    roughness: 0.52,
  });
  const foot = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.6,
    roughness: 0.4,
  });
  const frontArrow = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const edgeDefault = new THREE.LineBasicMaterial({
    color: '#475569',
    transparent: true,
    opacity: 0.55,
  });
  const edgeTallest = new THREE.LineBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.95,
  });
  const edgeWarning = new THREE.LineBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.98,
  });
  const edgeSelected = new THREE.LineBasicMaterial({
    color: '#2563eb',
    transparent: true,
    opacity: 1,
  });

  return {
    side,
    top,
    bottom,
    front,
    rear,
    foot,
    frontArrow,
    edgeDefault,
    edgeTallest,
    edgeWarning,
    edgeSelected,
    dispose: () => {
      side.dispose();
      top.dispose();
      bottom.dispose();
      front.dispose();
      rear.dispose();
      foot.dispose();
      frontArrow.dispose();
      edgeDefault.dispose();
      edgeTallest.dispose();
      edgeWarning.dispose();
      edgeSelected.dispose();
    },
  };
}

export interface RackVisual {
  id: string;
  group: THREE.Group;
  signature: string;
  setHighlight: (opts: {
    selected: boolean;
    hovered: boolean;
    blocked: boolean;
    isTallest: boolean;
    isWarning: boolean;
  }) => void;
  dispose: () => void;
}

export function getRackSignature(rack: RackItem, isTallest: boolean, isWarning: boolean): string {
  return `${rack.label}|${rack.width.toFixed(3)}|${rack.depth.toFixed(3)}|${rack.height.toFixed(3)}|${isTallest ? 1 : 0}|${isWarning ? 1 : 0}`;
}

export function buildRackVisual(
  rack: RackItem,
  pool: RackMaterialPool,
  isTallest: boolean,
  isWarning: boolean
): RackVisual {
  const group = new THREE.Group();
  group.name = `rack-${rack.id}`;
  group.userData.rackId = rack.id;

  const geos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const localTex: THREE.Texture[] = [];

  const w = rack.width;
  const d = rack.depth;
  const h = rack.height;
  const footH = Math.min(0.04, h * 0.06);
  const bodyH = Math.max(0.1, h - footH);

  // Cuerpo principal (BoxGeometry: +x, -x, +y, -y, +z=frente, -z=atrás)
  const bodyGeo = new THREE.BoxGeometry(w, bodyH, d);
  geos.push(bodyGeo);
  const bodyMesh = new THREE.Mesh(bodyGeo, [
    pool.side,
    pool.side,
    pool.top,
    pool.bottom,
    pool.front,
    pool.rear,
  ]);
  bodyMesh.position.y = footH + bodyH / 2;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.rackId = rack.id;
  group.add(bodyMesh);

  // 4 patas niveladoras integradas dentro de la altura exacta
  const footR = Math.min(0.028, w * 0.07, d * 0.07);
  const footGeo = new THREE.CylinderGeometry(footR, footR * 1.15, footH, 10);
  geos.push(footGeo);
  const fx = Math.max(0, w / 2 - footR - 0.025);
  const fz = Math.max(0, d / 2 - footR - 0.025);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(footGeo, pool.foot);
      foot.position.set(sx * fx, footH / 2, sz * fz);
      foot.userData.rackId = rack.id;
      group.add(foot);
    }
  }

  // Contorno fino de aristas (se resalta si es el más alto, seleccionado o con alerta)
  const edgesGeo = new THREE.EdgesGeometry(bodyGeo);
  geos.push(edgesGeo);
  const edges = new THREE.LineSegments(edgesGeo, pool.edgeDefault);
  edges.position.y = footH + bodyH / 2;
  edges.userData.ignoreRaycast = true;
  group.add(edges);

  // Marco superior luminoso para el rack más alto o con advertencia
  let crownMesh: THREE.LineSegments | null = null;
  if (isTallest || isWarning) {
    const pad = 0.03;
    const crownBox = new THREE.BoxGeometry(w + pad * 2, h + 0.01, d + pad * 2);
    const crownEdges = new THREE.EdgesGeometry(crownBox);
    crownBox.dispose();
    geos.push(crownEdges);
    crownMesh = new THREE.LineSegments(
      crownEdges,
      isWarning ? pool.edgeWarning : pool.edgeTallest
    );
    crownMesh.position.y = h / 2 + 0.005;
    crownMesh.userData.ignoreRaycast = true;
    group.add(crownMesh);
  }

  // Placa identificadora en el techo del rack
  const badgeTex = createRackBadgeTexture(rack.label, isTallest, isWarning);
  localTex.push(badgeTex);
  const badgeW = Math.min(w * 0.78, 0.56);
  const badgeD = Math.min(badgeW * 0.44, d * 0.46);
  const badgeGeo = new THREE.PlaneGeometry(badgeW, badgeD);
  badgeGeo.rotateX(-Math.PI / 2);
  geos.push(badgeGeo);
  const badgeMat = new THREE.MeshBasicMaterial({
    map: badgeTex,
    transparent: true,
    depthWrite: false,
  });
  localMats.push(badgeMat);
  const badge = new THREE.Mesh(badgeGeo, badgeMat);
  badge.position.set(0, h + 0.004, 0.02);
  badge.userData.rackId = rack.id;
  group.add(badge);

  // Indicador triangular de dirección frontal (+Z local) en el techo
  const triSize = Math.min(0.085, w * 0.16, d * 0.12);
  const triShape = new THREE.Shape();
  triShape.moveTo(0, triSize);
  triShape.lineTo(-triSize * 0.75, -triSize * 0.4);
  triShape.lineTo(triSize * 0.75, -triSize * 0.4);
  triShape.closePath();
  const triGeo = new THREE.ShapeGeometry(triShape);
  triGeo.rotateX(Math.PI / 2);
  geos.push(triGeo);
  const triMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  localMats.push(triMat);
  const tri = new THREE.Mesh(triGeo, triMat);
  tri.position.set(0, h + 0.005, d / 2 - triSize - 0.04);
  tri.userData.ignoreRaycast = true;
  group.add(tri);

  // Halo de selección / hover / bloqueo en el piso
  const haloPad = 0.09;
  const haloGeo = new THREE.PlaneGeometry(w + haloPad * 2, d + haloPad * 2);
  haloGeo.rotateX(-Math.PI / 2);
  geos.push(haloGeo);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#2563eb',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  localMats.push(haloMat);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.006;
  halo.userData.ignoreRaycast = true;
  group.add(halo);

  // Contorno nítido del halo en el piso
  const hw = w / 2 + haloPad;
  const hd = d / 2 + haloPad;
  const ringPts = [
    new THREE.Vector3(-hw, 0.009, -hd),
    new THREE.Vector3(hw, 0.009, -hd),
    new THREE.Vector3(hw, 0.009, hd),
    new THREE.Vector3(-hw, 0.009, hd),
    new THREE.Vector3(-hw, 0.009, -hd),
  ];
  const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
  geos.push(ringGeo);
  const ringMat = new THREE.LineBasicMaterial({
    color: '#2563eb',
    transparent: true,
    opacity: 0,
  });
  localMats.push(ringMat);
  const ring = new THREE.Line(ringGeo, ringMat);
  ring.userData.ignoreRaycast = true;
  group.add(ring);

  // Posicionar
  group.position.set(rack.x, 0, rack.z);
  group.rotation.y = THREE.MathUtils.degToRad(rack.rotation);

  const setHighlight: RackVisual['setHighlight'] = ({
    selected,
    hovered,
    blocked,
    isTallest: tallest,
    isWarning: warn,
  }) => {
    if (blocked) {
      haloMat.color.set('#ef4444');
      haloMat.opacity = 0.3;
      ringMat.color.set('#dc2626');
      ringMat.opacity = 0.95;
      edges.material = pool.edgeWarning;
    } else if (selected) {
      haloMat.color.set('#2563eb');
      haloMat.opacity = 0.24;
      ringMat.color.set('#2563eb');
      ringMat.opacity = 0.95;
      edges.material = pool.edgeSelected;
    } else if (hovered) {
      haloMat.color.set('#0ea5e9');
      haloMat.opacity = 0.16;
      ringMat.color.set('#0284c7');
      ringMat.opacity = 0.78;
      edges.material = pool.edgeSelected;
    } else {
      haloMat.opacity = 0;
      ringMat.opacity = 0;
      edges.material = warn ? pool.edgeWarning : tallest ? pool.edgeTallest : pool.edgeDefault;
    }
    if (crownMesh) {
      crownMesh.material = warn ? pool.edgeWarning : pool.edgeTallest;
    }
  };

  setHighlight({ selected: false, hovered: false, blocked: false, isTallest, isWarning });

  return {
    id: rack.id,
    group,
    signature: getRackSignature(rack, isTallest, isWarning),
    setHighlight,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of localMats) m.dispose();
      for (const t of localTex) t.dispose();
    },
  };
}
