import {
  MapInteractable,
  Mission,
  NPC,
  Objective,
  SecurityCameraDef,
  SecurityTier,
} from '../../types/game';
import { SECTOR_THEMES } from '../three/themes';

interface Pt {
  x: number;
  y: number;
}

interface DoorSpec {
  idSuffix: string;
  door: Pt;
  switchCandidates: Pt[];
  // All slots behind this door (must NOT be used for switches unlocking this door or laser switches!)
  protectedSlots: Pt[];
  label: string;
  switchLabel: string;
  // Tiles that must be set to '#' to ensure the wing is actually sealed if door is active (none needed if already walled)
}

interface CameraSpec {
  x: number;
  y: number;
  baseAngleDeg: number;
  sweepArcDeg: number;
  rangeTiles: number;
}

interface TemplateDef {
  id: string;
  minChapter: number; // 1..9 (0-based chapters 1..9 correspond to missions 11..100)
  grid: string[]; // uses '#' '=' '.' only; E/D/L are stamped per mission
  spawn: Pt;
  extract: Pt;
  doors: DoorSpec[];
  laserGates: Pt[]; // candidate 'L' tiles separating optional/side corridors
  // Strictly spawn-accessible without crossing any door or laser gate:
  safeSlots: Pt[];
  // General slots reachable when doors are opened and lasers cleared:
  allSlots: Pt[];
  cameras: CameraSpec[];
  guardPaths: Pt[][];
  researcherPaths: Pt[][];
}

// Deterministic Mulberry32 PRNG
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function ptKey(p: Pt): string {
  return `${p.x},${p.y}`;
}

/**
 * 6 carefully engineered facility templates scaling from 24x13 up to 30x17.
 * Every template includes a baffled bottom-left spawn foyer preventing any guard
 * or camera line-of-sight onto spawn, strictly orthogonal unobstructed patrol paths,
 * and sealed wings for 1:1 switch->door locks.
 */
