import { clampSkillLevel, getSkillLevelProfile } from './ai/skillLevels';

export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'legend';

export interface CampaignStageDefinition {
  stage: number;
  name: string;
  title: string;
  offset: number;
  badgeTier: BadgeTier;
}

export const CAMPAIGN_MAIN_STAGES = 5;

export const CAMPAIGN_STAGES: readonly CampaignStageDefinition[] = [
  { stage: 1, name: '见习试炼', title: '见习决斗者', offset: -1, badgeTier: 'bronze' },
  { stage: 2, name: '破阵争锋', title: '破阵先锋', offset: 0, badgeTier: 'silver' },
  { stage: 3, name: '宗师对弈', title: '楚河宗师', offset: 1, badgeTier: 'gold' },
  { stage: 4, name: '大师殿堂', title: '炽雷大师', offset: 2, badgeTier: 'platinum' },
  { stage: 5, name: '决斗王座', title: '决斗王', offset: 3, badgeTier: 'legend' },
];

export interface PlayerLadderState {
  /** Hidden continuous rating baseline (1.0 .. 20.0) */
  hiddenRating: number;
  /** Whether the user finished the 3D puzzle diagnostic */
  diagnosticCompleted: boolean;
  /** Whether baseline has been calibrated (via diagnostic or warmup match) */
  calibrated: boolean;
  /** Next campaign stage to play (1..5 main, 6+ endless apex climb) */
  currentStage: number;
  /** Highest campaign stage cleared (0..5+) */
  clearedStage: number;
  /** Consecutive losses on current stage (triggers gentle -1 relief at >= 2) */
  stageLossStreak: number;
  /** Highest actual AI skill level (1..20) ever defeated */
  peakDefeatedLevel: number;
  /** Earned display title badge including tier authenticity (e.g. "决斗王 · 18阶") */
  titleBadge: string;
  updatedAt: number;
}

export interface CampaignRoadmapItem {
  stage: number;
  name: string;
  title: string;
  targetAiLevel: number;
  badgeTier: BadgeTier;
  status: 'cleared' | 'current' | 'locked';
}

export interface CampaignMatchOutcomeInput {
  state: PlayerLadderState;
  stage: number;
  aiLevel: number;
  result: 'win' | 'loss';
  turns: number;
  playerMoves: number;
  remainingLp: number;
  avgCpLoss?: number;
  blunderRate?: number;
  evalSamples?: number;
}

export interface CampaignMatchOutcomeResult {
  nextState: PlayerLadderState;
  previousRating: number;
  nextRating: number;
  clearedThisStage: boolean;
  promotedTitle: string | null;
  nextStageNumber: number;
  nextStageName: string;
  nextStageAiLevel: number;
  calibrationNote: string;
}

const LADDER_STORAGE_KEY = 'flame_xiangqi_ladder_state_v1';

export function createDefaultLadderState(): PlayerLadderState {
  return {
    hiddenRating: 6.0,
    diagnosticCompleted: false,
    calibrated: false,
    currentStage: 1,
    clearedStage: 0,
    stageLossStreak: 0,
    peakDefeatedLevel: 0,
    titleBadge: '',
    updatedAt: 0,
  };
}

export function clampHiddenRating(rating: number): number {
  if (!Number.isFinite(rating)) return 6.0;
  return Math.round(Math.max(1.0, Math.min(20.0, rating)) * 10) / 10;
}

export function getStageDefinition(stage: number): CampaignStageDefinition {
  const safeStage = Math.max(1, Math.floor(stage));
  if (safeStage <= CAMPAIGN_STAGES.length) {
    return CAMPAIGN_STAGES[safeStage - 1];
  }
  const apexIndex = safeStage - CAMPAIGN_STAGES.length;
  return {
    stage: safeStage,
    name: `登顶阶梯 · 第${apexIndex}重`,
    title: '巅峰决斗王',
    offset: 3 + apexIndex,
    badgeTier: 'legend',
  };
}

