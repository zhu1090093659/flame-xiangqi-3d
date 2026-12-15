import { getPieceImageUrl } from '../game/pieceArt';
import { WASM_MIN_SKILL_LEVEL } from '../game/ai/skillLevels';
import type { WasmEngineStatus } from '../game/ai/wasmEngine';
import type { ArmyForce, BattleLogEntry, CameraPreset, GameMode, Side } from '../game/types';
import { formatMonsterOpacityLabel } from '../scene/boardInteraction';

interface BattleHudProps {
  gameMode: GameMode;
  stageLabel: string;
  aiLevel: number;
  wasmStatus: WasmEngineStatus;
  turn: Side;
  playerSide: Side;
  turnCount: number;
  isAiThinking: boolean;
  isAnimating: boolean;
  inCheckSide: Side | null;
  armyForce: ArmyForce;
  latestBattle: BattleLogEntry | null;
  cameraPreset: CameraPreset;
  monsterOpacity: number;
  uiCollapsed: boolean;
  muted: boolean;
  bgmEnabled: boolean;
  voiceEnabled: boolean;
  canUndo: boolean;
  redCapturedChars: string[];
  blackCapturedChars: string[];
  onCameraPreset: (preset: CameraPreset) => void;
  onCycleMonsterOpacity: () => void;
  onAiMoveNow: () => void;
  onUndo: () => void;
  onNewGame: () => void;
  onOpenRoster: () => void;
  onOpenCommunity: () => void;
  onOpenSettings: () => void;
  onToggleCollapse: () => void;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onToggleVoice: () => void;
  onOpenPause: () => void;
}

