import type { CSSProperties } from 'react';
import { APP_VERSION } from '../game/changelog';
import type { CampaignMatchOutcomeResult } from '../game/campaign';
import { formatPlayDuration } from '../game/scoreRules';
import type { ArmyForce, GameMode, GameOutcome, GamePhase, Side } from '../game/types';
import {
  formatMonsterOpacityLabel,
  MAX_MONSTER_OPACITY,
  MIN_MONSTER_OPACITY,
} from '../scene/boardInteraction';
import type { CommunityTab } from './CommunityModal';

export interface MatchSummary {
  score: number;
  bonus: number;
  durationSeconds: number;
  aiLevel: number;
  mode: GameMode;
  stageName?: string;
  campaignOutcome?: CampaignMatchOutcomeResult | null;
}

interface GameModalsProps {
  phase: GamePhase;
  outcome: GameOutcome;
  playerSide: Side;
  turnCount: number;
  capturedTotal: number;
  armyForce: ArmyForce;
  monsterOpacity: number;
  matchSummary: MatchSummary | null;
  myRank: number | null;
  onMonsterOpacityChange: (opacity: number) => void;
  onResume: () => void;
  onRestart: () => void;
  onNextStage: () => void;
  onReturnTitle: () => void;
  onOpenCommunity: (tab: CommunityTab) => void;
}

export function GameModals({
  phase,
  outcome,
  playerSide,
  turnCount,
  capturedTotal,
  armyForce,
  monsterOpacity,
  matchSummary,
  myRank,
  onMonsterOpacityChange,
  onResume,
  onRestart,
  onNextStage,
  onReturnTitle,
  onOpenCommunity,
}: GameModalsProps) {
  if (phase === 'paused') {
    const minPct = Math.round(MIN_MONSTER_OPACITY * 100);
    const maxPct = Math.round(MAX_MONSTER_OPACITY * 100);
    const currentPct = Math.round(monsterOpacity * 100);
    const sliderProgress = ((currentPct - minPct) / (maxPct - minPct)) * 100;

    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <div className="status-modal">
          <h2 id="pause-title" className="modal-title">
            决斗暂停
          </h2>

          <div className="modal-stats-row">
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">炽炎 LP</span>
              <span className="modal-stat-val red">{armyForce.red}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">冥雷 LP</span>
              <span className="modal-stat-val black">{armyForce.black}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">破坏怪兽</span>
              <span className="modal-stat-val">{capturedTotal}</span>
            </div>
          </div>

          <div className="modal-opacity-control">
            <div className="modal-opacity-head">
              <label htmlFor="monster-opacity-slider" className="modal-opacity-label">
                怪兽透明度
              </label>
              <span className="modal-opacity-val">{formatMonsterOpacityLabel(monsterOpacity)}</span>
            </div>
            <input
              id="monster-opacity-slider"
              type="range"
              className="opacity-range-slider"
              min={minPct}
              max={maxPct}
              step={2}
              value={currentPct}
              aria-valuetext={`${currentPct}%`}
              style={{ '--slider-progress': `${sliderProgress}%` } as CSSProperties}
              onChange={(e) => onMonsterOpacityChange(Number(e.target.value) / 100)}
            />
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-primary-start" onClick={onResume}>
              继续决斗
            </button>
            <button type="button" className="btn-secondary-gold" onClick={onRestart}>
              重开决斗
            </button>
            <button type="button" className="btn-ghost-dark" onClick={onReturnTitle}>
              返回主界面
            </button>
          </div>

          <button
            type="button"
            className="modal-version-link"
            onClick={() => onOpenCommunity('changelog')}
            data-testid="pause-changelog-btn"
          >
            当前版本 v{APP_VERSION} · 查看更新说明
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'gameover' && outcome.winner) {
    const playerWon = outcome.winner === playerSide;
    const winnerLabel = outcome.winner === 'red' ? '炽炎神域' : '冥雷暗影';
    const reasonText =
      outcome.reason === 'checkmate'
        ? '绝杀定鼎 · 对方主龙无路可逃'
        : outcome.reason === 'stalemate'
          ? '困毙绝境 · 对方无怪可动'
          : '直接攻击 · 破坏对方主龙';

    const campaignOutcome = matchSummary?.campaignOutcome ?? null;
    const isCampaign = matchSummary?.mode === 'campaign' && campaignOutcome !== null;

    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
        <div className={`status-modal ${playerWon ? 'victory' : 'defeat'}`}>
          <div className="outcome-crest">{outcome.winner === 'red' ? '帥' : '將'}</div>
          <h2 id="gameover-title" className="modal-title">
            {playerWon
              ? isCampaign
                ? `${matchSummary?.stageName ?? '本关'} 破关胜利`
                : '决斗胜利!'
              : '决斗惜败'}
          </h2>
          <p className="modal-subtitle">
            {winnerLabel}制霸 · {reasonText}
          </p>

          {isCampaign && campaignOutcome && (
            <div className="campaign-outcome-banner" data-testid="campaign-outcome-banner">
              {campaignOutcome.promotedTitle && (
                <div className="campaign-promoted-pill">
                  晋升头衔：{campaignOutcome.promotedTitle}
                </div>
              )}
              <div className="campaign-rating-line">
                本场对手 Lv.{matchSummary?.aiLevel} · 下一关预计 Lv.{campaignOutcome.nextStageAiLevel}
              </div>
              <p className="campaign-calibration-note">{campaignOutcome.calibrationNote}</p>
            </div>
          )}

          <div className="modal-stats-row">
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">本局得分</span>
              <span className="modal-stat-val gold">
                +{matchSummary ? matchSummary.score.toLocaleString() : 0}
              </span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">对局时长</span>
              <span className="modal-stat-val">
                {formatPlayDuration(matchSummary?.durationSeconds ?? 0)}
              </span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">当前排名</span>
              <span className={`modal-stat-val ${outcome.winner}`}>
                {myRank ? `#${myRank}` : '结算中'}
              </span>
            </div>
          </div>

          <div className="modal-meta-inline">
            对手 Lv.{matchSummary?.aiLevel ?? 9} · 鏖战 {turnCount} 回合 · 破坏 {capturedTotal} 怪兽
          </div>

          <div className="modal-actions">
            {isCampaign && playerWon && campaignOutcome ? (
              <button
                type="button"
                className="btn-primary-start"
                data-start="true"
                onClick={onNextStage}
                data-testid="next-stage-btn"
              >
                挑战第 {campaignOutcome.nextStageNumber} 关 · {campaignOutcome.nextStageName}
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary-start"
                data-start="true"
                onClick={onRestart}
              >
                {isCampaign ? '再战本关' : '再来一局'}
              </button>
            )}
            <div className="modal-actions-split">
              <button
                type="button"
                className="btn-secondary-gold"
                onClick={() => onOpenCommunity('leaderboard')}
              >
                查看决斗榜
              </button>
              <button
                type="button"
                className="btn-secondary-gold"
                onClick={() => onOpenCommunity('feedback')}
              >
                留言 / 提建议
              </button>
            </div>
            <button type="button" className="btn-ghost-dark" onClick={onReturnTitle}>
              返回主界面
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