export function formatTitleBadge(stageCleared: number, aiLevelDefeated: number): string {
  if (stageCleared <= 0 || aiLevelDefeated <= 0) return '';
  const def = getStageDefinition(stageCleared);
  const lvl = clampSkillLevel(aiLevelDefeated);
  return `${def.title} · ${lvl}阶`;
}

export function getBadgeTierForLevel(aiLevel: number): BadgeTier {
  const lvl = clampSkillLevel(aiLevel);
  if (lvl >= 16) return 'legend';
  if (lvl >= 13) return 'platinum';
  if (lvl >= 9) return 'gold';
  if (lvl >= 5) return 'silver';
  return 'bronze';
}

export function computeStageAiLevel(
  state: Pick<PlayerLadderState, 'hiddenRating' | 'currentStage' | 'stageLossStreak'>,
  stageOverride?: number,
): number {
  const stage = Math.max(1, Math.floor(stageOverride ?? state.currentStage));
  const def = getStageDefinition(stage);
  const base = Math.round(clampHiddenRating(state.hiddenRating));
  const isCurrent = stage === state.currentStage;
  const relief = isCurrent && state.stageLossStreak >= 2 ? -1 : 0;
  return clampSkillLevel(base + def.offset + relief);
}

export function computeCampaignRoadmap(state: PlayerLadderState): CampaignRoadmapItem[] {
  return CAMPAIGN_STAGES.map((def) => {
    const status: CampaignRoadmapItem['status'] =
      def.stage <= state.clearedStage
        ? 'cleared'
        : def.stage === Math.min(state.currentStage, CAMPAIGN_MAIN_STAGES)
          ? 'current'
          : 'locked';

    return {
      stage: def.stage,
      name: def.name,
      title: def.title,
      targetAiLevel: computeStageAiLevel(state, def.stage),
      badgeTier: def.badgeTier,
      status,
    };
  });
}

/**
 * Applies the 3D diagnostic puzzle result to set the player's hidden baseline
 * and reset/start the campaign curve cleanly around their true level.
 */
export function applyDiagnosticResult(
  current: PlayerLadderState,
  initialRating: number,
): PlayerLadderState {
  const safeRating = clampHiddenRating(initialRating);
  return {
    ...current,
    hiddenRating: safeRating,
    diagnosticCompleted: true,
    calibrated: true,
    currentStage: 1,
    clearedStage: 0,
    stageLossStreak: 0,
    updatedAt: Date.now(),
  };
}

/**
 * Dynamically updates hidden baseline rating & campaign progression after a match.
 * Supports:
 * - First-match warmup calibration (for users who skipped diagnostic)
 * - Fast-jump promotion on crushing wins (prevents bored experts grinding low stages)
 * - Gentle rhythm protection on repeated losses (prevents hard-stuck walls)
 */
