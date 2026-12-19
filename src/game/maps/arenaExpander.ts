import {
  MapInteractable,
  Mission,
  NPC,
  SecurityCameraDef,
  SecurityTier,
  ZoneDifficulty,
  ZoneRect,
} from '../../types/game';
import { SECURITY_TIER_CONFIGS } from './campaignGenerator';

interface Pt {
  x: number;
  y: number;
}

export interface ExpandArenaOptions {
  mode?: 'campaign' | 'multiplayer';
  tier?: SecurityTier;
  memberCount?: number;
  seed?: string;
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ptKey(x: number, y: number): string {
  return `${x},${y}`;
}

function isOpaqueForLos(ch: string | undefined): boolean {
  return !ch || ch === '#' || ch === 'D';
}

function hasTileLineOfSight(grid: string[][], x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 3;
  if (steps <= 0) return true;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const gx = Math.floor(x0 + 0.5 + dx * t);
    const gy = Math.floor(y0 + 0.5 + dy * t);
    if (gx === x0 && gy === y0) continue;
    if (gx === x1 && gy === y1) return true;
    if (isOpaqueForLos(grid[gy]?.[gx])) return false;
  }
  return true;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function cameraSeesSpawn(grid: string[][], spawn: Pt, cam: SecurityCameraDef): boolean {
  const dx = spawn.x - cam.x;
  const dy = spawn.y - cam.y;
  const dist = Math.hypot(dx, dy);
  if (dist > cam.rangeTiles + 0.85) return false;
  const dirToSpawn = Math.atan2(dy, dx);
  const baseRad = (cam.baseAngleDeg * Math.PI) / 180;
  const halfSweep = ((cam.sweepArcDeg * Math.PI) / 180) * 0.5 + 0.25;
  if (angleDiff(dirToSpawn, baseRad) > halfSweep) return false;
  return hasTileLineOfSight(grid, cam.x, cam.y, spawn.x, spawn.y);
}

function guardSegmentTiles(a: Pt, b: Pt): Pt[] {
  const pts: Pt[] = [];
  if (a.x === b.x) {
    const step = b.y >= a.y ? 1 : -1;
    for (let y = a.y; y !== b.y + step; y += step) pts.push({ x: a.x, y });
  } else if (a.y === b.y) {
    const step = b.x >= a.x ? 1 : -1;
    for (let x = a.x; x !== b.x + step; x += step) pts.push({ x, y: a.y });
  }
  return pts;
}

function isOrthogonalLoopClear(grid: string[][], loop: Pt[]): boolean {
  if (loop.length < 2) return false;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (a.x !== b.x && a.y !== b.y) return false;
    const seg = guardSegmentTiles(a, b);
    if (seg.length === 0) return false;
    for (const p of seg) {
      const ch = grid[p.y]?.[p.x];
      if (ch !== '.') return false;
    }
  }
  return true;
}

function guardPathSeesSpawn(
  grid: string[][],
  spawn: Pt,
  loop: Pt[],
  visionRange: number,
  visionAngleDeg: number
): boolean {
  const halfFovRad = ((visionAngleDeg * Math.PI) / 180) * 0.5 + 0.14;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const facing = Math.atan2(b.y - a.y, b.x - a.x);
    for (const p of guardSegmentTiles(a, b)) {
      const dx = spawn.x - p.x;
      const dy = spawn.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 2.3) return true;
      if (dist > visionRange + 0.75) continue;
      if (angleDiff(Math.atan2(dy, dx), facing) <= halfFovRad) {
        if (hasTileLineOfSight(grid, p.x, p.y, spawn.x, spawn.y)) return true;
      }
    }
  }
  return false;
}

function isWalkableForBfs(ch: string | undefined): boolean {
  return Boolean(ch && ch !== '#' && ch !== '=');
}

function computeReachable(grid: string[][], start: Pt): Set<string> {
  const seen = new Set<string>();
  const q: Pt[] = [start];
  seen.add(ptKey(start.x, start.y));
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (q.length > 0) {
    const cur = q.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const k = ptKey(nx, ny);
      if (seen.has(k)) continue;
      if (!isWalkableForBfs(grid[ny]?.[nx])) continue;
      seen.add(k);
      q.push({ x: nx, y: ny });
    }
  }
  return seen;
}

