import React from 'react';
import { motion } from 'motion/react';

export const LoadingScreen: React.FC<{ message?: string }> = ({ message = 'Initializing tactical systems' }) => {
  return (
    <div className="min-h-screen bg-[#080c14] text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div className="mx-auto w-14 h-14 rounded-xl border border-cyan-500/40 bg-[#0e1422] flex items-center justify-center relative">
          <motion.div
            className="w-7 h-7 rounded-md border-2 border-cyan-400"
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 2.2, ease: 'linear' }}
          />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-wider font-display text-white">SHADOW PROTOCOL</h1>
          <p className="text-xs text-slate-400">{message}</p>
        </div>
        <div className="h-1 w-full rounded-full bg-slate-800 overflow-hidden">
          <motion.div
            className="h-full bg-gradient-to-r from-blue-600 to-cyan-400"
            initial={{ x: '-100%' }}
            animate={{ x: '100%' }}
            transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
          />
        </div>
      </div>
    </div>
  );
};
