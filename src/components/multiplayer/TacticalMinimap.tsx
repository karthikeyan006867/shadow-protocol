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
  showZone?: boolean;
}

export const TacticalMinimap = React.memo(
  forwardRef<TacticalMinimapHandle, TacticalMinimapProps>(
    ({ mission, snapshot = null, compact = false, showZone = true }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const zoneLabelRef = useRef<HTMLSpanElement>(null);
    const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const lastZoneTextRef = useRef(showZone ? 'RADAR' : 'SECTORS');

    const w = compact ? 148 : 204;
    const h = compact ? 92 : 124;

    // Pre-render static zones + walls + glass + lasers once per mission/size
    useEffect(() => {
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (!ctx) return;

      const cols = mission.tileGrid[0]?.length || 24;
      const rows = mission.tileGrid.length || 14;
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
            ctx.fillStyle = 'rgba(100, 116, 139, 0.62)';
            ctx.fillRect(x * sx, y * sy, cw, chPx);
          } else if (ch === '=') {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
            ctx.fillRect(x * sx, y * sy, cw, chPx);
          } else if (ch === 'L') {
            ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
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
      const cols = snap.cols || mission.tileGrid[0]?.length || 24;
      const rows = snap.rows || mission.tileGrid.length || 14;
      const sx = cw / cols;
      const sy = ch / rows;

      if (baseCanvasRef.current) {
        ctx.drawImage(baseCanvasRef.current, 0, 0, cw, ch);
      } else {
        ctx.fillStyle = '#050911';
        ctx.fillRect(0, 0, cw, ch);
      }

      // Extraction pad marker
      if (snap.extract) {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(snap.extract.x * sx, snap.extract.z * sy, 4.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Tasks / Objectives
      for (const t of snap.tasks) {
        if (t.done) continue;
        ctx.fillStyle =
          t.diff === 'HARD' ? '#fb7185' : t.diff === 'MEDIUM' ? '#fbbf24' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(t.x * sx, t.z * sy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bot archetypes color-coded
      let activeBots = 0;
      for (const b of snap.bots) {
        if (!b.stunned) activeBots++;
        const bx = b.x * sx;
        const bz = b.z * sy;
        if (b.stunned) {
          ctx.fillStyle = '#64748b';
          ctx.fillRect(bx - 1.6, bz - 1.6, 3.2, 3.2);
          continue;
        }
        const bt = b.botType ?? 'PATROL';
        if (bt === 'HUNTER') {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.moveTo(bx, bz - 3.2);
          ctx.lineTo(bx + 3.0, bz);
          ctx.lineTo(bx, bz + 3.2);
          ctx.lineTo(bx - 3.0, bz);
          ctx.closePath();
          ctx.fill();
        } else if (bt === 'SWEEPER') {
          ctx.fillStyle = '#a855f7';
          ctx.fillRect(bx - 2.6, bz - 2.6, 5.2, 5.2);
        } else if (bt === 'SCOUT') {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(bx, bz, 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = b.alert ? '#ef4444' : '#f97316';
          ctx.fillRect(bx - 1.9, bz - 1.9, 3.8, 3.8);
        }
      }

      if (showZone) {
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
      }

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

      const nextLabel = showZone
        ? `${Math.round(snap.zoneRadiusFactor * 100)}% ZONE`
        : `${activeBots} ACTIVE`;
      if (zoneLabelRef.current && lastZoneTextRef.current !== nextLabel) {
        zoneLabelRef.current.textContent = nextLabel;
        lastZoneTextRef.current = nextLabel;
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
        <div className="mt-1 px-1 flex items-center justify-between text-[10px] font-mono-tabular text-slate-300 gap-1.5">
          {showZone ? (
            <>
              <span className="text-emerald-300">E</span>
              <span className="text-amber-300">M</span>
              <span className="text-rose-300">H</span>
            </>
          ) : (
            <>
              <span className="text-red-400">H</span>
              <span className="text-purple-400">S</span>
              <span className="text-emerald-400">R</span>
              <span className="text-amber-400">P</span>
            </>
          )}
          <span ref={zoneLabelRef} className="text-cyan-300 ml-auto">
            {showZone ? 'RADAR' : 'RADAR'}
          </span>
        </div>
      </div>
    );
  }
  )
);

TacticalMinimap.displayName = 'TacticalMinimap';
