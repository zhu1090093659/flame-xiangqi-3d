import type { BoardGrid, Difficulty, Move, PieceType, Side } from './types';
import {
  BOARD_COLS,
  BOARD_ROWS,
  applyMove,
  getAllLegalMoves,
  hasCrossedRiver,
  isInCheck,
  oppositeSide,
} from './xiangqiRules';

const MATERIAL: Record<PieceType, number> = {
  general: 20000,
  chariot: 980,
  cannon: 490,
  horse: 440,
  elephant: 210,
  advisor: 210,
  soldier: 110,
};

function positionalBonus(type: PieceType, side: Side, row: number, col: number): number {
  const centerDist = Math.abs(col - 4);
  const advancement = side === 'red' ? 9 - row : row; // 0 at home edge, 9 at enemy edge

  switch (type) {
    case 'soldier': {
      if (!hasCrossedRiver(row, side)) {
        return advancement * 8;
      }
      // Crossed-river soldiers near center/palace are fierce
      return 95 + (advancement - 4) * 20 + (4 - centerDist) * 14;
    }
    case 'cannon': {
      // Central file cannons (中炮) and active mid-board cannons
      return (4 - centerDist) * 16 + (advancement >= 2 && advancement <= 6 ? 18 : 0);
    }
    case 'horse': {
      // Discourage rim horses, reward central forward outposts
      return (4 - centerDist) * 15 + (advancement >= 3 && advancement <= 7 ? 24 : 0);
    }
    case 'chariot': {
      // Reward active files & open penetration
      return advancement * 9 + (centerDist <= 2 ? 18 : 6);
    }
    case 'advisor': {
      // Center of palace is strongest
      const palaceCenterR = side === 'red' ? 8 : 1;
      return row === palaceCenterR && col === 4 ? 22 : 8;
    }
    case 'elephant': {
      // Center eye elephant is sturdy
      const midR = side === 'red' ? 7 : 2;
      return row === midR && col === 4 ? 24 : 6;
    }
    case 'general': {
      // Keep general safe near home row center
      const homeR = side === 'red' ? 9 : 0;
      return (row === homeR ? 18 : 0) + (col === 4 ? 14 : 0);
    }
  }
}

export function evaluateBoard(board: BoardGrid, perspective: Side): number {
  let score = 0;

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const p = board[r][c];
      if (!p) continue;
      const val = MATERIAL[p.type] + positionalBonus(p.type, p.side, r, c);
      score += p.side === perspective ? val : -val;
    }
  }

  return score;
}

function scoreMoveOrdering(move: Move): number {
  let s = 0;
  if (move.captured) {
    s += MATERIAL[move.captured.type] * 10 - MATERIAL[move.piece.type];
  }
  if (move.piece.type === 'chariot' || move.piece.type === 'cannon') {
    s += 30;
  }
  if (move.to.col === 4) {
    s += 25;
  }
  return s;
}

function alphaBeta(
  board: BoardGrid,
  depth: number,
  alpha: number,
  beta: number,
  currentSide: Side,
  rootSide: Side,
): number {
  const moves = getAllLegalMoves(board, currentSide);
  if (moves.length === 0) {
    // Current side has no legal moves -> loses immediately (prefer faster checkmates)
    return currentSide === rootSide ? -50000 - depth * 100 : 50000 + depth * 100;
  }

  if (depth === 0) {
    return evaluateBoard(board, rootSide);
  }

  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  const maximizing = currentSide === rootSide;
  const nextSide = oppositeSide(currentSide);

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      const nextBoard = applyMove(board, move);
      const val = alphaBeta(nextBoard, depth - 1, alpha, beta, nextSide, rootSide);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      const nextBoard = applyMove(board, move);
      const val = alphaBeta(nextBoard, depth - 1, alpha, beta, nextSide, rootSide);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function chooseBestMove(
  board: BoardGrid,
  side: Side,
  difficulty: Difficulty = 'normal',
): Move | null {
  const legalMoves = getAllLegalMoves(board, side);
  if (legalMoves.length === 0) return null;

  const depth = difficulty === 'easy' ? 1 : difficulty === 'normal' ? 2 : 3;
  const noise = difficulty === 'easy' ? 75 : difficulty === 'normal' ? 18 : 4;

  legalMoves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  let bestMove = legalMoves[0];
  let bestScore = -Infinity;
  const nextSide = oppositeSide(side);

  for (const move of legalMoves) {
    const nextBoard = applyMove(board, move);
    let score = alphaBeta(nextBoard, depth - 1, -Infinity, Infinity, nextSide, side);
    if (isInCheck(nextBoard, nextSide)) {
      score += 35; // Slight tactical enthusiasm for forcing checks
    }
    score += (Math.random() - 0.5) * noise;
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}
