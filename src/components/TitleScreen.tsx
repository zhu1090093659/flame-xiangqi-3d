import type { CSSProperties } from 'react';
import {
  WASM_MIN_SKILL_LEVEL,
  difficultyToSkillLevel,
  getSkillLevelProfile,
} from '../game/ai/skillLevels';
import {
  CAMPAIGN_MAIN_STAGES,
  computeCampaignRoadmap,
  computeStageAiLevel,
  getStageDefinition,
  type PlayerLadderState,
} from '../game/campaign';
import { APP_VERSION } from '../game/changelog';
import type { PlayerProfile } from '../game/communityTypes';
import type { Difficulty, GameMode, Side } from '../game/types';

interface TitleScreenProps {
  gameMode: GameMode;
  playerSide: Side;
  difficulty: Difficulty;
  freeSkillLevel: number;
  ladder: PlayerLadderState;
  player: PlayerProfile | null;
  myRank: number | null;
  hasUnreadChangelog: boolean;
  onSelectGameMode: (mode: GameMode) => void;
  onSelectSide: (side: Side) => void;
  onSelectDifficulty: (difficulty: Difficulty) => void;
  onSelectFreeSkillLevel: (level: number) => void;
  onStart: () => void;
  onStartDiagnostic: () => void;
  onOpenRoster: () => void;
  onOpenCommunity: () => void;
  onOpenChangelog: () => void;
  onOpenSettings: () => void;
}

