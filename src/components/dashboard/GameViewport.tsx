import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ScanSearch,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { createThreeMission, ThreeMissionController } from '../../game/createThreeMission';
import { CameraPreset } from '../../game/three/ThreeMissionEngine';
import { GADGETS } from '../../game/gadgets/gadgetCatalog';
import {
  DifficultyLevel,
  GadgetId,
  GameState,
  Mission,
  Player,
  PuzzleData,
  Settings,
} from '../../types/game';
import { audioEngine } from '../../utils/audio';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PuzzleModal } from '../common/PuzzleModal';
import { VirtualJoystick } from '../common/VirtualJoystick';

interface GameViewportProps {
  mission: Mission;
  difficulty: DifficultyLevel;
  player: Player;
  onUpdateSettings: (partial: Partial<Settings>) => void;
  onCompleteMission: (won: boolean, finalState: GameState) => void;
  onAbortMission: () => void;
}

export const GameViewport: React.FC<GameViewportProps> = ({
  mission,
  difficulty,
  player,
  onUpdateSettings,
  onCompleteMission,
  onAbortMission,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ThreeMissionController | null>(null);

  const [gameState, setGameState] = useState<GameState>({
    missionId: mission.id,
    difficulty,
    status: 'PLAYING',
    characterState: 'IDLE',
    elapsedSec: 0,
    remainingSec: mission.timeLimitSec,
    alertLevel: 0,
    timesDetected: 0,
    objectives: mission.objectives.map((o) => ({ ...o, currentCount: 0, completed: false })),
    gadgetCooldowns: {
      HOLO_DECOY: 0,
      SIGNAL_SCANNER: 0,
      DISTRACTION_BEACON: 0,
      KINETIC_BOOST: 0,
      SECURITY_TOOL: 0,
    },
    activeGadgets: {},
    discoveredClues: [],
    scannedNpcIds: [],
    suspectedDecoyId: null,
  });

  const [paused, setPaused] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('TACTICAL');
  const [activePuzzle, setActivePuzzle] = useState<PuzzleData | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [abortConfirmOpen, setAbortConfirmOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: string } | null>(null);
  const [restartKey, setRestartKey] = useState(0);
  const [showTouchControls, setShowTouchControls] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900
      : false
  );

  const toastTimerRef = useRef<number | null>(null);
  const onCompleteMissionRef = useRef(onCompleteMission);
  onCompleteMissionRef.current = onCompleteMission;

  const showToast = (text: string, tone: 'info' | 'success' | 'warn' | 'danger' = 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const controller = createThreeMission(el, {
      mission,
      difficulty,
      suitColor: player.cosmeticSuit,
      clickToMove: player.settings.clickToMove,
      graphicsQuality: player.settings.graphicsQuality,
      callbacks: {
        onStateChange: (next) => setGameState(next),
        onOpenPuzzle: (puz) => {
          controller.setPaused(true);
          setActivePuzzle(puz);
        },
        onToast: showToast,
        onCameraPresetChange: (preset) => setCameraPreset(preset),
        onMissionEnd: (won, finalState) => {
          window.setTimeout(() => onCompleteMissionRef.current(won, finalState), 600);
        },
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [mission.id, difficulty, restartKey]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h' && !activePuzzle && !reportOpen) {
        setDockCollapsed((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (activePuzzle) {
          setActivePuzzle(null);
          controllerRef.current?.setPaused(false);
          return;
        }
        if (reportOpen) {
          setReportOpen(false);
          controllerRef.current?.setPaused(false);
          return;
        }
        setPaused((prev) => {
          const next = !prev;
          controllerRef.current?.setPaused(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePuzzle, reportOpen]);

  const togglePause = () => {
    audioEngine.playClick();
    const next = !paused;
    setPaused(next);
    controllerRef.current?.setPaused(next);
  };

  const handleRestart = () => {
    audioEngine.playClick();
    setPaused(false);
    setActivePuzzle(null);
    setReportOpen(false);
    setRestartKey((k) => k + 1);
  };

  const researchers = mission.npcs.filter((n) => n.kind === 'RESEARCHER');
  const alertStateText =
    gameState.alertLevel >= 65 ? 'ALERT' : gameState.alertLevel >= 20 ? 'CAUTION' : 'CLEAR';

  return (
    <div className="fixed inset-0 z-40 bg-[#070b12] flex flex-col overflow-hidden select-none">
      {/* Top Tactical HUD */}
      <header className="h-14 shrink-0 border-b border-slate-800/80 bg-[#0a0f1a] px-3 sm:px-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-mono-tabular text-cyan-400 shrink-0">{mission.code}</span>
          <h1 className="text-sm font-semibold text-white truncate">{mission.title}</h1>
          <span className="hidden md:inline text-xs text-slate-400 whitespace-nowrap">
            · State: {gameState.characterState}
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          {/* Alert Meter */}
          <div className="flex items-center gap-2 text-xs font-mono-tabular">
            <ShieldAlert
              className={`w-4 h-4 ${
                alertStateText === 'ALERT'
                  ? 'text-rose-400'
                  : alertStateText === 'CAUTION'
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            />
            <span className="hidden sm:inline text-slate-300">{alertStateText}</span>
            <div className="w-16 sm:w-24 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  alertStateText === 'ALERT'
                    ? 'bg-rose-500'
                    : alertStateText === 'CAUTION'
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${gameState.alertLevel}%` }}
              />
            </div>
            <span className="text-slate-300">{gameState.alertLevel}%</span>
          </div>

          {/* Timer */}
          <div className="text-xs font-mono-tabular text-slate-200 whitespace-nowrap">
            {gameState.remainingSec !== null
              ? `T-${gameState.remainingSec}s`
              : `${gameState.elapsedSec}s`}
          </div>

          <button
            onClick={() => setShowTouchControls((v) => !v)}
            className="hidden sm:inline-flex px-2.5 py-1.5 rounded-md border border-slate-800 text-[11px] text-slate-400 hover:text-white"
          >
            {showTouchControls ? 'Hide Pad' : 'Touch Pad'}
          </button>

          <button
            onClick={togglePause}
            aria-label="Pause Mission"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/50 text-xs font-medium text-white"
          >
            <Pause className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pause</span>
          </button>
        </div>
      </header>

      {/* Main 3D WebGL Viewport */}
      <div className="relative flex-1 overflow-hidden">
        <div ref={containerRef} className="w-full h-full" />

        {/* Top-Left Compact Objective Tracker (hidden in Zen mode via H) */}
        {!dockCollapsed && (
          <aside className="pointer-events-none absolute top-3 left-3 max-w-[250px] sm:max-w-[285px] bg-[#0a0f1a]/92 border border-slate-800/90 rounded-xl p-3 space-y-2 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-cyan-400 tracking-wide">Objectives</p>
              <span className="text-[10px] text-slate-400">RMB / Q·R Orbit · Wheel Zoom</span>
            </div>
            <ul className="space-y-1.5">
              {gameState.objectives.map((obj) => (
                <li key={obj.id} className="flex items-start gap-2 text-xs">
                  {obj.completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  )}
                  <div className={obj.completed ? 'text-slate-500 line-through' : 'text-slate-200'}>
                    <span>{obj.title}</span>
                    {(obj.requiredCount ?? 1) > 1 && (
                      <span className="ml-1.5 font-mono-tabular text-cyan-400">
                        ({obj.currentCount}/{obj.requiredCount})
                      </span>
                    )}
                    {!obj.primary && <span className="ml-1 text-[10px] text-violet-300">(Bonus)</span>}
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 max-w-md px-4 py-2.5 rounded-xl bg-[#0e1422]/95 border border-cyan-500/50 shadow-xl text-xs sm:text-sm text-slate-100 text-center">
            {toast.text}
          </div>
        )}

        {/* Mobile Touch Controls */}
        {showTouchControls && !paused && !activePuzzle && !reportOpen && (
          <div
            className={`absolute bottom-24 inset-x-4 flex items-end justify-between pointer-events-none ${
              player.settings.mobileJoystickSide === 'right' ? 'flex-row-reverse' : ''
            }`}
          >
            <div className="pointer-events-auto">
              <VirtualJoystick
                onChange={(vx, vy) => controllerRef.current?.setJoystickVector(vx, vy)}
              />
            </div>
            <button
              onClick={() => controllerRef.current?.triggerInteract()}
              className="pointer-events-auto w-16 h-16 rounded-full bg-blue-600/90 active:bg-blue-500 border-2 border-cyan-300 text-xs font-semibold text-white shadow-lg"
            >
              Interact
            </button>
          </div>
        )}

        {/* Collapsible Unified Bottom Control Dock */}
        <div
          className={`absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center transition-transform duration-300 max-w-[96vw] z-10 ${
            dockCollapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              setDockCollapsed((prev) => !prev);
            }}
            className="px-3 py-1 rounded-t-lg bg-[#0a0f1a]/95 border border-b-0 border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}
          </button>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0a0f1a]/95 border border-slate-800 max-w-[96vw] overflow-x-auto shadow-2xl">
            {/* 3D Camera Presets & Orbit Controls */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-800 shrink-0">
              <Camera className="w-3.5 h-3.5 text-cyan-400 mr-0.5" />
              {(['TACTICAL', 'CLOSE', 'DRONE'] as CameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    audioEngine.playClick();
                    setCameraPreset(preset);
                    controllerRef.current?.setCameraPreset(preset);
                  }}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    cameraPreset === preset
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#131b2c] text-slate-400 hover:text-white'
                  }`}
                >
                  {preset === 'TACTICAL' ? 'Tactical' : preset === 'CLOSE' ? 'Close' : 'Drone'}
                </button>
              ))}
              <button
                type="button"
                title="Rotate Left (Q)"
                onClick={() => controllerRef.current?.rotateCameraYaw(0.45)}
                className="p-1.5 rounded-md bg-[#131b2c] text-slate-300 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Rotate Right (R)"
                onClick={() => controllerRef.current?.rotateCameraYaw(-0.45)}
                className="p-1.5 rounded-md bg-[#131b2c] text-slate-300 hover:text-white"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Tactical Gadgets */}
            {GADGETS.map((g) => {
              const cd = Math.ceil(gameState.gadgetCooldowns[g.id] ?? 0);
              const activeRem = gameState.activeGadgets[g.id];
              return (
                <button
                  key={g.id}
                  disabled={cd > 0}
                  onClick={() => controllerRef.current?.triggerGadget(g.id as GadgetId)}
                  title={g.description}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    activeRem
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : cd > 0
                      ? 'bg-slate-900/90 border-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-[#131b2c] border-slate-700 hover:border-cyan-400 text-slate-100'
                  }`}
                >
                  <span className="font-mono-tabular text-cyan-400">[{g.hotkey}]</span>
                  <span>{g.name}</span>
                  {cd > 0 && <span className="font-mono-tabular text-amber-400">{cd}s</span>}
                </button>
              );
            })}

            {mission.hasSocialDeception && (
              <button
                onClick={() => {
                  audioEngine.playClick();
                  controllerRef.current?.setPaused(true);
                  setReportOpen(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-violet-600/25 border border-violet-400/60 hover:bg-violet-600/40 text-xs font-semibold text-violet-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                Report Decoy
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Puzzle Modal */}
      <PuzzleModal
        puzzle={activePuzzle}
        onSolve={(id) => {
          setActivePuzzle(null);
          controllerRef.current?.setPaused(false);
          controllerRef.current?.completePuzzle(id);
        }}
        onClose={() => {
          setActivePuzzle(null);
          controllerRef.current?.setPaused(false);
        }}
      />

      {/* Social Deception Accusation / Clues Modal */}
      {reportOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#0e1422] border border-violet-500/40 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanSearch className="w-5 h-5 text-violet-400" />
                <h2 className="text-lg font-semibold text-white">Tactical Deception Report</h2>
              </div>
              <button
                onClick={() => {
                  setReportOpen(false);
                  controllerRef.current?.setPaused(false);
                }}
                className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-400">Collected Intelligence & Scans</p>
              {gameState.discoveredClues.length === 0 ? (
                <p className="text-xs text-slate-500 p-3 rounded-lg bg-[#080c14] border border-slate-800">
                  No field clues logged yet. Press [E] near personnel or [2] Signal Scanner to gather evidence.
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                  {gameState.discoveredClues.map((c, idx) => (
                    <li
                      key={idx}
                      className="text-xs text-slate-200 p-2.5 rounded-lg bg-[#080c14] border border-slate-800"
                    >
                      {c}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-400">Accuse Suspected Decoy</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {researchers.map((npc) => {
                  const scanned = gameState.scannedNpcIds.includes(npc.id);
                  return (
                    <button
                      key={npc.id}
                      onClick={() => {
                        setReportOpen(false);
                        controllerRef.current?.setPaused(false);
                        controllerRef.current?.accuseDecoy(npc.id);
                      }}
                      className="p-3 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-rose-400 text-left transition-colors"
                    >
                      <p className="text-sm font-medium text-white">{npc.name}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {scanned ? 'Scanned · Evidence Logged' : 'Not yet scanned'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Overlay */}
      {paused && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-[#0e1422] border border-slate-700 rounded-2xl p-6 space-y-5 shadow-2xl">
            <div>
              <p className="text-xs text-cyan-400 font-medium">{mission.code} · Paused</p>
              <h2 className="text-xl font-bold text-white mt-0.5">{mission.title}</h2>
            </div>

            <div className="space-y-2.5">
              <button
                onClick={togglePause}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                Resume Mission
              </button>
              <button
                onClick={handleRestart}
                className="w-full py-2.5 px-4 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/40 text-sm font-medium text-slate-200 inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Mission
              </button>
              <button
                onClick={() => {
                  const nextMuted = !player.settings.muted;
                  onUpdateSettings({ muted: nextMuted });
                }}
                className="w-full py-2.5 px-4 rounded-lg bg-[#131b2c] border border-slate-700 text-sm font-medium text-slate-200 inline-flex items-center justify-center gap-2"
              >
                {player.settings.muted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
                {player.settings.muted ? 'Unmute Audio' : 'Mute Audio'}
              </button>
              <button
                onClick={() => setAbortConfirmOpen(true)}
                className="w-full py-2.5 px-4 rounded-lg border border-rose-500/40 text-sm font-medium text-rose-300 hover:bg-rose-950/40"
              >
                Abort Operation
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={abortConfirmOpen}
        title="Abort Operation?"
        message="Current mission progress will be lost and you will return to the campaign screen."
        confirmLabel="Abort Mission"
        destructive
        onConfirm={() => {
          setAbortConfirmOpen(false);
          onAbortMission();
        }}
        onCancel={() => setAbortConfirmOpen(false)}
      />
    </div>
  );
};
