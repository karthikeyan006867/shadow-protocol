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
  sweepPulseTimer: number;
  sweepPulseTriggered: boolean;
  alertRelayCooldown: number;
  alertRelayTriggered: boolean;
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
    sweepPulseTimer: (def.pulseInterval ?? 6.2) * (0.45 + Math.random() * 0.55),
    sweepPulseTriggered: false,
    alertRelayCooldown: 0,
    alertRelayTriggered: false,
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
  const botType = agent.def.botType ?? 'PATROL';
  agent.sweepPulseTriggered = false;
  agent.alertRelayTriggered = false;
  if (agent.alertRelayCooldown > 0) {
    agent.alertRelayCooldown = Math.max(0, agent.alertRelayCooldown - dt);
  }

  if (agent.disabledTimer > 0) {
    agent.disabledTimer = Math.max(0, agent.disabledTimer - dt);
    agent.alertProgress = Math.max(0, agent.alertProgress - 35 * dt);
    return;
  }

  // Sweeper heavy bots periodically emit a radial scan shockwave pulse
  if (botType === 'SWEEPER') {
    agent.sweepPulseTimer -= dt;
    if (agent.sweepPulseTimer <= 0) {
      agent.sweepPulseTriggered = true;
      const baseInterval = agent.def.pulseInterval ?? 6.2;
      agent.sweepPulseTimer =
        difficulty === 'HARD' ? baseInterval * 0.82 : difficulty === 'EASY' ? baseInterval * 1.18 : baseInterval;
    }
  }

  if (distractionPoint) {
    const distToPing = Math.hypot(distractionPoint.x - agent.x, distractionPoint.y - agent.y);
    if (distToPing < tileSize * 8.5 && agent.state !== 'FOLLOW') {
      agent.state = 'INVESTIGATE';
      agent.investigateTarget = { ...distractionPoint };
      agent.stateTimer = tuning.investigateDuration;
    }
  }

  if (playerVisible) {
    const reactionBonus = botType === 'HUNTER' ? 1.38 : botType === 'SCOUT' ? 1.28 : 1.0;
    agent.alertProgress = Math.min(100, agent.alertProgress + 88 * tuning.reactionMultiplier * reactionBonus * dt);
    agent.investigateTarget = { ...playerPos };

    // Scout recon orbs broadcast alert coordinates to nearby bots!
    if (botType === 'SCOUT' && agent.alertProgress > 32 && agent.alertRelayCooldown <= 0) {
      agent.alertRelayTriggered = true;
      agent.alertRelayCooldown = 4.2;
    }

    const followThreshold = botType === 'HUNTER' ? 18 : 28;
    if (agent.alertProgress > followThreshold) {
      agent.state = 'FOLLOW';
      agent.stateTimer = botType === 'HUNTER' ? tuning.investigateDuration * 1.35 : tuning.investigateDuration;
    }
  } else {
    const coolRate = botType === 'HUNTER' ? 20 : 28;
    agent.alertProgress = Math.max(0, agent.alertProgress - coolRate * dt);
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
        agent.stateTimer =
          botType === 'HUNTER'
            ? 0.45
            : botType === 'SWEEPER'
            ? 1.8
            : difficulty === 'EASY'
            ? 1.35
            : difficulty === 'HARD'
            ? 0.6
            : 0.95;
        agent.patrolIndex = (agent.patrolIndex + 1) % path.length;
      }
      break;
    }
    case 'OBSERVE': {
      agent.stateTimer -= dt;
      const scanRate = botType === 'SWEEPER' ? 1.9 : botType === 'SCOUT' ? 2.4 : 0.85;
      agent.angleRad += Math.sin(agent.stateTimer * 2.5) * scanRate * dt;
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
      const chaseMult =
        agent.state === 'FOLLOW'
          ? botType === 'HUNTER'
            ? 1.48
            : botType === 'SWEEPER'
            ? 1.02
            : 1.24
          : 1.1;
      const arrived = moveTowards(
        agent,
        agent.investigateTarget.x,
        agent.investigateTarget.y,
        moveSpeed * chaseMult * dt,
        tileSize,
        canMoveTo
      );
      agent.stateTimer -= dt;
      if (arrived) {
        agent.angleRad += (botType === 'SWEEPER' ? 2.4 : 1.55) * dt;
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
