import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Crosshair,
  Lock,
  Play,
  Plus,
  Radio,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldOff,
  Users,
  WifiOff,
  Wrench,
  Zap,
} from 'lucide-react';
import { expandMissionForBigArena } from '../../game/maps/arenaExpander';
import {
  createMultiplayerMissionVariant,
  SECURITY_TIER_CONFIGS,
} from '../../game/maps/campaignGenerator';
import { CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import { SECTOR_THEMES } from '../../game/three/themes';
import {
  createMultiplayerTransport,
  MultiplayerTransport,
} from '../../services/multiplayer/transport';
import {
  ChatMessage,
  LivePlayerPose,
  Mission,
  Player,
  PuzzleData,
  Room,
  SabotageType,
  SecurityTier,
  Settings,
} from '../../types/game';
import { audioEngine } from '../../utils/audio';
import { PuzzleModal } from '../common/PuzzleModal';
import { GameViewport } from '../dashboard/GameViewport';
import { MultiplayerArenaView } from './MultiplayerArenaView';

interface MultiplayerLobbyScreenProps {
  player: Player;
  initialInviteCode?: string;
  onUpdateSettings: (partial: Partial<Settings>) => void;
}

const SECURITY_TIERS: SecurityTier[] = ['HIGH_SEC', 'BLACK_SITE', 'LOCKDOWN', 'APEX'];

const SABOTAGE_META: Record<
  Exclude<SabotageType, 'NONE'>,
  { label: string; desc: string }
> = {
  CAMERA_OVERDRIVE: {
    label: 'Camera Overdrive',
    desc: '+4 arrays, faster sweeps & +90% alert rate',
  },
  LASER_LOCKDOWN: {
    label: 'Laser Lockdown',
    desc: 'Blocks sector task uploads until cleared',
  },
  SIGNAL_JAM: {
    label: 'Signal Jam',
    desc: 'Masks teammate task counts on the roster',
  },
};

function formatCountdown(targetMs: number | undefined, nowMs: number): string {
  if (!targetMs || targetMs <= nowMs) return '0s';
  return `${Math.ceil((targetMs - nowMs) / 1000)}s`;
}

function getTier(raw?: SecurityTier): SecurityTier {
  if (raw && SECURITY_TIER_CONFIGS[raw]) return raw;
  return 'BLACK_SITE';
}

function getMissionChapter(mission: Mission): number {
  if (typeof mission.chapterIndex === 'number') {
    return Math.max(0, Math.min(SECTOR_THEMES.length - 1, mission.chapterIndex));
  }
  return Math.max(0, Math.min(SECTOR_THEMES.length - 1, Math.floor((mission.index - 1) / 10)));
}

export const MultiplayerLobbyScreen: React.FC<MultiplayerLobbyScreenProps> = ({
  player,
  initialInviteCode,
  onUpdateSettings,
}) => {
  const transportRef = useRef<MultiplayerTransport | null>(null);
  const taskCounterRef = useRef(0);
  const liveWorldRef = useRef<{
    players: Record<string, LivePlayerPose>;
    zoneRadiusFactor: number;
  }>({ players: {}, zoneRadiusFactor: 1 });

  const [transportMode, setTransportMode] = useState<
    'websocket' | 'serverless' | 'unavailable' | 'loading'
  >('loading');
  const [publicRooms, setPublicRooms] = useState<Room[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [joinCode, setJoinCode] = useState(initialInviteCode ?? '');
  const [visibility, setVisibility] = useState<'public' | 'private' | 'friends'>('public');
  const [securityTier, setSecurityTier] = useState<SecurityTier>('BLACK_SITE');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [mapId, setMapId] = useState('mission-03');
  const [sectorSearch, setSectorSearch] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(8);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [practiceMission, setPracticeMission] = useState<Mission | null>(null);
  const [practiceFromActiveRoom, setPracticeFromActiveRoom] = useState(false);
  const [practiceBanner, setPracticeBanner] = useState<{
    tone: 'success' | 'warn' | 'info';
    text: string;
  } | null>(null);
  const [pendingTaskPuzzle, setPendingTaskPuzzle] = useState<PuzzleData | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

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

  const activeRoomId = activeRoom?.id ?? null;

  useEffect(() => {
    if (!activeRoomId || !transportRef.current) return;
    const unsub = transportRef.current.subscribe(activeRoomId, player.uid, {
      onRoomUpdate: (next) => {
        if (!next) {
          setActiveRoom(null);
          return;
        }
        setActiveRoom(next);
      },
      onChatMessage: (msgs) => setChatMessages(msgs),
      onError: (msg) => setError(msg),
      onWorldPlayers: (players, zoneRadiusFactor) => {
        liveWorldRef.current = { players, zoneRadiusFactor };
      },
    });
    return unsub;
  }, [activeRoomId, player.uid]);

  useEffect(() => {
    if (!activeRoomId) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeRoomId]);

  const selectedMission = useMemo(
    () => CAMPAIGN_MISSIONS.find((m) => m.id === mapId) ?? CAMPAIGN_MISSIONS[0],
    [mapId]
  );

  const groupedMissions = useMemo(() => {
    const query = sectorSearch.trim().toLowerCase();
    const groups = SECTOR_THEMES.map((theme) => ({
      theme,
      missions: [] as Mission[],
    }));
    let containsSelected = false;

    for (const mission of CAMPAIGN_MISSIONS) {
      const chapter = getMissionChapter(mission);
      const theme = SECTOR_THEMES[chapter];
      if (query) {
        const hay = `${mission.code} ${mission.title} ${mission.sector} ${theme.name} sector ${theme.roman}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }
      if (mission.id === mapId) containsSelected = true;
      groups[chapter].missions.push(mission);
    }

    const nonEmpty = groups.filter((g) => g.missions.length > 0);
    return { groups: nonEmpty, containsSelected };
  }, [sectorSearch, mapId]);

  const selectedTierCfg = SECURITY_TIER_CONFIGS[securityTier];
  const selectedGuardCount = useMemo(
    () => selectedMission.npcs.filter((n) => n.kind === 'GUARD').length,
    [selectedMission]
  );
  const expandedPreview = useMemo(
    () =>
      expandMissionForBigArena(selectedMission, {
        mode: 'multiplayer',
        tier: securityTier,
        memberCount: Math.max(1, Math.min(12, maxPlayers)),
      }),
    [selectedMission, securityTier, maxPlayers]
  );

  const runAction = async (fn: () => Promise<void> | undefined, fallbackMsg: string) => {
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackMsg);
    }
  };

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
    setPracticeBanner(null);
    setBusy(true);
    try {
      const room = await transportRef.current.createRoom(player, {
        visibility,
        maxPlayers,
        mapId,
        durationMinutes,
        securityTier,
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
    setPracticeBanner(null);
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

  const launch3DInfiltration = (base: Mission, tier: SecurityTier, fromRoom: boolean) => {
    audioEngine.playClick();
    setError('');
    setPracticeBanner(null);
    setPendingTaskPuzzle(null);
    setPracticeFromActiveRoom(fromRoom);
    const variant = createMultiplayerMissionVariant(base, tier);
    setPracticeMission(
      expandMissionForBigArena(variant, {
        mode: 'multiplayer',
        tier,
        memberCount: fromRoom && activeRoom ? Math.max(1, activeRoom.players.length) : 2,
      })
    );
  };

  // Full-screen 3D High-Sec Sector Infiltration / Practice overlay
  if (practiceMission) {
    return (
      <div className="fixed inset-0 z-50 bg-[#070b12]">
        <GameViewport
          mission={practiceMission}
          difficulty="HARD"
          player={player}
          onUpdateSettings={onUpdateSettings}
          onCompleteMission={(won) => {
            const title = practiceMission.title;
            const linkedToRoom = practiceFromActiveRoom;
            setPracticeMission(null);
            setPracticeFromActiveRoom(false);

            if (won && linkedToRoom && activeRoom) {
              if (activeRoom.phase === 'objectives') {
                void runAction(
                  () => transportRef.current?.completeObjective(activeRoom.id, player.uid),
                  'Could not sync completed 3D objective.'
                );
                setPracticeBanner({
                  tone: 'success',
                  text: `3D sector infiltration cleared (${title}) — objective synced with room.`,
                });
              } else {
                setPracticeBanner({
                  tone: 'info',
                  text: `3D infiltration cleared — room moved to ${activeRoom.phase.toUpperCase()}.`,
                });
              }
            } else if (won) {
              setPracticeBanner({
                tone: 'success',
                text: `High-Sec practice cleared: ${title}.`,
              });
            } else {
              setPracticeBanner({
                tone: 'warn',
                text: `Infiltration failed (${title}) — returned to ${linkedToRoom ? 'room' : 'lobby'}.`,
              });
            }
          }}
          onAbortMission={() => {
            setPracticeMission(null);
            setPracticeFromActiveRoom(false);
          }}
        />
      </div>
    );
  }

  // Full-screen Real-Time 3D Multiplayer Arena during live match (FreeFire-style players + bots + shrinking zone)
  if (
    activeRoom &&
    transportRef.current &&
    (activeRoom.phase === 'objectives' || activeRoom.phase === 'discussion')
  ) {
    const mapInfo =
      CAMPAIGN_MISSIONS.find((m) => m.id === activeRoom.mapId) ?? CAMPAIGN_MISSIONS[0];
    return (
      <MultiplayerArenaView
        room={activeRoom}
        baseMission={mapInfo}
        player={player}
        transport={transportRef.current}
        chatMessages={chatMessages}
        liveWorldRef={liveWorldRef}
        onLeaveRoom={async () => {
          await transportRef.current?.leaveRoom(activeRoom.id, player.uid);
          liveWorldRef.current = { players: {}, zoneRadiusFactor: 1 };
          setActiveRoom(null);
        }}
        onError={(msg) => setError(msg)}
      />
    );
  }

  // Active Room View (Lobby / Results)
  if (activeRoom) {
    const isHost = activeRoom.hostId === player.uid;
    const me = activeRoom.players.find((p) => p.uid === player.uid);
    const mapInfo = CAMPAIGN_MISSIONS.find((m) => m.id === activeRoom.mapId) ?? CAMPAIGN_MISSIONS[0];
    const roomTier = getTier(activeRoom.securityTier);
    const tierCfg = SECURITY_TIER_CONFIGS[roomTier];

    const alertPct = Math.max(0, Math.min(100, Math.round(activeRoom.surveillanceLevel ?? 0)));
    const alertBarClass =
      alertPct >= 75 ? 'bg-rose-500' : alertPct >= 45 ? 'bg-amber-400' : 'bg-emerald-400';
    const alertTextClass =
      alertPct >= 75 ? 'text-rose-300' : alertPct >= 45 ? 'text-amber-300' : 'text-emerald-300';

    const isJammed = Boolean(activeRoom.jammedUntil && activeRoom.jammedUntil > nowMs);
    const isSweepLive = Boolean(activeRoom.sweepActive) && !isJammed;
    const activeSabotage =
      activeRoom.sabotageActive && activeRoom.sabotageActive !== 'NONE'
        ? activeRoom.sabotageActive
        : null;
    const isLaserLocked = activeSabotage === 'LASER_LOCKDOWN';
    const isSignalJammed = activeSabotage === 'SIGNAL_JAM';
    const isEliminated = me?.status === 'eliminated';

    const camerasTotal = activeRoom.camerasTotal ?? tierCfg.baseCamerasTotal;
    const camerasActive = activeRoom.camerasActive ?? camerasTotal;
    const reportedTasks = activeRoom.players.reduce((sum, p) => sum + p.objectivesDone, 0);
    const tasksRequired = activeRoom.tasksRequired ?? Math.max(4, activeRoom.players.length * 2);
    const decoysCount = activeRoom.decoysCount ?? tierCfg.maxDecoys;
    const recentEvents = [...(activeRoom.surveillanceEvents ?? [])].slice(-8).reverse();

    const handleTriggerTask = () => {
      if (isLaserLocked || isEliminated || !transportRef.current) return;
      audioEngine.playClick();
      if (tierCfg.requiresPuzzleOnTask && activeRoom.myRole === 'OPERATIVE') {
        taskCounterRef.current += 1;
        const seq = taskCounterRef.current;
        setPendingTaskPuzzle({
          interactableId: `mp-task-${activeRoom.id}-${seq}`,
          title: `${tierCfg.label} Security Relay #${seq}`,
          puzzleType: seq % 2 === 1 ? 'circuit' : 'cipher',
          nodeCount: roomTier === 'APEX' || roomTier === 'LOCKDOWN' ? 6 : 5,
        });
        return;
      }
      void runAction(
        () => transportRef.current?.completeObjective(activeRoom.id, player.uid),
        'Unable to submit sector task.'
      );
    };

    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Room Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0e1422] border border-slate-800 rounded-2xl p-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
              <span className="text-cyan-400">Room {activeRoom.roomCode}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300 uppercase">{activeRoom.visibility}</span>
              <span className="text-slate-600">·</span>
              <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${tierCfg.badgeClass}`}>
                {tierCfg.label.toUpperCase()}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300 uppercase">{activeRoom.phase}</span>
            </div>
            <h1 className="text-2xl font-bold text-white font-display">
              {mapInfo.code} — {mapInfo.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeRoom.phase === 'lobby' && (
              <>
                <button
                  onClick={() =>
                    void runAction(
                      () => transportRef.current?.setReady(activeRoom.id, player.uid, !me?.ready),
                      'Could not update ready state.'
                    )
                  }
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    me?.ready
                      ? 'bg-emerald-600/25 border border-emerald-400/50 text-emerald-300'
                      : 'bg-[#131b2c] border border-slate-700 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  {me?.ready ? 'Ready' : 'Mark Ready'}
                </button>
                {isHost && (
                  <button
                    onClick={() =>
                      void runAction(
                        () => transportRef.current?.startMatch(activeRoom.id, player.uid),
                        'Could not start match.'
                      )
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
                setPendingTaskPuzzle(null);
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

        {practiceBanner && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              practiceBanner.tone === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : practiceBanner.tone === 'warn'
                ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                : 'bg-cyan-950/40 border-cyan-500/40 text-cyan-200'
            }`}
          >
            <span>{practiceBanner.text}</span>
            <button
              onClick={() => setPracticeBanner(null)}
              className="text-[11px] opacity-80 hover:opacity-100 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Private Role Banner (Visible ONLY to local player) */}
        {activeRoom.myRole && (
          <div
            className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
              activeRoom.myRole === 'DECOY'
                ? 'bg-rose-950/30 border-rose-500/50'
                : 'bg-cyan-950/30 border-cyan-500/50'
            }`}
          >
            <div className="flex items-center gap-3">
              <Shield
                className={`w-5 h-5 shrink-0 ${
                  activeRoom.myRole === 'DECOY' ? 'text-rose-400' : 'text-cyan-400'
                }`}
              />
              <div>
                <p className="text-sm font-semibold text-white">
                  Private Role Assignment: {activeRoom.myRole}
                </p>
                <p className="text-xs text-slate-300">
                  {activeRoom.myRole === 'DECOY'
                    ? 'Drive facility alert to 100% with sabotage or survive voting. Fake tasks add +6% alert.'
                    : `Finish ${tasksRequired} verified operative tasks or eject all Decoys before lockdown hits 100%.`}
                </p>
              </div>
            </div>
            <span className="text-[11px] text-slate-400">Encrypted · Hidden from other clients</span>
          </div>
        )}

        {/* Live Surveillance HUD */}
        {(activeRoom.phase === 'objectives' || activeRoom.phase === 'discussion') && (
          <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className={`w-4 h-4 ${alertTextClass}`} />
                <h2 className="text-sm font-semibold text-white uppercase tracking-wide">
                  Facility Surveillance Telemetry
                </h2>
              </div>
              <span className={`text-xs font-mono-tabular font-semibold ${alertTextClass}`}>
                {alertPct}% Alert · Lockdown at 100%
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-[#080c14] border border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${alertBarClass}`}
                style={{ width: `${alertPct}%` }}
              />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-[#080c14] border border-slate-800">
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-cyan-400" />
                  Active Cameras
                </p>
                <p className="text-base font-bold text-white font-mono-tabular mt-0.5">
                  {camerasActive}/{camerasTotal}
                  {isJammed && (
                    <span className="ml-2 text-[11px] font-medium text-emerald-300">
                      JAMMED {formatCountdown(activeRoom.jammedUntil, nowMs)}
                    </span>
                  )}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[#080c14] border border-slate-800">
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" />
                  Reported Tasks
                </p>
                <p className="text-base font-bold text-white font-mono-tabular mt-0.5">
                  {isSignalJammed ? 'MASKED' : `${reportedTasks}/${tasksRequired}`}
                  <span className="ml-2 text-[11px] font-normal text-slate-400">
                    (You: {me?.objectivesDone ?? 0})
                  </span>
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[#080c14] border border-slate-800">
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-amber-400" />
                  Sweep Status
                </p>
                <p
                  className={`text-base font-bold font-mono-tabular mt-0.5 ${
                    isSweepLive
                      ? 'text-amber-300'
                      : isJammed
                      ? 'text-emerald-300'
                      : 'text-slate-200'
                  }`}
                >
                  {isSweepLive
                    ? `SWEEP ${formatCountdown(activeRoom.sweepEndsAt, nowMs)}`
                    : isJammed
                    ? 'JAMMED'
                    : 'CLEAR'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[#080c14] border border-slate-800">
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                  Active Decoys
                </p>
                <p className="text-base font-bold text-white font-mono-tabular mt-0.5">
                  {decoysCount}
                  <span className="ml-2 text-[11px] font-normal text-slate-400">
                    {tierCfg.requiresPuzzleOnTask ? 'Cipher-gated' : 'Direct upload'}
                  </span>
                </p>
              </div>
            </div>

            {isSweepLive && (
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/50 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  RADAR SWEEP ACTIVE ({formatCountdown(activeRoom.sweepEndsAt, nowMs)}) — completing tasks spikes alert by +{tierCfg.sweepAlertPenalty}%! Wait or jam cameras.
                </span>
              </div>
            )}

            {activeSabotage && (
              <div className="p-3.5 rounded-xl bg-rose-950/45 border border-rose-500/60 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-rose-100">
                  <Zap className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <p className="font-semibold text-rose-200">
                      SABOTAGE ACTIVE: {SABOTAGE_META[activeSabotage].label.toUpperCase()} (
                      {formatCountdown(activeRoom.sabotageEndsAt, nowMs)})
                    </p>
                    <p className="text-rose-200/80">{SABOTAGE_META[activeSabotage].desc}</p>
                  </div>
                </div>
                {activeRoom.phase === 'objectives' && !isEliminated && (
                  <button
                    onClick={() =>
                      void runAction(
                        () => transportRef.current?.clearSabotage(activeRoom.id, player.uid),
                        'Could not clear sabotage.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Clear Sabotage (-6% alert)
                  </button>
                )}
              </div>
            )}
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
                <span className="text-xs text-slate-400">
                  {tierCfg.maxDecoys >= 2 ? '2 Decoys at 6+ players' : '1 Decoy active'}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {activeRoom.players.map((p) => {
                  const isMe = p.uid === player.uid;
                  return (
                    <div
                      key={p.uid}
                      className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {p.username} {p.uid === activeRoom.hostId ? '(Host)' : ''}
                          {isMe ? ' · You' : ''}
                        </p>
                        <p className="text-xs text-slate-400 font-mono-tabular">
                          {activeRoom.phase === 'lobby'
                            ? p.ready
                              ? 'Ready'
                              : 'Waiting'
                            : isSignalJammed && !isMe
                            ? `[SIGNAL JAMMED] · ${p.status}`
                            : `${p.objectivesDone} tasks · ${p.status}`}
                        </p>
                      </div>

                      {activeRoom.phase === 'discussion' && p.status !== 'eliminated' && (
                        <button
                          disabled={isEliminated}
                          onClick={() =>
                            void runAction(
                              () => transportRef.current?.castVote(activeRoom.id, player.uid, p.uid),
                              'Could not cast vote.'
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-40 ${
                            me?.votedFor === p.uid
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#131b2c] border border-slate-700 text-slate-200 hover:border-rose-400'
                          }`}
                        >
                          {me?.votedFor === p.uid ? 'Voted' : 'Vote'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Infiltration Phase Actions */}
            {activeRoom.phase === 'objectives' && (
              <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-white">Infiltration Phase</h3>
                  {tierCfg.requiresPuzzleOnTask && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-300 border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 rounded">
                      <Lock className="w-3 h-3" />
                      {roomTier === 'APEX' || roomTier === 'LOCKDOWN' ? '6-Node' : '5-Node'} Relay Lock
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-300">
                  {activeRoom.myRole === 'DECOY'
                    ? 'Blend in by uploading spoofed tasks (+6% alert, 0 operative credit) or trigger covert sabotage below.'
                    : 'Upload relay tasks directly, run a full 3D high-security infiltration, or jam optical arrays during radar sweeps.'}
                </p>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    disabled={isLaserLocked || isEliminated}
                    onClick={handleTriggerTask}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isLaserLocked
                      ? 'Task Locked (Lasers)'
                      : activeRoom.myRole === 'DECOY'
                      ? 'Fake Sector Task (+6%)'
                      : 'Complete Sector Task'}
                  </button>

                  <button
                    disabled={isEliminated}
                    onClick={() => launch3DInfiltration(mapInfo, roomTier, true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-600/20 border border-cyan-500/50 hover:bg-cyan-600/30 disabled:opacity-45 text-xs font-semibold text-cyan-200"
                  >
                    <Crosshair className="w-4 h-4" />
                    Infiltrate in 3D
                  </button>

                  <button
                    disabled={isEliminated}
                    onClick={() =>
                      void runAction(
                        () => transportRef.current?.jamCameras(activeRoom.id, player.uid),
                        'Camera jammer is cooling down.'
                      )
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600/20 border border-emerald-500/45 hover:bg-emerald-600/30 disabled:opacity-45 text-xs font-semibold text-emerald-200"
                  >
                    <ShieldOff className="w-4 h-4" />
                    Jam Surveillance (-14%)
                  </button>

                  <button
                    disabled={isEliminated}
                    onClick={() =>
                      void runAction(
                        () =>
                          transportRef.current?.callDiscussion(
                            activeRoom.id,
                            player.uid,
                            'Suspicious signal tampering reported'
                          ),
                        'Could not call discussion.'
                      )
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-600/20 border border-amber-500/50 hover:bg-amber-600/30 disabled:opacity-45 text-xs font-semibold text-amber-300"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    Report & Call Vote
                  </button>
                </div>

                {/* Decoy Sabotage Controls */}
                {activeRoom.myRole === 'DECOY' && !isEliminated && (
                  <div className="pt-4 mt-2 border-t border-rose-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-rose-300 uppercase tracking-wide flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5" />
                        Covert Decoy Sabotage (24s Cooldown)
                      </p>
                      <span className="text-[11px] text-rose-300/70">Visible only to Decoys</span>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      {(['CAMERA_OVERDRIVE', 'LASER_LOCKDOWN', 'SIGNAL_JAM'] as const).map(
                        (type) => (
                          <button
                            key={type}
                            disabled={Boolean(activeSabotage)}
                            onClick={() =>
                              void runAction(
                                () =>
                                  transportRef.current?.triggerSabotage(
                                    activeRoom.id,
                                    player.uid,
                                    type
                                  ),
                                'Sabotage unavailable.'
                              )
                            }
                            className="text-left p-3 rounded-xl bg-rose-950/35 border border-rose-500/40 hover:border-rose-400 hover:bg-rose-950/55 disabled:opacity-45 transition-colors"
                          >
                            <p className="text-xs font-semibold text-rose-200">
                              {SABOTAGE_META[type].label}
                            </p>
                            <p className="text-[11px] text-rose-200/70 mt-0.5 leading-snug">
                              {SABOTAGE_META[type].desc}
                            </p>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeRoom.phase === 'results' && (
              <div
                className={`bg-[#0e1422] border rounded-2xl p-5 space-y-2 ${
                  activeRoom.winner === 'DECOY' ? 'border-rose-500/50' : 'border-emerald-500/50'
                }`}
              >
                <h3 className="text-lg font-bold text-white">
                  Match Concluded — Winner: {activeRoom.winner}
                </h3>
                <p className="text-sm text-slate-300">
                  {activeRoom.winReason ||
                    'Server validated final vote tallies and objective counts.'}
                </p>
              </div>
            )}
          </div>

          {/* Right: Tactical Comms + Surveillance Event Feed */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 flex flex-col h-[340px]">
              <h2 className="text-base font-semibold text-white mb-3">Tactical Comms</h2>
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {chatMessages.length === 0 ? (
                  <p className="text-xs text-slate-500">No transmissions yet.</p>
                ) : (
                  chatMessages.map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-lg bg-[#080c14] border border-slate-800/80 text-xs"
                    >
                      <span className="font-semibold text-cyan-400">{m.senderName}: </span>
                      <span className="text-slate-200 break-words">{m.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleSendChat}
                className="pt-3 mt-3 border-t border-slate-800 flex gap-2"
              >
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

            <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-amber-400" />
                Surveillance Event Feed
              </h2>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {recentEvents.length === 0 ? (
                  <p className="text-xs text-slate-500">No surveillance alerts logged yet.</p>
                ) : (
                  recentEvents.map((ev) => {
                    const tone =
                      ev.severity === 'danger'
                        ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                        : ev.severity === 'warn'
                        ? 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                        : ev.severity === 'success'
                        ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                        : 'border-slate-800 bg-[#080c14] text-slate-300';
                    return (
                      <div key={ev.id} className={`px-3 py-2 rounded-lg border text-xs ${tone}`}>
                        {ev.message}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        <PuzzleModal
          puzzle={pendingTaskPuzzle}
          onSolve={() => {
            setPendingTaskPuzzle(null);
            if (!activeRoom || !transportRef.current) return;
            void runAction(
              () => transportRef.current?.completeObjective(activeRoom.id, player.uid),
              'Could not submit verified task.'
            );
          }}
          onClose={() => setPendingTaskPuzzle(null)}
        />
      </div>
    );
  }

  // Room Browser & Creation
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white font-display">
            Multiplayer Lobby
          </h1>
          <p className="text-sm text-slate-400">
            Real-time 3D squad arenas (2–12 players) · +5 shared tasks per operative across Easy/Medium/Hard zones ·{' '}
            {transportMode === 'websocket'
              ? 'Live WebSocket Server'
              : transportMode === 'serverless'
              ? 'Vercel Serverless Sync (Neon)'
              : 'Offline Mode (3D Practice Ready)'}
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

      {practiceBanner && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            practiceBanner.tone === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
          }`}
        >
          <span>{practiceBanner.text}</span>
          <button
            onClick={() => setPracticeBanner(null)}
            className="text-[11px] opacity-80 hover:opacity-100 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Host Room Form */}
        <form
          onSubmit={handleCreateRoom}
          className="lg:col-span-6 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-cyan-400" />
            Host High-Security Room
          </h2>

          {/* Security Tier Selector */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-300">Surveillance Security Tier</label>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {SECURITY_TIERS.map((tierId) => {
                const cfg = SECURITY_TIER_CONFIGS[tierId];
                const active = securityTier === tierId;
                return (
                  <button
                    key={tierId}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      setSecurityTier(tierId);
                    }}
                    className={`text-left p-3 rounded-xl border transition-colors space-y-1.5 ${
                      active
                        ? 'bg-[#131c30] border-cyan-400/70'
                        : 'bg-[#080c14] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${cfg.badgeClass}`}
                      >
                        {cfg.label}
                      </span>
                      {cfg.requiresPuzzleOnTask && (
                        <span className="text-[10px] text-amber-300 font-medium">Puzzle-gated</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">{cfg.tagline}</p>
                    <p className="text-[11px] text-slate-400 font-mono-tabular">
                      {cfg.baseCamerasTotal} cams · {cfg.sweepIntervalSec}s sweep · {cfg.tasksPerPlayer}x tasks · {cfg.maxDecoys} decoy{cfg.maxDecoys > 1 ? 's' : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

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
              <label className="text-xs font-medium text-slate-300">Max Players (2–12)</label>
              <input
                type="number"
                min={2}
                max={12}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Math.min(12, Math.max(2, Number(e.target.value) || 2)))}
                className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white font-mono-tabular"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Duration (Min)</label>
              <input
                type="number"
                min={3}
                max={20}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Math.min(20, Math.max(3, Number(e.target.value) || 8)))}
                className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white font-mono-tabular"
              />
            </div>
          </div>

          {/* 100-Mission Sector-Grouped Picker */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-300">
              Facility Sector ({CAMPAIGN_MISSIONS.length} Maps)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sectorSearch}
                onChange={(e) => setSectorSearch(e.target.value)}
                placeholder="Filter by code, mission title, or sector..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
              />
            </div>
            <select
              value={mapId}
              onChange={(e) => setMapId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#080c14] border border-slate-700 text-sm text-white"
            >
              {!groupedMissions.containsSelected && (
                <option value={selectedMission.id}>
                  {selectedMission.code} — {selectedMission.title} (Selected)
                </option>
              )}
              {groupedMissions.groups.map(({ theme, missions }) => (
                <optgroup
                  key={theme.chapterIndex}
                  label={`Sector ${theme.roman} · ${theme.name}`}
                >
                  {missions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.title} ({m.difficulty})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 font-mono-tabular">
              Arena: {expandedPreview.tileGrid[0]?.length ?? 46}×{expandedPreview.tileGrid.length} ·{' '}
              {maxPlayers * 5} shared tasks at full squad · +{expandedPreview.extraBotsCount ?? 0} Cyber-Bots ·{' '}
              {expandedPreview.cameras.length} cams (Base: {selectedGuardCount} guards)
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold text-white"
            >
              {busy ? 'Creating Room...' : 'Create Room'}
            </button>
            <button
              type="button"
              onClick={() => launch3DInfiltration(selectedMission, securityTier, false)}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-cyan-600/15 border border-cyan-500/45 hover:bg-cyan-600/25 text-sm font-semibold text-cyan-200"
            >
              <Crosshair className="w-4 h-4" />
              3D High-Sec Practice
            </button>
          </div>
        </form>

        {/* Join by Code & Public Rooms */}
        <div className="lg:col-span-6 space-y-5">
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
                No public rooms waiting right now. Host a room, enter an invite code, or test a
                sector with 3D High-Sec Practice.
              </p>
            ) : (
              <div className="space-y-2.5">
                {publicRooms.map((r) => {
                  const rTier = getTier(r.securityTier);
                  const rCfg = SECURITY_TIER_CONFIGS[rTier];
                  const rMission = CAMPAIGN_MISSIONS.find((m) => m.id === r.mapId);
                  return (
                    <div
                      key={r.id}
                      className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white font-mono-tabular">
                            {r.roomCode}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${rCfg.badgeClass}`}
                          >
                            {rCfg.label.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 truncate">
                          {rMission ? `${rMission.code} — ${rMission.title}` : r.mapId}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono-tabular">
                          {r.playerCount}/{r.maxPlayers} players · {r.durationMinutes} min ·{' '}
                          {r.camerasTotal ?? rCfg.baseCamerasTotal} cams
                        </p>
                      </div>
                      <button
                        onClick={() => handleJoinCode(r.roomCode)}
                        className="px-4 py-2 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-400 text-xs font-semibold text-white shrink-0"
                      >
                        Join
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
