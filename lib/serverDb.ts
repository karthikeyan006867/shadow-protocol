import { neon } from '@neondatabase/serverless';

export interface StoredProfile {
  uid: string;
  username: string;
  email: string;
  isGuest: boolean;
  avatar: 'ghost' | 'cipher' | 'spectre' | 'warden';
  cosmeticSuit: 'cyan' | 'cobalt' | 'violet' | 'amber';
  level: number;
  experience: number;
  campaignProgress: number;
  completedMissions: string[];
  missionBestTimes: Record<string, number>;
  missionStars: Record<string, number>;
  totalMatches: number;
  wins: number;
  losses: number;
  totalPlayTime: number;
  achievements: string[];
  settings: Record<string, unknown>;
  createdAt: string;
  lastLogin: string;
  weeklyScore: number;
}

export interface StoredMatch {
  id: string;
  roomId: string;
  participantUids: string[];
  participants: Array<{ uid: string; username: string; role?: 'OPERATIVE' | 'DECOY' }>;
  winner: 'OPERATIVE' | 'DECOY';
  duration: number;
  completedAt: string;
  gameMode: 'CAMPAIGN' | 'MULTIPLAYER';
}

export interface StoredFriend {
  id: string;
  users: string[];
  requesterId: string;
  recipientId: string;
  requesterName: string;
  recipientName: string;
  status: 'pending' | 'accepted';
  roomInviteCode: string;
}

export interface ServerPlayer {
  uid: string;
  username: string;
  avatar: 'ghost' | 'cipher' | 'spectre' | 'warden';
  ready: boolean;
  objectivesDone: number;
  votedFor: string;
  status: 'connected' | 'disconnected' | 'eliminated';
}

export interface ServerChat {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export type ServerSecurityTier = 'HIGH_SEC' | 'BLACK_SITE' | 'LOCKDOWN' | 'APEX';
export type ServerSabotageType = 'NONE' | 'CAMERA_OVERDRIVE' | 'LASER_LOCKDOWN' | 'SIGNAL_JAM';

export interface ServerSurveillanceEvent {
  id: string;
  message: string;
  severity: 'info' | 'warn' | 'danger' | 'success';
  at: string;
}

export interface ServerSurveillance {
  securityTier: ServerSecurityTier;
  surveillanceLevel: number;
  camerasTotal: number;
  camerasActive: number;
  tasksRequired: number;
  decoysCount: number;
  sabotageActive: ServerSabotageType;
  sabotageEndsAt: number;
  sweepActive: boolean;
  sweepEndsAt: number;
  nextSweepAt: number;
  jammedUntil: number;
  lastTickAt: number;
  cooldowns: Record<string, number>;
  events: ServerSurveillanceEvent[];
  winReason?: string;
}

export interface ServerLivePlayer {
  uid: string;
  username: string;
  avatar: 'ghost' | 'cipher' | 'spectre' | 'warden';
  suitColor: 'cyan' | 'cobalt' | 'violet' | 'amber';
  x: number;
  z: number;
  yaw: number;
  hp: number;
  state: 'IDLE' | 'WALKING' | 'RUNNING' | 'INTERACTING' | 'DETECTED' | 'DISABLED' | 'COMPLETED';
  crouching: boolean;
  updatedAt: number;
}

export interface ServerPulseEvent {
  id: string;
  senderUid: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  hitKind: 'none' | 'bot' | 'player';
  createdAt: number;
}

export interface ServerLiveState {
  players: Record<string, ServerLivePlayer>;
  completedTaskIds: string[];
  taskCompletions: Record<string, { byUid: string; byName: string; zone: 'EASY' | 'MEDIUM' | 'HARD'; at: number }>;
  stunnedBots: Record<string, number>;
  recentPulses: ServerPulseEvent[];
  zoneRadiusFactor: number; // 1.0 -> 0.48 shrinking cyber perimeter
  zoneCenterNormX: number; // 0.5
  zoneCenterNormZ: number; // 0.5
  arenaSeed: string;
}

export interface ServerRoom {
  id: string;
  hostId: string;
  roomCode: string;
  visibility: 'public' | 'private' | 'friends';
  maxPlayers: number;
  status: 'waiting' | 'active' | 'voting' | 'finished';
  phase: 'lobby' | 'objectives' | 'discussion' | 'results';
  mapId: string;
  durationMinutes: number;
  winner: 'NONE' | 'OPERATIVE' | 'DECOY';
  players: ServerPlayer[];
  privateRoles: Record<string, 'OPERATIVE' | 'DECOY'>;
  chat: ServerChat[];
  surveillance?: ServerSurveillance;
  liveState?: ServerLiveState;
  expiresAt: number;
}

// In-memory fallback for local preview when DATABASE_URL is not configured
const memProfiles = new Map<string, StoredProfile>();
const memMatches: StoredMatch[] = [];
const memFriends = new Map<string, StoredFriend>();
const memRooms = new Map<string, ServerRoom>();

function getDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ''
  ).trim();
}

