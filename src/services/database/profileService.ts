import {
  Achievement,
  FriendRelation,
  LeaderboardEntry,
  Match,
  MissionResult,
  Player,
} from '../../types/game';
import { ACHIEVEMENTS_CATALOG, CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import { buildAuthHeaders } from '../authentication/clerkSession';
import { DEFAULT_SETTINGS, loadLocalSettings, saveGuestProfile, saveLocalSettings } from '../storage/localProgress';

export function levelFromXp(xp: number): number {
  return Math.min(250, Math.floor(xp / 350) + 1);
}

export function xpProgressInLevel(xp: number): { current: number; required: number; pct: number } {
  const current = xp % 350;
  return { current, required: 350, pct: Math.min(100, Math.round((current / 350) * 100)) };
}

export async function loadOrCreateClerkProfile(clerkUser: {
  id: string;
  username?: string | null;
  firstName?: string | null;
  fullName?: string | null;
  primaryEmailAddress?: { emailAddress: string } | null;
}): Promise<Player> {
  const fallbackName =
    clerkUser.username ||
    clerkUser.fullName ||
    clerkUser.firstName ||
    clerkUser.primaryEmailAddress?.emailAddress?.split('@')[0] ||
    'Operative';
  const safeName = fallbackName.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 24) || 'Operative';
  const email = clerkUser.primaryEmailAddress?.emailAddress ?? '';

  try {
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: await buildAuthHeaders(),
      body: JSON.stringify({
        uid: clerkUser.id,
        username: safeName,
        email,
        settings: loadLocalSettings(),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { profile: Player };
      const mergedProfile: Player = {
        ...data.profile,
        settings: { ...DEFAULT_SETTINGS, ...(data.profile.settings ?? {}) },
      };
      saveLocalSettings(mergedProfile.settings);
      return mergedProfile;
    }
  } catch {
    // Offline fallback below
  }

  return {
    uid: clerkUser.id,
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
    settings: loadLocalSettings(),
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
  };
}

export async function updateProfileSettingsAndAppearance(
  player: Player,
  updates: Partial<Pick<Player, 'username' | 'avatar' | 'cosmeticSuit' | 'settings'>>
): Promise<Player> {
  const next: Player = {
    ...player,
    ...updates,
    username: updates.username
      ? updates.username.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 24) || player.username
      : player.username,
    settings: updates.settings ? { ...DEFAULT_SETTINGS, ...player.settings, ...updates.settings } : player.settings,
  };
  saveLocalSettings(next.settings);

  if (next.isGuest) {
    saveGuestProfile(next);
    return next;
  }

  try {
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: await buildAuthHeaders(),
      body: JSON.stringify({
        username: next.username,
        avatar: next.avatar,
        cosmeticSuit: next.cosmeticSuit,
        settings: next.settings,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { profile: Player };
      return {
        ...data.profile,
        settings: { ...DEFAULT_SETTINGS, ...(data.profile.settings ?? {}) },
      };
    }
  } catch {
    // Preserve local state if offline
  }
  return next;
}

export function evaluateAchievements(
  player: Player,
  result: MissionResult,
  difficulty: 'EASY' | 'NORMAL' | 'HARD'
): Achievement[] {
  const unlocked = new Set(player.achievements);
  const newly: Achievement[] = [];
  const grant = (id: string) => {
    if (unlocked.has(id)) return;
    const found = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
    if (found) {
      unlocked.add(id);
      newly.push(found);
    }
  };

  if (result.success) {
    const missionObj = CAMPAIGN_MISSIONS.find((m) => m.id === result.missionId);
    if (result.missionId === 'mission-01') grant('ach-first-contact');
    if (result.timesDetected === 0) grant('ach-ghost-run');
    if (difficulty === 'HARD') grant('ach-hard-mode');
    if (missionObj?.hasSocialDeception) {
      grant('ach-decoy-hunter');
    }
    if (missionObj?.interactables.some((i) => i.type === 'puzzle_terminal')) {
      grant('ach-puzzle-master');
    }
    const totalCleared = new Set([...player.completedMissions, result.missionId]).size;
    if (totalCleared >= 5) grant('ach-halfway');
    if (result.missionId === 'mission-10' || totalCleared >= 10) grant('ach-shadow-protocol');
    if (totalCleared >= 25) grant('ach-veteran-25');
    if (totalCleared >= 50) grant('ach-master-50');
    if (totalCleared >= 75) grant('ach-phantom-75');
    if (totalCleared >= 100 || result.missionId === 'mission-100') grant('ach-centurion-100');
  }

  return newly;
}

export async function recordMissionOutcome(
  player: Player,
  result: MissionResult,
  difficulty: 'EASY' | 'NORMAL' | 'HARD'
): Promise<{ updatedPlayer: Player; newlyUnlocked: Achievement[] }> {
  const newlyUnlocked = evaluateAchievements(player, result, difficulty);
  const cappedXp = Math.min(2500, Math.max(0, result.xpEarned));
  const nextXp = player.experience + cappedXp;
  const nextLevel = Math.min(player.level + 4, levelFromXp(nextXp));
  const totalMissions = CAMPAIGN_MISSIONS.length;

  const nextCompleted =
    result.success && !player.completedMissions.includes(result.missionId)
      ? [...player.completedMissions, result.missionId].slice(0, totalMissions)
      : player.completedMissions;

  const missionObj = CAMPAIGN_MISSIONS.find((m) => m.id === result.missionId);
  const nextProgress =
    result.success && missionObj
      ? Math.min(totalMissions, Math.max(player.campaignProgress, missionObj.index))
      : player.campaignProgress;

  const prevBest = player.missionBestTimes[result.missionId];
  const nextBestTimes = result.success
    ? {
        ...player.missionBestTimes,
        [result.missionId]: prevBest ? Math.min(prevBest, result.elapsedSec) : result.elapsedSec,
      }
    : player.missionBestTimes;

  const prevStars = player.missionStars[result.missionId] ?? 0;
  const nextStars = result.success
    ? { ...player.missionStars, [result.missionId]: Math.max(prevStars, result.stars) }
    : player.missionStars;

  const updatedPlayer: Player = {
    ...player,
    experience: nextXp,
    level: nextLevel,
    campaignProgress: nextProgress,
    completedMissions: nextCompleted,
    missionBestTimes: nextBestTimes,
    missionStars: nextStars,
    totalMatches: player.totalMatches + 1,
    wins: player.wins + (result.success ? 1 : 0),
    losses: player.losses + (result.success ? 0 : 1),
    totalPlayTime: player.totalPlayTime + Math.max(1, result.elapsedSec),
    achievements: [...player.achievements, ...newlyUnlocked.map((a) => a.id)].slice(0, 30),
    lastLogin: new Date().toISOString(),
  };

  if (updatedPlayer.isGuest) {
    saveGuestProfile(updatedPlayer);
    return { updatedPlayer, newlyUnlocked };
  }

  try {
    const res = await fetch('/api/profile/mission', {
      method: 'POST',
      headers: await buildAuthHeaders(),
      body: JSON.stringify({
        missionId: result.missionId,
        success: result.success,
        elapsedSec: result.elapsedSec,
        stars: result.stars,
        xpEarned: cappedXp,
        newAchievements: newlyUnlocked.map((a) => a.id),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { profile: Player };
      return {
        updatedPlayer: {
          ...data.profile,
          settings: { ...DEFAULT_SETTINGS, ...(data.profile.settings ?? {}) },
        },
        newlyUnlocked,
      };
    }
  } catch {
    // Keep offline progression resilient
  }

  return { updatedPlayer, newlyUnlocked };
}

export async function fetchLeaderboardPage(
  mode: 'global' | 'weekly' | 'campaign',
  page = 0,
  pageSize = 10
): Promise<{ entries: LeaderboardEntry[]; hasMore: boolean }> {
  const res = await fetch(
    `/api/leaderboard?mode=${encodeURIComponent(mode)}&page=${page}&limit=${pageSize}`,
    { headers: await buildAuthHeaders() }
  );
  if (!res.ok) throw new Error('Unable to fetch leaderboard rankings.');
  return (await res.json()) as { entries: LeaderboardEntry[]; hasMore: boolean };
}

export async function fetchMatchHistory(): Promise<Match[]> {
  const res = await fetch('/api/matches', { headers: await buildAuthHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as { matches: Match[] };
  return data.matches ?? [];
}

export async function fetchFriendships(): Promise<FriendRelation[]> {
  const res = await fetch('/api/friends', { headers: await buildAuthHeaders() });
  if (!res.ok) throw new Error('Unable to load friend connections.');
  const data = (await res.json()) as { friends: FriendRelation[] };
  return data.friends ?? [];
}

export async function sendFriendRequest(
  recipientUid: string,
  recipientName: string
): Promise<void> {
  const res = await fetch('/api/friends', {
    method: 'POST',
    headers: await buildAuthHeaders(),
    body: JSON.stringify({ recipientUid: recipientUid.trim(), recipientName: recipientName.trim() }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not send friend request.');
  }
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  const res = await fetch(`/api/friends/${encodeURIComponent(friendshipId)}/accept`, {
    method: 'POST',
    headers: await buildAuthHeaders(),
  });
  if (!res.ok) throw new Error('Could not accept friend request.');
}

export async function sendFriendRoomInvite(friendshipId: string, roomCode: string): Promise<void> {
  const res = await fetch(`/api/friends/${encodeURIComponent(friendshipId)}/invite`, {
    method: 'POST',
    headers: await buildAuthHeaders(),
    body: JSON.stringify({ roomCode: roomCode.trim().toUpperCase() }),
  });
  if (!res.ok) throw new Error('Could not send room invitation.');
}
