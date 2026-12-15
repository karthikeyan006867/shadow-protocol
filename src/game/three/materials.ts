import * as THREE from 'three';
import { CosmeticSuitId } from '../../types/game';

export const SUIT_COLOR_HEX: Record<CosmeticSuitId, number> = {
  cyan: 0x06b6d4,
  cobalt: 0x3b82f6,
  violet: 0x8b5cf6,
  amber: 0xf59e0b,
};

export interface FacilityMaterials {
  floorMat: THREE.MeshStandardMaterial;
  outerDeckMat: THREE.MeshStandardMaterial;
  wallBodyMat: THREE.MeshStandardMaterial;
  wallCapMat: THREE.MeshStandardMaterial;
  wallTrimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  darkArmorMat: THREE.MeshStandardMaterial;
  matteClothMat: THREE.MeshStandardMaterial;
  chromeMetalMat: THREE.MeshStandardMaterial;
  guardHullMat: THREE.MeshStandardMaterial;
  guardDarkMat: THREE.MeshStandardMaterial;
  researcherCoatMat: THREE.MeshStandardMaterial;
  suitAccentMat: THREE.MeshStandardMaterial;
  suitVisorMat: THREE.MeshStandardMaterial;
  laserBeamMat: THREE.MeshBasicMaterial;
  applyQuality: (anisotropy: number, translucentGlass: boolean) => void;
  dispose: () => void;
}

function createFloorAlbedoCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c1322';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle dual-tone metallic deck plating
  ctx.fillStyle = '#10192b';
  ctx.fillRect(6, 6, 116, 116);
  ctx.fillRect(134, 134, 116, 116);
  ctx.fillStyle = '#0e1627';
  ctx.fillRect(134, 6, 116, 116);
  ctx.fillRect(6, 134, 116, 116);

  // Chamfered seam lines
  ctx.strokeStyle = '#1e2c45';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  // Micro corner rivets & cyan index ticks
  ctx.fillStyle = '#284060';
  for (const [rx, ry] of [
    [14, 14],
    [114, 14],
    [14, 114],
    [114, 114],
    [142, 142],
    [242, 142],
    [142, 242],
    [242, 242],
  ]) {
    ctx.fillRect(rx - 2, ry - 2, 4, 4);
  }
  ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
  ctx.fillRect(118, 125, 20, 6);
  ctx.fillRect(125, 118, 6, 20);

  return canvas;
}

function createFloorRoughnessCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b4b4b4';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#8e8e8e';
  ctx.fillRect(10, 10, 108, 108);
  ctx.fillRect(138, 138, 108, 108);

  ctx.strokeStyle = '#dcdcdc';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);
  return canvas;
}

function createWallPanelCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#1e293b');
  grad.addColorStop(0.5, '#131d31');
  grad.addColorStop(1, '#0b1120');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Structural vertical ribs
  ctx.fillStyle = '#0f172a';
  for (let x = 24; x < 256; x += 48) {
    ctx.fillRect(x, 12, 10, 232);
  }

  // Horizontal cyan conduit stripe
  ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.fillRect(0, 198, 256, 8);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 252, 252);

  return canvas;
}

function createContactShadowCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 6, 14, 0.78)');
  grad.addColorStop(0.55, 'rgba(2, 6, 14, 0.35)');
  grad.addColorStop(1, 'rgba(2, 6, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

export function createFacilityMaterials(
  renderer: THREE.WebGLRenderer,
  suitColor: CosmeticSuitId,
  isSoftwareGl: boolean,
  cols: number,
  rows: number,
  requestedAnisotropy = 8,
  translucentGlass = true
): FacilityMaterials {
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), Math.max(1, requestedAnisotropy));
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = (tex: THREE.Texture, srgb: boolean, repeatX = 1, repeatY = 1) => {
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  const floorAlbedo = trackTex(
    new THREE.CanvasTexture(createFloorAlbedoCanvas()),
    true,
    cols / 2,
    rows / 2
  );
  const floorRough = trackTex(
    new THREE.CanvasTexture(createFloorRoughnessCanvas()),
    false,
    cols / 2,
    rows / 2
  );
  const wallTex = trackTex(new THREE.CanvasTexture(createWallPanelCanvas()), true, 1, 1);

  const shadowTex = new THREE.CanvasTexture(createContactShadowCanvas());
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  shadowTex.needsUpdate = true;
  textures.push(shadowTex);

  const suitHex = SUIT_COLOR_HEX[suitColor] ?? 0x06b6d4;

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorAlbedo,
      roughnessMap: floorRough,
      roughness: 0.68,
      metalness: 0.28,
    })
  );

  const outerDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x070b14,
      roughness: 0.88,
      metalness: 0.15,
    })
  );

  const wallBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.56,
      metalness: 0.42,
    })
  );

  const wallCapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.78,
    })
  );

  const wallTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.6,
    })
  );

  const useTransmission = !isSoftwareGl && translucentGlass;
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x67e8f9,
      roughness: 0.08,
      metalness: 0.05,
      transmission: useTransmission ? 0.82 : 0,
      transparent: true,
      opacity: useTransmission ? 0.92 : 0.36,
      ior: 1.5,
      thickness: 0.35,
      clearcoat: useTransmission ? 1.0 : 0.25,
      depthWrite: false,
    })
  );

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );

  const darkArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.72,
      metalness: 0.22,
    })
  );

  const matteClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.82,
      metalness: 0.08,
    })
  );

  const chromeMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.22,
      metalness: 0.88,
    })
  );

  const guardHullMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263248,
      roughness: 0.36,
      metalness: 0.72,
    })
  );

  const guardDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.78,
      metalness: 0.24,
    })
  );

  const researcherCoatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.84,
      metalness: 0.05,
    })
  );

  const suitAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: suitHex,
      emissive: suitHex,
      emissiveIntensity: 0.72,
      roughness: 0.24,
      metalness: 0.7,
    })
  );

  const suitVisorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: suitHex,
      emissive: suitHex,
      emissiveIntensity: 1.35,
      roughness: 0.1,
      metalness: 0.9,
    })
  );

  const laserBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.88,
    })
  );

  return {
    floorMat,
    outerDeckMat,
    wallBodyMat,
    wallCapMat,
    wallTrimMat,
    glassMat,
    contactShadowMat,
    darkArmorMat,
    matteClothMat,
    chromeMetalMat,
    guardHullMat,
    guardDarkMat,
    researcherCoatMat,
    suitAccentMat,
    suitVisorMat,
    laserBeamMat,
    applyQuality: (anisotropy: number, translucentGlass: boolean) => {
      const clampedAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), Math.max(1, anisotropy));
      textures.forEach((t) => {
        if (t !== shadowTex) {
          t.anisotropy = clampedAniso;
          t.needsUpdate = true;
        }
      });
      const useTrans = !isSoftwareGl && translucentGlass;
      glassMat.transmission = useTrans ? 0.82 : 0;
      glassMat.opacity = useTrans ? 0.92 : 0.36;
      glassMat.clearcoat = useTrans ? 1.0 : 0.25;
      glassMat.needsUpdate = true;
    },
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