const TEMPLATES: TemplateDef[] = [
  // TEMPLATE 0: 24x13 Twin-Concourse Wing
  {
    id: 'tpl-twin-24x13',
    minChapter: 1,
    grid: [
      '########################', // 0
      '#......#........#......#', // 1
      '#..==..#........#..==..#', // 2
      '#......#........#......#', // 3
      '###.#####..##..#########', // 4 (openings 3, 9,10, 13,14; NE wing sealed except (16,2) door)
      '#......................#', // 5
      '#...====........====...#', // 6
      '#......................#', // 7
      '#####.###..##..####.####', // 8 (openings 5, 9,10, 13,14, 19)
      '#......#........#......#', // 9
      '#..#...#........#......#', // 10 (baffle at 3,10)
      '#..#...#........#......#', // 11 (spawn 1,11)
      '########################', // 12
    ],
    spawn: { x: 1, y: 11 },
    extract: { x: 21, y: 11 },
    doors: [
      {
        idSuffix: 'ne',
        door: { x: 16, y: 2 },
        switchCandidates: [
          { x: 1, y: 1 },
          { x: 5, y: 1 },
          { x: 11, y: 10 },
        ],
        protectedSlots: [
          { x: 18, y: 1 },
          { x: 21, y: 1 },
          { x: 18, y: 3 },
          { x: 21, y: 3 },
        ],
        label: 'Northeast Vault Gate',
        switchLabel: 'Vault Gate Override',
      },
    ],
    laserGates: [
      { x: 7, y: 2 },
      { x: 7, y: 10 },
    ],
    safeSlots: [
      { x: 1, y: 1 },
      { x: 5, y: 1 },
      { x: 1, y: 3 },
      { x: 5, y: 3 },
      { x: 9, y: 1 },
      { x: 14, y: 1 },
      { x: 9, y: 10 },
      { x: 14, y: 10 },
      { x: 11, y: 11 },
      { x: 18, y: 10 },
      { x: 21, y: 9 },
      { x: 1, y: 6 },
      { x: 22, y: 6 },
    ],
    allSlots: [
      { x: 18, y: 1 },
      { x: 21, y: 1 },
      { x: 18, y: 3 },
      { x: 21, y: 3 },
    ],
    cameras: [
      { x: 12, y: 1, baseAngleDeg: 90, sweepArcDeg: 100, rangeTiles: 5.0 },
      { x: 11, y: 6, baseAngleDeg: 0, sweepArcDeg: 110, rangeTiles: 5.0 },
      { x: 19, y: 5, baseAngleDeg: 180, sweepArcDeg: 85, rangeTiles: 5.0 },
      { x: 12, y: 9, baseAngleDeg: 270, sweepArcDeg: 95, rangeTiles: 4.8 },
    ],
    guardPaths: [
      [
        { x: 20, y: 5 },
        { x: 20, y: 7 },
        { x: 3, y: 7 },
        { x: 3, y: 5 },
      ],
      [
        { x: 14, y: 2 },
        { x: 9, y: 2 },
        { x: 9, y: 3 },
        { x: 14, y: 3 },
      ],
      [
        { x: 14, y: 9 },
        { x: 14, y: 11 },
        { x: 9, y: 11 },
        { x: 9, y: 9 },
      ],
      [
        { x: 10, y: 5 },
        { x: 15, y: 5 },
        { x: 15, y: 7 },
        { x: 10, y: 7 },
      ],
    ],
    researcherPaths: [
      [
        { x: 10, y: 1 },
        { x: 13, y: 1 },
      ],
      [
        { x: 2, y: 3 },
        { x: 5, y: 3 },
      ],
      [
        { x: 10, y: 10 },
        { x: 13, y: 10 },
      ],
      [
        { x: 18, y: 9 },
        { x: 21, y: 9 },
      ],
    ],
  },

  // TEMPLATE 1: 26x13 Cross-Vault Complex
  {
    id: 'tpl-cross-26x13',
    minChapter: 1,
    grid: [
      '##########################', // 0
      '#.......#........#.......#', // 1 (walls 8, 17)
      '#..===..#........#..===..#', // 2
      '#.......#........#.......#', // 3
      '#########..####..#########', // 4 (NE sealed via door (17,2), NW sealed via door (8,2) or open)
      '#........................#', // 5
      '#...====..........====...#', // 6 (glass 4..7, 18..21)
      '#........................#', // 7
      '######.##..####..###.#####', // 8 (openings 6, 9,10, 15,16, 20)
      '#.......#........#.......#', // 9
      '#..#....#........#.......#', // 10
      '#..#....#........#.......#', // 11 (spawn 1,11)
      '##########################', // 12
    ],
    spawn: { x: 1, y: 11 },
    extract: { x: 23, y: 11 },
    doors: [
      {
        idSuffix: 'nw',
        door: { x: 8, y: 2 },
        switchCandidates: [
          { x: 10, y: 1 },
          { x: 12, y: 10 },
          { x: 22, y: 9 },
        ],
        protectedSlots: [
          { x: 1, y: 1 },
          { x: 6, y: 1 },
          { x: 2, y: 3 },
          { x: 6, y: 3 },
        ],
        label: 'Northwest Containment Door',
        switchLabel: 'NW Door Relay',
      },
      {
        idSuffix: 'ne',
        door: { x: 17, y: 2 },
        switchCandidates: [
          { x: 15, y: 1 },
          { x: 15, y: 11 },
          { x: 19, y: 11 },
        ],
        protectedSlots: [
          { x: 19, y: 1 },
          { x: 24, y: 1 },
          { x: 19, y: 3 },
          { x: 23, y: 3 },
        ],
        label: 'Northeast Containment Door',
        switchLabel: 'NE Door Relay',
      },
    ],
    laserGates: [
      { x: 9, y: 4 },
      { x: 15, y: 8 },
    ],
    safeSlots: [
      { x: 10, y: 1 },
      { x: 15, y: 1 },
      { x: 12, y: 1 },
      { x: 10, y: 11 },
      { x: 15, y: 11 },
      { x: 12, y: 10 },
      { x: 19, y: 11 },
      { x: 23, y: 9 },
      { x: 1, y: 6 },
      { x: 24, y: 6 },
      { x: 12, y: 6 },
      { x: 19, y: 9 },
    ],
    allSlots: [
      { x: 1, y: 1 },
      { x: 6, y: 1 },
      { x: 2, y: 3 },
      { x: 6, y: 3 },
      { x: 19, y: 1 },
      { x: 24, y: 1 },
      { x: 19, y: 3 },
      { x: 23, y: 3 },
    ],
    cameras: [
      { x: 13, y: 1, baseAngleDeg: 90, sweepArcDeg: 105, rangeTiles: 5.2 },
      { x: 10, y: 6, baseAngleDeg: 0, sweepArcDeg: 100, rangeTiles: 5.2 },
      { x: 16, y: 6, baseAngleDeg: 180, sweepArcDeg: 100, rangeTiles: 5.2 },
      { x: 13, y: 9, baseAngleDeg: 270, sweepArcDeg: 95, rangeTiles: 4.8 },
    ],
    guardPaths: [
      [
        { x: 22, y: 5 },
        { x: 22, y: 7 },
        { x: 3, y: 7 },
        { x: 3, y: 5 },
      ],
      [
        { x: 15, y: 2 },
        { x: 10, y: 2 },
        { x: 10, y: 3 },
        { x: 15, y: 3 },
      ],
      [
        { x: 15, y: 9 },
        { x: 15, y: 11 },
        { x: 10, y: 11 },
        { x: 10, y: 9 },
      ],
      [
        { x: 11, y: 5 },
        { x: 17, y: 5 },
        { x: 17, y: 7 },
        { x: 11, y: 7 },
      ],
    ],
    researcherPaths: [
      [
        { x: 11, y: 3 },
        { x: 14, y: 3 },
      ],
      [
        { x: 11, y: 10 },
        { x: 14, y: 10 },
      ],
      [
        { x: 19, y: 10 },
        { x: 22, y: 10 },
      ],
      [
        { x: 11, y: 6 },
        { x: 14, y: 6 },
      ],
    ],
  },

  // TEMPLATE 2: 26x15 Central Atrium Ring
  {
    id: 'tpl-atrium-26x15',
    minChapter: 2,
    grid: [
      '##########################', // 0
      '#.......#........#.......#', // 1 (walls 8, 17)
      '#.......#..====..#.......#', // 2
      '#.......#........#.......#', // 3
      '###.#####..####..#########', // 4 (openings 3, 9,10, 15,16; NE sealed via door (17,2))
      '#........................#', // 5
      '#..#...#..======..#...#..#', // 6
      '#..#..................#..#', // 7
      '#..#...#..======..#...#..#', // 8
      '#........................#', // 9
      '######.##..####..###.#####', // 10 (openings 6, 9,10, 15,16, 20)
      '#.......#........#.......#', // 11
      '#..#....#........#.......#', // 12
      '#..#....#........#.......#', // 13 (spawn 1,13)
      '##########################', // 14
    ],
    spawn: { x: 1, y: 13 },
    extract: { x: 23, y: 13 },
    doors: [
      {
        idSuffix: 'ne',
        door: { x: 17, y: 2 },
        switchCandidates: [
          { x: 1, y: 1 },
          { x: 6, y: 3 },
          { x: 12, y: 13 },
        ],
        protectedSlots: [
          { x: 19, y: 1 },
          { x: 24, y: 1 },
          { x: 19, y: 3 },
          { x: 24, y: 3 },
        ],
        label: 'Atrium Vault Door',
        switchLabel: 'Atrium Vault Switch',
      },
    ],
    laserGates: [
      { x: 8, y: 2 },
      { x: 17, y: 12 },
    ],
    safeSlots: [
      { x: 1, y: 1 },
      { x: 6, y: 1 },
      { x: 1, y: 3 },
      { x: 6, y: 3 },
      { x: 10, y: 1 },
      { x: 15, y: 1 },
      { x: 12, y: 3 },
      { x: 10, y: 13 },
      { x: 15, y: 13 },
      { x: 12, y: 11 },
      { x: 19, y: 11 },
      { x: 24, y: 11 },
      { x: 1, y: 7 },
      { x: 24, y: 7 },
      { x: 12, y: 7 },
    ],
    allSlots: [
      { x: 19, y: 1 },
      { x: 24, y: 1 },
      { x: 19, y: 3 },
      { x: 24, y: 3 },
    ],
    cameras: [
      { x: 12, y: 5, baseAngleDeg: 0, sweepArcDeg: 115, rangeTiles: 5.5 },
      { x: 13, y: 9, baseAngleDeg: 180, sweepArcDeg: 115, rangeTiles: 5.5 },
      { x: 5, y: 5, baseAngleDeg: 45, sweepArcDeg: 90, rangeTiles: 5.0 },
      { x: 20, y: 9, baseAngleDeg: 225, sweepArcDeg: 90, rangeTiles: 5.0 },
      { x: 13, y: 1, baseAngleDeg: 90, sweepArcDeg: 95, rangeTiles: 4.8 },
    ],
    guardPaths: [
      [
        { x: 21, y: 5 },
        { x: 4, y: 5 },
      ],
      [
        { x: 4, y: 9 },
        { x: 21, y: 9 },
      ],
      [
        { x: 18, y: 7 },
        { x: 7, y: 7 },
      ],
      [
        { x: 15, y: 12 },
        { x: 10, y: 12 },
        { x: 10, y: 13 },
        { x: 15, y: 13 },
      ],
      [
        { x: 1, y: 2 },
        { x: 6, y: 2 },
      ],
    ],
    researcherPaths: [
      [
        { x: 2, y: 1 },
        { x: 5, y: 1 },
      ],
      [
        { x: 10, y: 7 },
        { x: 15, y: 7 },
      ],
      [
        { x: 10, y: 11 },
        { x: 15, y: 11 },
      ],
      [
        { x: 19, y: 12 },
        { x: 23, y: 12 },
      ],
      [
        { x: 10, y: 3 },
        { x: 14, y: 3 },
      ],
    ],
  },

  // TEMPLATE 3: 28x15 Dual-Wing Citadel
  {
    id: 'tpl-citadel-28x15',
    minChapter: 3,
    grid: [
      '############################', // 0
      '#.......#..........#.......#', // 1 (walls 8, 19)
      '#..===..#...====...#..===..#', // 2
      '#.......#..........#.......#', // 3
      '#########..######..#########', // 4 (NW & NE sealed via doors (8,2) and (19,2))
      '#..........................#', // 5
      '#...====....====....====...#', // 6 (glass 4..7, 12..15, 20..23)
      '#..........................#', // 7
      '#...====....====....====...#', // 8
      '#..........................#', // 9
      '######.##..######..###.#####', // 10 (openings 6, 9,10, 17,18, 22)
      '#.......#..........#.......#', // 11
      '#..#....#...====...#.......#', // 12
      '#..#....#..........#.......#', // 13 (spawn 1,13)
      '############################', // 14
    ],
    spawn: { x: 1, y: 13 },
    extract: { x: 25, y: 13 },
    doors: [
      {
        idSuffix: 'nw',
        door: { x: 8, y: 2 },
        switchCandidates: [
          { x: 10, y: 1 },
          { x: 10, y: 13 },
          { x: 21, y: 11 },
        ],
        protectedSlots: [
          { x: 1, y: 1 },
          { x: 6, y: 1 },
          { x: 1, y: 3 },
          { x: 6, y: 3 },
        ],
        label: 'West Sector Vault',
        switchLabel: 'West Vault Switch',
      },
      {
        idSuffix: 'ne',
        door: { x: 19, y: 2 },
        switchCandidates: [
          { x: 17, y: 1 },
          { x: 17, y: 13 },
          { x: 25, y: 11 },
        ],
        protectedSlots: [
          { x: 21, y: 1 },
          { x: 26, y: 1 },
          { x: 21, y: 3 },
          { x: 26, y: 3 },
        ],
        label: 'East Sector Vault',
        switchLabel: 'East Vault Switch',
      },
    ],
    laserGates: [
      { x: 9, y: 4 },
      { x: 18, y: 10 },
      { x: 8, y: 12 },
    ],
    safeSlots: [
      { x: 10, y: 1 },
      { x: 17, y: 1 },
      { x: 13, y: 1 },
      { x: 10, y: 3 },
      { x: 17, y: 3 },
      { x: 10, y: 11 },
      { x: 17, y: 11 },
      { x: 10, y: 13 },
      { x: 17, y: 13 },
      { x: 13, y: 13 },
      { x: 21, y: 11 },
      { x: 25, y: 11 },
      { x: 21, y: 13 },
      { x: 1, y: 7 },
      { x: 26, y: 7 },
    ],
    allSlots: [
      { x: 1, y: 1 },
      { x: 6, y: 1 },
      { x: 1, y: 3 },
      { x: 6, y: 3 },
      { x: 21, y: 1 },
      { x: 26, y: 1 },
      { x: 21, y: 3 },
      { x: 26, y: 3 },
    ],
    cameras: [
      { x: 9, y: 6, baseAngleDeg: 0, sweepArcDeg: 105, rangeTiles: 5.5 },
      { x: 18, y: 6, baseAngleDeg: 180, sweepArcDeg: 105, rangeTiles: 5.5 },
      { x: 9, y: 8, baseAngleDeg: 0, sweepArcDeg: 105, rangeTiles: 5.5 },
      { x: 18, y: 8, baseAngleDeg: 180, sweepArcDeg: 105, rangeTiles: 5.5 },
      { x: 14, y: 1, baseAngleDeg: 90, sweepArcDeg: 95, rangeTiles: 5.0 },
      { x: 14, y: 11, baseAngleDeg: 270, sweepArcDeg: 95, rangeTiles: 5.0 },
    ],
    guardPaths: [
      [
        { x: 25, y: 5 },
        { x: 25, y: 7 },
        { x: 2, y: 7 },
        { x: 2, y: 5 },
      ],
      [
        { x: 25, y: 9 },
        { x: 2, y: 9 },
        { x: 2, y: 7 },
        { x: 25, y: 7 },
      ],
      [
        { x: 17, y: 3 },
        { x: 10, y: 3 },
      ],
      [
        { x: 17, y: 11 },
        { x: 10, y: 11 },
      ],
      [
        { x: 17, y: 5 },
        { x: 17, y: 9 },
      ],
      [
        { x: 10, y: 9 },
        { x: 10, y: 5 },
      ],
    ],
    researcherPaths: [
      [
        { x: 11, y: 1 },
        { x: 16, y: 1 },
      ],
      [
        { x: 11, y: 7 },
        { x: 16, y: 7 },
      ],
      [
        { x: 11, y: 13 },
        { x: 16, y: 13 },
      ],
      [
        { x: 21, y: 12 },
        { x: 25, y: 12 },
      ],
      [
        { x: 19, y: 7 },
        { x: 24, y: 7 },
      ],
    ],
  },

  // TEMPLATE 4: 28x17 Labyrinth Archive
  {
    id: 'tpl-labyrinth-28x17',
    minChapter: 5,
    grid: [
      '############################', // 0
      '#.......#..........#.......#', // 1 (walls 8, 19)
      '#..===..#...====...#..===..#', // 2
      '#.......#..........#.......#', // 3
      '#########..######..#########', // 4 (NW/NE sealed via (8,2), (19,2))
      '#..........................#', // 5
      '#..===...#......#...===....#', // 6 (glass 3..5, walls 9,16, glass 20..22)
      '#........#..==..#..........#', // 7 (glass 12..13)
      '#..........................#', // 8
      '#........#..==..#..........#', // 9
      '#..===...#......#...===....#', // 10
      '#..........................#', // 11
      '######.##..######..###.#####', // 12 (openings 6, 9,10, 17,18, 22)
      '#.......#..........#.......#', // 13
      '#..#....#...====...#.......#', // 14
      '#..#....#..........#.......#', // 15 (spawn 1,15)
      '############################', // 16
    ],
    spawn: { x: 1, y: 15 },
    extract: { x: 25, y: 15 },
    doors: [
      {
        idSuffix: 'nw',
        door: { x: 8, y: 2 },
        switchCandidates: [
          { x: 10, y: 1 },
          { x: 10, y: 15 },
          { x: 11, y: 6 },
        ],
        protectedSlots: [
          { x: 1, y: 1 },
          { x: 6, y: 1 },
          { x: 1, y: 3 },
          { x: 6, y: 3 },
        ],
        label: 'North-West Archive Door',
        switchLabel: 'NW Archive Switch',
      },
      {
        idSuffix: 'ne',
        door: { x: 19, y: 2 },
        switchCandidates: [
          { x: 17, y: 1 },
          { x: 17, y: 15 },
          { x: 14, y: 10 },
        ],
        protectedSlots: [
          { x: 21, y: 1 },
          { x: 26, y: 1 },
          { x: 21, y: 3 },
          { x: 26, y: 3 },
        ],
        label: 'North-East Archive Door',
        switchLabel: 'NE Archive Switch',
      },
    ],
    laserGates: [
      { x: 9, y: 8 },
      { x: 16, y: 8 },
      { x: 19, y: 14 },
    ],
    safeSlots: [
      { x: 10, y: 1 },
      { x: 17, y: 1 },
      { x: 10, y: 3 },
      { x: 17, y: 3 },
      { x: 11, y: 6 },
      { x: 14, y: 6 },
      { x: 11, y: 10 },
      { x: 14, y: 10 },
      { x: 1, y: 8 },
      { x: 26, y: 8 },
      { x: 10, y: 13 },
      { x: 17, y: 13 },
      { x: 10, y: 15 },
      { x: 17, y: 15 },
      { x: 21, y: 13 },
      { x: 25, y: 13 },
      { x: 21, y: 15 },
    ],
    allSlots: [
      { x: 1, y: 1 },
      { x: 6, y: 1 },
      { x: 1, y: 3 },
      { x: 6, y: 3 },
      { x: 21, y: 1 },
      { x: 26, y: 1 },
      { x: 21, y: 3 },
      { x: 26, y: 3 },
    ],
    cameras: [
      { x: 7, y: 5, baseAngleDeg: 90, sweepArcDeg: 110, rangeTiles: 5.5 },
      { x: 18, y: 5, baseAngleDeg: 90, sweepArcDeg: 110, rangeTiles: 5.5 },
      { x: 7, y: 11, baseAngleDeg: 270, sweepArcDeg: 110, rangeTiles: 5.5 },
      { x: 18, y: 11, baseAngleDeg: 270, sweepArcDeg: 110, rangeTiles: 5.5 },
      { x: 13, y: 1, baseAngleDeg: 90, sweepArcDeg: 100, rangeTiles: 5.0 },
      { x: 13, y: 13, baseAngleDeg: 270, sweepArcDeg: 100, rangeTiles: 5.0 },
    ],
    guardPaths: [
      [
        { x: 24, y: 5 },
        { x: 24, y: 11 },
        { x: 2, y: 11 },
        { x: 2, y: 5 },
      ],
      [
        { x: 2, y: 8 },
        { x: 8, y: 8 },
        { x: 8, y: 5 },
        { x: 2, y: 5 },
      ],
      [
        { x: 25, y: 8 },
        { x: 17, y: 8 },
        { x: 17, y: 11 },
        { x: 25, y: 11 },
      ],
      [
        { x: 17, y: 3 },
        { x: 10, y: 3 },
      ],
      [
        { x: 17, y: 13 },
        { x: 10, y: 13 },
      ],
      [
        { x: 15, y: 5 },
        { x: 10, y: 5 },
      ],
    ],
    researcherPaths: [
      [
        { x: 11, y: 1 },
        { x: 16, y: 1 },
      ],
      [
        { x: 11, y: 8 },
        { x: 14, y: 8 },
      ],
      [
        { x: 11, y: 15 },
        { x: 16, y: 15 },
      ],
      [
        { x: 21, y: 14 },
        { x: 25, y: 14 },
      ],
      [
        { x: 19, y: 8 },
        { x: 24, y: 8 },
      ],
    ],
  },

  // TEMPLATE 5: 30x17 Omega Fortress (Apex)
  {
    id: 'tpl-omega-30x17',
    minChapter: 7,
    grid: [
      '##############################', // 0
      '#.......#............#.......#', // 1 (walls 8, 21)
      '#..===..#....====....#..===..#', // 2
      '#.......#............#.......#', // 3
      '#########..########..#########', // 4 (NW/NE sealed via (8,2), (21,2))
      '#............................#', // 5
      '#..===...#..........#...===..#', // 6 (glass 3..5, walls 9,20, glass 24..26)
      '#........#...====...#........#', // 7 (glass 13..16)
      '#............................#', // 8
      '#........#...====...#........#', // 9
      '#..===...#..........#...===..#', // 10
      '#............................#', // 11
      '######.##..########..###.#####', // 12 (openings 6, 9,10, 19,20, 24)
      '#.......#............#.......#', // 13
      '#..#....#....====....#.......#', // 14
      '#..#....#............#.......#', // 15 (spawn 1,15)
      '##############################', // 16
    ],
    spawn: { x: 1, y: 15 },
    extract: { x: 27, y: 15 },
    doors: [
      {
        idSuffix: 'nw',
        door: { x: 8, y: 2 },
        switchCandidates: [
          { x: 10, y: 1 },
          { x: 10, y: 15 },
          { x: 11, y: 6 },
        ],
        protectedSlots: [
          { x: 1, y: 1 },
          { x: 6, y: 1 },
          { x: 1, y: 3 },
          { x: 6, y: 3 },
        ],
        label: 'Apex West Bulkhead',
        switchLabel: 'West Bulkhead Relay',
      },
      {
        idSuffix: 'ne',
        door: { x: 21, y: 2 },
        switchCandidates: [
          { x: 19, y: 1 },
          { x: 19, y: 15 },
          { x: 18, y: 10 },
        ],
        protectedSlots: [
          { x: 23, y: 1 },
          { x: 28, y: 1 },
          { x: 23, y: 3 },
          { x: 28, y: 3 },
        ],
        label: 'Apex East Bulkhead',
        switchLabel: 'East Bulkhead Relay',
      },
    ],
    laserGates: [
      { x: 9, y: 8 },
      { x: 20, y: 8 },
      { x: 10, y: 4 },
      { x: 19, y: 12 },
    ],
    safeSlots: [
      { x: 10, y: 1 },
      { x: 19, y: 1 },
      { x: 14, y: 1 },
      { x: 10, y: 3 },
      { x: 19, y: 3 },
      { x: 11, y: 6 },
      { x: 18, y: 6 },
      { x: 11, y: 10 },
      { x: 18, y: 10 },
      { x: 1, y: 8 },
      { x: 28, y: 8 },
      { x: 10, y: 13 },
      { x: 19, y: 13 },
      { x: 10, y: 15 },
      { x: 19, y: 15 },
      { x: 14, y: 15 },
      { x: 23, y: 13 },
      { x: 27, y: 13 },
      { x: 23, y: 15 },
    ],
    allSlots: [
      { x: 1, y: 1 },
      { x: 6, y: 1 },
      { x: 1, y: 3 },
      { x: 6, y: 3 },
      { x: 23, y: 1 },
      { x: 28, y: 1 },
      { x: 23, y: 3 },
      { x: 28, y: 3 },
    ],
    cameras: [
      { x: 7, y: 5, baseAngleDeg: 90, sweepArcDeg: 115, rangeTiles: 5.8 },
      { x: 22, y: 5, baseAngleDeg: 90, sweepArcDeg: 115, rangeTiles: 5.8 },
      { x: 7, y: 11, baseAngleDeg: 270, sweepArcDeg: 115, rangeTiles: 5.8 },
      { x: 22, y: 11, baseAngleDeg: 270, sweepArcDeg: 115, rangeTiles: 5.8 },
      { x: 15, y: 5, baseAngleDeg: 0, sweepArcDeg: 110, rangeTiles: 5.5 },
      { x: 14, y: 11, baseAngleDeg: 180, sweepArcDeg: 110, rangeTiles: 5.5 },
    ],
    guardPaths: [
      [
        { x: 27, y: 5 },
        { x: 27, y: 11 },
        { x: 2, y: 11 },
        { x: 2, y: 5 },
      ],
      [
        { x: 2, y: 8 },
        { x: 8, y: 8 },
        { x: 8, y: 5 },
        { x: 2, y: 5 },
      ],
      [
        { x: 27, y: 8 },
        { x: 21, y: 8 },
        { x: 21, y: 11 },
        { x: 27, y: 11 },
      ],
      [
        { x: 19, y: 3 },
        { x: 10, y: 3 },
      ],
      [
        { x: 19, y: 13 },
        { x: 10, y: 13 },
      ],
      [
        { x: 18, y: 8 },
        { x: 11, y: 8 },
      ],
    ],
    researcherPaths: [
      [
        { x: 11, y: 1 },
        { x: 18, y: 1 },
      ],
      [
        { x: 12, y: 6 },
        { x: 17, y: 6 },
      ],
      [
        { x: 12, y: 10 },
        { x: 17, y: 10 },
      ],
      [
        { x: 11, y: 15 },
        { x: 18, y: 15 },
      ],
      [
        { x: 23, y: 14 },
        { x: 27, y: 14 },
      ],
    ],
  },
];

