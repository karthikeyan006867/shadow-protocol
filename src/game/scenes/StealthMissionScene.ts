import Phaser from 'phaser';
import {
  CharacterState,
  CosmeticSuitId,
  DifficultyLevel,
  GadgetId,
  GameState,
  MapInteractable,
  Mission,
  Objective,
  PuzzleData,
  SecurityCameraDef,
} from '../../types/game';
import { AgentRuntime, createAgentRuntime, stepAgentFSM } from '../ai/AgentFSM';
import { GADGETS } from '../gadgets/gadgetCatalog';
import { audioEngine } from '../../utils/audio';

export interface SceneCallbacks {
  onStateChange: (state: GameState) => void;
  onOpenPuzzle: (puzzle: PuzzleData) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'warn' | 'danger') => void;
  onMissionEnd: (won: boolean, state: GameState) => void;
}

export interface MissionLaunchConfig {
  mission: Mission;
  difficulty: DifficultyLevel;
  suitColor: CosmeticSuitId;
  clickToMove: boolean;
  graphicsQuality: 'low' | 'medium' | 'high';
  callbacks: SceneCallbacks;
}

const TILE_SIZE = 52;

const SUIT_HEX: Record<CosmeticSuitId, number> = {
  cyan: 0x06b6d4,
  cobalt: 0x3b82f6,
  violet: 0x8b5cf6,
  amber: 0xf59e0b,
};

interface CameraRuntime {
  def: SecurityCameraDef;
  currentAngleRad: number;
  disabledTimer: number;
}

interface ActivePing {
  x: number;
  y: number;
  remaining: number;
  kind: 'HOLO_DECOY' | 'DISTRACTION_BEACON';
}

export class StealthMissionScene extends Phaser.Scene {
  private configData!: MissionLaunchConfig;
  private mission!: Mission;

