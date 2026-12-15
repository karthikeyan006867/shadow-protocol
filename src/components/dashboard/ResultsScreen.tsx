import React from 'react';
import { ArrowRight, Award, CheckCircle2, RotateCcw, Star, XCircle } from 'lucide-react';
import { MissionResult } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface ResultsScreenProps {
  result: MissionResult;
  onReplay: () => void;
  onNextMission: (nextId: string) => void;
  onReturnCampaign: () => void;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  result,
  onReplay,
  onNextMission,
  onReturnCampaign,
}) => {
  return (
    <div className="max-w-2xl mx-auto px-4 py-12">
      <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className={`text-xs font-semibold ${result.success ? 'text-emerald-400' : 'text-rose-400'}`}>
              {result.success ? 'Operation Complete' : 'Operation Failed'}
            </p>
            <h1 className="text-3xl font-bold text-white font-display">{result.missionTitle}</h1>
            {!result.success && result.failureReason && (
              <p className="text-sm text-rose-300 pt-1">{result.failureReason}</p>
            )}
          </div>
          {result.success ? (
            <CheckCircle2 className="w-10 h-10 text-emerald-400 shrink-0" />
          ) : (
            <XCircle className="w-10 h-10 text-rose-400 shrink-0" />
          )}
        </div>

        {/* Stars */}
        {result.success && (
          <div className="flex items-center gap-2">
            {[1, 2, 3].map((idx) => (
              <Star
                key={idx}
                className={`w-6 h-6 ${
                  idx <= result.stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'
                }`}
              />
            ))}
            <span className="text-xs text-slate-400 ml-2">
              {result.timesDetected === 0 ? 'Zero-Trace Stealth Rating' : `${result.timesDetected} detections`}
            </span>
          </div>
        )}

        {/* Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800">
            <p className="text-xs text-slate-400">Elapsed Time</p>
            <p className="text-xl font-bold text-white font-mono-tabular mt-1">{result.elapsedSec}s</p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800">
            <p className="text-xs text-slate-400">Primary Tasks</p>
            <p className="text-xl font-bold text-white font-mono-tabular mt-1">
              {result.primaryCompleted}/{result.primaryTotal}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800">
            <p className="text-xs text-slate-400">Bonus Tasks</p>
            <p className="text-xl font-bold text-white font-mono-tabular mt-1">
              {result.secondaryCompleted}/{result.secondaryTotal}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#080c14] border border-slate-800">
            <p className="text-xs text-slate-400">XP Earned</p>
            <p className="text-xl font-bold text-cyan-400 font-mono-tabular mt-1">
              +{result.xpEarned}
            </p>
          </div>
        </div>

        {/* Newly Unlocked Achievements */}
        {result.newlyUnlockedAchievements.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-slate-800">
            <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Award className="w-4 h-4" />
              Achievements Unlocked
            </p>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {result.newlyUnlockedAchievements.map((ach) => (
                <div key={ach.id} className="p-3 rounded-lg bg-[#080c14] border border-amber-500/30">
                  <p className="text-sm font-medium text-white">{ach.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{ach.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800">
          <button
            onClick={() => {
              audioEngine.playClick();
              onReturnCampaign();
            }}
            className="px-4 py-2.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-sm font-medium text-slate-300"
          >
            Campaign Map
          </button>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                audioEngine.playClick();
                onReplay();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/50 text-sm font-medium text-white"
            >
              <RotateCcw className="w-4 h-4" />
              Replay
            </button>

            {result.success && result.nextMissionId && (
              <button
                onClick={() => {
                  audioEngine.playClick();
                  onNextMission(result.nextMissionId!);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white"
              >
                Next Mission
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
