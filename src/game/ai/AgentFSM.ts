import { AIState, DifficultyLevel, NPC } from '../../types/game';

export interface AgentRuntime {
  def: NPC;
  state: AIState;
  x: number;
  y: number;
  angleRad: number;
  patrolIndex: number;
  investigateTarget: { x: number; y: number } | null;
  stateTimer: number;
  alertProgress: number; // 0..100
  disabledTimer: number;
  suspiciousActionTimer: number;
  suspiciousPulseActive: boolean;
}

export interface DifficultyTuning {
  visionMultiplier: number;
  reactionMultiplier: number;
  speedMultiplier: number;
  investigateDuration: number;
}

const TUNING: Record<DifficultyLevel, DifficultyTuning> = {
  EASY: {
    visionMultiplier: 0.85,
    reactionMultiplier: 0.72,
    speedMultiplier: 0.88,
    investigateDuration: 3.5,
  },
  NORMAL: {
    visionMultiplier: 1.0,
    reactionMultiplier: 1.0,
    speedMultiplier: 1.0,
    investigateDuration: 5.0,
  },
  HARD: {
    visionMultiplier: 1.2,
    reactionMultiplier: 1.35,
    speedMultiplier: 1.15,
    investigateDuration: 6.5,
  },
};

export function createAgentRuntime(def: NPC, tileSize: number): AgentRuntime {
  const start = def.patrolPath[0] ?? { x: def.x, y: def.y };
  return {
    def,
    state: def.state || 'PATROL',
    x: (start.x + 0.5) * tileSize,
    y: (start.y + 0.5) * tileSize,
    angleRad: 0,
    patrolIndex: 0,
    investigateTarget: null,
    stateTimer: 0,
    alertProgress: 0,
    disabledTimer: 0,
    suspiciousActionTimer: 4 + Math.random() * 5,
    suspiciousPulseActive: false,
  };
}

export function stepAgentFSM(
  agent: AgentRuntime,
  dt: number,
  difficulty: DifficultyLevel,
  tileSize: number,
  canMoveTo: (nx: number, ny: number) => boolean,
  distractionPoint: { x: number; y: number } | null,
  playerVisible: boolean,
  playerPos: { x: number; y: number }
): void {
  const tuning = TUNING[difficulty];

  if (agent.disabledTimer > 0) {
    agent.disabledTimer = Math.max(0, agent.disabledTimer - dt);
    agent.alertProgress = Math.max(0, agent.alertProgress - 35 * dt);
    return;
  }

  // Researchers (social deception NPCs) cycle through PATROL, OBSERVE, COMPLETE_OBJECTIVE, CREATE_DISTRACTION
  if (agent.def.kind === 'RESEARCHER') {
    stepResearcherFSM(agent, dt, tuning, tileSize, canMoveTo);
    return;
  }

  // Security Patrol Drones / Guards
  if (distractionPoint) {
    const distToPing = Math.hypot(distractionPoint.x - agent.x, distractionPoint.y - agent.y);
    if (distToPing < tileSize * 7.5 && agent.state !== 'FOLLOW') {
      agent.state = 'INVESTIGATE';
      agent.investigateTarget = { ...distractionPoint };
      agent.stateTimer = tuning.investigateDuration;
    }
  }

  if (playerVisible) {
    agent.alertProgress = Math.min(100, agent.alertProgress + 88 * tuning.reactionMultiplier * dt);
    agent.investigateTarget = { ...playerPos };
    if (agent.alertProgress > 28) {
      agent.state = 'FOLLOW';
      agent.stateTimer = tuning.investigateDuration;
    }
  } else {
    agent.alertProgress = Math.max(0, agent.alertProgress - 28 * dt);
  }

  const moveSpeed = agent.def.speed * tuning.speedMultiplier * tileSize;

  switch (agent.state) {
    case 'PATROL': {
      const path = agent.def.patrolPath;
      if (path.length === 0) break;
      const wp = path[agent.patrolIndex % path.length];
      const tx = (wp.x + 0.5) * tileSize;
      const ty = (wp.y + 0.5) * tileSize;
      const arrived = moveTowards(agent, tx, ty, moveSpeed * dt, tileSize, canMoveTo);
      if (arrived) {
        agent.state = 'OBSERVE';
        agent.stateTimer = difficulty === 'EASY' ? 1.4 : difficulty === 'HARD' ? 0.65 : 1.0;
        agent.patrolIndex = (agent.patrolIndex + 1) % path.length;
      }
      break;
    }
    case 'OBSERVE': {
      agent.stateTimer -= dt;
      agent.angleRad += Math.sin(agent.stateTimer * 2.5) * 0.8 * dt;
      if (agent.stateTimer <= 0) {
        agent.state = 'PATROL';
      }
      break;
    }
    case 'INVESTIGATE':
    case 'FOLLOW': {
      if (!agent.investigateTarget) {
        agent.state = 'RETURN_TO_PATROL';
        break;
      }
      const chaseSpeed = agent.state === 'FOLLOW' ? moveSpeed * 1.24 : moveSpeed * 1.08;
      const arrived = moveTowards(agent, agent.investigateTarget.x, agent.investigateTarget.y, chaseSpeed * dt, tileSize, canMoveTo);
      agent.stateTimer -= dt;
      if (arrived) {
        agent.angleRad += 1.4 * dt;
      }
      if (agent.stateTimer <= 0 && !playerVisible) {
        agent.investigateTarget = null;
        agent.state = 'RETURN_TO_PATROL';
      }
      break;
    }
    case 'RETURN_TO_PATROL': {
      const path = agent.def.patrolPath;
      const wp = path[agent.patrolIndex % Math.max(1, path.length)] ?? { x: agent.def.x, y: agent.def.y };
      const tx = (wp.x + 0.5) * tileSize;
      const ty = (wp.y + 0.5) * tileSize;
      const arrived = moveTowards(agent, tx, ty, moveSpeed * dt, tileSize, canMoveTo);
      if (arrived) {
        agent.state = 'PATROL';
      }
      break;
    }
    default:
      agent.state = 'PATROL';
  }
}

