import * as THREE from 'three';
import { CosmeticSuitId } from '../../types/game';
import { SECTOR_THEMES, SectorTheme } from './themes';

export const SUIT_COLOR_HEX: Record<CosmeticSuitId, number> = {
  cyan: 0x06b6d4,
  cobalt: 0x3b82f6,
  violet: 0x8b5cf6,
  amber: 0xf59e0b,
};

// Module-level canvas cache so repeat mission launches skip CPU pixel & Sobel work
// while still constructing fresh disposable THREE.CanvasTexture instances per context.
const _canvasCache = new Map<string, HTMLCanvasElement>();
function getCachedCanvas(key: string, build: () => HTMLCanvasElement): HTMLCanvasElement {
  const hit = _canvasCache.get(key);
  if (hit) return hit;
  const created = build();
  _canvasCache.set(key, created);
  return created;
}

export interface FacilityMaterials {
  floorMat: THREE.MeshStandardMaterial;
  outerDeckMat: THREE.MeshStandardMaterial;
  wallBodyMat: THREE.MeshStandardMaterial;
  wallCapMat: THREE.MeshStandardMaterial;
  wallTrimMat: THREE.MeshStandardMaterial;
  emissiveStripMat: THREE.MeshStandardMaterial;
  hazardStripeMat: THREE.MeshStandardMaterial;
  serverRackMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  darkArmorMat: THREE.MeshStandardMaterial;
  matteClothMat: THREE.MeshStandardMaterial;
  chromeMetalMat: THREE.MeshStandardMaterial;
  guardHullMat: THREE.MeshStandardMaterial;
  guardDarkMat: THREE.MeshStandardMaterial;
  researcherCoatMat: THREE.MeshStandardMaterial;
  suitAccentMat: THREE.MeshStandardMaterial;
  suitVisorMat: THREE.MeshPhysicalMaterial;
  laserBeamMat: THREE.MeshBasicMaterial;
  applyQuality: (anisotropy: number, translucentGlass: boolean) => void;
  dispose: () => void;
}

/**
 * Converts a grayscale heightmap canvas into a tangent-space normal map via a 3x3 Sobel filter.
 */
function createNormalCanvasFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const dstImg = outCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(dstImg, 0, 0);
  return outCanvas;
}

function createFloorAlbedoCanvas(theme: SectorTheme): HTMLCanvasElement {
  const S = 512;
  const OUT = 256;
  const canvas = document.createElement('canvas');
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(OUT / S, OUT / S);

  ctx.fillStyle = theme.floorBaseA;
  ctx.fillRect(0, 0, S, S);

  // Dual-tone metallic modular deck plating (2x2 tiles per repeat)
  ctx.fillStyle = theme.floorBaseB;
  ctx.fillRect(10, 10, 236, 236);
  ctx.fillRect(266, 266, 236, 236);
  ctx.fillStyle = theme.floorBaseC;
  ctx.fillRect(266, 10, 236, 236);
  ctx.fillRect(10, 266, 236, 236);

  // Subtle recessed inner panel inlays
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 2;
  for (const [px, py] of [
    [28, 28],
    [284, 28],
    [28, 284],
    [284, 284],
  ]) {
    ctx.strokeRect(px, py, 200, 200);
  }

  // Subtle brushed metal horizontal micro-grain
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let y = 0; y < S; y += 6) {
    ctx.fillRect(0, y, S, 1);
  }

  // Deep chamfered seam lines
  ctx.strokeStyle = theme.floorSeam;
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, S - 5, S - 5);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, S);
  ctx.moveTo(0, 256);
  ctx.lineTo(S, 256);
  ctx.stroke();

  // Micro tread grating on alternate quadrants
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(62 + i * 24, 118, 12, 20);
    ctx.fillRect(318 + i * 24, 374, 12, 20);
  }

  // Corner hex bolts / rivets
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  for (const [rx, ry] of [
    [24, 24],
    [232, 24],
    [24, 232],
    [232, 232],
    [280, 24],
    [488, 24],
    [280, 232],
    [488, 232],
    [24, 280],
    [232, 280],
    [24, 488],
    [232, 488],
    [280, 280],
    [488, 280],
    [280, 488],
    [488, 488],
  ]) {
    ctx.fillRect(rx - 4, ry - 4, 8, 8);
  }

  // Themed tactical intersection crosshair
  ctx.fillStyle = theme.floorTick;
  ctx.fillRect(236, 252, 40, 8);
  ctx.fillRect(252, 236, 8, 40);

  return canvas;
}

