import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, X } from 'lucide-react';
import { PuzzleData } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface PuzzleModalProps {
  puzzle: PuzzleData | null;
  onSolve: (interactableId: string) => void;
  onClose: () => void;
}

const DEFAULT_ROTATIONS = [90, 180, 270, 90];

function getInitialRotations(interactableId?: string): number[] {
  if (!interactableId) return [...DEFAULT_ROTATIONS];
  let hash = 0;
  for (let i = 0; i < interactableId.length; i++) {
    hash = (hash * 31 + interactableId.charCodeAt(i)) >>> 0;
  }
  const angles = [0, 90, 180, 270];
  const next = [0, 1, 2, 3].map((idx) => angles[(hash + idx * 3 + 1) % 4]);
  if (next.every((deg) => deg % 360 === 0)) {
    next[0] = 90;
    next[2] = 180;
  }
  return next;
}

export const PuzzleModal: React.FC<PuzzleModalProps> = ({ puzzle, onSolve, onClose }) => {
  const [rotations, setRotations] = useState<number[]>(() =>
    getInitialRotations(puzzle?.interactableId)
  );
  const [cipherSeq, setCipherSeq] = useState<number[]>([]);
  const solvingRef = useRef(false);
  const solveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (solveTimerRef.current !== null) {
      window.clearTimeout(solveTimerRef.current);
      solveTimerRef.current = null;
    }
    solvingRef.current = false;
    setRotations(getInitialRotations(puzzle?.interactableId));
    setCipherSeq([]);
    return () => {
      if (solveTimerRef.current !== null) {
        window.clearTimeout(solveTimerRef.current);
        solveTimerRef.current = null;
      }
    };
  }, [puzzle?.interactableId]);

  const targetCipher = useMemo(() => {
    if (!puzzle) return [2, 0, 3, 1];
    let hash = 0;
    for (let i = 0; i < puzzle.interactableId.length; i++) {
      hash += puzzle.interactableId.charCodeAt(i);
    }
    const base = [0, 1, 2, 3];
    return base.map((_, idx) => (hash + idx * 3) % 4);
  }, [puzzle]);

  if (!puzzle) return null;

  const isCircuitSolved = rotations.every((r) => r % 360 === 0);

  const handleRotateNode = (idx: number) => {
    if (solvingRef.current) return;
    audioEngine.playClick();
    const next = rotations.map((r, i) => (i === idx ? (r + 90) % 360 : r));
    setRotations(next);
    if (next.every((r) => r % 360 === 0)) {
      solvingRef.current = true;
      const targetId = puzzle.interactableId;
      solveTimerRef.current = window.setTimeout(() => {
        solveTimerRef.current = null;
        onSolve(targetId);
      }, 220);
    }
  };

  const handleCipherTap = (val: number) => {
    if (solvingRef.current) return;
    audioEngine.playClick();
    const next = [...cipherSeq, val];
    const step = next.length - 1;
    if (targetCipher[step] !== val) {
      audioEngine.playAlert();
      setCipherSeq([]);
      return;
    }
    setCipherSeq(next);
    if (next.length === targetCipher.length) {
      solvingRef.current = true;
      const targetId = puzzle.interactableId;
      solveTimerRef.current = window.setTimeout(() => {
        solveTimerRef.current = null;
        setCipherSeq([]);
        onSolve(targetId);
      }, 220);
    }
  };

  const CIPHER_LABELS = ['ALPHA-1', 'BETA-4', 'GAMMA-7', 'OMEGA-9'];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-[#0e1422] border border-cyan-500/40 rounded-xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">{puzzle.title}</h3>
              <p className="text-xs text-slate-400">
                {puzzle.puzzleType === 'circuit'
                  ? 'Rotate all 4 signal relays until horizontal alignment turns green.'
                  : 'Enter the 4-node decryption sequence shown in the telemetry reference.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Puzzle"
            className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {puzzle.puzzleType === 'circuit' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {rotations.map((deg, idx) => {
                const aligned = deg % 360 === 0;
                return (
                  <button
                    key={idx}
                    onClick={() => handleRotateNode(idx)}
                    className={`h-20 sm:h-24 rounded-xl border flex flex-col items-center justify-center gap-2 transition-colors ${
                      aligned
                        ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-300'
                        : 'bg-[#131b2c] border-slate-700 hover:border-cyan-400 text-cyan-300'
                    }`}
                  >
                    <div
                      className="w-10 h-2 rounded-full bg-current transition-transform duration-150"
                      style={{ transform: `rotate(${deg}deg)` }}
                    />
                    <span className="text-xs font-mono-tabular">Node {idx + 1}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Status: {isCircuitSolved ? 'Aligned' : 'Tap nodes to align'}</span>
              <span className="font-mono-tabular">
                {rotations.filter((r) => r % 360 === 0).length} / 4 locked
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-[#080c14] border border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-400">Target Sequence</span>
              <span className="font-mono-tabular text-cyan-300">
                {targetCipher.map((n) => CIPHER_LABELS[n]).join(' → ')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {CIPHER_LABELS.map((label, val) => {
                const matched = cipherSeq.includes(val);
                return (
                  <button
                    key={label}
                    onClick={() => handleCipherTap(val)}
                    className={`py-3.5 px-4 rounded-xl border text-sm font-mono-tabular font-medium transition-colors ${
                      matched
                        ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-300'
                        : 'bg-[#131b2c] border-slate-700 hover:border-cyan-400 text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400 font-mono-tabular">
              Progress: {cipherSeq.length} / {targetCipher.length} keys entered
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
