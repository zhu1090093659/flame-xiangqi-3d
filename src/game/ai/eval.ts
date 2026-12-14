import {
  BLACK,
  BLACK_CANNON,
  BLACK_CHARIOT,
  BLACK_GENERAL,
  BLACK_HORSE,
  BLACK_SOLDIER,
  BLACK_TAG,
  FLIP_SQ,
  IN_BOARD,
  PT_ADVISOR,
  PT_CANNON,
  PT_CHARIOT,
  PT_ELEPHANT,
  PT_GENERAL,
  PT_HORSE,
  PT_SOLDIER,
  RED,
  RED_CANNON,
  RED_CHARIOT,
  RED_GENERAL,
  RED_HORSE,
  RED_SOLDIER,
  RED_TAG,
  toSquare,
} from './constants';

// Tapered base material values (Midgame vs Endgame)
// Authentic Xiangqi balance: cannons shine in opening/midgame, horses & crossed soldiers rise in endgame
export const MG_MATERIAL = new Int16Array([
  20000, // general
  215,   // advisor
  215,   // elephant
  435,   // horse
  985,   // chariot
  490,   // cannon
  105,   // soldier
]);

export const EG_MATERIAL = new Int16Array([
  20000, // general
  230,   // advisor
  225,   // elephant
  485,   // horse
  1025,  // chariot
  420,   // cannon
  130,   // soldier
]);

// 10x9 Piece-Square Tables defined from Red's perspective:
// row 0 = Black bottom rank (enemy baseline), row 4 = enemy river bank
// row 5 = Red river bank, row 9 = Red bottom rank (own baseline)

const GENERAL_MG: readonly number[] = [
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0, -24, -18, -24,  0,  0,  0,
  0,  0,  0,  -8,  -2,  -8,  0,  0,  0,
  0,  0,  0,   6,  20,   6,  0,  0,  0,
];

const GENERAL_EG: readonly number[] = [
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  -6,   0,  -6,  0,  0,  0,
  0,  0,  0,   4,  10,   4,  0,  0,  0,
  0,  0,  0,   8,  14,   8,  0,  0,  0,
];

const ADVISOR_MG: readonly number[] = [
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,   8,   0,   8,  0,  0,  0,
  0,  0,  0,   0,  26,   0,  0,  0,  0,
  0,  0,  0,  14,   0,  14,  0,  0,  0,
];

const ADVISOR_EG: readonly number[] = [
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,   4,   0,   4,  0,  0,  0,
  0,  0,  0,   0,  22,   0,  0,  0,  0,
  0,  0,  0,  12,   0,  12,  0,  0,  0,
];

const ELEPHANT_MG: readonly number[] = [
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  12,  0,  0,  0,  12,  0,  0,
  0,  0,   0,  0,  0,  0,   0,  0,  0,
 -10, 0,   0,  0, 28,  0,   0,  0, -10,
  0,  0,   0,  0,  0,  0,   0,  0,  0,
  0,  0,  14,  0,  0,  0,  14,  0,  0,
];

const ELEPHANT_EG: readonly number[] = [
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,   8,  0,  0,  0,   8,  0,  0,
  0,  0,   0,  0,  0,  0,   0,  0,  0,
 -4,  0,   0,  0, 22,  0,   0,  0,  -4,
  0,  0,   0,  0,  0,  0,   0,  0,  0,
  0,  0,  12,  0,  0,  0,  12,  0,  0,
];

const HORSE_MG: readonly number[] = [
  -20, -4,  10,  16,   8,  16,  10,  -4, -20,
   -8, 12,  42,  34,  22,  34,  42,  12,  -8,
   -6, 18,  42,  48,  36,  48,  42,  18,  -6,
   -8, 16,  38,  40,  42,  40,  38,  16,  -8,
  -10, 10,  28,  34,  34,  34,  28,  10, -10,
  -14,  6,  24,  26,  26,  26,  24,   6, -14,
  -16,  0,  16,  18,  16,  18,  16,   0, -16,
  -18, -2,  20,  12,  10,  12,  20,  -2, -18,
  -24, -8,   4,   6, -34,   6,   4,  -8, -24,
  -36, -14, -8,  -6, -18,  -6,  -8, -14, -36,
];

