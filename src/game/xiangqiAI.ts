import type { BoardGrid, Difficulty, Move, Side } from './types';
import {
  XiangqiEngine,
  XiangqiPosition,
  type MoveQualityResult,
  type PositionHashEntry,
  type SearchOptions,
  type SearchResult,
} from './ai/engine';
import { evaluatePosition } from './ai/eval';
import { lookupOpeningMove } from './ai/openingBook';

export type { MoveQualityResult, PositionHashEntry, SearchOptions, SearchResult };

// Shared persistent engine instance (retains Transposition Table across moves)
const sharedEngine = new XiangqiEngine();
const scratchPosition = new XiangqiPosition();

/**
 * Evaluates a board position in centipawns from `perspective`'s point of view.
 */
export function evaluateBoard(board: BoardGrid, perspective: Side): number {
  scratchPosition.loadFromGrid(board, perspective);
  return evaluatePosition(scratchPosition);
}

/**
 * Computes the 64-bit Zobrist hash & check flag for match repetition / perpetual-check tracking.
 */
export function computePositionHash(board: BoardGrid, sideToMove: Side): PositionHashEntry {
  scratchPosition.loadFromGrid(board, sideToMove);
  return {
    hi: scratchPosition.hashHi,
    lo: scratchPosition.hashLo,
    inCheck: scratchPosition.isInCheck(scratchPosition.sideToMove),
  };
}

/**
 * Clears the shared engine's Transposition Table and history heuristics (call on New Game).
 */
export function resetSharedAiEngine(): void {
  sharedEngine.reset();
}

/**
 * Runs the upgraded Xiangqi engine and returns full search telemetry (move, score, depth, nodes, source).
 */
export function chooseBestMoveDetailed(
  board: BoardGrid,
  side: Side,
  difficulty: Difficulty = 'normal',
  options: SearchOptions = {},
): SearchResult {
  return sharedEngine.search(board, side, difficulty, {
    ...options,
    bookLookup: options.bookLookup ?? lookupOpeningMove,
  });
}

/**
 * Selects the best legal move for `side` at the requested difficulty.
 */
export function chooseBestMove(
  board: BoardGrid,
  side: Side,
  difficulty: Difficulty = 'normal',
  options: SearchOptions = {},
): Move | null {
  return chooseBestMoveDetailed(board, side, difficulty, options).move;
}

/**
 * Estimates centipawn loss of a player's move for background skill calibration.
 */
export function evaluatePlayerMoveQuality(
  boardBefore: BoardGrid,
  side: Side,
  playedMove: Move,
): MoveQualityResult {
  return sharedEngine.evaluateMoveQuality(boardBefore, side, playedMove);
}
