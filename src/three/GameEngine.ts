import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GameState, RoverStats, TechSector, DataCoreItem } from '../types/game';
import { soundManager } from '../audio/SoundEffects';
import {
  createLunarGroundTexture,
  createDesertGroundTexture,
  createArcticGroundTexture,
  createCalibrationPadTexture,
} from './materials';
import { createRoverModel, RoverObject } from './models/RoverModel';
import {
  createTechMonolith,
  TechMonolithObject,
  createDataCores,
  createHazards,
  createPerimeterPylons,
  createRunwayBeacons,
  createAmbientDust,
  createMapBackdrop,
  createMissionCourse,
  createOptimalPathVisualizer,
  createCodePathVisualizer,
  createXpOrbsSystem,
  createLidar360ScannerRing,
  createAprilTagStationsSystem,
  disposeObjectTree,
} from './models/WorldProps';
import { ParticleSystem } from './ParticleSystem';
import { AppSettings, settingsManager } from '../utils/settings';
import { MapId, getMapPreset } from '../data/maps';
import {
  MISSION_OBSTACLE_CUBES,
  MISSION_WAYPOINTS,
  MissionProgressState,
} from '../data/missionCourse';
import {
  APRILTAG_STATIONS,
  AprilTagPhase,
  AprilTagTelemetry,
} from '../data/aprilTags';
import {
  ObstacleBox,
  buildObstacleBoxes,
  computePurePursuitLookahead,
  detectObstacleAhead,
  findFirstBlockingObstacle,
  isPathStillClear,
  isPointBlocked,
  planOptimalPath,
  scanLidarCorridor,
} from '../utils/pathfinder';

import { JETBOT_PARTS } from '../data/jetbotParts';

// Scratch math helpers outside render loop (Zero GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _camIdealPos = new THREE.Vector3();
const _camIdealTarget = new THREE.Vector3();
const _rendererSize = new THREE.Vector2();
const _miniCamTarget = new THREE.Vector3();

export type CameraMode = 'chase' | 'fpv' | 'top' | 'underside' | 'inspect';
export type AutopilotMode = 'off' | 'apriltag' | 'mission' | 'collect' | 'patrol' | 'avoid';

export interface GameEngineCallbacks {
  onStatsUpdate: (stats: RoverStats) => void;
  onStateChange: (state: GameState) => void;
  onNearMonolith: (sector: TechSector | null) => void;
  onTriggerScan: (sector: TechSector) => void;
  onExplodedChange?: (isExploded: boolean, activePartId: string | null) => void;
  onExplodeConfigChange?: (explodeDistance: number, explodeMode: 'all' | 'single') => void;
  onInspectDistanceChange?: (distance: number) => void;
  onHoverPartChange?: (partId: string | null, x: number, y: number) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
  onAutopilotModeChange?: (mode: AutopilotMode) => void;
  onAutopilotNoticeChange?: (notice: string | null) => void;
  onAutopilotSpeedStateChange?: (phase: string | null) => void;
  onAutoSpamXpChange?: (active: boolean) => void;
  onMissionProgressChange?: (state: MissionProgressState) => void;
  onAprilTagTelemetryChange?: (telemetry: AprilTagTelemetry) => void;
  onToggleSettings?: () => void;
}

export class GameEngine {
  public renderer!: THREE.WebGLRenderer;
  public scene!: THREE.Scene;
  public camera!: THREE.PerspectiveCamera;
  private miniCamera!: THREE.PerspectiveCamera;
  private miniCamTargetEl: HTMLElement | null = null;
  private miniCamMode: 'csi' | 'top' = 'csi';
  private isSoftwareGl = false;
  private frameId = 0;
  private clock = new THREE.Clock();

  // Entities
  private rover!: RoverObject;
  private monoliths: TechMonolithObject[] = [];
  private dataCoresGroup!: ReturnType<typeof createDataCores>;
  private hazardsGroup!: ReturnType<typeof createHazards>;
  private perimeterPylons!: ReturnType<typeof createPerimeterPylons>;
  private runwayBeacons!: ReturnType<typeof createRunwayBeacons>;
  private ambientDust!: ReturnType<typeof createAmbientDust>;
  private mapBackdrop?: ReturnType<typeof createMapBackdrop>;
  private missionCourse!: ReturnType<typeof createMissionCourse>;
  private optimalPathViz!: ReturnType<typeof createOptimalPathVisualizer>;
  private codePathViz!: ReturnType<typeof createCodePathVisualizer>;
  private isCodePathRecording = false;
  private xpOrbsSystem!: ReturnType<typeof createXpOrbsSystem>;
  private lidar360Ring!: ReturnType<typeof createLidar360ScannerRing>;
  private aprilTagSystem!: ReturnType<typeof createAprilTagStationsSystem>;
  private particleSystem!: ParticleSystem;
  private dirLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private groundMat!: THREE.MeshStandardMaterial;
  private calibMat!: THREE.MeshBasicMaterial;
  private borderMat!: THREE.MeshBasicMaterial;
  private groundTextures = new Map<MapId, THREE.CanvasTexture>();
  private currentMapId?: MapId;
  private currentSettings: AppSettings = settingsManager.get();
  private settingsUnsub?: () => void;

  // Rover Physics & State
  private roverPos = new THREE.Vector3(0, 0, 0);
  private roverHeading = 0; // Radians
  private roverSpeed = 0;
  private roverSteerAngle = 0;
  private isBoosting = false;
  private isScanning = false;

  private stats: RoverStats = {
    speed: 0,
    maxSpeed: 38,
    shield: 100,
    energy: 100,
    score: 0,
    combo: 1,
    comboTimer: 0,
    coresCollected: 0,
    totalCores: 28,
    monolithsScanned: 0,
    totalMonoliths: 4,
    xp: 0,
    xpToNext: 100,
    level: 1,
    xpOrbsActive: 0,
    upgrades: {
      boostEfficiency: 1,
      shieldHardening: 1,
      sensorRange: 1,
      quantumDrift: 1,
    },
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
  };

  public autoSpamXp = false;
  private autoSpamXpTimer = 0;
  private lastXpSoundMs = 0;

  private gameState: GameState = 'title';
  private callbacks: GameEngineCallbacks;

  // Input states
  private heldKeys = new Set<string>();
  private cameraShake = 0;
  private hitstopTimer = 0; // Seconds to freeze physics on heavy impact
  private nearSector: TechSector | null = null;
  public cameraMode: CameraMode = 'chase';
  public isExplodedMode: boolean = false;
  public explodeDistance: number = 1.0;
  public explodeMode: 'all' | 'single' = 'all';
  public activePartId: string | null = null;
  private inspectOrbitAngle = 0;
  public inspectDistance = 4.2;
  private inspectHeight = 1.8;
  private isPointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private isCanvasPointerDown = false;
  private lastHoverCheckMs = 0;
  private hoveredPartId: string | null = null;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  // Autonomous Script Control State
  private autoControl = {
    active: false,
    throttle: 0,
    steer: 0,
    spinOnly: false,
    boost: false,
  };

  // Built-in Autopilot State
  public autopilotMode: AutopilotMode = 'off';
  private autopilotWaypointIdx = 0;
  private autopilotStuckTimer = 0;
  private autopilotRecoverTimer = 0;
  private autopilotRecoverDir = 1;

  // 5-Stage Autonomous Mission Course State
  private missionState: MissionProgressState = {
    activeStageIndex: 0,
    completed: false,
    isMissionAutopilot: false,
    elapsedSec: 0,
  };
  private missionPathSubIdx = 0;
  private missionScanHoldTimer = 0;
  private lastMissionEmitSec = -1;

  // Dynamic A* Optimal Obstacle Avoidance Path State
  private obstacleBoxesCache: ObstacleBox[] = [];
  private cachedPlannedPath: Array<[number, number]> = [];
  private cachedPathWaypointIdx = 1;
  private pathReplanCooldown = 0;
  private lastPlannedGoalKey = '';
  private manualPathShown = false;

  // 5-second Obstacle Timeout & Alternative Target Switching
  private trackedObstacleId: string | number | null = null;
  private obstacleStallTimer = 0;
  private skippedCoreUntil = new Map<number, number>();
  private detourGoalOverride: { x: number; z: number; expiresAt: number } | null = null;
  private autopilotNoticeTimer = 0;
  private lastAutopilotNotice: string | null = null;
  private autopilotSmoothedThrottle = 0;
  private autopilotSmoothedSteer = 0;
  private lastAutopilotSpeedPhase: string | null = null;
  private currentTargetCoreId: number | null = null;
  private progressAnchorX = 0;
  private progressAnchorZ = 0;
  private progressCheckTimer = 0;

  // Interactive 4-Station AprilTag Recognition & Drag-and-Drop State
  private draggedTagId: number | null = null;
  private hoveredTagId: number | null = null;
  private dragGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private dragIntersection = new THREE.Vector3();
  private dragOffsetX = 0;
  private dragOffsetZ = 0;
  private aprilTagTargetId = 0;
  private aprilTagDetectedId: number | null = null;
  private aprilTagDetectedDist: number | null = null;
  private aprilTagScanHoldTimer = 0;
  private aprilTagLoops = 0;
  private aprilTagRerouteTimer = 0;
  private lastAprilTagEmitMs = 0;
  private aprilTagMovedSeq = 0;
  private lastMovedAprilTagId: number | null = null;
  private pythonAprilTagOverride: {
    active: boolean;
    targetTagId: number | null;
    phase?: AprilTagPhase;
  } = { active: false, targetTagId: null };

  // Sectors Definition
  public sectors: TechSector[] = [
    {
      id: 'agentic-ai',
      title: 'Agentic AI Superclusters',
      codename: 'SECTOR-ALPHA',
      category: 'Artificial Intelligence',
      icon: 'Cpu',
      description: 'Autonomous multi-agent ecosystems, test-time compute, and hybrid reasoning.',
      defaultPrompt: 'Các bước tiến công nghệ đột phá của hệ thống Agentic AI và mô hình suy luận đa tác nhân trong năm 2026 là gì?',
      worldPos: [0, 0, -55],
      color: 0x38bdf8,
      hexColor: '#38bdf8',
      unlocked: false,
    },
    {
      id: 'quantum-computing',
      title: 'Quantum Photonics & Qubits',
      codename: 'SECTOR-BETA',
      category: 'Quantum Hardware',
      icon: 'Atom',
      description: 'Fault-tolerant topological qubits, photonic quantum interconnects, and quantum utility.',
      defaultPrompt: 'Những cột mốc mới nhất về máy tính lượng tử quang học và sửa lỗi lượng tử thực tế trong năm 2026?',
      worldPos: [65, 0, 0],
      color: 0xa855f7,
      hexColor: '#a855f7',
      unlocked: false,
    },
    {
      id: 'embodied-robotics',
      title: 'Humanoid Embodied Robotics',
      codename: 'SECTOR-GAMMA',
      category: 'Robotics & Hardware',
      icon: 'Bot',
      description: 'General-purpose humanoid actuators, tactile skin sensors, and end-to-end vision-action models.',
      defaultPrompt: 'Xu hướng và ứng dụng thương mại của robot hình người và công nghệ robot hiện thân năm 2026?',
      worldPos: [0, 0, 65],
      color: 0x10b981,
      hexColor: '#10b981',
      unlocked: false,
    },
    {
      id: 'fusion-energy',
      title: 'Compact Fusion & Superconductors',
      codename: 'SECTOR-DELTA',
      category: 'Clean Energy',
      icon: 'Zap',
      description: 'High-temperature superconducting magnets, net-energy stellarators, and clean grid power.',
      defaultPrompt: 'Tiến độ dự án nhiệt hạch thương mại và chất siêu dẫn nhiệt độ cao mới nhất năm 2026?',
      worldPos: [-65, 0, 0],
      color: 0xf59e0b,
      hexColor: '#f59e0b',
      unlocked: false,
    },
  ];

  constructor(mountContainer: HTMLElement, callbacks: GameEngineCallbacks) {
    this.callbacks = callbacks;
    this.initWebGL(mountContainer);
    this.setupInputs();
    this.startLoop();
  }

  private initWebGL(container: HTMLElement) {
    // 1. Detect software WebGL
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. WebGLRenderer with ACESFilmic & SRGB
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    const initialShadows = !this.isSoftwareGl && Boolean(this.currentSettings.shadows);
    this.renderer.shadowMap.enabled = initialShadows;
    this.renderer.shadowMap.autoUpdate = initialShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth, container.clientHeight);

    container.appendChild(this.renderer.domElement);

    // 3. Scene and Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030712);
    this.scene.fog = new THREE.FogExp2(0x030712, 0.009);

    this.camera = new THREE.PerspectiveCamera(
      58,
      container.clientWidth / container.clientHeight,
      0.1,
      400
    );
    this.camera.position.set(0, 12, 22);

    this.miniCamera = new THREE.PerspectiveCamera(72, 16 / 10, 0.1, 300);

    // 4. Studio Environment Lighting
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Warm Key Light + Cool Hemisphere Fill
    const dirLight = new THREE.DirectionalLight(0xfff1e6, 2.2);
    dirLight.position.set(40, 60, 30);
    dirLight.castShadow = initialShadows;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 160;
    const d = 50;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0004;
    this.scene.add(dirLight);
    this.dirLight = dirLight;

    const hemiLight = new THREE.HemisphereLight(0x00f0ff, 0x090d16, 0.85);
    this.scene.add(hemiLight);
    this.hemiLight = hemiLight;

    // 5. Endless Ground Proving Grounds Surface
    const groundGeo = new THREE.PlaneGeometry(360, 360, 1, 1);
    const initialTex = this.getOrCreateGroundTexture(this.currentSettings.mapId);
    const groundMat = new THREE.MeshStandardMaterial({
      map: initialTex,
      roughness: 0.35,
      metalness: 0.7,
    });
    this.groundMat = groundMat;
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Central Autonomous JetBot Calibration Launchpad
    const calibGeo = new THREE.PlaneGeometry(32, 32);
    const calibTex = createCalibrationPadTexture();
    const calibMat = new THREE.MeshBasicMaterial({
      map: calibTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.calibMat = calibMat;
    const calibPad = new THREE.Mesh(calibGeo, calibMat);
    calibPad.rotation.x = -Math.PI / 2;
    calibPad.position.y = 0.02;
    this.scene.add(calibPad);

    // Outer horizon perimeter boundary ring
    const borderGeo = new THREE.RingGeometry(110, 113, 64);
    const borderMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
    });
    this.borderMat = borderMat;
    const border = new THREE.Mesh(borderGeo, borderMat);
    border.rotation.x = -Math.PI / 2;
    border.position.y = 0.05;
    this.scene.add(border);

    // Atmospheric Floating Dust / Snow / Motes
    this.ambientDust = createAmbientDust(140);
    this.scene.add(this.ambientDust.group);

    // 6. Spawn Rover Hero
    this.rover = createRoverModel();
    this.scene.add(this.rover.group);

    // 7. Spawn Tech Monoliths
    this.sectors.forEach((sec) => {
      const monolith = createTechMonolith(sec);
      this.scene.add(monolith.group);
      this.monoliths.push(monolith);
    });

    // 8. Spawn 5-Zone Autonomous Mission Course, Optimal Path Visualizer & Apply Initial Map Theme
    this.missionCourse = createMissionCourse();
    this.scene.add(this.missionCourse.group);
    this.missionCourse.setActiveStage(0, false);

    this.optimalPathViz = createOptimalPathVisualizer();
    this.scene.add(this.optimalPathViz.group);

    this.codePathViz = createCodePathVisualizer();
    this.scene.add(this.codePathViz.group);

    this.aprilTagSystem = createAprilTagStationsSystem();
    this.scene.add(this.aprilTagSystem.group);

    this.applyMapTheme(this.currentSettings.mapId);

