import type { PlayerProfile } from '../game/communityTypes';
import type { Difficulty, Side } from '../game/types';

interface TitleScreenProps {
  playerSide: Side;
  difficulty: Difficulty;
  player: PlayerProfile | null;
  myRank: number | null;
  onSelectSide: (side: Side) => void;
  onSelectDifficulty: (difficulty: Difficulty) => void;
  onStart: () => void;
  onOpenRoster: () => void;
  onOpenCommunity: () => void;
}

export function TitleScreen({
  playerSide,
  difficulty,
  player,
  myRank,
  onSelectSide,
  onSelectDifficulty,
  onStart,
  onOpenRoster,
  onOpenCommunity,
}: TitleScreenProps) {
  return (
    <div className="title-overlay" role="region" aria-label="游戏主界面">
      <div className="title-scrim" aria-hidden="true" />

      <div className="title-top-row">
        <button
          type="button"
          className="guest-pill"
          onClick={onOpenCommunity}
          data-testid="guest-profile-pill"
        >
          <span className="guest-pill-name">{player?.nickname ?? '正在分配游客档案...'}</span>
          {player && (
            <span className="guest-pill-stats">
              {myRank ? `#${myRank}` : '待登榜'} · {player.totalScore.toLocaleString()}分
            </span>
          )}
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
            <p className="title-subheading">立体影像怪兽召唤 · 热血回合决斗</p>
          </div>
        </div>

        <p className="title-desc">
          十四大专属决斗怪兽全息降临楚河汉界。炽炎神域与冥雷暗影正面交锋，每一次落子触发怪兽奥义演出与燃魂摇滚交响对战。
        </p>

        <div className="title-options">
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

          <div className="option-row">
            <span className="option-label">对手决斗等级</span>
            <div className="segmented-bar" role="group" aria-label="选择难度">
              <button
                type="button"
                className={`seg-btn ${difficulty === 'easy' ? 'active' : ''}`}
                onClick={() => onSelectDifficulty('easy')}
              >
                见习决斗者
              </button>
              <button
                type="button"
                className={`seg-btn ${difficulty === 'normal' ? 'active' : ''}`}
                onClick={() => onSelectDifficulty('normal')}
              >
                大师决斗者
              </button>
              <button
                type="button"
                className={`seg-btn ${difficulty === 'hard' ? 'active' : ''}`}
                onClick={() => onSelectDifficulty('hard')}
              >
                决斗王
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
            开始决斗
          </button>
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
        点击棋子行棋 · 左键拖拽旋转视角 · 滚轮缩放 · WASD 平移 · B 切换 BGM · M 静音 · Enter 开战
      </div>
    </div>
  );
}
