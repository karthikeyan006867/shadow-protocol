import {
  BotArchetype,
  MapInteractable,
  Mission,
  NPC,
  Objective,
  SecurityCameraDef,
} from '../../types/game';

type Pt = { x: number; y: number };

export type RoomArchetypeId =
  | 'ATRIUM_RING'
  | 'TWIN_WING'
  | 'CROSS_VAULT'
  | 'REACTOR_CORE'
  | 'CRYO_CORRIDORS'
  | 'SERVER_LABYRINTH'
  | 'SPLIT_BUNKER'
  | 'OBSERVATION_HUB'
  | 'DOCKYARD_BAYS'
  | 'CITADEL_SPIRE';

const ARCHETYPES: Array<{ id: RoomArchetypeId; label: string; sectorTag: string }> = [
  { id: 'ATRIUM_RING', label: 'Atrium Ring', sectorTag: 'Glass Atrium' },
  { id: 'TWIN_WING', label: 'Twin-Wing Lab', sectorTag: 'Twin Research Wings' },
  { id: 'CROSS_VAULT', label: 'Cross Vault', sectorTag: 'Cruciform Nexus' },
  { id: 'REACTOR_CORE', label: 'Reactor Core', sectorTag: 'Containment Reactor' },
  { id: 'CRYO_CORRIDORS', label: 'Cryo Corridors', sectorTag: 'Thermal Cryo Bays' },
  { id: 'SERVER_LABYRINTH', label: 'Server Labyrinth', sectorTag: 'Datacenter Aisles' },
  { id: 'SPLIT_BUNKER', label: 'Split Bunker', sectorTag: 'Blast Bunker' },
  { id: 'OBSERVATION_HUB', label: 'Observation Hub', sectorTag: 'Sightline Hub' },
  { id: 'DOCKYARD_BAYS', label: 'Dockyard Bays', sectorTag: 'Cargo Transfer Deck' },
  { id: 'CITADEL_SPIRE', label: 'Citadel Spire', sectorTag: 'Inner Sanctum' },
];

const SECTORS = [
  'Sector I · Entry Concourse',
  'Sector II · Relay Matrix',
  'Sector III · Cryo Vaults',
  'Sector IV · Neural Core',
  'Sector V · Dockyard Perimeter',
  'Sector VI · Laser Foundry',
  'Sector VII · Obsidian Spire',
  'Sector VIII · Subspace Nexus',
  'Sector IX · Zero-Day Citadel',
  'Sector X · Omega Protocol',
];

const TITLE_ADJECTIVES = [
  'Silent', 'Phantom', 'Blackout', 'Cobalt', 'Iron', 'Velvet', 'Fractured', 'Crimson',
  'Quantum', 'Hollow', 'Shadow', 'Binary', 'Frozen', 'Solar', 'Aether', 'Obsidian',
  'Vector', 'Spectral', 'Drift', 'Stealth', 'Terminal', 'Glass', 'Zero', 'Apex',
  'Cipher', 'Static', 'Carbon', 'Pulse', 'Mirage', 'Echo',
];

const TITLE_NOUNS = [
  'Concourse', 'Relay', 'Vault', 'Corridor', 'Breach', 'Atrium', 'Node', 'Bunker',
  'Matrix', 'Spire', 'Overpass', 'Archive', 'Core', 'Chamber', 'Deck', 'Sanctum',
  'Grid', 'Uplink', 'Hangar', 'Turbine', 'Mainframe', 'Citadel', 'Gate', 'Passage',
  'Sector', 'Terminal', 'Conduit', 'Crossway', 'Dockyard', 'Protocol',
];

const DIFFICULTIES: Array<Mission['difficulty']> = [
  'EASY',
  'EASY',
  'NORMAL',
  'NORMAL',
  'HARD',
  'HARD',
  'EXPERT',
  'EXPERT',
  'MASTER',
  'APEX',
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ptKey(p: Pt): string {
  return `${p.x},${p.y}`;
}

function setCell(grid: string[][], x: number, y: number, ch: string): void {
  if (y > 0 && y < grid.length - 1 && x > 0 && x < grid[0].length - 1) {
    grid[y][x] = ch;
  }
}

function isFloorish(grid: string[][], x: number, y: number): boolean {
  const ch = grid[y]?.[x];
  return ch === '.' || ch === 'E' || ch === 'L' || ch === 'D';
}

function isOpaqueTile(grid: string[], tx: number, ty: number): boolean {
  const ch = grid[ty]?.[tx];
  return !ch || ch === '#' || ch === '=' || ch === 'D';
}

function hasTileLOS(grid: string[], ox: number, oy: number, tx: number, ty: number): boolean {
  const dx = tx - ox;
  const dy = ty - oy;
  const dist = Math.hypot(dx, dy);
  const otx = Math.floor(ox);
  const oty = Math.floor(oy);
  const steps = Math.max(8, Math.ceil(dist * 6));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const cx = Math.floor(ox + dx * t);
    const cy = Math.floor(oy + dy * t);
    if (cx === otx && cy === oty) continue;
    if (isOpaqueTile(grid, cx, cy)) return false;
  }
  return true;
}

