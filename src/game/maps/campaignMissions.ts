import { Achievement, Mission } from '../../types/game';
import { generateAllUniqueCampaignMissions } from './roomGenerator';

/**
 * 100 genuinely unique, single-player, zero-decoy infiltration missions.
 * Larger compounds automatically spawn Hunter, Sweeper, and Scout bot classes.
 */
export const CAMPAIGN_MISSIONS: Mission[] = generateAllUniqueCampaignMissions(100);

export const ACHIEVEMENTS_CATALOG: Achievement[] = [
  { id: 'ach-first-contact', title: 'First Signal', description: 'Complete Mission 01: First Contact.', icon: 'Shield', requirement: 'Complete OP-01', reward: 50 },
  { id: 'ach-ghost-run', title: 'Zero Trace', description: 'Complete any mission with 0 detections.', icon: 'EyeOff', requirement: '0 detections in a mission', reward: 100 },
  { id: 'ach-puzzle-master', title: 'Circuit Breaker', description: 'Decrypt a logic puzzle terminal.', icon: 'Cpu', requirement: 'Solve any terminal puzzle', reward: 75 },
  { id: 'ach-halfway', title: 'Deep Cover', description: 'Complete 5 campaign missions.', icon: 'Layers', requirement: '5 missions cleared', reward: 150 },
  { id: 'ach-shadow-protocol', title: 'Shadow Protocol', description: 'Complete 10 campaign missions.', icon: 'Award', requirement: '10 missions cleared', reward: 350 },
  { id: 'ach-veteran-25', title: 'Quartermaster', description: 'Clear 25 campaign missions across unique sectors.', icon: 'Shield', requirement: '25 missions cleared', reward: 500 },
  { id: 'ach-master-50', title: 'Ghost of Meridian', description: 'Clear 50 campaign missions across Sectors I–V.', icon: 'Award', requirement: '50 missions cleared', reward: 900 },
  { id: 'ach-phantom-75', title: 'Cipher Sovereign', description: 'Clear 75 campaign missions.', icon: 'Crosshair', requirement: '75 missions cleared', reward: 1400 },
  { id: 'ach-centurion-100', title: 'Omega Centurion', description: 'Complete all 100 unique missions including OP-100.', icon: 'Award', requirement: '100 missions cleared', reward: 2500 },
  { id: 'ach-hard-mode', title: 'Black Ops Standard', description: 'Clear any mission on HARD difficulty.', icon: 'Crosshair', requirement: 'Win on HARD', reward: 150 },
  { id: 'ach-large-op', title: 'Compound Tactician', description: 'Clear a large room compound featuring specialized bots.', icon: 'Compass', requirement: 'Clear any Large Room op', reward: 180 },
];
