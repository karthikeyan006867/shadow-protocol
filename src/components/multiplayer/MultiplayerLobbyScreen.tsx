import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, Plus, Radio, Send, Shield, Users } from 'lucide-react';
import { CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import {
  createMultiplayerTransport,
  MultiplayerTransport,
} from '../../services/multiplayer/transport';
import { ChatMessage, Player, Room } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface MultiplayerLobbyScreenProps {
  player: Player;
  initialInviteCode?: string;
}

export const MultiplayerLobbyScreen: React.FC<MultiplayerLobbyScreenProps> = ({
  player,
  initialInviteCode,
}) => {
  const transportRef = useRef<MultiplayerTransport | null>(null);
  const [transportMode, setTransportMode] = useState<'websocket' | 'serverless' | 'unavailable' | 'loading'>('loading');
  const [publicRooms, setPublicRooms] = useState<Room[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [joinCode, setJoinCode] = useState(initialInviteCode ?? '');
  const [visibility, setVisibility] = useState<'public' | 'private' | 'friends'>('public');
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [mapId, setMapId] = useState('mission-03');
  const [durationMinutes, setDurationMinutes] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    createMultiplayerTransport().then(async (t) => {
      if (!mounted) return;
      transportRef.current = t;
      setTransportMode(t.mode);
      try {
        const rooms = await t.listPublicRooms();
        if (mounted) setPublicRooms(rooms);
      } catch {
        // Offline or unauthenticated
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!activeRoom || !transportRef.current) return;
    const unsub = transportRef.current.subscribe(activeRoom.id, player.uid, {
      onRoomUpdate: (next) => {
        if (!next) {
          setActiveRoom(null);
          return;
        }
        setActiveRoom(next);
      },
      onChatMessage: (msgs) => setChatMessages(msgs),
      onError: (msg) => setError(msg),
    });
    return unsub;
  }, [activeRoom?.id, player.uid]);

  const refreshRooms = async () => {
    if (!transportRef.current) return;
    setError('');
    try {
      const list = await transportRef.current.listPublicRooms();
      setPublicRooms(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch rooms.');
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transportRef.current) return;
    audioEngine.playClick();
    setError('');
    setBusy(true);
    try {
      const room = await transportRef.current.createRoom(player, {
        visibility,
        maxPlayers,
        mapId,
        durationMinutes,
      });
      setActiveRoom(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCode = async (codeOverride?: string) => {
    if (!transportRef.current) return;
    const target = (codeOverride ?? joinCode).trim().toUpperCase();
    if (!target) return;
    audioEngine.playClick();
    setError('');
    setBusy(true);
    try {
      const room = await transportRef.current.joinRoomByCode(player, target);
      setActiveRoom(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !transportRef.current || !chatInput.trim()) return;
    setError('');
    try {
      await transportRef.current.sendChat(activeRoom.id, player, chatInput.trim());
      setChatInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat blocked.');
    }
  };

  // Active Room View (Lobby / Objectives / Discussion & Voting / Results)
  if (activeRoom) {
    const isHost = activeRoom.hostId === player.uid;
    const me = activeRoom.players.find((p) => p.uid === player.uid);
    const mapInfo = CAMPAIGN_MISSIONS.find((m) => m.id === activeRoom.mapId);

    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0e1422] border border-slate-800 rounded-2xl p-5">
          <div>
            <p className="text-xs text-cyan-400 font-mono-tabular">
              Room Code: {activeRoom.roomCode} · {activeRoom.visibility.toUpperCase()} · Phase: {activeRoom.phase.toUpperCase()}
            </p>
            <h1 className="text-2xl font-bold text-white font-display mt-0.5">
              {mapInfo?.title ?? activeRoom.mapId}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {activeRoom.phase === 'lobby' && (
              <>
                <button
                  onClick={() => transportRef.current?.setReady(activeRoom.id, player.uid, !me?.ready)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    me?.ready
                      ? 'bg-emerald-600/25 border border-emerald-400/50 text-emerald-300'
                      : 'bg-[#131b2c] border border-slate-700 text-slate-200'
                  }`}
                >
                  {me?.ready ? 'Ready' : 'Mark Ready'}
                </button>
                {isHost && (
                  <button
                    onClick={() =>
                      transportRef.current?.startMatch(activeRoom.id, player.uid).catch((e) => setError(e.message))
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start Match
                  </button>
                )}
              </>
            )}
            <button
              onClick={async () => {
                await transportRef.current?.leaveRoom(activeRoom.id, player.uid);
                setActiveRoom(null);
              }}
              className="px-4 py-2 rounded-lg border border-rose-500/40 text-xs font-medium text-rose-300 hover:bg-rose-950/40"
            >
              Leave Room
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Private Role Banner (Visible ONLY to local player) */}
        {activeRoom.myRole && (
          <div
            className={`rounded-xl border p-4 flex items-center justify-between gap-4 ${
              activeRoom.myRole === 'DECOY'
                ? 'bg-rose-950/30 border-rose-500/50'
                : 'bg-cyan-950/30 border-cyan-500/50'
            }`}
          >
            <div className="flex items-center gap-3">
              <Shield className={`w-5 h-5 ${activeRoom.myRole === 'DECOY' ? 'text-rose-400' : 'text-cyan-400'}`} />
              <div>
                <p className="text-sm font-semibold text-white">
                  Private Role Assignment: {activeRoom.myRole}
                </p>
                <p className="text-xs text-slate-300">
                  {activeRoom.myRole === 'DECOY'
                    ? 'Secretly mislead operatives, stall objectives, and survive voting rounds.'
                    : 'Complete sector objectives and identify the covert Decoy during discussion.'}
                </p>
              </div>
            </div>
            <span className="text-[11px] text-slate-400">Encrypted · Hidden from other clients</span>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left: Players Roster & Phase Controls */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-cyan-400" />
                  Operatives ({activeRoom.players.length}/{activeRoom.maxPlayers})
                </h2>
                <span className="text-xs text-slate-400">Target: 4–8 players</span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {activeRoom.players.map((p) => (
                  <div
                    key={p.uid}
                    className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {p.username} {p.uid === activeRoom.hostId ? '(Host)' : ''}
                      </p>
                      <p className="text-xs text-slate-400 font-mono-tabular">
                        {activeRoom.phase === 'lobby'
                          ? p.ready
                            ? 'Ready'
                            : 'Waiting'
                          : `${p.objectivesDone} tasks · ${p.status}`}
                      </p>
                    </div>

                    {activeRoom.phase === 'discussion' && p.status !== 'eliminated' && (
                      <button
                        onClick={() => transportRef.current?.castVote(activeRoom.id, player.uid, p.uid)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                          me?.votedFor === p.uid
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#131b2c] border border-slate-700 text-slate-200 hover:border-rose-400'
                        }`}
                      >
                        {me?.votedFor === p.uid ? 'Voted' : 'Vote'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Active Match Phase Actions */}
            {activeRoom.phase === 'objectives' && (
              <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-4">
                <h3 className="text-base font-semibold text-white">Infiltration Phase</h3>
                <p className="text-sm text-slate-300">
                  Complete relay tasks across the sector or report suspicious signal interference to initiate a team discussion vote.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => transportRef.current?.completeObjective(activeRoom.id, player.uid)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Complete Sector Task
                  </button>
                  <button
                    onClick={() =>
                      transportRef.current?.callDiscussion(
                        activeRoom.id,
                        player.uid,
                        'Suspicious signal tampering reported'
                      )
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-600/20 border border-amber-500/50 hover:bg-amber-600/30 text-xs font-semibold text-amber-300"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    Report & Call Vote
                  </button>
                </div>
              </div>
            )}

            {activeRoom.phase === 'results' && (
              <div className="bg-[#0e1422] border border-emerald-500/40 rounded-2xl p-5 space-y-2">
                <h3 className="text-lg font-bold text-white">
                  Match Concluded — Winner: {activeRoom.winner}
                </h3>
                <p className="text-sm text-slate-300">
                  Server validated final vote tallies and objective counts.
                </p>
              </div>
            )}
          </div>

          {/* Right: Moderated Rate-Limited Chat */}
          <div className="lg:col-span-5 bg-[#0e1422] border border-slate-800 rounded-2xl p-5 flex flex-col h-[420px]">
            <h2 className="text-base font-semibold text-white mb-3">Tactical Comms</h2>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-slate-500">No transmissions yet.</p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="p-2.5 rounded-lg bg-[#080c14] border border-slate-800/80 text-xs">
                    <span className="font-semibold text-cyan-400">{m.senderName}: </span>
                    <span className="text-slate-200 break-words">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleSendChat} className="pt-3 mt-3 border-t border-slate-800 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={240}
                placeholder="Send comms message..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Room Browser & Creation
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white font-display">Multiplayer Lobby</h1>
          <p className="text-sm text-slate-400">
            4–8 player social deception rooms · Transport:{' '}
            {transportMode === 'websocket'
              ? 'Real-Time WebSocket Server'
              : transportMode === 'serverless'
              ? 'Vercel Serverless Sync (Neon)'
              : 'Offline Mode'}
          </p>
        </div>
        <button
          onClick={refreshRooms}
          className="px-4 py-2 rounded-lg bg-[#0e1422] border border-slate-700 hover:border-cyan-500/40 text-xs font-medium text-slate-200"
        >
          Refresh Rooms
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Host Room Form */}
        <form
          onSubmit={handleCreateRoom}
          className="lg:col-span-5 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-cyan-400" />
            Host New Room
          </h2>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Visibility</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['public', 'private', 'friends'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVisibility(v)}
                  className={`py-2 rounded-lg text-xs font-medium capitalize ${
                    visibility === v
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#080c14] border border-slate-800 text-slate-400'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Max Players (4–8)</label>
              <input
                type="number"
                min={4}
                max={8}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white font-mono-tabular"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Duration (Min)</label>
              <input
                type="number"
                min={3}
                max={15}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white font-mono-tabular"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Facility Sector</label>
            <select
              value={mapId}
              onChange={(e) => setMapId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white"
            >
              {CAMPAIGN_MISSIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.title}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold text-white"
          >
            {busy ? 'Creating Room...' : 'Create Room'}
          </button>
        </form>

        {/* Join by Code & Public Rooms */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-white">Join by Room Code</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={12}
                placeholder="Enter 6-character code"
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white font-mono-tabular uppercase"
              />
              <button
                onClick={() => handleJoinCode()}
                disabled={busy || !joinCode.trim()}
                className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold text-white whitespace-nowrap"
              >
                Join Room
              </button>
            </div>
          </div>

          <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-cyan-400" />
              Active Public Rooms
            </h2>
            {publicRooms.length === 0 ? (
              <p className="text-sm text-slate-400">
                No public rooms waiting right now. Host a room or enter a friend’s invite code.
              </p>
            ) : (
              <div className="space-y-2.5">
                {publicRooms.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800 flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white font-mono-tabular">
                        {r.roomCode} · {r.mapId}
                      </p>
                      <p className="text-xs text-slate-400">
                        {r.playerCount}/{r.maxPlayers} players · {r.durationMinutes} min
                      </p>
                    </div>
                    <button
                      onClick={() => handleJoinCode(r.roomCode)}
                      className="px-4 py-2 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-400 text-xs font-semibold text-white"
                    >
                      Join
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
