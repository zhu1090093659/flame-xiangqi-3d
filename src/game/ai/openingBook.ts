import { encodeMove, mirrorMove, toSquare } from './constants';
import { XiangqiPosition } from './engine';

type CoordMove = readonly [number, number, number, number]; // [fromRow, fromCol, toRow, toCol]

interface OpeningLine {
  name: string;
  weight: number;
  moves: readonly CoordMove[];
  /** Optional minimum ply index from which moves are added to the book (avoids indexing amateur opponent setups). */
  bookFromPly?: number;
  /** Optional side filter: only index moves for this side. */
  onlySide?: 'red' | 'black';
}

interface BookCandidate {
  move: number;
  weight: number;
}

// Curated Chinese Xiangqi master opening repertoire.
// Every line is replayed from the initial board, legality-verified, and indexed
// alongside its left-right mirror so symmetrical wings are covered automatically.
const MASTER_OPENING_LINES: readonly OpeningLine[] = [
  // 1. 中炮过河车对屏风马平炮兑车 (The premier grandmaster mainline)
  {
    name: '中炮过河车对屏风马平炮兑车',
    weight: 45,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 8, 0, 7], // 车9平8
      [9, 8, 9, 7], // 车一平二
      [3, 6, 4, 6], // 卒7进1
      [9, 7, 3, 7], // 车二进六
      [0, 1, 2, 2], // 马2进3
      [6, 2, 5, 2], // 兵七进一
      [2, 7, 2, 8], // 炮8平9
      [3, 7, 3, 6], // 车二平三
      [2, 8, 1, 8], // 炮9退1
    ],
  },
  // 2. 中炮进七兵对屏风马正招 (五九炮变例)
  {
    name: '中炮进七兵对屏风马正招',
    weight: 38,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
      [6, 2, 5, 2], // 兵七进一
      [3, 6, 4, 6], // 卒7进1
      [9, 1, 7, 2], // 马八进七
      [0, 2, 2, 4], // 象3进5
      [7, 1, 7, 0], // 炮八平九
      [0, 3, 1, 4], // 士4进5
    ],
  },
  // 3. 五六炮进三兵对屏风马挺3卒 (先平炮再跃正马)
  {
    name: '五六炮进三兵对屏风马',
    weight: 34,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
      [6, 6, 5, 6], // 兵三进一
      [3, 2, 4, 2], // 卒3进1
      [7, 1, 7, 3], // 炮八平六 (五六炮)
      [0, 2, 2, 4], // 象3进5
      [9, 1, 7, 2], // 马八进七
      [0, 3, 1, 4], // 士4进5
    ],
  },
  // 4. 中炮巡河车对屏风马
  {
    name: '中炮巡河车对屏风马',
    weight: 26,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 8, 0, 7], // 车9平8
      [9, 8, 9, 7], // 车一平二
      [3, 6, 4, 6], // 卒7进1
      [9, 7, 5, 7], // 车二进四
      [0, 1, 2, 2], // 马2进3
      [6, 2, 5, 2], // 兵七进一
      [0, 2, 2, 4], // 象3进5
    ],
  },
  // 5. 中炮先马八进七对屏风马
  {
    name: '中炮正马对屏风马',
    weight: 28,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 1, 7, 2], // 马八进七
      [0, 8, 0, 7], // 车9平8
      [9, 0, 9, 1], // 车九平八
      [0, 1, 2, 2], // 马2进3
      [9, 7, 7, 6], // 马二进三
      [3, 6, 4, 6], // 卒7进1
      [9, 8, 9, 7], // 车一平二
      [0, 2, 2, 4], // 象3进5
    ],
  },
  // 6. 中炮横车对屏风马
  {
    name: '中炮横车对屏风马',
    weight: 20,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
      [9, 8, 8, 8], // 车一进一
      [0, 8, 0, 7], // 车9平8
      [8, 8, 8, 3], // 车一平六
      [0, 3, 1, 4], // 士4进5
      [9, 1, 7, 2], // 马八进七
      [3, 6, 4, 6], // 卒7进1
    ],
  },
  // 7. 中炮对顺炮直车对横车
  {
    name: '顺炮直车对横车',
    weight: 28,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [2, 7, 2, 4], // 炮8平5
      [9, 7, 7, 6], // 马二进三
      [0, 7, 2, 6], // 马8进7
      [9, 8, 9, 7], // 车一平二
      [0, 8, 1, 8], // 车9进1
      [9, 7, 3, 7], // 车二进六
      [1, 8, 1, 3], // 车9平4
      [9, 1, 7, 2], // 马八进七
      [0, 1, 2, 2], // 马2进3
    ],
  },
  // 8. 中炮对顺炮直车对直车
  {
    name: '顺炮直车对直车',
    weight: 22,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [2, 7, 2, 4], // 炮8平5
      [9, 7, 7, 6], // 马二进三
      [0, 7, 2, 6], // 马8进7
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
      [9, 7, 5, 7], // 车二进四
      [0, 1, 2, 2], // 马2进3
      [9, 1, 7, 2], // 马八进七
      [0, 0, 0, 1], // 车1平2
    ],
  },
  // 9. 中炮对反宫马
  {
    name: '中炮对反宫马',
    weight: 24,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 1, 2, 2], // 马2进3
      [9, 7, 7, 6], // 马二进三
      [2, 7, 2, 5], // 炮8平6
      [9, 8, 9, 7], // 车一平二
      [0, 7, 2, 6], // 马8进7
      [6, 2, 5, 2], // 兵七进一
      [0, 8, 0, 7], // 车9平8
      [9, 1, 7, 2], // 马八进七
      [0, 0, 0, 1], // 车1平2
    ],
  },
  // 10. 中炮对列炮
  {
    name: '中炮对列炮',
    weight: 14,
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [2, 1, 2, 4], // 炮2平5
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
      [9, 8, 9, 7], // 车一平二
      [0, 0, 0, 1], // 车1平2
      [9, 1, 7, 2], // 马八进七
      [0, 7, 2, 6], // 马8进7
    ],
  },
  // 11. 防业余急进中兵/早推中兵 (only index Black's replies!)
  {
    name: '中炮急推中兵应对',
    weight: 24,
    bookFromPly: 3,
    onlySide: 'black',
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [6, 4, 5, 4], // 兵五进一
      [0, 1, 2, 2], // 马2进3
      [9, 7, 7, 6], // 马二进三
      [0, 8, 0, 7], // 车9平8
    ],
  },
  // 12. 防业余早炮打中卒 (直接吃回! Only index Black's refutation)
  {
    name: '中炮急打中卒反击',
    weight: 30,
    bookFromPly: 3,
    onlySide: 'black',
    moves: [
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [7, 4, 3, 4], // 炮五进四 (greedy amateur capture)
      [2, 6, 3, 4], // 马7进5 (capture cannon cleanly!)
    ],
  },
  // 13. 仙人指路对卒底炮
  {
    name: '仙人指路对卒底炮',
    weight: 28,
    moves: [
      [6, 2, 5, 2], // 兵七进一
      [2, 1, 2, 2], // 炮2平3
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 6, 2, 4], // 象7进5
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
    ],
  },
  // 14. 仙人指路对挺卒
  {
    name: '仙人指路对挺卒',
    weight: 22,
    moves: [
      [6, 2, 5, 2], // 兵七进一
      [3, 6, 4, 6], // 卒7进1
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
    ],
  },
  // 15. 仙人指路对飞象
  {
    name: '仙人指路对飞象',
    weight: 16,
    moves: [
      [6, 2, 5, 2], // 兵七进一
      [0, 2, 2, 4], // 象3进5
      [7, 7, 7, 4], // 炮二平五
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
    ],
  },
  // 16. 飞相局对左中炮
  {
    name: '飞相局对左中炮',
    weight: 26,
    moves: [
      [9, 6, 7, 4], // 相三进五
      [2, 1, 2, 4], // 炮2平5
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
      [9, 8, 9, 7], // 车一平二
      [0, 0, 0, 1], // 车1平2
      [9, 1, 7, 2], // 马八进七
      [0, 7, 2, 6], // 马8进7
    ],
  },
  // 17. 飞相局对过宫炮
  {
    name: '飞相局对过宫炮',
    weight: 20,
    moves: [
      [9, 6, 7, 4], // 相三进五
      [2, 1, 2, 5], // 炮2平6
      [9, 1, 7, 2], // 马八进七
      [0, 1, 2, 2], // 马2进3
      [9, 0, 9, 1], // 车九平八
      [0, 7, 2, 6], // 马8进7
    ],
  },
  // 18. 飞相局对挺卒
  {
    name: '飞相局对挺卒',
    weight: 18,
    moves: [
      [9, 6, 7, 4], // 相三进五
      [3, 6, 4, 6], // 卒7进1
      [9, 7, 7, 6], // 马二进三
      [0, 7, 2, 6], // 马8进7
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
    ],
  },
  // 19. 起马局对挺卒转中炮
  {
    name: '起马局对挺卒',
    weight: 18,
    moves: [
      [9, 7, 7, 6], // 马二进三
      [3, 6, 4, 6], // 卒7进1
      [6, 6, 5, 6], // 兵三进一
      [2, 1, 2, 4], // 炮2平5
      [9, 1, 7, 2], // 马八进七
      [0, 1, 2, 2], // 马2进3
      [9, 0, 9, 1], // 车九平八
      [0, 0, 0, 1], // 车1平2
    ],
  },
  // 20. 起马局对中炮
  {
    name: '起马局对中炮',
    weight: 16,
    moves: [
      [9, 7, 7, 6], // 马二进三
      [2, 7, 2, 4], // 炮8平5
      [9, 1, 7, 2], // 马八进七
      [0, 7, 2, 6], // 马8进7
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
    ],
  },
  // 21. 过宫炮开局
  {
    name: '过宫炮对屏风马',
    weight: 14,
    moves: [
      [7, 7, 7, 3], // 炮二平六
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 8, 0, 7], // 车9平8
      [9, 8, 9, 7], // 车一平二
      [3, 6, 4, 6], // 卒7进1
      [9, 1, 7, 2], // 马八进七
      [0, 1, 2, 2], // 马2进3
    ],
  },
  // 22. 仕角炮开局
  {
    name: '仕角炮对屏风马',
    weight: 12,
    moves: [
      [7, 7, 7, 5], // 炮二平四
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [3, 6, 4, 6], // 卒7进1
      [9, 8, 9, 7], // 车一平二
      [0, 8, 0, 7], // 车9平8
    ],
  },
  // 23. 应对业余常见先手 (兵五进一 / 炮二进四 / 炮二进二 - Black replies only)
  {
    name: '中兵开局反制',
    weight: 15,
    bookFromPly: 1,
    onlySide: 'black',
    moves: [
      [6, 4, 5, 4], // 兵五进一
      [2, 7, 2, 4], // 炮8平5
      [9, 7, 7, 6], // 马二进三
      [0, 7, 2, 6], // 马8进7
    ],
  },
  {
    name: '过河炮反制',
    weight: 15,
    bookFromPly: 1,
    onlySide: 'black',
    moves: [
      [7, 7, 3, 7], // 炮二进四
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 1, 2, 2], // 马2进3
    ],
  },
  {
    name: '巡河炮反制',
    weight: 15,
    bookFromPly: 1,
    onlySide: 'black',
    moves: [
      [7, 7, 5, 7], // 炮二进二
      [0, 7, 2, 6], // 马8进7
      [9, 7, 7, 6], // 马二进三
      [0, 8, 0, 7], // 车9平8
    ],
  },
];

