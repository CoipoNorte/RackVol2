import * as THREE from 'three';
import { AirflowMode, RoomConfig } from '../../types/rackvol';

interface StreamPath {
  curve: THREE.CatmullRomCurve3;
  isExterior: boolean;
}

interface TravelingChevron {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  offset: number;
  speedMul: number;
  isExterior: boolean;
}

interface LeakRing {
  mesh: THREE.Mesh;
  phase: number;
  baseScale: number;
  isLower: boolean;
  /** Tamaño ya dado por el caudal real; no se escala con F. */
  fixedScale: boolean;
  normal: THREE.Vector3;
  basePos: THREE.Vector3;
}

/** Fuga real del recinto con su parte del caudal (0..1). */
export interface AirflowLeak {
  position: THREE.Vector3;
  /** Normal hacia el interior. */
  inward: THREE.Vector3;
  share: number;
}

export interface AirflowLeakSet {
  leaks: AirflowLeak[];
  /** Parte del caudal que cruza por fuga difusa, sin ubicación conocida. */
  diffuseShare: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Simulación visual 3D de flujo de aire para pruebas Fan Test Integrity:
 * - 'pressurize' (+Pa): el ventilador amarillo impulsa aire HACIA ADENTRO; las líneas de
 *   corriente y flechas salen por las juntas/esquinas de la envolvente hacia el exterior.
 * - 'depressurize' (-Pa): el ventilador amarillo extrae aire HACIA AFUERA; el aire entra
 *   por infiltración desde las juntas/esquinas y converge hacia el ventilador.
 */
export class AirflowSimulation {
  public readonly group = new THREE.Group();
  private mode: AirflowMode = 'idle';
  private time = 0;
  private intensity = 1.0; // escala visual según ΔP y ELA
  private lowerLeakageFraction = 0.5;

  private paths: StreamPath[] = [];
  private chevrons: TravelingChevron[] = [];
  private leakRings: LeakRing[] = [];
  /** Null: sin inventario, se usan puntos representativos. */
  private leakSet: AirflowLeakSet | null = null;
  private fanPos = new THREE.Vector3();
  private fanOut = new THREE.Vector3(0, 0, 1);

  private disposables: Array<{ dispose: () => void }> = [];
  private chevronGeo: THREE.ConeGeometry;
  private chevronMat: THREE.MeshBasicMaterial;
  private lineMat: THREE.LineBasicMaterial;
  private extLineMat: THREE.LineBasicMaterial;
  private ringGeo: THREE.RingGeometry;
  private ringMat: THREE.MeshBasicMaterial;
  private plumeGeo: THREE.ConeGeometry;
  private plumeMat: THREE.ShaderMaterial;
  private plumeMesh: THREE.Mesh;

  private particleGeo: THREE.BufferGeometry;
  private particleMat: THREE.ShaderMaterial;
  private particles: THREE.Points;
  private readonly particleCount = 160;
  private particleMeta: Float32Array;
  private particlePathIdx: Uint16Array;
  private particlePositions: Float32Array;

  private tmpPos = new THREE.Vector3();
  private tmpTan = new THREE.Vector3();

  private shellGeo: THREE.BoxGeometry;
  private shellMat: THREE.MeshBasicMaterial;
  private shellMesh: THREE.Mesh;

  constructor(room: RoomConfig, fanWorldPos: THREE.Vector3, fanOutNormal: THREE.Vector3) {
    this.group.name = 'airflow-simulation';
    this.group.visible = false;

    this.chevronGeo = new THREE.ConeGeometry(0.068, 0.22, 10);
    this.chevronMat = new THREE.MeshBasicMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.92,
    });
    this.lineMat = new THREE.LineBasicMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.extLineMat = new THREE.LineBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.ringGeo = new THREE.RingGeometry(0.11, 0.165, 24);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Pluma aerodinámica saliendo o entrando en el ventilador amarillo
    this.plumeGeo = new THREE.ConeGeometry(0.55, 2.2, 24, 1, true);
    this.plumeGeo.translate(0, -1.1, 0);
    this.plumeGeo.rotateX(Math.PI / 2); // punta en origen, base hacia -Z por defecto -> ajustamos luego
    this.plumeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#0ea5e9') },
        uDir: { value: 1.0 },
        uAlpha: { value: 0.45 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uDir;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float wave = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 9.0 * uDir);
          float stripes = 0.45 + 0.55 * wave;
          float fade = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
          float a = fade * stripes * uAlpha;
          if (a <= 0.01) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    this.plumeMesh = new THREE.Mesh(this.plumeGeo, this.plumeMat);
    this.plumeMesh.renderOrder = 8;
    this.group.add(this.plumeMesh);

