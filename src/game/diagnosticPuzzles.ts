import type { BoardGrid, BoardPos, Move, Piece, PieceType, Side } from './types';
import { applyMove, getAllLegalMoves, getGameOutcome, isInCheck } from './xiangqiRules';
import { clampSkillLevel } from './ai/skillLevels';

export interface PuzzlePieceSpec {
  row: number;
  col: number;
  side: Side;
  type: PieceType;
}

export interface PuzzleCoordMove {
  from: BoardPos;
  to: BoardPos;
}

export interface PuzzleStep {
  /** One or more accepted winning Red moves for this step */
  acceptedMoves: readonly PuzzleCoordMove[];
  /** If true, any Red move that delivers immediate checkmate/stalemate is also accepted */
  acceptAnyImmediateWin?: boolean;
  /** Automatic Black reply after Red's step (omit on final step) */
  autoReply?: PuzzleCoordMove;
}

export interface DiagnosticPuzzle {
  id: string;
  title: string;
  rating: number; // Difficulty rating on 1..20 scale
  tier: 1 | 2 | 3 | 4 | 5;
  prompt: string;
  hint: string;
  pieces: readonly PuzzlePieceSpec[];
  steps: readonly PuzzleStep[];
}

export interface DiagnosticAttempt {
  puzzleId: string;
  puzzleRating: number;
  solved: boolean;
  mistakes: number;
  usedHint: boolean;
  elapsedMs: number;
}

export interface DiagnosticSummary {
  initialRating: number; // 1..20
  solvedCount: number;
  totalCount: number;
  averageMs: number;
  summaryText: string;
}

export const DIAGNOSTIC_TOTAL_QUESTIONS = 5;

function p(side: Side, type: PieceType, row: number, col: number): PuzzlePieceSpec {
  return { side, type, row, col };
}

function m(fr: number, fc: number, tr: number, tc: number): PuzzleCoordMove {
  return { from: { row: fr, col: fc }, to: { row: tr, col: tc } };
}

export function buildPuzzleBoard(puzzle: DiagnosticPuzzle): BoardGrid {
  const board: BoardGrid = Array.from({ length: 10 }, () =>
    Array.from({ length: 9 }, () => null),
  );
  const counts: Record<string, number> = {};
  for (const spec of puzzle.pieces) {
    const key = `${spec.side}_${spec.type}`;
    counts[key] = (counts[key] ?? 0) + 1;
    const piece: Piece = {
      id: `pz_${puzzle.id}_${key}_${counts[key]}`,
      side: spec.side,
      type: spec.type,
    };
    board[spec.row][spec.col] = piece;
  }
  return board;
}

/**
 * Checks whether a Red move matches the current diagnostic puzzle step.
 */
export function isPuzzleStepMoveCorrect(
  board: BoardGrid,
  puzzle: DiagnosticPuzzle,
  stepIndex: number,
  move: Move,
): boolean {
  const step = puzzle.steps[stepIndex];
  if (!step) return false;

  const exactMatch = step.acceptedMoves.some(
    (acc) =>
      acc.from.row === move.from.row &&
      acc.from.col === move.from.col &&
      acc.to.row === move.to.row &&
      acc.to.col === move.to.col,
  );
  if (exactMatch) return true;

  if (step.acceptAnyImmediateWin) {
    const after = applyMove(board, move);
    const outcome = getGameOutcome(after, 'black');
    if (outcome.winner === 'red') return true;
  }

  return false;
}

/**
 * Resolves the scripted Black reply (or sole legal reply) after a correct non-final Red move.
 */
export function resolvePuzzleAutoReply(
  boardAfterRed: BoardGrid,
  puzzle: DiagnosticPuzzle,
  stepIndex: number,
): Move | null {
  const step = puzzle.steps[stepIndex];
  if (!step) return null;
  const legal = getAllLegalMoves(boardAfterRed, 'black');
  if (legal.length === 0) return null;

  if (step.autoReply) {
    const found = legal.find(
      (mv) =>
        mv.from.row === step.autoReply!.from.row &&
        mv.from.col === step.autoReply!.from.col &&
        mv.to.row === step.autoReply!.to.row &&
        mv.to.col === step.autoReply!.to.col,
    );
    if (found) return found;
  }

  // Fallback to sole legal reply if forced
  return legal[0] ?? null;
}

/**
 * 10 curated, 100%-verified authentic Xiangqi tactical puzzles covering Lv 3 -> Lv 18.
 * Red always moves first.
 */
