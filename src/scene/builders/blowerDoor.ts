import * as THREE from 'three';
import { DoorConfig, RoomConfig } from '../../types/rackvol';
import { BlowerClothTextures } from '../textures';

export interface BlowerDoorRig {
  group: THREE.Group;
  rotor: THREE.Group;
  tagAnchor: THREE.Vector3;
  fanWorldPos: THREE.Vector3;
  fanOutNormal: THREE.Vector3;
  dispose: () => void;
}

/**
 * Construye la puerta de prueba Fan Test Integrity:
 * marco telescópico de aluminio, tela alumínica roja con abertura circular real,
 * ventilador axial amarillo en la parte inferior con aspas giratorias, rejillas y manómetro.
 */
export function buildBlowerDoor(
  /** Puerta ya ajustada al espacio libre (`fitDoorToRoom`). */
  door: DoorConfig,
  /** Altura del umbral: piso terminado sobre la losa (m). */
  floorY: number,
  room: RoomConfig,
  clothTextures: BlowerClothTextures
): BlowerDoorRig {
  const w = door.width;
  // El equipo no se puede dibujar en menos de 1,5 m: si el vano es menor se comprime en altura.
  const h = Math.max(1.5, door.height);
  const scaleY = door.height / h;

  const group = new THREE.Group();
  group.name = 'blower-door';
  group.userData.isDoor = true;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Materiales
  const jambMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.65,
      roughness: 0.36,
    })
  );
  const aluMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      metalness: 0.86,
      roughness: 0.22,
    })
  );
  const clothMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: clothTextures.map,
      bumpMap: clothTextures.bumpMap,
      bumpScale: 0.008,
      roughnessMap: clothTextures.roughnessMap,
      metalness: 0.28, // sutil brillo de tela alumínica
      roughness: 0.56,
      side: THREE.DoubleSide,
    })
  );
  const yellowFanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#713f12',
      emissiveIntensity: 0.08,
      metalness: 0.12,
      roughness: 0.28,
      side: THREE.DoubleSide,
    })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.6,
      roughness: 0.38,
    })
  );
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      metalness: 0.05,
      roughness: 0.82,
    })
  );
  const lcdMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      emissive: '#38bdf8',
      emissiveIntensity: 0.65,
      roughness: 0.15,
    })
  );
  const redTubeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4, metalness: 0.05 })
  );
  const yellowTubeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4, metalness: 0.05 })
  );

  // 1. Marco exterior de la abertura en la pared
  const jambT = 0.048;
  const jambD = 0.11;
  const sideJambGeo = trackGeo(new THREE.BoxGeometry(jambT, h, jambD));
  const leftJamb = new THREE.Mesh(sideJambGeo, jambMat);
  leftJamb.position.set(-w / 2 + jambT / 2, h / 2, 0);
  leftJamb.castShadow = true;
  const rightJamb = new THREE.Mesh(sideJambGeo, jambMat);
  rightJamb.position.set(w / 2 - jambT / 2, h / 2, 0);
  rightJamb.castShadow = true;
  const topJamb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.02, jambT, jambD)), jambMat);
  topJamb.position.set(0, h - jambT / 2, 0);
  topJamb.castShadow = true;
  const threshold = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.022, jambD + 0.02)), aluMat);
  threshold.position.set(0, 0.011, 0);
  group.add(leftJamb, rightJamb, topJamb, threshold);

  // 2. Bastidor telescópico de aluminio
  const innerW = w - jambT * 2;
  const innerH = h - jambT - 0.02;
  const barT = 0.028;
  const barD = 0.042;
  const vBarGeo = trackGeo(new THREE.BoxGeometry(barT, innerH, barD));
  const vBarL = new THREE.Mesh(vBarGeo, aluMat);
  vBarL.position.set(-innerW / 2 + barT / 2, 0.02 + innerH / 2, 0);
  const vBarR = new THREE.Mesh(vBarGeo, aluMat);
  vBarR.position.set(innerW / 2 - barT / 2, 0.02 + innerH / 2, 0);
  const hBarGeo = trackGeo(new THREE.BoxGeometry(innerW, barT, barD));
  const hBarTop = new THREE.Mesh(hBarGeo, aluMat);
  hBarTop.position.set(0, 0.02 + innerH - barT / 2, 0);
  const hBarBot = new THREE.Mesh(hBarGeo, aluMat);
  hBarBot.position.set(0, 0.02 + barT / 2, 0);

  // Travesaño horizontal de aluminio (a media altura, sobre el ventilador)
  const fanRadius = Math.min(0.255, innerW * 0.34, innerH * 0.19);
  const fanY = Math.max(0.08 + fanRadius + 0.06, Math.min(0.46, innerH * 0.25));
  const midBarY = Math.min(innerH * 0.62, fanY + fanRadius + 0.26);
  const midBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(innerW, 0.032, 0.052)), aluMat);
  midBar.position.set(0, midBarY, 0);
  group.add(vBarL, vBarR, hBarTop, hBarBot, midBar);

  // 3. Tela alumínica roja con abertura circular real para el ventilador
  const clothW = innerW - 0.01;
  const clothH = innerH - 0.01;
  const clothBottom = 0.025;
  const shape = new THREE.Shape();
  shape.moveTo(-clothW / 2, clothBottom);
  shape.lineTo(clothW / 2, clothBottom);
  shape.lineTo(clothW / 2, clothBottom + clothH);
  shape.lineTo(-clothW / 2, clothBottom + clothH);
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, fanY, fanRadius * 0.96, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const clothGeo = trackGeo(new THREE.ShapeGeometry(shape, 36));
  // Normalizar UVs a [0, 1] para que la textura y el emblema FAN TEST calcen exactamente
  const posAttr = clothGeo.attributes.position;
  const uvAttr = clothGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    uvAttr.setXY(i, (px + clothW / 2) / clothW, (py - clothBottom) / clothH);
  }
  uvAttr.needsUpdate = true;

  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  clothMesh.castShadow = true;
  clothMesh.receiveShadow = true;
  group.add(clothMesh);

  // 4. Ventilador amarillo calibrado (parte inferior)
  const fanGroup = new THREE.Group();
  fanGroup.position.set(0, fanY, 0);

  // Carcasa amarilla aerodinámica con boca acampanada (LatheGeometry)
  const rIn = fanRadius * 0.86;
  const rOut = fanRadius * 0.98;
  const rLip = fanRadius * 1.07;
  const halfDepth = 0.135;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(rLip, -halfDepth),
    new THREE.Vector2(rOut, -halfDepth + 0.025),
    new THREE.Vector2(rOut, halfDepth - 0.025),
    new THREE.Vector2(rLip, halfDepth),
    new THREE.Vector2(rIn + 0.012, halfDepth),
    new THREE.Vector2(rIn, halfDepth - 0.028),
    new THREE.Vector2(rIn, -halfDepth + 0.028),
    new THREE.Vector2(rIn + 0.012, -halfDepth),
    new THREE.Vector2(rLip, -halfDepth),
  ];
  const shroudGeo = trackGeo(new THREE.LatheGeometry(profile, 36));
  shroudGeo.rotateX(Math.PI / 2);
  const shroud = new THREE.Mesh(shroudGeo, yellowFanMat);
  shroud.castShadow = true;
  shroud.receiveShadow = true;
  fanGroup.add(shroud);

  // Junta de goma negra y collarín de aluminio que fija la tela al ventilador
  const gasketGeo = trackGeo(new THREE.TorusGeometry(fanRadius * 1.01, 0.018, 12, 36));
  const gasket = new THREE.Mesh(gasketGeo, rubberMat);
  fanGroup.add(gasket);

  const clampGeo = trackGeo(new THREE.TorusGeometry(fanRadius * 1.045, 0.008, 10, 36));
  const clampFront = new THREE.Mesh(clampGeo, aluMat);
  clampFront.position.z = 0.024;
  const clampBack = new THREE.Mesh(clampGeo, aluMat);
  clampBack.position.z = -0.024;
  fanGroup.add(clampFront, clampBack);

  // Anillo reductor de rango amarillo/negro visible en el borde frontal
  const ringAccentGeo = trackGeo(new THREE.RingGeometry(rIn * 0.88, rIn * 0.995, 32));
  const ringAccentF = new THREE.Mesh(ringAccentGeo, yellowFanMat);
  ringAccentF.position.z = halfDepth - 0.012;
  const ringAccentB = new THREE.Mesh(ringAccentGeo, yellowFanMat);
  ringAccentB.position.z = -halfDepth + 0.012;
  fanGroup.add(ringAccentF, ringAccentB);

  // Soportes del motor (4 brazos radiales) y núcleo fijo
  const strutGeo = trackGeo(new THREE.BoxGeometry(rIn * 1.92, 0.016, 0.016));
  for (let i = 0; i < 2; i++) {
    const strut = new THREE.Mesh(strutGeo, darkMetalMat);
    strut.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
    strut.position.z = -0.04;
    fanGroup.add(strut);
  }

  // Rotor giratorio con 7 aspas inclinadas (amarillo/grafito de alto contraste)
  const rotor = new THREE.Group();
  const hubGeo = trackGeo(new THREE.CylinderGeometry(fanRadius * 0.24, fanRadius * 0.26, 0.11, 20));
  hubGeo.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, darkMetalMat);
  rotor.add(hub);

  const capGeo = trackGeo(new THREE.SphereGeometry(fanRadius * 0.22, 16, 12));
  capGeo.scale(1, 1, 0.55);
  const capF = new THREE.Mesh(capGeo, yellowFanMat);
  capF.position.z = 0.055;
  const capB = new THREE.Mesh(capGeo, yellowFanMat);
  capB.position.z = -0.055;
  rotor.add(capF, capB);

  const bladeLen = rIn * 0.68;
  const bladeGeo = trackGeo(new THREE.BoxGeometry(bladeLen, fanRadius * 0.22, 0.01));
  const bladeCount = 7;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.z = angle;
    const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
    blade.position.x = fanRadius * 0.18 + bladeLen * 0.5;
    blade.rotation.x = 0.52;
    pivot.add(blade);
    rotor.add(pivot);
  }
  fanGroup.add(rotor);

  // Rejillas protectoras concéntricas en ambos lados
  for (const side of [-1, 1]) {
    for (const frac of [0.42, 0.68]) {
      const wire = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rIn * frac, 0.0045, 8, 28)),
        aluMat
      );
      wire.position.z = side * (halfDepth - 0.008);
      fanGroup.add(wire);
    }
  }

  // Pequeña base/asa superior amarilla del ventilador
  const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.025, 0.09)), darkMetalMat);
  handle.position.set(0, rOut + 0.015, 0.06);
  fanGroup.add(handle);

  group.add(fanGroup);

  // 5. Manómetro digital montado en el travesaño + mangueras de presión (lado exterior +Z)
  const gaugeX = Math.min(innerW * 0.26, 0.22);
  const gaugeGroup = new THREE.Group();
  gaugeGroup.position.set(gaugeX, midBarY + 0.02, 0.055);
  const gaugeBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.17, 0.036)), darkMetalMat);
  const gaugeScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.082, 0.065)), lcdMat);
  gaugeScreen.position.set(0, 0.032, 0.019);
  gaugeGroup.add(gaugeBody, gaugeScreen);
  group.add(gaugeGroup);

  // Mangueras flexibles roja y amarilla hacia el ventilador
  const makeHose = (xStart: number, xEnd: number, zBulge: number, mat: THREE.Material) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xStart, midBarY - 0.06, 0.055),
      new THREE.Vector3(xStart + 0.05, (midBarY + fanY + fanRadius) * 0.5, zBulge),
      new THREE.Vector3(xEnd, fanY + fanRadius * 0.78, 0.095),
    ]);
    const tube = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 16, 0.0055, 8, false)), mat);
    group.add(tube);
  };
  makeHose(gaugeX - 0.022, fanRadius * 0.35, 0.11, redTubeMat);
  makeHose(gaugeX + 0.018, fanRadius * 0.52, 0.125, yellowTubeMat);

  // 6. Franja sutil de despeje interior en el piso (lado -Z local apunta hacia el interior del recinto)
  const matDepth = 0.52;
  const zoneGeo = trackGeo(new THREE.PlaneGeometry(w, matDepth));
  zoneGeo.rotateX(-Math.PI / 2);
  const zoneMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#f43f5e',
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    })
  );
  const zoneMesh = new THREE.Mesh(zoneGeo, zoneMat);
  zoneMesh.position.set(0, 0.005, -matDepth / 2 - 0.02);
  zoneMesh.userData.ignoreRaycast = true;
  group.add(zoneMesh);

  const borderPts = [
    new THREE.Vector3(-w / 2, 0.007, -0.02),
    new THREE.Vector3(-w / 2, 0.007, -matDepth - 0.02),
    new THREE.Vector3(w / 2, 0.007, -matDepth - 0.02),
    new THREE.Vector3(w / 2, 0.007, -0.02),
  ];
  const borderGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(borderPts));
  const borderMat = trackMat(
    new THREE.LineDashedMaterial({
      color: '#e11d48',
      dashSize: 0.08,
      gapSize: 0.06,
      transparent: true,
      opacity: 0.65,
    })
  );
  const borderLine = new THREE.Line(borderGeo, borderMat);
  borderLine.computeLineDistances();
  borderLine.userData.ignoreRaycast = true;
  group.add(borderLine);

  // Con piso falso la puerta queda en alto: una tarima exterior evita que parezca flotar
  if (floorY > 0.02) {
    const stepH = floorY / scaleY;
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, stepH, 0.9)), jambMat);
    step.position.set(0, -stepH / 2, 0.45 + jambD / 2);
    step.receiveShadow = true;
    group.add(step);
  }

  // Marcar todos los meshes interactivos como puerta
  group.traverse((obj) => {
    if (!obj.userData.ignoreRaycast) {
      obj.userData.isDoor = true;
    }
  });

  // Posicionar y orientar de modo que +Z local apunte hacia el EXTERIOR del recinto
  let px = 0;
  let pz = 0;
  let rotY = 0;
  switch (door.wall) {
    case 'south':
      px = room.width / 2 + door.offset;
      pz = room.length;
      rotY = 0;
      break;
    case 'north':
      px = room.width / 2 + door.offset;
      pz = 0;
      rotY = Math.PI;
      break;
    case 'east':
      px = room.width;
      pz = room.length / 2 + door.offset;
      rotY = Math.PI / 2;
      break;
    case 'west':
      px = 0;
      pz = room.length / 2 + door.offset;
      rotY = -Math.PI / 2;
      break;
  }

  group.position.set(px, floorY, pz);
  group.scale.y = scaleY;
  group.rotation.y = rotY;

  const tagAnchor = new THREE.Vector3(px, floorY + door.height + 0.28, pz);
  const fanWorldPos = new THREE.Vector3(px, floorY + fanY * scaleY, pz);
  const fanOutNormal = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY)).normalize();

  return {
    group,
    rotor,
    tagAnchor,
    fanWorldPos,
    fanOutNormal,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
