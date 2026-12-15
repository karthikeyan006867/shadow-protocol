import { Gadget } from '../../types/game';

export const GADGETS: Gadget[] = [
  {
    id: 'HOLO_DECOY',
    name: 'Holo Decoy',
    hotkey: '1',
    description: 'Projects a holographic operative signature at your position to lure nearby patrols.',
    cooldownSec: 14,
    durationSec: 6,
    rangeTiles: 7,
  },
  {
    id: 'SIGNAL_SCANNER',
    name: 'Signal Scanner',
    hotkey: '2',
    description: 'Pulses facility frequencies to highlight camera sweeps and detect NPC Decoy tampering.',
    cooldownSec: 10,
    durationSec: 5,
    rangeTiles: 8,
  },
  {
    id: 'DISTRACTION_BEACON',
    name: 'Distraction Beacon',
    hotkey: '3',
    description: 'Deploys an acoustic relay pulse ahead of you, drawing patrols away from corridors.',
    cooldownSec: 12,
    durationSec: 5,
    rangeTiles: 7,
  },
  {
    id: 'KINETIC_BOOST',
    name: 'Kinetic Boost',
    hotkey: '4',
    description: 'Temporarily boosts sprint speed by 45% for rapid traversal across open sightlines.',
    cooldownSec: 15,
    durationSec: 4,
    rangeTiles: 0,
  },
  {
    id: 'SECURITY_TOOL',
    name: 'Security Bypass',
    hotkey: '5',
    description: 'Temporarily disables adjacent security cameras and drones within 3.5 tiles for 6 seconds.',
    cooldownSec: 16,
    durationSec: 6,
    rangeTiles: 3.5,
  },
];
