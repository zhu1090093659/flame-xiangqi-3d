export type Side = 'red' | 'black';

export type PieceType =
  | 'general'
  | 'advisor'
  | 'elephant'
  | 'horse'
  | 'chariot'
  | 'cannon'
  | 'soldier';

export interface Piece {
  id: string;
  side: Side;
  type: PieceType;
}

export type BoardGrid = (Piece | null)[][];

export interface BoardPos {
  row: number; // 0..9 (Black at 0..4, Red at 5..9)
  col: number; // 0..8
}

export interface Move {
  from: BoardPos;
  to: BoardPos;
  piece: Piece;
  captured: Piece | null;
}

export type GamePhase = 'title' | 'diagnostic' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'campaign' | 'free';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type CameraPreset = 'player' | 'top' | 'side' | 'arena';

export type BattleIntensity = 'move' | 'crossRiver' | 'capture' | 'cannonBlast' | 'check' | 'checkmate';

export interface BattleLogEntry {
  id: number;
  turnNumber: number;
  side: Side;
  pieceType: PieceType;
  pieceChar: string;
  heroTitle: string;
  notation: string;
  skillName: string;
  dialogue: string;
  intensity: BattleIntensity;
  capturedChar: string | null;
  capturedTitle: string | null;
  damageNumber: number;
  isCheck: boolean;
  isCheckmate: boolean;
}

export interface GameOutcome {
  winner: Side | null;
  reason: 'checkmate' | 'stalemate' | 'king_captured' | null;
}

export interface ArmyForce {
  red: number;
  black: number;
  redPercent: number;
  blackPercent: number;
  maxForce: number;
}