    // 9. Spawn Collectible Data Cores (clear of cubic blocks & mission cubes)
    const initialPreset = getMapPreset(this.currentSettings.mapId);
    const initialHazards =
      initialPreset.id === 'moon'
        ? []
        : [...initialPreset.hazards, ...MISSION_OBSTACLE_CUBES];
    const coreItems: DataCoreItem[] = [];
    const types: ('quantum' | 'neural' | 'energy')[] = ['quantum', 'neural', 'energy'];
    let attempts = 0;
    while (coreItems.length < this.stats.totalCores && attempts < 300) {
      attempts++;
      const idx = coreItems.length;
      const angle = (idx / this.stats.totalCores) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const dist = 16 + Math.random() * 76;
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist;

      const overlapsCube = initialHazards.some(
        (h) =>
          Math.abs(cx - h.x) < (h.sizeX ?? 3) * 0.5 + 2.2 &&
          Math.abs(cz - h.z) < (h.sizeZ ?? 3) * 0.5 + 2.2
      );
      if (overlapsCube) continue;

      coreItems.push({
        id: idx,
        x: cx,
        y: 1.2,
        z: cz,
        collected: false,
        type: types[idx % 3],
        points: ((idx % 3) + 1) * 150,
      });
    }
    this.dataCoresGroup = createDataCores(coreItems);
    this.scene.add(this.dataCoresGroup.group);

    // 9b. High-performance Instanced XP Orbs System
    this.xpOrbsSystem = createXpOrbsSystem(360);
    this.scene.add(this.xpOrbsSystem.group);

    // 9c. RPLIDAR 360° Ground Scanning Ring & Real-time Obstacle Detector
    this.lidar360Ring = createLidar360ScannerRing(20);
    this.scene.add(this.lidar360Ring.group);

    // 10. Particle System
    this.particleSystem = new ParticleSystem();
    this.scene.add(this.particleSystem.group);

    // Initial settings application and subscription
    this.applySettings(this.currentSettings);
    this.settingsUnsub = settingsManager.subscribe((s) => this.applySettings(s));

