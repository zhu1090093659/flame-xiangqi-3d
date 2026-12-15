import { CAMPAIGN_STAGES, computeCampaignRoadmap, createDefaultLadderState, applyDiagnosticResult } from '../game/campaign';
import { getSkillLevelProfile } from '../game/ai/skillLevels';
import type { DiagnosticPuzzle, DiagnosticSummary } from '../game/diagnosticPuzzles';
import type { CameraPreset } from '../game/types';
import { formatMonsterOpacityLabel } from '../scene/boardInteraction';

interface DiagnosticHudProps {
  puzzle: DiagnosticPuzzle | null;
  questionIndex: number; // 0-based
  totalQuestions: number;
  stepIndex: number;
  showHint: boolean;
  feedback: { kind: 'ok' | 'err' | 'info'; text: string } | null;
  summary: DiagnosticSummary | null;
  cameraPreset: CameraPreset;
  monsterOpacity: number;
  isBusy: boolean;
  onToggleHint: () => void;
  onSkipQuestion: () => void;
  onExitToTitle: () => void;
  onSkipAllAndPlay: () => void;
  onStartCampaignFromSummary: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onCycleMonsterOpacity: () => void;
}

export function DiagnosticHud({
  puzzle,
  questionIndex,
  totalQuestions,
  stepIndex,
  showHint,
  feedback,
  summary,
  cameraPreset,
  monsterOpacity,
  isBusy,
  onToggleHint,
  onSkipQuestion,
  onExitToTitle,
  onSkipAllAndPlay,
  onStartCampaignFromSummary,
  onCameraPreset,
  onCycleMonsterOpacity,
}: DiagnosticHudProps) {
  if (summary) {
    const profile = getSkillLevelProfile(summary.initialRating);
    const previewState = applyDiagnosticResult(createDefaultLadderState(), summary.initialRating);
    const roadmap = computeCampaignRoadmap(previewState);

    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="diag-summary-title">
        <div className="status-modal diag-summary-modal" data-testid="diagnostic-summary">
          <div className="outcome-crest">{summary.initialRating}</div>
          <h2 id="diag-summary-title" className="modal-title">
            定级完成 · Lv.{summary.initialRating} {profile.tierLabel}
          </h2>
          <p className="modal-subtitle">{summary.summaryText}</p>

          <div className="modal-stats-row">
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">答对题数</span>
              <span className="modal-stat-val gold">
                {summary.solvedCount} / {summary.totalCount}
              </span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">隐性基准</span>
              <span className="modal-stat-val">Lv.{summary.initialRating}</span>
            </div>
            <div className="modal-stat-cell">
              <span className="modal-stat-kicker">均题耗时</span>
              <span className="modal-stat-val">
                {(summary.averageMs / 1000).toFixed(1)}秒
              </span>
            </div>
          </div>

          <div className="diag-roadmap-box" aria-label="专属闯关路线预览">
            <div className="diag-roadmap-list">
              {roadmap.map((item) => (
                <div key={item.stage} className={`diag-roadmap-chip ${item.stage === 1 ? 'is-next' : ''}`}>
                  <span className="diag-chip-stage">{CAMPAIGN_STAGES[item.stage - 1].title}</span>
                  <span className="diag-chip-lvl">Lv.{item.targetAiLevel}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-primary-start"
              data-testid="diag-start-campaign-btn"
              onClick={onStartCampaignFromSummary}
            >
              进入第 1 关 · {roadmap[0]?.name}
            </button>
            <button type="button" className="btn-ghost-dark" onClick={onExitToTitle}>
              返回主界面
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!puzzle) return null;

  const totalSteps = puzzle.steps.length;
  const completedCount = Math.min(totalQuestions, questionIndex);

  return (
    <div className="hud-root" aria-label="棋力定级快测界面">
      <div className="diag-top-bar" data-testid="diagnostic-hud">
        <div className="diag-card">
          <div className="diag-card-head">
            <span className="diag-step-pill">
              定级快测 {Math.min(questionIndex + 1, totalQuestions)} / {totalQuestions}
            </span>
            <span className="diag-tier-tag">
              {totalSteps === 1 ? '一步杀' : totalSteps === 2 ? '两步连杀' : '三步精算'}
              {totalSteps > 1 ? ` · 第 ${stepIndex + 1} 步` : ''}
            </span>
            <progress
              className="diag-progress"
              max={totalQuestions}
              value={completedCount}
              aria-label={`定级进度 ${completedCount} / ${totalQuestions}`}
            />
          </div>

          <div className="diag-card-main">
            <h2 className="diag-puzzle-title">{puzzle.title}</h2>
            <p className="diag-puzzle-prompt">{puzzle.prompt}</p>
            {showHint && <p className="diag-puzzle-hint">思路提示：{puzzle.hint}</p>}
          </div>
        </div>

        <div className="diag-top-actions">
          <button
            type="button"
            className={`dock-btn ${showHint ? 'active' : ''}`}
            disabled={isBusy}
            onClick={onToggleHint}
            data-testid="diag-hint-btn"
          >
            提示
          </button>
          <button
            type="button"
            className="dock-btn"
            disabled={isBusy}
            onClick={onSkipQuestion}
            data-testid="diag-skip-q-btn"
          >
            跳过此题
          </button>
          <button
            type="button"
            className="dock-btn accent"
            onClick={onSkipAllAndPlay}
            data-testid="diag-skip-all-btn"
          >
            跳过测验直接开打
          </button>
          <button
            type="button"
            className="dock-btn"
            onClick={onExitToTitle}
            data-testid="diag-exit-btn"
          >
            返回
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`diag-feedback-toast ${feedback.kind}`}
          role="status"
          aria-live="polite"
          data-testid="diag-feedback"
        >
          {feedback.text}
        </div>
      )}

      <div className="bottom-dock-wrap">
        <div className="bottom-dock" role="toolbar" aria-label="定级视角控制">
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
              className={`dock-btn ${monsterOpacity < 0.98 ? 'active' : ''}`}
              onClick={onCycleMonsterOpacity}
            >
              {formatMonsterOpacityLabel(monsterOpacity)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