const TITLE_ADJECTIVES = [
  'Silent', 'Fractured', 'Phantom', 'Blackout', 'Cobalt', 'Glass', 'Velvet', 'Hollow',
  'Static', 'Crimson', 'Frozen', 'Inverted', 'Obsidian', 'Gilded', 'Severed', 'Pale',
  'Terminal', 'Ghost', 'Iron', 'Shattered', 'Sovereign', 'Null', 'Subzero', 'Radiant',
  'Broken', 'Apex', 'Cipher', 'Mirage', 'Vector', 'Ashen',
];

const TITLE_NOUNS = [
  'Handshake', 'Meridian', 'Cipher', 'Corridor', 'Override', 'Frequency', 'Archive',
  'Relay', 'Alibi', 'Lattice', 'Echo', 'Vault', 'Protocol', 'Beacon', 'Vector',
  'Containment', 'Signature', 'Horizon', 'Switchboard', 'Circuit', 'Dossier', 'Paradox',
  'Conduit', 'Spectrum', 'Sanctum', 'Lockdown', 'Telemetry', 'Keystone', 'Directive', 'Nexus',
];

const WING_NAMES = [
  'Sub-Level A', 'Cryo Manifold', 'Telemetry Wing', 'Cleanroom Array', 'Conduit Hub',
  'Archive Gallery', 'Sensor Concourse', 'Command Terrace', 'Buffer Deck', 'Core Ring',
];

