import React, { useState } from 'react';
import { SignIn, SignUp } from '@clerk/clerk-react';
import { ArrowLeft, KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import { audioEngine } from '../../utils/audio';

interface AuthScreenProps {
  clerkEnabled: boolean;
  onContinueGuest: (callsign?: string) => void;
  onBack: () => void;
}

const clerkAppearance = {
  variables: {
    colorPrimary: '#2563eb',
    colorBackground: '#0e1422',
    colorInputBackground: '#080c14',
    colorInputText: '#f8fafc',
    colorText: '#f8fafc',
    colorTextSecondary: '#94a3b8',
    borderRadius: '0.65rem',
  },
  elements: {
    rootBox: 'w-full',
    card: 'bg-[#0e1422] border border-slate-800 shadow-none w-full p-5 sm:p-6',
    headerTitle: 'text-white font-display',
    headerSubtitle: 'text-slate-400',
    socialButtonsBlockButton:
      'bg-[#131b2c] border border-slate-700 text-slate-100 hover:border-cyan-500/50',
    formFieldInput:
      'bg-[#080c14] border border-slate-700 text-white focus:border-cyan-400',
    formButtonPrimary: 'bg-blue-600 hover:bg-blue-500 text-white',
    footerActionLink: 'text-cyan-400 hover:text-cyan-300',
    dividerLine: 'bg-slate-800',
    dividerText: 'text-slate-500',
  },
};

export const AuthScreen: React.FC<AuthScreenProps> = ({
  clerkEnabled,
  onContinueGuest,
  onBack,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [guestCallsign, setGuestCallsign] = useState('');

  return (
    <div className="max-w-md mx-auto px-4 py-10">
      <button
        onClick={() => {
          audioEngine.playClick();
          onBack();
        }}
        className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <div className="space-y-5">
        <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-white font-display flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-cyan-400" />
              Operative Access
            </h1>
            <p className="text-sm text-slate-400">
              Sign in with Clerk to sync profiles, match history, friends, and leaderboards.
            </p>
          </div>

          {clerkEnabled ? (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#080c14] border border-slate-800">
                {(['login', 'register'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      setMode(tab);
                    }}
                    className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === tab ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab === 'login' ? 'Sign In' : 'Create Account'}
                  </button>
                ))}
              </div>

              <div className="flex justify-center">
                {mode === 'login' ? (
                  <SignIn routing="hash" appearance={clerkAppearance} />
                ) : (
                  <SignUp routing="hash" appearance={clerkAppearance} />
                )}
              </div>
            </>
          ) : (
            <div className="p-4 rounded-xl bg-[#080c14] border border-amber-500/30 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <KeyRound className="w-4 h-4" />
                Clerk Keys Not Configured Yet
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Add <span className="font-mono-tabular text-cyan-300">VITE_CLERK_PUBLISHABLE_KEY</span> and{' '}
                <span className="font-mono-tabular text-cyan-300">CLERK_SECRET_KEY</span> from your Clerk
                Dashboard to enable account login. You can play the entire 10-mission campaign offline as
                a Guest right now.
              </p>
            </div>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-800" />
            <span className="px-3 text-xs text-slate-500">or play offline</span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          <div className="space-y-2.5">
            <input
              type="text"
              value={guestCallsign}
              onChange={(e) => setGuestCallsign(e.target.value)}
              maxLength={24}
              placeholder="Optional guest callsign (e.g. Cipher-01)"
              className="w-full px-3.5 py-2 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
            />
            <button
              type="button"
              onClick={() => {
                audioEngine.playClick();
                onContinueGuest(guestCallsign);
              }}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-700 bg-[#131b2c] hover:border-cyan-500/50 text-sm font-medium text-slate-100 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <UserCheck className="w-4 h-4 text-cyan-400" />
              Continue as Guest (Offline Campaign)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
