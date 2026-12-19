import React from 'react';
import { ArrowRight, Lock, Radio, Shield, Users } from 'lucide-react';
import { ScreenId } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface WelcomeScreenProps {
  onPlayAsGuest: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onPlayAsGuest, onNavigate }) => {
  const handleGuest = () => {
    audioEngine.unlock();
    audioEngine.playClick();
    onPlayAsGuest();
  };

  const handleAuth = () => {
    audioEngine.unlock();
    audioEngine.playClick();
    onNavigate('auth');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-16 space-y-14">
      {/* Split Hero */}
      <section className="grid lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-center space-y-6">
          <p className="text-xs font-medium text-cyan-400 tracking-wide">
            Tactical Stealth · Social Deception · Logic Infiltration
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] font-display">
            Trust No Signal. Question Every Move.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed max-w-xl">
            Infiltrate the Meridian Research Facility across 100 escalating single-player operations or
            join high-surveillance 4–8 player online rooms. Outsmart security patrols, decrypt terminals, and unmask
            the covert Decoy before lockdown.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={handleAuth}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              Sign In with Clerk
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={handleGuest}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0e1422] border border-slate-700 hover:border-cyan-500/50 text-sm font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              Play as Guest (Offline)
            </button>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-400 pt-1">
            <span>100 Campaign Missions</span>
            <span aria-hidden="true">·</span>
            <span>Offline Ready</span>
            <span aria-hidden="true">·</span>
            <span>Desktop & Touch Controls</span>
          </div>
        </div>

        <div className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-slate-800 bg-[#0e1422] min-h-[280px] lg:min-h-[420px]">
          <img
            src="/src/assets/images/shadow_facility_hero_1797291566785.jpg"
            alt="Shadow Protocol isometric covert research facility"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080c14]/90 via-transparent to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-cyan-300 font-medium">Meridian Research Complex</p>
              <p className="text-sm text-slate-200 mt-0.5">
                Full 3D stealth vision cones, holographic decoys, and terminal ciphers
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Core Pillars */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Shield className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-semibold text-white">100-Mission Campaign</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Progress from basic infiltration to dynamic laser grids and AI social deception across
            three difficulty settings.
          </p>
        </div>

        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Radio className="w-5 h-5 text-blue-400" />
          <h2 className="text-base font-semibold text-white">5 Tactical Gadgets</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Deploy Holo Decoys, Signal Scanners, Distraction Beacons, Kinetic Boosts, and Security
            Bypasses.
          </p>
        </div>

        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Users className="w-5 h-5 text-violet-400" />
          <h2 className="text-base font-semibold text-white">Operative vs. Decoy</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Investigate NPC alibis offline or enter 4–8 player online rooms with private roles and
            discussion voting.
          </p>
        </div>

        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Lock className="w-5 h-5 text-emerald-400" />
          <h2 className="text-base font-semibold text-white">Cloud & Local Sync</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Play immediately as a Guest offline, or link a Clerk account for cross-device progress
            and global leaderboards.
          </p>
        </div>
      </section>
    </div>
  );
};