const RESEARCHER_NAMES = [
  'Dr. Aris Thorne', 'Analyst Mira Sato', 'Specialist Kael Vance', 'Engineer Nora Reyes',
  'Director Elena Cross', 'Tech Julian Mercer', 'Dr. Talia Solis', 'Analyst Devon Lin',
  'Specialist Cora Vega', 'Engineer Roman Hale', 'Dr. Priya Nair', 'Analyst Owen Park',
  'Specialist Faye Quinn', 'Tech Lucas Novak', 'Dr. Hannah Cho', 'Analyst Mateo Silva',
];

const TACTICAL_TIPS = [
  'Press [5] Security Bypass to drop nearby camera sweeps for 6 seconds while decrypting terminals.',
  'Project a [1] Holo Decoy or [3] Distraction Beacon to pull sentries off narrow doorways.',
  'Use [2] Signal Scanner next to researchers—the true Decoy always leaks an anomalous harmonic.',
  'Wait for cycling laser gates to drop offline before dashing through with [4] Kinetic Boost.',
  'Orbit the 3D camera with Q/R or right-drag (1-finger drag on phones) to inspect corners safely.',
  'Switch to DRONE camera view [C] before entering central corridors to track overlapping patrols.',
  'Complete bonus shards and forensic logs with zero detections to earn a 3-star rating.',
];

function getDifficultyForIndex(index: number): Mission['difficulty'] {
  if (index <= 22) return 'NORMAL';
  if (index <= 48) return 'HARD';
  if (index <= 70) return 'EXPERT';
  if (index <= 90) return 'MASTER';
  return 'APEX';
}

function setGridChar(grid: string[], x: number, y: number, ch: string): void {
  const row = grid[y];
  grid[y] = row.slice(0, x) + ch + row.slice(x + 1);
}

function isSegmentClear(grid: string[], a: Pt, b: Pt): boolean {
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  if (dx !== 0 && dy !== 0) return false;
  let cx = a.x;
  let cy = a.y;
  while (true) {
    const ch = grid[cy]?.[cx];
    if (ch !== '.') return false;
    if (cx === b.x && cy === b.y) break;
    cx += dx;
    cy += dy;
  }
  return true;
}

function isPathClear(grid: string[], path: Pt[]): boolean {
  if (path.length === 0) return false;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    if (!isSegmentClear(grid, a, b)) return false;
  }
  return true;
}

