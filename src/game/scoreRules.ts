import type { Difficulty, PieceType, Side } from './types';

export const MOVE_BASE_SCORE = 10;
export const CHECK_BONUS_SCORE = 25;

export const PIECE_CAPTURE_SCORE: Record<PieceType, number> = {
  general: 150,
  chariot: 90,
  cannon: 55,
  horse: 50,
  elephant: 30,
  advisor: 30,
  soldier: 20,
};

export const DIFFICULTY_MULTIPLIER: Record<Difficulty, number> = {
  easy: 1.0,
  normal: 1.5,
  hard: 2.0,
};

/**
 * Anti-smurfing score multiplier tied directly to actual backend AI skill level (1..20).
 * Lv 1 = 0.80x, Lv 4 = 1.00x, Lv 9 = 1.50x, Lv 14 = 2.15x, Lv 18 = 2.80x, Lv 20 = 3.20x.
 */
const SKILL_LEVEL_MULTIPLIERS: readonly number[] = [
  0.8, 0.86, 0.93, 1.0, 1.08, 1.18, 1.28, 1.39, 1.5, 1.62,
  1.75, 1.88, 2.02, 2.16, 2.32, 2.48, 2.64, 2.82, 3.0, 3.2,
];

export function getSkillLevelMultiplier(aiLevel: number): number {
  if (!Number.isFinite(aiLevel)) return 1.5;
  const idx = Math.max(1, Math.min(20, Math.round(aiLevel))) - 1;
  return SKILL_LEVEL_MULTIPLIERS[idx] ?? 1.5;
}

export function isValidAiLevel(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 20;
}

const VALID_PIECE_TYPES = new Set<PieceType>([
  'general',
  'chariot',
  'cannon',
  'horse',
  'elephant',
  'advisor',
  'soldier',
]);

export function isValidPieceType(value: unknown): value is PieceType {
  return typeof value === 'string' && VALID_PIECE_TYPES.has(value as PieceType);
}

export function isValidDifficulty(value: unknown): value is Difficulty {
  return value === 'easy' || value === 'normal' || value === 'hard';
}

export function isValidSide(value: unknown): value is Side {
  return value === 'red' || value === 'black';
}

export function computeStepScore(params: {
  moves: number;
  capturedTypes: PieceType[];
  checks: number;
}): number {
  const safeMoves = Math.max(0, Math.min(20, Math.floor(params.moves)));
  const safeChecks = Math.max(0, Math.min(safeMoves, Math.floor(params.checks)));
  const safeCaptures = params.capturedTypes.slice(0, Math.min(10, safeMoves));

  let score = safeMoves * MOVE_BASE_SCORE + safeChecks * CHECK_BONUS_SCORE;
  for (const type of safeCaptures) {
    score += PIECE_CAPTURE_SCORE[type] ?? 0;
  }
  return score;
}

export function computeMatchFinishBonus(params: {
  result: 'win' | 'loss';
  difficulty: Difficulty;
  aiLevel?: number;
  turns: number;
  playerMoves: number;
  remainingLp: number;
}): number {
  const mult =
    typeof params.aiLevel === 'number' && Number.isFinite(params.aiLevel)
      ? getSkillLevelMultiplier(params.aiLevel)
      : (DIFFICULTY_MULTIPLIER[params.difficulty] ?? 1.0);
  const safeTurns = Math.max(1, Math.min(400, Math.floor(params.turns)));
  const safeMoves = Math.max(0, Math.min(200, Math.floor(params.playerMoves)));
  const safeLp = Math.max(0, Math.min(5600, Math.floor(params.remainingLp)));

  if (params.result === 'win') {
    const speedBonus = Math.max(0, 60 - safeTurns) * 3;
    const lpBonus = Math.round(safeLp * 0.08);
    return Math.round((300 + lpBonus + speedBonus) * mult);
  }

  // Require at least 3 player moves for defeat participation bonus
  if (safeMoves < 3) {
    return 0;
  }
  const effortBonus = Math.min(safeMoves, 30) * 4;
  return Math.round((60 + effortBonus) * mult);
}

export function formatPlayDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  if (sec < 60) {
    return `${sec}秒`;
  }
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) {
    return remSec > 0 ? `${mins}分${remSec}秒` : `${mins}分`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}时${remMins}分` : `${hours}小时`;
}

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}天前`;
  const date = new Date(timestampMs);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}
