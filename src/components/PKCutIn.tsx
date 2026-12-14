import { getPieceImageUrl } from '../game/pieceArt';
import type { BattleLogEntry } from '../game/types';

interface PKCutInProps {
  event: BattleLogEntry | null;
}

export function PKCutIn({ event }: PKCutInProps) {
  if (!event) return null;
  const imageUrl = getPieceImageUrl(event.pieceType, event.side);

  const badgeText =
    event.intensity === 'checkmate'
      ? '终结奥义!! DUEL FINISH'
      : event.intensity === 'check'
        ? '将军宣告!! CHECK'
        : event.intensity === 'cannonBlast'
          ? '隔山爆裂破!! CANNON BURST'
          : '战斗破坏!! MONSTER CLASH';

  return (
    <div
      className={`pk-cutin-stage ${event.side} ${event.intensity}`}
      key={event.id}
      aria-hidden="true"
      data-testid="pk-cutin"
    >
      <div className="pk-cutin-slash" />
      <div className="pk-cutin-band">
        <div className={`pk-cutin-portrait-wrap ${event.side}`}>
          <img
            src={imageUrl}
            alt={event.heroTitle}
            referrerPolicy="no-referrer"
            className="pk-cutin-portrait"
          />
          <span className={`pk-cutin-char ${event.side}`}>{event.pieceChar}</span>
        </div>

        <div className="pk-cutin-info">
          <div className="pk-cutin-kicker">{badgeText}</div>
          <div className="pk-cutin-skill">{event.skillName}</div>
          <div className="pk-cutin-quote">“{event.dialogue}”</div>
        </div>

        {event.damageNumber > 0 && (
          <div className="pk-cutin-dmg">
            <span className="pk-dmg-label">{event.capturedChar ? `破坏【${event.capturedChar}】` : '神威震慑'}</span>
            <span className="pk-dmg-value">-{event.damageNumber}</span>
          </div>
        )}
      </div>
    </div>
  );
}
