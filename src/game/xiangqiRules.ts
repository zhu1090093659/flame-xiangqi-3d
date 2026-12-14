import type { ArmyForce, BoardGrid, BoardPos, GameOutcome, Move, Piece, PieceType, Side } from './types';
import { getPieceChar } from './pieceArt';

export const BOARD_ROWS = 10;
export const BOARD_COLS = 9;

export const PIECE_FORCE_VALUES: Record<PieceType, number> = {
  general: 0, // Measured separately; army force measures supporting combat units + general aura
  chariot: 900,
  cannon: 450,
  horse: 420,
  elephant: 220,
  advisor: 220,
  soldier: 120,
};

const MAX_ARMY_FORCE = 900 * 2 + 450 * 2 + 420 * 2 + 220 * 2 + 220 * 2 + 120 * 5 + 1000;

export function createInitialBoard(): BoardGrid {
  const grid: BoardGrid = Array.from({ length: BOARD_ROWS }, () =>
    Array.from({ length: BOARD_COLS }, () => null),
  );

  let nextId = 1;
  const place = (row: number, col: number, side: Side, type: PieceType) => {
    grid[row][col] = {
      id: `${side}_${type}_${nextId++}`,
      side,
      type,
    };
  };

  const backRank: PieceType[] = [
    'chariot',
    'horse',
    'elephant',
    'advisor',
    'general',
    'advisor',
    'elephant',
    'horse',
    'chariot',
  ];

  // Black side (top: rows 0..4)
  backRank.forEach((type, col) => place(0, col, 'black', type));
  place(2, 1, 'black', 'cannon');
  place(2, 7, 'black', 'cannon');
  for (let col = 0; col < BOARD_COLS; col += 2) {
    place(3, col, 'black', 'soldier');
  }

  // Red side (bottom: rows 5..9)
  backRank.forEach((type, col) => place(9, col, 'red', type));
  place(7, 1, 'red', 'cannon');
  place(7, 7, 'red', 'cannon');
  for (let col = 0; col < BOARD_COLS; col += 2) {
    place(6, col, 'red', 'soldier');
  }

  return grid;
}

