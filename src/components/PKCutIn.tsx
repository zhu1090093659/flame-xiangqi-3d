import { PIECE_ARCHETYPES } from '../game/pieceArt';
import type { BattleLogEntry } from '../game/types';

interface PKCutInProps {
  event: BattleLogEntry | null;
}

export function PKCutIn({ event }: PKCutInProps) {
  if (!event) return null;
  const art = PIECE_ARCHETYPES[event.pieceType];

  const badgeText =
    event.intensity === 'checkmate'
      ? '绝杀奥义!!'
      : event.intensity === 'check'
        ? '将军!! CHECK'
        : event.intensity === 'cannonBlast'
          ? '隔山打牛 · 烈焰轰杀'
          : '破敌斩杀!!';

  return (
    <div
      className={`pk-cutin-stage ${event.side} ${event.intensity}`}
      key={event.id}
      aria-hidden="true"
      data-testid="pk-cutin"
    >
      <div className="pk-cutin-slash" />
      <div className="pk-cutin-band">
        <div className="pk-cutin-portrait-wrap">
          <img
            src={art.imageUrl}
            alt={event.heroTitle}
            referrerPolicy="no-referrer"
            className={`pk-cutin-portrait ${event.side === 'black' ? 'black-grade' : ''}`}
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
            <span className="pk-dmg-label">{event.capturedChar ? `斩【${event.capturedChar}】` : '震慑'}</span>
            <span className="pk-dmg-value">-{event.damageNumber}</span>
          </div>
        )}
      </div>
    </div>
  );
}
