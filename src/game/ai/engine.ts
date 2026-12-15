import type { BoardGrid, Difficulty, Move, Side } from '../types';
import {
  ADVISOR_DELTAS,
  BASE_PIECE_VALUE,
  BLACK,
  BLACK_TAG,
  DIFFICULTY_CONFIGS,
  type DifficultyConfig,
  ELEPHANT_DELTAS,
  ELEPHANT_EYES,
  IN_BOARD,
  IN_PALACE,
  INF_SCORE,
  MATE_BOUND,
  MATE_SCORE,
  MAX_MOVES_PER_PLY,
  MAX_PLY,
  MIRROR_SQ,
  ORTHO_DELTAS,
  PHASE_WEIGHTS,
  PIECE_TYPE_TO_PT,
  PT_ADVISOR,
  PT_CANNON,
  PT_CHARIOT,
  PT_ELEPHANT,
  PT_GENERAL,
  PT_HORSE,
  PT_SOLDIER,
  RED,
  RED_TAG,
  ZOBRIST_HI,
  ZOBRIST_LO,
  ZOBRIST_SIDE_HI,
  ZOBRIST_SIDE_LO,
  moveFrom,
  moveTo,
  sideToIndex,
  squareCol,
  squareRow,
  toSquare,
} from './constants';
import { PST_EG, PST_MG, evaluatePosition } from './eval';
import {
  type AiEngineBackend,
  difficultyToSkillLevel,
  getSkillLevelProfile,
} from './skillLevels';

const TT_BITS = 19;
const TT_SIZE = 1 << TT_BITS; // 524,288 entries (~7 MB)
const TT_MASK = TT_SIZE - 1;

const TT_EMPTY = 0;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

const UNDO_CAP = MAX_PLY + 24;
const REP_CAP = 512;
const PERPETUAL_CHECK_SCORE = 20000;

// Precomputed LMR table: reductions[depth][moveIndex]
const LMR_TABLE: Uint8Array[] = Array.from({ length: 32 }, (_, d) => {
  const row = new Uint8Array(64);
  for (let m = 1; m < 64; m++) {
    if (d >= 3 && m >= 3) {
      row[m] = Math.max(1, Math.min(d - 2, Math.floor(0.65 + (Math.log(d) * Math.log(m)) / 2.25)));
    }
  }
  return row;
});

export interface PositionHashEntry {
  hi: number;
  lo: number;
  inCheck: boolean;
}

export interface SearchOptions {
  timeBudgetMs?: number;
  hardTimeLimitMs?: number;
  maxDepth?: number;
  skillLevel?: number;
  configOverride?: Partial<DifficultyConfig>;
  historyHashes?: readonly PositionHashEntry[];
  useBook?: boolean;
  bookLookup?: (pos: XiangqiPosition, maxPly: number, randomness: number) => number;
  plyCount?: number;
}

export interface SearchResult {
  move: Move | null;
  encodedMove: number;
  score: number;
  depth: number;
  nodes: number;
  elapsedMs: number;
  source: 'book' | 'search' | 'forced' | 'none';
  backend?: AiEngineBackend;
  skillLevel?: number;
}

export interface MoveQualityResult {
  bestScore: number;
  playedScore: number;
  cpLoss: number;
  isBestMove: boolean;
  isBlunder: boolean;
}

export class XiangqiPosition {
  readonly board = new Uint8Array(256);
  readonly pieceSq = new Uint8Array(64);
  readonly pieceTypeAtSlot = new Uint8Array(64);
  readonly sqToSlot = new Int8Array(256);
  readonly sideSlotCount = new Uint8Array(2);
  readonly kingSq = new Uint8Array(2);
  readonly heavyCount = new Uint8Array(2);

  sideToMove = RED;
  hashHi = 0;
  hashLo = 0;
  mgScoreRed = 0;
  egScoreRed = 0;
  phase = 0;

  private readonly undoCapturedPiece = new Uint8Array(UNDO_CAP);
  private readonly undoCapturedSlot = new Int8Array(UNDO_CAP);
  private readonly undoHashHi = new Uint32Array(UNDO_CAP);
  private readonly undoHashLo = new Uint32Array(UNDO_CAP);
  private readonly undoMgRed = new Int32Array(UNDO_CAP);
  private readonly undoEgRed = new Int32Array(UNDO_CAP);
  private readonly undoPhase = new Int16Array(UNDO_CAP);
  private plyPtr = 0;

  // Scratch buffers for SEE (zero allocation)
  private readonly seeRemovedSq = new Uint8Array(24);
  private readonly seeRemovedPiece = new Uint8Array(24);
  private readonly seeGain = new Int32Array(24);

  constructor() {
    this.sqToSlot.fill(-1);
  }

  loadInitialPosition(): void {
    const backRank = [
      PT_CHARIOT,
      PT_HORSE,
      PT_ELEPHANT,
      PT_ADVISOR,
      PT_GENERAL,
      PT_ADVISOR,
      PT_ELEPHANT,
      PT_HORSE,
      PT_CHARIOT,
    ];
    this.board.fill(0);
    this.pieceSq.fill(0);
    this.pieceTypeAtSlot.fill(0);
    this.sqToSlot.fill(-1);
    this.sideSlotCount[0] = 0;
    this.sideSlotCount[1] = 0;
    this.kingSq[0] = 0;
    this.kingSq[1] = 0;
    this.heavyCount[0] = 0;
    this.heavyCount[1] = 0;
    this.sideToMove = RED;
    this.hashHi = 0;
    this.hashLo = 0;
    this.mgScoreRed = 0;
    this.egScoreRed = 0;
    this.phase = 0;
    this.plyPtr = 0;

    const place = (r: number, c: number, sIdx: number, pt: number) => {
      const sq = toSquare(r, c);
      const piece = (sIdx === RED ? RED_TAG : BLACK_TAG) | pt;
      const baseSlot = sIdx === RED ? 0 : 32;
      const slot = baseSlot + this.sideSlotCount[sIdx]++;
      this.board[sq] = piece;
      this.pieceSq[slot] = sq;
      this.pieceTypeAtSlot[slot] = pt;
      this.sqToSlot[sq] = slot;
      if (pt === PT_GENERAL) this.kingSq[sIdx] = sq;
      else if (pt === PT_CHARIOT || pt === PT_CANNON || pt === PT_HORSE) this.heavyCount[sIdx]++;

      const key = (piece << 8) | sq;
      this.hashHi = (this.hashHi ^ ZOBRIST_HI[key]) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_LO[key]) >>> 0;
      if (sIdx === RED) {
        this.mgScoreRed += PST_MG[key];
        this.egScoreRed += PST_EG[key];
      } else {
        this.mgScoreRed -= PST_MG[key];
        this.egScoreRed -= PST_EG[key];
      }
      this.phase += PHASE_WEIGHTS[pt];
    };

