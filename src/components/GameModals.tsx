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

    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
        <div className={`status-modal ${playerWon ? 'victory' : 'defeat'}`}>
          <div className="outcome-crest">{outcome.winner === 'red' ? '帥' : '將'}</div>
          <h2 id="gameover-title" className="modal-title">
            {playerWon ? '决斗胜利!' : '决斗惜败'}
          </h2>
          <p className="modal-subtitle">
            {winnerLabel}制霸 · {reasonText}
          </p>

          <div className="modal-stats-row">
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">鏖战回合</span>
              <span className="modal-stat-val">{turnCount}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">破坏怪兽</span>
              <span className="modal-stat-val">{capturedTotal}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">胜方 LP</span>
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