function generateSingleMission(index: number): Mission {
  const rng = mulberry32(index * 7919 + 104729);
  const chapterIndex = Math.floor((index - 1) / 10); // 1..9
  const theme = SECTOR_THEMES[chapterIndex];
  const progress = (index - 11) / 89; // 0..1

  const eligibleTemplates = TEMPLATES.filter((t) => t.minChapter <= chapterIndex);
  // Bias toward newer/larger templates as chapter advances while keeping variety
  const tplPool =
    eligibleTemplates.length >= 2 && rng() < 0.7
      ? eligibleTemplates.slice(-Math.min(3, eligibleTemplates.length))
      : eligibleTemplates;
  const tpl = tplPool[Math.floor(rng() * tplPool.length)];

  const grid = [...tpl.grid];
  const used = new Set<string>([ptKey(tpl.spawn), ptKey(tpl.extract)]);

  // Stamp extraction pad
  setGridChar(grid, tpl.extract.x, tpl.extract.y, 'E');

  const interactables: MapInteractable[] = [];
  const objectives: Omit<Objective, 'currentCount' | 'completed'>[] = [];
  const prefix = `${index}`;

  // Determine complexity knobs
  const useDoorsCount = Math.min(
    tpl.doors.length,
    index >= 50 || (tpl.doors.length > 1 && index % 3 === 0) ? 2 : 1
  );
  const chosenDoors = tpl.doors.slice(0, useDoorsCount);

  const hasLasers = index >= 14 && (index % 2 === 0 || index >= 35);
  const isDynamicLaser = hasLasers && (index % 3 !== 0 || index >= 60);
  const dynamicCycleSec = isDynamicLaser
    ? Number(Math.max(5.8, 10.2 - progress * 4.2).toFixed(1))
    : undefined;

  // Stamp lasers (avoid laser tiles that block a guard patrol or doorway)
  let laserCount = 0;
  if (hasLasers && tpl.laserGates.length > 0) {
    const maxLasers = Math.min(tpl.laserGates.length, index >= 70 ? 3 : index >= 35 ? 2 : 1);
    for (let i = 0; i < maxLasers; i++) {
      const lp = tpl.laserGates[i];
      if (!used.has(ptKey(lp))) {
        setGridChar(grid, lp.x, lp.y, 'L');
        laserCount++;
      }
    }
  }

  // Stamp doors & collect protected slots (unavailable for switches)
  const protectedSet = new Set<string>();
  for (const d of chosenDoors) {
    setGridChar(grid, d.door.x, d.door.y, 'D');
    used.add(ptKey(d.door));
    for (const ps of d.protectedSlots) protectedSet.add(ptKey(ps));
  }
  // Open any unused template door tile into a clear archway so wing slots remain reachable
  for (let i = useDoorsCount; i < tpl.doors.length; i++) {
    const unusedDoor = tpl.doors[i].door;
    if (grid[unusedDoor.y]?.[unusedDoor.x] === '#') {
      setGridChar(grid, unusedDoor.x, unusedDoor.y, '.');
    }
  }

  // Build available safe slots (not used, not protected, not on camera later)
  const cameraCount = Math.min(
    tpl.cameras.length,
    Math.round(2 + progress * 4)
  );
  const chosenCameras = shuffle(tpl.cameras, rng).slice(0, cameraCount);
  const cameraSet = new Set(chosenCameras.map((c) => ptKey(c)));

  const takeSlot = (pool: Pt[], avoidProtected = false): Pt | null => {
    for (const p of pool) {
      const k = ptKey(p);
      if (used.has(k) || cameraSet.has(k)) continue;
      if (avoidProtected && protectedSet.has(k)) continue;
      if (grid[p.y]?.[p.x] !== '.') continue;
      used.add(k);
      return p;
    }
    return null;
  };

  const safePool = shuffle(tpl.safeSlots, rng);
  const wingPool = shuffle(tpl.allSlots, rng);
  const combinedPool = [...wingPool, ...safePool];

  // 1. Place door switches (strictly outside protectedSet!)
  const placedSwitches: MapInteractable[] = [];
  for (const d of chosenDoors) {
    const swPos =
      takeSlot(shuffle(d.switchCandidates, rng), true) ?? takeSlot(safePool, true);
    if (swPos) {
      const swId = `sw-${prefix}-${d.idSuffix}`;
      const doorId = `door-${prefix}-${d.idSuffix}`;
      const sw: MapInteractable = {
        id: swId,
        type: 'switch',
        x: swPos.x,
        y: swPos.y,
        label: d.switchLabel,
        linkedId: doorId,
      };
      interactables.push(sw);
      placedSwitches.push(sw);
      interactables.push({
        id: doorId,
        type: 'door',
        x: d.door.x,
        y: d.door.y,
        label: d.label,
        requiresSwitchId: swId,
      });
    } else {
      // Fallback: leave doorway open as floor so it's never locked permanently
      setGridChar(grid, d.door.x, d.door.y, '.');
    }
  }

  // 2. If static lasers exist, place a mandatory laser breaker switch in safePool
  if (laserCount > 0 && !isDynamicLaser) {
    const lswPos = takeSlot(safePool, true);
    if (lswPos) {
      const lsw: MapInteractable = {
        id: `sw-${prefix}-laser`,
        type: 'switch',
        x: lswPos.x,
        y: lswPos.y,
        label: 'Laser Grid Breaker',
        linkedId: `laser-grid-${prefix}`,
      };
      interactables.push(lsw);
      placedSwitches.push(lsw);
    } else {
      // Remove lasers if no safe breaker slot existed
      for (const lp of tpl.laserGates) {
        if (grid[lp.y][lp.x] === 'L') setGridChar(grid, lp.x, lp.y, '.');
      }
      laserCount = 0;
    }
  }

  if (placedSwitches.length === 1) {
    objectives.push({
      id: `obj-${prefix}-sw`,
      title: `Activate ${placedSwitches[0].label}`,
      description: `Toggle the ${placedSwitches[0].label} to bypass security barriers.`,
      type: 'switch',
      primary: true,
      targetId: placedSwitches[0].id,
      requiredCount: 1,
    });
  } else if (placedSwitches.length > 1) {
    objectives.push({
      id: `obj-${prefix}-sw`,
      title: `Flip ${placedSwitches.length} Override Switches`,
      description: 'Disable the sector lock relays and power breakers.',
      type: 'switch',
      primary: true,
      requiredCount: placedSwitches.length,
    });
  }

  // 3. Primary puzzle terminals (escalating count 1..3 and nodeCount 4..6)
  const puzzleNodeCount = index >= 61 ? 6 : index >= 31 ? 5 : 4;
  const targetPuzzles = index >= 80 ? 3 : index >= 40 ? 2 : index % 2 === 1 ? 2 : 1;
  const placedPuzzles: MapInteractable[] = [];
  for (let i = 0; i < targetPuzzles; i++) {
    const pos = takeSlot(combinedPool);
    if (!pos) break;
    const pType = (index + i) % 2 === 0 ? 'cipher' : 'circuit';
    const item: MapInteractable = {
      id: `puz-${prefix}-${i + 1}`,
      type: 'puzzle_terminal',
      x: pos.x,
      y: pos.y,
      label: pType === 'cipher' ? `Cipher Core 0${i + 1}` : `Relay Matrix 0${i + 1}`,
      puzzleType: pType,
      nodeCount: puzzleNodeCount,
    };
    interactables.push(item);
    placedPuzzles.push(item);
  }
  if (placedPuzzles.length === 1) {
    objectives.push({
      id: `obj-${prefix}-puz`,
      title: `Decrypt ${placedPuzzles[0].label}`,
      description: `Solve the ${puzzleNodeCount}-node ${placedPuzzles[0].puzzleType} lock.`,
      type: 'puzzle',
      primary: true,
      targetId: placedPuzzles[0].id,
      requiredCount: 1,
    });
  } else if (placedPuzzles.length > 1) {
    objectives.push({
      id: `obj-${prefix}-puz`,
      title: `Decrypt ${placedPuzzles.length} Security Cores`,
      description: `Complete all ${placedPuzzles.length} (${puzzleNodeCount}-node) terminal locks.`,
      type: 'puzzle',
      primary: true,
      requiredCount: placedPuzzles.length,
    });
  }

  // 4. Primary terminals (1..3)
  const targetTerminals = index >= 70 ? 3 : index >= 25 ? 2 : 1;
  const placedTerminals: MapInteractable[] = [];
  for (let i = 0; i < targetTerminals; i++) {
    const pos = takeSlot(combinedPool);
    if (!pos) break;
    const item: MapInteractable = {
      id: `term-${prefix}-${i + 1}`,
      type: 'terminal',
      x: pos.x,
      y: pos.y,
      label: `Data Uplink 0${i + 1}`,
    };
    interactables.push(item);
    placedTerminals.push(item);
  }
  if (placedTerminals.length === 1) {
    objectives.push({
      id: `obj-${prefix}-term`,
      title: `Sync ${placedTerminals[0].label}`,
      description: 'Extract authentication keys from the Data Uplink.',
      type: 'terminal',
      primary: true,
      targetId: placedTerminals[0].id,
      requiredCount: 1,
    });
  } else if (placedTerminals.length > 1) {
    objectives.push({
      id: `obj-${prefix}-term`,
      title: `Sync ${placedTerminals.length} Data Uplinks`,
      description: 'Link with all primary uplink terminals across the sector.',
      type: 'terminal',
      primary: true,
      requiredCount: placedTerminals.length,
    });
  }

  // 5. Primary fragments (on higher missions / alternating missions)
  const targetFragments = index >= 60 ? 2 : index % 2 === 0 ? 1 : 0;
  const placedFragments: MapInteractable[] = [];
  for (let i = 0; i < targetFragments; i++) {
    const pos = takeSlot(combinedPool);
    if (!pos) break;
    const item: MapInteractable = {
      id: `frag-${prefix}-${i + 1}`,
      type: 'fragment',
      x: pos.x,
      y: pos.y,
      label: `Vault Shard ${String.fromCharCode(65 + i)}`,
    };
    interactables.push(item);
    placedFragments.push(item);
  }
  if (placedFragments.length === 1) {
    objectives.push({
      id: `obj-${prefix}-frag`,
      title: `Recover ${placedFragments[0].label}`,
      description: 'Retrieve the encrypted Vault Shard.',
      type: 'fragment',
      primary: true,
      targetId: placedFragments[0].id,
      requiredCount: 1,
    });
  } else if (placedFragments.length > 1) {
    objectives.push({
      id: `obj-${prefix}-frag`,
      title: `Recover ${placedFragments.length} Vault Shards`,
      description: 'Collect all encrypted data shards inside the facility.',
      type: 'fragment',
      primary: true,
      requiredCount: placedFragments.length,
    });
  }

  // 6. Social Deception (researchers + 1 Decoy)
  const hasSocialDeception =
    index >= 95 ||
    (chapterIndex >= 7 && index % 5 !== 0) ||
    (chapterIndex >= 4 && index % 2 === 0) ||
    (chapterIndex < 4 && index % 3 === 0);

  const npcs: NPC[] = [];
  let decoyName = '';
  if (hasSocialDeception) {
    const validResPaths = tpl.researcherPaths.filter((p) => isPathClear(grid, p));
    const resCount = Math.min(
      validResPaths.length,
      index >= 80 ? 5 : index >= 45 ? 4 : 3
    );
    if (resCount >= 2) {
      const names = shuffle(RESEARCHER_NAMES, rng).slice(0, resCount);
      const decoyIdx = Math.floor(rng() * resCount);
      decoyName = names[decoyIdx];
      const offsetHz = 28 + (index % 37) * 2;
      const pickedPaths = shuffle(validResPaths, rng).slice(0, resCount);

      for (let i = 0; i < resCount; i++) {
        const isDecoy = i === decoyIdx;
        const path = pickedPaths[i];
        const statement = isDecoy
          ? 'The network diagnostics are purely automated noise. Move along to the terminals.'
          : i === (decoyIdx + 1) % resCount
          ? `My handheld meter logged a +${offsetHz} Hz spoofed burst right after ${decoyName} passed.`
          : `I remained at my station all cycle. Cross-check the forensic terminal log if you need verification.`;

        npcs.push({
          id: `npc-${prefix}-${i + 1}`,
          name: names[i],
          kind: 'RESEARCHER',
          isDecoy,
          x: path[0].x,
          y: path[0].y,
          patrolPath: path,
          visionRange: 0,
          visionAngleDeg: 0,
          speed: isDecoy ? 1.85 : 1.4,
          clueStatement: statement,
          suspiciousBehavior: isDecoy
            ? `Broadcasting unauthorized +${offsetHz} Hz decoy scrambler offset.`
            : undefined,
          state: 'PATROL',
        });
      }

      objectives.push({
        id: `obj-${prefix}-decoy`,
        title: 'Unmask the Covert Decoy',
        description: 'Scan personnel with [2] and accuse the impostor in Tactical Report.',
        type: 'identify_decoy',
        primary: true,
        requiredCount: 1,
      });

      // Secondary forensic clue pointing accurately to decoyName
      const cluePos = takeSlot(combinedPool);
      if (cluePos) {
        const clueId = `clue-${prefix}-1`;
        interactables.push({
          id: clueId,
          type: 'clue',
          x: cluePos.x,
          y: cluePos.y,
          label: 'Forensic Telemetry Log',
          clueText: `Duplicate badge handshake & +${offsetHz} Hz interference traced directly to ${decoyName}.`,
          isSecondary: true,
        });
        objectives.push({
          id: `obj-${prefix}-clue`,
          title: 'Inspect Forensic Log',
          description: 'Review the optional telemetry log for decoy evidence.',
          type: 'terminal',
          primary: false,
          targetId: clueId,
          requiredCount: 1,
        });
      }
    }
  }

  // 7. Optional bonus shard (only if no secondary clue was placed, or always on late chapters)
  const bonusPos = takeSlot(combinedPool);
  if (bonusPos && (!decoyName || index % 2 === 1)) {
    const bonusId = `bonus-${prefix}-1`;
    interactables.push({
      id: bonusId,
      type: 'fragment',
      x: bonusPos.x,
      y: bonusPos.y,
      label: 'Classified Intel Shard',
      isSecondary: true,
    });
    objectives.push({
      id: `obj-${prefix}-bonus`,
      title: 'Recover Intel Shard',
      description: 'Collect the optional classified intel shard for bonus XP.',
      type: 'fragment',
      primary: false,
      targetId: bonusId,
      requiredCount: 1,
    });
  }

  // 8. Extraction interactable & objective
  const extId = `ext-${prefix}`;
  interactables.push({
    id: extId,
    type: 'extract',
    x: tpl.extract.x,
    y: tpl.extract.y,
    label: 'Extraction Pad',
  });
  objectives.push({
    id: `obj-${prefix}-ext`,
    title: 'Extract Safely',
    description: 'Reach the Extraction Pad after finishing all primary objectives.',
    type: 'extract',
    primary: true,
    targetId: extId,
    requiredCount: 1,
  });

  // 9. Guards (strictly clear orthogonal paths)
  const validGuardPaths = tpl.guardPaths.filter((p) => isPathClear(grid, p));
  const desiredGuards = Math.min(
    validGuardPaths.length,
    Math.max(2, Math.round(2 + progress * 4))
  );
  const pickedGuardPaths = shuffle(validGuardPaths, rng).slice(0, desiredGuards);
  const guardSpeed = Number((2.5 + progress * 1.15).toFixed(2));
  const guardVision = Number((4.8 + progress * 1.25).toFixed(2));
  const guardFov = Math.round(64 + progress * 14);

  pickedGuardPaths.forEach((rawPath, gi) => {
    // Rotate starting waypoint deterministically so guards don't clump
    const rot = (index + gi) % rawPath.length;
    const path = [...rawPath.slice(rot), ...rawPath.slice(0, rot)];
    npcs.push({
      id: `guard-${prefix}-${gi + 1}`,
      name: `Sentry ${theme.roman}-${gi + 1}`,
      kind: 'GUARD',
      isDecoy: false,
      x: path[0].x,
      y: path[0].y,
      patrolPath: path,
      visionRange: guardVision,
      visionAngleDeg: guardFov,
      speed: guardSpeed,
      clueStatement: '',
      state: 'PATROL',
    });
  });

  // 10. Cameras
  const cameras: SecurityCameraDef[] = chosenCameras.map((c, ci) => ({
    id: `cam-${prefix}-${ci + 1}`,
    x: c.x,
    y: c.y,
    baseAngleDeg: c.baseAngleDeg,
    sweepArcDeg: Math.max(70, Math.min(125, c.sweepArcDeg)),
    sweepSpeed: Number((0.95 + progress * 0.7 + (ci % 3) * 0.08).toFixed(2)),
    rangeTiles: Number(Math.min(6.2, c.rangeTiles + progress * 0.4).toFixed(2)),
  }));

  // 11. Naming, narrative, rewards
  const adj = TITLE_ADJECTIVES[(index * 7 + chapterIndex * 3) % TITLE_ADJECTIVES.length];
  const noun = TITLE_NOUNS[(index * 11 + chapterIndex * 5) % TITLE_NOUNS.length];
  const title = index === 100 ? 'Omega Zero Protocol' : `${adj} ${noun}`;
  const wing = WING_NAMES[(index - 1) % WING_NAMES.length];
  const code = `OP-${String(index).padStart(index >= 100 ? 3 : 2, '0')}`;
  const xpReward = Math.round(280 + progress * 1120); // 280 -> 1400
  const bonusXpReward = Math.round(90 + progress * 410); // 90 -> 500
  const timeLimitSec = Math.round(260 + (objectives.length - 3) * 28 - progress * 35);

  const laserNote =
    laserCount > 0
      ? isDynamicLaser
        ? ` Cycling laser barriers shift every ${dynamicCycleSec}s.`
        : ' Disable the static laser grid breaker before crossing red emitters.'
      : '';
  const decoyNote = decoyName
    ? ' Intelligence flags a covert Decoy operating among sector staff—scan and expose them before extracting.'
    : '';

  return {
    id: `mission-${String(index).padStart(2, '0')}`,
    index,
    code,
    title,
    sector: `Sector ${theme.roman} · ${theme.name} — ${wing}`,
    chapterIndex,
    difficulty: getDifficultyForIndex(index),
    briefing:
      index === 100
        ? `Final Apex directive inside ${theme.name}. Breach twin fortified bulkheads, solve 6-node directorate ciphers, evade ${desiredGuards} Apex sentries and ${cameras.length} interlocking cameras, unmask the covert Decoy, and extract with the master protocol.`
        : `Infiltrate ${theme.name} (${wing}). Complete ${objectives.filter((o) => o.primary && o.type !== 'extract').length} primary directives while evading ${desiredGuards} patrol sentries and ${cameras.length} optical cameras.${laserNote}${decoyNote}`,
    tacticalTip: TACTICAL_TIPS[index % TACTICAL_TIPS.length],
    timeLimitSec: Math.max(180, Math.min(480, timeLimitSec)),
    dynamicCycleSec,
    xpReward,
    bonusXpReward,
    tileGrid: grid,
    spawn: { ...tpl.spawn },
    interactables,
    cameras,
    npcs,
    objectives,
    hasSocialDeception: Boolean(decoyName),
  };
}