    for (let c = 0; c < 9; c++) {
      place(0, c, BLACK, backRank[c]);
      place(9, c, RED, backRank[c]);
    }
    place(2, 1, BLACK, PT_CANNON);
    place(2, 7, BLACK, PT_CANNON);
    place(7, 1, RED, PT_CANNON);
    place(7, 7, RED, PT_CANNON);
    for (let c = 0; c < 9; c += 2) {
      place(3, c, BLACK, PT_SOLDIER);
      place(6, c, RED, PT_SOLDIER);
    }
  }

  loadFromGrid(grid: BoardGrid, side: Side): void {
    this.board.fill(0);
    this.pieceSq.fill(0);
    this.pieceTypeAtSlot.fill(0);
    this.sqToSlot.fill(-1);
    this.sideSlotCount[0] = 0;
    this.sideSlotCount[1] = 0;
    this.kingSq[0] = 0;
    this.kingSq[1] = 0;
    this.heavyCount[0] = 0;
    this.heavyCount[1] = 0;
    this.sideToMove = sideToIndex(side);
    this.hashHi = 0;
    this.hashLo = 0;
    this.mgScoreRed = 0;
    this.egScoreRed = 0;
    this.phase = 0;
    this.plyPtr = 0;

    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const cell = grid[r]?.[c];
        if (!cell) continue;
        const sq = toSquare(r, c);
        const sIdx = cell.side === 'red' ? RED : BLACK;
        const pt = PIECE_TYPE_TO_PT[cell.type];
        const piece = (sIdx === RED ? RED_TAG : BLACK_TAG) | pt;

        const baseSlot = sIdx === RED ? 0 : 32;
        const count = this.sideSlotCount[sIdx];
        if (count >= 32) continue;
        const slot = baseSlot + count;
        this.sideSlotCount[sIdx] = count + 1;

        this.board[sq] = piece;
        this.pieceSq[slot] = sq;
        this.pieceTypeAtSlot[slot] = pt;
        this.sqToSlot[sq] = slot;

        if (pt === PT_GENERAL) {
          this.kingSq[sIdx] = sq;
        } else if (pt === PT_CHARIOT || pt === PT_CANNON || pt === PT_HORSE) {
          this.heavyCount[sIdx]++;
        }

        const key = (piece << 8) | sq;
        this.hashHi = (this.hashHi ^ ZOBRIST_HI[key]) >>> 0;
        this.hashLo = (this.hashLo ^ ZOBRIST_LO[key]) >>> 0;

        if (sIdx === RED) {
          this.mgScoreRed += PST_MG[key];
          this.egScoreRed += PST_EG[key];
        } else {
          this.mgScoreRed -= PST_MG[key];
          this.egScoreRed -= PST_EG[key];
        }
        this.phase += PHASE_WEIGHTS[pt];
      }
    }

    if (this.sideToMove === BLACK) {
      this.hashHi = (this.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;
    }
  }

  /**
   * Computes the horizontally mirrored Zobrist hash (col -> 8 - col) for opening book symmetry.
   */
  computeMirroredHash(): { hi: number; lo: number } {
    let hi = 0;
    let lo = 0;
    for (let s = 0; s < 2; s++) {
      const start = s === RED ? 0 : 32;
      const end = start + this.sideSlotCount[s];
      for (let i = start; i < end; i++) {
        const sq = this.pieceSq[i];
        if (sq === 0) continue;
        const piece = this.board[sq];
        const mSq = MIRROR_SQ[sq];
        const key = (piece << 8) | mSq;
        hi = (hi ^ ZOBRIST_HI[key]) >>> 0;
        lo = (lo ^ ZOBRIST_LO[key]) >>> 0;
      }
    }
    if (this.sideToMove === BLACK) {
      hi = (hi ^ ZOBRIST_SIDE_HI) >>> 0;
      lo = (lo ^ ZOBRIST_SIDE_LO) >>> 0;
    }
    return { hi, lo };
  }

  makeMove(move: number): void {
    const from = (move >> 8) & 255;
    const to = move & 255;
    const piece = this.board[from];
    const captured = this.board[to];
    const pt = piece & 7;
    const movingSide = (piece & BLACK_TAG) !== 0 ? BLACK : RED;

    const idx = this.plyPtr++;
    this.undoCapturedPiece[idx] = captured;
    this.undoHashHi[idx] = this.hashHi;
    this.undoHashLo[idx] = this.hashLo;
    this.undoMgRed[idx] = this.mgScoreRed;
    this.undoEgRed[idx] = this.egScoreRed;
    this.undoPhase[idx] = this.phase;

    const fromKey = (piece << 8) | from;
    const toKey = (piece << 8) | to;
    let hHi = (this.hashHi ^ ZOBRIST_HI[fromKey] ^ ZOBRIST_HI[toKey] ^ ZOBRIST_SIDE_HI) >>> 0;
    let hLo = (this.hashLo ^ ZOBRIST_LO[fromKey] ^ ZOBRIST_LO[toKey] ^ ZOBRIST_SIDE_LO) >>> 0;

    const mgDelta = PST_MG[toKey] - PST_MG[fromKey];
    const egDelta = PST_EG[toKey] - PST_EG[fromKey];
    if (movingSide === RED) {
      this.mgScoreRed += mgDelta;
      this.egScoreRed += egDelta;
    } else {
      this.mgScoreRed -= mgDelta;
      this.egScoreRed -= egDelta;
    }

    if (captured !== 0) {
      const capSlot = this.sqToSlot[to];
      this.undoCapturedSlot[idx] = capSlot;
      this.pieceSq[capSlot] = 0;

      const capKey = (captured << 8) | to;
      hHi = (hHi ^ ZOBRIST_HI[capKey]) >>> 0;
      hLo = (hLo ^ ZOBRIST_LO[capKey]) >>> 0;

      const capPt = captured & 7;
      if (movingSide === RED) {
        this.mgScoreRed += PST_MG[capKey];
        this.egScoreRed += PST_EG[capKey];
        if (capPt === PT_GENERAL) this.kingSq[BLACK] = 0;
        else if (capPt === PT_CHARIOT || capPt === PT_CANNON || capPt === PT_HORSE) {
          this.heavyCount[BLACK]--;
        }
      } else {
        this.mgScoreRed -= PST_MG[capKey];
        this.egScoreRed -= PST_EG[capKey];
        if (capPt === PT_GENERAL) this.kingSq[RED] = 0;
        else if (capPt === PT_CHARIOT || capPt === PT_CANNON || capPt === PT_HORSE) {
          this.heavyCount[RED]--;
        }
      }
      this.phase -= PHASE_WEIGHTS[capPt];
    } else {
      this.undoCapturedSlot[idx] = -1;
    }

    const moveSlot = this.sqToSlot[from];
    this.board[from] = 0;
    this.board[to] = piece;
    this.pieceSq[moveSlot] = to;
    this.sqToSlot[from] = -1;
    this.sqToSlot[to] = moveSlot;

    if (pt === PT_GENERAL) {
      this.kingSq[movingSide] = to;
    }

    this.hashHi = hHi;
    this.hashLo = hLo;
    this.sideToMove ^= 1;
  }

  unmakeMove(move: number): void {
    const idx = --this.plyPtr;
    const from = (move >> 8) & 255;
    const to = move & 255;
    const piece = this.board[to];
    const captured = this.undoCapturedPiece[idx];
    const capSlot = this.undoCapturedSlot[idx];
    const pt = piece & 7;
    const movingSide = (piece & BLACK_TAG) !== 0 ? BLACK : RED;

    const moveSlot = this.sqToSlot[to];
    this.board[from] = piece;
    this.board[to] = captured;
    this.pieceSq[moveSlot] = from;
    this.sqToSlot[from] = moveSlot;

    if (captured !== 0) {
      this.pieceSq[capSlot] = to;
      this.sqToSlot[to] = capSlot;
      const capPt = captured & 7;
      const enemySide = movingSide ^ 1;
      if (capPt === PT_GENERAL) this.kingSq[enemySide] = to;
      else if (capPt === PT_CHARIOT || capPt === PT_CANNON || capPt === PT_HORSE) {
        this.heavyCount[enemySide]++;
      }
    } else {
      this.sqToSlot[to] = -1;
    }

    if (pt === PT_GENERAL) {
      this.kingSq[movingSide] = from;
    }

    this.hashHi = this.undoHashHi[idx];
    this.hashLo = this.undoHashLo[idx];
    this.mgScoreRed = this.undoMgRed[idx];
    this.egScoreRed = this.undoEgRed[idx];
    this.phase = this.undoPhase[idx];
    this.sideToMove ^= 1;
  }

  makeNullMove(): void {
    this.sideToMove ^= 1;
    this.hashHi = (this.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
    this.hashLo = (this.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;
  }

  unmakeNullMove(): void {
    this.sideToMove ^= 1;
    this.hashHi = (this.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
    this.hashLo = (this.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;
  }

  /**
   * O(1) attack detection from side's General square, covering:
   * enemy Soldiers, Horses (with leg checks), Chariots, Cannons, and Flying General.
   */
  isInCheck(side: number): boolean {
    const ksq = this.kingSq[side];
    if (ksq === 0) return true;

    const board = this.board;
    const enemyTag = side === RED ? BLACK_TAG : RED_TAG;
    const enemySoldier = enemyTag | PT_SOLDIER;

    // 1. Enemy soldiers
    const forwardSq = side === RED ? ksq - 16 : ksq + 16;
    if (board[forwardSq] === enemySoldier) return true;
    // Sideways soldier attack is only legal if the enemy soldier has crossed the river
    // (For a king in its own palace, the king is always across the river for enemy soldiers)
    const enemyCrossed = side === RED ? (ksq & 0x80) !== 0 : (ksq & 0x80) === 0;
    if (enemyCrossed && (board[ksq - 1] === enemySoldier || board[ksq + 1] === enemySoldier)) {
      return true;
    }

    // 2. Enemy horses (4 diagonal legs cover all 8 knight attacks!)
    const enemyHorse = enemyTag | PT_HORSE;
    if (board[ksq - 17] === 0 && (board[ksq - 33] === enemyHorse || board[ksq - 18] === enemyHorse)) {
      return true;
    }
    if (board[ksq - 15] === 0 && (board[ksq - 31] === enemyHorse || board[ksq - 14] === enemyHorse)) {
      return true;
    }
    if (board[ksq + 15] === 0 && (board[ksq + 31] === enemyHorse || board[ksq + 14] === enemyHorse)) {
      return true;
    }
    if (board[ksq + 17] === 0 && (board[ksq + 33] === enemyHorse || board[ksq + 18] === enemyHorse)) {
      return true;
    }

    // 3. Orthogonal rays: enemy Chariot, Flying General, and Cannon behind 1 screen
    const enemyChariot = enemyTag | PT_CHARIOT;
    const enemyCannon = enemyTag | PT_CANNON;
    const enemyGeneral = enemyTag | PT_GENERAL;

    for (let dir = 0; dir < 4; dir++) {
      const delta = ORTHO_DELTAS[dir];
      let sq = ksq + delta;
      // First blocker
      while (IN_BOARD[sq]) {
        const p = board[sq];
        if (p !== 0) {
          if (p === enemyChariot || p === enemyGeneral) return true;
          // Screen found -> continue searching for enemy Cannon
          sq += delta;
          while (IN_BOARD[sq]) {
            const p2 = board[sq];
            if (p2 !== 0) {
              if (p2 === enemyCannon) return true;
              break;
            }
            sq += delta;
          }
          break;
        }
        sq += delta;
      }
    }

    return false;
  }

  /**
   * Generates pseudo-legal moves into `out[offset..]` and returns the count written.
   */
  generatePseudoMoves(out: Int32Array, offset: number, capturesOnly: boolean): number {
    const side = this.sideToMove;
    const selfTag = side === RED ? RED_TAG : BLACK_TAG;
    const enemyTag = side === RED ? BLACK_TAG : RED_TAG;
    const board = this.board;
    const pieceSq = this.pieceSq;
    const start = side === RED ? 0 : 32;
    const end = start + this.sideSlotCount[side];

    let count = 0;

    for (let i = start; i < end; i++) {
      const sq = pieceSq[i];
      if (sq === 0) continue;
      const pt = this.pieceTypeAtSlot[i];

      if (pt === PT_CHARIOT) {
        for (let dir = 0; dir < 4; dir++) {
          const d = ORTHO_DELTAS[dir];
          let to = sq + d;
          while (IN_BOARD[to]) {
            const target = board[to];
            if (target === 0) {
              if (!capturesOnly) out[offset + count++] = (sq << 8) | to;
            } else {
              if ((target & enemyTag) !== 0) out[offset + count++] = (sq << 8) | to;
              break;
            }
            to += d;
          }
        }
      } else if (pt === PT_CANNON) {
        for (let dir = 0; dir < 4; dir++) {
          const d = ORTHO_DELTAS[dir];
          let to = sq + d;
          while (IN_BOARD[to]) {
            const target = board[to];
            if (target === 0) {
              if (!capturesOnly) out[offset + count++] = (sq << 8) | to;
            } else {
              // Screen found; search for capture target behind it
              to += d;
              while (IN_BOARD[to]) {
                const target2 = board[to];
                if (target2 !== 0) {
                  if ((target2 & enemyTag) !== 0) out[offset + count++] = (sq << 8) | to;
                  break;
                }
                to += d;
              }
              break;
            }
            to += d;
          }
        }
      } else if (pt === PT_HORSE) {
        if (board[sq - 16] === 0) {
          let to = sq - 33;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
          to = sq - 31;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
        }
        if (board[sq + 16] === 0) {
          let to = sq + 31;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
          to = sq + 33;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
        }
        if (board[sq - 1] === 0) {
          let to = sq - 18;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
          to = sq + 14;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
        }
        if (board[sq + 1] === 0) {
          let to = sq - 14;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
          to = sq + 18;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
        }
      } else if (pt === PT_SOLDIER) {
        const fwd = side === RED ? sq - 16 : sq + 16;
        if (IN_BOARD[fwd]) {
          const t = board[fwd];
          if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
            out[offset + count++] = (sq << 8) | fwd;
          }
        }
        const crossed = side === RED ? (sq & 0x80) === 0 : (sq & 0x80) !== 0;
        if (crossed) {
          let to = sq - 1;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
          to = sq + 1;
          if (IN_BOARD[to]) {
            const t = board[to];
            if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
              out[offset + count++] = (sq << 8) | to;
            }
          }
        }
      } else if (pt === PT_ADVISOR) {
        for (let k = 0; k < 4; k++) {
          const to = sq + ADVISOR_DELTAS[k];
          if (!IN_PALACE[to]) continue;
          const t = board[to];
          if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
            out[offset + count++] = (sq << 8) | to;
          }
        }
      } else if (pt === PT_ELEPHANT) {
        for (let k = 0; k < 4; k++) {
          const to = sq + ELEPHANT_DELTAS[k];
          if (!IN_BOARD[to] || ((sq ^ to) & 0x80) !== 0) continue;
          if (board[sq + ELEPHANT_EYES[k]] !== 0) continue;
          const t = board[to];
          if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
            out[offset + count++] = (sq << 8) | to;
          }
        }
      } else if (pt === PT_GENERAL) {
        for (let k = 0; k < 4; k++) {
          const to = sq + ORTHO_DELTAS[k];
          if (!IN_PALACE[to]) continue;
          const t = board[to];
          if (capturesOnly ? (t & enemyTag) !== 0 : (t & selfTag) === 0) {
            out[offset + count++] = (sq << 8) | to;
          }
        }
        // Flying General direct capture if generals already face on a clear file (for parity with rules)
        const enemyKingSq = this.kingSq[side ^ 1];
        if (enemyKingSq !== 0 && (sq & 15) === (enemyKingSq & 15)) {
          const step = side === RED ? -16 : 16;
          let cur = sq + step;
          let blocked = false;
          while (cur !== enemyKingSq && IN_BOARD[cur]) {
            if (board[cur] !== 0) {
              blocked = true;
              break;
            }
            cur += step;
          }
          if (!blocked && cur === enemyKingSq) {
            out[offset + count++] = (sq << 8) | enemyKingSq;
          }
        }
      }
    }

    return count;
  }

  /**
   * Verifies that an encoded move is pseudo-legal and strictly legal in the current position.
   */
  isLegalMove(move: number): boolean {
    const from = (move >> 8) & 255;
    const to = move & 255;
    if (!IN_BOARD[from] || !IN_BOARD[to]) return false;
    const piece = this.board[from];
    const selfTag = this.sideToMove === RED ? RED_TAG : BLACK_TAG;
    if ((piece & selfTag) === 0) return false;
    if ((this.board[to] & selfTag) !== 0) return false;

    const tmp = new Int32Array(MAX_MOVES_PER_PLY);
    const n = this.generatePseudoMoves(tmp, 0, false);
    for (let i = 0; i < n; i++) {
      if (tmp[i] === move) {
        const movingSide = this.sideToMove;
        this.makeMove(move);
        const legal = !this.isInCheck(movingSide);
        this.unmakeMove(move);
        return legal;
      }
    }
    return false;
  }

  /**
   * Static Exchange Evaluation (SEE) on capture `from -> to`.
   * Returns approximate material gain/loss for the moving side.
   */
  see(from: number, to: number): number {
    const board = this.board;
    const attacker = board[from];
    const victim = board[to];
    if (victim === 0 || attacker === 0) return 0;

    const gain = this.seeGain;
    const removedSq = this.seeRemovedSq;
    const removedPiece = this.seeRemovedPiece;

    let d = 0;
    let removedCount = 0;

    gain[0] = BASE_PIECE_VALUE[victim & 7];
    let pieceOnTargetVal = BASE_PIECE_VALUE[attacker & 7];

    // Remove initial attacker from board to expose x-ray / cannon batteries
    removedSq[removedCount] = from;
    removedPiece[removedCount] = attacker;
    removedCount++;
    board[from] = 0;

    let stm = ((attacker & BLACK_TAG) !== 0 ? BLACK : RED) ^ 1;

    while (d < 20) {
      const attSq = this.findLeastValuableAttacker(to, stm);
      if (attSq === 0) break;

      const attPiece = board[attSq];
      d++;
      gain[d] = pieceOnTargetVal - gain[d - 1];

      // Standing-pat pruning inside SEE
      if (Math.max(-gain[d - 1], gain[d]) < 0) break;

      pieceOnTargetVal = BASE_PIECE_VALUE[attPiece & 7];
      removedSq[removedCount] = attSq;
      removedPiece[removedCount] = attPiece;
      removedCount++;
      board[attSq] = 0;

      stm ^= 1;
    }

    // Restore temporarily vacated squares
    for (let i = removedCount - 1; i >= 0; i--) {
      board[removedSq[i]] = removedPiece[i];
    }

    while (d > 0) {
      gain[d - 1] = -Math.max(-gain[d - 1], gain[d]);
      d--;
    }

    return gain[0];
  }

  private findLeastValuableAttacker(sq: number, side: number): number {
    const board = this.board;
    const tag = side === RED ? RED_TAG : BLACK_TAG;

    // 1. Soldier (cheapest)
    const soldier = tag | PT_SOLDIER;
    const backSq = side === RED ? sq + 16 : sq - 16;
    if (board[backSq] === soldier) return backSq;
    const crossed = side === RED ? (sq & 0x80) === 0 : (sq & 0x80) !== 0;
    if (crossed) {
      if (board[sq - 1] === soldier) return sq - 1;
      if (board[sq + 1] === soldier) return sq + 1;
    }

    // 2. Advisor (only inside side's palace)
    if (IN_PALACE[sq]) {
      const advisor = tag | PT_ADVISOR;
      const inOwnHalf = side === RED ? (sq & 0x80) !== 0 : (sq & 0x80) === 0;
      if (inOwnHalf) {
        for (let k = 0; k < 4; k++) {
          const from = sq + ADVISOR_DELTAS[k];
          if (IN_PALACE[from] && board[from] === advisor) return from;
        }
      }
    }

    // 3. Elephant (only inside side's half)
    const inOwnHalf = side === RED ? (sq & 0x80) !== 0 : (sq & 0x80) === 0;
    if (inOwnHalf) {
      const elephant = tag | PT_ELEPHANT;
      for (let k = 0; k < 4; k++) {
        const from = sq + ELEPHANT_DELTAS[k];
        if (IN_BOARD[from] && ((sq ^ from) & 0x80) === 0 && board[sq + ELEPHANT_EYES[k]] === 0) {
          if (board[from] === elephant) return from;
        }
      }
    }

    // 4. Horse (4 diagonal legs)
    const horse = tag | PT_HORSE;
    if (board[sq - 17] === 0) {
      if (board[sq - 33] === horse) return sq - 33;
      if (board[sq - 18] === horse) return sq - 18;
    }
    if (board[sq - 15] === 0) {
      if (board[sq - 31] === horse) return sq - 31;
      if (board[sq - 14] === horse) return sq - 14;
    }
    if (board[sq + 15] === 0) {
      if (board[sq + 31] === horse) return sq + 31;
      if (board[sq + 14] === horse) return sq + 14;
    }
    if (board[sq + 17] === 0) {
      if (board[sq + 33] === horse) return sq + 33;
      if (board[sq + 18] === horse) return sq + 18;
    }

    // 5. Cannon (behind 1 screen) & 6. Chariot (direct orthogonal)
    const cannon = tag | PT_CANNON;
    const chariot = tag | PT_CHARIOT;
    let chariotSq = 0;

    for (let dir = 0; dir < 4; dir++) {
      const d = ORTHO_DELTAS[dir];
      let cur = sq + d;
      while (IN_BOARD[cur]) {
        const p = board[cur];
        if (p !== 0) {
          if (p === chariot && chariotSq === 0) {
            chariotSq = cur;
          }
          // Continue behind screen for cannon
          cur += d;
          while (IN_BOARD[cur]) {
            const p2 = board[cur];
            if (p2 !== 0) {
              if (p2 === cannon) return cur;
              break;
            }
            cur += d;
          }
          break;
        }
        cur += d;
      }
    }

    if (chariotSq !== 0) return chariotSq;

    // 7. General
    if (IN_PALACE[sq] && inOwnHalf) {
      const general = tag | PT_GENERAL;
      for (let k = 0; k < 4; k++) {
        const from = sq + ORTHO_DELTAS[k];
        if (IN_PALACE[from] && board[from] === general) return from;
      }
    }

    return 0;
  }
}

