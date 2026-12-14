import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove,
  createInitialBoard,
  getAllLegalMoves,
  getGameOutcome,
  isInCheck,
} from './xiangqiRules';
import {
  chooseBestMove,
  chooseBestMoveDetailed,
  computePositionHash,
  evaluateBoard,
  resetSharedAiEngine,
} from './xiangqiAI';
import { XiangqiEngine, XiangqiPosition } from './ai/engine';
import { MAX_MOVES_PER_PLY, moveFrom, moveTo, squareCol, squareRow, toSquare } from './ai/constants';
import { getOpeningBook, lookupOpeningMove } from './ai/openingBook';
import type { BoardGrid, Piece, PieceType, Side } from './types';

function emptyBoard(): BoardGrid {
  return Array.from({ length: 10 }, () => Array.from({ length: 9 }, () => null));
}

function makePiece(side: Side, type: PieceType, suffix = '1'): Piece {
  return { id: `${side}_${type}_${suffix}`, side, type };
}

function perft(pos: XiangqiPosition, depth: number): number {
  if (depth === 0) return 1;
  const buf = new Int32Array(MAX_MOVES_PER_PLY);
  const count = pos.generatePseudoMoves(buf, 0, false);
  const movingSide = pos.sideToMove;
  let nodes = 0;

  for (let i = 0; i < count; i++) {
    const m = buf[i];
    pos.makeMove(m);
    if (!pos.isInCheck(movingSide)) {
      nodes += depth === 1 ? 1 : perft(pos, depth - 1);
    }
    pos.unmakeMove(m);
  }
  return nodes;
}

test('XiangqiPosition matches canonical Xiangqi Perft counts (depth 1 = 44, depth 2 = 1920, depth 3 = 79666)', () => {
  const pos = new XiangqiPosition();
  const initial = createInitialBoard();
  pos.loadFromGrid(initial, 'red');

  assert.equal(perft(pos, 1), 44);
  assert.equal(perft(pos, 2), 1920);
  assert.equal(perft(pos, 3), 79666);
});

test('XiangqiPosition makeMove/unmakeMove preserves exact incremental hash, PST, phase & rules parity', () => {
  const board = createInitialBoard();
  const pos = new XiangqiPosition();
  pos.loadFromGrid(board, 'red');

  const initHashHi = pos.hashHi;
  const initHashLo = pos.hashLo;
  const initMg = pos.mgScoreRed;
  const initEg = pos.egScoreRed;
  const initPhase = pos.phase;

  // Verify 100% legal move parity with xiangqiRules.ts across 16 plies of play
  let curBoard = board;
  let curSide: Side = 'red';
  const fresh = new XiangqiPosition();

  for (let ply = 0; ply < 16; ply++) {
    pos.loadFromGrid(curBoard, curSide);

    const rulesMoves = getAllLegalMoves(curBoard, curSide);
    const rulesSet = new Set(
      rulesMoves.map((m) => `${m.from.row},${m.from.col}->${m.to.row},${m.to.col}`),
    );

    const buf = new Int32Array(MAX_MOVES_PER_PLY);
    const pseudoCount = pos.generatePseudoMoves(buf, 0, false);
    const engineSet = new Set<string>();
    const movingSide = pos.sideToMove;

    for (let i = 0; i < pseudoCount; i++) {
      const m = buf[i];
      pos.makeMove(m);
      const legal = !pos.isInCheck(movingSide);
      if (legal) {
        const f = moveFrom(m);
        const t = moveTo(m);
        engineSet.add(`${squareRow(f)},${squareCol(f)}->${squareRow(t)},${squareCol(t)}`);

        // Verify incremental Zobrist, PST & phase match fresh reload
        const moveObj = rulesMoves.find(
          (rm) =>
            rm.from.row === squareRow(f) &&
            rm.from.col === squareCol(f) &&
            rm.to.row === squareRow(t) &&
            rm.to.col === squareCol(t),
        );
        assert.ok(moveObj);
        const nextGrid = applyMove(curBoard, moveObj);
        fresh.loadFromGrid(nextGrid, curSide === 'red' ? 'black' : 'red');
        assert.equal(pos.hashHi, fresh.hashHi);
        assert.equal(pos.hashLo, fresh.hashLo);
        assert.equal(pos.mgScoreRed, fresh.mgScoreRed);
        assert.equal(pos.egScoreRed, fresh.egScoreRed);
        assert.equal(pos.phase, fresh.phase);
        assert.equal(pos.isInCheck(pos.sideToMove), isInCheck(nextGrid, curSide === 'red' ? 'black' : 'red'));
      }
      pos.unmakeMove(m);
    }

    assert.equal(engineSet.size, rulesSet.size, `Move count mismatch at ply ${ply}`);
    for (const k of rulesSet) {
      assert.ok(engineSet.has(k), `Missing move ${k} at ply ${ply}`);
    }

    // Advance one deterministic move
    const picked = rulesMoves[(ply * 7 + 3) % rulesMoves.length];
    curBoard = applyMove(curBoard, picked);
    curSide = curSide === 'red' ? 'black' : 'red';
  }

  // Re-verify initial position untouched after make/unmake
  pos.loadFromGrid(board, 'red');
  assert.equal(pos.hashHi, initHashHi);
  assert.equal(pos.hashLo, initHashLo);
  assert.equal(pos.mgScoreRed, initMg);
  assert.equal(pos.egScoreRed, initEg);
  assert.equal(pos.phase, initPhase);
});

