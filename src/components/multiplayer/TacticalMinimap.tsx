import React, { useEffect, useRef } from 'react';
import { MinimapSnapshot } from '../../game/three/ThreeMissionEngine';
import { Mission } from '../../types/game';

interface TacticalMinimapProps {
  mission: Mission;
  snapshot: MinimapSnapshot | null;
  compact?: boolean;
}

export const TacticalMinimap: React.FC<TacticalMinimapProps> = ({
  mission,
  snapshot,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !snapshot) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cols = snapshot.cols || mission.tileGrid[0]?.length || 46;
    const rows = snapshot.rows || mission.tileGrid.length || 28;
    const sx = w / cols;
    const sy = h / rows;

    // Deep radar base
    ctx.fillStyle = '#050911';
    ctx.fillRect(0, 0, w, h);

    // Zone fills (EASY / MEDIUM / HARD)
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

    // Walls & glass
    const grid = mission.tileGrid;
    for (let y = 0; y < grid.length; y++) {
      const row = grid[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '#') {
          ctx.fillStyle = 'rgba(100, 116, 139, 0.55)';
          ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
        } else if (ch === '=') {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
        } else if (ch === 'L') {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.65)';
          ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
        }
      }
    }

    // Shared tasks (color-coded by difficulty)
    for (const t of snapshot.tasks) {
      if (t.done) continue;
      ctx.fillStyle =
        t.diff === 'HARD' ? '#fb7185' : t.diff === 'MEDIUM' ? '#fbbf24' : '#34d399';
      ctx.beginPath();
      ctx.arc(t.x * sx, t.z * sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cyber-Bots
    for (const b of snapshot.bots) {
      ctx.fillStyle = b.stunned ? '#64748b' : b.alert ? '#ef4444' : '#f97316';
      ctx.fillRect(b.x * sx - 1.8, b.z * sy - 1.8, 3.6, 3.6);
    }

    // Shrinking cyber safe zone circle
    ctx.strokeStyle = snapshot.zoneRadiusFactor < 0.7 ? '#f43f5e' : '#22d3ee';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(
      snapshot.zoneCenterX * sx,
      snapshot.zoneCenterZ * sy,
      snapshot.zoneMaxRadius * snapshot.zoneRadiusFactor * sx,
      snapshot.zoneMaxRadius * snapshot.zoneRadiusFactor * sy,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Real remote players
    for (const rp of snapshot.remotePlayers) {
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
    const px = snapshot.localX * sx;
    const pz = snapshot.localZ * sy;
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(snapshot.localYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(5.2, 0);
    ctx.lineTo(-3.2, -3.2);
    ctx.lineTo(-1.8, 0);
    ctx.lineTo(-3.2, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [mission, snapshot]);

  return (
    <div className="cyber-hud-chip rounded-xl p-1.5 select-none">
      <canvas
        ref={canvasRef}
        width={compact ? 148 : 204}
        height={compact ? 92 : 124}
        className="block rounded-lg border border-cyan-500/20"
      />
      <div className="mt-1 px-1 flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
        <span className="text-emerald-300">E</span>
        <span className="text-amber-300">M</span>
        <span className="text-rose-300">H</span>
        <span className="text-cyan-300">
          {snapshot ? `${Math.round(snapshot.zoneRadiusFactor * 100)}% ZONE` : 'RADAR'}
        </span>
      </div>
    </div>
  );
};