export function decodeMove(grid: BoardGrid, encoded: number): Move | null {
  if (encoded === 0) return null;
  const fromSq = moveFrom(encoded);
  const toSq = moveTo(encoded);
  const fr = squareRow(fromSq);
  const fc = squareCol(fromSq);
  const tr = squareRow(toSq);
  const tc = squareCol(toSq);
  const piece = grid[fr]?.[fc];
  if (!piece) return null;
  const captured = grid[tr]?.[tc] ?? null;
  return {
    from: { row: fr, col: fc },
    to: { row: tr, col: tc },
    piece,
    captured,
  };
}

export class XiangqiEngine {
  readonly pos = new XiangqiPosition();

  // Persistent Transposition Table (64-bit hash verification, zero GC)
  private readonly ttKeyHi = new Uint32Array(TT_SIZE);
  private readonly ttKeyLo = new Uint32Array(TT_SIZE);
  private readonly ttScore = new Int16Array(TT_SIZE);
  private readonly ttMove = new Uint16Array(TT_SIZE);
  private readonly ttDepth = new Int8Array(TT_SIZE);
  private readonly ttMeta = new Uint8Array(TT_SIZE); // bits 0..1 flag, bits 2..7 age
  private ttGen = 0;

  // Per-ply preallocated move & score buffers
  private readonly moveBuf = new Int32Array((MAX_PLY + 8) * MAX_MOVES_PER_PLY);
  private readonly scoreBuf = new Int32Array((MAX_PLY + 8) * MAX_MOVES_PER_PLY);

