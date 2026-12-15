import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  DocumentSnapshot,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Achievement,
  AvatarId,
  CosmeticSuitId,
  FriendRelation,
  LeaderboardEntry,
  Match,
  MissionResult,
  Player,
  Settings,
} from '../../types/game';
import { ACHIEVEMENTS_CATALOG, CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { DEFAULT_SETTINGS, loadLocalSettings, saveGuestProfile, saveLocalSettings } from '../storage/localProgress';

export function levelFromXp(xp: number): number {
  return Math.min(100, Math.floor(xp / 250) + 1);
}

export function xpProgressInLevel(xp: number): { current: number; required: number; pct: number } {
  const current = xp % 250;
  return { current, required: 250, pct: Math.min(100, Math.round((current / 250) * 100)) };
}

export async function loadOrCreateUserProfile(fbUser: User, preferredUsername?: string): Promise<Player> {
  const path = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);

  let snap: DocumentSnapshot;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap.exists()) {
    const data = snap.data();
    const settings: Settings = { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) };
    saveLocalSettings(settings);
    try {
      await updateDoc(userRef, { lastLogin: serverTimestamp() });
    } catch {
      // Non-critical login timestamp update
    }
    return {
      uid: fbUser.uid,
      username: String(data.username ?? fbUser.displayName ?? 'Operative'),
      email: String(data.email ?? fbUser.email ?? ''),
      isGuest: false,
      avatar: (data.avatar as AvatarId) ?? 'ghost',
      cosmeticSuit: (data.cosmeticSuit as CosmeticSuitId) ?? 'cyan',
      level: Number(data.level ?? 1),
      experience: Number(data.experience ?? 0),
      campaignProgress: Number(data.campaignProgress ?? 0),
      completedMissions: Array.isArray(data.completedMissions) ? data.completedMissions : [],
      missionBestTimes: {},
      missionStars: {},
      totalMatches: Number(data.totalMatches ?? 0),
      wins: Number(data.wins ?? 0),
      losses: Number(data.losses ?? 0),
      totalPlayTime: Number(data.totalPlayTime ?? 0),
      achievements: Array.isArray(data.achievements) ? data.achievements : [],
      settings,
      createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
      lastLogin: new Date().toISOString(),
    };
  }

  // Create fresh profile conforming strictly to firebase-blueprint & firestore.rules
  const rawName = (preferredUsername || fbUser.displayName || fbUser.email?.split('@')[0] || 'Operative').trim();
  const safeUsername = rawName.replace(/[^a-zA-Z0-9_\- ]/g, '').slice(0, 24) || 'Operative';
  const localSettings = loadLocalSettings();

  const newProfileDoc = {
    uid: fbUser.uid,
    username: safeUsername.length >= 2 ? safeUsername : `${safeUsername}01`,
    email: fbUser.email || `${fbUser.uid}@shadow.local`,
    avatar: 'ghost' as AvatarId,
    cosmeticSuit: 'cyan' as CosmeticSuitId,
    level: 1,
    experience: 0,
    campaignProgress: 0,
    completedMissions: [] as string[],
    totalMatches: 0,
    wins: 0,
    losses: 0,
    totalPlayTime: 0,
    achievements: [] as string[],
    settings: localSettings,
    createdAt: serverTimestamp(),
    lastLogin: serverTimestamp(),
  };

  try {
    await setDoc(userRef, newProfileDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  // Also initialize non-PII public leaderboard entry
  try {
    await setDoc(doc(db, 'leaderboard', fbUser.uid), {
      uid: fbUser.uid,
      username: newProfileDoc.username,
      avatar: newProfileDoc.avatar,
      level: 1,
      score: 0,
      weeklyScore: 0,
      missionsCompleted: 0,
      wins: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `leaderboard/${fbUser.uid}`);
  }

  return {
    uid: fbUser.uid,
    username: newProfileDoc.username,
    email: newProfileDoc.email,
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
    settings: localSettings,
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
    settings: updates.settings ? { ...player.settings, ...updates.settings } : player.settings,
  };
  saveLocalSettings(next.settings);

  if (next.isGuest) {
    saveGuestProfile(next);
    return next;
  }

  try {
    await updateDoc(doc(db, 'users', next.uid), {
      username: next.username,
      avatar: next.avatar,
      cosmeticSuit: next.cosmeticSuit,
      settings: next.settings,
      lastLogin: serverTimestamp(),
    });
    const lbRef = doc(db, 'leaderboard', next.uid);
    await updateDoc(lbRef, {
      username: next.username,
      avatar: next.avatar,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${next.uid}`);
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
    if (result.missionId === 'mission-01') grant('ach-first-contact');
    if (result.timesDetected === 0) grant('ach-ghost-run');
    if (difficulty === 'HARD') grant('ach-hard-mode');
    if (['mission-03', 'mission-07', 'mission-09', 'mission-10'].includes(result.missionId)) {
      grant('ach-decoy-hunter');
    }
    if (['mission-04', 'mission-05', 'mission-07', 'mission-08', 'mission-10'].includes(result.missionId)) {
      grant('ach-puzzle-master');
    }
    const totalCleared = new Set([...player.completedMissions, result.missionId]).size;
    if (totalCleared >= 5) grant('ach-halfway');
    if (result.missionId === 'mission-10') grant('ach-shadow-protocol');
  }

  return newly;
}

export async function recordMissionOutcome(
  player: Player,
  result: MissionResult,
  difficulty: 'EASY' | 'NORMAL' | 'HARD'
): Promise<{ updatedPlayer: Player; newlyUnlocked: Achievement[] }> {
  const newlyUnlocked = evaluateAchievements(player, result, difficulty);
  const cappedXp = Math.min(600, Math.max(0, result.xpEarned));
  const nextXp = player.experience + cappedXp;
  const nextLevel = Math.min(player.level + 2, levelFromXp(nextXp));

  const nextCompleted = result.success && !player.completedMissions.includes(result.missionId)
    ? [...player.completedMissions, result.missionId].slice(0, 10)
    : player.completedMissions;

  const missionObj = CAMPAIGN_MISSIONS.find((m) => m.id === result.missionId);
  const nextProgress = result.success && missionObj
    ? Math.min(10, Math.max(player.campaignProgress, missionObj.index))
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
    await updateDoc(doc(db, 'users', updatedPlayer.uid), {
      level: updatedPlayer.level,
      experience: updatedPlayer.experience,
      campaignProgress: updatedPlayer.campaignProgress,
      completedMissions: updatedPlayer.completedMissions,
      totalMatches: updatedPlayer.totalMatches,
      wins: updatedPlayer.wins,
      losses: updatedPlayer.losses,
      totalPlayTime: updatedPlayer.totalPlayTime,
      achievements: updatedPlayer.achievements,
      lastLogin: serverTimestamp(),
    });

    const lbRef = doc(db, 'leaderboard', updatedPlayer.uid);
    const lbSnap = await getDoc(lbRef);
    const prevScore = lbSnap.exists() ? Number(lbSnap.data().score ?? 0) : 0;
    const prevWeekly = lbSnap.exists() ? Number(lbSnap.data().weeklyScore ?? 0) : 0;
    const deltaScore = Math.min(600, cappedXp);
    await setDoc(lbRef, {
      uid: updatedPlayer.uid,
      username: updatedPlayer.username,
      avatar: updatedPlayer.avatar,
      level: updatedPlayer.level,
      score: prevScore + deltaScore,
      weeklyScore: prevWeekly + deltaScore,
      missionsCompleted: updatedPlayer.completedMissions.length,
      wins: updatedPlayer.wins,
      updatedAt: serverTimestamp(),
    });

    await addDoc(collection(db, 'matchHistory'), {
      roomId: `campaign_${result.missionId}`,
      participantUids: [updatedPlayer.uid],
      participants: [{ uid: updatedPlayer.uid, username: updatedPlayer.username }],
      winner: result.success ? 'OPERATIVE' : 'DECOY',
      duration: Math.max(1, result.elapsedSec),
      completedAt: serverTimestamp(),
      gameMode: 'CAMPAIGN',
    });
  } catch (error) {
    // Keep offline/campaign resilient even if Firestore write fails
    console.warn('Could not sync mission outcome to Firestore:', error);
  }

  return { updatedPlayer, newlyUnlocked };
}

export async function fetchLeaderboardPage(
  mode: 'global' | 'weekly' | 'campaign',
  pageSize = 10,
  cursorDoc?: DocumentSnapshot | null
): Promise<{ entries: LeaderboardEntry[]; lastDoc: DocumentSnapshot | null }> {
  const orderField =
    mode === 'weekly' ? 'weeklyScore' : mode === 'campaign' ? 'missionsCompleted' : 'score';
  const path = 'leaderboard';
  try {
    const q = cursorDoc
      ? query(collection(db, path), orderBy(orderField, 'desc'), startAfter(cursorDoc), limit(pageSize))
      : query(collection(db, path), orderBy(orderField, 'desc'), limit(pageSize));
    const snap = await getDocs(q);
    const entries: LeaderboardEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? d.id),
        username: String(data.username ?? 'Operative'),
        avatar: (data.avatar as AvatarId) ?? 'ghost',
        level: Number(data.level ?? 1),
        score: Number(data.score ?? 0),
        weeklyScore: Number(data.weeklyScore ?? 0),
        missionsCompleted: Number(data.missionsCompleted ?? 0),
        wins: Number(data.wins ?? 0),
      };
    });
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return { entries, lastDoc };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMatchHistory(uid: string): Promise<Match[]> {
  const path = 'matchHistory';
  try {
    const q = query(
      collection(db, path),
      where('participantUids', 'array-contains', uid),
      limit(15)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        roomId: String(data.roomId ?? ''),
        participantUids: Array.isArray(data.participantUids) ? data.participantUids : [],
        participants: Array.isArray(data.participants) ? data.participants : [],
        winner: data.winner === 'DECOY' ? 'DECOY' : 'OPERATIVE',
        duration: Number(data.duration ?? 0),
        completedAt: data.completedAt?.toDate ? data.completedAt.toDate().toISOString() : new Date().toISOString(),
        gameMode: data.gameMode === 'MULTIPLAYER' ? 'MULTIPLAYER' : 'CAMPAIGN',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFriendships(uid: string): Promise<FriendRelation[]> {
  const path = 'friendships';
  try {
    const q = query(collection(db, path), where('users', 'array-contains', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        users: Array.isArray(data.users) ? data.users : [],
        requesterId: String(data.requesterId ?? ''),
        recipientId: String(data.recipientId ?? ''),
        requesterName: String(data.requesterName ?? ''),
        recipientName: String(data.recipientName ?? ''),
        status: data.status === 'accepted' ? 'accepted' : 'pending',
        roomInviteCode: String(data.roomInviteCode ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendFriendRequest(
  me: Player,
  recipientUid: string,
  recipientName: string
): Promise<void> {
  const cleanUid = recipientUid.trim();
  if (!cleanUid || cleanUid === me.uid) throw new Error('Enter a valid friend Operative ID.');
  const path = 'friendships';
  try {
    await addDoc(collection(db, path), {
      users: [me.uid, cleanUid],
      requesterId: me.uid,
      recipientId: cleanUid,
      requesterName: me.username,
      recipientName: recipientName.trim().slice(0, 24) || 'Operative',
      status: 'pending',
      roomInviteCode: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  const path = `friendships/${friendshipId}`;
  try {
    await updateDoc(doc(db, 'friendships', friendshipId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendFriendRoomInvite(friendshipId: string, roomCode: string): Promise<void> {
  const path = `friendships/${friendshipId}`;
  try {
    await updateDoc(doc(db, 'friendships', friendshipId), {
      roomInviteCode: roomCode.toUpperCase().slice(0, 12),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
