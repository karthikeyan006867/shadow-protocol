import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ListChecks,
  Pause,
  Play,
  Radar,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Sliders,
  Volume2,
  VolumeX,
  Wind,
  Zap,
  ZoomIn,
  ZoomOut,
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
import { TacticalMinimap, TacticalMinimapHandle } from '../multiplayer/TacticalMinimap';
import { AdvancedGraphicsPanel } from './AdvancedGraphicsPanel';

interface GameViewportProps {
  mission: Mission;
  difficulty: DifficultyLevel;
  player: Player;
  onUpdateSettings: (partial: Partial<Settings>) => void;
  onCompleteMission: (won: boolean, finalState: GameState) => void;
  onAbortMission: () => void;
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;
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
  const minimapRef = useRef<TacticalMinimapHandle | null>(null);

  const [gameState, setGameState] = useState<GameState>({
    missionId: mission.id,
    difficulty,
    status: 'PLAYING',
    characterState: 'IDLE',
    elapsedSec: 0,
    remainingSec: mission.timeLimitSec,
    alertLevel: 0,
    timesDetected: 0,
    stamina: 100,
    dashCooldown: 0,
    empCooldown: 0,
    empMaxCooldown: 8,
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
  const [pauseTab, setPauseTab] = useState<'main' | 'graphics'>('main');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [objectivesCollapsed, setObjectivesCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 || window.innerHeight < 540 : false
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('TACTICAL');
  const [activePuzzle, setActivePuzzle] = useState<PuzzleData | null>(null);
  const [abortConfirmOpen, setAbortConfirmOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: string } | null>(null);
  const [restartKey, setRestartKey] = useState(0);
  const [touchSprinting, setTouchSprinting] = useState(false);
  const [perfStats, setPerfStats] = useState<{ fps: number; drawCalls: number } | null>(null);
  const [autoTouchDetected, setAutoTouchDetected] = useState<boolean>(detectTouchDevice);
  const [manualTouchOverride, setManualTouchOverride] = useState<boolean | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const onCompleteMissionRef = useRef(onCompleteMission);
  onCompleteMissionRef.current = onCompleteMission;

  const showTouchControls =
    manualTouchOverride !== null
      ? manualTouchOverride
      : player.settings.controlMode === 'touch'
      ? true
      : player.settings.controlMode === 'desktop'
      ? false
      : autoTouchDetected;

  const showToast = (text: string, tone: 'info' | 'success' | 'warn' | 'danger' = 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    const onResize = () => setAutoTouchDetected(detectTouchDevice());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const controller = createThreeMission(el, {
      mission,
      difficulty,
      suitColor: player.cosmeticSuit,
      settings: player.settings,
      callbacks: {
        onStateChange: (next) => setGameState(next),
        onOpenPuzzle: (puz) => {
          controller.setPaused(true);
          setActivePuzzle(puz);
        },
        onToast: showToast,
        onCameraPresetChange: (preset) => setCameraPreset(preset),
        onPerfSample: (fps, drawCalls) => setPerfStats({ fps, drawCalls }),
        onMinimapSample: (snap) => minimapRef.current?.drawSnapshot(snap),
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

  // Live-apply graphics & control settings without resetting the mission
  useEffect(() => {
    controllerRef.current?.applySettings(player.settings);
    if (!player.settings.showPerfOverlay) setPerfStats(null);
  }, [player.settings]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h' && !activePuzzle) {
        setDockCollapsed((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (activePuzzle) {
          setActivePuzzle(null);
          controllerRef.current?.setPaused(false);
          return;
        }
        setPaused((prev) => {
          const next = !prev;
          if (next) setPauseTab('main');
          controllerRef.current?.setPaused(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePuzzle]);

  const togglePause = () => {
    audioEngine.playClick();
    const next = !paused;
    if (next) setPauseTab('main');
    setPaused(next);
    controllerRef.current?.setPaused(next);
  };

  const handleRestart = () => {
    audioEngine.playClick();
    setPaused(false);
    setPauseTab('main');
    setActivePuzzle(null);
    setRestartKey((k) => k + 1);
  };

  const handleJoystickChange = useCallback((vx: number, vy: number) => {
    controllerRef.current?.setJoystickVector(vx, vy);
  }, []);

  const toggleTouchSprint = () => {
    const next = !touchSprinting;
    setTouchSprinting(next);
    controllerRef.current?.setSprinting(next);
  };

  const alertStateText =
    gameState.alertLevel >= 65 ? 'ALERT' : gameState.alertLevel >= 20 ? 'CAUTION' : 'CLEAR';
  const primaryDone = gameState.objectives.filter((o) => o.primary && o.completed).length;
  const primaryTotal = gameState.objectives.filter((o) => o.primary).length;

  return (
    <div className="fixed inset-0 h-[100dvh] z-40 bg-[#070b12] flex flex-col overflow-hidden select-none">
      {/* Top Tactical HUD */}
      <header className="h-12 sm:h-14 shrink-0 border-b border-slate-800/80 bg-[#0a0f1a] px-2.5 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 safe-pt">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] sm:text-xs font-mono-tabular text-cyan-400 shrink-0">
            {mission.code}
          </span>
          <h1 className="text-xs sm:text-sm font-semibold text-white truncate">{mission.title}</h1>
          <span className="hidden lg:inline text-xs text-slate-400 whitespace-nowrap">
            · State: {gameState.characterState}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          {/* Optional Perf Meter */}
          {player.settings.showPerfOverlay && perfStats && (
            <span className="hidden xs:inline-flex text-[11px] font-mono-tabular px-2 py-0.5 rounded bg-[#131b2c] border border-slate-800 text-emerald-300">
              {perfStats.fps} FPS · {perfStats.drawCalls} DC
            </span>
          )}

          {/* Alert Meter */}
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-mono-tabular">
            <ShieldAlert
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                alertStateText === 'ALERT'
                  ? 'text-rose-400'
                  : alertStateText === 'CAUTION'
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            />
            <span className="hidden md:inline text-slate-300">{alertStateText}</span>
            <div className="w-12 sm:w-20 h-1.5 sm:h-2 rounded-full bg-slate-800 overflow-hidden">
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
          <div className="text-[11px] sm:text-xs font-mono-tabular text-slate-200 whitespace-nowrap">
            {gameState.remainingSec !== null
              ? `T-${gameState.remainingSec}s`
              : `${gameState.elapsedSec}s`}
          </div>

          {/* Quick Graphics / Touch Toggle */}
          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              setPauseTab('graphics');
              setPaused(true);
              controllerRef.current?.setPaused(true);
            }}
            aria-label="Graphics Settings"
            title="3D Graphics Settings"
            className="p-1.5 rounded-lg border border-slate-800 bg-[#131b2c] text-slate-300 hover:text-cyan-300"
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setManualTouchOverride((v) => !(v ?? showTouchControls))}
            className="hidden sm:inline-flex px-2 py-1.5 rounded-md border border-slate-800 text-[11px] text-slate-400 hover:text-white"
          >
            {showTouchControls ? 'Hide Pad' : 'Touch Pad'}
          </button>

          <button
            type="button"
            onClick={togglePause}
            aria-label="Pause Mission"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/50 text-xs font-medium text-white"
          >
            <Pause className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pause</span>
          </button>
        </div>
      </header>

      {/* Main 3D WebGL Viewport */}
      <div className="relative flex-1 overflow-hidden">
        <div ref={containerRef} className="w-full h-full" />

        {/* Top-Left Compact Collapsible Objective Tracker */}
        {!dockCollapsed && (
          <aside className="absolute top-2.5 left-2.5 max-w-[235px] sm:max-w-[285px] bg-[#0a0f1a]/92 border border-slate-800/90 rounded-xl shadow-lg z-10">
            <button
              type="button"
              onClick={() => setObjectivesCollapsed((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left"
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-400">
                <ListChecks className="w-3.5 h-3.5" />
                Objectives ({primaryDone}/{primaryTotal})
              </span>
              <span className="text-[10px] text-slate-400">
                {objectivesCollapsed ? 'Show' : showTouchControls ? 'Drag · Pinch' : 'RMB · Wheel'}
              </span>
            </button>

            {!objectivesCollapsed && (
              <ul className="px-3 pb-2.5 space-y-1.5 border-t border-slate-800/70 pt-2">
                {gameState.objectives.map((obj) => (
                  <li key={obj.id} className="flex items-start gap-2 text-[11px] sm:text-xs">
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
                      {!obj.primary && (
                        <span className="ml-1 text-[10px] text-violet-300">(Bonus)</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}

        {/* Top-Right Live Tactical Minimap Radar */}
        {!dockCollapsed && (
          <div className="absolute top-2.5 right-2.5 z-10 flex flex-col items-end gap-1.5">
            {minimapOpen && (
              <TacticalMinimap
                ref={minimapRef}
                mission={mission}
                showZone={false}
                compact={showTouchControls}
              />
            )}
            <button
              type="button"
              onClick={() => setMinimapOpen((v) => !v)}
              className="px-2 py-1 rounded-lg bg-[#0a0f1a]/92 border border-slate-800 text-[10px] font-mono-tabular text-cyan-300 hover:text-white inline-flex items-center gap-1"
            >
              <Radar className="w-3 h-3" />
              {minimapOpen ? 'Hide Radar' : 'Radar'}
            </button>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="pointer-events-none absolute top-14 sm:top-3 left-1/2 -translate-x-1/2 max-w-[90vw] sm:max-w-md px-3.5 py-2 rounded-xl bg-[#0e1422]/95 border border-cyan-500/50 shadow-xl text-xs sm:text-sm text-slate-100 text-center z-20">
            {toast.text}
          </div>
        )}

        {/* Zero-Lag Mobile / Touch Controls (fires immediately onPointerDown) */}
        {showTouchControls && !paused && !activePuzzle && (
          <div
            className={`absolute ${
              dockCollapsed ? 'bottom-12' : 'bottom-20 sm:bottom-24'
            } inset-x-3 sm:inset-x-5 flex items-end justify-between pointer-events-none z-10 ${
              player.settings.mobileJoystickSide === 'right' ? 'flex-row-reverse' : ''
            }`}
          >
            <div className="pointer-events-auto">
              <VirtualJoystick
                size={player.settings.touchJoystickSize}
                onChange={handleJoystickChange}
              />
            </div>

            <div className="pointer-events-auto flex items-end gap-2 touch-manipulation">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleTouchSprint();
                }}
                className={`w-11 h-11 rounded-full border text-[10px] font-semibold flex flex-col items-center justify-center shadow-lg ${
                  touchSprinting
                    ? 'bg-amber-500/90 border-amber-200 text-slate-950'
                    : 'bg-[#0a0f1a]/92 border-slate-600 text-slate-200'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span className="text-[8px] leading-none mt-0.5">Run</span>
              </button>

              <button
                type="button"
                disabled={gameState.empCooldown > 0}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  controllerRef.current?.triggerFirePulse();
                }}
                className={`w-12 h-12 rounded-full border text-[10px] font-semibold flex flex-col items-center justify-center shadow-lg ${
                  gameState.empCooldown > 0
                    ? 'bg-slate-900/90 border-slate-700 text-slate-500'
                    : 'bg-cyan-600/92 active:bg-cyan-400 border-cyan-200 text-white'
                }`}
              >
                <Radar className="w-4 h-4" />
                <span className="text-[9px] leading-none mt-0.5 font-mono-tabular">
                  {gameState.empCooldown > 0 ? `${Math.ceil(gameState.empCooldown)}s` : 'EMP'}
                </span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  controllerRef.current?.triggerDash();
                }}
                className={`w-13 h-13 rounded-full border text-[10px] font-semibold flex flex-col items-center justify-center shadow-lg ${
                  gameState.stamina < 40
                    ? 'bg-slate-900/90 border-slate-700 text-slate-500'
                    : 'bg-indigo-600/92 active:bg-indigo-400 border-indigo-200 text-white'
                }`}
              >
                <Wind className="w-4 h-4" />
                <span className="text-[9px] leading-none mt-0.5">Dash</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  controllerRef.current?.triggerInteract();
                }}
                className="w-16 h-16 rounded-full bg-blue-600/95 active:bg-blue-400 border-2 border-cyan-300 text-xs font-semibold text-white shadow-xl"
              >
                Use
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Unified Bottom Control Dock */}
        <div
          className={`absolute bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center transition-transform duration-300 max-w-[97vw] z-10 ${
            dockCollapsed ? 'translate-y-[calc(100%-28px)]' : 'translate-y-0'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              setDockCollapsed((prev) => !prev);
            }}
            className="px-3 py-1 rounded-t-lg bg-[#0a0f1a]/95 border border-b-0 border-slate-800 text-[10px] sm:text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1"
          >
            {dockCollapsed ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            {dockCollapsed ? 'Controls (H)' : 'Hide Dock (H)'}
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#0a0f1a]/95 border border-slate-800 max-w-[97vw] overflow-x-auto shadow-2xl">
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
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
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
              <button
                type="button"
                title="Zoom In"
                onClick={() => controllerRef.current?.zoomCamera(-0.15)}
                className="p-1.5 rounded-md bg-[#131b2c] text-slate-300 hover:text-white"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Zoom Out"
                onClick={() => controllerRef.current?.zoomCamera(0.15)}
                className="p-1.5 rounded-md bg-[#131b2c] text-slate-300 hover:text-white"
              >
                <ZoomOut className="w-3.5 h-3.5" />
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
                  className={`px-2 sm:px-2.5 py-1.5 rounded-lg border text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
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

            {/* Single-player Dash Stamina + EMP Disruptor */}
            <div className="flex items-center gap-1.5 pl-1 border-l border-slate-800 shrink-0">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  controllerRef.current?.triggerDash();
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap flex items-center gap-1.5 ${
                  gameState.stamina < 40
                    ? 'bg-slate-900/90 border-slate-800 text-slate-500'
                    : 'bg-indigo-600/25 border-indigo-400/60 hover:bg-indigo-600/40 text-indigo-200'
                }`}
              >
                <Wind className="w-3.5 h-3.5" />
                <span>Dash</span>
                <span className="w-8 h-1.5 rounded-full bg-slate-800 overflow-hidden inline-block">
                  <span
                    className="block h-full bg-cyan-400"
                    style={{ width: `${Math.min(100, gameState.stamina)}%` }}
                  />
                </span>
              </button>

              <button
                type="button"
                disabled={gameState.empCooldown > 0}
                onPointerDown={(e) => {
                  e.preventDefault();
                  controllerRef.current?.triggerFirePulse();
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap flex items-center gap-1.5 ${
                  gameState.empCooldown > 0
                    ? 'bg-slate-900/90 border-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-cyan-600/25 border-cyan-400/60 hover:bg-cyan-600/40 text-cyan-200'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                <span>[F] EMP</span>
                {gameState.empCooldown > 0 && (
                  <span className="font-mono-tabular text-amber-400">
                    {Math.ceil(gameState.empCooldown)}s
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Puzzle Modal */}
      <PuzzleModal
        key={activePuzzle?.interactableId ?? 'none'}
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

      {/* Pause Menu & In-Game Advanced Graphics Overlay */}
      {paused && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div
            className={`${
              pauseTab === 'graphics' ? 'max-w-2xl' : 'max-w-sm'
            } w-full max-h-[90dvh] overflow-y-auto bg-[#0e1422] border border-slate-700 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xl`}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-cyan-400 font-medium">
                  {mission.code} · {pauseTab === 'graphics' ? 'Graphics & Controls' : 'Paused'}
                </p>
                <h2 className="text-xl font-bold text-white mt-0.5">{mission.title}</h2>
              </div>
              {pauseTab === 'graphics' && (
                <button
                  type="button"
                  onClick={() => setPauseTab('main')}
                  className="px-3 py-1.5 rounded-lg bg-[#131b2c] border border-slate-700 text-xs font-medium text-slate-200 hover:text-white"
                >
                  Back
                </button>
              )}
            </div>

            {pauseTab === 'main' ? (
              <div className="space-y-2.5">
                <button
                  onClick={togglePause}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  Resume Mission
                </button>
                <button
                  onClick={() => setPauseTab('graphics')}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/40 text-sm font-medium text-slate-200 inline-flex items-center justify-center gap-2"
                >
                  <Sliders className="w-4 h-4 text-cyan-400" />
                  Advanced Graphics & Touch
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
            ) : (
              <div className="space-y-4">
                <AdvancedGraphicsPanel
                  settings={player.settings}
                  onUpdate={onUpdateSettings}
                  compact
                />

                <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-300">Touch Controls</label>
                    <div className="grid grid-cols-3 gap-1">
                      {(['auto', 'touch', 'desktop'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setManualTouchOverride(null);
                            onUpdateSettings({ controlMode: mode });
                          }}
                          className={`py-1.5 rounded-md text-[11px] font-medium capitalize ${
                            player.settings.controlMode === mode
                              ? 'bg-blue-600 text-white'
                              : 'bg-[#080c14] border border-slate-800 text-slate-400'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-300">Joystick Hand</label>
                    <div className="grid grid-cols-2 gap-1">
                      {(['left', 'right'] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          onClick={() => onUpdateSettings({ mobileJoystickSide: side })}
                          className={`py-1.5 rounded-md text-[11px] font-medium capitalize ${
                            player.settings.mobileJoystickSide === side
                              ? 'bg-blue-600 text-white'
                              : 'bg-[#080c14] border border-slate-800 text-slate-400'
                          }`}
                        >
                          {side}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={togglePause}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  Apply & Resume
                </button>
              </div>
            )}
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
