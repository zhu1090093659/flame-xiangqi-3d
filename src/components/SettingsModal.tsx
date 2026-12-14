import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { APP_VERSION } from '../game/changelog';
import { renameGuest } from '../game/communityApi';
import type { PlayerProfile } from '../game/communityTypes';
import { formatPlayDuration } from '../game/scoreRules';
import { type AudioSettings, soundEngine } from '../game/soundEngine';
import {
  formatMonsterOpacityLabel,
  MAX_MONSTER_OPACITY,
  MIN_MONSTER_OPACITY,
  MONSTER_OPACITY_PRESETS,
} from '../scene/boardInteraction';
import type { CommunityTab } from './CommunityModal';

interface SettingsModalProps {
  open: boolean;
  player: PlayerProfile | null;
  myRank: number | null;
  audioSettings: AudioSettings;
  monsterOpacity: number;
  onPlayerUpdated: (player: PlayerProfile, rank: number | null) => void;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onToggleVoice: () => void;
  onMasterVolumeChange: (value: number) => void;
  onBgmVolumeChange: (value: number) => void;
  onSfxVolumeChange: (value: number) => void;
  onMonsterOpacityChange: (value: number) => void;
  onResetDefaults: () => void;
  onOpenCommunity: (tab: CommunityTab) => void;
  onClose: () => void;
}

const PRESET_SHORT_LABELS: Record<number, string> = {
  0.68: '透视 68%',
  0.42: '轻透 42%',
  0.22: '微影 22%',
  1: '实体 100%',
};