const HORSE_EG: readonly number[] = [
  -16,  0,  12,  18,  14,  18,  12,   0, -16,
   -6, 14,  42,  36,  28,  36,  42,  14,  -6,
   -4, 20,  42,  48,  38,  48,  42,  20,  -4,
   -6, 18,  38,  44,  44,  44,  38,  18,  -6,
   -8, 12,  30,  36,  38,  36,  30,  12,  -8,
  -10,  8,  22,  28,  30,  28,  22,   8, -10,
  -12,  2,  14,  18,  20,  18,  14,   2, -12,
  -14, -2,  10,  12,  10,  12,  10,  -2, -14,
  -18, -8,   0,   4, -14,   4,   0,  -8, -18,
  -26, -12, -6,  -4, -10,  -4,  -6, -12, -26,
];

const CHARIOT_MG: readonly number[] = [
   24,  34,  32,  44,  34,  44,  32,  34,  24,
   28,  40,  40,  52,  46,  52,  40,  40,  28,
   22,  34,  36,  46,  40,  46,  36,  34,  22,
   20,  32,  34,  42,  38,  42,  34,  32,  20,
   18,  28,  32,  40,  36,  40,  32,  28,  18,
   16,  24,  28,  36,  32,  36,  28,  24,  16,
    8,  18,  22,  30,  24,  30,  22,  18,   8,
    4,  16,  18,  26,  18,  26,  18,  16,   4,
    2,  14,  16,  24,  12,  24,  16,  14,   2,
  -24,  12,  14,  26,   8,  26,  14,  12, -24,
];

const CHARIOT_EG: readonly number[] = [
   22,  30,  30,  38,  34,  38,  30,  30,  22,
   26,  36,  36,  44,  42,  44,  36,  36,  26,
   20,  30,  32,  40,  38,  40,  32,  30,  20,
   18,  28,  30,  36,  36,  36,  30,  28,  18,
   16,  24,  26,  34,  32,  34,  26,  24,  16,
   12,  20,  22,  30,  28,  30,  22,  20,  12,
    8,  16,  18,  24,  22,  24,  18,  16,   8,
    4,  12,  14,  20,  18,  20,  14,  12,   4,
    0,   8,  10,  16,  12,  16,  10,   8,   0,
   -8,   6,   8,  14,  10,  14,   8,   6,  -8,
];

const CANNON_MG: readonly number[] = [
   18,  24,  26,  14,   8,  14,  26,  24,  18,
   10,  16,  18,  18,  12,  18,  18,  16,  10,
    6,  12,  16,  20,  22,  20,  16,  12,   6,
    4,  10,  14,  18,  26,  18,  14,  10,   4,
    6,  12,  16,  20,  32,  20,  16,  12,   6,
    8,  16,  20,  22,  30,  22,  20,  16,   8,
    2,   8,  12,  16,  28,  16,  12,   8,   2,
    4,  10,  14,  18,  36,  18,  14,  10,   4,
    0,   4,   8,  10,  16,  10,   8,   4,   0,
   -6,   0,   6,   8,  12,   8,   6,   0,  -6,
];

const CANNON_EG: readonly number[] = [
    8,  12,  14,  12,  10,  12,  14,  12,   8,
    6,  10,  12,  14,  14,  14,  12,  10,   6,
    4,   8,  12,  16,  18,  16,  12,   8,   4,
    4,   8,  12,  16,  20,  16,  12,   8,   4,
    4,   8,  12,  16,  22,  16,  12,   8,   4,
    4,   8,  12,  14,  20,  14,  12,   8,   4,
    2,   6,  10,  14,  20,  14,  10,   6,   2,
    2,   6,  10,  14,  22,  14,  10,   6,   2,
    0,   4,   6,  10,  14,  10,   6,   4,   0,
   -4,   0,   4,   8,  10,   8,   4,   0,  -4,
];