  // Heuristics
  private readonly killer1 = new Uint16Array(MAX_PLY + 8);
  private readonly killer2 = new Uint16Array(MAX_PLY + 8);
  // History indexed by (pieceCode (8..22) << 8) | toSq -> size 24 * 256
  private readonly history = new Int32Array(24 * 256);
  // Countermove indexed by (prevPiece << 8) | prevTo
  private readonly counterMoves = new Uint16Array(24 * 256);

  // Repetition history stack (game history + search path)
  private readonly repHashHi = new Uint32Array(REP_CAP);
  private readonly repHashLo = new Uint32Array(REP_CAP);
  private readonly repInCheck = new Uint8Array(REP_CAP);
  private baseHistLen = 0;

  // Search control state
  private nodes = 0;
  private startTime = 0;
  private softDeadline = 0;
  private hardDeadline = 0;
  private aborted = false;
  private currentIterDepth = 1;
  private rootSide = RED;
  private useFullPruning = true;
  private multiPvMargin = 0;

  // Root candidate tracking (for easy controlled variety & diagnostics)
  private readonly rootMoves = new Int32Array(MAX_MOVES_PER_PLY);
  private readonly rootScores = new Int32Array(MAX_MOVES_PER_PLY);
  private rootMoveCount = 0;

  reset(): void {
    this.ttKeyHi.fill(0);
    this.ttKeyLo.fill(0);
    this.ttScore.fill(0);
    this.ttMove.fill(0);
    this.ttDepth.fill(0);
    this.ttMeta.fill(0);
    this.ttGen = 0;
    this.killer1.fill(0);
    this.killer2.fill(0);
    this.history.fill(0);
    this.counterMoves.fill(0);
  }