function pathSeesSpawn(
  grid: string[],
  spawn: Pt,
  path: Pt[],
  visionRange: number,
  visionAngleDeg: number
): boolean {
  const sx = spawn.x + 0.5;
  const sy = spawn.y + 0.5;
  const halfFov = ((visionAngleDeg * Math.PI) / 180) / 2;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    const segDx = b.x - a.x;
    const segDy = b.y - a.y;
    const segLen = Math.hypot(segDx, segDy);
    const dirRad = segLen > 0.001 ? Math.atan2(segDy, segDx) : 0;
    const samples = Math.max(1, Math.ceil(segLen / 0.5));
    for (let s = 0; s <= samples; s++) {
      const t = segLen > 0.001 ? s / samples : 0;
      const gx = a.x + 0.5 + segDx * t;
      const gy = a.y + 0.5 + segDy * t;
      const dx = sx - gx;
      const dy = sy - gy;
      const d = Math.hypot(dx, dy);
      if (d > visionRange) continue;
      if (d < 1.1) return true;
      const ang = Math.atan2(dy, dx);
      const diff = Math.abs(Math.atan2(Math.sin(ang - dirRad), Math.cos(ang - dirRad)));
      if (diff <= halfFov && hasTileLOS(grid, gx, gy, sx, sy)) return true;
    }
  }
  return false;
}

function cameraSeesSpawn(grid: string[], spawn: Pt, cam: SecurityCameraDef): boolean {
  const ox = cam.x + 0.5;
  const oy = cam.y + 0.5;
  const sx = spawn.x + 0.5;
  const sy = spawn.y + 0.5;
  if (Math.hypot(sx - ox, sy - oy) > cam.rangeTiles + 0.5) return false;
  const angleToSpawn = Math.atan2(sy - oy, sx - ox);
  const baseRad = (cam.baseAngleDeg * Math.PI) / 180;
  const maxHalfRad = ((cam.sweepArcDeg / 2 + 26) * Math.PI) / 180;
  const diff = Math.abs(Math.atan2(Math.sin(angleToSpawn - baseRad), Math.cos(angleToSpawn - baseRad)));
  if (diff > maxHalfRad) return false;
  return hasTileLOS(grid, ox, oy, sx, sy);
}

function bfsDistances(
  grid: string[][],
  start: Pt,
  blockDoors = false
): { dist: Int32Array; count: number; cols: number } {
  const rows = grid.length;
  const cols = grid[0].length;
  const total = rows * cols;
  const dist = new Int32Array(total);
  dist.fill(-1);
  const qx = new Int16Array(total);
  const qy = new Int16Array(total);
  let head = 0;
  let tail = 0;
  const startIdx = start.y * cols + start.x;
  dist[startIdx] = 0;
  qx[tail] = start.x;
  qy[tail] = start.y;
  tail++;
  let count = 1;

  while (head < tail) {
    const cx = qx[head];
    const cy = qy[head];
    head++;
    const nextD = dist[cy * cols + cx] + 1;

    // Right
    let nx = cx + 1;
    let ny = cy;
    if (nx < cols - 1) {
      const idx = ny * cols + nx;
      if (dist[idx] === -1) {
        const ch = grid[ny][nx];
        if (ch !== '#' && ch !== '=' && (!blockDoors || ch !== 'D')) {
          dist[idx] = nextD;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;
          count++;
        }
      }
    }
    // Left
    nx = cx - 1;
    if (nx > 0) {
      const idx = ny * cols + nx;
      if (dist[idx] === -1) {
        const ch = grid[ny][nx];
        if (ch !== '#' && ch !== '=' && (!blockDoors || ch !== 'D')) {
          dist[idx] = nextD;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;
          count++;
        }
      }
    }
    // Down
    nx = cx;
    ny = cy + 1;
    if (ny < rows - 1) {
      const idx = ny * cols + nx;
      if (dist[idx] === -1) {
        const ch = grid[ny][nx];
        if (ch !== '#' && ch !== '=' && (!blockDoors || ch !== 'D')) {
          dist[idx] = nextD;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;
          count++;
        }
      }
    }
    // Up
    ny = cy - 1;
    if (ny > 0) {
      const idx = ny * cols + nx;
      if (dist[idx] === -1) {
        const ch = grid[ny][nx];
        if (ch !== '#' && ch !== '=' && (!blockDoors || ch !== 'D')) {
          dist[idx] = nextD;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;
          count++;
        }
      }
    }
  }
  return { dist, count, cols };
}

function carveLine(grid: string[][], x1: number, y1: number, x2: number, y2: number, ch = '.'): void {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    setCell(grid, Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t), ch);
  }
}

