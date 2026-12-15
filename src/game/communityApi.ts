import type {
  FeedbackCategory,
  FeedbackContext,
  FeedbackListResponse,
  FeedbackPost,
  LeaderboardResponse,
  LeaderboardSort,
  PlayerProfile,
} from './communityTypes';
import type { Difficulty, GameMode, PieceType, Side } from './types';

const GUEST_STORAGE_KEY = 'flame_xiangqi_guest_auth_v1';
const ADMIN_STORAGE_KEY = 'flame_xiangqi_admin_token_v1';

interface StoredGuestAuth {
  playerId: string;
  playerToken: string;
}

export interface SessionInitResult {
  player: PlayerProfile;
  myRank: number | null;
  isNew: boolean;
}

export interface HeartbeatPayload {
  deltaSeconds: number;
  deltaMoves: number;
  deltaChecks: number;
  capturedTypes: PieceType[];
  side: Side;
  difficulty: Difficulty;
}

export interface HeartbeatResult {
  player: PlayerProfile;
  myRank: number | null;
  scoreAdded: number;
  secondsAdded: number;
}

export interface MatchFinishPayload {
  matchId: string;
  side: Side;
  difficulty: Difficulty;
  mode?: GameMode;
  aiLevel?: number;
  campaignStage?: number;
  skillRating?: number;
  result: 'win' | 'loss';
  reason: 'checkmate' | 'stalemate' | 'king_captured';
  turns: number;
  playerMoves: number;
  captures: number;
  remainingLp: number;
  durationSeconds: number;
  inMatchStepScore: number;
  pendingSeconds: number;
  pendingMoves: number;
  pendingChecks: number;
  pendingCapturedTypes: PieceType[];
}

export interface LadderSyncPayload {
  skillRating: number;
  diagnosticDone: boolean;
}

export interface MatchFinishResult {
  player: PlayerProfile;
  myRank: number | null;
  bonusAwarded: number;
  matchTotalScore: number;
  duplicate: boolean;
}

function readGuestAuth(): StoredGuestAuth | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGuestAuth>;
    if (typeof parsed.playerId === 'string' && typeof parsed.playerToken === 'string') {
      return { playerId: parsed.playerId, playerToken: parsed.playerToken };
    }
  } catch {
    // Ignore unavailable or corrupted localStorage
  }
  return null;
}

function writeGuestAuth(auth: StoredGuestAuth): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(auth));
  } catch {
    // Ignore quota errors
  }
}

export function getStoredAdminToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(ADMIN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setStoredAdminToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (token.trim()) {
      window.localStorage.setItem(ADMIN_STORAGE_KEY, token.trim());
    } else {
      window.localStorage.removeItem(ADMIN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `请求失败 (${response.status})`);
  }
  return data;
}

export async function initGuestSession(
  side: Side,
  difficulty: Difficulty,
): Promise<SessionInitResult> {
  const stored = readGuestAuth();
  const data = await requestJson<SessionInitResult & { playerToken?: string }>(
    '/api/session/init',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        playerId: stored?.playerId,
        playerToken: stored?.playerToken,
        side,
        difficulty,
      }),
    },
  );
  if (data.playerToken) {
    writeGuestAuth({ playerId: data.player.id, playerToken: data.playerToken });
  }
  return {
    player: data.player,
    myRank: data.myRank,
    isNew: data.isNew,
  };
}

export async function sendSessionHeartbeat(
  payload: HeartbeatPayload,
  useBeacon = false,
): Promise<HeartbeatResult | null> {
  const auth = readGuestAuth();
  if (!auth) return null;

  const body = JSON.stringify({
    playerId: auth.playerId,
    playerToken: auth.playerToken,
    ...payload,
  });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const blob = new Blob([body], { type: 'application/json' });
    navigator.sendBeacon('/api/session/heartbeat', blob);
    return null;
  }

  return requestJson<HeartbeatResult>('/api/session/heartbeat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    keepalive: useBeacon,
  });
}

