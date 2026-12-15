import Phaser from 'phaser';
import { MissionLaunchConfig, StealthMissionScene } from './scenes/StealthMissionScene';

export interface PhaserMissionController {
  destroy: () => void;
  setPaused: (paused: boolean) => void;
  setJoystickVector: (vx: number, vy: number) => void;
  triggerInteract: () => void;
  triggerGadget: (id: 'HOLO_DECOY' | 'SIGNAL_SCANNER' | 'DISTRACTION_BEACON' | 'KINETIC_BOOST' | 'SECURITY_TOOL') => void;
  completePuzzle: (interactableId: string) => void;
  accuseDecoy: (npcId: string) => void;
}

export function createPhaserMission(
  container: HTMLElement,
  launchConfig: MissionLaunchConfig
): PhaserMissionController {
  const scene = new StealthMissionScene();
  scene.configure(launchConfig);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width: container.clientWidth || 960,
    height: container.clientHeight || 560,
    backgroundColor: '#070b12',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [scene],
  });

  return {
    destroy: () => {
      game.destroy(true);
    },
    setPaused: (paused: boolean) => scene.setPaused(paused),
    setJoystickVector: (vx: number, vy: number) => scene.setJoystickVector(vx, vy),
    triggerInteract: () => scene.triggerInteract(),
    triggerGadget: (id) => scene.triggerGadget(id),
    completePuzzle: (id) => scene.completePuzzle(id),
    accuseDecoy: (npcId) => scene.accuseDecoy(npcId),
  };
}
