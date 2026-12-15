import type { BoardGrid, BoardPos, Move, PieceType, Side } from '../types';
import { getLegalMovesForSquare } from '../xiangqiRules';

const PIECE_TO_FEN: Record<PieceType, string> = {
  general: 'k',
  advisor: 'a',
  elephant: 'b',
  horse: 'n',
  chariot: 'r',
  cannon: 'c',
  soldier: 'p',
};

const UCI_MOVE_RE = /^([a-i])(10|[1-9])([a-i])(10|[1-9])$/;

export const INITIAL_XIANGQI_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

/**
 * Converts our 10x9 BoardGrid (row 0 = Black back rank, row 9 = Red back rank)
 * into a Fairy-Stockfish Xiangqi FEN string.
 */
export function boardToXiangqiFen(
  board: BoardGrid,
  sideToMove: Side,
  fullmoveNumber = 1,
): string {
  const ranks: string[] = [];
  for (let r = 0; r < 10; r++) {
    let rank = '';
    let empty = 0;
    for (let c = 0; c < 9; c++) {
      const piece = board[r]?.[c];
      if (!piece) {
        empty++;
      } else {
        if (empty > 0) {
          rank += String(empty);
          empty = 0;
        }
        const ch = PIECE_TO_FEN[piece.type];
        rank += piece.side === 'red' ? ch.toUpperCase() : ch;
      }
    }
    if (empty > 0) {
      rank += String(empty);
    }
    ranks.push(rank);
  }
  const stm = sideToMove === 'red' ? 'w' : 'b';
  const moveNum = Math.max(1, Math.floor(fullmoveNumber));
  return `${ranks.join('/')} ${stm} - - 0 ${moveNum}`;
}

/**
 * Converts a board coordinate (row 0..9, col 0..8) to Fairy-Stockfish UCI square (a1..i10).
 * Row 0 (Black back rank) -> rank 10; Row 9 (Red back rank) -> rank 1.
 */
export function posToUciSquare(pos: BoardPos): string {
  const file = String.fromCharCode(97 + pos.col);
  const rank = 10 - pos.row;
  return `${file}${rank}`;
}

export function coordsToUci(from: BoardPos, to: BoardPos): string {
  return `${posToUciSquare(from)}${posToUciSquare(to)}`;
}

export function moveToUci(move: Move): string {
  return coordsToUci(move.from, move.to);
}

export function parseUciCoords(uci: string): { from: BoardPos; to: BoardPos } | null {
  const trimmed = uci.trim().toLowerCase();
  const match = UCI_MOVE_RE.exec(trimmed);
  if (!match) return null;

  const fromCol = match[1].charCodeAt(0) - 97;
  const fromRow = 10 - Number(match[2]);
  const toCol = match[3].charCodeAt(0) - 97;
  const toRow = 10 - Number(match[4]);

  if (
    fromRow < 0 ||
    fromRow > 9 ||
    toRow < 0 ||
    toRow > 9 ||
    fromCol < 0 ||
    fromCol > 8 ||
    toCol < 0 ||
    toCol > 8
  ) {
    return null;
  }

  return {
    from: { row: fromRow, col: fromCol },
    to: { row: toRow, col: toCol },
  };
}

/**
 * Resolves a UCI move string against the current board and strictly verifies legality.
 */
export function uciToMove(board: BoardGrid, side: Side, uci: string): Move | null {
  const coords = parseUciCoords(uci);
  if (!coords) return null;
  const piece = board[coords.from.row]?.[coords.from.col];
  if (!piece || piece.side !== side) return null;
  const legal = getLegalMovesForSquare(board, coords.from.row, coords.from.col);
  return (
    legal.find((m) => m.to.row === coords.to.row && m.to.col === coords.to.col) ?? null
  );
}

export interface ParsedUciInfo {
  depth?: number;
  nodes?: number;
  scoreCp?: number;
  scoreMate?: number;
}

export function parseUciInfoLine(line: string): ParsedUciInfo | null {
  if (!line.startsWith('info ')) return null;
  const info: ParsedUciInfo = {};
  const depthMatch = /\bdepth\s+(\d+)/.exec(line);
  if (depthMatch) info.depth = Number(depthMatch[1]);

  const nodesMatch = /\bnodes\s+(\d+)/.exec(line);
  if (nodesMatch) info.nodes = Number(nodesMatch[1]);

  const cpMatch = /\bscore\s+cp\s+(-?\d+)/.exec(line);
  if (cpMatch) info.scoreCp = Number(cpMatch[1]);

  const mateMatch = /\bscore\s+mate\s+(-?\d+)/.exec(line);
  if (mateMatch) info.scoreMate = Number(mateMatch[1]);

  return info;
}