function buildPatrolRect(
  grid: string[][],
  spawn: Pt,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  visionRange: number,
  visionAngleDeg: number
): Pt[] | null {
  const cx0 = Math.max(1, Math.min(x0, x1));
  const cx1 = Math.min((grid[0]?.length ?? 1) - 2, Math.max(x0, x1));
  const cy0 = Math.max(1, Math.min(y0, y1));
  const cy1 = Math.min(grid.length - 2, Math.max(y0, y1));
  if (cx1 - cx0 < 2 && cy1 - cy0 < 2) return null;

  const candidates: Pt[][] = [
    [
      { x: cx0, y: cy0 },
      { x: cx1, y: cy0 },
      { x: cx1, y: cy1 },
      { x: cx0, y: cy1 },
    ],
    [
      { x: cx0, y: cy0 },
      { x: cx1, y: cy0 },
    ],
    [
      { x: cx0, y: cy1 },
      { x: cx1, y: cy1 },
    ],
    [
      { x: cx0, y: cy0 },
      { x: cx0, y: cy1 },
    ],
    [
      { x: cx1, y: cy0 },
      { x: cx1, y: cy1 },
    ],
  ];

  for (const loop of candidates) {
    if (!isOrthogonalLoopClear(grid, loop)) continue;
    if (guardPathSeesSpawn(grid, spawn, loop, visionRange, visionAngleDeg)) continue;
    return loop;
  }
  return null;
}

/**
 * Expands any campaign or multiplayer mission into a large, interconnected cyber compound
 * with EASY / MEDIUM / HARD security wings, patrolling Cyber-Bots, cameras, cycling lasers,
 * and (in multiplayer mode) exactly `memberCount * 5` shared tasks across all zone tiers.
 */
