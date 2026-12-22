import React, { useRef } from 'react';
import { TouchJoystickSize } from '../../types/game';

interface VirtualJoystickProps {
  size?: TouchJoystickSize;
  onChange: (vx: number, vy: number) => void;
}

const SIZE_CONFIG: Record<TouchJoystickSize, { boxClass: string; maxRadius: number; knobClass: string }> = {
  compact: { boxClass: 'w-24 h-24', maxRadius: 32, knobClass: 'w-9 h-9' },
  standard: { boxClass: 'w-28 h-28', maxRadius: 38, knobClass: 'w-11 h-11' },
  large: { boxClass: 'w-34 h-34', maxRadius: 48, knobClass: 'w-13 h-13' },
};

/**
 * Zero-lag VirtualJoystick that updates the knob DOM transform directly via ref
 * so continuous thumb dragging triggers zero React re-renders.
 */
export const VirtualJoystick: React.FC<VirtualJoystickProps> = React.memo(({
  size = 'standard',
  onChange,
}) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const cfg = SIZE_CONFIG[size] ?? SIZE_CONFIG.standard;

  const applyVector = (clientX: number, clientY: number) => {
    const rect = rectRef.current ?? baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > cfg.maxRadius) {
      const inv = cfg.maxRadius / dist;
      dx *= inv;
      dy *= inv;
    }
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
    onChange(dx / cfg.maxRadius, dy / cfg.maxRadius);
  };

  const reset = (pointerId?: number) => {
    if (
      pointerId !== undefined &&
      activePointerIdRef.current !== null &&
      activePointerIdRef.current !== pointerId
    ) {
      return;
    }
    activePointerIdRef.current = null;
    rectRef.current = null;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        activePointerIdRef.current = e.pointerId;
        rectRef.current = e.currentTarget.getBoundingClientRect();
        e.currentTarget.setPointerCapture(e.pointerId);
        applyVector(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerIdRef.current === e.pointerId) {
          e.preventDefault();
          e.stopPropagation();
          applyVector(e.clientX, e.clientY);
        }
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        reset(e.pointerId);
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        reset(e.pointerId);
      }}
      className={`${cfg.boxClass} rounded-full bg-[#0a0f1a]/92 border-2 border-cyan-500/45 relative flex items-center justify-center touch-none select-none shadow-xl`}
    >
      <div className="w-1/2 h-1/2 rounded-full border border-slate-700/70 pointer-events-none" />
      <div
        ref={knobRef}
        className={`${cfg.knobClass} rounded-full bg-cyan-400/90 border border-cyan-100 shadow-lg absolute pointer-events-none will-change-transform`}
        style={{ transform: 'translate3d(0px, 0px, 0)' }}
      />
    </div>
  );
});