  search(
    grid: BoardGrid,
    side: Side,
    difficulty: Difficulty = 'normal',
    options: SearchOptions = {},
  ): SearchResult {
    const t0 = performance.now();
    this.pos.loadFromGrid(grid, side);
    this.rootSide = this.pos.sideToMove;

    const resolvedLevel =
      typeof options.skillLevel === 'number'
        ? getSkillLevelProfile(options.skillLevel).level
        : difficultyToSkillLevel(difficulty);
    const baseCfg =
      typeof options.skillLevel === 'number'
        ? getSkillLevelProfile(options.skillLevel).tsConfig
        : DIFFICULTY_CONFIGS[difficulty];
    const cfg: DifficultyConfig = options.configOverride
      ? { ...baseCfg, ...options.configOverride }
      : baseCfg;
    const maxDepth = options.maxDepth ?? cfg.maxDepth;
    const timeBudgetMs = options.timeBudgetMs ?? cfg.timeBudgetMs;
    const hardTimeLimitMs = options.hardTimeLimitMs ?? cfg.hardTimeLimitMs;
    this.useFullPruning = cfg.useFullPruning;
    this.multiPvMargin = cfg.multiPvMargin;

    // 1. Generate all legal root moves first
    const pseudoCount = this.pos.generatePseudoMoves(this.moveBuf, 0, false);
    this.rootMoveCount = 0;
    for (let i = 0; i < pseudoCount; i++) {
      const m = this.moveBuf[i];
      this.pos.makeMove(m);
      const legal = !this.pos.isInCheck(this.rootSide);
      this.pos.unmakeMove(m);
      if (legal) {
        this.rootMoves[this.rootMoveCount++] = m;
      }
    }

    if (this.rootMoveCount === 0) {
      return {
        move: null,
        encodedMove: 0,
        score: -MATE_SCORE,
        depth: 0,
        nodes: 0,
        elapsedMs: performance.now() - t0,
        source: 'none',
        backend: 'ts',
        skillLevel: resolvedLevel,
      };
    }

    // Single legal move -> return immediately!
    if (this.rootMoveCount === 1) {
      const only = this.rootMoves[0];
      return {
        move: decodeMove(grid, only),
        encodedMove: only,
        score: 0,
        depth: 1,
        nodes: 1,
        elapsedMs: performance.now() - t0,
        source: 'forced',
        backend: 'ts',
        skillLevel: resolvedLevel,
      };
    }

    // 2. Opening book lookup
    const useBook = options.useBook ?? true;
    if (useBook && options.bookLookup && cfg.maxBookPly > 0) {
      const plyEstimate = options.plyCount ?? (options.historyHashes?.length ?? 0);
      if (plyEstimate < cfg.maxBookPly) {
        const bookMove = options.bookLookup(this.pos, cfg.maxBookPly, cfg.bookRandomness);
        if (bookMove !== 0 && this.pos.isLegalMove(bookMove)) {
          return {
            move: decodeMove(grid, bookMove),
            encodedMove: bookMove,
            score: 0,
            depth: 0,
            nodes: 0,
            elapsedMs: performance.now() - t0,
            source: 'book',
            backend: 'ts',
            skillLevel: resolvedLevel,
          };
        }
      }
    }

    // 3. Prepare repetition table from match history
    this.baseHistLen = 0;
    if (options.historyHashes && options.historyHashes.length > 0) {
      const src = options.historyHashes;
      // Exclude trailing entry if identical to current root position to avoid self-duplication
      let endIdx = src.length;
      if (
        endIdx > 0 &&
        src[endIdx - 1].hi === this.pos.hashHi &&
        src[endIdx - 1].lo === this.pos.hashLo
      ) {
        endIdx--;
      }
      const startIdx = Math.max(0, endIdx - (REP_CAP - MAX_PLY - 16));
      for (let i = startIdx; i < endIdx; i++) {
        this.repHashHi[this.baseHistLen] = src[i].hi;
        this.repHashLo[this.baseHistLen] = src[i].lo;
        this.repInCheck[this.baseHistLen] = src[i].inCheck ? 1 : 0;
        this.baseHistLen++;
      }
    }

    // Age TT generation and decay history table
    this.ttGen = (this.ttGen + 1) & 63;
    this.killer1.fill(0);
    this.killer2.fill(0);
    for (let i = 0; i < this.history.length; i++) {
      this.history[i] >>= 2;
    }

    this.nodes = 0;
    this.startTime = t0;
    this.softDeadline = t0 + timeBudgetMs;
    this.hardDeadline = t0 + hardTimeLimitMs;
    this.aborted = false;

    let bestMove = this.rootMoves[0];
    let bestScore = -INF_SCORE;
    let completedDepth = 0;
    let prevScore = 0;

    // Seed root scores array
    this.rootScores.fill(-INF_SCORE, 0, this.rootMoveCount);

    // 4. Iterative Deepening with Aspiration Windows
    for (let depth = 1; depth <= maxDepth; depth++) {
      this.currentIterDepth = depth;
      let alpha = -INF_SCORE;
      let beta = INF_SCORE;
      let delta = 48;

      if (this.useFullPruning && depth >= 4 && Math.abs(prevScore) < MATE_BOUND - 200) {
        alpha = prevScore - delta;
        beta = prevScore + delta;
      }

      let iterBestMove = bestMove;
      let iterBestScore = -INF_SCORE;

      // Aspiration loop
      while (true) {
        const res = this.searchRoot(depth, alpha, beta, iterBestMove);
        if (this.aborted) break;

        iterBestScore = res.score;
        iterBestMove = res.move;

        if (iterBestScore <= alpha) {
          beta = Math.min(INF_SCORE, Math.round((alpha + beta) / 2));
          alpha = Math.max(-INF_SCORE, iterBestScore - delta);
          delta += delta >> 1;
          if (delta > 600) {
            alpha = -INF_SCORE;
            beta = INF_SCORE;
          }
        } else if (iterBestScore >= beta) {
          beta = Math.min(INF_SCORE, iterBestScore + delta);
          delta += delta >> 1;
          if (delta > 600) {
            alpha = -INF_SCORE;
            beta = INF_SCORE;
          }
        } else {
          break;
        }
      }

      if (this.aborted) {
        break;
      }

      bestMove = iterBestMove;
      bestScore = iterBestScore;
      prevScore = iterBestScore;
      completedDepth = depth;

      // Move bestMove to front of rootMoves for optimal ordering next iteration
      for (let i = 1; i < this.rootMoveCount; i++) {
        if (this.rootMoves[i] === bestMove) {
          this.rootMoves[i] = this.rootMoves[0];
          this.rootMoves[0] = bestMove;
          const tmpS = this.rootScores[i];
          this.rootScores[i] = this.rootScores[0];
          this.rootScores[0] = tmpS;
          break;
        }
      }

      // Stop early on decisive forced mate
      if (Math.abs(bestScore) >= MATE_BOUND - 100 && depth >= 3) {
        break;
      }

      // Stop starting a new iteration if soft time budget is consumed
      const now = performance.now();
      if (now >= this.softDeadline) {
        break;
      }
      // If we've spent >65% of soft budget, next iteration won't likely finish
      if (depth >= 4 && now - this.startTime >= timeBudgetMs * 0.68) {
        break;
      }
    }

    // Controlled human-like variety & beginner softness without intentional mate-in-1 suicide
    if (cfg.multiPvMargin > 0 && completedDepth >= 1 && Math.abs(bestScore) < MATE_BOUND - 200) {
      const blunderChance = cfg.blunderChance ?? 0;
      const useBlunderWindow = blunderChance > 0 && Math.random() < blunderChance;
      const effectiveMargin = useBlunderWindow
        ? Math.round(cfg.multiPvMargin * 1.85)
        : cfg.multiPvMargin;
      const temp = Math.max(12, cfg.softmaxTemp ?? Math.round(effectiveMargin * 0.65));

      const candMoves: number[] = [];
      const candWeights: number[] = [];
      let totalWeight = 0;

      for (let i = 0; i < this.rootMoveCount; i++) {
        const sc = this.rootScores[i];
        if (sc <= -MATE_BOUND + 300) continue; // Never walk into immediate forced mate
        if (sc >= bestScore - effectiveMargin) {
          if (useBlunderWindow && this.rootMoves[i] === bestMove && this.rootMoveCount > 1) {
            // Softly down-weight top move when sampling a beginner inaccuracy
            const w = 0.25;
            candMoves.push(this.rootMoves[i]);
            candWeights.push(w);
            totalWeight += w;
            continue;
          }
          const diff = Math.min(0, sc - bestScore);
          const w = Math.exp(diff / temp);
          candMoves.push(this.rootMoves[i]);
          candWeights.push(w);
          totalWeight += w;
        }
      }

      if (candMoves.length > 1 && totalWeight > 0) {
        let pick = Math.random() * totalWeight;
        for (let i = 0; i < candMoves.length; i++) {
          pick -= candWeights[i];
          if (pick <= 0) {
            bestMove = candMoves[i];
            break;
          }
        }
      }
    }

    return {
      move: decodeMove(grid, bestMove),
      encodedMove: bestMove,
      score: bestScore,
      depth: completedDepth,
      nodes: this.nodes,
      elapsedMs: performance.now() - t0,
      source: 'search',
      backend: 'ts',
      skillLevel: resolvedLevel,
    };
  }