function stepResearcherFSM(
  agent: AgentRuntime,
  dt: number,
  tuning: DifficultyTuning,
  tileSize: number,
  canMoveTo: (nx: number, ny: number) => boolean
): void {
  const path = agent.def.patrolPath;
  const speed = agent.def.speed * tuning.speedMultiplier * tileSize;

  agent.suspiciousActionTimer -= dt;
  if (agent.suspiciousActionTimer <= 0) {
    if (agent.def.isDecoy) {
      // Decoy secretly performs suspicious interference or distraction
      agent.state = Math.random() > 0.45 ? 'CREATE_DISTRACTION' : 'COMPLETE_OBJECTIVE';
      agent.suspiciousPulseActive = true;
      agent.stateTimer = 3.2;
      agent.suspiciousActionTimer = 7 + Math.random() * 4;
    } else {
      agent.state = 'COMPLETE_OBJECTIVE';
      agent.suspiciousPulseActive = false;
      agent.stateTimer = 2.4;
      agent.suspiciousActionTimer = 8 + Math.random() * 5;
    }
  }

  if (agent.state === 'COMPLETE_OBJECTIVE' || agent.state === 'CREATE_DISTRACTION') {
    agent.stateTimer -= dt;
    if (agent.stateTimer <= 0) {
      agent.suspiciousPulseActive = false;
      agent.state = 'PATROL';
    }
    return;
  }

  if (path.length > 0) {
    const wp = path[agent.patrolIndex % path.length];
    const tx = (wp.x + 0.5) * tileSize;
    const ty = (wp.y + 0.5) * tileSize;
    const arrived = moveTowards(agent, tx, ty, speed * dt, tileSize, canMoveTo);
    if (arrived) {
      agent.patrolIndex = (agent.patrolIndex + 1) % path.length;
    }
  }
}

function moveTowards(
  agent: AgentRuntime,
  tx: number,
  ty: number,
  maxStep: number,
  tileSize: number,
  canMoveTo: (nx: number, ny: number) => boolean
): boolean {
  const dx = tx - agent.x;
  const dy = ty - agent.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= Math.max(tileSize * 0.08, maxStep)) {
    agent.x = tx;
    agent.y = ty;
    return true;
  }
  const targetAngle = Math.atan2(dy, dx);
  agent.angleRad = targetAngle;

  const nx = agent.x + (dx / dist) * maxStep;
  const ny = agent.y + (dy / dist) * maxStep;

  if (canMoveTo(nx, ny)) {
    agent.x = nx;
    agent.y = ny;
  } else if (canMoveTo(nx, agent.y)) {
    agent.x = nx;
  } else if (canMoveTo(agent.x, ny)) {
    agent.y = ny;
  } else {
    // Nudge waypoint forward if blocked
    return true;
  }
  return false;
}
