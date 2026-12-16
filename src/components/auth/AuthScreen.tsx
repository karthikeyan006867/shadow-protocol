import React, { useState } from 'react';
import { Show, SignIn, SignUp } from '@clerk/react';
import { ArrowLeft, Cloud, KeyRound, ShieldCheck, Trophy, UserCheck, Users } from 'lucide-react';
import { audioEngine } from '../../utils/audio';

interface AuthScreenProps {
  clerkEnabled: boolean;
  initialMode?: 'login' | 'register';
  hasActiveGuest?: boolean;
  onContinueGuest: (callsign?: string) => void;
  onBack: () => void;
}

const clerkAppearance: React.ComponentProps<typeof SignIn>['appearance'] = {
  variables: {
    colorPrimary: '#2563eb',
    colorPrimaryForeground: '#ffffff',
    colorBackground: '#0e1422',
    colorMuted: '#131b2c',
    colorInput: '#080c14',
    colorInputForeground: '#f8fafc',
    colorForeground: '#f8fafc',
    colorMutedForeground: '#94a3b8',
    colorNeutral: '#f8fafc',
    colorBorder: '#1e293b',
    colorDanger: '#fb7185',
    borderRadius: '0.65rem',
  },
  elements: {
    rootBox: 'w-full',
    cardBox: 'w-full shadow-none',
    card: 'bg-[#0b111e] border border-slate-800 shadow-none w-full p-5 sm:p-6 rounded-xl',
    headerTitle: 'text-white font-display text-lg',
    headerSubtitle: 'text-slate-400 text-xs',
    socialButtonsBlockButton:
      'bg-[#131b2c] border border-slate-700 text-slate-100 hover:border-cyan-500/50 hover:bg-[#182236]',
    socialButtonsBlockButtonText: 'text-slate-100 font-medium',
    formFieldLabel: 'text-slate-300 text-xs font-medium',
    formFieldInput:
      'bg-[#080c14] border border-slate-700 text-white focus:border-cyan-400 placeholder:text-slate-500',
    formFieldInputShowPasswordButton: 'text-slate-400 hover:text-white',
    formButtonPrimary:
      'bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 shadow-none',
    footerAction: 'bg-transparent',
    footerActionText: 'text-slate-400',
    footerActionLink: 'text-cyan-400 hover:text-cyan-300 font-medium',
    footer: 'bg-[#0b111e] border-t border-slate-800/80',
    dividerLine: 'bg-slate-800',
    dividerText: 'text-slate-500',
    identityPreview: 'bg-[#131b2c] border border-slate-700',
    identityPreviewText: 'text-slate-200',
    identityPreviewEditButton: 'text-cyan-400 hover:text-cyan-300',
    formResendCodeLink: 'text-cyan-400 hover:text-cyan-300',
    otpCodeFieldInput: 'bg-[#080c14] border border-slate-700 text-white',
    alertText: 'text-rose-300 text-xs',
    formFieldErrorText: 'text-rose-400 text-xs',
  },
};

export const AuthScreen: React.FC<AuthScreenProps> = ({
  clerkEnabled,
  initialMode = 'login',
  hasActiveGuest = false,
  onContinueGuest,
  onBack,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [guestCallsign, setGuestCallsign] = useState('');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <button
        onClick={() => {
          audioEngine.playClick();
          onBack();
        }}
        className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-6 min-h-[40px]"
      >
        <ArrowLeft className="w-4 h-4" />
        {hasActiveGuest ? 'Return to Command Menu' : 'Facility Overview'}
      </button>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Clerk Sign-In / Registration Column (First on mobile so login is immediate) */}
        <div className="order-1 lg:order-2 lg:col-span-7 bg-[#0e1422] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-white font-display flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0" />
              Operative Sign In
            </h1>
            <p className="text-sm text-slate-400">
              Authenticate with Clerk to sync campaign stars, achievements, friends, and online lobbies.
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
                    className={`py-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === tab
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab === 'login' ? 'Sign In' : 'Create Account'}
                  </button>
                ))}
              </div>

              <div className="flex justify-center w-full">
                <Show
                  when="signed-out"
                  fallback={
                    <div className="w-full p-5 rounded-xl bg-[#0b111e] border border-slate-800 text-center text-xs text-slate-300">
                      Session verified. Loading your operative profile...
                    </div>
                  }
                >
                  {mode === 'login' ? (
                    <SignIn
                      routing="hash"
                      fallbackRedirectUrl="/"
                      signUpFallbackRedirectUrl="/"
                      appearance={clerkAppearance}
                    />
                  ) : (
                    <SignUp
                      routing="hash"
                      fallbackRedirectUrl="/"
                      signInFallbackRedirectUrl="/"
                      appearance={clerkAppearance}
                    />
                  )}
                </Show>
              </div>
            </>
          ) : (
            <div className="p-4 sm:p-5 rounded-xl bg-[#080c14] border border-amber-500/30 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                <KeyRound className="w-4 h-4 shrink-0" />
                Clerk Publishable Key Needed
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Ensure <span className="font-mono-tabular text-cyan-300">VITE_CLERK_PUBLISHABLE_KEY</span>{' '}
                or <span className="font-mono-tabular text-cyan-300">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</span>{' '}
                (starting with <span className="font-mono-tabular text-cyan-300">pk_</span>) and{' '}
                <span className="font-mono-tabular text-cyan-300">CLERK_SECRET_KEY</span> are exposed in
                your Vercel Environment Variables and redeploy.
              </p>
              <p className="text-xs text-slate-400">
                In the meantime, you can play all 10 campaign missions offline using Guest Mode below.
              </p>
            </div>
          )}
        </div>

        {/* Left Tactical Context & Guest Bypass */}
        <div className="order-2 lg:order-1 lg:col-span-5 space-y-5">
          <div className="bg-[#0e1422] border border-slate-800 rounded-2xl overflow-hidden">
            <div className="relative h-44 bg-[#080c14]">
              <img
                src="/src/assets/images/shadow_facility_hero_1797291566785.jpg"
                alt="Meridian Research Complex infiltration sector"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0e1422] via-[#0e1422]/30 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4">
                <p className="text-xs font-medium text-cyan-300">Shadow Protocol · Operative Portal</p>
                <p className="text-sm font-semibold text-white">Trust No Signal. Question Every Move.</p>
              </div>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <Cloud className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>Cross-device cloud saves backed by Neon PostgreSQL</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Users className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>4–8 player Operative vs. Decoy rooms & friend invitations</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Trophy className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                <span>Verified match history and global leaderboard rankings</span>
              </div>
            </div>
          </div>

          <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-5 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Offline Guest Mode</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Launch the full 10-mission single-player campaign immediately without signing in.
              </p>
            </div>
            <input
              type="text"
              value={guestCallsign}
              onChange={(e) => setGuestCallsign(e.target.value)}
              maxLength={24}
              placeholder="Optional guest callsign (e.g. Cipher-01)"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
            />
            <button
              type="button"
              onClick={() => {
                audioEngine.playClick();
                onContinueGuest(guestCallsign);
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-lg border border-slate-700 bg-[#131b2c] hover:border-cyan-500/50 text-sm font-medium text-slate-100 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <UserCheck className="w-4 h-4 text-cyan-400" />
              {hasActiveGuest ? 'Resume Guest Campaign' : 'Continue as Guest (Offline)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
