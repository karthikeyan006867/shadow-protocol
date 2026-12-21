export type ScreenId =
  | 'loading'
  | 'welcome'
  | 'auth'
  | 'menu'
  | 'profile'
  | 'campaign'
  | 'briefing'
  | 'game'
  | 'results'
  | 'multiplayer'
  | 'friends'
  | 'leaderboard'
  | 'settings';

export type RoleType = 'OPERATIVE' | 'DECOY';
export type DifficultyLevel = 'EASY' | 'NORMAL' | 'HARD';
export type AvatarId = 'ghost' | 'cipher' | 'spectre' | 'warden';
export type CosmeticSuitId = 'cyan' | 'cobalt' | 'violet' | 'amber';
export type CharacterState =
  | 'IDLE'
  | 'WALKING'
  | 'RUNNING'
  | 'INTERACTING'
  | 'DETECTED'
  | 'DISABLED'
  | 'COMPLETED';

export type AIState =
  | 'PATROL'
  | 'INVESTIGATE'
  | 'OBSERVE'
  | 'FOLLOW'
  | 'COMPLETE_OBJECTIVE'
  | 'CREATE_DISTRACTION'
  | 'RETURN_TO_PATROL';

export type GadgetId =
  | 'HOLO_DECOY'
  | 'SIGNAL_SCANNER'
  | 'DISTRACTION_BEACON'
  | 'KINETIC_BOOST'
  | 'SECURITY_TOOL';

export interface Gadget {
  id: GadgetId;
  name: string;
  hotkey: string;
  description: string;
  cooldownSec: number;
  durationSec: number;
  rangeTiles: number;
}

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type ShadowQuality = 'off' | 'standard' | 'high' | 'ultra';
export type ShadowSoftness = 'basic' | 'pcf' | 'soft';
export type ToneMappingMode = 'aces' | 'agx' | 'neutral' | 'reinhard';
export type ControlMode = 'auto' | 'desktop' | 'touch';
export type TouchJoystickSize = 'compact' | 'standard' | 'large';
export type ArchitecturalDetail = 'standard' | 'high';
export type SecurityTier = 'HIGH_SEC' | 'BLACK_SITE' | 'LOCKDOWN' | 'APEX';
export type SabotageType = 'NONE' | 'CAMERA_OVERDRIVE' | 'LASER_LOCKDOWN' | 'SIGNAL_JAM';

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  graphicsQuality: GraphicsPreset;
  renderScale: number;
  antialias: boolean;
  shadowQuality: ShadowQuality;
  shadowSoftness: ShadowSoftness;
  environmentReflections: boolean;
  dynamicLighting: boolean;
  translucentGlass: boolean;
  volumetricFog: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  chromaticAlert: boolean;
  ambientParticles: boolean;
  architecturalDetail: ArchitecturalDetail;
  anisotropicFiltering: 1 | 4 | 8 | 16;
  particleFxDensity: 'low' | 'medium' | 'high';
  toneMappingMode: ToneMappingMode;
  ambientLightIntensity: number;
  exposure: number;
  fieldOfView: number;
  fpsCap: 0 | 30 | 60;
  showPerfOverlay: boolean;
  fullscreen: boolean;
  clickToMove: boolean;
  mouseSensitivity: number;
  controlMode: ControlMode;
  mobileJoystickSide: 'left' | 'right';
  touchJoystickSize: TouchJoystickSize;
  hapticFeedback: boolean;
  themeAccent: 'cyan' | 'blue' | 'violet';
  reducedMotion: boolean;
}

export interface Player {
  uid: string;
  username: string;
  email: string;
  isGuest: boolean;
  avatar: AvatarId;
  cosmeticSuit: CosmeticSuitId;
  level: number;
  experience: number;
  campaignProgress: number;
  completedMissions: string[];
  missionBestTimes: Record<string, number>;
  missionStars: Record<string, number>;
  totalMatches: number;
  wins: number;
  losses: number;
  totalPlayTime: number;
  achievements: string[];
  settings: Settings;
  createdAt: string;
  lastLogin: string;
}

export interface Objective {
  id: string;
  title: string;
  description: string;
  type: 'terminal' | 'fragment' | 'switch' | 'door' | 'puzzle' | 'identify_decoy' | 'extract';
  primary: boolean;
  targetId?: string;
  requiredCount?: number;
  currentCount: number;
  completed: boolean;
}

export type ZoneDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface MapInteractable {
  id: string;
  type: 'terminal' | 'fragment' | 'switch' | 'door' | 'clue' | 'puzzle_terminal' | 'extract';
  x: number;
  y: number;
  label: string;
  linkedId?: string;
  requiresSwitchId?: string;
  puzzleType?: 'circuit' | 'cipher';
  nodeCount?: number;
  clueText?: string;
  isSecondary?: boolean;
  zoneDifficulty?: ZoneDifficulty;
  isSharedTask?: boolean;
}

export interface SecurityCameraDef {
  id: string;
  x: number;
  y: number;
  baseAngleDeg: number;
  sweepArcDeg: number;
  sweepSpeed: number;
  rangeTiles: number;
}

export type BotArchetype = 'PATROL' | 'HUNTER' | 'SWEEPER' | 'SCOUT';

export interface NPC {
  id: string;
  name: string;
  kind: 'GUARD' | 'RESEARCHER';
  botType?: BotArchetype;
  isDecoy: boolean;
  x: number;
  y: number;
  patrolPath: Array<{ x: number; y: number }>;
  visionRange: number;
  visionAngleDeg: number;
  speed: number;
  pulseRadius?: number;
  pulseInterval?: number;
  alertRadius?: number;
  clueStatement: string;
  suspiciousBehavior?: string;
  state: AIState;
}

