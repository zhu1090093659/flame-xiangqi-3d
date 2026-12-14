import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BattleIntensity, BoardGrid, BoardPos, CameraPreset, Move, Piece, PieceType, Side } from '../game/types';
import { BOARD_COLS, BOARD_ROWS } from '../game/xiangqiRules';
import {
  BOARD_Y,
  boardToWorldXZ,
  CELL_STEP,
  clampDragWorldXZ,
  clampMonsterOpacity,
  computeEffectiveMonsterOpacity,
  DEFAULT_MONSTER_OPACITY,
  findSnapDragMove,
} from './boardInteraction';
import {
  createContactShadowTexture,
  createMonsterProjectionTextures,
  createPieceDiscTexture,
  createRankBadgeTexture,
  createSummonRuneTexture,
  createXiangqiBoardTexture,
  type MonsterProjectionTextures,
} from './xiangqiTextures';

const PIECE_BASE_RADIUS = 0.255;
const PIECE_BASE_HEIGHT = 0.11;
const DRAG_START_THRESHOLD_PX = 6;
const DRAG_ARC_SEGMENTS = 24;

const MONSTER_SCALE_BY_TYPE: Record<PieceType, number> = {
  general: 0.94,
  chariot: 0.82,
  cannon: 0.78,
  horse: 0.78,
  elephant: 0.8,
  advisor: 0.74,
  soldier: 0.64,
};

// Scratch math objects pre-allocated outside the render loop (zero GC churn)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();
const _euler = new THREE.Euler();

interface PieceVisual {
  piece: Piece;
  group: THREE.Group;
  standeePivot: THREE.Group;
  runeRing: THREE.Mesh;
  orbitAccent: THREE.Object3D | null;
  accentEnergyMat: THREE.MeshBasicMaterial | null;
  auraMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  reliefMesh: THREE.Mesh;
  frontMat: THREE.MeshStandardMaterial;
  shadowMesh: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  hitMesh: THREE.Mesh;
  baseMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  row: number;
  col: number;
  squashScale: THREE.Vector3;
  idlePhase: number;
  isSelected: boolean;
  currentOpacity: number;
}

interface DragState {
  pointerId: number;
  pointerType: string;
  downClientX: number;
  downClientY: number;
  originPos: BoardPos;
  pieceVisual: PieceVisual;
  legalMoves: Move[];
  active: boolean;
  targetX: number;
  targetZ: number;
  currentX: number;
  currentZ: number;
  velX: number;
  velZ: number;
  snappedMove: Move | null;
}

interface SnapBackAnim {
  pieceVisual: PieceVisual;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  elapsed: number;
  duration: number;
}

interface ActiveMoveAnim {
  move: Move;
  attacker: PieceVisual;
  defender: PieceVisual | null;
  intensity: BattleIntensity;
  elapsed: number;
  duration: number;
  impactFired: boolean;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  arcHeight: number;
  fromDragDrop: boolean;
  cannonProjectile: THREE.Group | null;
  trailTimer: number;
  onImpact: () => void;
  onComplete: () => void;
}

interface BurstParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

export interface SceneCallbacks {
  onSquareClick: (pos: BoardPos) => void;
  onPieceDragQuery?: (pos: BoardPos) => Move[] | null;
  onPieceDragStart?: (pos: BoardPos, legalMoves: Move[]) => void;
  onPieceDragMove?: (move: Move, dropWorldPos: { x: number; y: number; z: number }) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class XiangqiSceneController {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Game & camera state
  private isTitleMode = true;
  private playerSide: Side = 'red';
  private cameraPreset: CameraPreset = 'player';
  private monsterOpacity = DEFAULT_MONSTER_OPACITY;
  private camTransitionActive = false;
  private camGoalPos = new THREE.Vector3(0, 4.9, 5.2);
  private camGoalTarget = new THREE.Vector3(0, 0.45, 0.1);
  private titleAngle = 0;
  private trauma = 0;
  private hitstopTimer = 0;

  // Keyboard pan state
  private keysHeld = new Set<string>();

  // Board & piece visuals
  private pieceMap = new Map<string, PieceVisual>();
  private discTextures = new Map<string, THREE.CanvasTexture>();
  private badgeTextures = new Map<string, THREE.CanvasTexture>();
  private monsterTextures = new Map<string, MonsterProjectionTextures>();
  private runeTextures: Record<Side, THREE.CanvasTexture>;
  private hitTargets: THREE.Object3D[] = [];
  private legalMarkersGroup = new THREE.Group();
  private selectedRingMesh: THREE.Mesh;
  private lastMoveFromMesh: THREE.Mesh;
  private lastMoveToMesh: THREE.Mesh;
  private currentLegalMoves: Move[] = [];

  // Drag & drop visual guides + state
  private boardDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y);
  private dragOriginRingMesh: THREE.Mesh;
  private dragDropShadowRing: THREE.Mesh;
  private dragTargetRingMesh: THREE.Mesh;
  private dragArcLine: THREE.Line;
  private dragArcPositions: Float32Array;
  private dragState: DragState | null = null;
  private snapBackAnim: SnapBackAnim | null = null;
  private hoveredPieceId: string | null = null;
  private activePointers = new Set<number>();

  // Shockwaves + Divine Strike Light Pillar + pooled shatter sparks + ambient embers
  private shockwaveMesh: THREE.Mesh;
  private shockwaveOuterMesh: THREE.Mesh;
  private shockwaveLife = 0;
  private shockwaveMaxLife = 0.48;
  private strikePillarMesh: THREE.Mesh;
  private strikePillarLife = 0;
  private strikePillarMaxLife = 0.44;
  private burstInstanced: THREE.InstancedMesh;
  private burstPool: BurstParticle[] = [];
  private emberInstanced: THREE.InstancedMesh;
  private emberSeeds: { x: number; y: number; z: number; speed: number; phase: number }[] = [];
  private brazierFlames: THREE.Mesh[] = [];

  // Active combat animation
  private activeAnim: ActiveMoveAnim | null = null;

  // Pointer & raycaster
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  // Shared piece geometries
  private pieceBaseGeo: THREE.LatheGeometry;
  private pieceRimGeo: THREE.TorusGeometry;
  private pieceDiscGeo: THREE.CircleGeometry;
  private runePlaneGeo: THREE.PlaneGeometry;
  private beamColGeo: THREE.CylinderGeometry;
  private unitPlaneGeo: THREE.PlaneGeometry;
  private badgePlaneGeo: THREE.PlaneGeometry;
  private contactShadowGeo: THREE.CircleGeometry;
  private contactShadowTex: THREE.CanvasTexture;
  private hitPadGeo: THREE.CylinderGeometry;