export function BattleHud({
  gameMode,
  stageLabel,
  aiLevel,
  wasmStatus,
  turn,
  playerSide,
  turnCount,
  isAiThinking,
  isAnimating,
  inCheckSide,
  armyForce,
  latestBattle,
  cameraPreset,
  monsterOpacity,
  uiCollapsed,
  muted,
  bgmEnabled,
  voiceEnabled,
  canUndo,
  redCapturedChars,
  blackCapturedChars,
  onCameraPreset,
  onCycleMonsterOpacity,
  onAiMoveNow,
  onUndo,
  onNewGame,
  onOpenRoster,
  onOpenCommunity,
  onOpenSettings,
  onToggleCollapse,
  onToggleMute,
  onToggleBgm,
  onToggleVoice,
  onOpenPause,
}: BattleHudProps) {
  const latestImgUrl = latestBattle ? getPieceImageUrl(latestBattle.pieceType, latestBattle.side) : null;
  const isRedTurn = turn === 'red';

  return (
    <div className="hud-root" aria-label="对战信息界面">
      {!uiCollapsed && (
        <div className="pk-top-bar">
          {/* Red Duelist LP / Army Gauge */}
          <div className={`faction-gauge red ${isRedTurn ? 'is-active' : ''}`}>
            <div className="faction-header">
              <span className="faction-name">
                炽炎神域 {playerSide === 'red' ? '· 我方' : '· 对手'}
              </span>
              <span className="faction-force-num">LP {armyForce.red}</span>
            </div>
            <div className="force-track">
              <div
                className="force-fill red"
                style={{ width: `${armyForce.redPercent}%` }}
              />
            </div>
            {blackCapturedChars.length > 0 && (
              <div className="captured-inline" aria-label="红方击破怪兽">
                破坏: {blackCapturedChars.slice(-8).join(' ')}
              </div>
            )}
          </div>

          {/* Center Round / Turn / Check Crest */}
          <div className={`turn-crest ${inCheckSide ? 'check-alert' : ''}`}>
            <div className="turn-round-kicker" data-testid="turn-stage-kicker">
              TURN {turnCount} · {gameMode === 'campaign' ? stageLabel : `自由 Lv.${aiLevel}`}
              {gameMode === 'campaign' ? ` · Lv.${aiLevel}` : ''}
            </div>
            <div className="turn-main-status" data-testid="turn-status">
              {inCheckSide
                ? `${inCheckSide === 'red' ? '红方主龙' : '黑方主龙'}告急 · 将军!`
                : isAiThinking
                  ? aiLevel >= WASM_MIN_SKILL_LEVEL && wasmStatus === 'loading'
                    ? '唤醒高段强算引擎中...'
                    : '对手决斗思考中...'
                  : isRedTurn
                    ? '红方行动回合'
                    : '黑方行动回合'}
            </div>
          </div>

          {/* Black Duelist LP / Army Gauge + Audio & Pause Icons */}
          <div className="pk-top-right">
            <div className={`faction-gauge black ${!isRedTurn ? 'is-active' : ''}`}>
              <div className="faction-header">
                <span className="faction-force-num">LP {armyForce.black}</span>
                <span className="faction-name">
                  {playerSide === 'black' ? '我方 · ' : '对手 · '}冥雷暗影
                </span>
              </div>
              <div className="force-track right-align">
                <div
                  className="force-fill black"
                  style={{ width: `${armyForce.blackPercent}%` }}
                />
              </div>
              {redCapturedChars.length > 0 && (
                <div className="captured-inline right-align" aria-label="黑方击破怪兽">
                  破坏: {redCapturedChars.slice(-8).join(' ')}
                </div>
              )}
            </div>

            <div className="top-utility-icons">
              <button
                type="button"
                className={`icon-util-btn ${bgmEnabled && !muted ? 'on' : ''}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBgm();
                }}
                tabIndex={-1}
                aria-label={bgmEnabled ? '关闭热血 BGM' : '开启热血 BGM'}
                title={bgmEnabled ? '热血 BGM：开 [B]' : '热血 BGM：关 [B]'}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                  {(!bgmEnabled || muted) && <path d="M3 3l18 18" />}
                </svg>
              </button>

              <button
                type="button"
                className={`icon-util-btn ${!muted ? 'on' : ''}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                tabIndex={-1}
                aria-label={muted ? '开启全部音频' : '静音全部音频'}
                title={muted ? '静音中 [M]' : '音效与音乐：开 [M]'}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  {muted ? (
                    <path d="M22 9l-6 6M16 9l6 6" />
                  ) : (
                    <>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </>
                  )}
                </svg>
              </button>

              <button
                type="button"
                className={`icon-util-btn ${voiceEnabled ? 'on' : ''}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleVoice();
                }}
                tabIndex={-1}
                aria-label={voiceEnabled ? '关闭台词语音朗读' : '开启台词语音朗读'}
                title={voiceEnabled ? '战吼朗读：开' : '战吼朗读：关'}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  {voiceEnabled && <path d="M8 9h8M8 13h5" />}
                </svg>
              </button>

              <button
                type="button"
                className="icon-util-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenSettings();
                }}
                tabIndex={-1}
                aria-label="游戏设置"
                title="游戏设置"
                data-testid="hud-settings-btn"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>

              <button
                type="button"
                className="icon-util-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenPause();
                }}
                tabIndex={-1}
                aria-label="暂停菜单"
                title="暂停 [Esc / P]"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <rect x="6" y="5" width="4" height="14" rx="1" />
                  <rect x="14" y="5" width="4" height="14" rx="1" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Duel Monster Battle Cry Box */}
      {!uiCollapsed && latestBattle && latestImgUrl && (
        <div
          className={`battle-speech-box ${latestBattle.side} ${latestBattle.intensity}`}
          key={latestBattle.id}
          role="status"
          aria-live="polite"
          data-testid="battle-dialogue"
        >
          <div className={`speech-portrait-frame ${latestBattle.side}`}>
            <img
              src={latestImgUrl}
              alt={latestBattle.heroTitle}
              referrerPolicy="no-referrer"
              className="speech-portrait-img"
            />
            <span className={`speech-rank-seal ${latestBattle.side}`}>{latestBattle.pieceChar}</span>
          </div>

          <div className="speech-body">
            <div className="speech-meta-line">
              <span className="speech-hero-name">{latestBattle.heroTitle}</span>
              <span aria-hidden="true">·</span>
              <span className="speech-notation">{latestBattle.notation}</span>
              <span aria-hidden="true">·</span>
              <span className="speech-skill">{latestBattle.skillName}</span>
            </div>
            <p className="speech-quote">“{latestBattle.dialogue}”</p>
            {latestBattle.damageNumber > 0 && (
              <div className="speech-impact-line">
                {latestBattle.capturedChar
                  ? `破坏【${latestBattle.capturedChar}】${latestBattle.capturedTitle} · 战斗伤害 -${latestBattle.damageNumber}`
                  : `神威震慑主龙 · 生命值打击 -${latestBattle.damageNumber}`}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className={`bottom-dock-wrap ${uiCollapsed ? 'collapsed' : ''}`}>
        <button
          type="button"
          className="dock-collapse-tab"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleCollapse();
          }}
        >
          {uiCollapsed ? '▴ 展开操控栏 [H]' : '▾ 收起操控栏 [H]'}
        </button>

        {!uiCollapsed && (
          <div className="bottom-dock" role="toolbar" aria-label="战局与镜头操控">
            <div className="dock-group" role="group" aria-label="镜头视角">
              <button
                type="button"
                className={`dock-btn ${cameraPreset === 'player' ? 'active' : ''}`}
                onClick={() => onCameraPreset('player')}
              >
                决斗视角
              </button>
              <button
                type="button"
                className={`dock-btn ${cameraPreset === 'top' ? 'active' : ''}`}
                onClick={() => onCameraPreset('top')}
              >
                俯瞰全局
              </button>
              <button
                type="button"
                className={`dock-btn ${cameraPreset === 'side' ? 'active' : ''}`}
                onClick={() => onCameraPreset('side')}
              >
                侧翼观战
              </button>
              <button
                type="button"
                className={`dock-btn ${cameraPreset === 'arena' ? 'active' : ''}`}
                onClick={() => onCameraPreset('arena')}
              >
                战台全景
              </button>
              <button
                type="button"
                className={`dock-btn ${monsterOpacity < 0.98 ? 'active' : ''}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleMonsterOpacity();
                }}
                aria-label={`切换怪兽透明度，当前${formatMonsterOpacityLabel(monsterOpacity)}`}
                title="切换怪兽透明度 [T]"
                data-testid="monster-opacity-btn"
              >
                {formatMonsterOpacityLabel(monsterOpacity)}
              </button>
            </div>

            <div className="dock-divider" aria-hidden="true" />

            <div className="dock-group" role="group" aria-label="对局操作">
              <button
                type="button"
                className="dock-btn accent"
                disabled={isAiThinking || isAnimating}
                onClick={onAiMoveNow}
              >
                AI 出招
              </button>
              <button
                type="button"
                className="dock-btn"
                disabled={!canUndo || isAiThinking || isAnimating}
                onClick={onUndo}
              >
                悔棋
              </button>
              <button
                type="button"
                className="dock-btn"
                onClick={onOpenRoster}
              >
                怪兽图鉴
              </button>
              <button
                type="button"
                className="dock-btn"
                onClick={onOpenCommunity}
                data-testid="hud-community-btn"
              >
                榜单留言
              </button>
              <button
                type="button"
                className="dock-btn"
                onClick={onNewGame}
              >
                重开决斗
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
