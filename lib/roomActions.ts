import {
  deleteRoom,
  sanitizeUsername,
  saveRoom,
  ServerLivePlayer,
  ServerLiveState,
  ServerPulseEvent,
  ServerRoom,
  ServerSabotageType,
  ServerSecurityTier,
  ServerSurveillance,
  ServerSurveillanceEvent,
} from './serverDb.js';

interface TierTuning {
  baseCamerasTotal: number;
  tasksPerPlayer: number;
  sweepIntervalSec: number;
  sweepDurationSec: number;
  sweepAlertPenalty: number;
  passiveAlertPerMin: number;
  maxDecoys: number;
}

const TIER_TUNING: Record<ServerSecurityTier, TierTuning> = {
  HIGH_SEC: {
    baseCamerasTotal: 8,
    tasksPerPlayer: 2.5,
    sweepIntervalSec: 32,
    sweepDurationSec: 9,
    sweepAlertPenalty: 16,
    passiveAlertPerMin: 8,
    maxDecoys: 1,
  },
  BLACK_SITE: {
    baseCamerasTotal: 12,
    tasksPerPlayer: 3.0,
    sweepIntervalSec: 26,
    sweepDurationSec: 10,
    sweepAlertPenalty: 22,
    passiveAlertPerMin: 12,
    maxDecoys: 1,
  },
  LOCKDOWN: {
    baseCamerasTotal: 16,
    tasksPerPlayer: 3.5,
    sweepIntervalSec: 22,
    sweepDurationSec: 11,
    sweepAlertPenalty: 26,
    passiveAlertPerMin: 16,
    maxDecoys: 2,
  },
  APEX: {
    baseCamerasTotal: 20,
    tasksPerPlayer: 4.0,
    sweepIntervalSec: 18,
    sweepDurationSec: 11,
    sweepAlertPenalty: 32,
    passiveAlertPerMin: 20,
    maxDecoys: 2,
  },
};

const VALID_TIERS = new Set<ServerSecurityTier>(['HIGH_SEC', 'BLACK_SITE', 'LOCKDOWN', 'APEX']);
const VALID_SABOTAGES = new Set<ServerSabotageType>([
  'CAMERA_OVERDRIVE',
  'LASER_LOCKDOWN',
  'SIGNAL_JAM',
]);

export function normalizeSecurityTier(raw: unknown): ServerSecurityTier {
  const candidate = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return VALID_TIERS.has(candidate as ServerSecurityTier)
    ? (candidate as ServerSecurityTier)
    : 'BLACK_SITE';
}

