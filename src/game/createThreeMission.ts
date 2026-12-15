import { GadgetId, Settings } from '../types/game';
import {
  CameraPreset,
  ThreeMissionEngine,
  ThreeMissionLaunchConfig,
} from './three/ThreeMissionEngine';

export interface ThreeMissionController {
  destroy: () => void;
  setPaused: (paused: boolean) => void;
  setJoystickVector: (vx: number, vy: number) => void;
  setSprinting: (sprinting: boolean) => void;
  triggerInteract: () => void;
  triggerGadget: (id: GadgetId) => void;
  completePuzzle: (interactableId: string) => void;
  accuseDecoy: (npcId: string) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  cycleCameraPreset: () => void;
  rotateCameraYaw: (deltaRad: number) => void;
  zoomCamera: (deltaFactor: number) => void;
  applySettings: (next: Settings) => void;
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
    setSprinting: (sprinting: boolean) => engine.setSprinting(sprinting),
    triggerInteract: () => engine.triggerInteract(),
    triggerGadget: (id: GadgetId) => engine.triggerGadget(id),
    completePuzzle: (interactableId: string) => engine.completePuzzle(interactableId),
    accuseDecoy: (npcId: string) => engine.accuseDecoy(npcId),
    setCameraPreset: (preset: CameraPreset) => engine.setCameraPreset(preset),
    cycleCameraPreset: () => engine.cycleCameraPreset(),
    rotateCameraYaw: (deltaRad: number) => engine.rotateCameraYaw(deltaRad),
    zoomCamera: (deltaFactor: number) => engine.zoomCamera(deltaFactor),
    applySettings: (next: Settings) => engine.applySettings(next),
  };
}
