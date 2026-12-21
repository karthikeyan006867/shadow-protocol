import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Player, ScreenId } from '../../types/game';
import { audioEngine } from '../../utils/audio';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activeScreen: ScreenId;
  player: Player | null;
  onNavigate: (screen: ScreenId) => void;
  onLogoutRequest: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: ScreenId; label: string }> = [
  { id: 'menu', label: 'Command' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'leaderboard', label: 'Rankings' },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeScreen,
  player,
  onNavigate,
  onLogoutRequest,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (screen: ScreenId) => {
    audioEngine.playClick();
    setMobileOpen(false);
    onNavigate(screen);
  };

  return (
    <div className="min-h-screen bg-[#080c14] bg-tactical-grid text-slate-100 flex flex-col relative overflow-x-hidden">
      {/* Subtle scanning effect when reduced motion is disabled */}
      {!player?.settings.reducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-cyan-500/[0.03] to-transparent scan-sweep z-0"
        />
      )}

      {/* Three-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#080c14]/90 backdrop-blur-md safe-pt">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            onClick={() => handleNav(player ? 'menu' : 'welcome')}
            className="text-base sm:text-lg font-bold tracking-wider text-slate-100 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 font-display"
          >
            SHADOW PROTOCOL
          </button>

          {/* Zone 2: Concise single-line nav links */}
          {player && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
              {NAV_ITEMS.map((item) => {
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNav(item.id)}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-cyan-300 border-cyan-400'
                        : 'border-transparent hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="compact" />
            {player ? (
              <>
                <button
                  onClick={() => handleNav('profile')}
                  className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0e1422] border border-slate-800 hover:border-cyan-500/40 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <span className="max-w-[120px] truncate">{player.username}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-cyan-400 font-mono-tabular">Lv.{player.level}</span>
                </button>
                {player.isGuest && (
                  <button
                    onClick={() => handleNav('auth')}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    Sign In
                  </button>
                )}
                <button
                  onClick={() => handleNav('settings')}
                  className="hidden sm:inline-flex px-3 py-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Settings
                </button>
                <button
                  onClick={() => setMobileOpen((prev) => !prev)}
                  aria-label="Toggle Menu"
                  className="md:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
                >
                  {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </>
            ) : (
              <button
                onClick={() => handleNav('auth')}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile Drawer */}
        {player && mobileOpen && (
          <div className="md:hidden border-t border-slate-800 bg-[#0b101b] px-4 py-3 space-y-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  activeScreen === item.id
                    ? 'bg-blue-600/20 text-cyan-300'
                    : 'text-slate-300 hover:bg-slate-800/60'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-slate-800 flex items-center gap-2">
              <button
                onClick={() => handleNav('profile')}
                className="flex-1 px-3 py-2 rounded-lg bg-slate-900 text-xs font-medium text-slate-200"
              >
                Profile
              </button>
              <button
                onClick={() => handleNav('settings')}
                className="flex-1 px-3 py-2 rounded-lg bg-slate-900 text-xs font-medium text-slate-200"
              >
                Settings
              </button>
              {player.isGuest ? (
                <button
                  onClick={() => handleNav('auth')}
                  className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                >
                  Sign In
                </button>
              ) : (
                <button
                  onClick={() => {
                    setMobileOpen(false);
                    onLogoutRequest();
                  }}
                  className="px-3 py-2 rounded-lg bg-rose-950/50 text-xs font-medium text-rose-300"
                >
                  Logout
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 relative z-10">{children}</main>
    </div>
  );
};