  /**
   * Quickly estimates a player's move quality (centipawn loss vs shallow tactical best move)
   * for background hidden-rating calibration.
   */
  evaluateMoveQuality(gridBefore: BoardGrid, side: Side, playedMove: Move): MoveQualityResult {
    const baseline = this.search(gridBefore, side, 'normal', {
      maxDepth: 3,
      timeBudgetMs: 32,
      hardTimeLimitMs: 58,
      useBook: false,
      configOverride: {
        multiPvMargin: 0,
        useFullPruning: true,
        blunderChance: 0,
        softmaxTemp: 0,
      },
    });

    const clampScore = (sc: number): number => Math.max(-1500, Math.min(1500, sc));
    const bestScore = clampScore(baseline.score);
    const playedEncoded =
      (toSquare(playedMove.from.row, playedMove.from.col) << 8) |
      toSquare(playedMove.to.row, playedMove.to.col);

    if (baseline.encodedMove === playedEncoded) {
      return {
        bestScore,
        playedScore: bestScore,
        cpLoss: 0,
        isBestMove: true,
        isBlunder: false,
      };
    }

    this.pos.loadFromGrid(gridBefore, side);
    if (!this.pos.isLegalMove(playedEncoded)) {
      return {
        bestScore,
        playedScore: bestScore,
        cpLoss: 0,
        isBestMove: false,
        isBlunder: false,
      };
    }

    this.nodes = 0;
    this.startTime = performance.now();
    this.softDeadline = this.startTime + 24;
    this.hardDeadline = this.startTime + 42;
    this.aborted = false;
    this.currentIterDepth = 2;
    this.useFullPruning = true;
    this.multiPvMargin = 0;
    this.baseHistLen = 0;

    this.pos.makeMove(playedEncoded);
    const rawPlayed = -this.negamax(2, -INF_SCORE, INF_SCORE, 1, true, 0);
    this.pos.unmakeMove(playedEncoded);

    const playedScore = this.aborted ? bestScore : clampScore(rawPlayed);
    const cpLoss = Math.max(0, Math.min(600, bestScore - playedScore));

    return {
      bestScore,
      playedScore,
      cpLoss,
      isBestMove: cpLoss <= 15,
      isBlunder: cpLoss >= 220,
    };
  }

  private searchRoot(
    depth: number,
    alpha: number,
    beta: number,
    hintBestMove: number,
  ): { move: number; score: number } {
    const pos = this.pos;
    const inCheck = pos.isInCheck(pos.sideToMove);
    const histIdx = this.baseHistLen;
    this.repHashHi[histIdx] = pos.hashHi;
    this.repHashLo[histIdx] = pos.hashLo;
    this.repInCheck[histIdx] = inCheck ? 1 : 0;

    // Score root moves for ordering
    const n = this.rootMoveCount;
    const ttHit = this.ttProbeMove(pos.hashHi, pos.hashLo);
    const primaryMove = hintBestMove !== 0 ? hintBestMove : ttHit;

    for (let i = 0; i < n; i++) {
      const m = this.rootMoves[i];
      if (m === primaryMove) {
        this.scoreBuf[i] = 2_000_000;
      } else if (m === ttHit) {
        this.scoreBuf[i] = 1_500_000;
      } else {
        this.scoreBuf[i] = this.scoreMove(m, 0, 0);
      }
    }

    let bestMove = this.rootMoves[0];
    let bestScore = -INF_SCORE;
    const origAlpha = alpha;
    const needAllRootScores = this.multiPvMargin > 0; // Record exact root move scores for soft candidate sampling

    for (let i = 0; i < n; i++) {
      // Incremental selection sort on rootMoves
      let bestIdx = i;
      let maxS = this.scoreBuf[i];
      for (let j = i + 1; j < n; j++) {
        if (this.scoreBuf[j] > maxS) {
          maxS = this.scoreBuf[j];
          bestIdx = j;
        }
      }
      if (bestIdx !== i) {
        const tm = this.rootMoves[i];
        this.rootMoves[i] = this.rootMoves[bestIdx];
        this.rootMoves[bestIdx] = tm;
        const ts = this.scoreBuf[i];
        this.scoreBuf[i] = this.scoreBuf[bestIdx];
        this.scoreBuf[bestIdx] = ts;
      }

      const move = this.rootMoves[i];
      const movingPiece = pos.board[moveFrom(move)];
      const isCapture = pos.board[moveTo(move)] !== 0;
      const moveKey = (movingPiece << 8) | moveTo(move);

      pos.makeMove(move);

      let score: number;
      if (needAllRootScores) {
        const easyAlpha = i === 0 ? alpha : Math.max(-INF_SCORE, bestScore - this.multiPvMargin - 8);
        score = -this.negamax(depth - 1, -beta, -easyAlpha, 1, true, moveKey);
      } else if (i === 0) {
        score = -this.negamax(depth - 1, -beta, -alpha, 1, true, moveKey);
      } else {
        // PVS null-window search with light root LMR for late quiet moves
        let reduction = 0;
        if (
          this.useFullPruning &&
          depth >= 4 &&
          i >= 5 &&
          !isCapture &&
          !inCheck &&
          !pos.isInCheck(pos.sideToMove)
        ) {
          reduction = 1;
        }
        score = -this.negamax(depth - 1 - reduction, -alpha - 1, -alpha, 1, true, moveKey);
        if (!this.aborted && reduction > 0 && score > alpha) {
          score = -this.negamax(depth - 1, -alpha - 1, -alpha, 1, true, moveKey);
        }
        if (!this.aborted && score > alpha && score < beta) {
          score = -this.negamax(depth - 1, -beta, -alpha, 1, true, moveKey);
        }
      }

      pos.unmakeMove(move);

      if (this.aborted) {
        return { move: bestMove, score: bestScore };
      }

      this.rootScores[i] = score;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        if (score > alpha) {
          alpha = score;
          if (!needAllRootScores && alpha >= beta) {
            break;
          }
        }
      }
    }