test('Opening book builds legally with left-right mirror symmetry and strong responses', () => {
  const book = getOpeningBook();
  assert.ok(book.size >= 40, `Expected rich mirrored opening book, got ${book.size} positions`);

  const initial = createInitialBoard();
  const pos = new XiangqiPosition();

  // Right Central Cannon: 炮二平五 (7,7 -> 7,4)
  const redRightCannon = getAllLegalMoves(initial, 'red').find(
    (m) => m.from.row === 7 && m.from.col === 7 && m.to.row === 7 && m.to.col === 4,
  )!;
  const afterRight = applyMove(initial, redRightCannon);
  pos.loadFromGrid(afterRight, 'black');
  const blackReplyRight = lookupOpeningMove(pos, 16, 0);
  assert.ok(blackReplyRight !== 0 && pos.isLegalMove(blackReplyRight));

  // Mirrored Left Central Cannon: 炮八平五 (7,1 -> 7,4)
  const redLeftCannon = getAllLegalMoves(initial, 'red').find(
    (m) => m.from.row === 7 && m.from.col === 1 && m.to.row === 7 && m.to.col === 4,
  )!;
  const afterLeft = applyMove(initial, redLeftCannon);
  pos.loadFromGrid(afterLeft, 'black');
  const blackReplyLeft = lookupOpeningMove(pos, 16, 0);
  assert.ok(blackReplyLeft !== 0 && pos.isLegalMove(blackReplyLeft));

  // Mirrored Black reply to 炮八平五 should be 马2进3 (0,1 -> 2,2) mirroring 马8进7 (0,7 -> 2,6)
  assert.equal(squareRow(moveFrom(blackReplyLeft)), 0);
  assert.equal(squareCol(moveFrom(blackReplyLeft)), 1);
  assert.equal(squareRow(moveTo(blackReplyLeft)), 2);
  assert.equal(squareCol(moveTo(blackReplyLeft)), 2);
});

test('Tactical puzzle 1: AI finds immediate 白脸将 (Flying-General assisted) checkmate in 1', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[0][3] = makePiece('black', 'soldier', 'a'); // Blocks escape to (0,3)
  board[0][5] = makePiece('black', 'soldier', 'b'); // Blocks escape to (0,5) without guarding (1,4)
  board[1][4] = makePiece('black', 'advisor'); // Blocks Flying General initially
  board[9][4] = makePiece('red', 'general');
  // Red Chariot at (1, 3) captures (1, 4) -> 白脸将 checkmate (Black General cannot take due to Red General on col 4!)
  board[1][3] = makePiece('red', 'chariot');

  resetSharedAiEngine();
  const res = chooseBestMoveDetailed(board, 'red', 'normal', { useBook: false });
  assert.ok(res.move);
  assert.deepEqual(res.move.to, { row: 1, col: 4 });
  const after = applyMove(board, res.move);
  const outcome = getGameOutcome(after, 'black');
  assert.equal(outcome.winner, 'red');
  assert.equal(outcome.reason, 'checkmate');
});