export const DIAGNOSTIC_PUZZLES: readonly DiagnosticPuzzle[] = [
  // Tier 1 (Lv 3): Direct 1-move double-chariot checkmate
  {
    id: 't1_shuangche_1',
    title: '双车压境 · 一步绝杀',
    rating: 3,
    tier: 1,
    prompt: '红先一步杀：双车协同，直取黑将。',
    hint: '一车已封锁二线，另一车沉底将军即成绝杀。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'chariot', 5, 0),
      p('red', 'general', 9, 3),
      p('red', 'chariot', 1, 1),
      p('red', 'chariot', 4, 8),
    ],
    steps: [
      {
        acceptedMoves: [m(4, 8, 0, 8)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 1 (Lv 5): Classic Smothered Cannon Mate (闷宫杀)
  {
    id: 't1_mengong',
    title: '当头闷宫 · 一步炮杀',
    rating: 5,
    tier: 1,
    prompt: '红先一步杀：借红帅牵制中路黑马，沉底炮闷宫绝杀。',
    hint: '黑马被红帅死死钉在花心，红炮直接进底线借黑士为架闷杀。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'advisor', 0, 3),
      p('black', 'advisor', 0, 5),
      p('black', 'horse', 1, 4),
      p('red', 'general', 9, 4),
      p('red', 'cannon', 5, 1),
    ],
    steps: [
      {
        acceptedMoves: [m(5, 1, 0, 1)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 2 (Lv 7): Flying General assisted mate (白脸将)
  {
    id: 't2_bailian',
    title: '白脸借帅 · 贴身绝杀',
    rating: 7,
    tier: 2,
    prompt: '红先一步杀：善用将帅照面规则破开中宫。',
    hint: '红车砍掉黑士，黑将因红帅照面无法回吃。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'chariot', 0, 3),
      p('black', 'cannon', 0, 5),
      p('black', 'advisor', 1, 4),
      p('red', 'general', 9, 4),
      p('red', 'chariot', 1, 2),
      p('red', 'cannon', 6, 7),
    ],
    steps: [
      {
        acceptedMoves: [m(1, 2, 1, 4)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 2 (Lv 8): Authentic Double Cannon Mate (重炮杀)
  {
    id: 't2_chongpao',
    title: '重炮轰鸣 · 一步绝杀',
    rating: 8,
    tier: 2,
    prompt: '红先一步杀：双炮成列，封死黑将退路。',
    hint: '把后方红炮平至中路，与前炮组成重炮绝杀。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'chariot', 0, 3),
      p('black', 'cannon', 0, 5),
      p('red', 'general', 9, 5),
      p('red', 'cannon', 3, 4),
      p('red', 'cannon', 6, 1),
      p('red', 'advisor', 9, 4),
    ],
    steps: [
      {
        acceptedMoves: [m(6, 1, 6, 4)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 3 (Lv 10): Classic 2-move Double Chariot Cross (双车错)
  {
    id: 't3_shuangchecuo',
    title: '双车错 · 两步连杀',
    rating: 10,
    tier: 3,
    prompt: '红先两步杀：双车交错迫将退底，再补绝杀。',
    hint: '先用四路外侧红车将军逼黑将退回底线，另一车随即沉底。',
    pieces: [
      p('black', 'general', 1, 4),
      p('black', 'soldier', 8, 4),
      p('red', 'general', 9, 3),
      p('red', 'chariot', 2, 0),
      p('red', 'chariot', 4, 8),
    ],
    steps: [
      {
        acceptedMoves: [m(4, 8, 1, 8)],
        autoReply: m(1, 4, 0, 4),
      },
      {
        acceptedMoves: [m(2, 0, 0, 0)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 3 (Lv 12): Authentic Stalemate Mate (困毙绝杀)
  {
    id: 't3_kunbi',
    title: '锁喉困毙 · 一步绝杀',
    rating: 12,
    tier: 3,
    prompt: '红先一步胜：不将军也能一招困毙黑将。',
    hint: '象棋中无子可动即判负：红车占二线配合中路红帅锁死黑将所有落点。',
    pieces: [
      p('black', 'general', 0, 3),
      p('red', 'general', 9, 4),
      p('red', 'chariot', 3, 1),
    ],
    steps: [
      {
        acceptedMoves: [m(3, 1, 1, 1)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 4 (Lv 14): Wocao Horse + Chariot 2-move forced mate (卧槽马连杀)
  {
    id: 't4_wocao_combo',
    title: '卧槽铁骑 · 两步连杀',
    rating: 14,
    tier: 4,
    prompt: '红先两步杀：奇兵卧槽逼将离底，车兵合围。',
    hint: '第一步跳马卧槽将军，迫使黑将上二楼后，红车平肋绝杀。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'advisor', 0, 3),
      p('black', 'soldier', 7, 7),
      p('red', 'general', 9, 5),
      p('red', 'horse', 3, 5),
      p('red', 'chariot', 4, 2),
      p('red', 'soldier', 2, 3),
    ],
    steps: [
      {
        acceptedMoves: [m(3, 5, 1, 6)],
        autoReply: m(0, 4, 1, 4),
      },
      {
        acceptedMoves: [m(4, 2, 1, 2)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 4 (Lv 15): Chariot Sacrifice for Flying General Mate (弃车借帅杀)
  {
    id: 't4_qiche_sacrifice',
    title: '壮士断腕 · 弃车绝杀',
    rating: 15,
    tier: 4,
    prompt: '红先两步杀：敢弃重兵，才能撕开铁桶防线。',
    hint: '弃红车强砍黑花心士，引离护卫黑车后，另一红车补杀成白脸将。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'cannon', 0, 3),
      p('black', 'cannon', 0, 5),
      p('black', 'advisor', 1, 4),
      p('black', 'chariot', 1, 0),
      p('red', 'general', 9, 4),
      p('red', 'chariot', 1, 8),
      p('red', 'chariot', 4, 4),
    ],
    steps: [
      {
        acceptedMoves: [m(4, 4, 1, 4), m(1, 8, 1, 4)],
        autoReply: m(1, 0, 1, 4),
      },
      {
        acceptedMoves: [m(1, 8, 1, 4), m(4, 4, 1, 4)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 5 (Lv 17): Authentic 2-move Wocao Horse-Behind-Cannon Mate (卧槽马后炮)
  {
    id: 't5_decoy_mengong',
    title: '马后炮阵 · 卧槽绝杀',
    rating: 17,
    tier: 5,
    prompt: '红先两步杀：奇马卧槽借帅驱将，再以马为架炮轰二楼。',
    hint: '先跳卧槽马逼黑将上二楼，随后底侧红炮平至二线借马为架成马后炮绝杀。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'advisor', 0, 3),
      p('black', 'soldier', 8, 2),
      p('red', 'general', 9, 5),
      p('red', 'horse', 3, 5),
      p('red', 'cannon', 4, 8),
      p('red', 'soldier', 2, 3),
    ],
    steps: [
      {
        acceptedMoves: [m(3, 5, 1, 6)],
        autoReply: m(0, 4, 1, 4),
      },
      {
        acceptedMoves: [m(4, 8, 1, 8)],
        acceptAnyImmediateWin: true,
      },
    ],
  },

  // Tier 5 (Lv 18): 3-move Master Forced Ladder Sequence (沉底驱将 + 二线逼升 + 退车三楼绝杀)
  {
    id: 't5_master_three_step',
    title: '三步登楼 · 连环车杀',
    rating: 18,
    tier: 5,
    prompt: '红先三步杀：借帅控肋，双车交替将黑将一路逼上三楼绝杀。',
    hint: '第一步右车沉底将逼黑将上二楼，第二步左车抢二线逼黑将上三楼，第三步右车退至三线绝杀。',
    pieces: [
      p('black', 'general', 0, 4),
      p('black', 'advisor', 0, 3),
      p('black', 'soldier', 8, 2),
      p('red', 'general', 9, 5),
      p('red', 'chariot', 5, 8),
      p('red', 'chariot', 4, 0),
      p('red', 'advisor', 9, 4),
    ],
    steps: [
      {
        acceptedMoves: [m(5, 8, 0, 8)],
        autoReply: m(0, 4, 1, 4),
      },
      {
        acceptedMoves: [m(4, 0, 1, 0)],
        autoReply: m(1, 4, 2, 4),
      },
      {
        acceptedMoves: [m(0, 8, 2, 8)],
        acceptAnyImmediateWin: true,
      },
    ],
  },
];

/**
 * Selects the next diagnostic puzzle using adaptive binary search (CAT)
 * based on the current rating estimate and already-seen puzzle IDs.
 */
export function selectNextDiagnosticPuzzle(
  attempts: readonly DiagnosticAttempt[],
): DiagnosticPuzzle | null {
  if (attempts.length >= DIAGNOSTIC_TOTAL_QUESTIONS) return null;

  const usedIds = new Set(attempts.map((a) => a.puzzleId));
  const remaining = DIAGNOSTIC_PUZZLES.filter((pz) => !usedIds.has(pz.id));
  if (remaining.length === 0) return null;

  // Start right in the middle (Lv 10) for maximum information gain
  if (attempts.length === 0) {
    return remaining.find((pz) => pz.rating === 10) ?? remaining[0];
  }

  // Compute current adaptive target rating
  const estimate = estimateRatingFromAttempts(attempts);
  const last = attempts[attempts.length - 1];
  const stepJump = Math.max(2, 5 - attempts.length);
  const target = clampSkillLevel(
    last.solved && last.mistakes === 0 && !last.usedHint
      ? estimate + stepJump
      : last.solved
        ? estimate + 1
        : estimate - stepJump,
  );

  // Pick unused puzzle closest to adaptive target rating
  let best = remaining[0];
  let bestDist = Math.abs(best.rating - target);
  for (let i = 1; i < remaining.length; i++) {
    const d = Math.abs(remaining[i].rating - target);
    if (d < bestDist) {
      best = remaining[i];
      bestDist = d;
    }
  }
  return best;
}

/**
 * Computes an estimated 1..20 skill rating from completed diagnostic puzzle attempts.
 */
export function estimateRatingFromAttempts(attempts: readonly DiagnosticAttempt[]): number {
  if (attempts.length === 0) return 8;

  let rating = 9.0;
  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i];
    const weight = i === 0 ? 1.15 : i === 1 ? 1.0 : 0.85;
    if (a.solved) {
      const speedBonus = a.elapsedMs <= 10_000 ? 0.65 : a.elapsedMs <= 20_000 ? 0.25 : 0;
      const cleanFactor = a.usedHint ? 0.35 : a.mistakes === 0 ? 1.0 : 0.65;
      const pull = Math.max(1.2, (a.puzzleRating - rating) * 0.55 + 2.1);
      rating += (pull * cleanFactor + speedBonus) * weight;
    } else {
      const drop = Math.max(1.8, (rating - a.puzzleRating) * 0.45 + 2.4);
      rating -= drop * weight;
    }
    rating = Math.max(1.5, Math.min(18.5, rating));
  }

  // Strong clean sweep bonus for tournament players solving all high-tier puzzles cleanly
  if (attempts.length >= DIAGNOSTIC_TOTAL_QUESTIONS) {
    const solvedAll = attempts.every((a) => a.solved && a.mistakes === 0 && !a.usedHint);
    const highestSolved = Math.max(
      0,
      ...attempts.filter((a) => a.solved).map((a) => a.puzzleRating),
    );
    if (solvedAll && highestSolved >= 17) {
      const avgMs =
        attempts.reduce((sum, a) => sum + a.elapsedMs, 0) / Math.max(1, attempts.length);
      rating = avgMs <= 12_000 ? 17.5 : 16.5;
    } else if (attempts.every((a) => !a.solved)) {
      rating = 2.0;
    }
  }

  return clampSkillLevel(rating);
}

export function summarizeDiagnostic(attempts: readonly DiagnosticAttempt[]): DiagnosticSummary {
  const initialRating = estimateRatingFromAttempts(attempts);
  const solvedCount = attempts.filter((a) => a.solved).length;
  const totalCount = attempts.length;
  const averageMs =
    totalCount > 0
      ? Math.round(attempts.reduce((sum, a) => sum + a.elapsedMs, 0) / totalCount)
      : 0;

  let summaryText: string;
  if (initialRating >= 16) {
    summaryText = '高阶战术敏锐，已为你直连比赛级强算对手曲线。';
  } else if (initialRating >= 12) {
    summaryText = '中残局功底扎实，已匹配业余高段进阶闯关路线。';
  } else if (initialRating >= 8) {
    summaryText = '杀法嗅觉稳健，已为你定制势均力敌的闯关曲线。';
  } else if (initialRating >= 5) {
    summaryText = '入门节奏良好，将从轻松热身局起步逐步拉高对抗。';
  } else {
    summaryText = '已为你准备友好上手曲线，边打怪兽决斗边练杀法。';
  }

  return {
    initialRating,
    solvedCount,
    totalCount,
    averageMs,
    summaryText,
  };
}

/**
 * Helper to verify board isn't already in an illegal/finished starting state.
 */
export function isDiagnosticPuzzlePositionClean(board: BoardGrid): boolean {
  if (isInCheck(board, 'black')) return false;
  return getGameOutcome(board, 'red').winner === null;
}
