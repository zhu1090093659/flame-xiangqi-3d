import type { ArmyForce, GameOutcome, GamePhase, Side } from '../game/types';

interface GameModalsProps {
  phase: GamePhase;
  outcome: GameOutcome;
  playerSide: Side;
  turnCount: number;
  capturedTotal: number;
  armyForce: ArmyForce;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export function GameModals({
  phase,
  outcome,
  playerSide,
  turnCount,
  capturedTotal,
  armyForce,
  onResume,
  onRestart,
  onReturnTitle,
}: GameModalsProps) {
  if (phase === 'paused') {
    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <div className="status-modal">
          <h2 id="pause-title" className="modal-title">
            战局暂停
          </h2>
          <p className="modal-subtitle">
            第 {turnCount} 回合 · 双方暂歇战鼓，静待号令
          </p>

          <div className="modal-stats-row">
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">红军战力</span>
              <span className="modal-stat-val red">{armyForce.red}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">黑军战力</span>
              <span className="modal-stat-val black">{armyForce.black}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">阵斩棋子</span>
              <span className="modal-stat-val">{capturedTotal}</span>
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-primary-start" onClick={onResume}>
              继续对决
            </button>
            <button type="button" className="btn-secondary-gold" onClick={onRestart}>
              重开战局
            </button>
            <button type="button" className="btn-ghost-dark" onClick={onReturnTitle}>
              返回主界面
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'gameover' && outcome.winner) {
    const playerWon = outcome.winner === playerSide;
    const winnerLabel = outcome.winner === 'red' ? '赤炎红军' : '玄铁黑军';
    const reasonText =
      outcome.reason === 'checkmate'
        ? '绝杀定鼎 · 敌帅无路可逃'
        : outcome.reason === 'stalemate'
          ? '困毙绝境 · 敌军无子可动'
          : '直取主帅 · 斩将夺旗';

    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
        <div className={`status-modal ${playerWon ? 'victory' : 'defeat'}`}>
          <div className="outcome-crest">{outcome.winner === 'red' ? '帥' : '將'}</div>
          <h2 id="gameover-title" className="modal-title">
            {playerWon ? '凯旋大胜!' : '惜败沙场'}
          </h2>
          <p className="modal-subtitle">
            {winnerLabel}获胜 · {reasonText}
          </p>

          <div className="modal-stats-row">
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">鏖战回合</span>
              <span className="modal-stat-val">{turnCount}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">阵斩武将</span>
              <span className="modal-stat-val">{capturedTotal}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">胜方战力</span>
              <span className={`modal-stat-val ${outcome.winner}`}>
                {outcome.winner === 'red' ? armyForce.red : armyForce.black}
              </span>
            </div>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-primary-start"
              data-start="true"
              onClick={onRestart}
            >
              再来一局
            </button>
            <button type="button" className="btn-secondary-gold" onClick={onReturnTitle}>
              返回主界面
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
