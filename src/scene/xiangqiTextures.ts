import * as THREE from 'three';
import { getPieceChar, getPieceImageUrl } from '../game/pieceArt';
import type { PieceType, Side } from '../game/types';

/**
 * Generates a sleek Obsidian-Gold & Solid-Vision Yu-Gi-Oh Duel Arena Chinese Chess board texture.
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

  // Base imperial dark obsidian-mahogany border
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#13111c');
  bgGrad.addColorStop(0.5, '#1d1726');
  bgGrad.addColorStop(1, '#100e18');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const padX = 96;
  const padY = 96;
  const gridW = width - padX * 2;
  const gridH = height - padY * 2;
  const stepX = gridW / 8;
  const stepY = gridH / 9;

  // Dual-faction Duel Field playing surface: warm dark bronze-crimson south (Red) vs obsidian-indigo north (Black)
  const fieldGrad = ctx.createLinearGradient(0, padY - 36, 0, padY + gridH + 36);
  fieldGrad.addColorStop(0, '#131d2e');
  fieldGrad.addColorStop(0.42, '#1a2234');
  fieldGrad.addColorStop(0.5, '#131824');
  fieldGrad.addColorStop(0.58, '#2b1819');
  fieldGrad.addColorStop(1, '#261414');
  ctx.fillStyle = fieldGrad;
  ctx.fillRect(padX - 36, padY - 36, gridW + 72, gridH + 72);

  // Subtle geometric Solid-Vision hexagonal / diagonal circuit sheen
  ctx.save();
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.055)';
  ctx.lineWidth = 1.5;
  for (let i = -12; i < 24; i++) {
    ctx.beginPath();
    ctx.moveTo(padX - 36 + i * 64, padY - 36);
    ctx.lineTo(padX - 36 + i * 64 - 260, padY + gridH + 36);
    ctx.stroke();
  }
  ctx.restore();

  // Outer carved gold-and-obsidian duel frame
  ctx.strokeStyle = '#4c3416';
  ctx.lineWidth = 12;
  ctx.strokeRect(padX - 24, padY - 24, gridW + 48, gridH + 48);

  ctx.strokeStyle = '#f2c662';
  ctx.lineWidth = 3.2;
  ctx.strokeRect(padX - 18, padY - 18, gridW + 36, gridH + 36);

  // Chu River / Han Border (楚河 · 汉界) glowing holographic rift between row 4 and row 5
  const riverTop = padY + stepY * 4;
  const riverGrad = ctx.createLinearGradient(padX, riverTop, padX + gridW, riverTop + stepY);
  riverGrad.addColorStop(0, '#0a1929');
  riverGrad.addColorStop(0.28, '#17253d');
  riverGrad.addColorStop(0.5, '#2b1b2e');
  riverGrad.addColorStop(0.72, '#3a161c');
  riverGrad.addColorStop(1, '#1f0e14');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(padX, riverTop, gridW, stepY);

  // Luminous energy currents inside the Chu River rift
  ctx.save();
  for (let w = 0; w < 5; w++) {
    ctx.strokeStyle = w % 2 === 0 ? 'rgba(56, 189, 248, 0.28)' : 'rgba(251, 146, 60, 0.24)';
    ctx.lineWidth = 2.2;
    const wy = riverTop + 14 + w * ((stepY - 28) / 4);
    ctx.beginPath();
    for (let wx = padX; wx <= padX + gridW; wx += 20) {
      const oy = Math.sin(wx * 0.028 + w * 1.4) * 4.5;
      if (wx === padX) ctx.moveTo(wx, wy + oy);
      else ctx.lineTo(wx, wy + oy);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Luminous inlaid metallic-gold Xiangqi Grid Lines
  ctx.save();
  ctx.strokeStyle = 'rgba(234, 189, 92, 0.78)';
  ctx.lineWidth = 3.2;
  ctx.shadowColor = 'rgba(245, 158, 11, 0.35)';
  ctx.shadowBlur = 4;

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
  ctx.restore();

  // Glowing faction Palace Zones (九宫格)
  const drawPalace = (startRow: number, isRedPalace: boolean) => {
    const x1 = padX + 3 * stepX;
    const x2 = padX + 5 * stepX;
    const y1 = padY + startRow * stepY;
    const y2 = padY + (startRow + 2) * stepY;

    ctx.save();
    ctx.fillStyle = isRedPalace ? 'rgba(220, 38, 38, 0.11)' : 'rgba(14, 165, 233, 0.11)';
    ctx.fillRect(x1, y1, x2 - x1, y2 - y1);

    ctx.strokeStyle = isRedPalace ? 'rgba(251, 146, 60, 0.85)' : 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.shadowColor = isRedPalace ? 'rgba(239, 68, 68, 0.55)' : 'rgba(56, 189, 248, 0.55)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.moveTo(x2, y1);
    ctx.lineTo(x1, y2);
    ctx.stroke();
    ctx.restore();
  };
  drawPalace(0, false);
  drawPalace(7, true);

  // Cannon & Soldier summoning star markers (炮位 / 兵位十字花)
  const drawStarMarker = (r: number, c: number) => {
    const cx = padX + c * stepX;
    const cy = padY + r * stepY;
    const d = 8;
    const arm = 14;
    ctx.strokeStyle = r < 5 ? 'rgba(125, 211, 252, 0.72)' : 'rgba(253, 224, 71, 0.72)';
    ctx.lineWidth = 2.6;

    const corners: [number, number][] = [];
    if (c > 0) corners.push([-1, -1], [-1, 1]);
    if (c < 8) corners.push([1, -1], [1, 1]);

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

  // Luminous holographic "楚 河 · 汉 界" inscription
  ctx.save();
  ctx.font = '900 46px "Noto Serif SC", "Songti SC", "KaiTi", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef08a';
  ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
  ctx.shadowBlur = 14;
  ctx.fillText('楚 河', padX + gridW * 0.34, riverTop + stepY * 0.52);
  ctx.shadowColor = 'rgba(249, 115, 22, 0.85)';
  ctx.fillText('汉 界', padX + gridW * 0.66, riverTop + stepY * 0.52);
  ctx.restore();

  // Corner duel energy nodes
  const rivets = [
    [38, 38],
    [width - 38, 38],
    [38, height - 38],
    [width - 38, height - 38],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(rx, ry, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  // Engraved metallic panel bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 360; i++) {
    const shade = 114 + ((i * 29) % 28);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect((i * 73) % 512, 0, 2, 512);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

/**
 * Creates a crisp metallic Duel Disk medallion texture for the top of each piece pedestal.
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

  const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 126);
  if (isRed) {
    grad.addColorStop(0, '#4f1214');
    grad.addColorStop(0.68, '#280a0c');
    grad.addColorStop(1, '#120507');
  } else {
    grad.addColorStop(0, '#10263b');
    grad.addColorStop(0.68, '#0b1422');
    grad.addColorStop(1, '#060910');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Outer duel ring + arcane ticks
  ctx.strokeStyle = isRed ? '#facc15' : '#38bdf8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 110, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = isRed ? 'rgba(249, 115, 22, 0.85)' : 'rgba(139, 92, 246, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  // Cardinal energy notches
  ctx.strokeStyle = isRed ? '#fde68a' : '#bae6fd';
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 95, cy + Math.sin(a) * 95);
    ctx.lineTo(cx + Math.cos(a) * 109, cy + Math.sin(a) * 109);
    ctx.stroke();
  }

  // Crisp glowing traditional Chinese chess character (always legible from overhead!)
  const char = getPieceChar(type, side);
  ctx.font = '900 120px "Noto Serif SC", "Songti SC", "KaiTi", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isRed ? '#fef3c7' : '#e0f2fe';
  ctx.shadowColor = isRed ? 'rgba(239, 68, 68, 0.95)' : 'rgba(56, 189, 248, 0.95)';
  ctx.shadowBlur = 14;
  ctx.fillText(char, cx, cy + 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a glowing Yu-Gi-Oh Arcane Summoning Magic Circle texture placed beneath each monster pedestal.
 */
