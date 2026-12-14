import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove,
  areGeneralsFacing,
  createInitialBoard,
  evaluateArmyForce,
  formatXiangqiNotation,
  getAllLegalMoves,
  getGameOutcome,
  getLegalMovesForSquare,
  isInCheck,
} from './xiangqiRules';
import { chooseBestMove } from './xiangqiAI';
import { generateBattleCallout } from './battleLines';
import { getPieceImageUrl, PIECE_ARCHETYPES, PIECE_ORDER } from './pieceArt';
import { soundEngine } from './soundEngine';
import type { BoardGrid, Piece, PieceType, Side } from './types';

function emptyBoard(): BoardGrid {
  return Array.from({ length: 10 }, () => Array.from({ length: 9 }, () => null));
}

function makePiece(side: Side, type: PieceType, suffix = '1'): Piece {
  return { id: `${side}_${type}_${suffix}`, side, type };
}

test('Initial Xiangqi board spawns 32 pieces with symmetrical army force', () => {
  const board = createInitialBoard();
  let count = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c]) count++;
    }
  }
  assert.equal(count, 32);
  assert.equal(board[9][4]?.type, 'general');
  assert.equal(board[9][4]?.side, 'red');
  assert.equal(board[0][4]?.type, 'general');
  assert.equal(board[0][4]?.side, 'black');

  const force = evaluateArmyForce(board);
  assert.equal(force.red, force.black);
  assert.equal(force.redPercent, 100);
  assert.equal(force.blackPercent, 100);
});

test('Horse leg blocking (蹩马腿) restricts jumps properly', () => {
  const board = emptyBoard();
  board[9][4] = makePiece('red', 'general');
  board[0][3] = makePiece('black', 'general');
  board[5][4] = makePiece('red', 'horse');

  // Unblocked horse in center has 8 legal moves
  assert.equal(getLegalMovesForSquare(board, 5, 4).length, 8);

  // Block the upper leg at (4, 4) -> loses 2 upward moves -> 6 legal moves
  board[4][4] = makePiece('red', 'soldier');
  const moves = getLegalMovesForSquare(board, 5, 4);
  assert.equal(moves.length, 6);
  assert.equal(
    moves.some((m) => m.to.row === 3 && (m.to.col === 3 || m.to.col === 5)),
    false,
  );
});

test('Elephant cannot cross river and respects elephant eye blocking (塞象眼)', () => {
  const board = emptyBoard();
  board[9][4] = makePiece('red', 'general');
  board[0][3] = makePiece('black', 'general');
  board[5][2] = makePiece('red', 'elephant');

  // At row 5 (river bank), Red elephant can only move backward to row 7 (never row 3)
  const moves = getLegalMovesForSquare(board, 5, 2);
  assert.equal(moves.length, 2);
  assert.ok(moves.every((m) => m.to.row === 7));

  // Block one elephant eye at (6, 3) -> only (7, 0) remains
  board[6][3] = makePiece('black', 'soldier');
  const blockedMoves = getLegalMovesForSquare(board, 5, 2);
  assert.equal(blockedMoves.length, 1);
  assert.deepEqual(blockedMoves[0].to, { row: 7, col: 0 });
});

test('Cannon moves cleanly without capturing and jumps exactly one screen to capture', () => {
  const board = emptyBoard();
  board[9][4] = makePiece('red', 'general');
  board[0][3] = makePiece('black', 'general');
  board[7][1] = makePiece('red', 'cannon');
  board[4][1] = makePiece('red', 'soldier'); // Screen piece
  board[2][1] = makePiece('black', 'chariot'); // Capturable target behind screen
  board[1][1] = makePiece('black', 'horse'); // Second piece behind target (unreachable)

  const moves = getLegalMovesForSquare(board, 7, 1);
  const captures = moves.filter((m) => m.captured !== null);
  assert.equal(captures.length, 1);
  assert.deepEqual(captures[0].to, { row: 2, col: 1 });
  // Cannot capture at (4, 1) or jump two pieces to (1, 1)
  assert.equal(moves.some((m) => m.to.row === 1 && m.to.col === 1), false);
});

test('Soldier only moves forward before river and gains sideways mobility after river', () => {
  const board = emptyBoard();
  board[9][4] = makePiece('red', 'general');
  board[0][3] = makePiece('black', 'general');
  board[6][4] = makePiece('red', 'soldier');

  // Before river: 1 move (5, 4)
  const beforeMoves = getLegalMovesForSquare(board, 6, 4);
  assert.equal(beforeMoves.length, 1);
  assert.deepEqual(beforeMoves[0].to, { row: 5, col: 4 });

  // After crossing river to (4, 4): 3 moves (forward, left, right)
  board[6][4] = null;
  board[4][4] = makePiece('red', 'soldier');
  const afterMoves = getLegalMovesForSquare(board, 4, 4);
  assert.equal(afterMoves.length, 3);
  assert.equal(afterMoves.some((m) => m.to.row === 5), false);
});