function pushEvent(
  surv: ServerSurveillance,
  message: string,
  severity: ServerSurveillanceEvent['severity'],
  now: number
): void {
  surv.events.push({
    id: `ev_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    message: message.slice(0, 160),
    severity,
    at: new Date(now).toISOString(),
  });
  if (surv.events.length > 16) {
    surv.events = surv.events.slice(-12);
  }
}

export function createInitialLiveState(roomCode: string): ServerLiveState {
  return {
    players: {},
    completedTaskIds: [],
    taskCompletions: {},
    stunnedBots: {},
    recentPulses: [],
    zoneRadiusFactor: 1.0,
    zoneCenterNormX: 0.5,
    zoneCenterNormZ: 0.5,
    arenaSeed: roomCode || 'SECTOR',
  };
}

export function ensureLiveState(room: ServerRoom): ServerLiveState {
  if (!room.liveState || typeof room.liveState !== 'object' || !room.liveState.players) {
    room.liveState = createInitialLiveState(room.roomCode);
  }
  if (!Array.isArray(room.liveState.completedTaskIds)) room.liveState.completedTaskIds = [];
  if (!room.liveState.taskCompletions) room.liveState.taskCompletions = {};
  if (!room.liveState.stunnedBots) room.liveState.stunnedBots = {};
  if (!Array.isArray(room.liveState.recentPulses)) room.liveState.recentPulses = [];
  if (typeof room.liveState.zoneRadiusFactor !== 'number' || !Number.isFinite(room.liveState.zoneRadiusFactor)) {
    room.liveState.zoneRadiusFactor = 1.0;
  }
  if (!room.liveState.arenaSeed) room.liveState.arenaSeed = room.roomCode;
  return room.liveState;
}

export function pruneLiveState(live: ServerLiveState, now = Date.now()): void {
  if (live.recentPulses.length > 0) {
    live.recentPulses = live.recentPulses.filter((p) => now - p.createdAt < 2500).slice(-16);
  }
  for (const [botId, until] of Object.entries(live.stunnedBots)) {
    if (until <= now) delete live.stunnedBots[botId];
  }
  // Remove stale disconnected poses older than 20s only if needed (keep up to 16)
  for (const [uid, pose] of Object.entries(live.players)) {
    if (now - pose.updatedAt > 60_000) delete live.players[uid];
  }
}

export function updateLivePlayerPose(
  room: ServerRoom,
  uid: string,
  payload: {
    x?: unknown;
    z?: unknown;
    yaw?: unknown;
    hp?: unknown;
    state?: unknown;
    crouching?: unknown;
    suitColor?: unknown;
  },
  now = Date.now()
): ServerLivePlayer | null {
  const member = room.players.find((p) => p.uid === uid);
  if (!member) return null;
  const live = ensureLiveState(room);
  const prev = live.players[uid];
  const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const validStates = new Set<ServerLivePlayer['state']>([
    'IDLE',
    'WALKING',
    'RUNNING',
    'INTERACTING',
    'DETECTED',
    'DISABLED',
    'COMPLETED',
  ]);
  const validSuits = new Set<ServerLivePlayer['suitColor']>(['cyan', 'cobalt', 'violet', 'amber']);
  const nextState = validStates.has(payload.state as ServerLivePlayer['state'])
    ? (payload.state as ServerLivePlayer['state'])
    : prev?.state ?? 'IDLE';
  const nextSuit = validSuits.has(payload.suitColor as ServerLivePlayer['suitColor'])
    ? (payload.suitColor as ServerLivePlayer['suitColor'])
    : prev?.suitColor ?? 'cyan';

  const pose: ServerLivePlayer = {
    uid,
    username: member.username,
    avatar: member.avatar,
    suitColor: nextSuit,
    x: clampNum(payload.x, -4, 160, prev?.x ?? 4),
    z: clampNum(payload.z, -4, 120, prev?.z ?? 4),
    yaw: clampNum(payload.yaw, -Math.PI * 4, Math.PI * 4, prev?.yaw ?? 0),
    hp: member.status === 'eliminated' ? 0 : clampNum(payload.hp, 0, 100, prev?.hp ?? 100),
    state: member.status === 'eliminated' ? 'DISABLED' : nextState,
    crouching: Boolean(payload.crouching),
    updatedAt: now,
  };
  live.players[uid] = pose;
  return pose;
}

export function createInitialSurveillance(
  tierInput: unknown,
  playerCount: number,
  now = Date.now()
): ServerSurveillance {
  const tier = normalizeSecurityTier(tierInput);
  const cfg = TIER_TUNING[tier];
  const safeCount = Math.max(1, playerCount);
  const decoysCount = safeCount >= 6 && cfg.maxDecoys >= 2 ? 2 : safeCount >= 2 ? 1 : 0;
  // Exactly 5 shared tasks added for EACH member in the room!
  const tasksRequired = safeCount * 5;
  return {
    securityTier: tier,
    surveillanceLevel: 0,
    camerasTotal: cfg.baseCamerasTotal,
    camerasActive: cfg.baseCamerasTotal,
    tasksRequired,
    decoysCount,
    sabotageActive: 'NONE',
    sabotageEndsAt: 0,
    sweepActive: false,
    sweepEndsAt: 0,
    nextSweepAt: now + cfg.sweepIntervalSec * 1000,
    jammedUntil: 0,
    lastTickAt: now,
    cooldowns: {},
    events: [
      {
        id: `ev_${now.toString(36)}_init`,
        message: `Security protocol set to ${tier.replace('_', ' ')} (${cfg.baseCamerasTotal} optical arrays · ${tasksRequired} shared tasks).`,
        severity: 'info',
        at: new Date(now).toISOString(),
      },
    ],
  };
}

function ensureSurveillance(room: ServerRoom, now = Date.now()): ServerSurveillance {
  if (!room.surveillance || !VALID_TIERS.has(room.surveillance.securityTier)) {
    room.surveillance = createInitialSurveillance('BLACK_SITE', Math.max(1, room.players.length), now);
  }
  return room.surveillance;
}

function recomputeCamerasActive(surv: ServerSurveillance, now: number): number {
  const cfg = TIER_TUNING[surv.securityTier];
  if (now < surv.jammedUntil) {
    return Math.max(0, Math.floor(cfg.baseCamerasTotal * 0.25));
  }
  if (surv.sabotageActive === 'CAMERA_OVERDRIVE') {
    return cfg.baseCamerasTotal + 4;
  }
  return cfg.baseCamerasTotal;
}

/**
 * Advances live surveillance timers, passive alert, radar sweeps, sabotage expiration,
 * and checks for 100% lockdown defeat. Returns true if the room state changed.
 */
export function tickRoomSurveillance(room: ServerRoom, now = Date.now()): boolean {
  const surv = ensureSurveillance(room, now);
  if (room.phase !== 'objectives' || room.status === 'finished') {
    surv.lastTickAt = now;
    return false;
  }

  let changed = false;
  const elapsedMs = Math.max(0, Math.min(60_000, now - (surv.lastTickAt || now)));
  surv.lastTickAt = now;
  const cfg = TIER_TUNING[surv.securityTier];

  const isJammed = now < surv.jammedUntil;

  // Expire sabotage
  if (surv.sabotageActive !== 'NONE' && surv.sabotageEndsAt > 0 && now >= surv.sabotageEndsAt) {
    const ended = surv.sabotageActive.replace('_', ' ');
    surv.sabotageActive = 'NONE';
    surv.sabotageEndsAt = 0;
    pushEvent(surv, `${ended} sabotage timed out — systems normalizing.`, 'info', now);
    changed = true;
  }

  // Trigger or end periodic radar sweep
  if (surv.sweepActive) {
    if (now >= surv.sweepEndsAt) {
      surv.sweepActive = false;
      surv.sweepEndsAt = 0;
      const intervalMult = surv.sabotageActive === 'CAMERA_OVERDRIVE' ? 0.65 : 1;
      surv.nextSweepAt = now + Math.round(cfg.sweepIntervalSec * 1000 * intervalMult);
      pushEvent(surv, 'Radar surveillance sweep cleared. Safe window open.', 'success', now);
      changed = true;
    }
  } else if (now >= surv.nextSweepAt && !isJammed) {
    surv.sweepActive = true;
    surv.sweepEndsAt = now + cfg.sweepDurationSec * 1000;
    pushEvent(
      surv,
      `RADAR SWEEP ACTIVE (${cfg.sweepDurationSec}s) — hold tasks or jam cameras!`,
      'warn',
      now
    );
    changed = true;
  }

  // Passive alert buildup (paused while cameras jammed, boosted by sweep or overdrive)
  if (elapsedMs >= 500 && !isJammed) {
    const minutes = elapsedMs / 60_000;
    let mult = 1;
    if (surv.sabotageActive === 'CAMERA_OVERDRIVE') mult += 0.9;
    if (surv.sweepActive) mult += 0.45;
    const prevRounded = Math.round(surv.surveillanceLevel);
    surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + cfg.passiveAlertPerMin * mult * minutes);
    if (Math.round(surv.surveillanceLevel) !== prevRounded) {
      changed = true;
    }
  }

  const nextActive = recomputeCamerasActive(surv, now);
  if (nextActive !== surv.camerasActive) {
    surv.camerasActive = nextActive;
    changed = true;
  }

  // Shrink cyber containment perimeter smoothly as alert climbs (FreeFire-style safe zone!)
  const live = ensureLiveState(room);
  pruneLiveState(live, now);
  const targetZoneFactor = Math.max(0.46, Number((1.0 - (surv.surveillanceLevel / 100) * 0.54).toFixed(3)));
  if (Math.abs(live.zoneRadiusFactor - targetZoneFactor) >= 0.01) {
    live.zoneRadiusFactor = targetZoneFactor;
    changed = true;
  }

  if (surv.surveillanceLevel >= 100) {
    surv.surveillanceLevel = 100;
    room.status = 'finished';
    room.phase = 'results';
    room.winner = 'DECOY';
    surv.winReason = 'Facility surveillance reached 100% — total lockdown triggered.';
    pushEvent(surv, 'LOCKDOWN TRIGGERED! Security perimeter collapsed.', 'danger', now);
    changed = true;
  }

  return changed;
}

export function sanitizeChat(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '[link removed]')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 240);
}

export function serializeRoomForPlayer(room: ServerRoom, uid: string) {
  const surv = room.surveillance;
  const live = ensureLiveState(room);
  pruneLiveState(live);
  return {
    id: room.id,
    hostId: room.hostId,
    roomCode: room.roomCode,
    visibility: room.visibility,
    playerCount: room.players.length,
    maxPlayers: room.maxPlayers,
    status: room.status,
    phase: room.phase,
    mapId: room.mapId,
    durationMinutes: room.durationMinutes,
    winner: room.winner,
    players: room.players,
    myRole: room.privateRoles[uid],
    securityTier: surv?.securityTier ?? 'BLACK_SITE',
    surveillanceLevel: Math.round(surv?.surveillanceLevel ?? 0),
    camerasActive: surv?.camerasActive ?? TIER_TUNING.BLACK_SITE.baseCamerasTotal,
    camerasTotal: surv?.camerasTotal ?? TIER_TUNING.BLACK_SITE.baseCamerasTotal,
    tasksRequired: surv?.tasksRequired ?? Math.max(5, room.players.length * 5),
    decoysCount: surv?.decoysCount ?? 0,
    sabotageActive: surv?.sabotageActive ?? 'NONE',
    sabotageEndsAt: surv?.sabotageEndsAt ?? 0,
    sweepActive: Boolean(surv?.sweepActive),
    sweepEndsAt: surv?.sweepEndsAt ?? 0,
    jammedUntil: surv?.jammedUntil ?? 0,
    surveillanceEvents: (surv?.events ?? []).slice(-8),
    liveState: {
      players: live.players,
      completedTaskIds: live.completedTaskIds,
      taskCompletions: live.taskCompletions,
      stunnedBots: live.stunnedBots,
      recentPulses: live.recentPulses.slice(-12),
      zoneRadiusFactor: live.zoneRadiusFactor,
      zoneCenterNormX: live.zoneCenterNormX,
      zoneCenterNormZ: live.zoneCenterNormZ,
      arenaSeed: live.arenaSeed,
    },
    winReason: surv?.winReason,
  };
}

export interface RoomActionResult {
  deleted?: boolean;
  error?: string;
  statusCode?: number;
  chatUpdated?: boolean;
  stateUpdated?: boolean;
}

export async function applyRoomAction(
  room: ServerRoom,
  uid: string,
  action: {
    type: string;
    ready?: boolean;
    targetUid?: string;
    username?: unknown;
    text?: string;
    sabotageType?: string;
    taskId?: string;
    zoneDifficulty?: string;
    x?: unknown;
    z?: unknown;
    yaw?: unknown;
    hp?: unknown;
    state?: unknown;
    crouching?: unknown;
    suitColor?: unknown;
    x1?: unknown;
    z1?: unknown;
    x2?: unknown;
    z2?: unknown;
    botId?: string;
    hitKind?: string;
  }
): Promise<RoomActionResult> {
  const { type } = action;
  const now = Date.now();
  const surv = ensureSurveillance(room, now);
  const live = ensureLiveState(room);
  const cfg = TIER_TUNING[surv.securityTier];

  if (type === 'room:ready') {
    const p = room.players.find((pl) => pl.uid === uid);
    if (p) p.ready = Boolean(action.ready);
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'room:start') {
    if (room.hostId !== uid) {
      return { error: 'Only the room host can start the match.', statusCode: 403 };
    }
    if (room.players.length < 1) {
      return { error: 'Need at least 1 operative to launch.', statusCode: 400 };
    }

    const decoysCount =
      room.players.length >= 6 && cfg.maxDecoys >= 2
        ? 2
        : room.players.length >= 2
        ? 1
        : 0;
    const indices = room.players.map((_, idx) => idx);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const decoySet = new Set(indices.slice(0, decoysCount));

    room.privateRoles = {};
    room.players.forEach((p, idx) => {
      room.privateRoles[p.uid] = decoySet.has(idx) ? 'DECOY' : 'OPERATIVE';
      p.objectivesDone = 0;
      p.votedFor = '';
      p.status = 'connected';
    });

    const nextSurv = createInitialSurveillance(surv.securityTier, room.players.length, now);
    nextSurv.nextSweepAt = now + cfg.sweepIntervalSec * 1000;
    nextSurv.events = [
      {
        id: `ev_${now.toString(36)}_start`,
        message: `Arena deployed (${surv.securityTier.replace('_', ' ')}): ${nextSurv.tasksRequired} shared tasks (${room.players.length}×5) across Easy, Medium & Hard zones · ${decoysCount} Decoy(s).`,
        severity: 'info',
        at: new Date(now).toISOString(),
      },
    ];
    room.surveillance = nextSurv;
    room.liveState = createInitialLiveState(room.roomCode);
    room.winner = 'NONE';
    room.status = 'active';
    room.phase = 'objectives';
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'player:sync') {
    updateLivePlayerPose(room, uid, action, now);
    pruneLiveState(live, now);
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'player:fire') {
    if (room.phase !== 'objectives' || room.status === 'finished') return {};
    const p = room.players.find((pl) => pl.uid === uid);
    if (!p || p.status === 'eliminated') return {};

    const cdKey = `fire:${uid}`;
    if (now < (surv.cooldowns[cdKey] ?? 0)) return {};
    surv.cooldowns[cdKey] = now + 450;

    const clampCoord = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(-4, Math.min(160, n)) : 0;
    };
    const hitKind: ServerPulseEvent['hitKind'] =
      action.hitKind === 'bot' ? 'bot' : action.hitKind === 'player' ? 'player' : 'none';
    const shot: ServerPulseEvent = {
      id: `p_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      senderUid: uid,
      x1: clampCoord(action.x1),
      z1: clampCoord(action.z1),
      x2: clampCoord(action.x2),
      z2: clampCoord(action.z2),
      hitKind,
      createdAt: now,
    };
    live.recentPulses.push(shot);
    pruneLiveState(live, now);

    if (action.botId && typeof action.botId === 'string') {
      const safeBotId = action.botId.slice(0, 80);
      live.stunnedBots[safeBotId] = now + 6000;
      pushEvent(surv, `${p.username} stunned security bot ${safeBotId.split('-').slice(-2).join('-')} (6s).`, 'success', now);
    }

    if (action.targetUid && typeof action.targetUid === 'string' && action.targetUid !== uid) {
      const targetPlayer = room.players.find((pl) => pl.uid === action.targetUid);
      const targetPose = live.players[action.targetUid];
      if (targetPlayer && targetPlayer.status !== 'eliminated' && targetPose) {
        const dmg = room.privateRoles[uid] === 'DECOY' ? 28 : 22;
        targetPose.hp = Math.max(0, targetPose.hp - dmg);
        if (targetPose.hp <= 0) {
          targetPlayer.status = 'eliminated';
          targetPose.state = 'DISABLED';
          pushEvent(surv, `${p.username} neutralized ${targetPlayer.username} in combat!`, 'danger', now);
          const remainingDecoys = room.players.filter(
            (pl) => pl.status !== 'eliminated' && room.privateRoles[pl.uid] === 'DECOY'
          ).length;
          const remainingOps = room.players.filter(
            (pl) => pl.status !== 'eliminated' && room.privateRoles[pl.uid] === 'OPERATIVE'
          ).length;
          if (room.players.length >= 2) {
            if (remainingDecoys === 0) {
              room.status = 'finished';
              room.phase = 'results';
              room.winner = 'OPERATIVE';
              surv.winReason = 'All covert Decoys were neutralized in combat.';
            } else if (remainingOps === 0) {
              room.status = 'finished';
              room.phase = 'results';
              room.winner = 'DECOY';
              surv.winReason = 'All operatives were eliminated by the Decoy squad.';
            }
          }
        }
      }
    }

    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:objective') {
    tickRoomSurveillance(room, now);
    if (room.phase !== 'objectives' || room.status === 'finished') {
      await saveRoom(room);
      return { stateUpdated: true };
    }
    const p = room.players.find((pl) => pl.uid === uid);
    if (!p || p.status === 'eliminated') return {};

    if (surv.sabotageActive === 'LASER_LOCKDOWN') {
      return {
        error: 'Laser Lockdown active — clear sabotage before completing objectives.',
        statusCode: 409,
      };
    }

    const safeTaskId = typeof action.taskId === 'string' ? action.taskId.trim().slice(0, 64) : '';
    if (safeTaskId && live.completedTaskIds.includes(safeTaskId)) {
      return { stateUpdated: true };
    }

    const zoneDiff =
      action.zoneDifficulty === 'HARD'
        ? 'HARD'
        : action.zoneDifficulty === 'MEDIUM'
        ? 'MEDIUM'
        : 'EASY';

    const role = room.privateRoles[uid];
    const isJammed = now < surv.jammedUntil;

    if (safeTaskId) {
      live.completedTaskIds.push(safeTaskId);
      live.taskCompletions[safeTaskId] = {
        byUid: uid,
        byName: p.username,
        zone: zoneDiff,
        at: now,
      };
    }

    if (role === 'DECOY') {
      p.objectivesDone += 1;
      surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + 6);
      pushEvent(surv, `Anomalous telemetry spike during ${zoneDiff} sync (+6% alert).`, 'warn', now);
    } else {
      p.objectivesDone += 1;
      const zoneAlert = zoneDiff === 'HARD' ? 5 : zoneDiff === 'MEDIUM' ? 3 : 2;
      if (surv.sweepActive && !isJammed) {
        surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + cfg.sweepAlertPenalty);
        pushEvent(
          surv,
          `${p.username} synced a ${zoneDiff} node during a radar sweep (+${cfg.sweepAlertPenalty}% alert)!`,
          'danger',
          now
        );
      } else {
        surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + (isJammed ? 1 : zoneAlert));
        pushEvent(surv, `${p.username} completed a shared ${zoneDiff} task (${live.completedTaskIds.length || p.objectivesDone}/${surv.tasksRequired}).`, 'success', now);
      }
    }

    const totalDone = room.players
      .filter((pl) => room.privateRoles[pl.uid] === 'OPERATIVE')
      .reduce((acc, pl) => acc + pl.objectivesDone, 0);

    if (surv.surveillanceLevel >= 100) {
      surv.surveillanceLevel = 100;
      room.status = 'finished';
      room.phase = 'results';
      room.winner = 'DECOY';
      surv.winReason = 'Facility surveillance reached 100% — total lockdown triggered.';
      pushEvent(surv, 'LOCKDOWN TRIGGERED! Security perimeter collapsed.', 'danger', now);
    } else if (totalDone >= surv.tasksRequired || live.completedTaskIds.length >= surv.tasksRequired) {
      room.status = 'finished';
      room.phase = 'results';
      room.winner = 'OPERATIVE';
      surv.winReason = `All ${surv.tasksRequired} shared tasks synchronized across all zones!`;
      pushEvent(surv, 'All shared tasks synchronized! Squad victory!', 'success', now);
    }

    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:jam_cameras') {
    tickRoomSurveillance(room, now);
    if (room.phase !== 'objectives') return {};
    const p = room.players.find((pl) => pl.uid === uid);
    if (!p || p.status === 'eliminated') return {};

    const cdKey = `jam:${uid}`;
    const readyAt = surv.cooldowns[cdKey] ?? 0;
    if (now < readyAt) {
      const wait = Math.ceil((readyAt - now) / 1000);
      return { error: `Signal jammer recharging (${wait}s).`, statusCode: 429 };
    }

    surv.cooldowns[cdKey] = now + 20_000;
    surv.jammedUntil = now + 12_000;
    surv.surveillanceLevel = Math.max(0, surv.surveillanceLevel - 14);
    if (surv.sweepActive) {
      surv.sweepActive = false;
      surv.sweepEndsAt = 0;
      surv.nextSweepAt = now + Math.max(12_000, cfg.sweepIntervalSec * 1000);
    }
    surv.camerasActive = recomputeCamerasActive(surv, now);
    pushEvent(surv, `${p.username} jammed surveillance arrays for 12s (-14% alert).`, 'success', now);
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:clear_sabotage') {
    tickRoomSurveillance(room, now);
    if (room.phase !== 'objectives') return {};
    const p = room.players.find((pl) => pl.uid === uid);
    if (!p || p.status === 'eliminated') return {};
    if (surv.sabotageActive === 'NONE') return {};

    const cleared = surv.sabotageActive.replace('_', ' ');
    surv.sabotageActive = 'NONE';
    surv.sabotageEndsAt = 0;
    surv.surveillanceLevel = Math.max(0, surv.surveillanceLevel - 6);
    surv.camerasActive = recomputeCamerasActive(surv, now);
    pushEvent(surv, `${p.username} neutralized ${cleared} sabotage (-6% alert).`, 'success', now);
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:sabotage') {
    tickRoomSurveillance(room, now);
    if (room.phase !== 'objectives') return {};
    const p = room.players.find((pl) => pl.uid === uid);
    if (!p || p.status === 'eliminated') return {};
    if (room.privateRoles[uid] !== 'DECOY') {
      return { error: 'Only covert Decoys can execute sabotage protocols.', statusCode: 403 };
    }

    const sabType = String(action.sabotageType || '').toUpperCase() as ServerSabotageType;
    if (!VALID_SABOTAGES.has(sabType)) {
      return { error: 'Invalid sabotage protocol.', statusCode: 400 };
    }

    const cdKey = `sab:${uid}`;
    const readyAt = surv.cooldowns[cdKey] ?? 0;
    if (now < readyAt) {
      const wait = Math.ceil((readyAt - now) / 1000);
      return { error: `Sabotage module cooling down (${wait}s).`, statusCode: 429 };
    }

    surv.cooldowns[cdKey] = now + 24_000;
    surv.sabotageActive = sabType;
    const durationMs = sabType === 'CAMERA_OVERDRIVE' ? 22_000 : 18_000;
    surv.sabotageEndsAt = now + durationMs;
    if (sabType === 'CAMERA_OVERDRIVE') {
      surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + 10);
      pushEvent(surv, 'SABOTAGE: Camera Overdrive — +4 cameras & accelerated sweeps!', 'danger', now);
    } else if (sabType === 'LASER_LOCKDOWN') {
      pushEvent(surv, 'SABOTAGE: Laser Lockdown — objectives blocked until cleared!', 'danger', now);
    } else {
      pushEvent(surv, 'SABOTAGE: Signal Jam — operative task telemetry scrambled!', 'warn', now);
    }
    surv.camerasActive = recomputeCamerasActive(surv, now);

    if (surv.surveillanceLevel >= 100) {
      room.status = 'finished';
      room.phase = 'results';
      room.winner = 'DECOY';
      surv.winReason = 'Facility surveillance reached 100% during sabotage overdrive.';
    }

    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:report') {
    if (room.phase !== 'objectives') return {};
    room.status = 'voting';
    room.phase = 'discussion';
    surv.sweepActive = false;
    room.players.forEach((p) => {
      p.votedFor = '';
    });
    const reporter = room.players.find((pl) => pl.uid === uid)?.username ?? 'An operative';
    pushEvent(surv, `${reporter} called an emergency tactical briefing.`, 'warn', now);
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:vote') {
    if (room.phase !== 'discussion') return {};
    const p = room.players.find((pl) => pl.uid === uid);
    const targetUid = String(action.targetUid || '');
    if (p && p.status !== 'eliminated') p.votedFor = targetUid;

    const activePlayers = room.players.filter((pl) => pl.status !== 'eliminated');
    if (activePlayers.every((pl) => pl.votedFor !== '')) {
      const tally = new Map<string, number>();
      activePlayers.forEach((pl) => {
        tally.set(pl.votedFor, (tally.get(pl.votedFor) ?? 0) + 1);
      });
      let topUid = '';
      let topVotes = 0;
      for (const [candidate, votes] of tally.entries()) {
        if (votes > topVotes) {
          topVotes = votes;
          topUid = candidate;
        }
      }
      const eliminated = room.players.find((pl) => pl.uid === topUid);
      if (eliminated) eliminated.status = 'eliminated';

      const remainingDecoys = room.players.filter(
        (pl) => pl.status !== 'eliminated' && room.privateRoles[pl.uid] === 'DECOY'
      ).length;
      const remainingOperatives = room.players.filter(
        (pl) => pl.status !== 'eliminated' && room.privateRoles[pl.uid] === 'OPERATIVE'
      ).length;

      if (remainingDecoys === 0) {
        room.status = 'finished';
        room.phase = 'results';
        room.winner = 'OPERATIVE';
        surv.winReason = 'All covert Decoys were successfully isolated by vote.';
      } else if (remainingOperatives <= remainingDecoys) {
        room.status = 'finished';
        room.phase = 'results';
        room.winner = 'DECOY';
        surv.winReason = 'Covert Decoys gained operational majority.';
      } else {
        room.status = 'active';
        room.phase = 'objectives';
        surv.lastTickAt = now;
        surv.nextSweepAt = now + Math.max(10_000, Math.round(cfg.sweepIntervalSec * 800));
        pushEvent(
          surv,
          `${eliminated?.username ?? 'Target'} isolated. ${remainingDecoys} Decoy(s) remain active.`,
          room.privateRoles[topUid] === 'DECOY' ? 'success' : 'danger',
          now
        );
      }
    }
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'room:chat') {
    const clean = sanitizeChat(String(action.text || ''));
    if (!clean) return {};
    room.chat.push({
      id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: uid,
      senderName: sanitizeUsername(action.username, 'Operative'),
      text: clean,
      createdAt: new Date(now).toISOString(),
    });
    if (room.chat.length > 60) {
      room.chat = room.chat.slice(-40);
    }
    await saveRoom(room);
    return { chatUpdated: true };
  }

  if (type === 'room:leave') {
    room.players = room.players.filter((pl) => pl.uid !== uid);
    if (room.players.length === 0) {
      await deleteRoom(room.id);
      return { deleted: true };
    }
    if (room.hostId === uid) {
      room.hostId = room.players[0].uid;
    }
    await saveRoom(room);
    return { stateUpdated: true };
  }

  return { error: 'Unsupported room action.', statusCode: 400 };
}