export function createSummonRuneTexture(side: Side, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const isRed = side === 'red';

  const primary = isRed ? '#fb923c' : '#38bdf8';
  const bright = isRed ? '#fef08a' : '#c4b5fd';

  ctx.clearRect(0, 0, size, size);

  // Outer luminous ring
  ctx.strokeStyle = primary;
  ctx.lineWidth = 4.5;
  ctx.shadowColor = primary;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.stroke();

  // Dashed runic inner ring
  ctx.save();
  ctx.setLineDash([12, 8]);
  ctx.strokeStyle = bright;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Hexagram / duel star geometry
  ctx.strokeStyle = isRed ? 'rgba(251, 191, 36, 0.55)' : 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 2.2;
  for (let offset = 0; offset < 2; offset++) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * Math.PI * 2 + (offset * Math.PI) / 3;
      const px = cx + Math.cos(a) * 96;
      const py = cy + Math.sin(a) * 96;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 12 radial glyph pips
  ctx.fillStyle = bright;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 106, cy + Math.sin(a) * 106, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Creates a crisp compact front pedestal rank badge (帅/将/车/马/炮/相/仕/兵) so rank is readable at low angles.
 */
export function createRankBadgeTexture(
  type: PieceType,
  side: Side,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const isRed = side === 'red';
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Hexagonal / circular crest badge
  const grad = ctx.createRadialGradient(cx, cy - 10, 6, cx, cy, 56);
  if (isRed) {
    grad.addColorStop(0, '#b91c1c');
    grad.addColorStop(1, '#450a0a');
  } else {
    grad.addColorStop(0, '#0c4a6e');
    grad.addColorStop(1, '#08111f');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isRed ? '#facc15' : '#7dd3fc';
  ctx.lineWidth = 6;
  ctx.stroke();

  const char = getPieceChar(type, side);
  ctx.font = '900 66px "Noto Serif SC", "Songti SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isRed ? '#fef9c3' : '#e0f2fe';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 6;
  ctx.fillText(char, cx, cy + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface MonsterProjectionTextures {
  colorTex: THREE.CanvasTexture;
  auraTex: THREE.CanvasTexture;
}

/**
 * Loads the transparent-background Nano Banana 3 Yu-Gi-Oh Duel Monster cutout PNG and generates:
 *  - `colorTex`: Full-color high-definition transparent figure texture (ZERO square box!)
 *  - `auraTex`: Matching silhouette Solid-Vision holographic energy glow rim texture
 */
export function createMonsterProjectionTextures(
  type: PieceType,
  side: Side,
  maxAnisotropy: number,
  onReady?: () => void,
): MonsterProjectionTextures {
  const size = 768;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const colorCtx = colorCanvas.getContext('2d')!;

  const auraCanvas = document.createElement('canvas');
  auraCanvas.width = 384;
  auraCanvas.height = 384;
  const auraCtx = auraCanvas.getContext('2d')!;

  const isRed = side === 'red';
  const char = getPieceChar(type, side);

  // Subtle holographic summoning emblem placeholder until PNG finishes decoding
  colorCtx.clearRect(0, 0, size, size);
  const phGrad = colorCtx.createRadialGradient(size / 2, size * 0.52, 24, size / 2, size * 0.52, size * 0.34);
  phGrad.addColorStop(0, isRed ? 'rgba(251, 146, 60, 0.72)' : 'rgba(56, 189, 248, 0.72)');
  phGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  colorCtx.fillStyle = phGrad;
  colorCtx.beginPath();
  colorCtx.arc(size / 2, size * 0.52, size * 0.34, 0, Math.PI * 2);
  colorCtx.fill();
  colorCtx.font = '900 180px "Noto Serif SC", "Songti SC", serif';
  colorCtx.textAlign = 'center';
  colorCtx.textBaseline = 'middle';
  colorCtx.fillStyle = isRed ? '#fef08a' : '#e0f2fe';
  colorCtx.fillText(char, size / 2, size * 0.52);

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = maxAnisotropy;

  const auraTex = new THREE.CanvasTexture(auraCanvas);
  auraTex.colorSpace = THREE.SRGBColorSpace;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    // 1. Crisp full-color transparent figure with slight anime contrast punch
    colorCtx.clearRect(0, 0, size, size);
    colorCtx.save();
    colorCtx.filter = isRed
      ? 'contrast(1.06) saturate(1.08)'
      : 'contrast(1.07) saturate(1.06)';
    colorCtx.drawImage(img, 0, 0, size, size);
    colorCtx.restore();
    colorTex.needsUpdate = true;

    // 2. Build glowing silhouette aura mask for Solid Vision holographic backing layer!
    auraCtx.clearRect(0, 0, 384, 384);
    auraCtx.save();
    auraCtx.shadowColor = isRed ? '#ff6b1a' : '#38bdf8';
    auraCtx.shadowBlur = 22;
    // Draw tinted silhouette several times to produce vibrant uniform rim halo
    auraCtx.drawImage(img, 0, 0, 384, 384);
    auraCtx.globalCompositeOperation = 'source-in';
    const auraGrad = auraCtx.createLinearGradient(0, 0, 0, 384);
    if (isRed) {
      auraGrad.addColorStop(0, '#fde047');
      auraGrad.addColorStop(0.55, '#f97316');
      auraGrad.addColorStop(1, '#dc2626');
    } else {
      auraGrad.addColorStop(0, '#7dd3fc');
      auraGrad.addColorStop(0.55, '#38bdf8');
      auraGrad.addColorStop(1, '#7c3aed');
    }
    auraCtx.fillStyle = auraGrad;
    auraCtx.fillRect(0, 0, 384, 384);
    auraCtx.restore();

    // Add outer soft luminous bloom pass around the silhouette
    const bloomCanvas = document.createElement('canvas');
    bloomCanvas.width = 384;
    bloomCanvas.height = 384;
    const bCtx = bloomCanvas.getContext('2d')!;
    bCtx.filter = 'blur(10px)';
    bCtx.drawImage(auraCanvas, 0, 0);
    auraCtx.save();
    auraCtx.globalCompositeOperation = 'lighter';
    auraCtx.drawImage(bloomCanvas, 0, 0);
    auraCtx.restore();

    auraTex.needsUpdate = true;
    onReady?.();
  };
  img.src = getPieceImageUrl(type, side);

  return { colorTex, auraTex };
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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}
