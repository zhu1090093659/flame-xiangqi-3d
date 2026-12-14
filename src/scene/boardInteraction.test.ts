import test from 'node:test';
import assert from 'node:assert/strict';
import type { Move, Piece } from '../game/types';
import {
  boardToWorldXZ,
  CELL_STEP,
  clampDragWorldXZ,
  clampMonsterOpacity,
  computeEffectiveMonsterOpacity,
  cycleMonsterOpacity,
  DEFAULT_MONSTER_OPACITY,
  findSnapDragMove,
  formatMonsterOpacityLabel,
  MONSTER_OPACITY_PRESETS,
} from './boardInteraction';

const RED_SOLDIER: Piece = { id: 'r_s_0', side: 'red', type: 'soldier' };

function makeMove(fromRow: number, fromCol: number, toRow: number, toCol: number): Move {
  return {
    from: { row: fromRow, col: fromCol },
    to: { row: toRow, col: toCol },
    piece: RED_SOLDIER,
    captured: null,
  };
}

test('findSnapDragMove snaps cleanly onto or slightly off-center of a legal square', () => {
  const forward = makeMove(6, 4, 5, 4);
  const target = boardToWorldXZ(5, 4);

  assert.equal(findSnapDragMove(target.x, target.z, [forward]), forward);
  assert.equal(
    findSnapDragMove(target.x + CELL_STEP * 0.28, target.z - CELL_STEP * 0.22, [forward]),
    forward,
  );
});

test('findSnapDragMove rejects drops on origin or adjacent illegal squares', () => {
  const forward = makeMove(6, 4, 5, 4);
  const origin = boardToWorldXZ(6, 4);
  const sidewaysIllegal = boardToWorldXZ(6, 5);
  const farIllegal = boardToWorldXZ(4, 4);

  assert.equal(findSnapDragMove(origin.x, origin.z, [forward]), null);
  assert.equal(findSnapDragMove(sidewaysIllegal.x, sidewaysIllegal.z, [forward]), null);
  assert.equal(findSnapDragMove(farIllegal.x, farIllegal.z, [forward]), null);
});

test('findSnapDragMove chooses the closest legal destination among neighbors', () => {
  const left = makeMove(4, 4, 4, 3);
  const up = makeMove(4, 4, 3, 4);
  const right = makeMove(4, 4, 4, 5);
  const rightPos = boardToWorldXZ(4, 5);

  assert.equal(
    findSnapDragMove(rightPos.x - CELL_STEP * 0.15, rightPos.z, [left, up, right]),
    right,
  );
});

test('clampDragWorldXZ keeps dragged coordinates bounded near board edges', () => {
  const clamped = clampDragWorldXZ(999, -999);
  const maxEdge = boardToWorldXZ(0, 8);
  assert.ok(clamped.x > maxEdge.x && clamped.x < maxEdge.x + CELL_STEP);
  assert.ok(clamped.z < maxEdge.z && clamped.z > maxEdge.z - CELL_STEP);
});

test('clampMonsterOpacity normalizes invalid and out-of-range values', () => {
  assert.equal(clampMonsterOpacity(Number.NaN), DEFAULT_MONSTER_OPACITY);
  assert.equal(clampMonsterOpacity(0.05), 0.2);
  assert.equal(clampMonsterOpacity(1.5), 1);
  assert.equal(clampMonsterOpacity(0.684), 0.68);
});

test('cycleMonsterOpacity steps through presets and custom values cleanly', () => {
  let val: number = MONSTER_OPACITY_PRESETS[0];
  const visited: number[] = [val];
  for (let i = 0; i < MONSTER_OPACITY_PRESETS.length; i++) {
    val = cycleMonsterOpacity(val);
    visited.push(val);
  }
  assert.deepEqual(visited, [0.68, 0.42, 0.22, 1.0, 0.68]);

  assert.equal(cycleMonsterOpacity(0.85), 0.68);
  assert.equal(cycleMonsterOpacity(0.55), 0.42);
  assert.equal(cycleMonsterOpacity(0.3), 0.22);
  assert.equal(cycleMonsterOpacity(0.2), 1.0);
});

test('computeEffectiveMonsterOpacity boosts focused states without over-clamping', () => {
  assert.equal(computeEffectiveMonsterOpacity(0.68, {}), 0.68);
  assert.equal(computeEffectiveMonsterOpacity(0.68, { isHovered: true }), 0.82);
  assert.equal(computeEffectiveMonsterOpacity(0.68, { isSelected: true }), 0.88);
  assert.equal(computeEffectiveMonsterOpacity(0.68, { isDragging: true }), 0.92);
  assert.equal(computeEffectiveMonsterOpacity(0.68, { isCombating: true }), 0.96);
  assert.equal(computeEffectiveMonsterOpacity(1.0, { isDragging: true }), 1);
});

test('formatMonsterOpacityLabel produces concise Chinese labels', () => {
  assert.equal(formatMonsterOpacityLabel(1), '实体 100%');
  assert.equal(formatMonsterOpacityLabel(0.68), '透视 68%');
  assert.equal(formatMonsterOpacityLabel(0.42), '轻透 42%');
  assert.equal(formatMonsterOpacityLabel(0.22), '微影 22%');
});
