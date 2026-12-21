import React from 'react';
import { ArrowLeft, Clock, Play, ShieldAlert, Target } from 'lucide-react';
import { GADGETS } from '../../game/gadgets/gadgetCatalog';
import { DifficultyLevel, Mission } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface MissionBriefingScreenProps {
  mission: Mission;
  difficulty: DifficultyLevel;
  onChangeDifficulty: (d: DifficultyLevel) => void;
  onDeploy: () => void;
  onBack: () => void;
}

export const MissionBriefingScreen: React.FC<MissionBriefingScreenProps> = ({
  mission,
  difficulty,
  onChangeDifficulty,
  onDeploy,
  onBack,
}) => {
  const primaryObjectives = mission.objectives.filter((o) => o.primary);
  const secondaryObjectives = mission.objectives.filter((o) => !o.primary);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-7">
      <button
        onClick={() => {
          audioEngine.playClick();
          onBack();
        }}
        className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Campaign
      </button>

      <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-cyan-400">
              {mission.code} · {mission.sector} · Base Rating: {mission.difficulty}
            </p>
            <h1 className="text-3xl font-bold text-white font-display">{mission.title}</h1>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080c14] border border-slate-800">
            {(['EASY', 'NORMAL', 'HARD'] as DifficultyLevel[]).map((d) => (
              <button
                key={d}
                onClick={() => {
                  audioEngine.playClick();
                  onChangeDifficulty(d);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  difficulty === d ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <p className="text-base text-slate-300 leading-relaxed">{mission.briefing}</p>

        <div className="grid md:grid-cols-2 gap-6 pt-2">
          {/* Objectives */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-cyan-400" />
              Mission Objectives
            </h2>
            <div className="space-y-2.5">
              {primaryObjectives.map((obj) => (
                <div key={obj.id} className="p-3 rounded-lg bg-[#080c14] border border-slate-800">
                  <p className="text-sm font-medium text-slate-100">{obj.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{obj.description}</p>
                </div>
              ))}
              {secondaryObjectives.map((obj) => (
                <div key={obj.id} className="p-3 rounded-lg bg-[#080c14]/60 border border-slate-800/70">
                  <p className="text-sm font-medium text-violet-300">Optional: {obj.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{obj.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Intel & Loadout */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-blue-400" />
              Tactical Intel & Gadgets
            </h2>
            <div className="p-4 rounded-lg bg-[#080c14] border border-slate-800 space-y-2.5 text-xs text-slate-300">
              <div className="flex items-center justify-between gap-2">
                <p className="text-cyan-300 font-medium">
                  {mission.roomArchetype ?? 'Unique Sector'} · {mission.roomWidth ?? mission.tileGrid[0]?.length}×{mission.roomHeight ?? mission.tileGrid.length}
                </p>
                {mission.isLargeRoom && (
                  <span className="font-mono-tabular text-amber-300 font-semibold">LARGE ROOM</span>
                )}
              </div>
              <p className="leading-relaxed">{mission.tacticalTip}</p>
              <div className="pt-1 flex flex-wrap gap-3 font-mono-tabular text-[11px]">
                <span className="text-red-400">
                  Hunters: {mission.npcs.filter((n) => n.botType === 'HUNTER').length}
                </span>
                <span className="text-purple-400">
                  Sweepers: {mission.npcs.filter((n) => n.botType === 'SWEEPER').length}
                </span>
                <span className="text-emerald-400">
                  Scouts: {mission.npcs.filter((n) => n.botType === 'SCOUT').length}
                </span>
                <span className="text-amber-400">
                  Patrols: {mission.npcs.filter((n) => !n.botType || n.botType === 'PATROL').length}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-800/80 flex flex-wrap gap-4 text-slate-400 font-mono-tabular">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {mission.timeLimitSec ? `${mission.timeLimitSec}s limit` : 'No timer'}
                </span>
                <span>+{mission.xpReward} XP base</span>
                <span>+{mission.bonusXpReward} XP bonus</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {GADGETS.slice(0, 3).map((g) => (
                <div key={g.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#131b2c]/60 border border-slate-800 text-xs">
                  <span className="font-medium text-slate-200">
                    [{g.hotkey}] {g.name}
                  </span>
                  <span className="text-slate-400 font-mono-tabular">{g.cooldownSec}s cd</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <span className="text-xs text-slate-400">
            WASD Move · Space Dash · F Radial EMP · E Interact · X Crouch · 1–5 Gadgets
          </span>
          <button
            onClick={() => {
              audioEngine.unlock();
              audioEngine.playClick();
              onDeploy();
            }}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-sm font-semibold text-[#080c14] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Deploy Mission
          </button>
        </div>
      </div>
    </div>
  );
};
