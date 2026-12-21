import { Download, Share, X, Check } from 'lucide-react';
import React, { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'panel' | 'hero';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { hasNativePrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <div className={`inline-flex items-center gap-2 text-xs font-mono-tabular text-emerald-300 ${className}`}>
          <Check className="w-4 h-4" />
          <span>Installed on this device</span>
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (hasNativePrompt) {
      await promptInstall();
      return;
    }
    setShowGuide(true);
  };

  if (variant === 'compact' && !hasNativePrompt && !isIOS) {
    return null;
  }

  const btnClasses =
    variant === 'hero'
      ? 'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-sm font-semibold transition-colors cursor-pointer'
      : variant === 'panel'
      ? 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-cyan-500/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-semibold transition-colors cursor-pointer'
      : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={`${btnClasses} ${className}`}>
        <Download className={variant === 'compact' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        <span>{variant === 'compact' ? 'Install' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="cyber-panel w-full max-w-sm rounded-2xl p-5 border border-cyan-500/35"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-cyan-300">
                  Web App Install
                </div>
                <h3 className="text-lg font-bold text-white mt-0.5">Install Shadow Protocol</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <div className="mt-4 space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  Tap the <Share className="inline w-4 h-4 text-cyan-300 mx-0.5" /> Share button in
                  Safari&apos;s toolbar.
                </p>
                <p>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>, then
                  confirm <strong className="text-white">Add</strong>.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  Open your browser menu or click the install icon in the address bar and choose{' '}
                  <strong className="text-white">Install Shadow Protocol</strong>.
                </p>
                <p className="text-xs text-slate-400">
                  Launches full-screen with cached assets for fast, responsive offline play.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#080c14] font-semibold text-sm transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