export async function renameGuest(
  nickname: string,
): Promise<{ player: PlayerProfile; myRank: number | null }> {
  const auth = readGuestAuth();
  if (!auth) throw new Error('游客档案尚未就绪');

  return requestJson<{ player: PlayerProfile; myRank: number | null }>('/api/profile/rename', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      playerId: auth.playerId,
      playerToken: auth.playerToken,
      nickname,
    }),
  });
}

export async function syncLadderProfile(
  payload: LadderSyncPayload,
): Promise<{ player: PlayerProfile; myRank: number | null } | null> {
  const auth = readGuestAuth();
  if (!auth) return null;

  return requestJson<{ player: PlayerProfile; myRank: number | null }>('/api/profile/ladder', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      playerId: auth.playerId,
      playerToken: auth.playerToken,
      ...payload,
    }),
  });
}

export async function reportMatchFinish(
  payload: MatchFinishPayload,
): Promise<MatchFinishResult | null> {
  const auth = readGuestAuth();
  if (!auth) return null;

  return requestJson<MatchFinishResult>('/api/match/finish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      playerId: auth.playerId,
      playerToken: auth.playerToken,
      ...payload,
    }),
  });
}

export async function fetchLeaderboard(
  sort: LeaderboardSort,
  includeAll: boolean,
  adminToken?: string,
): Promise<LeaderboardResponse> {
  const auth = readGuestAuth();
  const headers: Record<string, string> = {};
  if (auth?.playerId) headers['x-player-id'] = auth.playerId;
  if (adminToken?.trim()) headers['x-admin-token'] = adminToken.trim();

  const params = new URLSearchParams({
    sort,
    limit: '60',
    includeAll: includeAll ? '1' : '0',
  });
  return requestJson<LeaderboardResponse>(`/api/leaderboard?${params.toString()}`, { headers });
}

export async function fetchFeedbackList(
  category: 'all' | FeedbackCategory,
  includeHidden: boolean,
  adminToken?: string,
): Promise<FeedbackListResponse> {
  const auth = readGuestAuth();
  const headers: Record<string, string> = {};
  if (auth?.playerId && auth?.playerToken) {
    headers['x-player-id'] = auth.playerId;
    headers['x-player-token'] = auth.playerToken;
  }
  if (adminToken?.trim()) headers['x-admin-token'] = adminToken.trim();

  const params = new URLSearchParams({
    category,
    limit: '60',
    includeHidden: includeHidden ? '1' : '0',
  });
  return requestJson<FeedbackListResponse>(`/api/feedback?${params.toString()}`, { headers });
}

export async function submitFeedbackPost(params: {
  category: FeedbackCategory;
  content: string;
  isPrivate: boolean;
  context: FeedbackContext;
  website: string;
}): Promise<{ post: FeedbackPost }> {
  const auth = readGuestAuth();
  if (!auth) throw new Error('游客档案尚未就绪，请稍后再试');

  return requestJson<{ post: FeedbackPost }>('/api/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      playerId: auth.playerId,
      playerToken: auth.playerToken,
      ...params,
    }),
  });
}

export async function verifyAdminToken(token: string): Promise<boolean> {
  const data = await requestJson<{ ok: boolean }>('/api/admin/verify', {
    method: 'POST',
    headers: { 'x-admin-token': token.trim() },
  });
  return data.ok === true;
}

export async function submitAuthorReply(
  postId: number,
  reply: string,
  adminToken: string,
): Promise<{ id: number; authorReply: string | null; repliedAt: number | null }> {
  return requestJson(`/api/admin/feedback/${postId}/reply`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-admin-token': adminToken.trim(),
    },
    body: JSON.stringify({ reply }),
  });
}

export async function updateFeedbackVisibility(
  postId: number,
  hidden: boolean,
  adminToken: string,
): Promise<{ id: number; isHidden: boolean }> {
  return requestJson(`/api/admin/feedback/${postId}/visibility`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-admin-token': adminToken.trim(),
    },
    body: JSON.stringify({ hidden }),
  });
}