    const flag = bestScore <= origAlpha ? TT_UPPER : bestScore >= beta ? TT_LOWER : TT_EXACT;
    this.ttStore(pos.hashHi, pos.hashLo, depth, bestScore, bestMove, flag, 0);

    return { move: bestMove, score: bestScore };
  }

  private negamax(
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    allowNull: boolean,
    prevMoveKey: number,
  ): number {
    this.nodes++;
    if (this.currentIterDepth > 1 && (this.nodes & 2047) === 0 && performance.now() >= this.hardDeadline) {
      this.aborted = true;
      return 0;
    }

    const pos = this.pos;

    // Mate distance pruning
    const mateAlpha = -MATE_SCORE + ply;
    const mateBeta = MATE_SCORE - ply - 1;
    if (alpha < mateAlpha) alpha = mateAlpha;
    if (beta > mateBeta) beta = mateBeta;
    if (alpha >= beta) return alpha;

    const inCheck = pos.isInCheck(pos.sideToMove);

    // 1. Repetition & Perpetual Check (长将) detection
    const histIdx = this.baseHistLen + ply;
    if (histIdx < REP_CAP) {
      const hHi = pos.hashHi;
      const hLo = pos.hashLo;
      const minScan = Math.max(0, histIdx - 60);
      for (let i = histIdx - 2; i >= minScan; i -= 2) {
        if (this.repHashHi[i] === hHi && this.repHashLo[i] === hLo) {
          // Determine whether either side gave continuous check across the loop
          let oppAlwaysChecked = inCheck;
          let selfAlwaysChecked = true;
          for (let k = i + 2; k < histIdx; k += 2) {
            if (this.repInCheck[k] === 0) {
              oppAlwaysChecked = false;
              break;
            }
          }
          for (let k = i + 1; k < histIdx; k += 2) {
            if (this.repInCheck[k] === 0) {
              selfAlwaysChecked = false;
              break;
            }
          }
          if (oppAlwaysChecked && !selfAlwaysChecked) {
            // Opponent committed illegal perpetual check -> current side wins
            return PERPETUAL_CHECK_SCORE - ply;
          }
          if (selfAlwaysChecked && !oppAlwaysChecked) {
            // Current side committed illegal perpetual check -> current side loses
            return -PERPETUAL_CHECK_SCORE + ply;
          }
          // Non-check repetition draw (slight contempt against drawing as root side)
          return pos.sideToMove === this.rootSide ? -16 : 16;
        }
      }

      this.repHashHi[histIdx] = hHi;
      this.repHashLo[histIdx] = hLo;
      this.repInCheck[histIdx] = inCheck ? 1 : 0;
    }

    // Check extension (ensures we never enter qsearch in check and see forcing check sequences deeper)
    if (inCheck && ply < MAX_PLY - 8) {
      depth++;
    }

    if (depth <= 0 || ply >= MAX_PLY - 2) {
      return this.quiesce(alpha, beta, ply, 0);
    }

    const isPV = beta - alpha > 1;
    const origAlpha = alpha;

    // 2. Transposition Table probe
    const ttIdx = pos.hashLo & TT_MASK;
    let ttMove = 0;
    if (this.ttKeyHi[ttIdx] === pos.hashHi && this.ttKeyLo[ttIdx] === pos.hashLo) {
      const flag = this.ttMeta[ttIdx] & 3;
      if (flag !== TT_EMPTY) {
        ttMove = this.ttMove[ttIdx];
        if (!isPV && this.ttDepth[ttIdx] >= depth) {
          let ttVal = this.ttScore[ttIdx];
          if (ttVal > MATE_BOUND) ttVal -= ply;
          else if (ttVal < -MATE_BOUND) ttVal += ply;

          if (flag === TT_EXACT) return ttVal;
          if (flag === TT_LOWER && ttVal >= beta) return ttVal;
          if (flag === TT_UPPER && ttVal <= alpha) return ttVal;
        }
      }
    }

    // 3. Static evaluation for forward pruning (skipped when in check or PV)
    let staticEval = -INF_SCORE;
    if (!inCheck && !isPV && this.useFullPruning) {
      staticEval = evaluatePosition(pos);

      // Reverse Futility Pruning (Static Null Move Pruning)
      if (depth <= 3 && beta < MATE_BOUND && staticEval - 125 * depth >= beta) {
        return staticEval;
      }

      // Null-Move Pruning (disabled when side has no heavy pieces to avoid endgame zugzwang)
      if (
        allowNull &&
        depth >= 3 &&
        staticEval >= beta &&
        pos.heavyCount[pos.sideToMove] > 0 &&
        beta < MATE_BOUND
      ) {
        const r = depth >= 6 ? 3 : 2;
        pos.makeNullMove();
        const nullScore = -this.negamax(depth - 1 - r, -beta, -beta + 1, ply + 1, false, 0);
        pos.unmakeNullMove();
        if (this.aborted) return 0;
        if (nullScore >= beta) {
          return nullScore >= MATE_BOUND ? beta : nullScore;
        }
      }
    }

    // Internal Iterative Reduction (IIR) when no TT move at deep PV/cut node
    if (this.useFullPruning && ttMove === 0 && depth >= 5) {
      depth--;
    }

    // 4. Generate & score pseudo-legal moves
    const offset = ply * MAX_MOVES_PER_PLY;
    const moveCount = pos.generatePseudoMoves(this.moveBuf, offset, false);
    const k1 = this.killer1[ply];
    const k2 = this.killer2[ply];
    const counter = prevMoveKey !== 0 ? this.counterMoves[prevMoveKey] : 0;

    for (let i = 0; i < moveCount; i++) {
      const m = this.moveBuf[offset + i];
      if (m === ttMove) {
        this.scoreBuf[offset + i] = 1_000_000;
      } else {
        this.scoreBuf[offset + i] = this.scoreMoveWithHeuristics(m, k1, k2, counter);
      }
    }

    let bestMove = 0;
    let bestScore = -INF_SCORE;
    let legalMoves = 0;
    const movingSide = pos.sideToMove;
    const canFutilityPrune =
      this.useFullPruning &&
      !isPV &&
      !inCheck &&
      depth <= 2 &&
      staticEval > -INF_SCORE &&
      alpha > -MATE_BOUND &&
      staticEval + 165 * depth <= alpha;

    for (let i = 0; i < moveCount; i++) {
      // Incremental selection sort
      let bestIdx = i;
      let maxS = this.scoreBuf[offset + i];
      for (let j = i + 1; j < moveCount; j++) {
        if (this.scoreBuf[offset + j] > maxS) {
          maxS = this.scoreBuf[offset + j];
          bestIdx = j;
        }
      }
      if (bestIdx !== i) {
        const tm = this.moveBuf[offset + i];
        this.moveBuf[offset + i] = this.moveBuf[offset + bestIdx];
        this.moveBuf[offset + bestIdx] = tm;
        const ts = this.scoreBuf[offset + i];
        this.scoreBuf[offset + i] = this.scoreBuf[offset + bestIdx];
        this.scoreBuf[offset + bestIdx] = ts;
      }

      const move = this.moveBuf[offset + i];
      const movingPiece = pos.board[moveFrom(move)];
      const captured = pos.board[moveTo(move)];
      const isCapture = captured !== 0;

      pos.makeMove(move);
      if (pos.isInCheck(movingSide)) {
        pos.unmakeMove(move);
        continue;
      }

      legalMoves++;
      const givesCheck = pos.isInCheck(pos.sideToMove);

      // Futility pruning on quiet non-checking moves at shallow depth
      if (canFutilityPrune && legalMoves > 1 && !isCapture && !givesCheck && move !== k1 && move !== k2) {
        pos.unmakeMove(move);
        continue;
      }

      const moveKey = (movingPiece << 8) | moveTo(move);
      let score: number;

      if (legalMoves === 1) {
        score = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true, moveKey);
      } else {
        // Late Move Reductions (LMR)
        let reduction = 0;
        if (
          this.useFullPruning &&
          depth >= 3 &&
          legalMoves >= (isPV ? 5 : 3) &&
          !isCapture &&
          !inCheck &&
          !givesCheck &&
          move !== k1 &&
          move !== k2 &&
          move !== counter
        ) {
          const dClamp = depth < 32 ? depth : 31;
          const mClamp = legalMoves < 64 ? legalMoves : 63;
          reduction = LMR_TABLE[dClamp][mClamp];
          if (isPV && reduction > 1) reduction--;
          if (this.history[moveKey] > 4000 && reduction > 0) reduction--;
        }

        if (reduction > 0) {
          score = -this.negamax(depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true, moveKey);
          if (!this.aborted && score > alpha) {
            score = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true, moveKey);
          }
        } else {
          score = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true, moveKey);
        }

        if (!this.aborted && score > alpha && score < beta) {
          score = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true, moveKey);
        }
      }

      pos.unmakeMove(move);

      if (this.aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;

        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            // Update Killer, Countermove & History heuristics on quiet beta cutoff
            if (!isCapture) {
              if (this.killer1[ply] !== move) {
                this.killer2[ply] = this.killer1[ply];
                this.killer1[ply] = move;
              }
              if (prevMoveKey !== 0) {
                this.counterMoves[prevMoveKey] = move;
              }
              const bonus = depth * depth * 4;
              const nextH = this.history[moveKey] + bonus;
              this.history[moveKey] = nextH > 250_000 ? 250_000 : nextH;
            }
            break;
          }
        }
      }
    }

    // Authentic Xiangqi rule: BOTH checkmate AND stalemate (0 legal moves) are an immediate loss!
    if (legalMoves === 0) {
      return -MATE_SCORE + ply;
    }

    const flag = bestScore <= origAlpha ? TT_UPPER : bestScore >= beta ? TT_LOWER : TT_EXACT;
    this.ttStore(pos.hashHi, pos.hashLo, depth, bestScore, bestMove, flag, ply);

    return bestScore;
  }

  private quiesce(alpha: number, beta: number, ply: number, qply: number): number {
    this.nodes++;
    if (this.currentIterDepth > 1 && (this.nodes & 2047) === 0 && performance.now() >= this.hardDeadline) {
      this.aborted = true;
      return 0;
    }

    const pos = this.pos;
    if (ply >= MAX_PLY - 1 || qply >= 10) {
      return evaluatePosition(pos);
    }

    const inCheck = pos.isInCheck(pos.sideToMove);
    let standPat = -INF_SCORE;

    if (!inCheck) {
      standPat = evaluatePosition(pos);
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
      // Big delta pruning: even capturing a chariot cannot raise alpha
      if (standPat + 1080 < alpha) return alpha;
    }

    const offset = ply * MAX_MOVES_PER_PLY;
    // If in check, generate ALL evasions; otherwise captures only
    const moveCount = pos.generatePseudoMoves(this.moveBuf, offset, !inCheck);

    for (let i = 0; i < moveCount; i++) {
      const m = this.moveBuf[offset + i];
      const cap = pos.board[moveTo(m)];
      if (cap !== 0) {
        const att = pos.board[moveFrom(m)];
        this.scoreBuf[offset + i] =
          BASE_PIECE_VALUE[cap & 7] * 16 - BASE_PIECE_VALUE[att & 7] + 100_000;
      } else {
        this.scoreBuf[offset + i] = 0;
      }
    }

    const movingSide = pos.sideToMove;
    let legalMoves = 0;

    for (let i = 0; i < moveCount; i++) {
      let bestIdx = i;
      let maxS = this.scoreBuf[offset + i];
      for (let j = i + 1; j < moveCount; j++) {
        if (this.scoreBuf[offset + j] > maxS) {
          maxS = this.scoreBuf[offset + j];
          bestIdx = j;
        }
      }
      if (bestIdx !== i) {
        const tm = this.moveBuf[offset + i];
        this.moveBuf[offset + i] = this.moveBuf[offset + bestIdx];
        this.moveBuf[offset + bestIdx] = tm;
        const ts = this.scoreBuf[offset + i];
        this.scoreBuf[offset + i] = this.scoreBuf[offset + bestIdx];
        this.scoreBuf[offset + bestIdx] = ts;
      }

      const move = this.moveBuf[offset + i];
      const from = moveFrom(move);
      const to = moveTo(move);

      if (!inCheck) {
        const cap = pos.board[to];
        const att = pos.board[from];
        const capVal = BASE_PIECE_VALUE[cap & 7];
        const attVal = BASE_PIECE_VALUE[att & 7];

        // Per-capture delta pruning
        if (standPat + capVal + 190 < alpha) {
          continue;
        }
        // SEE pruning on capturing a lesser piece with a greater piece
        if (capVal < attVal && pos.see(from, to) < -20) {
          continue;
        }
      }

      pos.makeMove(move);
      if (pos.isInCheck(movingSide)) {
        pos.unmakeMove(move);
        continue;
      }
      legalMoves++;

      const score = -this.quiesce(-beta, -alpha, ply + 1, qply + 1);
      pos.unmakeMove(move);

      if (this.aborted) return 0;

      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }

    if (inCheck && legalMoves === 0) {
      return -MATE_SCORE + ply;
    }

    return alpha;
  }

  private scoreMove(move: number, k1: number, k2: number): number {
    return this.scoreMoveWithHeuristics(move, k1, k2, 0);
  }

  private scoreMoveWithHeuristics(move: number, k1: number, k2: number, counter: number): number {
    const pos = this.pos;
    const from = moveFrom(move);
    const to = moveTo(move);
    const captured = pos.board[to];
    const attacker = pos.board[from];

    if (captured !== 0) {
      const capVal = BASE_PIECE_VALUE[captured & 7];
      const attVal = BASE_PIECE_VALUE[attacker & 7];
      const mvvLva = capVal * 16 - attVal;
      if (capVal >= attVal) {
        return 600_000 + mvvLva;
      }
      const seeScore = pos.see(from, to);
      return seeScore >= 0 ? 550_000 + seeScore * 16 + mvvLva : -100_000 + seeScore * 16;
    }

    if (move === k1) return 450_000;
    if (move === k2) return 440_000;
    if (move === counter) return 420_000;

    return this.history[(attacker << 8) | to];
  }

  private ttProbeMove(hashHi: number, hashLo: number): number {
    const idx = hashLo & TT_MASK;
    if (this.ttKeyHi[idx] === hashHi && this.ttKeyLo[idx] === hashLo) {
      return this.ttMove[idx];
    }
    return 0;
  }

  private ttStore(
    hashHi: number,
    hashLo: number,
    depth: number,
    score: number,
    move: number,
    flag: number,
    ply: number,
  ): void {
    const idx = hashLo & TT_MASK;
    const oldMeta = this.ttMeta[idx];
    const oldFlag = oldMeta & 3;
    const oldGen = oldMeta >> 2;
    const sameKey = this.ttKeyHi[idx] === hashHi && this.ttKeyLo[idx] === hashLo;

    // Depth-preferred + age replacement policy
    if (
      oldFlag === TT_EMPTY ||
      oldGen !== this.ttGen ||
      !sameKey ||
      depth >= this.ttDepth[idx] - 1 ||
      flag === TT_EXACT
    ) {
      let storeScore = score;
      if (storeScore > MATE_BOUND) storeScore += ply;
      else if (storeScore < -MATE_BOUND) storeScore -= ply;
      if (storeScore > 32000) storeScore = 32000;
      else if (storeScore < -32000) storeScore = -32000;

      this.ttKeyHi[idx] = hashHi;
      this.ttKeyLo[idx] = hashLo;
      this.ttScore[idx] = storeScore;
      if (move !== 0 || !sameKey) {
        this.ttMove[idx] = move;
      }
      this.ttDepth[idx] = depth;
      this.ttMeta[idx] = (this.ttGen << 2) | flag;
    }
  }
}
