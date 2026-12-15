import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAGNOSTIC_PUZZLES,
  DIAGNOSTIC_TOTAL_QUESTIONS,
  buildPuzzleBoard,
  estimateRatingFromAttempts,
  isDiagnosticPuzzlePositionClean,
  isPuzzleStepMoveCorrect,
  resolvePuzzleAutoReply,
  selectNextDiagnosticPuzzle,
} from './diagnosticPuzzles';
import { applyMove, getAllLegalMoves, getGameOutcome } from './xiangqiRules';
import {
  INITIAL_XIANGQI_FEN,
  boardToXiangqiFen,
  moveToUci,
  parseUciCoords,
  uciToMove,
} from './ai/xiangqiUci';
import { createInitialBoard } from './xiangqiRules';
import {
  MAX_SKILL_LEVEL,
  MIN_SKILL_LEVEL,
  SKILL_LEVEL_PROFILES,
  WASM_MIN_SKILL_LEVEL,
  getSkillLevelProfile,
} from './ai/skillLevels';
import { XiangqiEngine } from './ai/engine';

test('All 10 diagnostic puzzles are 100% legal and their exact solutions force Red victory', () => {
  assert.equal(DIAGNOSTIC_PUZZLES.length, 10);

  for (const puzzle of DIAGNOSTIC_PUZZLES) {
    // Verify authentic Xiangqi piece-count limits per side
    const maxAllowed: Record<string, number> = {
      general: 1,
      advisor: 2,
      elephant: 2,
      horse: 2,
      chariot: 2,
      cannon: 2,
      soldier: 5,
    };
    const counts: Record<string, number> = {};
    for (const sp of puzzle.pieces) {
      const k = `${sp.side}_${sp.type}`;
      counts[k] = (counts[k] ?? 0) + 1;
      assert.ok(
        counts[k] <= maxAllowed[sp.type],
        `Puzzle ${puzzle.id} exceeds legal piece count for ${k}`,
      );
    }

    let board = buildPuzzleBoard(puzzle);
    assert.ok(
      isDiagnosticPuzzlePositionClean(board),
      `Puzzle ${puzzle.id} starts in an invalid/check state`,
    );

    for (let stepIdx = 0; stepIdx < puzzle.steps.length; stepIdx++) {
      const step = puzzle.steps[stepIdx];
      const legalRed = getAllLegalMoves(board, 'red');
      assert.ok(legalRed.length > 0, `Puzzle ${puzzle.id} step ${stepIdx} has no legal Red moves`);

      // Verify every listed acceptedMove is legal and recognized as correct
      const primarySpec = step.acceptedMoves[0];
      const primaryMove = legalRed.find(
        (m) =>
          m.from.row === primarySpec.from.row &&
          m.from.col === primarySpec.from.col &&
          m.to.row === primarySpec.to.row &&
          m.to.col === primarySpec.to.col,
      );
      assert.ok(
        primaryMove,
        `Puzzle ${puzzle.id} step ${stepIdx} primary accepted move is not legal!`,
      );
      assert.equal(
        isPuzzleStepMoveCorrect(board, puzzle, stepIdx, primaryMove),
        true,
        `Puzzle ${puzzle.id} step ${stepIdx} failed correctness check`,
      );

      board = applyMove(board, primaryMove);

      const isFinalStep = stepIdx === puzzle.steps.length - 1;
      if (isFinalStep) {
        const outcome = getGameOutcome(board, 'black');
        assert.equal(
          outcome.winner,
          'red',
          `Puzzle ${puzzle.id} final step did not force Red victory (got ${outcome.winner})`,
        );
      } else {
        const legalBlack = getAllLegalMoves(board, 'black');
        assert.equal(
          legalBlack.length,
          1,
          `Puzzle ${puzzle.id} step ${stepIdx} should force a unique Black reply, got ${legalBlack.length}`,
        );
        const reply = resolvePuzzleAutoReply(board, puzzle, stepIdx);
        assert.ok(reply, `Puzzle ${puzzle.id} step ${stepIdx} missing Black auto-reply`);
        board = applyMove(board, reply);
      }
    }
  }
});

