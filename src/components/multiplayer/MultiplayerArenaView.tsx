import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  LogOut,
  MessageSquare,
  Send,
  Shield,
  ShieldOff,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import { createThreeMission, ThreeMissionController } from '../../game/createThreeMission';
import { GADGETS } from '../../game/gadgets/gadgetCatalog';
import { expandMissionForBigArena } from '../../game/maps/arenaExpander';
import { SECURITY_TIER_CONFIGS } from '../../game/maps/campaignGenerator';
import { CameraPreset } from '../../game/three/ThreeMissionEngine';
import { MultiplayerTransport } from '../../services/multiplayer/transport';
import {
  ChatMessage,
  GadgetId,
  GameState,
  LivePlayerPose,
  Mission,
  Player,
  PuzzleData,
  Room,
  SabotageType,
  SecurityTier,
} from '../../types/game';
import { audioEngine } from '../../utils/audio';
import { PuzzleModal } from '../common/PuzzleModal';
import { VirtualJoystick } from '../common/VirtualJoystick';
import { TacticalMinimap, TacticalMinimapHandle } from './TacticalMinimap';

interface MultiplayerArenaViewProps {
  room: Room;
  baseMission: Mission;
  player: Player;
  transport: MultiplayerTransport;
  chatMessages: ChatMessage[];
  liveWorldRef: React.MutableRefObject<{
    players: Record<string, LivePlayerPose>;
    zoneRadiusFactor: number;
  }>;
  onLeaveRoom: () => void;
  onError: (msg: string) => void;
}

const SABOTAGE_ITEMS: Array<{ id: Exclude<SabotageType, 'NONE'>; label: string }> = [
  { id: 'CAMERA_OVERDRIVE', label: 'Overdrive' },
  { id: 'LASER_LOCKDOWN', label: 'Lockdown' },
  { id: 'SIGNAL_JAM', label: 'Jammer' },
];