export function generateExtendedCampaignMissions(): Mission[] {
  const list: Mission[] = [];
  for (let i = 11; i <= 100; i++) {
    list.push(generateSingleMission(i));
  }
  return list;
}

export interface SecurityTierConfig {
  id: SecurityTier;
  label: string;
  tagline: string;
  badgeClass: string;
  camerasBonus: number;
  guardSpeedMult: number;
  guardVisionMult: number;
  camSpeedMult: number;
  camRangeBonus: number;
  extraGuards: number;
  laserCycleSec: number;
  timeMult: number;
  baseCamerasTotal: number;
  tasksPerPlayer: number;
  sweepIntervalSec: number;
  sweepDurationSec: number;
  sweepAlertPenalty: number;
  passiveAlertPerMin: number;
  maxDecoys: number;
  requiresPuzzleOnTask: boolean;
}

export const SECURITY_TIER_CONFIGS: Record<SecurityTier, SecurityTierConfig> = {
  HIGH_SEC: {
    id: 'HIGH_SEC',
    label: 'High-Sec',
    tagline: 'Dense optical sweeps & active alert tracking',
    badgeClass: 'text-amber-300 border-amber-500/40 bg-amber-500/10',
    camerasBonus: 2,
    guardSpeedMult: 1.12,
    guardVisionMult: 1.1,
    camSpeedMult: 1.2,
    camRangeBonus: 0.4,
    extraGuards: 1,
    laserCycleSec: 7.5,
    timeMult: 0.92,
    baseCamerasTotal: 8,
    tasksPerPlayer: 2.5,
    sweepIntervalSec: 32,
    sweepDurationSec: 9,
    sweepAlertPenalty: 16,
    passiveAlertPerMin: 8,
    maxDecoys: 1,
    requiresPuzzleOnTask: false,
  },
  BLACK_SITE: {
    id: 'BLACK_SITE',
    label: 'Black-Site',
    tagline: 'Encrypted cipher tasks & overlapping camera grids',
    badgeClass: 'text-orange-300 border-orange-500/40 bg-orange-500/10',
    camerasBonus: 3,
    guardSpeedMult: 1.2,
    guardVisionMult: 1.16,
    camSpeedMult: 1.32,
    camRangeBonus: 0.65,
    extraGuards: 1,
    laserCycleSec: 6.5,
    timeMult: 0.85,
    baseCamerasTotal: 12,
    tasksPerPlayer: 3,
    sweepIntervalSec: 26,
    sweepDurationSec: 10,
    sweepAlertPenalty: 22,
    passiveAlertPerMin: 12,
    maxDecoys: 1,
    requiresPuzzleOnTask: true,
  },
  LOCKDOWN: {
    id: 'LOCKDOWN',
    label: 'Lockdown',
    tagline: 'Rapid radar sweeps, heavy drones, up to 2 Decoys',
    badgeClass: 'text-rose-300 border-rose-500/40 bg-rose-500/10',
    camerasBonus: 4,
    guardSpeedMult: 1.26,
    guardVisionMult: 1.22,
    camSpeedMult: 1.45,
    camRangeBonus: 0.85,
    extraGuards: 2,
    laserCycleSec: 6.0,
    timeMult: 0.78,
    baseCamerasTotal: 16,
    tasksPerPlayer: 3.5,
    sweepIntervalSec: 22,
    sweepDurationSec: 11,
    sweepAlertPenalty: 26,
    passiveAlertPerMin: 16,
    maxDecoys: 2,
    requiresPuzzleOnTask: true,
  },
  APEX: {
    id: 'APEX',
    label: 'Apex Zero',
    tagline: 'Maximum surveillance saturation & lethal alert rate',
    badgeClass: 'text-red-300 border-red-500/50 bg-red-500/15',
    camerasBonus: 5,
    guardSpeedMult: 1.32,
    guardVisionMult: 1.28,
    camSpeedMult: 1.58,
    camRangeBonus: 1.0,
    extraGuards: 2,
    laserCycleSec: 5.4,
    timeMult: 0.72,
    baseCamerasTotal: 20,
    tasksPerPlayer: 4,
    sweepIntervalSec: 18,
    sweepDurationSec: 11,
    sweepAlertPenalty: 32,
    passiveAlertPerMin: 20,
    maxDecoys: 2,
    requiresPuzzleOnTask: true,
  },
};

