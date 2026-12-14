import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMatchFinishBonus,
  computeStepScore,
  formatPlayDuration,
  formatRelativeTime,
} from './scoreRules';

test('computeStepScore rewards moves, captures, and checks while clamping abusive inputs', () => {
  assert.equal(
    computeStepScore({ moves: 1, capturedTypes: [], checks: 0 }),
    10,
  );
  assert.equal(
    computeStepScore({ moves: 2, capturedTypes: ['chariot', 'soldier'], checks: 1 }),
    20 + 90 + 20 + 25,
  );
  // Checks cannot exceed moves; captures cannot exceed moves or 10
  assert.equal(
    computeStepScore({
      moves: 1,
      capturedTypes: ['chariot', 'cannon', 'horse'],
      checks: 5,
    }),
    10 + 25 + 90,
  );
  assert.equal(computeStepScore({ moves: -3, capturedTypes: ['general'], checks: -1 }), 0);
});

test('computeMatchFinishBonus scales with difficulty and requires effort on defeat', () => {
  const easyWin = computeMatchFinishBonus({
    result: 'win',
    difficulty: 'easy',
    turns: 30,
    playerMoves: 15,
    remainingLp: 4000,
  });
  const hardWin = computeMatchFinishBonus({
    result: 'win',
    difficulty: 'hard',
    turns: 30,
    playerMoves: 15,
    remainingLp: 4000,
  });
  assert.equal(hardWin, easyWin * 2);

  // Instant surrender / <3 moves gives 0 loss bonus
  assert.equal(
    computeMatchFinishBonus({
      result: 'loss',
      difficulty: 'hard',
      turns: 4,
      playerMoves: 2,
      remainingLp: 1000,
    }),
    0,
  );
  assert.ok(
    computeMatchFinishBonus({
      result: 'loss',
      difficulty: 'normal',
      turns: 24,
      playerMoves: 12,
      remainingLp: 1200,
    }) > 100,
  );
});

test('formatPlayDuration and formatRelativeTime produce readable Chinese strings', () => {
  assert.equal(formatPlayDuration(0), '0秒');
  assert.equal(formatPlayDuration(45), '45秒');
  assert.equal(formatPlayDuration(125), '2分5秒');
  assert.equal(formatPlayDuration(3660), '1时1分');

  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTime(now - 10_000, now), '刚刚');
  assert.equal(formatRelativeTime(now - 5 * 60_000, now), '5分钟前');
  assert.equal(formatRelativeTime(now - 3 * 3600_000, now), '3小时前');
});
