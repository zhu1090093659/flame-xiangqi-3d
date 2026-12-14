import type { BoardPos, Move } from '../game/types';
import { BOARD_COLS, BOARD_ROWS } from '../game/xiangqiRules';

export const CELL_STEP = 0.62;
export const BOARD_Y = 0.42;

export const DEFAULT_MONSTER_OPACITY = 0.68;
export const MIN_MONSTER_OPACITY = 0.2;
export const MAX_MONSTER_OPACITY = 1.0;
export const MONSTER_OPACITY_PRESETS = [0.68, 0.42, 0.22, 1.0] as const;
export const MONSTER_OPACITY_STORAGE_KEY = 'flame_xiangqi_monster_opacity_v1';

export function boardToWorldXZ(row: number, col: number): { x: number; z: number } {
  return {
    x: (col - 4) * CELL_STEP,
    z: (row - 4.5) * CELL_STEP,
  };
}

export function clampDragWorldXZ(x: number, z: number): { x: number; z: number } {
  const minX = -4 * CELL_STEP - CELL_STEP * 0.85;
  const maxX = 4 * CELL_STEP + CELL_STEP * 0.85;
  const minZ = -4.5 * CELL_STEP - CELL_STEP * 0.85;
  const maxZ = 4.5 * CELL_STEP + CELL_STEP * 0.85;
  return {
    x: Math.max(minX, Math.min(maxX, x)),
    z: Math.max(minZ, Math.min(maxZ, z)),
  };
}

export function worldXZToNearestSquare(x: number, z: number): { pos: BoardPos; dist: number } | null {
  const col = Math.round(x / CELL_STEP + 4);
  const row = Math.round(z / CELL_STEP + 4.5);
  if (row < 0 || row >= BOARD_ROWS || col < 0 || col >= BOARD_COLS) {
    return null;
  }
  const center = boardToWorldXZ(row, col);
  return {
    pos: { row, col },
    dist: Math.hypot(x - center.x, z - center.z),
  };
}

/**
 * Resolves which legal move a dragged piece should snap to based on its projected XZ position.
 *
 * Strategy:
 * 1. If the nearest board intersection is a legal destination and pointer is within 0.62 * CELL_STEP,
 *    snap cleanly to it (generous for touch and board edges).
 * 2. Otherwise only snap if within 0.46 * CELL_STEP of a legal destination (prevents accidental snaps
 *    when the player intentionally drops over a nearby illegal square or returns to origin).
 */
export function findSnapDragMove(
  worldX: number,
  worldZ: number,
  legalMoves: readonly Move[],
): Move | null {
  if (legalMoves.length === 0) return null;

  const nearest = worldXZToNearestSquare(worldX, worldZ);
  if (nearest && nearest.dist <= CELL_STEP * 0.62) {
    const direct = legalMoves.find(
      (m) => m.to.row === nearest.pos.row && m.to.col === nearest.pos.col,
    );
    if (direct) return direct;
  }

  let bestMove: Move | null = null;
  let bestDist = CELL_STEP * 0.46;
  for (const move of legalMoves) {
    const center = boardToWorldXZ(move.to.row, move.to.col);
    const d = Math.hypot(worldX - center.x, worldZ - center.z);
    if (d <= bestDist) {
      bestDist = d;
      bestMove = move;
    }
  }
  return bestMove;
}

export function clampMonsterOpacity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MONSTER_OPACITY;
  const clamped = Math.max(MIN_MONSTER_OPACITY, Math.min(MAX_MONSTER_OPACITY, value));
  return Math.round(clamped * 100) / 100;
}

export function loadSavedMonsterOpacity(): number {
  if (typeof window === 'undefined') return DEFAULT_MONSTER_OPACITY;
  try {
    const raw = window.localStorage.getItem(MONSTER_OPACITY_STORAGE_KEY);
    if (raw === null) return DEFAULT_MONSTER_OPACITY;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_MONSTER_OPACITY;
    return clampMonsterOpacity(parsed);
  } catch {
    return DEFAULT_MONSTER_OPACITY;
  }
}

export function saveMonsterOpacity(value: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MONSTER_OPACITY_STORAGE_KEY, String(clampMonsterOpacity(value)));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function cycleMonsterOpacity(current: number): number {
  const normalized = clampMonsterOpacity(current);
  const idx = MONSTER_OPACITY_PRESETS.findIndex((preset) => Math.abs(preset - normalized) < 0.03);
  if (idx >= 0) {
    return MONSTER_OPACITY_PRESETS[(idx + 1) % MONSTER_OPACITY_PRESETS.length];
  }
  // If coming from a custom slider value, step down to the next lower preset, or wrap to 1.0
  const descending = [0.68, 0.42, 0.22];
  for (const preset of descending) {
    if (normalized > preset + 0.03) return preset;
  }
  return 1.0;
}

export function formatMonsterOpacityLabel(opacity: number): string {
  const clamped = clampMonsterOpacity(opacity);
  const pct = Math.round(clamped * 100);
  if (pct >= 98) return '实体 100%';
  if (pct <= 28) return `微影 ${pct}%`;
  if (pct <= 52) return `轻透 ${pct}%`;
  return `透视 ${pct}%`;
}

export function computeEffectiveMonsterOpacity(
  baseOpacity: number,
  state: {
    isSelected?: boolean;
    isHovered?: boolean;
    isDragging?: boolean;
    isCombating?: boolean;
  },
): number {
  const base = clampMonsterOpacity(baseOpacity);
  if (base >= 0.99) return 1;
  let boost = 0;
  if (state.isCombating) boost = Math.max(boost, 0.28);
  if (state.isDragging) boost = Math.max(boost, 0.24);
  if (state.isSelected) boost = Math.max(boost, 0.2);
  if (state.isHovered) boost = Math.max(boost, 0.14);
  return Math.min(0.96, Math.round((base + boost) * 1000) / 1000);
}