const SOLDIER_MG: readonly number[] = [
    8,  14,  22,  32,  36,  32,  22,  14,   8,
   28,  48,  72, 102, 118, 102,  72,  48,  28,
   26,  46,  70, 104, 122, 104,  70,  46,  26,
   18,  36,  58,  86, 100,  86,  58,  36,  18,
   12,  24,  44,  66,  76,  66,  44,  24,  12,
   -2,   0,  22,   0,  28,   0,  22,   0,  -2,
   -6,   0,  14,   0,  16,   0,  14,   0,  -6,
    0,   0,   0,   0,   0,   0,   0,   0,   0,
    0,   0,   0,   0,   0,   0,   0,   0,   0,
    0,   0,   0,   0,   0,   0,   0,   0,   0,
];

const SOLDIER_EG: readonly number[] = [
   10,  18,  28,  40,  44,  40,  28,  18,  10,
   44,  76, 112, 152, 174, 152, 112,  76,  44,
   40,  72, 106, 148, 168, 148, 106,  72,  40,
   30,  56,  86, 122, 138, 122,  86,  56,  30,
   20,  38,  66,  92, 106,  92,  66,  38,  20,
    0,   0,  24,   0,  32,   0,  24,   0,   0,
   -4,   0,  12,   0,  16,   0,  12,   0,  -4,
    0,   0,   0,   0,   0,   0,   0,   0,   0,
    0,   0,   0,   0,   0,   0,   0,   0,   0,
    0,   0,   0,   0,   0,   0,   0,   0,   0,
];

const RAW_MG_TABLES: readonly (readonly number[])[] = [
  GENERAL_MG,
  ADVISOR_MG,
  ELEPHANT_MG,
  HORSE_MG,
  CHARIOT_MG,
  CANNON_MG,
  SOLDIER_MG,
];

const RAW_EG_TABLES: readonly (readonly number[])[] = [
  GENERAL_EG,
  ADVISOR_EG,
  ELEPHANT_EG,
  HORSE_EG,
  CHARIOT_EG,
  CANNON_EG,
  SOLDIER_EG,
];

// Flat 256-indexed PST including base material: indexed by (pieceCode << 8) | sq
// Red pieces have positive contribution, Black pieces have positive magnitude (subtracted in eval)
export const PST_MG = new Int16Array(24 * 256);
export const PST_EG = new Int16Array(24 * 256);

(function initPstTables() {
  for (let pt = 0; pt <= 6; pt++) {
    const mgBase = MG_MATERIAL[pt];
    const egBase = EG_MATERIAL[pt];
    const rawMg = RAW_MG_TABLES[pt];
    const rawEg = RAW_EG_TABLES[pt];

    const redPiece = RED_TAG | pt;
    const blackPiece = BLACK_TAG | pt;

    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const sq = toSquare(r, c);
        const idx90 = r * 9 + c;
        PST_MG[(redPiece << 8) | sq] = mgBase + rawMg[idx90];
        PST_EG[(redPiece << 8) | sq] = egBase + rawEg[idx90];

        const blackSq = FLIP_SQ[sq];
        PST_MG[(blackPiece << 8) | blackSq] = mgBase + rawMg[idx90];
        PST_EG[(blackPiece << 8) | blackSq] = egBase + rawEg[idx90];
      }
    }
  }
})();

export interface EvalPositionView {
  readonly board: Uint8Array;
  readonly pieceSq: Uint8Array;
  readonly pieceTypeAtSlot: Uint8Array;
  readonly sideSlotCount: Uint8Array;
  readonly kingSq: Uint8Array;
  readonly sideToMove: number;
  readonly mgScoreRed: number;
  readonly egScoreRed: number;
  readonly phase: number;
}