function createFloorHeightCanvas(): HTMLCanvasElement {
  const S = 512;
  const OUT = 256;
  const canvas = document.createElement('canvas');
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(OUT / S, OUT / S);

  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, S, S);

  // Raised center plate inlays
  ctx.fillStyle = '#dcdcdc';
  for (const [px, py] of [
    [28, 28],
    [284, 28],
    [28, 284],
    [284, 284],
  ]) {
    ctx.fillRect(px, py, 200, 200);
  }

  // Recessed seams
  ctx.strokeStyle = '#303030';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, S, S);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, S);
  ctx.moveTo(0, 256);
  ctx.lineTo(S, 256);
  ctx.stroke();

  // Recessed tread slots
  ctx.fillStyle = '#555555';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(62 + i * 24, 118, 12, 20);
    ctx.fillRect(318 + i * 24, 374, 12, 20);
  }

  // Raised rivets
  ctx.fillStyle = '#ffffff';
  for (const [rx, ry] of [
    [24, 24],
    [232, 24],
    [24, 232],
    [232, 232],
    [280, 280],
    [488, 280],
    [280, 488],
    [488, 488],
  ]) {
    ctx.fillRect(rx - 4, ry - 4, 8, 8);
  }

  return canvas;
}

function createFloorRoughnessCanvas(): HTMLCanvasElement {
  const S = 512;
  const OUT = 256;
  const canvas = document.createElement('canvas');
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(OUT / S, OUT / S);

  ctx.fillStyle = '#b8b8b8';
  ctx.fillRect(0, 0, S, S);

  // Slightly shinier polished metal deck insets
  ctx.fillStyle = '#7e7e7e';
  ctx.fillRect(20, 20, 216, 216);
  ctx.fillRect(276, 276, 216, 216);
  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(276, 20, 216, 216);
  ctx.fillRect(20, 276, 216, 216);

  // Matte seams
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 10;
  ctx.strokeRect(2, 2, S - 4, S - 4);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, S);
  ctx.moveTo(0, 256);
  ctx.lineTo(S, 256);
  ctx.stroke();

  return canvas;
}

function createWallPanelCanvas(theme: SectorTheme): HTMLCanvasElement {
  const S = 512;
  const OUT = 256;
  const canvas = document.createElement('canvas');
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(OUT / S, OUT / S);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, theme.wallTop);
  grad.addColorStop(0.52, theme.wallMid);
  grad.addColorStop(1, theme.wallBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Armor horizontal bulkhead split
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fillRect(0, 152, S, 10);
  ctx.fillRect(0, 356, S, 10);

  // Structural vertical armored ribs
  ctx.fillStyle = 'rgba(4, 8, 16, 0.52)';
  for (let x = 36; x < S; x += 96) {
    ctx.fillRect(x, 18, 20, 476);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(x + 20, 18, 3, 476);
    ctx.fillStyle = 'rgba(4, 8, 16, 0.52)';
  }

  // Recessed vent louvers on upper bay
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  for (let y = 44; y < 120; y += 16) {
    ctx.fillRect(72, y, 368, 7);
  }

  // Lower conduit illuminated accent stripe
  ctx.fillStyle = theme.wallStripe;
  ctx.fillRect(0, 396, S, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, 401, S, 3);

  // Outer panel bevel frame
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, S - 6, S - 6);

  return canvas;
}

function createWallHeightCanvas(): HTMLCanvasElement {
  const S = 512;
  const OUT = 256;
  const canvas = document.createElement('canvas');
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(OUT / S, OUT / S);

  ctx.fillStyle = '#a0a0a0';
  ctx.fillRect(0, 0, S, S);

  // Raised vertical ribs
  ctx.fillStyle = '#e8e8e8';
  for (let x = 36; x < S; x += 96) {
    ctx.fillRect(x, 18, 20, 476);
  }

  // Recessed bulkhead seams & vents
  ctx.fillStyle = '#282828';
  ctx.fillRect(0, 152, S, 10);
  ctx.fillRect(0, 356, S, 10);
  for (let y = 44; y < 120; y += 16) {
    ctx.fillRect(72, y, 368, 7);
  }
  ctx.fillRect(0, 396, S, 14);

  return canvas;
}

