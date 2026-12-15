import type { Difficulty, PieceType, Side } from '../types';

export const RED = 0;
export const BLACK = 1;

export const RED_TAG = 8;
export const BLACK_TAG = 16;

export const PT_GENERAL = 0;
export const PT_ADVISOR = 1;
export const PT_ELEPHANT = 2;
export const PT_HORSE = 3;
export const PT_CHARIOT = 4;
export const PT_CANNON = 5;
export const PT_SOLDIER = 6;

export const PIECE_EMPTY = 0;
export const RED_GENERAL = RED_TAG | PT_GENERAL;
export const RED_ADVISOR = RED_TAG | PT_ADVISOR;
export const RED_ELEPHANT = RED_TAG | PT_ELEPHANT;
export const RED_HORSE = RED_TAG | PT_HORSE;
export const RED_CHARIOT = RED_TAG | PT_CHARIOT;
export const RED_CANNON = RED_TAG | PT_CANNON;
export const RED_SOLDIER = RED_TAG | PT_SOLDIER;

export const BLACK_GENERAL = BLACK_TAG | PT_GENERAL;
export const BLACK_ADVISOR = BLACK_TAG | PT_ADVISOR;
export const BLACK_ELEPHANT = BLACK_TAG | PT_ELEPHANT;
export const BLACK_HORSE = BLACK_TAG | PT_HORSE;
export const BLACK_CHARIOT = BLACK_TAG | PT_CHARIOT;
export const BLACK_CANNON = BLACK_TAG | PT_CANNON;
export const BLACK_SOLDIER = BLACK_TAG | PT_SOLDIER;

export const MAX_PLY = 64;
export const MAX_MOVES_PER_PLY = 128;
export const MATE_SCORE = 30000;
export const MATE_BOUND = 29000;
export const INF_SCORE = 31000;

export const PHASE_MAX = 32;
export const PHASE_WEIGHTS = new Int8Array([0, 0, 0, 2, 4, 2, 0]);

// Base material values for SEE, MVV-LVA, and delta pruning
export const BASE_PIECE_VALUE = new Int16Array([
  20000, // general
  220,   // advisor
  220,   // elephant
  450,   // horse
  980,   // chariot
  465,   // cannon
  140,   // soldier
]);

export const PIECE_TYPE_TO_PT: Record<PieceType, number> = {
  general: PT_GENERAL,
  advisor: PT_ADVISOR,
  elephant: PT_ELEPHANT,
  horse: PT_HORSE,
  chariot: PT_CHARIOT,
  cannon: PT_CANNON,
  soldier: PT_SOLDIER,
};

export const PT_TO_PIECE_TYPE: readonly PieceType[] = [
  'general',
  'advisor',
  'elephant',
  'horse',
  'chariot',
  'cannon',
  'soldier',
];

export function sideToIndex(side: Side): number {
  return side === 'red' ? RED : BLACK;
}

export function sideTag(sideIdx: number): number {
  return sideIdx === RED ? RED_TAG : BLACK_TAG;
}

export function toSquare(row: number, col: number): number {
  return ((row + 3) << 4) | (col + 3);
}

export function squareRow(sq: number): number {
  return (sq >> 4) - 3;
}

export function squareCol(sq: number): number {
  return (sq & 15) - 3;
}

export function encodeMove(from: number, to: number): number {
  return (from << 8) | to;
}

export function moveFrom(move: number): number {
  return (move >> 8) & 255;
}

export function moveTo(move: number): number {
  return move & 255;
}

// 16x16 mailbox geometry tables (rows 3..12, cols 3..11)
// River boundary is exact bit 7 (0x80): y <= 7 is Black half, y >= 8 is Red half
export const IN_BOARD = new Uint8Array(256);
export const IN_PALACE = new Uint8Array(256);
export const FLIP_SQ = new Uint8Array(256);
export const MIRROR_SQ = new Uint8Array(256);

for (let y = 3; y <= 12; y++) {
  for (let x = 3; x <= 11; x++) {
    const sq = (y << 4) | x;
    IN_BOARD[sq] = 1;
    if (x >= 6 && x <= 8 && (y <= 5 || y >= 10)) {
      IN_PALACE[sq] = 1;
    }
    FLIP_SQ[sq] = ((15 - y) << 4) | x;
    MIRROR_SQ[sq] = (y << 4) | (14 - x);
  }
}

export function mirrorMove(move: number): number {
  return (MIRROR_SQ[(move >> 8) & 255] << 8) | MIRROR_SQ[move & 255];
}

// Orthogonal deltas: up, down, left, right
export const ORTHO_DELTAS = new Int8Array([-16, 16, -1, 1]);
export const ADVISOR_DELTAS = new Int8Array([-17, -15, 15, 17]);
export const ELEPHANT_DELTAS = new Int8Array([-34, -30, 30, 34]);
export const ELEPHANT_EYES = new Int8Array([-17, -15, 15, 17]);
export const HORSE_DELTAS = new Int8Array([-33, -31, 31, 33, -18, 14, -14, 18]);
export const HORSE_LEGS = new Int8Array([-16, -16, 16, 16, -1, -1, 1, 1]);

// Deterministic 64-bit Zobrist keys (split into two Uint32 halves for zero-BigInt speed)
// Indexed by pieceCode (0..23) * 256 + sq (0..255)
export const ZOBRIST_HI = new Uint32Array(24 * 256);
export const ZOBRIST_LO = new Uint32Array(24 * 256);
export let ZOBRIST_SIDE_HI = 0;
export let ZOBRIST_SIDE_LO = 0;

(function initZobrist() {
  let state = 0x9e3779b9;
  const nextU32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1) >>> 0;
    z ^= (z + Math.imul(z ^ (z >>> 7), z | 61)) >>> 0;
    return (z ^ (z >>> 14)) >>> 0;
  };

  for (let p = 8; p <= 22; p++) {
    if (p === 15) continue;
    for (let sq = 0; sq < 256; sq++) {
      if (!IN_BOARD[sq]) continue;
      const idx = (p << 8) | sq;
      ZOBRIST_HI[idx] = nextU32();
      ZOBRIST_LO[idx] = nextU32();
    }
  }
  ZOBRIST_SIDE_HI = nextU32();
  ZOBRIST_SIDE_LO = nextU32();
})();

export interface DifficultyConfig {
  maxDepth: number;
  timeBudgetMs: number;
  hardTimeLimitMs: number;
  maxBookPly: number;
  bookRandomness: number; // 0 = top move only, 1 = weighted variety
  multiPvMargin: number;  // cp window for controlled variety on lower tiers
  useFullPruning: boolean;
  softmaxTemp?: number;   // temperature (cp) for human-like candidate sampling
  blunderChance?: number; // probability of picking a softer non-suicidal move on beginner tiers
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: {
    maxDepth: 4,
    timeBudgetMs: 90,
    hardTimeLimitMs: 150,
    maxBookPly: 2,
    bookRandomness: 1.0,
    multiPvMargin: 50,
    useFullPruning: false,
  },
  normal: {
    maxDepth: 10,
    timeBudgetMs: 450,
    hardTimeLimitMs: 750,
    maxBookPly: 10,
    bookRandomness: 0.75,
    multiPvMargin: 0,
    useFullPruning: true,
  },
  hard: {
    maxDepth: 18,
    timeBudgetMs: 1350,
    hardTimeLimitMs: 2100,
    maxBookPly: 16,
    bookRandomness: 0.35,
    multiPvMargin: 0,
    useFullPruning: true,
  },
};