export function cloneBoard(board: BoardGrid): BoardGrid {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function isInsideBoard(row: number, col: number): boolean {
  return row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS;
}

export function isInsidePalace(row: number, col: number, side: Side): boolean {
  if (col < 3 || col > 5) return false;
  return side === 'red' ? row >= 7 && row <= 9 : row >= 0 && row <= 2;
}

export function hasCrossedRiver(row: number, side: Side): boolean {
  return side === 'red' ? row <= 4 : row >= 5;
}

export function oppositeSide(side: Side): Side {
  return side === 'red' ? 'black' : 'red';
}

export function findGeneral(board: BoardGrid, side: Side): BoardPos | null {
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const p = board[r][c];
      if (p && p.side === side && p.type === 'general') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

/**
 * Flying General rule (将帅不见面):
 * Returns true if Red General and Black General are on the same column
 * with zero intervening pieces between them.
 */
export function areGeneralsFacing(board: BoardGrid): boolean {
  const redGen = findGeneral(board, 'red');
  const blackGen = findGeneral(board, 'black');
  if (!redGen || !blackGen) return false;
  if (redGen.col !== blackGen.col) return false;

  const minR = Math.min(redGen.row, blackGen.row);
  const maxR = Math.max(redGen.row, blackGen.row);
  for (let r = minR + 1; r < maxR; r++) {
    if (board[r][redGen.col] !== null) {
      return false;
    }
  }
  return true;
}

/**
 * Generates pseudo-legal moves for the piece at (row, col) without filtering self-check.
 */
export function getPseudoLegalMoves(board: BoardGrid, row: number, col: number): Move[] {
  const piece = board[row]?.[col];
  if (!piece) return [];

  const moves: Move[] = [];
  const addIfValid = (toRow: number, toCol: number) => {
    if (!isInsideBoard(toRow, toCol)) return;
    const target = board[toRow][toCol];
    if (target && target.side === piece.side) return;
    moves.push({
      from: { row, col },
      to: { row: toRow, col: toCol },
      piece,
      captured: target,
    });
  };

  switch (piece.type) {
    case 'general': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (isInsidePalace(nr, nc, piece.side)) {
          addIfValid(nr, nc);
        }
      }
      // Also allow Flying General direct capture if enemy general faces on the same clear column
      const enemyGen = findGeneral(board, oppositeSide(piece.side));
      if (enemyGen && enemyGen.col === col) {
        let blocked = false;
        const minR = Math.min(row, enemyGen.row);
        const maxR = Math.max(row, enemyGen.row);
        for (let r = minR + 1; r < maxR; r++) {
          if (board[r][col] !== null) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          addIfValid(enemyGen.row, enemyGen.col);
        }
      }
      break;
    }

    case 'advisor': {
      const diags = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [dr, dc] of diags) {
        const nr = row + dr;
        const nc = col + dc;
        if (isInsidePalace(nr, nc, piece.side)) {
          addIfValid(nr, nc);
        }
      }
      break;
    }

    case 'elephant': {
      const leaps = [
        [-2, -2, -1, -1],
        [-2, 2, -1, 1],
        [2, -2, 1, -1],
        [2, 2, 1, 1],
      ];
      for (const [dr, dc, eyeR, eyeC] of leaps) {
        const nr = row + dr;
        const nc = col + dc;
        if (!isInsideBoard(nr, nc)) continue;
        // Elephants cannot cross the river
        if (hasCrossedRiver(nr, piece.side)) continue;
        // Check elephant eye (塞象眼)
        if (board[row + eyeR][col + eyeC] !== null) continue;
        addIfValid(nr, nc);
      }
      break;
    }

    case 'horse': {
      const jumps = [
        [-2, -1, -1, 0],
        [-2, 1, -1, 0],
        [2, -1, 1, 0],
        [2, 1, 1, 0],
        [-1, -2, 0, -1],
        [1, -2, 0, -1],
        [-1, 2, 0, 1],
        [1, 2, 0, 1],
      ];
      for (const [dr, dc, legR, legC] of jumps) {
        const nr = row + dr;
        const nc = col + dc;
        if (!isInsideBoard(nr, nc)) continue;
        // Check horse leg (蹩马腿)
        if (board[row + legR][col + legC] !== null) continue;
        addIfValid(nr, nc);
      }
      break;
    }

    case 'chariot': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        let nr = row + dr;
        let nc = col + dc;
        while (isInsideBoard(nr, nc)) {
          const target = board[nr][nc];
          if (!target) {
            moves.push({ from: { row, col }, to: { row: nr, col: nc }, piece, captured: null });
          } else {
            if (target.side !== piece.side) {
              moves.push({ from: { row, col }, to: { row: nr, col: nc }, piece, captured: target });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'cannon': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        let nr = row + dr;
        let nc = col + dc;
        let jumped = false;
        while (isInsideBoard(nr, nc)) {
          const target = board[nr][nc];
          if (!jumped) {
            if (!target) {
              moves.push({ from: { row, col }, to: { row: nr, col: nc }, piece, captured: null });
            } else {
              jumped = true; // Found cannon screen (炮架)
            }
          } else if (target) {
            if (target.side !== piece.side) {
              moves.push({ from: { row, col }, to: { row: nr, col: nc }, piece, captured: target });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'soldier': {
      const forward = piece.side === 'red' ? -1 : 1;
      addIfValid(row + forward, col);
      if (hasCrossedRiver(row, piece.side)) {
        addIfValid(row, col - 1);
        addIfValid(row, col + 1);
      }
      break;
    }
  }

  return moves;
}

export function applyMove(board: BoardGrid, move: Move): BoardGrid {
  const next = cloneBoard(board);
  const moving = next[move.from.row][move.from.col];
  next[move.from.row][move.from.col] = null;
  next[move.to.row][move.to.col] = moving;
  return next;
}

export function isInCheck(board: BoardGrid, side: Side): boolean {
  const genPos = findGeneral(board, side);
  if (!genPos) return true;

  const { row, col } = genPos;
  const enemy = oppositeSide(side);

  // 1. Orthogonal rays: enemy Chariot, Flying General, and enemy Cannon behind 1 screen
  const orthoDirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of orthoDirs) {
    let r = row + dr;
    let c = col + dc;
    let jumped = false;
    while (r >= 0 && r < BOARD_ROWS && c >= 0 && c < BOARD_COLS) {
      const p = board[r][c];
      if (p) {
        if (!jumped) {
          if (p.side === enemy && (p.type === 'chariot' || p.type === 'general')) {
            return true;
          }
          jumped = true;
        } else {
          if (p.side === enemy && p.type === 'cannon') {
            return true;
          }
          break;
        }
      }
      r += dr;
      c += dc;
    }
  }

  // 2. Enemy Horses via 4 diagonal horse-leg squares
  const diagLegs = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  for (const [dr, dc] of diagLegs) {
    const legR = row + dr;
    const legC = col + dc;
    if (!isInsideBoard(legR, legC) || board[legR][legC] !== null) continue;

    const h1R = row + dr * 2;
    const h1C = col + dc;
    if (isInsideBoard(h1R, h1C)) {
      const p1 = board[h1R][h1C];
      if (p1 && p1.side === enemy && p1.type === 'horse') return true;
    }

    const h2R = row + dr;
    const h2C = col + dc * 2;
    if (isInsideBoard(h2R, h2C)) {
      const p2 = board[h2R][h2C];
      if (p2 && p2.side === enemy && p2.type === 'horse') return true;
    }
  }

  // 3. Enemy Soldiers (forward attack + sideways if enemy soldier has crossed the river)
  const fwdR = row + (side === 'red' ? -1 : 1);
  if (isInsideBoard(fwdR, col)) {
    const p = board[fwdR][col];
    if (p && p.side === enemy && p.type === 'soldier') return true;
  }
  if (hasCrossedRiver(row, enemy)) {
    if (col - 1 >= 0) {
      const p = board[row][col - 1];
      if (p && p.side === enemy && p.type === 'soldier') return true;
    }
    if (col + 1 < BOARD_COLS) {
      const p = board[row][col + 1];
      if (p && p.side === enemy && p.type === 'soldier') return true;
    }
  }

  return false;
}

export function getLegalMovesForSquare(board: BoardGrid, row: number, col: number): Move[] {
  const piece = board[row]?.[col];
  if (!piece) return [];

  const pseudo = getPseudoLegalMoves(board, row, col);
  return pseudo.filter((move) => {
    const after = applyMove(board, move);
    if (areGeneralsFacing(after)) return false;
    return !isInCheck(after, piece.side);
  });
}

export function getAllLegalMoves(board: BoardGrid, side: Side): Move[] {
  const all: Move[] = [];
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const p = board[r][c];
      if (p && p.side === side) {
        all.push(...getLegalMovesForSquare(board, r, c));
      }
    }
  }
  return all;
}

export function getGameOutcome(board: BoardGrid, sideToMove: Side): GameOutcome {
  if (!findGeneral(board, 'red')) {
    return { winner: 'black', reason: 'king_captured' };
  }
  if (!findGeneral(board, 'black')) {
    return { winner: 'red', reason: 'king_captured' };
  }

  const legalMoves = getAllLegalMoves(board, sideToMove);
  if (legalMoves.length === 0) {
    const inCheck = isInCheck(board, sideToMove);
    return {
      winner: oppositeSide(sideToMove),
      reason: inCheck ? 'checkmate' : 'stalemate',
    };
  }

  return { winner: null, reason: null };
}

export function evaluateArmyForce(board: BoardGrid): ArmyForce {
  let red = 0;
  let black = 0;
  let redHasGeneral = false;
  let blackHasGeneral = false;

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type === 'general') {
        if (p.side === 'red') redHasGeneral = true;
        else blackHasGeneral = true;
      } else {
        const val = PIECE_FORCE_VALUES[p.type];
        if (p.side === 'red') red += val;
        else black += val;
      }
    }
  }

  if (redHasGeneral) red += 1000;
  if (blackHasGeneral) black += 1000;

  return {
    red,
    black,
    redPercent: Math.max(0, Math.min(100, Math.round((red / MAX_ARMY_FORCE) * 100))),
    blackPercent: Math.max(0, Math.min(100, Math.round((black / MAX_ARMY_FORCE) * 100))),
    maxForce: MAX_ARMY_FORCE,
  };
}

