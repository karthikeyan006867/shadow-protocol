import { AvatarId, CosmeticSuitId, Player, Settings } from '../../types/game';

const GUEST_STORAGE_KEY = 'shadow_protocol_guest_profile_v1';
const SETTINGS_STORAGE_KEY = 'shadow_protocol_settings_v1';

export const GRAPHICS_PRESETS: Record<
  Exclude<Settings['graphicsQuality'], 'custom'>,
  Pick<
    Settings,
    | 'renderScale'
    | 'antialias'
    | 'shadowQuality'
    | 'shadowSoftness'
    | 'environmentReflections'
    | 'dynamicLighting'
    | 'translucentGlass'
    | 'volumetricFog'
    | 'bloomEnabled'
    | 'bloomStrength'
    | 'chromaticAlert'
    | 'ambientParticles'
    | 'architecturalDetail'
    | 'anisotropicFiltering'
    | 'particleFxDensity'
    | 'toneMappingMode'
    | 'ambientLightIntensity'
    | 'exposure'
    | 'fpsCap'
  >
> = {
  low: {
    renderScale: 0.75,
    antialias: false,
    shadowQuality: 'off',
    shadowSoftness: 'basic',
    environmentReflections: false,
    dynamicLighting: false,
    translucentGlass: false,
    volumetricFog: false,
    bloomEnabled: false,
    bloomStrength: 0.0,
    chromaticAlert: false,
    ambientParticles: false,
    architecturalDetail: 'standard',
    anisotropicFiltering: 1,
    particleFxDensity: 'low',
    toneMappingMode: 'neutral',
    ambientLightIntensity: 1.0,
    exposure: 1.1,
    fpsCap: 30,
  },
  medium: {
    renderScale: 1.0,
    antialias: true,
    shadowQuality: 'standard',
    shadowSoftness: 'pcf',
    environmentReflections: true,
    dynamicLighting: true,
    translucentGlass: false,
    volumetricFog: true,
    bloomEnabled: false,
    bloomStrength: 0.32,
    chromaticAlert: true,
    ambientParticles: true,
    architecturalDetail: 'standard',
    anisotropicFiltering: 4,
    particleFxDensity: 'medium',
    toneMappingMode: 'aces',
    ambientLightIntensity: 0.9,
    exposure: 1.12,
    fpsCap: 60,
  },
  high: {
    renderScale: 1.25,
    antialias: true,
    shadowQuality: 'high',
    shadowSoftness: 'soft',
    environmentReflections: true,
    dynamicLighting: true,
    translucentGlass: true,
    volumetricFog: true,
    bloomEnabled: true,
    bloomStrength: 0.42,
    chromaticAlert: true,
    ambientParticles: true,
    architecturalDetail: 'high',
    anisotropicFiltering: 8,
    particleFxDensity: 'high',
    toneMappingMode: 'aces',
    ambientLightIntensity: 0.9,
    exposure: 1.15,
    fpsCap: 0,
  },
  ultra: {
    renderScale: 1.75,
    antialias: true,
    shadowQuality: 'ultra',
    shadowSoftness: 'soft',
    environmentReflections: true,
    dynamicLighting: true,
    translucentGlass: true,
    volumetricFog: true,
    bloomEnabled: true,
    bloomStrength: 0.56,
    chromaticAlert: true,
    ambientParticles: true,
    architecturalDetail: 'high',
    anisotropicFiltering: 16,
    particleFxDensity: 'high',
    toneMappingMode: 'agx',
    ambientLightIntensity: 0.92,
    exposure: 1.18,
    fpsCap: 0,
  },
};

function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820;
}

const initialPreset = isLikelyMobileDevice() ? 'medium' : 'high';

export const DEFAULT_SETTINGS: Settings = {
  musicVolume: 0.45,
  sfxVolume: 0.72,
  muted: false,
  graphicsQuality: initialPreset,
  ...GRAPHICS_PRESETS[initialPreset],
  fieldOfView: 46,
  showPerfOverlay: false,
  fullscreen: false,
  clickToMove: true,
  mouseSensitivity: 1.0,
  controlMode: 'auto',
  mobileJoystickSide: 'left',
  touchJoystickSize: 'standard',
  hapticFeedback: true,
  themeAccent: 'cyan',
  reducedMotion: false,
};

export function createDefaultGuestProfile(username = 'Operative-01'): Player {
  const now = new Date().toISOString();
  return {
    uid: `guest_${Math.random().toString(36).slice(2, 10)}`,
    username,
    email: '',
    isGuest: true,
    avatar: 'ghost',
    cosmeticSuit: 'cyan',
    level: 1,
    experience: 0,
    campaignProgress: 0,
    completedMissions: [],
    missionBestTimes: {},
    missionStars: {},
    totalMatches: 0,
    wins: 0,
    losses: 0,
    totalPlayTime: 0,
    achievements: [],
    settings: loadLocalSettings(),
    createdAt: now,
    lastLogin: now,
  };
}

export function loadGuestProfile(): Player | null {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Player;
    if (!parsed || typeof parsed.uid !== 'string') return null;
    return {
      ...createDefaultGuestProfile(parsed.username),
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    };
  } catch {
    return null;
  }
}

export function saveGuestProfile(player: Player): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(player));
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(player.settings));
  } catch {
    // Ignore storage quota issues
  }
}

export function clearGuestProfile(): void {
  try {
    localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function loadLocalSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveLocalSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export const AVATAR_ASSETS: Record<AvatarId, { label: string; src: string; specialty: string }> = {
  ghost: {
    label: 'Ghost',
    src: '/src/assets/images/avatar_operative_ghost_1797291567444.jpg',
    specialty: 'Infiltration & Sightline Evasion',
  },
  cipher: {
    label: 'Cipher',
    src: '/src/assets/images/avatar_operative_cipher_1797291567273.jpg',
    specialty: 'Terminal Decryption & Signals',
  },
  spectre: {
    label: 'Spectre',
    src: '/src/assets/images/avatar_operative_spectre_1797291567426.jpg',
    specialty: 'Covert Bypass & Counter-Intel',
  },
  warden: {
    label: 'Warden',
    src: '/src/assets/images/avatar_operative_warden_1797291567511.jpg',
    specialty: 'Systems Override & Defense',
  },
};

export const COSMETIC_SUITS: Array<{ id: CosmeticSuitId; label: string; hex: string; unlockLevel: number }> = [
  { id: 'cyan', label: 'Arctic Cyan', hex: '#06b6d4', unlockLevel: 1 },
  { id: 'cobalt', label: 'Electric Cobalt', hex: '#3b82f6', unlockLevel: 2 },
  { id: 'violet', label: 'Spectral Violet', hex: '#8b5cf6', unlockLevel: 4 },
  { id: 'amber', label: 'Solar Amber', hex: '#f59e0b', unlockLevel: 6 },
];