test('Flying General rule prevents exposing generals on the same clear column', () => {
  const board = emptyBoard();
  board[9][4] = makePiece('red', 'general');
  board[0][4] = makePiece('black', 'general');
  board[5][4] = makePiece('red', 'chariot');

  assert.equal(areGeneralsFacing(board), false);
  // Chariot is pinned to column 4 because moving horizontally exposes Flying General!
  const chariotMoves = getLegalMovesForSquare(board, 5, 4);
  assert.ok(chariotMoves.every((m) => m.to.col === 4));
});

test('Check and checkmate detection work accurately', () => {
  const board = emptyBoard();
  board[0][4] = makePiece('black', 'general');
  board[9][3] = makePiece('red', 'general');
  // Red twin chariots delivering back-rank checkmate on rows 0 and 1
  board[0][0] = makePiece('red', 'chariot', 'a');
  board[1][8] = makePiece('red', 'chariot', 'b');

  assert.equal(isInCheck(board, 'black'), true);
  assert.equal(getAllLegalMoves(board, 'black').length, 0);
  const outcome = getGameOutcome(board, 'black');
  assert.equal(outcome.winner, 'red');
  assert.equal(outcome.reason, 'checkmate');
});

test('Chinese notation and hot-blooded battle callout format properly', () => {
  const board = createInitialBoard();
  // Red Cannon from (7, 7) to (7, 4) -> "炮二平五"
  const cannonMoves = getLegalMovesForSquare(board, 7, 7);
  const centralCannon = cannonMoves.find((m) => m.to.row === 7 && m.to.col === 4);
  assert.ok(centralCannon);
  assert.equal(formatXiangqiNotation(centralCannon), '炮二平五');

  const callout = generateBattleCallout(centralCannon, {
    isCheck: false,
    isCheckmate: false,
    turnNumber: 1,
  });
  assert.equal(callout.pieceChar, '炮');
  assert.ok(callout.dialogue.length > 4);
  assert.ok(callout.skillName.length > 2);

  // Verify AI selects a legal opening response for Black
  const afterRed = applyMove(board, centralCannon);
  const aiMove = chooseBestMove(afterRed, 'black', 'normal');
  assert.ok(aiMove);
  const blackLegal = getAllLegalMoves(afterRed, 'black');
  assert.ok(
    blackLegal.some(
      (m) =>
        m.from.row === aiMove.from.row &&
        m.from.col === aiMove.from.col &&
        m.to.row === aiMove.to.row &&
        m.to.col === aiMove.to.col,
    ),
  );
});

test('All 7 piece archetypes provide distinct Red & Black Yu-Gi-Oh monster assets and stats', () => {
  assert.equal(PIECE_ORDER.length, 7);
  for (const type of PIECE_ORDER) {
    const meta = PIECE_ARCHETYPES[type];
    const redUrl = getPieceImageUrl(type, 'red');
    const blackUrl = getPieceImageUrl(type, 'black');
    assert.ok(redUrl.length > 0 && !redUrl.startsWith('data:image/svg+xml'));
    assert.ok(blackUrl.length > 0 && !blackUrl.startsWith('data:image/svg+xml'));
    assert.notEqual(redUrl, blackUrl);
    assert.ok(meta.level >= 4 && meta.level <= 12);
    assert.ok(meta.atkPoints >= 1500 && meta.defPoints >= 1500);
  }
});

test('Sound engine safely handles BGM mood, cannon launch, cut-in, and piece impacts outside browser DOM', () => {
  soundEngine.setBgmMood('battle');
  soundEngine.setBgmMood('climax');
  soundEngine.setBgmEnabled(false);
  assert.equal(soundEngine.isBgmEnabled(), false);
  soundEngine.setBgmEnabled(true);
  assert.equal(soundEngine.isBgmEnabled(), true);
  soundEngine.playDuelStart();
  soundEngine.playCutIn('cannonBlast');
  soundEngine.playCannonLaunch();
  soundEngine.playMove('cannonBlast', 'cannon', 'chariot');
  soundEngine.playMove('checkmate', 'general', 'general');
  soundEngine.playGameOver(true);
});
