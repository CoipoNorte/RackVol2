import * as THREE from 'three';
import { GasPhase, GasSimStatus, HoldModel, RoomConfig } from '../../types/rackvol';

const NOISE_GLSL = /* glsl */ `
float rvHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float rvNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(rvHash(i + vec3(0,0,0)), rvHash(i + vec3(1,0,0)), f.x),
      mix(rvHash(i + vec3(0,1,0)), rvHash(i + vec3(1,1,0)), f.x),
      f.y
    ),
    mix(
      mix(rvHash(i + vec3(0,0,1)), rvHash(i + vec3(1,0,1)), f.x),
      mix(rvHash(i + vec3(0,1,1)), rvHash(i + vec3(1,1,1)), f.x),
      f.y
    ),
    f.z
  );
}

float rvFbm(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 3; i++) {
    v += a * rvNoise(p);
    p = p * 2.07 + vec3(1.7, 9.2, 3.4);
    a *= 0.5;
  }
  return v;
}
`;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class InertGasSimulation {
  public readonly group = new THREE.Group();
  private active = false;
  private elapsed = 0;
  private room: RoomConfig;
  private nozzles: THREE.Vector3[] = [];
  private puffTexture: THREE.CanvasTexture;
  private dischargeTimeSec = 60;
  private initialConcPct = 44;
  private minimumConcPct = 34.3;
  private holdModel: HoldModel = 'continuous';
  private readonly demoHoldSeconds = 4.4;
  private readonly demoDissipationSeconds = 3.4;

  private shellMat: THREE.ShaderMaterial;
  private shellMesh: THREE.Mesh;

  private interfaceMat: THREE.ShaderMaterial;
  private interfaceMesh: THREE.Mesh;

  private strataGroup = new THREE.Group();
  private strataMats: THREE.ShaderMaterial[] = [];
  private strataMeshes: THREE.Mesh[] = [];
  private strataGeo: THREE.PlaneGeometry;

  private jetsGroup = new THREE.Group();
  private jetMat: THREE.ShaderMaterial;
  private jetGeo: THREE.ConeGeometry;

  private particleMat: THREE.ShaderMaterial;
  private particleGeo: THREE.BufferGeometry;
  private particles: THREE.Points;
  private readonly particleCount = 150;

  private lastReportedPhase: GasPhase = 'idle';
  private lastReportTime = 0;

  constructor(room: RoomConfig, puffTexture: THREE.CanvasTexture) {
    this.room = { ...room };
    this.puffTexture = puffTexture;
    this.group.name = 'inert-gas-simulation';
    this.group.visible = false;

    // 1. Envolvente volumétrica suave dentro del recinto (sin escribir profundidad)
    this.shellMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uTopY: { value: room.height },
        uBotY: { value: room.height },
        uProtectedY: { value: room.protectedHeight },
        uHoldGlow: { value: 0 },
        uDissolve: { value: 0 },
        uTint: { value: new THREE.Color('#0284c7') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vLocalUv;
        void main() {
          vLocalUv = position + 0.5;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uTopY;
        uniform float uBotY;
        uniform float uProtectedY;
        uniform float uHoldGlow;
        uniform float uDissolve;
        uniform vec3 uTint;
        varying vec3 vWorldPos;
        varying vec3 vLocalUv;
        ${NOISE_GLSL}

        void main() {
          if (uOpacity <= 0.002) discard;

          float n1 = rvFbm(vWorldPos * 0.68 + vec3(uTime * 0.14, uTime * 0.22, -uTime * 0.11));
          float n2 = rvFbm(vWorldPos * 1.35 + vec3(-uTime * 0.18, uTime * 0.09, uTime * 0.15));
          float cloud = mix(n1, n2, 0.35);

          float waveTop = (cloud - 0.5) * 0.22;
          float waveBot = (n2 - 0.5) * 0.28;

          float topMask = 1.0 - smoothstep(uTopY - 0.18 + waveTop, uTopY + 0.08 + waveTop, vWorldPos.y);
          float botMask = smoothstep(uBotY - 0.18 + waveBot, uBotY + 0.24 + waveBot, vWorldPos.y);
          float band = topMask * botMask;

          // Disipación orgánica por parches
          float dissMask = smoothstep(uDissolve * 0.85, uDissolve * 0.85 + 0.38, cloud + 0.18);

          // Realce sutil de la interfase superior en la altura protegida
          float ifaceDist = abs(vWorldPos.y - (uTopY + waveTop * 0.45));
          float ifaceRim = (1.0 - smoothstep(0.0, 0.16, ifaceDist)) * (0.45 + 0.55 * uHoldGlow);

          vec3 deepCol = uTint * 0.72;
          vec3 midCol  = mix(uTint, vec3(0.88, 0.95, 1.0), 0.28);
          vec3 mistCol = mix(uTint, vec3(1.0), 0.74);
          vec3 col = mix(deepCol, midCol, smoothstep(0.25, 0.72, cloud));
          col = mix(col, mistCol, ifaceRim * 0.55);

          // Ligeramente más denso hacia la franja protegida
          float alpha = band * dissMask * (0.14 + 0.18 * cloud + ifaceRim * 0.16) * uOpacity;
          if (alpha <= 0.003) discard;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.46));
        }
      `,
    });

    const shellGeo = new THREE.BoxGeometry(1, 1, 1);
    this.shellMesh = new THREE.Mesh(shellGeo, this.shellMat);
    this.shellMesh.renderOrder = 8;
    this.group.add(this.shellMesh);

    // 2. Plano de interfase superior del gas (muy claro al descender y retenerse en H. protegida)
    this.interfaceMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uDissolve: { value: 0 },
        uHoldGlow: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          float ripple = sin(uv.x * 9.0 + uTime * 1.4) * cos(uv.y * 8.0 - uTime * 1.1) * 0.025;
          p.z += ripple;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uDissolve;
        uniform float uHoldGlow;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        ${NOISE_GLSL}

        void main() {
          if (uOpacity <= 0.002) discard;
          float n = rvFbm(vec3(vWorldPos.x * 0.65 + uTime * 0.12, uTime * 0.08, vWorldPos.z * 0.65 - uTime * 0.1));
          float edgeX = min(vUv.x, 1.0 - vUv.x);
          float edgeY = min(vUv.y, 1.0 - vUv.y);
          float edge = min(edgeX, edgeY);
          float borderGlow = 1.0 - smoothstep(0.0, 0.06, edge);
          float diss = smoothstep(uDissolve * 0.85, uDissolve * 0.85 + 0.35, n + 0.2);

          vec3 baseCol = mix(vec3(0.03, 0.52, 0.82), vec3(0.62, 0.89, 1.0), n);
          vec3 rimCol = mix(vec3(0.22, 0.78, 0.98), vec3(0.10, 0.82, 0.72), uHoldGlow * 0.55);
          vec3 col = mix(baseCol, rimCol, borderGlow * 0.75);

          float alpha = (0.18 + 0.24 * n + borderGlow * 0.22) * diss * uOpacity;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.52));
        }
      `,
    });
    const ifaceGeo = new THREE.PlaneGeometry(1, 1, 18, 18);
    this.interfaceMesh = new THREE.Mesh(ifaceGeo, this.interfaceMat);
    this.interfaceMesh.rotation.x = -Math.PI / 2;
    this.interfaceMesh.renderOrder = 9;
    this.group.add(this.interfaceMesh);

    // 3. Estratos horizontales internos para dar profundidad volumétrica real al orbitar
    this.strataGeo = new THREE.PlaneGeometry(1, 1);
    const strataCount = 4;
    for (let i = 0; i < strataCount; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uSeed: { value: i * 3.7 + 1.1 },
          uDissolve: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uOpacity;
          uniform float uSeed;
          uniform float uDissolve;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          ${NOISE_GLSL}
          void main() {
            if (uOpacity <= 0.002) discard;
            float n = rvFbm(vec3(vWorldPos.x * 0.58 + uTime * 0.1 + uSeed, uSeed, vWorldPos.z * 0.58 - uTime * 0.09));
            float fade = smoothstep(0.0, 0.08, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
            float diss = smoothstep(uDissolve * 0.85, uDissolve * 0.85 + 0.35, n + 0.12);
            vec3 col = mix(vec3(0.04, 0.50, 0.80), vec3(0.72, 0.92, 1.0), n);
            float a = smoothstep(0.28, 0.78, n) * 0.24 * fade * diss * uOpacity;
            if (a <= 0.002) discard;
            gl_FragColor = vec4(col, a);
          }
        `,
      });
      const mesh = new THREE.Mesh(this.strataGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 7;
      this.strataMats.push(mat);
      this.strataMeshes.push(mesh);
      this.strataGroup.add(mesh);
    }
    this.group.add(this.strataGroup);

    // 4. Conos de descarga desde las boquillas del techo
    this.jetGeo = new THREE.ConeGeometry(0.95, 1.0, 24, 1, true);
    // Colocar el vértice del cono en y = 0 y abrir hacia abajo (y = -1)
    this.jetGeo.translate(0, -0.5, 0);
    this.jetMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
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
        uniform float uOpacity;
        varying vec2 vUv;
        ${NOISE_GLSL}
        void main() {
          if (uOpacity <= 0.002) discard;
          // vUv.y = 1 en la boquilla, 0 en la base del cono
          float n = rvFbm(vec3(vUv.x * 7.0, vUv.y * 4.5 + uTime * 3.2, uTime * 0.5));
          float vFade = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
          vec3 col = mix(vec3(0.02, 0.52, 0.86), vec3(0.82, 0.95, 1.0), vUv.y * 0.62 + n * 0.28);
          float a = vFade * (0.42 + 0.58 * n) * uOpacity;
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.76));
        }
      `,
    });
    this.group.add(this.jetsGroup);

    // 5. Partículas suaves de neblina (un solo draw call, animadas en GPU)
    this.particleGeo = new THREE.BufferGeometry();
    const seeds = new Float32Array(this.particleCount * 3);
    const meta = new Float32Array(this.particleCount * 3); // size, speed, phase
    let s = 9001;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < this.particleCount; i++) {
      seeds[i * 3 + 0] = 0.08 + rand() * 0.84;
      seeds[i * 3 + 1] = rand();
      seeds[i * 3 + 2] = 0.08 + rand() * 0.84;
      meta[i * 3 + 0] = 0.75 + rand() * 0.9;
      meta[i * 3 + 1] = 0.4 + rand() * 0.8;
      meta[i * 3 + 2] = rand() * Math.PI * 2;
    }
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    this.particleGeo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 3));

    this.particleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: this.puffTexture },
        uTime: { value: 0 },
        uRoom: { value: new THREE.Vector3(room.width, room.height, room.length) },
        uTopY: { value: room.height },
        uBotY: { value: room.height },
        uOpacity: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aMeta;
        uniform float uTime;
        uniform vec3 uRoom;
        uniform float uTopY;
        uniform float uBotY;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vTint;

        void main() {
          float sizeFactor = aMeta.x;
          float speed = aMeta.y;
          float phase = aMeta.z;

          float driftX = sin(uTime * 0.55 * speed + phase) * 0.28;
          float driftZ = cos(uTime * 0.48 * speed + phase * 1.3) * 0.28;

          float px = clamp(position.x * uRoom.x + driftX, 0.35, max(0.36, uRoom.x - 0.35));
          float pz = clamp(position.z * uRoom.z + driftZ, 0.35, max(0.36, uRoom.z - 0.35));

          float span = max(0.18, uTopY - uBotY);
          float yNorm = fract(position.y - uTime * 0.035 * speed);
          float py = clamp(uBotY + yNorm * span, 0.22, max(0.25, uRoom.y - 0.16));

          vec4 mvPos = modelViewMatrix * vec4(px, py, pz, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float dist = max(1.8, -mvPos.z);
          gl_PointSize = clamp((520.0 * sizeFactor * uPixelRatio) / dist, 16.0, 190.0);

          vAlpha = 0.65 + 0.35 * sin(uTime * 1.1 + phase);
          vTint = yNorm;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uOpacity;
        varying float vAlpha;
        varying float vTint;

        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.01 || uOpacity <= 0.002) discard;
          vec3 col = mix(vec3(0.06, 0.54, 0.84), vec3(0.68, 0.90, 1.0), vTint * 0.65);
          gl_FragColor = vec4(col, tex.a * vAlpha * uOpacity * 0.36);
        }
      `,
    });

    this.particles = new THREE.Points(this.particleGeo, this.particleMat);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 10;
    this.group.add(this.particles);

    this.configure(room, []);
  }

  public configure(room: RoomConfig, nozzles: THREE.Vector3[]): void {
    this.room = { ...room };
    this.nozzles = nozzles.map((n) => n.clone());

    const inset = 0.08;
    const w = Math.max(0.4, room.width - inset * 2);
    const h = Math.max(0.4, room.height - 0.06);
    const l = Math.max(0.4, room.length - inset * 2);

    this.shellMesh.scale.set(w, h, l);
    this.shellMesh.position.set(room.width / 2, h / 2 + 0.02, room.length / 2);
    this.shellMat.uniforms.uProtectedY.value = Math.min(room.protectedHeight, room.height);

    this.interfaceMesh.scale.set(w, l, 1);
    this.interfaceMesh.position.set(room.width / 2, room.height - 0.08, room.length / 2);

    for (const m of this.strataMeshes) {
      m.scale.set(w, l, 1);
      m.position.x = room.width / 2;
      m.position.z = room.length / 2;
    }

    this.particleMat.uniforms.uRoom.value.set(room.width, room.height, room.length);

    // Reconstruir conos de boquillas
    while (this.jetsGroup.children.length > 0) {
      this.jetsGroup.remove(this.jetsGroup.children[0]);
    }
    const jetLen = Math.max(0.9, Math.min(room.height * 0.72, 2.4));
    const jetRadiusScale = Math.max(0.65, Math.min(1.45, Math.min(room.width, room.length) * 0.2));
    for (const pos of this.nozzles) {
      const cone = new THREE.Mesh(this.jetGeo, this.jetMat);
      cone.position.set(pos.x, pos.y - 0.02, pos.z);
      cone.scale.set(jetRadiusScale, jetLen, jetRadiusScale);
      cone.renderOrder = 11;
      this.jetsGroup.add(cone);
    }
  }

  /**
   * Simulation controls affect the educational visualization, not the physical
   * discharge calculation or a certified FanTestic hold-time result.
   */
  public setScenario(opts: {
    dischargeTimeSec: number;
    initialConcPct: number;
    minimumConcPct: number;
    holdModel: HoldModel;
    accentColor?: string;
  }): void {
    this.dischargeTimeSec = Math.max(1, Math.min(600, opts.dischargeTimeSec));
    this.initialConcPct = Math.max(1, Math.min(90, opts.initialConcPct));
    this.minimumConcPct = Math.max(0.1, Math.min(this.initialConcPct, opts.minimumConcPct));
    this.holdModel = opts.holdModel;
    if (opts.accentColor) {
      this.shellMat.uniforms.uTint.value.set(opts.accentColor);
    }
  }

  public getScenario(): { dischargeTimeSec: number; holdModel: HoldModel } {
    return { dischargeTimeSec: this.dischargeTimeSec, holdModel: this.holdModel };
  }

  public start(): GasSimStatus {
    this.active = true;
    this.elapsed = 0;
    this.group.visible = true;
    this.lastReportedPhase = 'descending';
    this.lastReportTime = 0;
    this.applyVisuals(0);
    return this.getStatus();
  }

  public stop(): GasSimStatus {
    this.active = false;
    this.elapsed = 0;
    this.group.visible = false;
    this.lastReportedPhase = 'idle';
    return this.getStatus();
  }

  public isActive(): boolean {
    return this.active;
  }

  public getStatus(): GasSimStatus {
    if (!this.active) {
      return { phase: 'idle', progress: 0, phaseProgress: 0, elapsed: 0, duration: this.getTotalDuration() };
    }
    const t = this.elapsed;
    const descendEnd = this.getDescendEnd();
    const holdEnd = this.getHoldEnd();
    const totalDuration = this.getTotalDuration();
    let phase: GasPhase = 'descending';
    let phaseProgress = 0;
    if (t < descendEnd) {
      phase = 'descending';
      phaseProgress = t / descendEnd;
    } else if (t < holdEnd) {
      phase = 'holding';
      phaseProgress = (t - descendEnd) / (holdEnd - descendEnd);
    } else {
      phase = 'dissipating';
      phaseProgress = Math.min(1, (t - holdEnd) / (totalDuration - holdEnd));
    }
    return {
      phase,
      progress: Math.min(1, t / totalDuration),
      phaseProgress,
      elapsed: t,
      duration: totalDuration,
    };
  }

  private getDescendEnd(): number {
    // Time-compressed demonstration, with a visible response to the real design discharge time.
    return THREE.MathUtils.clamp(this.dischargeTimeSec / 18, 0.8, 5.0);
  }

  private getHoldEnd(): number {
    return this.getDescendEnd() + this.demoHoldSeconds;
  }

  private getTotalDuration(): number {
    return this.getHoldEnd() + this.demoDissipationSeconds;
  }

  public update(dt: number, onStatus?: (status: GasSimStatus) => void): void {
    if (!this.active) return;

    this.elapsed += Math.min(dt, 0.08);
    if (this.elapsed >= this.getTotalDuration()) {
      const done = this.stop();
      onStatus?.(done);
      return;
    }

    this.applyVisuals(this.elapsed);

    if (onStatus) {
      const status = this.getStatus();
      if (status.phase !== this.lastReportedPhase || this.elapsed - this.lastReportTime >= 0.08) {
        this.lastReportedPhase = status.phase;
        this.lastReportTime = this.elapsed;
        onStatus(status);
      }
    }
  }

  private applyVisuals(t: number): void {
    const H = this.room.height;
    const Hp = Math.max(0.4, Math.min(this.room.protectedHeight, H - 0.04));
    const descendEnd = this.getDescendEnd();
    const holdEnd = this.getHoldEnd();
    const totalDuration = this.getTotalDuration();
    // Mantener visibilidad clara tanto en halocarbonos (4–16 %) como en inertes (34–52 %)
    const refConc = this.initialConcPct < 25 ? 8 : 44;
    const concScale = THREE.MathUtils.clamp(this.initialConcPct / refConc, 0.72, 1.25);

    let topY = H - 0.06;
    let botY = H - 0.1;
    let opacity = 0;
    let jetOpacity = 0;
    let holdGlow = 0;
    let dissolve = 0;

    if (t < descendEnd) {
      const p = t / descendEnd;
      // Primero el frente inferior baja desde el techo hasta el piso; luego la capa superior se asienta en Hp
      const dropBot = smoothstep(0.0, 0.72, p);
      const settleTop = smoothstep(0.42, 1.0, p);
      botY = THREE.MathUtils.lerp(H - 0.12, 0.02, dropBot);
      topY = THREE.MathUtils.lerp(H - 0.04, Hp, settleTop);
      opacity = smoothstep(0.0, 0.24, p);
      jetOpacity = smoothstep(0.0, 0.12, p) * (1 - smoothstep(0.62, 0.96, p));
      holdGlow = smoothstep(0.75, 1.0, p) * 0.6;
      dissolve = 0;
    } else if (t < holdEnd) {
      const p = (t - descendEnd) / (holdEnd - descendEnd);
      const breathe = Math.sin(p * Math.PI * 4) * 0.025;
      botY = 0.02;
      jetOpacity = 0;
      if (this.holdModel === 'continuous') {
        // Uniform haze for the well-mixed scenario; deliberately no concentration boundary.
        topY = H - 0.06;
        opacity = 0.68 + 0.08 * Math.sin(p * Math.PI * 3);
        holdGlow = 0.12;
      } else {
        // Descending-interface visualization used for sharp/wide learning scenarios.
        topY = Math.min(H - 0.04, Hp + breathe);
        opacity = 1.0;
        holdGlow = 0.75 + 0.25 * Math.sin(p * Math.PI * 3);
      }
      dissolve = 0;
    } else {
      const p = (t - holdEnd) / (totalDuration - holdEnd);
      const ease = smoothstep(0.0, 1.0, p);
      // La interfase desciende lentamente mientras el gas se dispersa y desvanece
      botY = 0.02;
      topY =
        this.holdModel === 'continuous'
          ? THREE.MathUtils.lerp(H - 0.06, 0.02, ease)
          : THREE.MathUtils.lerp(Hp, Math.max(0.35, Hp * 0.42), ease);
      opacity = 1.0 - smoothstep(0.15, 1.0, p);
      jetOpacity = 0;
      holdGlow = (1 - ease) * 0.4;
      const reserveFraction = this.minimumConcPct / Math.max(1, this.initialConcPct);
      dissolve = ease * THREE.MathUtils.clamp(1.05 - reserveFraction * 0.1, 0.9, 1.05);
    }

    this.shellMat.uniforms.uTime.value = t;
    this.shellMat.uniforms.uOpacity.value = opacity * concScale;
    this.shellMat.uniforms.uTopY.value = topY;
    this.shellMat.uniforms.uBotY.value = botY;
    this.shellMat.uniforms.uProtectedY.value = Hp;
    this.shellMat.uniforms.uHoldGlow.value = holdGlow;
    this.shellMat.uniforms.uDissolve.value = dissolve;

    this.interfaceMesh.position.y = Math.max(0.06, topY);
    this.interfaceMat.uniforms.uTime.value = t;
    this.interfaceMat.uniforms.uOpacity.value =
      this.holdModel === 'continuous' && t >= descendEnd
        ? 0
        : opacity * concScale * (0.72 + 0.28 * holdGlow);
    this.interfaceMat.uniforms.uDissolve.value = dissolve;
    this.interfaceMat.uniforms.uHoldGlow.value = holdGlow;

    const span = Math.max(0.1, topY - botY);
    const count = this.strataMeshes.length;
    for (let i = 0; i < count; i++) {
      const frac = (i + 0.65) / (count + 0.4);
      const y = botY + span * frac;
      this.strataMeshes[i].position.y = Math.max(0.08, Math.min(H - 0.08, y));
      this.strataMeshes[i].visible = span > 0.25 && opacity > 0.01;
      this.strataMats[i].uniforms.uTime.value = t;
      const strataOpacity = this.holdModel === 'continuous' && t >= descendEnd ? 0.28 : 0.85;
      this.strataMats[i].uniforms.uOpacity.value = opacity * concScale * strataOpacity;
      this.strataMats[i].uniforms.uDissolve.value = dissolve;
    }

    this.jetsGroup.visible = jetOpacity > 0.005;
    this.jetMat.uniforms.uTime.value = t;
    this.jetMat.uniforms.uOpacity.value = jetOpacity;

    this.particleMat.uniforms.uTime.value = t;
    this.particleMat.uniforms.uTopY.value = topY;
    this.particleMat.uniforms.uBotY.value = botY;
    this.particleMat.uniforms.uOpacity.value = opacity * concScale * (1 - dissolve * 0.45);
  }

  public dispose(): void {
    this.shellMesh.geometry.dispose();
    this.shellMat.dispose();
    this.interfaceMesh.geometry.dispose();
    this.interfaceMat.dispose();
    this.strataGeo.dispose();
    for (const m of this.strataMats) m.dispose();
    this.jetGeo.dispose();
    this.jetMat.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
  }
}