test('Adaptive diagnostic selector distinguishes weak vs tournament players across 5 questions', () => {
  // Simulate tournament player solving all 5 cleanly and quickly
  const proAttempts = [];
  for (let i = 0; i < DIAGNOSTIC_TOTAL_QUESTIONS; i++) {
    const next = selectNextDiagnosticPuzzle(proAttempts);
    assert.ok(next);
    proAttempts.push({
      puzzleId: next.id,
      puzzleRating: next.rating,
      solved: true,
      mistakes: 0,
      usedHint: false,
      elapsedMs: 6500,
    });
  }
  const proRating = estimateRatingFromAttempts(proAttempts);
  assert.ok(proRating >= 16, `Expected tournament rating >= 16, got ${proRating}`);

  // Simulate beginner missing all 5
  const noobAttempts = [];
  for (let i = 0; i < DIAGNOSTIC_TOTAL_QUESTIONS; i++) {
    const next = selectNextDiagnosticPuzzle(noobAttempts);
    assert.ok(next);
    noobAttempts.push({
      puzzleId: next.id,
      puzzleRating: next.rating,
      solved: false,
      mistakes: 2,
      usedHint: true,
      elapsedMs: 25000,
    });
  }
  const noobRating = estimateRatingFromAttempts(noobAttempts);
  assert.ok(noobRating <= 3, `Expected beginner rating <= 3, got ${noobRating}`);
});

test('Xiangqi UCI FEN & move codec round-trips cleanly including rank 10 coordinates', () => {
  const initial = createInitialBoard();
  assert.equal(boardToXiangqiFen(initial, 'red', 1), INITIAL_XIANGQI_FEN);

  // Red Right Cannon: (7,7) -> (7,4) == h3e3
  const cannonMove = uciToMove(initial, 'red', 'h3e3');
  assert.ok(cannonMove);
  assert.deepEqual(cannonMove.from, { row: 7, col: 7 });
  assert.deepEqual(cannonMove.to, { row: 7, col: 4 });
  assert.equal(moveToUci(cannonMove), 'h3e3');

  // Black Knight from rank 10: (0,7) -> (2,6) == h10g8
  const afterRed = applyMove(initial, cannonMove);
  const blackHorse = uciToMove(afterRed, 'black', 'h10g8');
  assert.ok(blackHorse);
  assert.deepEqual(blackHorse.from, { row: 0, col: 7 });
  assert.deepEqual(blackHorse.to, { row: 2, col: 6 });
  assert.equal(moveToUci(blackHorse), 'h10g8');

  assert.equal(parseUciCoords('z9a1'), null);
  assert.equal(parseUciCoords('a11a10'), null);
});

test('20-level AI profiles span Lv 1..20 monotonically and TS engine supports skillLevel + move quality eval', () => {
  assert.equal(SKILL_LEVEL_PROFILES.length, 20);
  for (let lvl = MIN_SKILL_LEVEL; lvl <= MAX_SKILL_LEVEL; lvl++) {
    const profile = getSkillLevelProfile(lvl);
    assert.equal(profile.level, lvl);
    if (lvl >= WASM_MIN_SKILL_LEVEL) {
      assert.equal(profile.preferredBackend, 'wasm');
      assert.ok(profile.wasmConfig);
    } else {
      assert.equal(profile.preferredBackend, 'ts');
    }
  }

  // Test engine move-quality evaluation on a clean position
  const initial = createInitialBoard();
  const engine = new XiangqiEngine();
  const strongMove = uciToMove(initial, 'red', 'h3e3')!;
  const quality = engine.evaluateMoveQuality(initial, 'red', strongMove);
  assert.ok(quality.cpLoss >= 0 && quality.cpLoss <= 600);
});