function createHazardStripeCanvas(accentHex: string): HTMLCanvasElement {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, S, S);

  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.82;
  const stripeW = 28;
  for (let x = -S; x < S * 2; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - S, S);
    ctx.lineTo(x - S, S);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Outer dark border band
  ctx.fillStyle = 'rgba(2, 6, 14, 0.78)';
  ctx.fillRect(0, 0, S, 22);
  ctx.fillRect(0, S - 22, S, 22);

  return canvas;
}

function createServerRackCanvas(accentHex: string): {
  albedo: HTMLCanvasElement;
  emissive: HTMLCanvasElement;
} {
  const W = 256;
  const H = 512;
  const albedo = document.createElement('canvas');
  albedo.width = 128;
  albedo.height = 256;
  const actx = albedo.getContext('2d')!;
  actx.scale(0.5, 0.5);

  const emissive = document.createElement('canvas');
  emissive.width = 128;
  emissive.height = 256;
  const ectx = emissive.getContext('2d')!;
  ectx.scale(0.5, 0.5);

  actx.fillStyle = '#0b101b';
  actx.fillRect(0, 0, W, H);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, W, H);

  for (let y = 16; y < H - 16; y += 32) {
    actx.fillStyle = '#141e30';
    actx.fillRect(18, y, W - 36, 22);
    actx.fillStyle = '#070b12';
    actx.fillRect(28, y + 6, W - 56, 10);

    // Deterministic LED status pips
    const hash = (y * 37) % 100;
    if (hash < 72) {
      ectx.fillStyle = accentHex;
      ectx.fillRect(36, y + 8, 14, 5);
      if (hash % 3 === 0) ectx.fillRect(58, y + 8, 8, 5);
      if (hash % 5 === 0) {
        ectx.fillStyle = '#f8fafc';
        ectx.fillRect(W - 58, y + 8, 12, 5);
      }
    }
  }

  return { albedo, emissive };
}

function createContactShadowCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 6, 14, 0.82)');
  grad.addColorStop(0.55, 'rgba(2, 6, 14, 0.36)');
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
  translucentGlass = true,
  theme: SectorTheme = SECTOR_THEMES[0]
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

  const themeKey = `${theme.chapterIndex}:${theme.floorBaseA}:${theme.wallTop}:${theme.accentHexStr}`;
  const floorAlbedoCanvas = getCachedCanvas(`floorAlbedo:${themeKey}`, () =>
    createFloorAlbedoCanvas(theme)
  );
  const floorRoughCanvas = getCachedCanvas('floorRough', () => createFloorRoughnessCanvas());
  const floorNormalCanvas = getCachedCanvas('floorNormal', () =>
    createNormalCanvasFromHeight(createFloorHeightCanvas(), 2.8)
  );
  const wallPanelCanvas = getCachedCanvas(`wallPanel:${themeKey}`, () =>
    createWallPanelCanvas(theme)
  );
  const wallNormalCanvas = getCachedCanvas('wallNormal', () =>
    createNormalCanvasFromHeight(createWallHeightCanvas(), 2.4)
  );
  const hazardCanvas = getCachedCanvas('hazard:#f59e0b', () => createHazardStripeCanvas('#f59e0b'));

  let rackAlbedoCanvas = _canvasCache.get(`rackAlbedo:${theme.accentHexStr}`);
  let rackEmissiveCanvas = _canvasCache.get(`rackEmissive:${theme.accentHexStr}`);
  if (!rackAlbedoCanvas || !rackEmissiveCanvas) {
    const rackCanvases = createServerRackCanvas(theme.accentHexStr);
    rackAlbedoCanvas = rackCanvases.albedo;
    rackEmissiveCanvas = rackCanvases.emissive;
    _canvasCache.set(`rackAlbedo:${theme.accentHexStr}`, rackAlbedoCanvas);
    _canvasCache.set(`rackEmissive:${theme.accentHexStr}`, rackEmissiveCanvas);
  }
  const shadowCanvas = getCachedCanvas('contactShadow', () => createContactShadowCanvas());

  const floorAlbedo = trackTex(new THREE.CanvasTexture(floorAlbedoCanvas), true, cols / 2, rows / 2);
  const floorRough = trackTex(new THREE.CanvasTexture(floorRoughCanvas), false, cols / 2, rows / 2);
  const floorNormal = trackTex(new THREE.CanvasTexture(floorNormalCanvas), false, cols / 2, rows / 2);

  const wallTex = trackTex(new THREE.CanvasTexture(wallPanelCanvas), true, 1, 1);
  const wallNormal = trackTex(new THREE.CanvasTexture(wallNormalCanvas), false, 1, 1);

  const hazardTex = trackTex(new THREE.CanvasTexture(hazardCanvas), true, 1, 1);

  const rackAlbedo = trackTex(new THREE.CanvasTexture(rackAlbedoCanvas), true, 1, 1);
  const rackEmissive = trackTex(new THREE.CanvasTexture(rackEmissiveCanvas), true, 1, 1);

  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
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
      normalMap: floorNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.62,
      metalness: 0.34,
    })
  );

  const outerDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.outerDeckHex,
      roughness: 0.9,
      metalness: 0.18,
    })
  );

  const wallBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: wallTex,
      normalMap: wallNormal,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughness: 0.5,
      metalness: 0.48,
    })
  );

  const wallCapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.26,
      metalness: 0.82,
    })
  );

  const wallTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.trimHex,
      emissive: theme.trimEmissiveHex,
      emissiveIntensity: 0.92,
      roughness: 0.22,
      metalness: 0.65,
    })
  );

  const emissiveStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.trimHex,
      emissive: theme.trimHex,
      emissiveIntensity: 1.55,
      roughness: 0.15,
      metalness: 0.2,
    })
  );

  const hazardStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.62,
      metalness: 0.22,
    })
  );

  const serverRackMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rackAlbedo,
      emissiveMap: rackEmissive,
      emissive: 0xffffff,
      emissiveIntensity: 1.35,
      roughness: 0.48,
      metalness: 0.55,
    })
  );

  const useTransmission = !isSoftwareGl && translucentGlass;
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: theme.glassHex,
      attenuationColor: new THREE.Color(theme.trimHex),
      attenuationDistance: 1.2,
      roughness: 0.08,
      metalness: useTransmission ? 0.04 : 0.14,
      transmission: useTransmission ? 0.84 : 0,
      transparent: true,
      opacity: useTransmission ? 0.94 : 0.42,
      ior: 1.52,
      thickness: 0.4,
      clearcoat: useTransmission ? 1.0 : 0.85,
      clearcoatRoughness: 0.06,
      depthWrite: false,
    })
  );

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    })
  );

  const darkArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.64,
      metalness: 0.3,
    })
  );

  const matteClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.8,
      metalness: 0.1,
    })
  );

  const chromeMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.18,
      metalness: 0.9,
    })
  );

  const guardHullMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263248,
      roughness: 0.32,
      metalness: 0.78,
    })
  );

  const guardDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.74,
      metalness: 0.28,
    })
  );

  const researcherCoatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.82,
      metalness: 0.06,
    })
  );

  const suitAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: suitHex,
      emissive: suitHex,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.75,
    })
  );

  const suitVisorMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: suitHex,
      emissive: suitHex,
      emissiveIntensity: 1.45,
      roughness: 0.08,
      metalness: 0.88,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
    })
  );

  // HDR emissive color (>1.0) with toneMapped: false so UnrealBloomPass blooms lasers crisply
  const laserColor = new THREE.Color(0xf43f5e).multiplyScalar(1.9);
  const laserBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: laserColor,
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
    })
  );

  return {
    floorMat,
    outerDeckMat,
    wallBodyMat,
    wallCapMat,
    wallTrimMat,
    emissiveStripMat,
    hazardStripeMat,
    serverRackMat,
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
    applyQuality: (anisotropy: number, translucent: boolean) => {
      const clampedAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), Math.max(1, anisotropy));
      textures.forEach((t) => {
        if (t !== shadowTex) {
          t.anisotropy = clampedAniso;
          t.needsUpdate = true;
        }
      });
      const useTrans = !isSoftwareGl && translucent;
      glassMat.transmission = useTrans ? 0.84 : 0;
      glassMat.metalness = useTrans ? 0.04 : 0.14;
      glassMat.opacity = useTrans ? 0.94 : 0.42;
      glassMat.clearcoat = useTrans ? 1.0 : 0.85;
      glassMat.needsUpdate = true;
    },
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
