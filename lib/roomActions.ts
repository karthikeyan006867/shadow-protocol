import { deleteRoom, sanitizeUsername, saveRoom, ServerRoom } from './serverDb.js';

export function sanitizeChat(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '[link removed]')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 240);
}

export function serializeRoomForPlayer(room: ServerRoom, uid: string) {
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
  }
): Promise<RoomActionResult> {
  const { type } = action;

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
    const decoyIdx = Math.floor(Math.random() * room.players.length);
    room.privateRoles = {};
    room.players.forEach((p, idx) => {
      room.privateRoles[p.uid] = idx === decoyIdx ? 'DECOY' : 'OPERATIVE';
      p.objectivesDone = 0;
      p.votedFor = '';
    });
    room.status = 'active';
    room.phase = 'objectives';
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:objective') {
    if (room.phase !== 'objectives') return {};
    const p = room.players.find((pl) => pl.uid === uid);
    if (p && p.status !== 'eliminated') p.objectivesDone += 1;
    const totalDone = room.players
      .filter((pl) => room.privateRoles[pl.uid] === 'OPERATIVE')
      .reduce((acc, pl) => acc + pl.objectivesDone, 0);
    if (totalDone >= Math.max(3, room.players.length * 2)) {
      room.status = 'finished';
      room.phase = 'results';
      room.winner = 'OPERATIVE';
    }
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'match:report') {
    if (room.phase !== 'objectives') return {};
    room.status = 'voting';
    room.phase = 'discussion';
    room.players.forEach((p) => {
      p.votedFor = '';
    });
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

      if (room.privateRoles[topUid] === 'DECOY') {
        room.status = 'finished';
        room.phase = 'results';
        room.winner = 'OPERATIVE';
      } else {
        const remainingOperatives = room.players.filter(
          (pl) => pl.status !== 'eliminated' && room.privateRoles[pl.uid] === 'OPERATIVE'
        ).length;
        if (remainingOperatives <= 1) {
          room.status = 'finished';
          room.phase = 'results';
          room.winner = 'DECOY';
        } else {
          room.status = 'active';
          room.phase = 'objectives';
        }
      }
    }
    await saveRoom(room);
    return { stateUpdated: true };
  }

  if (type === 'room:chat') {
    const clean = sanitizeChat(String(action.text || ''));
    if (!clean) return {};
    room.chat.push({
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: uid,
      senderName: sanitizeUsername(action.username, 'Operative'),
      text: clean,
      createdAt: new Date().toISOString(),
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
    await saveRoom(room);
    return { stateUpdated: true };
  }

  return { error: 'Unsupported room action.', statusCode: 400 };
}