export function expandMissionForBigArena(
  base: Mission,
  opts: ExpandArenaOptions = {}
): Mission {
  const mode = opts.mode ?? (base.isMultiplayerVariant ? 'multiplayer' : 'campaign');
  const tier: SecurityTier = opts.tier ?? base.securityTier ?? 'BLACK_SITE';
  const tierCfg = SECURITY_TIER_CONFIGS[tier];
  const memberCount = Math.max(1, Math.min(12, Math.floor(opts.memberCount ?? 1)));

  const baseGrid = base.tileGrid;
  const baseRows = baseGrid.length;
  const baseCols = baseGrid[0]?.length ?? 24;

  // Target mega dimensions
  let targetCols: number;
  let targetRows: number;
  if (mode === 'multiplayer') {
    const tierBump = tier === 'APEX' ? 6 : tier === 'LOCKDOWN' ? 4 : tier === 'BLACK_SITE' ? 2 : 0;
    const squadBump = Math.min(4, Math.floor(memberCount / 3) * 2);
    targetCols = Math.max(46, Math.min(54, baseCols + 20 + tierBump + squadBump));
    targetRows = Math.max(28, Math.min(32, baseRows + 13 + Math.floor(tierBump * 0.6)));
  } else {
    targetCols = Math.max(36, baseCols + 10);
    targetRows = Math.max(22, baseRows + 8);
  }

  // Offset the original facility near the bottom-left / lower-center while leaving room for North, East, Far-East, and South wings
  const ox = 2;
  const oy = Math.max(5, targetRows - baseRows - 4);
  const bxEnd = ox + baseCols - 1;
  const byEnd = oy + baseRows - 1;

  const rng = mulberry32(hashSeed(`${base.id}:${mode}:${tier}:${memberCount}:${opts.seed ?? ''}`));

  // Initialize filled deck floor with solid outer cyber perimeter walls
  const grid: string[][] = Array.from({ length: targetRows }, (_, y) =>
    Array.from({ length: targetCols }, (_, x) => {
      if (y === 0 || y === targetRows - 1 || x === 0 || x === targetCols - 1) return '#';
      return '.';
    })
  );

  // Stamp original mission compound verbatim inside (ox, oy)
  for (let y = 0; y < baseRows; y++) {
    const row = baseGrid[y] ?? '';
    for (let x = 0; x < baseCols; x++) {
      const ch = row[x] ?? '.';
      if (grid[oy + y] && ox + x < targetCols - 1) {
        grid[oy + y][ox + x] = ch;
      }
    }
  }

  // Helper to safely carve wide walkable openings only when interior adjacent tiles are open
  const carve = (x: number, y: number) => {
    if (x > 0 && x < targetCols - 1 && y > 0 && y < targetRows - 1) {
      grid[y][x] = '.';
    }
  };

  // Helper to check if a base border cell sits cleanly next to open floor inside the base
  const carveNorthLinks = () => {
    let links = 0;
    const stride = Math.max(5, Math.floor(baseCols / 4));
    for (let lx = 3; lx < baseCols - 3; lx += stride) {
      const gx = ox + lx;
      // Carve only if tile immediately inside base is floor or glass-adjacent
      let opened = false;
      for (let off = 0; off <= 2; off++) {
        const inner = baseGrid[1]?.[lx + off];
        if (inner === '.') {
          carve(gx + off, oy);
          if (baseGrid[1]?.[lx + off + 1] === '.') carve(gx + off + 1, oy);
          opened = true;
          links++;
          break;
        }
      }
      if (!opened && baseGrid[1]?.[lx] === '.') {
        carve(gx, oy);
        links++;
      }
    }
    if (links === 0) {
      carve(ox + Math.floor(baseCols / 2), oy);
      carve(ox + Math.floor(baseCols / 2) + 1, oy);
    }
  };

  const carveSouthLinks = () => {
    // Keep spawn corner baffled (skip leftmost 5 tiles)
    const startLx = Math.min(baseCols - 5, Math.max(6, Math.floor(baseCols * 0.35)));
    for (let lx = startLx; lx < baseCols - 3; lx += Math.max(6, Math.floor(baseCols / 3))) {
      const inner = baseGrid[baseRows - 2]?.[lx];
      if (inner === '.') {
        carve(ox + lx, byEnd);
        if (baseGrid[baseRows - 2]?.[lx + 1] === '.') carve(ox + lx + 1, byEnd);
      }
    }
  };

  const carveEastLinks = () => {
    const candidates = [2, Math.floor(baseRows / 2), baseRows - 3];
    let links = 0;
    for (const ly of candidates) {
      if (ly <= 0 || ly >= baseRows - 1) continue;
      if (baseGrid[ly]?.[baseCols - 2] === '.') {
        carve(bxEnd, oy + ly);
        if (baseGrid[ly + 1]?.[baseCols - 2] === '.') carve(bxEnd, oy + ly + 1);
        links++;
      }
    }
    if (links === 0) {
      const midY = Math.floor(baseRows / 2);
      carve(bxEnd, oy + midY);
      carve(bxEnd - 1, oy + midY);
    }
  };

  const carveWestLink = () => {
    // Connects West outer corridor to middle of base away from spawn
    const safeY = Math.max(2, Math.min(baseRows - 5, Math.floor(baseRows * 0.45)));
    if (baseGrid[safeY]?.[1] === '.') {
      carve(ox, oy + safeY);
      if (baseGrid[safeY + 1]?.[1] === '.') carve(ox, oy + safeY + 1);
    }
  };

  carveNorthLinks();
  carveSouthLinks();
  carveEastLinks();
  carveWestLink();

  // Compute wing boundaries & EASY / MEDIUM / HARD zones
  const eastStart = bxEnd + 1;
  const hardSplitX = Math.min(
    targetCols - 7,
    Math.max(eastStart + 3, eastStart + Math.floor((targetCols - eastStart) * 0.48))
  );
  const northHeight = Math.max(4, oy - 1);

  const zones: ZoneRect[] = [
    {
      label: 'Easy Concourse',
      difficulty: 'EASY',
      x1: 1,
      y1: oy,
      x2: 1 + Math.max(4, ox + Math.floor(baseCols * 0.55)),
      y2: oy + Math.max(5, targetRows - oy - 1),
    },
    {
      label: 'North Relay Wing',
      difficulty: 'MEDIUM',
      x1: 1,
      y1: 1,
      x2: 1 + Math.max(8, hardSplitX - 1),
      y2: 1 + Math.max(3, northHeight),
    },
    {
      label: 'East Tech Atrium',
      difficulty: 'MEDIUM',
      x1: Math.max(1, ox + Math.floor(baseCols * 0.55)),
      y1: oy,
      x2: hardSplitX,
      y2: oy + Math.max(5, targetRows - oy - 1),
    },
    {
      label: 'Cyber Vault Core',
      difficulty: 'HARD',
      x1: hardSplitX,
      y1: 1,
      x2: targetCols - 1,
      y2: targetRows - 1,
    },
  ];

  // Build architectural cyber cover & sightline breaks inside the NEW wings (strictly outside base rect)
  const setWall = (x: number, y: number, ch: '#' | '=' | 'L') => {
    if (x <= 1 || x >= targetCols - 2 || y <= 1 || y >= targetRows - 2) return;
    // Never overwrite original compound
    if (x >= ox && x <= bxEnd && y >= oy && y <= byEnd) return;
    grid[y][x] = ch;
  };

  // North wing dividers with wide 3-tile doorways
  if (northHeight >= 4) {
    const midNy = Math.max(2, Math.floor(oy / 2));
    for (let x = 4; x < hardSplitX - 2; x += 6) {
      setWall(x, midNy, '=');
      setWall(x + 1, midNy, '#');
      setWall(x + 2, midNy, '=');
    }
    // Partial security bulkhead between North-West (EASY/MED) and North-East (HARD)
    for (let y = 1; y < oy; y++) {
      if (y === Math.floor(oy / 2) || y === Math.floor(oy / 2) + 1) continue;
      if (y !== 1 && y !== oy - 1) setWall(hardSplitX, y, '#');
    }
  }

  // East & Far-East Vault bulkheads with 2-3 tile cyber arches and cycling laser gates
  const hasEastWing = targetCols - 2 - eastStart >= 6;
  let placedLasers = 0;
  if (hasEastWing) {
    const lane1Y = Math.max(3, Math.floor(targetRows * 0.28));
    const lane2Y = Math.max(lane1Y + 4, Math.floor(targetRows * 0.56));
    const lane3Y = Math.min(targetRows - 4, Math.max(lane2Y + 4, Math.floor(targetRows * 0.8)));

    // Bulkhead separating Medium East Atrium from Hard Cyber Vault Core
    for (let y = 2; y < targetRows - 2; y++) {
      const isArch =
        Math.abs(y - lane1Y) <= 1 ||
        Math.abs(y - lane2Y) <= 1 ||
        Math.abs(y - lane3Y) <= 1;
      if (!isArch) {
        setWall(hardSplitX, y, y % 2 === 0 ? '#' : '=');
      } else if (y === lane2Y && placedLasers < 2) {
        setWall(hardSplitX, y, 'L');
        placedLasers++;
      }
    }

    // Cover islands inside Hard Vault Core
    const vaultCenterX = Math.floor((hardSplitX + targetCols - 2) / 2);
    for (let y = 4; y < targetRows - 4; y += 5) {
      if (vaultCenterX > hardSplitX + 2 && vaultCenterX < targetCols - 3) {
        setWall(vaultCenterX - 1, y, '#');
        setWall(vaultCenterX, y, '=');
        setWall(vaultCenterX + 1, y, '#');
      }
    }

    // Cover islands inside Medium East Atrium if wide enough
    if (hardSplitX - eastStart >= 5) {
      const medCx = Math.floor((eastStart + hardSplitX) / 2);
      for (let y = oy + 2; y < byEnd - 1; y += 5) {
        setWall(medCx, y, '=');
        if (y + 1 < targetRows - 2) setWall(medCx, y + 1, '#');
      }
    }
  }

  // South outer ring cover pillars
  const southY = byEnd + 2;
  if (southY < targetRows - 2) {
    for (let x = ox + 5; x < hardSplitX - 2; x += 6) {
      setWall(x, southY, '#');
      setWall(x + 1, southY, '=');
    }
  }

  // Shift spawn, interactables, cameras, NPCs into the expanded compound
  const spawn: Pt = { x: base.spawn.x + ox, y: base.spawn.y + oy };
  const interactables: MapInteractable[] = base.interactables.map((item) => ({
    ...item,
    x: item.x + ox,
    y: item.y + oy,
  }));

  // Ensure every base interactable tile stayed unblocked
  const occupied = new Set<string>([ptKey(spawn.x, spawn.y)]);
  for (const item of interactables) occupied.add(ptKey(item.x, item.y));

  // Shift original cameras & boost slightly in multiplayer
  const cameras: SecurityCameraDef[] = base.cameras.map((cam) => {
    const shifted: SecurityCameraDef = {
      ...cam,
      x: cam.x + ox,
      y: cam.y + oy,
      sweepSpeed:
        mode === 'multiplayer'
          ? Number(Math.min(2.5, cam.sweepSpeed * tierCfg.camSpeedMult).toFixed(2))
          : cam.sweepSpeed,
      rangeTiles:
        mode === 'multiplayer'
          ? Number(Math.min(7.0, cam.rangeTiles + tierCfg.camRangeBonus * 0.7).toFixed(2))
          : cam.rangeTiles,
    };
    if (cameraSeesSpawn(grid, spawn, shifted)) {
      return { ...cam, x: cam.x + ox, y: cam.y + oy };
    }
    return shifted;
  });
  cameras.forEach((c) => occupied.add(ptKey(c.x, c.y)));

  // Shift original NPCs
  const npcs: NPC[] = base.npcs.map((n) => ({
    ...n,
    x: n.x + ox,
    y: n.y + oy,
    speed:
      mode === 'multiplayer' && n.kind === 'GUARD'
        ? Number(Math.min(4.8, n.speed * tierCfg.guardSpeedMult).toFixed(2))
        : n.speed,
    patrolPath: n.patrolPath.map((p) => ({ x: p.x + ox, y: p.y + oy })),
  }));

  // Compute BFS reachability from spawn across the entire mega arena
  const reachable = computeReachable(grid, spawn);

  // Add Cyber-Bots patrolling the NEW wings (EASY / MEDIUM / HARD)
  const targetExtraBots =
    mode === 'multiplayer'
      ? Math.min(14, Math.max(6, 5 + tierCfg.extraGuards + Math.floor(memberCount * 0.7)))
      : Math.min(6, Math.max(3, 3 + Math.floor(base.index / 30)));

  let extraBotsCount = 0;
  const botCandidates: Array<{ x0: number; y0: number; x1: number; y1: number; zone: ZoneDifficulty; label: string }> = [
    // North Concourse
    { x0: 2, y0: 2, x1: Math.min(hardSplitX - 3, 18), y1: Math.max(2, oy - 2), zone: 'MEDIUM', label: 'North Patrol Bot' },
    { x0: Math.max(4, Math.floor(hardSplitX * 0.45)), y0: 2, x1: Math.max(10, hardSplitX - 3), y1: Math.max(2, oy - 2), zone: 'MEDIUM', label: 'Relay Interceptor' },
    { x0: 2, y0: 3, x1: Math.max(8, hardSplitX - 3), y1: 3, zone: 'MEDIUM', label: 'Concourse Sweeper' },
    // South Perimeter Ring
    { x0: Math.min(targetCols - 6, ox + 10), y0: Math.min(targetRows - 3, byEnd + 1), x1: Math.max(ox + 16, hardSplitX - 2), y1: Math.min(targetRows - 2, byEnd + 3), zone: 'EASY', label: 'Perimeter Bot' },
    { x0: Math.min(targetCols - 6, ox + 6), y0: Math.min(targetRows - 2, byEnd + 2), x1: Math.max(ox + 14, hardSplitX - 2), y1: Math.min(targetRows - 2, byEnd + 2), zone: 'EASY', label: 'South Sentry' },
    // East Medium Atrium
    { x0: Math.min(targetCols - 4, eastStart + 1), y0: Math.max(2, oy + 1), x1: Math.max(eastStart + 1, hardSplitX - 2), y1: Math.min(targetRows - 3, byEnd), zone: 'MEDIUM', label: 'Atrium Cyber-Bot' },
    { x0: Math.min(targetCols - 4, eastStart + 1), y0: 2, x1: Math.max(eastStart + 1, hardSplitX - 2), y1: Math.min(targetRows - 3, oy + 4), zone: 'MEDIUM', label: 'East Vector Bot' },
    // Hard Cyber Vault Core
    { x0: Math.min(targetCols - 3, hardSplitX + 2), y0: 2, x1: targetCols - 3, y1: Math.max(6, Math.floor(targetRows * 0.4)), zone: 'HARD', label: 'Vault Enforcer' },
    { x0: Math.min(targetCols - 3, hardSplitX + 2), y0: Math.max(3, Math.floor(targetRows * 0.35)), x1: targetCols - 3, y1: Math.max(8, Math.floor(targetRows * 0.68)), zone: 'HARD', label: 'APEX Stalker' },
    { x0: Math.min(targetCols - 3, hardSplitX + 2), y0: Math.max(4, Math.floor(targetRows * 0.6)), x1: targetCols - 3, y1: targetRows - 3, zone: 'HARD', label: 'Core Hunter' },
    { x0: Math.min(targetCols - 3, hardSplitX + 2), y0: 2, x1: Math.min(targetCols - 3, hardSplitX + 2), y1: targetRows - 3, zone: 'HARD', label: 'Firewall Drone' },
    { x0: targetCols - 2, y0: 2, x1: targetCols - 2, y1: targetRows - 3, zone: 'HARD', label: 'Outer Wall Unit' },
    { x0: Math.min(targetCols - 3, hardSplitX + 3), y0: 2, x1: targetCols - 2, y1: 2, zone: 'HARD', label: 'North Vault Unit' },
    { x0: Math.min(targetCols - 3, hardSplitX + 3), y0: targetRows - 2, x1: targetCols - 2, y1: targetRows - 2, zone: 'HARD', label: 'South Vault Unit' },
    { x0: 1, y0: 2, x1: 1, y1: Math.max(4, oy - 1), zone: 'EASY', label: 'West Scout Bot' },
  ];

  for (const spec of botCandidates) {
    if (extraBotsCount >= targetExtraBots) break;
    const visionRange =
      spec.zone === 'HARD'
        ? mode === 'multiplayer'
          ? 6.4
          : 5.8
        : spec.zone === 'MEDIUM'
        ? 5.2
        : 4.5;
    const visionAngleDeg = spec.zone === 'HARD' ? 80 : spec.zone === 'MEDIUM' ? 72 : 64;
    const loop = buildPatrolRect(grid, spawn, spec.x0, spec.y0, spec.x1, spec.y1, visionRange, visionAngleDeg);
    if (!loop) continue;
    if (!reachable.has(ptKey(loop[0].x, loop[0].y))) continue;
    extraBotsCount++;
    npcs.push({
      id: `${base.id}-bot-${extraBotsCount}`,
      name: spec.label,
      kind: 'GUARD',
      isDecoy: false,
      x: loop[0].x,
      y: loop[0].y,
      speed:
        spec.zone === 'HARD'
          ? mode === 'multiplayer'
            ? 3.85
            : 3.35
          : spec.zone === 'MEDIUM'
          ? 3.1
          : 2.55,
      visionRange,
      visionAngleDeg,
      patrolPath: loop,
      clueStatement: 'Automated cyber-security patrol unit.',
      state: 'PATROL',
    });
  }

  // Fallback scanner for extra bots inside open '.' tiles if tight wing layout skipped any candidate
  if (extraBotsCount < targetExtraBots) {
    for (let y = 2; y < targetRows - 2 && extraBotsCount < targetExtraBots; y += 3) {
      for (let x = hardSplitX + 1; x < targetCols - 4 && extraBotsCount < targetExtraBots; x += 4) {
        if (Math.hypot(x - spawn.x, y - spawn.y) < 10) continue;
        const loop = buildPatrolRect(grid, spawn, x, y, x + 3, y, 5.2, 72);
        if (!loop || !reachable.has(ptKey(loop[0].x, loop[0].y))) continue;
        extraBotsCount++;
        npcs.push({
          id: `${base.id}-bot-scan-${extraBotsCount}`,
          name: `Cyber-Bot ${extraBotsCount}`,
          kind: 'GUARD',
          isDecoy: false,
          x: loop[0].x,
          y: loop[0].y,
          speed: mode === 'multiplayer' ? 3.4 : 2.95,
          visionRange: 5.2,
          visionAngleDeg: 72,
          patrolPath: loop,
          clueStatement: 'Automated cyber-security patrol unit.',
          state: 'PATROL',
        });
      }
    }
  }

  // Add surveillance cameras across the expanded wings
  const targetExtraCams =
    mode === 'multiplayer'
      ? Math.min(10, Math.max(4, tierCfg.camerasBonus + 2))
      : Math.min(3, Math.max(1, 1 + Math.floor(base.index / 40)));
  let addedCams = 0;
  for (let y = 2; y < targetRows - 2 && addedCams < targetExtraCams; y += 4) {
    for (let x = 3; x < targetCols - 2 && addedCams < targetExtraCams; x += 6) {
      // Prioritize NEW outer wings
      if (x >= ox && x <= bxEnd && y >= oy && y <= byEnd) continue;
      if (grid[y]?.[x] !== '.') continue;
      if (!reachable.has(ptKey(x, y))) continue;
      if (occupied.has(ptKey(x, y))) continue;
      if (Math.hypot(x - spawn.x, y - spawn.y) < 8.5) continue;
      const cam: SecurityCameraDef = {
        id: `${base.id}-wing-cam-${addedCams + 1}`,
        x,
        y,
        baseAngleDeg: (addedCams * 90 + 45) % 360,
        sweepArcDeg: mode === 'multiplayer' ? 115 : 95,
        sweepSpeed: mode === 'multiplayer' ? Number((1.35 * tierCfg.camSpeedMult).toFixed(2)) : 1.05,
        rangeTiles: mode === 'multiplayer' ? Number(Math.min(6.4, 4.9 + tierCfg.camRangeBonus * 0.6).toFixed(2)) : 4.8,
      };
      if (cameraSeesSpawn(grid, spawn, cam)) continue;
      occupied.add(ptKey(x, y));
      cameras.push(cam);
      addedCams++;
    }
  }

  // Collect walkable reachable tiles bucketed by zone difficulty
  const tileBuckets: Record<ZoneDifficulty, Pt[]> = { EASY: [], MEDIUM: [], HARD: [] };
  const zoneForTile = (x: number, y: number): ZoneDifficulty => {
    if (x >= hardSplitX) return 'HARD';
    if (y < oy || x >= ox + Math.floor(baseCols * 0.55)) return 'MEDIUM';
    return 'EASY';
  };

  for (let y = 1; y < targetRows - 1; y++) {
    for (let x = 1; x < targetCols - 1; x++) {
      if (grid[y]?.[x] !== '.') continue;
      if (!reachable.has(ptKey(x, y))) continue;
      if (occupied.has(ptKey(x, y))) continue;
      if (Math.hypot(x - spawn.x, y - spawn.y) < 3.0) continue;
      const nearDoor = interactables.some((i) => i.type === 'door' && Math.hypot(i.x - x, i.y - y) < 1.5);
      if (nearDoor) continue;
      tileBuckets[zoneForTile(x, y)].push({ x, y });
    }
  }

  const pickTiles = (bucket: Pt[], count: number): Pt[] => {
    const out: Pt[] = [];
    const pool = [...bucket];
    // Deterministic Fisher-Yates shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    for (const p of pool) {
      if (out.length >= count) break;
      if (occupied.has(ptKey(p.x, p.y))) continue;
      if (out.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 2.2)) continue;
      occupied.add(ptKey(p.x, p.y));
      out.push(p);
    }
    // Relax spacing if very tight (e.g., 12 players = 60 tasks)
    if (out.length < count) {
      for (const p of pool) {
        if (out.length >= count) break;
        if (occupied.has(ptKey(p.x, p.y))) continue;
        occupied.add(ptKey(p.x, p.y));
        out.push(p);
      }
    }
    return out;
  };

  let sharedTasksCount = 0;

  if (mode === 'multiplayer') {
    // EXACTLY memberCount * 5 shared tasks distributed across EASY / MEDIUM / HARD zones!
    const totalShared = memberCount * 5;
    let easyQuota = Math.round(totalShared * 0.4);
    let hardQuota = Math.round(totalShared * 0.25);
    let medQuota = totalShared - easyQuota - hardQuota;

    const chosen: Array<{ pt: Pt; diff: ZoneDifficulty }> = [];
    const pushFrom = (diff: ZoneDifficulty, want: number) => {
      const picked = pickTiles(tileBuckets[diff], want);
      for (const pt of picked) chosen.push({ pt, diff });
    };

    pushFrom('EASY', easyQuota);
    pushFrom('MEDIUM', medQuota);
    pushFrom('HARD', hardQuota);

    // Top up from any remaining walkable zone if one zone ran slightly low
    if (chosen.length < totalShared) {
      const remain = totalShared - chosen.length;
      const fallback = [
        ...tileBuckets.MEDIUM,
        ...tileBuckets.EASY,
        ...tileBuckets.HARD,
      ];
      for (const pt of pickTiles(fallback, remain)) {
        chosen.push({ pt, diff: zoneForTile(pt.x, pt.y) });
      }
    }

    // Rebalance label count cleanly
    chosen.slice(0, totalShared).forEach((entry, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const id = `mp-task-${num}`;
      const isPuzzle =
        entry.diff === 'HARD'
          ? true
          : entry.diff === 'MEDIUM'
          ? idx % 2 === 0
          : false;
      const nodeCount =
        entry.diff === 'HARD' ? (tier === 'APEX' ? 6 : 5) : entry.diff === 'MEDIUM' ? 4 : undefined;
      const puzzleType: 'circuit' | 'cipher' = idx % 2 === 0 ? 'circuit' : 'cipher';

      interactables.push({
        id,
        type: isPuzzle ? 'puzzle_terminal' : idx % 3 === 0 ? 'fragment' : 'terminal',
        x: entry.pt.x,
        y: entry.pt.y,
        label:
          entry.diff === 'HARD'
            ? `Hard Vault Relay #${num}`
            : entry.diff === 'MEDIUM'
            ? `Sector Relay #${num}`
            : `Easy Uplink #${num}`,
        puzzleType: isPuzzle ? puzzleType : undefined,
        nodeCount,
        zoneDifficulty: entry.diff,
        isSharedTask: true,
      });
      sharedTasksCount++;
    });
  } else {
    // Campaign bonus flavor interactables inside expanded wings (optional — never breaks mission victory)
    const easyPick = pickTiles(tileBuckets.EASY, 1);
    const hardPick = pickTiles(tileBuckets.HARD, 1);
    easyPick.forEach((pt, idx) => {
      interactables.push({
        id: `${base.id}-wing-easy-${idx + 1}`,
        type: 'fragment',
        x: pt.x,
        y: pt.y,
        label: 'Perimeter Intel Cache',
        zoneDifficulty: 'EASY',
      });
    });
    hardPick.forEach((pt, idx) => {
      interactables.push({
        id: `${base.id}-wing-hard-${idx + 1}`,
        type: 'fragment',
        x: pt.x,
        y: pt.y,
        label: 'Vault Blackbox Fragment',
        zoneDifficulty: 'HARD',
      });
    });
  }

  const finalGridStrings = grid.map((row) => row.join(''));
  const hasAnyLaser = finalGridStrings.some((r) => r.includes('L'));
  const dynamicCycleSec = hasAnyLaser
    ? Math.max(3.6, Math.min(base.dynamicCycleSec ?? 4.8, mode === 'multiplayer' ? tierCfg.laserCycleSec : 4.8))
    : base.dynamicCycleSec;

  const baseTime =
    mode === 'multiplayer'
      ? Math.max(300, Math.round(memberCount * 75 + 210))
      : base.timeLimitSec
      ? Math.max(base.timeLimitSec + 75, Math.round(base.timeLimitSec * 1.45))
      : null;

  return {
    ...base,
    id: mode === 'multiplayer' ? `${base.id}-mp-mega-${tier.toLowerCase()}` : base.id,
    tileGrid: finalGridStrings,
    spawn,
    interactables,
    cameras,
    npcs,
    objectives: base.objectives.map((o) => ({ ...o })),
    timeLimitSec: baseTime,
    dynamicCycleSec,
    isExpandedArena: true,
    isMultiplayerVariant: mode === 'multiplayer' ? true : base.isMultiplayerVariant,
    securityTier: mode === 'multiplayer' ? tier : base.securityTier,
    zones,
    sharedTasksCount: mode === 'multiplayer' ? sharedTasksCount : 0,
    extraBotsCount,
  };
}