function hashKey(hi: number, lo: number): string {
  return `${hi.toString(16)}:${lo.toString(16)}`;
}

let cachedBook: Map<string, BookCandidate[]> | null = null;

function addBookEntry(
  map: Map<string, BookCandidate[]>,
  hi: number,
  lo: number,
  move: number,
  weight: number,
): void {
  const key = hashKey(hi, lo);
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  const existing = list.find((c) => c.move === move);
  if (existing) {
    existing.weight += weight;
  } else {
    list.push({ move, weight });
  }
}

function buildOpeningBook(): Map<string, BookCandidate[]> {
  const map = new Map<string, BookCandidate[]>();
  const pos = new XiangqiPosition();

  for (const line of MASTER_OPENING_LINES) {
    pos.loadInitialPosition();
    for (let ply = 0; ply < line.moves.length; ply++) {
      const [fr, fc, tr, tc] = line.moves[ply];
      const move = encodeMove(toSquare(fr, fc), toSquare(tr, tc));

      if (!pos.isLegalMove(move)) {
        throw new Error(`Illegal opening book move in "${line.name}" at ply ${ply}`);
      }

      const plySide: 'red' | 'black' = ply % 2 === 0 ? 'red' : 'black';
      const minPly = line.bookFromPly ?? 0;
      const sideMatches = !line.onlySide || line.onlySide === plySide;

      if (ply >= minPly && sideMatches) {
        // Insert original position -> move
        addBookEntry(map, pos.hashHi, pos.hashLo, move, line.weight);

        // Insert horizontally mirrored position -> mirrored move
        const mirrored = pos.computeMirroredHash();
        const mirroredMove = mirrorMove(move);
        addBookEntry(map, mirrored.hi, mirrored.lo, mirroredMove, line.weight);
      }

      pos.makeMove(move);
    }
  }

  // Sort candidate lists by descending weight
  for (const list of map.values()) {
    list.sort((a, b) => b.weight - a.weight);
  }

  return map;
}

