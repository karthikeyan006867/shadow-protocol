import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  CharacterState,
  CosmeticSuitId,
  DifficultyLevel,
  GadgetId,
  GameState,
  LivePlayerPose,
  MapInteractable,
  Mission,
  Objective,
  PulseShotEvent,
  PuzzleData,
  SecurityCameraDef,
  Settings,
  ZoneDifficulty,
} from '../../types/game';
import { audioEngine } from '../../utils/audio';
import { AgentRuntime, createAgentRuntime, stepAgentFSM } from '../ai/AgentFSM';
import { GADGETS } from '../gadgets/gadgetCatalog';
import { createFacilityMaterials, FacilityMaterials, SUIT_COLOR_HEX } from './materials';
import {
  CameraRig,
  createCameraUnitModel,
  createGuardModel,
  createInteractableModel,
  createOperativeModel,
  createResearcherModel,
  createSecurityDoorModel,
  DoorRig,
  GuardRig,
  InteractableRig,
  OperativeRig,
  ResearcherRig,
} from './models';
import {
  createCyberZoneWallShaderMaterial,
  createTacticalPostShader,
  createVisionConeShaderMaterial,
} from './shaders';
import { getSectorThemeForMission, SectorTheme } from './themes';

export type CameraPreset = 'TACTICAL' | 'CLOSE' | 'SHOULDER' | 'DRONE';

export interface MinimapSnapshot {
  cols: number;
  rows: number;
  localX: number;
  localZ: number;
  localYaw: number;
  localHp: number;
  zoneRadiusFactor: number;
  zoneCenterX: number;
  zoneCenterZ: number;
  zoneMaxRadius: number;
  remotePlayers: Array<{
    uid: string;
    username: string;
    x: number;
    z: number;
    hp: number;
    suitColor: string;
    eliminated: boolean;
  }>;
  bots: Array<{
    id: string;
    x: number;
    z: number;
    stunned: boolean;
    alert: boolean;
    botType?: 'PATROL' | 'HUNTER' | 'SWEEPER' | 'SCOUT';
  }>;
  tasks: Array<{ id: string; x: number; z: number; diff: ZoneDifficulty; done: boolean }>;
  extract?: { x: number; z: number };
}

export interface MultiplayerEngineHooks {
  localUid: string;
  onPoseEmit?: (pose: {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    state: 'idle' | 'walk' | 'run' | 'hide' | 'hack' | 'caught';
    crouching: boolean;
  }) => void;
  onTaskComplete?: (task: MapInteractable) => void;
  onPulseFire?: (shot: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    botId?: string;
    targetUid?: string;
    hitKind: 'none' | 'bot' | 'player';
  }) => void;
  onMinimapSample?: (snap: MinimapSnapshot) => void;
}

export interface SceneCallbacks {
  onStateChange: (state: GameState) => void;
  onOpenPuzzle: (puzzle: PuzzleData) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'warn' | 'danger') => void;
  onMissionEnd: (won: boolean, state: GameState) => void;
  onCameraPresetChange?: (preset: CameraPreset) => void;
  onPerfSample?: (fps: number, drawCalls: number) => void;
  onMinimapSample?: (snap: MinimapSnapshot) => void;
}

export interface ThreeMissionLaunchConfig {
  mission: Mission;
  difficulty: DifficultyLevel;
  suitColor: CosmeticSuitId;
  settings: Settings;
  callbacks: SceneCallbacks;
  multiplayer?: MultiplayerEngineHooks;
}

const TILE_SIZE = 2.0;

// Module-scope reusable math objects (zero GC allocations in the animation loop)
const _projVec = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _rayHit = new THREE.Vector3();

interface CameraUnitRuntime {
  def: SecurityCameraDef;
  currentAngleRad: number;
  disabledTimer: number;
  rig: CameraRig;
  coneMesh: THREE.Mesh;
  coneGeo: THREE.BufferGeometry;
  coneMat: THREE.ShaderMaterial;
  worldX: number;
  worldZ: number;
  lastConeAngle?: number;
}

interface AgentVisual {
  runtime: AgentRuntime;
  kind: 'GUARD' | 'RESEARCHER';
  guardRig?: GuardRig;
  researcherRig?: ResearcherRig;
  coneMesh?: THREE.Mesh;
  coneGeo?: THREE.BufferGeometry;
  coneMat?: THREE.ShaderMaterial;
  badgeEl: HTMLDivElement;
  lastVisible?: boolean;
  lastText?: string;
  lastColor?: string;
  lastLeft?: number;
  lastTop?: number;
  lastConeX?: number;
  lastConeZ?: number;
  lastConeAngle?: number;
}

interface LaserBarrierVisual {
  tx: number;
  ty: number;
  beams: THREE.Mesh[];
}

interface ActivePingVisual {
  x: number;
  z: number;
  remaining: number;
  duration: number;
  kind: 'HOLO_DECOY' | 'DISTRACTION_BEACON';
  group: THREE.Group;
  ring: THREE.Mesh;
}

interface RemotePlayerVisual {
  rig: OperativeRig;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  badgeEl: HTMLDivElement;
  nameEl: HTMLDivElement;
  hpFillEl: HTMLDivElement;
  targetX: number;
  targetZ: number;
  targetYaw: number;
  hp: number;
  eliminated: boolean;
  crouching: boolean;
  username: string;
  state: string;
  suitColor: string;
  lastVisible?: boolean;
  lastLeft?: number;
  lastTop?: number;
  lastBorder?: string;
  lastName?: string;
  lastHpPct?: number;
}

interface PulseTracerVisual {
  beam: THREE.Mesh;
  ring: THREE.Mesh;
  remaining: number;
  duration: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createVisionConeResources(
  rays: number,
  color: number,
  opacity: number
): { geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial; mesh: THREE.Mesh } {
  const vertexCount = rays + 2;
  const positions = new Float32Array(vertexCount * 3);
  const coneUvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];
  for (let i = 1; i <= rays; i++) {
    indices.push(0, i, i + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aConeUv', new THREE.BufferAttribute(coneUvs, 2));
  geo.setIndex(indices);

  const mat = createVisionConeShaderMaterial(color, opacity);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { geo, mat, mesh };
}

export class ThreeMissionEngine {
  private container: HTMLElement;
  private config: ThreeMissionLaunchConfig;
  private mission: Mission;
  private theme: SectorTheme;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envMap: THREE.Texture | null = null;
  private mats: FacilityMaterials;
  private raycaster = new THREE.Raycaster();

  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private postPass: ShaderPass | null = null;
  private viewportWidth = 1280;
  private viewportHeight = 720;
  private adaptiveDownshifted = false;
  private adaptiveCheckFrames = 0;
  private adaptiveCheckElapsed = 0;
  private adaptiveLowStreak = 0;
  private pageHidden = false;
  private staticExtractDef: { x: number; z: number } | undefined;
  private staticTaskDefs: Array<{
    id: string;
    x: number;
    z: number;
    diff: 'EASY' | 'MEDIUM' | 'HARD';
  }> = [];

  private highDetailGroup = new THREE.Group();
  private ambientPoints: THREE.Points | null = null;
  private particleTex: THREE.CanvasTexture | null = null;
  private particlePositions: Float32Array | null = null;
  private particleVelocities: Float32Array | null = null;
  private particleBounds = { w: 48, d: 28 };
  private rimBaseColor = new THREE.Color(0x6366f1);
  private rimAlertColor = new THREE.Color(0xf43f5e);

  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private playerLight!: THREE.PointLight;
  private fogInstance: THREE.FogExp2;

  // Player & World state (x = 3D world X, y = 3D world Z to match AgentFSM signature)
  private playerPos = { x: 0, y: 0 };
  private playerFacingRad = 0;
  private moveTarget: { x: number; y: number } | null = null;
  private joystickVec = { x: 0, y: 0 };
  private touchSprinting = false;
  private characterState: CharacterState = 'IDLE';

  private operativeRig!: OperativeRig;
  private moveMarkerGroup!: THREE.Group;
  private scannerWaveMesh!: THREE.Mesh;

  private agentVisuals: AgentVisual[] = [];
  private cameraUnits: CameraUnitRuntime[] = [];
  private doorRigs = new Map<string, DoorRig>();
  private doorTileMap = new Map<number, string>();
  private interactableRigs = new Map<string, { def: MapInteractable; rig: InteractableRig }>();
  private laserBarriers: LaserBarrierVisual[] = [];
  private activePings: ActivePingVisual[] = [];
  private remotePlayers = new Map<string, RemotePlayerVisual>();
  private pulseTracers: PulseTracerVisual[] = [];
  private seenPulseIds = new Set<string>();
  private zoneWallMesh: THREE.Mesh | null = null;
  private zoneWallMat: THREE.ShaderMaterial | null = null;
  private zoneCenterX = 0;
  private zoneCenterZ = 0;
  private zoneMaxRadius = 40;
  private zoneRadiusFactor = 1;
  private currentZoneRadiusFactor = 1;
  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];

  // Gameplay state
  private completedInteractables = new Set<string>();
  private openDoors = new Set<string>();
  private objectives: Objective[] = [];
  private gadgetCooldowns: Record<GadgetId, number> = {
    HOLO_DECOY: 0,
    SIGNAL_SCANNER: 0,
    DISTRACTION_BEACON: 0,
    KINETIC_BOOST: 0,
    SECURITY_TOOL: 0,
  };
  private activeGadgets: Partial<Record<GadgetId, number>> = {};
  private discoveredClues: string[] = [];
  private scannedNpcIds = new Set<string>();
  private suspectedDecoyId: string | null = null;

  private localHp = 100;
  private isCrouching = false;
  private fireCooldown = 0;
  private empMaxCooldown = 8.0;
  private stamina = 100;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = 0;
  private shockwaveRings: Array<{
    mesh: THREE.Mesh;
    maxRadius: number;
    elapsed: number;
    duration: number;
  }> = [];
  private poseEmitAcc = 0;
  private minimapEmitAcc = 0;
  private zoneDamageAcc = 0;
  private outsideZoneWarned = false;

  private elapsedSec = 0;
  private remainingSec: number | null = null;
  private alertLevel = 0;
  private timesDetected = 0;
  private wasDetectedLastFrame = false;
  private disabledTimer = 0;
  private interactHoldTimer = 0;
  private scannerPulseTimer = 0;
  private isPaused = false;
  private isFinished = false;
  private hudSyncAccumulator = 0;
  private failureReason: string | undefined;

  // Camera rig state
  private cameraPreset: CameraPreset = 'TACTICAL';
  private cameraYaw = 0;
  private targetYaw = 0;
  private zoomFactor = 1.0;
  private targetZoom = 1.0;
  private currentDist = 13.5;
  private currentPitch = 0.92;
  private camFocusX = 0;
  private camFocusZ = 0;
  private isRightDragging = false;
  private lastPointerX = 0;
  private activePointers = new Map<number, { x: number; y: number; type: string }>();
  private touchStartX = 0;
  private touchStartY = 0;
  private touchStartTime = 0;
  private touchDragMoved = false;
  private prevPinchDist: number | null = null;

  // Performance sampling & FPS cap
  private perfFrames = 0;
  private perfElapsed = 0;
  private lastRenderTime = performance.now();
  private frameTick = 0;
  private promptLastVisible = false;
  private promptLastText = '';
  private promptLastLeft = -9999;
  private promptLastTop = -9999;

  // Input & DOM overlay
  private keysDown = new Set<string>();
  private overlayLayer: HTMLDivElement;
  private promptBadgeEl: HTMLDivElement;
  private resizeObserver: ResizeObserver;
  private frameId = 0;
  private disposed = false;
  private lastFrameTime = performance.now();

  constructor(container: HTMLElement, config: ThreeMissionLaunchConfig) {
    this.container = container;
    this.config = config;
    this.mission = config.mission;
    this.theme = getSectorThemeForMission(this.mission.index, this.mission.chapterIndex);
    this.rimBaseColor.setHex(this.theme.rimLightHex);
    this.isSoftwareGl = detectSoftwareWebGL();
    const s = config.settings;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.viewportWidth = width;
    this.viewportHeight = height;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && s.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = this.resolveToneMapping(s.toneMappingMode);
    this.renderer.toneMappingExposure = s.exposure;
    this.renderer.setPixelRatio(this.computeEffectivePixelRatio(s));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && s.shadowQuality !== 'off';
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = this.resolveShadowType(s.shadowSoftness);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.bgHex);
    this.fogInstance = new THREE.FogExp2(this.theme.fogHex, 0.0175);
    this.scene.fog = s.volumetricFog ? this.fogInstance : null;

    this.camera = new THREE.PerspectiveCamera(s.fieldOfView, width / height, 0.25, 180);

    // Studio environment reflection for metallic & glass PBR surfaces (built lazily when enabled)
    this.scene.environment =
      !this.isSoftwareGl && s.environmentReflections ? this.ensureEnvMap() : null;

    const rows = this.mission.tileGrid.length;
    const cols = this.mission.tileGrid[0]?.length ?? 22;
    this.mats = createFacilityMaterials(
      this.renderer,
      config.suitColor,
      this.isSoftwareGl,
      cols,
      rows,
      s.anisotropicFiltering,
      s.translucentGlass,
      this.theme
    );

    // Lazily create HDR Bloom / Post-Processing composer only when enabled
    if (!this.isSoftwareGl && (s.bloomEnabled || s.chromaticAlert)) {
      this.ensureComposer();
    }

    // Floating 3D-projected badge container
    this.overlayLayer = document.createElement('div');
    this.overlayLayer.style.cssText =
      'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2;';
    this.container.appendChild(this.overlayLayer);

    this.promptBadgeEl = document.createElement('div');
    this.promptBadgeEl.style.cssText =
      'position:absolute;top:0;left:0;display:none;will-change:transform;padding:4px 10px;border-radius:6px;background:rgba(10,16,28,0.92);border:1px solid rgba(34,211,238,0.65);color:#e0f2fe;font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,0.45);';
    this.overlayLayer.appendChild(this.promptBadgeEl);

    const extDef = this.mission.interactables.find((i) => i.type === 'extract');
    this.staticExtractDef = extDef ? { x: extDef.x + 0.5, z: extDef.y + 0.5 } : undefined;
    this.staticTaskDefs = this.mission.interactables
      .filter(
        (i) =>
          i.type === 'terminal' ||
          i.type === 'puzzle_terminal' ||
          i.type === 'switch' ||
          i.type === 'fragment'
      )
      .map((i) => ({
        id: i.id,
        x: i.x + 0.5,
        z: i.y + 0.5,
        diff:
          i.type === 'puzzle_terminal'
            ? ('HARD' as const)
            : i.type === 'switch'
            ? ('MEDIUM' as const)
            : ('EASY' as const),
      }));

    this.resetRuntimeState();
    this.setupLighting();
    this.buildFacilityGeometry();
    this.buildAmbientParticles();
    this.buildActorsAndFX();
    this.bindEvents();

    // Snap initial camera position cleanly
    this.camFocusX = this.playerPos.x;
    this.camFocusZ = this.playerPos.y;
    this.updateCameraTransform(1);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.emitState();
    audioEngine.playMissionStart();
    this.lastFrameTime = performance.now();
    this.scheduleLoop();
  }

  private resetRuntimeState(): void {
    this.playerPos = {
      x: (this.mission.spawn.x + 0.5) * TILE_SIZE,
      y: (this.mission.spawn.y + 0.5) * TILE_SIZE,
    };
    this.playerFacingRad = 0;
    this.moveTarget = null;
    this.joystickVec = { x: 0, y: 0 };
    this.characterState = 'IDLE';

    this.completedInteractables.clear();
    this.openDoors.clear();
    this.doorTileMap.clear();
    for (const item of this.mission.interactables) {
      if (item.type === 'door') {
        this.doorTileMap.set(item.y * 1024 + item.x, item.id);
      }
    }
    this.objectives = this.mission.objectives.map((o) => ({
      ...o,
      currentCount: 0,
      completed: false,
    }));

    this.gadgetCooldowns = {
      HOLO_DECOY: 0,
      SIGNAL_SCANNER: 0,
      DISTRACTION_BEACON: 0,
      KINETIC_BOOST: 0,
      SECURITY_TOOL: 0,
    };
    this.activeGadgets = {};
    this.discoveredClues = [];
    this.scannedNpcIds.clear();
    this.suspectedDecoyId = null;

    this.elapsedSec = 0;
    this.remainingSec = this.mission.timeLimitSec;
    this.alertLevel = 0;
    this.timesDetected = 0;
    this.wasDetectedLastFrame = false;
    this.disabledTimer = 0;
    this.interactHoldTimer = 0;
    this.scannerPulseTimer = 0;
    this.isPaused = false;
    this.isFinished = false;
    this.failureReason = undefined;
  }

