import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import {
  AirflowMode,
  createDefaultRoomFeatures,
  DoorConfig,
  GasSimStatus,
  HoldModel,
  RackItem,
  RoomConfig,
  RoomFeaturesConfig,
  RoomObject,
  ThemeMode,
  WallSide,
} from '../types/rackvol';
import {
  clampDoorToRoom,
  computePlacementGuides,
  PlacementGuide,
  resolveRackDragPosition,
  Vec2,
} from '../utils/rackLayout';
import {
  computeObjectPlacementGuides,
  resolveObjectDragPosition,
} from '../utils/objectGeometry';
import {
  computeRoomFeatureSummary,
  fitDoorToRoom,
  getLeakAnchor,
  RoomFeatureSummary,
} from '../utils/roomFeatures';
import { AirflowLeakSet, AirflowSimulation } from './builders/airflowSim';
import {
  buildRoomAnnotations,
  buildTallestRackAnnotation,
  DisposableGroup,
} from './builders/annotations';
import { BlowerDoorRig, buildBlowerDoor } from './builders/blowerDoor';
import { InertGasSimulation } from './builders/inertGasSim';
import {
  buildRackVisual,
  createRackMaterialPool,
  getRackSignature,
  RackMaterialPool,
  RackVisual,
} from './builders/rackMesh';
import {
  buildObjectVisual,
  getObjectVisualSignature,
  ObjectVisual,
} from './builders/roomObjects';
import {
  buildRoomStructure,
  RoomStructureMeshes,
  updateRoomStructureVisibility,
} from './builders/roomStructure';
import {
  BlowerClothTextures,
  createBlowerClothTextures,
  createMistPuffTexture,
  createRaisedFloorTextures,
  createRackSharedTextures,
  createSoftShadowTexture,
  RackSharedTextures,
  RaisedFloorTextures,
} from './textures';

export interface RackDragInfo {
  rackId: string;
  x: number;
  z: number;
  rotation: number;
  blocked: boolean;
  snapping: boolean;
}

export interface ObjectDragInfo {
  objectId: string;
  x: number;
  z: number;
  rotation: number;
  blocked: boolean;
  snapping: boolean;
}

export interface SceneCallbacks {
  onRackClick: (rackId: string) => void;
  onRackSelect: (rackId: string | null) => void;
  onRackMoveEnd: (rackId: string, x: number, z: number) => void;
  onRackDrag?: (info: RackDragInfo | null) => void;
  onDoorClick: () => void;
  onGasStatus: (status: GasSimStatus) => void;
  /** Selección de un objeto (clic corto, inicio de arrastre o fondo para deseleccionar). */
  onObjectSelect?: (objectId: string | null) => void;
  /** Doble clic sobre un objeto: abre su edición numérica. */
  onObjectOpen?: (objectId: string) => void;
  /** Fin de arrastre válido de un objeto. */
  onObjectMoveEnd?: (objectId: string, x: number, z: number) => void;
  onObjectDrag?: (info: ObjectDragInfo | null) => void;
}

export type CameraPreset = 'iso' | 'top';

interface DragState {
  rackId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  dragging: boolean;
  grabOffset: Vec2;
  lastValid: Vec2;
  blocked: boolean;
}

interface ObjectDragState {
  objectId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  dragging: boolean;
  grabOffset: Vec2;
  lastValid: Vec2;
  blocked: boolean;
}