export function getOpeningBook(): Map<string, BookCandidate[]> {
  if (!cachedBook) {
    cachedBook = buildOpeningBook();
  }
  return cachedBook;
}

/**
 * Looks up a master opening move for the current position.
 * `randomness` controls variety: 0 = always top move, 1 = full weighted sampling.
 */
export function lookupOpeningMove(
  pos: XiangqiPosition,
  _maxPly: number,
  randomness = 0.5,
): number {
  const book = getOpeningBook();
  const candidates = book.get(hashKey(pos.hashHi, pos.hashLo));
  if (!candidates || candidates.length === 0) return 0;

  if (candidates.length === 1 || randomness <= 0) {
    return candidates[0].move;
  }

  // Keep only strong candidates (at least 35% of top weight on low randomness)
  const topWeight = candidates[0].weight;
  const minWeight = topWeight * (0.15 + (1 - randomness) * 0.45);
  const pool = candidates.filter((c) => c.weight >= minWeight);
  if (pool.length === 0) return candidates[0].move;

  const totalWeight = pool.reduce((sum, c) => sum + c.weight, 0);
  let pick = Math.random() * totalWeight;
  for (const c of pool) {
    pick -= c.weight;
    if (pick <= 0) return c.move;
  }
  return pool[0].move;
}
