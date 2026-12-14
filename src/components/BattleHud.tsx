import { PIECE_ARCHETYPES } from '../game/pieceArt';
import type { ArmyForce, BattleLogEntry, CameraPreset, Side } from '../game/types';

interface BattleHudProps {
  turn: Side;
  playerSide: Side;
  turnCount: number;
  isAiThinking: boolean;
  isAnimating: boolean;
  inCheckSide: Side | null;
  armyForce: ArmyForce;
  latestBattle: BattleLogEntry | null;
  cameraPreset: CameraPreset;
  uiCollapsed: boolean;
  muted: boolean;
  voiceEnabled: boolean;
  canUndo: boolean;
  redCapturedChars: string[];
  blackCapturedChars: string[];
  onCameraPreset: (preset: CameraPreset) => void;
  onAiMoveNow: () => void;
  onUndo: () => void;
  onNewGame: () => void;
  onOpenRoster: () => void;
  onToggleCollapse: () => void;
  onToggleMute: () => void;
  onToggleVoice: () => void;
  onOpenPause: () => void;
}

export function BattleHud({
  turn,
  playerSide,
  turnCount,
  isAiThinking,
  isAnimating,
  inCheckSide,
  armyForce,
  latestBattle,
  cameraPreset,
  uiCollapsed,
  muted,
  voiceEnabled,
  canUndo,
  redCapturedChars,
  blackCapturedChars,
  onCameraPreset,
  onAiMoveNow,
  onUndo,
  onNewGame,
  onOpenRoster,
  onToggleCollapse,
  onToggleMute,
  onToggleVoice,
  onOpenPause,
}: BattleHudProps) {
  const latestArt = latestBattle ? PIECE_ARCHETYPES[latestBattle.pieceType] : null;
  const isRedTurn = turn === 'red';

  return (
    <div className="hud-root" aria-label="对战信息界面">
      {/* Top Fighting-Game Style PK Army Morale / Force Bar */}
      {!uiCollapsed && (
        <div className="pk-top-bar">
          {/* Red Army Gauge */}
          <div className={`faction-gauge red ${isRedTurn ? 'is-active' : ''}`}>
            <div className="faction-header">
              <span className="faction-name">
                赤炎红军 {playerSide === 'red' ? '· 我方' : '· 敌军'}
              </span>
              <span className="faction-force-num">{armyForce.red}</span>
            </div>
            <div className="force-track">
              <div
                className="force-fill red"
                style={{ width: `${armyForce.redPercent}%` }}
              />
            </div>
            {blackCapturedChars.length > 0 && (
              <div className="captured-inline" aria-label="红方斩获敌将">
                斩获: {blackCapturedChars.slice(-8).join(' ')}
              </div>
            )}
          </div>

          {/* Center Round / Turn / Check Crest */}
          <div className={`turn-crest ${inCheckSide ? 'check-alert' : ''}`}>
            <div className="turn-round-kicker">第 {turnCount} 回合</div>
            <div className="turn-main-status" data-testid="turn-status">
              {inCheckSide
                ? `${inCheckSide === 'red' ? '红帅' : '黑将'}告急 · 将军!`
                : isAiThinking
                  ? '敌军运筹中...'
                  : isRedTurn
                    ? '红方出招'
                    : '黑方出招'}
            </div>
          </div>

          {/* Black Army Gauge + Compact Icon Utility Buttons */}
          <div className="pk-top-right">
            <div className={`faction-gauge black ${!isRedTurn ? 'is-active' : ''}`}>
              <div className="faction-header">
                <span className="faction-force-num">{armyForce.black}</span>
                <span className="faction-name">
                  {playerSide === 'black' ? '我方 · ' : '敌军 · '}玄铁黑军
                </span>
              </div>
              <div className="force-track right-align">
                <div
                  className="force-fill black"
                  style={{ width: `${armyForce.blackPercent}%` }}
                />
              </div>
              {redCapturedChars.length > 0 && (
                <div className="captured-inline right-align" aria-label="黑方斩获敌将">
                  斩获: {redCapturedChars.slice(-8).join(' ')}
                </div>
              )}
            </div>

            <div className="top-utility-icons">
              <button
                type="button"
                className={`icon-util-btn ${!muted ? 'on' : ''}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                tabIndex={-1}
                aria-label={muted ? '开启音效' : '静音音效'}
                title={muted ? '开启音效 [M]' : '静音音效 [M]'}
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
                title={voiceEnabled ? '台词朗读：开' : '台词朗读：关'}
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

      {/* Live Hot-Blooded Battle Cry Dialogue Box (fires on EVERY move) */}
      {!uiCollapsed && latestBattle && latestArt && (
        <div
          className={`battle-speech-box ${latestBattle.side} ${latestBattle.intensity}`}
          key={latestBattle.id}
          role="status"
          aria-live="polite"
          data-testid="battle-dialogue"
        >
          <div className={`speech-portrait-frame ${latestBattle.side}`}>
            <img
              src={latestArt.imageUrl}
              alt={latestBattle.heroTitle}
              referrerPolicy="no-referrer"
              className={`speech-portrait-img ${latestBattle.side === 'black' ? 'black-grade' : ''}`}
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
                  ? `击破【${latestBattle.capturedChar}】${latestBattle.capturedTitle} · 伤害 -${latestBattle.damageNumber}`
                  : `震慑敌帅 · 士气打击 -${latestBattle.damageNumber}`}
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
                实战视角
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
                武将图鉴
              </button>
              <button
                type="button"
                className="dock-btn"
                onClick={onNewGame}
              >
                重开战局
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