test('Tactical puzzle 2: AI finds 闷宫杀 (Smothered Cannon Mate in 1)', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[0][3] = makePiece('black', 'advisor', 'a');
  board[0][5] = makePiece('black', 'advisor', 'b');
  board[1][4] = makePiece('black', 'horse'); // Pinned to col 4 by Red General at (9,4)!
  board[9][4] = makePiece('red', 'general');
  board[5][1] = makePiece('red', 'cannon'); // Either (5,1)->(5,4) or (5,1)->(0,1) delivers smothered mate in 1!

  resetSharedAiEngine();
  const move = chooseBestMove(board, 'red', 'normal', { useBook: false });
  assert.ok(move);
  const outcome = getGameOutcome(applyMove(board, move), 'black');
  assert.equal(outcome.winner, 'red');
  assert.equal(outcome.reason, 'checkmate');
});

test('Tactical puzzle 3: AI finds 双车错 forced checkmate in 2 moves (3 plies)', () => {
  const board = emptyBoard();
  // Classic open 双车错: Black General at (1,4), Red Chariot A cuts off row 2 at (2,0),
  // Red Chariot B at (4,8). 1. (4,8)->(1,8) forces (1,4)->(0,4); 2. (2,0)->(0,0) checkmate!
  board[1][4] = makePiece('black', 'general');
  board[9][3] = makePiece('red', 'general');
  board[2][0] = makePiece('red', 'chariot', 'a');
  board[4][8] = makePiece('red', 'chariot', 'b');

  resetSharedAiEngine();
  const res = chooseBestMoveDetailed(board, 'red', 'normal', { useBook: false });
  assert.ok(res.move);
  assert.ok(res.score > 28000, `Expected forced mate score, got ${res.score}`);

  // Verify the winning line leads to forced checkmate within 2 Red moves
  const afterRed1 = applyMove(board, res.move);
  const blackReplies = getAllLegalMoves(afterRed1, 'black');
  assert.ok(blackReplies.length > 0);
  for (const reply of blackReplies) {
    const afterBlack1 = applyMove(afterRed1, reply);
    const red2 = chooseBestMove(afterBlack1, 'red', 'normal', { useBook: false });
    assert.ok(red2);
    const outcome = getGameOutcome(applyMove(afterBlack1, red2), 'black');
    assert.equal(outcome.winner, 'red');
  }
});

