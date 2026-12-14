import * as THREE from 'three';
import { PIECE_ARCHETYPES, getPieceChar } from '../game/pieceArt';
import type { PieceType, Side } from '../game/types';

/**
 * Generates a crisp 2048x2048 Chinese Chess (Xiangqi) rosewood & inlaid-gold board CanvasTexture.
 */
export function createXiangqiBoardTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const width = 1024;
  const height = 1152;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base imperial dark sandalwood / mahogany lacquer gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#3a2216');
  bgGrad.addColorStop(0.5, '#4b2d1d');
  bgGrad.addColorStop(1, '#311c12');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle wood grain fibers
  ctx.save();
  for (let i = 0; i < 180; i++) {
    const x = (i / 180) * width;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(20, 10, 5, 0.14)' : 'rgba(130, 82, 46, 0.08)';
    ctx.lineWidth = 2 + (i % 4);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + Math.sin(i) * 18, height * 0.33, x - Math.cos(i) * 18, height * 0.66, x, height);
    ctx.stroke();
  }
  ctx.restore();

  // Warm parchment-amber inner playing field with soft vignette
  const padX = 96;
  const padY = 96;
  const gridW = width - padX * 2;
  const gridH = height - padY * 2;
  const stepX = gridW / 8;
  const stepY = gridH / 9;

  const fieldGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    60,
    width * 0.5,
    height * 0.5,
    width * 0.68,
  );
  fieldGrad.addColorStop(0, '#c89b62');
  fieldGrad.addColorStop(0.68, '#a67742');
  fieldGrad.addColorStop(1, '#7c532a');
  ctx.fillStyle = fieldGrad;
  ctx.fillRect(padX - 36, padY - 36, gridW + 72, gridH + 72);

  // Subtle weathered ink patina inside the field
  ctx.fillStyle = 'rgba(38, 22, 10, 0.08)';
  for (let i = 0; i < 65; i++) {
    const rx = padX + ((i * 197) % gridW);
    const ry = padY + ((i * 271) % gridH);
    const rr = 14 + (i % 30);
    ctx.beginPath();
    ctx.arc(rx, ry, rr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer carved bronze frame around playing field
  ctx.strokeStyle = '#3b1e0e';
  ctx.lineWidth = 10;
  ctx.strokeRect(padX - 24, padY - 24, gridW + 48, gridH + 48);

  ctx.strokeStyle = '#e5be6b';
  ctx.lineWidth = 3;
  ctx.strokeRect(padX - 18, padY - 18, gridW + 36, gridH + 36);

  // Chu River / Han Border (楚河 · 汉界) band between row 4 and row 5
  const riverTop = padY + stepY * 4;
  const riverGrad = ctx.createLinearGradient(padX, riverTop, padX + gridW, riverTop + stepY);
  riverGrad.addColorStop(0, '#1e2c35');
  riverGrad.addColorStop(0.5, '#2b404d');
  riverGrad.addColorStop(1, '#1e2c35');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(padX, riverTop, gridW, stepY);

  // Shimmering gold-and-mist water ripples inside the river
  ctx.save();
  ctx.strokeStyle = 'rgba(186, 226, 238, 0.22)';
  ctx.lineWidth = 2;
  for (let w = 0; w < 5; w++) {
    const wy = riverTop + 14 + w * ((stepY - 28) / 4);
    ctx.beginPath();
    for (let wx = padX; wx <= padX + gridW; wx += 24) {
      const oy = Math.sin(wx * 0.025 + w * 1.3) * 4;
      if (wx === padX) ctx.moveTo(wx, wy + oy);
      else ctx.lineTo(wx, wy + oy);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Grid lines (deep ink with subtle highlight)
  ctx.strokeStyle = '#261409';
  ctx.lineWidth = 3.5;

  // 10 horizontal lines
  for (let r = 0; r < 10; r++) {
    const y = padY + r * stepY;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(padX + gridW, y);
    ctx.stroke();
  }

  // 9 vertical lines (inner 7 stop at the river bank)
  for (let c = 0; c < 9; c++) {
    const x = padX + c * stepX;
    if (c === 0 || c === 8) {
      ctx.beginPath();
      ctx.moveTo(x, padY);
      ctx.lineTo(x, padY + gridH);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(x, padY);
      ctx.lineTo(x, riverTop);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x, riverTop + stepY);
      ctx.lineTo(x, padY + gridH);
      ctx.stroke();
    }
  }

  // Palace diagonal crosses (九宫格)
  const drawPalace = (startRow: number) => {
    const x1 = padX + 3 * stepX;
    const x2 = padX + 5 * stepX;
    const y1 = padY + startRow * stepY;
    const y2 = padY + (startRow + 2) * stepY;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.moveTo(x2, y1);
    ctx.lineTo(x1, y2);
    ctx.stroke();
  };
  drawPalace(0);
  drawPalace(7);

  // Cannon & Soldier star markers (炮位 / 兵位十字花)
  const drawStarMarker = (r: number, c: number) => {
    const cx = padX + c * stepX;
    const cy = padY + r * stepY;
    const d = 8;
    const arm = 14;
    ctx.strokeStyle = '#261409';
    ctx.lineWidth = 2.6;

    const corners: [number, number][] = [];
    if (c > 0) {
      corners.push([-1, -1], [-1, 1]);
    }
    if (c < 8) {
      corners.push([1, -1], [1, 1]);
    }
    for (const [sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * d, cy + sy * (d + arm));
      ctx.lineTo(cx + sx * d, cy + sy * d);
      ctx.lineTo(cx + sx * (d + arm), cy + sy * d);
      ctx.stroke();
    }
  };

  [
    [2, 1],
    [2, 7],
    [7, 1],
    [7, 7],
    [3, 0],
    [3, 2],
    [3, 4],
    [3, 6],
    [3, 8],
    [6, 0],
    [6, 2],
    [6, 4],
    [6, 6],
    [6, 8],
  ].forEach(([r, c]) => drawStarMarker(r, c));

  // Calligraphic "楚河" & "汉界" positioned cleanly in open gaps between soldiers
  ctx.save();
  ctx.font = '700 46px "Noto Serif SC", "Songti SC", "KaiTi", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5d78e';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 8;
  ctx.fillText('楚 河', padX + gridW * 0.36, riverTop + stepY * 0.52);
  ctx.fillText('汉 界', padX + gridW * 0.64, riverTop + stepY * 0.52);
  ctx.restore();

  // Golden brass corner rivets
  const rivets = [
    [36, 36],
    [width - 36, 36],
    [36, height - 36],
    [width - 36, height - 36],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = '#d4a64a';
    ctx.beginPath();
    ctx.arc(rx, ry, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5c3c11';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  // Grayscale bump map for subtle engraved lines & grain
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 400; i++) {
    const shade = 112 + ((i * 29) % 32);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect((i * 73) % 512, 0, 2, 512);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

/**
 * Creates a crisp traditional carved Chinese calligraphy disc texture for the flat top of each piece base.
 */
export function createPieceDiscTexture(
  type: PieceType,
  side: Side,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const isRed = side === 'red';
  const cx = size / 2;
  const cy = size / 2;

  // Carved jade/lacquer background
  const grad = ctx.createRadialGradient(cx - 24, cy - 28, 12, cx, cy, 124);
  if (isRed) {
    grad.addColorStop(0, '#f8e6c4');
    grad.addColorStop(0.7, '#d8b47c');
    grad.addColorStop(1, '#8c5328');
  } else {
    grad.addColorStop(0, '#2a3442');
    grad.addColorStop(0.7, '#141a24');
    grad.addColorStop(1, '#080b10');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Double engraved concentric rings
  ctx.strokeStyle = isRed ? '#b31b1b' : '#64c5d8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = isRed ? '#d49a3a' : '#a8c2cf';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  // Traditional bold Chinese rank calligraphy
  const char = getPieceChar(type, side);
  ctx.font = '900 124px "Noto Serif SC", "Songti SC", "KaiTi", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isRed ? '#9e1116' : '#d8f3fa';
  ctx.shadowColor = isRed ? 'rgba(255, 224, 155, 0.45)' : 'rgba(56, 189, 248, 0.45)';
  ctx.shadowBlur = 6;
  ctx.fillText(char, cx, cy + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Creates a live CanvasTexture for the 3D hero standee crest on top of each piece.
 * Draws an immediate crisp painted emblem first, then upgrades seamlessly once the generated portrait loads.
 */
export function createHeroStandeeTexture(
  type: PieceType,
  side: Side,
  maxAnisotropy: number,
  onReady?: () => void,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const isRed = side === 'red';
  const char = getPieceChar(type, side);
  const meta = PIECE_ARCHETYPES[type];

  const drawFrameAndSeal = () => {
    // Bottom scrim for legibility
    const scrim = ctx.createLinearGradient(0, size * 0.64, 0, size);
    scrim.addColorStop(0, 'rgba(8, 8, 12, 0)');
    scrim.addColorStop(1, isRed ? 'rgba(42, 8, 8, 0.92)' : 'rgba(6, 16, 26, 0.94)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, size * 0.62, size, size * 0.38);

    // Ornate faction inner border
    ctx.strokeStyle = isRed ? '#f0be5b' : '#7dd3fc';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, size - 20, size - 20);

    ctx.strokeStyle = isRed ? '#991b1b' : '#1e3a5f';
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, size - 48, size - 48);

    // Bottom hero rank nameplate
    ctx.font = '700 32px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isRed ? '#fde68a' : '#bae6fd';
    ctx.shadowColor = 'rgba(0,0,0,0.95)';
    ctx.shadowBlur = 8;
    const label = isRed ? meta.redHeroName : meta.blackHeroName;
    ctx.fillText(label, size * 0.5, size - 42);

    // Top-right calligraphy seal medallion (帅/将 etc.)
    const sx = size - 78;
    const sy = 78;
    ctx.shadowBlur = 10;
    ctx.fillStyle = isRed ? '#991b1b' : '#0f172a';
    ctx.beginPath();
    ctx.arc(sx, sy, 52, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isRed ? '#fcd34d' : '#7dd3fc';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.font = '900 58px "Noto Serif SC", "Songti SC", serif';
    ctx.fillStyle = isRed ? '#fef3c7' : '#e0f2fe';
    ctx.shadowBlur = 0;
    ctx.fillText(char, sx, sy + 4);
  };

  // Immediate fallback background before image load completes
  const grad = ctx.createRadialGradient(256, 210, 20, 256, 256, 300);
  if (isRed) {
    grad.addColorStop(0, '#7f1d1d');
    grad.addColorStop(1, '#1a0909');
  } else {
    grad.addColorStop(0, '#0f3047');
    grad.addColorStop(1, '#070b14');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  drawFrameAndSeal();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  // Load generated hero portrait asynchronously & apply faction color grading
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    if (!isRed) {
      // Cool obsidian-jade / moonlit thunder color grade for Black faction
      ctx.filter = 'hue-rotate(188deg) saturate(0.92) contrast(1.1) brightness(0.94)';
    } else {
      ctx.filter = 'saturate(1.12) contrast(1.06)';
    }
    ctx.drawImage(img, 0, 0, size, size);
    ctx.restore();

    if (!isRed) {
      // Subtle cyan-steel edge vignette to cement Black team identity
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = 'rgba(22, 78, 99, 0.24)';
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
    }

    drawFrameAndSeal();
    texture.needsUpdate = true;
    onReady?.();
  };
  img.src = meta.imageUrl;

  return texture;
}

/**
 * Generates a soft radial contact shadow disc texture for grounded pieces.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}