  private playerPos = { x: 0, y: 0 };
  private playerFacingRad = 0;
  private moveTarget: { x: number; y: number } | null = null;
  private joystickVec = { x: 0, y: 0 };
  private characterState: CharacterState = 'IDLE';

  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
  };

  private agents: AgentRuntime[] = [];
  private camerasRuntime: CameraRuntime[] = [];
  private activePings: ActivePing[] = [];
  private completedInteractables = new Set<string>();
  private openDoors = new Set<string>();
  private objectives: Objective[] = [];

  private gadgetCooldowns: Record<GadgetId, number> = {
    HOLO_DECOY: 0,
    SIGNAL_SCANNER: 0,
    DISTRACTION_BEACON: 0,
    KINETIC_BOOST: 0,
    SECURITY_TOOL: 0,
  };
  private activeGadgets: Partial<Record<GadgetId, number>> = {};

  private discoveredClues: string[] = [];
  private scannedNpcIds = new Set<string>();
  private suspectedDecoyId: string | null = null;

  private elapsedSec = 0;
  private remainingSec: number | null = null;
  private alertLevel = 0;
  private timesDetected = 0;
  private wasDetectedLastFrame = false;
  private disabledTimer = 0;
  private interactHoldTimer = 0;
  private scannerPulseTimer = 0;
  private isPaused = false;
  private isFinished = false;
  private hudSyncAccumulator = 0;
  private failureReason: string | undefined;

  // Rendering layers
  private worldGfx!: Phaser.GameObjects.Graphics;
  private visionGfx!: Phaser.GameObjects.Graphics;
  private entityGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private promptText!: Phaser.GameObjects.Text;
  private badgeTexts: Phaser.GameObjects.Text[] = [];

  constructor() {
    super({ key: 'StealthMissionScene' });
  }

  public configure(cfg: MissionLaunchConfig): void {
    this.configData = cfg;
    this.mission = cfg.mission;
  }

  public create(): void {
    if (!this.mission) return;

    this.resetRuntimeState();

    const rows = this.mission.tileGrid.length;
    const cols = this.mission.tileGrid[0]?.length ?? 22;
    const worldW = cols * TILE_SIZE;
    const worldH = rows * TILE_SIZE;

    this.cameras.main.setBounds(-80, -80, worldW + 160, worldH + 160);
    this.cameras.main.setBackgroundColor('#070b12');

    this.worldGfx = this.add.graphics().setDepth(1);
    this.visionGfx = this.add.graphics().setDepth(2);
    this.entityGfx = this.add.graphics().setDepth(3);
    this.fxGfx = this.add.graphics().setDepth(4);

    this.promptText = this.add
      .text(0, 0, '', {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: '12px',
        color: '#e0f2fe',
        backgroundColor: '#0b1220dd',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5, 1)
      .setDepth(10)
      .setVisible(false);

    // Pre-allocate floating label pool for NPCs
    this.badgeTexts = this.agents.map(() =>
      this.add
        .text(0, 0, '', {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: '11px',
          color: '#f8fafc',
          backgroundColor: '#090e1acc',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5, 1)
        .setDepth(9)
    );

    this.setupInputs();
    this.drawStaticAndDynamicWorld(0);
    this.emitState();
    audioEngine.playMissionStart();
  }

  private resetRuntimeState(): void {
    this.playerPos = {
      x: (this.mission.spawn.x + 0.5) * TILE_SIZE,
      y: (this.mission.spawn.y + 0.5) * TILE_SIZE,
    };
    this.moveTarget = null;
    this.joystickVec = { x: 0, y: 0 };
    this.characterState = 'IDLE';

    this.agents = this.mission.npcs.map((n) => createAgentRuntime(n, TILE_SIZE));
    this.camerasRuntime = this.mission.cameras.map((c) => ({
      def: c,
      currentAngleRad: Phaser.Math.DegToRad(c.baseAngleDeg),
      disabledTimer: 0,
    }));
    this.activePings = [];
    this.completedInteractables.clear();
    this.openDoors.clear();
    this.objectives = this.mission.objectives.map((o) => ({
      ...o,
      currentCount: 0,
      completed: false,
    }));

    this.gadgetCooldowns = {
      HOLO_DECOY: 0,
      SIGNAL_SCANNER: 0,
      DISTRACTION_BEACON: 0,
      KINETIC_BOOST: 0,
      SECURITY_TOOL: 0,
    };
    this.activeGadgets = {};
    this.discoveredClues = [];
    this.scannedNpcIds.clear();
    this.suspectedDecoyId = null;

    this.elapsedSec = 0;
    this.remainingSec = this.mission.timeLimitSec;
    this.alertLevel = 0;
    this.timesDetected = 0;
    this.wasDetectedLastFrame = false;
    this.disabledTimer = 0;
    this.interactHoldTimer = 0;
    this.scannerPulseTimer = 0;
    this.isPaused = false;
    this.isFinished = false;
    this.failureReason = undefined;
  }

  private setupInputs(): void {
    if (!this.input.keyboard) return;
    this.keys = {
      W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      UP: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      DOWN: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      LEFT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      RIGHT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      SHIFT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      E: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      SPACE: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
    };

    this.input.keyboard.on('keydown-E', () => this.triggerInteract());
    this.input.keyboard.on('keydown-SPACE', () => this.triggerInteract());
    this.input.keyboard.on('keydown-ONE', () => this.triggerGadget('HOLO_DECOY'));
    this.input.keyboard.on('keydown-TWO', () => this.triggerGadget('SIGNAL_SCANNER'));
    this.input.keyboard.on('keydown-THREE', () => this.triggerGadget('DISTRACTION_BEACON'));
    this.input.keyboard.on('keydown-FOUR', () => this.triggerGadget('KINETIC_BOOST'));
    this.input.keyboard.on('keydown-FIVE', () => this.triggerGadget('SECURITY_TOOL'));

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.isPaused || this.isFinished) return;
      if (!this.configData.clickToMove) return;
      const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const distToPlayer = Math.hypot(worldPt.x - this.playerPos.x, worldPt.y - this.playerPos.y);
      if (distToPlayer < TILE_SIZE * 1.45) {
        this.triggerInteract();
      } else {
        this.moveTarget = { x: worldPt.x, y: worldPt.y };
      }
    });
  }

  public setJoystickVector(vx: number, vy: number): void {
    this.joystickVec = { x: vx, y: vy };
    if (Math.abs(vx) > 0.08 || Math.abs(vy) > 0.08) {
      this.moveTarget = null;
    }
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.emitState();
  }

  public triggerInteract(): void {
    if (this.isPaused || this.isFinished || this.disabledTimer > 0) return;

    // 1. Check nearby interactables
    const nearest = this.getNearestInteractable();
    if (nearest) {
      this.interactWithObject(nearest);
      return;
    }

    // 2. Check nearby Researcher NPC to interview
    const nearbyNpc = this.agents.find(
      (a) => a.def.kind === 'RESEARCHER' && Math.hypot(a.x - this.playerPos.x, a.y - this.playerPos.y) < TILE_SIZE * 1.65
    );
    if (nearbyNpc) {
      const statement = `${nearbyNpc.def.name}: "${nearbyNpc.def.clueStatement}"`;
      if (!this.discoveredClues.includes(statement)) {
        this.discoveredClues.push(statement);
      }
      audioEngine.playClick();
      this.configData.callbacks.onToast(statement, 'info');
      this.emitState();
    }
  }

  public triggerGadget(id: GadgetId): void {
    if (this.isPaused || this.isFinished || this.disabledTimer > 0) return;
    if (this.gadgetCooldowns[id] > 0) return;

    const spec = GADGETS.find((g) => g.id === id);
    if (!spec) return;

    this.gadgetCooldowns[id] = spec.cooldownSec;
    this.activeGadgets[id] = spec.durationSec;
    audioEngine.playGadget(id);

    if (id === 'HOLO_DECOY') {
      this.activePings.push({
        x: this.playerPos.x,
        y: this.playerPos.y,
        remaining: spec.durationSec,
        kind: 'HOLO_DECOY',
      });
      this.configData.callbacks.onToast('Holo Decoy projected — drawing nearby patrols.', 'info');
    } else if (id === 'DISTRACTION_BEACON') {
      const bx = this.playerPos.x + Math.cos(this.playerFacingRad) * TILE_SIZE * 2.5;
      const by = this.playerPos.y + Math.sin(this.playerFacingRad) * TILE_SIZE * 2.5;
      const clamped = this.isWalkablePixel(bx, by) ? { x: bx, y: by } : { ...this.playerPos };
      this.activePings.push({
        x: clamped.x,
        y: clamped.y,
        remaining: spec.durationSec,
        kind: 'DISTRACTION_BEACON',
      });
      this.configData.callbacks.onToast('Distraction Beacon deployed ahead.', 'info');
    } else if (id === 'SIGNAL_SCANNER') {
      this.scannerPulseTimer = 1.6;
      let decoyDetected = false;
      for (const ag of this.agents) {
        const dist = Math.hypot(ag.x - this.playerPos.x, ag.y - this.playerPos.y);
        if (ag.def.kind === 'RESEARCHER' && dist <= spec.rangeTiles * TILE_SIZE) {
          this.scannedNpcIds.add(ag.def.id);
          if (ag.def.isDecoy) {
            decoyDetected = true;
            const clue = `[SCAN] ${ag.def.name}: ${ag.def.suspiciousBehavior ?? 'Anomalous signal tampering detected.'}`;
            if (!this.discoveredClues.includes(clue)) this.discoveredClues.push(clue);
          } else {
            const clue = `[SCAN] ${ag.def.name}: Signal signature verified clean.`;
            if (!this.discoveredClues.includes(clue)) this.discoveredClues.push(clue);
          }
        }
      }
      this.configData.callbacks.onToast(
        decoyDetected
          ? 'Signal Scanner detected Decoy frequency tampering nearby!'
          : 'Signal Scanner sweep complete — security arcs highlighted.',
        decoyDetected ? 'warn' : 'info'
      );
    } else if (id === 'KINETIC_BOOST') {
      this.configData.callbacks.onToast('Kinetic Boost active (+45% speed).', 'info');
    } else if (id === 'SECURITY_TOOL') {
      let disabledCount = 0;
      for (const cam of this.camerasRuntime) {
        const cx = (cam.def.x + 0.5) * TILE_SIZE;
        const cy = (cam.def.y + 0.5) * TILE_SIZE;
        if (Math.hypot(cx - this.playerPos.x, cy - this.playerPos.y) <= spec.rangeTiles * TILE_SIZE) {
          cam.disabledTimer = spec.durationSec;
          disabledCount++;
        }
      }
      for (const ag of this.agents) {
        if (ag.def.kind === 'GUARD' && Math.hypot(ag.x - this.playerPos.x, ag.y - this.playerPos.y) <= spec.rangeTiles * TILE_SIZE) {
          ag.disabledTimer = spec.durationSec;
          disabledCount++;
        }
      }
      this.configData.callbacks.onToast(
        disabledCount > 0 ? `Security Bypass disabled ${disabledCount} unit(s) for 6s.` : 'Security Bypass pulsed — no systems in close range.',
        disabledCount > 0 ? 'success' : 'info'
      );
    }

    this.emitState();
  }

  public completePuzzle(interactableId: string): void {
    if (this.completedInteractables.has(interactableId)) return;
    this.completedInteractables.add(interactableId);
    this.advanceObjective('puzzle', interactableId);
    audioEngine.playObjectiveComplete();
    this.configData.callbacks.onToast('Terminal decryption complete.', 'success');
    this.emitState();
  }

  public accuseDecoy(npcId: string): void {
    if (this.isFinished) return;
    this.suspectedDecoyId = npcId;
    const target = this.agents.find((a) => a.def.id === npcId);
    if (!target) return;

    if (target.def.isDecoy) {
      target.disabledTimer = 999; // Containment lock on Decoy
      this.advanceObjective('identify_decoy');
      audioEngine.playObjectiveComplete();
      this.configData.callbacks.onToast(`Decoy confirmed: ${target.def.name} isolated.`, 'success');
    } else {
      this.alertLevel = Math.min(90, this.alertLevel + 35);
      audioEngine.playAlert();
      this.configData.callbacks.onToast(`False accusation on ${target.def.name}! Alert level spiked.`, 'danger');
    }
    this.emitState();
  }

  private interactWithObject(item: MapInteractable): void {
    if (item.type === 'extract') {
      const readyToExtract = this.areNonExtractPrimaryObjectivesDone();
      if (!readyToExtract) {
        this.configData.callbacks.onToast('Complete all primary objectives before extracting.', 'warn');
        audioEngine.playAlert();
        return;
      }
      this.advanceObjective('extract', item.id);
      this.finishMission(true);
      return;
    }

    if (this.completedInteractables.has(item.id)) return;

    if (item.type === 'puzzle_terminal') {
      this.interactHoldTimer = 0.4;
      this.configData.callbacks.onOpenPuzzle({
        interactableId: item.id,
        title: item.label,
        puzzleType: item.puzzleType ?? 'circuit',
      });
      return;
    }

    this.completedInteractables.add(item.id);
    this.interactHoldTimer = 0.45;
    audioEngine.playObjectiveComplete();

    if (item.type === 'switch') {
      if (item.linkedId) this.openDoors.add(item.linkedId);
      this.advanceObjective('switch', item.id);
      this.configData.callbacks.onToast(`${item.label} activated — barrier unlocked.`, 'success');
    } else if (item.type === 'terminal') {
      this.advanceObjective('terminal', item.id);
      this.configData.callbacks.onToast(`${item.label} synchronized.`, 'success');
    } else if (item.type === 'fragment') {
      this.advanceObjective('fragment', item.id);
      this.configData.callbacks.onToast(`${item.label} acquired.`, 'success');
    } else if (item.type === 'clue') {
      const text = `[LOG] ${item.label}: ${item.clueText ?? ''}`;
      if (!this.discoveredClues.includes(text)) this.discoveredClues.push(text);
      this.advanceObjective('terminal', item.id);
      this.configData.callbacks.onToast(text, 'info');
    }

    this.emitState();
  }

  private advanceObjective(type: Objective['type'], targetId?: string): void {
    for (const obj of this.objectives) {
      if (obj.completed) continue;
      if (obj.type === type && (!obj.targetId || obj.targetId === targetId)) {
        obj.currentCount = Math.min(obj.requiredCount ?? 1, obj.currentCount + 1);
        if (obj.currentCount >= (obj.requiredCount ?? 1)) {
          obj.completed = true;
        }
      }
    }
  }

  private areNonExtractPrimaryObjectivesDone(): boolean {
    return this.objectives.filter((o) => o.primary && o.type !== 'extract').every((o) => o.completed);
  }

  public update(_time: number, deltaMs: number): void {
    if (!this.mission || this.isPaused || this.isFinished) return;
    const dt = Math.min(0.05, deltaMs / 1000);

    this.elapsedSec += dt;
    if (this.remainingSec !== null) {
      this.remainingSec = Math.max(0, this.remainingSec - dt);
      if (this.remainingSec <= 0) {
        this.failureReason = 'Mission timer expired before extraction.';
        this.finishMission(false);
        return;
      }
    }

    // Update cooldowns & active gadget timers
    (Object.keys(this.gadgetCooldowns) as GadgetId[]).forEach((g) => {
      if (this.gadgetCooldowns[g] > 0) {
        this.gadgetCooldowns[g] = Math.max(0, this.gadgetCooldowns[g] - dt);
      }
      const active = this.activeGadgets[g];
      if (active !== undefined) {
        const next = active - dt;
        if (next <= 0) delete this.activeGadgets[g];
        else this.activeGadgets[g] = next;
      }
    });

    if (this.scannerPulseTimer > 0) this.scannerPulseTimer = Math.max(0, this.scannerPulseTimer - dt);
    if (this.interactHoldTimer > 0) this.interactHoldTimer = Math.max(0, this.interactHoldTimer - dt);
    if (this.disabledTimer > 0) this.disabledTimer = Math.max(0, this.disabledTimer - dt);

    this.activePings = this.activePings
      .map((p) => ({ ...p, remaining: p.remaining - dt }))
      .filter((p) => p.remaining > 0);

    // Move Player
    this.updatePlayerMovement(dt);

    // Auto-extract if standing on Extraction Pad when ready
    const ext = this.mission.interactables.find((i) => i.type === 'extract');
    if (ext && this.areNonExtractPrimaryObjectivesDone()) {
      const ex = (ext.x + 0.5) * TILE_SIZE;
      const ey = (ext.y + 0.5) * TILE_SIZE;
      if (Math.hypot(this.playerPos.x - ex, this.playerPos.y - ey) < TILE_SIZE * 0.65) {
        this.advanceObjective('extract', ext.id);
        this.finishMission(true);
        return;
      }
    }

    // Update Cameras
    for (const cam of this.camerasRuntime) {
      if (cam.disabledTimer > 0) {
        cam.disabledTimer = Math.max(0, cam.disabledTimer - dt);
      } else {
        const halfArc = Phaser.Math.DegToRad(cam.def.sweepArcDeg / 2);
        const base = Phaser.Math.DegToRad(cam.def.baseAngleDeg);
        cam.currentAngleRad = base + Math.sin(this.elapsedSec * cam.def.sweepSpeed) * halfArc;
      }
    }

    // Update AI Agents & check vision detection
    const distractionPoint = this.activePings[0] ? { x: this.activePings[0].x, y: this.activePings[0].y } : null;
    let spottedThisFrame = false;

    for (let i = 0; i < this.agents.length; i++) {
      const ag = this.agents[i];
      const seesPlayer =
        ag.def.kind === 'GUARD' &&
        ag.disabledTimer <= 0 &&
        this.isPointInCone(
          ag.x,
          ag.y,
          ag.angleRad,
          ag.def.visionRange * TILE_SIZE,
          Phaser.Math.DegToRad(ag.def.visionAngleDeg),
          this.playerPos.x,
          this.playerPos.y
        );

      if (seesPlayer) spottedThisFrame = true;

      stepAgentFSM(
        ag,
        dt,
        this.configData.difficulty,
        TILE_SIZE,
        (nx, ny) => this.isWalkablePixel(nx, ny),
        distractionPoint,
        seesPlayer,
        this.playerPos
      );
    }

    // Check Security Camera cones
    for (const cam of this.camerasRuntime) {
      if (cam.disabledTimer > 0) continue;
      const cx = (cam.def.x + 0.5) * TILE_SIZE;
      const cy = (cam.def.y + 0.5) * TILE_SIZE;
      if (
        this.isPointInCone(
          cx,
          cy,
          cam.currentAngleRad,
          cam.def.rangeTiles * TILE_SIZE,
          Phaser.Math.DegToRad(44),
          this.playerPos.x,
          this.playerPos.y
        )
      ) {
        spottedThisFrame = true;
      }
    }

    // Update Alert Level & Detection Strikes
    if (spottedThisFrame) {
      if (!this.wasDetectedLastFrame) {
        this.timesDetected++;
        audioEngine.playAlert();
      }
      const rate = this.configData.difficulty === 'EASY' ? 42 : this.configData.difficulty === 'HARD' ? 76 : 58;
      this.alertLevel = Math.min(100, this.alertLevel + rate * dt);
      this.characterState = 'DETECTED';
      if (this.alertLevel >= 100) {
        this.failureReason = 'Security lockdown triggered — operative signal compromised.';
        this.finishMission(false);
        return;
      }
    } else {
      this.alertLevel = Math.max(0, this.alertLevel - 22 * dt);
    }
    this.wasDetectedLastFrame = spottedThisFrame;

    // Smooth camera follow
    this.cameras.main.centerOn(
      Phaser.Math.Linear(this.cameras.main.scrollX + this.cameras.main.width / 2, this.playerPos.x, 0.14),
      Phaser.Math.Linear(this.cameras.main.scrollY + this.cameras.main.height / 2, this.playerPos.y, 0.14)
    );

    // Render frame
    this.drawStaticAndDynamicWorld(dt);

    // Throttled React HUD sync (~10Hz)
    this.hudSyncAccumulator += dt;
    if (this.hudSyncAccumulator >= 0.1) {
      this.hudSyncAccumulator = 0;
      this.emitState();
    }
  }

  private updatePlayerMovement(dt: number): void {
    if (this.disabledTimer > 0) {
      this.characterState = 'DISABLED';
      return;
    }

    let vx = this.joystickVec.x;
    let vy = this.joystickVec.y;

    if (this.keys) {
      if (this.keys.A.isDown || this.keys.LEFT.isDown) vx -= 1;
      if (this.keys.D.isDown || this.keys.RIGHT.isDown) vx += 1;
      if (this.keys.W.isDown || this.keys.UP.isDown) vy -= 1;
      if (this.keys.S.isDown || this.keys.DOWN.isDown) vy += 1;
    }

    if (Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05) {
      this.moveTarget = null;
      const mag = Math.hypot(vx, vy);
      vx /= mag;
      vy /= mag;
    } else if (this.moveTarget) {
      const dx = this.moveTarget.x - this.playerPos.x;
      const dy = this.moveTarget.y - this.playerPos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 6) {
        this.moveTarget = null;
      } else {
        vx = dx / dist;
        vy = dy / dist;
      }
    }

    const sprinting = Boolean(this.keys?.SHIFT.isDown);
    const boostMult = (this.activeGadgets.KINETIC_BOOST ?? 0) > 0 ? 1.45 : 1;
    const baseSpeed = (sprinting ? 235 : 172) * boostMult;

    if (Math.abs(vx) > 0.02 || Math.abs(vy) > 0.02) {
      this.playerFacingRad = Math.atan2(vy, vx);
      const nx = this.playerPos.x + vx * baseSpeed * dt;
      const ny = this.playerPos.y + vy * baseSpeed * dt;

      if (this.isWalkablePixel(nx, this.playerPos.y)) this.playerPos.x = nx;
      if (this.isWalkablePixel(this.playerPos.x, ny)) this.playerPos.y = ny;

      if (this.interactHoldTimer > 0) this.characterState = 'INTERACTING';
      else this.characterState = sprinting || boostMult > 1 ? 'RUNNING' : 'WALKING';
    } else {
      this.characterState = this.interactHoldTimer > 0 ? 'INTERACTING' : 'IDLE';
    }
  }

  private areLasersActive(): boolean {
    // Check if mission has dynamic laser cycling (Missions 08 & 10)
    if (this.mission.dynamicCycleSec) {
      const phase = this.elapsedSec % this.mission.dynamicCycleSec;
      return phase < this.mission.dynamicCycleSec * 0.58;
    }
    // Otherwise disabled if any breaker switch was flipped
    return !this.mission.interactables.some(
      (i) => i.type === 'switch' && this.completedInteractables.has(i.id) && i.linkedId?.includes('door-5a')
    ) && !this.openDoors.has('door-6');
  }

  private isWalkablePixel(px: number, py: number): boolean {
    const r = 13;
    const corners = [
      [px - r, py - r],
      [px + r, py - r],
      [px - r, py + r],
      [px + r, py + r],
    ];
    for (const [cx, cy] of corners) {
      const tx = Math.floor(cx / TILE_SIZE);
      const ty = Math.floor(cy / TILE_SIZE);
      if (ty < 0 || ty >= this.mission.tileGrid.length) return false;
      const row = this.mission.tileGrid[ty];
      if (tx < 0 || tx >= row.length) return false;
      const ch = row[tx];
      if (ch === '#' || ch === '=') return false;
      if (ch === 'D') {
        const doorObj = this.mission.interactables.find((i) => i.type === 'door' && i.x === tx && i.y === ty);
        if (doorObj && !this.openDoors.has(doorObj.id)) return false;
      }
      if (ch === 'L' && this.areLasersActive()) {
        return false;
      }
    }
    return true;
  }

  private isPointInCone(
    ox: number,
    oy: number,
    dirRad: number,
    rangePx: number,
    fovRad: number,
    tx: number,
    ty: number
  ): boolean {
    const dx = tx - ox;
    const dy = ty - oy;
    const dist = Math.hypot(dx, dy);
    if (dist > rangePx) return false;
    const angleToTarget = Math.atan2(dy, dx);
    const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToTarget - dirRad));
    if (diff > fovRad / 2) return false;

    // Raycast against solid walls '#' (glass '=' does NOT block vision cones!)
    const steps = Math.max(4, Math.ceil(dist / 14));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = ox + dx * t;
      const sy = oy + dy * t;
      const tileX = Math.floor(sx / TILE_SIZE);
      const tileY = Math.floor(sy / TILE_SIZE);
      const row = this.mission.tileGrid[tileY];
      if (!row || row[tileX] === '#') return false;
    }
    return true;
  }

  private getNearestInteractable(): MapInteractable | null {
    let best: MapInteractable | null = null;
    let bestDist = TILE_SIZE * 1.45;
    for (const item of this.mission.interactables) {
      if (item.type === 'door') continue;
      if (item.type !== 'extract' && this.completedInteractables.has(item.id)) continue;
      const ix = (item.x + 0.5) * TILE_SIZE;
      const iy = (item.y + 0.5) * TILE_SIZE;
      const d = Math.hypot(ix - this.playerPos.x, iy - this.playerPos.y);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }

  private drawStaticAndDynamicWorld(_dt: number): void {
    this.worldGfx.clear();
    this.visionGfx.clear();
    this.entityGfx.clear();
    this.fxGfx.clear();

    const lasersOn = this.areLasersActive();
    const grid = this.mission.tileGrid;

    // 1. Floor, Walls, Glass, Doors, Lasers
    for (let y = 0; y < grid.length; y++) {
      const row = grid[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        // Dark charcoal facility floor tile
        this.worldGfx.fillStyle((x + y) % 2 === 0 ? 0x0b111d : 0x0d1422, 1);
        this.worldGfx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        this.worldGfx.lineStyle(1, 0x1e293b, 0.38);
        this.worldGfx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);

        if (ch === '#') {
          // 2.5D raised dark navy structural wall
          this.worldGfx.fillStyle(0x0f172a, 1);
          this.worldGfx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          this.worldGfx.fillStyle(0x1b263b, 1);
          this.worldGfx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 10);
          this.worldGfx.lineStyle(1, 0x38bdf8, 0.22);
          this.worldGfx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 10);
        } else if (ch === '=') {
          // Translucent cyan glass security partition
          this.worldGfx.fillStyle(0x06b6d4, 0.16);
          this.worldGfx.fillRect(px + 4, py + 12, TILE_SIZE - 8, TILE_SIZE - 24);
          this.worldGfx.lineStyle(1.5, 0x22d3ee, 0.72);
          this.worldGfx.strokeRect(px + 4, py + 12, TILE_SIZE - 8, TILE_SIZE - 24);
        } else if (ch === 'D') {
          const door = this.mission.interactables.find((i) => i.type === 'door' && i.x === x && i.y === y);
          const unlocked = door ? this.openDoors.has(door.id) : false;
          this.worldGfx.fillStyle(unlocked ? 0x10b981 : 0xf43f5e, unlocked ? 0.18 : 0.28);
          this.worldGfx.fillRect(px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12);
          this.worldGfx.lineStyle(2, unlocked ? 0x10b981 : 0xf43f5e, 0.9);
          this.worldGfx.strokeRect(px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12);
        } else if (ch === 'L') {
          if (lasersOn) {
            this.worldGfx.lineStyle(3, 0xf43f5e, 0.9);
            this.worldGfx.lineBetween(px + 4, py + TILE_SIZE * 0.35, px + TILE_SIZE - 4, py + TILE_SIZE * 0.35);
            this.worldGfx.lineBetween(px + 4, py + TILE_SIZE * 0.65, px + TILE_SIZE - 4, py + TILE_SIZE * 0.65);
          } else {
            this.worldGfx.fillStyle(0x10b981, 0.18);
            this.worldGfx.fillCircle(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 6);
          }
        }
      }
    }

    // 2. Interactables
    const readyExtract = this.areNonExtractPrimaryObjectivesDone();
    for (const item of this.mission.interactables) {
      if (item.type === 'door') continue;
      const cx = (item.x + 0.5) * TILE_SIZE;
      const cy = (item.y + 0.5) * TILE_SIZE;
      const done = this.completedInteractables.has(item.id);

      if (item.type === 'extract') {
        const col = readyExtract ? 0x10b981 : 0x475569;
        this.entityGfx.fillStyle(col, readyExtract ? 0.28 : 0.12);
        this.entityGfx.fillCircle(cx, cy, 20);
        this.entityGfx.lineStyle(2, col, readyExtract ? 0.95 : 0.45);
        this.entityGfx.strokeCircle(cx, cy, 18 + Math.sin(this.elapsedSec * 4) * (readyExtract ? 2 : 0));
      } else if (item.type === 'fragment') {
        if (!done) {
          const bob = Math.sin(this.elapsedSec * 3.2) * 3;
          this.entityGfx.fillStyle(item.isSecondary ? 0xa78bfa : 0x22d3ee, 0.95);
          this.entityGfx.fillPoints(
            [
              new Phaser.Math.Vector2(cx, cy - 11 + bob),
              new Phaser.Math.Vector2(cx + 9, cy + bob),
              new Phaser.Math.Vector2(cx, cy + 11 + bob),
              new Phaser.Math.Vector2(cx - 9, cy + bob),
            ],
            true
          );
        }
      } else if (item.type === 'switch') {
        this.entityGfx.fillStyle(done ? 0x10b981 : 0xf59e0b, 0.25);
        this.entityGfx.fillRoundedRect(cx - 12, cy - 12, 24, 24, 5);
        this.entityGfx.lineStyle(2, done ? 0x10b981 : 0xf59e0b, 0.9);
        this.entityGfx.strokeRoundedRect(cx - 12, cy - 12, 24, 24, 5);
      } else {
        // terminal / puzzle_terminal / clue
        const col = done ? 0x10b981 : item.type === 'puzzle_terminal' ? 0x8b5cf6 : item.type === 'clue' ? 0xf59e0b : 0x3b82f6;
        this.entityGfx.fillStyle(0x0f172a, 1);
        this.entityGfx.fillRoundedRect(cx - 14, cy - 12, 28, 24, 4);
        this.entityGfx.lineStyle(2, col, 0.95);
        this.entityGfx.strokeRoundedRect(cx - 14, cy - 12, 28, 24, 4);
        this.entityGfx.fillStyle(col, 0.85);
        this.entityGfx.fillRect(cx - 8, cy - 6, 16, 8);
      }
    }

    // 3. Vision Cones (Guards & Cameras)
    for (const cam of this.camerasRuntime) {
      const cx = (cam.def.x + 0.5) * TILE_SIZE;
      const cy = (cam.def.y + 0.5) * TILE_SIZE;
      if (cam.disabledTimer <= 0) {
        this.drawVisionCone(cx, cy, cam.currentAngleRad, cam.def.rangeTiles * TILE_SIZE, Phaser.Math.DegToRad(44), 0xf43f5e, 0.18);
      }
      this.entityGfx.fillStyle(cam.disabledTimer > 0 ? 0x64748b : 0xf43f5e, 1);
      this.entityGfx.fillCircle(cx, cy, 7);
    }

    for (let i = 0; i < this.agents.length; i++) {
      const ag = this.agents[i];
      if (ag.def.kind === 'GUARD') {
        if (ag.disabledTimer <= 0) {
          const coneCol = ag.state === 'FOLLOW' ? 0xef4444 : ag.state === 'INVESTIGATE' ? 0xf59e0b : 0xf43f5e;
          this.drawVisionCone(
            ag.x,
            ag.y,
            ag.angleRad,
            ag.def.visionRange * TILE_SIZE,
            Phaser.Math.DegToRad(ag.def.visionAngleDeg),
            coneCol,
            ag.state === 'FOLLOW' ? 0.28 : 0.18
          );
        }
        // Guard sprite
        this.entityGfx.fillStyle(0x000000, 0.4);
        this.entityGfx.fillEllipse(ag.x, ag.y + 10, 22, 10);
        this.entityGfx.fillStyle(ag.disabledTimer > 0 ? 0x475569 : 0x1e293b, 1);
        this.entityGfx.fillCircle(ag.x, ag.y, 13);
        this.entityGfx.lineStyle(2, ag.disabledTimer > 0 ? 0x64748b : 0xf43f5e, 0.95);
        this.entityGfx.strokeCircle(ag.x, ag.y, 13);
        this.entityGfx.fillStyle(0xf43f5e, 1);
        this.entityGfx.fillCircle(ag.x + Math.cos(ag.angleRad) * 6, ag.y + Math.sin(ag.angleRad) * 6, 3.5);
      } else {
        // Researcher NPC
        const isScanned = this.scannedNpcIds.has(ag.def.id);
        const rimCol = isScanned ? (ag.def.isDecoy ? 0xf43f5e : 0x10b981) : 0x38bdf8;
        this.entityGfx.fillStyle(0x000000, 0.35);
        this.entityGfx.fillEllipse(ag.x, ag.y + 10, 20, 9);
        this.entityGfx.fillStyle(0x1e293b, 1);
        this.entityGfx.fillCircle(ag.x, ag.y, 12);
        this.entityGfx.lineStyle(2, rimCol, 0.95);
        this.entityGfx.strokeCircle(ag.x, ag.y, 12);

        if (ag.suspiciousPulseActive && ag.def.isDecoy) {
          this.fxGfx.lineStyle(1.5, 0xf59e0b, 0.7);
          this.fxGfx.strokeCircle(ag.x, ag.y, 18 + Math.sin(this.elapsedSec * 9) * 4);
        }
      }

      // Floating badge label
      const lbl = this.badgeTexts[i];
      if (lbl) {
        lbl.setPosition(ag.x, ag.y - 18);
        if (ag.def.kind === 'GUARD') {
          if (ag.disabledTimer > 0) lbl.setText('OFFLINE');
          else if (ag.state === 'FOLLOW') lbl.setText('! ALERT');
          else if (ag.state === 'INVESTIGATE') lbl.setText('? SEARCH');
          else lbl.setText('');
        } else {
          lbl.setText(ag.def.name);
        }
      }
    }

    // 4. Active Gadget FX (Holo Decoy, Distraction Beacon, Scanner Pulse)
    for (const ping of this.activePings) {
      const col = ping.kind === 'HOLO_DECOY' ? 0x22d3ee : 0xf59e0b;
      const r = 14 + ((this.elapsedSec * 28) % 18);
      this.fxGfx.fillStyle(col, 0.35);
      this.fxGfx.fillCircle(ping.x, ping.y, 9);
      this.fxGfx.lineStyle(2, col, 0.75);
      this.fxGfx.strokeCircle(ping.x, ping.y, r);
    }

    if (this.scannerPulseTimer > 0) {
      const progress = 1 - this.scannerPulseTimer / 1.6;
      const radius = progress * TILE_SIZE * 8;
      this.fxGfx.lineStyle(2.5, 0x22d3ee, Math.max(0, 1 - progress));
      this.fxGfx.strokeCircle(this.playerPos.x, this.playerPos.y, radius);
    }

    // 5. Click-to-move destination marker
    if (this.moveTarget) {
      this.fxGfx.lineStyle(1.5, 0x38bdf8, 0.7);
      this.fxGfx.strokeCircle(this.moveTarget.x, this.moveTarget.y, 9);
    }

    // 6. Player Operative
    const suitHex = SUIT_HEX[this.configData.suitColor] ?? 0x06b6d4;
    const bob = this.characterState === 'WALKING' || this.characterState === 'RUNNING' ? Math.sin(this.elapsedSec * 14) * 2 : 0;
    this.entityGfx.fillStyle(0x000000, 0.45);
    this.entityGfx.fillEllipse(this.playerPos.x, this.playerPos.y + 11, 24, 10);

    if ((this.activeGadgets.KINETIC_BOOST ?? 0) > 0) {
      this.fxGfx.lineStyle(2, 0x38bdf8, 0.65);
      this.fxGfx.strokeCircle(this.playerPos.x, this.playerPos.y, 19);
    }

    this.entityGfx.fillStyle(0x0f172a, 1);
    this.entityGfx.fillCircle(this.playerPos.x, this.playerPos.y + bob, 14);
    this.entityGfx.lineStyle(2.5, this.characterState === 'DETECTED' ? 0xf43f5e : suitHex, 1);
    this.entityGfx.strokeCircle(this.playerPos.x, this.playerPos.y + bob, 14);
    this.entityGfx.fillStyle(suitHex, 1);
    this.entityGfx.fillCircle(
      this.playerPos.x + Math.cos(this.playerFacingRad) * 7,
      this.playerPos.y + bob + Math.sin(this.playerFacingRad) * 7,
      4
    );

    // 7. Contextual Interaction Prompt
    const nearest = this.getNearestInteractable();
    const nearbyNpc = this.agents.find(
      (a) => a.def.kind === 'RESEARCHER' && Math.hypot(a.x - this.playerPos.x, a.y - this.playerPos.y) < TILE_SIZE * 1.65
    );
    if (nearest) {
      this.promptText.setText(`[E] ${nearest.label}`).setPosition(this.playerPos.x, this.playerPos.y - 24).setVisible(true);
    } else if (nearbyNpc) {
      this.promptText.setText(`[E] Talk: ${nearbyNpc.def.name}`).setPosition(this.playerPos.x, this.playerPos.y - 24).setVisible(true);
    } else {
      this.promptText.setVisible(false);
    }
  }

  private drawVisionCone(
    ox: number,
    oy: number,
    dirRad: number,
    rangePx: number,
    fovRad: number,
    color: number,
    alpha: number
  ): void {
    const rays = this.configData.graphicsQuality === 'low' ? 8 : 16;
    const pts: Phaser.Math.Vector2[] = [new Phaser.Math.Vector2(ox, oy)];
    const startAngle = dirRad - fovRad / 2;

    for (let i = 0; i <= rays; i++) {
      const a = startAngle + (fovRad * i) / rays;
      let hitX = ox + Math.cos(a) * rangePx;
      let hitY = oy + Math.sin(a) * rangePx;

      const steps = 10;
      for (let s = 1; s <= steps; s++) {
        const sx = ox + Math.cos(a) * ((rangePx * s) / steps);
        const sy = oy + Math.sin(a) * ((rangePx * s) / steps);
        const tx = Math.floor(sx / TILE_SIZE);
        const ty = Math.floor(sy / TILE_SIZE);
        const row = this.mission.tileGrid[ty];
        if (!row || row[tx] === '#') {
          hitX = sx;
          hitY = sy;
          break;
        }
      }
      pts.push(new Phaser.Math.Vector2(hitX, hitY));
    }

    this.visionGfx.fillStyle(color, alpha);
    this.visionGfx.fillPoints(pts, true);
    this.visionGfx.lineStyle(1, color, alpha + 0.15);
    this.visionGfx.strokePoints(pts, true);
  }

  private finishMission(won: boolean): void {
    if (this.isFinished) return;
    this.isFinished = true;
    this.characterState = won ? 'COMPLETED' : 'DISABLED';
    audioEngine.playMatchResult(won);
    const snapshot = this.buildStateSnapshot(won ? 'WON' : 'LOST');
    this.configData.callbacks.onStateChange(snapshot);
    this.configData.callbacks.onMissionEnd(won, snapshot);
  }

  private buildStateSnapshot(overrideStatus?: GameState['status']): GameState {
    return {
      missionId: this.mission.id,
      difficulty: this.configData.difficulty,
      status: overrideStatus ?? (this.isPaused ? 'PAUSED' : 'PLAYING'),
      characterState: this.characterState,
      elapsedSec: Math.round(this.elapsedSec),
      remainingSec: this.remainingSec !== null ? Math.ceil(this.remainingSec) : null,
      alertLevel: Math.round(this.alertLevel),
      timesDetected: this.timesDetected,
      objectives: this.objectives.map((o) => ({ ...o })),
      gadgetCooldowns: { ...this.gadgetCooldowns },
      activeGadgets: { ...this.activeGadgets },
      discoveredClues: [...this.discoveredClues],
      scannedNpcIds: Array.from(this.scannedNpcIds),
      suspectedDecoyId: this.suspectedDecoyId,
      failureReason: this.failureReason,
    };
  }

  private emitState(): void {
    this.configData.callbacks.onStateChange(this.buildStateSnapshot());
  }
}
