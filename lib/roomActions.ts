import {
  deleteRoom,
  sanitizeUsername,
  saveRoom,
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

export function createInitialSurveillance(
  tierInput: unknown,
  playerCount: number,
  now = Date.now()
): ServerSurveillance {
  const tier = normalizeSecurityTier(tierInput);
  const cfg = TIER_TUNING[tier];
  const safeCount = Math.max(2, playerCount);
  const decoysCount = cfg.maxDecoys >= 2 && safeCount >= 6 ? 2 : 1;
  const operativesCount = Math.max(1, safeCount - decoysCount);
  return {
    securityTier: tier,
    surveillanceLevel: 0,
    camerasTotal: cfg.baseCamerasTotal,
    camerasActive: cfg.baseCamerasTotal,
    tasksRequired: Math.max(4, Math.ceil(operativesCount * cfg.tasksPerPlayer)),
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
        message: `Security protocol set to ${tier.replace('_', ' ')} (${cfg.baseCamerasTotal} optical arrays armed).`,
        severity: 'info',
        at: new Date(now).toISOString(),
      },
    ],
  };
}

function ensureSurveillance(room: ServerRoom, now = Date.now()): ServerSurveillance {
  if (!room.surveillance || !VALID_TIERS.has(room.surveillance.securityTier)) {
    room.surveillance = createInitialSurveillance('BLACK_SITE', room.players.length || 4, now);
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

  if (surv.surveillanceLevel >= 100) {
    surv.surveillanceLevel = 100;
    room.status = 'finished';
    room.phase = 'results';
    room.winner = 'DECOY';
    surv.winReason = 'Facility surveillance reached 100% — total lockdown triggered.';
    pushEvent(surv, 'LOCKDOWN TRIGGERED! Covert Decoy wins the operation.', 'danger', now);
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
    tasksRequired: surv?.tasksRequired ?? Math.max(4, room.players.length * 2),
    decoysCount: surv?.decoysCount ?? 1,
    sabotageActive: surv?.sabotageActive ?? 'NONE',
    sabotageEndsAt: surv?.sabotageEndsAt ?? 0,
    sweepActive: Boolean(surv?.sweepActive),
    sweepEndsAt: surv?.sweepEndsAt ?? 0,
    jammedUntil: surv?.jammedUntil ?? 0,
    surveillanceEvents: (surv?.events ?? []).slice(-8),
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
  }
): Promise<RoomActionResult> {
  const { type } = action;
  const now = Date.now();
  const surv = ensureSurveillance(room, now);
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
    if (room.players.length < 2) {
      return { error: 'Need at least 2 operatives to launch.', statusCode: 400 };
    }

    const decoysCount = cfg.maxDecoys >= 2 && room.players.length >= 6 ? 2 : 1;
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
        message: `Operation live (${surv.securityTier.replace('_', ' ')}): ${nextSurv.tasksRequired} tasks required, ${decoysCount} covert Decoy(s) active.`,
        severity: 'info',
        at: new Date(now).toISOString(),
      },
    ];
    room.surveillance = nextSurv;
    room.winner = 'NONE';
    room.status = 'active';
    room.phase = 'objectives';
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

    const role = room.privateRoles[uid];
    const isJammed = now < surv.jammedUntil;

    if (role === 'DECOY') {
      // Decoy fakes a task visually while spiking facility surveillance
      p.objectivesDone += 1;
      surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + 6);
      pushEvent(surv, `Anomalous telemetry spike detected during terminal sync (+6% alert).`, 'warn', now);
    } else {
      p.objectivesDone += 1;
      if (surv.sweepActive && !isJammed) {
        surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + cfg.sweepAlertPenalty);
        pushEvent(
          surv,
          `${p.username} triggered a radar sweep while syncing (+${cfg.sweepAlertPenalty}% alert)!`,
          'danger',
          now
        );
      } else {
        surv.surveillanceLevel = Math.min(100, surv.surveillanceLevel + (isJammed ? 1 : 4));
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
      pushEvent(surv, 'LOCKDOWN TRIGGERED! Covert Decoy wins.', 'danger', now);
    } else if (totalDone >= surv.tasksRequired) {
      room.status = 'finished';
      room.phase = 'results';
      room.winner = 'OPERATIVE';
      surv.winReason = `All ${surv.tasksRequired} sector objectives secured before lockdown.`;
      pushEvent(surv, 'All sector objectives synchronized! Operatives win.', 'success', now);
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
