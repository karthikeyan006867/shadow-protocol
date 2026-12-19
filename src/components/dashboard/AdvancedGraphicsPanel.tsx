import React, { useMemo } from 'react';
import { Monitor, Sliders, Smartphone, Sparkles } from 'lucide-react';
import { DEFAULT_SETTINGS, GRAPHICS_PRESETS } from '../../services/storage/localProgress';
import {
  ArchitecturalDetail,
  GraphicsPreset,
  Settings,
  ShadowQuality,
  ShadowSoftness,
  ToneMappingMode,
} from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface AdvancedGraphicsPanelProps {
  settings: Settings;
  onUpdate: (partial: Partial<Settings>) => void;
  compact?: boolean;
}

function getGpuSummary(): string {
  if (typeof document === 'undefined') return 'WebGL2 Renderer';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return 'WebGL Context Unavailable';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const cleaned = String(raw || 'WebGL2 Hardware')
      .replace(/^ANGLE \((.*)\)$/i, '$1')
      .split(',')[0]
      .trim();
    return cleaned.slice(0, 38) || 'WebGL2 Hardware';
  } catch {
    return 'WebGL2 Hardware';
  }
}

export const AdvancedGraphicsPanel: React.FC<AdvancedGraphicsPanelProps> = ({
  settings,
  onUpdate,
  compact = false,
}) => {
  const gpuName = useMemo(() => getGpuSummary(), []);

  const applyPreset = (preset: Exclude<GraphicsPreset, 'custom'>) => {
    audioEngine.playClick();
    onUpdate({
      graphicsQuality: preset,
      ...GRAPHICS_PRESETS[preset],
    });
  };

  const updateCustom = (partial: Partial<Settings>) => {
    onUpdate({
      graphicsQuality: 'custom',
      ...partial,
    });
  };

  const applyRecommended = () => {
    audioEngine.playClick();
    const mobile =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820);
    const preset = mobile ? 'medium' : 'high';
    onUpdate({
      ...DEFAULT_SETTINGS,
      graphicsQuality: preset,
      ...GRAPHICS_PRESETS[preset],
    });
  };

  return (
    <div className="space-y-4">
      {/* Header & Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-semibold text-white">3D Render Pipeline</span>
          {settings.graphicsQuality === 'custom' && (
            <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200">
              Custom
            </span>
          )}
          <span className="hidden sm:inline text-[11px] font-mono-tabular text-slate-400">
            · {gpuName}
          </span>
        </div>
        <button
          type="button"
          onClick={applyRecommended}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-400 text-[11px] font-medium text-slate-200"
        >
          <Monitor className="w-3 h-3 hidden sm:inline text-cyan-400" />
          <Smartphone className="w-3 h-3 sm:hidden text-cyan-400" />
          Auto-Tune Device
        </button>
      </div>

      {/* Quality Presets */}
      <div className="grid grid-cols-4 gap-1.5">
        {(['low', 'medium', 'high', 'ultra'] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => applyPreset(preset)}
            className={`py-2 px-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
              settings.graphicsQuality === preset
                ? 'bg-blue-600 text-white'
                : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>

      {/* Sliders Grid */}
      <div className={`grid ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-4`}>
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-300">
            <span>Render Scale</span>
            <span className="font-mono-tabular text-cyan-300">
              {Math.round(settings.renderScale * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.6}
            max={2.0}
            step={0.1}
            value={settings.renderScale}
            onChange={(e) => updateCustom({ renderScale: Number(e.target.value) })}
            className="w-full accent-cyan-400"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-300">
            <span>Exposure</span>
            <span className="font-mono-tabular text-cyan-300">
              {settings.exposure.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.85}
            max={1.45}
            step={0.05}
            value={settings.exposure}
            onChange={(e) => updateCustom({ exposure: Number(e.target.value) })}
            className="w-full accent-cyan-400"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-300">
            <span>Ambient Light</span>
            <span className="font-mono-tabular text-cyan-300">
              {settings.ambientLightIntensity.toFixed(2)}x
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={1.4}
            step={0.05}
            value={settings.ambientLightIntensity}
            onChange={(e) => updateCustom({ ambientLightIntensity: Number(e.target.value) })}
            className="w-full accent-cyan-400"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-300">
            <span>Camera FOV</span>
            <span className="font-mono-tabular text-cyan-300">{settings.fieldOfView}°</span>
          </div>
          <input
            type="range"
            min={38}
            max={62}
            step={2}
            value={settings.fieldOfView}
            onChange={(e) => updateCustom({ fieldOfView: Number(e.target.value) })}
            className="w-full accent-cyan-400"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-300">
            <span>Bloom Intensity</span>
            <span className="font-mono-tabular text-cyan-300">
              {settings.bloomEnabled ? settings.bloomStrength.toFixed(2) : 'OFF'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={0.95}
            step={0.02}
            disabled={!settings.bloomEnabled}
            value={settings.bloomStrength}
            onChange={(e) => updateCustom({ bloomStrength: Number(e.target.value) })}
            className="w-full accent-cyan-400 disabled:opacity-40"
          />
        </div>
      </div>

      {/* Discrete Pipeline Controls */}
      <div className={`grid ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'} gap-4`}>
        <div className="space-y-1.5">
          <label className="text-xs text-slate-300 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-cyan-400" />
            Shadow Resolution
          </label>
          <div className="grid grid-cols-4 gap-1">
            {(['off', 'standard', 'high', 'ultra'] as ShadowQuality[]).map((sq) => (
              <button
                key={sq}
                type="button"
                onClick={() => updateCustom({ shadowQuality: sq })}
                className={`py-1.5 rounded-md text-[11px] font-medium capitalize ${
                  settings.shadowQuality === sq
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {sq}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-slate-300">Shadow Filtering</label>
          <div className="grid grid-cols-3 gap-1">
            {([
              { id: 'basic' as ShadowSoftness, label: 'Sharp' },
              { id: 'pcf' as ShadowSoftness, label: 'PCF' },
              { id: 'soft' as ShadowSoftness, label: 'Soft' },
            ]).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => updateCustom({ shadowSoftness: item.id })}
                className={`py-1.5 rounded-md text-[11px] font-medium ${
                  settings.shadowSoftness === item.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-slate-300">Color Tone Mapping</label>
          <div className="grid grid-cols-4 gap-1">
            {([
              { id: 'aces' as ToneMappingMode, label: 'ACES' },
              { id: 'agx' as ToneMappingMode, label: 'AgX' },
              { id: 'neutral' as ToneMappingMode, label: 'Neutral' },
              { id: 'reinhard' as ToneMappingMode, label: 'Soft' },
            ]).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => updateCustom({ toneMappingMode: item.id })}
                className={`py-1.5 rounded-md text-[11px] font-medium ${
                  settings.toneMappingMode === item.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-slate-300">Anisotropic Filtering</label>
          <div className="grid grid-cols-4 gap-1">
            {([1, 4, 8, 16] as const).map((aniso) => (
              <button
                key={aniso}
                type="button"
                onClick={() => updateCustom({ anisotropicFiltering: aniso })}
                className={`py-1.5 rounded-md text-[11px] font-mono-tabular font-medium ${
                  settings.anisotropicFiltering === aniso
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {aniso}x
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-slate-300">Vision Cone & FX Density</label>
          <div className="grid grid-cols-3 gap-1">
            {(['low', 'medium', 'high'] as const).map((fx) => (
              <button
                key={fx}
                type="button"
                onClick={() => updateCustom({ particleFxDensity: fx })}
                className={`py-1.5 rounded-md text-[11px] font-medium capitalize ${
                  settings.particleFxDensity === fx
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {fx}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-slate-300">Frame Rate Limit</label>
          <div className="grid grid-cols-3 gap-1">
            {([
              { value: 30 as const, label: '30 FPS' },
              { value: 60 as const, label: '60 FPS' },
              { value: 0 as const, label: 'Native' },
            ]).map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => updateCustom({ fpsCap: item.value })}
                className={`py-1.5 rounded-md text-[11px] font-mono-tabular font-medium ${
                  settings.fpsCap === item.value
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-slate-300">Architectural Detail</label>
          <div className="grid grid-cols-2 gap-1">
            {([
              { id: 'standard' as ArchitecturalDetail, label: 'Standard' },
              { id: 'high' as ArchitecturalDetail, label: 'High' },
            ]).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => updateCustom({ architecturalDetail: item.id })}
                className={`py-1.5 rounded-md text-[11px] font-medium ${
                  settings.architecturalDetail === item.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#080c14] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Shader & Lighting Toggles */}
      <div className={`grid ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'} gap-2.5 pt-1`}>
        {[
          {
            key: 'environmentReflections' as const,
            label: 'IBL PBR Reflections',
            desc: 'Metallic & visor studio reflections',
          },
          {
            key: 'dynamicLighting' as const,
            label: 'Dynamic Suit & Rim Lights',
            desc: 'Real-time point & silhouette lighting',
          },
          {
            key: 'translucentGlass' as const,
            label: 'Physical Glass Refraction',
            desc: 'Transmissive security glass partitions',
          },
          {
            key: 'volumetricFog' as const,
            label: 'Atmospheric Depth Fog',
            desc: 'Subterranean perimeter haze',
          },
          {
            key: 'antialias' as const,
            label: 'Hardware MSAA',
            desc: 'Smooth edges (applies on launch)',
          },
          {
            key: 'bloomEnabled' as const,
            label: 'HDR Selective Bloom',
            desc: 'Glow on lasers, visors & holograms',
          },
          {
            key: 'chromaticAlert' as const,
            label: 'Chromatic Alert FX',
            desc: 'Vignette & pulse when detected',
          },
          {
            key: 'ambientParticles' as const,
            label: 'Ambient Dust Particles',
            desc: 'Floating atmospheric data motes',
          },
          {
            key: 'showPerfOverlay' as const,
            label: 'FPS & Draw Call Meter',
            desc: 'Display live renderer stats in HUD',
          },
        ].map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#080c14] border border-slate-800/90 cursor-pointer hover:border-slate-700"
          >
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-200 truncate">{item.label}</p>
              <p className="text-[11px] text-slate-500 truncate">{item.desc}</p>
            </div>
            <input
              type="checkbox"
              checked={settings[item.key]}
              onChange={(e) => {
                if (item.key === 'showPerfOverlay') {
                  onUpdate({ showPerfOverlay: e.target.checked });
                } else {
                  updateCustom({ [item.key]: e.target.checked } as Partial<Settings>);
                }
              }}
              className="w-4 h-4 accent-cyan-400 shrink-0"
            />
          </label>
        ))}
      </div>
    </div>
  );
};
