import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { MinimapSnapshot } from '../../game/three/ThreeMissionEngine';
import { Mission } from '../../types/game';

export interface TacticalMinimapHandle {
  drawSnapshot: (snap: MinimapSnapshot) => void;
}

interface TacticalMinimapProps {
  mission: Mission;
  snapshot?: MinimapSnapshot | null;
  compact?: boolean;
}

export const TacticalMinimap = forwardRef<TacticalMinimapHandle, TacticalMinimapProps>(
  ({ mission, snapshot = null, compact = false }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const zoneLabelRef = useRef<HTMLSpanElement>(null);
    const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const lastZoneTextRef = useRef('RADAR');

    const w = compact ? 148 : 204;
    const h = compact ? 92 : 124;

    // Pre-render static zones + walls + glass + lasers once per mission/size
    useEffect(() => {
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (!ctx) return;

      const cols = mission.tileGrid[0]?.length || 46;
      const rows = mission.tileGrid.length || 28;
      const sx = w / cols;
      const sy = h / rows;

      ctx.fillStyle = '#050911';
      ctx.fillRect(0, 0, w, h);

      if (mission.zones) {
        for (const z of mission.zones) {
          ctx.fillStyle =
            z.difficulty === 'HARD'
              ? 'rgba(244, 63, 94, 0.14)'
              : z.difficulty === 'MEDIUM'
              ? 'rgba(245, 158, 11, 0.10)'
              : 'rgba(16, 185, 129, 0.08)';
          ctx.fillRect(z.x1 * sx, z.y1 * sy, (z.x2 - z.x1) * sx, (z.y2 - z.y1) * sy);
        }
      }

      const grid = mission.tileGrid;
      const cw = Math.ceil(sx);
      const chPx = Math.ceil(sy);
      for (let y = 0; y < grid.length; y++) {
        const row = grid[y];
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch === '#') {
            ctx.fillStyle = 'rgba(100, 116, 139, 0.55)';
            ctx.fillRect(x * sx, y * sy, cw, chPx);
          } else if (ch === '=') {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
            ctx.fillRect(x * sx, y * sy, cw, chPx);
          } else if (ch === 'L') {
            ctx.fillStyle = 'rgba(244, 63, 94, 0.65)';
            ctx.fillRect(x * sx, y * sy, cw, chPx);
          }
        }
      }

      baseCanvasRef.current = off;
    }, [mission, w, h]);

    const draw = (snap: MinimapSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cw = canvas.width;
      const ch = canvas.height;
      const cols = snap.cols || mission.tileGrid[0]?.length || 46;
      const rows = snap.rows || mission.tileGrid.length || 28;
      const sx = cw / cols;
      const sy = ch / rows;

      if (baseCanvasRef.current) {
        ctx.drawImage(baseCanvasRef.current, 0, 0, cw, ch);
      } else {
        ctx.fillStyle = '#050911';
        ctx.fillRect(0, 0, cw, ch);
      }

      // Shared tasks (color-coded by difficulty)
      for (const t of snap.tasks) {
        if (t.done) continue;
        ctx.fillStyle =
          t.diff === 'HARD' ? '#fb7185' : t.diff === 'MEDIUM' ? '#fbbf24' : '#34d399';
        ctx.beginPath();
        ctx.arc(t.x * sx, t.z * sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cyber-Bots
      for (const b of snap.bots) {
        ctx.fillStyle = b.stunned ? '#64748b' : b.alert ? '#ef4444' : '#f97316';
        ctx.fillRect(b.x * sx - 1.8, b.z * sy - 1.8, 3.6, 3.6);
      }

      // Shrinking cyber safe zone circle
      ctx.strokeStyle = snap.zoneRadiusFactor < 0.7 ? '#f43f5e' : '#22d3ee';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(
        snap.zoneCenterX * sx,
        snap.zoneCenterZ * sy,
        snap.zoneMaxRadius * snap.zoneRadiusFactor * sx,
        snap.zoneMaxRadius * snap.zoneRadiusFactor * sy,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();

      // Real remote players
      for (const rp of snap.remotePlayers) {
        if (rp.eliminated) continue;
        ctx.fillStyle = rp.suitColor || '#38bdf8';
        ctx.beginPath();
        ctx.arc(rp.x * sx, rp.z * sy, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#050911';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Local player directional chevron
      const px = snap.localX * sx;
      const pz = snap.localZ * sy;
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(snap.localYaw);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(5.2, 0);
      ctx.lineTo(-3.2, -3.2);
      ctx.lineTo(-1.8, 0);
      ctx.lineTo(-3.2, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const nextZoneText = `${Math.round(snap.zoneRadiusFactor * 100)}% ZONE`;
      if (zoneLabelRef.current && lastZoneTextRef.current !== nextZoneText) {
        zoneLabelRef.current.textContent = nextZoneText;
        lastZoneTextRef.current = nextZoneText;
      }
    };

    useImperativeHandle(ref, () => ({
      drawSnapshot: draw,
    }));

    useEffect(() => {
      if (snapshot) draw(snapshot);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [snapshot, mission, w, h]);

    return (
      <div className="cyber-hud-chip rounded-xl p-1.5 select-none">
        <canvas
          ref={canvasRef}
          width={w}
          height={h}
          className="block rounded-lg border border-cyan-500/20"
        />
        <div className="mt-1 px-1 flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
          <span className="text-emerald-300">E</span>
          <span className="text-amber-300">M</span>
          <span className="text-rose-300">H</span>
          <span ref={zoneLabelRef} className="text-cyan-300">
            RADAR
          </span>
        </div>
      </div>
    );
  }
);

TacticalMinimap.displayName = 'TacticalMinimap';
