import type { Difficulty, GameMode, GamePhase, Side } from './types';

export type LeaderboardSort = 'score' | 'skill' | 'time' | 'recent';

export type FeedbackCategory = 'chat' | 'suggestion' | 'bug';

export interface PlayerProfile {
  id: string;
  nickname: string;
  customName: boolean;
  totalScore: number;
  bestScore: number;
  playSeconds: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  movesMade: number;
  capturesMade: number;
  favoriteSide: Side;
  lastDifficulty: Difficulty;
  skillRating: number;
  peakSkillLevel: number;
  campaignStage: number;
  diagnosticDone: boolean;
  titleBadge: string;
  createdAt: number;
  lastSeenAt: number;
  // Admin-only fields
  region?: string;
  deviceType?: string;
}

export interface LeaderboardEntry extends PlayerProfile {
  rank: number;
  isCurrentPlayer?: boolean;
}

export interface AdminOverview {
  totalVisitors: number;
  activePlayers: number;
  todayActive: number;
  totalPlaySeconds: number;
  totalMatches: number;
  pendingFeedback: number;
}

export interface LeaderboardResponse {
  sort: LeaderboardSort;
  entries: LeaderboardEntry[];
  totalCount: number;
  myRank: number | null;
  me: PlayerProfile | null;
  adminMode: boolean;
  overview?: AdminOverview;
}

export interface FeedbackContext {
  device?: string;
  viewport?: string;
  difficulty?: Difficulty;
  mode?: GameMode;
  aiLevel?: number;
  side?: Side;
  turnCount?: number;
  phase?: GamePhase;
  appVersion?: string;
}

export interface FeedbackPost {
  id: number;
  playerId: string;
  nickname: string;
  playerScore: number;
  playerSeconds: number;
  category: FeedbackCategory;
  isPrivate: boolean;
  content: string;
  context: FeedbackContext;
  authorReply: string | null;
  repliedAt: number | null;
  isHidden: boolean;
  createdAt: number;
  isOwn: boolean;
  // Admin-only fields
  region?: string;
  deviceType?: string;
}

export interface FeedbackListResponse {
  posts: FeedbackPost[];
  adminMode: boolean;
}
