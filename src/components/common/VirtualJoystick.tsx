import React, { useRef, useState } from 'react';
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

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  size = 'standard',
  onChange,
}) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const cfg = SIZE_CONFIG[size] ?? SIZE_CONFIG.standard;

  const handlePointer = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > cfg.maxRadius) {
      dx = (dx / dist) * cfg.maxRadius;
      dy = (dy / dist) * cfg.maxRadius;
    }
    setKnob({ x: dx, y: dy });
    onChange(dx / cfg.maxRadius, dy / cfg.maxRadius);
  };

  const reset = (pointerId?: number) => {
    if (pointerId !== undefined && activePointerIdRef.current !== null && activePointerIdRef.current !== pointerId) {
      return;
    }
    activePointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        activePointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        handlePointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerIdRef.current === e.pointerId) {
          e.stopPropagation();
          handlePointer(e.clientX, e.clientY);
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
      className={`${cfg.boxClass} rounded-full bg-[#0a0f1a]/90 border-2 border-cyan-500/45 relative flex items-center justify-center touch-none select-none shadow-xl`}
    >
      <div className="w-1/2 h-1/2 rounded-full border border-slate-700/70" />
      <div
        className={`${cfg.knobClass} rounded-full bg-cyan-500/85 border border-cyan-200 shadow-lg absolute pointer-events-none`}
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
};