const RED_NUMERALS = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const BLACK_NUMERALS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Formats a Xiangqi move into authentic Chinese notation (e.g., "炮二平五", "傌八进七", "车1进2").
 */
export function formatXiangqiNotation(move: Move): string {
  const char = getPieceChar(move.piece.type, move.piece.side);
  const isRed = move.piece.side === 'red';
  const fileLabel = (col: number) => (isRed ? RED_NUMERALS[col] : BLACK_NUMERALS[col]);
  const stepLabel = (steps: number) => {
    const clamped = Math.max(1, Math.min(9, steps));
    return isRed ? ['一', '二', '三', '四', '五', '六', '七', '八', '九'][clamped - 1] : String(clamped);
  };

  const fromCol = fileLabel(move.from.col);
  const dr = move.to.row - move.from.row;
  const dc = move.to.col - move.from.col;

  if (dr === 0) {
    return `${char}${fromCol}平${fileLabel(move.to.col)}`;
  }

  const isForward = isRed ? dr < 0 : dr > 0;
  const verb = isForward ? '进' : '退';

  // Straight-moving pieces use step count; diagonal/knight pieces use destination file
  if (dc === 0) {
    return `${char}${fromCol}${verb}${stepLabel(Math.abs(dr))}`;
  }
  return `${char}${fromCol}${verb}${fileLabel(move.to.col)}`;
}
