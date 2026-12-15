import React from 'react';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { Settings } from '../../types/game';
import { audioEngine } from '../../utils/audio';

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
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white font-display">System Settings</h1>
        <p className="text-sm text-slate-400">
          Preferences save locally immediately and sync to your Firebase profile when signed in.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Audio */}
        <section className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Audio Controls</h2>
            <button
              onClick={() => {
                audioEngine.playClick();
                onUpdate({ muted: !settings.muted });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131b2c] border border-slate-700 text-xs font-medium text-slate-200"
            >
              {settings.muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-cyan-400" />}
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

        {/* Display & Graphics */}
        <section className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-white">Graphics & Accessibility</h2>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-300">Graphics Quality</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button
                  key={q}
                  onClick={() => {
                    audioEngine.playClick();
                    onUpdate({ graphicsQuality: q });
                  }}
                  className={`py-2 rounded-lg text-xs font-medium capitalize ${
                    settings.graphicsQuality === q
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#080c14] border border-slate-800 text-slate-400'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div>
              <p className="text-sm font-medium text-slate-200">Fullscreen Mode</p>
              <p className="text-xs text-slate-400">Expand viewport across your display</p>
            </div>
            <button
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#131b2c] border border-slate-700 text-xs font-medium text-slate-200"
            >
              {settings.fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {settings.fullscreen ? 'Exit' : 'Enter'}
            </button>
          </div>

          <label className="flex items-center justify-between cursor-pointer pt-1">
            <div>
              <p className="text-sm font-medium text-slate-200">Reduced Motion</p>
              <p className="text-xs text-slate-400">Minimize scanline sweeps and UI transitions</p>
            </div>
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => onUpdate({ reducedMotion: e.target.checked })}
              className="w-4 h-4 accent-cyan-400"
            />
          </label>
        </section>

        {/* Controls */}
        <section className="md:col-span-2 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-white">Input & Touch Controls</h2>

          <div className="grid sm:grid-cols-2 gap-6">
            <div className="space-y-4">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-200">Click / Tap-to-Move</p>
                  <p className="text-xs text-slate-400">Click anywhere on facility floor to pathfind</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.clickToMove}
                  onChange={(e) => onUpdate({ clickToMove: e.target.checked })}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-300">Mobile Virtual Joystick Side</label>
                <div className="grid grid-cols-2 gap-2">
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
                      {side} Hand
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#080c14] border border-slate-800 space-y-2 text-xs">
              <p className="font-semibold text-cyan-400">Keyboard Bindings</p>
              <div className="grid grid-cols-2 gap-y-1.5 text-slate-300 font-mono-tabular">
                <span>Move Operative</span><span className="text-right text-slate-400">WASD / Arrows</span>
                <span>Sprint</span><span className="text-right text-slate-400">Shift</span>
                <span>Interact / Talk</span><span className="text-right text-slate-400">E / Space</span>
                <span>Activate Gadgets</span><span className="text-right text-slate-400">Keys 1–5</span>
                <span>Pause Menu</span><span className="text-right text-slate-400">Esc / P</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