// Fast Xiangqi domain-specific positional & tactical evaluation.
// Returns score in centipawns from sideToMove's perspective.
export function evaluatePosition(pos: EvalPositionView): number {
  const board = pos.board;
  const pieceSq = pos.pieceSq;
  const kingSq = pos.kingSq;

  let mg = pos.mgScoreRed;
  let eg = pos.egScoreRed;

  const redKingSq = kingSq[RED];
  const blackKingSq = kingSq[BLACK];

  let redAdvisors = 0;
  let redElephants = 0;
  let redChariots = 0;
  let redCannons = 0;
  let redHorses = 0;
  let redAttackWeight = 0;
  let redAttackCount = 0;

  let blackAdvisors = 0;
  let blackElephants = 0;
  let blackChariots = 0;
  let blackCannons = 0;
  let blackHorses = 0;
  let blackAttackWeight = 0;
  let blackAttackCount = 0;

  const bkY = blackKingSq >> 4;
  const bkX = blackKingSq & 15;
  const rkY = redKingSq >> 4;
  const rkX = redKingSq & 15;

  // Evaluate Red pieces (slots 0..sideSlotCount[0]-1)
  const redSlots = pos.sideSlotCount[RED];
  for (let i = 0; i < redSlots; i++) {
    const sq = pieceSq[i];
    if (sq === 0) continue;
    const pt = pos.pieceTypeAtSlot[i];

    if (pt === PT_ADVISOR) {
      redAdvisors++;
    } else if (pt === PT_ELEPHANT) {
      redElephants++;
    } else if (pt === PT_CHARIOT) {
      redChariots++;
      const y = sq >> 4;
      const x = sq & 15;

      // Chariot mobility & open file control (fast ray count)
      let mob = 0;
      let t = sq - 16;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t -= 16;
      }
      t = sq + 16;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t += 16;
      }
      t = sq - 1;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t -= 1;
      }
      t = sq + 1;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t += 1;
      }

      if (mob <= 2) {
        mg -= 42;
        eg -= 32;
      } else {
        const capped = mob > 14 ? 14 : mob;
        mg += (capped - 6) * 4;
        eg += (capped - 6) * 5;
      }

      // Chariot pressing Black palace zone (y <= 6, x in 5..9) or aligned with Black king
      if (y <= 6 && x >= 5 && x <= 9) {
        redAttackCount++;
        redAttackWeight += y <= 5 ? 4 : 3;
      } else if (x === bkX || y === bkY) {
        redAttackCount++;
        redAttackWeight += 2;
      }
    } else if (pt === PT_CANNON) {
      redCannons++;
      const y = sq >> 4;
      const x = sq & 15;

      // Central / King-file cannon alignment: Hollow Cannon (空头炮) & Central Pin (当头炮)
      if (blackKingSq !== 0 && x === bkX && y > bkY) {
        let between = 0;
        let onlyBlocker = 0;
        let onlyBlockerSq = 0;
        let hasFriendlyCannonBetween = false;
        for (let t = sq - 16; t > blackKingSq; t -= 16) {
          const p = board[t];
          if (p !== 0) {
            between++;
            onlyBlocker = p;
            onlyBlockerSq = t;
            if (p === RED_CANNON) hasFriendlyCannonBetween = true;
            if (between > 2) break;
          }
        }
        if (between === 0) {
          // 空头炮 (Hollow Cannon): devastating structural threat!
          mg += 95;
          eg += 55;
          redAttackCount++;
          redAttackWeight += 4;
        } else if (between === 1) {
          // Direct screen threat / pin on king file
          mg += 30;
          eg += 16;
          redAttackCount++;
          redAttackWeight += 3;
          // Extra bonus if enemy piece is pinned on Black palace center (0x47 = row 1, col 4)
          if ((onlyBlocker & BLACK_TAG) !== 0 && onlyBlockerSq === 0x47) {
            mg += 32;
          }
        } else if (between === 2 && hasFriendlyCannonBetween) {
          // Double cannon battery (重炮) threat
          mg += 34;
          redAttackCount++;
          redAttackWeight += 3;
        }
      }

      // Bottom-rank cannon threat (沉底炮) on y === 3
      if (y === 3 && bkY === 3) {
        let between = 0;
        const step = x < bkX ? 1 : -1;
        for (let t = sq + step; t !== blackKingSq && IN_BOARD[t]; t += step) {
          if (board[t] !== 0) between++;
        }
        if (between <= 1) {
          mg += 40;
          eg += 24;
          redAttackCount++;
          redAttackWeight += 3;
        }
      } else if (y <= 6) {
        redAttackCount++;
        redAttackWeight += 2;
      }
    } else if (pt === PT_HORSE) {
      redHorses++;
      const y = sq >> 4;
      const x = sq & 15;

      // Horse mobility via 4 orthogonal legs
      let mob = 0;
      if (board[sq - 16] === 0) {
        if (IN_BOARD[sq - 33] && (board[sq - 33] & RED_TAG) === 0) mob++;
        if (IN_BOARD[sq - 31] && (board[sq - 31] & RED_TAG) === 0) mob++;
      }
      if (board[sq + 16] === 0) {
        if (IN_BOARD[sq + 31] && (board[sq + 31] & RED_TAG) === 0) mob++;
        if (IN_BOARD[sq + 33] && (board[sq + 33] & RED_TAG) === 0) mob++;
      }
      if (board[sq - 1] === 0) {
        if (IN_BOARD[sq - 18] && (board[sq - 18] & RED_TAG) === 0) mob++;
        if (IN_BOARD[sq + 14] && (board[sq + 14] & RED_TAG) === 0) mob++;
      }
      if (board[sq + 1] === 0) {
        if (IN_BOARD[sq - 14] && (board[sq - 14] & RED_TAG) === 0) mob++;
        if (IN_BOARD[sq + 18] && (board[sq + 18] & RED_TAG) === 0) mob++;
      }

      if (mob === 0) {
        mg -= 55;
        eg -= 50;
      } else if (mob <= 2) {
        mg -= 20;
        eg -= 16;
      } else {
        mg += (mob - 3) * 4;
        eg += (mob - 3) * 5;
      }

      // Heart Horse penalty (窝心马) at Red palace center (row 8, col 4 -> 0xB7)
      if (sq === 0xb7) {
        mg -= 40;
        eg -= 18;
      }

      // Wocao Horse (卧槽马) at row 1, col 2 (0x45) or row 1, col 6 (0x49)
      if ((sq === 0x45 && board[0x46] === 0) || (sq === 0x49 && board[0x48] === 0)) {
        mg += 50;
        eg += 38;
        redAttackCount++;
        redAttackWeight += 4;
      } else if (y <= 6 && x >= 5 && x <= 9) {
        redAttackCount++;
        redAttackWeight += y <= 5 ? 3 : 2;
      }
    } else if (pt === PT_SOLDIER) {
      // Crossed-river Red soldier: (sq & 0x80) === 0
      if ((sq & 0x80) === 0) {
        // Connected crossed soldiers (联兵)
        if (board[sq + 1] === RED_SOLDIER) {
          mg += 20;
          eg += 28;
        }
        const y = sq >> 4;
        const x = sq & 15;
        if (y <= 5 && x >= 5 && x <= 9) {
          redAttackCount++;
          redAttackWeight += 2;
        }
      }
    }
  }

  // Evaluate Black pieces (slots 32..32+sideSlotCount[1]-1)
  const blackSlots = pos.sideSlotCount[BLACK];
  for (let i = 32; i < 32 + blackSlots; i++) {
    const sq = pieceSq[i];
    if (sq === 0) continue;
    const pt = pos.pieceTypeAtSlot[i];

    if (pt === PT_ADVISOR) {
      blackAdvisors++;
    } else if (pt === PT_ELEPHANT) {
      blackElephants++;
    } else if (pt === PT_CHARIOT) {
      blackChariots++;
      const y = sq >> 4;
      const x = sq & 15;

      let mob = 0;
      let t = sq - 16;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t -= 16;
      }
      t = sq + 16;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t += 16;
      }
      t = sq - 1;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t -= 1;
      }
      t = sq + 1;
      while (IN_BOARD[t]) {
        const p = board[t];
        mob++;
        if (p !== 0) break;
        t += 1;
      }

      if (mob <= 2) {
        mg += 42;
        eg += 32;
      } else {
        const capped = mob > 14 ? 14 : mob;
        mg -= (capped - 6) * 4;
        eg -= (capped - 6) * 5;
      }

      if (y >= 9 && x >= 5 && x <= 9) {
        blackAttackCount++;
        blackAttackWeight += y >= 10 ? 4 : 3;
      } else if (x === rkX || y === rkY) {
        blackAttackCount++;
        blackAttackWeight += 2;
      }
    } else if (pt === PT_CANNON) {
      blackCannons++;
      const y = sq >> 4;
      const x = sq & 15;

      if (redKingSq !== 0 && x === rkX && y < rkY) {
        let between = 0;
        let onlyBlocker = 0;
        let onlyBlockerSq = 0;
        let hasFriendlyCannonBetween = false;
        for (let t = sq + 16; t < redKingSq; t += 16) {
          const p = board[t];
          if (p !== 0) {
            between++;
            onlyBlocker = p;
            onlyBlockerSq = t;
            if (p === BLACK_CANNON) hasFriendlyCannonBetween = true;
            if (between > 2) break;
          }
        }
        if (between === 0) {
          mg -= 95;
          eg -= 55;
          blackAttackCount++;
          blackAttackWeight += 4;
        } else if (between === 1) {
          mg -= 30;
          eg -= 16;
          blackAttackCount++;
          blackAttackWeight += 3;
          if ((onlyBlocker & RED_TAG) !== 0 && onlyBlockerSq === 0xb7) {
            mg -= 32;
          }
        } else if (between === 2 && hasFriendlyCannonBetween) {
          mg -= 34;
          blackAttackCount++;
          blackAttackWeight += 3;
        }
      }

      if (y === 12 && rkY === 12) {
        let between = 0;
        const step = x < rkX ? 1 : -1;
        for (let t = sq + step; t !== redKingSq && IN_BOARD[t]; t += step) {
          if (board[t] !== 0) between++;
        }
        if (between <= 1) {
          mg -= 40;
          eg -= 24;
          blackAttackCount++;
          blackAttackWeight += 3;
        }
      } else if (y >= 9) {
        blackAttackCount++;
        blackAttackWeight += 2;
      }
    } else if (pt === PT_HORSE) {
      blackHorses++;
      const y = sq >> 4;
      const x = sq & 15;

      let mob = 0;
      if (board[sq - 16] === 0) {
        if (IN_BOARD[sq - 33] && (board[sq - 33] & BLACK_TAG) === 0) mob++;
        if (IN_BOARD[sq - 31] && (board[sq - 31] & BLACK_TAG) === 0) mob++;
      }
      if (board[sq + 16] === 0) {
        if (IN_BOARD[sq + 31] && (board[sq + 31] & BLACK_TAG) === 0) mob++;
        if (IN_BOARD[sq + 33] && (board[sq + 33] & BLACK_TAG) === 0) mob++;
      }
      if (board[sq - 1] === 0) {
        if (IN_BOARD[sq - 18] && (board[sq - 18] & BLACK_TAG) === 0) mob++;
        if (IN_BOARD[sq + 14] && (board[sq + 14] & BLACK_TAG) === 0) mob++;
      }
      if (board[sq + 1] === 0) {
        if (IN_BOARD[sq - 14] && (board[sq - 14] & BLACK_TAG) === 0) mob++;
        if (IN_BOARD[sq + 18] && (board[sq + 18] & BLACK_TAG) === 0) mob++;
      }

      if (mob === 0) {
        mg += 55;
        eg += 50;
      } else if (mob <= 2) {
        mg += 20;
        eg += 16;
      } else {
        mg -= (mob - 3) * 4;
        eg -= (mob - 3) * 5;
      }

      // Heart Horse penalty at Black palace center (row 1, col 4 -> 0x47)
      if (sq === 0x47) {
        mg += 40;
        eg += 18;
      }

      // Wocao Horse (卧槽马) at row 8, col 2 (0xB5) or row 8, col 6 (0xB9)
      if ((sq === 0xb5 && board[0xb6] === 0) || (sq === 0xb9 && board[0xb8] === 0)) {
        mg -= 50;
        eg -= 38;
        blackAttackCount++;
        blackAttackWeight += 4;
      } else if (y >= 9 && x >= 5 && x <= 9) {
        blackAttackCount++;
        blackAttackWeight += y >= 10 ? 3 : 2;
      }
    } else if (pt === PT_SOLDIER) {
      // Crossed-river Black soldier: (sq & 0x80) !== 0
      if ((sq & 0x80) !== 0) {
        if (board[sq + 1] === BLACK_SOLDIER) {
          mg -= 20;
          eg -= 28;
        }
        const y = sq >> 4;
        const x = sq & 15;
        if (y >= 10 && x >= 5 && x <= 9) {
          blackAttackCount++;
          blackAttackWeight += 2;
        }
      }
    }
  }

  // Defender formation synergy (士象全 / 缺士怕双车 / 缺象怕炮攻)
  const blackHeavy = blackChariots * 2 + blackCannons + blackHorses;
  const redHeavy = redChariots * 2 + redCannons + redHorses;

  if (redAdvisors === 2 && redElephants === 2 && blackHeavy >= 3) {
    mg += 26;
  } else {
    const missingRedAdv = 2 - redAdvisors;
    const missingRedEle = 2 - redElephants;
    mg -= missingRedAdv * blackChariots * 24;
    eg -= missingRedAdv * blackChariots * 18;
    mg -= missingRedEle * blackCannons * 18;
    if (redAdvisors === 0 && blackHeavy >= 2) {
      mg -= 55;
      eg -= 38;
    }
  }

  if (blackAdvisors === 2 && blackElephants === 2 && redHeavy >= 3) {
    mg -= 26;
  } else {
    const missingBlackAdv = 2 - blackAdvisors;
    const missingBlackEle = 2 - blackElephants;
    mg += missingBlackAdv * redChariots * 24;
    eg += missingBlackAdv * redChariots * 18;
    mg += missingBlackEle * redCannons * 18;
    if (blackAdvisors === 0 && redHeavy >= 2) {
      mg += 55;
      eg += 38;
    }
  }

  // Coordinated King Safety Danger (nonlinear when >= 2 attackers converge on palace)
  if (redAttackCount >= 2 && redAttackWeight >= 4) {
    const blackDefenders = blackAdvisors + blackElephants;
    const defScale = blackDefenders >= 4 ? 1.0 : blackDefenders === 3 ? 1.25 : 1.6;
    const danger = Math.min(260, Math.round(redAttackWeight * redAttackWeight * 1.9 * defScale));
    mg += danger;
    eg += danger >> 1;
  }
  if (blackAttackCount >= 2 && blackAttackWeight >= 4) {
    const redDefenders = redAdvisors + redElephants;
    const defScale = redDefenders >= 4 ? 1.0 : redDefenders === 3 ? 1.25 : 1.6;
    const danger = Math.min(260, Math.round(blackAttackWeight * blackAttackWeight * 1.9 * defScale));
    mg -= danger;
    eg -= danger >> 1;
  }

  // Taper between Midgame and Endgame
  const mgPhase = pos.phase > 32 ? 32 : pos.phase < 0 ? 0 : pos.phase;
  const egPhase = 32 - mgPhase;
  const scoreRed = (mg * mgPhase + eg * egPhase) >> 5;

  // Tempo bonus for side to move (先手优势)
  const tempo = (14 * mgPhase + 8 * egPhase) >> 5;
  return (pos.sideToMove === RED ? scoreRed : -scoreRed) + tempo;
}

// Re-export piece constants so eval consumers don't drop unused warnings
export {
  RED_GENERAL,
  BLACK_GENERAL,
  RED_CHARIOT,
  BLACK_CHARIOT,
  RED_HORSE,
  BLACK_HORSE,
  RED_CANNON,
  BLACK_CANNON,
};
