import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BattleIntensity, BoardGrid, BoardPos, CameraPreset, Move, Piece, PieceType, Side } from '../game/types';
import { BOARD_COLS, BOARD_ROWS } from '../game/xiangqiRules';
import {
  createContactShadowTexture,
  createHeroStandeeTexture,
  createPieceDiscTexture,
  createXiangqiBoardTexture,
} from './xiangqiTextures';

const CELL_STEP = 0.62;
const BOARD_Y = 0.42;
const PIECE_BASE_RADIUS = 0.255;
const PIECE_BASE_HEIGHT = 0.105;

// Scratch math objects pre-allocated outside the render loop (zero GC churn)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

interface PieceVisual {
  piece: Piece;
  group: THREE.Group;
  standeePivot: THREE.Group;
  hitMesh: THREE.Mesh;
  baseMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  row: number;
  col: number;
  squashScale: THREE.Vector3;
  idlePhase: number;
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
  cannonBall: THREE.Mesh | null;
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
  private standeeTextures = new Map<string, THREE.CanvasTexture>();
  private hitTargets: THREE.Object3D[] = [];
  private legalMarkersGroup = new THREE.Group();
  private selectedRingMesh: THREE.Mesh;
  private lastMoveFromMesh: THREE.Mesh;
  private lastMoveToMesh: THREE.Mesh;

