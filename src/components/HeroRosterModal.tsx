import { useState } from 'react';
import { PIECE_ARCHETYPES, PIECE_ORDER } from '../game/pieceArt';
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
          <div>
            <h2 id="roster-title" className="modal-title">
              楚汉武将图鉴
            </h2>
            <p className="modal-subtitle">
              七大兵种专属英雄立绘 · 攻防属性与行棋法则一览
            </p>
          </div>

          <div className="roster-header-actions">
            <div className="segmented-bar" role="group" aria-label="阵营立绘切换">
              <button
                type="button"
                className={`seg-btn ${previewSide === 'red' ? 'active red' : ''}`}
                onClick={() => setPreviewSide('red')}
              >
                赤炎红军
              </button>
              <button
                type="button"
                className={`seg-btn ${previewSide === 'black' ? 'active black' : ''}`}
                onClick={() => setPreviewSide('black')}
              >
                玄铁黑军
              </button>
            </div>

            <button
              type="button"
              className="dock-btn"
              onClick={onClose}
              aria-label="关闭武将图鉴"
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
            const heroName = isRed ? meta.redHeroName : meta.blackHeroName;
            const skill = isRed ? meta.signatureSkillRed : meta.signatureSkillBlack;
            const motto = isRed ? meta.mottoRed : meta.mottoBlack;

            return (
              <article key={type} className={`roster-card ${previewSide}`}>
                <div className="roster-portrait-box">
                  <img
                    src={meta.imageUrl}
                    alt={heroName}
                    referrerPolicy="no-referrer"
                    className={`roster-portrait-img ${!isRed ? 'black-grade' : ''}`}
                  />
                  <span className={`roster-seal ${previewSide}`}>{char}</span>
                </div>

                <div className="roster-card-body">
                  <div className="roster-card-head">
                    <h3 className="roster-hero-name">{heroName}</h3>
                    <span className="roster-skill-text">{skill}</span>
                  </div>
                  <div className="roster-role">{meta.roleLabel}</div>
                  <p className="roster-rule">{meta.ruleSummary}</p>

                  <div className="roster-stats">
                    <div className="stat-bar-row">
                      <span>攻势</span>
                      <div className="stat-track">
                        <div className="stat-fill atk" style={{ width: `${meta.attackStat}%` }} />
                      </div>
                      <span className="stat-num">{meta.attackStat}</span>
                    </div>
                    <div className="stat-bar-row">
                      <span>铁壁</span>
                      <div className="stat-track">
                        <div className="stat-fill def" style={{ width: `${meta.defenseStat}%` }} />
                      </div>
                      <span className="stat-num">{meta.defenseStat}</span>
                    </div>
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