  private computeEffectivePixelRatio(s: Settings): number {
    if (this.isSoftwareGl || this.adaptiveDownshifted) return 1;
    const isMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768);
    const maxCap = isMobile ? 1.5 : 1.75;
    const baseDpr = Math.min(window.devicePixelRatio || 1, maxCap);
    return THREE.MathUtils.clamp(baseDpr * s.renderScale, 0.5, maxCap);
  }

  private ensureComposer(): void {
    if (this.composer || this.isSoftwareGl) return;
    const s = this.config.settings;
    const width = Math.max(this.viewportWidth, 320);
    const height = Math.max(this.viewportHeight, 240);
    const dpr = this.computeEffectivePixelRatio(s);
    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * dpr)),
      Math.max(1, Math.floor(height * dpr)),
      { type: THREE.HalfFloatType }
    );
    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor((width * dpr) / 2)),
        Math.max(1, Math.floor((height * dpr) / 2))
      ),
      s.bloomStrength,
      0.4,
      0.96
    );
    this.bloomPass.enabled = s.bloomEnabled;
    this.composer.addPass(this.bloomPass);

    this.postPass = new ShaderPass(createTacticalPostShader());
    this.postPass.uniforms.uChromaticEnabled.value = s.chromaticAlert ? 1 : 0;
    this.composer.addPass(this.postPass);
    this.composer.addPass(new OutputPass());
  }

  private ensureEnvMap(): THREE.Texture {
    if (!this.envMap) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envMap = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    }
    return this.envMap;
  }

  private resolveShadowSize(quality: Settings['shadowQuality']): number {
    const isMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768);
    if (isMobile || this.adaptiveDownshifted) return 1024;
    if (quality === 'ultra') return 2048;
    return 1024;
  }

  private resolveShadowType(softness: Settings['shadowSoftness']): THREE.ShadowMapType {
    if (softness === 'basic') return THREE.BasicShadowMap;
    if (softness === 'pcf') return THREE.PCFShadowMap;
    return THREE.PCFSoftShadowMap;
  }

  private resolveToneMapping(mode: Settings['toneMappingMode']): THREE.ToneMapping {
    if (mode === 'agx') return THREE.AgXToneMapping;
    if (mode === 'neutral') return THREE.NeutralToneMapping;
    if (mode === 'reinhard') return THREE.ReinhardToneMapping;
    return THREE.ACESFilmicToneMapping;
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.config.settings.hapticFeedback) return;
    try {
      navigator?.vibrate?.(pattern);
    } catch {
      // Unsupported browser/device
    }
  }

  private setupLighting(): void {
    const s = this.config.settings;
    // Sector-themed hemisphere sky / subterranean bounce
    this.hemiLight = new THREE.HemisphereLight(
      this.theme.hemiSkyHex,
      this.theme.hemiGroundHex,
      s.ambientLightIntensity
    );
    this.scene.add(this.hemiLight);

    // Overhead key light (only shadow caster for crisp performance)
    this.keyLight = new THREE.DirectionalLight(this.theme.keyLightHex, 1.58);
    this.keyLight.position.set(14, 24, 16);
    this.keyLight.castShadow = !this.isSoftwareGl && s.shadowQuality !== 'off';
    const mapSz = this.resolveShadowSize(s.shadowQuality);
    this.keyLight.shadow.mapSize.set(mapSz, mapSz);
    const d = 18;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 62;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Sector-themed rim light for dramatic 3D silhouette edges
    this.rimLight = new THREE.DirectionalLight(this.theme.rimLightHex, 0.68);
    this.rimLight.position.set(-16, 12, -18);
    this.rimLight.visible = s.dynamicLighting;
    this.scene.add(this.rimLight);

    // Subtle personal suit light around the operative
    const suitHex = SUIT_COLOR_HEX[this.config.suitColor] ?? 0x06b6d4;
    this.playerLight = new THREE.PointLight(suitHex, 1.75, 9.0, 1.8);
    this.playerLight.position.set(this.playerPos.x, 1.5, this.playerPos.y);
    this.playerLight.visible = s.dynamicLighting;
    this.scene.add(this.playerLight);
  }

  public applySettings(next: Settings): void {
    if (this.disposed) return;
    this.config.settings = next;

    this.renderer.setPixelRatio(this.computeEffectivePixelRatio(next));
    this.renderer.toneMapping = this.resolveToneMapping(next.toneMappingMode);
    this.renderer.toneMappingExposure = next.exposure;

    const enableShadows = !this.isSoftwareGl && next.shadowQuality !== 'off';
    this.renderer.shadowMap.enabled = enableShadows;
    this.renderer.shadowMap.type = this.resolveShadowType(next.shadowSoftness);
    this.keyLight.castShadow = enableShadows;
    const nextShadowSz = this.resolveShadowSize(next.shadowQuality);
    if (this.keyLight.shadow.mapSize.width !== nextShadowSz) {
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
      this.keyLight.shadow.mapSize.set(nextShadowSz, nextShadowSz);
    }
    this.renderer.shadowMap.needsUpdate = true;

    this.hemiLight.intensity = next.ambientLightIntensity;
    this.scene.environment =
      !this.isSoftwareGl && next.environmentReflections ? this.ensureEnvMap() : null;
    this.scene.fog = next.volumetricFog ? this.fogInstance : null;
    this.rimLight.visible = next.dynamicLighting;
    this.playerLight.visible = next.dynamicLighting;

    if (Math.abs(this.camera.fov - next.fieldOfView) > 0.1) {
      this.camera.fov = next.fieldOfView;
      this.camera.updateProjectionMatrix();
    }

    this.mats.applyQuality(next.anisotropicFiltering, next.translucentGlass);
    this.highDetailGroup.visible = next.architecturalDetail === 'high';
    if (this.ambientPoints) {
      this.ambientPoints.visible = next.ambientParticles;
      const count =
        next.particleFxDensity === 'low' ? 60 : next.particleFxDensity === 'high' ? 180 : 110;
      this.ambientPoints.geometry.setDrawRange(0, count);
    }
    if (!this.isSoftwareGl && (next.bloomEnabled || next.chromaticAlert)) {
      this.ensureComposer();
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = next.bloomEnabled;
      this.bloomPass.strength = next.bloomStrength;
    }
    if (this.postPass) {
      this.postPass.uniforms.uChromaticEnabled.value = next.chromaticAlert ? 1 : 0;
    }
    this.handleResize();
  }

  private buildFacilityGeometry(): void {
    const grid = this.mission.tileGrid;
    const rows = grid.length;
    const cols = grid[0]?.length ?? 22;
    const worldW = cols * TILE_SIZE;
    const worldD = rows * TILE_SIZE;

    // Extended subterranean complex outer deck (prevents floating box look)
    const outerFloorGeo = new THREE.PlaneGeometry(worldW + 70, worldD + 70);
    this.disposableGeos.push(outerFloorGeo);
    const outerFloor = new THREE.Mesh(outerFloorGeo, this.mats.outerDeckMat);
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.set(worldW / 2, -0.04, worldD / 2);
    this.scene.add(outerFloor);

    // Main tiled facility floor
    const floorGeo = new THREE.PlaneGeometry(worldW, worldD);
    this.disposableGeos.push(floorGeo);
    const floor = new THREE.Mesh(floorGeo, this.mats.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(worldW / 2, 0, worldD / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Count walls & glass partitions for instanced batching
    const wallCoords: Array<{ x: number; y: number }> = [];
    const glassCoords: Array<{ x: number; y: number }> = [];

    for (let y = 0; y < rows; y++) {
      const row = grid[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '#') wallCoords.push({ x, y });
        else if (ch === '=') glassCoords.push({ x, y });
        else if (ch === 'D') {
          const doorDef = this.mission.interactables.find(
            (i) => i.type === 'door' && i.x === x && i.y === y
          );
          const rig = createSecurityDoorModel(this.mats, TILE_SIZE);
          rig.root.position.set((x + 0.5) * TILE_SIZE, 0, (y + 0.5) * TILE_SIZE);
          // Rotate doorway 90deg if flanked by walls above/below
          const northWall = grid[y - 1]?.[x] === '#';
          const southWall = grid[y + 1]?.[x] === '#';
          if (northWall && southWall) rig.root.rotation.y = Math.PI / 2;
          this.scene.add(rig.root);
          if (doorDef) this.doorRigs.set(doorDef.id, rig);
        } else if (ch === 'L') {
          this.buildLaserBarrier(x, y, grid);
        }
      }
    }

    // Instanced structural walls (3-part layered height profile: base wall + cap + cyan trim)
    if (wallCoords.length > 0) {
      const wallH = 2.2;
      const wallGeo = new THREE.BoxGeometry(TILE_SIZE, wallH, TILE_SIZE);
      const capGeo = new THREE.BoxGeometry(TILE_SIZE * 0.96, 0.14, TILE_SIZE * 0.96);
      const trimGeo = new THREE.BoxGeometry(TILE_SIZE * 1.01, 0.06, TILE_SIZE * 1.01);
      this.disposableGeos.push(wallGeo, capGeo, trimGeo);

      const wallMesh = new THREE.InstancedMesh(wallGeo, this.mats.wallBodyMat, wallCoords.length);
      const capMesh = new THREE.InstancedMesh(capGeo, this.mats.wallCapMat, wallCoords.length);
      const trimMesh = new THREE.InstancedMesh(trimGeo, this.mats.wallTrimMat, wallCoords.length);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      capMesh.receiveShadow = true;

      const dummy = new THREE.Object3D();
      wallCoords.forEach((wc, idx) => {
        const wx = (wc.x + 0.5) * TILE_SIZE;
        const wz = (wc.y + 0.5) * TILE_SIZE;
        dummy.position.set(wx, wallH / 2, wz);
        dummy.updateMatrix();
        wallMesh.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(wx, wallH + 0.07, wz);
        dummy.updateMatrix();
        capMesh.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(wx, 0.12, wz);
        dummy.updateMatrix();
        trimMesh.setMatrixAt(idx, dummy.matrix);
      });

      wallMesh.computeBoundingSphere();
      capMesh.computeBoundingSphere();
      trimMesh.computeBoundingSphere();
      this.scene.add(wallMesh, capMesh, trimMesh);
    }

    // Instanced translucent cyan glass security partitions
    if (glassCoords.length > 0) {
      const glassGeo = new THREE.BoxGeometry(TILE_SIZE * 0.96, 1.85, TILE_SIZE * 0.24);
      const frameGeo = new THREE.BoxGeometry(TILE_SIZE * 0.98, 0.14, TILE_SIZE * 0.34);
      this.disposableGeos.push(glassGeo, frameGeo);

      const glassMesh = new THREE.InstancedMesh(glassGeo, this.mats.glassMat, glassCoords.length);
      const frameMesh = new THREE.InstancedMesh(frameGeo, this.mats.wallCapMat, glassCoords.length);
      glassMesh.renderOrder = 3;

      const dummy = new THREE.Object3D();
      glassCoords.forEach((gc, idx) => {
        const gx = (gc.x + 0.5) * TILE_SIZE;
        const gz = (gc.y + 0.5) * TILE_SIZE;
        const vertical = grid[gc.y - 1]?.[gc.x] === '#' || grid[gc.y + 1]?.[gc.x] === '#';
        dummy.rotation.set(0, vertical ? Math.PI / 2 : 0, 0);
        dummy.position.set(gx, 0.98, gz);
        dummy.updateMatrix();
        glassMesh.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(gx, 0.07, gz);
        dummy.updateMatrix();
        frameMesh.setMatrixAt(idx, dummy.matrix);
      });

      glassMesh.computeBoundingSphere();
      frameMesh.computeBoundingSphere();
      this.scene.add(glassMesh, frameMesh);
    }

    // Perimeter distant structural pylons outside playable walls for architectural scale
    const pylonGeo = new THREE.BoxGeometry(1.6, 8, 1.6);
    this.disposableGeos.push(pylonGeo);
    const pylonPositions = [
      [-6, -6],
      [worldW + 6, -6],
      [-6, worldD + 6],
      [worldW + 6, worldD + 6],
      [worldW * 0.5, -8],
      [worldW * 0.5, worldD + 8],
    ];
    const pylonMesh = new THREE.InstancedMesh(pylonGeo, this.mats.guardDarkMat, pylonPositions.length);
    const dummy = new THREE.Object3D();
    pylonPositions.forEach(([px, pz], idx) => {
      dummy.position.set(px, 3.8, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pylonMesh.setMatrixAt(idx, dummy.matrix);
    });
    pylonMesh.computeBoundingSphere();
    this.scene.add(pylonMesh);

    // High-detail instanced architectural accents (toggled via architecturalDetail === 'high', zero shadow casters)
    this.highDetailGroup.visible = this.config.settings.architecturalDetail === 'high';
    this.scene.add(this.highDetailGroup);

    // 1. Corner buttress columns on exposed interior/exterior wall vertices
    const isWall = (tx: number, ty: number) => grid[ty]?.[tx] === '#';
    const buttressCoords: Array<{ x: number; z: number }> = [];
    const topStripCoords: Array<{ x: number; z: number }> = [];
    for (const wc of wallCoords) {
      const n = isWall(wc.x, wc.y - 1);
      const s = isWall(wc.x, wc.y + 1);
      const w = isWall(wc.x - 1, wc.y);
      const e = isWall(wc.x + 1, wc.y);
      const adjCount = (n ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0) + (e ? 1 : 0);
      const isCorner = (n || s) && (w || e) && adjCount < 4;
      const isEnd = adjCount <= 1;
      const wx = (wc.x + 0.5) * TILE_SIZE;
      const wz = (wc.y + 0.5) * TILE_SIZE;
      if (isCorner || isEnd) {
        buttressCoords.push({ x: wx, z: wz });
      } else if ((wc.x + wc.y) % 4 === 0 && adjCount < 4) {
        topStripCoords.push({ x: wx, z: wz });
      }
    }
    if (buttressCoords.length > 0) {
      const colGeo = new THREE.BoxGeometry(TILE_SIZE * 1.08, 2.42, TILE_SIZE * 1.08);
      this.disposableGeos.push(colGeo);
      const colMesh = new THREE.InstancedMesh(colGeo, this.mats.wallCapMat, buttressCoords.length);
      buttressCoords.forEach((pt, idx) => {
        dummy.position.set(pt.x, 1.21, pt.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        colMesh.setMatrixAt(idx, dummy.matrix);
      });
      colMesh.computeBoundingSphere();
      this.highDetailGroup.add(colMesh);
    }
    if (topStripCoords.length > 0) {
      const stripGeo = new THREE.BoxGeometry(TILE_SIZE * 0.65, 0.045, TILE_SIZE * 0.65);
      this.disposableGeos.push(stripGeo);
      const stripMesh = new THREE.InstancedMesh(stripGeo, this.mats.emissiveStripMat, topStripCoords.length);
      topStripCoords.forEach((pt, idx) => {
        dummy.position.set(pt.x, 2.38, pt.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stripMesh.setMatrixAt(idx, dummy.matrix);
      });
      stripMesh.computeBoundingSphere();
      this.highDetailGroup.add(stripMesh);
    }

    // 2. Outer perimeter illuminated server-rack towers
    const rackPositions: Array<[number, number]> = [];
    for (let x = 2; x <= worldW - 2; x += 6) {
      rackPositions.push([x, -4.5], [x, worldD + 4.5]);
    }
    for (let z = 3; z <= worldD - 3; z += 6) {
      rackPositions.push([-4.5, z], [worldW + 4.5, z]);
    }
    if (rackPositions.length > 0) {
      const rackGeo = new THREE.BoxGeometry(1.9, 5.4, 1.9);
      this.disposableGeos.push(rackGeo);
      const rackMesh = new THREE.InstancedMesh(rackGeo, this.mats.serverRackMat, rackPositions.length);
      rackPositions.forEach(([rx, rz], idx) => {
        const hScale = 0.8 + ((idx * 17) % 5) * 0.14;
        dummy.position.set(rx, 2.7 * hScale - 0.04, rz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, hScale, 1);
        dummy.updateMatrix();
        rackMesh.setMatrixAt(idx, dummy.matrix);
      });
      rackMesh.computeBoundingSphere();
      this.highDetailGroup.add(rackMesh);
    }

    // 3. Elevated perimeter gantry beams with glowing emissive light bars
    const gantryGeoX = new THREE.BoxGeometry(worldW + 14, 0.45, 0.55);
    const barGeoX = new THREE.BoxGeometry(worldW + 12, 0.08, 0.16);
    this.disposableGeos.push(gantryGeoX, barGeoX);
    for (const gz of [-6, worldD + 6]) {
      const beam = new THREE.Mesh(gantryGeoX, this.mats.guardDarkMat);
      beam.position.set(worldW / 2, 7.6, gz);
      const bar = new THREE.Mesh(barGeoX, this.mats.emissiveStripMat);
      bar.position.set(worldW / 2, 7.34, gz);
      this.highDetailGroup.add(beam, bar);
    }

    // 3b. Distant Cyber Skyline Monoliths (framing the mega compound with neon vertical fiber strips)
    const skylinePositions: Array<{ x: number; z: number; h: number; w: number }> = [];
    const ringPadX = 16;
    const ringPadZ = 16;
    for (let x = -ringPadX; x <= worldW + ringPadX; x += 11) {
      const idx = Math.abs(Math.round(x));
      skylinePositions.push({ x, z: -ringPadZ - (idx % 9), h: 16 + ((idx * 7) % 24), w: 4.5 + (idx % 3) });
      skylinePositions.push({ x, z: worldD + ringPadZ + ((idx * 3) % 9), h: 14 + ((idx * 11) % 26), w: 4.5 + ((idx + 1) % 3) });
    }
    for (let z = -6; z <= worldD + 6; z += 11) {
      const idx = Math.abs(Math.round(z));
      skylinePositions.push({ x: -ringPadX - (idx % 9), z, h: 18 + ((idx * 13) % 22), w: 4.5 + (idx % 3) });
      skylinePositions.push({ x: worldW + ringPadX + ((idx * 5) % 9), z, h: 15 + ((idx * 9) % 24), w: 4.5 + ((idx + 1) % 3) });
    }
    if (skylinePositions.length > 0) {
      const towerGeo = new THREE.BoxGeometry(1, 1, 1);
      const fiberGeo = new THREE.BoxGeometry(0.18, 0.85, 1.04);
      this.disposableGeos.push(towerGeo, fiberGeo);
      const towerMat = new THREE.MeshStandardMaterial({
        color: 0x0b1222,
        roughness: 0.72,
        metalness: 0.55,
      });
      const fiberMat = new THREE.MeshBasicMaterial({
        color: this.theme.rimLightHex,
        transparent: true,
        opacity: 0.42,
      });
      this.disposableMats.push(towerMat, fiberMat);
      const towerMesh = new THREE.InstancedMesh(towerGeo, towerMat, skylinePositions.length);
      const fiberMesh = new THREE.InstancedMesh(fiberGeo, fiberMat, skylinePositions.length);
      skylinePositions.forEach((p, i) => {
        dummy.position.set(p.x, p.h / 2 - 0.5, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.w, p.h, p.w);
        dummy.updateMatrix();
        towerMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x, p.h * 0.45, p.z);
        dummy.scale.set(1, p.h, p.w);
        dummy.updateMatrix();
        fiberMesh.setMatrixAt(i, dummy.matrix);
      });
      towerMesh.computeBoundingSphere();
      fiberMesh.computeBoundingSphere();
      this.scene.add(towerMesh, fiberMesh);
    }

    // 3c. EASY / MEDIUM / HARD Cyber Zone Floor Decals (when mission defines zones)
    if (this.mission.zones && this.mission.zones.length > 0) {
      const zoneColor: Record<ZoneDifficulty, number> = {
        EASY: 0x10b981,
        MEDIUM: 0xf59e0b,
        HARD: 0xf43f5e,
      };
      for (const z of this.mission.zones) {
        const zw = (z.x2 - z.x1) * TILE_SIZE;
        const zd = (z.y2 - z.y1) * TILE_SIZE;
        const cx = ((z.x1 + z.x2) / 2) * TILE_SIZE;
        const cz = ((z.y1 + z.y2) / 2) * TILE_SIZE;
        const col = zoneColor[z.difficulty];

        const washGeo = new THREE.PlaneGeometry(zw - 0.25, zd - 0.25);
        const washMat = new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: z.difficulty === 'HARD' ? 0.085 : 0.05,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        this.disposableGeos.push(washGeo);
        this.disposableMats.push(washMat);
        const wash = new THREE.Mesh(washGeo, washMat);
        wash.rotation.x = -Math.PI / 2;
        wash.position.set(cx, 0.012, cz);
        this.scene.add(wash);

        // Crisp glowing zone border frame
        const borderBoxTmp = new THREE.BoxGeometry(zw - 0.2, 0.04, zd - 0.2);
        const borderGeo = new THREE.EdgesGeometry(borderBoxTmp);
        borderBoxTmp.dispose();
        const borderMat = new THREE.LineBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.42,
        });
        this.disposableGeos.push(borderGeo);
        this.disposableMats.push(borderMat);
        const border = new THREE.LineSegments(borderGeo, borderMat);
        border.position.set(cx, 0.03, cz);
        this.scene.add(border);
      }
    }

    // 3d. Shrinking GLSL Cyber Safe-Zone Wall (multiplayer arena mode)
    this.zoneCenterX = worldW / 2;
    this.zoneCenterZ = worldD / 2;
    this.zoneMaxRadius = Math.hypot(worldW, worldD) * 0.56;
    if (this.config.multiplayer) {
      const wallGeo = new THREE.CylinderGeometry(1, 1, 7.5, 64, 1, true);
      this.zoneWallMat = createCyberZoneWallShaderMaterial(0x22d3ee);
      this.disposableGeos.push(wallGeo);
      this.disposableMats.push(this.zoneWallMat);
      this.zoneWallMesh = new THREE.Mesh(wallGeo, this.zoneWallMat);
      this.zoneWallMesh.position.set(this.zoneCenterX, 3.65, this.zoneCenterZ);
      this.zoneWallMesh.scale.set(this.zoneMaxRadius, 1, this.zoneMaxRadius);
      this.zoneWallMesh.renderOrder = 4;
      this.scene.add(this.zoneWallMesh);
    }

    // Interactable terminals, shards, switches, clues, extraction pad
    for (const item of this.mission.interactables) {
      if (item.type === 'door') continue;
      const rig = createInteractableModel(item.type, item.isSecondary, this.mats);
      rig.root.position.set((item.x + 0.5) * TILE_SIZE, 0, (item.y + 0.5) * TILE_SIZE);
      if (item.isSharedTask && item.zoneDifficulty && rig.accentMat) {
        const taskCol =
          item.zoneDifficulty === 'HARD'
            ? 0xf43f5e
            : item.zoneDifficulty === 'MEDIUM'
            ? 0xf59e0b
            : 0x34d399;
        rig.accentMat.color.setHex(taskCol);
        rig.accentMat.emissive.setHex(taskCol);
        rig.holoMat?.uniforms.uColor.value.setHex(taskCol);
      }
      this.scene.add(rig.root);
      this.interactableRigs.set(item.id, { def: item, rig });
    }
  }

  private buildAmbientParticles(): void {
    const rows = this.mission.tileGrid.length;
    const cols = this.mission.tileGrid[0]?.length ?? 22;
    const worldW = cols * TILE_SIZE;
    const worldD = rows * TILE_SIZE;
    this.particleBounds = { w: worldW + 8, d: worldD + 8 };

    const maxCount = 180;
    const positions = new Float32Array(maxCount * 3);
    const velocities = new Float32Array(maxCount * 3);
    for (let i = 0; i < maxCount; i++) {
      positions[i * 3] = Math.random() * this.particleBounds.w - 4;
      positions[i * 3 + 1] = 0.25 + Math.random() * 5.2;
      positions[i * 3 + 2] = Math.random() * this.particleBounds.d - 4;
      velocities[i * 3] = (Math.random() - 0.5) * 0.28;
      velocities[i * 3 + 1] = 0.08 + Math.random() * 0.18;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.28;
    }
    this.particlePositions = positions;
    this.particleVelocities = velocities;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const s = this.config.settings;
    const initialCount =
      s.particleFxDensity === 'low' ? 60 : s.particleFxDensity === 'high' ? 180 : 110;
    geo.setDrawRange(0, initialCount);

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    this.particleTex = new THREE.CanvasTexture(canvas);
    this.particleTex.colorSpace = THREE.SRGBColorSpace;
    this.particleTex.needsUpdate = true;

    const mat = new THREE.PointsMaterial({
      color: this.theme.particleHex,
      map: this.particleTex,
      size: 0.22,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.ambientPoints = new THREE.Points(geo, mat);
    this.ambientPoints.frustumCulled = false;
    this.ambientPoints.visible = s.ambientParticles;
    this.scene.add(this.ambientPoints);
  }

  private buildLaserBarrier(tx: number, ty: number, grid: string[]): void {
    const cx = (tx + 0.5) * TILE_SIZE;
    const cz = (ty + 0.5) * TILE_SIZE;
    const vertical = grid[ty - 1]?.[tx] === '#' || grid[ty + 1]?.[tx] === '#';

    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    if (vertical) group.rotation.y = Math.PI / 2;

    const stripGeo = new THREE.PlaneGeometry(TILE_SIZE * 0.94, TILE_SIZE * 0.42);
    this.disposableGeos.push(stripGeo);
    const strip = new THREE.Mesh(stripGeo, this.mats.hazardStripeMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.y = 0.012;
    group.add(strip);

    const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.75, 8);
    this.disposableGeos.push(postGeo);
    const leftPost = new THREE.Mesh(postGeo, this.mats.wallCapMat);
    leftPost.position.set(-TILE_SIZE * 0.44, 0.875, 0);
    const rightPost = new THREE.Mesh(postGeo, this.mats.wallCapMat);
    rightPost.position.set(TILE_SIZE * 0.44, 0.875, 0);
    group.add(leftPost, rightPost);

    const beamGeo = new THREE.CylinderGeometry(0.028, 0.028, TILE_SIZE * 0.86, 8);
    this.disposableGeos.push(beamGeo);
    const beams: THREE.Mesh[] = [];
    for (const yHeight of [0.42, 0.92, 1.42]) {
      const beam = new THREE.Mesh(beamGeo, this.mats.laserBeamMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.y = yHeight;
      group.add(beam);
      beams.push(beam);
    }

    this.scene.add(group);
    this.laserBarriers.push({ tx, ty, beams });
  }

  private buildActorsAndFX(): void {
    // 1. Player Operative
    this.operativeRig = createOperativeModel(this.mats);
    this.operativeRig.root.position.set(this.playerPos.x, 0, this.playerPos.y);
    this.scene.add(this.operativeRig.root);

    // 2. Click-to-move 3D waypoint ring
    this.moveMarkerGroup = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.32, 0.44, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.disposableGeos.push(ringGeo);
    this.disposableMats.push(ringMat);
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.04;
    this.moveMarkerGroup.add(ringMesh);
    this.moveMarkerGroup.visible = false;
    this.scene.add(this.moveMarkerGroup);

    // 3. Signal Scanner 3D expanding wave
    const waveGeo = new THREE.TorusGeometry(1, 0.04, 8, 48);
    const waveMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.8,
    });
    this.disposableGeos.push(waveGeo);
    this.disposableMats.push(waveMat);
    this.scannerWaveMesh = new THREE.Mesh(waveGeo, waveMat);
    this.scannerWaveMesh.rotation.x = Math.PI / 2;
    this.scannerWaveMesh.position.y = 0.25;
    this.scannerWaveMesh.visible = false;
    this.scene.add(this.scannerWaveMesh);

    const coneRays = this.isSoftwareGl
      ? 10
      : this.config.settings.particleFxDensity === 'low'
      ? 8
      : this.config.settings.particleFxDensity === 'high'
      ? 16
      : 12;

    // 4. Security Cameras
    for (const camDef of this.mission.cameras) {
      const rig = createCameraUnitModel(this.mats);
      const wx = (camDef.x + 0.5) * TILE_SIZE;
      const wz = (camDef.y + 0.5) * TILE_SIZE;
      rig.root.position.set(wx, 0, wz);
      this.scene.add(rig.root);

      const cone = createVisionConeResources(coneRays, 0xf43f5e, 0.3);
      this.scene.add(cone.mesh);

      this.cameraUnits.push({
        def: camDef,
        currentAngleRad: THREE.MathUtils.degToRad(camDef.baseAngleDeg),
        disabledTimer: 0,
        rig,
        coneMesh: cone.mesh,
        coneGeo: cone.geo,
        coneMat: cone.mat,
        worldX: wx,
        worldZ: wz,
      });
    }

    // 5. Guards & Researchers
    for (const npcDef of this.mission.npcs) {
      const runtime = createAgentRuntime(npcDef, TILE_SIZE);
      const badgeEl = document.createElement('div');
      badgeEl.style.cssText =
        'position:absolute;top:0;left:0;display:none;will-change:transform;padding:2px 7px;border-radius:4px;background:rgba(9,14,26,0.86);border:1px solid rgba(51,65,85,0.8);color:#f8fafc;font-family:JetBrains Mono,monospace;font-size:11px;white-space:nowrap;';
      this.overlayLayer.appendChild(badgeEl);

      if (npcDef.kind === 'GUARD') {
        const botType = npcDef.botType ?? 'PATROL';
        const guardRig = createGuardModel(this.mats, botType);
        guardRig.root.position.set(runtime.x, 0, runtime.y);
        this.scene.add(guardRig.root);

        const coneHex =
          botType === 'HUNTER'
            ? 0xef4444
            : botType === 'SWEEPER'
            ? 0xa855f7
            : botType === 'SCOUT'
            ? 0x10b981
            : 0xf43f5e;
        const cone = createVisionConeResources(coneRays, coneHex, 0.3);
        this.scene.add(cone.mesh);

        this.agentVisuals.push({
          runtime,
          kind: 'GUARD',
          guardRig,
          coneMesh: cone.mesh,
          coneGeo: cone.geo,
          coneMat: cone.mat,
          badgeEl,
        });
      } else {
        const researcherRig = createResearcherModel(this.mats);
        researcherRig.root.position.set(runtime.x, 0, runtime.y);
        this.scene.add(researcherRig.root);

        this.agentVisuals.push({
          runtime,
          kind: 'RESEARCHER',
          researcherRig,
          badgeEl,
        });
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost, false);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost, false);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private handleVisibilityChange = () => {
    this.pageHidden = document.hidden;
    if (!this.pageHidden) {
      this.lastFrameTime = performance.now();
      this.lastRenderTime = performance.now();
    } else {
      this.keysDown.clear();
      this.joystickVec = { x: 0, y: 0 };
    }
  };

  private handleWindowBlur = () => {
    this.keysDown.clear();
    this.joystickVec = { x: 0, y: 0 };
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.isPaused = true;
    this.config.callbacks.onToast('Display context paused — recovering...', 'warn');
  };

  private handleContextRestored = () => {
    this.isPaused = false;
    this.config.callbacks.onToast('Display context restored.', 'success');
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    this.keysDown.add(code);

    if (e.repeat) return;
    const typing =
      document.activeElement instanceof HTMLInputElement ||
      document.activeElement instanceof HTMLTextAreaElement;

    if (code === 'KeyE') {
      this.triggerInteract();
    } else if (code === 'Space' && !typing) {
      e.preventDefault();
      // Smart Space: Dash while moving, or Interact if standing right next to a node and not holding move
      const hasMoveInput =
        this.keysDown.has('KeyW') ||
        this.keysDown.has('KeyA') ||
        this.keysDown.has('KeyS') ||
        this.keysDown.has('KeyD') ||
        this.keysDown.has('ArrowUp') ||
        this.keysDown.has('ArrowDown') ||
        this.keysDown.has('ArrowLeft') ||
        this.keysDown.has('ArrowRight');
      if (!hasMoveInput && this.getNearestInteractable()) {
        this.triggerInteract();
      } else {
        this.triggerDash();
      }
    } else if (code === 'Digit1') {
      this.triggerGadget('HOLO_DECOY');
    } else if (code === 'Digit2') {
      this.triggerGadget('SIGNAL_SCANNER');
    } else if (code === 'Digit3') {
      this.triggerGadget('DISTRACTION_BEACON');
    } else if (code === 'Digit4') {
      this.triggerGadget('KINETIC_BOOST');
    } else if (code === 'Digit5') {
      this.triggerGadget('SECURITY_TOOL');
    } else if (code === 'KeyC') {
      this.cycleCameraPreset();
    } else if (code === 'KeyF') {
      this.triggerFirePulse();
    } else if (code === 'KeyX') {
      this.setCrouching(!this.isCrouching);
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private projectScreenTapToMove(clientX: number, clientY: number): void {
    if (this.isPaused || this.isFinished || !this.config.settings.clickToMove) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _rayMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _rayMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(_rayMouse, this.camera);
    if (this.raycaster.ray.intersectPlane(_floorPlane, _rayHit)) {
      const distToPlayer = Math.hypot(_rayHit.x - this.playerPos.x, _rayHit.z - this.playerPos.y);
      if (distToPlayer < TILE_SIZE * 1.35) {
        this.triggerInteract();
      } else {
        this.moveTarget = { x: _rayHit.x, y: _rayHit.z };
      }
    }
  }

  private handlePointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: 'touch' });
      if (this.activePointers.size === 1) {
        this.touchStartX = e.clientX;
        this.touchStartY = e.clientY;
        this.lastPointerX = e.clientX;
        this.touchStartTime = performance.now();
        this.touchDragMoved = false;
        this.prevPinchDist = null;
      } else if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.touchDragMoved = true;
      }
      return;
    }

    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.altKey)) {
      this.isRightDragging = true;
      this.lastPointerX = e.clientX;
      return;
    }
    if (e.button !== 0) return;
    this.projectScreenTapToMove(e.clientX, e.clientY);
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' && this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: 'touch' });

      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.prevPinchDist !== null && Math.abs(dist - this.prevPinchDist) > 1) {
          const delta = (this.prevPinchDist - dist) * 0.0032;
          this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + delta, 0.6, 1.65);
        }
        this.prevPinchDist = dist;
        this.touchDragMoved = true;
        return;
      }

      if (this.activePointers.size === 1) {
        const totalDist = Math.hypot(e.clientX - this.touchStartX, e.clientY - this.touchStartY);
        if (totalDist > 9) {
          this.touchDragMoved = true;
        }
        const dx = e.clientX - this.lastPointerX;
        this.lastPointerX = e.clientX;
        if (this.touchDragMoved) {
          this.targetYaw -= dx * 0.007 * this.config.settings.mouseSensitivity;
        }
      }
      return;
    }

    if (!this.isRightDragging) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.targetYaw -= dx * 0.008 * this.config.settings.mouseSensitivity;
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      const wasTracked = this.activePointers.has(e.pointerId);
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.prevPinchDist = null;
      }
      if (
        wasTracked &&
        this.activePointers.size === 0 &&
        !this.touchDragMoved &&
        performance.now() - this.touchStartTime < 280
      ) {
        this.projectScreenTapToMove(e.clientX, e.clientY);
      }
      return;
    }

    if (e.button === 2 || e.button === 1 || e.button === 0) {
      this.isRightDragging = false;
    }
  };

  private handleWheel = (e: WheelEvent) => {
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + e.deltaY * 0.0008, 0.6, 1.65);
  };

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const dpr = this.computeEffectivePixelRatio(this.config.settings);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
      this.bloomPass?.resolution.set(
        Math.max(1, Math.floor((width * dpr) / 2)),
        Math.max(1, Math.floor((height * dpr) / 2))
      );
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    this.config.callbacks.onCameraPresetChange?.(preset);
  }

  public cycleCameraPreset(): void {
    const order: CameraPreset[] = this.config.multiplayer
      ? ['TACTICAL', 'SHOULDER', 'CLOSE', 'DRONE']
      : ['TACTICAL', 'CLOSE', 'SHOULDER', 'DRONE'];
    const next = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    this.setCameraPreset(next);
    this.config.callbacks.onToast(`3D Camera View: ${next}`, 'info');
  }

  public rotateCameraYaw(deltaRad: number): void {
    this.targetYaw += deltaRad;
  }

  public zoomCamera(deltaFactor: number): void {
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + deltaFactor, 0.6, 1.65);
  }

  public setJoystickVector(vx: number, vy: number): void {
    this.joystickVec = { x: vx, y: vy };
    if (Math.abs(vx) > 0.08 || Math.abs(vy) > 0.08) {
      this.moveTarget = null;
    }
  }

  public setSprinting(sprinting: boolean): void {
    this.touchSprinting = sprinting;
  }

  public setCrouching(crouching: boolean): void {
    this.isCrouching = crouching;
  }

  public setZoneRadiusFactor(factor: number): void {
    this.zoneRadiusFactor = THREE.MathUtils.clamp(factor, 0.42, 1.0);
  }

  public syncSharedTasksCompleted(taskIds: string[]): void {
    for (const id of taskIds) {
      this.completedInteractables.add(id);
    }
  }

  public syncStunnedBots(stunnedBots: Record<string, number>): void {
    const now = Date.now();
    for (const ag of this.agentVisuals) {
      if (ag.kind !== 'GUARD') continue;
      const until = stunnedBots[ag.runtime.def.id];
      if (until && until > now) {
        ag.runtime.disabledTimer = Math.max(ag.runtime.disabledTimer, (until - now) / 1000);
      }
    }
  }

  public syncRemotePlayers(players: Record<string, LivePlayerPose>, localUid: string): void {
    // Update local HP from authoritative server copy if present
    const selfPose = players[localUid];
    if (selfPose && Number.isFinite(selfPose.hp)) {
      this.localHp = selfPose.hp;
    }

    const activeUids = new Set<string>();
    for (const [uid, pose] of Object.entries(players)) {
      if (uid === localUid) continue;
      activeUids.add(uid);
      let entry = this.remotePlayers.get(uid);
      const resolvedHex = `#${(SUIT_COLOR_HEX[pose.suitColor] ?? 0x22d3ee).toString(16).padStart(6, '0')}`;
      const isEliminated = pose.hp <= 0;
      if (!entry) {
        const rig = createOperativeModel(this.mats);
        rig.root.position.set(pose.x, 0, pose.z);
        const haloMat = new THREE.MeshBasicMaterial({
          color: resolvedHex,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        });
        const haloGeo = new THREE.RingGeometry(0.55, 0.68, 28);
        const haloMesh = new THREE.Mesh(haloGeo, haloMat);
        haloMesh.rotation.x = -Math.PI / 2;
        haloMesh.position.y = 0.04;
        rig.root.add(haloMesh);
        this.disposableGeos.push(haloGeo);
        this.disposableMats.push(haloMat);
        this.scene.add(rig.root);

        const badgeEl = document.createElement('div');
        badgeEl.style.cssText =
          'position:absolute;top:0;left:0;display:none;transform:translate(-50%,-100%);padding:3px 7px;border-radius:6px;background:rgba(5,9,17,0.9);border:1px solid rgba(56,189,248,0.45);color:#f8fafc;font-family:JetBrains Mono,monospace;font-size:11px;white-space:nowrap;min-width:68px;text-align:center;';
        const nameEl = document.createElement('div');
        nameEl.style.cssText = 'font-weight:700;line-height:1.1;margin-bottom:2px;';
        const hpWrap = document.createElement('div');
        hpWrap.style.cssText =
          'width:100%;height:3px;border-radius:2px;background:rgba(51,65,85,0.85);overflow:hidden;';
        const hpFillEl = document.createElement('div');
        hpFillEl.style.cssText = 'height:100%;background:#34d399;width:100%;';
        hpWrap.appendChild(hpFillEl);
        badgeEl.appendChild(nameEl);
        badgeEl.appendChild(hpWrap);
        this.overlayLayer.appendChild(badgeEl);

        entry = {
          rig,
          haloMesh,
          haloMat,
          badgeEl,
          nameEl,
          hpFillEl,
          targetX: pose.x,
          targetZ: pose.z,
          targetYaw: pose.yaw,
          hp: pose.hp,
          eliminated: isEliminated,
          crouching: pose.crouching,
          username: pose.username,
          state: pose.state,
          suitColor: resolvedHex,
        };
        this.remotePlayers.set(uid, entry);
      }

      entry.targetX = pose.x;
      entry.targetZ = pose.z;
      entry.targetYaw = pose.yaw;
      entry.hp = pose.hp;
      entry.eliminated = isEliminated;
      entry.crouching = pose.crouching;
      entry.username = pose.username;
      entry.state = pose.state;
      if (entry.suitColor !== resolvedHex) {
        entry.suitColor = resolvedHex;
        entry.haloMat.color.set(resolvedHex);
      }
    }

    // Remove disconnected players cleanly
    for (const [uid, entry] of this.remotePlayers.entries()) {
      if (!activeUids.has(uid)) {
        this.scene.remove(entry.rig.root);
        entry.badgeEl.remove();
        this.remotePlayers.delete(uid);
      }
    }
  }

  private spawnPulseTracerVisual(x1: number, z1: number, x2: number, z2: number, colorHex: number): void {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.max(0.4, Math.hypot(dx, dz));
    const beamGeo = new THREE.CylinderGeometry(0.045, 0.045, len, 6);
    const beamMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set((x1 + x2) / 2, 1.05, (z1 + z2) / 2);
    beam.rotation.z = Math.PI / 2;
    beam.rotation.y = -Math.atan2(dz, dx);
    this.scene.add(beam);

    const ringGeo = new THREE.RingGeometry(0.18, 0.34, 20);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x2, 0.14, z2);
    this.scene.add(ring);

    this.pulseTracers.push({ beam, ring, remaining: 0.28, duration: 0.28 });
  }

  public spawnRemotePulses(pulses: PulseShotEvent[]): void {
    for (const p of pulses) {
      if (this.seenPulseIds.has(p.id)) continue;
      this.seenPulseIds.add(p.id);
      if (this.seenPulseIds.size > 80) {
        const first = this.seenPulseIds.values().next().value;
        if (first) this.seenPulseIds.delete(first);
      }
      if (p.senderUid === this.config.multiplayer?.localUid) continue;
      const col = p.hitKind === 'player' ? 0xf43f5e : p.hitKind === 'bot' ? 0xf59e0b : 0x22d3ee;
      this.spawnPulseTracerVisual(p.x1, p.z1, p.x2, p.z2, col);
    }
  }

  private spawnShockwaveRing(
    x: number,
    z: number,
    maxRadius: number,
    colorHex: number,
    duration = 0.55
  ): void {
    const geo = new THREE.RingGeometry(0.84, 1.0, 36);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.24, z);
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    this.shockwaveRings.push({ mesh, maxRadius, elapsed: 0, duration });
  }

  public triggerDash(): void {
    if (this.isPaused || this.isFinished || this.disabledTimer > 0) return;
    if (this.dashCooldown > 0 || this.stamina < 40) return;

    let inX = this.joystickVec.x;
    let inY = this.joystickVec.y;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) inX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) inX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) inY -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) inY += 1;

    if (Math.abs(inX) > 0.05 || Math.abs(inY) > 0.05) {
      const mag = Math.hypot(inX, inY);
      const cosY = Math.cos(this.cameraYaw);
      const sinY = Math.sin(this.cameraYaw);
      this.dashDirX = (inX / mag) * cosY + (inY / mag) * sinY;
      this.dashDirZ = -(inX / mag) * sinY + (inY / mag) * cosY;
      this.playerFacingRad = Math.atan2(this.dashDirZ, this.dashDirX);
    } else {
      this.dashDirX = Math.cos(this.playerFacingRad);
      this.dashDirZ = Math.sin(this.playerFacingRad);
    }

    this.stamina = Math.max(0, this.stamina - 40);
    this.dashTimer = 0.17;
    this.dashCooldown = 0.45;
    this.moveTarget = null;
    this.spawnShockwaveRing(this.playerPos.x, this.playerPos.y, 1.8, 0x22d3ee, 0.3);
    audioEngine.playGadget('KINETIC_BOOST');
    this.vibrate(12);
    this.emitState();
  }

  public triggerFirePulse(): void {
    if (this.isPaused || this.isFinished || this.fireCooldown > 0) return;

    // Single-player radial EMP Disruptor: stuns all nearby bots & cameras!
    if (!this.config.multiplayer) {
      this.fireCooldown = this.empMaxCooldown;
      const empRadius = 7.4;
      let stunnedBots = 0;
      let stunnedCams = 0;

      for (const ag of this.agentVisuals) {
        if (ag.kind !== 'GUARD') continue;
        const d = Math.hypot(ag.runtime.x - this.playerPos.x, ag.runtime.y - this.playerPos.y);
        if (d <= empRadius) {
          ag.runtime.disabledTimer = Math.max(ag.runtime.disabledTimer, 5.5);
          ag.runtime.alertProgress = 0;
          ag.runtime.state = 'OBSERVE';
          stunnedBots++;
        }
      }
      for (const cam of this.cameraUnits) {
        const d = Math.hypot(cam.worldX - this.playerPos.x, cam.worldZ - this.playerPos.y);
        if (d <= empRadius) {
          cam.disabledTimer = Math.max(cam.disabledTimer, 6.0);
          stunnedCams++;
        }
      }

      this.spawnShockwaveRing(this.playerPos.x, this.playerPos.y, empRadius, 0x38bdf8, 0.55);
      audioEngine.playGadget('SECURITY_TOOL');
      this.vibrate([16, 20, 16]);
      if (stunnedBots > 0 || stunnedCams > 0) {
        this.config.callbacks.onToast(
          `EMP stunned ${stunnedBots} bot${stunnedBots === 1 ? '' : 's'}${
            stunnedCams > 0 ? ` & ${stunnedCams} cam${stunnedCams === 1 ? '' : 's'}` : ''
          }!`,
          'success'
        );
      } else {
        this.config.callbacks.onToast('EMP pulse discharged — no threats in range.', 'info');
      }
      this.emitState();
      return;
    }

    this.fireCooldown = 0.48;

    const range = 13.5;
    const halfCone = 0.52;
    const fx = Math.cos(this.playerFacingRad);
    const fz = Math.sin(this.playerFacingRad);

    let hitKind: 'none' | 'bot' | 'player' = 'none';
    let botId: string | undefined;
    let targetUid: string | undefined;
    let bestDist = range;
    let endX = this.playerPos.x + fx * range;
    let endZ = this.playerPos.y + fz * range;

    // Check patrolling Cyber-Bots in forward cone
    for (const ag of this.agentVisuals) {
      if (ag.kind !== 'GUARD' || ag.runtime.disabledTimer > 0) continue;
      const dx = ag.runtime.x - this.playerPos.x;
      const dz = ag.runtime.y - this.playerPos.y;
      const dist = Math.hypot(dx, dz);
      if (dist > bestDist || dist < 0.2) continue;
      const diff = Math.abs(
        Math.atan2(
          Math.sin(Math.atan2(dz, dx) - this.playerFacingRad),
          Math.cos(Math.atan2(dz, dx) - this.playerFacingRad)
        )
      );
      if (diff <= halfCone) {
        bestDist = dist;
        hitKind = 'bot';
        botId = ag.runtime.def.id;
        targetUid = undefined;
        endX = ag.runtime.x;
        endZ = ag.runtime.y;
      }
    }

    // Check real remote players in forward cone
    for (const [uid, rp] of this.remotePlayers.entries()) {
      if (rp.eliminated) continue;
      const dx = rp.rig.root.position.x - this.playerPos.x;
      const dz = rp.rig.root.position.z - this.playerPos.y;
      const dist = Math.hypot(dx, dz);
      if (dist > bestDist || dist < 0.2) continue;
      const diff = Math.abs(
        Math.atan2(
          Math.sin(Math.atan2(dz, dx) - this.playerFacingRad),
          Math.cos(Math.atan2(dz, dx) - this.playerFacingRad)
        )
      );
      if (diff <= halfCone) {
        bestDist = dist;
        hitKind = 'player';
        targetUid = uid;
        botId = undefined;
        endX = rp.rig.root.position.x;
        endZ = rp.rig.root.position.z;
      }
    }

    // Immediate local bot stun feedback
    if (hitKind === 'bot' && botId) {
      const ag = this.agentVisuals.find((a) => a.runtime.def.id === botId);
      if (ag) ag.runtime.disabledTimer = Math.max(ag.runtime.disabledTimer, 6);
      this.config.callbacks.onToast('EMP pulse stunned Cyber-Bot (6s)!', 'success');
    } else if (hitKind === 'player') {
      this.config.callbacks.onToast('EMP pulse struck target operative!', 'warn');
    }

    const col = hitKind === 'player' ? 0xf43f5e : hitKind === 'bot' ? 0xf59e0b : 0x22d3ee;
    this.spawnPulseTracerVisual(this.playerPos.x, this.playerPos.y, endX, endZ, col);
    audioEngine.playGadget('SECURITY_TOOL');
    this.vibrate(14);
    this.config.multiplayer.onPulseFire?.({
      x1: this.playerPos.x,
      z1: this.playerPos.y,
      x2: endX,
      z2: endZ,
      botId,
      targetUid,
      hitKind,
    });
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.keysDown.clear();
      this.moveTarget = null;
      this.joystickVec = { x: 0, y: 0 };
    }
    this.emitState();
  }

  public triggerInteract(): void {
    if (this.isPaused || this.isFinished || this.disabledTimer > 0) return;

    const nearest = this.getNearestInteractable();
    if (nearest) {
      this.interactWithObject(nearest);
      return;
    }

    const nearbyNpc = this.agentVisuals.find(
      (a) =>
        a.kind === 'RESEARCHER' &&
        Math.hypot(a.runtime.x - this.playerPos.x, a.runtime.y - this.playerPos.y) < TILE_SIZE * 1.65
    );
    if (nearbyNpc) {
      const statement = `${nearbyNpc.runtime.def.name}: "${nearbyNpc.runtime.def.clueStatement}"`;
      if (!this.discoveredClues.includes(statement)) {
        this.discoveredClues.push(statement);
      }
      audioEngine.playClick();
      this.config.callbacks.onToast(statement, 'info');
      this.emitState();
    }
  }

  public triggerGadget(id: GadgetId): void {
    if (this.isPaused || this.isFinished || this.disabledTimer > 0) return;
    if (this.gadgetCooldowns[id] > 0) return;

    const spec = GADGETS.find((g) => g.id === id);
    if (!spec) return;

    this.gadgetCooldowns[id] = spec.cooldownSec;
    this.activeGadgets[id] = spec.durationSec;
    audioEngine.playGadget(id);
    this.vibrate(18);

    if (id === 'HOLO_DECOY') {
      this.spawnPingVisual(this.playerPos.x, this.playerPos.y, spec.durationSec, 'HOLO_DECOY');
      this.config.callbacks.onToast('Holo Decoy projected — drawing nearby patrols.', 'info');
    } else if (id === 'DISTRACTION_BEACON') {
      const bx = this.playerPos.x + Math.cos(this.playerFacingRad) * TILE_SIZE * 2.5;
      const bz = this.playerPos.y + Math.sin(this.playerFacingRad) * TILE_SIZE * 2.5;
      const valid = this.isWalkableWorld(bx, bz);
      this.spawnPingVisual(
        valid ? bx : this.playerPos.x,
        valid ? bz : this.playerPos.y,
        spec.durationSec,
        'DISTRACTION_BEACON'
      );
      this.config.callbacks.onToast('Distraction Beacon deployed ahead.', 'info');
    } else if (id === 'SIGNAL_SCANNER') {
      this.scannerPulseTimer = 1.6;
      let decoyDetected = false;
      for (const ag of this.agentVisuals) {
        const dist = Math.hypot(ag.runtime.x - this.playerPos.x, ag.runtime.y - this.playerPos.y);
        if (ag.kind === 'RESEARCHER' && dist <= spec.rangeTiles * TILE_SIZE) {
          this.scannedNpcIds.add(ag.runtime.def.id);
          if (ag.runtime.def.isDecoy) {
            decoyDetected = true;
            const clue = `[SCAN] ${ag.runtime.def.name}: ${
              ag.runtime.def.suspiciousBehavior ?? 'Anomalous signal tampering detected.'
            }`;
            if (!this.discoveredClues.includes(clue)) this.discoveredClues.push(clue);
          } else {
            const clue = `[SCAN] ${ag.runtime.def.name}: Signal signature verified clean.`;
            if (!this.discoveredClues.includes(clue)) this.discoveredClues.push(clue);
          }
        }
      }
      this.config.callbacks.onToast(
        decoyDetected
          ? 'Signal Scanner detected Decoy frequency tampering nearby!'
          : 'Signal Scanner sweep complete — security arcs highlighted.',
        decoyDetected ? 'warn' : 'info'
      );
    } else if (id === 'KINETIC_BOOST') {
      this.config.callbacks.onToast('Kinetic Boost active (+45% speed).', 'info');
    } else if (id === 'SECURITY_TOOL') {
      let disabledCount = 0;
      for (const cam of this.cameraUnits) {
        if (Math.hypot(cam.worldX - this.playerPos.x, cam.worldZ - this.playerPos.y) <= spec.rangeTiles * TILE_SIZE) {
          cam.disabledTimer = spec.durationSec;
          disabledCount++;
        }
      }
      for (const ag of this.agentVisuals) {
        if (
          ag.kind === 'GUARD' &&
          Math.hypot(ag.runtime.x - this.playerPos.x, ag.runtime.y - this.playerPos.y) <= spec.rangeTiles * TILE_SIZE
        ) {
          ag.runtime.disabledTimer = spec.durationSec;
          disabledCount++;
        }
      }
      this.config.callbacks.onToast(
        disabledCount > 0
          ? `Security Bypass disabled ${disabledCount} unit(s) for 6s.`
          : 'Security Bypass pulsed — no systems in close range.',
        disabledCount > 0 ? 'success' : 'info'
      );
    }

    this.emitState();
  }

  private spawnPingVisual(
    x: number,
    z: number,
    duration: number,
    kind: 'HOLO_DECOY' | 'DISTRACTION_BEACON'
  ): void {
    const col = kind === 'HOLO_DECOY' ? 0x22d3ee : 0xf59e0b;
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.55,
      wireframe: kind === 'HOLO_DECOY',
    });
    const core = new THREE.Mesh(
      kind === 'HOLO_DECOY'
        ? new THREE.CylinderGeometry(0.25, 0.28, 1.35, 10)
        : new THREE.OctahedronGeometry(0.24, 0),
      mat
    );
    core.position.y = kind === 'HOLO_DECOY' ? 0.72 : 0.4;
    group.add(core);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.48, 24),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(ring);

    this.scene.add(group);
    this.activePings.push({ x, z, remaining: duration, duration, kind, group, ring });
  }

  public completePuzzle(interactableId: string): void {
    if (this.completedInteractables.has(interactableId)) return;
    this.completedInteractables.add(interactableId);
    const def = this.mission.interactables.find((i) => i.id === interactableId);
    if (def?.isSharedTask && this.config.multiplayer) {
      this.config.multiplayer.onTaskComplete?.(def);
    } else {
      this.advanceObjective('puzzle', interactableId);
    }
    audioEngine.playObjectiveComplete();
    this.config.callbacks.onToast(
      def?.isSharedTask ? `${def.label} uploaded to squad!` : 'Terminal decryption complete.',
      'success'
    );
    this.emitState();
  }

  public accuseDecoy(npcId: string): void {
    if (this.isFinished) return;
    this.suspectedDecoyId = npcId;
    const target = this.agentVisuals.find((a) => a.runtime.def.id === npcId);
    if (!target) return;

    if (target.runtime.def.isDecoy) {
      target.runtime.disabledTimer = 999;
      this.advanceObjective('identify_decoy');
      audioEngine.playObjectiveComplete();
      this.config.callbacks.onToast(`Decoy confirmed: ${target.runtime.def.name} isolated.`, 'success');
    } else {
      this.alertLevel = Math.min(90, this.alertLevel + 35);
      audioEngine.playAlert();
      this.config.callbacks.onToast(`False accusation on ${target.runtime.def.name}! Alert level spiked.`, 'danger');
    }
    this.emitState();
  }

  private interactWithObject(item: MapInteractable): void {
    if (item.type === 'extract') {
      if (!this.areNonExtractPrimaryObjectivesDone()) {
        this.config.callbacks.onToast('Complete all primary objectives before extracting.', 'warn');
        audioEngine.playAlert();
        return;
      }
      this.advanceObjective('extract', item.id);
      this.finishMission(true);
      return;
    }

    if (this.completedInteractables.has(item.id)) return;

    if (item.type === 'puzzle_terminal') {
      this.interactHoldTimer = 0.4;
      this.config.callbacks.onOpenPuzzle({
        interactableId: item.id,
        title: item.label,
        puzzleType: item.puzzleType ?? 'circuit',
        nodeCount: item.nodeCount,
      });
      return;
    }

    this.completedInteractables.add(item.id);
    this.interactHoldTimer = 0.45;
    audioEngine.playObjectiveComplete();
    this.vibrate(22);

    const isSecondary = Boolean(item.isSecondary);
    if (item.isSharedTask && this.config.multiplayer) {
      this.config.multiplayer.onTaskComplete?.(item);
      this.config.callbacks.onToast(`${item.label} synced to squad!`, 'success');
    } else if (item.type === 'switch') {
      if (item.linkedId) this.openDoors.add(item.linkedId);
      this.advanceObjective('switch', item.id, isSecondary);
      this.config.callbacks.onToast(`${item.label} activated — barrier unlocked.`, 'success');
    } else if (item.type === 'terminal') {
      this.advanceObjective('terminal', item.id, isSecondary);
      this.config.callbacks.onToast(`${item.label} synchronized.`, 'success');
    } else if (item.type === 'fragment') {
      this.advanceObjective('fragment', item.id, isSecondary);
      this.config.callbacks.onToast(`${item.label} acquired.`, 'success');
    } else if (item.type === 'clue') {
      const text = `[LOG] ${item.label}: ${item.clueText ?? ''}`;
      if (!this.discoveredClues.includes(text)) this.discoveredClues.push(text);
      this.advanceObjective('terminal', item.id, isSecondary);
      this.config.callbacks.onToast(text, 'info');
    }

    this.emitState();
  }

  private advanceObjective(
    type: Objective['type'],
    targetId?: string,
    isSecondarySource = false
  ): void {
    for (const obj of this.objectives) {
      if (obj.completed || obj.type !== type) continue;
      if (obj.targetId) {
        if (obj.targetId !== targetId) continue;
      } else if (obj.primary && isSecondarySource) {
        continue;
      }
      obj.currentCount = Math.min(obj.requiredCount ?? 1, obj.currentCount + 1);
      if (obj.currentCount >= (obj.requiredCount ?? 1)) {
        obj.completed = true;
      }
    }
  }

  private areNonExtractPrimaryObjectivesDone(): boolean {
    return this.objectives.filter((o) => o.primary && o.type !== 'extract').every((o) => o.completed);
  }

  private scheduleLoop(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => {
            if (!this.disposed) this.tick();
          }, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    if (this.pageHidden) {
      this.frameId = window.setTimeout(() => {
        if (!this.disposed) this.tick();
      }, 250);
      return;
    }

    const now = performance.now();
    const cap = this.config.settings.fpsCap;
    if (!this.isSoftwareGl && cap > 0) {
      const minIntervalMs = 1000 / cap;
      if (now - this.lastRenderTime < minIntervalMs * 0.92) {
        this.scheduleLoop();
        return;
      }
    }
    this.lastRenderTime = now;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.frameTick++;

    // Camera keyboard orbit (Q / R) remains responsive even when paused
    if (this.keysDown.has('KeyQ')) this.targetYaw += 1.8 * dt;
    if (this.keysDown.has('KeyR')) this.targetYaw -= 1.8 * dt;

    if (!this.isPaused && !this.isFinished) {
      this.stepSimulation(dt);
    }

    this.updateVisualsAndCamera(dt);

    // Update shadow map at 30 Hz instead of every frame to halve GPU shadow cost
    if (this.renderer.shadowMap.enabled && (!this.isPaused || this.frameTick < 2) && this.frameTick % 2 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    const s = this.config.settings;
    if (
      !this.isSoftwareGl &&
      !this.adaptiveDownshifted &&
      this.composer &&
      (s.bloomEnabled || s.chromaticAlert)
    ) {
      if (this.postPass) {
        this.postPass.uniforms.uTime.value = this.elapsedSec;
        this.postPass.uniforms.uAlert.value = THREE.MathUtils.clamp(this.alertLevel / 100, 0, 1);
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.updateProjectedBadges();

    // Adaptive performance guard: downshift heavy effects once if sustained FPS stays low
    if (!this.isSoftwareGl && !this.adaptiveDownshifted && !this.isPaused) {
      this.adaptiveCheckFrames++;
      this.adaptiveCheckElapsed += dt;
      if (this.adaptiveCheckElapsed >= 1.0) {
        const currentFps = this.adaptiveCheckFrames / this.adaptiveCheckElapsed;
        if (currentFps < 26) {
          this.adaptiveLowStreak++;
          if (this.adaptiveLowStreak >= 2) {
            this.adaptiveDownshifted = true;
            this.handleResize();
          }
        } else {
          this.adaptiveLowStreak = 0;
        }
        this.adaptiveCheckFrames = 0;
        this.adaptiveCheckElapsed = 0;
      }
    }

    if (this.config.settings.showPerfOverlay && this.config.callbacks.onPerfSample) {
      this.perfFrames++;
      this.perfElapsed += dt;
      if (this.perfElapsed >= 0.5) {
        const fps = Math.round(this.perfFrames / this.perfElapsed);
        const drawCalls = this.renderer.info.render.calls;
        this.config.callbacks.onPerfSample(fps, drawCalls);
        this.perfFrames = 0;
        this.perfElapsed = 0;
      }
    }

    this.scheduleLoop();
  }

  private stepSimulation(dt: number): void {
    this.elapsedSec += dt;
    if (this.remainingSec !== null) {
      this.remainingSec = Math.max(0, this.remainingSec - dt);
      if (this.remainingSec <= 0) {
        this.failureReason = 'Mission timer expired before extraction.';
        this.finishMission(false);
        return;
      }
    }

    // Cooldowns & gadget timers
    (Object.keys(this.gadgetCooldowns) as GadgetId[]).forEach((g) => {
      if (this.gadgetCooldowns[g] > 0) {
        this.gadgetCooldowns[g] = Math.max(0, this.gadgetCooldowns[g] - dt);
      }
      const active = this.activeGadgets[g];
      if (active !== undefined) {
        const next = active - dt;
        if (next <= 0) delete this.activeGadgets[g];
        else this.activeGadgets[g] = next;
      }
    });

    if (this.scannerPulseTimer > 0) this.scannerPulseTimer = Math.max(0, this.scannerPulseTimer - dt);
    if (this.interactHoldTimer > 0) this.interactHoldTimer = Math.max(0, this.interactHoldTimer - dt);
    if (this.disabledTimer > 0) this.disabledTimer = Math.max(0, this.disabledTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    for (let i = this.pulseTracers.length - 1; i >= 0; i--) {
      const tr = this.pulseTracers[i];
      tr.remaining -= dt;
      if (tr.remaining <= 0) {
        this.scene.remove(tr.beam, tr.ring);
        tr.beam.geometry.dispose();
        (tr.beam.material as THREE.Material).dispose();
        tr.ring.geometry.dispose();
        (tr.ring.material as THREE.Material).dispose();
        this.pulseTracers.splice(i, 1);
      } else {
        const t = tr.remaining / tr.duration;
        (tr.beam.material as THREE.MeshBasicMaterial).opacity = t * 0.92;
        (tr.ring.material as THREE.MeshBasicMaterial).opacity = t * 0.85;
        const s = 1 + (1 - t) * 3.8;
        tr.ring.scale.set(s, s, 1);
      }
    }

    for (let i = this.activePings.length - 1; i >= 0; i--) {
      const p = this.activePings[i];
      p.remaining -= dt;
      if (p.remaining <= 0) {
        this.scene.remove(p.group);
        p.group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            (child.material as THREE.Material).dispose();
          }
        });
        this.activePings.splice(i, 1);
      }
    }

    // Move Player
    this.updatePlayerMovement(dt);

    // Shrinking cyber safe-zone check in multiplayer mode
    if (this.config.multiplayer) {
      const zoneRadius = this.zoneMaxRadius * this.currentZoneRadiusFactor;
      const distCenter = Math.hypot(
        this.playerPos.x - this.zoneCenterX,
        this.playerPos.y - this.zoneCenterZ
      );
      if (distCenter > zoneRadius) {
        if (!this.outsideZoneWarned) {
          this.outsideZoneWarned = true;
          this.config.callbacks.onToast('WARNING: Outside safe cyber perimeter! Move inward.', 'danger');
        }
        this.zoneDamageAcc += dt;
        if (this.zoneDamageAcc >= 1.2) {
          this.zoneDamageAcc = 0;
          this.localHp = Math.max(5, this.localHp - 4);
        }
      } else {
        this.outsideZoneWarned = false;
        this.zoneDamageAcc = 0;
      }
    }

    // Auto-extract when primary objectives complete (campaign / non-MP only)
    if (!this.config.multiplayer) {
      const ext = this.mission.interactables.find((i) => i.type === 'extract');
      if (ext && this.areNonExtractPrimaryObjectivesDone()) {
        const ex = (ext.x + 0.5) * TILE_SIZE;
        const ez = (ext.y + 0.5) * TILE_SIZE;
        if (Math.hypot(this.playerPos.x - ex, this.playerPos.y - ez) < TILE_SIZE * 0.65) {
          this.advanceObjective('extract', ext.id);
          this.finishMission(true);
          return;
        }
      }
    }

    // Update Security Cameras
    for (const cam of this.cameraUnits) {
      if (cam.disabledTimer > 0) {
        cam.disabledTimer = Math.max(0, cam.disabledTimer - dt);
      } else {
        const halfArc = THREE.MathUtils.degToRad(cam.def.sweepArcDeg / 2);
        const base = THREE.MathUtils.degToRad(cam.def.baseAngleDeg);
        cam.currentAngleRad = base + Math.sin(this.elapsedSec * cam.def.sweepSpeed) * halfArc;
      }
    }

    // Update AI Agents & detect player (brief 1.8s spawn grace prevents unfair frame-1 spotting)
    const inSpawnGrace = this.elapsedSec < 1.8;
    const distractionPoint = this.activePings[0]
      ? { x: this.activePings[0].x, y: this.activePings[0].z }
      : null;
    let spottedThisFrame = false;

    for (const ag of this.agentVisuals) {
      const stealthRangeMult = this.isCrouching ? 0.68 : 1.0;
      const seesPlayer =
        !inSpawnGrace &&
        ag.kind === 'GUARD' &&
        ag.runtime.disabledTimer <= 0 &&
        this.isPointInCone(
          ag.runtime.x,
          ag.runtime.y,
          ag.runtime.angleRad,
          ag.runtime.def.visionRange * TILE_SIZE * stealthRangeMult,
          THREE.MathUtils.degToRad(ag.runtime.def.visionAngleDeg),
          this.playerPos.x,
          this.playerPos.y
        );

      if (seesPlayer) spottedThisFrame = true;

      stepAgentFSM(
        ag.runtime,
        dt,
        this.config.difficulty,
        TILE_SIZE,
        (nx, nz) => this.isWalkableWorld(nx, nz),
        distractionPoint,
        seesPlayer,
        this.playerPos
      );

      // SWEEPER Heavy radial scan shockwave pulse
      if (ag.runtime.sweepPulseTriggered && !inSpawnGrace) {
        const pulseR = (ag.runtime.def.pulseRadius ?? 4.2) * TILE_SIZE;
        this.spawnShockwaveRing(ag.runtime.x, ag.runtime.y, pulseR, 0xa855f7, 0.72);
        const distToPlayer = Math.hypot(this.playerPos.x - ag.runtime.x, this.playerPos.y - ag.runtime.y);
        if (distToPlayer <= pulseR && this.dashTimer <= 0) {
          const hitLOS = this.isPointInCone(
            ag.runtime.x,
            ag.runtime.y,
            Math.atan2(this.playerPos.y - ag.runtime.y, this.playerPos.x - ag.runtime.x),
            pulseR + 0.5,
            Math.PI * 2,
            this.playerPos.x,
            this.playerPos.y
          );
          if (hitLOS) {
            this.alertLevel = Math.min(100, this.alertLevel + (this.isCrouching ? 16 : 28));
            this.timesDetected++;
            audioEngine.playAlert();
            this.vibrate([20, 24]);
            this.config.callbacks.onToast('Sweeper shockwave detected you!', 'warn');
          }
        }
      }

      // SCOUT Recon alert relay notifies nearby bots
      if (ag.runtime.alertRelayTriggered && !inSpawnGrace) {
        const relayR = (ag.runtime.def.alertRadius ?? 10.5) * TILE_SIZE;
        this.spawnShockwaveRing(ag.runtime.x, ag.runtime.y, relayR * 0.5, 0x10b981, 0.55);
        for (const other of this.agentVisuals) {
          if (other === ag || other.kind !== 'GUARD' || other.runtime.disabledTimer > 0) continue;
          const d = Math.hypot(other.runtime.x - ag.runtime.x, other.runtime.y - ag.runtime.y);
          if (d <= relayR && other.runtime.state !== 'FOLLOW') {
            other.runtime.state = 'INVESTIGATE';
            other.runtime.investigateTarget = { ...this.playerPos };
            other.runtime.stateTimer = 5.5;
          }
        }
        this.config.callbacks.onToast('Scout orb alerted nearby units!', 'warn');
      }
    }

    if (!inSpawnGrace) {
      const camStealthMult = this.isCrouching ? 0.72 : 1.0;
      for (const cam of this.cameraUnits) {
        if (cam.disabledTimer > 0) continue;
        if (
          this.isPointInCone(
            cam.worldX,
            cam.worldZ,
            cam.currentAngleRad,
            cam.def.rangeTiles * TILE_SIZE * camStealthMult,
            THREE.MathUtils.degToRad(44),
            this.playerPos.x,
            this.playerPos.y
          )
        ) {
          spottedThisFrame = true;
        }
      }
    }

    if (spottedThisFrame) {
      if (!this.wasDetectedLastFrame) {
        this.timesDetected++;
        audioEngine.playAlert();
        this.vibrate([24, 35, 24]);
      }
      const rate =
        this.config.difficulty === 'EASY' ? 42 : this.config.difficulty === 'HARD' ? 76 : 58;
      this.alertLevel = Math.min(100, this.alertLevel + rate * dt);
      this.characterState = 'DETECTED';
      if (this.config.multiplayer) {
        // In real-time MP arena, bots drain HP instead of kicking the player from the live squad
        this.localHp = Math.max(5, this.localHp - 10 * dt);
      } else if (this.alertLevel >= 100) {
        this.failureReason = 'Security lockdown triggered — operative signal compromised.';
        this.finishMission(false);
        return;
      }
    } else {
      this.alertLevel = Math.max(0, this.alertLevel - 22 * dt);
    }
    this.wasDetectedLastFrame = spottedThisFrame;

    // Stream live radar minimap snapshot (~6 Hz) using cached static task list
    const minimapCb = this.config.callbacks.onMinimapSample ?? this.config.multiplayer?.onMinimapSample;
    if (minimapCb) {
      this.minimapEmitAcc += dt;
      if (this.minimapEmitAcc >= 0.16) {
        this.minimapEmitAcc = 0;
        minimapCb({
          cols: this.mission.tileGrid[0]?.length ?? 24,
          rows: this.mission.tileGrid.length,
          localX: this.playerPos.x / TILE_SIZE,
          localZ: this.playerPos.y / TILE_SIZE,
          localYaw: this.playerFacingRad,
          localHp: Math.round(this.localHp),
          zoneRadiusFactor: this.currentZoneRadiusFactor,
          zoneCenterX: this.zoneCenterX / TILE_SIZE,
          zoneCenterZ: this.zoneCenterZ / TILE_SIZE,
          zoneMaxRadius: this.zoneMaxRadius / TILE_SIZE,
          remotePlayers:
            this.remotePlayers.size > 0
              ? Array.from(this.remotePlayers.entries()).map(([uid, rp]) => ({
                  uid,
                  username: rp.username,
                  x: rp.rig.root.position.x / TILE_SIZE,
                  z: rp.rig.root.position.z / TILE_SIZE,
                  hp: rp.hp,
                  suitColor: rp.suitColor,
                  eliminated: rp.eliminated,
                }))
              : [],
          bots: this.agentVisuals
            .filter((a) => a.kind === 'GUARD')
            .map((a) => ({
              id: a.runtime.def.id,
              x: a.runtime.x / TILE_SIZE,
              z: a.runtime.y / TILE_SIZE,
              stunned: a.runtime.disabledTimer > 0,
              alert: a.runtime.state === 'FOLLOW',
              botType: a.runtime.def.botType ?? 'PATROL',
            })),
          tasks: this.staticTaskDefs.map((t) => ({
            id: t.id,
            x: t.x,
            z: t.z,
            diff: t.diff,
            done: this.completedInteractables.has(t.id),
          })),
          extract: this.staticExtractDef,
        });
      }
    }

    // Stream local player pose (~15 Hz) in MP mode
    if (this.config.multiplayer) {
      this.poseEmitAcc += dt;
      if (this.poseEmitAcc >= 0.068) {
        this.poseEmitAcc = 0;
        const mappedState: 'idle' | 'walk' | 'run' | 'hide' | 'hack' | 'caught' =
          this.characterState === 'RUNNING'
            ? 'run'
            : this.characterState === 'WALKING'
            ? 'walk'
            : this.characterState === 'INTERACTING'
            ? 'hack'
            : this.characterState === 'DETECTED'
            ? 'caught'
            : this.isCrouching
            ? 'hide'
            : 'idle';
        this.config.multiplayer.onPoseEmit?.({
          x: Number(this.playerPos.x.toFixed(2)),
          z: Number(this.playerPos.y.toFixed(2)),
          yaw: Number(this.playerFacingRad.toFixed(3)),
          hp: Math.round(this.localHp),
          state: mappedState,
          crouching: this.isCrouching,
        });
      }
    }

    // Throttled HUD sync (~5 Hz) to keep React UI overhead minimal
    this.hudSyncAccumulator += dt;
    if (this.hudSyncAccumulator >= 0.2) {
      this.hudSyncAccumulator = 0;
      this.emitState();
    }
  }

  private updatePlayerMovement(dt: number): void {
    // Recharge Dash stamina & cooldowns smoothly
    this.stamina = Math.min(100, this.stamina + 30 * dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);

    if (this.disabledTimer > 0) {
      this.characterState = 'DISABLED';
      return;
    }

    // Active Dash burst — ultra snappy evasion movement
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      const dashSpeed = 20.5;
      const nextX = this.playerPos.x + this.dashDirX * dashSpeed * dt;
      const nextZ = this.playerPos.y + this.dashDirZ * dashSpeed * dt;
      const escapingLaser = this.overlapsActiveLaser(this.playerPos.x, this.playerPos.y);
      if (this.isWalkableWorld(nextX, this.playerPos.y, escapingLaser)) this.playerPos.x = nextX;
      if (this.isWalkableWorld(this.playerPos.x, nextZ, escapingLaser)) this.playerPos.y = nextZ;
      this.characterState = 'RUNNING';
      return;
    }

    let inX = this.joystickVec.x;
    let inY = this.joystickVec.y;

    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) inX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) inX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) inY -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) inY += 1;

    let vx = 0;
    let vz = 0;

    if (Math.abs(inX) > 0.04 || Math.abs(inY) > 0.04) {
      this.moveTarget = null;
      const mag = Math.hypot(inX, inY);
      const nx = inX / mag;
      const ny = inY / mag;
      const cosY = Math.cos(this.cameraYaw);
      const sinY = Math.sin(this.cameraYaw);
      vx = nx * cosY + ny * sinY;
      vz = -nx * sinY + ny * cosY;
    } else if (this.moveTarget) {
      const dx = this.moveTarget.x - this.playerPos.x;
      const dz = this.moveTarget.y - this.playerPos.y;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.22) {
        this.moveTarget = null;
      } else {
        vx = dx / dist;
        vz = dz / dist;
      }
    }

    const sprinting =
      this.touchSprinting || this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
    const boostMult = (this.activeGadgets.KINETIC_BOOST ?? 0) > 0 ? 1.45 : 1;
    const baseSpeed = (sprinting ? 9.6 : 7.2) * boostMult;

    if (Math.abs(vx) > 0.02 || Math.abs(vz) > 0.02) {
      this.playerFacingRad = Math.atan2(vz, vx);
      const nextX = this.playerPos.x + vx * baseSpeed * dt;
      const nextZ = this.playerPos.y + vz * baseSpeed * dt;

      const escapingLaser = this.overlapsActiveLaser(this.playerPos.x, this.playerPos.y);
      if (this.isWalkableWorld(nextX, this.playerPos.y, escapingLaser)) this.playerPos.x = nextX;
      if (this.isWalkableWorld(this.playerPos.x, nextZ, escapingLaser)) this.playerPos.y = nextZ;

      if (this.interactHoldTimer > 0) this.characterState = 'INTERACTING';
      else this.characterState = sprinting || boostMult > 1 ? 'RUNNING' : 'WALKING';
    } else {
      this.characterState = this.interactHoldTimer > 0 ? 'INTERACTING' : 'IDLE';
    }
  }

  private updateVisualsAndCamera(dt: number): void {
    // 1. Player Operative 3D rig & crisp facing rotation
    this.operativeRig.root.position.set(this.playerPos.x, 0, this.playerPos.y);
    const targetRotY = Math.PI / 2 - this.playerFacingRad;
    const rotDiff = Math.atan2(
      Math.sin(targetRotY - this.operativeRig.root.rotation.y),
      Math.cos(targetRotY - this.operativeRig.root.rotation.y)
    );
    this.operativeRig.root.rotation.y += rotDiff * Math.min(1, 24 * dt);

    // Animate expanding EMP / Sweeper / Dash shockwave rings
    for (let i = this.shockwaveRings.length - 1; i >= 0; i--) {
      const sw = this.shockwaveRings[i];
      sw.elapsed += dt;
      const t = Math.min(1, sw.elapsed / sw.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      sw.mesh.scale.setScalar(0.35 + eased * sw.maxRadius);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      if (t >= 1) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaveRings.splice(i, 1);
      }
    }

    const moving = this.characterState === 'WALKING' || this.characterState === 'RUNNING';
    const strideFreq = this.characterState === 'RUNNING' ? 14 : 9.5;
    const strideAmp = moving ? (this.characterState === 'RUNNING' ? 0.55 : 0.36) : 0;
    const swing = Math.sin(this.elapsedSec * strideFreq) * strideAmp;
    this.operativeRig.leftLeg.rotation.x = swing;
    this.operativeRig.rightLeg.rotation.x = -swing;
    this.operativeRig.leftArm.rotation.x = -swing * 0.7;
    this.operativeRig.rightArm.rotation.x = swing * 0.7;
    const targetScaleY = this.isCrouching ? 0.72 : 1.0;
    this.operativeRig.bodyGroup.scale.y = THREE.MathUtils.damp(
      this.operativeRig.bodyGroup.scale.y,
      targetScaleY,
      14,
      dt
    );
    this.operativeRig.bodyGroup.position.y = moving
      ? Math.abs(Math.sin(this.elapsedSec * strideFreq)) * 0.07
      : 0;

    const boostActive = (this.activeGadgets.KINETIC_BOOST ?? 0) > 0;
    this.operativeRig.boostRing.visible = boostActive;
    if (boostActive) {
      this.operativeRig.boostRing.scale.setScalar(1 + Math.sin(this.elapsedSec * 12) * 0.08);
    }
    this.operativeRig.visorMat.emissive.setHex(
      this.characterState === 'DETECTED'
        ? 0xf43f5e
        : SUIT_COLOR_HEX[this.config.suitColor] ?? 0x06b6d4
    );

    // Move suit point light & key shadow frustum with operative
    this.playerLight.position.set(this.playerPos.x, 1.5, this.playerPos.y);
    this.keyLight.target.position.set(this.playerPos.x, 0, this.playerPos.y);
    this.keyLight.position.set(this.playerPos.x + 12, 24, this.playerPos.y + 14);

    // 2. Click-to-move destination marker
    if (this.moveTarget) {
      this.moveMarkerGroup.visible = true;
      this.moveMarkerGroup.position.set(this.moveTarget.x, 0, this.moveTarget.y);
      this.moveMarkerGroup.scale.setScalar(1 + Math.sin(this.elapsedSec * 8) * 0.14);
    } else {
      this.moveMarkerGroup.visible = false;
    }

    // 3. Scanner wave
    if (this.scannerPulseTimer > 0) {
      this.scannerWaveMesh.visible = true;
      const progress = 1 - this.scannerPulseTimer / 1.6;
      const radius = Math.max(0.5, progress * TILE_SIZE * 8);
      this.scannerWaveMesh.position.set(this.playerPos.x, 0.25, this.playerPos.y);
      this.scannerWaveMesh.scale.set(radius, radius, 1);
      (this.scannerWaveMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0,
        (1 - progress) * 0.85
      );
    } else {
      this.scannerWaveMesh.visible = false;
    }

    // 4. Active Gadget Pings
    for (const p of this.activePings) {
      p.group.rotation.y += 2.2 * dt;
      const pulse = 1 + Math.sin(this.elapsedSec * 7) * 0.22;
      p.ring.scale.setScalar(pulse);
    }

    // 5. Doors & Laser Barriers
    for (const [doorId, rig] of this.doorRigs.entries()) {
      const open = this.openDoors.has(doorId);
      const targetOffset = open ? TILE_SIZE * 0.56 : TILE_SIZE * 0.19;
      rig.leftLeaf.position.x = THREE.MathUtils.damp(rig.leftLeaf.position.x, -targetOffset, 8, dt);
      rig.rightLeaf.position.x = THREE.MathUtils.damp(rig.rightLeaf.position.x, targetOffset, 8, dt);
      rig.statusMat.color.setHex(open ? 0x10b981 : 0xf43f5e);
      rig.statusMat.emissive.setHex(open ? 0x10b981 : 0xf43f5e);
    }

    const lasersOn = this.areLasersActive();
    const laserWarningFlicker =
      !lasersOn && this.isLaserAboutToActivate() && Math.floor(this.elapsedSec * 14) % 2 === 0;
    for (const lb of this.laserBarriers) {
      for (const beam of lb.beams) {
        beam.visible = lasersOn || laserWarningFlicker;
      }
    }

    // 6. Interactables animation & completion state
    const readyExtract = this.areNonExtractPrimaryObjectivesDone();
    for (const [id, entry] of this.interactableRigs.entries()) {
      const done = this.completedInteractables.has(id);
      if (entry.def.type === 'extract') {
        const col = readyExtract ? 0x10b981 : 0x475569;
        entry.rig.accentMat?.color.setHex(col);
        entry.rig.accentMat?.emissive.setHex(col);
        if (entry.rig.ring) entry.rig.ring.rotation.z += 0.7 * dt;
        if (entry.rig.outerRing) entry.rig.outerRing.rotation.z -= 1.05 * dt;
        if (entry.rig.holoMat) {
          entry.rig.holoMat.uniforms.uTime.value = this.elapsedSec;
          entry.rig.holoMat.uniforms.uColor.value.setHex(readyExtract ? 0x10b981 : 0x64748b);
          entry.rig.holoMat.uniforms.uOpacity.value = readyExtract
            ? 0.42 + Math.sin(this.elapsedSec * 4) * 0.1
            : 0.09;
        }
      } else if (entry.def.type === 'fragment') {
        entry.rig.root.visible = !done;
        if (!done && entry.rig.beacon && entry.rig.ring) {
          entry.rig.beacon.rotation.y += 1.8 * dt;
          entry.rig.beacon.position.y = 0.76 + Math.sin(this.elapsedSec * 3.2) * 0.1;
          entry.rig.ring.rotation.x += 1.5 * dt;
          entry.rig.ring.rotation.y += 1.1 * dt;
        }
      } else {
        if (done) {
          entry.rig.accentMat?.color.setHex(0x10b981);
          entry.rig.accentMat?.emissive.setHex(0x10b981);
        }
        if (entry.rig.holoMat) {
          entry.rig.holoMat.uniforms.uTime.value = this.elapsedSec;
          entry.rig.holoMat.uniforms.uOpacity.value = done ? 0.08 : 0.28;
          if (done) entry.rig.holoMat.uniforms.uColor.value.setHex(0x10b981);
        }
        if (entry.rig.beacon) {
          entry.rig.beacon.rotation.y += 1.5 * dt;
          if (entry.def.type !== 'switch') {
            entry.rig.beacon.visible = !done;
          }
        }
      }
    }

    // 7. Security Cameras + Raycasted GLSL 3D Cones (round-robin after initial frames)
    const refreshAllCones = this.frameTick < 2;
    for (let ci = 0; ci < this.cameraUnits.length; ci++) {
      const cam = this.cameraUnits[ci];
      cam.rig.gimbal.rotation.y = Math.PI / 2 - cam.currentAngleRad;
      const active = cam.disabledTimer <= 0;
      cam.rig.ledMat.color.setHex(active ? 0xf43f5e : 0x64748b);
      cam.rig.ledMat.emissive.setHex(active ? 0xf43f5e : 0x334155);
      cam.coneMesh.visible = active;
      if (active) {
        cam.coneMat.uniforms.uTime.value = this.elapsedSec;
        const moved =
          cam.lastConeAngle === undefined ||
          Math.abs(cam.currentAngleRad - cam.lastConeAngle) > 0.004;
        if (refreshAllCones || (moved && (ci + this.frameTick) % 2 === 0)) {
          cam.lastConeAngle = cam.currentAngleRad;
          this.updateVisionConeGeometry(
            cam.coneGeo,
            cam.worldX,
            cam.worldZ,
            cam.currentAngleRad,
            cam.def.rangeTiles * TILE_SIZE,
            THREE.MathUtils.degToRad(44)
          );
        }
      }
    }

    // 8. Guards & Researchers + Raycasted GLSL 3D Cones (dirty-checked & round-robin)
    for (let ai = 0; ai < this.agentVisuals.length; ai++) {
      const ag = this.agentVisuals[ai];
      const r = ag.runtime;
      if (ag.guardRig) {
        ag.guardRig.root.position.set(r.x, 0, r.y);
        ag.guardRig.root.rotation.y = Math.PI / 2 - r.angleRad;
        // Subtle hover float
        ag.guardRig.chassis.position.y =
          r.disabledTimer > 0 ? -0.06 : Math.sin(this.elapsedSec * 4 + r.x) * 0.04;

        const active = r.disabledTimer <= 0;
        const bt = r.def.botType ?? 'PATROL';
        const baseColor =
          bt === 'HUNTER'
            ? 0xef4444
            : bt === 'SWEEPER'
            ? 0xa855f7
            : bt === 'SCOUT'
            ? 0x10b981
            : 0xf43f5e;
        const stateColor = !active
          ? 0x64748b
          : r.state === 'FOLLOW'
          ? 0xef4444
          : r.state === 'INVESTIGATE'
          ? 0xf59e0b
          : baseColor;
        ag.guardRig.beaconMat.color.setHex(stateColor);
        ag.guardRig.beaconMat.emissive.setHex(stateColor);
        ag.guardRig.visorMat.color.setHex(stateColor);
        ag.guardRig.visorMat.emissive.setHex(stateColor);
        if (ag.guardRig.thrusterMat) {
          ag.guardRig.thrusterMat.opacity = active
            ? 0.58 + Math.sin(this.elapsedSec * 14 + r.y) * 0.18
            : 0.08;
        }

        if (ag.coneMesh && ag.coneGeo && ag.coneMat) {
          ag.coneMesh.visible = active;
          if (active) {
            ag.coneMat.uniforms.uColor.value.setHex(stateColor);
            ag.coneMat.uniforms.uOpacity.value = r.state === 'FOLLOW' ? 0.48 : 0.3;
            ag.coneMat.uniforms.uTime.value = this.elapsedSec;
            const dirty =
              ag.lastConeX === undefined ||
              ag.lastConeZ === undefined ||
              ag.lastConeAngle === undefined ||
              Math.abs(r.x - ag.lastConeX) > 0.02 ||
              Math.abs(r.y - ag.lastConeZ) > 0.02 ||
              Math.abs(r.angleRad - ag.lastConeAngle) > 0.008;
            if (refreshAllCones || (dirty && (ai + this.frameTick) % 2 === 0)) {
              ag.lastConeX = r.x;
              ag.lastConeZ = r.y;
              ag.lastConeAngle = r.angleRad;
              this.updateVisionConeGeometry(
                ag.coneGeo,
                r.x,
                r.y,
                r.angleRad,
                r.def.visionRange * TILE_SIZE,
                THREE.MathUtils.degToRad(r.def.visionAngleDeg)
              );
            }
          }
        }
      } else if (ag.researcherRig) {
        ag.researcherRig.root.position.set(r.x, 0, r.y);
        ag.researcherRig.root.rotation.y = Math.PI / 2 - r.angleRad;
        const scanned = this.scannedNpcIds.has(r.def.id);
        ag.researcherRig.statusRingMat.color.setHex(
          scanned ? (r.def.isDecoy ? 0xf43f5e : 0x10b981) : 0x38bdf8
        );
        ag.researcherRig.suspiciousHalo.visible = r.suspiciousPulseActive && r.def.isDecoy;
        if (ag.researcherRig.suspiciousHalo.visible) {
          ag.researcherRig.suspiciousHalo.scale.setScalar(1 + Math.sin(this.elapsedSec * 9) * 0.16);
        }
      }
    }

    // 8b. Alert-driven rim light shift & ambient atmospheric dust drift (zero GC)
    const alertNorm = THREE.MathUtils.clamp(this.alertLevel / 100, 0, 1);
    this.rimLight.color.copy(this.rimBaseColor).lerp(this.rimAlertColor, alertNorm * 0.85);
    this.rimLight.intensity = 0.68 + alertNorm * 0.55;

    if (
      this.ambientPoints &&
      this.ambientPoints.visible &&
      this.particlePositions &&
      this.particleVelocities &&
      !this.isPaused
    ) {
      const pos = this.particlePositions;
      const vel = this.particleVelocities;
      const bw = this.particleBounds.w;
      const bd = this.particleBounds.d;
      const count = this.ambientPoints.geometry.drawRange.count;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        pos[i3] += vel[i3] * dt;
        pos[i3 + 1] += vel[i3 + 1] * dt;
        pos[i3 + 2] += vel[i3 + 2] * dt;
        if (pos[i3 + 1] > 5.6) pos[i3 + 1] = 0.2;
        if (pos[i3] < -4) pos[i3] += bw;
        else if (pos[i3] > bw - 4) pos[i3] -= bw;
        if (pos[i3 + 2] < -4) pos[i3 + 2] += bd;
        else if (pos[i3 + 2] > bd - 4) pos[i3 + 2] -= bd;
      }
      (this.ambientPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate =
        true;
    }

    // 8c. Real-time remote multiplayer operatives & shrinking cyber safe-zone wall
    for (const rp of this.remotePlayers.values()) {
      rp.rig.root.visible = !rp.eliminated;
      if (rp.eliminated) continue;
      rp.rig.root.position.x = THREE.MathUtils.damp(rp.rig.root.position.x, rp.targetX, 11, dt);
      rp.rig.root.position.z = THREE.MathUtils.damp(rp.rig.root.position.z, rp.targetZ, 11, dt);
      const tgtRotY = Math.PI / 2 - rp.targetYaw;
      const rDiff = Math.atan2(
        Math.sin(tgtRotY - rp.rig.root.rotation.y),
        Math.cos(tgtRotY - rp.rig.root.rotation.y)
      );
      rp.rig.root.rotation.y += rDiff * Math.min(1, 12 * dt);

      const upperState = String(rp.state || '').toUpperCase();
      const isMoving = upperState === 'WALK' || upperState === 'WALKING' || upperState === 'RUN' || upperState === 'RUNNING';
      const isRunning = upperState === 'RUN' || upperState === 'RUNNING';
      const freq = isRunning ? 14 : 9.5;
      const amp = isMoving ? (isRunning ? 0.52 : 0.34) : 0;
      const sw = Math.sin(this.elapsedSec * freq + rp.targetX) * amp;
      rp.rig.leftLeg.rotation.x = sw;
      rp.rig.rightLeg.rotation.x = -sw;
      rp.rig.leftArm.rotation.x = -sw * 0.7;
      rp.rig.rightArm.rotation.x = sw * 0.7;
      rp.rig.bodyGroup.scale.y = THREE.MathUtils.damp(
        rp.rig.bodyGroup.scale.y,
        rp.crouching ? 0.72 : 1.0,
        12,
        dt
      );
      rp.haloMesh.scale.setScalar(1 + Math.sin(this.elapsedSec * 4) * 0.04);
    }

    if (this.zoneWallMesh && this.zoneWallMat) {
      this.currentZoneRadiusFactor = THREE.MathUtils.damp(
        this.currentZoneRadiusFactor,
        this.zoneRadiusFactor,
        2.5,
        dt
      );
      const r = this.zoneMaxRadius * this.currentZoneRadiusFactor;
      this.zoneWallMesh.scale.set(r, 1, r);
      this.zoneWallMat.uniforms.uTime.value = this.elapsedSec;
      this.zoneWallMat.uniforms.uDanger.value = THREE.MathUtils.clamp(
        (1 - this.currentZoneRadiusFactor) * 1.85,
        0,
        1
      );
    }

    // 9. Smooth Damped 3D Camera Rig
    this.updateCameraTransform(dt);
  }

  private updateCameraTransform(dt: number): void {
    const presetDist =
      this.cameraPreset === 'SHOULDER'
        ? 6.6
        : this.cameraPreset === 'CLOSE'
        ? 8.2
        : this.cameraPreset === 'DRONE'
        ? 21.0
        : 13.8;
    const presetPitch =
      this.cameraPreset === 'SHOULDER'
        ? 0.34
        : this.cameraPreset === 'CLOSE'
        ? 0.56
        : this.cameraPreset === 'DRONE'
        ? 1.32
        : 0.92;

    this.cameraYaw = THREE.MathUtils.damp(this.cameraYaw, this.targetYaw, 14, dt);
    this.zoomFactor = THREE.MathUtils.damp(this.zoomFactor, this.targetZoom, 14, dt);
    this.currentDist = THREE.MathUtils.damp(this.currentDist, presetDist * this.zoomFactor, 10, dt);
    this.currentPitch = THREE.MathUtils.damp(this.currentPitch, presetPitch, 10, dt);
    this.camFocusX = THREE.MathUtils.damp(this.camFocusX, this.playerPos.x, 15, dt);
    this.camFocusZ = THREE.MathUtils.damp(this.camFocusZ, this.playerPos.y, 15, dt);

    const horiz = Math.cos(this.currentPitch) * this.currentDist;
    const height = Math.sin(this.currentPitch) * this.currentDist;
    const shoulderOffset = this.cameraPreset === 'SHOULDER' ? 0.85 : 0;
    const rightX = Math.cos(this.cameraYaw) * shoulderOffset;
    const rightZ = -Math.sin(this.cameraYaw) * shoulderOffset;

    // Subtle micro camera shake while detected (respecting reducedMotion)
    let shakeX = 0;
    let shakeZ = 0;
    if (this.characterState === 'DETECTED' && !this.config.settings.reducedMotion && !this.isPaused) {
      const amp = 0.06 + (this.alertLevel / 100) * 0.08;
      shakeX = Math.sin(this.elapsedSec * 42) * amp;
      shakeZ = Math.cos(this.elapsedSec * 37) * amp;
    }

    this.camera.position.set(
      this.camFocusX + Math.sin(this.cameraYaw) * horiz + rightX + shakeX,
      height + (this.cameraPreset === 'SHOULDER' ? 0.75 : 0),
      this.camFocusZ + Math.cos(this.cameraYaw) * horiz + rightZ + shakeZ
    );
    this.camera.lookAt(
      this.camFocusX + rightX * 0.65,
      this.cameraPreset === 'SHOULDER' ? 1.15 : 0.75,
      this.camFocusZ + rightZ * 0.65
    );
  }

  private updateVisionConeGeometry(
    geo: THREE.BufferGeometry,
    ox: number,
    oz: number,
    dirRad: number,
    rangeWorld: number,
    fovRad: number
  ): void {
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const uvAttr = geo.getAttribute('aConeUv') as THREE.BufferAttribute;
    const rays = posAttr.count - 2;
    const startAngle = dirRad - fovRad / 2;
    const yLevel = 0.07;
    const invRange = rangeWorld > 0.001 ? 1 / rangeWorld : 1;

    posAttr.setXYZ(0, ox, yLevel, oz);
    uvAttr.setXY(0, 0, 0.5);

    const originTx = Math.floor(ox / TILE_SIZE);
    const originTy = Math.floor(oz / TILE_SIZE);
    const steps = Math.max(12, Math.ceil(rangeWorld / 0.35));

    for (let i = 0; i <= rays; i++) {
      const a = startAngle + (fovRad * i) / rays;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      let hitDist = rangeWorld;
      let hitX = ox + cosA * rangeWorld;
      let hitZ = oz + sinA * rangeWorld;

      for (let s = 1; s <= steps; s++) {
        const d = (rangeWorld * s) / steps;
        const sx = ox + cosA * d;
        const sz = oz + sinA * d;
        const tx = Math.floor(sx / TILE_SIZE);
        const ty = Math.floor(sz / TILE_SIZE);
        if (tx === originTx && ty === originTy) continue;
        if (this.blocksVisionTile(tx, ty)) {
          hitDist = d;
          hitX = sx;
          hitZ = sz;
          break;
        }
      }
      posAttr.setXYZ(i + 1, hitX, yLevel, hitZ);
      uvAttr.setXY(i + 1, hitDist * invRange, i / rays);
    }

    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
  }

  private updateProjectedBadges(): void {
    const width = this.viewportWidth;
    const height = this.viewportHeight;
    if (width <= 0 || height <= 0) return;

    const projectToScreen = (wx: number, wy: number, wz: number) => {
      _projVec.set(wx, wy, wz);
      _projVec.project(this.camera);
      if (_projVec.z > 1) return null;
      return {
        x: ((_projVec.x + 1) / 2) * width,
        y: (-(_projVec.y - 1) / 2) * height,
      };
    };

    // NPC floating badges
    for (const ag of this.agentVisuals) {
      let label = '';
      let color = '#f8fafc';
      if (ag.kind === 'GUARD') {
        if (ag.runtime.disabledTimer > 0) {
          label = 'OFFLINE';
          color = '#94a3b8';
        } else if (ag.runtime.state === 'FOLLOW') {
          label = '! ALERT';
          color = '#fda4af';
        } else if (ag.runtime.state === 'INVESTIGATE') {
          label = '? SEARCH';
          color = '#fcd34d';
        }
      } else {
        label = ag.runtime.def.name;
        color = this.scannedNpcIds.has(ag.runtime.def.id)
          ? ag.runtime.def.isDecoy
            ? '#fda4af'
            : '#6ee7b7'
          : '#e0f2fe';
      }

      if (!label) {
        if (ag.lastVisible !== false) {
          ag.badgeEl.style.display = 'none';
          ag.lastVisible = false;
        }
        continue;
      }

      const pt = projectToScreen(ag.runtime.x, 1.95, ag.runtime.y);
      if (!pt) {
        if (ag.lastVisible !== false) {
          ag.badgeEl.style.display = 'none';
          ag.lastVisible = false;
        }
        continue;
      }
      const lx = Math.round(pt.x);
      const ly = Math.round(pt.y);
      if (ag.lastVisible !== true) {
        ag.badgeEl.style.display = 'block';
        ag.lastVisible = true;
      }
      if (ag.lastText !== label) {
        ag.badgeEl.textContent = label;
        ag.lastText = label;
      }
      if (ag.lastColor !== color) {
        ag.badgeEl.style.color = color;
        ag.lastColor = color;
      }
      if (ag.lastLeft !== lx || ag.lastTop !== ly) {
        ag.badgeEl.style.transform = `translate3d(${lx}px,${ly}px,0) translate(-50%,-100%)`;
        ag.lastLeft = lx;
        ag.lastTop = ly;
      }
    }

    // Real remote player nameplates + HP bars (zero privateRole leak!)
    for (const rp of this.remotePlayers.values()) {
      if (rp.eliminated) {
        if (rp.lastVisible !== false) {
          rp.badgeEl.style.display = 'none';
          rp.lastVisible = false;
        }
        continue;
      }
      const pt = projectToScreen(rp.rig.root.position.x, 2.08, rp.rig.root.position.z);
      if (!pt) {
        if (rp.lastVisible !== false) {
          rp.badgeEl.style.display = 'none';
          rp.lastVisible = false;
        }
        continue;
      }
      const lx = Math.round(pt.x);
      const ly = Math.round(pt.y);
      const pct = Math.max(0, Math.min(100, Math.round(rp.hp)));
      if (rp.lastVisible !== true) {
        rp.badgeEl.style.display = 'block';
        rp.lastVisible = true;
      }
      if (rp.lastLeft !== lx || rp.lastTop !== ly) {
        rp.badgeEl.style.transform = `translate3d(${lx}px,${ly}px,0) translate(-50%,-100%)`;
        rp.lastLeft = lx;
        rp.lastTop = ly;
      }
      if (rp.lastBorder !== rp.suitColor) {
        rp.badgeEl.style.borderColor = rp.suitColor;
        rp.nameEl.style.color = rp.suitColor;
        rp.lastBorder = rp.suitColor;
      }
      if (rp.lastName !== rp.username) {
        rp.nameEl.textContent = rp.username;
        rp.lastName = rp.username;
      }
      if (rp.lastHpPct !== pct) {
        rp.hpFillEl.style.width = `${pct}%`;
        rp.hpFillEl.style.background = pct <= 30 ? '#f43f5e' : pct <= 65 ? '#f59e0b' : '#34d399';
        rp.lastHpPct = pct;
      }
    }

    // Contextual [E] Interaction prompt above player
    const nearest = this.getNearestInteractable();
    const nearbyNpc = this.agentVisuals.find(
      (a) =>
        a.kind === 'RESEARCHER' &&
        Math.hypot(a.runtime.x - this.playerPos.x, a.runtime.y - this.playerPos.y) < TILE_SIZE * 1.65
    );

    if (nearest || nearbyNpc) {
      const text = nearest ? `[E] ${nearest.label}` : `[E] Talk: ${nearbyNpc!.runtime.def.name}`;
      const pt = projectToScreen(this.playerPos.x, 2.05, this.playerPos.y);
      if (pt) {
        const lx = Math.round(pt.x);
        const ly = Math.round(pt.y);
        if (!this.promptLastVisible) {
          this.promptBadgeEl.style.display = 'block';
          this.promptLastVisible = true;
        }
        if (this.promptLastText !== text) {
          this.promptBadgeEl.textContent = text;
          this.promptLastText = text;
        }
        if (this.promptLastLeft !== lx || this.promptLastTop !== ly) {
          this.promptBadgeEl.style.transform = `translate3d(${lx}px,${ly}px,0) translate(-50%,-100%)`;
          this.promptLastLeft = lx;
          this.promptLastTop = ly;
        }
        return;
      }
    }
    if (this.promptLastVisible) {
      this.promptBadgeEl.style.display = 'none';
      this.promptLastVisible = false;
    }
  }

  private blocksVisionTile(tx: number, ty: number): boolean {
    const row = this.mission.tileGrid[ty];
    if (!row || tx < 0 || tx >= row.length) return true;
    const ch = row[tx];
    if (ch === '#' || ch === '=') return true;
    if (ch === 'D') {
      const doorId = this.doorTileMap.get(ty * 1024 + tx);
      return !doorId || !this.openDoors.has(doorId);
    }
    return false;
  }

  private areLasersActive(): boolean {
    if (this.mission.dynamicCycleSec) {
      const phase = this.elapsedSec % this.mission.dynamicCycleSec;
      return phase < this.mission.dynamicCycleSec * 0.5;
    }
    return (
      !this.mission.interactables.some(
        (i) =>
          i.type === 'switch' &&
          this.completedInteractables.has(i.id) &&
          (i.linkedId?.includes('door-5a') || i.linkedId?.includes('laser'))
      ) && !this.openDoors.has('door-6')
    );
  }

  private isLaserAboutToActivate(): boolean {
    if (!this.mission.dynamicCycleSec) return false;
    const cycle = this.mission.dynamicCycleSec;
    const phase = this.elapsedSec % cycle;
    return phase >= cycle - 0.9;
  }

  private overlapsActiveLaser(wx: number, wz: number): boolean {
    if (!this.areLasersActive()) return false;
    const r = 0.48;
    const corners = [
      [wx - r, wz - r],
      [wx + r, wz - r],
      [wx - r, wz + r],
      [wx + r, wz + r],
    ];
    for (const [cx, cz] of corners) {
      const tx = Math.floor(cx / TILE_SIZE);
      const ty = Math.floor(cz / TILE_SIZE);
      const row = this.mission.tileGrid[ty];
      if (row && row[tx] === 'L') return true;
    }
    return false;
  }

  private isWalkableWorld(wx: number, wz: number, ignoreLasers = false): boolean {
    const r = 0.48;
    const corners = [
      [wx - r, wz - r],
      [wx + r, wz - r],
      [wx - r, wz + r],
      [wx + r, wz + r],
    ];
    for (const [cx, cz] of corners) {
      const tx = Math.floor(cx / TILE_SIZE);
      const ty = Math.floor(cz / TILE_SIZE);
      if (ty < 0 || ty >= this.mission.tileGrid.length) return false;
      const row = this.mission.tileGrid[ty];
      if (tx < 0 || tx >= row.length) return false;
      const ch = row[tx];
      if (ch === '#' || ch === '=') return false;
      if (ch === 'D') {
        const doorId = this.doorTileMap.get(ty * 1024 + tx);
        if (doorId && !this.openDoors.has(doorId)) return false;
      }
      if (!ignoreLasers && ch === 'L' && this.areLasersActive()) return false;
    }
    return true;
  }

  private isPointInCone(
    ox: number,
    oz: number,
    dirRad: number,
    rangeWorld: number,
    fovRad: number,
    tx: number,
    tz: number
  ): boolean {
    const dx = tx - ox;
    const dz = tz - oz;
    const dist = Math.hypot(dx, dz);
    if (dist > rangeWorld) return false;
    const angleToTarget = Math.atan2(dz, dx);
    const diff = Math.abs(Math.atan2(Math.sin(angleToTarget - dirRad), Math.cos(angleToTarget - dirRad)));
    if (diff > fovRad / 2) return false;

    const originTileX = Math.floor(ox / TILE_SIZE);
    const originTileY = Math.floor(oz / TILE_SIZE);
    const steps = Math.max(6, Math.ceil(dist / 0.35));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = ox + dx * t;
      const sz = oz + dz * t;
      const tileX = Math.floor(sx / TILE_SIZE);
      const tileY = Math.floor(sz / TILE_SIZE);
      if (tileX === originTileX && tileY === originTileY) continue;
      if (this.blocksVisionTile(tileX, tileY)) return false;
    }
    return true;
  }

  private getNearestInteractable(): MapInteractable | null {
    let best: MapInteractable | null = null;
    let bestDist = TILE_SIZE * 1.45;
    for (const item of this.mission.interactables) {
      if (item.type === 'door') continue;
      if (item.type !== 'extract' && this.completedInteractables.has(item.id)) continue;
      const ix = (item.x + 0.5) * TILE_SIZE;
      const iz = (item.y + 0.5) * TILE_SIZE;
      const d = Math.hypot(ix - this.playerPos.x, iz - this.playerPos.y);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }

  private finishMission(won: boolean): void {
    if (this.isFinished) return;
    this.isFinished = true;
    this.characterState = won ? 'COMPLETED' : 'DISABLED';
    audioEngine.playMatchResult(won);
    const snapshot = this.buildStateSnapshot(won ? 'WON' : 'LOST');
    this.config.callbacks.onStateChange(snapshot);
    this.config.callbacks.onMissionEnd(won, snapshot);
  }

  private buildStateSnapshot(overrideStatus?: GameState['status']): GameState {
    return {
      missionId: this.mission.id,
      difficulty: this.config.difficulty,
      status: overrideStatus ?? (this.isPaused ? 'PAUSED' : 'PLAYING'),
      characterState: this.characterState,
      elapsedSec: Math.round(this.elapsedSec),
      remainingSec: this.remainingSec !== null ? Math.ceil(this.remainingSec) : null,
      alertLevel: Math.round(this.alertLevel),
      timesDetected: this.timesDetected,
      stamina: Math.round(this.stamina),
      dashCooldown: Number(this.dashCooldown.toFixed(2)),
      empCooldown: Number(this.fireCooldown.toFixed(1)),
      empMaxCooldown: this.empMaxCooldown,
      objectives: this.objectives.map((o) => ({ ...o })),
      gadgetCooldowns: { ...this.gadgetCooldowns },
      activeGadgets: { ...this.activeGadgets },
      discoveredClues: [...this.discoveredClues],
      scannedNpcIds: Array.from(this.scannedNpcIds),
      suspectedDecoyId: this.suspectedDecoyId,
      failureReason: this.failureReason,
    };
  }

  private emitState(): void {
    this.config.callbacks.onStateChange(this.buildStateSnapshot());
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    this.unbindEvents();
    this.resizeObserver.disconnect();

    this.scene.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.InstancedMesh ||
        obj instanceof THREE.Points
      ) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    for (const tr of this.pulseTracers) {
      this.scene.remove(tr.beam, tr.ring);
      tr.beam.geometry.dispose();
      (tr.beam.material as THREE.Material).dispose();
      tr.ring.geometry.dispose();
      (tr.ring.material as THREE.Material).dispose();
    }
    this.pulseTracers = [];
    for (const sw of this.shockwaveRings) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      (sw.mesh.material as THREE.Material).dispose();
    }
    this.shockwaveRings = [];
    for (const rp of this.remotePlayers.values()) {
      rp.badgeEl.remove();
    }
    this.remotePlayers.clear();

    this.disposableGeos.forEach((g) => g.dispose());
    this.disposableMats.forEach((m) => m.dispose());
    this.particleTex?.dispose();
    this.bloomPass?.dispose();
    this.postPass?.dispose();
    this.composer?.dispose();
    this.renderTarget?.dispose();
    this.mats.dispose();
    this.envMap?.dispose();
    this.renderer.dispose();

    this.renderer.domElement.remove();
    this.overlayLayer.remove();
  }
}
