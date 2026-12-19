import React from 'react';
import { Award, Play, Radio, Settings, Shield, Trophy, User, Users } from 'lucide-react';
import { CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import { xpProgressInLevel } from '../../services/database/profileService';
import { AVATAR_ASSETS } from '../../services/storage/localProgress';
import { Mission, Player, ScreenId } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface MainMenuProps {
  player: Player;
  onNavigate: (screen: ScreenId) => void;
  onSelectMission: (mission: Mission) => void;
  onLogoutRequest: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  player,
  onNavigate,
  onSelectMission,
  onLogoutRequest,
}) => {
  const nextIndex = Math.min(
    CAMPAIGN_MISSIONS.length - 1,
    Math.max(player.campaignProgress, player.completedMissions.length)
  );
  const nextMission = CAMPAIGN_MISSIONS[nextIndex];
  const xpInfo = xpProgressInLevel(player.experience);
  const avatarInfo = AVATAR_ASSETS[player.avatar] ?? AVATAR_ASSETS.ghost;

  const go = (screen: ScreenId) => {
    audioEngine.playClick();
    onNavigate(screen);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Top Operative Banner + Next Mission Focal Anchor */}
      <section className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-cyan-400 font-medium">
              <span>Active Operation</span>
              <span aria-hidden="true">·</span>
              <span>{nextMission.code}</span>
              <span aria-hidden="true">·</span>
              <span>{nextMission.difficulty}</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-white font-display">
              {nextMission.title}
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
              {nextMission.briefing}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => {
                audioEngine.playClick();
                onSelectMission(nextMission);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              Continue Campaign
            </button>
            <button
              onClick={() => go('campaign')}
              className="px-5 py-3 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/40 text-sm font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              All {CAMPAIGN_MISSIONS.length} Missions
            </button>
          </div>
        </div>

        {/* Operative Profile Summary */}
        <div className="lg:col-span-5 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center gap-4">
            <img
              src={avatarInfo.src}
              alt={avatarInfo.label}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-xl object-cover border border-cyan-500/40 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-white truncate">{player.username}</h2>
                <span className="text-xs font-mono-tabular text-cyan-400 shrink-0">
                  Lv.{player.level}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {player.isGuest ? 'Guest Local Profile' : 'Cloud Synced Account'} · {avatarInfo.label}
              </p>
              <div className="mt-2.5 space-y-1">
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-cyan-400"
                    style={{ width: `${xpInfo.pct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 font-mono-tabular">
                  <span>{player.experience} XP</span>
                  <span>{xpInfo.current} / {xpInfo.required} next level</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-800/80 text-center">
            <div>
              <p className="text-xl font-bold text-white font-mono-tabular">
                {player.completedMissions.length}/{CAMPAIGN_MISSIONS.length}
              </p>
              <p className="text-xs text-slate-400">Missions</p>
            </div>
            <div>
              <p className="text-xl font-bold text-white font-mono-tabular">{player.wins}</p>
              <p className="text-xs text-slate-400">Wins</p>
            </div>
            <div>
              <p className="text-xl font-bold text-white font-mono-tabular">
                {player.achievements.length}
              </p>
              <p className="text-xs text-slate-400">Badges</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => go('profile')}
              className="flex-1 py-2 px-3 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/40 text-xs font-medium text-slate-200 transition-colors"
            >
              View Profile
            </button>
            {player.isGuest ? (
              <button
                onClick={() => go('auth')}
                className="py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors"
              >
                Sign In with Clerk
              </button>
            ) : (
              <button
                onClick={onLogoutRequest}
                className="py-2 px-3 rounded-lg border border-slate-800 hover:border-rose-500/40 text-xs font-medium text-slate-300 hover:text-rose-300 transition-colors"
              >
                Logout
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Primary Modules Grid */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <button
          onClick={() => go('campaign')}
          className="text-left bg-[#0e1422] border border-slate-800 hover:border-cyan-500/50 rounded-xl p-5 space-y-2 transition-colors group"
        >
          <Shield className="w-5 h-5 text-cyan-400" />
          <h3 className="text-base font-semibold text-white group-hover:text-cyan-300">
            Single-Player Campaign
          </h3>
          <p className="text-sm text-slate-400">
            {CAMPAIGN_MISSIONS.length} stealth & logic infiltration operations across 10 sectors, online or offline.
          </p>
        </button>

        <button
          onClick={() => go('multiplayer')}
          className="text-left bg-[#0e1422] border border-slate-800 hover:border-blue-500/50 rounded-xl p-5 space-y-2 transition-colors group"
        >
          <Radio className="w-5 h-5 text-blue-400" />
          <h3 className="text-base font-semibold text-white group-hover:text-blue-300">
            Online Multiplayer
          </h3>
          <p className="text-sm text-slate-400">
            Host or join 4–8 player rooms with private Operative/Decoy roles and voting.
          </p>
        </button>

        <button
          onClick={() => go('leaderboard')}
          className="text-left bg-[#0e1422] border border-slate-800 hover:border-violet-500/50 rounded-xl p-5 space-y-2 transition-colors group"
        >
          <Trophy className="w-5 h-5 text-violet-400" />
          <h3 className="text-base font-semibold text-white group-hover:text-violet-300">
            Global Leaderboards
          </h3>
          <p className="text-sm text-slate-400">
            Compare weekly, campaign, and global operative scores across the network.
          </p>
        </button>

        <button
          onClick={() => go('friends')}
          className="text-left bg-[#0e1422] border border-slate-800 hover:border-cyan-500/50 rounded-xl p-5 space-y-2 transition-colors group"
        >
          <Users className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-semibold text-white group-hover:text-emerald-300">
            Friends & Invitations
          </h3>
          <p className="text-sm text-slate-400">
            Connect with allied operatives and send private room codes directly.
          </p>
        </button>

        <button
          onClick={() => go('profile')}
          className="text-left bg-[#0e1422] border border-slate-800 hover:border-cyan-500/50 rounded-xl p-5 space-y-2 transition-colors group"
        >
          <User className="w-5 h-5 text-amber-400" />
          <h3 className="text-base font-semibold text-white group-hover:text-amber-300">
            Operative Dossier
          </h3>
          <p className="text-sm text-slate-400">
            Customize portraits, suit accents, review match history, and track achievements.
          </p>
        </button>

        <button
          onClick={() => go('settings')}
          className="text-left bg-[#0e1422] border border-slate-800 hover:border-slate-600 rounded-xl p-5 space-y-2 transition-colors group"
        >
          <Settings className="w-5 h-5 text-slate-300" />
          <h3 className="text-base font-semibold text-white group-hover:text-slate-200">
            Audio & Controls
          </h3>
          <p className="text-sm text-slate-400">
            Configure music/SFX volumes, graphics quality, click-to-move, and mobile layout.
          </p>
        </button>
      </section>
    </div>
  );
};
