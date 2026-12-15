import type { Difficulty } from '../types';
import type { DifficultyConfig } from './constants';

export const MIN_SKILL_LEVEL = 1;
export const MAX_SKILL_LEVEL = 20;
export const WASM_MIN_SKILL_LEVEL = 13;

export type AiEngineBackend = 'ts' | 'wasm';

export interface WasmSearchConfig {
  skillLevel: number; // Fairy-Stockfish Skill Level (-20..20)
  movetimeMs: number;
  nodes?: number;
  threads: number;
  maxBookPly: number;
  bookRandomness: number;
}

export interface SkillLevelProfile {
  level: number;
  approxElo: number;
  tierLabel: string;
  preferredBackend: AiEngineBackend;
  tsConfig: DifficultyConfig;
  wasmConfig?: WasmSearchConfig;
}

export function clampSkillLevel(level: number): number {
  if (!Number.isFinite(level)) return 6;
  return Math.max(MIN_SKILL_LEVEL, Math.min(MAX_SKILL_LEVEL, Math.round(level)));
}

export const SKILL_LEVEL_PROFILES: readonly SkillLevelProfile[] = [
  // Lv 1 - 5: Beginner to Casual (TS engine with controlled human-like softness)
  {
    level: 1,
    approxElo: 700,
    tierLabel: '初涉棋坛',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 1,
      timeBudgetMs: 35,
      hardTimeLimitMs: 70,
      maxBookPly: 0,
      bookRandomness: 1.0,
      multiPvMargin: 280,
      useFullPruning: false,
      softmaxTemp: 135,
      blunderChance: 0.28,
    },
  },
  {
    level: 2,
    approxElo: 820,
    tierLabel: '初窥门径',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 1,
      timeBudgetMs: 45,
      hardTimeLimitMs: 85,
      maxBookPly: 0,
      bookRandomness: 1.0,
      multiPvMargin: 220,
      useFullPruning: false,
      softmaxTemp: 100,
      blunderChance: 0.18,
    },
  },
  {
    level: 3,
    approxElo: 940,
    tierLabel: '略知兵法',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 2,
      timeBudgetMs: 60,
      hardTimeLimitMs: 110,
      maxBookPly: 0,
      bookRandomness: 1.0,
      multiPvMargin: 165,
      useFullPruning: false,
      softmaxTemp: 72,
      blunderChance: 0.12,
    },
  },
  {
    level: 4,
    approxElo: 1060,
    tierLabel: '业余初阶',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 2,
      timeBudgetMs: 75,
      hardTimeLimitMs: 135,
      maxBookPly: 2,
      bookRandomness: 1.0,
      multiPvMargin: 120,
      useFullPruning: false,
      softmaxTemp: 52,
      blunderChance: 0.06,
    },
  },
  {
    level: 5,
    approxElo: 1180,
    tierLabel: '稳步进阶',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 3,
      timeBudgetMs: 95,
      hardTimeLimitMs: 170,
      maxBookPly: 3,
      bookRandomness: 0.95,
      multiPvMargin: 85,
      useFullPruning: false,
      softmaxTemp: 36,
      blunderChance: 0.03,
    },
  },
  // Lv 6 - 12: Club to Strong Amateur (TS engine progressive depth & opening book)
  {
    level: 6,
    approxElo: 1290,
    tierLabel: '战术初成',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 4,
      timeBudgetMs: 135,
      hardTimeLimitMs: 220,
      maxBookPly: 4,
      bookRandomness: 0.9,
      multiPvMargin: 55,
      useFullPruning: false,
      softmaxTemp: 24,
      blunderChance: 0,
    },
  },
  {
    level: 7,
    approxElo: 1390,
    tierLabel: '攻守兼备',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 5,
      timeBudgetMs: 185,
      hardTimeLimitMs: 300,
      maxBookPly: 6,
      bookRandomness: 0.85,
      multiPvMargin: 36,
      useFullPruning: true,
      softmaxTemp: 16,
      blunderChance: 0,
    },
  },
  {
    level: 8,
    approxElo: 1480,
    tierLabel: '业余中阶',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 6,
      timeBudgetMs: 270,
      hardTimeLimitMs: 440,
      maxBookPly: 8,
      bookRandomness: 0.8,
      multiPvMargin: 20,
      useFullPruning: true,
      softmaxTemp: 10,
      blunderChance: 0,
    },
  },
  {
    level: 9,
    approxElo: 1560,
    tierLabel: '沉稳好手',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 8,
      timeBudgetMs: 420,
      hardTimeLimitMs: 680,
      maxBookPly: 10,
      bookRandomness: 0.75,
      multiPvMargin: 0,
      useFullPruning: true,
    },
  },
  {
    level: 10,
    approxElo: 1640,
    tierLabel: '弈林好手',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 10,
      timeBudgetMs: 620,
      hardTimeLimitMs: 960,
      maxBookPly: 12,
      bookRandomness: 0.65,
      multiPvMargin: 0,
      useFullPruning: true,
    },
  },
  {
    level: 11,
    approxElo: 1720,
    tierLabel: '棋社强手',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 12,
      timeBudgetMs: 850,
      hardTimeLimitMs: 1300,
      maxBookPly: 14,
      bookRandomness: 0.55,
      multiPvMargin: 0,
      useFullPruning: true,
    },
  },
  {
    level: 12,
    approxElo: 1800,
    tierLabel: '业余高段',
    preferredBackend: 'ts',
    tsConfig: {
      maxDepth: 15,
      timeBudgetMs: 1150,
      hardTimeLimitMs: 1750,
      maxBookPly: 16,
      bookRandomness: 0.45,
      multiPvMargin: 0,
      useFullPruning: true,
    },
  },
  // Lv 13 - 20: Tournament & Master tiers (Fairy-Stockfish WASM primary, deep TS fallback)
  {
    level: 13,
    approxElo: 1890,
    tierLabel: '赛场劲旅',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 16,
      timeBudgetMs: 1300,
      hardTimeLimitMs: 1950,
      maxBookPly: 16,
      bookRandomness: 0.4,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 2,
      nodes: 35_000,
      movetimeMs: 420,
      threads: 1,
      maxBookPly: 12,
      bookRandomness: 0.6,
    },
  },
  {
    level: 14,
    approxElo: 1970,
    tierLabel: '市赛强豪',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 17,
      timeBudgetMs: 1450,
      hardTimeLimitMs: 2150,
      maxBookPly: 16,
      bookRandomness: 0.35,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 5,
      nodes: 65_000,
      movetimeMs: 520,
      threads: 1,
      maxBookPly: 14,
      bookRandomness: 0.5,
    },
  },
  {
    level: 15,
    approxElo: 2060,
    tierLabel: '省赛名将',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 18,
      timeBudgetMs: 1600,
      hardTimeLimitMs: 2350,
      maxBookPly: 16,
      bookRandomness: 0.3,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 8,
      nodes: 110_000,
      movetimeMs: 650,
      threads: 1,
      maxBookPly: 14,
      bookRandomness: 0.4,
    },
  },
  {
    level: 16,
    approxElo: 2150,
    tierLabel: '棋协大师',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 18,
      timeBudgetMs: 1800,
      hardTimeLimitMs: 2550,
      maxBookPly: 16,
      bookRandomness: 0.25,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 11,
      nodes: 185_000,
      movetimeMs: 800,
      threads: 1,
      maxBookPly: 16,
      bookRandomness: 0.32,
    },
  },
  {
    level: 17,
    approxElo: 2240,
    tierLabel: '冠军级',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 19,
      timeBudgetMs: 2000,
      hardTimeLimitMs: 2800,
      maxBookPly: 16,
      bookRandomness: 0.2,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 14,
      nodes: 310_000,
      movetimeMs: 950,
      threads: 1,
      maxBookPly: 16,
      bookRandomness: 0.22,
    },
  },
  {
    level: 18,
    approxElo: 2330,
    tierLabel: '地方棋王',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 20,
      timeBudgetMs: 2200,
      hardTimeLimitMs: 3000,
      maxBookPly: 16,
      bookRandomness: 0.15,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 17,
      nodes: 520_000,
      movetimeMs: 1150,
      threads: 2,
      maxBookPly: 16,
      bookRandomness: 0.16,
    },
  },
  {
    level: 19,
    approxElo: 2430,
    tierLabel: '特级宗师',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 20,
      timeBudgetMs: 2400,
      hardTimeLimitMs: 3200,
      maxBookPly: 16,
      bookRandomness: 0.1,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 19,
      movetimeMs: 1250,
      threads: 2,
      maxBookPly: 16,
      bookRandomness: 0.1,
    },
  },
  {
    level: 20,
    approxElo: 2550,
    tierLabel: '深算巅峰',
    preferredBackend: 'wasm',
    tsConfig: {
      maxDepth: 20,
      timeBudgetMs: 2600,
      hardTimeLimitMs: 3500,
      maxBookPly: 16,
      bookRandomness: 0.05,
      multiPvMargin: 0,
      useFullPruning: true,
    },
    wasmConfig: {
      skillLevel: 20,
      movetimeMs: 1650,
      threads: 2,
      maxBookPly: 16,
      bookRandomness: 0.05,
    },
  },
];

export function getSkillLevelProfile(level: number): SkillLevelProfile {
  const clamped = clampSkillLevel(level);
  return SKILL_LEVEL_PROFILES[clamped - 1];
}

export function difficultyToSkillLevel(difficulty: Difficulty): number {
  if (difficulty === 'easy') return 4;
  if (difficulty === 'hard') return 14;
  return 9;
}

export function skillLevelToDifficulty(level: number): Difficulty {
  const clamped = clampSkillLevel(level);
  if (clamped <= 6) return 'easy';
  if (clamped <= 12) return 'normal';
  return 'hard';
}

export function formatSkillTier(level: number): string {
  const profile = getSkillLevelProfile(level);
  return `Lv.${profile.level} · ${profile.tierLabel}`;
}