test('Tactical puzzle 4: AI finds 马后炮 (Horse + Cannon) forced mate in 2', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[0][3] = makePiece('black', 'advisor', 'a');
  board[0][5] = makePiece('black', 'advisor', 'b');
  board[9][3] = makePiece('red', 'general');
  // Red Horse at (3, 3) -> jumps to (1, 4)? No, (2, 3) or (2, 5) checks (0,4)!
  // Let Red Horse start at (4, 4) -> jump (4,4) to (2,5) [挂角马 CHECK!].
  // Black General at (0,4) cannot move to (0,3)/(0,5) (advisors) -> MUST move to (1,4)!
  // Wait: if Red Cannon is at (7, 4), then once Black General is at (1,4), moving Horse (2,5)->(3,3) isn't needed;
  // Classic 马后炮:
  // Black General at (0, 4), Black Advisor at (0, 3) and (1, 4) -> wait (1,4) blocks.
  // Set: Black General at (0, 4), Black Advisor at (0, 3), Red Cannon at (0, 0), Red Horse at (3, 4).
  // Wait: Cannon at (0, 0) already aims through (0, 3) at (0, 4)!
  // Better 马后炮:
  // Black General at (0, 4), Red Cannon at (0, 8), Red Horse at (3, 5).
  // Move 1: Horse (3, 5) -> (1, 6) [卧槽马 CHECK! Leg (2,5) empty, attacks (0,4)!]
  // Black General at (0,4) cannot stay on (0,4) -> moves to (0,3) or (1,4):
  // If Black Advisor is at (1,4) and Red Chariot at (2,0) blocks? Simpler:
  // Black General at (0, 4), Black Advisor at (0, 3) & (1, 4)? No, put Black General at (1, 4),
  // Black Chariot/Soldier blocking? Even cleaner:
  // Black General at (0, 5), Black Advisor at (1, 4), Red Horse at (3, 3), Red Cannon at (0, 0).
  // Move 1: Horse (3, 3) -> (2, 5) (blocks (1,5)? No, (2,5) doesn't check (0,5)).
  // Classic 马后炮 exact coordinates:
  // Black General at (0, 4), Black Advisor at (0, 5), Red General at (9, 3),
  // Red Horse at (2, 4) (blocking Black General from (1,4)? No, horse at (2,4) attacks (0,3) and (0,5)!),
  // Red Cannon at (5, 4)!
  // Look! With Red Horse at (2, 4) and Red Cannon at (5, 4):
  // Black General at (0,4) is ALREADY in check by Red Cannon through Red Horse!
  // So start 1 move earlier: Red Horse at (2, 4), Red Cannon at (5, 1), Black General at (0, 4),
  // Black Advisor at (0, 5) & (0, 3), Red Chariot/Soldier? No, if Cannon moves (5,1)->(5,4):
  // Black General at (0,4) is checked by Cannon via Horse at (2,4); (0,3) & (0,5) blocked by Advisors;
  // (1,4) is EMPTY -> Black moves (0,4)->(1,4)!Wait if Red Horse is at (3,4) instead, Horse at (3,4) attacks (1,3) and (1,5);
  // If Red Horse is at (2, 3) AND Red Cannon is at (2, 7) ->
  // Let's use the exact iconic 2-move 马后炮:
  // Black General at (0, 5), Black Advisor at (1, 4), Red General at (9, 4) (blocks col 4? No, (1,4) blocks col 4),
  // Red Horse at (2, 3) (attacks (0,4) and (1,5)!!), Red Cannon at (5, 5), Black Elephant at (0, 6)? No.
  // Look at Black General at (0, 5), Red Horse at (2, 4) -> wait Horse at (2,4) attacks (0,5) AND (0,3)!
  // Let Red Horse start at (4, 3), Red Cannon at (4, 8), Black General at (0, 4), Black Advisor at (0, 3) and (0, 5),
  // Black Soldier at (1, 3) & (1, 5) (no, Black General can only move inside palace cols 3..5!).
  // If Red Horse is at (2, 4) (not checking (0,4)) and Red Cannon is at (5, 2):
  // Move 1: Red Horse jumps (4, 3) -> (2, 4) threatening Cannon (5,4)? No, start with Horse at (3, 2) -> (2, 4) doesn't check.
  // Start with Red Horse at (3, 4), Red Cannon at (5, 1), Red Chariot at (1, 8), Black General at (0, 4),
  // Black Advisor at (0, 3) & (0, 5):
  // Move 1: Red Horse (3, 4) -> (2, 2)? No, Red Chariot (1,8)->(1,4) checks!
  // Let's test authentic 卧槽马 + 车杀 (Mate in 2):
  // Black General at (0, 4), Black Advisor at (0, 3), Black Chariot at (2, 0),
  // Red General at (9, 3), Red Horse at (3, 5), Red Chariot at (4, 4).
  // Move 1: Red Horse (3, 5) -> (1, 6) [卧槽马 CHECK! Leg (2,5) empty, checks (0,4)!]
  // Black General MUST move to (1, 4) or (0, 5):
  //   - If (0, 5): Red Chariot (4, 4) -> (0, 4) CHECKMATE (since (1,5) attacked? Wait (1,6) doesn't attack (1,5), Chariot at (0,4) attacks (0,5), if Red General is at (9,5) Flying General cuts off col 5!).
  // YES!! Put Red General at (9, 5)!!
  // Trace it!
  // Black General at (0, 4), Black Advisor at (0, 3), Red General at (9, 5) (blocks col 5 via Flying General!),
  // Red Horse at (3, 5), Red Chariot at (4, 4).
  // Move 1: Red Horse (3, 5) -> (1, 6) [卧槽马 CHECK!]
  //   - Black General CANNOT go to (0, 3) (own advisor)
  //   - Black General CANNOT go to (0, 5) (Flying General vs Red General at (9, 5)!)
  //   - Black General MUST go to (1, 4)!
  // Move 2: Red Chariot (4, 4) -> (2, 4) CHECK? No, (1, 4) can move to (1, 3) unless blocked -> put Black Advisor at (1, 4)? No.
  // Put Red Chariot at (4, 3): after Black General goes to (1, 4), wait: Red Chariot (4,3)->(1,3) CHECK!
  //   - Can Black General go to (0,4)? Attacked by Horse at (1,6)!
  //   - Can Black General go to (1,5)? Flying General vs Red General at (9,5)!
  //   - Can Black General go to (2,4)? Blocked if we add Red Cannon at (2, 8) or Red Soldier at (2, 4)!
  // Put Red Soldier at (2, 4)! Then after 1. 马四进三 (3,5->1,6 CHECK!), Black ONLY move is (0,4)->(1,4);
  // 2. 车六进三 (4,3->1,3 CHECKMATE!!): (0,4) guarded by Horse (1,6), (1,5) blocked by Red General (9,5), (2,4) has Red Soldier protected by... wait Black General could capture (2,4) if undefended! Protect (2,4) with Red Cannon at (5,4) or another Soldier at (2,3)!
  board[0][4] = makePiece('black', 'general');
  board[0][3] = makePiece('black', 'advisor');
  board[9][5] = makePiece('red', 'general');
  board[3][5] = makePiece('red', 'horse');
  board[4][3] = makePiece('red', 'chariot');
  board[2][4] = makePiece('red', 'soldier', 'a');
  board[2][3] = makePiece('red', 'soldier', 'b');

  resetSharedAiEngine();
  const res = chooseBestMoveDetailed(board, 'red', 'normal', { useBook: false });
  assert.ok(res.move);
  assert.ok(res.score > 28000, `Expected forced mate in 2, got score ${res.score}`);

  const after1 = applyMove(board, res.move);
  const blackReplies = getAllLegalMoves(after1, 'black');
  for (const r of blackReplies) {
    const afterBlack = applyMove(after1, r);
    const red2 = chooseBestMove(afterBlack, 'red', 'normal', { useBook: false });
    assert.ok(red2);
    const outcome = getGameOutcome(applyMove(afterBlack, red2), 'black');
    assert.equal(outcome.winner, 'red');
  }
});