function isOpaqueTileForSpawnCheck(grid: string[], tx: number, ty: number): boolean {
  const row = grid[ty];
  if (!row || tx < 0 || tx >= row.length) return true;
  const ch = row[tx];
  return ch === '#' || ch === '=' || ch === 'D';
}

function hasTileLineOfSight(
  grid: string[],
  ox: number,
  oy: number,
  tx: number,
  ty: number
): boolean {
  const dx = tx - ox;
  const dy = ty - oy;
  const dist = Math.hypot(dx, dy);
  const originTileX = Math.floor(ox);
  const originTileY = Math.floor(oy);
  const steps = Math.max(8, Math.ceil(dist * 6));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const tileX = Math.floor(ox + dx * t);
    const tileY = Math.floor(oy + dy * t);
    if (tileX === originTileX && tileY === originTileY) continue;
    if (isOpaqueTileForSpawnCheck(grid, tileX, tileY)) return false;
  }
  return true;
}

function cameraSeesSpawn(
  grid: string[],
  spawn: Pt,
  cam: Pick<SecurityCameraDef, 'x' | 'y' | 'baseAngleDeg' | 'sweepArcDeg' | 'rangeTiles'>
): boolean {
  const ox = cam.x + 0.5;
  const oy = cam.y + 0.5;
  const sx = spawn.x + 0.5;
  const sy = spawn.y + 0.5;
  if (Math.hypot(sx - ox, sy - oy) > cam.rangeTiles) return false;
  const angleToSpawn = Math.atan2(sy - oy, sx - ox);
  const baseRad = (cam.baseAngleDeg * Math.PI) / 180;
  // Camera sweeps baseAngle +/- sweepArc/2 with its ~42deg half-cone envelope
  const maxHalfRad = ((cam.sweepArcDeg / 2 + 24) * Math.PI) / 180;
  const diff = Math.abs(Math.atan2(Math.sin(angleToSpawn - baseRad), Math.cos(angleToSpawn - baseRad)));
  if (diff > maxHalfRad) return false;
  return hasTileLineOfSight(grid, ox, oy, sx, sy);
}

