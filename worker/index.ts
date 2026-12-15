import { timingSafeEqual } from 'node:crypto';
import type {
  AdminOverview,
  FeedbackCategory,
  FeedbackContext,
  FeedbackListResponse,
  FeedbackPost,
  LeaderboardEntry,
  LeaderboardResponse,
  LeaderboardSort,
  PlayerProfile,
} from '../src/game/communityTypes';
import {
  computeMatchFinishBonus,
  computeStepScore,
  isValidAiLevel,
  isValidDifficulty,
  isValidPieceType,
  isValidSide,
} from '../src/game/scoreRules';
import { clampHiddenRating, formatTitleBadge } from '../src/game/campaign';
import { clampSkillLevel, difficultyToSkillLevel } from '../src/game/ai/skillLevels';
import type { Difficulty, GameMode, PieceType, Side } from '../src/game/types';
import {
  MATCH_COLUMN_MIGRATIONS,
  PLAYER_COLUMN_MIGRATIONS,
  POST_MIGRATION_INDEX_STATEMENTS,
  SCHEMA_STATEMENTS,
} from './schema';

type WorkerEnv = Env;

interface PlayerRow {
  id: string;
  token_hash: string;
  nickname: string;
  custom_name: number;
  total_score: number;
  best_score: number;
  play_seconds: number;
  games_played: number;
  wins: number;
  losses: number;
  moves_made: number;
  captures_made: number;
  favorite_side: string;
  last_difficulty: string;
  region: string;
  device_type: string;
  skill_rating?: number;
  peak_skill_level?: number;
  campaign_stage?: number;
  diagnostic_done?: number;
  title_badge?: string;
  created_at: number;
  last_seen_at: number;
}

interface FeedbackRow {
  id: number;
  player_id: string;
  nickname_snapshot: string;
  latest_nickname: string | null;
  player_score_snapshot: number;
  player_seconds_snapshot: number;
  category: string;
  is_private: number;
  content: string;
  context_json: string;
  author_reply: string | null;
  replied_at: number | null;
  is_hidden: number;
  created_at: number;
  player_region: string | null;
  player_device: string | null;
}

const MAX_JSON_BYTES = 16 * 1024;
const ACTIVE_PLAYER_WHERE = '(play_seconds >= 5 OR moves_made >= 1 OR games_played >= 1)';

const GUEST_PREFIXES = [
  '炽炎游客',
  '冥雷游客',
  '赤龙决斗者',
  '暗影棋士',
  '炎域行者',
  '苍雷剑客',
  '玄甲谋士',
  '烈焰炮手',
] as const;

// Isolate-local scalar flag only; never cache cross-request I/O promises.
let schemaInitialized = false;

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaInitialized) return;
  await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));

  // Idempotent column backfill for pre-existing production databases
  const [playerCols, matchCols] = await Promise.all([
    db.prepare('PRAGMA table_info(players)').all<{ name: string }>(),
    db.prepare('PRAGMA table_info(match_records)').all<{ name: string }>(),
  ]);
  const existingPlayerCols = new Set((playerCols.results ?? []).map((c) => c.name));
  const existingMatchCols = new Set((matchCols.results ?? []).map((c) => c.name));

  const alters: D1PreparedStatement[] = [];
  for (const m of PLAYER_COLUMN_MIGRATIONS) {
    if (!existingPlayerCols.has(m.column)) {
      alters.push(db.prepare(m.sql));
    }
  }
  for (const m of MATCH_COLUMN_MIGRATIONS) {
    if (!existingMatchCols.has(m.column)) {
      alters.push(db.prepare(m.sql));
    }
  }
  for (const idxSql of POST_MIGRATION_INDEX_STATEMENTS) {
    alters.push(db.prepare(idxSql));
  }
  if (alters.length > 0) {
    await db.batch(alters);
  }

  schemaInitialized = true;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BYTES) {
    throw new HttpError(413, '请求体过大');
  }
  const reader = request.body?.getReader();
  if (!reader) return {};

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_JSON_BYTES) {
        await reader.cancel();
        throw new HttpError(413, '请求体过大');
      }
      chunks.push(value);
    }
  }
  if (total === 0) return {};

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(merged).trim();
  if (!text) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(400, '请求 JSON 格式无效');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, '请求体必须为对象');
  }
  return parsed as Record<string, unknown>;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateSecureToken(): string {
  const buf = new Uint8Array(24);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return new Uint8Array(digest);
}

async function sha256Hex(value: string): Promise<string> {
  return bytesToHex(await sha256Bytes(value));
}

async function timingSafeStringEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  return timingSafeEqual(hashA, hashB);
}

function generateGuestNickname(): string {
  const rand = new Uint16Array(2);
  crypto.getRandomValues(rand);
  const prefix = GUEST_PREFIXES[rand[0] % GUEST_PREFIXES.length];
  const tag = 1000 + (rand[1] % 9000);
  return `${prefix}#${tag}`;
}

function sanitizeText(raw: unknown, maxLen: number, allowNewlines = false): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (allowNewlines) {
    cleaned = cleaned.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  } else {
    cleaned = cleaned.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ');
  }
  return cleaned.trim().slice(0, maxLen);
}