export const MultiplayerArenaView: React.FC<MultiplayerArenaViewProps> = ({
  room,
  baseMission,
  player,
  transport,
  chatMessages,
  liveWorldRef,
  onLeaveRoom,
  onError,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ThreeMissionController | null>(null);
  const minimapRef = useRef<TacticalMinimapHandle>(null);
  const vitalsLastCommitRef = useRef(0);
  const roomRef = useRef(room);
  roomRef.current = room;

  const tier: SecurityTier =
    room.securityTier && SECURITY_TIER_CONFIGS[room.securityTier] ? room.securityTier : 'BLACK_SITE';

  // Keep arena geometry stable for the match once launched using roomCode seed + memberCount snapshot
  const initialMemberCountRef = useRef(Math.max(1, room.players.length));
  const arenaMission = useMemo(
    () =>
      expandMissionForBigArena(baseMission, {
        mode: 'multiplayer',
        tier,
        memberCount: initialMemberCountRef.current,
        seed: room.roomCode,
      }),
    [baseMission, tier, room.roomCode]
  );

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [hudVitals, setHudVitals] = useState(() => ({
    hp: 100,
    zonePct: Math.round((room.liveState?.zoneRadiusFactor ?? 1) * 100),
  }));
  const [minimapOpen, setMinimapOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('SHOULDER');
  const [crouching, setCrouching] = useState(false);
  const [commsOpen, setCommsOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [activePuzzle, setActivePuzzle] = useState<PuzzleData | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const isTouch =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900);

  const showToast = (text: string, tone: 'info' | 'success' | 'warn' | 'danger' = 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  };

  // Mount Three.js mega-arena once per room match
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ctrl = createThreeMission(el, {
      mission: arenaMission,
      difficulty: 'HARD',
      suitColor: player.cosmeticSuit,
      settings: player.settings,
      callbacks: {
        onStateChange: (next) => setGameState(next),
        onOpenPuzzle: (puzzle) => setActivePuzzle(puzzle),
        onToast: (msg, tone) => showToast(msg, tone),
        onMissionEnd: () => {},
        onCameraPresetChange: (p) => setCameraPreset(p),
      },
      multiplayer: {
        localUid: player.uid,
        onPoseEmit: (pose) => {
          transport.sendPlayerPose(roomRef.current.id, player.uid, {
            ...pose,
            username: player.username,
            suitColor: player.cosmeticSuit,
          });
        },
        onTaskComplete: (task) => {
          void transport
            .completeSharedTask(roomRef.current.id, player.uid, task.id, task.zoneDifficulty)
            .catch((err) => onError(err instanceof Error ? err.message : 'Task sync failed.'));
        },
        onPulseFire: (shot) => {
          void transport
            .firePulse(roomRef.current.id, player.uid, shot)
            .catch(() => {});
        },
        onMinimapSample: (snap) => {
          minimapRef.current?.drawSnapshot(snap);
          const now = performance.now();
          if (now - vitalsLastCommitRef.current >= 400) {
            const nextHp = Math.round(snap.localHp);
            const nextZone = Math.round(snap.zoneRadiusFactor * 100);
            vitalsLastCommitRef.current = now;
            setHudVitals((prev) =>
              prev.hp === nextHp && prev.zonePct === nextZone
                ? prev
                : { hp: nextHp, zonePct: nextZone }
            );
          }
        },
      },
    });
    ctrl.setCameraPreset('SHOULDER');
    controllerRef.current = ctrl;

    return () => {
      ctrl.destroy();
      controllerRef.current = null;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arenaMission, player.uid]);

  // Continuously feed real-time remote player poses from WS/HTTP ref into Three.js engine
  useEffect(() => {
    const id = window.setInterval(() => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      ctrl.syncRemotePlayers(liveWorldRef.current.players, player.uid);
      ctrl.setZoneRadiusFactor(liveWorldRef.current.zoneRadiusFactor);
    }, 80);
    return () => window.clearInterval(id);
  }, [liveWorldRef, player.uid]);

  // Sync authoritative room events (shared tasks completed, stunned bots, remote pulses, safe-zone)
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl || !room.liveState) return;
    ctrl.syncSharedTasksCompleted(room.liveState.completedTaskIds);
    ctrl.syncStunnedBots(room.liveState.stunnedBots);
    ctrl.spawnRemotePulses(room.liveState.recentPulses);
    ctrl.setZoneRadiusFactor(room.liveState.zoneRadiusFactor);
    if (Object.keys(room.liveState.players).length > 0) {
      liveWorldRef.current.players = {
        ...liveWorldRef.current.players,
        ...room.liveState.players,
      };
    }
    liveWorldRef.current.zoneRadiusFactor = room.liveState.zoneRadiusFactor;
  }, [room.liveState, liveWorldRef]);

  // Pause simulation during emergency voting discussion
  useEffect(() => {
    controllerRef.current?.setPaused(room.phase === 'discussion' || Boolean(activePuzzle));
  }, [room.phase, activePuzzle]);

  const me = room.players.find((p) => p.uid === player.uid);
  const isEliminated = me?.status === 'eliminated';
  const alertPct = Math.max(0, Math.min(100, Math.round(room.surveillanceLevel ?? 0)));
  const tasksRequired =
    room.tasksRequired ?? Math.max(5, initialMemberCountRef.current * 5);
  const completedSharedCount =
    room.liveState?.completedTaskIds.length ??
    room.players.reduce((s, p) => s + p.objectivesDone, 0);
  const alivePlayers = room.players.filter((p) => p.status !== 'eliminated').length;
  const activeSabotage =
    room.sabotageActive && room.sabotageActive !== 'NONE' ? room.sabotageActive : null;
  const zonePct = hudVitals.zonePct;
  const hp = hudVitals.hp;
  const recentEvents = [...(room.surveillanceEvents ?? [])].slice(-4).reverse();

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    try {
      await transport.sendChat(room.id, player, chatInput.trim());
      setChatInput('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Chat blocked.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#050911] overflow-hidden select-none">
      {/* Live 3D WebGL Arena Canvas */}
      <div ref={containerRef} className="w-full h-full relative" />

      {/* Top Cyber Telemetry Strip (no backdrop-blur over WebGL) */}
      <div className="fixed top-2 left-2 right-2 z-20 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        <div className="cyber-hud-chip rounded-xl px-3 py-2 pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tabular">
          <span className="font-bold text-cyan-300">{room.roomCode}</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-200">{tier}</span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-300">
            TASKS {completedSharedCount}/{tasksRequired}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-100">
            ALIVE {alivePlayers}/{room.players.length}
          </span>
          <span className="text-slate-600">·</span>
          <span className={alertPct >= 75 ? 'text-rose-400 font-bold' : alertPct >= 45 ? 'text-amber-300' : 'text-cyan-300'}>
            ALERT {alertPct}%
          </span>
          <span className="text-slate-600">·</span>
          <span className={zonePct <= 60 ? 'text-rose-400 font-bold' : 'text-sky-300'}>
            ZONE {zonePct}%
          </span>
          <div className="flex items-center gap-1.5 pl-1">
            <span className="text-[11px] text-slate-300">HP</span>
            <div className="w-16 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  hp <= 30 ? 'bg-rose-500' : hp <= 65 ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, hp))}%` }}
              />
            </div>
            <span className="text-[11px] text-white">{hp}</span>
          </div>
          {room.myRole && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                room.myRole === 'DECOY' ? 'text-rose-400' : 'text-cyan-300'
              }`}
            >
              <Shield className="w-3 h-3" />
              {room.myRole}
            </span>
          )}
        </div>

        {/* Top-Right Actions + Radar Minimap */}
        <div className="flex flex-col items-end gap-2 pointer-events-auto">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => controllerRef.current?.cycleCameraPreset()}
              className="cyber-hud-chip px-2.5 py-2 rounded-lg text-[11px] font-mono-tabular text-cyan-200 hover:border-cyan-400 inline-flex items-center gap-1"
            >
              <Camera className="w-3.5 h-3.5" />
              {cameraPreset}
            </button>
            <button
              onClick={() => setRosterOpen((v) => !v)}
              className="cyber-hud-chip px-2.5 py-2 rounded-lg text-[11px] text-slate-200 hover:border-cyan-400 inline-flex items-center gap-1"
            >
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              {room.players.length}
            </button>
            <button
              onClick={() => setCommsOpen((v) => !v)}
              className="cyber-hud-chip px-2.5 py-2 rounded-lg text-[11px] text-slate-200 hover:border-cyan-400 inline-flex items-center gap-1"
            >
              <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
              Comms
            </button>
            <button
              onClick={() => setMinimapOpen((v) => !v)}
              className="cyber-hud-chip px-2 py-2 rounded-lg text-slate-300 hover:border-cyan-400"
              aria-label="Toggle radar"
            >
              {minimapOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={onLeaveRoom}
              className="px-2.5 py-2 rounded-lg bg-rose-950/90 border border-rose-500/50 text-rose-200 hover:bg-rose-900 text-[11px] inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave
            </button>
          </div>

          {minimapOpen && (
            <TacticalMinimap ref={minimapRef} mission={arenaMission} compact={isTouch} />
          )}
        </div>
      </div>

      {/* Active Sabotage Alert Banner */}
      {activeSabotage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-xl bg-rose-950/95 border border-rose-500/70 text-xs text-rose-100 flex items-center gap-3">
          <Zap className="w-4 h-4 text-rose-400 shrink-0" />
          <span className="font-semibold">SABOTAGE: {activeSabotage.replace('_', ' ')}</span>
          {!isEliminated && (
            <button
              onClick={() =>
                void transport
                  .clearSabotage(room.id, player.uid)
                  .catch((e) => onError(e instanceof Error ? e.message : 'Failed to clear sabotage.'))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold"
            >
              <Wrench className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>
      )}

      {/* Compact Left Live Event Feed */}
      {!isTouch && recentEvents.length > 0 && (
        <div className="fixed top-20 left-2 z-10 w-64 space-y-1 pointer-events-none">
          {recentEvents.map((ev) => (
            <div
              key={ev.id}
              className="px-2.5 py-1.5 rounded-lg bg-[#050911]/85 border border-slate-700/70 text-[11px] text-slate-200 leading-tight"
            >
              {ev.message}
            </div>
          ))}
        </div>
      )}

      {/* Transient Center-Top Toast */}
      {toast && (
        <div
          className={`fixed top-28 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg border text-xs font-semibold pointer-events-none ${
            toast.tone === 'danger'
              ? 'bg-rose-950/95 border-rose-500 text-rose-100'
              : toast.tone === 'warn'
              ? 'bg-amber-950/95 border-amber-500 text-amber-100'
              : toast.tone === 'success'
              ? 'bg-emerald-950/95 border-emerald-500 text-emerald-100'
              : 'bg-[#081020]/95 border-cyan-500/60 text-cyan-100'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Slide-out Squad Roster Drawer */}
      {rosterOpen && (
        <div className="fixed top-16 right-2 z-30 w-64 cyber-hud-chip rounded-xl p-3 space-y-2 max-h-72 overflow-y-auto">
          <div className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wide">
            Live Squad ({room.players.length}/{room.maxPlayers})
          </div>
          {room.players.map((p) => {
            const live = liveWorldRef.current.players[p.uid];
            return (
              <div
                key={p.uid}
                className="px-2.5 py-1.5 rounded-lg bg-[#050911] border border-slate-800 flex items-center justify-between text-xs"
              >
                <span className="truncate text-slate-100">
                  {p.username}
                  {p.uid === player.uid ? ' (You)' : ''}
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {p.status === 'eliminated'
                    ? 'OUT'
                    : `${live?.hp ?? 100} HP · ${p.objectivesDone}t`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-out Comms Drawer */}
      {commsOpen && (
        <div className="fixed bottom-24 right-2 z-30 w-72 cyber-hud-chip rounded-xl p-3 flex flex-col h-64">
          <div className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wide mb-2">
            Squad Comms
          </div>
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs">
            {chatMessages.length === 0 ? (
              <p className="text-slate-500">No transmissions yet.</p>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="p-2 rounded bg-[#050911] border border-slate-800">
                  <span className="font-semibold text-cyan-400">{m.senderName}: </span>
                  <span className="text-slate-200 break-words">{m.text}</span>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleSendChat} className="pt-2 mt-2 border-t border-slate-800 flex gap-1.5">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={200}
              placeholder="Transmit..."
              className="flex-1 px-2.5 py-1.5 rounded bg-[#050911] border border-slate-700 text-xs text-white focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white"
              aria-label="Send comms"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Bottom Controls Dock (FreeFire-style Fire/Interact/Crouch/Gadgets) */}
      {isTouch && (
        <div className="fixed bottom-4 left-4 z-20">
          <VirtualJoystick
            onChange={(vx, vy) => controllerRef.current?.setJoystickVector(vx, vy)}
          />
        </div>
      )}

      <div className="fixed bottom-3 right-3 z-20 flex flex-col items-end gap-2">
        {room.myRole === 'DECOY' && !isEliminated && (
          <div className="flex items-center gap-1.5">
            {SABOTAGE_ITEMS.map((sb) => (
              <button
                key={sb.id}
                disabled={Boolean(activeSabotage)}
                onClick={() =>
                  void transport
                    .triggerSabotage(room.id, player.uid, sb.id)
                    .catch((e) => onError(e instanceof Error ? e.message : 'Sabotage unavailable.'))
                }
                className="px-2.5 py-1.5 rounded-lg bg-rose-950/90 border border-rose-500/60 text-[11px] font-semibold text-rose-200 disabled:opacity-40"
              >
                {sb.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {!isEliminated && (
            <>
              <button
                onClick={() => controllerRef.current?.triggerFirePulse()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg"
              >
                <Crosshair className="w-4 h-4" />
                EMP [F]
              </button>
              <button
                onClick={() => controllerRef.current?.triggerInteract()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 border border-cyan-300/60 text-white text-xs font-bold"
              >
                SYNC [E]
              </button>
              <button
                onClick={() => {
                  const next = !crouching;
                  setCrouching(next);
                  controllerRef.current?.setCrouching(next);
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold ${
                  crouching
                    ? 'bg-emerald-600/90 border-emerald-300/70 text-white'
                    : 'cyber-hud-chip text-slate-200'
                }`}
              >
                {crouching ? 'LOW [X]' : 'CROUCH'}
              </button>
              <button
                onClick={() =>
                  void transport
                    .jamCameras(room.id, player.uid)
                    .catch((e) => onError(e instanceof Error ? e.message : 'Jam cooling down.'))
                }
                className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-950/90 border border-emerald-500/50 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1"
              >
                <ShieldOff className="w-3.5 h-3.5" />
                Jam
              </button>
              <button
                onClick={() =>
                  void transport
                    .callDiscussion(room.id, player.uid, 'Emergency signal tampering report')
                    .catch((e) => onError(e instanceof Error ? e.message : 'Report unavailable.'))
                }
                className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-950/90 border border-amber-500/50 text-amber-200 text-xs font-semibold inline-flex items-center gap-1"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Vote
              </button>
            </>
          )}
        </div>

        {/* Compact Gadget Bar */}
        {!isTouch && (
          <div className="flex items-center gap-1.5">
            {GADGETS.map((g, idx) => {
              const cd = Math.ceil(gameState?.gadgetCooldowns[g.id as GadgetId] ?? 0);
              return (
                <button
                  key={g.id}
                  disabled={cd > 0}
                  onClick={() => controllerRef.current?.triggerGadget(g.id as GadgetId)}
                  className="cyber-hud-chip px-2.5 py-1.5 rounded-lg text-[11px] font-mono-tabular text-slate-200 disabled:opacity-45 hover:border-cyan-400"
                >
                  [{idx + 1}] {g.name.split(' ')[0]}
                  {cd > 0 ? ` ${cd}s` : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Emergency Discussion & Voting Overlay */}
      {room.phase === 'discussion' && (
        <div className="fixed inset-0 z-40 bg-[#050911]/88 flex items-center justify-center p-4">
          <div className="cyber-panel rounded-2xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white font-display">Emergency Briefing</h2>
                <p className="text-xs text-slate-400">
                  Vote to eject a suspected Decoy or monitor squad task progress.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-amber-300">
                {alertPct}% Alert
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto">
              {room.players.map((p) => (
                <div
                  key={p.uid}
                  className="p-3 rounded-xl bg-[#050911] border border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{p.username}</p>
                    <p className="text-[11px] text-slate-400 font-mono-tabular">
                      {p.objectivesDone} tasks · {p.status}
                    </p>
                  </div>
                  {p.status !== 'eliminated' && (
                    <button
                      disabled={isEliminated}
                      onClick={() =>
                        void transport
                          .castVote(room.id, player.uid, p.uid)
                          .catch((e) => onError(e instanceof Error ? e.message : 'Vote failed.'))
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 ${
                        me?.votedFor === p.uid
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-800 border border-slate-600 text-slate-200 hover:border-rose-400'
                      }`}
                    >
                      {me?.votedFor === p.uid ? 'Voted' : 'Vote'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Puzzle Modal for Medium / Hard Shared Tasks */}
      <PuzzleModal
        puzzle={activePuzzle}
        onSolve={(id) => {
          setActivePuzzle(null);
          controllerRef.current?.completePuzzle(id);
        }}
        onClose={() => setActivePuzzle(null)}
      />
    </div>
  );
};