export function SettingsModal({
  open,
  player,
  myRank,
  audioSettings,
  monsterOpacity,
  onPlayerUpdated,
  onToggleMute,
  onToggleBgm,
  onToggleVoice,
  onMasterVolumeChange,
  onBgmVolumeChange,
  onSfxVolumeChange,
  onMonsterOpacityChange,
  onResetDefaults,
  onOpenCommunity,
  onClose,
}: SettingsModalProps) {
  const idPrefix = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [nameDraft, setNameDraft] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMessage, setNameMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setNameDraft(player?.nickname ?? '');
      setNameMessage(null);
    }
  }, [open, player?.nickname]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Light dismiss fallback when browser lacks <dialog closedby>
    let cleanupPointer: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupPointer = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupPointer?.();
    };
  }, [onClose]);

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (trimmed.length < 2 || trimmed.length > 18) {
      setNameMessage({ kind: 'err', text: '昵称需为 2 至 18 个字符' });
      nameInputRef.current?.focus();
      return;
    }
    if (player && trimmed === player.nickname) {
      setNameMessage({ kind: 'ok', text: '已是当前昵称' });
      return;
    }

    setNameBusy(true);
    setNameMessage(null);
    try {
      const res = await renameGuest(trimmed);
      onPlayerUpdated(res.player, res.myRank);
      setNameMessage({ kind: 'ok', text: '资料已更新' });
    } catch (error) {
      setNameMessage({
        kind: 'err',
        text: error instanceof Error ? error.message : '保存失败',
      });
    } finally {
      setNameBusy(false);
    }
  };

  const titleId = `${idPrefix}-settings-title`;
  const nicknameId = `${idPrefix}-nickname`;
  const masterId = `${idPrefix}-master-vol`;
  const bgmId = `${idPrefix}-bgm-vol`;
  const sfxId = `${idPrefix}-sfx-vol`;
  const opacityId = `${idPrefix}-monster-opacity`;

  const masterPct = Math.round(audioSettings.masterVolume * 100);
  const bgmPct = Math.round(audioSettings.bgmVolume * 100);
  const sfxPct = Math.round(audioSettings.sfxVolume * 100);

  const minOpacityPct = Math.round(MIN_MONSTER_OPACITY * 100);
  const maxOpacityPct = Math.round(MAX_MONSTER_OPACITY * 100);
  const opacityPct = Math.round(monsterOpacity * 100);
  const opacityProgress = ((opacityPct - minOpacityPct) / (maxOpacityPct - minOpacityPct)) * 100;

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby={titleId}
      data-testid="settings-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="settings-shell">
        <header className="settings-header">
          <h1 id={titleId} className="modal-title">
            游戏设置
          </h1>
          <button
            type="button"
            className="dock-btn"
            onClick={onClose}
            aria-label="关闭设置弹窗"
          >
            关闭
          </button>
        </header>

        <div className="settings-body">
          {/* Profile Section */}
          <section className="settings-section" aria-label="决斗者资料">
            <div className="settings-section-head">
              <h2 className="settings-section-title">决斗者资料</h2>
              <button
                type="button"
                className="text-action-btn"
                onClick={() => {
                  onClose();
                  onOpenCommunity('leaderboard');
                }}
              >
                决斗榜 · 留言墙
              </button>
            </div>

            {player && (
              <div className="settings-profile-stats">
                <span>
                  排名 <strong>{myRank ? `#${myRank}` : '未上榜'}</strong>
                </span>
                <span>
                  总积分 <strong>{player.totalScore.toLocaleString()}</strong>
                </span>
                <span>
                  战绩 <strong>{player.wins}胜 {player.losses}负</strong>
                </span>
                <span>
                  时长 <strong>{formatPlayDuration(player.playSeconds)}</strong>
                </span>
              </div>
            )}

            <form className="settings-rename-form" onSubmit={handleRenameSubmit}>
              <label htmlFor={nicknameId} className="inline-label">
                展示昵称
              </label>
              <div className="settings-rename-row">
                <input
                  ref={nameInputRef}
                  id={nicknameId}
                  name="nickname"
                  type="text"
                  className="community-input settings-name-input"
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    setNameMessage(null);
                  }}
                  minLength={2}
                  maxLength={18}
                  required
                  disabled={!player || nameBusy}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  placeholder={player ? '输入 2-18 个字符' : '正在分配游客身份...'}
                  data-testid="settings-nickname-input"
                />
                <button
                  type="submit"
                  className="btn-submit-gold"
                  disabled={!player || nameBusy}
                  data-testid="settings-nickname-save"
                >
                  {nameBusy ? '保存中' : '保存昵称'}
                </button>
              </div>
              {nameMessage && (
                <div
                  className={nameMessage.kind === 'ok' ? 'form-ok-inline' : 'form-error-inline'}
                  role="status"
                  aria-live="polite"
                >
                  {nameMessage.text}
                </div>
              )}
            </form>
          </section>

          {/* Audio Section */}
          <section className="settings-section" aria-label="音频与音量">
            <div className="settings-section-head">
              <h2 className="settings-section-title">音频与音量</h2>
              <div className="settings-toggle-row">
                <button
                  type="button"
                  className={`dock-btn ${!audioSettings.muted ? 'active' : ''}`}
                  aria-pressed={!audioSettings.muted}
                  onClick={onToggleMute}
                  data-testid="settings-toggle-mute"
                >
                  {audioSettings.muted ? '已静音' : '音频开启'}
                </button>
                <button
                  type="button"
                  className={`dock-btn ${audioSettings.bgmEnabled && !audioSettings.muted ? 'active' : ''}`}
                  aria-pressed={audioSettings.bgmEnabled}
                  onClick={onToggleBgm}
                  data-testid="settings-toggle-bgm"
                >
                  {audioSettings.bgmEnabled ? 'BGM 开' : 'BGM 关'}
                </button>
                <button
                  type="button"
                  className={`dock-btn ${audioSettings.voiceEnabled ? 'active' : ''}`}
                  aria-pressed={audioSettings.voiceEnabled}
                  onClick={onToggleVoice}
                  data-testid="settings-toggle-voice"
                >
                  {audioSettings.voiceEnabled ? '战吼朗读 开' : '战吼朗读 关'}
                </button>
              </div>
            </div>

            <div className="settings-sliders">
              <div className={`settings-slider-row ${audioSettings.muted ? 'is-dimmed' : ''}`}>
                <div className="modal-opacity-head">
                  <label htmlFor={masterId} className="modal-opacity-label">
                    主音量
                  </label>
                  <span className="modal-opacity-val">
                    {audioSettings.muted ? '静音' : `${masterPct}%`}
                  </span>
                </div>
                <input
                  id={masterId}
                  type="range"
                  className="opacity-range-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={masterPct}
                  aria-valuetext={`${masterPct}%`}
                  style={{ '--slider-progress': `${masterPct}%` } as CSSProperties}
                  onChange={(e) => onMasterVolumeChange(Number(e.target.value) / 100)}
                  data-testid="settings-master-volume"
                />
              </div>

              <div
                className={`settings-slider-row ${audioSettings.muted || !audioSettings.bgmEnabled ? 'is-dimmed' : ''}`}
              >
                <div className="modal-opacity-head">
                  <label htmlFor={bgmId} className="modal-opacity-label">
                    背景音乐 (BGM)
                  </label>
                  <span className="modal-opacity-val">
                    {!audioSettings.bgmEnabled ? '关闭' : `${bgmPct}%`}
                  </span>
                </div>
                <input
                  id={bgmId}
                  type="range"
                  className="opacity-range-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={bgmPct}
                  aria-valuetext={`${bgmPct}%`}
                  style={{ '--slider-progress': `${bgmPct}%` } as CSSProperties}
                  onChange={(e) => onBgmVolumeChange(Number(e.target.value) / 100)}
                  data-testid="settings-bgm-volume"
                />
              </div>

              <div className={`settings-slider-row ${audioSettings.muted ? 'is-dimmed' : ''}`}>
                <div className="modal-opacity-head">
                  <label htmlFor={sfxId} className="modal-opacity-label">
                    战斗与落子音效
                  </label>
                  <span className="modal-opacity-val">{sfxPct}%</span>
                </div>
                <input
                  id={sfxId}
                  type="range"
                  className="opacity-range-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={sfxPct}
                  aria-valuetext={`${sfxPct}%`}
                  style={{ '--slider-progress': `${sfxPct}%` } as CSSProperties}
                  onChange={(e) => onSfxVolumeChange(Number(e.target.value) / 100)}
                  onPointerUp={() => {
                    if (!audioSettings.muted && audioSettings.sfxVolume > 0) {
                      soundEngine.playSelect();
                    }
                  }}
                  data-testid="settings-sfx-volume"
                />
              </div>
            </div>
          </section>

          {/* Visuals Section */}
          <section className="settings-section" aria-label="画面与怪兽透视">
            <div className="settings-section-head">
              <h2 className="settings-section-title">怪兽全息透明度</h2>
              <span className="modal-opacity-val">{formatMonsterOpacityLabel(monsterOpacity)}</span>
            </div>

            <input
              id={opacityId}
              type="range"
              className="opacity-range-slider"
              min={minOpacityPct}
              max={maxOpacityPct}
              step={2}
              value={opacityPct}
              aria-label="怪兽全息透明度"
              aria-valuetext={`${opacityPct}%`}
              style={{ '--slider-progress': `${opacityProgress}%` } as CSSProperties}
              onChange={(e) => onMonsterOpacityChange(Number(e.target.value) / 100)}
              data-testid="settings-monster-opacity"
            />

            <div className="settings-preset-row">
              {MONSTER_OPACITY_PRESETS.map((preset) => {
                const isActive = Math.abs(monsterOpacity - preset) < 0.03;
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`dock-btn ${isActive ? 'active' : ''}`}
                    onClick={() => onMonsterOpacityChange(preset)}
                  >
                    {PRESET_SHORT_LABELS[preset] ?? formatMonsterOpacityLabel(preset)}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="settings-footer">
          <button
            type="button"
            className="text-action-btn"
            onClick={() => {
              onClose();
              onOpenCommunity('changelog');
            }}
          >
            v{APP_VERSION} 更新说明
          </button>

          <button
            type="button"
            className="dock-btn"
            onClick={onResetDefaults}
            data-testid="settings-reset-btn"
          >
            恢复默认设置
          </button>
        </footer>
      </div>
    </dialog>
  );
}
