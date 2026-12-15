import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCampaignMatchOutcome,
  applyDiagnosticResult,
  computeCampaignRoadmap,
  computeStageAiLevel,
  createDefaultLadderState,
  formatTitleBadge,
} from './campaign';
import { computeMatchFinishBonus, getSkillLevelMultiplier } from './scoreRules';

test('Dynamic campaign maps Lv 3 beginner and Lv 16 tournament player to distinct personalized curves', () => {
  const beginner = applyDiagnosticResult(createDefaultLadderState(), 3);
  const beginnerMap = computeCampaignRoadmap(beginner);
  assert.deepEqual(
    beginnerMap.map((s) => s.targetAiLevel),
    [2, 3, 4, 5, 6],
  );
  assert.deepEqual(
    beginnerMap.map((s) => s.title),
    ['见习决斗者', '破阵先锋', '楚河宗师', '炽雷大师', '决斗王'],
  );

  const pro = applyDiagnosticResult(createDefaultLadderState(), 16);
  const proMap = computeCampaignRoadmap(pro);
  assert.deepEqual(
    proMap.map((s) => s.targetAiLevel),
    [15, 16, 17, 18, 19],
  );
});

test('Crushing wins fast-jump hidden rating and repeated losses soften current stage', () => {
  let state = applyDiagnosticResult(createDefaultLadderState(), 6);
  const firstLevel = computeStageAiLevel(state);
  assert.equal(firstLevel, 5);

  // Crushing win in 26 turns with high LP jumps rating quickly
  const winRes = applyCampaignMatchOutcome({
    state,
    stage: 1,
    aiLevel: firstLevel,
    result: 'win',
    turns: 26,
    playerMoves: 13,
    remainingLp: 4200,
    avgCpLoss: 28,
    evalSamples: 10,
  });
  assert.ok(winRes.nextRating >= 7.5, `Expected fast-jump >= 7.5, got ${winRes.nextRating}`);
  assert.equal(winRes.nextState.clearedStage, 1);
  assert.equal(winRes.nextState.currentStage, 2);
  assert.equal(winRes.promotedTitle, formatTitleBadge(1, 5));

  // Two consecutive losses on stage 2 trigger -1 soft relief + rating dip
  state = winRes.nextState;
  const stage2Before = computeStageAiLevel(state);
  const loss1 = applyCampaignMatchOutcome({
    state,
    stage: 2,
    aiLevel: stage2Before,
    result: 'loss',
    turns: 44,
    playerMoves: 22,
    remainingLp: 1200,
  });
  const loss2 = applyCampaignMatchOutcome({
    state: loss1.nextState,
    stage: 2,
    aiLevel: computeStageAiLevel(loss1.nextState),
    result: 'loss',
    turns: 40,
    playerMoves: 20,
    remainingLp: 900,
  });
  assert.equal(loss2.nextState.stageLossStreak, 2);
  assert.ok(
    computeStageAiLevel(loss2.nextState) < stage2Before,
    'Repeated losses should soften the next attempt AI level',
  );
});

test('First-match warmup calibration elevates skipped experts sharply', () => {
  const skipped = createDefaultLadderState();
  assert.equal(skipped.calibrated, false);

  const res = applyCampaignMatchOutcome({
    state: skipped,
    stage: 1,
    aiLevel: computeStageAiLevel(skipped),
    result: 'win',
    turns: 30,
    playerMoves: 15,
    remainingLp: 4100,
    avgCpLoss: 30,
    evalSamples: 12,
  });

  assert.equal(res.nextState.calibrated, true);
  assert.ok(res.nextRating >= 10, `Expected skipped expert jump >= 10, got ${res.nextRating}`);
});

test('Anti-smurfing score multiplier scales strictly with actual AI level (1..20)', () => {
  for (let lvl = 1; lvl < 20; lvl++) {
    assert.ok(
      getSkillLevelMultiplier(lvl + 1) > getSkillLevelMultiplier(lvl),
      `Multiplier should strictly increase from Lv.${lvl} to Lv.${lvl + 1}`,
    );
  }

  const lowWin = computeMatchFinishBonus({
    result: 'win',
    difficulty: 'hard', // Even if client passes 'hard', actual aiLevel=2 governs multiplier!
    aiLevel: 2,
    turns: 30,
    playerMoves: 15,
    remainingLp: 4000,
  });
  const highWin = computeMatchFinishBonus({
    result: 'win',
    difficulty: 'easy',
    aiLevel: 18,
    turns: 30,
    playerMoves: 15,
    remainingLp: 4000,
  });
  assert.ok(highWin > lowWin * 3, `Expected Lv.18 bonus (${highWin}) > 3x Lv.2 (${lowWin})`);
});
