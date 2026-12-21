import React from 'react';
import { ArrowRight, Crosshair, Lock, Shield, Zap } from 'lucide-react';
import { ScreenId } from '../../types/game';
import { audioEngine } from '../../utils/audio';
import { PWAInstallButton } from '../common/PWAInstallButton';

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
            3D Tactical Stealth · 100 Unique Rooms · Single-Player
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] font-display">
            Outsmart Every Room. Evade Every Bot.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed max-w-xl">
            Infiltrate 100 distinct architectural compounds packed with Patrol Sentries, Crimson
            Hunters, Violet Sweepers, and Emerald Scout orbs. Dash past lasers, fire radial EMP
            pulses, and extract cleanly.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={handleGuest}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-sm font-semibold text-[#080c14] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Play Now (Offline Ready)
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={handleAuth}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0e1422] border border-slate-700 hover:border-cyan-500/50 text-sm font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In with Clerk
            </button>
            <PWAInstallButton variant="hero" />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1">
            <span>100 Unique Layouts</span>
            <span aria-hidden="true">·</span>
            <span>Zero-Lag Controls</span>
            <span aria-hidden="true">·</span>
            <span>Installable Web App</span>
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
          <div className="absolute bottom-5 left-5 right-5">
            <p className="text-xs text-cyan-300 font-medium">Meridian Research Complex</p>
            <p className="text-sm text-slate-200 mt-0.5">
              10 architectural room types, live tactical radar, EMP disruptor, and Dash evasion
            </p>
          </div>
        </div>
      </section>

      {/* Core Pillars */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Shield className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-semibold text-white">100 Unique Rooms</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Atrium Rings, Twin Wings, Cross Vaults, Reactor Cores, Server Labyrinths, and Citadel
            Spires — never the same floor twice.
          </p>
        </div>

        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Crosshair className="w-5 h-5 text-rose-400" />
          <h2 className="text-base font-semibold text-white">4 Security Bot Classes</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Large compounds introduce fast Hunter interceptors, radial-pulse Sweepers, and
            alert-relaying Scout orbs alongside Patrol drones.
          </p>
        </div>

        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Zap className="w-5 h-5 text-amber-400" />
          <h2 className="text-base font-semibold text-white">Dash & EMP Disruptor</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Responsive zero-lag joystick and keyboard movement with stamina Dash evasion and radial
            EMP bursts that stun nearby bots and cameras.
          </p>
        </div>

        <div className="bg-[#0e1422] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
          <Lock className="w-5 h-5 text-emerald-400" />
          <h2 className="text-base font-semibold text-white">Install & Play Offline</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Install Shadow Protocol directly to your phone or desktop for instant full-screen
            offline infiltration and optional cloud sync.
          </p>
        </div>
      </section>
    </div>
  );
};