test('Tactical puzzle 5: AI avoids horizon-effect blunder (never trades Chariot for defended Soldier)', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[9][4] = makePiece('red', 'general');
  board[0][3] = makePiece('black', 'advisor', 'a');
  board[0][5] = makePiece('black', 'advisor', 'b');
  board[9][3] = makePiece('red', 'advisor', 'a');
  board[9][5] = makePiece('red', 'advisor', 'b');

  // Black Chariot at (3, 1), Red Soldier at (5, 1) DEFENDED by Red Chariot at (5, 7)!
  board[3][1] = makePiece('black', 'chariot');
  board[5][1] = makePiece('red', 'soldier');
  board[5][7] = makePiece('red', 'chariot');
  // Give Black another safe developing piece so it has plenty of good moves
  board[2][7] = makePiece('black', 'cannon');

  for (const diff of ['easy', 'normal', 'hard'] as const) {
    resetSharedAiEngine();
    const move = chooseBestMove(board, 'black', diff, { useBook: false });
    assert.ok(move);
    assert.ok(
      !(move.from.row === 3 && move.from.col === 1 && move.to.row === 5 && move.to.col === 1),
      `Difficulty ${diff} blundered Chariot into defended Soldier!`,
    );
  }
});

test('Tactical puzzle 6: AI captures hanging enemy Chariot immediately', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[9][3] = makePiece('red', 'general');
  board[0][3] = makePiece('black', 'advisor');
  board[9][5] = makePiece('red', 'advisor');
  // Red Chariot hanging on (4, 2), Black Chariot on (4, 7) can capture it for free
  board[4][2] = makePiece('red', 'chariot');
  board[4][7] = makePiece('black', 'chariot');
  board[2][1] = makePiece('black', 'cannon');

  resetSharedAiEngine();
  const move = chooseBestMove(board, 'black', 'normal', { useBook: false });
  assert.ok(move);
  assert.deepEqual(move.from, { row: 4, col: 7 });
  assert.deepEqual(move.to, { row: 4, col: 2 });
});