    // Envolvente sutil que indica presión positiva (+Pa) o negativa (-Pa)
    this.shellGeo = new THREE.BoxGeometry(1, 1, 1);
    this.shellMat = new THREE.MeshBasicMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shellMesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    this.shellMesh.renderOrder = 6;
    this.group.add(this.shellMesh);

    // Partículas de flujo en un solo draw call
    this.particlePositions = new Float32Array(this.particleCount * 3);
    this.particleMeta = new Float32Array(this.particleCount * 2); // offset, speedMul
    this.particlePathIdx = new Uint16Array(this.particleCount);
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color('#38bdf8') },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        uniform float uPixelRatio;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((58.0 * uPixelRatio) / max(1.8, -mv.z), 4.0, 14.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.08, d) * 0.92;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    this.particles = new THREE.Points(this.particleGeo, this.particleMat);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 12;
    this.group.add(this.particles);

    this.configure(room, fanWorldPos, fanOutNormal);
  }

  public setMode(mode: AirflowMode): void {
    this.mode = mode;
    this.group.visible = mode !== 'idle';
    if (mode === 'pressurize') {
      // Cian luminoso interior + borde ámbar-dorado de presión positiva (+Pa)
      this.chevronMat.color.set('#0ea5e9');
      this.lineMat.color.set('#38bdf8');
      this.extLineMat.color.set('#f59e0b');
      this.ringMat.color.set('#f59e0b');
      this.plumeMat.uniforms.uColor.value.set('#38bdf8');
      this.plumeMat.uniforms.uDir.value = 1.0;
      this.particleMat.uniforms.uColor.value.set('#0ea5e9');
      this.shellMat.color.set('#0ea5e9');
      this.shellMat.opacity = 0.04;
      this.updatePlumeOrientation();
    } else if (mode === 'depressurize') {
      // Fucsia/Violeta de succión negativa (-Pa)
      this.chevronMat.color.set('#a855f7');
      this.lineMat.color.set('#c084fc');
      this.extLineMat.color.set('#e11d48');
      this.ringMat.color.set('#a855f7');
      this.plumeMat.uniforms.uColor.value.set('#f43f5e');
      this.plumeMat.uniforms.uDir.value = 1.0;
      this.particleMat.uniforms.uColor.value.set('#c084fc');
      this.shellMat.color.set('#9333ea');
      this.shellMat.opacity = 0.05;
      this.updatePlumeOrientation();
    }
  }

  public setIntensity(targetPressurePa: number, elaCm2: number, lowerLeakageFraction = 0.5): void {
    // Escala entre 0.55 y 2.2 para reflejar visualmente ΔP y nivel de fugas (ELA)
    if (targetPressurePa <= 0) {
      // Sin ΔP no hay flujo: solo quedan las trayectorias quietas.
      this.intensity = 0;
      return;
    }
    const pFactor = Math.max(0.12, Math.min(1.6, targetPressurePa / 50));
    const elaFactor = Math.max(0.6, Math.min(1.5, Math.sqrt(elaCm2 / 260)));
    this.intensity = pFactor * elaFactor;
    this.lowerLeakageFraction = Math.max(0.15, Math.min(0.5, lowerLeakageFraction));
  }

  /** Usa las fugas inventariadas como trayectorias (null = puntos representativos). */
  public setLeakSet(leakSet: AirflowLeakSet | null, room: RoomConfig): void {
    this.leakSet = leakSet;
    this.configure(room, this.fanPos.clone(), this.fanOut.clone());
  }

  public getMode(): AirflowMode {
    return this.mode;
  }

  public configure(room: RoomConfig, fanWorldPos: THREE.Vector3, fanOutNormal: THREE.Vector3): void {
    this.fanPos.copy(fanWorldPos);
    this.fanOut.copy(fanOutNormal).normalize();

    // Limpiar elementos geométricos anteriores
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    for (const ch of this.chevrons) this.group.remove(ch.mesh);
    this.chevrons = [];
    for (const lr of this.leakRings) this.group.remove(lr.mesh);
    this.leakRings = [];
    // Quitar líneas previas manteniendo plume, shell y particles
    const keep = new Set<THREE.Object3D>([this.plumeMesh, this.shellMesh, this.particles]);
    for (let i = this.group.children.length - 1; i >= 0; i--) {
      const child = this.group.children[i];
      if (!keep.has(child)) this.group.remove(child);
    }

    const W = room.width;
    const L = room.length;
    const H = room.height;
    const center = new THREE.Vector3(W / 2, H * 0.52, L / 2);

    this.shellMesh.scale.set(W - 0.08, H - 0.08, L - 0.08);
    this.shellMesh.position.set(W / 2, H / 2, L / 2);

    // Puntos representativos de fuga típica en envolvente (esquinas superiores/inferiores y pasamuros)
    const genericPoints: Array<{ pos: THREE.Vector3; normal: THREE.Vector3 }> = [
      { pos: new THREE.Vector3(0.08, H - 0.25, 0.08), normal: new THREE.Vector3(1, 0, 1).normalize() },
      { pos: new THREE.Vector3(W - 0.08, H - 0.25, 0.08), normal: new THREE.Vector3(-1, 0, 1).normalize() },
      { pos: new THREE.Vector3(0.08, H - 0.25, L - 0.08), normal: new THREE.Vector3(1, 0, -1).normalize() },
      { pos: new THREE.Vector3(W - 0.08, H - 0.25, L - 0.08), normal: new THREE.Vector3(-1, 0, -1).normalize() },
      { pos: new THREE.Vector3(W * 0.5, H - 0.18, 0.08), normal: new THREE.Vector3(0, 0, 1) },
      { pos: new THREE.Vector3(W * 0.5, H - 0.18, L - 0.08), normal: new THREE.Vector3(0, 0, -1) },
      { pos: new THREE.Vector3(0.08, H * 0.45, L * 0.5), normal: new THREE.Vector3(1, 0, 0) },
      { pos: new THREE.Vector3(W - 0.08, H * 0.45, L * 0.5), normal: new THREE.Vector3(-1, 0, 0) },
      { pos: new THREE.Vector3(W * 0.28, 0.22, 0.08), normal: new THREE.Vector3(0, 0, 1) },
      { pos: new THREE.Vector3(W * 0.72, 0.22, 0.08), normal: new THREE.Vector3(0, 0, 1) },
      { pos: new THREE.Vector3(0.08, 0.22, L * 0.28), normal: new THREE.Vector3(1, 0, 0) },
      { pos: new THREE.Vector3(W - 0.08, 0.22, L * 0.72), normal: new THREE.Vector3(-1, 0, 0) },
    ];

    // Filtrar los puntos que queden justo encima del ventilador para que las curvas sean limpias
    const clearPoints = genericPoints.filter((lp) => lp.pos.distanceTo(this.fanPos) > 1.35);
    const generic = (points: typeof genericPoints, share: number) =>
      points.map((p) => ({ ...p, share: share / Math.max(1, points.length), real: false }));
    const filteredLeaks = this.leakSet
      ? [
          ...this.leakSet.leaks
            .filter((l) => l.share > 0)
            .map((l) => ({ pos: l.position, normal: l.inward, share: l.share, real: true })),
          ...(this.leakSet.diffuseShare > 0.01
            ? generic(clearPoints.filter((_, i) => i % 2 === 0), this.leakSet.diffuseShare)
            : []),
        ]
      : generic(clearPoints, 1);
    const pathShares: number[] = [];

    this.paths = [];
    const fanInside = this.fanPos.clone().addScaledVector(this.fanOut, -0.35);
    const fanOutside = this.fanPos.clone().addScaledVector(this.fanOut, 2.35);
    const fanMidRoom = fanInside.clone().lerp(center, 0.48);

    // 1. Curvas interiores: fanInside -> leakPoints (en presurizar) o inverso (en despresurizar)
    filteredLeaks.forEach((lp, idx) => {
      const midA = fanMidRoom.clone();
      midA.y = THREE.MathUtils.lerp(fanInside.y, lp.pos.y, 0.48) + (idx % 2 === 0 ? 0.35 : -0.15);
      const midB = lp.pos.clone().lerp(center, 0.35);
      const points = [fanInside, midA, midB, lp.pos];
      if (lp.real) {
        // Atravesar la envolvente: el chorro continúa al exterior (bajo el piso apenas se insinúa).
        points.push(lp.pos.clone().addScaledVector(lp.normal, lp.normal.y > 0.5 ? -0.12 : -0.95));
      }
      const curve = new THREE.CatmullRomCurve3(points);
      this.paths.push({ curve, isExterior: false });
      pathShares.push(lp.share);

      const pts = curve.getPoints(28);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      this.disposables.push(geo);
      const line = new THREE.Line(geo, this.lineMat);
      line.renderOrder = 7;
      this.group.add(line);

      // Flechas viajando por cada curva: más y mayores donde pasa más aire
      const chevronCount = !this.leakSet ? 2 : lp.share >= 0.25 ? 3 : lp.share >= 0.1 ? 2 : 1;
      for (let c = 0; c < chevronCount; c++) {
        const mesh = new THREE.Mesh(this.chevronGeo, this.chevronMat);
        if (this.leakSet) mesh.scale.setScalar(Math.min(1.5, 0.55 + Math.sqrt(lp.share) * 1.3));
        mesh.renderOrder = 11;
        this.group.add(mesh);
        this.chevrons.push({
          mesh,
          curve,
          offset: (c / chevronCount + idx * 0.13) % 1,
          speedMul: 0.78 + (idx % 3) * 0.14,
          isExterior: false,
        });
      }

      // Anillo pulsante de fuga / infiltración en la pared
      const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
      ring.position.copy(lp.pos);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), lp.normal);
      ring.renderOrder = 8;
      this.group.add(ring);
      this.leakRings.push({
        mesh: ring,
        phase: idx * 0.55,
        baseScale: this.leakSet
          ? Math.min(2.2, 0.5 + Math.sqrt(lp.share) * 2.2)
          : lp.pos.y < 0.5
            ? 0.9
            : 1.05,
        fixedScale: this.leakSet !== null,
        isLower: lp.pos.y < H * 0.4,
        normal: lp.normal.clone(),
        basePos: lp.pos.clone(),
      });
    });

    // 2. Curvas exteriores del ventilador (entrada en presurizar / escape en despresurizar)
    const sideAxis = new THREE.Vector3(-this.fanOut.z, 0, this.fanOut.x).normalize();
    for (let i = -2; i <= 2; i++) {
      const spread = i * 0.28;
      const pOuter = fanOutside
        .clone()
        .addScaledVector(sideAxis, spread * 1.45)
        .add(new THREE.Vector3(0, (i % 2 === 0 ? 0.12 : -0.1) + Math.abs(i) * 0.08, 0));
      const pMid = this.fanPos
        .clone()
        .addScaledVector(this.fanOut, 1.1)
        .addScaledVector(sideAxis, spread * 0.7);
      const pDoor = this.fanPos.clone().addScaledVector(this.fanOut, 0.16);
      const extCurve = new THREE.CatmullRomCurve3([pOuter, pMid, pDoor]);
      this.paths.push({ curve: extCurve, isExterior: true });

      const geo = new THREE.BufferGeometry().setFromPoints(extCurve.getPoints(18));
      this.disposables.push(geo);
      const line = new THREE.Line(geo, this.extLineMat);
      line.renderOrder = 7;
      this.group.add(line);

      const mesh = new THREE.Mesh(this.chevronGeo, this.chevronMat);
      mesh.scale.setScalar(1.08);
      mesh.renderOrder = 11;
      this.group.add(mesh);
      this.chevrons.push({
        mesh,
        curve: extCurve,
        offset: (i + 2) * 0.2,
        speedMul: 1.35,
        isExterior: true,
      });
    }

    // Asignar partículas a las trayectorias de forma determinista
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const pathLen = Math.max(1, this.paths.length);
    // Con fugas reales, las partículas se reparten según el caudal de cada una.
    const fanPaths = pathLen - pathShares.length;
    const shareSum = pathShares.reduce((a, b) => a + b, 0);
    const interiorCount = shareSum > 0 ? Math.floor(this.particleCount * 0.8) : 0;
    let cursor = 0;
    let cumulative = pathShares[0] ?? 0;
    for (let i = 0; i < this.particleCount; i++) {
      if (!this.leakSet) {
        this.particlePathIdx[i] = i % pathLen;
      } else if (i < interiorCount) {
        const target = ((i + 0.5) / interiorCount) * shareSum;
        while (cumulative < target && cursor < pathShares.length - 1) {
          cursor += 1;
          cumulative += pathShares[cursor];
        }
        this.particlePathIdx[i] = cursor;
      } else {
        this.particlePathIdx[i] = pathShares.length + (i % Math.max(1, fanPaths));
      }
      this.particleMeta[i * 2 + 0] = rand();
      this.particleMeta[i * 2 + 1] = 0.65 + rand() * 0.75;
    }

    this.updatePlumeOrientation();
  }

  private updatePlumeOrientation(): void {
    const dir = new THREE.Vector3();
    if (this.mode === 'pressurize') {
      // Pluma saliendo hacia el interior (-fanOut) desde el ventilador
      dir.copy(this.fanOut).negate();
      this.plumeMesh.position.copy(this.fanPos).addScaledVector(this.fanOut, -0.1);
    } else {
      // Pluma de extracción saliendo hacia el exterior (+fanOut)
      dir.copy(this.fanOut);
      this.plumeMesh.position.copy(this.fanPos).addScaledVector(this.fanOut, 0.1);
    }
    this.plumeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
  }

  public update(dt: number): void {
    if (this.mode === 'idle') return;
    const step = Math.min(dt, 0.05) * this.intensity;
    this.time += step;

    const isPressurize = this.mode === 'pressurize';
    this.plumeMat.uniforms.uTime.value = this.time;
    this.plumeMat.uniforms.uAlpha.value = 0.28 + 0.14 * Math.sin(this.time * 2.6);

    // Pulso de presión en envolvente
    const baseOp = isPressurize ? 0.038 : 0.048;
    this.shellMat.opacity = baseOp + 0.016 * Math.sin(this.time * 2.2);

    // Mover flechas direccionales por cada línea de corriente
    for (const ch of this.chevrons) {
      const raw = (this.time * 0.42 * ch.speedMul + ch.offset) % 1;
      const t = isPressurize ? raw : 1 - raw;
      ch.curve.getPointAt(Math.max(0.01, Math.min(0.99, t)), this.tmpPos);
      ch.curve.getTangentAt(Math.max(0.01, Math.min(0.99, t)), this.tmpTan);
      if (!isPressurize) this.tmpTan.negate();
      ch.mesh.position.copy(this.tmpPos);
      ch.mesh.quaternion.setFromUnitVectors(UP, this.tmpTan.normalize());
    }

    // Pulsar anillos en juntas / puntos de fuga (escalados según la fracción baja F vs superior 1-F)
    const lowerGain = 0.55 + (this.lowerLeakageFraction / 0.5) * 0.65;
    const upperGain = 0.55 + ((1 - this.lowerLeakageFraction) / 0.5) * 0.65;
    for (const lr of this.leakRings) {
      const raw = (this.time * 0.9 + lr.phase) % 1;
      const p = isPressurize ? raw : 1 - raw;
      const fScale = lr.fixedScale ? 1 : lr.isLower ? lowerGain : upperGain;
      const s = lr.baseScale * fScale * (0.62 + p * 0.92);
      lr.mesh.scale.setScalar(s);
      // Leve desplazamiento a lo largo de la normal para indicar dirección de fuga/infiltración
      const push = isPressurize ? -p * 0.14 : (1 - p) * 0.14;
      lr.mesh.position.copy(lr.basePos).addScaledVector(lr.normal, push);
    }

    // Mover partículas GPU en lote
    const posAttr = this.particleGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.particleCount; i++) {
      const pIdx = this.particlePathIdx[i];
      const path = this.paths[pIdx];
      if (!path) continue;
      const raw = (this.time * 0.36 * this.particleMeta[i * 2 + 1] + this.particleMeta[i * 2 + 0]) % 1;
      const t = isPressurize ? raw : 1 - raw;
      path.curve.getPointAt(Math.max(0.005, Math.min(0.995, t)), this.tmpPos);
      posAttr.setXYZ(i, this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
    }
    posAttr.needsUpdate = true;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.chevronGeo.dispose();
    this.chevronMat.dispose();
    this.lineMat.dispose();
    this.extLineMat.dispose();
    this.ringGeo.dispose();
    this.ringMat.dispose();
    this.plumeGeo.dispose();
    this.plumeMat.dispose();
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
  }
}
