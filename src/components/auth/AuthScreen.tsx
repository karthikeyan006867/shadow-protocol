import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Mail, UserCheck } from 'lucide-react';
import {
  loginWithEmail,
  mapAuthError,
  registerWithEmail,
  requestPasswordReset,
  signInWithGoogle,
} from '../../services/authentication/authService';
import { audioEngine } from '../../utils/audio';

interface AuthScreenProps {
  onAuthenticated: (preferredUsername?: string) => Promise<void>;
  onContinueGuest: (callsign?: string) => void;
  onBack: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  onContinueGuest,
  onBack,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.unlock();
    setError('');
    setNotice('');
    setBusy(true);

    try {
      if (mode === 'reset') {
        if (!email.trim()) throw new Error('Enter your account email address.');
        await requestPasswordReset(email);
        setNotice('Password reset instructions sent if an account exists for that email.');
      } else if (mode === 'register') {
        if (username.trim().length < 2) throw new Error('Callsign must be at least 2 characters.');
        await registerWithEmail(email, password, username);
        await onAuthenticated(username.trim());
      } else {
        await loginWithEmail(email, password);
        await onAuthenticated();
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    audioEngine.unlock();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signInWithGoogle();
      await onAuthenticated();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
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

      <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 sm:p-7 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-white font-display">
            {mode === 'login' ? 'Operative Sign In' : mode === 'register' ? 'Create Account' : 'Reset Password'}
          </h1>
          <p className="text-sm text-slate-400">
            Sync campaign progress, achievements, and multiplayer rankings across devices.
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#080c14] border border-slate-800">
          {(['login', 'register', 'reset'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError('');
                setNotice('');
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === tab ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab === 'login' ? 'Sign In' : tab === 'register' ? 'Register' : 'Reset'}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 leading-relaxed">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 leading-relaxed">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Operative Callsign</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={24}
                placeholder="e.g. Cipher-Zero"
                required
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operative@domain.com"
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Password</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  placeholder="Minimum 6 characters"
                  required
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors"
          >
            {busy
              ? 'Authenticating...'
              : mode === 'login'
              ? 'Sign In'
              : mode === 'register'
              ? 'Create Account'
              : 'Send Reset Email'}
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-800" />
          <span className="px-3 text-xs text-slate-500">or</span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="w-full py-2.5 px-4 rounded-lg bg-[#131b2c] border border-slate-700 hover:border-cyan-500/50 text-sm font-medium text-slate-100 transition-colors"
          >
            Continue with Google
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              audioEngine.playClick();
              onContinueGuest();
            }}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-800 hover:bg-slate-800/50 text-sm font-medium text-slate-300 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <UserCheck className="w-4 h-4 text-cyan-400" />
            Continue as Guest (Offline Campaign)
          </button>
        </div>
      </div>
    </div>
  );
};