export class RackVolScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private labelRenderer: CSS2DRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private keyLight: THREE.DirectionalLight;
  private studioGrid: THREE.GridHelper;
  private studioFloor: THREE.Mesh;
  private nozzlesGroup: THREE.Group | null = null;

  // Texturas y materiales compartidos
  private floorTex: RaisedFloorTextures;
  private rackTex: RackSharedTextures;
  private clothTex: BlowerClothTextures;
  private mistTex: THREE.CanvasTexture;
  private shadowTex: THREE.CanvasTexture;
  private rackPool: RackMaterialPool;

  // Grupos dinámicos
  private roomGroup = new THREE.Group();
  private roomDisposables: Array<{ dispose: () => void }> = [];
  private wallGlassMats: Record<WallSide, THREE.MeshStandardMaterial>;
  private protectedBandMat: THREE.ShaderMaterial;

  private doorRig: BlowerDoorRig | null = null;
  private racksGroup = new THREE.Group();
  private rackVisuals = new Map<string, RackVisual>();
  private objectsGroup = new THREE.Group();
  private objectVisuals = new Map<string, ObjectVisual>();

  private roomAnnotations: DisposableGroup | null = null;
  private tallestAnnotation: DisposableGroup | null = null;
  private annotationsVisible = true;

  private gasSim: InertGasSimulation;
  private airflowSim: AirflowSimulation;
  private airflowMode: AirflowMode = 'idle';
  private airflowLeakFlow: {
    shares: { id: string; share: number }[];
    diffuseShare: number;
  } | null = null;

  // Apariencia / Tema
  private theme: ThemeMode = 'light';
  private showGrid = true;
  private showNozzles = true;
  private glassOpacityScale = 1.0;

  // Estado sincronizado
  private room: RoomConfig;
  private door: DoorConfig;
  private features: RoomFeaturesConfig = createDefaultRoomFeatures();
  private structureSummary: RoomFeatureSummary | null = null;
  private racks: RackItem[] = [];
  private objects: RoomObject[] = [];
  private selectedRackId: string | null = null;
  private hoveredRackId: string | null = null;
  private selectedObjectId: string | null = null;
  private hoveredObjectId: string | null = null;
  private tallestRackId: string | null = null;
  private tallestTiedCount = 0;
  private roomSig = '';
  private tallestSig = '';
  private featuresSig = '';
  private showRaisedFloor = true;
  private showFalseCeiling = true;
  private showWindows = true;
  private showLeaks = true;
  private showHvac = true;
  private showPrv = true;
  private showObjects = true;

  // Estructura del recinto (cielo falso, piso falso)
  private roomStructure: RoomStructureMeshes | null = null;

  // Posicionamiento: snap y guías de alineación
  private snapEnabled = true;
  private snapStepM = 0.05;
  private showGuides = true;
  private guideLine: THREE.LineSegments | null = null;
  private guidePositions = new Float32Array(16 * 2 * 3);

  // Interacción
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hitPoint = new THREE.Vector3();
  private dragState: DragState | null = null;
  private objectDragState: ObjectDragState | null = null;
  private doorPointerDown: { x: number; y: number; id: number } | null = null;
  private bgPointerDown: { x: number; y: number; id: number } | null = null;

  // Transición suave de cámara
  private camTween: {
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    t: number;
    duration: number;
  } | null = null;

  private resizeObserver: ResizeObserver;
  private rafId = 0;
  private lastTime = performance.now();
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialRoom: RoomConfig,
    initialDoor: DoorConfig,
    initialRacks: RackItem[],
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.room = { ...initialRoom };
    this.door = { ...initialDoor };

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    // Renderer WebGL optimizado
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Renderer de etiquetas 2D nítidas (cotas, ejes y puntos cardinales)
    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(width, height);
    this.labelRenderer.domElement.className = 'rv-label-layer';
    container.appendChild(this.labelRenderer.domElement);

    // Escena de estudio arquitectónico luminoso
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#e4ebf2');
    this.scene.fog = new THREE.Fog('#e4ebf2', 24, 68);

    // Entorno IBL limpio para reflejos realistas en aluminio, tela alumínica y racks
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.52;

    // Cámara
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 180);

    // Controles de órbita suaves y seguros
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.482;
    this.controls.minPolarAngle = 0.05;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 58;
    this.controls.addEventListener('start', () => {
      this.camTween = null;
    });

    // Iluminación de estudio arquitectónico (clave + relleno hemisférico + contraluz suave)
    this.hemiLight = new THREE.HemisphereLight('#f8fafc', '#94a3b8', 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fffdf8', 1.65);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 55;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight('#bae6fd', 0.55);
    this.rimLight.position.set(14, 10, -12);
    this.scene.add(this.rimLight);

    // Plano y retícula de estudio bajo el zócalo del terrario
    const studioFloorGeo = new THREE.PlaneGeometry(180, 180);
    studioFloorGeo.rotateX(-Math.PI / 2);
    const studioFloorMat = new THREE.MeshStandardMaterial({
      color: '#e2e9f1',
      roughness: 0.96,
      metalness: 0,
    });
    this.studioFloor = new THREE.Mesh(studioFloorGeo, studioFloorMat);
    this.studioFloor.position.y = -0.125;
    this.studioFloor.receiveShadow = true;
    this.scene.add(this.studioFloor);

    this.studioGrid = new THREE.GridHelper(72, 72, '#bcc9d8', '#d4dde7');
    this.studioGrid.position.y = -0.12;
    const gridMats = Array.isArray(this.studioGrid.material)
      ? this.studioGrid.material
      : [this.studioGrid.material];
    for (const gm of gridMats) {
      gm.transparent = true;
      gm.opacity = 0.36;
    }
    this.scene.add(this.studioGrid);

    // Texturas procedurales compartidas
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.floorTex = createRaisedFloorTextures(maxAniso);
    this.rackTex = createRackSharedTextures(maxAniso);
    this.clothTex = createBlowerClothTextures(maxAniso);
    this.mistTex = createMistPuffTexture();
    this.shadowTex = createSoftShadowTexture();
    this.rackPool = createRackMaterialPool(this.rackTex);

    // Materiales de vidrio por pared (opacidad adaptativa según ángulo de cámara)
    const makeGlass = () =>
      new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        metalness: 0.08,
        roughness: 0.1,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    this.wallGlassMats = {
      north: makeGlass(),
      south: makeGlass(),
      east: makeGlass(),
      west: makeGlass(),
    };

    // Shader distintivo para la franja perimetral de Altura protegida (0 -> Hp)
    this.protectedBandMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color('#059669') },
        uTopColor: { value: new THREE.Color('#10b981') },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uTopColor;
        varying vec2 vUv;
        void main() {
          float grad = mix(0.035, 0.165, pow(vUv.y, 1.35));
          float topStripe = smoothstep(0.965, 0.992, vUv.y) * 0.42;
          // Sutil rayado diagonal técnico cerca del borde superior
          float diag = step(0.55, fract((vUv.x * 26.0 + vUv.y * 10.0)));
          float hatch = smoothstep(0.86, 0.97, vUv.y) * diag * 0.06;
          vec3 col = mix(uColor, uTopColor, smoothstep(0.7, 1.0, vUv.y));
          gl_FragColor = vec4(col, grad + topStripe + hatch);
        }
      `,
    });

    this.scene.add(this.roomGroup);
    this.scene.add(this.racksGroup);
    this.scene.add(this.objectsGroup);

    // Guías de alineación durante arrastre (líneas en el piso terminado)
    const guideGeo = new THREE.BufferGeometry();
    guideGeo.setAttribute('position', new THREE.BufferAttribute(this.guidePositions, 3));
    guideGeo.setDrawRange(0, 0);
    const guideMat = new THREE.LineBasicMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      depthTest: false,
    });
    this.guideLine = new THREE.LineSegments(guideGeo, guideMat);
    this.guideLine.renderOrder = 40;
    this.guideLine.frustumCulled = false;
    this.guideLine.visible = false;
    this.scene.add(this.guideLine);

    // Simulador de gas inerte
    this.gasSim = new InertGasSimulation(initialRoom, this.mistTex);
    this.scene.add(this.gasSim.group);

    // Simulador de presurización / despresurización Fan Test
    this.airflowSim = new AirflowSimulation(
      initialRoom,
      new THREE.Vector3(initialRoom.width / 2, 0.5, initialRoom.length),
      new THREE.Vector3(0, 0, 1)
    );
    this.scene.add(this.airflowSim.group);

    // Construcción inicial
    this.syncState(initialRoom, initialDoor, initialRacks, null, null, 0);
    this.setCameraPreset('iso', false);

    // Eventos de puntero y redimensionado
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('dblclick', this.handleDoubleClick);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.animate(this.lastTime);
  }

  public syncState(
    room: RoomConfig,
    door: DoorConfig,
    racks: RackItem[],
    selectedRackId: string | null,
    tallestRack: RackItem | null,
    tallestTiedCount: number,
    features?: RoomFeaturesConfig,
    objects: RoomObject[] = [],
    selectedObjectId: string | null = null
  ): void {
    const prevRoom = this.room;
    this.room = { ...room };
    if (features) {
      this.features = features;
    }
    // El vano se acomoda entre el piso terminado y el cielo falso
    this.door = fitDoorToRoom(clampDoorToRoom(door, room), room, this.features).door;
    this.structureSummary = computeRoomFeatureSummary(this.room, this.features);
    this.floorPlane.constant = -this.structureSummary.finishedFloorY;
    this.racks = racks;
    this.objects = objects;
    this.selectedRackId = selectedRackId;
    this.selectedObjectId = selectedObjectId;
    this.tallestRackId = tallestRack?.id ?? null;
    this.tallestTiedCount = tallestTiedCount;

    const nextRoomSig = [
      room.width.toFixed(3),
      room.length.toFixed(3),
      room.height.toFixed(3),
      room.protectedHeight.toFixed(3),
      this.door.wall,
      this.door.offset.toFixed(3),
      this.door.width.toFixed(3),
      this.door.height.toFixed(3),
      this.structureSummary.finishedFloorY.toFixed(3),
      this.structureSummary.effectiveProtectedHeight.toFixed(3),
    ].join('|');

    const roomGeometryChanged = nextRoomSig !== this.roomSig;
    if (roomGeometryChanged) {
      const sizeChangedSignificantly =
        this.roomSig !== '' &&
        (Math.abs(prevRoom.width - room.width) > 1.2 ||
          Math.abs(prevRoom.length - room.length) > 1.2 ||
          Math.abs(prevRoom.height - room.height) > 1.0);
      this.roomSig = nextRoomSig;
      this.rebuildRoomAndDoor();
      if (sizeChangedSignificantly) {
        this.setCameraPreset('iso', true);
      }
    }

    // Reconstruir la estructura del recinto si cambian las capas o la geometría
    const nextFeaturesSig = JSON.stringify(this.features);
    if (nextFeaturesSig !== this.featuresSig || roomGeometryChanged) {
      this.featuresSig = nextFeaturesSig;
      this.rebuildRoomStructure(this.features);
    }

    this.syncRacks();
    this.syncObjects();
    this.syncTallestAnnotation(tallestRack, tallestTiedCount);
  }

  public setAnnotationsVisible(visible: boolean): void {
    this.annotationsVisible = visible;
    if (this.roomAnnotations) this.roomAnnotations.group.visible = visible;
    if (this.tallestAnnotation) this.tallestAnnotation.group.visible = visible;
    this.labelRenderer.domElement.style.display = visible ? 'block' : 'none';
  }

  public setAppearance(opts: {
    theme: ThemeMode;
    showGrid: boolean;
    showNozzles: boolean;
    glassOpacityScale: number;
    showFalseCeiling: boolean;
    showRaisedFloor: boolean;
    showWindows: boolean;
    showLeaks: boolean;
    showHvac: boolean;
    showPrv: boolean;
    showObjects: boolean;
  }): void {
    const themeChanged = opts.theme !== this.theme;
    this.theme = opts.theme;
    this.showGrid = opts.showGrid;
    this.showNozzles = opts.showNozzles;
    this.glassOpacityScale = opts.glassOpacityScale;
    this.showRaisedFloor = opts.showRaisedFloor;
    this.showFalseCeiling = opts.showFalseCeiling;
    this.showWindows = opts.showWindows;
    this.showLeaks = opts.showLeaks;
    this.showHvac = opts.showHvac;
    this.showPrv = opts.showPrv;
    this.showObjects = opts.showObjects;
    this.objectsGroup.visible = opts.showObjects;

    const isDark = opts.theme === 'dark';
    const bgHex = isDark ? '#0b1220' : '#e4ebf2';
    this.scene.background = new THREE.Color(bgHex);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(bgHex);
    }

    const sfMat = this.studioFloor.material as THREE.MeshStandardMaterial;
    sfMat.color.set(isDark ? '#0f172a' : '#e2e9f1');
    sfMat.roughness = isDark ? 0.92 : 0.96;

    this.studioGrid.visible = opts.showGrid;
    const gridMats = Array.isArray(this.studioGrid.material)
      ? this.studioGrid.material
      : [this.studioGrid.material];
    if (gridMats[0] instanceof THREE.LineBasicMaterial) {
      gridMats[0].color.set(isDark ? '#334155' : '#bcc9d8');
      gridMats[0].opacity = isDark ? 0.55 : 0.36;
    }
    if (gridMats[1] instanceof THREE.LineBasicMaterial) {
      gridMats[1].color.set(isDark ? '#1e293b' : '#d4dde7');
      gridMats[1].opacity = isDark ? 0.42 : 0.32;
    }

    // Iluminación y exposición adaptadas al tema claro/oscuro
    this.renderer.toneMappingExposure = isDark ? 1.18 : 1.04;
    this.scene.environmentIntensity = isDark ? 0.65 : 0.52;
    this.hemiLight.color.set(isDark ? '#cbd5e1' : '#f8fafc');
    this.hemiLight.groundColor.set(isDark ? '#0f172a' : '#94a3b8');
    this.hemiLight.intensity = isDark ? 0.85 : 0.95;
    this.keyLight.color.set(isDark ? '#e0f2fe' : '#fffdf8');
    this.keyLight.intensity = isDark ? 1.5 : 1.65;
    this.rimLight.color.set(isDark ? '#38bdf8' : '#bae6fd');
    this.rimLight.intensity = isDark ? 0.95 : 0.55;

    // Tinte de paredes acristaladas
    Object.values(this.wallGlassMats).forEach((m) => {
      m.color.set(isDark ? '#64748b' : '#cbd5e1');
    });

    if (this.nozzlesGroup) {
      this.nozzlesGroup.visible = opts.showNozzles;
    }

    // Actualizar visibilidad de la estructura del recinto
    if (this.roomStructure) {
      updateRoomStructureVisibility(this.roomStructure, {
        showRaisedFloor: opts.showRaisedFloor,
        showFalseCeiling: opts.showFalseCeiling,
        showWindows: opts.showWindows,
        showLeaks: opts.showLeaks,
        showHvac: opts.showHvac,
        showPrv: opts.showPrv,
      });
    }

    if (themeChanged && this.doorRig) {
      if (this.roomAnnotations) {
        this.scene.remove(this.roomAnnotations.group);
        this.roomAnnotations.dispose();
      }
      this.roomAnnotations = buildRoomAnnotations(
        this.room,
        this.doorRig.tagAnchor,
        isDark,
        {
          finishedFloorY: this.structureSummary?.finishedFloorY ?? 0,
          effectiveProtectedHeight:
            this.structureSummary?.effectiveProtectedHeight ??
            Math.min(this.room.protectedHeight, this.room.height),
        }
      );
      this.roomAnnotations.group.visible = this.annotationsVisible;
      this.scene.add(this.roomAnnotations.group);
    }

    // Reconstruir estructura si cambió el tema (colores de materiales)
    if (themeChanged) {
      this.rebuildRoomStructure(this.features);
      this.syncObjects();
    }
  }

  public setPlacementPreferences(opts: {
    snapEnabled: boolean;
    snapStepM: number;
    showGuides: boolean;
  }): void {
    this.snapEnabled = opts.snapEnabled;
    this.snapStepM = opts.snapStepM;
    this.showGuides = opts.showGuides;
    if (!opts.showGuides) this.setGuides([]);
  }

  private setGuides(guides: PlacementGuide[]): void {
    if (!this.guideLine) return;
    const attr = this.guideLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    const maxGuides = Math.floor(this.guidePositions.length / 6);
    const baseY = (this.structureSummary?.finishedFloorY ?? 0) + 0.025;
    let count = 0;
    for (const guide of guides) {
      if (count >= maxGuides) break;
      const offset = count * 6;
      if (guide.axis === 'x') {
        this.guidePositions[offset] = guide.value;
        this.guidePositions[offset + 1] = baseY;
        this.guidePositions[offset + 2] = 0;
        this.guidePositions[offset + 3] = guide.value;
        this.guidePositions[offset + 4] = baseY;
        this.guidePositions[offset + 5] = this.room.length;
      } else {
        this.guidePositions[offset] = 0;
        this.guidePositions[offset + 1] = baseY;
        this.guidePositions[offset + 2] = guide.value;
        this.guidePositions[offset + 3] = this.room.width;
        this.guidePositions[offset + 4] = baseY;
        this.guidePositions[offset + 5] = guide.value;
      }
      count += 1;
    }
    attr.needsUpdate = true;
    this.guideLine.geometry.setDrawRange(0, count * 2);
    this.guideLine.visible = count > 0;
  }

  public setAirflowMode(mode: AirflowMode): void {
    this.airflowMode = mode;
    if (mode !== 'idle' && this.gasSim.isActive()) {
      const done = this.gasSim.stop();
      this.callbacks.onGasStatus(done);
    }
    this.airflowSim.setMode(mode);
    this.syncAirflowLabels();
  }

  /** Con aire en movimiento, las etiquetas de equipos taparían las trayectorias. */
  private syncAirflowLabels(): void {
    this.labelRenderer.domElement.classList.toggle('rv-airflow-on', this.airflowMode !== 'idle');
  }

  public setAirflowIntensity(
    targetPressurePa: number,
    elaCm2: number,
    lowerLeakageFraction = 0.5
  ): void {
    this.airflowSim.setIntensity(targetPressurePa, elaCm2, lowerLeakageFraction);
  }

  /**
   * Reparte el flujo 3D entre las fugas inventariadas según su parte del caudal.
   * `null` recupera los puntos de fuga representativos.
   */
  public setAirflowLeaks(
    flow: { shares: { id: string; share: number }[]; diffuseShare: number } | null
  ): void {
    this.airflowLeakFlow = flow;
    this.airflowSim.setLeakSet(this.resolveAirflowLeaks(), this.room);
  }

  private resolveAirflowLeaks(): AirflowLeakSet | null {
    const flow = this.airflowLeakFlow;
    if (!flow) return null;
    const summary = this.structureSummary ?? computeRoomFeatureSummary(this.room, this.features);
    const byId = new Map(this.features.leaks.map((l) => [l.id, l]));
    return {
      diffuseShare: flow.diffuseShare,
      leaks: flow.shares.flatMap(({ id, share }) => {
        const leak = byId.get(id);
        if (!leak) return [];
        const a = getLeakAnchor(leak, this.room, summary);
        return [
          {
            position: new THREE.Vector3(a.x, a.y, a.z),
            inward: new THREE.Vector3(a.inward.x, a.inward.y, a.inward.z),
            share,
          },
        ];
      }),
    };
  }

  public startGasSimulation(): GasSimStatus {
    if (this.airflowMode !== 'idle') {
      this.airflowMode = 'idle';
      this.airflowSim.setMode('idle');
      this.syncAirflowLabels();
    }
    return this.gasSim.start();
  }

  public stopGasSimulation(): GasSimStatus {
    return this.gasSim.stop();
  }

  public setGasSimulationScenario(opts: {
    dischargeTimeSec: number;
    initialConcPct: number;
    minimumConcPct: number;
    holdModel: HoldModel;
    accentColor?: string;
  }): void {
    this.gasSim.setScenario(opts);
  }

  /** Ajusta el zoom de la cámara multiplicando la distancia al objetivo. */
  public zoomBy(distanceFactor: number): void {
    this.camTween = null;
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const dist = THREE.MathUtils.clamp(
      offset.length() * distanceFactor,
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.setLength(dist);
    this.camera.position.copy(target).add(offset);
    this.controls.update();
  }

  public setCameraPreset(preset: CameraPreset, animate = true): void {
    const W = this.room.width;
    const L = this.room.length;
    const H = this.room.height;
    const target = new THREE.Vector3(W / 2, preset === 'top' ? 0.2 : H * 0.36, L / 2);

    const aspect = Math.max(0.42, this.camera.aspect);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const isPortrait = aspect < 0.95;
    const radius = Math.hypot(W, L, H) * 0.5 + (isPortrait ? 2.2 : 1.35);
    const fitVert = radius / Math.sin(fovRad / 2);
    const fitHoriz = radius / Math.sin(Math.atan(Math.tan(fovRad / 2) * aspect));
    const baseDist = Math.max(fitVert, fitHoriz * (aspect < 0.72 ? 1.28 : isPortrait ? 1.18 : 0.96));

    let toPos: THREE.Vector3;
    if (preset === 'top') {
      const topDist = Math.max(9, baseDist * 1.16);
      // Leve desplazamiento en +Z (> minPolarAngle) para fijar el Norte exactamente arriba (0°)
      toPos = new THREE.Vector3(W / 2, topDist, L / 2 + topDist * 0.06);
    } else {
      // Vista 3/4 Sur-Oeste: deja la esquina de origen (0,0,0) y ejes X/Y/Z en la silueta izquierda,
      // los puntos cardinales exteriores despejados del modelo y la puerta Sur visible a la derecha.
      const dir = new THREE.Vector3(-0.55, 0.62, 0.7).normalize();
      const dist = Math.max(7.0, baseDist * 0.92);
      toPos = target.clone().addScaledVector(dir, dist);
    }

    if (!animate) {
      this.camTween = null;
      this.camera.position.copy(toPos);
      this.controls.target.copy(target);
      this.controls.update();
      return;
    }

    this.camTween = {
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget: this.controls.target.clone(),
      toTarget: target,
      t: 0,
      duration: 0.55,
    };
  }

  private rebuildRoomAndDoor(): void {
    // Limpiar geometrías/materiales previos del recinto
    while (this.roomGroup.children.length > 0) {
      this.roomGroup.remove(this.roomGroup.children[0]);
    }
    for (const d of this.roomDisposables) d.dispose();
    this.roomDisposables = [];

    if (this.doorRig) {
      this.scene.remove(this.doorRig.group);
      this.doorRig.dispose();
      this.doorRig = null;
    }
    if (this.roomAnnotations) {
      this.scene.remove(this.roomAnnotations.group);
      this.roomAnnotations.dispose();
      this.roomAnnotations = null;
    }

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.roomDisposables.push(item);
      return item;
    };

    const W = this.room.width;
    const L = this.room.length;
    const H = this.room.height;
    const summary =
      this.structureSummary ?? computeRoomFeatureSummary(this.room, this.features);
    const floorY = summary.finishedFloorY;
    const Hp = Math.max(0.01, summary.effectiveProtectedHeight);

    // Ajustar niebla, retícula y cámara de sombras al tamaño del recinto
    const span = Math.max(W, L, H);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = Math.max(28, span * 3.6);
      this.scene.fog.far = Math.max(60, span * 6.8);
    }
    this.controls.maxDistance = Math.max(42, span * 4.8);
    this.studioGrid.position.set(Math.round(W / 2), -0.12, Math.round(L / 2));

    this.keyLight.position.set(W / 2 - span * 0.9, H + span * 1.35, L / 2 + span * 1.05);
    this.keyLight.target.position.set(W / 2, 0, L / 2);
    const sBound = span * 0.95 + 2.5;
    this.keyLight.shadow.camera.left = -sBound;
    this.keyLight.shadow.camera.right = sBound;
    this.keyLight.shadow.camera.top = sBound;
    this.keyLight.shadow.camera.bottom = -sBound;
    this.keyLight.shadow.camera.far = span * 4.5 + 20;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    // 1. Sombra de contacto suave y zócalo arquitectónico
    const shadowGeo = track(new THREE.PlaneGeometry(W + 1.8, L + 1.8));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.set(W / 2, -0.115, L / 2);
    this.roomGroup.add(shadowMesh);

    const plinthH = 0.12;
    const plinthGeo = track(new THREE.BoxGeometry(W + 0.12, plinthH, L + 0.12));
    const plinthMat = track(
      new THREE.MeshStandardMaterial({
        color: '#334155',
        metalness: 0.35,
        roughness: 0.62,
      })
    );
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(W / 2, -plinthH / 2 - 0.001, L / 2);
    plinth.receiveShadow = true;
    this.roomGroup.add(plinth);

    // 2. Piso técnico elevado (baldosas reales de 0.60 m; textura 2×2 = 1.20 m)
    const repX = W / 1.2;
    const repZ = L / 1.2;
    this.floorTex.map.repeat.set(repX, repZ);
    this.floorTex.bumpMap.repeat.set(repX, repZ);
    this.floorTex.roughnessMap.repeat.set(repX, repZ);

    const floorGeo = track(new THREE.PlaneGeometry(W, L));
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = track(
      new THREE.MeshStandardMaterial({
        map: this.floorTex.map,
        bumpMap: this.floorTex.bumpMap,
        bumpScale: 0.008,
        roughnessMap: this.floorTex.roughnessMap,
        roughness: 0.78,
        metalness: 0.16,
      })
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(W / 2, 0, L / 2);
    floorMesh.receiveShadow = true;
    this.roomGroup.add(floorMesh);

    // 3. Perfilería de aluminio del terrario (esquinas, rieles inferior/superior y montantes)
    const frameMat = track(
      new THREE.MeshStandardMaterial({
        color: '#64748b',
        metalness: 0.72,
        roughness: 0.3,
      })
    );
    const postT = 0.055;
    const postGeo = track(new THREE.BoxGeometry(postT, H, postT));
    const corners: Array<[number, number]> = [
      [0, 0],
      [W, 0],
      [W, L],
      [0, L],
    ];
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(cx, H / 2, cz);
      this.roomGroup.add(post);
    }

    const railXGeo = track(new THREE.BoxGeometry(W + postT, 0.045, 0.045));
    const railZGeo = track(new THREE.BoxGeometry(0.045, 0.045, L + postT));
    for (const z of [0, L]) {
      const topR = new THREE.Mesh(railXGeo, frameMat);
      topR.position.set(W / 2, H - 0.022, z);
      const botR = new THREE.Mesh(railXGeo, frameMat);
      botR.position.set(W / 2, 0.02, z);
      this.roomGroup.add(topR, botR);
    }
    for (const x of [0, W]) {
      const topR = new THREE.Mesh(railZGeo, frameMat);
      topR.position.set(x, H - 0.022, L / 2);
      const botR = new THREE.Mesh(railZGeo, frameMat);
      botR.position.set(x, 0.02, L / 2);
      this.roomGroup.add(topR, botR);
    }

    // 4. Paredes acristaladas del terrario con vano real para la puerta Fan Test
    const addWallWithOptionalDoor = (side: WallSide) => {
      const isXWall = side === 'north' || side === 'south';
      const wallLen = isXWall ? W : L;
      const mat = this.wallGlassMats[side];
      const hasDoor = this.door.wall === side;

      const placeSegment = (u0: number, u1: number, y0: number, y1: number) => {
        const segW = u1 - u0;
        const segH = y1 - y0;
        if (segW <= 0.01 || segH <= 0.01) return;
        const geo = track(new THREE.PlaneGeometry(segW, segH));
        const mesh = new THREE.Mesh(geo, mat);
        const uMid = (u0 + u1) / 2;
        const yMid = (y0 + y1) / 2;
        if (isXWall) {
          mesh.position.set(uMid, yMid, side === 'north' ? 0 : L);
        } else {
          mesh.rotation.y = Math.PI / 2;
          mesh.position.set(side === 'west' ? 0 : W, yMid, uMid);
        }
        mesh.renderOrder = 2;
        this.roomGroup.add(mesh);
      };

      const doorCenter = wallLen / 2 + this.door.offset;
      const d0 = doorCenter - this.door.width / 2;
      const d1 = doorCenter + this.door.width / 2;
      const doorTop = floorY + this.door.height;

      if (hasDoor) {
        placeSegment(0, d0, 0, H);
        placeSegment(d1, wallLen, 0, H);
        placeSegment(d0, d1, 0, floorY);
        placeSegment(d0, d1, doorTop, H);
      } else {
        placeSegment(0, wallLen, 0, H);
      }

      // Montantes verticales sutiles cada ~2.4 m (evitando el vano de la puerta)
      const bays = Math.max(1, Math.round(wallLen / 2.6));
      if (bays > 1) {
        const mullionGeo = track(new THREE.BoxGeometry(0.024, H, 0.024));
        const mullionMat = track(
          new THREE.MeshStandardMaterial({
            color: '#94a3b8',
            metalness: 0.6,
            roughness: 0.35,
            transparent: true,
            opacity: 0.55,
          })
        );
        for (let i = 1; i < bays; i++) {
          const u = (wallLen * i) / bays;
          if (hasDoor && u > d0 - 0.18 && u < d1 + 0.18) continue;
          const m = new THREE.Mesh(mullionGeo, mullionMat);
          if (isXWall) m.position.set(u, H / 2, side === 'north' ? 0 : L);
          else m.position.set(side === 'west' ? 0 : W, H / 2, u);
          this.roomGroup.add(m);
        }
      }

      // Franja interior de Altura protegida (0 -> Hp), respetando el vano de la puerta
      const inset = 0.018;
      const placeProtSeg = (u0: number, u1: number, y0: number, y1: number) => {
        const segW = u1 - u0;
        const segH = y1 - y0;
        if (segW <= 0.01 || segH <= 0.01) return;
        const geo = track(new THREE.PlaneGeometry(segW, segH));
        // Ajustar UV vertical para que el gradiente y línea superior queden siempre en Hp
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          const vy = uv.getY(i);
          const localY = y0 + vy * segH - floorY;
          uv.setXY(i, uv.getX(i) * (segW / 4.0), localY / Math.max(0.01, Hp));
        }
        uv.needsUpdate = true;
        const mesh = new THREE.Mesh(geo, this.protectedBandMat);
        const uMid = (u0 + u1) / 2;
        const yMid = (y0 + y1) / 2;
        if (isXWall) {
          mesh.position.set(uMid, yMid, side === 'north' ? inset : L - inset);
        } else {
          mesh.rotation.y = Math.PI / 2;
          mesh.position.set(side === 'west' ? inset : W - inset, yMid, uMid);
        }
        mesh.renderOrder = 3;
        this.roomGroup.add(mesh);
      };

      const protTop = floorY + Hp;
      if (hasDoor) {
        placeProtSeg(inset, d0, floorY + 0.01, protTop);
        placeProtSeg(d1, wallLen - inset, floorY + 0.01, protTop);
        if (protTop > doorTop + 0.02) {
          placeProtSeg(d0, d1, doorTop, protTop);
        }
      } else {
        placeProtSeg(inset, wallLen - inset, floorY + 0.01, protTop);
      }
    };

    addWallWithOptionalDoor('north');
    addWallWithOptionalDoor('south');
    addWallWithOptionalDoor('east');
    addWallWithOptionalDoor('west');

    // 5. Plano horizontal de referencia de Altura protegida (color esmeralda distintivo)
    const protPlaneGeo = track(new THREE.PlaneGeometry(W - 0.04, L - 0.04));
    protPlaneGeo.rotateX(-Math.PI / 2);
    const protPlaneMat = track(
      new THREE.MeshBasicMaterial({
        color: '#10b981',
        transparent: true,
        opacity: 0.075,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const protTopY = floorY + Hp;
    const protPlane = new THREE.Mesh(protPlaneGeo, protPlaneMat);
    protPlane.position.set(W / 2, protTopY, L / 2);
    protPlane.renderOrder = 4;
    this.roomGroup.add(protPlane);

    // Borde perimetral discontinuo nítido en la cota superior protegida
    const pPts = [
      new THREE.Vector3(0.02, protTopY, 0.02),
      new THREE.Vector3(W - 0.02, protTopY, 0.02),
      new THREE.Vector3(W - 0.02, protTopY, L - 0.02),
      new THREE.Vector3(0.02, protTopY, L - 0.02),
      new THREE.Vector3(0.02, protTopY, 0.02),
    ];
    const pLineGeo = track(new THREE.BufferGeometry().setFromPoints(pPts));
    const pLineMat = track(
      new THREE.LineDashedMaterial({
        color: '#059669',
        dashSize: 0.22,
        gapSize: 0.1,
        transparent: true,
        opacity: 0.95,
      })
    );
    const pLine = new THREE.Line(pLineGeo, pLineMat);
    pLine.computeLineDistances();
    pLine.renderOrder = 5;
    this.roomGroup.add(pLine);

    // 4 escuadras/marcadores esmeralda en las esquinas de la altura protegida
    const markerGeo = track(new THREE.BoxGeometry(0.11, 0.035, 0.11));
    const markerMat = track(new THREE.MeshBasicMaterial({ color: '#059669' }));
    for (const [cx, cz] of corners) {
      const mk = new THREE.Mesh(markerGeo, markerMat);
      mk.position.set(cx, protTopY, cz);
      this.roomGroup.add(mk);
    }

    // 6. Red de tubería superior y boquillas 360° de descarga de gas inerte (techo abierto para ver dentro)
    const pipeMat = track(
      new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.72, roughness: 0.32 })
    );
    const bandMat = track(new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.38 }));
    const nozzleMat = track(
      new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.82, roughness: 0.24 })
    );

    const nCols = Math.max(1, Math.min(3, Math.round(W / 3.2)));
    const nRows = Math.max(1, Math.min(3, Math.round(L / 3.6)));
    const nozzlePositions: THREE.Vector3[] = [];
    const pipeCeilingY = this.features.falseCeiling.enabled
      ? summary.ceilingBottomY
      : H;
    const pipeY = Math.max(floorY + 0.3, Math.min(H - 0.05, pipeCeilingY - 0.05));

    const nozzlesGrp = new THREE.Group();
    nozzlesGrp.name = 'nozzles-network';
    nozzlesGrp.visible = this.showNozzles;
    this.nozzlesGroup = nozzlesGrp;

    // Colector transversal principal conectando los ramales
    const headerGeo = track(new THREE.CylinderGeometry(0.024, 0.024, W - 0.08, 10));
    headerGeo.rotateZ(Math.PI / 2);
    const header = new THREE.Mesh(headerGeo, pipeMat);
    header.position.set(W / 2, pipeY, 0.32);
    nozzlesGrp.add(header);

    const branchGeo = track(new THREE.CylinderGeometry(0.022, 0.022, L - 0.08, 10));
    branchGeo.rotateX(Math.PI / 2);
    const dropGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 0.08, 10));
    const nozBodyGeo = track(new THREE.CylinderGeometry(0.04, 0.058, 0.085, 14));
    const bandGeo = track(new THREE.CylinderGeometry(0.027, 0.027, 0.1, 10));
    bandGeo.rotateX(Math.PI / 2);

    for (let c = 0; c < nCols; c++) {
      const nx = ((c + 0.5) / nCols) * W;
      const pipe = new THREE.Mesh(branchGeo, pipeMat);
      pipe.position.set(nx, pipeY, L / 2);
      nozzlesGrp.add(pipe);

      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.set(nx, pipeY, L * 0.16);
      nozzlesGrp.add(band);

      for (let r = 0; r < nRows; r++) {
        const nz = ((r + 0.5) / nRows) * L;
        const drop = new THREE.Mesh(dropGeo, pipeMat);
        drop.position.set(nx, pipeY - 0.04, nz);
        const noz = new THREE.Mesh(nozBodyGeo, nozzleMat);
        noz.position.set(nx, pipeY - 0.095, nz);
        nozzlesGrp.add(drop, noz);
        nozzlePositions.push(new THREE.Vector3(nx, pipeY - 0.12, nz));
      }
    }
    this.roomGroup.add(nozzlesGrp);
    this.studioGrid.visible = this.showGrid;

    // 7. Puerta y equipo Fan Test (tela alumínica roja + ventilador amarillo)
    this.doorRig = buildBlowerDoor(this.door, floorY, this.room, this.clothTex);
    this.scene.add(this.doorRig.group);

    // 8. Reconfigurar simulación de gas inerte y flujo de aire Fan Test
    this.gasSim.configure(this.room, nozzlePositions);
    this.airflowSim.configure(this.room, this.doorRig.fanWorldPos, this.doorRig.fanOutNormal);
    if (this.airflowLeakFlow) this.airflowSim.setLeakSet(this.resolveAirflowLeaks(), this.room);

    // 9. Anotaciones del recinto (ejes X/Y/Z, cotas, H. protegida, puntos cardinales alejados)
    this.roomAnnotations = buildRoomAnnotations(
      this.room,
      this.doorRig.tagAnchor,
      this.theme === 'dark',
      {
        finishedFloorY: floorY,
        effectiveProtectedHeight: summary.effectiveProtectedHeight,
      }
    );
    this.roomAnnotations.group.visible = this.annotationsVisible;
    this.scene.add(this.roomAnnotations.group);
  }

  /**
   * Construye o reconstruye los elementos estructurales del recinto:
   * piso falso (raised floor) y cielo falso (false ceiling).
   */
  private rebuildRoomStructure(features: RoomFeaturesConfig): void {
    // Limpiar estructura anterior (el grupo raíz contiene todos los subgrupos)
    if (this.roomStructure) {
      this.scene.remove(this.roomStructure.group);
      this.roomStructure.dispose();
      this.roomStructure = null;
    }

    // Calcular resumen geométrico
    const summary =
      this.structureSummary ?? computeRoomFeatureSummary(this.room, features);

    // Construir nueva estructura
    this.roomStructure = buildRoomStructure(this.room, features, summary, {
      theme: this.theme,
    });
    updateRoomStructureVisibility(this.roomStructure, {
      showRaisedFloor: this.showRaisedFloor,
      showFalseCeiling: this.showFalseCeiling,
      showWindows: this.showWindows,
      showLeaks: this.showLeaks,
      showHvac: this.showHvac,
      showPrv: this.showPrv,
    });
    this.scene.add(this.roomStructure.group);
  }

  private syncRacks(): void {
    const activeIds = new Set(this.racks.map((r) => r.id));

    // Eliminar racks borrados
    for (const [id, vis] of this.rackVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.racksGroup.remove(vis.group);
        vis.dispose();
        this.rackVisuals.delete(id);
      }
    }

    const baseY = this.structureSummary?.finishedFloorY ?? 0;
    const effectiveHp =
      this.structureSummary?.effectiveProtectedHeight ??
      Math.min(this.room.protectedHeight, this.room.height);
    const usableH = this.structureSummary?.usableHeight ?? this.room.height;

    // Crear o actualizar racks
    for (const rack of this.racks) {
      const isTallest = rack.id === this.tallestRackId;
      const isWarning =
        rack.height > effectiveHp + 1e-4 || rack.height > usableH + 1e-4;
      const sig = getRackSignature(rack, isTallest, isWarning);
      let vis = this.rackVisuals.get(rack.id);

      if (!vis || vis.signature !== sig) {
        if (vis) {
          this.racksGroup.remove(vis.group);
          vis.dispose();
        }
        vis = buildRackVisual(rack, this.rackPool, isTallest, isWarning);
        this.rackVisuals.set(rack.id, vis);
        this.racksGroup.add(vis.group);
      }

      const isDraggingThis = this.dragState?.dragging && this.dragState.rackId === rack.id;
      if (!isDraggingThis) {
        vis.group.position.set(rack.x, baseY, rack.z);
        vis.group.rotation.y = THREE.MathUtils.degToRad(rack.rotation);
      }

      vis.setHighlight({
        selected: rack.id === this.selectedRackId,
        hovered: rack.id === this.hoveredRackId,
        blocked: Boolean(isDraggingThis && this.dragState?.blocked),
        isTallest,
        isWarning,
      });
    }
  }

  private syncObjects(): void {
    const activeIds = new Set(this.objects.map((o) => o.id));

    for (const [id, vis] of this.objectVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.objectsGroup.remove(vis.group);
        vis.dispose();
        this.objectVisuals.delete(id);
      }
    }

    const baseY = this.structureSummary?.finishedFloorY ?? 0;
    const isDark = this.theme === 'dark';

    for (const obj of this.objects) {
      const sig = getObjectVisualSignature(obj, isDark);
      let vis = this.objectVisuals.get(obj.id);
      if (!vis || vis.signature !== sig) {
        if (vis) {
          this.objectsGroup.remove(vis.group);
          vis.dispose();
        }
        vis = buildObjectVisual(obj, isDark);
        this.objectVisuals.set(obj.id, vis);
        this.objectsGroup.add(vis.group);
      }
      const isDraggingThis =
        this.objectDragState?.dragging && this.objectDragState.objectId === obj.id;
      if (!isDraggingThis) {
        vis.group.position.set(obj.x, baseY + obj.elevation, obj.z);
        vis.group.rotation.y = THREE.MathUtils.degToRad(obj.rotation);
      }
      vis.setHighlight({
        selected: obj.id === this.selectedObjectId,
        hovered: obj.id === this.hoveredObjectId,
        blocked: Boolean(isDraggingThis && this.objectDragState?.blocked),
      });
    }
  }

  private syncTallestAnnotation(tallest: RackItem | null, tiedCount: number): void {
    const baseY = this.structureSummary?.finishedFloorY ?? 0;
    const effectiveHp =
      this.structureSummary?.effectiveProtectedHeight ??
      Math.min(this.room.protectedHeight, this.room.height);
    const sig = tallest
      ? `${tallest.id}|${tallest.label}|${tallest.x.toFixed(2)}|${tallest.z.toFixed(2)}|${tallest.width.toFixed(2)}|${tallest.depth.toFixed(2)}|${tallest.height.toFixed(2)}|${tallest.rotation.toFixed(1)}|${effectiveHp.toFixed(2)}|${baseY.toFixed(2)}|${tiedCount}`
      : 'none';
    if (sig === this.tallestSig) return;
    this.tallestSig = sig;

    if (this.tallestAnnotation) {
      this.scene.remove(this.tallestAnnotation.group);
      this.tallestAnnotation.dispose();
      this.tallestAnnotation = null;
    }

    if (tallest) {
      this.tallestAnnotation = buildTallestRackAnnotation(
        tallest,
        effectiveHp,
        tiedCount,
        baseY
      );
      this.tallestAnnotation.group.visible = this.annotationsVisible;
      this.scene.add(this.tallestAnnotation.group);
    }
  }

  private updatePointerNdc(e: { clientX: number; clientY: number }): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private pickRackId(e: PointerEvent): string | null {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.racksGroup.children, true);
    for (const h of hits) {
      if (h.object.userData.ignoreRaycast) continue;
      let cur: THREE.Object3D | null = h.object;
      while (cur) {
        if (typeof cur.userData.rackId === 'string') return cur.userData.rackId;
        cur = cur.parent;
      }
    }
    return null;
  }

  private pickObjectId(e: { clientX: number; clientY: number }): string | null {
    if (!this.showObjects) return null;
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.objectsGroup.children, true);
    for (const h of hits) {
      if (h.object.userData.ignoreRaycast) continue;
      let cur: THREE.Object3D | null = h.object;
      while (cur) {
        if (typeof cur.userData.objectId === 'string') return cur.userData.objectId;
        cur = cur.parent;
      }
    }
    return null;
  }

  private pickDoor(e: PointerEvent): boolean {
    if (!this.doorRig) return false;
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.doorRig.group.children, true);
    return hits.some((h) => h.object.userData.isDoor && !h.object.userData.ignoreRaycast);
  }

  private getFloorIntersection(e: PointerEvent): Vec2 | null {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.raycaster.ray.intersectPlane(this.floorPlane, this.hitPoint)) {
      return { x: this.hitPoint.x, z: this.hitPoint.z };
    }
    return null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    // Si entra un segundo dedo (pinch-zoom en móvil), liberar el arrastre activo para OrbitControls
    const otherRackFinger =
      this.dragState !== null && e.pointerId !== this.dragState.pointerId;
    const otherObjectFinger =
      this.objectDragState !== null && e.pointerId !== this.objectDragState.pointerId;
    if (otherRackFinger || otherObjectFinger) {
      if (this.dragState) {
        this.dragState = null;
        this.setGuides([]);
        this.callbacks.onRackDrag?.(null);
      }
      if (this.objectDragState) {
        this.objectDragState = null;
        this.setGuides([]);
        this.callbacks.onObjectDrag?.(null);
      }
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = 'default';
      this.syncRacks();
      this.syncObjects();
      return;
    }

    const rackId = this.pickRackId(e);
    if (rackId) {
      const rack = this.racks.find((r) => r.id === rackId);
      if (!rack) return;
      const hit = this.getFloorIntersection(e);
      this.dragState = {
        rackId,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        dragging: false,
        grabOffset: hit ? { x: rack.x - hit.x, z: rack.z - hit.z } : { x: 0, z: 0 },
        lastValid: { x: rack.x, z: rack.z },
        blocked: false,
      };
      this.controls.enabled = false;
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    const objectId = this.pickObjectId(e);
    if (objectId) {
      const obj = this.objects.find((o) => o.id === objectId);
      if (!obj) return;
      const hit = this.getFloorIntersection(e);
      this.objectDragState = {
        objectId,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        dragging: false,
        grabOffset: hit ? { x: obj.x - hit.x, z: obj.z - hit.z } : { x: 0, z: 0 },
        lastValid: { x: obj.x, z: obj.z },
        blocked: false,
      };
      this.controls.enabled = false;
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.pickDoor(e)) {
      this.doorPointerDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
      return;
    }

    this.bgPointerDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.dragState && e.pointerId === this.dragState.pointerId) {
      const dist = Math.hypot(
        e.clientX - this.dragState.startClientX,
        e.clientY - this.dragState.startClientY
      );
      if (!this.dragState.dragging && dist >= 6) {
        this.dragState.dragging = true;
        this.selectedRackId = this.dragState.rackId;
        this.callbacks.onRackSelect(this.dragState.rackId);
      }

      if (this.dragState.dragging) {
        const rack = this.racks.find((r) => r.id === this.dragState!.rackId);
        const hit = this.getFloorIntersection(e);
        if (rack && hit) {
          const desiredX = hit.x + this.dragState.grabOffset.x;
          const desiredZ = hit.z + this.dragState.grabOffset.z;
          const snapping = this.snapEnabled && !e.altKey;
          const res = resolveRackDragPosition(
            rack,
            desiredX,
            desiredZ,
            this.dragState.lastValid,
            this.racks,
            this.room,
            snapping ? this.snapStepM : 0
          );
          let nextX = res.pos.x;
          let nextZ = res.pos.z;
          let guides: PlacementGuide[] = [];
          if (this.showGuides) {
            const aligned = computePlacementGuides(
              { ...rack, x: nextX, z: nextZ },
              this.racks,
              this.room,
              0.1,
              true
            );
            nextX = aligned.x;
            nextZ = aligned.z;
            guides = aligned.guides;
          }
          this.setGuides(this.showGuides ? guides : []);
          this.dragState.lastValid = { x: nextX, z: nextZ };
          this.dragState.blocked = res.blocked;

          const vis = this.rackVisuals.get(rack.id);
          if (vis) {
            const baseY = this.structureSummary?.finishedFloorY ?? 0;
            const effectiveHp =
              this.structureSummary?.effectiveProtectedHeight ??
              Math.min(this.room.protectedHeight, this.room.height);
            vis.group.position.set(nextX, baseY, nextZ);
            const isTallest = rack.id === this.tallestRackId;
            const isWarning = rack.height > effectiveHp + 1e-4;
            vis.setHighlight({
              selected: true,
              hovered: false,
              blocked: res.blocked,
              isTallest,
              isWarning,
            });
          }

          if (rack.id === this.tallestRackId) {
            this.syncTallestAnnotation({ ...rack, x: nextX, z: nextZ }, this.tallestTiedCount);
          }

          this.callbacks.onRackDrag?.({
            rackId: rack.id,
            x: nextX,
            z: nextZ,
            rotation: rack.rotation,
            blocked: res.blocked,
            snapping,
          });
        }
      }
      return;
    }

    if (this.objectDragState && e.pointerId === this.objectDragState.pointerId) {
      const state = this.objectDragState;
      const dist = Math.hypot(e.clientX - state.startClientX, e.clientY - state.startClientY);
      if (!state.dragging && dist >= 6) {
        state.dragging = true;
        this.selectedObjectId = state.objectId;
        this.selectedRackId = null;
        this.hoveredObjectId = null;
        this.callbacks.onObjectSelect?.(state.objectId);
        this.syncRacks();
      }

      if (state.dragging) {
        const obj = this.objects.find((o) => o.id === state.objectId);
        const hit = this.getFloorIntersection(e);
        if (obj && hit) {
          const desiredX = hit.x + state.grabOffset.x;
          const desiredZ = hit.z + state.grabOffset.z;
          const snapping = this.snapEnabled && !e.altKey;
          const res = resolveObjectDragPosition(
            obj,
            desiredX,
            desiredZ,
            state.lastValid,
            this.objects,
            this.racks,
            this.room,
            snapping ? this.snapStepM : 0
          );
          let nextX = res.pos.x;
          let nextZ = res.pos.z;
          let guides: PlacementGuide[] = [];
          if (this.showGuides) {
            const aligned = computeObjectPlacementGuides(
              { ...obj, x: nextX, z: nextZ },
              this.objects,
              this.racks,
              this.room,
              0.1,
              true
            );
            nextX = aligned.x;
            nextZ = aligned.z;
            guides = aligned.guides;
          }
          this.setGuides(this.showGuides ? guides : []);
          state.lastValid = { x: nextX, z: nextZ };
          state.blocked = res.blocked;

          const vis = this.objectVisuals.get(obj.id);
          if (vis) {
            const baseY = this.structureSummary?.finishedFloorY ?? 0;
            vis.group.position.set(nextX, baseY + obj.elevation, nextZ);
            vis.setHighlight({ selected: true, hovered: false, blocked: res.blocked });
          }

          this.callbacks.onObjectDrag?.({
            objectId: obj.id,
            x: nextX,
            z: nextZ,
            rotation: obj.rotation,
            blocked: res.blocked,
            snapping,
          });
        }
      }
      return;
    }

    // Hover sutil solo con mouse
    if (e.pointerType === 'mouse' && e.target === this.renderer.domElement) {
      const hoveredRack = this.pickRackId(e);
      if (hoveredRack !== this.hoveredRackId) {
        this.hoveredRackId = hoveredRack;
        this.syncRacks();
      }
      const hoveredObject = hoveredRack ? null : this.pickObjectId(e);
      if (hoveredObject !== this.hoveredObjectId) {
        this.hoveredObjectId = hoveredObject;
        this.syncObjects();
      }
      if (hoveredRack || hoveredObject) {
        this.renderer.domElement.style.cursor = 'grab';
      } else if (this.pickDoor(e)) {
        this.renderer.domElement.style.cursor = 'pointer';
      } else {
        this.renderer.domElement.style.cursor = 'default';
      }
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.dragState && e.pointerId === this.dragState.pointerId) {
      const state = this.dragState;
      this.dragState = null;
      this.controls.enabled = true;
      this.setGuides([]);
      this.callbacks.onRackDrag?.(null);
      this.renderer.domElement.style.cursor = 'grab';

      if (state.dragging) {
        this.callbacks.onRackMoveEnd(state.rackId, state.lastValid.x, state.lastValid.z);
        this.syncRacks();
      } else {
        // Clic corto sobre un rack -> seleccionar y abrir modal de edición
        this.callbacks.onRackClick(state.rackId);
      }
      return;
    }

    if (this.objectDragState && e.pointerId === this.objectDragState.pointerId) {
      const state = this.objectDragState;
      this.objectDragState = null;
      this.controls.enabled = true;
      this.setGuides([]);
      this.callbacks.onObjectDrag?.(null);
      this.renderer.domElement.style.cursor = 'grab';

      if (state.dragging) {
        // Reflejar de inmediato la posición final antes de que React sincronice el estado.
        this.objects = this.objects.map((o) =>
          o.id === state.objectId ? { ...o, x: state.lastValid.x, z: state.lastValid.z } : o
        );
        this.callbacks.onObjectMoveEnd?.(state.objectId, state.lastValid.x, state.lastValid.z);
        this.syncObjects();
      } else {
        // Clic corto sobre un objeto -> seleccionarlo (sin abrir modal; doble clic o Enter edita).
        this.selectedObjectId = state.objectId;
        this.callbacks.onObjectSelect?.(state.objectId);
        this.syncObjects();
      }
      return;
    }

    if (this.doorPointerDown && e.pointerId === this.doorPointerDown.id) {
      const moved = Math.hypot(e.clientX - this.doorPointerDown.x, e.clientY - this.doorPointerDown.y);
      this.doorPointerDown = null;
      if (moved < 6) {
        this.callbacks.onDoorClick();
      }
      return;
    }

    if (this.bgPointerDown && e.pointerId === this.bgPointerDown.id) {
      const moved = Math.hypot(e.clientX - this.bgPointerDown.x, e.clientY - this.bgPointerDown.y);
      this.bgPointerDown = null;
      if (moved < 5) {
        if (this.selectedRackId !== null) {
          this.callbacks.onRackSelect(null);
        }
        if (this.selectedObjectId !== null) {
          this.selectedObjectId = null;
          this.callbacks.onObjectSelect?.(null);
          this.syncObjects();
        }
      }
    }
  };

  private handleDoubleClick = (e: MouseEvent): void => {
    if (e.button !== 0) return;
    const objectId = this.pickObjectId(e);
    if (objectId) {
      this.callbacks.onObjectOpen?.(objectId);
    }
  };

  private updateAdaptiveWallOpacity(): void {
    const cx = this.room.width / 2;
    const cz = this.room.length / 2;
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    const s = this.glassOpacityScale;
    const front = Math.min(0.45, 0.065 * s);
    const back = Math.min(0.55, 0.17 * s);

    // Las paredes entre la cámara y el interior se vuelven más cristalinas
    this.wallGlassMats.south.opacity = camZ > cz ? front : back;
    this.wallGlassMats.north.opacity = camZ < cz ? front : back;
    this.wallGlassMats.east.opacity = camX > cx ? front : back;
    this.wallGlassMats.west.opacity = camX < cx ? front : back;
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.labelRenderer.setSize(width, height);
  }

  private animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.camTween) {
      this.camTween.t += dt / this.camTween.duration;
      const k = Math.min(1, this.camTween.t);
      const ease = 1 - Math.pow(1 - k, 3);
      this.camera.position.lerpVectors(this.camTween.fromPos, this.camTween.toPos, ease);
      this.controls.target.lerpVectors(this.camTween.fromTarget, this.camTween.toTarget, ease);
      if (k >= 1) {
        this.camera.position.copy(this.camTween.toPos);
        this.controls.target.copy(this.camTween.toTarget);
        const prevDamp = this.controls.enableDamping;
        this.controls.enableDamping = false;
        this.controls.update();
        this.controls.enableDamping = prevDamp;
        this.camTween = null;
      }
    }

    this.controls.update();
    this.updateAdaptiveWallOpacity();

    // Giro suave del ventilador amarillo (invierte sentido y acelera según presurizar / despresurizar)
    if (this.doorRig && (this.door.fanActive || this.airflowMode !== 'idle')) {
      const dir = this.airflowMode === 'depressurize' ? 1 : -1;
      const speed = this.airflowMode !== 'idle' ? 15.5 : 7.5;
      this.doorRig.rotor.rotation.z += dir * dt * speed;
    }

    // Actualización de las simulaciones de gas inerte y flujo de aire
    this.gasSim.update(dt, this.callbacks.onGasStatus);
    this.airflowSim.update(dt);

    this.renderer.render(this.scene, this.camera);
    if (this.annotationsVisible) {
      this.labelRenderer.render(this.scene, this.camera);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('dblclick', this.handleDoubleClick);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    this.controls.dispose();
    this.gasSim.dispose();
    this.airflowSim.dispose();

    for (const vis of this.rackVisuals.values()) vis.dispose();
    this.rackVisuals.clear();
    for (const vis of this.objectVisuals.values()) vis.dispose();
    this.objectVisuals.clear();

    this.doorRig?.dispose();
    this.roomAnnotations?.dispose();
    this.tallestAnnotation?.dispose();
    this.roomStructure?.dispose();
    if (this.guideLine) {
      this.scene.remove(this.guideLine);
      this.guideLine.geometry.dispose();
      (this.guideLine.material as THREE.Material).dispose();
      this.guideLine = null;
    }
    for (const d of this.roomDisposables) d.dispose();

    Object.values(this.wallGlassMats).forEach((m) => m.dispose());
    this.protectedBandMat.dispose();
    this.rackPool.dispose();

    this.floorTex.map.dispose();
    this.floorTex.bumpMap.dispose();
    this.floorTex.roughnessMap.dispose();
    Object.values(this.rackTex).forEach((t) => t.dispose());
    this.clothTex.map.dispose();
    this.clothTex.bumpMap.dispose();
    this.clothTex.roughnessMap.dispose();
    this.mistTex.dispose();
    this.shadowTex.dispose();

    this.studioFloor.geometry.dispose();
    (this.studioFloor.material as THREE.Material).dispose();
    this.studioGrid.geometry.dispose();
    const gm = Array.isArray(this.studioGrid.material)
      ? this.studioGrid.material
      : [this.studioGrid.material];
    gm.forEach((m) => m.dispose());

    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.container) this.container.removeChild(dom);
    if (this.labelRenderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.labelRenderer.domElement);
    }
  }
}
