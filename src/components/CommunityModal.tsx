import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  fetchFeedbackList,
  fetchLeaderboard,
  getStoredAdminToken,
  renameGuest,
  setStoredAdminToken,
  submitAuthorReply,
  submitFeedbackPost,
  updateFeedbackVisibility,
  verifyAdminToken,
} from '../game/communityApi';
import type {
  AdminOverview,
  FeedbackCategory,
  FeedbackContext,
  FeedbackPost,
  LeaderboardEntry,
  LeaderboardSort,
  PlayerProfile,
} from '../game/communityTypes';
import { APP_VERSION, RELEASE_NOTES, type ReleaseChangeKind } from '../game/changelog';
import { formatPlayDuration, formatRelativeTime } from '../game/scoreRules';

export type CommunityTab = 'leaderboard' | 'feedback' | 'changelog';

interface CommunityModalProps {
  open: boolean;
  initialTab: CommunityTab;
  refreshNonce: number;
  player: PlayerProfile | null;
  myRank: number | null;
  gameContext: FeedbackContext;
  onPlayerUpdated: (player: PlayerProfile, rank: number | null) => void;
  onChangelogSeen?: () => void;
  onClose: () => void;
}

const CHANGE_KIND_LABELS: Record<ReleaseChangeKind, string> = {
  feature: '新增',
  improve: '优化',
  fix: '修复',
};

const TAB_ORDER: readonly CommunityTab[] = ['leaderboard', 'feedback', 'changelog'];

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  chat: '交流留言',
  suggestion: '玩法建议',
  bug: 'Bug 反馈',
};

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '见习',
  normal: '大师',
  hard: '决斗王',
};

const DEVICE_LABELS: Record<string, string> = {
  desktop: '桌面',
  mobile: '手机',
  tablet: '平板',
};