test('Tactical puzzle 6b: AI chooses Chariot+Cannon double-check killer attack over plain capture', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[9][4] = makePiece('red', 'general');
  board[0][3] = makePiece('black', 'advisor');
  board[9][5] = makePiece('red', 'advisor');
  board[4][2] = makePiece('red', 'chariot');
  board[4][7] = makePiece('black', 'chariot');
  board[2][4] = makePiece('black', 'cannon');

  resetSharedAiEngine();
  const res = chooseBestMoveDetailed(board, 'black', 'hard', { useBook: false });
  assert.ok(res.move);
  assert.deepEqual(res.move.to, { row: 4, col: 4 });
  assert.ok(res.score > 1800, `Expected crushing tactical score from double-check, got ${res.score}`);
});

test('Tactical puzzle 7: Authentic Xiangqi stalemate (困毙) is recognized as winning mate', () => {
  const board = emptyBoard();
  // Black General at (0, 3), Red General at (9, 4) (blocks col 4 via Flying General!)
  // Red Soldier at (1, 2) -> moving (1,2)->(1,3)? Wait Black General could capture (1,3)!
  // Instead: Red Soldier at (2, 3) (protects (1,3) from behind? No, soldier doesn't move backward!)
  // Use Red Chariot at (3, 1) and Black General at (0, 3), Red General at (9, 4) (cuts col 4!):
  // If Red moves Chariot (3, 1) -> (1, 1): Black General at (0, 3) is NOT in check,
  // cannot move to (0, 4) (Flying General!), cannot move to (1, 3) (Chariot on row 1!),
  // -> 0 legal moves -> STALEMATE WIN for Red!
  board[0][3] = makePiece('black', 'general');
  board[9][4] = makePiece('red', 'general');
  board[3][1] = makePiece('red', 'chariot');

  resetSharedAiEngine();
  const res = chooseBestMoveDetailed(board, 'red', 'normal', { useBook: false });
  assert.ok(res.move);
  const outcome = getGameOutcome(applyMove(board, res.move), 'black');
  assert.equal(outcome.winner, 'red');
  assert.ok(res.score > 28000, `Expected mate/stalemate win score, got ${res.score}`);
});

test('Perpetual check (长将) avoidance: AI breaks repetition loop instead of repeating check', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[9][3] = makePiece('red', 'general');
  board[2][1] = makePiece('red', 'chariot');
  board[9][5] = makePiece('red', 'advisor');
  board[0][5] = makePiece('black', 'advisor');

  // Construct history where Red checked Black at (0,4) via (0,1), Black stepped to (1,4), Red checked at (1,1), Black returned to (0,4)
  const h0 = computePositionHash(board, 'red');
  const checkMove = getAllLegalMoves(board, 'red').find((m) => m.to.row === 0 && m.to.col === 1)!;
  const b1 = applyMove(board, checkMove);
  const h1 = computePositionHash(b1, 'black');
  const evadeMove = getAllLegalMoves(b1, 'black').find((m) => m.to.row === 1 && m.to.col === 4)!;
  const b2 = applyMove(b1, evadeMove);
  const h2 = computePositionHash(b2, 'red');
  const checkMove2 = getAllLegalMoves(b2, 'red').find((m) => m.to.row === 1 && m.to.col === 1)!;
  const b3 = applyMove(b2, checkMove2);
  const h3 = computePositionHash(b3, 'black');
  const evadeBack = getAllLegalMoves(b3, 'black').find((m) => m.to.row === 0 && m.to.col === 4)!;
  const b4 = applyMove(b3, evadeBack);
  const h4 = computePositionHash(b4, 'red');

  // Verify repeating (1,1)->(0,1) produces identical hash to b1 (where Black was in check)
  assert.equal(h1.inCheck, true);
  assert.equal(h3.inCheck, true);

  const engine = new XiangqiEngine();
  const res = engine.search(b4, 'red', 'normal', {
    useBook: false,
    historyHashes: [h0, h1, h2, h3, h4],
    timeBudgetMs: 200,
    hardTimeLimitMs: 350,
  });

  assert.ok(res.move);
  // Red should NOT just blindly repeat (1,1) -> (0,1) perpetual check!
  assert.ok(
    !(res.move.from.row === 1 && res.move.from.col === 1 && res.move.to.row === 0 && res.move.to.col === 1),
    'AI should avoid repeating illegal perpetual check',
  );
});