export function applyCampaignMatchOutcome(
  input: CampaignMatchOutcomeInput,
): CampaignMatchOutcomeResult {
  const { state, stage, aiLevel, result, turns, remainingLp } = input;
  const prevRating = clampHiddenRating(state.hiddenRating);
  const hasQuality = typeof input.evalSamples === 'number' && input.evalSamples >= 5;
  const avgCpLoss = hasQuality && typeof input.avgCpLoss === 'number' ? input.avgCpLoss : null;

  let nextRating = prevRating;
  let calibrationNote = '';

  if (!state.calibrated) {
    // First-match automatic calibration when diagnostic was skipped
    if (result === 'win') {
      if (avgCpLoss !== null && avgCpLoss <= 45 && turns <= 42) {
        nextRating = Math.max(prevRating + 5.5, aiLevel + 5.0);
        calibrationNote = '首局走法凌厉，已为你直跳高段对抗曲线。';
      } else if (avgCpLoss !== null && avgCpLoss <= 85) {
        nextRating = Math.max(prevRating + 3.0, aiLevel + 3.0);
        calibrationNote = '首局表现稳健，已自动上调后续闯关强度。';
      } else if (turns <= 34 && remainingLp >= 3000) {
        nextRating = Math.max(prevRating + 3.5, aiLevel + 3.5);
        calibrationNote = '首局速胜破关，已自动跃升后续对手棋力。';
      } else {
        nextRating = Math.max(prevRating + 1.2, aiLevel + 1.0);
        calibrationNote = '已完成首局棋力校准，进入正式闯关曲线。';
      }
    } else {
      if (turns <= 26 || (avgCpLoss !== null && avgCpLoss >= 165)) {
        nextRating = Math.min(prevRating - 2.5, aiLevel - 2.0);
        calibrationNote = '已根据首局节奏柔化难度，下一场更易上手。';
      } else {
        nextRating = prevRating - 0.8;
        calibrationNote = '已完成首局校准，稍作微调后可再战本关。';
      }
    }
  } else if (result === 'win') {
    const isCrushingWin =
      (turns <= 34 && remainingLp >= 3200) ||
      (avgCpLoss !== null && avgCpLoss <= 42 && turns <= 48);
    const isCleanWin = turns <= 52 && remainingLp >= 2200;

    if (isCrushingWin) {
      nextRating = Math.max(prevRating + 1.8, aiLevel + 1.2);
      calibrationNote = '局势碾压完胜，暗分级大幅跃升以匹配更强劲敌。';
    } else if (isCleanWin) {
      nextRating = prevRating + 1.0;
      calibrationNote = '稳健破关，下一关对手算力将顺势拉高。';
    } else {
      nextRating = prevRating + 0.5;
      calibrationNote = '棋逢对手险胜晋级，保持火热手感冲击下一关。';
    }
  } else {
    const nextStreak = state.stageLossStreak + 1;
    if (nextStreak >= 2) {
      nextRating = prevRating - 1.0;
      calibrationNote = '已微调对弈节奏，再战一局找回主动权。';
    } else if (turns <= 24) {
      nextRating = prevRating - 0.7;
      calibrationNote = '本关火力较猛，已略作校准准备复仇战。';
    } else {
      nextRating = prevRating - 0.3;
      calibrationNote = '势均力敌惜败一步，重整阵型再战本关。';
    }
  }

  nextRating = clampHiddenRating(nextRating);
  const clearedThisStage = result === 'win';
  const nextClearedStage = clearedThisStage
    ? Math.max(state.clearedStage, stage)
    : state.clearedStage;
  const nextCurrentStage = clearedThisStage ? Math.max(state.currentStage, stage + 1) : state.currentStage;
  const nextLossStreak = clearedThisStage ? 0 : state.stageLossStreak + 1;
  const nextPeakLevel = clearedThisStage
    ? Math.max(state.peakDefeatedLevel, clampSkillLevel(aiLevel))
    : state.peakDefeatedLevel;

  let promotedTitle: string | null = null;
  let nextBadge = state.titleBadge;
  if (clearedThisStage) {
    const candidateBadge = formatTitleBadge(stage, aiLevel);
    const isStrongerBadge =
      stage > state.clearedStage ||
      (stage === state.clearedStage && aiLevel >= state.peakDefeatedLevel) ||
      !state.titleBadge;
    if (isStrongerBadge && candidateBadge) {
      nextBadge = candidateBadge;
      promotedTitle = candidateBadge;
    }
  }

  const nextState: PlayerLadderState = {
    hiddenRating: nextRating,
    diagnosticCompleted: state.diagnosticCompleted,
    calibrated: true,
    currentStage: nextCurrentStage,
    clearedStage: nextClearedStage,
    stageLossStreak: nextLossStreak,
    peakDefeatedLevel: nextPeakLevel,
    titleBadge: nextBadge,
    updatedAt: Date.now(),
  };

  const nextStageDef = getStageDefinition(nextState.currentStage);
  const nextStageAiLevel = computeStageAiLevel(nextState);

  return {
    nextState,
    previousRating: prevRating,
    nextRating,
    clearedThisStage,
    promotedTitle,
    nextStageNumber: nextState.currentStage,
    nextStageName: nextStageDef.name,
    nextStageAiLevel,
    calibrationNote,
  };
}