function detectDeviceType(request: Request): string {
  const ua = request.headers.get('user-agent') ?? '';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'tablet';
  if (/Mobile|Android|iPhone|iPod|Windows Phone/i.test(ua)) return 'mobile';
  return 'desktop';
}

function extractRegion(request: Request): string {
  const cf = (request as Request & { cf?: Record<string, unknown> }).cf;
  if (!cf) return 'Local';
  const country = typeof cf.country === 'string' ? cf.country : '';
  const city = typeof cf.city === 'string' ? cf.city : '';
  const region = typeof cf.region === 'string' ? cf.region : '';
  if (country && city) return `${country} · ${city}`;
  if (country && region) return `${country} · ${region}`;
  if (country) return country;
  return 'Local';
}

function mapPlayerRow(row: PlayerRow, includeAdminMeta: boolean): PlayerProfile {
  const profile: PlayerProfile = {
    id: row.id,
    nickname: row.nickname,
    customName: row.custom_name === 1,
    totalScore: row.total_score,
    bestScore: row.best_score,
    playSeconds: row.play_seconds,
    gamesPlayed: row.games_played,
    wins: row.wins,
    losses: row.losses,
    movesMade: row.moves_made,
    capturesMade: row.captures_made,
    favoriteSide: isValidSide(row.favorite_side) ? row.favorite_side : 'red',
    lastDifficulty: isValidDifficulty(row.last_difficulty) ? row.last_difficulty : 'normal',
    skillRating: clampHiddenRating(Number(row.skill_rating ?? 6.0)),
    peakSkillLevel: Math.max(0, Math.min(20, Math.floor(Number(row.peak_skill_level ?? 0) || 0))),
    campaignStage: Math.max(0, Math.min(25, Math.floor(Number(row.campaign_stage ?? 0) || 0))),
    diagnosticDone: Number(row.diagnostic_done ?? 0) === 1,
    titleBadge: typeof row.title_badge === 'string' ? row.title_badge : '',
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
  if (includeAdminMeta) {
    profile.region = row.region || 'Local';
    profile.deviceType = row.device_type || 'desktop';
  }
  return profile;
}

async function isValidAdmin(request: Request, env: WorkerEnv): Promise<boolean> {
  const expected = typeof env.ADMIN_TOKEN === 'string' ? env.ADMIN_TOKEN.trim() : '';
  if (!expected) return false;
  const provided = request.headers.get('x-admin-token')?.trim() ?? '';
  if (!provided) return false;
  return timingSafeStringEqual(provided, expected);
}

async function authenticatePlayer(
  db: D1Database,
  playerId: unknown,
  playerToken: unknown,
): Promise<PlayerRow | null> {
  if (typeof playerId !== 'string' || typeof playerToken !== 'string') return null;
  if (playerId.length < 8 || playerId.length > 64 || playerToken.length < 16 || playerToken.length > 128) {
    return null;
  }
  const row = await db
    .prepare('SELECT * FROM players WHERE id = ?')
    .bind(playerId)
    .first<PlayerRow>();
  if (!row) return null;
  const tokenHash = await sha256Hex(playerToken);
  if (!(await timingSafeStringEqual(tokenHash, row.token_hash))) {
    return null;
  }
  return row;
}

async function computePlayerRank(
  db: D1Database,
  player: PlayerRow,
  sort: LeaderboardSort,
  includeAll: boolean,
): Promise<number | null> {
  if (!includeAll && player.play_seconds < 5 && player.moves_made < 1 && player.games_played < 1) {
    return null;
  }
  const filterClause = includeAll ? '1 = 1' : ACTIVE_PLAYER_WHERE;

  let aheadSql: string;
  let bindings: (string | number)[];

  if (sort === 'skill') {
    const peak = Math.floor(Number(player.peak_skill_level ?? 0) || 0);
    const stage = Math.floor(Number(player.campaign_stage ?? 0) || 0);
    aheadSql = `SELECT COUNT(*) AS ahead FROM players WHERE ${filterClause} AND (
      peak_skill_level > ?
      OR (peak_skill_level = ? AND campaign_stage > ?)
      OR (peak_skill_level = ? AND campaign_stage = ? AND total_score > ?)
      OR (peak_skill_level = ? AND campaign_stage = ? AND total_score = ? AND id < ?)
    )`;
    bindings = [
      peak,
      peak,
      stage,
      peak,
      stage,
      player.total_score,
      peak,
      stage,
      player.total_score,
      player.id,
    ];
  } else if (sort === 'time') {
    aheadSql = `SELECT COUNT(*) AS ahead FROM players WHERE ${filterClause} AND (
      play_seconds > ?
      OR (play_seconds = ? AND total_score > ?)
      OR (play_seconds = ? AND total_score = ? AND last_seen_at > ?)
      OR (play_seconds = ? AND total_score = ? AND last_seen_at = ? AND id < ?)
    )`;
    bindings = [
      player.play_seconds,
      player.play_seconds,
      player.total_score,
      player.play_seconds,
      player.total_score,
      player.last_seen_at,
      player.play_seconds,
      player.total_score,
      player.last_seen_at,
      player.id,
    ];
  } else if (sort === 'recent') {
    aheadSql = `SELECT COUNT(*) AS ahead FROM players WHERE ${filterClause} AND (
      last_seen_at > ?
      OR (last_seen_at = ? AND total_score > ?)
      OR (last_seen_at = ? AND total_score = ? AND id < ?)
    )`;
    bindings = [
      player.last_seen_at,
      player.last_seen_at,
      player.total_score,
      player.last_seen_at,
      player.total_score,
      player.id,
    ];
  } else {
    aheadSql = `SELECT COUNT(*) AS ahead FROM players WHERE ${filterClause} AND (
      total_score > ?
      OR (total_score = ? AND play_seconds > ?)
      OR (total_score = ? AND play_seconds = ? AND last_seen_at > ?)
      OR (total_score = ? AND play_seconds = ? AND last_seen_at = ? AND id < ?)
    )`;
    bindings = [
      player.total_score,
      player.total_score,
      player.play_seconds,
      player.total_score,
      player.play_seconds,
      player.last_seen_at,
      player.total_score,
      player.play_seconds,
      player.last_seen_at,
      player.id,
    ];
  }

  const res = await db.prepare(aheadSql).bind(...bindings).first<{ ahead: number }>();
  return Number(res?.ahead ?? 0) + 1;
}

async function handleSessionInit(request: Request, env: WorkerEnv): Promise<Response> {
  const body = await readJsonBody(request);
  const now = Date.now();
  const region = extractRegion(request);
  const deviceType = detectDeviceType(request);
  const side: Side = isValidSide(body.side) ? body.side : 'red';
  const difficulty: Difficulty = isValidDifficulty(body.difficulty) ? body.difficulty : 'normal';

  const existing = await authenticatePlayer(env.DB, body.playerId, body.playerToken);
  if (existing) {
    await env.DB.prepare(
      `UPDATE players
       SET last_seen_at = ?, region = ?, device_type = ?, favorite_side = ?, last_difficulty = ?
       WHERE id = ?`,
    )
      .bind(now, region, deviceType, side, difficulty, existing.id)
      .run();

    const updated: PlayerRow = {
      ...existing,
      last_seen_at: now,
      region,
      device_type: deviceType,
      favorite_side: side,
      last_difficulty: difficulty,
    };
    const myRank = await computePlayerRank(env.DB, updated, 'score', false);
    return jsonResponse({
      player: mapPlayerRow(updated, false),
      myRank,
      isNew: false,
    });
  }

  const id = crypto.randomUUID();
  const playerToken = generateSecureToken();
  const tokenHash = await sha256Hex(playerToken);
  const nickname = generateGuestNickname();

  await env.DB.prepare(
    `INSERT INTO players (
      id, token_hash, nickname, custom_name, total_score, best_score,
      play_seconds, games_played, wins, losses, moves_made, captures_made,
      favorite_side, last_difficulty, region, device_type, created_at, last_seen_at
    ) VALUES (?, ?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, tokenHash, nickname, side, difficulty, region, deviceType, now, now)
    .run();

  const created: PlayerRow = {
    id,
    token_hash: tokenHash,
    nickname,
    custom_name: 0,
    total_score: 0,
    best_score: 0,
    play_seconds: 0,
    games_played: 0,
    wins: 0,
    losses: 0,
    moves_made: 0,
    captures_made: 0,
    favorite_side: side,
    last_difficulty: difficulty,
    region,
    device_type: deviceType,
    skill_rating: 6.0,
    peak_skill_level: 0,
    campaign_stage: 0,
    diagnostic_done: 0,
    title_badge: '',
    created_at: now,
    last_seen_at: now,
  };

  return jsonResponse(
    {
      player: mapPlayerRow(created, false),
      playerToken,
      myRank: null,
      isNew: true,
    },
    201,
  );
}

async function handleHeartbeat(request: Request, env: WorkerEnv): Promise<Response> {
  const body = await readJsonBody(request);
  const player = await authenticatePlayer(env.DB, body.playerId, body.playerToken);
  if (!player) {
    return jsonResponse({ error: '无效的游客会话' }, 401);
  }

  const now = Date.now();
  const rawDeltaSec = Number(body.deltaSeconds ?? 0);
  const elapsedSec = Math.max(0, Math.floor((now - player.last_seen_at) / 1000));
  const maxAllowedSec = Math.min(60, elapsedSec + 2);
  const safeSeconds =
    Number.isFinite(rawDeltaSec) && rawDeltaSec > 0
      ? Math.max(0, Math.min(Math.floor(rawDeltaSec), maxAllowedSec))
      : 0;

  const rawMoves = Number(body.deltaMoves ?? 0);
  const safeMoves = Number.isFinite(rawMoves) ? Math.max(0, Math.min(20, Math.floor(rawMoves))) : 0;

  const rawChecks = Number(body.deltaChecks ?? 0);
  const safeChecks = Number.isFinite(rawChecks)
    ? Math.max(0, Math.min(safeMoves, Math.floor(rawChecks)))
    : 0;

  const capturedTypes: PieceType[] = Array.isArray(body.capturedTypes)
    ? body.capturedTypes.filter(isValidPieceType).slice(0, Math.min(10, safeMoves))
    : [];

  const stepScore = computeStepScore({
    moves: safeMoves,
    capturedTypes,
    checks: safeChecks,
  });

  const side: Side = isValidSide(body.side)
    ? body.side
    : isValidSide(player.favorite_side)
      ? player.favorite_side
      : 'red';
  const difficulty: Difficulty = isValidDifficulty(body.difficulty)
    ? body.difficulty
    : isValidDifficulty(player.last_difficulty)
      ? player.last_difficulty
      : 'normal';

  const nextTotalScore = player.total_score + stepScore;
  const nextPlaySeconds = player.play_seconds + safeSeconds;
  const nextMoves = player.moves_made + safeMoves;
  const nextCaptures = player.captures_made + capturedTypes.length;

  await env.DB.prepare(
    `UPDATE players
     SET play_seconds = ?,
         moves_made = ?,
         captures_made = ?,
         total_score = ?,
         favorite_side = ?,
         last_difficulty = ?,
         last_seen_at = ?
     WHERE id = ?`,
  )
    .bind(
      nextPlaySeconds,
      nextMoves,
      nextCaptures,
      nextTotalScore,
      side,
      difficulty,
      now,
      player.id,
    )
    .run();

  const updated: PlayerRow = {
    ...player,
    play_seconds: nextPlaySeconds,
    moves_made: nextMoves,
    captures_made: nextCaptures,
    total_score: nextTotalScore,
    favorite_side: side,
    last_difficulty: difficulty,
    last_seen_at: now,
  };
  const myRank = await computePlayerRank(env.DB, updated, 'score', false);

  return jsonResponse({
    player: mapPlayerRow(updated, false),
    myRank,
    scoreAdded: stepScore,
    secondsAdded: safeSeconds,
  });
}

async function handleRename(request: Request, env: WorkerEnv): Promise<Response> {
  const body = await readJsonBody(request);
  const player = await authenticatePlayer(env.DB, body.playerId, body.playerToken);
  if (!player) {
    return jsonResponse({ error: '无效的游客会话' }, 401);
  }

  const nickname = sanitizeText(body.nickname, 18, false);
  if (nickname.length < 2) {
    return jsonResponse({ error: '昵称至少需要 2 个字符' }, 400);
  }

  const now = Date.now();
  await env.DB.prepare(
    `UPDATE players SET nickname = ?, custom_name = 1, last_seen_at = ? WHERE id = ?`,
  )
    .bind(nickname, now, player.id)
    .run();

  const updated: PlayerRow = {
    ...player,
    nickname,
    custom_name: 1,
    last_seen_at: now,
  };
  const myRank = await computePlayerRank(env.DB, updated, 'score', false);
  return jsonResponse({ player: mapPlayerRow(updated, false), myRank });
}

async function handleSyncLadder(request: Request, env: WorkerEnv): Promise<Response> {
  const body = await readJsonBody(request);
  const player = await authenticatePlayer(env.DB, body.playerId, body.playerToken);
  if (!player) {
    return jsonResponse({ error: '无效的游客会话' }, 401);
  }

  const nextRating = clampHiddenRating(Number(body.skillRating ?? player.skill_rating ?? 6.0));
  const nextDiagnosticDone =
    body.diagnosticDone === true || Number(player.diagnostic_done ?? 0) === 1 ? 1 : 0;
  const now = Date.now();

  await env.DB.prepare(
    `UPDATE players
     SET skill_rating = ?, diagnostic_done = ?, last_seen_at = ?
     WHERE id = ?`,
  )
    .bind(nextRating, nextDiagnosticDone, now, player.id)
    .run();

  const updated: PlayerRow = {
    ...player,
    skill_rating: nextRating,
    diagnostic_done: nextDiagnosticDone,
    last_seen_at: now,
  };
  const myRank = await computePlayerRank(env.DB, updated, 'score', false);
  return jsonResponse({ player: mapPlayerRow(updated, false), myRank });
}

async function handleMatchFinish(request: Request, env: WorkerEnv): Promise<Response> {
  const body = await readJsonBody(request);
  const player = await authenticatePlayer(env.DB, body.playerId, body.playerToken);
  if (!player) {
    return jsonResponse({ error: '无效的游客会话' }, 401);
  }

  const matchId = sanitizeText(body.matchId, 64, false);
  if (matchId.length < 8) {
    return jsonResponse({ error: '无效的对局编号' }, 400);
  }

  const existingMatch = await env.DB.prepare('SELECT id, score_awarded FROM match_records WHERE id = ?')
    .bind(matchId)
    .first<{ id: string; score_awarded: number }>();
  if (existingMatch) {
    const myRank = await computePlayerRank(env.DB, player, 'score', false);
    return jsonResponse({
      player: mapPlayerRow(player, false),
      myRank,
      bonusAwarded: existingMatch.score_awarded,
      duplicate: true,
    });
  }

  const side: Side = isValidSide(body.side) ? body.side : 'red';
  const difficulty: Difficulty = isValidDifficulty(body.difficulty) ? body.difficulty : 'normal';
  const mode: GameMode = body.mode === 'campaign' ? 'campaign' : 'free';
  const aiLevel = isValidAiLevel(body.aiLevel)
    ? clampSkillLevel(body.aiLevel)
    : difficultyToSkillLevel(difficulty);
  const campaignStage =
    mode === 'campaign'
      ? Math.max(1, Math.min(25, Math.floor(Number(body.campaignStage ?? 1) || 1)))
      : 0;
  const result: 'win' | 'loss' = body.result === 'win' ? 'win' : 'loss';
  const reason =
    body.reason === 'checkmate' || body.reason === 'stalemate' || body.reason === 'king_captured'
      ? body.reason
      : 'checkmate';

  const turns = Math.max(1, Math.min(400, Math.floor(Number(body.turns ?? 1) || 1)));
  const playerMoves = Math.max(0, Math.min(200, Math.floor(Number(body.playerMoves ?? 0) || 0)));
  const captures = Math.max(0, Math.min(32, Math.floor(Number(body.captures ?? 0) || 0)));
  const remainingLp = Math.max(0, Math.min(5600, Math.floor(Number(body.remainingLp ?? 0) || 0)));
  const durationSeconds = Math.max(
    1,
    Math.min(7200, Math.floor(Number(body.durationSeconds ?? 1) || 1)),
  );

  // Flush any trailing un-synced steps & seconds from the finished match atomically
  const now = Date.now();
  const rawPendingSec = Number(body.pendingSeconds ?? 0);
  const elapsedSec = Math.max(0, Math.floor((now - player.last_seen_at) / 1000));
  const safePendingSec =
    Number.isFinite(rawPendingSec) && rawPendingSec > 0
      ? Math.max(0, Math.min(Math.floor(rawPendingSec), Math.min(60, elapsedSec + 2)))
      : 0;
  const safePendingMoves = Math.max(0, Math.min(20, Math.floor(Number(body.pendingMoves ?? 0) || 0)));
  const safePendingChecks = Math.max(
    0,
    Math.min(safePendingMoves, Math.floor(Number(body.pendingChecks ?? 0) || 0)),
  );
  const pendingCapturedTypes: PieceType[] = Array.isArray(body.pendingCapturedTypes)
    ? body.pendingCapturedTypes.filter(isValidPieceType).slice(0, Math.min(10, safePendingMoves))
    : [];

  const pendingStepScore = computeStepScore({
    moves: safePendingMoves,
    capturedTypes: pendingCapturedTypes,
    checks: safePendingChecks,
  });

  const finishBonus = computeMatchFinishBonus({
    result,
    difficulty,
    aiLevel,
    turns,
    playerMoves,
    remainingLp,
  });

  const rawInMatchStepScore = Math.max(0, Math.floor(Number(body.inMatchStepScore ?? 0) || 0));
  const maxPlausibleInMatch = playerMoves * 35 + captures * 150;
  const matchTotalScore = Math.min(rawInMatchStepScore, maxPlausibleInMatch) + finishBonus;

  const nextTotalScore = player.total_score + pendingStepScore + finishBonus;
  const nextBestScore = Math.max(player.best_score, matchTotalScore);
  const nextPlaySeconds = player.play_seconds + safePendingSec;
  const nextGames = player.games_played + 1;
  const nextWins = player.wins + (result === 'win' ? 1 : 0);
  const nextLosses = player.losses + (result === 'loss' ? 1 : 0);
  const nextMoves = player.moves_made + safePendingMoves;
  const nextCaptures = player.captures_made + pendingCapturedTypes.length;

  const prevPeak = Math.floor(Number(player.peak_skill_level ?? 0) || 0);
  const prevStage = Math.floor(Number(player.campaign_stage ?? 0) || 0);
  const prevRating = clampHiddenRating(Number(player.skill_rating ?? 6.0));
  const nextSkillRating =
    typeof body.skillRating === 'number' && Number.isFinite(body.skillRating)
      ? clampHiddenRating(body.skillRating)
      : prevRating;
  const nextPeakLevel = result === 'win' ? Math.max(prevPeak, aiLevel) : prevPeak;
  const nextCampaignStage =
    result === 'win' && mode === 'campaign' ? Math.max(prevStage, campaignStage) : prevStage;
  let nextTitleBadge = typeof player.title_badge === 'string' ? player.title_badge : '';
  if (result === 'win' && mode === 'campaign' && campaignStage >= 1) {
    const candidate = formatTitleBadge(campaignStage, aiLevel);
    if (
      candidate &&
      (campaignStage > prevStage ||
        (campaignStage === prevStage && aiLevel >= prevPeak) ||
        !nextTitleBadge)
    ) {
      nextTitleBadge = candidate;
    }
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO match_records (
        id, player_id, side, difficulty, result, reason,
        turns, player_moves, captures, remaining_lp,
        duration_seconds, score_awarded, mode, ai_level, campaign_stage, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      matchId,
      player.id,
      side,
      difficulty,
      result,
      reason,
      turns,
      playerMoves,
      captures,
      remainingLp,
      durationSeconds,
      finishBonus,
      mode,
      aiLevel,
      campaignStage,
      now,
    ),
    env.DB.prepare(
      `UPDATE players
       SET total_score = ?,
           best_score = ?,
           play_seconds = ?,
           games_played = ?,
           wins = ?,
           losses = ?,
           moves_made = ?,
           captures_made = ?,
           favorite_side = ?,
           last_difficulty = ?,
           skill_rating = ?,
           peak_skill_level = ?,
           campaign_stage = ?,
           title_badge = ?,
           last_seen_at = ?
       WHERE id = ?`,
    ).bind(
      nextTotalScore,
      nextBestScore,
      nextPlaySeconds,
      nextGames,
      nextWins,
      nextLosses,
      nextMoves,
      nextCaptures,
      side,
      difficulty,
      nextSkillRating,
      nextPeakLevel,
      nextCampaignStage,
      nextTitleBadge,
      now,
      player.id,
    ),
  ]);

  const updated: PlayerRow = {
    ...player,
    total_score: nextTotalScore,
    best_score: nextBestScore,
    play_seconds: nextPlaySeconds,
    games_played: nextGames,
    wins: nextWins,
    losses: nextLosses,
    moves_made: nextMoves,
    captures_made: nextCaptures,
    favorite_side: side,
    last_difficulty: difficulty,
    skill_rating: nextSkillRating,
    peak_skill_level: nextPeakLevel,
    campaign_stage: nextCampaignStage,
    title_badge: nextTitleBadge,
    last_seen_at: now,
  };
  const myRank = await computePlayerRank(env.DB, updated, 'score', false);

  return jsonResponse({
    player: mapPlayerRow(updated, false),
    myRank,
    bonusAwarded: finishBonus,
    matchTotalScore,
    duplicate: false,
  });
}

async function handleGetLeaderboard(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const rawSort = url.searchParams.get('sort');
  const sort: LeaderboardSort =
    rawSort === 'skill' || rawSort === 'time' || rawSort === 'recent' ? rawSort : 'score';
  const rawLimit = Number(url.searchParams.get('limit') ?? '50');
  const limit = Number.isFinite(rawLimit) ? Math.max(5, Math.min(100, Math.floor(rawLimit))) : 50;

  const adminMode = await isValidAdmin(request, env);
  const includeAll = adminMode && url.searchParams.get('includeAll') === '1';
  const filterClause = includeAll ? '1 = 1' : ACTIVE_PLAYER_WHERE;

  const orderBy =
    sort === 'skill'
      ? 'peak_skill_level DESC, campaign_stage DESC, total_score DESC, id ASC'
      : sort === 'time'
        ? 'play_seconds DESC, total_score DESC, last_seen_at DESC, id ASC'
        : sort === 'recent'
          ? 'last_seen_at DESC, total_score DESC, id ASC'
          : 'total_score DESC, play_seconds DESC, last_seen_at DESC, id ASC';

  const currentPlayerId = request.headers.get('x-player-id')?.trim() ?? '';

  const [listResult, countResult] = await Promise.all([
    env.DB.prepare(`SELECT * FROM players WHERE ${filterClause} ORDER BY ${orderBy} LIMIT ?`)
      .bind(limit)
      .all<PlayerRow>(),
    env.DB.prepare(`SELECT COUNT(*) AS total FROM players WHERE ${filterClause}`).first<{
      total: number;
    }>(),
  ]);

  const entries: LeaderboardEntry[] = (listResult.results ?? []).map((row, idx) => ({
    ...mapPlayerRow(row, adminMode),
    rank: idx + 1,
    isCurrentPlayer: currentPlayerId.length > 0 && row.id === currentPlayerId,
  }));

  let me: PlayerProfile | null = null;
  let myRank: number | null = null;
  if (currentPlayerId) {
    const meRow = await env.DB.prepare('SELECT * FROM players WHERE id = ?')
      .bind(currentPlayerId)
      .first<PlayerRow>();
    if (meRow) {
      me = mapPlayerRow(meRow, adminMode);
      myRank = await computePlayerRank(env.DB, meRow, sort, includeAll);
    }
  }

  let overview: AdminOverview | undefined;
  if (adminMode) {
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const [playerStats, matchStats, feedbackStats] = await Promise.all([
      env.DB.prepare(
        `SELECT
          COUNT(*) AS total_visitors,
          SUM(CASE WHEN ${ACTIVE_PLAYER_WHERE} THEN 1 ELSE 0 END) AS active_players,
          SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END) AS today_active,
          COALESCE(SUM(play_seconds), 0) AS total_play_seconds
         FROM players`,
      )
        .bind(dayAgo)
        .first<{
          total_visitors: number;
          active_players: number;
          today_active: number;
          total_play_seconds: number;
        }>(),
      env.DB.prepare('SELECT COUNT(*) AS total_matches FROM match_records').first<{
        total_matches: number;
      }>(),
      env.DB.prepare(
        `SELECT COUNT(*) AS pending_feedback
         FROM feedback_posts
         WHERE is_hidden = 0 AND author_reply IS NULL`,
      ).first<{ pending_feedback: number }>(),
    ]);

    overview = {
      totalVisitors: Number(playerStats?.total_visitors ?? 0),
      activePlayers: Number(playerStats?.active_players ?? 0),
      todayActive: Number(playerStats?.today_active ?? 0),
      totalPlaySeconds: Number(playerStats?.total_play_seconds ?? 0),
      totalMatches: Number(matchStats?.total_matches ?? 0),
      pendingFeedback: Number(feedbackStats?.pending_feedback ?? 0),
    };
  }

  const response: LeaderboardResponse = {
    sort,
    entries,
    totalCount: Number(countResult?.total ?? entries.length),
    myRank,
    me,
    adminMode,
    overview,
  };
  return jsonResponse(response);
}

function parseFeedbackContext(raw: string): FeedbackContext {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as FeedbackContext;
    }
  } catch {
    // Ignore malformed legacy context JSON
  }
  return {};
}

async function handleGetFeedback(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const rawCategory = url.searchParams.get('category') ?? 'all';
  const categoryFilter =
    rawCategory === 'chat' || rawCategory === 'suggestion' || rawCategory === 'bug'
      ? rawCategory
      : 'all';
  const rawLimit = Number(url.searchParams.get('limit') ?? '50');
  const limit = Number.isFinite(rawLimit) ? Math.max(5, Math.min(100, Math.floor(rawLimit))) : 50;

  const adminMode = await isValidAdmin(request, env);
  const includeHidden = adminMode && url.searchParams.get('includeHidden') === '1';

  const authedPlayer = await authenticatePlayer(
    env.DB,
    request.headers.get('x-player-id'),
    request.headers.get('x-player-token'),
  );

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (!includeHidden) {
    conditions.push('f.is_hidden = 0');
  }
  if (!adminMode) {
    if (authedPlayer) {
      conditions.push('(f.is_private = 0 OR f.player_id = ?)');
      params.push(authedPlayer.id);
    } else {
      conditions.push('f.is_private = 0');
    }
  }
  if (categoryFilter !== 'all') {
    conditions.push('f.category = ?');
    params.push(categoryFilter);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit);

  const rows = await env.DB.prepare(
    `SELECT
      f.*,
      p.nickname AS latest_nickname,
      p.region AS player_region,
      p.device_type AS player_device
     FROM feedback_posts f
     LEFT JOIN players p ON p.id = f.player_id
     ${whereClause}
     ORDER BY f.created_at DESC
     LIMIT ?`,
  )
    .bind(...params)
    .all<FeedbackRow>();

  const posts: FeedbackPost[] = (rows.results ?? []).map((row) => {
    const category: FeedbackCategory =
      row.category === 'suggestion' || row.category === 'bug' ? row.category : 'chat';
    const post: FeedbackPost = {
      id: row.id,
      playerId: row.player_id,
      nickname: row.latest_nickname || row.nickname_snapshot,
      playerScore: row.player_score_snapshot,
      playerSeconds: row.player_seconds_snapshot,
      category,
      isPrivate: row.is_private === 1,
      content: row.content,
      context: parseFeedbackContext(row.context_json),
      authorReply: row.author_reply,
      repliedAt: row.replied_at,
      isHidden: row.is_hidden === 1,
      createdAt: row.created_at,
      isOwn: authedPlayer !== null && row.player_id === authedPlayer.id,
    };
    if (adminMode) {
      post.region = row.player_region || 'Local';
      post.deviceType = row.player_device || 'desktop';
    }
    return post;
  });

  const payload: FeedbackListResponse = { posts, adminMode };
  return jsonResponse(payload);
}

async function handleCreateFeedback(request: Request, env: WorkerEnv): Promise<Response> {
  const body = await readJsonBody(request);
  // Honeypot field for simple spam bots
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return jsonResponse({ ok: true }, 201);
  }

  const player = await authenticatePlayer(env.DB, body.playerId, body.playerToken);
  if (!player) {
    return jsonResponse({ error: '请先刷新初始化游客身份' }, 401);
  }

  const category: FeedbackCategory =
    body.category === 'suggestion' || body.category === 'bug' ? body.category : 'chat';
  const isPrivate = category === 'chat' ? 0 : body.isPrivate === true ? 1 : 0;
  const content = sanitizeText(body.content, 500, true);

  if (content.length < 2) {
    return jsonResponse({ error: '留言内容至少需要 2 个字' }, 400);
  }

  const now = Date.now();
  // Lightweight per-player rate limiting
  const recentCheck = await env.DB.prepare(
    `SELECT
      MAX(created_at) AS latest_at,
      COUNT(*) AS recent_count
     FROM feedback_posts
     WHERE player_id = ? AND created_at >= ?`,
  )
    .bind(player.id, now - 10 * 60 * 1000)
    .first<{ latest_at: number | null; recent_count: number }>();

  if (recentCheck?.latest_at && now - recentCheck.latest_at < 15 * 1000) {
    return jsonResponse({ error: '发言太快了，请 15 秒后再试' }, 429);
  }
  if (Number(recentCheck?.recent_count ?? 0) >= 6) {
    return jsonResponse({ error: '10 分钟内最多提交 6 条留言或建议' }, 429);
  }

  const rawCtx =
    body.context && typeof body.context === 'object' && !Array.isArray(body.context)
      ? (body.context as Record<string, unknown>)
      : {};
  const context: FeedbackContext = {
    device: detectDeviceType(request),
    viewport: sanitizeText(rawCtx.viewport, 24, false) || undefined,
    difficulty: isValidDifficulty(rawCtx.difficulty) ? rawCtx.difficulty : undefined,
    mode: rawCtx.mode === 'campaign' || rawCtx.mode === 'free' ? rawCtx.mode : undefined,
    aiLevel: isValidAiLevel(rawCtx.aiLevel) ? clampSkillLevel(rawCtx.aiLevel) : undefined,
    side: isValidSide(rawCtx.side) ? rawCtx.side : undefined,
    turnCount:
      typeof rawCtx.turnCount === 'number' && Number.isFinite(rawCtx.turnCount)
        ? Math.max(0, Math.min(999, Math.floor(rawCtx.turnCount)))
        : undefined,
    phase:
      rawCtx.phase === 'title' ||
      rawCtx.phase === 'diagnostic' ||
      rawCtx.phase === 'playing' ||
      rawCtx.phase === 'paused' ||
      rawCtx.phase === 'gameover'
        ? rawCtx.phase
        : undefined,
    appVersion: sanitizeText(rawCtx.appVersion, 20, false) || undefined,
  };

  const insertRes = await env.DB.prepare(
    `INSERT INTO feedback_posts (
      player_id, nickname_snapshot, player_score_snapshot, player_seconds_snapshot,
      category, is_private, content, context_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      player.id,
      player.nickname,
      player.total_score,
      player.play_seconds,
      category,
      isPrivate,
      content,
      JSON.stringify(context),
      now,
    )
    .run();

  const post: FeedbackPost = {
    id: Number(insertRes.meta.last_row_id ?? 0),
    playerId: player.id,
    nickname: player.nickname,
    playerScore: player.total_score,
    playerSeconds: player.play_seconds,
    category,
    isPrivate: isPrivate === 1,
    content,
    context,
    authorReply: null,
    repliedAt: null,
    isHidden: false,
    createdAt: now,
    isOwn: true,
  };

  return jsonResponse({ post }, 201);
}

async function handleAdminVerify(request: Request, env: WorkerEnv): Promise<Response> {
  const expected = typeof env.ADMIN_TOKEN === 'string' ? env.ADMIN_TOKEN.trim() : '';
  if (!expected) {
    return jsonResponse({ error: '服务端尚未配置 ADMIN_TOKEN 密钥' }, 503);
  }
  const ok = await isValidAdmin(request, env);
  if (!ok) {
    return jsonResponse({ error: '作者口令不正确' }, 401);
  }
  return jsonResponse({ ok: true });
}

async function handleAdminReply(
  request: Request,
  env: WorkerEnv,
  postId: number,
): Promise<Response> {
  if (!(await isValidAdmin(request, env))) {
    return jsonResponse({ error: '需要作者权限' }, 401);
  }
  const body = await readJsonBody(request);
  const reply = sanitizeText(body.reply, 500, true);
  const now = reply.length > 0 ? Date.now() : null;

  await env.DB.prepare(
    `UPDATE feedback_posts SET author_reply = ?, replied_at = ? WHERE id = ?`,
  )
    .bind(reply.length > 0 ? reply : null, now, postId)
    .run();

  return jsonResponse({
    ok: true,
    id: postId,
    authorReply: reply.length > 0 ? reply : null,
    repliedAt: now,
  });
}

async function handleAdminVisibility(
  request: Request,
  env: WorkerEnv,
  postId: number,
): Promise<Response> {
  if (!(await isValidAdmin(request, env))) {
    return jsonResponse({ error: '需要作者权限' }, 401);
  }
  const body = await readJsonBody(request);
  const hidden = body.hidden === true ? 1 : 0;

  await env.DB.prepare('UPDATE feedback_posts SET is_hidden = ? WHERE id = ?')
    .bind(hidden, postId)
    .run();

  return jsonResponse({ ok: true, id: postId, isHidden: hidden === 1 });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      await ensureSchema(env.DB);

      const { pathname } = url;
      const method = request.method.toUpperCase();

      if (pathname === '/api/session/init' && method === 'POST') {
        return await handleSessionInit(request, env);
      }
      if (pathname === '/api/session/heartbeat' && method === 'POST') {
        return await handleHeartbeat(request, env);
      }
      if (pathname === '/api/profile/rename' && method === 'POST') {
        return await handleRename(request, env);
      }
      if (pathname === '/api/profile/ladder' && method === 'POST') {
        return await handleSyncLadder(request, env);
      }
      if (pathname === '/api/match/finish' && method === 'POST') {
        return await handleMatchFinish(request, env);
      }
      if (pathname === '/api/leaderboard' && method === 'GET') {
        return await handleGetLeaderboard(request, env);
      }
      if (pathname === '/api/feedback' && method === 'GET') {
        return await handleGetFeedback(request, env);
      }
      if (pathname === '/api/feedback' && method === 'POST') {
        return await handleCreateFeedback(request, env);
      }
      if (pathname === '/api/admin/verify' && method === 'POST') {
        return await handleAdminVerify(request, env);
      }

      const replyMatch = /^\/api\/admin\/feedback\/(\d+)\/reply$/.exec(pathname);
      if (replyMatch && method === 'POST') {
        return await handleAdminReply(request, env, Number(replyMatch[1]));
      }

      const visMatch = /^\/api\/admin\/feedback\/(\d+)\/visibility$/.exec(pathname);
      if (visMatch && method === 'POST') {
        return await handleAdminVisibility(request, env, Number(visMatch[1]));
      }

      return jsonResponse({ error: 'Not Found' }, 404);
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse({ error: error.message }, error.status);
      }
      console.error(
        JSON.stringify({
          event: 'worker_api_error',
          path: url.pathname,
          method: request.method,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      return jsonResponse({ error: '服务器处理失败，请稍后重试' }, 500);
    }
  },
};
