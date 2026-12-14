import type { Difficulty, Side } from '../game/types';

interface TitleScreenProps {
  playerSide: Side;
  difficulty: Difficulty;
  onSelectSide: (side: Side) => void;
  onSelectDifficulty: (difficulty: Difficulty) => void;
  onStart: () => void;
  onOpenRoster: () => void;
}

export function TitleScreen({
  playerSide,
  difficulty,
  onSelectSide,
  onSelectDifficulty,
  onStart,
  onOpenRoster,
}: TitleScreenProps) {
  return (
    <div className="title-overlay" role="region" aria-label="游戏主界面">
      <div className="title-scrim" aria-hidden="true" />

      <div className="title-content">
        <div className="title-emblem-row">
          <svg
            className="title-seal-svg"
            viewBox="0 0 64 64"
            width="58"
            height="58"
            aria-hidden="true"
          >
            <rect
              x="4"
              y="4"
              width="56"
              height="56"
              rx="8"
              fill="#7f1d1d"
              stroke="#eab308"
              strokeWidth="2.5"
            />
            <rect
              x="10"
              y="10"
              width="44"
              height="44"
              rx="4"
              fill="none"
              stroke="#fde68a"
              strokeWidth="1.2"
              opacity="0.7"
            />
            <text
              x="32"
              y="42"
              textAnchor="middle"
              fill="#fef3c7"
              fontSize="30"
              fontWeight="900"
              fontFamily="'Noto Serif SC', 'Songti SC', serif"
            >
              帥
            </text>
          </svg>
          <div>
            <h1 className="title-heading">烈焰象棋</h1>
            <p className="title-subheading">楚汉争锋 · 3D 热血武将回合 PK</p>
          </div>
        </div>

        <p className="title-desc">
          三十二位绝世武将降临九霄战台。每一次落子皆有专属热血战吼，吃子触发回合制奥义对决，隔山打牛、卧槽绝杀一气呵成。
        </p>

        <div className="title-options">
          <div className="option-row">
            <span className="option-label">选择阵营</span>
            <div className="segmented-bar" role="group" aria-label="选择阵营">
              <button
                type="button"
                className={`seg-btn ${playerSide === 'red' ? 'active red' : ''}`}
                onClick={() => onSelectSide('red')}
              >
                执红先手 · 赤炎军
              </button>
              <button
                type="button"
                className={`seg-btn ${playerSide === 'black' ? 'active black' : ''}`}
                onClick={() => onSelectSide('black')}
              >
                执黑后手 · 玄铁军
              </button>
            </div>
          </div>

          <div className="option-row">
            <span className="option-label">敌将战力</span>
            <div className="segmented-bar" role="group" aria-label="选择难度">
              <button
                type="button"
                className={`seg-btn ${difficulty === 'easy' ? 'active' : ''}`}
                onClick={() => onSelectDifficulty('easy')}
              >
                初出茅庐
              </button>
              <button
                type="button"
                className={`seg-btn ${difficulty === 'normal' ? 'active' : ''}`}
                onClick={() => onSelectDifficulty('normal')}
              >
                沙场宿将
              </button>
              <button
                type="button"
                className={`seg-btn ${difficulty === 'hard' ? 'active' : ''}`}
                onClick={() => onSelectDifficulty('hard')}
              >
                霸王无双
              </button>
            </div>
          </div>
        </div>

        <div className="title-actions">
          <button
            type="button"
            className="btn-primary-start"
            data-start="true"
            onClick={onStart}
          >
            开始对决
          </button>
          <button
            type="button"
            className="btn-secondary-gold"
            onClick={onOpenRoster}
          >
            武将图鉴
          </button>
        </div>
      </div>

      <div className="title-controls-hint">
        点击棋子行棋 · 左键拖拽旋转视角 · 滚轮缩放 · WASD 平移镜头 · Enter 或 Space 快速开战
      </div>
    </div>
  );
}
