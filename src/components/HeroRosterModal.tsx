import { useState } from 'react';
import { getPieceImageUrl, PIECE_ARCHETYPES, PIECE_ORDER } from '../game/pieceArt';
import type { Side } from '../game/types';

interface HeroRosterModalProps {
  open: boolean;
  onClose: () => void;
}

export function HeroRosterModal({ open, onClose }: HeroRosterModalProps) {
  const [previewSide, setPreviewSide] = useState<Side>('red');

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="roster-title"
      onClick={onClose}
    >
      <div className="roster-modal" onClick={(e) => e.stopPropagation()}>
        <div className="roster-header">
          <h2 id="roster-title" className="modal-title">
            决斗怪兽图鉴
          </h2>

          <div className="roster-header-actions">
            <div className="segmented-bar" role="group" aria-label="阵营怪兽切换">
              <button
                type="button"
                className={`seg-btn ${previewSide === 'red' ? 'active red' : ''}`}
                onClick={() => setPreviewSide('red')}
              >
                炽炎神域 · 红方
              </button>
              <button
                type="button"
                className={`seg-btn ${previewSide === 'black' ? 'active black' : ''}`}
                onClick={() => setPreviewSide('black')}
              >
                冥雷暗影 · 黑方
              </button>
            </div>

            <button
              type="button"
              className="dock-btn"
              onClick={onClose}
              aria-label="关闭怪兽图鉴"
            >
              关闭
            </button>
          </div>
        </div>

        <div className="roster-grid">
          {PIECE_ORDER.map((type) => {
            const meta = PIECE_ARCHETYPES[type];
            const isRed = previewSide === 'red';
            const char = isRed ? meta.redChar : meta.blackChar;
            const monsterName = isRed ? meta.redHeroName : meta.blackHeroName;
            const skill = isRed ? meta.signatureSkillRed : meta.signatureSkillBlack;
            const motto = isRed ? meta.mottoRed : meta.mottoBlack;
            const tribe = isRed ? meta.tribeRed : meta.tribeBlack;
            const attr = isRed ? meta.attributeRed : meta.attributeBlack;
            const imgUrl = getPieceImageUrl(type, previewSide);

            return (
              <article key={type} className={`roster-card ${previewSide}`}>
                <div className={`roster-portrait-box ${previewSide}`}>
                  <img
                    src={imgUrl}
                    alt={monsterName}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="roster-portrait-img"
                  />
                  <span className={`roster-seal ${previewSide}`}>{char}</span>
                  <span className={`roster-attr ${previewSide}`}>{attr}</span>
                </div>

                <div className="roster-card-body">
                  <div className="roster-card-head">
                    <h3 className="roster-hero-name">{monsterName}</h3>
                    <span className="roster-stars" aria-label={`等级 ${meta.level} 星`}>
                      {'★'.repeat(Math.min(meta.level, 12))}
                    </span>
                  </div>
                  <div className="roster-role">
                    【{tribe}】 · {skill}
                  </div>
                  <p className="roster-rule">{meta.ruleSummary}</p>

                  <div className="roster-duel-stats">
                    <span className="duel-stat-atk">ATK / {meta.atkPoints}</span>
                    <span className="duel-stat-def">DEF / {meta.defPoints}</span>
                  </div>

                  <p className="roster-motto">“{motto}”</p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
