import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BattleIntensity, BoardGrid, BoardPos, CameraPreset, Move, Piece, PieceType, Side } from '../game/types';
import { BOARD_COLS, BOARD_ROWS } from '../game/xiangqiRules';
import {
  createContactShadowTexture,
  createMonsterProjectionTextures,
  createPieceDiscTexture,
  createRankBadgeTexture,
  createSummonRuneTexture,
  createXiangqiBoardTexture,
  type MonsterProjectionTextures,
} from './xiangqiTextures';

const CELL_STEP = 0.62;
const BOARD_Y = 0.42;
const PIECE_BASE_RADIUS = 0.255;
const PIECE_BASE_HEIGHT = 0.11;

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
  auraMat: THREE.MeshBasicMaterial;
  frontMat: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
  baseMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  row: number;
  col: number;
  squashScale: THREE.Vector3;
  idlePhase: number;
  isSelected: boolean;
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
    this.hitPadGeo = new THREE.CylinderGeometry(PIECE_BASE_RADIUS * 1.08, PIECE_BASE_RADIUS * 1.08, 0.88, 12);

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
    this.scene.add(this.lastMoveToMesh);

    this.scene.add(this.legalMarkersGroup);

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
    const x = (col - 4) * CELL_STEP;
    const z = (row - 4.5) * CELL_STEP;
    return new THREE.Vector3(x, y, z);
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
  ): THREE.Object3D | null {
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
        g.add(halo);
        return g;
      }

      case 'chariot': {
        const g = new THREE.Group();
        // Twin armored turbine side-blade fins
        for (const sx of [-1, 1]) {
          const fin = new THREE.Mesh(this.bladeFinGeo, rimMat);
          fin.position.set(sx * 0.24, 0.11, -0.02);
          fin.rotation.z = -sx * 0.32;
          fin.rotation.y = sx * 0.25;
          g.add(fin);
        }
        return g;
      }

      case 'cannon': {
        const g = new THREE.Group();
        // Floating arcane targeting reticle ring orbiting cleanly around the artillery beast
        const ring = new THREE.Mesh(this.targetRingGeo, energyMat);
        ring.position.set(0, 0.36, -0.04);
        ring.rotation.x = 0.22;
        g.add(ring);
        return g;
      }

      case 'horse': {
        const g = new THREE.Group();
        // Swept twin speed chevron fins
        for (const sx of [-1, 1]) {
          const fin = new THREE.Mesh(this.wingPylonGeo, rimMat);
          fin.scale.set(0.75, 0.78, 0.75);
          fin.position.set(sx * 0.23, 0.13, -0.05);
          fin.rotation.z = -sx * 0.62;
          g.add(fin);
        }
        return g;
      }

      case 'elephant': {
        const g = new THREE.Group();
        // Twin floating hexagonal energy fortress shields flanking left & right
        for (const sx of [-1, 1]) {
          const shield = new THREE.Mesh(this.hexShieldGeo, energyMat);
          shield.position.set(sx * 0.27, 0.22, -0.01);
          shield.rotation.y = sx * 0.48;
          g.add(shield);
        }
        return g;
      }

      case 'advisor': {
        const g = new THREE.Group();
        // Twin floating octahedral runic crystal shards flanking the spellcaster
        for (const sx of [-1, 1]) {
          const shard = new THREE.Mesh(this.crystalShardGeo, energyMat);
          shard.scale.set(0.75, 2.2, 0.75);
          shard.position.set(sx * 0.25, 0.32, 0.0);
          g.add(shard);
        }
        return g;
      }

      case 'soldier': {
        const g = new THREE.Group();
        const crest = new THREE.Mesh(this.crystalShardGeo, rimMat);
        crest.scale.set(0.7, 1.35, 0.7);
        crest.position.set(0, 0.05, 0.23);
        crest.rotation.x = 0.45;
        g.add(crest);
        return g;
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
    group.add(beamMesh);

    // 6. Rising 3D Solid-Vision Yu-Gi-Oh Duel Monster Projection (ZERO rectangular card box!)
    const standeePivot = new THREE.Group();
    standeePivot.position.set(0, PIECE_BASE_HEIGHT + 0.006, 0);

    const monsterScale = MONSTER_SCALE_BY_TYPE[piece.type];
    const { colorTex, auraTex } = this.getMonsterTextures(piece.type, piece.side);

    // Layer A: Luminous Solid-Vision Hologram Silhouette Aura behind the monster
    const auraMat = new THREE.MeshBasicMaterial({
      map: auraTex,
      transparent: true,
      opacity: piece.type === 'general' ? 0.62 : 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const auraPlane = new THREE.Mesh(this.unitPlaneGeo, auraMat);
    auraPlane.scale.set(monsterScale * 1.08, monsterScale * 1.08, 1);
    auraPlane.position.set(0, -0.02, -0.028);
    standeePivot.add(auraPlane);

    // Layer B: Dark metallic 3D relief extrusion backing for physical thickness when orbiting!
    const reliefMat = new THREE.MeshStandardMaterial({
      map: colorTex,
      color: isRed ? 0x26090a : 0x091324,
      alphaTest: 0.45,
      transparent: false,
      roughness: 0.35,
      metalness: 0.75,
      side: THREE.DoubleSide,
    });
    const reliefPlane = new THREE.Mesh(this.unitPlaneGeo, reliefMat);
    reliefPlane.scale.set(monsterScale * 1.005, monsterScale * 1.005, 1);
    reliefPlane.position.set(0, 0, -0.012);
    standeePivot.add(reliefPlane);

    // Layer C: High-definition full-color transparent Nano Banana 3 Monster Figure (front + back)
    const frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: colorTex,
      emissive: isRed ? 0x220906 : 0x071626,
      emissiveMap: colorTex,
      emissiveIntensity: 0.38,
      alphaTest: 0.14,
      transparent: true,
      roughness: 0.28,
      metalness: 0.12,
      side: THREE.FrontSide,
    });
    const frontMesh = new THREE.Mesh(this.unitPlaneGeo, frontMat);
    frontMesh.scale.set(monsterScale, monsterScale, 1);
    frontMesh.position.set(0, 0, 0.008);
    standeePivot.add(frontMesh);

    const backMesh = new THREE.Mesh(this.unitPlaneGeo, frontMat);
    backMesh.scale.set(monsterScale, monsterScale, 1);
    backMesh.position.set(0, 0, -0.024);
    backMesh.rotation.y = Math.PI;
    standeePivot.add(backMesh);

    // Piece-specific sculpted 3D pedestal architectural accent (wing pylons, shields, crystal shards, halos!)
    const orbitAccent = this.buildArchetypePedestalAccents(piece.type, rimMat, energyHex);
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
    standeePivot.add(badgeMesh);

    standeePivot.rotation.x = -0.1;
    group.add(standeePivot);

    // 7. Grounded Contact Shadow Disc
    const shadowMesh = new THREE.Mesh(
      this.contactShadowGeo,
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    );
    shadowMesh.position.y = 0.006;
    group.add(shadowMesh);

    // Dedicated invisible hit proxy for fast raycasting
    const hitMesh = new THREE.Mesh(
      this.hitPadGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.position.y = 0.44;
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
      auraMat,
      frontMat,
      hitMesh,
      baseMat,
      rimMat,
      row,
      col,
      squashScale: new THREE.Vector3(1, 1, 1),
      idlePhase: row * 0.7 + col * 1.1,
      isSelected: false,
    };
  }

  public syncBoard(board: BoardGrid) {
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
        vis.baseMat.emissive.setHex(0x000000);
        vis.frontMat.emissiveIntensity = 0.38;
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
  ) {
    this.cancelActiveAnim();

    const attacker = this.pieceMap.get(move.piece.id);
    if (!attacker) {
      onImpact();
      onComplete();
      return;
    }

    const defender = move.captured ? (this.pieceMap.get(move.captured.id) ?? null) : null;
    const startPos = this.boardToWorld(move.from.row, move.from.col, BOARD_Y);
    const endPos = this.boardToWorld(move.to.row, move.to.col, BOARD_Y);

    let cannonProjectile: THREE.Group | null = null;
    if (intensity === 'cannonBlast' && defender) {
      cannonProjectile = this.createCannonProjectile(move.piece.side);
      cannonProjectile.position.copy(startPos).add(new THREE.Vector3(0, 0.56, 0));
      this.scene.add(cannonProjectile);
    }

    const isCombat = Boolean(defender);
    const duration = isCombat ? 0.72 : 0.34;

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
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
  }

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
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
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.isTitleMode) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 8) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitTargets, false);
    if (hits.length > 0) {
      const data = hits[0].object.userData as { row?: number; col?: number };
      if (typeof data.row === 'number' && typeof data.col === 'number') {
        this.callbacks.onSquareClick({ row: data.row, col: data.col });
      }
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

    // 2. Monster Solid-Vision billboarding, summoning circle rotation, holographic aura pulse & breathing
    const isOverhead = this.cameraPreset === 'top' && !this.isTitleMode;
    for (const vis of this.pieceMap.values()) {
      const dx = this.camera.position.x - vis.group.position.x;
      const dz = this.camera.position.z - vis.group.position.z;
      const targetYaw = Math.atan2(dx, dz);
      vis.standeePivot.rotation.y = targetYaw;

      const targetPitch = isOverhead ? -0.78 : -0.09;
      vis.standeePivot.rotation.x = THREE.MathUtils.damp(vis.standeePivot.rotation.x, targetPitch, 9, animDt);

      // Spin arcane summoning ring (faster when selected!)
      const spinSpeed = vis.isSelected ? 2.4 : vis.piece.type === 'general' ? 0.72 : 0.42;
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

      // Pulse Solid-Vision holographic aura
      const baseAura = vis.isSelected ? 0.88 : vis.piece.type === 'general' ? 0.58 : 0.4;
      vis.auraMat.opacity = baseAura + Math.sin(elapsed * 3.4 + vis.idlePhase) * 0.1;

      // Subtle living monster hover-breathing
      if (!this.activeAnim || (this.activeAnim.attacker !== vis && this.activeAnim.defender !== vis)) {
        const hoverAmp = vis.piece.type === 'general' ? 0.022 : 0.014;
        const bob = Math.sin(elapsed * 2.4 + vis.idlePhase) * hoverAmp;
        vis.standeePivot.position.y = PIECE_BASE_HEIGHT + 0.01 + bob + (vis.isSelected ? 0.055 : 0);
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
          a.attacker.group.position.y = BOARD_Y + Math.sin(dashT * Math.PI) * 0.68;
          a.attacker.auraMat.opacity = 0.95;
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
        a.attacker.group.position.y = BOARD_Y + Math.sin(t * Math.PI) * 0.46;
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
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.cancelActiveAnim();
    this.controls.dispose();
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