export function isNeonConfigured(): boolean {
  return Boolean(getDatabaseUrl());
}

let cachedSql: ReturnType<typeof neon> | null = null;
let cachedUrl = '';
let schemaPromise: Promise<void> | null = null;

function getSql() {
  const url = getDatabaseUrl();
  if (!url) return null;
  if (!cachedSql || cachedUrl !== url) {
    cachedSql = neon(url);
    cachedUrl = url;
    schemaPromise = null;
  }
  return cachedSql;
}

async function ensureSchema() {
  const sql = getSql();
  if (!sql) return null;
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS sp_profiles (
          uid TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          email TEXT NOT NULL DEFAULT '',
          avatar TEXT NOT NULL DEFAULT 'ghost',
          cosmetic_suit TEXT NOT NULL DEFAULT 'cyan',
          level INTEGER NOT NULL DEFAULT 1,
          experience INTEGER NOT NULL DEFAULT 0,
          campaign_progress INTEGER NOT NULL DEFAULT 0,
          completed_missions JSONB NOT NULL DEFAULT '[]'::jsonb,
          mission_best_times JSONB NOT NULL DEFAULT '{}'::jsonb,
          mission_stars JSONB NOT NULL DEFAULT '{}'::jsonb,
          total_matches INTEGER NOT NULL DEFAULT 0,
          wins INTEGER NOT NULL DEFAULT 0,
          losses INTEGER NOT NULL DEFAULT 0,
          total_play_time INTEGER NOT NULL DEFAULT 0,
          achievements JSONB NOT NULL DEFAULT '[]'::jsonb,
          settings JSONB NOT NULL DEFAULT '{}'::jsonb,
          weekly_score INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_login TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sp_profiles_experience ON sp_profiles (experience DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sp_profiles_weekly ON sp_profiles (weekly_score DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sp_profiles_campaign ON sp_profiles (campaign_progress DESC, experience DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sp_matches (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL,
          participant_uids JSONB NOT NULL DEFAULT '[]'::jsonb,
          participants JSONB NOT NULL DEFAULT '[]'::jsonb,
          winner TEXT NOT NULL,
          duration INTEGER NOT NULL,
          completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          game_mode TEXT NOT NULL
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sp_matches_completed_at ON sp_matches (completed_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sp_friendships (
          id TEXT PRIMARY KEY,
          users JSONB NOT NULL DEFAULT '[]'::jsonb,
          requester_id TEXT NOT NULL,
          recipient_id TEXT NOT NULL,
          requester_name TEXT NOT NULL,
          recipient_name TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          room_invite_code TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sp_rooms (
          id TEXT PRIMARY KEY,
          host_id TEXT NOT NULL,
          room_code TEXT NOT NULL UNIQUE,
          visibility TEXT NOT NULL DEFAULT 'public',
          max_players INTEGER NOT NULL DEFAULT 6,
          status TEXT NOT NULL DEFAULT 'waiting',
          phase TEXT NOT NULL DEFAULT 'lobby',
          map_id TEXT NOT NULL DEFAULT 'mission-03',
          duration_minutes INTEGER NOT NULL DEFAULT 6,
          winner TEXT NOT NULL DEFAULT 'NONE',
          players JSONB NOT NULL DEFAULT '[]'::jsonb,
          private_roles JSONB NOT NULL DEFAULT '{}'::jsonb,
          chat JSONB NOT NULL DEFAULT '[]'::jsonb,
          surveillance JSONB NOT NULL DEFAULT '{}'::jsonb,
          live_state JSONB NOT NULL DEFAULT '{}'::jsonb,
          expires_at BIGINT NOT NULL
        )
      `;
      await sql`
        ALTER TABLE sp_rooms ADD COLUMN IF NOT EXISTS surveillance JSONB NOT NULL DEFAULT '{}'::jsonb
      `;
      await sql`
        ALTER TABLE sp_rooms ADD COLUMN IF NOT EXISTS live_state JSONB NOT NULL DEFAULT '{}'::jsonb
      `;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
  return sql;
}

function parseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function mapProfileRow(row: Record<string, unknown>): StoredProfile {
  return {
    uid: String(row.uid),
    username: String(row.username),
    email: String(row.email ?? ''),
    isGuest: false,
    avatar: (['ghost', 'cipher', 'spectre', 'warden'].includes(String(row.avatar))
      ? String(row.avatar)
      : 'ghost') as StoredProfile['avatar'],
    cosmeticSuit: (['cyan', 'cobalt', 'violet', 'amber'].includes(String(row.cosmetic_suit))
      ? String(row.cosmetic_suit)
      : 'cyan') as StoredProfile['cosmeticSuit'],
    level: Number(row.level ?? 1),
    experience: Number(row.experience ?? 0),
    campaignProgress: Number(row.campaign_progress ?? 0),
    completedMissions: parseJson<string[]>(row.completed_missions, []),
    missionBestTimes: parseJson<Record<string, number>>(row.mission_best_times, {}),
    missionStars: parseJson<Record<string, number>>(row.mission_stars, {}),
    totalMatches: Number(row.total_matches ?? 0),
    wins: Number(row.wins ?? 0),
    losses: Number(row.losses ?? 0),
    totalPlayTime: Number(row.total_play_time ?? 0),
    achievements: parseJson<string[]>(row.achievements, []),
    settings: parseJson<Record<string, unknown>>(row.settings, {}),
    weeklyScore: Number(row.weekly_score ?? 0),
    createdAt: new Date(String(row.created_at ?? Date.now())).toISOString(),
    lastLogin: new Date(String(row.last_login ?? Date.now())).toISOString(),
  };
}

function mapMatchRow(row: Record<string, unknown>): StoredMatch {
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    participantUids: parseJson<string[]>(row.participant_uids, []),
    participants: parseJson<StoredMatch['participants']>(row.participants, []),
    winner: row.winner === 'DECOY' ? 'DECOY' : 'OPERATIVE',
    duration: Number(row.duration ?? 0),
    completedAt: new Date(String(row.completed_at ?? Date.now())).toISOString(),
    gameMode: row.game_mode === 'MULTIPLAYER' ? 'MULTIPLAYER' : 'CAMPAIGN',
  };
}

function mapFriendRow(row: Record<string, unknown>): StoredFriend {
  return {
    id: String(row.id),
    users: parseJson<string[]>(row.users, []),
    requesterId: String(row.requester_id),
    recipientId: String(row.recipient_id),
    requesterName: String(row.requester_name),
    recipientName: String(row.recipient_name),
    status: row.status === 'accepted' ? 'accepted' : 'pending',
    roomInviteCode: String(row.room_invite_code ?? ''),
  };
}

function mapRoomRow(row: Record<string, unknown>): ServerRoom {
  const rawSurv = parseJson<Record<string, unknown>>(row.surveillance, {});
  const surveillance =
    rawSurv && typeof rawSurv === 'object' && typeof rawSurv.securityTier === 'string'
      ? (rawSurv as unknown as ServerSurveillance)
      : undefined;
  const rawLive = parseJson<Record<string, unknown>>(row.live_state, {});
  const liveState =
    rawLive && typeof rawLive === 'object' && rawLive.players && typeof rawLive.players === 'object'
      ? (rawLive as unknown as ServerLiveState)
      : undefined;
  return {
    id: String(row.id),
    hostId: String(row.host_id),
    roomCode: String(row.room_code),
    visibility: (['public', 'private', 'friends'].includes(String(row.visibility))
      ? String(row.visibility)
      : 'public') as ServerRoom['visibility'],
    maxPlayers: Number(row.max_players ?? 6),
    status: (['waiting', 'active', 'voting', 'finished'].includes(String(row.status))
      ? String(row.status)
      : 'waiting') as ServerRoom['status'],
    phase: (['lobby', 'objectives', 'discussion', 'results'].includes(String(row.phase))
      ? String(row.phase)
      : 'lobby') as ServerRoom['phase'],
    mapId: String(row.map_id ?? 'mission-03'),
    durationMinutes: Number(row.duration_minutes ?? 6),
    winner: (['NONE', 'OPERATIVE', 'DECOY'].includes(String(row.winner))
      ? String(row.winner)
      : 'NONE') as ServerRoom['winner'],
    players: parseJson<ServerPlayer[]>(row.players, []),
    privateRoles: parseJson<Record<string, 'OPERATIVE' | 'DECOY'>>(row.private_roles, {}),
    chat: parseJson<ServerChat[]>(row.chat, []),
    surveillance,
    liveState,
    expiresAt: Number(row.expires_at ?? Date.now() + 3600_000),
  };
}

export function sanitizeUsername(raw: unknown, fallback = 'Operative'): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 24);
  return clean.length >= 2 ? clean : fallback;
}

export async function upsertProfileOnLogin(
  uid: string,
  input: { username?: unknown; email?: unknown; settings?: unknown }
): Promise<StoredProfile> {
  const safeName = sanitizeUsername(input.username, 'Operative');
  const email = typeof input.email === 'string' ? input.email.slice(0, 254) : '';
  const settings =
    typeof input.settings === 'object' && input.settings
      ? (input.settings as Record<string, unknown>)
      : {};

  const sql = await ensureSchema();
  if (!sql) {
    const existing = memProfiles.get(uid);
    if (existing) {
      existing.lastLogin = new Date().toISOString();
      return existing;
    }
    const now = new Date().toISOString();
    const created: StoredProfile = {
      uid,
      username: safeName,
      email,
      isGuest: false,
      avatar: 'ghost',
      cosmeticSuit: 'cyan',
      level: 1,
      experience: 0,
      campaignProgress: 0,
      completedMissions: [],
      missionBestTimes: {},
      missionStars: {},
      totalMatches: 0,
      wins: 0,
      losses: 0,
      totalPlayTime: 0,
      achievements: [],
      settings,
      weeklyScore: 0,
      createdAt: now,
      lastLogin: now,
    };
    memProfiles.set(uid, created);
    return created;
  }

  const existingRows = (await sql`
    SELECT * FROM sp_profiles WHERE uid = ${uid} LIMIT 1
  `) as Record<string, unknown>[];

  if (existingRows.length > 0) {
    const updatedRows = (await sql`
      UPDATE sp_profiles
      SET last_login = NOW(),
          email = CASE WHEN ${email} <> '' THEN ${email} ELSE email END
      WHERE uid = ${uid}
      RETURNING *
    `) as Record<string, unknown>[];
    return mapProfileRow(updatedRows[0]);
  }

  const insertedRows = (await sql`
    INSERT INTO sp_profiles (uid, username, email, settings)
    VALUES (${uid}, ${safeName}, ${email}, ${JSON.stringify(settings)}::jsonb)
    ON CONFLICT (uid) DO UPDATE SET last_login = NOW()
    RETURNING *
  `) as Record<string, unknown>[];

  return mapProfileRow(insertedRows[0]);
}

export async function updateProfileAppearance(
  uid: string,
  updates: {
    username?: unknown;
    avatar?: unknown;
    cosmeticSuit?: unknown;
    settings?: unknown;
  }
): Promise<StoredProfile | null> {
  const sql = await ensureSchema();
  if (!sql) {
    const profile = memProfiles.get(uid);
    if (!profile) return null;
    if (typeof updates.username === 'string') {
      const clean = updates.username.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 24);
      if (clean.length >= 2) profile.username = clean;
    }
    if (['ghost', 'cipher', 'spectre', 'warden'].includes(String(updates.avatar))) {
      profile.avatar = updates.avatar as StoredProfile['avatar'];
    }
    if (['cyan', 'cobalt', 'violet', 'amber'].includes(String(updates.cosmeticSuit))) {
      profile.cosmeticSuit = updates.cosmeticSuit as StoredProfile['cosmeticSuit'];
    }
    if (typeof updates.settings === 'object' && updates.settings) {
      profile.settings = { ...profile.settings, ...(updates.settings as Record<string, unknown>) };
    }
    profile.lastLogin = new Date().toISOString();
    return profile;
  }

  const currentRows = (await sql`
    SELECT * FROM sp_profiles WHERE uid = ${uid} LIMIT 1
  `) as Record<string, unknown>[];
  if (currentRows.length === 0) return null;
  const current = mapProfileRow(currentRows[0]);

  const nextUsername =
    typeof updates.username === 'string'
      ? sanitizeUsername(updates.username, current.username)
      : current.username;
  const nextAvatar = ['ghost', 'cipher', 'spectre', 'warden'].includes(String(updates.avatar))
    ? String(updates.avatar)
    : current.avatar;
  const nextSuit = ['cyan', 'cobalt', 'violet', 'amber'].includes(String(updates.cosmeticSuit))
    ? String(updates.cosmeticSuit)
    : current.cosmeticSuit;
  const nextSettings =
    typeof updates.settings === 'object' && updates.settings
      ? { ...current.settings, ...(updates.settings as Record<string, unknown>) }
      : current.settings;

  const updatedRows = (await sql`
    UPDATE sp_profiles
    SET username = ${nextUsername},
        avatar = ${nextAvatar},
        cosmetic_suit = ${nextSuit},
        settings = ${JSON.stringify(nextSettings)}::jsonb,
        last_login = NOW()
    WHERE uid = ${uid}
    RETURNING *
  `) as Record<string, unknown>[];

  return mapProfileRow(updatedRows[0]);
}

export async function recordMissionForProfile(
  uid: string,
  input: {
    missionId?: unknown;
    success?: unknown;
    elapsedSec?: unknown;
    stars?: unknown;
    xpEarned?: unknown;
    newAchievements?: unknown;
  }
): Promise<StoredProfile | null> {
  const rawMissionId = typeof input.missionId === 'string' ? input.missionId.trim().slice(0, 40) : '';
  const missionMatch = /^mission-(\d{2,3})$/.exec(rawMissionId);
  const parsedMissionNum = missionMatch ? Number(missionMatch[1]) : 0;
  const missionId =
    parsedMissionNum >= 1 && parsedMissionNum <= 100
      ? `mission-${String(parsedMissionNum).padStart(2, '0')}`
      : '';
  const success = Boolean(input.success);
  const elapsedSec = Math.max(1, Math.min(7200, Math.round(Number(input.elapsedSec || 30))));
  const stars = Math.max(0, Math.min(3, Math.round(Number(input.stars || 0))));
  const xpEarned = Math.max(0, Math.min(2500, Math.round(Number(input.xpEarned || 0))));
  const incomingAch = Array.isArray(input.newAchievements)
    ? input.newAchievements.filter((a): a is string => typeof a === 'string').slice(0, 15)
    : [];

  const applyOutcome = (profile: StoredProfile): StoredProfile => {
    const nextExp = profile.experience + xpEarned;
    const nextWeekly = profile.weeklyScore + xpEarned;
    const nextLevel = Math.min(250, Math.floor(nextExp / 350) + 1);
    let nextCompleted = [...profile.completedMissions];
    const nextBestTimes = { ...profile.missionBestTimes };
    const nextStars = { ...profile.missionStars };

    if (success && missionId) {
      if (!nextCompleted.includes(missionId)) {
        nextCompleted = [...nextCompleted, missionId].slice(0, 100);
      }
      const prevBest = nextBestTimes[missionId];
      nextBestTimes[missionId] = prevBest ? Math.min(prevBest, elapsedSec) : elapsedSec;
      nextStars[missionId] = Math.max(nextStars[missionId] ?? 0, stars);
    }

    const nextAchievements = Array.from(new Set([...profile.achievements, ...incomingAch])).slice(0, 50);
    const nextCampaignProgress = Math.min(
      100,
      Math.max(profile.campaignProgress, nextCompleted.length, success ? parsedMissionNum : 0)
    );

    return {
      ...profile,
      experience: nextExp,
      weeklyScore: nextWeekly,
      level: nextLevel,
      totalMatches: profile.totalMatches + 1,
      wins: profile.wins + (success ? 1 : 0),
      losses: profile.losses + (success ? 0 : 1),
      completedMissions: nextCompleted,
      campaignProgress: nextCampaignProgress,
      missionBestTimes: nextBestTimes,
      missionStars: nextStars,
      totalPlayTime: profile.totalPlayTime + elapsedSec,
      achievements: nextAchievements,
      lastLogin: new Date().toISOString(),
    };
  };

  const matchId = `match_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const sql = await ensureSchema();

  if (!sql) {
    const current = memProfiles.get(uid);
    if (!current) return null;
    const updated = applyOutcome(current);
    memProfiles.set(uid, updated);
    memMatches.unshift({
      id: matchId,
      roomId: `campaign_${missionId}`,
      participantUids: [uid],
      participants: [{ uid, username: updated.username }],
      winner: success ? 'OPERATIVE' : 'DECOY',
      duration: elapsedSec,
      completedAt: new Date().toISOString(),
      gameMode: 'CAMPAIGN',
    });
    return updated;
  }

  let currentRows = (await sql`
    SELECT * FROM sp_profiles WHERE uid = ${uid} LIMIT 1
  `) as Record<string, unknown>[];
  if (currentRows.length === 0) {
    // Auto-initialize profile cleanly if first API call hits mission completion directly
    await upsertProfileOnLogin(uid, {});
    currentRows = (await sql`
      SELECT * FROM sp_profiles WHERE uid = ${uid} LIMIT 1
    `) as Record<string, unknown>[];
  }
  const updated = applyOutcome(mapProfileRow(currentRows[0]));

  const savedRows = (await sql`
    UPDATE sp_profiles
    SET experience = ${updated.experience},
        weekly_score = ${updated.weeklyScore},
        level = ${updated.level},
        total_matches = ${updated.totalMatches},
        wins = ${updated.wins},
        losses = ${updated.losses},
        completed_missions = ${JSON.stringify(updated.completedMissions)}::jsonb,
        campaign_progress = ${updated.campaignProgress},
        mission_best_times = ${JSON.stringify(updated.missionBestTimes)}::jsonb,
        mission_stars = ${JSON.stringify(updated.missionStars)}::jsonb,
        total_play_time = ${updated.totalPlayTime},
        achievements = ${JSON.stringify(updated.achievements)}::jsonb,
        last_login = NOW()
    WHERE uid = ${uid}
    RETURNING *
  `) as Record<string, unknown>[];

  await sql`
    INSERT INTO sp_matches (id, room_id, participant_uids, participants, winner, duration, game_mode)
    VALUES (
      ${matchId},
      ${`campaign_${missionId}`},
      ${JSON.stringify([uid])}::jsonb,
      ${JSON.stringify([{ uid, username: updated.username }])}::jsonb,
      ${success ? 'OPERATIVE' : 'DECOY'},
      ${elapsedSec},
      'CAMPAIGN'
    )
  `;

  return mapProfileRow(savedRows[0]);
}

export async function getLeaderboardPage(
  mode: string,
  page: number,
  pageSize: number
): Promise<{
  entries: Array<{
    uid: string;
    username: string;
    avatar: StoredProfile['avatar'];
    level: number;
    score: number;
    weeklyScore: number;
    missionsCompleted: number;
    wins: number;
  }>;
  hasMore: boolean;
}> {
  const safePage = Math.max(0, Math.floor(page));
  const safeLimit = Math.max(1, Math.min(25, Math.floor(pageSize)));
  const offset = safePage * safeLimit;
  const fetchLimit = safeLimit + 1;

  const sql = await ensureSchema();
  if (!sql) {
    const list = Array.from(memProfiles.values()).map((p) => ({
      uid: p.uid,
      username: p.username,
      avatar: p.avatar,
      level: p.level,
      score: p.experience,
      weeklyScore: p.weeklyScore,
      missionsCompleted: p.completedMissions.length,
      wins: p.wins,
    }));
    list.sort((a, b) => {
      if (mode === 'weekly') return b.weeklyScore - a.weeklyScore;
      if (mode === 'campaign') return b.missionsCompleted - a.missionsCompleted || b.score - a.score;
      return b.score - a.score;
    });
    const entries = list.slice(offset, offset + safeLimit);
    return { entries, hasMore: offset + safeLimit < list.length };
  }

  let rows: Record<string, unknown>[];
  if (mode === 'weekly') {
    rows = (await sql`
      SELECT uid, username, avatar, level, experience, weekly_score, campaign_progress, wins
      FROM sp_profiles
      ORDER BY weekly_score DESC, experience DESC
      LIMIT ${fetchLimit} OFFSET ${offset}
    `) as Record<string, unknown>[];
  } else if (mode === 'campaign') {
    rows = (await sql`
      SELECT uid, username, avatar, level, experience, weekly_score, campaign_progress, wins
      FROM sp_profiles
      ORDER BY campaign_progress DESC, experience DESC
      LIMIT ${fetchLimit} OFFSET ${offset}
    `) as Record<string, unknown>[];
  } else {
    rows = (await sql`
      SELECT uid, username, avatar, level, experience, weekly_score, campaign_progress, wins
      FROM sp_profiles
      ORDER BY experience DESC, wins DESC
      LIMIT ${fetchLimit} OFFSET ${offset}
    `) as Record<string, unknown>[];
  }

  const hasMore = rows.length > safeLimit;
  const sliced = rows.slice(0, safeLimit).map((r) => ({
    uid: String(r.uid),
    username: String(r.username),
    avatar: (['ghost', 'cipher', 'spectre', 'warden'].includes(String(r.avatar))
      ? String(r.avatar)
      : 'ghost') as StoredProfile['avatar'],
    level: Number(r.level ?? 1),
    score: Number(r.experience ?? 0),
    weeklyScore: Number(r.weekly_score ?? 0),
    missionsCompleted: Number(r.campaign_progress ?? 0),
    wins: Number(r.wins ?? 0),
  }));

  return { entries: sliced, hasMore };
}

export async function getMatchesForUser(uid: string, limit = 20): Promise<StoredMatch[]> {
  const safeLimit = Math.max(1, Math.min(50, limit));
  const sql = await ensureSchema();
  if (!sql) {
    return memMatches.filter((m) => m.participantUids.includes(uid)).slice(0, safeLimit);
  }

  const uidJson = JSON.stringify([uid]);
  const rows = (await sql`
    SELECT * FROM sp_matches
    WHERE participant_uids @> ${uidJson}::jsonb
    ORDER BY completed_at DESC
    LIMIT ${safeLimit}
  `) as Record<string, unknown>[];

  return rows.map(mapMatchRow);
}

export async function saveFinalizedMatch(
  uid: string,
  roomId: string,
  winner: 'OPERATIVE' | 'DECOY',
  duration: number
): Promise<StoredMatch> {
  const id = `match_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const sql = await ensureSchema();
  if (!sql) {
    const profile = memProfiles.get(uid);
    const created: StoredMatch = {
      id,
      roomId,
      participantUids: [uid],
      participants: [{ uid, username: profile?.username ?? 'Operative' }],
      winner,
      duration,
      completedAt: new Date().toISOString(),
      gameMode: 'MULTIPLAYER',
    };
    memMatches.unshift(created);
    return created;
  }

  const profRows = (await sql`
    SELECT username FROM sp_profiles WHERE uid = ${uid} LIMIT 1
  `) as Record<string, unknown>[];
  const username = profRows.length > 0 ? String(profRows[0].username) : 'Operative';

  const rows = (await sql`
    INSERT INTO sp_matches (id, room_id, participant_uids, participants, winner, duration, game_mode)
    VALUES (
      ${id},
      ${roomId.slice(0, 64)},
      ${JSON.stringify([uid])}::jsonb,
      ${JSON.stringify([{ uid, username }])}::jsonb,
      ${winner},
      ${duration},
      'MULTIPLAYER'
    )
    RETURNING *
  `) as Record<string, unknown>[];

  return mapMatchRow(rows[0]);
}

export async function getFriendshipsForUser(uid: string): Promise<StoredFriend[]> {
  const sql = await ensureSchema();
  if (!sql) {
    return Array.from(memFriends.values()).filter((f) => f.users.includes(uid));
  }

  const uidJson = JSON.stringify([uid]);
  const rows = (await sql`
    SELECT * FROM sp_friendships
    WHERE users @> ${uidJson}::jsonb
    ORDER BY created_at DESC
  `) as Record<string, unknown>[];

  return rows.map(mapFriendRow);
}

export async function createFriendRequest(
  uid: string,
  recipientUid: string,
  recipientName: string
): Promise<StoredFriend> {
  const cleanRecipientUid = recipientUid.trim().slice(0, 128);
  const cleanRecipientName = sanitizeUsername(recipientName, 'Operative');
  const id = `fr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const sql = await ensureSchema();

  if (!sql) {
    const me = memProfiles.get(uid);
    const rel: StoredFriend = {
      id,
      users: [uid, cleanRecipientUid],
      requesterId: uid,
      recipientId: cleanRecipientUid,
      requesterName: me?.username ?? 'Operative',
      recipientName: cleanRecipientName,
      status: 'pending',
      roomInviteCode: '',
    };
    memFriends.set(id, rel);
    return rel;
  }

  const meRows = (await sql`
    SELECT username FROM sp_profiles WHERE uid = ${uid} LIMIT 1
  `) as Record<string, unknown>[];
  const requesterName = meRows.length > 0 ? String(meRows[0].username) : 'Operative';

  const existing = (await sql`
    SELECT * FROM sp_friendships
    WHERE users @> ${JSON.stringify([uid])}::jsonb
      AND users @> ${JSON.stringify([cleanRecipientUid])}::jsonb
    LIMIT 1
  `) as Record<string, unknown>[];
  if (existing.length > 0) {
    return mapFriendRow(existing[0]);
  }

  const rows = (await sql`
    INSERT INTO sp_friendships (
      id, users, requester_id, recipient_id, requester_name, recipient_name, status, room_invite_code
    )
    VALUES (
      ${id},
      ${JSON.stringify([uid, cleanRecipientUid])}::jsonb,
      ${uid},
      ${cleanRecipientUid},
      ${requesterName},
      ${cleanRecipientName},
      'pending',
      ''
    )
    RETURNING *
  `) as Record<string, unknown>[];

  return mapFriendRow(rows[0]);
}

export async function acceptFriendRequest(
  uid: string,
  friendshipId: string
): Promise<StoredFriend | null> {
  const sql = await ensureSchema();
  if (!sql) {
    const rel = memFriends.get(friendshipId);
    if (!rel || rel.recipientId !== uid) return null;
    rel.status = 'accepted';
    return rel;
  }

  const rows = (await sql`
    UPDATE sp_friendships
    SET status = 'accepted'
    WHERE id = ${friendshipId} AND recipient_id = ${uid}
    RETURNING *
  `) as Record<string, unknown>[];

  return rows.length > 0 ? mapFriendRow(rows[0]) : null;
}

export async function setFriendRoomInvite(
  uid: string,
  friendshipId: string,
  roomCode: string
): Promise<StoredFriend | null> {
  const cleanCode = roomCode.trim().toUpperCase().slice(0, 12);
  const sql = await ensureSchema();
  if (!sql) {
    const rel = memFriends.get(friendshipId);
    if (!rel || !rel.users.includes(uid)) return null;
    rel.roomInviteCode = cleanCode;
    return rel;
  }

  const rows = (await sql`
    UPDATE sp_friendships
    SET room_invite_code = ${cleanCode}
    WHERE id = ${friendshipId} AND users @> ${JSON.stringify([uid])}::jsonb
    RETURNING *
  `) as Record<string, unknown>[];

  return rows.length > 0 ? mapFriendRow(rows[0]) : null;
}

export async function listPublicWaitingRooms(): Promise<ServerRoom[]> {
  const now = Date.now();
  const sql = await ensureSchema();
  if (!sql) {
    return Array.from(memRooms.values()).filter(
      (r) => r.visibility === 'public' && r.status === 'waiting' && r.expiresAt > now
    );
  }

  const rows = (await sql`
    SELECT * FROM sp_rooms
    WHERE visibility = 'public' AND status = 'waiting' AND expires_at > ${now}
    ORDER BY expires_at DESC
    LIMIT 25
  `) as Record<string, unknown>[];

  return rows.map(mapRoomRow);
}

export async function getRoomById(roomId: string): Promise<ServerRoom | null> {
  const sql = await ensureSchema();
  if (!sql) {
    return memRooms.get(roomId) ?? null;
  }
  const rows = (await sql`
    SELECT * FROM sp_rooms WHERE id = ${roomId} LIMIT 1
  `) as Record<string, unknown>[];
  return rows.length > 0 ? mapRoomRow(rows[0]) : null;
}

export async function getRoomByCode(roomCode: string): Promise<ServerRoom | null> {
  const cleanCode = roomCode.trim().toUpperCase();
  const sql = await ensureSchema();
  if (!sql) {
    return Array.from(memRooms.values()).find((r) => r.roomCode === cleanCode) ?? null;
  }
  const rows = (await sql`
    SELECT * FROM sp_rooms WHERE room_code = ${cleanCode} LIMIT 1
  `) as Record<string, unknown>[];
  return rows.length > 0 ? mapRoomRow(rows[0]) : null;
}

export async function saveRoom(room: ServerRoom): Promise<void> {
  const sql = await ensureSchema();
  if (!sql) {
    memRooms.set(room.id, room);
    return;
  }

  await sql`
    INSERT INTO sp_rooms (
      id, host_id, room_code, visibility, max_players, status, phase,
      map_id, duration_minutes, winner, players, private_roles, chat, surveillance, live_state, expires_at
    )
    VALUES (
      ${room.id},
      ${room.hostId},
      ${room.roomCode},
      ${room.visibility},
      ${room.maxPlayers},
      ${room.status},
      ${room.phase},
      ${room.mapId},
      ${room.durationMinutes},
      ${room.winner},
      ${JSON.stringify(room.players)}::jsonb,
      ${JSON.stringify(room.privateRoles)}::jsonb,
      ${JSON.stringify(room.chat)}::jsonb,
      ${JSON.stringify(room.surveillance ?? {})}::jsonb,
      ${JSON.stringify(room.liveState ?? {})}::jsonb,
      ${room.expiresAt}
    )
    ON CONFLICT (id) DO UPDATE SET
      host_id = EXCLUDED.host_id,
      status = EXCLUDED.status,
      phase = EXCLUDED.phase,
      winner = EXCLUDED.winner,
      players = EXCLUDED.players,
      private_roles = EXCLUDED.private_roles,
      chat = EXCLUDED.chat,
      surveillance = EXCLUDED.surveillance,
      live_state = EXCLUDED.live_state,
      expires_at = EXCLUDED.expires_at
  `;
}

export async function deleteRoom(roomId: string): Promise<void> {
  const sql = await ensureSchema();
  if (!sql) {
    memRooms.delete(roomId);
    return;
  }
  await sql`DELETE FROM sp_rooms WHERE id = ${roomId}`;
}

export async function cleanupExpiredRooms(): Promise<void> {
  const now = Date.now();
  const sql = await ensureSchema();
  if (!sql) {
    for (const [id, room] of memRooms.entries()) {
      if (now > room.expiresAt) memRooms.delete(id);
    }
    return;
  }
  await sql`DELETE FROM sp_rooms WHERE expires_at <= ${now}`;
}