export function CommunityModal({
  open,
  initialTab,
  refreshNonce,
  player,
  myRank,
  gameContext,
  onPlayerUpdated,
  onChangelogSeen,
  onClose,
}: CommunityModalProps) {
  const idPrefix = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const feedbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [activeTab, setActiveTab] = useState<CommunityTab>(initialTab);
  const [sort, setSort] = useState<LeaderboardSort>('score');
  const [includeAll, setIncludeAll] = useState(false);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [overview, setOverview] = useState<AdminOverview | undefined>(undefined);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState('');

  const [categoryFilter, setCategoryFilter] = useState<'all' | FeedbackCategory>('all');
  const [includeHidden, setIncludeHidden] = useState(false);
  const [posts, setPosts] = useState<FeedbackPost[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');

  // Rename form state
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [nameStatus, setNameStatus] = useState('');
  const [nameBusy, setNameBusy] = useState(false);

  // New feedback form state
  const [postCategory, setPostCategory] = useState<FeedbackCategory>('chat');
  const [postContent, setPostContent] = useState('');
  const [postPrivate, setPostPrivate] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [postStatus, setPostStatus] = useState('');
  const [postError, setPostError] = useState('');
  const [postBusy, setPostBusy] = useState(false);

  // Author mode state
  const [adminToken, setAdminToken] = useState(() => getStoredAdminToken());
  const [adminActive, setAdminActive] = useState(false);
  const [adminGateOpen, setAdminGateOpen] = useState(false);
  const [adminDraft, setAdminDraft] = useState('');
  const [showAdminDraft, setShowAdminDraft] = useState(false);
  const [adminStatus, setAdminStatus] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);

  // Inline author reply state
  const [replyingPostId, setReplyingPostId] = useState<number | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  // Sync native <dialog> showModal() / close() and light-dismiss fallback for Safari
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

  const loadLeaderboard = useCallback(async () => {
    setBoardLoading(true);
    setBoardError('');
    try {
      const data = await fetchLeaderboard(sort, includeAll, adminToken);
      setEntries(data.entries);
      setTotalCount(data.totalCount);
      setAdminActive(data.adminMode);
      setOverview(data.overview);
      if (data.me) {
        onPlayerUpdated(data.me, data.myRank);
      }
    } catch (error) {
      setBoardError(error instanceof Error ? error.message : '加载榜单失败');
    } finally {
      setBoardLoading(false);
    }
  }, [sort, includeAll, adminToken, onPlayerUpdated]);

  const loadFeedback = useCallback(async () => {
    setFeedbackLoading(true);
    setFeedbackError('');
    try {
      const data = await fetchFeedbackList(categoryFilter, includeHidden, adminToken);
      setPosts(data.posts);
      setAdminActive(data.adminMode);
    } catch (error) {
      setFeedbackError(error instanceof Error ? error.message : '加载留言失败');
    } finally {
      setFeedbackLoading(false);
    }
  }, [categoryFilter, includeHidden, adminToken]);

  useEffect(() => {
    if (!open) return;
    if (activeTab === 'leaderboard') {
      void loadLeaderboard();
    } else if (activeTab === 'feedback') {
      void loadFeedback();
    } else if (activeTab === 'changelog') {
      onChangelogSeen?.();
    }
  }, [open, activeTab, refreshNonce, loadLeaderboard, loadFeedback, onChangelogSeen]);

  const startRename = () => {
    setNameDraft(player?.nickname ?? '');
    setNameStatus('');
    setEditingName(true);
    window.setTimeout(() => renameInputRef.current?.focus(), 0);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (trimmed.length < 2 || trimmed.length > 18) {
      setNameStatus('昵称需为 2 至 18 个字符');
      renameInputRef.current?.focus();
      return;
    }
    setNameBusy(true);
    setNameStatus('');
    try {
      const res = await renameGuest(trimmed);
      onPlayerUpdated(res.player, res.myRank);
      setEditingName(false);
      setNameStatus('已更新');
      if (activeTab === 'leaderboard') {
        void loadLeaderboard();
      } else {
        void loadFeedback();
      }
    } catch (error) {
      setNameStatus(error instanceof Error ? error.message : '改名失败');
    } finally {
      setNameBusy(false);
    }
  };

  const handlePostSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const trimmed = postContent.trim();
    if (trimmed.length < 2) {
      setPostError('内容至少需要 2 个字');
      feedbackTextareaRef.current?.focus();
      return;
    }
    setPostBusy(true);
    setPostError('');
    setPostStatus('');
    try {
      const context: FeedbackContext = {
        ...gameContext,
        viewport:
          typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined,
      };
      const res = await submitFeedbackPost({
        category: postCategory,
        content: trimmed,
        isPrivate: postCategory === 'chat' ? false : postPrivate,
        context,
        website: honeypot,
      });
      setPostContent('');
      setPostPrivate(false);
      setPostStatus('已提交');
      setPosts((prev) => [res.post, ...prev]);
      form.reset();
    } catch (error) {
      setPostError(error instanceof Error ? error.message : '提交失败');
    } finally {
      setPostBusy(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = adminDraft.trim();
    if (!token) {
      setAdminStatus('请输入作者口令');
      return;
    }
    setAdminBusy(true);
    setAdminStatus('');
    try {
      await verifyAdminToken(token);
      setStoredAdminToken(token);
      setAdminToken(token);
      setAdminActive(true);
      setAdminGateOpen(false);
      setAdminDraft('');
      setAdminStatus('');
    } catch (error) {
      setAdminStatus(error instanceof Error ? error.message : '验证失败');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminLogout = () => {
    setStoredAdminToken('');
    setAdminToken('');
    setAdminActive(false);
    setIncludeAll(false);
    setIncludeHidden(false);
    setOverview(undefined);
    setAdminGateOpen(false);
    setReplyingPostId(null);
  };

  const handleSaveReply = async (e: React.FormEvent, postId: number) => {
    e.preventDefault();
    if (!adminToken) return;
    setReplyBusy(true);
    try {
      const res = await submitAuthorReply(postId, replyDraft.trim(), adminToken);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, authorReply: res.authorReply, repliedAt: res.repliedAt } : p,
        ),
      );
      setReplyingPostId(null);
      setReplyDraft('');
    } catch (error) {
      setFeedbackError(error instanceof Error ? error.message : '回复保存失败');
    } finally {
      setReplyBusy(false);
    }
  };

  const handleToggleHidden = async (post: FeedbackPost) => {
    if (!adminToken) return;
    try {
      const res = await updateFeedbackVisibility(post.id, !post.isHidden, adminToken);
      setPosts((prev) =>
        includeHidden
          ? prev.map((p) => (p.id === post.id ? { ...p, isHidden: res.isHidden } : p))
          : prev.filter((p) => p.id !== post.id),
      );
    } catch (error) {
      setFeedbackError(error instanceof Error ? error.message : '操作失败');
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, tab: CommunityTab) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const idx = TAB_ORDER.indexOf(tab);
      const step = e.key === 'ArrowRight' ? 1 : -1;
      const next = TAB_ORDER[(idx + step + TAB_ORDER.length) % TAB_ORDER.length];
      setActiveTab(next);
      document.getElementById(`${idPrefix}-tab-${next}`)?.focus();
    }
  };

  const titleId = `${idPrefix}-title`;
  const leaderboardTabId = `${idPrefix}-tab-leaderboard`;
  const feedbackTabId = `${idPrefix}-tab-feedback`;
  const changelogTabId = `${idPrefix}-tab-changelog`;
  const tableCaptionId = `${idPrefix}-board-caption`;
  const renameInputId = `${idPrefix}-rename`;
  const contentInputId = `${idPrefix}-content`;
  const privateCheckboxId = `${idPrefix}-private`;
  const adminTokenInputId = `${idPrefix}-admin-token`;

  return (
    <dialog
      ref={dialogRef}
      className="community-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="community-shell">
        <header className="community-header">
          <div className="community-title-group">
            <h1 id={titleId} className="modal-title">
              决斗榜 · 留言墙
            </h1>
            <button
              type="button"
              className={`author-toggle-btn ${adminActive ? 'active' : ''}`}
              aria-expanded={adminGateOpen}
              onClick={() => {
                if (adminActive) {
                  setAdminGateOpen((prev) => !prev);
                } else {
                  setAdminGateOpen((prev) => !prev);
                  setAdminStatus('');
                }
              }}
            >
              {adminActive ? '作者模式' : '作者入口'}
            </button>
          </div>

          <div className="community-header-right">
            <div className="community-tablist" role="tablist" aria-label="社区板块切换">
              <button
                type="button"
                role="tab"
                id={leaderboardTabId}
                className="community-tab"
                aria-selected={activeTab === 'leaderboard'}
                tabIndex={activeTab === 'leaderboard' ? 0 : -1}
                onClick={() => setActiveTab('leaderboard')}
                onKeyDown={(e) => handleTabKeyDown(e, 'leaderboard')}
              >
                决斗榜单
              </button>
              <button
                type="button"
                role="tab"
                id={feedbackTabId}
                className="community-tab"
                aria-selected={activeTab === 'feedback'}
                tabIndex={activeTab === 'feedback' ? 0 : -1}
                onClick={() => setActiveTab('feedback')}
                onKeyDown={(e) => handleTabKeyDown(e, 'feedback')}
              >
                留言与建议
              </button>
              <button
                type="button"
                role="tab"
                id={changelogTabId}
                className="community-tab"
                aria-selected={activeTab === 'changelog'}
                tabIndex={activeTab === 'changelog' ? 0 : -1}
                onClick={() => setActiveTab('changelog')}
                onKeyDown={(e) => handleTabKeyDown(e, 'changelog')}
                data-testid="tab-changelog"
              >
                更新说明
              </button>
            </div>

            <button
              type="button"
              className="dock-btn"
              onClick={onClose}
              aria-label="关闭弹窗"
            >
              关闭
            </button>
          </div>
        </header>

        {/* Author auth panel */}
        {adminGateOpen && (
          <div className="admin-gate-bar">
            {adminActive ? (
              <div className="admin-gate-active">
                <span>已解锁作者视角：可查看全部来访、地区/设备信息与私密建议，并回复或隐藏留言。</span>
                <button type="button" className="dock-btn" onClick={handleAdminLogout}>
                  退出作者模式
                </button>
              </div>
            ) : (
              <form className="admin-gate-form" onSubmit={handleAdminSubmit}>
                <label htmlFor={adminTokenInputId} className="inline-label">
                  作者口令
                </label>
                <div className="password-field-wrap">
                  <input
                    id={adminTokenInputId}
                    name="adminToken"
                    type={showAdminDraft ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="community-input"
                    value={adminDraft}
                    onChange={(e) => {
                      setAdminDraft(e.target.value);
                      setAdminStatus('');
                    }}
                    placeholder="输入 ADMIN_TOKEN"
                    required
                  />
                  <button
                    type="button"
                    className="dock-btn"
                    aria-pressed={showAdminDraft}
                    onClick={() => setShowAdminDraft((prev) => !prev)}
                  >
                    {showAdminDraft ? '隐藏' : '显示'}
                  </button>
                </div>
                <button type="submit" className="dock-btn accent" disabled={adminBusy}>
                  {adminBusy ? '验证中' : '解锁'}
                </button>
                {adminStatus && (
                  <span className="form-error-inline" role="status" aria-live="polite">
                    {adminStatus}
                  </span>
                )}
              </form>
            )}
          </div>
        )}

        {/* Current guest profile strip (hidden on changelog view for clean reading) */}
        {activeTab !== 'changelog' && (
          <section className="my-profile-strip" aria-label="我的游客档案">
          {editingName ? (
            <form className="rename-form" onSubmit={handleRenameSubmit}>
              <label htmlFor={renameInputId} className="inline-label">
                昵称
              </label>
              <input
                ref={renameInputRef}
                id={renameInputId}
                name="nickname"
                type="text"
                className="community-input"
                value={nameDraft}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  setNameStatus('');
                }}
                minLength={2}
                maxLength={18}
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                placeholder="2-18 个字符"
              />
              <button type="submit" className="dock-btn accent" disabled={nameBusy}>
                {nameBusy ? '保存中' : '保存'}
              </button>
              <button
                type="button"
                className="dock-btn"
                onClick={() => {
                  setEditingName(false);
                  setNameStatus('');
                }}
              >
                取消
              </button>
              {nameStatus && (
                <span className="form-error-inline" role="status" aria-live="polite">
                  {nameStatus}
                </span>
              )}
            </form>
          ) : (
            <div className="profile-identity">
              <span className="profile-name">{player?.nickname ?? '正在分配身份...'}</span>
              {player?.titleBadge && (
                <span className="title-badge-chip">{player.titleBadge}</span>
              )}
              <button
                type="button"
                className="text-action-btn"
                disabled={!player}
                onClick={startRename}
              >
                改名
              </button>
              {nameStatus && (
                <span className="form-ok-inline" role="status" aria-live="polite">
                  {nameStatus}
                </span>
              )}
            </div>
          )}

          {player && (
            <div className="profile-metrics">
              <span className="metric-item">
                排名 <strong>{myRank ? `#${myRank}` : '未上榜'}</strong>
              </span>
              <span className="metric-item">
                积分 <strong>{player.totalScore.toLocaleString()}</strong>
              </span>
              <span className="metric-item">
                时长 <strong>{formatPlayDuration(player.playSeconds)}</strong>
              </span>
              <span className="metric-item">
                胜/局 <strong>{player.wins}/{player.gamesPlayed}</strong>
              </span>
            </div>
          )}
        </section>
        )}

        {/* Leaderboard Panel */}
        <div
          role="tabpanel"
          aria-labelledby={leaderboardTabId}
          hidden={activeTab !== 'leaderboard'}
          className="community-panel"
        >
          {activeTab === 'leaderboard' && (
            <div className="community-panel-inner">
              {adminActive && overview && (
                <div className="admin-overview-grid" aria-label="全站游玩概览">
                  <div className="overview-cell">
                    <span>总访客</span>
                    <strong>{overview.totalVisitors}</strong>
                  </div>
                  <div className="overview-cell">
                    <span>上榜玩家</span>
                    <strong>{overview.activePlayers}</strong>
                  </div>
                  <div className="overview-cell">
                    <span>24h 活跃</span>
                    <strong>{overview.todayActive}</strong>
                  </div>
                  <div className="overview-cell">
                    <span>累计时长</span>
                    <strong>{formatPlayDuration(overview.totalPlaySeconds)}</strong>
                  </div>
                  <div className="overview-cell">
                    <span>完赛对局</span>
                    <strong>{overview.totalMatches}</strong>
                  </div>
                  <div className="overview-cell">
                    <span>待回复</span>
                    <strong>{overview.pendingFeedback}</strong>
                  </div>
                </div>
              )}

              <div className="panel-toolbar">
                <div className="segmented-bar" role="group" aria-label="榜单排序方式">
                  <button
                    type="button"
                    className={`seg-btn ${sort === 'score' ? 'active' : ''}`}
                    onClick={() => setSort('score')}
                  >
                    决斗积分
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${sort === 'skill' ? 'active' : ''}`}
                    onClick={() => setSort('skill')}
                    data-testid="leaderboard-sort-skill"
                  >
                    棋力阶位
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${sort === 'time' ? 'active' : ''}`}
                    onClick={() => setSort('time')}
                  >
                    游玩时长
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${sort === 'recent' ? 'active' : ''}`}
                    onClick={() => setSort('recent')}
                  >
                    最近活跃
                  </button>
                </div>

                <div className="toolbar-right">
                  {adminActive && (
                    <label className="inline-check-label">
                      <input
                        type="checkbox"
                        checked={includeAll}
                        onChange={(e) => setIncludeAll(e.target.checked)}
                      />
                      <span>含短暂停留访客</span>
                    </label>
                  )}
                  <span className="toolbar-count">共 {totalCount} 位</span>
                  <button
                    type="button"
                    className="dock-btn"
                    disabled={boardLoading}
                    onClick={() => void loadLeaderboard()}
                  >
                    刷新
                  </button>
                </div>
              </div>

              {boardError && (
                <div className="community-alert error" role="alert">
                  {boardError}
                </div>
              )}

              <div
                tabIndex={0}
                role="region"
                aria-labelledby={tableCaptionId}
                className="leaderboard-table-wrap"
              >
                <table className={`leaderboard-table ${adminActive ? 'has-admin-cols' : ''}`}>
                  <caption id={tableCaptionId} className="visually-hidden">
                    象棋决斗排行榜
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">排名</th>
                      <th scope="col">玩家</th>
                      <th scope="col">积分</th>
                      <th scope="col">游玩时长</th>
                      <th scope="col">战绩 / 步数</th>
                      <th scope="col">最近活跃</th>
                      {adminActive && <th scope="col">地区 / 设备</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {boardLoading && entries.length === 0 ? (
                      <tr>
                        <td colSpan={adminActive ? 7 : 6} className="table-empty-cell">
                          正在加载榜单...
                        </td>
                      </tr>
                    ) : entries.length === 0 ? (
                      <tr>
                        <td colSpan={adminActive ? 7 : 6} className="table-empty-cell">
                          暂无上榜记录，走几步棋即可成为首位登榜者
                        </td>
                      </tr>
                    ) : (
                      entries.map((entry) => (
                        <tr
                          key={entry.id}
                          className={entry.isCurrentPlayer ? 'is-me-row' : undefined}
                        >
                          <td data-label="排名" className="col-rank">
                            <span className={`rank-num ${entry.rank <= 3 ? `top-${entry.rank}` : ''}`}>
                              #{entry.rank}
                            </span>
                          </td>
                          <th scope="row" className="col-player">
                            <span className="player-name-text">{entry.nickname}</span>
                            {entry.titleBadge ? (
                              <span className="title-badge-chip">{entry.titleBadge}</span>
                            ) : entry.peakSkillLevel > 0 ? (
                              <span className="title-badge-chip">胜 Lv.{entry.peakSkillLevel}</span>
                            ) : null}
                            {entry.isCurrentPlayer && <span className="me-mark">我</span>}
                          </th>
                          <td data-label="积分" className="col-num col-score">
                            {entry.totalScore.toLocaleString()}
                          </td>
                          <td data-label="游玩时长" className="col-num">
                            {formatPlayDuration(entry.playSeconds)}
                          </td>
                          <td data-label="战绩 / 步数" className="col-num">
                            {entry.gamesPlayed > 0
                              ? `${entry.wins}胜/${entry.gamesPlayed}局 · ${entry.movesMade}步`
                              : `${entry.movesMade}步`}
                          </td>
                          <td data-label="最近活跃" className="col-muted">
                            {formatRelativeTime(entry.lastSeenAt)}
                          </td>
                          {adminActive && (
                            <td data-label="地区 / 设备" className="col-muted">
                              {entry.region || 'Local'} ·{' '}
                              {DEVICE_LABELS[entry.deviceType ?? 'desktop'] ?? entry.deviceType}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Feedback & Suggestions Panel */}
        <div
          role="tabpanel"
          aria-labelledby={feedbackTabId}
          hidden={activeTab !== 'feedback'}
          className="community-panel"
        >
          {activeTab === 'feedback' && (
            <div className="community-panel-inner feedback-layout">
              <form
                className="feedback-form"
                aria-label="提交留言或建议"
                onSubmit={handlePostSubmit}
              >
                <fieldset className="category-fieldset">
                  <legend className="visually-hidden">内容类型</legend>
                  {(['chat', 'suggestion', 'bug'] as const).map((cat) => (
                    <label
                      key={cat}
                      className={`radio-pill ${postCategory === cat ? 'selected' : ''}`}
                    >
                      <input
                        type="radio"
                        name="category"
                        value={cat}
                        checked={postCategory === cat}
                        onChange={() => {
                          setPostCategory(cat);
                          if (cat === 'chat') setPostPrivate(false);
                        }}
                      />
                      <span>{CATEGORY_LABELS[cat]}</span>
                    </label>
                  ))}
                </fieldset>

                {/* Honeypot hidden from users and assistive tech */}
                <div className="honeypot-field" aria-hidden="true">
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                <div className="feedback-input-block">
                  <label htmlFor={contentInputId} className="visually-hidden">
                    留言或建议内容
                  </label>
                  <textarea
                    ref={feedbackTextareaRef}
                    id={contentInputId}
                    name="content"
                    className="community-textarea"
                    rows={3}
                    minLength={2}
                    maxLength={500}
                    required
                    value={postContent}
                    onChange={(e) => {
                      setPostContent(e.target.value);
                      setPostError('');
                      setPostStatus('');
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        (e.metaKey || e.ctrlKey) &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    placeholder={
                      postCategory === 'bug'
                        ? '描述遇到的问题与操作步骤，提交时会自动附带设备与当前对局状态'
                        : postCategory === 'suggestion'
                          ? '写下你对玩法、难度、手感或特效的建议'
                          : '打声招呼、晒晒战绩，或者给作者留句话'
                    }
                  />
                </div>

                <div className="feedback-form-footer">
                  <div className="feedback-form-options">
                    {postCategory !== 'chat' && (
                      <label htmlFor={privateCheckboxId} className="inline-check-label">
                        <input
                          id={privateCheckboxId}
                          name="isPrivate"
                          type="checkbox"
                          checked={postPrivate}
                          onChange={(e) => setPostPrivate(e.target.checked)}
                        />
                        <span>仅作者可见</span>
                      </label>
                    )}
                    <span className="char-counter">{postContent.length}/500</span>
                    {postError && (
                      <span className="form-error-inline" role="alert">
                        {postError}
                      </span>
                    )}
                    {postStatus && (
                      <span className="form-ok-inline" role="status" aria-live="polite">
                        {postStatus}
                      </span>
                    )}
                  </div>

                  <button type="submit" className="btn-submit-gold" disabled={postBusy || !player}>
                    {postBusy ? '提交中' : '发送'}
                  </button>
                </div>
              </form>

              <div className="panel-toolbar">
                <div className="segmented-bar" role="group" aria-label="留言分类筛选">
                  {(['all', 'chat', 'suggestion', 'bug'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`seg-btn ${categoryFilter === cat ? 'active' : ''}`}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {cat === 'all' ? '全部' : CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>

                <div className="toolbar-right">
                  {adminActive && (
                    <label className="inline-check-label">
                      <input
                        type="checkbox"
                        checked={includeHidden}
                        onChange={(e) => setIncludeHidden(e.target.checked)}
                      />
                      <span>含已隐藏</span>
                    </label>
                  )}
                  <button
                    type="button"
                    className="dock-btn"
                    disabled={feedbackLoading}
                    onClick={() => void loadFeedback()}
                  >
                    刷新
                  </button>
                </div>
              </div>

              {feedbackError && (
                <div className="community-alert error" role="alert">
                  {feedbackError}
                </div>
              )}

              <div className="feedback-list">
                {feedbackLoading && posts.length === 0 ? (
                  <p className="feedback-empty">正在加载留言...</p>
                ) : posts.length === 0 ? (
                  <p className="feedback-empty">还没有留言或建议，来写下第一条吧</p>
                ) : (
                  posts.map((post) => (
                    <article
                      key={post.id}
                      className={`feedback-card ${post.isHidden ? 'is-hidden-post' : ''}`}
                    >
                      <div className="feedback-card-head">
                        <div className="feedback-author-row">
                          <span className={`category-tag ${post.category}`}>
                            {CATEGORY_LABELS[post.category]}
                          </span>
                          <strong className="feedback-author-name">{post.nickname}</strong>
                          <span className="feedback-author-stats">
                            {post.playerScore.toLocaleString()}分 ·{' '}
                            {formatPlayDuration(post.playerSeconds)}
                          </span>
                          {post.isPrivate && <span className="private-mark">仅作者可见</span>}
                          {post.isHidden && <span className="hidden-mark">已隐藏</span>}
                        </div>
                        <time className="feedback-time">{formatRelativeTime(post.createdAt)}</time>
                      </div>

                      <p className="feedback-body">{post.content}</p>

                      {adminActive && (
                        <div className="feedback-admin-meta">
                          <span>
                            {post.region || 'Local'} ·{' '}
                            {DEVICE_LABELS[post.deviceType ?? post.context.device ?? 'desktop'] ??
                              '桌面'}
                            {post.context.viewport ? ` (${post.context.viewport})` : ''}
                            {post.context.difficulty
                              ? ` · ${DIFFICULTY_LABELS[post.context.difficulty] ?? post.context.difficulty}`
                              : ''}
                            {typeof post.context.turnCount === 'number' && post.context.turnCount > 0
                              ? ` · 第${post.context.turnCount}回合`
                              : ''}
                            {post.context.appVersion ? ` · v${post.context.appVersion}` : ''}
                          </span>
                          <div className="feedback-admin-actions">
                            <button
                              type="button"
                              className="text-action-btn"
                              onClick={() => {
                                setReplyingPostId(post.id);
                                setReplyDraft(post.authorReply ?? '');
                              }}
                            >
                              {post.authorReply ? '修改回复' : '回复'}
                            </button>
                            <button
                              type="button"
                              className="text-action-btn"
                              onClick={() => void handleToggleHidden(post)}
                            >
                              {post.isHidden ? '恢复显示' : '隐藏'}
                            </button>
                          </div>
                        </div>
                      )}

                      {post.authorReply && replyingPostId !== post.id && (
                        <div className="author-reply-box">
                          <div className="author-reply-head">
                            <strong>作者回复</strong>
                            {post.repliedAt && (
                              <time>{formatRelativeTime(post.repliedAt)}</time>
                            )}
                          </div>
                          <p className="author-reply-text">{post.authorReply}</p>
                        </div>
                      )}

                      {adminActive && replyingPostId === post.id && (
                        <form
                          className="author-reply-form"
                          onSubmit={(e) => void handleSaveReply(e, post.id)}
                        >
                          <label htmlFor={`${idPrefix}-reply-${post.id}`} className="visually-hidden">
                            作者回复内容
                          </label>
                          <textarea
                            id={`${idPrefix}-reply-${post.id}`}
                            name="reply"
                            className="community-textarea compact"
                            rows={2}
                            maxLength={500}
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="写下作者回复（留空提交可清除回复）"
                          />
                          <div className="reply-form-actions">
                            <button type="submit" className="dock-btn accent" disabled={replyBusy}>
                              {replyBusy ? '保存中' : '保存回复'}
                            </button>
                            <button
                              type="button"
                              className="dock-btn"
                              onClick={() => {
                                setReplyingPostId(null);
                                setReplyDraft('');
                              }}
                            >
                              取消
                            </button>
                          </div>
                        </form>
                      )}
                    </article>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Changelog Panel */}
        <div
          role="tabpanel"
          aria-labelledby={changelogTabId}
          hidden={activeTab !== 'changelog'}
          className="community-panel"
        >
          {activeTab === 'changelog' && (
            <div className="community-panel-inner changelog-layout" data-testid="changelog-panel">
              <div className="changelog-list">
                {RELEASE_NOTES.map((entry, idx) => {
                  const isLatest = idx === 0 && entry.version === APP_VERSION;
                  return (
                    <article
                      key={entry.version}
                      className={`changelog-card ${isLatest ? 'is-latest' : ''}`}
                    >
                      <header className="changelog-card-head">
                        <div className="changelog-version-group">
                          <span className="changelog-version-tag">v{entry.version}</span>
                          {isLatest && <span className="changelog-latest-pill">当前版本</span>}
                        </div>
                        <time className="changelog-date" dateTime={entry.date}>
                          {entry.date}
                        </time>
                      </header>

                      <h2 className="changelog-headline">{entry.headline}</h2>
                      <p className="changelog-summary">{entry.summary}</p>

                      <ul className="changelog-items">
                        {entry.changes.map((item) => (
                          <li key={item.title} className="changelog-item">
                            <span className={`change-kind-tag ${item.kind}`}>
                              {CHANGE_KIND_LABELS[item.kind]}
                            </span>
                            <div className="change-item-body">
                              <div className="change-item-title-row">
                                <strong className="change-item-title">{item.title}</strong>
                                {item.credit && (
                                  <span className="change-credit">采纳建议：{item.credit}</span>
                                )}
                              </div>
                              <p className="change-item-detail">{item.detail}</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>

              <div className="changelog-footer-cta">
                <span>有新的优化想法或发现问题，欢迎随时留言反馈。</span>
                <button
                  type="button"
                  className="btn-submit-gold"
                  onClick={() => setActiveTab('feedback')}
                >
                  前往留言与建议
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