function guardPathSeesSpawn(
  grid: string[],
  spawn: Pt,
  path: readonly Pt[],
  visionRange: number,
  visionAngleDeg: number
): boolean {
  if (path.length === 0) return false;
  const sx = spawn.x + 0.5;
  const sy = spawn.y + 0.5;
  const halfFovRad = ((visionAngleDeg * Math.PI) / 180) / 2;

  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    const segDx = b.x - a.x;
    const segDy = b.y - a.y;
    const segLen = Math.hypot(segDx, segDy);
    const dirRad = segLen > 0.001 ? Math.atan2(segDy, segDx) : 0;
    const samples = Math.max(1, Math.ceil(segLen / 0.25));

    for (let s = 0; s <= samples; s++) {
      const t = segLen > 0.001 ? s / samples : 0;
      const gx = a.x + 0.5 + segDx * t;
      const gy = a.y + 0.5 + segDy * t;
      const dx = sx - gx;
      const dy = sy - gy;
      const dist = Math.hypot(dx, dy);
      if (dist > visionRange) continue;
      if (dist < 0.05) return true;
      const angleToSpawn = Math.atan2(dy, dx);
      const diff = Math.abs(Math.atan2(Math.sin(angleToSpawn - dirRad), Math.cos(angleToSpawn - dirRad)));
      if (diff <= halfFovRad && hasTileLineOfSight(grid, gx, gy, sx, sy)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Produces a hardened, high-surveillance 3D mission variant for multiplayer
 * infiltration & squad practice without mutating the base campaign mission.
 */
export function createMultiplayerMissionVariant(
  base: Mission,
  tier: SecurityTier = 'BLACK_SITE'
): Mission {
  const cfg = SECURITY_TIER_CONFIGS[tier];
  const grid = base.tileGrid;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 24;

  const occupied = new Set<string>([ptKey(base.spawn)]);
  base.interactables.forEach((i) => occupied.add(ptKey(i)));
  base.cameras.forEach((c) => occupied.add(ptKey(c)));

  const cameras: SecurityCameraDef[] = base.cameras.map((c) => {
    const boosted: SecurityCameraDef = {
      ...c,
      sweepSpeed: Number(Math.min(2.4, c.sweepSpeed * cfg.camSpeedMult).toFixed(2)),
      rangeTiles: Number(Math.min(7.2, c.rangeTiles + cfg.camRangeBonus).toFixed(2)),
      sweepArcDeg: Math.min(130, Math.round(c.sweepArcDeg + 12)),
    };
    if (cameraSeesSpawn(grid, base.spawn, boosted)) {
      return {
        ...c,
        sweepSpeed: boosted.sweepSpeed,
      };
    }
    return boosted;
  });

  // Add extra cameras strictly on safe central '.' tiles far from spawn
  const candidateCams: Pt[] = [];
  for (let y = 2; y < rows - 2; y += 2) {
    for (let x = 4; x < cols - 2; x += 4) {
      if (grid[y]?.[x] !== '.') continue;
      if (occupied.has(`${x},${y}`)) continue;
      // Keep generous distance from spawn foyer
      if (Math.hypot(x - base.spawn.x, y - base.spawn.y) < 7.5) continue;
      // Keep away from interactables directly so cameras don't camp them permanently
      const nearItem = base.interactables.some(
        (i) => i.type !== 'door' && Math.hypot(i.x - x, i.y - y) < 2.2
      );
      if (nearItem) continue;
      candidateCams.push({ x, y });
    }
  }

  let added = 0;
  for (let i = 0; i < candidateCams.length && added < cfg.camerasBonus; i++) {
    const pt = candidateCams[(i * 3) % candidateCams.length];
    if (occupied.has(ptKey(pt))) continue;
    const candidateCam: SecurityCameraDef = {
      id: `${base.id}-mp-cam-${added + 1}`,
      x: pt.x,
      y: pt.y,
      baseAngleDeg: (added * 90 + 45) % 360,
      sweepArcDeg: 110,
      sweepSpeed: Number((1.35 * cfg.camSpeedMult).toFixed(2)),
      rangeTiles: Number(Math.min(6.6, 5.0 + cfg.camRangeBonus).toFixed(2)),
    };
    if (cameraSeesSpawn(grid, base.spawn, candidateCam)) continue;
    occupied.add(ptKey(pt));
    cameras.push(candidateCam);
    added++;
  }

  // Upgrade existing guards and duplicate counter-phase sentries along verified patrols
  const baseGuardSightById = new Map<string, { visionRange: number; visionAngleDeg: number }>();
  const npcs: NPC[] = base.npcs.map((n) => {
    if (n.kind !== 'GUARD') return { ...n, patrolPath: n.patrolPath.map((p) => ({ ...p })) };
    baseGuardSightById.set(n.id, {
      visionRange: n.visionRange,
      visionAngleDeg: n.visionAngleDeg,
    });
    const boostedRange = Number(Math.min(7.2, n.visionRange * cfg.guardVisionMult).toFixed(2));
    const boostedAngle = Math.min(90, Math.round(n.visionAngleDeg + 8));
    const boostedUnsafe = guardPathSeesSpawn(grid, base.spawn, n.patrolPath, boostedRange, boostedAngle);
    return {
      ...n,
      speed: Number(Math.min(4.6, n.speed * cfg.guardSpeedMult).toFixed(2)),
      visionRange: boostedUnsafe ? n.visionRange : boostedRange,
      visionAngleDeg: boostedUnsafe ? n.visionAngleDeg : boostedAngle,
      patrolPath: n.patrolPath.map((p) => ({ ...p })),
    };
  });

  const existingGuards = npcs.filter((n) => n.kind === 'GUARD' && n.patrolPath.length >= 2);
  for (let i = 0; i < cfg.extraGuards && existingGuards.length > 0; i++) {
    const src = existingGuards[i % existingGuards.length];
    const baseSight = baseGuardSightById.get(src.id) ?? {
      visionRange: src.visionRange,
      visionAngleDeg: src.visionAngleDeg,
    };
    const reversed = [...src.patrolPath].reverse();
    const revShift = Math.max(1, Math.floor(reversed.length / 2));
    const reversedShifted = [...reversed.slice(revShift), ...reversed.slice(0, revShift)];

    const fwdShift = Math.max(1, Math.floor(src.patrolPath.length / 2));
    const forwardShifted = [...src.patrolPath.slice(fwdShift), ...src.patrolPath.slice(0, fwdShift)];

    let chosenPath: Pt[] | null = null;
    let chosenRange = src.visionRange;
    let chosenAngle = src.visionAngleDeg;

    if (!guardPathSeesSpawn(grid, base.spawn, reversedShifted, src.visionRange, src.visionAngleDeg)) {
      chosenPath = reversedShifted;
    } else if (!guardPathSeesSpawn(grid, base.spawn, forwardShifted, src.visionRange, src.visionAngleDeg)) {
      chosenPath = forwardShifted;
    } else if (!guardPathSeesSpawn(grid, base.spawn, forwardShifted, baseSight.visionRange, baseSight.visionAngleDeg)) {
      chosenPath = forwardShifted;
      chosenRange = baseSight.visionRange;
      chosenAngle = baseSight.visionAngleDeg;
    }

    if (!chosenPath) continue;

    npcs.push({
      ...src,
      id: `${src.id}-mp-extra-${i + 1}`,
      name: `${cfg.label} Drone ${i + 1}`,
      x: chosenPath[0].x,
      y: chosenPath[0].y,
      visionRange: chosenRange,
      visionAngleDeg: chosenAngle,
      patrolPath: chosenPath.map((p) => ({ ...p })),
      speed: Number(Math.min(4.8, src.speed * 1.06).toFixed(2)),
    });
  }

  const hasAnyLaser = grid.some((r) => r.includes('L'));
  const puzzleNodeBump = tier === 'APEX' || tier === 'LOCKDOWN' ? 6 : 5;

  return {
    ...base,
    id: `${base.id}-mp-${tier.toLowerCase()}`,
    code: `MP-${cfg.label.toUpperCase()}`,
    title: `${base.title} [${cfg.label}]`,
    difficulty: tier === 'APEX' ? 'APEX' : tier === 'LOCKDOWN' ? 'MASTER' : 'EXPERT',
    timeLimitSec: base.timeLimitSec
      ? Math.max(140, Math.round(base.timeLimitSec * cfg.timeMult))
      : 210,
    dynamicCycleSec:
      hasAnyLaser && base.dynamicCycleSec
        ? Math.min(base.dynamicCycleSec, cfg.laserCycleSec)
        : base.dynamicCycleSec,
    interactables: base.interactables.map((item) =>
      item.type === 'puzzle_terminal'
        ? { ...item, nodeCount: Math.max(item.nodeCount ?? 4, puzzleNodeBump) }
        : { ...item }
    ),
    cameras,
    npcs,
    objectives: base.objectives.map((o) => ({ ...o })),
    isMultiplayerVariant: true,
    securityTier: tier,
  };
}