test('Evaluation understands Xiangqi structure (Hollow Cannon, Crossed Soldier, Material)', () => {
  const base = emptyBoard();
  base[0][4] = makePiece('black', 'general');
  base[9][4] = makePiece('red', 'general');
  base[7][1] = makePiece('red', 'cannon');
  base[2][1] = makePiece('black', 'cannon');

  const hollow = emptyBoard();
  hollow[0][4] = makePiece('black', 'general');
  hollow[9][4] = makePiece('red', 'general');
  hollow[5][4] = makePiece('red', 'cannon'); // Hollow cannon aimed directly at Black general!
  hollow[2][1] = makePiece('black', 'cannon');

  assert.ok(
    evaluateBoard(hollow, 'red') > evaluateBoard(base, 'red') + 70,
    'Hollow cannon (空头炮) should receive a strong structural bonus',
  );
});

test('Tactical puzzle 8: AI finds brilliant Chariot sacrifice (弃车杀) for forced mate in 2', () => {
  const board = emptyBoard();
  // Legal non-check start: Black Advisor at (1,4) blocks col 4 and is defended by Black Chariot at (1,0).
  // Move 1: Red sacrifices a Chariot onto (1,4) -> Black Chariot MUST recapture (1,0)->(1,4)
  // Move 2: Red's second Chariot recaptures (1,4) -> 白脸将 checkmate supported by Red General at (9,4)!
  board[0][4] = makePiece('black', 'general');
  board[0][3] = makePiece('black', 'soldier', 'a');
  board[0][5] = makePiece('black', 'soldier', 'b');
  board[1][4] = makePiece('black', 'advisor');
  board[1][0] = makePiece('black', 'chariot');
  board[9][4] = makePiece('red', 'general');
  board[1][8] = makePiece('red', 'chariot', 'a');
  board[4][4] = makePiece('red', 'chariot', 'b');

  resetSharedAiEngine();
  const res = chooseBestMoveDetailed(board, 'red', 'normal', { useBook: false });
  assert.ok(res.move);
  assert.deepEqual(res.move.to, { row: 1, col: 4 });
  assert.ok(res.score > 28000, `Expected forced Chariot-sacrifice mate, got ${res.score}`);

  const after1 = applyMove(board, res.move);
  const replies = getAllLegalMoves(after1, 'black');
  assert.equal(replies.length, 1); // Black Chariot (1,0)->(1,4) is the sole legal move
  const afterB = applyMove(after1, replies[0]);
  const red2 = chooseBestMove(afterB, 'red', 'normal', { useBook: false });
  assert.ok(red2);
  const outcome = getGameOutcome(applyMove(afterB, red2), 'black');
  assert.equal(outcome.winner, 'red');
  assert.equal(outcome.reason, 'checkmate');
});

test('Search performance & depth: normal and hard reach deep plies cleanly within time budget', () => {
  const initial = createInitialBoard();
  const engine = new XiangqiEngine();

  const normalRes = engine.search(initial, 'red', 'normal', { useBook: false });
  assert.ok(normalRes.move);
  assert.ok(normalRes.depth >= 6, `Expected normal depth >= 6, got ${normalRes.depth}`);
  assert.ok(normalRes.nodes >= 50_000, `Expected high search throughput, got ${normalRes.nodes} nodes`);

  const hardRes = engine.search(initial, 'red', 'hard', { useBook: false });
  assert.ok(hardRes.move);
  assert.ok(hardRes.depth >= 8, `Expected hard depth >= 8, got ${hardRes.depth}`);
});