export function loadLadderState(): PlayerLadderState {
  if (typeof window === 'undefined') return createDefaultLadderState();
  try {
    const raw = window.localStorage.getItem(LADDER_STORAGE_KEY);
    if (!raw) return createDefaultLadderState();
    const parsed = JSON.parse(raw) as Partial<PlayerLadderState>;
    return {
      hiddenRating: clampHiddenRating(parsed.hiddenRating ?? 6.0),
      diagnosticCompleted: parsed.diagnosticCompleted === true,
      calibrated: parsed.calibrated === true,
      currentStage: Math.max(1, Math.min(25, Math.floor(Number(parsed.currentStage ?? 1) || 1))),
      clearedStage: Math.max(0, Math.min(25, Math.floor(Number(parsed.clearedStage ?? 0) || 0))),
      stageLossStreak: Math.max(0, Math.min(10, Math.floor(Number(parsed.stageLossStreak ?? 0) || 0))),
      peakDefeatedLevel: Math.max(
        0,
        Math.min(20, Math.floor(Number(parsed.peakDefeatedLevel ?? 0) || 0)),
      ),
      titleBadge: typeof parsed.titleBadge === 'string' ? parsed.titleBadge.slice(0, 32) : '',
      updatedAt: Number(parsed.updatedAt ?? 0) || 0,
    };
  } catch {
    return createDefaultLadderState();
  }
}

export function saveLadderState(state: PlayerLadderState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LADDER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore private-mode / quota errors
  }
}

/**
 * Merges server-persisted profile ladder stats with local state without losing progress.
 */
export function mergeServerLadderProfile(
  local: PlayerLadderState,
  server: {
    skillRating?: number;
    peakSkillLevel?: number;
    campaignStage?: number;
    diagnosticDone?: boolean;
    titleBadge?: string;
  } | null,
): PlayerLadderState {
  if (!server) return local;
  const serverHasProgress =
    (server.campaignStage ?? 0) > 0 ||
    (server.peakSkillLevel ?? 0) > 0 ||
    server.diagnosticDone === true;

  if (!serverHasProgress && (local.calibrated || local.clearedStage > 0)) {
    return local;
  }

  const clearedStage = Math.max(local.clearedStage, Math.floor(server.campaignStage ?? 0));
  const peakDefeatedLevel = Math.max(
    local.peakDefeatedLevel,
    Math.floor(server.peakSkillLevel ?? 0),
  );
  const diagnosticCompleted = local.diagnosticCompleted || server.diagnosticDone === true;
  const calibrated = local.calibrated || serverHasProgress;
  const hiddenRating =
    local.updatedAt > 0
      ? local.hiddenRating
      : clampHiddenRating(server.skillRating ?? local.hiddenRating);
  const currentStage = Math.max(local.currentStage, clearedStage + 1);
  const titleBadge =
    local.titleBadge ||
    server.titleBadge ||
    (clearedStage > 0 && peakDefeatedLevel > 0
      ? formatTitleBadge(clearedStage, peakDefeatedLevel)
      : '');

  return {
    ...local,
    hiddenRating,
    diagnosticCompleted,
    calibrated,
    currentStage,
    clearedStage,
    peakDefeatedLevel,
    titleBadge,
  };
}

export function describeTargetAiTier(aiLevel: number): string {
  const profile = getSkillLevelProfile(aiLevel);
  return `Lv.${profile.level} ${profile.tierLabel}`;
}
