import React from 'react';
import { ArrowLeft, CheckCircle2, Lock, Play, Star } from 'lucide-react';
import { CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import { DifficultyLevel, Mission, Player } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface CampaignSelectScreenProps {
  player: Player;
  difficulty: DifficultyLevel;
  onChangeDifficulty: (d: DifficultyLevel) => void;
  onSelectMission: (mission: Mission) => void;
  onBack: () => void;
}

export const CampaignSelectScreen: React.FC<CampaignSelectScreenProps> = ({
  player,
  difficulty,
  onChangeDifficulty,
  onSelectMission,
  onBack,
}) => {
  const highestUnlockedIndex = Math.max(1, player.completedMissions.length + 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            onClick={() => {
              audioEngine.playClick();
              onBack();
            }}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Command Menu
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold text-white font-display">
            Campaign Operations
          </h1>
          <p className="text-sm text-slate-400">
            {player.completedMissions.length} of {CAMPAIGN_MISSIONS.length} sectors cleared · Offline & Online Progress Synced
          </p>
        </div>

        {/* Difficulty Segmented Control */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e1422] border border-slate-800">
          {(['EASY', 'NORMAL', 'HARD'] as DifficultyLevel[]).map((d) => (
            <button
              key={d}
              onClick={() => {
                audioEngine.playClick();
                onChangeDifficulty(d);
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                difficulty === d ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {/* 10 Missions Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {CAMPAIGN_MISSIONS.map((m) => {
          const cleared = player.completedMissions.includes(m.id);
          const unlocked = m.index <= highestUnlockedIndex || cleared;
          const stars = player.missionStars[m.id] ?? 0;
          const bestTime = player.missionBestTimes[m.id];

          return (
            <div
              key={m.id}
              className={`rounded-xl border p-5 flex flex-col justify-between space-y-4 transition-colors ${
                unlocked
                  ? 'bg-[#0e1422] border-slate-800 hover:border-cyan-500/40'
                  : 'bg-[#0b0f19]/70 border-slate-800/50 opacity-65'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="font-mono-tabular text-cyan-400">{m.code}</span>
                  <span>{m.difficulty}</span>
                </div>
                <h2 className="text-lg font-semibold text-white">{m.title}</h2>
                <p className="text-xs text-slate-400">{m.sector}</p>
                <p className="text-sm text-slate-300 line-clamp-2 leading-relaxed">{m.briefing}</p>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
                  {cleared ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Cleared
                    </span>
                  ) : unlocked ? (
                    <span>+{m.xpReward} XP</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Lock className="w-3.5 h-3.5" />
                      Locked
                    </span>
                  )}
                  {stars > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-amber-400">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      {stars}
                    </span>
                  )}
                  {bestTime !== undefined && <span>{bestTime}s</span>}
                </div>

                <button
                  disabled={!unlocked}
                  onClick={() => {
                    audioEngine.playClick();
                    onSelectMission(m);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    unlocked
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  Briefing
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
