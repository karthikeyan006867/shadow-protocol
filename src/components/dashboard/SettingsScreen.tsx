import React from 'react';
import { Maximize2, Minimize2, Monitor, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { ControlMode, Settings, TouchJoystickSize } from '../../types/game';
import { audioEngine } from '../../utils/audio';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { AdvancedGraphicsPanel } from './AdvancedGraphicsPanel';

interface SettingsScreenProps {
  settings: Settings;
  onUpdate: (partial: Partial<Settings>) => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ settings, onUpdate }) => {
  const toggleFullscreen = () => {
    audioEngine.playClick();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      onUpdate({ fullscreen: true });
    } else {
      document.exitFullscreen?.().catch(() => {});
      onUpdate({ fullscreen: false });
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 pb-12">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white font-display">
          System, Graphics & Controls
        </h1>
        <p className="text-sm text-slate-400">
          Tailored for phones, tablets, and desktop browsers. Changes save locally and sync to your account.
        </p>
      </div>

      {/* Advanced 3D Graphics Section */}
      <section className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 sm:p-6">
        <AdvancedGraphicsPanel settings={settings} onUpdate={onUpdate} />
      </section>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Audio */}
        <section className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Audio Controls</h2>
            <button
              onClick={() => {
                audioEngine.playClick();
                onUpdate({ muted: !settings.muted });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131b2c] border border-slate-700 text-xs font-medium text-slate-200"
            >
              {settings.muted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
              )}
              {settings.muted ? 'Muted' : 'Audio Active'}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Music Volume</span>
              <span className="font-mono-tabular">{Math.round(settings.musicVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => onUpdate({ musicVolume: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Sound Effects Volume</span>
              <span className="font-mono-tabular">{Math.round(settings.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => onUpdate({ sfxVolume: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </div>
        </section>

        {/* Display & Accessibility */}
        <section className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-semibold text-white">Display & Accessibility</h2>

          <div className="flex items-center justify-between pt-1">
            <div>
              <p className="text-sm font-medium text-slate-200">Fullscreen Mode</p>
              <p className="text-xs text-slate-400">Expand 3D viewport across your screen</p>
            </div>
            <button
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#131b2c] border border-slate-700 text-xs font-medium text-slate-200"
            >
              {settings.fullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              {settings.fullscreen ? 'Exit' : 'Enter'}
            </button>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800/70 gap-3">
            <div>
              <p className="text-sm font-medium text-slate-200">Install Web App</p>
              <p className="text-xs text-slate-400">Play full-screen offline on phone or desktop</p>
            </div>
            <PWAInstallButton variant="panel" />
          </div>

          <label className="flex items-center justify-between cursor-pointer pt-1">
            <div>
              <p className="text-sm font-medium text-slate-200">Reduced Motion</p>
              <p className="text-xs text-slate-400">Minimize scanline sweeps and UI animations</p>
            </div>
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => onUpdate({ reducedMotion: e.target.checked })}
              className="w-4 h-4 accent-cyan-400"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer pt-1">
            <div>
              <p className="text-sm font-medium text-slate-200">Mobile Haptic Feedback</p>
              <p className="text-xs text-slate-400">Subtle vibration on alerts & hacks (phones)</p>
            </div>
            <input
              type="checkbox"
              checked={settings.hapticFeedback}
              onChange={(e) => onUpdate({ hapticFeedback: e.target.checked })}
              className="w-4 h-4 accent-cyan-400"
            />
          </label>
        </section>

        {/* Controls (Phone & Computer) */}
        <section className="md:col-span-2 bg-[#0e1422] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-semibold text-white">Phone & Computer Controls</h2>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-slate-300">Control Layout Mode</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { id: 'auto' as ControlMode, label: 'Auto' },
                    { id: 'touch' as ControlMode, label: 'Phone / Touch' },
                    { id: 'desktop' as ControlMode, label: 'Desktop' },
                  ]).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        audioEngine.playClick();
                        onUpdate({ controlMode: m.id });
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-medium ${
                        settings.controlMode === m.id
                          ? 'bg-blue-600 text-white'
                          : 'bg-[#080c14] border border-slate-800 text-slate-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-200">Click / Tap-to-Move</p>
                  <p className="text-xs text-slate-400">Tap or click floor to navigate in 3D</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.clickToMove}
                  onChange={(e) => onUpdate({ clickToMove: e.target.checked })}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Camera Orbit Sensitivity</span>
                  <span className="font-mono-tabular text-cyan-300">
                    {settings.mouseSensitivity.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={settings.mouseSensitivity}
                  onChange={(e) => onUpdate({ mouseSensitivity: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300">Joystick Side</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['left', 'right'] as const).map((side) => (
                      <button
                        key={side}
                        onClick={() => {
                          audioEngine.playClick();
                          onUpdate({ mobileJoystickSide: side });
                        }}
                        className={`py-2 rounded-lg text-xs font-medium capitalize ${
                          settings.mobileJoystickSide === side
                            ? 'bg-blue-600 text-white'
                            : 'bg-[#080c14] border border-slate-800 text-slate-400'
                        }`}
                      >
                        {side}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300">Joystick Size</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['compact', 'standard', 'large'] as TouchJoystickSize[]).map((sz) => (
                      <button
                        key={sz}
                        onClick={() => {
                          audioEngine.playClick();
                          onUpdate({ touchJoystickSize: sz });
                        }}
                        className={`py-2 rounded-lg text-[11px] font-medium capitalize ${
                          settings.touchJoystickSize === sz
                            ? 'bg-blue-600 text-white'
                            : 'bg-[#080c14] border border-slate-800 text-slate-400'
                        }`}
                      >
                        {sz === 'compact' ? 'S' : sz === 'standard' ? 'M' : 'L'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-[#080c14] border border-slate-800 space-y-2 text-xs">
                <p className="font-semibold text-cyan-400 flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5" />
                  Computer Controls
                </p>
                <div className="grid grid-cols-2 gap-y-1.5 text-slate-300 font-mono-tabular">
                  <span>Move / Sprint</span><span className="text-right text-slate-400">WASD + Shift</span>
                  <span>Dash / Radial EMP</span><span className="text-right text-slate-400">Space / F</span>
                  <span>Orbit / Zoom</span><span className="text-right text-slate-400">RMB or Q·R / Wheel</span>
                  <span>Camera / Crouch</span><span className="text-right text-slate-400">C / X</span>
                  <span>Interact / Gadgets</span><span className="text-right text-slate-400">E · 1–5 · Esc</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#080c14] border border-slate-800 space-y-2 text-xs">
                <p className="font-semibold text-violet-300 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  Phone & Tablet Gestures
                </p>
                <div className="grid grid-cols-2 gap-y-1.5 text-slate-300 font-mono-tabular">
                  <span>Move Operative</span><span className="text-right text-slate-400">Joystick or Tap Floor</span>
                  <span>Orbit Camera</span><span className="text-right text-slate-400">1-Finger Drag</span>
                  <span>Zoom Camera</span><span className="text-right text-slate-400">2-Finger Pinch</span>
                  <span>Sprint & Interact</span><span className="text-right text-slate-400">Thumb Action Pad</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
