import { GadgetId } from '../types/game';
import {
  CameraPreset,
  ThreeMissionEngine,
  ThreeMissionLaunchConfig,
} from './three/ThreeMissionEngine';

export interface ThreeMissionController {
  destroy: () => void;
  setPaused: (paused: boolean) => void;
  setJoystickVector: (vx: number, vy: number) => void;
  triggerInteract: () => void;
  triggerGadget: (id: GadgetId) => void;
  completePuzzle: (interactableId: string) => void;
  accuseDecoy: (npcId: string) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  cycleCameraPreset: () => void;
  rotateCameraYaw: (deltaRad: number) => void;
}

export function createThreeMission(
  container: HTMLElement,
  config: ThreeMissionLaunchConfig
): ThreeMissionController {
  const engine = new ThreeMissionEngine(container, config);

  return {
    destroy: () => engine.destroy(),
    setPaused: (paused: boolean) => engine.setPaused(paused),
    setJoystickVector: (vx: number, vy: number) => engine.setJoystickVector(vx, vy),
    triggerInteract: () => engine.triggerInteract(),
    triggerGadget: (id: GadgetId) => engine.triggerGadget(id),
    completePuzzle: (interactableId: string) => engine.completePuzzle(interactableId),
    accuseDecoy: (npcId: string) => engine.accuseDecoy(npcId),
    setCameraPreset: (preset: CameraPreset) => engine.setCameraPreset(preset),
    cycleCameraPreset: () => engine.cycleCameraPreset(),
    rotateCameraYaw: (deltaRad: number) => engine.rotateCameraYaw(deltaRad),
  };
}