export interface ZoneRect {
  label: string;
  difficulty: ZoneDifficulty;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Mission {
  id: string;
  index: number;
  code: string;
  title: string;
  sector: string;
  chapterIndex?: number;
  difficulty: 'EASY' | 'NORMAL' | 'HARD' | 'EXPERT' | 'MASTER' | 'APEX';
  briefing: string;
  tacticalTip: string;
  timeLimitSec: number | null;
  dynamicCycleSec?: number;
  xpReward: number;
  bonusXpReward: number;
  tileGrid: string[];
  spawn: { x: number; y: number };
  interactables: MapInteractable[];
  cameras: SecurityCameraDef[];
  npcs: NPC[];
  objectives: Omit<Objective, 'currentCount' | 'completed'>[];
  hasSocialDeception?: boolean;
  isMultiplayerVariant?: boolean;
  securityTier?: SecurityTier;
  isExpandedArena?: boolean;
  isLargeRoom?: boolean;
  roomArchetype?: string;
  roomWidth?: number;
  roomHeight?: number;
  zones?: ZoneRect[];
  sharedTasksCount?: number;
  extraBotsCount?: number;
}

export interface GameState {
  missionId: string;
  difficulty: DifficultyLevel;
  status: 'PLAYING' | 'PAUSED' | 'WON' | 'LOST';
  characterState: CharacterState;
  elapsedSec: number;
  remainingSec: number | null;
  alertLevel: number;
  timesDetected: number;
  stamina: number;
  dashCooldown: number;
  empCooldown: number;
  empMaxCooldown: number;
  objectives: Objective[];
  gadgetCooldowns: Record<GadgetId, number>;
  activeGadgets: Partial<Record<GadgetId, number>>;
  discoveredClues: string[];
  scannedNpcIds: string[];
  suspectedDecoyId: string | null;
  failureReason?: string;
}

export interface MissionResult {
  missionId: string;
  missionTitle: string;
  success: boolean;
  elapsedSec: number;
  timesDetected: number;
  primaryCompleted: number;
  primaryTotal: number;
  secondaryCompleted: number;
  secondaryTotal: number;
  stars: number;
  xpEarned: number;
  newlyUnlockedAchievements: Achievement[];
  nextMissionId: string | null;
  failureReason?: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  requirement: string;
  reward: number;
}

export interface LeaderboardEntry {
  uid: string;
  username: string;
  avatar: AvatarId;
  level: number;
  score: number;
  weeklyScore: number;
  missionsCompleted: number;
  wins: number;
}

export interface RoomPlayer {
  uid: string;
  username: string;
  avatar: AvatarId;
  ready: boolean;
  objectivesDone: number;
  votedFor: string;
  status: 'connected' | 'disconnected' | 'eliminated';
}

export interface SurveillanceEvent {
  id: string;
  message: string;
  severity: 'info' | 'warn' | 'danger' | 'success';
  at: string;
}

export interface LivePlayerPose {
  uid: string;
  username: string;
  avatar: AvatarId;
  suitColor: CosmeticSuitId;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  state: CharacterState;
  crouching: boolean;
  updatedAt: number;
}

export interface PulseShotEvent {
  id: string;
  senderUid: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  hitKind: 'none' | 'bot' | 'player';
  createdAt: number;
}

export interface SharedTaskCompletion {
  byUid: string;
  byName: string;
  zone: ZoneDifficulty;
  at: number;
}

export interface LiveRoomState {
  players: Record<string, LivePlayerPose>;
  completedTaskIds: string[];
  taskCompletions: Record<string, SharedTaskCompletion>;
  stunnedBots: Record<string, number>;
  recentPulses: PulseShotEvent[];
  zoneRadiusFactor: number;
  zoneCenterNormX: number;
  zoneCenterNormZ: number;
  arenaSeed: string;
}

export interface Room {
  id: string;
  hostId: string;
  roomCode: string;
  visibility: 'public' | 'private' | 'friends';
  playerCount: number;
  maxPlayers: number;
  status: 'waiting' | 'active' | 'voting' | 'finished';
  phase: 'lobby' | 'objectives' | 'discussion' | 'results';
  mapId: string;
  durationMinutes: number;
  winner: 'NONE' | RoleType;
  players: RoomPlayer[];
  myRole?: RoleType;
  phaseEndsAt?: number;
  securityTier?: SecurityTier;
  surveillanceLevel?: number;
  camerasActive?: number;
  camerasTotal?: number;
  tasksRequired?: number;
  decoysCount?: number;
  sabotageActive?: SabotageType;
  sabotageEndsAt?: number;
  sweepActive?: boolean;
  sweepEndsAt?: number;
  jammedUntil?: number;
  surveillanceEvents?: SurveillanceEvent[];
  liveState?: LiveRoomState;
  winReason?: string;
}

export interface Match {
  id: string;
  roomId: string;
  participantUids: string[];
  participants: Array<{ uid: string; username: string; role?: RoleType }>;
  winner: RoleType;
  duration: number;
  completedAt: string;
  gameMode: 'CAMPAIGN' | 'MULTIPLAYER';
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface FriendRelation {
  id: string;
  users: string[];
  requesterId: string;
  recipientId: string;
  requesterName: string;
  recipientName: string;
  status: 'pending' | 'accepted';
  roomInviteCode: string;
}

export interface DiscussionState {
  active: boolean;
  calledBy: string;
  reason: string;
  endsAt: number;
  votes: Record<string, string>;
}

export interface PuzzleData {
  interactableId: string;
  title: string;
  puzzleType: 'circuit' | 'cipher';
  nodeCount?: number;
}