  // Archetype 3D pedestal accent geometries
  private wingPylonGeo: THREE.ConeGeometry;
  private godHaloGeo: THREE.TorusGeometry;
  private bladeFinGeo: THREE.BoxGeometry;
  private targetRingGeo: THREE.TorusGeometry;
  private hexShieldGeo: THREE.CylinderGeometry;
  private crystalShardGeo: THREE.OctahedronGeometry;

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090912);
    this.scene.fog = new THREE.FogExp2(0x090912, 0.034);

    // Studio environment reflection on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    if ('environmentIntensity' in this.scene) {
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.48;
    }
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.15, 85);
    this.camera.position.set(0, 5.1, 5.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 14.5;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.target.set(0, 0.45, 0);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camTransitionActive = false;
    });

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.runeTextures = {
      red: createSummonRuneTexture('red', maxAniso),
      black: createSummonRuneTexture('black', maxAniso),
    };

    // Shared Duel Pedestal & Solid-Vision geometries (created once, reused across all 32 pieces)
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(PIECE_BASE_RADIUS, 0.0),
      new THREE.Vector2(PIECE_BASE_RADIUS, PIECE_BASE_HEIGHT * 0.32),
      new THREE.Vector2(PIECE_BASE_RADIUS * 0.92, PIECE_BASE_HEIGHT * 0.52),
      new THREE.Vector2(PIECE_BASE_RADIUS * 0.95, PIECE_BASE_HEIGHT * 0.76),
      new THREE.Vector2(PIECE_BASE_RADIUS * 0.86, PIECE_BASE_HEIGHT),
      new THREE.Vector2(0.0, PIECE_BASE_HEIGHT),
    ];
    this.pieceBaseGeo = new THREE.LatheGeometry(lathePts, 16);
    this.pieceRimGeo = new THREE.TorusGeometry(PIECE_BASE_RADIUS * 0.94, 0.017, 10, 24);
    this.pieceRimGeo.rotateX(Math.PI / 2);
    this.pieceDiscGeo = new THREE.CircleGeometry(PIECE_BASE_RADIUS * 0.84, 24);
    this.pieceDiscGeo.rotateX(-Math.PI / 2);

    this.runePlaneGeo = new THREE.PlaneGeometry(PIECE_BASE_RADIUS * 2.58, PIECE_BASE_RADIUS * 2.58);
    this.runePlaneGeo.rotateX(-Math.PI / 2);

    this.beamColGeo = new THREE.CylinderGeometry(
      PIECE_BASE_RADIUS * 0.66,
      PIECE_BASE_RADIUS * 0.92,
      0.26,
      16,
      1,
      true,
    );

    // Normalized 1x1 monster projection plane anchored at bottom (y = 0..1)
    this.unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.unitPlaneGeo.translate(0, 0.5, 0);

    this.badgePlaneGeo = new THREE.PlaneGeometry(0.175, 0.175);
    this.contactShadowGeo = new THREE.CircleGeometry(PIECE_BASE_RADIUS * 1.28, 20);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowTex = createContactShadowTexture();
    this.hitPadGeo = new THREE.CylinderGeometry(PIECE_BASE_RADIUS * 1.04, PIECE_BASE_RADIUS * 1.04, 0.54, 12);

    // Piece-specific 3D pedestal architectural accents
    this.wingPylonGeo = new THREE.ConeGeometry(0.048, 0.34, 4);
    this.godHaloGeo = new THREE.TorusGeometry(0.32, 0.014, 8, 28);
    this.bladeFinGeo = new THREE.BoxGeometry(0.045, 0.22, 0.14);
    this.targetRingGeo = new THREE.TorusGeometry(0.24, 0.011, 8, 24);
    this.hexShieldGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.022, 6);
    this.hexShieldGeo.rotateX(Math.PI / 2);
    this.crystalShardGeo = new THREE.OctahedronGeometry(0.045, 0);

    this.setupLighting();
    this.buildWarAltarAndArena();

    // Selection & last-move markers
    const selGeo = new THREE.RingGeometry(PIECE_BASE_RADIUS * 1.08, PIECE_BASE_RADIUS * 1.32, 28);
    selGeo.rotateX(-Math.PI / 2);
    this.selectedRingMesh = new THREE.Mesh(
      selGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      }),
    );
    this.selectedRingMesh.visible = false;
    this.selectedRingMesh.renderOrder = 2;
    this.scene.add(this.selectedRingMesh);

    const lmGeo = new THREE.RingGeometry(PIECE_BASE_RADIUS * 0.98, PIECE_BASE_RADIUS * 1.15, 24);
    lmGeo.rotateX(-Math.PI / 2);
    this.lastMoveFromMesh = new THREE.Mesh(
      lmGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    );
    this.lastMoveFromMesh.visible = false;
    this.lastMoveFromMesh.renderOrder = 1;
    this.scene.add(this.lastMoveFromMesh);

    this.lastMoveToMesh = new THREE.Mesh(
      lmGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    this.lastMoveToMesh.visible = false;
    this.lastMoveToMesh.renderOrder = 1;
    this.scene.add(this.lastMoveToMesh);

    this.scene.add(this.legalMarkersGroup);

    // Drag-and-drop guides: origin anchor ring, live ground projection ring, target snap reticle & arc line
    const dragOriginGeo = new THREE.RingGeometry(PIECE_BASE_RADIUS * 0.88, PIECE_BASE_RADIUS * 1.06, 28);
    dragOriginGeo.rotateX(-Math.PI / 2);
    this.dragOriginRingMesh = new THREE.Mesh(
      dragOriginGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    );
    this.dragOriginRingMesh.visible = false;
    this.dragOriginRingMesh.renderOrder = 5;
    this.scene.add(this.dragOriginRingMesh);

    const dragFootGeo = new THREE.RingGeometry(PIECE_BASE_RADIUS * 0.62, PIECE_BASE_RADIUS * 0.86, 28);
    dragFootGeo.rotateX(-Math.PI / 2);
    this.dragDropShadowRing = new THREE.Mesh(
      dragFootGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    );
    this.dragDropShadowRing.visible = false;
    this.dragDropShadowRing.renderOrder = 6;
    this.scene.add(this.dragDropShadowRing);

    const dragTargetGeo = new THREE.RingGeometry(PIECE_BASE_RADIUS * 1.06, PIECE_BASE_RADIUS * 1.44, 32);
    dragTargetGeo.rotateX(-Math.PI / 2);
    this.dragTargetRingMesh = new THREE.Mesh(
      dragTargetGeo,
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.dragTargetRingMesh.visible = false;
    this.dragTargetRingMesh.renderOrder = 6;
    this.scene.add(this.dragTargetRingMesh);

    this.dragArcPositions = new Float32Array((DRAG_ARC_SEGMENTS + 1) * 3);
    const dragArcGeo = new THREE.BufferGeometry();
    dragArcGeo.setAttribute('position', new THREE.BufferAttribute(this.dragArcPositions, 3));
    const dragArcMat = new THREE.LineBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.dragArcLine = new THREE.Line(dragArcGeo, dragArcMat);
    this.dragArcLine.visible = false;
    this.dragArcLine.frustumCulled = false;
    this.dragArcLine.renderOrder = 6;
    this.scene.add(this.dragArcLine);

    // Dual expanding impact shockwave rings
    const swGeo = new THREE.RingGeometry(0.18, 0.36, 36);
    swGeo.rotateX(-Math.PI / 2);
    this.shockwaveMesh = new THREE.Mesh(
      swGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffb703,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.shockwaveMesh.visible = false;
    this.scene.add(this.shockwaveMesh);

    const swOuterGeo = new THREE.RingGeometry(0.32, 0.42, 36);
    swOuterGeo.rotateX(-Math.PI / 2);
    this.shockwaveOuterMesh = new THREE.Mesh(
      swOuterGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.shockwaveOuterMesh.visible = false;
    this.scene.add(this.shockwaveOuterMesh);

    // Vertical Divine Strike Light Pillar on capture / check / checkmate
    const pillarGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.2, 16, 1, true);
    pillarGeo.translate(0, 2.1, 0);
    this.strikePillarMesh = new THREE.Mesh(
      pillarGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff8a29,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.strikePillarMesh.visible = false;
    this.scene.add(this.strikePillarMesh);

    // Pooled Solid-Vision combat shatter sparks / hologram debris InstancedMesh
    const sparkGeo = new THREE.OctahedronGeometry(0.058, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const POOL_COUNT = 128;
    this.burstInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, POOL_COUNT);
    this.burstInstanced.frustumCulled = false;
    for (let i = 0; i < POOL_COUNT; i++) {
      this.burstPool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        size: 1,
        color: new THREE.Color(0xfbbf24),
      });
      _mat4.makeScale(0, 0, 0);
      this.burstInstanced.setMatrixAt(i, _mat4);
      this.burstInstanced.setColorAt(i, _color.setHex(0xfbbf24));
    }
    this.burstInstanced.instanceMatrix.needsUpdate = true;
    this.scene.add(this.burstInstanced);

    // Floating ambient arena energy embers InstancedMesh
    const emberGeo = new THREE.OctahedronGeometry(0.032, 0);
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xff9f43,
      transparent: true,
      opacity: 0.85,
    });
    const EMBER_COUNT = 40;
    this.emberInstanced = new THREE.InstancedMesh(emberGeo, emberMat, EMBER_COUNT);
    this.emberInstanced.frustumCulled = false;
    for (let i = 0; i < EMBER_COUNT; i++) {
      const angle = (i / EMBER_COUNT) * Math.PI * 2;
      const radius = 3.2 + (i % 5) * 0.95;
      this.emberSeeds.push({
        x: Math.cos(angle) * radius,
        y: 0.3 + (i % 7) * 0.65,
        z: Math.sin(angle) * radius,
        speed: 0.36 + (i % 4) * 0.14,
        phase: i * 1.1,
      });
    }
    this.scene.add(this.emberInstanced);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private setupLighting() {
    const hemi = new THREE.HemisphereLight(0xb8d4f5, 0x3b2218, 1.05);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe6c4, 2.35);
    keyLight.position.set(5.5, 11.2, 6.4);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -5.5;
      keyLight.shadow.camera.right = 5.5;
      keyLight.shadow.camera.top = 5.5;
      keyLight.shadow.camera.bottom = -5.5;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 24;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.15);
    rimLight.position.set(-6.5, 6.8, -7.2);
    this.scene.add(rimLight);

    // Dual arena energy lights: crimson-amber south-right vs electric-cyan north-left
    const redFire = new THREE.PointLight(0xff6b29, 3.5, 12, 1.4);
    redFire.position.set(3.8, 1.9, 1.6);
    this.scene.add(redFire);

    const blueArc = new THREE.PointLight(0x38bdf8, 3.2, 12, 1.4);
    blueArc.position.set(-3.8, 1.9, -1.6);
    this.scene.add(blueArc);
  }

  private buildWarAltarAndArena() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const groundGeo = new THREE.CylinderGeometry(28, 30, 0.4, 36);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x101019,
      roughness: 0.88,
      metalness: 0.14,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -0.22;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const daisMat = new THREE.MeshStandardMaterial({
      color: 0x1b1a28,
      roughness: 0.72,
      metalness: 0.26,
    });
    const daisLower = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.22, 8.7), daisMat);
    daisLower.position.y = 0.08;
    daisLower.receiveShadow = true;
    this.scene.add(daisLower);

    const boardW = (BOARD_COLS - 1) * CELL_STEP + 1.18;
    const boardD = (BOARD_ROWS - 1) * CELL_STEP + 1.24;

    const tableBodyMat = new THREE.MeshStandardMaterial({
      color: 0x181320,
      roughness: 0.48,
      metalness: 0.36,
    });
    const tableBody = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.34, 0.24, boardD + 0.34), tableBodyMat);
    tableBody.position.y = 0.28;
    tableBody.receiveShadow = true;
    tableBody.castShadow = !this.isSoftwareGl;
    this.scene.add(tableBody);

    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xd9a742,
      roughness: 0.24,
      metalness: 0.88,
    });
    const trimLongGeo = new THREE.BoxGeometry(boardW + 0.42, 0.055, 0.065);
    const trimSideGeo = new THREE.BoxGeometry(0.065, 0.055, boardD + 0.42);
    for (const sz of [-1, 1]) {
      const m = new THREE.Mesh(trimLongGeo, bronzeMat);
      m.position.set(0, 0.415, sz * (boardD * 0.5 + 0.16));
      this.scene.add(m);
    }
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(trimSideGeo, bronzeMat);
      m.position.set(sx * (boardW * 0.5 + 0.16), 0.415, 0);
      this.scene.add(m);
    }

    const { map: boardMap, bumpMap: boardBump } = createXiangqiBoardTexture(maxAniso);
    const boardTopMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: boardMap,
      bumpMap: boardBump,
      bumpScale: 0.008,
      roughness: 0.38,
      metalness: 0.14,
    });
    const boardTop = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardD), boardTopMat);
    boardTop.rotation.x = -Math.PI / 2;
    boardTop.position.y = BOARD_Y;
    boardTop.receiveShadow = true;
    this.scene.add(boardTop);

    const padGeo = new THREE.PlaneGeometry(CELL_STEP * 0.92, CELL_STEP * 0.92);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({ visible: false });
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const pad = new THREE.Mesh(padGeo, padMat);
        const pos = this.boardToWorld(r, c, BOARD_Y + 0.01);
        pad.position.copy(pos);
        pad.userData = { row: r, col: c };
        this.scene.add(pad);
        this.hitTargets.push(pad);
      }
    }

    // 4 Corner Duel Energy Braziers (Crimson-Fire on Red south side, Electric-Cyan on Black north side!)
    const brazierCoords: [number, number, boolean][] = [
      [-3.75, -4.15, false],
      [3.75, -4.15, false],
      [-3.75, 4.15, true],
      [3.75, 4.15, true],
    ];
    const stoneDarkMat = new THREE.MeshStandardMaterial({ color: 0x20202e, roughness: 0.8, metalness: 0.22 });
    const cauldronMat = new THREE.MeshStandardMaterial({ color: 0x2a2638, roughness: 0.36, metalness: 0.82 });

    for (const [bx, bz, isRedSide] of brazierCoords) {
      const g = new THREE.Group();
      g.position.set(bx, 0, bz);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.28, 8), stoneDarkMat);
      base.position.y = 0.14;
      g.add(base);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.75, 8), cauldronMat);
      stem.position.y = 0.65;
      g.add(stem);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.34, 12), cauldronMat);
      bowl.position.y = 1.16;
      g.add(bowl);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.038, 8, 16), bronzeMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 1.32;
      g.add(rim);

      const coalMat = new THREE.MeshBasicMaterial({ color: isRedSide ? 0xff6b1a : 0x0ea5e9 });
      const flameMat = new THREE.MeshBasicMaterial({ color: isRedSide ? 0xfde047 : 0x7dd3fc });

      const coal = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), coalMat);
      coal.scale.set(1, 0.45, 1);
      coal.position.y = 1.28;
      g.add(coal);

      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), flameMat);
      flame.scale.set(0.8, 1.8, 0.8);
      flame.position.y = 1.54;
      g.add(flame);
      this.brazierFlames.push(flame);

      this.scene.add(g);
    }

    // Perimeter Duel Obelisk Pillars & Faction Energy Banners
    const pillarWoodMat = new THREE.MeshStandardMaterial({ color: 0x20192d, roughness: 0.5, metalness: 0.38 });
    const bannerRedMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0x3b0a0a,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const bannerBlackMat = new THREE.MeshStandardMaterial({
      color: 0x0f2942,
      emissive: 0x08223b,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });

    const pillarCoords: [number, number, boolean][] = [
      [-6.8, -6.5, false],
      [6.8, -6.5, false],
      [-7.8, 0, true],
      [7.8, 0, false],
      [-6.8, 6.5, true],
      [6.8, 6.5, true],
    ];
    for (const [px, pz, isRedBanner] of pillarCoords) {
      const pg = new THREE.Group();
      pg.position.set(px, 0, pz);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.42, 0.88), stoneDarkMat);
      plinth.position.y = 0.21;
      pg.add(plinth);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 6.8, 8), pillarWoodMat);
      shaft.position.y = 3.8;
      pg.add(shaft);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.05, 8, 16), bronzeMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 5.4;
      pg.add(collar);

      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(0.75, 2.3),
        isRedBanner ? bannerRedMat : bannerBlackMat,
      );
      banner.position.set(px > 0 ? -0.58 : 0.58, 3.6, 0);
      banner.rotation.y = px > 0 ? -Math.PI * 0.25 : Math.PI * 0.25;
      pg.add(banner);

      this.scene.add(pg);
    }

    // Distant obsidian monolith mountain silhouette ring around horizon
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x121322,
      roughness: 0.9,
      metalness: 0.08,
    });
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + 0.15;
      const dist = 17.5 + (i % 3) * 2.5;
      const height = 4.2 + (i % 4) * 2.1;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4 + (i % 3), height, 5), mountainMat);
      cone.position.set(Math.cos(angle) * dist, height * 0.45 - 0.3, Math.sin(angle) * dist);
      cone.rotation.y = i * 0.7;
      this.scene.add(cone);
    }
  }

  public boardToWorld(row: number, col: number, y = BOARD_Y): THREE.Vector3 {
    const { x, z } = boardToWorldXZ(row, col);
    return new THREE.Vector3(x, y, z);
  }

  public setMonsterOpacity(opacity: number) {
    this.monsterOpacity = clampMonsterOpacity(opacity);
  }

  private getDiscTexture(type: PieceType, side: Side): THREE.CanvasTexture {
    const key = `${side}_${type}`;
    let tex = this.discTextures.get(key);
    if (!tex) {
      tex = createPieceDiscTexture(type, side, this.renderer.capabilities.getMaxAnisotropy());
      this.discTextures.set(key, tex);
    }
    return tex;
  }

  private getBadgeTexture(type: PieceType, side: Side): THREE.CanvasTexture {
    const key = `${side}_${type}`;
    let tex = this.badgeTextures.get(key);
    if (!tex) {
      tex = createRankBadgeTexture(type, side, this.renderer.capabilities.getMaxAnisotropy());
      this.badgeTextures.set(key, tex);
    }
    return tex;
  }

  private getMonsterTextures(type: PieceType, side: Side): MonsterProjectionTextures {
    const key = `${side}_${type}`;
    let pack = this.monsterTextures.get(key);
    if (!pack) {
      pack = createMonsterProjectionTextures(type, side, this.renderer.capabilities.getMaxAnisotropy());
      this.monsterTextures.set(key, pack);
    }
    return pack;
  }

  private buildArchetypePedestalAccents(
    type: PieceType,
    rimMat: THREE.MeshStandardMaterial,
    energyColor: number,
  ): { group: THREE.Object3D | null; energyMat: THREE.MeshBasicMaterial | null } {
    const energyMat = new THREE.MeshBasicMaterial({
      color: energyColor,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    switch (type) {
      case 'general': {
        const g = new THREE.Group();
        // Twin angled divine energy wing pylons + rotating god-halo behind the boss dragon!
        for (const sx of [-1, 1]) {
          const pylon = new THREE.Mesh(this.wingPylonGeo, rimMat);
          pylon.position.set(sx * 0.24, 0.16, -0.06);
          pylon.rotation.z = -sx * 0.42;
          g.add(pylon);
        }
        const halo = new THREE.Mesh(this.godHaloGeo, energyMat);
        halo.position.set(0, 0.52, -0.06);
        halo.renderOrder = 3;
        g.add(halo);
        return { group: g, energyMat };
      }

      case 'chariot': {
        energyMat.dispose();
        const g = new THREE.Group();
        // Twin armored turbine side-blade fins
        for (const sx of [-1, 1]) {
          const fin = new THREE.Mesh(this.bladeFinGeo, rimMat);
          fin.position.set(sx * 0.24, 0.11, -0.02);
          fin.rotation.z = -sx * 0.32;
          fin.rotation.y = sx * 0.25;
          g.add(fin);
        }
        return { group: g, energyMat: null };
      }

      case 'cannon': {
        const g = new THREE.Group();
        // Floating arcane targeting reticle ring orbiting cleanly around the artillery beast
        const ring = new THREE.Mesh(this.targetRingGeo, energyMat);
        ring.position.set(0, 0.36, -0.04);
        ring.rotation.x = 0.22;
        ring.renderOrder = 3;
        g.add(ring);
        return { group: g, energyMat };
      }

      case 'horse': {
        energyMat.dispose();
        const g = new THREE.Group();
        // Swept twin speed chevron fins
        for (const sx of [-1, 1]) {
          const fin = new THREE.Mesh(this.wingPylonGeo, rimMat);
          fin.scale.set(0.75, 0.78, 0.75);
          fin.position.set(sx * 0.23, 0.13, -0.05);
          fin.rotation.z = -sx * 0.62;
          g.add(fin);
        }
        return { group: g, energyMat: null };
      }

      case 'elephant': {
        const g = new THREE.Group();
        // Twin floating hexagonal energy fortress shields flanking left & right
        for (const sx of [-1, 1]) {
          const shield = new THREE.Mesh(this.hexShieldGeo, energyMat);
          shield.position.set(sx * 0.27, 0.22, -0.01);
          shield.rotation.y = sx * 0.48;
          shield.renderOrder = 3;
          g.add(shield);
        }
        return { group: g, energyMat };
      }

      case 'advisor': {
        const g = new THREE.Group();
        // Twin floating octahedral runic crystal shards flanking the spellcaster
        for (const sx of [-1, 1]) {
          const shard = new THREE.Mesh(this.crystalShardGeo, energyMat);
          shard.scale.set(0.75, 2.2, 0.75);
          shard.position.set(sx * 0.25, 0.32, 0.0);
          shard.renderOrder = 3;
          g.add(shard);
        }
        return { group: g, energyMat };
      }

      case 'soldier': {
        energyMat.dispose();
        const g = new THREE.Group();
        const crest = new THREE.Mesh(this.crystalShardGeo, rimMat);
        crest.scale.set(0.7, 1.35, 0.7);
        crest.position.set(0, 0.05, 0.23);
        crest.rotation.x = 0.45;
        g.add(crest);
        return { group: g, energyMat: null };
      }
    }
  }

  private createPieceVisual(piece: Piece, row: number, col: number): PieceVisual {
    const isRed = piece.side === 'red';
    const energyHex = isRed ? 0xff7b29 : 0x38bdf8;
    const group = new THREE.Group();
    group.position.copy(this.boardToWorld(row, col, BOARD_Y));

    // 1. Sleek Obsidian-Crimson / Midnight-Silver Mechanical Duel Pedestal Base
    const baseMat = new THREE.MeshStandardMaterial({
      color: isRed ? 0x561316 : 0x111a28,
      roughness: 0.36,
      metalness: 0.34,
    });
    const baseMesh = new THREE.Mesh(this.pieceBaseGeo, baseMat);
    baseMesh.castShadow = !this.isSoftwareGl;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // 2. Luminous Metallic Faction Collar Rim
    const rimMat = new THREE.MeshStandardMaterial({
      color: isRed ? 0xf59e0b : 0x67e8f9,
      emissive: isRed ? 0x451a03 : 0x082f49,
      emissiveIntensity: 0.75,
      roughness: 0.22,
      metalness: 0.9,
    });
    const rimMesh = new THREE.Mesh(this.pieceRimGeo, rimMat);
    rimMesh.position.y = PIECE_BASE_HEIGHT * 0.72;
    group.add(rimMesh);

    // 3. Rotating Arcane Yu-Gi-Oh Summoning Magic Circle around base
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.runeTextures[piece.side],
      transparent: true,
      opacity: piece.type === 'general' ? 0.82 : 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const runeRing = new THREE.Mesh(this.runePlaneGeo, runeMat);
    runeRing.position.y = 0.012;
    group.add(runeRing);

    // 4. Flat Carved Chinese Calligraphy Top Medallion (instant readability in top-down view!)
    const discTex = this.getDiscTexture(piece.type, piece.side);
    const discMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: discTex,
      roughness: 0.3,
      metalness: 0.14,
    });
    const discMesh = new THREE.Mesh(this.pieceDiscGeo, discMat);
    discMesh.position.y = PIECE_BASE_HEIGHT + 0.004;
    discMesh.rotation.z = isRed ? 0 : Math.PI;
    group.add(discMesh);

    // 5. Soft Additive Summoning Light Column rising around the monster's base
    const beamMat = new THREE.MeshBasicMaterial({
      color: energyHex,
      transparent: true,
      opacity: piece.type === 'general' ? 0.2 : 0.12,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamMesh = new THREE.Mesh(this.beamColGeo, beamMat);
    beamMesh.position.y = PIECE_BASE_HEIGHT + 0.12;
    beamMesh.renderOrder = 3;
    group.add(beamMesh);

    // 6. Rising 3D Solid-Vision Yu-Gi-Oh Duel Monster Projection (ZERO rectangular card box!)
    const standeePivot = new THREE.Group();
    standeePivot.position.set(0, PIECE_BASE_HEIGHT + 0.006, 0);

    const monsterScale = MONSTER_SCALE_BY_TYPE[piece.type];
    const { colorTex, auraTex } = this.getMonsterTextures(piece.type, piece.side);
    const initialOpacity = this.monsterOpacity;
    const isInitialOpaque = initialOpacity >= 0.98;

    // Layer A: Luminous Solid-Vision Hologram Silhouette Aura behind the monster
    const auraMat = new THREE.MeshBasicMaterial({
      map: auraTex,
      transparent: true,
      opacity: (piece.type === 'general' ? 0.62 : 0.44) * (0.35 + 0.65 * initialOpacity),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const auraPlane = new THREE.Mesh(this.unitPlaneGeo, auraMat);
    auraPlane.scale.set(monsterScale * 1.08, monsterScale * 1.08, 1);
    auraPlane.position.set(0, -0.02, -0.028);
    auraPlane.renderOrder = 3;
    standeePivot.add(auraPlane);

    // Layer B: Dark metallic 3D relief extrusion backing (active only in full opaque mode)
    const reliefMat = new THREE.MeshStandardMaterial({
      map: colorTex,
      color: isRed ? 0x26090a : 0x091324,
      alphaTest: 0.45,
      transparent: false,
      roughness: 0.35,
      metalness: 0.75,
      side: THREE.DoubleSide,
    });
    const reliefMesh = new THREE.Mesh(this.unitPlaneGeo, reliefMat);
    reliefMesh.scale.set(monsterScale * 1.005, monsterScale * 1.005, 1);
    reliefMesh.position.set(0, 0, -0.012);
    reliefMesh.visible = isInitialOpaque;
    standeePivot.add(reliefMesh);

    // Layer C: High-definition full-color translucent Solid-Vision Monster Figure (front + back)
    const frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: colorTex,
      emissive: isRed ? 0x220906 : 0x071626,
      emissiveMap: colorTex,
      emissiveIntensity: isInitialOpaque ? 0.38 : 0.48,
      alphaTest: 0.05,
      transparent: true,
      opacity: initialOpacity,
      depthWrite: isInitialOpaque,
      roughness: 0.28,
      metalness: 0.12,
      side: THREE.FrontSide,
    });
    const frontMesh = new THREE.Mesh(this.unitPlaneGeo, frontMat);
    frontMesh.scale.set(monsterScale, monsterScale, 1);
    frontMesh.position.set(0, 0, 0.008);
    frontMesh.renderOrder = 4;
    standeePivot.add(frontMesh);

    const backMesh = new THREE.Mesh(this.unitPlaneGeo, frontMat);
    backMesh.scale.set(monsterScale, monsterScale, 1);
    backMesh.position.set(0, 0, -0.024);
    backMesh.rotation.y = Math.PI;
    backMesh.renderOrder = 4;
    standeePivot.add(backMesh);

    // Piece-specific sculpted 3D pedestal architectural accent (wing pylons, shields, crystal shards, halos!)
    const { group: orbitAccent, energyMat: accentEnergyMat } = this.buildArchetypePedestalAccents(
      piece.type,
      rimMat,
      energyHex,
    );
    if (orbitAccent) {
      standeePivot.add(orbitAccent);
    }

    // Crisp compact floating Chinese chess rank medallion near front pedestal collar
    const badgeTex = this.getBadgeTexture(piece.type, piece.side);
    const badgeMat = new THREE.MeshBasicMaterial({
      map: badgeTex,
      transparent: true,
      alphaTest: 0.15,
      depthWrite: true,
    });
    const badgeMesh = new THREE.Mesh(this.badgePlaneGeo, badgeMat);
    badgeMesh.position.set(0, 0.06, 0.205);
    badgeMesh.renderOrder = 5;
    standeePivot.add(badgeMesh);

    standeePivot.rotation.x = -0.1;
    group.add(standeePivot);

    // 7. Grounded Contact Shadow Disc
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(this.contactShadowGeo, shadowMat);
    shadowMesh.position.y = 0.006;
    group.add(shadowMesh);

    // Dedicated invisible hit proxy for fast raycasting
    const hitMesh = new THREE.Mesh(
      this.hitPadGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.position.y = 0.27;
    hitMesh.userData = { pieceId: piece.id, row, col };
    group.add(hitMesh);

    this.scene.add(group);
    this.hitTargets.push(hitMesh);

    return {
      piece,
      group,
      standeePivot,
      runeRing,
      orbitAccent,
      accentEnergyMat,
      auraMat,
      beamMat,
      reliefMesh,
      frontMat,
      shadowMesh,
      shadowMat,
      hitMesh,
      baseMat,
      rimMat,
      row,
      col,
      squashScale: new THREE.Vector3(1, 1, 1),
      idlePhase: row * 0.7 + col * 1.1,
      isSelected: false,
      currentOpacity: initialOpacity,
    };
  }

  public syncBoard(board: BoardGrid) {
    this.cancelDrag(true);
    this.snapBackAnim = null;
    this.cancelActiveAnim();

    const presentIds = new Set<string>();
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const piece = board[r][c];
        if (!piece) continue;
        presentIds.add(piece.id);
        let vis = this.pieceMap.get(piece.id);
        if (!vis) {
          vis = this.createPieceVisual(piece, r, c);
          this.pieceMap.set(piece.id, vis);
        }
        vis.row = r;
        vis.col = c;
        vis.hitMesh.userData.row = r;
        vis.hitMesh.userData.col = c;
        vis.group.visible = true;
        vis.group.position.copy(this.boardToWorld(r, c, BOARD_Y));
        vis.group.rotation.set(0, 0, 0);
        vis.squashScale.set(1, 1, 1);
        vis.group.scale.set(1, 1, 1);
        vis.shadowMesh.position.y = 0.006;
        vis.shadowMesh.scale.setScalar(1);
        vis.shadowMat.opacity = 0.62;
        vis.baseMat.emissive.setHex(0x000000);
        vis.frontMat.emissiveIntensity = this.monsterOpacity >= 0.98 ? 0.38 : 0.48;
        vis.isSelected = false;
      }
    }

    for (const [id, vis] of this.pieceMap.entries()) {
      if (!presentIds.has(id)) {
        this.scene.remove(vis.group);
        const idx = this.hitTargets.indexOf(vis.hitMesh);
        if (idx >= 0) this.hitTargets.splice(idx, 1);
        this.pieceMap.delete(id);
      }
    }
  }

  public setSelection(selected: BoardPos | null, legalMoves: Move[]) {
    this.currentLegalMoves = legalMoves;
    while (this.legalMarkersGroup.children.length > 0) {
      const child = this.legalMarkersGroup.children[0] as THREE.Mesh;
      this.legalMarkersGroup.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }

    for (const vis of this.pieceMap.values()) {
      vis.isSelected = Boolean(selected && vis.row === selected.row && vis.col === selected.col);
    }

    if (selected) {
      this.selectedRingMesh.position.copy(this.boardToWorld(selected.row, selected.col, BOARD_Y + 0.018));
      this.selectedRingMesh.visible = true;
    } else {
      this.selectedRingMesh.visible = false;
    }

    for (const m of legalMoves) {
      const isCapture = m.captured !== null;
      const geo = isCapture
        ? new THREE.RingGeometry(PIECE_BASE_RADIUS * 1.05, PIECE_BASE_RADIUS * 1.35, 24)
        : new THREE.RingGeometry(0.06, 0.15, 20);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: isCapture ? 0xf43f5e : 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isCapture ? 0.94 : 0.86,
        depthWrite: false,
      });
      const marker = new THREE.Mesh(geo, mat);
      marker.position.copy(this.boardToWorld(m.to.row, m.to.col, BOARD_Y + 0.022));
      marker.renderOrder = 2;
      this.legalMarkersGroup.add(marker);
    }
  }

  public setLastMove(from: BoardPos | null, to: BoardPos | null) {
    if (from && to) {
      this.lastMoveFromMesh.position.copy(this.boardToWorld(from.row, from.col, BOARD_Y + 0.014));
      this.lastMoveToMesh.position.copy(this.boardToWorld(to.row, to.col, BOARD_Y + 0.014));
      this.lastMoveFromMesh.visible = true;
      this.lastMoveToMesh.visible = true;
    } else {
      this.lastMoveFromMesh.visible = false;
      this.lastMoveToMesh.visible = false;
    }
  }

  private createCannonProjectile(side: Side): THREE.Group {
    const isRed = side === 'red';
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 14, 12),
      new THREE.MeshBasicMaterial({
        color: isRed ? 0xff6b00 : 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.27, 0.024, 8, 24),
      new THREE.MeshBasicMaterial({
        color: isRed ? 0xfde047 : 0xa855f7,
        blending: THREE.AdditiveBlending,
      }),
    );
    g.add(core, shell, ring);
    return g;
  }

  private disposeCannonProjectile(proj: THREE.Group) {
    this.scene.remove(proj);
    proj.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }

  public playMoveAnimation(
    move: Move,
    intensity: BattleIntensity,
    onImpact: () => void,
    onComplete: () => void,
    dragDropStartPos?: { x: number; y: number; z: number },
  ) {
    this.cancelDrag(true);
    this.snapBackAnim = null;
    this.cancelActiveAnim();

    const attacker = this.pieceMap.get(move.piece.id);
    if (!attacker) {
      onImpact();
      onComplete();
      return;
    }

    attacker.group.rotation.set(0, 0, 0);
    const defender = move.captured ? (this.pieceMap.get(move.captured.id) ?? null) : null;
    const originWorldPos = this.boardToWorld(move.from.row, move.from.col, BOARD_Y);
    const endPos = this.boardToWorld(move.to.row, move.to.col, BOARD_Y);
    const fromDragDrop = Boolean(dragDropStartPos);

    let startPos = originWorldPos.clone();
    if (dragDropStartPos) {
      startPos.set(dragDropStartPos.x, Math.max(BOARD_Y, dragDropStartPos.y), dragDropStartPos.z);
    }

    let cannonProjectile: THREE.Group | null = null;
    if (intensity === 'cannonBlast' && defender) {
      if (fromDragDrop) {
        // Keep a crisp firing distance along the shot vector so cannonball arc always reads cleanly
        const toOrigin = _v1.subVectors(originWorldPos, endPos);
        const totalDist = toOrigin.length();
        const currentDist = Math.hypot(startPos.x - endPos.x, startPos.z - endPos.z);
        if (currentDist < 0.85 && totalDist > 0.01) {
          toOrigin.normalize();
          const recoilDist = Math.min(totalDist, 0.9);
          startPos.set(
            endPos.x + toOrigin.x * recoilDist,
            BOARD_Y + 0.14,
            endPos.z + toOrigin.z * recoilDist,
          );
        } else {
          startPos.y = BOARD_Y;
        }
      }
      cannonProjectile = this.createCannonProjectile(move.piece.side);
      cannonProjectile.position.copy(startPos).add(new THREE.Vector3(0, 0.56, 0));
      this.scene.add(cannonProjectile);
    }

    const isCombat = Boolean(defender);
    const duration = isCombat ? (fromDragDrop ? 0.56 : 0.72) : fromDragDrop ? 0.16 : 0.34;
    const arcHeight = isCombat ? (fromDragDrop ? 0.28 : 0.68) : fromDragDrop ? 0.06 : 0.46;

    this.activeAnim = {
      move,
      attacker,
      defender,
      intensity,
      elapsed: 0,
      duration,
      impactFired: false,
      startPos,
      endPos,
      arcHeight,
      fromDragDrop,
      cannonProjectile,
      trailTimer: 0,
      onImpact,
      onComplete,
    };
  }

  private cancelActiveAnim() {
    if (!this.activeAnim) return;
    if (this.activeAnim.cannonProjectile) {
      this.disposeCannonProjectile(this.activeAnim.cannonProjectile);
    }
    this.activeAnim = null;
  }

  private spawnBurst(origin: THREE.Vector3, count: number, colorHex: number, speedScale = 1) {
    let spawned = 0;
    for (let i = 0; i < this.burstPool.length && spawned < count; i++) {
      const p = this.burstPool[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        const angle = Math.random() * Math.PI * 2;
        const speed = (1.6 + Math.random() * 3.8) * speedScale;
        p.vel.set(
          Math.cos(angle) * speed,
          (2.0 + Math.random() * 3.6) * speedScale,
          Math.sin(angle) * speed,
        );
        p.life = 0;
        p.maxLife = 0.36 + Math.random() * 0.42;
        p.size = 0.75 + Math.random() * 1.25;
        p.color.setHex(spawned % 4 === 0 ? 0xffffff : colorHex);
        spawned++;
      }
    }
  }

  private triggerShockwave(origin: THREE.Vector3, colorHex: number, withPillar = false) {
    this.shockwaveMesh.position.set(origin.x, BOARD_Y + 0.045, origin.z);
    (this.shockwaveMesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = 0.96;
    this.shockwaveMesh.scale.setScalar(0.5);
    this.shockwaveMesh.visible = true;

    this.shockwaveOuterMesh.position.set(origin.x, BOARD_Y + 0.04, origin.z);
    (this.shockwaveOuterMesh.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
    (this.shockwaveOuterMesh.material as THREE.MeshBasicMaterial).opacity = 0.72;
    this.shockwaveOuterMesh.scale.setScalar(0.4);
    this.shockwaveOuterMesh.visible = true;

    this.shockwaveLife = 0.001;

    if (withPillar) {
      this.strikePillarMesh.position.set(origin.x, BOARD_Y + 0.02, origin.z);
      (this.strikePillarMesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      (this.strikePillarMesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
      this.strikePillarMesh.scale.set(1.3, 1, 1.3);
      this.strikePillarMesh.visible = true;
      this.strikePillarLife = 0.001;
    }
  }

  public setTitleMode(titleMode: boolean) {
    this.isTitleMode = titleMode;
    if (titleMode) {
      this.cancelDrag(true);
    }
    this.controls.enabled = !titleMode;
    if (!titleMode) {
      this.applyCameraPreset(this.cameraPreset, true);
    }
  }

  public setPlayerSide(side: Side) {
    this.playerSide = side;
    if (!this.isTitleMode && this.cameraPreset === 'player') {
      this.applyCameraPreset('player', true);
    }
  }

  public applyCameraPreset(preset: CameraPreset, smooth = true) {
    this.cameraPreset = preset;
    const zSign = this.playerSide === 'red' ? 1 : -1;

    switch (preset) {
      case 'player':
        this.camGoalPos.set(0, 5.45, 6.25 * zSign);
        this.camGoalTarget.set(0, 0.35, 0.35 * zSign);
        break;
      case 'top':
        this.camGoalPos.set(0, 8.6, 0.65 * zSign);
        this.camGoalTarget.set(0, 0.42, 0);
        break;
      case 'side':
        this.camGoalPos.set(6.4, 3.85, 0.25 * zSign);
        this.camGoalTarget.set(0, 0.48, 0);
        break;
      case 'arena':
        this.camGoalPos.set(4.5, 4.3, 5.4 * zSign);
        this.camGoalTarget.set(0, 0.52, 0);
        break;
    }

    if (smooth && !this.isTitleMode) {
      this.camTransitionActive = true;
    } else {
      this.camTransitionActive = false;
      this.camera.position.copy(this.camGoalPos);
      this.controls.target.copy(this.camGoalTarget);
      this.controls.update();
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    const dom = this.renderer.domElement;
    // Capture phase ensures piece dragging locks OrbitControls before OrbitControls processes pointerdown
    dom.addEventListener('pointerdown', this.onPointerDown, { capture: true });
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('lostpointercapture', this.onLostPointerCapture);
  }

  private setPointerNdc(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private raycastHitTarget(
    clientX: number,
    clientY: number,
    preferLegalPlaneSquare = false,
  ): {
    row: number;
    col: number;
    pieceId?: string;
  } | null {
    this.setPointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // When a piece is already selected and user clicks a legal destination marker on the board,
    // prevent tall front-row hit cylinders from hijacking the click on the square right behind them.
    if (preferLegalPlaneSquare && this.currentLegalMoves.length > 0) {
      if (this.raycaster.ray.intersectPlane(this.boardDragPlane, _v1)) {
        const col = Math.round(_v1.x / CELL_STEP + 4);
        const row = Math.round(_v1.z / CELL_STEP + 4.5);
        if (row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS) {
          const center = boardToWorldXZ(row, col);
          if (Math.hypot(_v1.x - center.x, _v1.z - center.z) <= CELL_STEP * 0.46) {
            const legalMatch = this.currentLegalMoves.find(
              (m) => m.to.row === row && m.to.col === col,
            );
            if (legalMatch) {
              return { row, col, pieceId: legalMatch.captured?.id };
            }
          }
        }
      }
    }

    const hits = this.raycaster.intersectObjects(this.hitTargets, false);
    if (hits.length === 0) return null;

    // Respect exact near-to-far raycast distance order
    const first = hits[0].object.userData as { row?: number; col?: number; pieceId?: string };
    if (typeof first.row === 'number' && typeof first.col === 'number') {
      return { row: first.row, col: first.col, pieceId: first.pieceId };
    }
    return null;
  }

  private projectPointerToBoardPlane(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    this.setPointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.raycaster.ray.intersectPlane(this.boardDragPlane, out) !== null;
  }

  private hideDragGuides() {
    this.dragOriginRingMesh.visible = false;
    this.dragDropShadowRing.visible = false;
    this.dragTargetRingMesh.visible = false;
    this.dragArcLine.visible = false;
  }

  private updateDragArc(origin: BoardPos, toX: number, toZ: number, snappedMove: Move | null) {
    const start = boardToWorldXZ(origin.row, origin.col);
    const endX = snappedMove ? boardToWorldXZ(snappedMove.to.row, snappedMove.to.col).x : toX;
    const endZ = snappedMove ? boardToWorldXZ(snappedMove.to.row, snappedMove.to.col).z : toZ;
    const dist = Math.hypot(endX - start.x, endZ - start.z);
    if (dist < 0.08) {
      this.dragArcLine.visible = false;
      return;
    }

    const peakY = BOARD_Y + 0.14 + Math.min(0.85, dist * 0.24);
    for (let i = 0; i <= DRAG_ARC_SEGMENTS; i++) {
      const t = i / DRAG_ARC_SEGMENTS;
      const idx = i * 3;
      this.dragArcPositions[idx] = THREE.MathUtils.lerp(start.x, endX, t);
      this.dragArcPositions[idx + 1] = BOARD_Y + 0.03 + Math.sin(t * Math.PI) * (peakY - BOARD_Y);
      this.dragArcPositions[idx + 2] = THREE.MathUtils.lerp(start.z, endZ, t);
    }
    (this.dragArcLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    const lineMat = this.dragArcLine.material as THREE.LineBasicMaterial;
    if (snappedMove) {
      lineMat.color.setHex(snappedMove.captured ? 0xf43f5e : 0x34d399);
      lineMat.opacity = 0.92;
    } else {
      lineMat.color.setHex(0xfde047);
      lineMat.opacity = 0.56;
    }
    this.dragArcLine.visible = true;
  }

  private startSnapBack(vis: PieceVisual, originPos: BoardPos) {
    this.snapBackAnim = {
      pieceVisual: vis,
      startPos: vis.group.position.clone(),
      endPos: this.boardToWorld(originPos.row, originPos.col, BOARD_Y),
      elapsed: 0,
      duration: 0.18,
    };
  }

  public cancelDrag(immediate = false) {
    const drag = this.dragState;
    if (!drag) return;
    this.dragState = null;

    const dom = this.renderer.domElement;
    try {
      if (dom.hasPointerCapture(drag.pointerId)) {
        dom.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // Ignore if pointer capture is already released
    }

    this.hideDragGuides();
    this.controls.enabled = !this.isTitleMode;
    dom.style.cursor = '';

    if (drag.active) {
      if (immediate) {
        drag.pieceVisual.group.position.copy(
          this.boardToWorld(drag.originPos.row, drag.originPos.col, BOARD_Y),
        );
        drag.pieceVisual.group.rotation.set(0, 0, 0);
        drag.pieceVisual.shadowMesh.position.y = 0.006;
        drag.pieceVisual.shadowMesh.scale.setScalar(1);
        drag.pieceVisual.shadowMat.opacity = 0.62;
      } else {
        this.startSnapBack(drag.pieceVisual, drag.originPos);
      }
    }
  }

  private onWindowBlur = () => {
    this.activePointers.clear();
    this.hoveredPieceId = null;
    this.cancelDrag(false);
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const target = e.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        target.closest('dialog[open]'))
    ) {
      return;
    }
    this.keysHeld.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.activePointers.add(e.pointerId);
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;

    // Multi-touch (pinch-zoom / two-finger pan) always cancels piece drag and restores OrbitControls
    if (this.activePointers.size > 1) {
      if (this.dragState) {
        this.cancelDrag(false);
      }
      return;
    }

    if (this.isTitleMode || this.activeAnim || e.button !== 0) return;

    const hit = this.raycastHitTarget(e.clientX, e.clientY, true);
    if (!hit) return;

    const isLegalTargetClick = this.currentLegalMoves.some(
      (m) => m.to.row === hit.row && m.to.col === hit.col,
    );
    if (isLegalTargetClick) return;

    const legalMoves = this.callbacks.onPieceDragQuery?.({ row: hit.row, col: hit.col }) ?? null;
    if (!legalMoves || legalMoves.length === 0) return;

    let vis: PieceVisual | undefined = hit.pieceId ? this.pieceMap.get(hit.pieceId) : undefined;
    if (!vis) {
      for (const candidate of this.pieceMap.values()) {
        if (candidate.row === hit.row && candidate.col === hit.col) {
          vis = candidate;
          break;
        }
      }
    }
    if (!vis) return;

    // Lock OrbitControls before it receives pointerdown so dragging a piece never spins the camera
    this.snapBackAnim = null;
    this.controls.enabled = false;
    this.camTransitionActive = false;

    const originWorld = boardToWorldXZ(hit.row, hit.col);
    this.dragState = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      downClientX: e.clientX,
      downClientY: e.clientY,
      originPos: { row: hit.row, col: hit.col },
      pieceVisual: vis,
      legalMoves,
      active: false,
      targetX: originWorld.x,
      targetZ: originWorld.z,
      currentX: vis.group.position.x,
      currentZ: vis.group.position.z,
      velX: 0,
      velZ: 0,
      snappedMove: null,
    };

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without an active pointer ID
    }
    this.renderer.domElement.style.cursor = 'grab';
  };

  private onPointerMove = (e: PointerEvent) => {
    const drag = this.dragState;
    if (drag && e.pointerId === drag.pointerId) {
      if (!drag.active) {
        const dist = Math.hypot(e.clientX - drag.downClientX, e.clientY - drag.downClientY);
        if (dist < DRAG_START_THRESHOLD_PX) return;

        drag.active = true;
        this.renderer.domElement.style.cursor = 'grabbing';
        this.callbacks.onPieceDragStart?.(drag.originPos, drag.legalMoves);

        const originWorld = this.boardToWorld(drag.originPos.row, drag.originPos.col, BOARD_Y + 0.02);
        this.dragOriginRingMesh.position.copy(originWorld);
        this.dragOriginRingMesh.visible = true;
        this.dragDropShadowRing.position.set(drag.currentX, BOARD_Y + 0.026, drag.currentZ);
        this.dragDropShadowRing.visible = true;
      }

      if (this.projectPointerToBoardPlane(e.clientX, e.clientY, _v1)) {
        const clamped = clampDragWorldXZ(_v1.x, _v1.z);
        const snapped = findSnapDragMove(clamped.x, clamped.z, drag.legalMoves);
        drag.snappedMove = snapped;

        if (snapped) {
          const dest = boardToWorldXZ(snapped.to.row, snapped.to.col);
          // Subtle 38% magnetic pull toward legal square center while staying responsive to pointer
          drag.targetX = THREE.MathUtils.lerp(clamped.x, dest.x, 0.38);
          drag.targetZ = THREE.MathUtils.lerp(clamped.z, dest.z, 0.38);

          this.dragTargetRingMesh.position.set(dest.x, BOARD_Y + 0.032, dest.z);
          (this.dragTargetRingMesh.material as THREE.MeshBasicMaterial).color.setHex(
            snapped.captured ? 0xf43f5e : 0x34d399,
          );
          this.dragTargetRingMesh.visible = true;
        } else {
          drag.targetX = clamped.x;
          drag.targetZ = clamped.z;
          this.dragTargetRingMesh.visible = false;
        }

        this.updateDragArc(drag.originPos, drag.targetX, drag.targetZ, snapped);
      }
      return;
    }

    // Desktop hover affordance when idle
    if (this.isTitleMode || this.activeAnim || drag || e.buttons !== 0 || e.pointerType !== 'mouse') {
      return;
    }

    const hit = this.raycastHitTarget(e.clientX, e.clientY, true);
    if (!hit) {
      this.hoveredPieceId = null;
      this.renderer.domElement.style.cursor = '';
      return;
    }

    const isLegalDest = this.currentLegalMoves.some(
      (m) => m.to.row === hit.row && m.to.col === hit.col,
    );
    if (isLegalDest) {
      this.hoveredPieceId = null;
      this.renderer.domElement.style.cursor = 'pointer';
      return;
    }

    const draggableMoves = this.callbacks.onPieceDragQuery?.({ row: hit.row, col: hit.col }) ?? null;
    if (draggableMoves && draggableMoves.length > 0) {
      let pieceId = hit.pieceId ?? null;
      if (!pieceId) {
        for (const vis of this.pieceMap.values()) {
          if (vis.row === hit.row && vis.col === hit.col) {
            pieceId = vis.piece.id;
            break;
          }
        }
      }
      this.hoveredPieceId = pieceId;
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }

    this.hoveredPieceId = null;
    this.renderer.domElement.style.cursor = '';
  };

  private onPointerUp = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);

    const drag = this.dragState;
    if (drag && e.pointerId === drag.pointerId) {
      this.dragState = null;
      const dom = this.renderer.domElement;
      try {
        if (dom.hasPointerCapture(drag.pointerId)) {
          dom.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // Ignore if capture was already released
      }

      this.hideDragGuides();
      this.controls.enabled = !this.isTitleMode;
      dom.style.cursor = '';

      if (!drag.active) {
        // Below drag threshold: treat as regular click selection/move
        this.callbacks.onSquareClick(drag.originPos);
        return;
      }

      // Refresh final projection at release coordinates so fast flicks land accurately
      let chosenMove = drag.snappedMove;
      if (this.projectPointerToBoardPlane(e.clientX, e.clientY, _v1)) {
        const clamped = clampDragWorldXZ(_v1.x, _v1.z);
        chosenMove = findSnapDragMove(clamped.x, clamped.z, drag.legalMoves);
      }

      if (chosenMove && this.callbacks.onPieceDragMove) {
        const p = drag.pieceVisual.group.position;
        this.callbacks.onPieceDragMove(chosenMove, { x: p.x, y: p.y, z: p.z });
      } else {
        this.startSnapBack(drag.pieceVisual, drag.originPos);
      }
      return;
    }

    if (this.isTitleMode) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 8) return;

    const hit = this.raycastHitTarget(e.clientX, e.clientY, true);
    if (hit) {
      this.callbacks.onSquareClick({ row: hit.row, col: hit.col });
    }
  };

  private onPointerCancel = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (this.dragState && e.pointerId === this.dragState.pointerId) {
      this.cancelDrag(false);
    }
  };

  private onLostPointerCapture = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (this.dragState && e.pointerId === this.dragState.pointerId) {
      this.cancelDrag(false);
    }
  };

  private startLoop() {
    this.clock.start();
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const animDt = Math.min(rawDt, 0.25);
      const elapsed = this.clock.elapsedTime;

      this.update(dt, animDt, elapsed);
      this.renderer.render(this.scene, this.camera);
      this.scheduleAfterDraw(tick);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private scheduleAfterDraw(tick: () => void) {
    if (!this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(tick);
      return;
    }
    const gl = this.renderer.getContext();
    const canSync =
      typeof WebGL2RenderingContext !== 'undefined' &&
      gl instanceof WebGL2RenderingContext &&
      typeof gl.fenceSync === 'function';
    if (!canSync) {
      this.frameId = requestAnimationFrame(tick);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = requestAnimationFrame(tick);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || status === gl.WAIT_FAILED) {
        gl.deleteSync(sync);
        this.frameId = requestAnimationFrame(tick);
      } else {
        setTimeout(poll, 4);
      }
    };
    setTimeout(poll, 4);
  }

  private update(dt: number, animDt: number, elapsed: number) {
    const inHitstop = this.hitstopTimer > 0;
    if (inHitstop) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - animDt);
    }
    const simAnimDt = inHitstop ? 0 : animDt;

    // 1. Camera framing
    if (this.isTitleMode) {
      this.titleAngle += animDt * 0.14;
      const radius = 7.1;
      const desktopOffset = window.innerWidth > 768 ? -1.45 : 0;
      this.camera.position.set(
        Math.sin(this.titleAngle) * radius + desktopOffset * 0.45,
        4.55 + Math.sin(this.titleAngle * 1.4) * 0.24,
        Math.cos(this.titleAngle) * radius,
      );
      this.camera.lookAt(desktopOffset, 0.52, 0.1);
    } else {
      if (this.camTransitionActive) {
        const k = 1 - Math.exp(-7.5 * animDt);
        this.camera.position.lerp(this.camGoalPos, k);
        this.controls.target.lerp(this.camGoalTarget, k);
        if (
          this.camera.position.distanceToSquared(this.camGoalPos) < 0.004 &&
          this.controls.target.distanceToSquared(this.camGoalTarget) < 0.004
        ) {
          this.camera.position.copy(this.camGoalPos);
          this.controls.target.copy(this.camGoalTarget);
          this.camTransitionActive = false;
        }
      }

      const panSpeed = 4.2 * animDt;
      let panX = 0;
      let panZ = 0;
      if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) panZ -= 1;
      if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) panZ += 1;
      if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) panX -= 1;
      if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) panX += 1;
      if (panX !== 0 || panZ !== 0) {
        this.camTransitionActive = false;
        this.camera.getWorldDirection(_v1);
        _v1.y = 0;
        _v1.normalize();
        _v2.crossVectors(_v1, THREE.Object3D.DEFAULT_UP).normalize();
        _v3.set(0, 0, 0).addScaledVector(_v2, panX * panSpeed).addScaledVector(_v1, -panZ * panSpeed);
        this.camera.position.add(_v3);
        this.controls.target.add(_v3);
      }

      this.controls.update();
    }

    // Decaying trauma*trauma camera shake on heavy PK monster clashes
    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma * 0.26;
      this.camera.position.x += (Math.random() * 2 - 1) * shake;
      this.camera.position.y += (Math.random() * 2 - 1) * shake;
      this.trauma = Math.max(0, this.trauma - animDt * 2.0);
    }

    // 1.5 Active piece drag tracking & snap-back spring
    if (this.dragState && this.dragState.active) {
      const d = this.dragState;
      const vis = d.pieceVisual;
      const prevX = d.currentX;
      const prevZ = d.currentZ;
      d.currentX = THREE.MathUtils.damp(d.currentX, d.targetX, 24, animDt);
      d.currentZ = THREE.MathUtils.damp(d.currentZ, d.targetZ, 24, animDt);
      const safeDt = Math.max(animDt, 0.004);
      d.velX = THREE.MathUtils.damp(d.velX, (d.currentX - prevX) / safeDt, 16, animDt);
      d.velZ = THREE.MathUtils.damp(d.velZ, (d.currentZ - prevZ) / safeDt, 16, animDt);

      const liftY = BOARD_Y + (d.pointerType === 'touch' ? 0.42 : 0.34);
      vis.group.position.x = d.currentX;
      vis.group.position.z = d.currentZ;
      vis.group.position.y = THREE.MathUtils.damp(vis.group.position.y, liftY, 20, animDt);

      // Subtle velocity-based lean while carrying the piece
      vis.group.rotation.z = THREE.MathUtils.clamp(-d.velX * 0.025, -0.15, 0.15);
      vis.group.rotation.x = THREE.MathUtils.clamp(d.velZ * 0.025, -0.15, 0.15);

      // Keep contact shadow grounded directly on the board plane beneath the lifted piece
      const hoverHeight = Math.max(0, vis.group.position.y - BOARD_Y);
      vis.shadowMesh.position.y = -hoverHeight + 0.006;
      vis.shadowMesh.scale.setScalar(1 + hoverHeight * 0.55);
      vis.shadowMat.opacity = Math.max(0.24, 0.62 - hoverHeight * 0.7);

      this.dragDropShadowRing.position.set(d.currentX, BOARD_Y + 0.026, d.currentZ);
      if (this.dragTargetRingMesh.visible) {
        const pulse = 1 + Math.sin(elapsed * 8.5) * 0.07;
        this.dragTargetRingMesh.scale.setScalar(pulse);
      }
    } else if (this.snapBackAnim) {
      const sb = this.snapBackAnim;
      sb.elapsed += animDt;
      const t = Math.min(1, sb.elapsed / sb.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      sb.pieceVisual.group.position.lerpVectors(sb.startPos, sb.endPos, ease);
      sb.pieceVisual.group.rotation.x = THREE.MathUtils.lerp(sb.pieceVisual.group.rotation.x, 0, ease);
      sb.pieceVisual.group.rotation.z = THREE.MathUtils.lerp(sb.pieceVisual.group.rotation.z, 0, ease);

      const hoverHeight = Math.max(0, sb.pieceVisual.group.position.y - BOARD_Y);
      sb.pieceVisual.shadowMesh.position.y = -hoverHeight + 0.006;
      sb.pieceVisual.shadowMesh.scale.setScalar(1 + hoverHeight * 0.55);
      sb.pieceVisual.shadowMat.opacity = Math.max(0.24, 0.62 - hoverHeight * 0.7);

      if (t >= 1) {
        sb.pieceVisual.group.position.copy(sb.endPos);
        sb.pieceVisual.group.rotation.set(0, 0, 0);
        sb.pieceVisual.shadowMesh.position.y = 0.006;
        sb.pieceVisual.shadowMesh.scale.setScalar(1);
        sb.pieceVisual.shadowMat.opacity = 0.62;
        sb.pieceVisual.squashScale.set(1.08, 0.92, 1.08);
        this.snapBackAnim = null;
      }
    }

    // 2. Monster Solid-Vision billboarding, translucency, summoning circle rotation, aura pulse & breathing
    const isOverhead = this.cameraPreset === 'top' && !this.isTitleMode;
    for (const vis of this.pieceMap.values()) {
      const isDraggingThis = Boolean(this.dragState?.active && this.dragState.pieceVisual === vis);
      const isCombatingThis = Boolean(
        this.activeAnim && (this.activeAnim.attacker === vis || this.activeAnim.defender === vis),
      );
      const isHoveredThis = !this.dragState?.active && this.hoveredPieceId === vis.piece.id;

      const dx = this.camera.position.x - vis.group.position.x;
      const dz = this.camera.position.z - vis.group.position.z;
      const targetYaw = Math.atan2(dx, dz);
      vis.standeePivot.rotation.y = targetYaw;

      const targetPitch = isOverhead ? -0.78 : -0.09;
      vis.standeePivot.rotation.x = THREE.MathUtils.damp(vis.standeePivot.rotation.x, targetPitch, 9, animDt);

      // Smoothly transition translucent Solid-Vision hologram opacity
      const targetOpacity = computeEffectiveMonsterOpacity(this.monsterOpacity, {
        isSelected: vis.isSelected,
        isHovered: isHoveredThis,
        isDragging: isDraggingThis,
        isCombating: isCombatingThis,
      });
      vis.currentOpacity = THREE.MathUtils.damp(vis.currentOpacity, targetOpacity, 14, animDt);
      const isOpaqueMode = vis.currentOpacity >= 0.98;
      vis.frontMat.opacity = vis.currentOpacity;
      vis.frontMat.depthWrite = isOpaqueMode;
      vis.reliefMesh.visible = isOpaqueMode;

      const isDefenderHitFlash = Boolean(
        this.activeAnim?.defender === vis && this.activeAnim.impactFired,
      );
      if (!isDefenderHitFlash) {
        vis.frontMat.emissiveIntensity = isOpaqueMode ? 0.38 : isDraggingThis ? 0.6 : 0.48;
      }

      // Spin arcane summoning ring (faster when selected or dragged!)
      const spinSpeed =
        vis.isSelected || isDraggingThis ? 2.4 : vis.piece.type === 'general' ? 0.72 : 0.42;
      vis.runeRing.rotation.z += animDt * spinSpeed * (vis.piece.side === 'red' ? 1 : -1);

      // Animate piece-specific 3D pedestal accents
      if (vis.orbitAccent) {
        if (vis.piece.type === 'general') {
          const halo = vis.orbitAccent.children[2];
          if (halo) halo.rotation.z = elapsed * 0.85 + vis.idlePhase;
        } else if (vis.piece.type === 'cannon') {
          const ring = vis.orbitAccent.children[0];
          if (ring) ring.rotation.z = -elapsed * 1.45 + vis.idlePhase;
        } else if (vis.piece.type === 'advisor' || vis.piece.type === 'elephant') {
          vis.orbitAccent.position.y = Math.sin(elapsed * 2.6 + vis.idlePhase) * 0.032;
        }
      }
      if (vis.accentEnergyMat) {
        vis.accentEnergyMat.opacity = 0.85 * (0.3 + 0.7 * vis.currentOpacity);
      }

      // Pulse Solid-Vision holographic aura & summoning beam scaled with translucency
      const baseAura =
        vis.isSelected || isDraggingThis ? 0.86 : vis.piece.type === 'general' ? 0.56 : 0.38;
      const auraScale = 0.35 + 0.65 * vis.currentOpacity;
      vis.auraMat.opacity = (baseAura + Math.sin(elapsed * 3.4 + vis.idlePhase) * 0.08) * auraScale;
      vis.beamMat.opacity =
        (vis.piece.type === 'general' ? 0.2 : 0.12) * (0.4 + 0.6 * vis.currentOpacity);

      // Subtle living monster hover-breathing
      if (!isCombatingThis) {
        const hoverAmp = vis.piece.type === 'general' ? 0.022 : 0.014;
        const bob = Math.sin(elapsed * 2.4 + vis.idlePhase) * hoverAmp;
        vis.standeePivot.position.y =
          PIECE_BASE_HEIGHT + 0.01 + bob + (vis.isSelected || isDraggingThis ? 0.055 : 0);
      }

      vis.squashScale.x = THREE.MathUtils.damp(vis.squashScale.x, 1, 12, animDt);
      vis.squashScale.y = THREE.MathUtils.damp(vis.squashScale.y, 1, 12, animDt);
      vis.squashScale.z = THREE.MathUtils.damp(vis.squashScale.z, 1, 12, animDt);
      vis.group.scale.copy(vis.squashScale);
    }

    // 3. Active PK Move / Capture Choreography
    if (this.activeAnim && simAnimDt > 0) {
      const a = this.activeAnim;
      a.elapsed += simAnimDt;
      const t = Math.min(1, a.elapsed / a.duration);

      if (a.defender) {
        const impactT = 0.44;
        if (a.cannonProjectile) {
          const ballT = Math.min(1, t / impactT);
          _v1.lerpVectors(a.startPos, a.endPos, ballT);
          _v1.y += 0.56 + Math.sin(ballT * Math.PI) * 1.82;
          a.cannonProjectile.position.copy(_v1);
          a.cannonProjectile.rotation.y += simAnimDt * 12;
          a.cannonProjectile.rotation.x += simAnimDt * 8;
          a.cannonProjectile.scale.setScalar(1 + Math.sin(ballT * Math.PI) * 0.45);

          // Luminous energy trail sparks along cannon trajectory
          a.trailTimer += simAnimDt;
          if (a.trailTimer >= 0.032) {
            a.trailTimer = 0;
            const trailCol = a.move.piece.side === 'red' ? 0xff7b29 : 0x38bdf8;
            this.spawnBurst(_v1, 2, trailCol, 0.35);
          }

          if (t < impactT) {
            a.attacker.group.position.copy(a.startPos);
            // Recoil crouch before shot lands
            a.attacker.squashScale.set(1.12, 0.9, 1.12);
          } else {
            const glideT = (t - impactT) / (1 - impactT);
            const ease = 1 - Math.pow(1 - glideT, 3);
            a.attacker.group.position.lerpVectors(a.startPos, a.endPos, ease);
          }
        } else {
          // Aggressive wind-up + flying monster lunge-clash!
          const dashT = Math.min(1, t / impactT);
          const easeDash = dashT * dashT * (3 - 2 * dashT);
          a.attacker.group.position.lerpVectors(a.startPos, a.endPos, easeDash);
          a.attacker.group.position.y += Math.sin(dashT * Math.PI) * a.arcHeight;
          a.attacker.auraMat.opacity = 0.95;
          const hoverH = Math.max(0, a.attacker.group.position.y - BOARD_Y);
          a.attacker.shadowMesh.position.y = -hoverH + 0.006;
          a.attacker.shadowMesh.scale.setScalar(1 + hoverH * 0.4);
          a.attacker.shadowMat.opacity = Math.max(0.28, 0.62 - hoverH * 0.6);
        }

        if (!a.impactFired && t >= impactT) {
          a.impactFired = true;
          if (a.cannonProjectile) {
            this.disposeCannonProjectile(a.cannonProjectile);
            a.cannonProjectile = null;
          }
          a.attacker.squashScale.set(1.28, 0.74, 1.28);
          a.defender.baseMat.emissive.setHex(0xffffff);
          a.defender.frontMat.emissiveIntensity = 1.8;
          this.hitstopTimer = this.isSoftwareGl ? 0.032 : 0.062;
          this.trauma =
            a.intensity === 'checkmate'
              ? 1.0
              : a.intensity === 'cannonBlast'
                ? 0.88
                : a.intensity === 'check'
                  ? 0.78
                  : 0.68;
          const burstColor = a.move.piece.side === 'red' ? 0xff6b1a : 0x38bdf8;
          const burstCount = a.intensity === 'checkmate' ? 56 : a.intensity === 'cannonBlast' ? 46 : 36;
          this.spawnBurst(_v2.copy(a.endPos).add(_v3.set(0, 0.42, 0)), burstCount, burstColor, 1.18);
          this.triggerShockwave(a.endPos, burstColor, true);
          a.onImpact();
        }

        if (t > impactT) {
          const koT = (t - impactT) / (1 - impactT);
          _v1.subVectors(a.endPos, a.startPos).normalize();
          a.defender.group.position.x = a.endPos.x + _v1.x * koT * 1.25;
          a.defender.group.position.z = a.endPos.z + _v1.z * koT * 1.25;
          a.defender.group.position.y = BOARD_Y + Math.sin(koT * Math.PI) * 1.05 - koT * 0.28;
          a.defender.group.rotation.z = koT * Math.PI * 0.95;
          a.defender.group.rotation.x = koT * Math.PI * 0.65;
          const shrink = Math.max(0.01, 1 - koT * 0.96);
          a.defender.squashScale.setScalar(shrink);
        }
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        a.attacker.group.position.lerpVectors(a.startPos, a.endPos, ease);
        a.attacker.group.position.y += Math.sin(t * Math.PI) * a.arcHeight;
        const hoverHeight = Math.max(0, a.attacker.group.position.y - BOARD_Y);
        a.attacker.shadowMesh.position.y = -hoverHeight + 0.006;
        a.attacker.shadowMesh.scale.setScalar(1 + hoverHeight * 0.4);
        a.attacker.shadowMat.opacity = Math.max(0.28, 0.62 - hoverHeight * 0.6);
        if (!a.impactFired && t >= 0.9) {
          a.impactFired = true;
          a.attacker.squashScale.set(1.18, 0.82, 1.18);
          const puffColor = a.move.piece.side === 'red' ? 0xf59e0b : 0x38bdf8;
          this.spawnBurst(_v2.copy(a.endPos).add(_v3.set(0, 0.12, 0)), 10, puffColor, 0.72);
          if (a.intensity === 'check' || a.intensity === 'checkmate') {
            this.trauma = 0.65;
            this.triggerShockwave(a.endPos, 0xf43f5e, true);
          } else if (a.intensity === 'crossRiver') {
            this.triggerShockwave(a.endPos, puffColor, true);
          }
          a.onImpact();
        }
      }

      if (t >= 1) {
        const doneCb = a.onComplete;
        this.activeAnim = null;
        doneCb();
      }
    }

    // 4. Dual Expanding Shockwave Rings
    if (this.shockwaveLife > 0) {
      this.shockwaveLife += animDt;
      const p = this.shockwaveLife / this.shockwaveMaxLife;
      if (p >= 1) {
        this.shockwaveLife = 0;
        this.shockwaveMesh.visible = false;
        this.shockwaveOuterMesh.visible = false;
      } else {
        this.shockwaveMesh.scale.setScalar(0.5 + p * 4.8);
        (this.shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.92;
        this.shockwaveOuterMesh.scale.setScalar(0.4 + p * 6.2);
        (this.shockwaveOuterMesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.62;
      }
    }

    // 5. Divine Strike Light Pillar decay
    if (this.strikePillarLife > 0) {
      this.strikePillarLife += animDt;
      const p = this.strikePillarLife / this.strikePillarMaxLife;
      if (p >= 1) {
        this.strikePillarLife = 0;
        this.strikePillarMesh.visible = false;
      } else {
        const radiusScale = Math.max(0.08, 1.35 * (1 - p * 0.85));
        this.strikePillarMesh.scale.set(radiusScale, 1 + p * 0.45, radiusScale);
        (this.strikePillarMesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.82;
      }
    }

    // 6. Pooled Solid-Vision Shatter Sparks
    let burstDirty = false;
    for (let i = 0; i < this.burstPool.length; i++) {
      const p = this.burstPool[i];
      if (!p.active) continue;
      burstDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.burstInstanced.setMatrixAt(i, _mat4);
        continue;
      }
      p.vel.y -= 8.5 * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < BOARD_Y) {
        p.pos.y = BOARD_Y;
        p.vel.y *= -0.38;
      }
      const s = p.size * (1 - p.life / p.maxLife);
      _euler.set(p.life * 7, p.life * 5, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(s);
      _mat4.compose(p.pos, _quat, _scale);
      this.burstInstanced.setMatrixAt(i, _mat4);
      this.burstInstanced.setColorAt(i, p.color);
    }
    if (burstDirty) {
      this.burstInstanced.instanceMatrix.needsUpdate = true;
      if (this.burstInstanced.instanceColor) {
        this.burstInstanced.instanceColor.needsUpdate = true;
      }
    }

    // 7. Ambient Arena Energy Embers & Brazier Flames
    for (let i = 0; i < this.emberSeeds.length; i++) {
      const e = this.emberSeeds[i];
      const y = ((e.y + elapsed * e.speed) % 4.6) + 0.25;
      const swayX = e.x + Math.sin(elapsed * 1.4 + e.phase) * 0.28;
      const swayZ = e.z + Math.cos(elapsed * 1.1 + e.phase) * 0.28;
      const fade = Math.sin((y / 4.85) * Math.PI);
      _v1.set(swayX, y, swayZ);
      _quat.identity();
      _scale.setScalar(Math.max(0.05, fade));
      _mat4.compose(_v1, _quat, _scale);
      this.emberInstanced.setMatrixAt(i, _mat4);
    }
    this.emberInstanced.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.brazierFlames.length; i++) {
      const fl = this.brazierFlames[i];
      const flicker = 1 + Math.sin(elapsed * 9.5 + i * 2.1) * 0.16;
      fl.scale.set(0.8 * flicker, 1.8 * flicker, 0.8 * flicker);
      fl.rotation.y = elapsed * 2.4 + i;
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.cancelDrag(true);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown, { capture: true });
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerCancel);
    dom.removeEventListener('lostpointercapture', this.onLostPointerCapture);
    this.cancelActiveAnim();
    this.controls.dispose();
    this.dragOriginRingMesh.geometry.dispose();
    (this.dragOriginRingMesh.material as THREE.Material).dispose();
    this.dragDropShadowRing.geometry.dispose();
    (this.dragDropShadowRing.material as THREE.Material).dispose();
    this.dragTargetRingMesh.geometry.dispose();
    (this.dragTargetRingMesh.material as THREE.Material).dispose();
    this.dragArcLine.geometry.dispose();
    (this.dragArcLine.material as THREE.Material).dispose();
    this.discTextures.forEach((t) => t.dispose());
    this.badgeTextures.forEach((t) => t.dispose());
    this.monsterTextures.forEach((p) => {
      p.colorTex.dispose();
      p.auraTex.dispose();
    });
    this.runeTextures.red.dispose();
    this.runeTextures.black.dispose();
    this.contactShadowTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