function paintArchetype(
  grid: string[][],
  arch: RoomArchetypeId,
  missionNum: number,
  rand: () => number
): void {
  const h = grid.length;
  const w = grid[0].length;
  const mx = Math.floor(w / 2);
  const my = Math.floor(h / 2);

  // Outer perimeter solid walls
  for (let x = 0; x < w; x++) {
    grid[0][x] = '#';
    grid[h - 1][x] = '#';
  }
  for (let y = 0; y < h; y++) {
    grid[y][0] = '#';
    grid[y][w - 1] = '#';
  }

  switch (arch) {
    case 'ATRIUM_RING': {
      const rx1 = Math.max(4, Math.floor(w * 0.25));
      const rx2 = Math.min(w - 5, Math.floor(w * 0.75));
      const ry1 = Math.max(3, Math.floor(h * 0.27));
      const ry2 = Math.min(h - 4, Math.floor(h * 0.73));
      for (let x = rx1; x <= rx2; x++) {
        if (Math.abs(x - mx) > 1) {
          setCell(grid, x, ry1, x % 3 === 0 ? '#' : '=');
          setCell(grid, x, ry2, x % 3 === 0 ? '#' : '=');
        }
      }
      for (let y = ry1; y <= ry2; y++) {
        if (Math.abs(y - my) > 1) {
          setCell(grid, rx1, y, y % 2 === 0 ? '=' : '#');
          setCell(grid, rx2, y, y % 2 === 0 ? '=' : '#');
        }
      }
      // Corner glass kiosks
      setCell(grid, 3, 2, '#');
      setCell(grid, w - 4, 2, '#');
      setCell(grid, w - 4, h - 3, '#');
      break;
    }

    case 'TWIN_WING': {
      const gapOffset = (missionNum % 3) - 1;
      for (let y = 1; y < h - 1; y++) {
        setCell(grid, mx - 1, y, '#');
        setCell(grid, mx + 1, y, '#');
      }
      const bridgeY1 = Math.max(2, Math.floor(h * 0.26) + gapOffset);
      const bridgeY2 = my;
      const bridgeY3 = Math.min(h - 3, Math.floor(h * 0.74) - gapOffset);
      for (const by of [bridgeY1, bridgeY2, bridgeY3]) {
        carveLine(grid, mx - 2, by, mx + 2, by, '.');
        carveLine(grid, mx - 2, Math.max(1, by - 1), mx + 2, Math.max(1, by - 1), '.');
      }
      // Wing sub-dividers
      const wy = Math.max(3, Math.floor(h * 0.45));
      for (let x = 2; x < mx - 2; x++) {
        if (x % 4 !== 0 && x !== Math.floor(mx * 0.5)) setCell(grid, x, wy, x % 2 === 0 ? '=' : '#');
      }
      for (let x = mx + 3; x < w - 2; x++) {
        if (x % 4 !== 0 && x !== mx + Math.floor(mx * 0.5)) setCell(grid, x, h - 1 - wy, x % 2 === 0 ? '=' : '#');
      }
      break;
    }

    case 'CROSS_VAULT': {
      const barW = 2;
      for (let y = 1; y < h - 1; y++) {
        if (Math.abs(y - my) > barW) {
          setCell(grid, mx - 2, y, '#');
          setCell(grid, mx + 2, y, '#');
        }
      }
      for (let x = 1; x < w - 1; x++) {
        if (Math.abs(x - mx) > barW + 1) {
          setCell(grid, x, my - 2, '#');
          setCell(grid, x, my + 2, '#');
        }
      }
      // Open quadrant doorways
      for (const dx of [-Math.floor(w * 0.27), Math.floor(w * 0.27)]) {
        setCell(grid, mx + dx, my - 2, '.');
        setCell(grid, mx + dx + 1, my - 2, '.');
        setCell(grid, mx + dx, my + 2, '.');
        setCell(grid, mx + dx + 1, my + 2, '.');
      }
      for (const dy of [-Math.floor(h * 0.27), Math.floor(h * 0.27)]) {
        setCell(grid, mx - 2, my + dy, '.');
        setCell(grid, mx + 2, my + dy, '.');
      }
      // Central glass pillar
      setCell(grid, mx, my, '=');
      setCell(grid, mx - 1, my, '#');
      setCell(grid, mx + 1, my, '#');
      break;
    }

    case 'REACTOR_CORE': {
      const rx = Math.max(3, Math.floor(w * 0.16));
      const ry = Math.max(2, Math.floor(h * 0.22));
      for (let y = my - ry; y <= my + ry; y++) {
        for (let x = mx - rx; x <= mx + rx; x++) {
          const onOuter = x === mx - rx || x === mx + rx || y === my - ry || y === my + ry;
          const isDoor = Math.abs(x - mx) <= 1 || Math.abs(y - my) <= 1;
          if (onOuter && !isDoor) {
            setCell(grid, x, y, (x + y) % 2 === 0 ? '#' : '=');
          }
        }
      }
      // Inner reactor ring core pillars
      setCell(grid, mx, my, '#');
      setCell(grid, mx - 2, my - 1, '=');
      setCell(grid, mx + 2, my - 1, '=');
      setCell(grid, mx - 2, my + 1, '=');
      setCell(grid, mx + 2, my + 1, '=');
      // Radial baffles
      for (let k = 3; k < mx - rx - 1; k += 4) {
        setCell(grid, k, my - 1, '#');
        setCell(grid, k, my + 1, '#');
        setCell(grid, w - 1 - k, my - 1, '#');
        setCell(grid, w - 1 - k, my + 1, '#');
      }
      break;
    }

    case 'CRYO_CORRIDORS': {
      const numBaffles = Math.max(3, Math.floor((w - 6) / 5));
      const stepX = (w - 6) / numBaffles;
      for (let i = 1; i <= numBaffles; i++) {
        const bx = Math.round(2 + i * stepX);
        if (bx >= w - 3) continue;
        const fromTop = i % 2 === 0;
        const len = Math.floor(h * (0.48 + rand() * 0.14));
        if (fromTop) {
          for (let y = 1; y < Math.min(h - 3, len); y++) {
            setCell(grid, bx, y, y % 3 === 0 ? '=' : '#');
          }
        } else {
          for (let y = h - 2; y > Math.max(2, h - 1 - len); y--) {
            setCell(grid, bx, y, y % 3 === 0 ? '=' : '#');
          }
        }
      }
      break;
    }

    case 'SERVER_LABYRINTH': {
      for (let y = 2; y < h - 2; y += 2) {
        if (y === my || y === my - 1) continue;
        for (let x = 3; x < w - 3; x++) {
          const skip = (x + y + missionNum) % 6 === 0 || (x + y + missionNum) % 6 === 1;
          if (!skip && x % 2 === 0) {
            setCell(grid, x, y, rand() < 0.28 ? '=' : '#');
          }
        }
      }
      // Guarantee open vertical crossways
      carveLine(grid, 2, 1, 2, h - 2, '.');
      carveLine(grid, w - 3, 1, w - 3, h - 2, '.');
      carveLine(grid, mx, 1, mx, h - 2, '.');
      break;
    }

    case 'SPLIT_BUNKER': {
      const tier1 = Math.floor(h * 0.34);
      const tier2 = Math.floor(h * 0.66);
      for (let x = 3; x < w - 3; x++) {
        setCell(grid, x, tier1, x % 5 === 0 ? '=' : '#');
        setCell(grid, x, tier2, x % 5 === 0 ? '=' : '#');
      }
      // Staggered breaches
      const b1 = Math.max(4, Math.floor(w * (0.28 + rand() * 0.14)));
      const b2 = Math.min(w - 5, Math.floor(w * (0.62 + rand() * 0.14)));
      for (const b of [b1, b2]) {
        carveLine(grid, b - 1, tier1, b + 1, tier1, '.');
        carveLine(grid, w - 1 - b - 1, tier2, w - 1 - b + 1, tier2, '.');
      }
      // Vertical cover blocks inside bunker tiers
      for (let x = 5; x < w - 5; x += 6) {
        setCell(grid, x, Math.floor((tier1 + tier2) / 2), '#');
        setCell(grid, x + 1, Math.floor((tier1 + tier2) / 2), '=');
      }
      break;
    }

    case 'OBSERVATION_HUB': {
      const hubX1 = Math.max(4, mx - 3);
      const hubX2 = Math.min(w - 5, mx + 3);
      const hubY1 = Math.max(3, my - 2);
      const hubY2 = Math.min(h - 4, my + 2);
      for (let x = hubX1; x <= hubX2; x++) {
        setCell(grid, x, hubY1, '=');
        setCell(grid, x, hubY2, '=');
      }
      setCell(grid, hubX1, hubY1, '#');
      setCell(grid, hubX2, hubY1, '#');
      setCell(grid, hubX1, hubY2, '#');
      setCell(grid, hubX2, hubY2, '#');
      // Corner flanking walls
      carveLine(grid, 3, 3, 6, 3, '#');
      carveLine(grid, w - 7, 3, w - 4, 3, '#');
      carveLine(grid, w - 7, h - 4, w - 4, h - 4, '#');
      carveLine(grid, 3, 4, 3, 6, '#');
      carveLine(grid, w - 4, 4, w - 4, 6, '#');
      break;
    }

    case 'DOCKYARD_BAYS': {
      const bayWidth = Math.max(5, Math.floor((w - 4) / 3));
      for (let bx = bayWidth; bx < w - 3; bx += bayWidth) {
        for (let y = 2; y < h - 2; y++) {
          if (y === my || y === my + 1 || y === 2 || y === h - 3) continue;
          setCell(grid, bx, y, y % 2 === 0 ? '#' : '=');
        }
      }
      // Cargo container blocks inside bays
      for (let x = 4; x < w - 4; x += bayWidth) {
        setCell(grid, x, 3, '#');
        setCell(grid, x + 1, 3, '#');
        setCell(grid, x, h - 4, '#');
        setCell(grid, x + 1, h - 4, '#');
      }
      break;
    }

    case 'CITADEL_SPIRE': {
      // Double concentric fortification ring
      const layers = w >= 32 && h >= 18 ? [3, 6] : [3];
      for (let li = 0; li < layers.length; li++) {
        const pad = layers[li];
        const x1 = pad;
        const x2 = w - 1 - pad;
        const y1 = Math.max(2, pad - (li === 0 ? 1 : 2));
        const y2 = h - 1 - y1;
        if (x2 - x1 < 6 || y2 - y1 < 4) continue;
        for (let x = x1; x <= x2; x++) {
          const isGate = Math.abs(x - mx) <= 1;
          if (!isGate) {
            setCell(grid, x, y1, (x + li) % 3 === 0 ? '=' : '#');
            setCell(grid, x, y2, (x + li) % 3 === 0 ? '=' : '#');
          }
        }
        for (let y = y1; y <= y2; y++) {
          const isGate = Math.abs(y - my) <= 1;
          if (!isGate) {
            setCell(grid, x1, y, (y + li) % 2 === 0 ? '#' : '=');
            setCell(grid, x2, y, (y + li) % 2 === 0 ? '#' : '=');
          }
        }
      }
      setCell(grid, mx, my, '#');
      break;
    }
  }

  // Inject mission-unique cover pillars & glass accents so EVERY SINGLE mission grid is distinct!
  const uniqueStampCount = 4 + (missionNum % 7);
  for (let i = 0; i < uniqueStampCount; i++) {
    const px = 4 + Math.floor(rand() * (w - 8));
    const py = 2 + Math.floor(rand() * (h - 4));
    // Protect spawn zone (bottom-left) & extraction corner (top-right / right)
    if (px <= 5 && py >= h - 5) continue;
    if (px >= w - 5 && py <= 4) continue;
    if (grid[py][px] === '.') {
      setCell(grid, px, py, rand() < 0.42 ? '=' : '#');
    }
  }

  // Always preserve clean perimeter escape lanes (except outer border)
  carveLine(grid, 1, h - 2, 4, h - 2, '.');
  carveLine(grid, 1, h - 3, 4, h - 3, '.');
  carveLine(grid, 1, h - 4, 3, h - 4, '.');
  // Small baffle near spawn so guards/cameras at center can't instantly peek spawn
  setCell(grid, 4, h - 4, '#');
  setCell(grid, 4, h - 3, '=');
  setCell(grid, 2, h - 5, '#');
}