export function TitleScreen({
  gameMode,
  playerSide,
  difficulty,
  freeSkillLevel,
  ladder,
  player,
  myRank,
  hasUnreadChangelog,
  onSelectGameMode,
  onSelectSide,
  onSelectDifficulty,
  onSelectFreeSkillLevel,
  onStart,
  onStartDiagnostic,
  onOpenRoster,
  onOpenCommunity,
  onOpenChangelog,
  onOpenSettings,
}: TitleScreenProps) {
  const roadmap = computeCampaignRoadmap(ladder);
  const currentStageDef = getStageDefinition(ladder.currentStage);
  const nextCampaignLevel = computeStageAiLevel(ladder);
  const freeProfile = getSkillLevelProfile(freeSkillLevel);
  const freeSliderPct = ((freeSkillLevel - 1) / 19) * 100;
  const displayBadge = ladder.titleBadge || player?.titleBadge || '';

  return (
    <div className="title-overlay" role="region" aria-label="游戏主界面">
      <div className="title-scrim" aria-hidden="true" />

      <div className="title-top-row">
        <button
          type="button"
          className={`version-pill ${hasUnreadChangelog ? 'has-unread' : ''}`}
          onClick={onOpenChangelog}
          data-testid="version-changelog-btn"
        >
          <span className="version-pill-tag">v{APP_VERSION}</span>
          <span className="version-pill-text">更新说明</span>
          {hasUnreadChangelog && <span className="version-unread-dot" aria-label="有未读更新" />}
        </button>

        <button
          type="button"
          className="guest-pill"
          onClick={onOpenCommunity}
          data-testid="guest-profile-pill"
        >
          <span className="guest-pill-name">{player?.nickname ?? '正在分配游客档案...'}</span>
          {displayBadge && <span className="title-badge-chip">{displayBadge}</span>}
          {player && (
            <span className="guest-pill-stats">
              {myRank ? `#${myRank}` : '待登榜'} · {player.totalScore.toLocaleString()}分
            </span>
          )}
        </button>

        <button
          type="button"
          className="settings-pill"
          onClick={onOpenSettings}
          aria-label="打开游戏设置"
          data-testid="title-settings-btn"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
          <span>设置</span>
        </button>
      </div>

      <div className="title-content">
        <div className="title-emblem-row">
          <svg
            className="title-seal-svg"
            viewBox="0 0 64 64"
            width="58"
            height="58"
            aria-hidden="true"
          >
            <polygon
              points="32,4 58,18 58,46 32,60 6,46 6,18"
              fill="#450a0a"
              stroke="#facc15"
              strokeWidth="2.5"
            />
            <polygon
              points="32,11 51,21 51,43 32,53 13,43 13,21"
              fill="none"
              stroke="#fb923c"
              strokeWidth="1.2"
              opacity="0.75"
            />
            <text
              x="32"
              y="41"
              textAnchor="middle"
              fill="#fef3c7"
              fontSize="28"
              fontWeight="900"
              fontFamily="'Noto Serif SC', 'Songti SC', serif"
            >
              帥
            </text>
          </svg>
          <div>
            <h1 className="title-heading">怪兽象棋 3D</h1>
            <p className="title-subheading">立体影像怪兽召唤 · 动态棋力闯关</p>
          </div>
        </div>

        <div className="title-options">
          <div className="option-row">
            <span className="option-label">决斗模式</span>
            <div className="segmented-bar" role="group" aria-label="选择决斗模式">
              <button
                type="button"
                className={`seg-btn ${gameMode === 'campaign' ? 'active' : ''}`}
                onClick={() => onSelectGameMode('campaign')}
                data-testid="mode-campaign-btn"
              >
                动态闯关
              </button>
              <button
                type="button"
                className={`seg-btn ${gameMode === 'free' ? 'active' : ''}`}
                onClick={() => onSelectGameMode('free')}
                data-testid="mode-free-btn"
              >
                自由切磋
              </button>
            </div>
          </div>

          <div className="option-row">
            <span className="option-label">选择卡组阵营</span>
            <div className="segmented-bar" role="group" aria-label="选择阵营">
              <button
                type="button"
                className={`seg-btn ${playerSide === 'red' ? 'active red' : ''}`}
                onClick={() => onSelectSide('red')}
              >
                执红先手 · 炽炎神域
              </button>
              <button
                type="button"
                className={`seg-btn ${playerSide === 'black' ? 'active black' : ''}`}
                onClick={() => onSelectSide('black')}
              >
                执黑后手 · 冥雷暗影
              </button>
            </div>
          </div>

          {gameMode === 'campaign' ? (
            <div className="campaign-panel" data-testid="campaign-panel">
              <div className="campaign-panel-head">
                <span className="campaign-stage-current">
                  {ladder.currentStage > CAMPAIGN_MAIN_STAGES
                    ? currentStageDef.name
                    : `第 ${ladder.currentStage} 关 · ${currentStageDef.name}`}
                </span>
                <div className="campaign-panel-meta">
                  {ladder.calibrated ? (
                    <span className="campaign-level-tag">
                      动态匹配 Lv.{nextCampaignLevel}
                      {nextCampaignLevel >= WASM_MIN_SKILL_LEVEL ? ' · WASM 强算' : ''}
                    </span>
                  ) : (
                    <span className="campaign-level-tag is-uncalibrated">未定级 · 支持首局自动校准</span>
                  )}
                  <button
                    type="button"
                    className="text-action-btn"
                    onClick={onStartDiagnostic}
                    data-testid="retest-diagnostic-btn"
                  >
                    {ladder.diagnosticCompleted ? '重测棋力' : '30秒残局定级'}
                  </button>
                </div>
              </div>

              <div className="campaign-track" aria-label="五关闯关路线">
                {roadmap.map((item) => (
                  <div
                    key={item.stage}
                    className={`campaign-node is-${item.status}`}
                    title={`${item.name} · ${item.title}`}
                  >
                    <span className="campaign-node-num">
                      {item.status === 'cleared' ? '✓' : item.stage}
                    </span>
                    <span className="campaign-node-title">{item.title}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="option-row">
              <div className="free-level-head">
                <span className="option-label">对手棋力</span>
                <span className="free-level-readout" data-testid="free-level-readout">
                  Lv.{freeProfile.level} · {freeProfile.tierLabel}
                  {freeProfile.level >= WASM_MIN_SKILL_LEVEL ? ' · WASM' : ''}
                </span>
              </div>
              <div className="segmented-bar" role="group" aria-label="快捷难度">
                <button
                  type="button"
                  className={`seg-btn ${freeSkillLevel === difficultyToSkillLevel('easy') ? 'active' : ''}`}
                  onClick={() => {
                    onSelectDifficulty('easy');
                    onSelectFreeSkillLevel(difficultyToSkillLevel('easy'));
                  }}
                >
                  见习 Lv.4
                </button>
                <button
                  type="button"
                  className={`seg-btn ${freeSkillLevel === difficultyToSkillLevel('normal') ? 'active' : ''}`}
                  onClick={() => {
                    onSelectDifficulty('normal');
                    onSelectFreeSkillLevel(difficultyToSkillLevel('normal'));
                  }}
                >
                  大师 Lv.9
                </button>
                <button
                  type="button"
                  className={`seg-btn ${freeSkillLevel === difficultyToSkillLevel('hard') ? 'active' : ''}`}
                  onClick={() => {
                    onSelectDifficulty('hard');
                    onSelectFreeSkillLevel(difficultyToSkillLevel('hard'));
                  }}
                >
                  决斗王 Lv.14
                </button>
                <button
                  type="button"
                  className={`seg-btn ${freeSkillLevel === 20 ? 'active' : ''}`}
                  onClick={() => {
                    onSelectDifficulty('hard');
                    onSelectFreeSkillLevel(20);
                  }}
                >
                  巅峰 Lv.20
                </button>
              </div>
              <input
                type="range"
                className="opacity-range-slider free-level-slider"
                min={1}
                max={20}
                step={1}
                value={freeSkillLevel}
                aria-label="自定义 AI 棋力等级 1 到 20"
                aria-valuetext={`Lv.${freeSkillLevel} ${freeProfile.tierLabel}`}
                style={{ '--slider-progress': `${freeSliderPct}%` } as CSSProperties}
                onChange={(e) => onSelectFreeSkillLevel(Number(e.target.value))}
                data-testid="free-level-slider"
              />
            </div>
          )}
        </div>

        <div className="title-actions">
          <button
            type="button"
            className="btn-primary-start"
            data-start="true"
            onClick={onStart}
          >
            {gameMode === 'campaign'
              ? ladder.clearedStage > 0
                ? `挑战第 ${ladder.currentStage} 关`
                : '开始闯关'
              : '开始决斗'}
          </button>

          {gameMode === 'campaign' && !ladder.diagnosticCompleted && (
            <button
              type="button"
              className="btn-secondary-gold"
              onClick={onStartDiagnostic}
              data-testid="start-diagnostic-btn"
            >
              30 秒残局定级
            </button>
          )}

          <button
            type="button"
            className="btn-secondary-gold"
            onClick={onOpenRoster}
          >
            怪兽图鉴
          </button>
          <button
            type="button"
            className="btn-secondary-gold"
            onClick={onOpenCommunity}
            data-testid="open-community-btn"
          >
            决斗榜 · 留言
          </button>
        </div>
      </div>

      <div className="title-controls-hint">
        点击或拖拽棋子行棋 · 空白处拖拽旋转视角 · 滚轮缩放 · T 调怪兽透视 · B 切换 BGM · M 静音
      </div>
    </div>
  );
}