    // Resize listener
    window.addEventListener('resize', this.onWindowResize);
  }

  private getOrCreateGroundTexture(mapId: MapId): THREE.CanvasTexture {
    let tex = this.groundTextures.get(mapId);
    if (!tex) {
      tex =
        mapId === 'desert'
          ? createDesertGroundTexture()
          : mapId === 'arctic'
          ? createArcticGroundTexture()
          : createLunarGroundTexture();
      if (this.renderer) {
        tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      }
      this.groundTextures.set(mapId, tex);
    }
    return tex;
  }

  public applyMapTheme(mapId: MapId) {
    if (!this.scene || this.currentMapId === mapId) return;
    const preset = getMapPreset(mapId);
    this.currentMapId = preset.id;

    // Sky & Fog
    this.scene.background = new THREE.Color(preset.skyColor);
    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);

    // Key & Hemisphere Lighting
    if (this.dirLight) {
      this.dirLight.color.setHex(preset.dirLightColor);
      this.dirLight.intensity = preset.dirLightIntensity;
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(preset.hemiSkyColor);
      this.hemiLight.groundColor.setHex(preset.hemiGroundColor);
      this.hemiLight.intensity = preset.hemiIntensity;
    }

    // Ground Texture & Material PBR
    if (this.groundMat) {
      this.groundMat.map = this.getOrCreateGroundTexture(preset.id);
      this.groundMat.roughness = preset.groundRoughness;
      this.groundMat.metalness = preset.groundMetalness;
      this.groundMat.needsUpdate = true;
    }
    if (this.calibMat) {
      this.calibMat.opacity = preset.calibPadOpacity;
    }
    if (this.borderMat) {
      this.borderMat.color.setHex(preset.themeColors.accentColor);
    }
    if (this.ambientDust) {
      this.ambientDust.setColor(preset.themeColors.dustColor);
    }

    // Replace Perimeter Pylons
    if (this.perimeterPylons) {
      this.scene.remove(this.perimeterPylons.group);
      disposeObjectTree(this.perimeterPylons.group);
    }
    this.perimeterPylons = createPerimeterPylons(112, 28, {
      pylonColor: preset.themeColors.pylonColor,
      accentColor: preset.themeColors.accentColor,
    });
    this.scene.add(this.perimeterPylons.group);

    // Replace Directional Runway Beacons
    if (this.runwayBeacons) {
      this.scene.remove(this.runwayBeacons.group);
      disposeObjectTree(this.runwayBeacons.group);
    }
    this.runwayBeacons = createRunwayBeacons(preset.themeColors.accentColor);
    this.scene.add(this.runwayBeacons.group);

    // Replace Cubic Obstacle Blocks (arena + red OBSTACLE ZONE cubes)
    if (this.hazardsGroup) {
      this.scene.remove(this.hazardsGroup.group);
      disposeObjectTree(this.hazardsGroup.group);
    }
    const mapHazards =
      preset.id === 'moon'
        ? []
        : [...preset.hazards, ...MISSION_OBSTACLE_CUBES];
    this.hazardsGroup = createHazards(mapHazards, preset.themeColors);
    this.scene.add(this.hazardsGroup.group);

    // Rebuild cached obstacle AABBs for real-time A* pathfinding
    this.obstacleBoxesCache = buildObstacleBoxes(this.hazardsGroup.hazards, this.sectors);
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];

    // Replace Thematic Backdrop (Moon Earth/stars/craters, Desert mesas/sun, Arctic glaciers/aurora)
    if (this.mapBackdrop) {
      this.scene.remove(this.mapBackdrop.group);
      disposeObjectTree(this.mapBackdrop.group);
    }
    this.mapBackdrop = createMapBackdrop(preset.id);
    this.scene.add(this.mapBackdrop.group);
  }

  public applySettings(settings: AppSettings) {
    this.currentSettings = settings;

    // Map Theme Switch
    if (settings.mapId && settings.mapId !== this.currentMapId) {
      this.applyMapTheme(settings.mapId);
    }

    // Max speed readout sync
    const speedScale = Math.max(0.3, Math.min(2.0, settings.speedMultiplier ?? 1.0));
    this.stats.maxSpeed = Math.round(38 * speedScale);

    // Shadows (real-time shadow maps + JetBot ground contact shadow)
    const shadowsOn = Boolean(settings.shadows) && !this.isSoftwareGl;
    if (this.renderer) {
      this.renderer.shadowMap.enabled = shadowsOn;
      this.renderer.shadowMap.autoUpdate = shadowsOn;
      this.renderer.shadowMap.needsUpdate = shadowsOn;
    }
    if (this.dirLight) {
      this.dirLight.castShadow = shadowsOn;
    }
    if (this.rover) {
      this.rover.contactShadow.visible = Boolean(settings.shadows);
    }

    // Ambient Dust Particles
    if (this.ambientDust) {
      this.ambientDust.group.visible = settings.ambientParticles;
    }

    // LIDAR Scan Ring
    if (this.rover) {
      this.rover.setLidarScanActive(settings.lidarScanRing);
    }
    if (this.lidar360Ring) {
      this.lidar360Ring.group.visible = settings.lidarScanRing && !this.isExplodedMode;
    }

    // Headlights
    if (this.rover) {
      this.rover.headlightLeft.visible = settings.headlights;
      this.rover.headlightRight.visible = settings.headlights;
    }

    // Graphics Quality (pixel ratio)
    if (this.renderer && !this.isSoftwareGl) {
      const ratio =
        settings.graphicsQuality === 'low'
          ? 1.0
          : settings.graphicsQuality === 'medium'
          ? 1.25
          : Math.min(window.devicePixelRatio, 2.0);
      this.renderer.setPixelRatio(ratio);
    }
  }

  private setupInputs() {
    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    window.addEventListener('keydown', (e) => {
      if (isEditableTarget(e.target)) {
        return;
      }

      // Prevent scrolling on arrow keys & space
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }

      this.heldKeys.add(e.code);

      // Start game on Enter or Space from title
      if (this.gameState === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        this.setGameState('playing');
        soundManager.playBoost();
        soundManager.startAmbientCyberMusic();
        return;
      }

      // Edge-triggered actions
      if (e.code === 'KeyP') {
        this.toggleExplodedMode();
        return;
      }

      if (e.code === 'KeyO') {
        this.callbacks.onToggleSettings?.();
        return;
      }

      if (e.code === 'KeyT') {
        if (this.gameState === 'title') {
          this.setGameState('playing');
          soundManager.playBoost();
          soundManager.startAmbientCyberMusic();
          this.setAutopilotMode('collect');
        } else if (this.gameState === 'playing') {
          this.toggleAutopilot();
        }
        return;
      }

      if (this.gameState === 'playing') {
        if (e.code === 'KeyE') {
          this.triggerScan();
        } else if (e.code === 'KeyC') {
          this.toggleCameraMode();
        } else if (e.code === 'KeyF') {
          this.setCameraMode(this.cameraMode === 'fpv' ? 'chase' : 'fpv');
        } else if (e.code === 'KeyV') {
          this.setCameraMode(this.cameraMode === 'top' ? 'chase' : 'top');
        } else if (e.code === 'KeyU') {
          this.setCameraMode(this.cameraMode === 'underside' ? 'chase' : 'underside');
        } else if (e.code === 'KeyI') {
          this.setCameraMode(this.cameraMode === 'inspect' ? 'chase' : 'inspect');
        } else if (e.code === 'KeyX') {
          this.spawnXpOrbs(30, 'around');
        } else if (e.code === 'KeyL') {
          settingsManager.update({ lidarScanRing: !this.currentSettings.lidarScanRing });
        } else if (e.code === 'Escape') {
          this.togglePause();
        }
      } else if (this.gameState === 'paused' && e.code === 'Escape') {
        this.togglePause();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.heldKeys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.heldKeys.clear();
      this.isBoosting = false;
      this.isScanning = false;
    });

    // Pointer Drag, Draggable AprilTag Stations, Click-to-Inspect Part, Hover Highlight & Zoom
    window.addEventListener('pointerdown', (e) => {
      if (e.target === this.renderer.domElement) {
        if (!this.isExplodedMode) {
          const hitTagId = this.pickAprilTagAtClientPos(e.clientX, e.clientY);
          if (hitTagId !== null) {
            this.draggedTagId = hitTagId;
            this.isCanvasPointerDown = false;
            this.isPointerDragging = false;
            const st = this.aprilTagSystem.stations[hitTagId];
            if (st && this.raycaster.ray.intersectPlane(this.dragGroundPlane, this.dragIntersection)) {
              this.dragOffsetX = st.x - this.dragIntersection.x;
              this.dragOffsetZ = st.z - this.dragIntersection.z;
            } else {
              this.dragOffsetX = 0;
              this.dragOffsetZ = 0;
            }
            this.renderer.domElement.style.cursor = 'grabbing';
            this.emitAprilTagTelemetry(true);
            return;
          }
        }

        this.isCanvasPointerDown = true;
        this.pointerDownX = e.clientX;
        this.pointerDownY = e.clientY;
        if (this.cameraMode === 'inspect' || this.isExplodedMode) {
          this.isPointerDragging = true;
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.draggedTagId !== null && this.aprilTagSystem) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);

        if (this.raycaster.ray.intersectPlane(this.dragGroundPlane, this.dragIntersection)) {
          let nx = this.dragIntersection.x + this.dragOffsetX;
          let nz = this.dragIntersection.z + this.dragOffsetZ;

          // Keep inside playable arena
          const r = Math.hypot(nx, nz);
          if (r > 82) {
            nx *= 82 / r;
            nz *= 82 / r;
          }

          // Keep clear of rover chassis
          const dxR = nx - this.roverPos.x;
          const dzR = nz - this.roverPos.z;
          const dR = Math.hypot(dxR, dzR);
          if (dR < 3.4) {
            const ang = dR > 0.01 ? Math.atan2(dzR, dxR) : 0;
            nx = this.roverPos.x + Math.cos(ang) * 3.4;
            nz = this.roverPos.z + Math.sin(ang) * 3.4;
          }

          // Keep clear of other AprilTag stations
          for (const other of this.aprilTagSystem.stations) {
            if (other.id === this.draggedTagId) continue;
            const dxO = nx - other.x;
            const dzO = nz - other.z;
            const dO = Math.hypot(dxO, dzO);
            if (dO < 3.2) {
              const ang = dO > 0.01 ? Math.atan2(dzO, dxO) : other.id;
              nx = other.x + Math.cos(ang) * 3.2;
              nz = other.z + Math.sin(ang) * 3.2;
            }
          }

          const st = this.aprilTagSystem.stations[this.draggedTagId];
          if (st && Math.hypot(nx - st.x, nz - st.z) > 0.12) {
            st.x = nx;
            st.z = nz;
            this.onAprilTagMoved(st.id);
          }
        }
        return;
      }

      if (this.isPointerDragging && (this.cameraMode === 'inspect' || this.isExplodedMode)) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        const sens = this.currentSettings.orbitSensitivity || 1.0;
        const invert = this.currentSettings.invertY ? -1 : 1;
        this.inspectOrbitAngle -= dx * 0.008 * sens;
        this.inspectHeight = Math.max(0.2, Math.min(5.0, this.inspectHeight + dy * 0.008 * sens * invert));
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        return;
      }

      // Hover detection over 3D JetBot parts & AprilTag boards (throttled ~25fps)
      if (e.target !== this.renderer.domElement) {
        if (this.hoveredPartId !== null || this.hoveredTagId !== null) {
          this.hoveredPartId = null;
          this.hoveredTagId = null;
          this.rover?.setHoveredPart(null);
          this.callbacks.onHoverPartChange?.(null, 0, 0);
        }
        return;
      }

      const now = performance.now();
      if (now - this.lastHoverCheckMs >= 40) {
        this.lastHoverCheckMs = now;
        const hitTag = !this.isExplodedMode ? this.pickAprilTagAtClientPos(e.clientX, e.clientY) : null;
        this.hoveredTagId = hitTag;
        const hitPart = hitTag === null ? this.pickPartAtClientPos(e.clientX, e.clientY) : null;
        this.hoveredPartId = hitPart;
        this.rover?.setHoveredPart(hitPart);
        this.renderer.domElement.style.cursor =
          hitTag !== null
            ? 'grab'
            : hitPart
            ? 'pointer'
            : this.isExplodedMode || this.cameraMode === 'inspect'
            ? 'grab'
            : 'default';
        this.callbacks.onHoverPartChange?.(hitPart, e.clientX, e.clientY);
      } else if (this.hoveredPartId) {
        this.callbacks.onHoverPartChange?.(this.hoveredPartId, e.clientX, e.clientY);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (this.draggedTagId !== null) {
        const releasedId = this.draggedTagId;
        this.draggedTagId = null;
        this.renderer.domElement.style.cursor = 'grab';
        this.onAprilTagMoved(releasedId);
        this.emitAprilTagTelemetry(true);
        return;
      }

      if (this.isCanvasPointerDown && e.target === this.renderer.domElement) {
        const moveDist = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
        if (moveDist < 6) {
          const hitPartId = this.pickPartAtClientPos(e.clientX, e.clientY);
          if (hitPartId) {
            if (!this.isExplodedMode) {
              this.explodeMode = 'single';
              this.callbacks.onExplodeConfigChange?.(this.explodeDistance, this.explodeMode);
            }
            this.selectPart(hitPartId);
            this.hoveredPartId = null;
            this.rover?.setHoveredPart(null);
            this.callbacks.onHoverPartChange?.(null, 0, 0);
          }
        }
      }
      this.isCanvasPointerDown = false;
      this.isPointerDragging = false;
    });

    this.renderer.domElement.addEventListener('pointerleave', () => {
      this.hoveredPartId = null;
      this.hoveredTagId = null;
      this.rover?.setHoveredPart(null);
      this.callbacks.onHoverPartChange?.(null, 0, 0);
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (e.target instanceof HTMLElement && e.target.closest('[data-no-canvas-wheel="true"]')) {
          return;
        }
        if (this.cameraMode === 'inspect' || this.isExplodedMode) {
          this.setInspectDistance(this.inspectDistance + e.deltaY * 0.004);
        } else if (this.cameraMode === 'top' && this.gameState === 'playing') {
          const curH = this.currentSettings.topDownHeight ?? 24;
          const nextH = Math.round(Math.max(12, Math.min(50, curH + e.deltaY * 0.02)));
          if (nextH !== curH) {
            settingsManager.update({ topDownHeight: nextH });
          }
        }
      },
      { passive: true }
    );
  }

  private pickAprilTagAtClientPos(clientX: number, clientY: number): number | null {
    if (!this.renderer || !this.camera || !this.aprilTagSystem) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.aprilTagSystem.pickTargets, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData?.aprilTagId;
      if (typeof id === 'number') return id;
    }
    return null;
  }

  private pickPartAtClientPos(clientX: number, clientY: number): string | null {
    if (!this.renderer || !this.camera || !this.rover) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.rover.group.children, true);
    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj && obj !== this.rover.group) {
        if (obj.userData && typeof obj.userData.partId === 'string') {
          return obj.userData.partId;
        }
        obj = obj.parent;
      }
    }
    return null;
  }

  private syncRoverExplodeConfig() {
    if (!this.rover) return;
    this.rover.setExplodedConfig(
      this.isExplodedMode,
      this.activePartId,
      this.explodeDistance,
      this.explodeMode
    );
    this.rover.highlightPart(this.isExplodedMode ? this.activePartId : null);
  }

  public toggleExplodedMode(): boolean {
    this.isExplodedMode = !this.isExplodedMode;
    if (this.isExplodedMode) {
      if (!this.activePartId) {
        this.activePartId = 'rplidar';
      }
    } else {
      this.activePartId = null;
      this.hoveredPartId = null;
      this.rover?.setHoveredPart(null);
      this.callbacks.onHoverPartChange?.(null, 0, 0);
    }
    this.syncRoverExplodeConfig();
    this.callbacks.onExplodedChange?.(this.isExplodedMode, this.activePartId);
    return this.isExplodedMode;
  }

  public setExplodedMode(active: boolean, initialPartId?: string) {
    this.isExplodedMode = active;
    this.activePartId = active ? (initialPartId || this.activePartId || 'rplidar') : null;
    this.syncRoverExplodeConfig();
    this.callbacks.onExplodedChange?.(this.isExplodedMode, this.activePartId);
  }

  public selectPart(partId: string | null) {
    this.activePartId = partId;
    if (partId && !this.isExplodedMode) {
      this.isExplodedMode = true;
    }
    this.syncRoverExplodeConfig();
    this.callbacks.onExplodedChange?.(this.isExplodedMode, this.activePartId);
  }

  public setExplodeDistance(dist: number) {
    this.explodeDistance = Math.max(0, Math.min(2.0, dist));
    this.syncRoverExplodeConfig();
    this.callbacks.onExplodeConfigChange?.(this.explodeDistance, this.explodeMode);
  }

  public setExplodeMode(mode: 'all' | 'single') {
    this.explodeMode = mode;
    if (this.isExplodedMode && !this.activePartId) {
      this.activePartId = 'rplidar';
    }
    this.syncRoverExplodeConfig();
    this.callbacks.onExplodeConfigChange?.(this.explodeDistance, this.explodeMode);
  }

  public setInspectDistance(dist: number) {
    this.inspectDistance = Math.max(1.6, Math.min(9.0, dist));
    this.callbacks.onInspectDistanceChange?.(this.inspectDistance);
  }

  public setCameraMode(mode: CameraMode): CameraMode {
    this.cameraMode = mode;
    this.callbacks.onCameraModeChange?.(mode);
    return this.cameraMode;
  }

  public toggleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'fpv', 'top', 'underside', 'inspect'];
    const idx = order.indexOf(this.cameraMode);
    const nextMode = order[(idx + 1) % order.length];
    return this.setCameraMode(nextMode);
  }

  public setGameState(newState: GameState) {
    this.gameState = newState;
    this.callbacks.onStateChange(newState);
  }

  public togglePause() {
    if (this.gameState === 'playing') {
      this.setGameState('paused');
    } else if (this.gameState === 'paused') {
      this.setGameState('playing');
    }
  }

  public restartGame() {
    this.setAutopilotMode('off');
    this.clearAutoControl();
    this.resetRoverToCenter();
    this.stats.shield = 100;
    this.stats.energy = 100;
    this.stats.score = 0;
    this.stats.combo = 1;
    this.stats.comboTimer = 0;
    this.stats.coresCollected = 0;
    this.stats.monolithsScanned = 0;
    this.stats.xp = 0;
    this.stats.xpToNext = 100;
    this.stats.level = 1;
    this.stats.xpOrbsActive = 0;
    this.xpOrbsSystem?.clear();
    this.setAutoSpamXp(false);

    this.dataCoresGroup.items.forEach((c) => {
      c.item.collected = false;
      c.mesh.visible = true;
    });

    this.sectors.forEach((s) => {
      s.unlocked = false;
    });

    this.resetMission(false);
    this.setGameState('playing');
    soundManager.playBoost();
  }

  // XP Orbs ("Hạt kinh nghiệm") Spawning & Continuous Spam Controls
  public spawnXpOrbs(count = 25, mode: 'around' | 'arena' = 'around'): number {
    if (!this.xpOrbsSystem) return 0;
    let spawned = 0;
    let attempts = 0;
    const maxAttempts = count * 5;

    while (spawned < count && attempts < maxAttempts) {
      attempts++;
      let tx: number;
      let tz: number;
      let vx = 0;
      let vz = 0;
      let startY = 1.8;
      let vy = 4.5 + Math.random() * 4.5;

      if (mode === 'around') {
        const angle = Math.random() * Math.PI * 2;
        const radius = 3.5 + Math.random() * 19;
        tx = this.roverPos.x + Math.cos(angle) * radius;
        tz = this.roverPos.z + Math.sin(angle) * radius;
        const speedOut = 3.0 + Math.random() * 5.0;
        vx = Math.cos(angle) * speedOut;
        vz = Math.sin(angle) * speedOut;
        startY = 1.6 + Math.random() * 1.4;
      } else {
        const angle = Math.random() * Math.PI * 2;
        const radius = 10 + Math.sqrt(Math.random()) * 78;
        tx = Math.cos(angle) * radius;
        tz = Math.sin(angle) * radius;
        startY = 3.2 + Math.random() * 2.5;
        vy = 1.5 + Math.random() * 3.0;
      }

      if (Math.hypot(tx, tz) > 92) continue;
      if (isPointBlocked(tx, tz, this.obstacleBoxesCache, 1.55)) continue;

      const roll = Math.random();
      const tier: 'common' | 'rare' | 'epic' =
        roll > 0.9 ? 'epic' : roll > 0.62 ? 'rare' : 'common';
      const value = tier === 'epic' ? 50 : tier === 'rare' ? 25 : 10;

      this.xpOrbsSystem.addOrb({
        x: tx,
        y: startY,
        z: tz,
        vx,
        vy,
        vz,
        value,
        phase: Math.random() * Math.PI * 2,
        tier,
      });
      spawned++;
    }

    if (spawned > 0) {
      this.stats.xpOrbsActive = this.xpOrbsSystem.orbs.length;
      soundManager.playScanPulse();
      this.particleSystem?.emit(
        this.roverPos.x,
        1.4,
        this.roverPos.z,
        18,
        new THREE.Color(0x22c55e),
        5.5
      );
    }
    return spawned;
  }

  public clearXpOrbs() {
    this.xpOrbsSystem?.clear();
    this.stats.xpOrbsActive = 0;
  }

  public setAutoSpamXp(active: boolean): boolean {
    this.autoSpamXp = active;
    this.autoSpamXpTimer = 0;
    this.callbacks.onAutoSpamXpChange?.(active);
    if (active) {
      this.spawnXpOrbs(24, 'around');
    }
    return this.autoSpamXp;
  }

  public toggleAutoSpamXp(): boolean {
    return this.setAutoSpamXp(!this.autoSpamXp);
  }

  public unlockSector(sectorId: string, dossier: any) {
    const sector = this.sectors.find((s) => s.id === sectorId);
    if (sector) {
      if (!sector.unlocked) {
        sector.unlocked = true;
        this.stats.monolithsScanned++;
        this.stats.score += 2500;
        this.stats.shield = Math.min(100, this.stats.shield + 35);
        this.stats.energy = 100;
        soundManager.playSectorUnlock();

        // Level up upgrades based on sector unlocked
        if (sectorId === 'agentic-ai') this.stats.upgrades.sensorRange = Math.min(3, this.stats.upgrades.sensorRange + 1);
        if (sectorId === 'quantum-computing') this.stats.upgrades.quantumDrift = Math.min(3, this.stats.upgrades.quantumDrift + 1);
        if (sectorId === 'embodied-robotics') this.stats.upgrades.shieldHardening = Math.min(3, this.stats.upgrades.shieldHardening + 1);
        if (sectorId === 'fusion-energy') this.stats.upgrades.boostEfficiency = Math.min(3, this.stats.upgrades.boostEfficiency + 1);
      }
      sector.intelDossier = dossier;

      if (this.stats.monolithsScanned >= this.stats.totalMonoliths) {
        this.setGameState('victory');
      }
    }
  }

  public triggerScan(openModal = true) {
    soundManager.playScanPulse();
    this.isScanning = true;
    this.rover.setScanActive(true);
    setTimeout(() => {
      this.isScanning = false;
      this.rover.setScanActive(false);
    }, openModal && this.nearSector ? 900 : 550);
    if (openModal && this.nearSector) {
      this.callbacks.onTriggerScan(this.nearSector);
    }
  }

  // Built-in Autopilot & 5-Stage Mission API
  public getMissionProgress(): MissionProgressState {
    return { ...this.missionState };
  }

  private emitMissionProgress(force = false) {
    const roundedSec = Math.floor(this.missionState.elapsedSec * 4) / 4;
    if (force || roundedSec !== this.lastMissionEmitSec) {
      this.lastMissionEmitSec = roundedSec;
      this.callbacks.onMissionProgressChange?.({ ...this.missionState });
    }
  }

  public resetMission(resetRover = false) {
    if (resetRover) {
      this.resetRoverToCenter();
    }
    this.missionState = {
      activeStageIndex: 0,
      completed: false,
      isMissionAutopilot: this.autopilotMode === 'mission',
      elapsedSec: 0,
    };
    this.missionPathSubIdx = 0;
    this.missionScanHoldTimer = 0;
    this.lastMissionEmitSec = -1;
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];
    this.pathReplanCooldown = 0;
    this.trackedObstacleId = null;
    this.obstacleStallTimer = 0;
    this.detourGoalOverride = null;
    this.skippedCoreUntil.clear();
    this.autopilotNoticeTimer = 0;
    this.autopilotSmoothedThrottle = 0;
    this.autopilotSmoothedSteer = 0;
    this.currentTargetCoreId = null;
    this.progressCheckTimer = 0;
    this.progressAnchorX = this.roverPos.x;
    this.progressAnchorZ = this.roverPos.z;
    this.setAutopilotNotice(null);
    this.setAutopilotSpeedPhase(null);
    this.optimalPathViz?.setPath([], null, false);
    this.missionCourse?.setActiveStage(0, false);
    this.emitMissionProgress(true);
  }

  public startMissionAutopilot() {
    if (this.isExplodedMode) {
      this.setExplodedMode(false);
    }
    if (this.gameState !== 'playing') {
      this.setGameState('playing');
      soundManager.startAmbientCyberMusic();
    }
    this.resetRoverToCenter();
    this.autopilotMode = 'mission';
    this.autopilotStuckTimer = 0;
    this.autopilotRecoverTimer = 0;
    this.autopilotSmoothedThrottle = 0;
    this.autopilotSmoothedSteer = 0;
    this.currentTargetCoreId = null;
    this.progressCheckTimer = 0;
    this.progressAnchorX = 0;
    this.progressAnchorZ = 0;
    this.resetMission(false);
    this.callbacks.onAutopilotModeChange?.('mission');
    soundManager.playBoost();
  }

  public startAprilTagAutopilot(targetId?: number) {
    if (this.isExplodedMode) {
      this.setExplodedMode(false);
    }
    if (this.gameState !== 'playing') {
      this.setGameState('playing');
      soundManager.startAmbientCyberMusic();
    }
    this.stopCodePathRecording();
    this.autopilotMode = 'apriltag';
    if (typeof targetId === 'number' && this.aprilTagSystem?.stations[targetId]) {
      this.aprilTagTargetId = targetId;
      this.aprilTagSystem.stations[targetId].visited = false;
    } else if (this.aprilTagSystem) {
      const nextUnvisited = this.aprilTagSystem.stations.find((s) => !s.visited);
      this.aprilTagTargetId = nextUnvisited ? nextUnvisited.id : 0;
    }
    this.aprilTagScanHoldTimer = 0;
    this.autopilotStuckTimer = 0;
    this.autopilotRecoverTimer = 0;
    this.autopilotSmoothedThrottle = 0;
    this.autopilotSmoothedSteer = 0;
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];
    this.pathReplanCooldown = 0;
    this.missionState.isMissionAutopilot = false;
    this.emitMissionProgress(true);
    this.callbacks.onAutopilotModeChange?.('apriltag');
    this.emitAprilTagTelemetry(true);
    soundManager.playBoost();
  }

  public selectAprilTagTarget(tagId: number) {
    if (!this.aprilTagSystem?.stations[tagId]) return;
    this.aprilTagTargetId = tagId;
    this.aprilTagSystem.stations[tagId].visited = false;
    this.aprilTagScanHoldTimer = 0;
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];
    this.pathReplanCooldown = 0;
    if (this.autopilotMode !== 'apriltag') {
      this.startAprilTagAutopilot(tagId);
    } else {
      this.emitAprilTagTelemetry(true);
    }
  }

  public resetAprilTagStations() {
    if (!this.aprilTagSystem) return;
    for (const cfg of APRILTAG_STATIONS) {
      const st = this.aprilTagSystem.stations[cfg.id];
      if (st) {
        st.x = cfg.initialPos[0];
        st.z = cfg.initialPos[1];
        st.visited = false;
      }
    }
    this.aprilTagTargetId = 0;
    this.aprilTagScanHoldTimer = 0;
    this.aprilTagLoops = 0;
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];
    this.pathReplanCooldown = 0;
    this.emitAprilTagTelemetry(true);
  }

  private onAprilTagMoved(tagId: number) {
    const st = this.aprilTagSystem?.stations[tagId];
    if (!st) return;

    this.aprilTagMovedSeq++;
    this.lastMovedAprilTagId = tagId;

    if (this.autopilotMode === 'apriltag' || this.pythonAprilTagOverride.active) {
      // If user drags ANY AprilTag board while running, immediately prioritize & reroute to it
      this.aprilTagTargetId = tagId;
      st.visited = false;
      this.aprilTagScanHoldTimer = 0;
      this.rover.setScanActive(false);
      this.aprilTagRerouteTimer = 1.6;
      this.lastPlannedGoalKey = '';
      this.cachedPlannedPath = [];
      this.pathReplanCooldown = 0;
      this.detourGoalOverride = null;
      if (this.autopilotMode === 'apriltag') {
        this.autopilotNoticeTimer = 2.6;
        this.setAutopilotNotice(`Đã dời Tag #${tagId} · Tự tìm đường mới`);
      }
    }
    this.emitAprilTagTelemetry(true);
  }

  public getAprilTagDragSeq(): { seq: number; tagId: number | null; draggingTagId: number | null } {
    return {
      seq: this.aprilTagMovedSeq,
      tagId: this.lastMovedAprilTagId,
      draggingTagId: this.draggedTagId,
    };
  }

  public setPythonAprilTagContext(ctx: {
    active: boolean;
    targetTagId?: number | null;
    visitedTagIds?: number[];
    phase?: AprilTagPhase;
    resetVisited?: boolean;
  }) {
    this.pythonAprilTagOverride = {
      active: ctx.active,
      targetTagId: ctx.targetTagId ?? null,
      phase: ctx.phase,
    };
    if (this.aprilTagSystem) {
      if (typeof ctx.targetTagId === 'number' && this.aprilTagSystem.stations[ctx.targetTagId]) {
        this.aprilTagTargetId = ctx.targetTagId;
      }
      if (ctx.resetVisited) {
        for (const st of this.aprilTagSystem.stations) {
          st.visited = false;
        }
      }
      if (ctx.visitedTagIds) {
        const visitedSet = new Set(ctx.visitedTagIds);
        for (const st of this.aprilTagSystem.stations) {
          st.visited = visitedSet.has(st.id);
        }
      }
    }
    this.emitAprilTagTelemetry(true);
  }

  public markAprilTagVisitedVisual(tagId: number) {
    const st = this.aprilTagSystem?.stations[tagId];
    if (!st) return;
    st.visited = true;
    this.stats.score += 200;
    this.stats.xp += 45;
    this.particleSystem.emit(st.x, 2.9, st.z, 22, new THREE.Color(st.accentHex), 5.0);
    soundManager.playScanPulse();
    this.emitAprilTagTelemetry(true);
  }

  public getAprilTagCameraObservations(
    tagSizeM = 0.15,
    calib: { fx: number; fy: number; cx: number; cy: number } = {
      fx: 620,
      fy: 620,
      cx: 320,
      cy: 240,
    }
  ): Array<{
    id: number;
    label: string;
    seen: boolean;
    x_m: number;
    y_m: number;
    z_m: number;
    center_x: number;
    distance_m: number;
    worldX: number;
    worldZ: number;
    worldDist: number;
    blocked: boolean;
  }> {
    if (!this.aprilTagSystem) return [];
    const fwdX = -Math.sin(this.roverHeading);
    const fwdZ = -Math.cos(this.roverHeading);
    const rightX = Math.cos(this.roverHeading);
    const rightZ = -Math.sin(this.roverHeading);
    const camX = this.roverPos.x + fwdX * 1.48;
    const camZ = this.roverPos.z + fwdZ * 1.48;
    // Scale 3D scene distance (where standoff ~2.4..3.2u) to real 0.15m AprilTag meters (0.30..0.40m)
    const WORLD_TO_M = 0.125 * (0.15 / Math.max(0.05, tagSizeM));

    return this.aprilTagSystem.stations.map((st) => {
      const dx = st.x - camX;
      const dz = st.z - camZ;
      const worldDist = Math.hypot(dx, dz);
      const camFwd = dx * fwdX + dz * fwdZ;
      const camRight = dx * rightX + dz * rightZ;
      const blocked = Boolean(
        findFirstBlockingObstacle(
          this.roverPos.x,
          this.roverPos.z,
          st.x,
          st.z,
          this.obstacleBoxesCache,
          1.35
        )
      );
      const inFov =
        !this.isExplodedMode &&
        worldDist <= 38 &&
        camFwd > 0.25 &&
        Math.abs(camRight / camFwd) <= 0.78 &&
        !blocked;

      const z_m = Math.max(0.08, camFwd * WORLD_TO_M);
      const x_m = camRight * WORLD_TO_M;
      const y_m = 0.06;
      const center_x = calib.cx + calib.fx * (x_m / z_m);
      const distance_m = Math.hypot(x_m, y_m, z_m);

      return {
        id: st.id,
        label: st.label,
        seen: inFov,
        x_m,
        y_m,
        z_m,
        center_x,
        distance_m,
        worldX: st.x,
        worldZ: st.z,
        worldDist,
        blocked,
      };
    });
  }

  public setAutopilotMode(mode: AutopilotMode): AutopilotMode {
    if (mode === 'mission') {
      this.startMissionAutopilot();
      return 'mission';
    }
    if (mode === 'apriltag') {
      this.startAprilTagAutopilot();
      return 'apriltag';
    }
    this.autopilotMode = mode;
    this.autopilotStuckTimer = 0;
    this.autopilotRecoverTimer = 0;
    this.autopilotSmoothedThrottle = 0;
    this.autopilotSmoothedSteer = 0;
    this.currentTargetCoreId = null;
    this.progressCheckTimer = 0;
    this.progressAnchorX = this.roverPos.x;
    this.progressAnchorZ = this.roverPos.z;
    if (mode === 'off') {
      this.clearAutoControl();
      this.optimalPathViz?.setPath([], null, false);
      this.setAutopilotNotice(null);
      this.setAutopilotSpeedPhase(null);
    } else {
      this.stopCodePathRecording();
      if (this.isExplodedMode) {
        this.setExplodedMode(false);
      }
    }
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];
    this.pathReplanCooldown = 0;
    this.trackedObstacleId = null;
    this.obstacleStallTimer = 0;
    this.detourGoalOverride = null;
    this.skippedCoreUntil.clear();
    this.missionState.isMissionAutopilot = false;
    this.emitMissionProgress(true);
    this.emitAprilTagTelemetry(true);
    this.callbacks.onAutopilotModeChange?.(mode);
    return mode;
  }

  public toggleAutopilot(): AutopilotMode {
    const next: AutopilotMode = this.autopilotMode === 'off' ? 'apriltag' : 'off';
    return this.setAutopilotMode(next);
  }

  // Autonomous Script Control API
  public setAutoControl(throttle: number, steer: number, boost?: boolean) {
    if (this.autopilotMode !== 'off') {
      this.autopilotMode = 'off';
      this.callbacks.onAutopilotModeChange?.('off');
    }
    this.autoControl.active = true;
    this.autoControl.throttle = Math.max(-1, Math.min(1, throttle));
    this.autoControl.steer = Math.max(-1, Math.min(1, steer));
    this.autoControl.spinOnly =
      Math.abs(this.autoControl.throttle) < 0.05 && Math.abs(this.autoControl.steer) > 0.05;
    if (boost !== undefined) {
      this.autoControl.boost = boost;
    }
  }

  public setAutoBoost(active: boolean) {
    this.autoControl.active = true;
    this.autoControl.boost = active;
  }

  public clearAutoControl() {
    this.autoControl = {
      active: false,
      throttle: 0,
      steer: 0,
      spinOnly: false,
      boost: false,
    };
    this.optimalPathViz?.setPath([], null, false);
  }

  public startCodePathRecording() {
    this.isCodePathRecording = true;
    this.optimalPathViz?.setPath([], null, false);
    this.codePathViz?.startRecording(this.roverPos.x, this.roverPos.z);
  }

  public stopCodePathRecording() {
    if (this.isCodePathRecording) {
      this.codePathViz?.appendPoint(this.roverPos.x, this.roverPos.z, true);
    }
    this.isCodePathRecording = false;
    this.codePathViz?.stopRecording();
  }

  public clearCodePath() {
    this.isCodePathRecording = false;
    this.codePathViz?.clear();
  }

  public planOptimalRouteTo(targetX: number, targetZ: number): Array<[number, number]> {
    const plan = planOptimalPath(
      this.roverPos.x,
      this.roverPos.z,
      targetX,
      targetZ,
      this.obstacleBoxesCache,
      2.35
    );
    const ahead = detectObstacleAhead(
      this.roverPos.x,
      this.roverPos.z,
      this.roverHeading,
      this.obstacleBoxesCache,
      18,
      2.4
    );
    const show = !this.isCodePathRecording && (plan.hasObstacleOnDirectLine || ahead !== null);
    this.optimalPathViz?.setPath(
      plan.points,
      plan.blockingObstacle ?? ahead?.obstacle ?? null,
      show
    );
    return plan.points.slice(1);
  }

  public clearOptimalPathVisual() {
    this.optimalPathViz?.setPath([], null, false);
  }

  private computeAutopilotDrive(dt: number): { throttle: number; steer: number; boost: boolean } {
    const rx = this.roverPos.x;
    const rz = this.roverPos.z;
    const fwdX = -Math.sin(this.roverHeading);
    const fwdZ = -Math.cos(this.roverHeading);

    // Smart clearance-aware stuck detection & reverse-turn recovery
    if (this.autopilotRecoverTimer > 0) {
      this.autopilotRecoverTimer -= dt;
      this.autopilotSmoothedThrottle = 0;
      this.setAutopilotSpeedPhase('Lùi xoay tránh kẹt');
      return {
        throttle: -0.55,
        steer: this.autopilotRecoverDir * 0.88,
        boost: false,
      };
    }

    if (Math.abs(this.roverSpeed) < 1.2) {
      this.autopilotStuckTimer += dt;
      if (this.autopilotStuckTimer > 0.55) {
        this.autopilotStuckTimer = 0;
        this.autopilotRecoverTimer = 0.65;
        // Pick the higher-clearance side via LIDAR so reverse swings nose toward open corridor
        const recoverScan = scanLidarCorridor(rx, rz, this.roverHeading, this.obstacleBoxesCache, 18, 1.9);
        // When reversing (steerSign = -1), steer < 0 increases heading (nose left) and steer > 0 turns nose right
        this.autopilotRecoverDir = recoverScan.leftClearance >= recoverScan.rightClearance ? -1 : 1;
        this.autopilotSmoothedThrottle = 0;
        this.setAutopilotSpeedPhase('Lùi xoay tránh kẹt');
        return { throttle: -0.55, steer: this.autopilotRecoverDir * 0.88, boost: false };
      }
    } else {
      this.autopilotStuckTimer = Math.max(0, this.autopilotStuckTimer - dt * 2);
    }

    // Pause briefly at MISSION POINT to display LIDAR scan pulse
    if (this.autopilotMode === 'mission' && this.missionScanHoldTimer > 0) {
      this.missionScanHoldTimer -= dt;
      this.autopilotSmoothedThrottle = 0;
      this.progressAnchorX = rx;
      this.progressAnchorZ = rz;
      this.progressCheckTimer = 0;
      this.setAutopilotSpeedPhase('Đang quét điểm');
      return { throttle: 0, steer: 0, boost: false };
    }

    // Pause briefly while verifying AprilTag ID at station
    if (this.autopilotMode === 'apriltag' && this.aprilTagScanHoldTimer > 0) {
      this.aprilTagScanHoldTimer -= dt;
      this.autopilotSmoothedThrottle = 0;
      this.progressAnchorX = rx;
      this.progressAnchorZ = rz;
      this.progressCheckTimer = 0;
      this.setAutopilotSpeedPhase(`Nhận diện Tag #${this.aprilTagTargetId}`);
      if (this.aprilTagScanHoldTimer <= 0) {
        this.rover.setScanActive(false);
        this.completeAprilTagStationScan(this.aprilTagTargetId);
      }
      return { throttle: 0, steer: 0, boost: false };
    }

    // Update transient autopilot notice timer
    if (this.autopilotNoticeTimer > 0) {
      this.autopilotNoticeTimer -= dt;
      if (this.autopilotNoticeTimer <= 0) {
        this.autopilotNoticeTimer = 0;
        this.setAutopilotNotice(null);
      }
    }

    // Track whether JetBot has been unable to pass an obstacle for > 5 seconds
    const activeAhead = detectObstacleAhead(
      rx,
      rz,
      this.roverHeading,
      this.obstacleBoxesCache,
      14.5,
      2.6
    );
    const activeBlocker: ObstacleBox | null =
      activeAhead?.obstacle ?? this.findCloseFrontObstacle(rx, rz, fwdX, fwdZ);

    if (activeBlocker) {
      if (this.trackedObstacleId !== activeBlocker.id) {
        this.trackedObstacleId = activeBlocker.id;
        this.obstacleStallTimer = 0;
      } else {
        this.obstacleStallTimer += dt;
      }
    } else {
      this.obstacleStallTimer = Math.max(0, this.obstacleStallTimer - dt * 2.5);
      if (this.obstacleStallTimer === 0) {
        this.trackedObstacleId = null;
      }
    }

    // Oscillation / low-progress guard: if circling without advancing, force smart bypass
    this.progressCheckTimer += dt;
    if (this.progressCheckTimer >= 2.6) {
      const netMoved = Math.hypot(rx - this.progressAnchorX, rz - this.progressAnchorZ);
      this.progressAnchorX = rx;
      this.progressAnchorZ = rz;
      this.progressCheckTimer = 0;
      if (netMoved < 2.2) {
        if (activeBlocker) {
          this.switchTargetToBypassObstacle(rx, rz, activeBlocker);
        } else {
          this.lastPlannedGoalKey = '';
          this.cachedPlannedPath = [];
          this.pathReplanCooldown = 0;
        }
      }
    }

    // If > 5s unable to pass the same obstacle -> switch to another target / clear bypass object!
    if (activeBlocker && this.obstacleStallTimer >= 5.0) {
      this.switchTargetToBypassObstacle(rx, rz, activeBlocker);
    }

    // Forward LIDAR fan scan for corridor awareness & intelligent roaming
    const lidarScan = scanLidarCorridor(
      rx,
      rz,
      this.roverHeading,
      this.obstacleBoxesCache,
      26,
      2.05
    );

    // 1. Choose Target Goal & Plan Optimal Obstacle-Free A* Path
    let seekX = fwdX;
    let seekZ = fwdZ;
    let missionThrottleCap = 0.88;
    let goalPoint: [number, number] | null = null;
    let forceShowPath = false;
    let isTerminalGoal = false;

    const nowMs = performance.now();
    if (this.detourGoalOverride) {
      if (
        nowMs >= this.detourGoalOverride.expiresAt ||
        Math.hypot(this.detourGoalOverride.x - rx, this.detourGoalOverride.z - rz) < 4.5
      ) {
        this.detourGoalOverride = null;
      }
    }

    if (this.detourGoalOverride) {
      goalPoint = [this.detourGoalOverride.x, this.detourGoalOverride.z];
      forceShowPath = true;
    } else if (this.autopilotMode === 'apriltag' && this.aprilTagSystem) {
      const targetStation =
        this.aprilTagSystem.stations[this.aprilTagTargetId] ?? this.aprilTagSystem.stations[0];
      const dxTag = rx - targetStation.x;
      const dzTag = rz - targetStation.z;
      const distToTag = Math.hypot(dxTag, dzTag);

      // Check arrival right in front of the AprilTag board
      if (distToTag <= 3.9 && this.draggedTagId !== targetStation.id) {
        this.aprilTagScanHoldTimer = 0.85;
        this.rover.setScanActive(true);
        soundManager.playScanPulse();
        this.autopilotSmoothedThrottle = 0;
        this.setAutopilotSpeedPhase(`Nhận diện Tag #${targetStation.id}`);
        this.emitAprilTagTelemetry(true);
        return { throttle: 0, steer: 0, boost: false };
      }

      // Compute clean standoff point ~2.7m in front of the AprilTag stand
      const standoff = 2.7;
      const invTag = 1 / Math.max(0.01, distToTag);
      let gx = targetStation.x + dxTag * invTag * standoff;
      let gz = targetStation.z + dzTag * invTag * standoff;
      if (isPointBlocked(gx, gz, this.obstacleBoxesCache, 2.0)) {
        gx = targetStation.x;
        gz = targetStation.z;
      }
      goalPoint = [gx, gz];
      forceShowPath = true;
      isTerminalGoal = true;
      missionThrottleCap = 0.86;
    } else if (this.autopilotMode === 'mission') {
      const stage = this.missionState.activeStageIndex;
      let route: Array<[number, number]>;
      let reachThreshold = 5.5;

      if (stage === 0) {
        route = [MISSION_WAYPOINTS.navigationPath[0]];
      } else if (stage === 1) {
        route = MISSION_WAYPOINTS.navigationPath;
      } else if (stage === 2) {
        // In Red OBSTACLE ZONE, let A* dynamically find & draw the cleanest slalom path around all cubes to the exit!
        route = [MISSION_WAYPOINTS.obstacleExit];
        reachThreshold = 5.0;
        missionThrottleCap = 0.70;
        forceShowPath = true;
      } else if (stage === 3) {
        route = [MISSION_WAYPOINTS.missionApproach, MISSION_WAYPOINTS.missionPoint];
        reachThreshold = 4.5;
        missionThrottleCap = 0.76;
      } else {
        route = MISSION_WAYPOINTS.finishReturnPath;
        reachThreshold = 4.5;
        missionThrottleCap = 0.82;
      }

      const clampedIdx = Math.min(this.missionPathSubIdx, route.length - 1);
      const wp = route[clampedIdx];
      if (Math.hypot(wp[0] - rx, wp[1] - rz) < reachThreshold && clampedIdx < route.length - 1) {
        this.missionPathSubIdx = clampedIdx + 1;
      }
      const activeIdx = Math.min(this.missionPathSubIdx, route.length - 1);
      goalPoint = route[activeIdx];
      if ((stage === 3 || stage === 4) && activeIdx === route.length - 1) {
        isTerminalGoal = true;
      }
    } else if (this.autopilotMode === 'collect') {
      // Smart multi-factor core selection: balances distance, heading alignment, clear sightline, cluster density & sticky hysteresis
      let bestCore: { id: number; x: number; z: number } | null = null;
      let bestCost = Infinity;

      const scoreCore = (cItem: { id: number; x: number; z: number }) => {
        const dx = cItem.x - rx;
        const dz = cItem.z - rz;
        const dist = Math.hypot(dx, dz);
        const dirDot = dist > 0.01 ? (dx / dist) * fwdX + (dz / dist) * fwdZ : 1;
        const turnPenalty = (1 - Math.max(-1, Math.min(1, dirDot))) * 9.0;
        const blocked = findFirstBlockingObstacle(
          rx,
          rz,
          cItem.x,
          cItem.z,
          this.obstacleBoxesCache,
          2.2
        );
        const obstaclePenalty = blocked ? 13.0 : 0;
        let clusterNeighbors = 0;
        for (const other of this.dataCoresGroup.items) {
          if (!other.item.collected && other.item.id !== cItem.id) {
            if (Math.hypot(other.item.x - cItem.x, other.item.z - cItem.z) < 18) {
              clusterNeighbors++;
            }
          }
        }
        const clusterBonus = Math.min(2, clusterNeighbors) * 4.5;
        const hysteresisBonus = cItem.id === this.currentTargetCoreId ? 6.5 : 0;
        return dist + turnPenalty + obstaclePenalty - clusterBonus - hysteresisBonus;
      };

      for (const c of this.dataCoresGroup.items) {
        if (!c.item.collected) {
          const skipUntil = this.skippedCoreUntil.get(c.item.id) ?? 0;
          if (nowMs < skipUntil) continue;
          const cost = scoreCore(c.item);
          if (cost < bestCost) {
            bestCost = cost;
            bestCore = c.item;
          }
        }
      }
      // Fallback if all remaining cores were temporarily skipped
      if (!bestCore) {
        for (const c of this.dataCoresGroup.items) {
          if (!c.item.collected) {
            const cost = scoreCore(c.item);
            if (cost < bestCost) {
              bestCost = cost;
              bestCore = c.item;
            }
          }
        }
      }
      if (bestCore) {
        // If there is a nearby XP orb field much closer than the next Data Core, sweep XP orbs on the way!
        let closeXpOrb: { x: number; z: number } | null = null;
        const coreDist = Math.hypot(bestCore.x - rx, bestCore.z - rz);
        if (this.xpOrbsSystem && this.xpOrbsSystem.orbs.length > 0 && coreDist > 18) {
          let bestOrbDist = 20;
          for (let i = 0; i < this.xpOrbsSystem.orbs.length; i++) {
            const o = this.xpOrbsSystem.orbs[i];
            const d = Math.hypot(o.x - rx, o.z - rz);
            if (d < bestOrbDist) {
              bestOrbDist = d;
              closeXpOrb = o;
            }
          }
        }
        if (closeXpOrb) {
          goalPoint = [closeXpOrb.x, closeXpOrb.z];
          isTerminalGoal = false;
        } else {
          this.currentTargetCoreId = bestCore.id;
          goalPoint = [bestCore.x, bestCore.z];
          isTerminalGoal = true;
        }
      } else if (this.xpOrbsSystem && this.xpOrbsSystem.orbs.length > 0) {
        // After collecting all Data Cores, automatically sweep up remaining XP orbs
        this.currentTargetCoreId = null;
        let bestOrb: { x: number; z: number } | null = null;
        let bestOrbDist = Infinity;
        for (let i = 0; i < this.xpOrbsSystem.orbs.length; i++) {
          const o = this.xpOrbsSystem.orbs[i];
          const d = Math.hypot(o.x - rx, o.z - rz);
          if (d < bestOrbDist) {
            bestOrbDist = d;
            bestOrb = o;
          }
        }
        if (bestOrb) {
          goalPoint = [bestOrb.x, bestOrb.z];
          isTerminalGoal = false;
        }
      } else {
        this.currentTargetCoreId = null;
        const monolithWps: Array<[number, number]> = [
          [0, -44],
          [54, 0],
          [0, 54],
          [-54, 0],
        ];
        const wp = monolithWps[this.autopilotWaypointIdx % 4];
        if (Math.hypot(wp[0] - rx, wp[1] - rz) < 5) {
          this.autopilotWaypointIdx = (this.autopilotWaypointIdx + 1) % 4;
        }
        goalPoint = monolithWps[this.autopilotWaypointIdx % 4];
      }
    } else if (this.autopilotMode === 'patrol') {
      const patrolPoints: Array<[number, number]> = [
        [0, -44],
        [40, -32],
        [54, 0],
        [40, 40],
        [0, 54],
        [-40, 40],
        [-54, 0],
        [-40, -36],
      ];
      const wp = patrolPoints[this.autopilotWaypointIdx % patrolPoints.length];
      if (Math.hypot(wp[0] - rx, wp[1] - rz) < 5.5) {
        this.autopilotWaypointIdx = (this.autopilotWaypointIdx + 1) % patrolPoints.length;
      }
      goalPoint = patrolPoints[this.autopilotWaypointIdx % patrolPoints.length];
    } else {
      // 'avoid' (Intelligent Free Roam): proactively follow widest open LIDAR corridor and draw A* detours when needed
      const ahead = detectObstacleAhead(rx, rz, this.roverHeading, this.obstacleBoxesCache, 21, 2.5);
      const nearWall = Math.hypot(rx, rz) > 76;
      if (ahead || lidarScan.centerClearDist < 17 || nearWall) {
        let targetDirHeading = this.roverHeading + lidarScan.bestAngleOffset;
        if (nearWall) {
          // Inward vector toward center (-rx, -rz)
          const inX = -rx;
          const inZ = -rz;
          targetDirHeading = Math.atan2(-inX, -inZ) + lidarScan.bestAngleOffset * 0.35;
        }
        const dirX = -Math.sin(targetDirHeading);
        const dirZ = -Math.cos(targetDirHeading);
        const projDist = ahead ? Math.min(32, ahead.distance + 15) : 24;
        let gx = rx + dirX * projDist;
        let gz = rz + dirZ * projDist;
        const gr = Math.hypot(gx, gz);
        if (gr > 84) {
          gx *= 84 / gr;
          gz *= 84 / gr;
        }
        if (isPointBlocked(gx, gz, this.obstacleBoxesCache, 2.6)) {
          gx = rx * 0.38;
          gz = rz * 0.38;
        }
        goalPoint = [gx, gz];
        forceShowPath = ahead !== null || lidarScan.centerClearDist < 15;
      } else {
        // Wide open corridor: smoothly curve toward widest open LIDAR lane
        const smoothHeading = this.roverHeading + lidarScan.bestAngleOffset * 0.45;
        seekX = -Math.sin(smoothHeading);
        seekZ = -Math.cos(smoothHeading);
        this.optimalPathViz?.setPath([], null, false);
      }
    }

    let hasCleanAStarPath = false;

    if (goalPoint) {
      const goalKey = `${this.autopilotMode}:${Math.round(goalPoint[0])},${Math.round(goalPoint[1])}`;
      this.pathReplanCooldown -= dt;
      const pathBroken =
        this.cachedPlannedPath.length >= 2 &&
        !isPathStillClear(
          rx,
          rz,
          this.cachedPlannedPath,
          this.cachedPathWaypointIdx,
          this.obstacleBoxesCache,
          1.95
        );

      if (
        this.pathReplanCooldown <= 0 ||
        goalKey !== this.lastPlannedGoalKey ||
        this.cachedPlannedPath.length < 2 ||
        pathBroken
      ) {
        this.pathReplanCooldown = 0.2;
        this.lastPlannedGoalKey = goalKey;
        const plan = planOptimalPath(
          rx,
          rz,
          goalPoint[0],
          goalPoint[1],
          this.obstacleBoxesCache,
          2.45
        );
        this.cachedPlannedPath = plan.points;
        this.cachedPathWaypointIdx = Math.min(1, plan.points.length - 1);

        const ahead = detectObstacleAhead(
          rx,
          rz,
          this.roverHeading,
          this.obstacleBoxesCache,
          17,
          2.4
        );
        const shouldDraw = forceShowPath || plan.hasObstacleOnDirectLine || ahead !== null;
        this.optimalPathViz?.setPath(
          plan.points,
          plan.blockingObstacle ?? ahead?.obstacle ?? null,
          shouldDraw
        );
      }

      hasCleanAStarPath = this.cachedPlannedPath.length >= 2;

      // Pure-Pursuit Lookahead tracking along smoothed A* path (eliminates waypoint snap & tracks smooth arcs)
      const inSlalom =
        this.autopilotMode === 'mission' && this.missionState.activeStageIndex === 2;
      const rawDistToGoal = Math.hypot(goalPoint[0] - rx, goalPoint[1] - rz);
      let lookaheadDist = Math.max(5.0, Math.min(11.5, 5.0 + Math.abs(this.roverSpeed) * 0.19));
      if (inSlalom || rawDistToGoal < 10) {
        lookaheadDist = Math.min(lookaheadDist, 5.4);
      }

      const pursuit = computePurePursuitLookahead(
        rx,
        rz,
        this.cachedPlannedPath,
        this.cachedPathWaypointIdx,
        lookaheadDist
      );
      this.cachedPathWaypointIdx = pursuit.nextWaypointIdx;

      // If cross-track error grows too large, allow immediate replan on next tick
      if (pursuit.crossTrackError > 5.2) {
        this.pathReplanCooldown = 0;
      }

      const dx = pursuit.lookaheadX - rx;
      const dz = pursuit.lookaheadZ - rz;
      const d = Math.hypot(dx, dz);
      const inv = 1 / Math.max(0.001, d);
      seekX = dx * inv;
      seekZ = dz * inv;
    }

    // 2. Harmonized Tactical Safety Shield (tight clearance bubble when A* is active so robot doesn't fight its own optimal path)
    let repulseX = 0;
    let repulseZ = 0;
    let closestFrontDist = Infinity;
    const shieldRadius = hasCleanAStarPath ? 6.2 : 10.0;

    for (const h of this.hazardsGroup.hazards) {
      const hx = (h.item.sizeX ?? 3) * 0.5 + 1.45;
      const hz = (h.item.sizeZ ?? 3) * 0.5 + 1.45;
      const clampedX = Math.max(h.item.x - hx, Math.min(h.item.x + hx, rx));
      const clampedZ = Math.max(h.item.z - hz, Math.min(h.item.z + hz, rz));
      const dx = rx - clampedX;
      const dz = rz - clampedZ;
      const dist = Math.hypot(dx, dz);

      if (dist < 14.0) {
        const awayX = dist > 0.001 ? dx / dist : rx - h.item.x;
        const awayZ = dist > 0.001 ? dz / dist : rz - h.item.z;
        const fwdDot = -awayX * fwdX - awayZ * fwdZ; // >0 means obstacle is ahead

        if (fwdDot > 0.25 && dist < closestFrontDist) {
          closestFrontDist = dist;
        }

        if (dist < shieldRadius) {
          const proximity = (shieldRadius - dist) / shieldRadius;
          const baseWeight = hasCleanAStarPath ? 1.85 : 2.6;
          const strength = Math.pow(proximity, 1.45) * (fwdDot > 0 ? baseWeight : 0.75);
          // Tangential slide guided toward the wider LIDAR side
          const cross = fwdX * (-awayZ) - fwdZ * (-awayX);
          const lidarSideBias =
            Math.abs(lidarScan.leftClearance - lidarScan.rightClearance) > 2.5
              ? lidarScan.leftClearance > lidarScan.rightClearance
                ? 1
                : -1
              : cross >= 0
              ? -1
              : 1;
          const tangX = -awayZ * lidarSideBias;
          const tangZ = awayX * lidarSideBias;

          repulseX += (awayX * 0.78 + tangX * 0.58) * strength;
          repulseZ += (awayZ * 0.78 + tangZ * 0.58) * strength;
        }
      }
    }

    // Avoid Tech Monolith bases
    for (const sec of this.sectors) {
      const mx = sec.worldPos[0];
      const mz = sec.worldPos[2];
      const dx = rx - mx;
      const dz = rz - mz;
      const dist = Math.hypot(dx, dz);
      if (dist < 14 && dist > 0.01) {
        const fwdDotMono = (-dx / dist) * fwdX + (-dz / dist) * fwdZ;
        if (fwdDotMono > 0.25) {
          const surfaceDist = Math.max(0, dist - 2.6);
          if (surfaceDist < closestFrontDist) {
            closestFrontDist = surfaceDist;
          }
        }
        const monoShield = hasCleanAStarPath ? 6.8 : 9.5;
        if (dist < monoShield) {
          const strength = Math.pow((monoShield - dist) / monoShield, 1.4) * 2.0;
          repulseX += (dx / dist) * strength;
          repulseZ += (dz / dist) * strength;
        }
      }
    }

    // Stay inside arena boundary (radius 96)
    const radialDist = Math.hypot(rx, rz);
    if (radialDist > 84) {
      const pull = ((radialDist - 84) / 16) * 3.5;
      repulseX += (-rx / radialDist) * pull;
      repulseZ += (-rz / radialDist) * pull;
    }

    const desX = seekX + repulseX;
    const desZ = seekZ + repulseZ;
    const targetHeading = Math.atan2(-desX, -desZ);
    const angleErr =
      ((targetHeading - this.roverHeading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const absAngleErr = Math.abs(angleErr);

    // 3. Adaptive Speed Controller: lookahead curvature + obstacle clearance + precision arrival + smooth damping
    const goalDist = goalPoint ? Math.hypot(goalPoint[0] - rx, goalPoint[1] - rz) : 45;
    const frontClearance = Math.min(closestFrontDist, activeAhead ? activeAhead.distance : Infinity);

    // 3a. Lookahead corner curvature braking along cached A* path
    let cornerFactor = 1.0;
    if (goalPoint && this.cachedPlannedPath.length >= 3) {
      const wpIdx = Math.min(this.cachedPathWaypointIdx, this.cachedPlannedPath.length - 1);
      if (wpIdx < this.cachedPlannedPath.length - 1) {
        const curWp = this.cachedPlannedPath[wpIdx];
        const nextWp = this.cachedPlannedPath[wpIdx + 1];
        const d1x = curWp[0] - rx;
        const d1z = curWp[1] - rz;
        const d1Len = Math.hypot(d1x, d1z);
        const d2x = nextWp[0] - curWp[0];
        const d2z = nextWp[1] - curWp[1];
        const d2Len = Math.hypot(d2x, d2z);
        if (d1Len > 0.5 && d2Len > 0.5 && d1Len < 14) {
          const dot = Math.max(-1, Math.min(1, (d1x * d2x + d1z * d2z) / (d1Len * d2Len)));
          const turnAngle = Math.acos(dot);
          const proximityWeight = Math.max(0, Math.min(1, (14 - d1Len) / 10));
          const severity = Math.max(0, Math.min(1, (turnAngle - 0.22) / 1.35));
          cornerFactor = 1.0 - severity * proximityWeight * 0.58;
        }
      }
    }

    // 3b. Continuous smoothstep obstacle clearance slowdown (15m -> 2m)
    let obstacleFactor = 1.0;
    if (frontClearance < 15.0) {
      const t = Math.max(0, Math.min(1, (frontClearance - 2.0) / 13.0));
      const smoothT = t * t * (3 - 2 * t);
      obstacleFactor = 0.20 + 0.80 * smoothT;
    }

    // 3c. Heading alignment braking during turns
    const alignFactor = Math.max(
      0.20,
      1.0 - Math.pow(Math.min(1, absAngleErr / 1.15), 1.35) * 0.80
    );

    // 3d. Precision arrival deceleration near final destination
    let arrivalFactor = 1.0;
    const isFinalSegment =
      !goalPoint ||
      this.cachedPlannedPath.length < 2 ||
      this.cachedPathWaypointIdx >= this.cachedPlannedPath.length - 1;
    if (isTerminalGoal && isFinalSegment && goalDist < 12.0) {
      const minArrival = this.autopilotMode === 'collect' ? 0.54 : 0.26;
      const tArr = Math.max(0, Math.min(1, goalDist / 12.0));
      arrivalFactor = minArrival + (1.0 - minArrival) * (tArr * tArr * (3 - 2 * tArr));
    }

    // 3e. Straightaway acceleration & smart boost on wide open corridors
    const inObstacleZone =
      this.autopilotMode === 'mission' && this.missionState.activeStageIndex === 2;
    const isClearStraight =
      !inObstacleZone &&
      frontClearance > 15.0 &&
      absAngleErr < 0.16 &&
      cornerFactor > 0.88 &&
      arrivalFactor > 0.90;
    const cruiseCap = isClearStraight ? 0.96 : missionThrottleCap;

    const rawSteer = Math.max(-1, Math.min(1, angleErr / 0.65));
    this.autopilotSmoothedSteer = THREE.MathUtils.damp(
      this.autopilotSmoothedSteer,
      rawSteer,
      12.5,
      dt
    );

    let rawThrottle = Math.max(
      0.18,
      Math.min(cruiseCap, cruiseCap * obstacleFactor * alignFactor * cornerFactor * arrivalFactor)
    );
    if (absAngleErr > 1.02) {
      rawThrottle = Math.min(rawThrottle, 0.16);
    }

    this.autopilotSmoothedThrottle = THREE.MathUtils.damp(
      this.autopilotSmoothedThrottle,
      rawThrottle,
      7.5,
      dt
    );

    const canSmartBoost =
      !inObstacleZone &&
      this.stats.energy > 48 &&
      frontClearance > 20 &&
      goalDist > 26 &&
      absAngleErr < 0.1 &&
      cornerFactor > 0.9 &&
      arrivalFactor > 0.95;

    let speedPhase = 'Ổn định tuyến';
    if (canSmartBoost) {
      speedPhase = 'Tăng tốc thẳng';
    } else if (obstacleFactor < 0.72) {
      speedPhase = 'Giảm tốc né cản';
    } else if (isTerminalGoal && arrivalFactor < 0.78) {
      speedPhase = 'Giảm tốc về đích';
    } else if (absAngleErr > 0.75) {
      speedPhase = 'Xoay chỉnh hướng';
    } else if (cornerFactor < 0.82 || alignFactor < 0.78) {
      speedPhase = 'Giảm tốc vào cua';
    } else if (this.autopilotSmoothedThrottle > 0.82) {
      speedPhase = 'Tăng tốc hành trình';
    }
    this.setAutopilotSpeedPhase(speedPhase);

    return {
      throttle: this.autopilotSmoothedThrottle,
      steer: this.autopilotSmoothedSteer,
      boost: canSmartBoost,
    };
  }

  private setAutopilotNotice(notice: string | null) {
    if (this.lastAutopilotNotice !== notice) {
      this.lastAutopilotNotice = notice;
      this.callbacks.onAutopilotNoticeChange?.(notice);
    }
  }

  private setAutopilotSpeedPhase(phase: string | null) {
    if (this.lastAutopilotSpeedPhase !== phase) {
      this.lastAutopilotSpeedPhase = phase;
      this.callbacks.onAutopilotSpeedStateChange?.(phase);
    }
  }

  private findCloseFrontObstacle(
    rx: number,
    rz: number,
    fwdX: number,
    fwdZ: number
  ): ObstacleBox | null {
    let closest: ObstacleBox | null = null;
    let closestDist = Infinity;
    for (let i = 0; i < this.obstacleBoxesCache.length; i++) {
      const o = this.obstacleBoxesCache[i];
      const clampedX = Math.max(o.x - o.halfW, Math.min(o.x + o.halfW, rx));
      const clampedZ = Math.max(o.z - o.halfD, Math.min(o.z + o.halfD, rz));
      const dx = clampedX - rx;
      const dz = clampedZ - rz;
      const dist = Math.hypot(dx, dz);
      if (dist < 6.5) {
        const dot = dist > 0.001 ? (dx / dist) * fwdX + (dz / dist) * fwdZ : 1;
        if (dot > -0.15 && dist < closestDist) {
          closestDist = dist;
          closest = o;
        }
      }
    }
    return closest;
  }

  private switchTargetToBypassObstacle(rx: number, rz: number, blocker: ObstacleBox) {
    this.obstacleStallTimer = 0;
    this.trackedObstacleId = null;
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];
    this.pathReplanCooldown = 0;
    this.autopilotNoticeTimer = 3.8;
    soundManager.playScanPulse();

    const nowMs = performance.now();

    // Direction pointing away from the blocking obstacle
    let awayX = rx - blocker.x;
    let awayZ = rz - blocker.z;
    const awayLen = Math.hypot(awayX, awayZ);
    if (awayLen > 0.001) {
      awayX /= awayLen;
      awayZ /= awayLen;
    } else {
      awayX = Math.sin(this.roverHeading);
      awayZ = Math.cos(this.roverHeading);
    }

    // 1. In 'collect' mode: skip active target core for 18s and seek another unblocked Data Core
    if (this.autopilotMode === 'collect') {
      let currentBestCoreId: number | null = this.currentTargetCoreId;
      if (currentBestCoreId === null) {
        let currentBestDist = Infinity;
        for (const c of this.dataCoresGroup.items) {
          if (!c.item.collected) {
            const skipUntil = this.skippedCoreUntil.get(c.item.id) ?? 0;
            if (nowMs < skipUntil) continue;
            const d = Math.hypot(c.item.x - rx, c.item.z - rz);
            if (d < currentBestDist) {
              currentBestDist = d;
              currentBestCoreId = c.item.id;
            }
          }
        }
      }
      if (currentBestCoreId !== null) {
        this.skippedCoreUntil.set(currentBestCoreId, nowMs + 18000);
      }
      this.currentTargetCoreId = null;

      // Find another Data Core that moves away from the blocker & has an unblocked path
      let altCore: { id: number; x: number; z: number } | null = null;
      let bestScore = -Infinity;
      for (const c of this.dataCoresGroup.items) {
        if (c.item.collected) continue;
        const skipUntil = this.skippedCoreUntil.get(c.item.id) ?? 0;
        if (nowMs < skipUntil) continue;
        const cx = c.item.x - rx;
        const cz = c.item.z - rz;
        const dist = Math.hypot(cx, cz);
        if (dist < 1) continue;
        const alignAway = (cx / dist) * awayX + (cz / dist) * awayZ;
        const plan = planOptimalPath(rx, rz, c.item.x, c.item.z, this.obstacleBoxesCache, 2.35);
        const clearBonus = plan.blockingObstacle?.id === blocker.id ? -1.5 : 1.2;
        const score = alignAway * 2.0 + clearBonus - dist * 0.015;
        if (score > bestScore) {
          bestScore = score;
          altCore = c.item;
        }
      }

      if (altCore) {
        this.currentTargetCoreId = altCore.id;
        this.detourGoalOverride = { x: altCore.x, z: altCore.z, expiresAt: nowMs + 4500 };
        this.setAutopilotNotice('Quá 5s chưa qua vật cản · Đã đổi sang lõi dữ liệu khác!');
        return;
      }
    }

    // 2. In 'patrol' mode: skip ahead to next clear patrol waypoint
    if (this.autopilotMode === 'patrol') {
      this.autopilotWaypointIdx = (this.autopilotWaypointIdx + 1) % 8;
    }

    // 3. Find the clearest alternate object/anchor (another Data Core, Monolith approach, or open lateral flank)
    const candidates: Array<[number, number]> = [];
    for (const c of this.dataCoresGroup.items) {
      if (!c.item.collected && Math.hypot(c.item.x - rx, c.item.z - rz) > 8) {
        candidates.push([c.item.x, c.item.z]);
      }
    }
    const baseAngle = Math.atan2(awayZ, awayX);
    const angleOffsets = [0, 0.55, -0.55, 1.15, -1.15, 1.65, -1.65];
    for (const off of angleOffsets) {
      for (const dist of [18, 28]) {
        const px = rx + Math.cos(baseAngle + off) * dist;
        const pz = rz + Math.sin(baseAngle + off) * dist;
        if (Math.hypot(px, pz) < 88) {
          candidates.push([px, pz]);
        }
      }
    }

    let bestAlt: [number, number] | null = null;
    let bestAltScore = -Infinity;
    for (const [cx, cz] of candidates) {
      if (isPointBlocked(cx, cz, this.obstacleBoxesCache, 2.6)) continue;
      const vx = cx - rx;
      const vz = cz - rz;
      const vLen = Math.hypot(vx, vz);
      if (vLen < 6) continue;
      const awayDot = (vx / vLen) * awayX + (vz / vLen) * awayZ;
      const distFromBlocker = Math.hypot(cx - blocker.x, cz - blocker.z);
      const plan = planOptimalPath(rx, rz, cx, cz, this.obstacleBoxesCache, 2.35);
      if (plan.points.length < 2) continue;
      const clearOfBlocker = plan.blockingObstacle?.id === blocker.id ? -2.0 : 1.5;
      const score = awayDot * 2.2 + clearOfBlocker + Math.min(25, distFromBlocker) * 0.08;
      if (score > bestAltScore) {
        bestAltScore = score;
        bestAlt = [cx, cz];
      }
    }

    if (bestAlt) {
      this.detourGoalOverride = { x: bestAlt[0], z: bestAlt[1], expiresAt: nowMs + 4000 };
    } else {
      // Safe inward center fallback
      this.detourGoalOverride = { x: rx * 0.3, z: rz * 0.3, expiresAt: nowMs + 3500 };
    }

    this.setAutopilotNotice('Quá 5s chưa qua vật cản · Đã tìm hướng mới để né!');
  }

  private updateMissionProgress(dt: number) {
    if (this.missionState.completed) return;

    const rx = this.roverPos.x;
    const rz = this.roverPos.z;
    const stage = this.missionState.activeStageIndex;
    let stageChanged = false;

    if (stage >= 1 || Math.hypot(rx, rz) > 2.2) {
      this.missionState.elapsedSec += dt;
    }

    if (stage === 0) {
      // START -> NAVIGATION once JetBot crosses North start gate (z < -7.5) or leaves pad (> 8.5m)
      if (rz < -7.5 || Math.hypot(rx, rz) > 8.5) {
        this.missionState.activeStageIndex = 1;
        this.missionPathSubIdx = 0;
        stageChanged = true;
        soundManager.playPickup();
      }
    } else if (stage === 1) {
      // NAVIGATION -> OBSTACLE ZONE when reaching entry [72, -26] or entering red perimeter
      const [ox, oz] = MISSION_WAYPOINTS.obstacleEntry;
      if (Math.hypot(rx - ox, rz - oz) < 7.0 || (rx >= 67 && rz >= -25 && rz <= 27)) {
        this.missionState.activeStageIndex = 2;
        this.missionPathSubIdx = 0;
        stageChanged = true;
        soundManager.playPickup();
      }
    } else if (stage === 2) {
      // OBSTACLE ZONE -> MISSION POINT upon clearing South exit [72, 30]
      const [ex, ez] = MISSION_WAYPOINTS.obstacleExit;
      if (Math.hypot(rx - ex, rz - ez) < 7.2 || (rx >= 64 && rz >= 27.5)) {
        this.missionState.activeStageIndex = 3;
        this.missionPathSubIdx = 0;
        stageChanged = true;
        soundManager.playPickup();
      }
    } else if (stage === 3) {
      // MISSION POINT -> FINISH once JetBot reaches golden target beacon [36, 62]
      const [mx, mz] = MISSION_WAYPOINTS.missionPoint;
      if (Math.hypot(rx - mx, rz - mz) < 4.8) {
        this.missionState.activeStageIndex = 4;
        this.missionPathSubIdx = 0;
        this.missionScanHoldTimer = this.autopilotMode === 'mission' ? 1.1 : 0;
        this.stats.score += 1000;
        stageChanged = true;
        this.triggerScan(false);
        this.particleSystem.emit(mx, 1.8, mz, 32, new THREE.Color(0xfacc15), 6.0);
      }
    } else if (stage === 4) {
      // FINISH -> Complete upon returning to home dock [0, 0]
      const [fx, fz] = MISSION_WAYPOINTS.finishCenter;
      if (Math.hypot(rx - fx, rz - fz) < 4.5) {
        this.missionState.activeStageIndex = 5;
        this.missionState.completed = true;
        this.stats.score += 1500;
        stageChanged = true;
        soundManager.playSectorUnlock();
        this.particleSystem.emit(0, 1.4, 0, 42, new THREE.Color(0x22c55e), 7.5);
        if (this.autopilotMode === 'mission') {
          this.roverSpeed = 0;
          this.setAutopilotMode('off');
        }
      }
    }

    if (stageChanged) {
      this.missionCourse?.setActiveStage(
        this.missionState.activeStageIndex,
        this.missionState.completed
      );
      this.emitMissionProgress(true);
    } else {
      this.emitMissionProgress(false);
    }
  }

  public getAutoTelemetry() {
    return {
      x: Math.round(this.roverPos.x * 100) / 100,
      z: Math.round(this.roverPos.z * 100) / 100,
      headingDeg:
        Math.round((((this.roverHeading * 180) / Math.PI) % 360 + 360) % 360 * 10) / 10,
      speed: Math.round(this.roverSpeed * 10) / 10,
      shield: Math.round(this.stats.shield),
      energy: Math.round(this.stats.energy),
      nearMonolith: this.nearSector ? this.nearSector.title : null,
    };
  }

  public resetRoverToCenter() {
    this.roverPos.set(0, 0, 0);
    this.roverHeading = 0;
    this.roverSpeed = 0;
    this.roverSteerAngle = 0;
    this.rover.group.position.copy(this.roverPos);
    this.rover.group.rotation.y = this.roverHeading;
    this.clearCodePath();
  }

  public setMiniCamElement(el: HTMLElement | null) {
    this.miniCamTargetEl = el;
  }

  public setMiniCamMode(mode: 'csi' | 'top') {
    this.miniCamMode = mode;
  }

  private renderMiniCamera() {
    if (!this.miniCamTargetEl || !this.miniCamera || this.isExplodedMode) return;
    if (this.gameState !== 'playing' && this.gameState !== 'title') return;

    const frameRect = this.miniCamTargetEl.getBoundingClientRect();
    if (frameRect.width < 20 || frameRect.height < 20) return;

    const canvasRect = this.renderer.domElement.getBoundingClientRect();
    const left = Math.round(frameRect.left - canvasRect.left);
    const bottom = Math.round(canvasRect.bottom - frameRect.bottom);
    const width = Math.round(frameRect.width);
    const height = Math.round(frameRect.height);

    if (width <= 0 || height <= 0) return;

    const targetAspect = width / height;
    const desiredFov = this.miniCamMode === 'top' ? 54 : 72;
    if (
      Math.abs(this.miniCamera.aspect - targetAspect) > 0.01 ||
      this.miniCamera.fov !== desiredFov
    ) {
      this.miniCamera.aspect = targetAspect;
      this.miniCamera.fov = desiredFov;
      this.miniCamera.updateProjectionMatrix();
    }

    if (this.miniCamMode === 'top') {
      this.miniCamera.position.set(this.roverPos.x, this.roverPos.y + 18, this.roverPos.z + 0.01);
      _miniCamTarget.set(this.roverPos.x, this.roverPos.y, this.roverPos.z);
    } else {
      const camElev = 0.87;
      const camFrontDist = 1.48;
      this.miniCamera.position.set(
        this.roverPos.x - Math.sin(this.roverHeading) * camFrontDist,
        this.roverPos.y + camElev,
        this.roverPos.z - Math.cos(this.roverHeading) * camFrontDist
      );
      _miniCamTarget.set(
        this.roverPos.x - Math.sin(this.roverHeading) * 14.0,
        this.roverPos.y + 0.65,
        this.roverPos.z - Math.cos(this.roverHeading) * 14.0
      );
    }
    this.miniCamera.lookAt(_miniCamTarget);

    this.renderer.setScissorTest(true);
    this.renderer.setViewport(left, bottom, width, height);
    this.renderer.setScissor(left, bottom, width, height);
    this.renderer.render(this.scene, this.miniCamera);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, _rendererSize.x, _rendererSize.y);
  }

  private startLoop() {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05); // Frame delta clamp
      const time = this.clock.getElapsedTime();

      this.update(dt, time);

      this.renderer.getSize(_rendererSize);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, _rendererSize.x, _rendererSize.y);
      this.renderer.render(this.scene, this.camera);

      this.renderMiniCamera();

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    tick();
  }

  private update(dt: number, time: number) {
    // Monoliths, Cores, Hazards & Arena Props animation
    this.monoliths.forEach((m) => m.update(time));
    this.dataCoresGroup.update(time);
    this.hazardsGroup.update(time);
    this.particleSystem.update(dt);

    if (this.perimeterPylons) this.perimeterPylons.update(time);
    if (this.runwayBeacons) this.runwayBeacons.update(time);
    if (this.mapBackdrop) this.mapBackdrop.update(time);
    if (this.missionCourse) this.missionCourse.update(time);
    if (this.optimalPathViz) this.optimalPathViz.update(time);
    if (this.codePathViz) this.codePathViz.update(time);
    if (this.ambientDust && this.currentSettings.ambientParticles) {
      this.ambientDust.update(time, dt);
    }

    if (this.aprilTagRerouteTimer > 0) {
      this.aprilTagRerouteTimer = Math.max(0, this.aprilTagRerouteTimer - dt);
    }
    this.updateAprilTagDetection(time);

    if (this.gameState === 'title') {
      if (this.isExplodedMode) {
        if (this.lidar360Ring) this.lidar360Ring.group.visible = false;
        this.rover.update(time, dt, 0);
        this.updateExplodedCamera(dt);
        this.camera.lookAt(_camIdealTarget);
        return;
      }
      // Cinematic idle orbit around the rover at center
      const camDist = 18;
      const camElev = 7;
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        Math.sin(time * 0.3) * camDist,
        4,
        dt
      );
      this.camera.position.z = THREE.MathUtils.damp(
        this.camera.position.z,
        Math.cos(time * 0.3) * camDist,
        4,
        dt
      );
      this.camera.position.y = THREE.MathUtils.damp(
        this.camera.position.y,
        camElev + Math.sin(time * 0.5) * 1.5,
        4,
        dt
      );
      this.camera.lookAt(0, 1.5, 0);
      this.rover.update(time, dt, 0);
      if (this.lidar360Ring) {
        const showRing = Boolean(this.currentSettings.lidarScanRing);
        this.lidar360Ring.group.visible = showRing;
        if (showRing) {
          this.lidar360Ring.update(
            time,
            this.roverPos.x,
            this.roverPos.z,
            this.roverHeading + this.rover.rplidarPuck.rotation.y,
            this.obstacleBoxesCache,
            this.dataCoresGroup.items,
            this.isScanning
          );
        }
      }
      return;
    }

    if (this.gameState !== 'playing') {
      return;
    }

    // Hitstop freeze handling
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    // 1. Process continuous held inputs + autonomous script control
    const manualForward = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp');
    const manualBackward = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown');
    const manualLeft = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft');
    const manualRight = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight');
    const manualBoost = this.heldKeys.has('Space');

    const manualOverride = manualForward || manualBackward || manualLeft || manualRight;
    if (manualOverride && this.autopilotMode !== 'off') {
      this.setAutopilotMode('off');
    }

    let autopilotCmd: { throttle: number; steer: number; boost: boolean } | null = null;
    if (!manualOverride && this.autopilotMode !== 'off' && !this.isExplodedMode) {
      autopilotCmd = this.computeAutopilotDrive(dt);
    } else if (!this.autoControl.active && !this.isExplodedMode) {
      // Manual Driving: detect obstacles ahead and automatically draw the cleanest detour path
      this.pathReplanCooldown -= dt;
      if (this.pathReplanCooldown <= 0) {
        this.pathReplanCooldown = 0.14;
        const ahead = detectObstacleAhead(
          this.roverPos.x,
          this.roverPos.z,
          this.roverHeading,
          this.obstacleBoxesCache,
          17.5,
          2.5
        );
        if (ahead) {
          const fwdX = -Math.sin(this.roverHeading);
          const fwdZ = -Math.cos(this.roverHeading);
          const projDist = Math.min(30, ahead.distance + 13);
          let gx = this.roverPos.x + fwdX * projDist;
          let gz = this.roverPos.z + fwdZ * projDist;
          const gr = Math.hypot(gx, gz);
          if (gr > 88) {
            gx *= 88 / gr;
            gz *= 88 / gr;
          }
          if (isPointBlocked(gx, gz, this.obstacleBoxesCache, 2.2)) {
            const extraDist = projDist + 7;
            gx = this.roverPos.x + fwdX * extraDist;
            gz = this.roverPos.z + fwdZ * extraDist;
            const er = Math.hypot(gx, gz);
            if (er > 88) {
              gx *= 88 / er;
              gz *= 88 / er;
            }
          }
          const plan = planOptimalPath(
            this.roverPos.x,
            this.roverPos.z,
            gx,
            gz,
            this.obstacleBoxesCache,
            2.35
          );
          this.optimalPathViz?.setPath(
            plan.points,
            plan.blockingObstacle ?? ahead.obstacle,
            true
          );
          this.manualPathShown = true;
        } else if (this.manualPathShown) {
          this.optimalPathViz?.setPath([], null, false);
          this.manualPathShown = false;
        }
      }
    }

    const useAuto = (this.autoControl.active || autopilotCmd !== null) && !manualOverride;
    const activeThrottle = autopilotCmd ? autopilotCmd.throttle : this.autoControl.throttle;
    const activeSteer = autopilotCmd ? autopilotCmd.steer : this.autoControl.steer;
    const activeSpinOnly = autopilotCmd ? false : this.autoControl.spinOnly;
    const activeBoost = autopilotCmd ? autopilotCmd.boost : this.autoControl.boost;

    const wantBoost = useAuto ? activeBoost : manualBoost;
    const isDrivingForward = useAuto ? activeThrottle > 0.1 : manualForward;

    // Boost logic & energy consumption
    const boostMult = 1.0 + this.stats.upgrades.boostEfficiency * 0.2;
    if (wantBoost && this.stats.energy > 5 && isDrivingForward) {
      this.isBoosting = true;
      this.stats.energy = Math.max(0, this.stats.energy - dt * 25 * (1 / boostMult));
      soundManager.playBoost();
    } else {
      this.isBoosting = false;
      this.stats.energy = Math.min(100, this.stats.energy + dt * 15 * boostMult);
    }
    this.rover.setBoostActive(this.isBoosting);

    // Acceleration & Speed (scaled by user speedMultiplier setting)
    const speedScale = Math.max(0.3, Math.min(2.0, this.currentSettings.speedMultiplier ?? 1.0));
    const baseAccelRate = (this.isBoosting ? 38 : 22) * boostMult;
    const baseMaxSpd = (this.isBoosting ? 52 : 36) * boostMult;
    const accelRate = baseAccelRate * speedScale;
    const maxSpd = baseMaxSpd * speedScale;
    const maxReverseSpd = 15 * speedScale;
    const drag = 0.94;

    if (useAuto) {
      const targetSpd =
        activeThrottle >= 0
          ? activeThrottle * maxSpd
          : activeThrottle * maxReverseSpd;
      const dampRate = activeSpinOnly ? 18 : 8;
      this.roverSpeed = THREE.MathUtils.damp(this.roverSpeed, targetSpd, dampRate, dt);
      if (Math.abs(this.roverSpeed) < 0.05 && Math.abs(targetSpd) < 0.05) {
        this.roverSpeed = 0;
      }
    } else if (manualForward) {
      this.roverSpeed = Math.min(maxSpd, this.roverSpeed + accelRate * dt);
    } else if (manualBackward) {
      this.roverSpeed = Math.max(-maxReverseSpd, this.roverSpeed - accelRate * dt * 0.8);
    } else {
      this.roverSpeed *= Math.pow(drag, dt * 60);
      if (Math.abs(this.roverSpeed) < 0.1) this.roverSpeed = 0;
    }

    // Steering (positive steer = turn left)
    const steerSign = this.roverSpeed >= -0.2 ? 1 : -1;
    const steerSpeed = steerSign * (2.8 + this.stats.upgrades.quantumDrift * 0.3);
    const targetSteer = useAuto
      ? activeSteer
      : (manualLeft ? 1 : 0) - (manualRight ? 1 : 0);
    this.roverSteerAngle = THREE.MathUtils.damp(this.roverSteerAngle, targetSteer, 12, dt);

    if (useAuto && activeSpinOnly) {
      // Pure differential rotation in place for turnAngle / left / right
      this.roverHeading += this.roverSteerAngle * 2.6 * dt;
    } else if (useAuto && autopilotCmd && Math.abs(this.roverSpeed) > 0.2) {
      // Retain crisp differential steering authority even when adaptive autopilot slows down around tight obstacles
      const speedTurnAuthority = Math.max(0.55, Math.min(1, Math.abs(this.roverSpeed) / 8));
      this.roverHeading += this.roverSteerAngle * steerSpeed * dt * speedTurnAuthority;
    } else if (Math.abs(this.roverSpeed) > 0.5) {
      this.roverHeading += this.roverSteerAngle * steerSpeed * dt * Math.min(1, Math.abs(this.roverSpeed) / 12);
    }

    // Position displacement
    const moveX = Math.sin(this.roverHeading) * this.roverSpeed * dt;
    const moveZ = Math.cos(this.roverHeading) * this.roverSpeed * dt;
    this.roverPos.x -= moveX;
    this.roverPos.z -= moveZ;

    // Arena boundary clamp (Radius 105)
    const curDist = Math.hypot(this.roverPos.x, this.roverPos.z);
    if (curDist > 105) {
      const angle = Math.atan2(this.roverPos.z, this.roverPos.x);
      this.roverPos.x = Math.cos(angle) * 105;
      this.roverPos.z = Math.sin(angle) * 105;
      this.roverSpeed *= -0.4;
      this.triggerImpact(15);
    }

    // Update Rover Object 3D transform (model forward is -Z)
    this.rover.group.position.copy(this.roverPos);
    this.rover.group.rotation.y = this.roverHeading;
    this.rover.setSteerAngle(this.roverSteerAngle);
    const wheelNormSpeed =
      useAuto && this.autoControl.spinOnly
        ? this.autoControl.steer * 0.35
        : this.roverSpeed / baseMaxSpd;
    this.rover.update(time, dt, wheelNormSpeed);

    // Record red trajectory exclusively while user code is running
    if (this.isCodePathRecording && !this.isExplodedMode) {
      this.codePathViz?.appendPoint(this.roverPos.x, this.roverPos.z);
    }

    // Update 360° RPLIDAR Scanning Ring & real-time obstacle contour detector
    if (this.lidar360Ring) {
      const showRing = !this.isExplodedMode && (Boolean(this.currentSettings.lidarScanRing) || this.isScanning);
      this.lidar360Ring.group.visible = showRing;
      if (showRing) {
        this.lidar360Ring.update(
          time,
          this.roverPos.x,
          this.roverPos.z,
          this.roverHeading + this.rover.rplidarPuck.rotation.y,
          this.obstacleBoxesCache,
          this.dataCoresGroup.items,
          this.isScanning
        );
      }
    }

    // Exploded View Disassembly Animation (Smooth spring-damper inside RoverModel)
    if (this.isExplodedMode) {
      this.roverSpeed = THREE.MathUtils.damp(this.roverSpeed, 0, 12, dt);
    }

    // Particle thruster emission (only when driving)
    if (!this.isExplodedMode && Math.abs(this.roverSpeed) > 2) {
      this.particleSystem.emitThruster(
        this.roverPos.x,
        0.4,
        this.roverPos.z,
        this.roverHeading,
        this.isBoosting
      );
    }

    // Sound engine pitch
    soundManager.updateEnginePitch(this.isExplodedMode ? 0 : Math.abs(this.roverSpeed) / maxSpd, this.isBoosting);

    // Dynamic FOV adjustment (FPV uses configurable fpvFov, others use 58°)
    const desiredMainFov =
      !this.isExplodedMode && this.cameraMode === 'fpv'
        ? Math.max(55, Math.min(95, this.currentSettings.fpvFov ?? 72))
        : 58;
    if (Math.abs(this.camera.fov - desiredMainFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredMainFov, 10, dt);
      this.camera.updateProjectionMatrix();
    }

    // 2. Camera: Exploded Inspection Mode OR FPV OR Top-Down OR Underside OR 360 Showcase OR Chase View
    if (this.isExplodedMode) {
      this.updateExplodedCamera(dt);
    } else if (this.cameraMode === 'fpv') {
      // Robot Front CSI Camera position (just ahead of lens glass)
      const camElev = 0.87;
      const camFrontDist = 1.48;
      const pitchOffset = (this.currentSettings.fpvPitch ?? 0) * 14.0;
      _camIdealPos.set(
        this.roverPos.x - Math.sin(this.roverHeading) * camFrontDist,
        this.roverPos.y + camElev,
        this.roverPos.z - Math.cos(this.roverHeading) * camFrontDist
      );

      _camIdealTarget.set(
        this.roverPos.x - Math.sin(this.roverHeading) * 14.0,
        this.roverPos.y + 0.65 + pitchOffset,
        this.roverPos.z - Math.cos(this.roverHeading) * 14.0
      );

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camIdealPos.x, 18, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camIdealPos.y, 18, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camIdealPos.z, 18, dt);
    } else if (this.cameraMode === 'top') {
      // Overhead Bird's-Eye Top-Down View (fixed North-up or heading-aligned)
      const topH = Math.max(12, Math.min(50, this.currentSettings.topDownHeight ?? 24));
      if (this.currentSettings.topDownFollowHeading) {
        _camIdealPos.set(
          this.roverPos.x + Math.sin(this.roverHeading) * 0.6,
          this.roverPos.y + topH,
          this.roverPos.z + Math.cos(this.roverHeading) * 0.6
        );
        _camIdealTarget.set(
          this.roverPos.x - Math.sin(this.roverHeading) * 1.6,
          this.roverPos.y,
          this.roverPos.z - Math.cos(this.roverHeading) * 1.6
        );
      } else {
        _camIdealPos.set(this.roverPos.x, this.roverPos.y + topH, this.roverPos.z + 0.01);
        _camIdealTarget.set(this.roverPos.x, this.roverPos.y, this.roverPos.z);
      }

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camIdealPos.x, 12, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camIdealPos.y, 12, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camIdealPos.z, 12, dt);
    } else if (this.cameraMode === 'underside') {
      // Underside Chassis Inspection View (Low-angle view looking upward at DC gearmotors, casters, and bottom plate)
      const inspectAngle = this.roverHeading + 0.42;
      const inspectDist = 2.6;
      _camIdealPos.set(
        this.roverPos.x + Math.sin(inspectAngle) * inspectDist,
        this.roverPos.y + 0.16, // Low to the ground surface
        this.roverPos.z + Math.cos(inspectAngle) * inspectDist
      );

      _camIdealTarget.set(
        this.roverPos.x,
        this.roverPos.y + 0.44, // Look directly up at the underside gearmotors & casters
        this.roverPos.z
      );

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camIdealPos.x, 9, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camIdealPos.y, 9, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camIdealPos.z, 9, dt);
    } else if (this.cameraMode === 'inspect') {
      // 360-degree Interactive Studio Inspection Showcase (with drag orbit & wheel zoom)
      if (!this.isPointerDragging && this.currentSettings.autoTurntable) {
        this.inspectOrbitAngle += dt * 0.35; // Gentle cinematic continuous turntable orbit
      }
      _camIdealPos.set(
        this.roverPos.x + Math.sin(this.inspectOrbitAngle) * this.inspectDistance,
        this.roverPos.y + this.inspectHeight,
        this.roverPos.z + Math.cos(this.inspectOrbitAngle) * this.inspectDistance
      );

      _camIdealTarget.set(
        this.roverPos.x,
        this.roverPos.y + 0.65, // Aim right at the center of the electronics & LIDAR
        this.roverPos.z
      );

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camIdealPos.x, 10, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camIdealPos.y, 10, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camIdealPos.z, 10, dt);
    } else {
      // 3rd-person Chase View
      const followDist = this.isBoosting ? 12 : 9.5;
      const followHeight = this.isBoosting ? 4.8 : 4.0;
      const lookAheadDist = 6.0;

      _camIdealPos.set(
        this.roverPos.x + Math.sin(this.roverHeading) * followDist,
        this.roverPos.y + followHeight,
        this.roverPos.z + Math.cos(this.roverHeading) * followDist
      );

      _camIdealTarget.set(
        this.roverPos.x - Math.sin(this.roverHeading) * lookAheadDist,
        this.roverPos.y + 1.0,
        this.roverPos.z - Math.cos(this.roverHeading) * lookAheadDist
      );

      // Camera damping
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camIdealPos.x, 7, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camIdealPos.y, 7, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camIdealPos.z, 7, dt);
    }

    // Camera shake decay
    if (this.cameraShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake *= Math.pow(0.1, dt * 8);
      if (this.cameraShake < 0.01) this.cameraShake = 0;
    }

    this.camera.lookAt(_camIdealTarget);

    // 3. Collectibles & Magnetic XP Orbs Collection
    this.dataCoresGroup.items.forEach((c) => {
      if (!c.item.collected) {
        const dist = Math.hypot(this.roverPos.x - c.item.x, this.roverPos.z - c.item.z);
        if (dist < 2.5) {
          c.item.collected = true;
          this.stats.coresCollected++;
          this.stats.score += c.item.points * this.stats.combo;
          this.stats.xp += 35;
          this.stats.comboTimer = 4.0;
          this.stats.combo = Math.min(8, this.stats.combo + 1);

          soundManager.playPickup();
          this.particleSystem.emit(
            c.item.x,
            c.item.y,
            c.item.z,
            24,
            new THREE.Color(0x38bdf8),
            5.0
          );
        }
      }
    });

    if (this.autoSpamXp) {
      this.autoSpamXpTimer += dt;
      if (this.autoSpamXpTimer >= 0.85) {
        this.autoSpamXpTimer = 0;
        this.spawnXpOrbs(14, 'around');
      }
    }

    if (this.xpOrbsSystem) {
      const magnetRadius = 6.5 + this.stats.upgrades.sensorRange * 1.6;
      const xpRes = this.xpOrbsSystem.update(
        time,
        dt,
        this.roverPos.x,
        this.roverPos.z,
        magnetRadius,
        2.25
      );
      this.stats.xpOrbsActive = this.xpOrbsSystem.orbs.length;

      if (xpRes.collectedCount > 0) {
        this.stats.xp += xpRes.collectedXp;
        this.stats.score += xpRes.collectedCount * 25 * this.stats.combo;
        this.stats.comboTimer = 4.0;
        this.stats.combo = Math.min(8, this.stats.combo + 1);

        const nowMs = performance.now();
        if (nowMs - this.lastXpSoundMs > 95) {
          this.lastXpSoundMs = nowMs;
          soundManager.playPickup();
        }
        if (xpRes.lastCollectPos) {
          this.particleSystem.emit(
            xpRes.lastCollectPos[0],
            0.9,
            xpRes.lastCollectPos[1],
            Math.min(24, 6 + xpRes.collectedCount * 4),
            new THREE.Color(0x22c55e),
            4.2
          );
        }
      }

      while (this.stats.xp >= this.stats.xpToNext) {
        this.stats.xp -= this.stats.xpToNext;
        this.stats.level++;
        this.stats.xpToNext = Math.round(this.stats.xpToNext * 1.35);
        this.stats.energy = Math.min(100, this.stats.energy + 18);
        this.stats.shield = Math.min(100, this.stats.shield + 10);
        soundManager.playSectorUnlock();
        this.particleSystem.emit(
          this.roverPos.x,
          1.5,
          this.roverPos.z,
          42,
          new THREE.Color(0xfacc15),
          7.5
        );
      }
    }

    // Combo Timer Decay
    if (this.stats.comboTimer > 0) {
      this.stats.comboTimer -= dt;
      if (this.stats.comboTimer <= 0) {
        this.stats.combo = 1;
      }
    }

    // 4. Solid Cubic Block AABB Wall Collisions (smooth push-out & slide)
    const roverCollisionRadius = 1.45;
    this.hazardsGroup.hazards.forEach((h) => {
      const halfW = (h.item.sizeX ?? h.item.radius * 1.6) * 0.5 + roverCollisionRadius;
      const halfD = (h.item.sizeZ ?? h.item.radius * 1.6) * 0.5 + roverCollisionRadius;
      const dx = this.roverPos.x - h.item.x;
      const dz = this.roverPos.z - h.item.z;

      if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
        const overlapX = halfW - Math.abs(dx);
        const overlapZ = halfD - Math.abs(dz);

        if (overlapX < overlapZ) {
          this.roverPos.x += dx >= 0 ? overlapX : -overlapX;
        } else {
          this.roverPos.z += dz >= 0 ? overlapZ : -overlapZ;
        }

        if (Math.abs(this.roverSpeed) > 18) {
          this.triggerImpact(8);
        } else {
          this.roverSpeed *= 0.25;
        }
        this.rover.group.position.copy(this.roverPos);
      }
    });

    // Soft cylinder collision against the 4 AprilTag stand bases
    if (this.aprilTagSystem) {
      const tagStandRadius = 2.05;
      for (const st of this.aprilTagSystem.stations) {
        if (this.draggedTagId === st.id) continue;
        const dx = this.roverPos.x - st.x;
        const dz = this.roverPos.z - st.z;
        const dist = Math.hypot(dx, dz);
        if (dist < tagStandRadius && dist > 0.001) {
          const push = tagStandRadius - dist;
          this.roverPos.x += (dx / dist) * push;
          this.roverPos.z += (dz / dist) * push;
          this.roverSpeed *= 0.45;
          this.rover.group.position.copy(this.roverPos);
        }
      }
    }

    // 5. Monolith Proximity Check
    const scanRadius = 14 + this.stats.upgrades.sensorRange * 4;
    let closestSector: TechSector | null = null;
    let closestDist = Infinity;

    this.sectors.forEach((sec) => {
      const d = Math.hypot(this.roverPos.x - sec.worldPos[0], this.roverPos.z - sec.worldPos[2]);
      if (d < scanRadius && d < closestDist) {
        closestDist = d;
        closestSector = sec;
      }
    });

    if (this.nearSector !== closestSector) {
      this.nearSector = closestSector;
      this.callbacks.onNearMonolith(closestSector);
    }

    // 6. Update 5-Stage Mission Course Progression & Stats to UI
    this.updateMissionProgress(dt);

    this.stats.speed = Math.round(Math.abs(this.roverSpeed));
    this.stats.position = { x: Math.round(this.roverPos.x), y: 0, z: Math.round(this.roverPos.z) };
    this.stats.heading = Math.round(((this.roverHeading * 180) / Math.PI + 360) % 360);
    this.callbacks.onStatsUpdate({ ...this.stats });

    // Check Game Over
    if (this.stats.shield <= 0) {
      this.stats.shield = 0;
      this.setGameState('gameover');
    }
  }

  private completeAprilTagStationScan(tagId: number) {
    if (!this.aprilTagSystem) return;
    const st = this.aprilTagSystem.stations[tagId];
    if (st) {
      st.visited = true;
      this.stats.score += 200;
      this.stats.xp += 45;
      this.particleSystem.emit(st.x, 2.9, st.z, 22, new THREE.Color(st.accentHex), 5.0);
    }

    const total = this.aprilTagSystem.stations.length;
    let nextId: number | null = null;
    for (let offset = 1; offset <= total; offset++) {
      const cand = this.aprilTagSystem.stations[(tagId + offset) % total];
      if (cand && !cand.visited) {
        nextId = cand.id;
        break;
      }
    }

    if (nextId === null) {
      this.aprilTagLoops++;
      for (const s of this.aprilTagSystem.stations) {
        s.visited = false;
      }
      nextId = (tagId + 1) % total;
      this.autopilotNoticeTimer = 2.6;
      this.setAutopilotNotice(`Hoàn tất 4 trạm AprilTag · Vòng ${this.aprilTagLoops + 1}`);
      soundManager.playSectorUnlock();
    } else {
      this.autopilotNoticeTimer = 2.0;
      this.setAutopilotNotice(`Đã nhận diện Tag #${tagId} → Đi tới Tag #${nextId}`);
    }

    this.aprilTagTargetId = nextId;
    this.lastPlannedGoalKey = '';
    this.cachedPlannedPath = [];
    this.pathReplanCooldown = 0;
    this.emitAprilTagTelemetry(true);
  }

  private updateAprilTagDetection(time: number) {
    if (!this.aprilTagSystem) return;

    const fwdX = -Math.sin(this.roverHeading);
    const fwdZ = -Math.cos(this.roverHeading);
    const camX = this.roverPos.x + fwdX * 1.48;
    const camZ = this.roverPos.z + fwdZ * 1.48;

    let detectedId: number | null = null;
    let detectedDist: number | null = null;
    let bestScore = Infinity;

    if (!this.isExplodedMode) {
      for (const st of this.aprilTagSystem.stations) {
        const dx = st.x - camX;
        const dz = st.z - camZ;
        const dist = Math.hypot(dx, dz);
        if (dist > 36 || dist < 0.2) continue;

        const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
        if (dot < 0.45) continue;

        const blocked = findFirstBlockingObstacle(
          this.roverPos.x,
          this.roverPos.z,
          st.x,
          st.z,
          this.obstacleBoxesCache,
          1.35
        );
        if (blocked) continue;

        const priorityScore = dist - (st.id === this.aprilTagTargetId ? 14 : 0);
        if (priorityScore < bestScore) {
          bestScore = priorityScore;
          detectedId = st.id;
          detectedDist = dist;
        }
      }
    }

    const changed = this.aprilTagDetectedId !== detectedId;
    this.aprilTagDetectedId = detectedId;
    this.aprilTagDetectedDist = detectedDist !== null ? Math.round(detectedDist * 10) / 10 : null;

    if (detectedId !== null && !this.isExplodedMode && this.gameState === 'playing') {
      const det = this.aprilTagSystem.stations[detectedId];
      this.aprilTagSystem.setSightline(
        true,
        camX,
        0.87,
        camZ,
        det.x,
        1.72,
        det.z,
        APRILTAG_STATIONS[detectedId]?.accentColor ?? 0x38bdf8
      );
    } else {
      this.aprilTagSystem.setSightline(false);
    }

    const visualActive =
      this.autopilotMode === 'apriltag' || this.pythonAprilTagOverride.active;
    this.aprilTagSystem.updateVisuals(
      time,
      this.aprilTagTargetId,
      this.aprilTagDetectedId,
      this.draggedTagId,
      visualActive,
      this.roverPos.x,
      this.roverPos.z
    );

    const nowMs = performance.now();
    if (changed || (visualActive && nowMs - this.lastAprilTagEmitMs > 180)) {
      this.emitAprilTagTelemetry(false);
    }
  }

  private emitAprilTagTelemetry(force = false) {
    if (!this.aprilTagSystem) return;
    const nowMs = performance.now();
    if (!force && nowMs - this.lastAprilTagEmitMs < 140) return;
    this.lastAprilTagEmitMs = nowMs;

    const isActive = this.autopilotMode === 'apriltag' || this.pythonAprilTagOverride.active;
    let phase: AprilTagPhase = 'idle';
    if (isActive) {
      if (this.aprilTagRerouteTimer > 0 || this.draggedTagId !== null) {
        phase = 'rerouting';
      } else if (this.pythonAprilTagOverride.active && this.pythonAprilTagOverride.phase) {
        phase = this.pythonAprilTagOverride.phase;
      } else if (this.aprilTagScanHoldTimer > 0) {
        phase = 'scanning';
      } else if (this.aprilTagDetectedId === this.aprilTagTargetId) {
        phase = 'detected';
      } else {
        phase = 'seeking';
      }
    } else if (this.aprilTagDetectedId !== null) {
      phase = 'detected';
    }

    const visitedCount = this.aprilTagSystem.stations.filter((s) => s.visited).length;
    this.callbacks.onAprilTagTelemetryChange?.({
      active: isActive,
      targetTagId: this.aprilTagTargetId,
      detectedTagId: this.aprilTagDetectedId,
      detectedDistance: this.aprilTagDetectedDist,
      phase,
      visitedCount,
      completedLoops: this.aprilTagLoops,
      draggingTagId: this.draggedTagId,
      stations: this.aprilTagSystem.stations.map((s) => ({
        id: s.id,
        label: s.label,
        x: Math.round(s.x * 10) / 10,
        z: Math.round(s.z * 10) / 10,
        visited: s.visited,
        accentHex: s.accentHex,
      })),
    });
  }

  private updateExplodedCamera(dt: number) {
    if (!this.isPointerDragging && this.currentSettings.autoTurntable) {
      this.inspectOrbitAngle += dt * 0.2;
    }

    const activePart = this.activePartId
      ? JETBOT_PARTS.find((p) => p.id === this.activePartId)
      : null;

    if (activePart && this.activePartId) {
      const partWorldPos = this.rover.getPartWorldPosition(this.activePartId);
      const camDist = this.inspectDistance;
      const elevOffset = activePart.cameraFocusOffset[1] + (this.inspectHeight - 1.8);

      _camIdealPos.set(
        partWorldPos.x + Math.sin(this.inspectOrbitAngle) * camDist,
        Math.max(0.28, partWorldPos.y + elevOffset),
        partWorldPos.z + Math.cos(this.inspectOrbitAngle) * camDist
      );
      _camIdealTarget.set(partWorldPos.x, Math.max(0.1, partWorldPos.y - 0.35), partWorldPos.z);
    } else {
      _camIdealPos.set(
        this.roverPos.x + Math.sin(this.inspectOrbitAngle) * (this.inspectDistance + 0.8),
        Math.max(0.35, this.roverPos.y + this.inspectHeight + 0.6),
        this.roverPos.z + Math.cos(this.inspectOrbitAngle) * (this.inspectDistance + 0.8)
      );
      _camIdealTarget.set(this.roverPos.x, this.roverPos.y + 1.0, this.roverPos.z);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camIdealPos.x, 10, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camIdealPos.y, 10, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camIdealPos.z, 10, dt);
  }

  private triggerImpact(rawDamage: number) {
    if (this.hitstopTimer > 0) return; // Prevent repeated hit within frame

    const hardening = 1 - (this.stats.upgrades.shieldHardening - 1) * 0.2;
    const actualDamage = Math.round(rawDamage * hardening);

    this.stats.shield = Math.max(0, this.stats.shield - actualDamage);
    this.stats.combo = 1;
    this.stats.comboTimer = 0;

    this.roverSpeed *= -0.3;
    this.cameraShake = 1.4;
    this.hitstopTimer = 0.06; // 60ms hitstop impact freeze

    soundManager.playImpact();
    this.particleSystem.emit(
      this.roverPos.x,
      1.0,
      this.roverPos.z,
      35,
      new THREE.Color(1, 0.1, 0.2),
      7.0
    );
  }

  private onWindowResize = () => {
    if (!this.renderer || !this.camera) return;
    const parent = this.renderer.domElement.parentElement;
    if (!parent) return;

    this.camera.aspect = parent.clientWidth / parent.clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(parent.clientWidth, parent.clientHeight);
  };

  public destroy() {
    this.settingsUnsub?.();
    window.removeEventListener('resize', this.onWindowResize);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    soundManager.stopAmbientCyberMusic();
    this.groundTextures.forEach((tex) => tex.dispose());
    this.groundTextures.clear();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement && this.renderer.domElement.parentElement) {
        this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
      }
    }
  }
}