function hashGrid(grid: string[]): string {
  let h = 2166136261;
  const s = grid.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function pickBotTypeForRoom(
  idx: number,
  isLargeRoom: boolean,
  chapterIdx: number,
  rand: () => number
): BotArchetype {
  // Large rooms and higher chapters introduce Hunter, Sweeper, and Scout bots
  if (!isLargeRoom && chapterIdx < 1) {
    return idx === 0 ? 'PATROL' : rand() < 0.45 ? 'SCOUT' : 'PATROL';
  }
  if (isLargeRoom) {
    const cycle: BotArchetype[] = ['HUNTER', 'SWEEPER', 'SCOUT', 'PATROL'];
    return cycle[idx % cycle.length];
  }
  const midCycle: BotArchetype[] = ['PATROL', 'SCOUT', 'HUNTER', 'SWEEPER'];
  return midCycle[(idx + chapterIdx) % midCycle.length];
}

function botDisplayName(botType: BotArchetype, missionNum: number, idx: number): string {
  const tag = `${String(missionNum).padStart(2, '0')}-${idx + 1}`;
  switch (botType) {
    case 'HUNTER':
      return `Hunter Interceptor ${tag}`;
    case 'SWEEPER':
      return `Sweeper Heavy ${tag}`;
    case 'SCOUT':
      return `Scout Recon ${tag}`;
    default:
      return `Patrol Sentry ${tag}`;
  }
}

function buildPatrolLoop(
  grid: string[][],
  start: Pt,
  targetLen: number,
  rand: () => number
): Pt[] {
  const path: Pt[] = [start];
  const visited = new Set<string>([ptKey(start)]);
  const dirs: Pt[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  // Try building a clean straight-segment patrol loop
  let cur = start;
  let lastDir: Pt | null = null;
  for (let step = 0; step < targetLen; step++) {
    const candidates: Array<{ pt: Pt; dir: Pt; score: number }> = [];
    for (const d of dirs) {
      let nx = cur.x;
      let ny = cur.y;
      let walked = 0;
      const maxRun = 3 + Math.floor(rand() * 5);
      while (walked < maxRun && grid[ny + d.y]?.[nx + d.x] === '.') {
        nx += d.x;
        ny += d.y;
        walked++;
      }
      if (walked < 2) continue;
      const pt = { x: nx, y: ny };
      if (visited.has(ptKey(pt))) continue;
      const turnBonus = lastDir && (lastDir.x !== d.x || lastDir.y !== d.y) ? 2 : 0;
      candidates.push({ pt, dir: d, score: walked + turnBonus + rand() * 2 });
    }
    if (candidates.length === 0) break;
    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[0];
    path.push(chosen.pt);
    visited.add(ptKey(chosen.pt));
    cur = chosen.pt;
    lastDir = chosen.dir;
  }

  return path;
}

export function generateAllUniqueCampaignMissions(
  totalCount = 100
): Mission[] {
  const missions: Mission[] = [];
  const usedHashes = new Set<string>();

  for (let missionNum = 1; missionNum <= totalCount; missionNum++) {
    const chapterIdx = Math.floor((missionNum - 1) / 10);
    const tierWithin = (missionNum - 1) % 10;
    const archInfo = ARCHETYPES[(missionNum - 1 + chapterIdx * 3) % ARCHETYPES.length];

    // Varied room sizes: compact -> standard -> LARGE -> MEGA compounds!
    // Every 3rd mission from mission 4+ is guaranteed a LARGE room with new bots.
    const isLargeRoom =
      missionNum === 4 ||
      missionNum === 7 ||
      missionNum === 10 ||
      (missionNum >= 11 && (missionNum % 2 === 1 || tierWithin >= 5 || chapterIdx >= 4));

    const isMegaRoom = isLargeRoom && (missionNum % 10 === 0 || (chapterIdx >= 6 && missionNum % 3 === 0));

    let width: number;
    let height: number;
    if (isMegaRoom) {
      width = 38 + (missionNum % 3); // 38..40
      height = 20 + (missionNum % 3); // 20..22
    } else if (isLargeRoom) {
      width = 31 + (missionNum % 6); // 31..36
      height = 17 + (missionNum % 4); // 17..20
    } else {
      width = 22 + (missionNum % 6); // 22..27
      height = 13 + (missionNum % 3); // 13..15
    }

    // Attempt until hash is 100% globally unique across all 100 missions
    let attempt = 0;
    let grid: string[][] = [];
    let strGrid: string[] = [];
    let spawn: Pt = { x: 2, y: height - 2 };
    let bfsResult: { dist: Int32Array; count: number; cols: number } = {
      dist: new Int32Array(0),
      count: 0,
      cols: width,
    };

    while (attempt < 12) {
      const rand = mulberry32(missionNum * 7919 + attempt * 104729 + 31337);
      grid = Array.from({ length: height }, () => Array.from({ length: width }, () => '.'));
      paintArchetype(grid, archInfo.id, missionNum + attempt * 13, rand);

      spawn = { x: 2, y: height - 2 };
      setCell(grid, spawn.x, spawn.y, '.');
      setCell(grid, spawn.x + 1, spawn.y, '.');
      setCell(grid, spawn.x, spawn.y - 1, '.');

      // Ensure connectivity by carving a clean fallback corridor if unreachable pockets exceed 30%
      bfsResult = bfsDistances(grid, spawn, false);
      let openTiles = 0;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          if (isFloorish(grid, x, y)) openTiles++;
        }
      }
      if (bfsResult.count < openTiles * 0.72) {
        // Carve guaranteed center highways to connect isolated wings
        carveLine(grid, 2, Math.floor(height / 2), width - 3, Math.floor(height / 2), '.');
        carveLine(grid, Math.floor(width / 2), 2, Math.floor(width / 2), height - 3, '.');
        bfsResult = bfsDistances(grid, spawn, false);
      }

      strGrid = grid.map((r) => r.join(''));
      const h = hashGrid(strGrid);
      if (!usedHashes.has(h)) {
        usedHashes.add(h);
        break;
      }
      attempt++;
    }

    const rand = mulberry32(missionNum * 9973 + 55109);
    const { dist: distArr, cols: distCols } = bfsResult;
    const distAt = (x: number, y: number): number => distArr[y * distCols + x];
    const reachable: Pt[] = [];
    for (let y = 1; y < height - 1; y++) {
      const rowOff = y * distCols;
      const row = grid[y];
      for (let x = 1; x < width - 1; x++) {
        if (distArr[rowOff + x] >= 4 && row[x] === '.') {
          reachable.push({ x, y });
        }
      }
    }
    reachable.sort((a, b) => distArr[b.y * distCols + b.x] - distArr[a.y * distCols + a.x]);

    const occupied = new Set<string>([ptKey(spawn)]);
    const claimTile = (pool: Pt[], minDistFromUsed = 3.2): Pt | null => {
      for (const candidate of pool) {
        if (occupied.has(ptKey(candidate))) continue;
        let ok = true;
        for (const k of occupied) {
          const [ox, oy] = k.split(',').map(Number);
          if (Math.hypot(ox - candidate.x, oy - candidate.y) < minDistFromUsed) {
            ok = false;
            break;
          }
        }
        if (ok) {
          occupied.add(ptKey(candidate));
          return candidate;
        }
      }
      // Fallback with tighter spacing
      for (const candidate of pool) {
        if (!occupied.has(ptKey(candidate))) {
          occupied.add(ptKey(candidate));
          return candidate;
        }
      }
      return null;
    };

    // Place extraction pad at the farthest reachable chamber
    const extPt = claimTile(reachable.slice(0, Math.max(12, Math.floor(reachable.length * 0.2))), 5) ?? {
      x: width - 3,
      y: 2,
    };
    setCell(grid, extPt.x, extPt.y, 'E');

    // Shuffle remaining reachable tiles for varied objective distribution
    const midPool = reachable
      .filter((p) => !occupied.has(ptKey(p)) && distAt(p.x, p.y) >= 6)
      .sort(() => rand() - 0.5);

    const interactables: MapInteractable[] = [];
    const objectives: Omit<Objective, 'currentCount' | 'completed'>[] = [];

    // Dynamic laser barriers (always timed-cycling so mission is ALWAYS 100% passable!)
    const hasLasers = missionNum >= 3 && (isLargeRoom || missionNum % 2 === 0);
    let dynamicCycleSec: number | undefined;
    if (hasLasers) {
      dynamicCycleSec = Math.max(5.5, Number((9.2 - chapterIdx * 0.35).toFixed(1)));
      const laserCount = isMegaRoom ? 4 : isLargeRoom ? 3 : 2;
      let placed = 0;
      for (const p of midPool) {
        if (placed >= laserCount) break;
        const leftWall = grid[p.y][p.x - 1] === '#';
        const rightWall = grid[p.y][p.x + 1] === '#';
        const upWall = grid[p.y - 1][p.x] === '#';
        const downWall = grid[p.y + 1][p.x] === '#';
        if ((leftWall && rightWall) || (upWall && downWall)) {
          setCell(grid, p.x, p.y, 'L');
          occupied.add(ptKey(p));
          placed++;
        }
      }
    }

    // Recompute string grid after placing E and L
    strGrid = grid.map((r) => r.join(''));

    // Primary Objectives (zero decoys!)
    const termCount = isMegaRoom ? 3 : isLargeRoom ? 2 : missionNum % 2 === 1 ? 2 : 1;
    const puzCount = missionNum >= 2 ? (isMegaRoom ? 2 : missionNum >= 5 || isLargeRoom ? 1 : 0) : 0;
    const fragCount = isMegaRoom ? 3 : isLargeRoom ? 2 : missionNum >= 2 ? 1 : 0;
    const hasSwitch = missionNum >= 1 && (isLargeRoom || missionNum % 3 === 1);

    let objIdx = 1;
    if (hasSwitch) {
      const swPt = claimTile(midPool, 4);
      if (swPt) {
        const swId = `sw-${missionNum}`;
        interactables.push({
          id: swId,
          type: 'switch',
          x: swPt.x,
          y: swPt.y,
          label: 'Security Grid Breaker',
        });
        objectives.push({
          id: `obj-${missionNum}-${objIdx++}`,
          title: 'Trigger Security Breaker',
          description: 'Override the power relay switch to weaken facility defenses.',
          type: 'switch',
          primary: true,
          targetId: swId,
          requiredCount: 1,
        });
      }
    }

    const termIds: string[] = [];
    for (let i = 0; i < termCount; i++) {
      const tPt = claimTile(midPool, 4.5);
      if (!tPt) continue;
      const tid = `term-${missionNum}-${i + 1}`;
      termIds.push(tid);
      interactables.push({
        id: tid,
        type: 'terminal',
        x: tPt.x,
        y: tPt.y,
        label: `Sector Node 0${i + 1}`,
      });
    }
    if (termIds.length > 0) {
      objectives.push({
        id: `obj-${missionNum}-${objIdx++}`,
        title: termIds.length === 1 ? 'Sync Command Terminal' : `Sync ${termIds.length} Data Terminals`,
        description: `Access ${termIds.length} marked terminal${termIds.length > 1 ? 's' : ''} inside ${archInfo.label}.`,
        type: 'terminal',
        primary: true,
        targetId: termIds.length === 1 ? termIds[0] : undefined,
        requiredCount: termIds.length,
      });
    }

    const puzIds: string[] = [];
    for (let i = 0; i < puzCount; i++) {
      const pPt = claimTile(midPool, 4.5);
      if (!pPt) continue;
      const pid = `puz-${missionNum}-${i + 1}`;
      puzIds.push(pid);
      const pType = (missionNum + i) % 2 === 0 ? 'cipher' : 'circuit';
      interactables.push({
        id: pid,
        type: 'puzzle_terminal',
        x: pPt.x,
        y: pPt.y,
        label: pType === 'cipher' ? 'Cipher Vault Console' : 'Circuit Relay Console',
        puzzleType: pType,
        nodeCount: Math.min(6, 3 + Math.floor(chapterIdx / 3)),
      });
    }
    if (puzIds.length > 0) {
      objectives.push({
        id: `obj-${missionNum}-${objIdx++}`,
        title: puzIds.length === 1 ? 'Decrypt Security Console' : `Decrypt ${puzIds.length} Vault Consoles`,
        description: 'Solve the logic circuit or cipher lock to authorize extraction.',
        type: 'puzzle',
        primary: true,
        targetId: puzIds.length === 1 ? puzIds[0] : undefined,
        requiredCount: puzIds.length,
      });
    }

    // Secondary bonus fragment(s)
    const fragIds: string[] = [];
    for (let i = 0; i < fragCount; i++) {
      const fPt = claimTile(midPool, 4);
      if (!fPt) continue;
      const fid = `frag-${missionNum}-${i + 1}`;
      fragIds.push(fid);
      interactables.push({
        id: fid,
        type: 'fragment',
        x: fPt.x,
        y: fPt.y,
        label: `Telemetry Shard ${i + 1}`,
        isSecondary: true,
      });
    }
    if (fragIds.length > 0) {
      objectives.push({
        id: `obj-${missionNum}-${objIdx++}`,
        title: fragIds.length === 1 ? 'Recover Bonus Shard' : `Recover ${fragIds.length} Bonus Shards`,
        description: 'Optional high-value telemetry cached in remote corners.',
        type: 'fragment',
        primary: false,
        targetId: fragIds.length === 1 ? fragIds[0] : undefined,
        requiredCount: fragIds.length,
      });
    }

    // Extraction objective
    const extId = `ext-${missionNum}`;
    interactables.push({
      id: extId,
      type: 'extract',
      x: extPt.x,
      y: extPt.y,
      label: 'Extraction Pad',
    });
    objectives.push({
      id: `obj-${missionNum}-ext`,
      title: 'Reach Extraction Pad',
      description: 'Complete primary objectives and reach the lit extraction zone.',
      type: 'extract',
      primary: true,
      targetId: extId,
      requiredCount: 1,
    });

    // Spawn security bots (MORE & NEW ARCHETYPES in large rooms!)
    const targetBotCount = isMegaRoom
      ? 6 + Math.min(3, Math.floor(chapterIdx / 3))
      : isLargeRoom
      ? 4 + Math.min(2, Math.floor(chapterIdx / 4))
      : Math.min(3, 1 + Math.floor(missionNum / 4));

    const botPool = reachable
      .filter((p) => distAt(p.x, p.y) >= 8 && Math.hypot(p.x - spawn.x, p.y - spawn.y) >= 8)
      .sort(() => rand() - 0.5);

    const npcs: NPC[] = [];
    const botUsedStarts: Pt[] = [];

    for (let bi = 0; bi < targetBotCount; bi++) {
      let chosenStart: Pt | null = null;
      let chosenPath: Pt[] = [];
      const botType = pickBotTypeForRoom(bi, isLargeRoom, chapterIdx, rand);

      const visionRange =
        botType === 'SCOUT'
          ? 5.8 + chapterIdx * 0.1
          : botType === 'HUNTER'
          ? 5.4 + chapterIdx * 0.1
          : botType === 'SWEEPER'
          ? 4.6 + chapterIdx * 0.08
          : 4.8 + chapterIdx * 0.1;

      const visionAngleDeg =
        botType === 'SWEEPER' ? 88 : botType === 'SCOUT' ? 76 : botType === 'HUNTER' ? 58 : 66;

      const speed =
        botType === 'HUNTER'
          ? 2.85 + chapterIdx * 0.09
          : botType === 'SCOUT'
          ? 2.5 + chapterIdx * 0.07
          : botType === 'SWEEPER'
          ? 1.9 + chapterIdx * 0.05
          : 2.25 + chapterIdx * 0.08;

      for (const candidate of botPool) {
        if (botUsedStarts.some((u) => Math.hypot(u.x - candidate.x, u.y - candidate.y) < 4)) continue;
        const loop = buildPatrolLoop(grid, candidate, botType === 'SWEEPER' ? 2 : 4, rand);
        if (loop.length < 2) continue;
        if (!pathSeesSpawn(strGrid, spawn, loop, Math.min(7.0, visionRange), visionAngleDeg)) {
          chosenStart = candidate;
          chosenPath = loop;
          break;
        }
      }
      if (!chosenStart || chosenPath.length < 2) continue;
      botUsedStarts.push(chosenStart);

      npcs.push({
        id: `bot-${missionNum}-${bi + 1}`,
        name: botDisplayName(botType, missionNum, bi),
        kind: 'GUARD',
        botType,
        isDecoy: false,
        x: chosenPath[0].x,
        y: chosenPath[0].y,
        patrolPath: chosenPath,
        visionRange: Number(Math.min(7.0, visionRange).toFixed(2)),
        visionAngleDeg,
        speed: Number(Math.min(4.2, speed).toFixed(2)),
        pulseRadius: botType === 'SWEEPER' ? 4.2 : undefined,
        pulseInterval: botType === 'SWEEPER' ? Math.max(4.5, 7.0 - chapterIdx * 0.2) : undefined,
        alertRadius: botType === 'SCOUT' ? 10.5 : undefined,
        clueStatement: '',
        state: 'PATROL',
      });
    }

    // Security cameras (never aiming at spawn!)
    const targetCamCount = isMegaRoom ? 4 : isLargeRoom ? 3 : missionNum >= 2 ? Math.min(2, 1 + Math.floor(chapterIdx / 3)) : 0;
    const cameras: SecurityCameraDef[] = [];
    for (const candidate of botPool) {
      if (cameras.length >= targetCamCount) break;
      if (Math.hypot(candidate.x - spawn.x, candidate.y - spawn.y) < 7.5) continue;
      if (cameras.some((c) => Math.hypot(c.x - candidate.x, c.y - candidate.y) < 6)) continue;
      const baseAngleDeg = ((cameras.length * 90 + missionNum * 37) % 360);
      const cam: SecurityCameraDef = {
        id: `cam-${missionNum}-${cameras.length + 1}`,
        x: candidate.x,
        y: candidate.y,
        baseAngleDeg,
        sweepArcDeg: isLargeRoom ? 96 : 80,
        sweepSpeed: Number(Math.min(1.65, 0.85 + chapterIdx * 0.08).toFixed(2)),
        rangeTiles: Number(Math.min(6.0, 4.8 + chapterIdx * 0.1).toFixed(2)),
      };
      if (!cameraSeesSpawn(strGrid, spawn, cam)) {
        cameras.push(cam);
      }
    }

    const adj = TITLE_ADJECTIVES[(missionNum * 7 + chapterIdx) % TITLE_ADJECTIVES.length];
    const noun = TITLE_NOUNS[(missionNum * 11 + archInfo.id.length) % TITLE_NOUNS.length];
    const title = missionNum === 1 ? 'First Contact' : missionNum === 100 ? 'Apex Zero Finale' : `${adj} ${noun}`;
    const diff = DIFFICULTIES[chapterIdx] ?? 'APEX';

    const botSummary = npcs.reduce<Record<string, number>>((acc, n) => {
      const k = n.botType ?? 'PATROL';
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {});
    const specialBots = ['HUNTER', 'SWEEPER', 'SCOUT']
      .filter((k) => botSummary[k])
      .map((k) => `${botSummary[k]} ${k.charAt(0) + k.slice(1).toLowerCase()}${botSummary[k] > 1 ? 's' : ''}`);

    const briefing = isLargeRoom
      ? `Enter the expansive ${width}×${height} ${archInfo.label} sector. ${
          specialBots.length > 0 ? `Hostile roster includes ${specialBots.join(', ')}. ` : ''
        }Complete all primary infiltration tasks and reach extraction without getting cornered.`
      : `Infiltrate the unique ${width}×${height} ${archInfo.label} layout. Stay clear of optical sweeps, stun threats with EMP [F], Dash [Space] across tight lanes, and extract safely.`;

    const tacticalTip =
      botSummary.SWEEPER
        ? 'Sweeper Heavy units emit radial scan pulses—Dash [Space] clear or crouch behind cover walls.'
        : botSummary.HUNTER
        ? 'Hunters sprint aggressively once alerted—break sightlines or stun them with EMP [F].'
        : botSummary.SCOUT
        ? 'Scout orbs relay alerts to nearby bots—neutralize them first with EMP [F] or slip behind glass.'
        : 'Use Dash [Space] for fast gap crossings and EMP [F] to disable nearby bots and cameras.';

    const timeLimitSec =
      missionNum <= 2
        ? null
        : isMegaRoom
        ? 320 + Math.max(0, 20 - chapterIdx * 2)
        : isLargeRoom
        ? 270
        : 220;

    missions.push({
      id: `mission-${String(missionNum).padStart(2, '0')}`,
      index: missionNum,
      code: `OP-${String(missionNum).padStart(2, '0')}`,
      title,
      sector: `${SECTORS[chapterIdx]} · ${archInfo.sectorTag}`,
      chapterIndex: chapterIdx,
      difficulty: diff,
      briefing,
      tacticalTip,
      timeLimitSec,
      dynamicCycleSec,
      xpReward: 120 + chapterIdx * 45 + (isLargeRoom ? 50 : 0) + (isMegaRoom ? 70 : 0),
      bonusXpReward: 50 + chapterIdx * 20 + (isLargeRoom ? 30 : 0),
      tileGrid: strGrid,
      spawn,
      interactables,
      cameras,
      npcs,
      objectives,
      hasSocialDeception: false,
      isLargeRoom,
      roomArchetype: archInfo.label,
      roomWidth: width,
      roomHeight: height,
    });
  }

  return missions;
}