  // Shockwave + pooled burst particles + ambient embers
  private shockwaveMesh: THREE.Mesh;
  private shockwaveLife = 0;
  private shockwaveMaxLife = 0.45;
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
  private standeeBackGeo: THREE.BoxGeometry;
  private standeeFaceGeo: THREE.PlaneGeometry;
  private crownFinialGeo: THREE.OctahedronGeometry;
  private contactShadowGeo: THREE.CircleGeometry;
  private contactShadowTex: THREE.CanvasTexture;
  private hitPadGeo: THREE.CylinderGeometry;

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
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c0b12);
    this.scene.fog = new THREE.FogExp2(0x0c0b12, 0.036);

    // Studio environment reflection on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    if ('environmentIntensity' in this.scene) {
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.42;
    }
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.15, 85);
    this.camera.position.set(0, 5.1, 5.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 14.5;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.target.set(0, 0.45, 0);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camTransitionActive = false;
    });

    // Shared piece geometries (created once, reused across all 32 pieces)
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(PIECE_BASE_RADIUS, 0.0),
      new THREE.Vector2(PIECE_BASE_RADIUS, PIECE_BASE_HEIGHT * 0.55),
      new THREE.Vector2(PIECE_BASE_RADIUS * 0.94, PIECE_BASE_HEIGHT * 0.85),
      new THREE.Vector2(PIECE_BASE_RADIUS * 0.86, PIECE_BASE_HEIGHT),
      new THREE.Vector2(0.0, PIECE_BASE_HEIGHT),
    ];
    this.pieceBaseGeo = new THREE.LatheGeometry(lathePts, 24);
    this.pieceRimGeo = new THREE.TorusGeometry(PIECE_BASE_RADIUS * 0.95, 0.017, 10, 28);
    this.pieceRimGeo.rotateX(Math.PI / 2);
    this.pieceDiscGeo = new THREE.CircleGeometry(PIECE_BASE_RADIUS * 0.84, 24);
    this.pieceDiscGeo.rotateX(-Math.PI / 2);

    // 3D Hero Portrait Crest Standee geometry
    this.standeeBackGeo = new THREE.BoxGeometry(0.46, 0.52, 0.036);
    this.standeeFaceGeo = new THREE.PlaneGeometry(0.43, 0.49);
    this.crownFinialGeo = new THREE.OctahedronGeometry(0.042, 0);
    this.contactShadowGeo = new THREE.CircleGeometry(PIECE_BASE_RADIUS * 1.24, 20);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowTex = createContactShadowTexture();
    this.hitPadGeo = new THREE.CylinderGeometry(PIECE_BASE_RADIUS * 1.05, PIECE_BASE_RADIUS * 1.05, 0.72, 12);

    this.setupLighting();
    this.buildWarAltarAndArena();

    // Selection & last-move markers
    const selGeo = new THREE.RingGeometry(PIECE_BASE_RADIUS * 1.08, PIECE_BASE_RADIUS * 1.28, 28);
    selGeo.rotateX(-Math.PI / 2);
    this.selectedRingMesh = new THREE.Mesh(
      selGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    );
    this.selectedRingMesh.visible = false;
    this.scene.add(this.selectedRingMesh);

    const lmGeo = new THREE.RingGeometry(PIECE_BASE_RADIUS * 0.96, PIECE_BASE_RADIUS * 1.12, 24);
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
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    this.lastMoveToMesh.visible = false;
    this.scene.add(this.lastMoveToMesh);

    this.scene.add(this.legalMarkersGroup);

    // Impact shockwave ring
    const swGeo = new THREE.RingGeometry(0.18, 0.34, 32);
    swGeo.rotateX(-Math.PI / 2);
    this.shockwaveMesh = new THREE.Mesh(
      swGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffb703,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.shockwaveMesh.visible = false;
    this.scene.add(this.shockwaveMesh);

    // Pooled combat sparks / debris InstancedMesh
    const sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const POOL_COUNT = 64;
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

    // Floating ambient embers InstancedMesh
    const emberGeo = new THREE.OctahedronGeometry(0.032, 0);
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xff9f43,
      transparent: true,
      opacity: 0.85,
    });
    const EMBER_COUNT = 34;
    this.emberInstanced = new THREE.InstancedMesh(emberGeo, emberMat, EMBER_COUNT);
    this.emberInstanced.frustumCulled = false;
    for (let i = 0; i < EMBER_COUNT; i++) {
      const angle = (i / EMBER_COUNT) * Math.PI * 2;
      const radius = 3.2 + (i % 5) * 0.95;
      this.emberSeeds.push({
        x: Math.cos(angle) * radius,
        y: 0.3 + (i % 7) * 0.65,
        z: Math.sin(angle) * radius,
        speed: 0.35 + (i % 4) * 0.14,
        phase: i * 1.1,
      });
    }
    this.scene.add(this.emberInstanced);

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private setupLighting() {
    // Cool twilight sky vs warm earthen ground hemisphere fill
    const hemi = new THREE.HemisphereLight(0x9ec5e8, 0x3b2416, 0.92);
    this.scene.add(hemi);

    // Primary warm directional key light
    const keyLight = new THREE.DirectionalLight(0xffe1b5, 2.3);
    keyLight.position.set(5.5, 11.0, 6.2);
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

    // Cool rim backlight for dramatic silhouette separation
    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.95);
    rimLight.position.set(-6.5, 6.5, -7.0);
    this.scene.add(rimLight);

    // Two subtle warm brazier point lights flanking the river
    const leftFire = new THREE.PointLight(0xff7b29, 3.2, 11, 1.5);
    leftFire.position.set(-3.7, 1.85, 0);
    this.scene.add(leftFire);

    const rightFire = new THREE.PointLight(0xff7b29, 3.2, 11, 1.5);
    rightFire.position.set(3.7, 1.85, 0);
    this.scene.add(rightFire);
  }

  private buildWarAltarAndArena() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Extended dark carved stone courtyard floor (natural perimeter fading into horizon fog)
    const groundGeo = new THREE.CylinderGeometry(28, 30, 0.4, 36);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x15141c,
      roughness: 0.88,
      metalness: 0.12,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -0.22;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Stepped Octagonal Stone Dais beneath the Xiangqi War Table
    const daisMat = new THREE.MeshStandardMaterial({
      color: 0x22202b,
      roughness: 0.78,
      metalness: 0.18,
    });
    const daisLower = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.22, 8.7), daisMat);
    daisLower.position.y = 0.08;
    daisLower.receiveShadow = true;
    this.scene.add(daisLower);

    // Rosewood & bronze-trimmed Xiangqi Altar Table
    const boardW = (BOARD_COLS - 1) * CELL_STEP + 1.18;
    const boardD = (BOARD_ROWS - 1) * CELL_STEP + 1.24;

    const tableBodyMat = new THREE.MeshStandardMaterial({
      color: 0x2a160d,
      roughness: 0.56,
      metalness: 0.22,
    });
    const tableBody = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.32, 0.24, boardD + 0.32), tableBodyMat);
    tableBody.position.y = 0.28;
    tableBody.receiveShadow = true;
    tableBody.castShadow = !this.isSoftwareGl;
    this.scene.add(tableBody);

    // Burnished gold bronze trim rails around the altar
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xc99a3e,
      roughness: 0.28,
      metalness: 0.86,
    });
    const trimLongGeo = new THREE.BoxGeometry(boardW + 0.4, 0.05, 0.06);
    const trimSideGeo = new THREE.BoxGeometry(0.06, 0.05, boardD + 0.4);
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

    // Playable Xiangqi Board Surface
    const { map: boardMap, bumpMap: boardBump } = createXiangqiBoardTexture(maxAniso);
    const boardTopMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: boardMap,
      bumpMap: boardBump,
      bumpScale: 0.008,
      roughness: 0.44,
      metalness: 0.08,
    });
    const boardTop = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardD), boardTopMat);
    boardTop.rotation.x = -Math.PI / 2;
    boardTop.position.y = BOARD_Y;
    boardTop.receiveShadow = true;
    this.scene.add(boardTop);

    // Invisible intersection click hit pads for all 9x10 positions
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

    // 4 Composite Corner Bronze Dragon Braziers (5 parts each, grounded on dais)
    const brazierCoords: [number, number][] = [
      [-3.75, -4.15],
      [3.75, -4.15],
      [-3.75, 4.15],
      [3.75, 4.15],
    ];
    const stoneDarkMat = new THREE.MeshStandardMaterial({ color: 0x262530, roughness: 0.85, metalness: 0.12 });
    const cauldronMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.42, metalness: 0.78 });
    const emberGlowMat = new THREE.MeshBasicMaterial({ color: 0xff6b1a });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffcf56 });

    for (const [bx, bz] of brazierCoords) {
      const g = new THREE.Group();
      g.position.set(bx, 0, bz);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.28, 8), stoneDarkMat);
      base.position.y = 0.14;
      g.add(base);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.75, 10), cauldronMat);
      stem.position.y = 0.65;
      g.add(stem);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.34, 12), cauldronMat);
      bowl.position.y = 1.16;
      g.add(bowl);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.038, 8, 16), bronzeMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 1.32;
      g.add(rim);

      const coal = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), emberGlowMat);
      coal.scale.set(1, 0.45, 1);
      coal.position.y = 1.28;
      g.add(coal);

      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), flameMat);
      flame.scale.set(0.8, 1.75, 0.8);
      flame.position.y = 1.52;
      g.add(flame);
      this.brazierFlames.push(flame);

      this.scene.add(g);
    }

    // Perimeter Imperial Pavilion Pillars & Hanging War Banners (framing distant vista)
    const pillarWoodMat = new THREE.MeshStandardMaterial({ color: 0x451212, roughness: 0.6, metalness: 0.15 });
    const bannerRedMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const bannerBlackMat = new THREE.MeshStandardMaterial({
      color: 0x172538,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });

    const pillarCoords: [number, number, boolean][] = [
      [-6.8, -6.5, false],
      [6.8, -6.5, false],
      [-7.8, 0, true],
      [7.8, 0, true],
      [-6.8, 6.5, true],
      [6.8, 6.5, true],
    ];
    for (const [px, pz, isRedBanner] of pillarCoords) {
      const pg = new THREE.Group();
      pg.position.set(px, 0, pz);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 0.85), stoneDarkMat);
      plinth.position.y = 0.21;
      pg.add(plinth);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 6.8, 12), pillarWoodMat);
      shaft.position.y = 3.8;
      pg.add(shaft);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.05, 8, 16), bronzeMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 5.4;
      pg.add(collar);

      // Hanging war banner flag
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(0.75, 2.3),
        isRedBanner ? bannerRedMat : bannerBlackMat,
      );
      banner.position.set(px > 0 ? -0.58 : 0.58, 3.6, 0);
      banner.rotation.y = px > 0 ? -Math.PI * 0.25 : Math.PI * 0.25;
      pg.add(banner);

      this.scene.add(pg);
    }

    // Distant rocky cliff & ink-mountain silhouette ring around horizon
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x161724,
      roughness: 0.94,
      metalness: 0.04,
    });
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + 0.15;
      const dist = 17.5 + (i % 3) * 2.5;
      const height = 4.2 + (i % 4) * 2.1;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4 + (i % 3), height, 6), mountainMat);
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

  private getStandeeTexture(type: PieceType, side: Side): THREE.CanvasTexture {
    const key = `${side}_${type}`;
    let tex = this.standeeTextures.get(key);
    if (!tex) {
      tex = createHeroStandeeTexture(type, side, this.renderer.capabilities.getMaxAnisotropy());
      this.standeeTextures.set(key, tex);
    }
    return tex;
  }

  private createPieceVisual(piece: Piece, row: number, col: number): PieceVisual {
    const isRed = piece.side === 'red';
    const group = new THREE.Group();
    group.position.copy(this.boardToWorld(row, col, BOARD_Y));

    // 1. Turned beveled lacquer/obsidian chess base
    const baseMat = new THREE.MeshStandardMaterial({
      color: isRed ? 0x6e1818 : 0x161d29,
      roughness: 0.42,
      metalness: 0.18,
    });
    const baseMesh = new THREE.Mesh(this.pieceBaseGeo, baseMat);
    baseMesh.castShadow = !this.isSoftwareGl;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // 2. Burnished metallic faction rim collar
    const rimMat = new THREE.MeshStandardMaterial({
      color: isRed ? 0xeab308 : 0x67e8f9,
      roughness: 0.24,
      metalness: 0.88,
    });
    const rimMesh = new THREE.Mesh(this.pieceRimGeo, rimMat);
    rimMesh.position.y = PIECE_BASE_HEIGHT * 0.72;
    group.add(rimMesh);

    // 3. Flat carved traditional Chinese calligraphy top medallion (always readable!)
    const discTex = this.getDiscTexture(piece.type, piece.side);
    const discMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: discTex,
      roughness: 0.34,
      metalness: 0.08,
    });
    const discMesh = new THREE.Mesh(this.pieceDiscGeo, discMat);
    discMesh.position.y = PIECE_BASE_HEIGHT + 0.004;
    // Rotate calligraphy nicely toward Red player by default
    discMesh.rotation.z = isRed ? 0 : Math.PI;
    group.add(discMesh);

    // 4. Rising 3D Hero Portrait Crest Standee (mounted on pedestal back-center)
    const standeePivot = new THREE.Group();
    standeePivot.position.set(0, PIECE_BASE_HEIGHT + 0.01, 0);

    const frameMat = new THREE.MeshStandardMaterial({
      color: isRed ? 0xd99b26 : 0x475569,
      roughness: 0.26,
      metalness: 0.85,
    });
    const backPlate = new THREE.Mesh(this.standeeBackGeo, frameMat);
    backPlate.position.y = 0.27;
    backPlate.castShadow = !this.isSoftwareGl;
    standeePivot.add(backPlate);

    const standeeTex = this.getStandeeTexture(piece.type, piece.side);
    const portraitMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: standeeTex,
      roughness: 0.32,
      metalness: 0.06,
    });

    const frontFace = new THREE.Mesh(this.standeeFaceGeo, portraitMat);
    frontFace.position.set(0, 0.27, 0.02);
    standeePivot.add(frontFace);

    const backFace = new THREE.Mesh(this.standeeFaceGeo, portraitMat);
    backFace.position.set(0, 0.27, -0.02);
    backFace.rotation.y = Math.PI;
    standeePivot.add(backFace);

    // Crown finial gemstone on top of hero crest (bigger for General / Chariot)
    const finialScale = piece.type === 'general' ? 1.45 : piece.type === 'chariot' ? 1.18 : 0.88;
    const finial = new THREE.Mesh(this.crownFinialGeo, rimMat);
    finial.scale.setScalar(finialScale);
    finial.position.y = 0.56;
    standeePivot.add(finial);

    // Subtle heroic backward tilt for dramatic silhouette
    standeePivot.rotation.x = -0.14;
    group.add(standeePivot);

    // 5. Contact shadow grounding disc
    const shadowMesh = new THREE.Mesh(
      this.contactShadowGeo,
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    shadowMesh.position.y = 0.008;
    group.add(shadowMesh);

    // Dedicated invisible hit proxy for fast raycasting
    const hitMesh = new THREE.Mesh(
      this.hitPadGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.position.y = 0.36;
    hitMesh.userData = { pieceId: piece.id, row, col };
    group.add(hitMesh);

    this.scene.add(group);
    this.hitTargets.push(hitMesh);

    return {
      piece,
      group,
      standeePivot,
      hitMesh,
      baseMat,
      rimMat,
      row,
      col,
      squashScale: new THREE.Vector3(1, 1, 1),
      idlePhase: row * 0.7 + col * 1.1,
    };
  }

  public syncBoard(board: BoardGrid) {
    // Cancel any running animation cleanly before full sync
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
      }
    }

    // Remove captured / missing pieces from scene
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
    // Clear old legal markers
    while (this.legalMarkersGroup.children.length > 0) {
      const child = this.legalMarkersGroup.children[0] as THREE.Mesh;
      this.legalMarkersGroup.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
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
        ? new THREE.RingGeometry(PIECE_BASE_RADIUS * 1.05, PIECE_BASE_RADIUS * 1.32, 24)
        : new THREE.RingGeometry(0.06, 0.145, 20);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: isCapture ? 0xef4444 : 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isCapture ? 0.92 : 0.85,
        depthWrite: false,
      });
      const marker = new THREE.Mesh(geo, mat);
      marker.position.copy(this.boardToWorld(m.to.row, m.to.col, BOARD_Y + 0.02));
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

    let cannonBall: THREE.Mesh | null = null;
    if (intensity === 'cannonBlast' && defender) {
      cannonBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xff6b00 }),
      );
      cannonBall.position.copy(startPos).add(new THREE.Vector3(0, 0.45, 0));
      this.scene.add(cannonBall);
    }

    const isCombat = Boolean(defender);
    const duration = isCombat ? 0.68 : 0.34;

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
      cannonBall,
      onImpact,
      onComplete,
    };
  }

  private cancelActiveAnim() {
    if (!this.activeAnim) return;
    if (this.activeAnim.cannonBall) {
      this.scene.remove(this.activeAnim.cannonBall);
      this.activeAnim.cannonBall.geometry.dispose();
      (this.activeAnim.cannonBall.material as THREE.Material).dispose();
    }
    this.activeAnim = null;
  }

  private spawnBurst(origin: THREE.Vector3, count: number, colorHex: number) {
    let spawned = 0;
    for (let i = 0; i < this.burstPool.length && spawned < count; i++) {
      const p = this.burstPool[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 3.4;
        p.vel.set(Math.cos(angle) * speed, 1.8 + Math.random() * 3.2, Math.sin(angle) * speed);
        p.life = 0;
        p.maxLife = 0.35 + Math.random() * 0.35;
        p.size = 0.75 + Math.random() * 1.1;
        p.color.setHex(spawned % 3 === 0 ? 0xffffff : colorHex);
        spawned++;
      }
    }
  }

  private triggerShockwave(origin: THREE.Vector3, colorHex: number) {
    this.shockwaveMesh.position.set(origin.x, BOARD_Y + 0.04, origin.z);
    (this.shockwaveMesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = 0.95;
    this.shockwaveMesh.scale.setScalar(0.5);
    this.shockwaveMesh.visible = true;
    this.shockwaveLife = 0.001;
  }

  public setTitleMode(enabled: boolean) {
    this.isTitleMode = enabled;
    this.controls.enabled = !enabled;
    if (!enabled) {
      this.applyCameraPreset(this.cameraPreset, true);
    }
  }

  public setPlayerSide(side: Side) {
    this.playerSide = side;
    if (!this.isTitleMode) {
      this.applyCameraPreset(this.cameraPreset, true);
    }
  }

  public applyCameraPreset(preset: CameraPreset, animate = true) {
    this.cameraPreset = preset;
    const zSign = this.playerSide === 'red' ? 1 : -1;

    switch (preset) {
      case 'player':
        this.camGoalPos.set(0, 4.75, 5.15 * zSign);
        this.camGoalTarget.set(0, 0.42, 0.1 * zSign);
        break;
      case 'top':
        this.camGoalPos.set(0, 8.2, 0.55 * zSign);
        this.camGoalTarget.set(0, 0.42, 0);
        break;
      case 'side':
        this.camGoalPos.set(6.4 * zSign, 3.85, 0);
        this.camGoalTarget.set(0, 0.45, 0);
        break;
      case 'arena':
        this.camGoalPos.set(5.4 * zSign, 5.2, 5.8 * zSign);
        this.camGoalTarget.set(0, 0.55, 0);
        break;
    }

    if (animate) {
      this.camTransitionActive = true;
    } else {
      this.camTransitionActive = false;
      this.camera.position.copy(this.camGoalPos);
      this.controls.target.copy(this.camGoalTarget);
      this.controls.update();
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keysHeld.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private handleWindowBlur = () => {
    this.keysHeld.clear();
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.isTitleMode || this.activeAnim) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 8) return; // Was a camera orbit drag, not a click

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
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const animDt = Math.min(rawDt, 0.25);
      const elapsed = this.clock.elapsedTime;

      this.update(dt, animDt, elapsed);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.scheduleAfterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private scheduleAfterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 90);
    }
  }

  private update(dt: number, animDt: number, elapsed: number) {
    // 1. Hitstop ticks in real animDt while sim combat pauses briefly for crisp impact feel
    const inHitstop = this.hitstopTimer > 0;
    if (inHitstop) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - animDt);
    }
    const simAnimDt = inHitstop ? 0 : animDt;

    // 2. Camera framing (Title orbit with right-weighted composition vs Smooth preset damping vs WASD pan)
    if (this.isTitleMode) {
      this.titleAngle += animDt * 0.14;
      const radius = 7.1;
      const desktopOffset = window.innerWidth > 768 ? -1.45 : 0;
      this.camera.position.set(
        Math.sin(this.titleAngle) * radius + desktopOffset * 0.45,
        4.6 + Math.sin(this.titleAngle * 1.4) * 0.24,
        Math.cos(this.titleAngle) * radius,
      );
      this.camera.lookAt(desktopOffset, 0.48, 0.1);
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

      // WASD / Arrow smooth camera pan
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

    // Decaying trauma*trauma camera shake on heavy PK clashes
    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma * 0.22;
      this.camera.position.x += (Math.random() * 2 - 1) * shake;
      this.camera.position.y += (Math.random() * 2 - 1) * shake;
      this.trauma = Math.max(0, this.trauma - animDt * 2.1);
    }

    // 3. Piece standee billboarding toward camera + subtle heroic idle breathing + squash-stretch recovery
    const isOverhead = this.cameraPreset === 'top' && !this.isTitleMode;
    for (const vis of this.pieceMap.values()) {
      const dx = this.camera.position.x - vis.group.position.x;
      const dz = this.camera.position.z - vis.group.position.z;
      const targetYaw = Math.atan2(dx, dz);
      vis.standeePivot.rotation.y = targetYaw;

      const targetPitch = isOverhead ? -0.68 : -0.14;
      vis.standeePivot.rotation.x = THREE.MathUtils.damp(vis.standeePivot.rotation.x, targetPitch, 9, animDt);

      if (!this.activeAnim || (this.activeAnim.attacker !== vis && this.activeAnim.defender !== vis)) {
        const bob = Math.sin(elapsed * 2.2 + vis.idlePhase) * 0.012;
        vis.standeePivot.position.y = PIECE_BASE_HEIGHT + 0.015 + bob;
      }

      vis.squashScale.x = THREE.MathUtils.damp(vis.squashScale.x, 1, 12, animDt);
      vis.squashScale.y = THREE.MathUtils.damp(vis.squashScale.y, 1, 12, animDt);
      vis.squashScale.z = THREE.MathUtils.damp(vis.squashScale.z, 1, 12, animDt);
      vis.group.scale.copy(vis.squashScale);
    }

    // 4. Active PK Move / Capture Choreography (advances in real animDt so Software WebGL matches GPU timing)
    if (this.activeAnim && simAnimDt > 0) {
      const a = this.activeAnim;
      a.elapsed += simAnimDt;
      const t = Math.min(1, a.elapsed / a.duration);

      if (a.defender) {
        const impactT = 0.44;
        if (a.cannonBall) {
          const ballT = Math.min(1, t / impactT);
          _v1.lerpVectors(a.startPos, a.endPos, ballT);
          _v1.y += 0.45 + Math.sin(ballT * Math.PI) * 1.75;
          a.cannonBall.position.copy(_v1);
          a.cannonBall.scale.setScalar(1 + Math.sin(ballT * Math.PI) * 0.4);
          if (t < impactT) {
            a.attacker.group.position.copy(a.startPos);
          } else {
            const glideT = (t - impactT) / (1 - impactT);
            const ease = 1 - Math.pow(1 - glideT, 3);
            a.attacker.group.position.lerpVectors(a.startPos, a.endPos, ease);
          }
        } else {
          const dashT = Math.min(1, t / impactT);
          const easeDash = dashT * dashT * (3 - 2 * dashT);
          a.attacker.group.position.lerpVectors(a.startPos, a.endPos, easeDash);
          a.attacker.group.position.y = BOARD_Y + Math.sin(dashT * Math.PI) * 0.58;
        }

        if (!a.impactFired && t >= impactT) {
          a.impactFired = true;
          if (a.cannonBall) {
            this.scene.remove(a.cannonBall);
            a.cannonBall.geometry.dispose();
            (a.cannonBall.material as THREE.Material).dispose();
            a.cannonBall = null;
          }
          a.attacker.squashScale.set(1.24, 0.78, 1.24);
          a.defender.baseMat.emissive.setHex(0xffffff);
          this.hitstopTimer = this.isSoftwareGl ? 0.03 : 0.055;
          this.trauma = a.intensity === 'checkmate' ? 0.95 : a.intensity === 'cannonBlast' ? 0.8 : 0.62;
          const burstColor = a.move.piece.side === 'red' ? 0xff7b29 : 0x38bdf8;
          this.spawnBurst(_v2.copy(a.endPos).add(_v3.set(0, 0.35, 0)), 26, burstColor);
          this.triggerShockwave(a.endPos, burstColor);
          a.onImpact();
        }

        if (t > impactT) {
          const koT = (t - impactT) / (1 - impactT);
          _v1.subVectors(a.endPos, a.startPos).normalize();
          a.defender.group.position.x = a.endPos.x + _v1.x * koT * 1.15;
          a.defender.group.position.z = a.endPos.z + _v1.z * koT * 1.15;
          a.defender.group.position.y = BOARD_Y + Math.sin(koT * Math.PI) * 0.95 - koT * 0.25;
          a.defender.group.rotation.z = koT * Math.PI * 0.85;
          a.defender.group.rotation.x = koT * Math.PI * 0.55;
          const shrink = Math.max(0.01, 1 - koT * 0.95);
          a.defender.squashScale.setScalar(shrink);
        }
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        a.attacker.group.position.lerpVectors(a.startPos, a.endPos, ease);
        a.attacker.group.position.y = BOARD_Y + Math.sin(t * Math.PI) * 0.42;
        if (!a.impactFired && t >= 0.9) {
          a.impactFired = true;
          a.attacker.squashScale.set(1.16, 0.84, 1.16);
          const puffColor = a.move.piece.side === 'red' ? 0xf59e0b : 0x7dd3fc;
          this.spawnBurst(_v2.copy(a.endPos).add(_v3.set(0, 0.1, 0)), 8, puffColor);
          if (a.intensity === 'check' || a.intensity === 'checkmate') {
            this.trauma = 0.55;
            this.triggerShockwave(a.endPos, 0xef4444);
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

    // 5. Expanding Shockwave Ring
    if (this.shockwaveLife > 0) {
      this.shockwaveLife += animDt;
      const p = this.shockwaveLife / this.shockwaveMaxLife;
      if (p >= 1) {
        this.shockwaveLife = 0;
        this.shockwaveMesh.visible = false;
      } else {
        this.shockwaveMesh.scale.setScalar(0.5 + p * 4.4);
        (this.shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.88;
      }
    }

    // 6. Pooled Burst Particles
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
        p.vel.y *= -0.35;
      }
      const s = p.size * (1 - p.life / p.maxLife);
      _quat.setFromEuler(new THREE.Euler(p.life * 7, p.life * 5, 0));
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

    // 7. Ambient War Altar Embers & Flickering Brazier Flames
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
      fl.scale.set(0.8 * flicker, 1.7 * flicker, 0.8 * flicker);
      fl.rotation.y = elapsed * 2.2 + i;
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.controls.dispose();
    this.pieceBaseGeo.dispose();
    this.pieceRimGeo.dispose();
    this.pieceDiscGeo.dispose();
    this.standeeBackGeo.dispose();
    this.standeeFaceGeo.dispose();
    this.crownFinialGeo.dispose();
    this.contactShadowGeo.dispose();
    this.contactShadowTex.dispose();
    this.hitPadGeo.dispose();

    this.discTextures.forEach((t) => t.dispose());
    this.standeeTextures.forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}
