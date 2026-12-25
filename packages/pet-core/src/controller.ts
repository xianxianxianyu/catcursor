import { getPetPackById } from './pets.js';
import { clampNumber, lerp, lerpAngle } from './projection.js';
import {
  CANVAS_LOGICAL_SIZE,
  DEFAULT_USER_SETTINGS,
  IDLE_SIT_MS,
  IDLE_SLEEP_MS,
  PET_SIZE_SCALES,
  SWAT_DURATION_MS,
  TUMBLE_DURATION_MS,
  parseUserSettings,
  type ActivityPhase,
  type CursorSemantic,
  type PetPack,
  type ResizeAxis,
  type UserSettings,
} from './schema.js';

export interface PetRenderSnapshot {
  readonly timestampMs: number;
  readonly pointerX: number;
  readonly pointerY: number;
  readonly petX: number;
  readonly petY: number;
  /** Top-left coordinate of the tight 144x144 overlay box in viewport/screen pixels */
  readonly overlayOriginX: number;
  readonly overlayOriginY: number;
  /** Pet center inside the 144x144 canvas */
  readonly localPetX: number;
  readonly localPetY: number;
  /** Hotspot coordinate inside the 144x144 canvas */
  readonly localHotspotX: number;
  readonly localHotspotY: number;
  readonly vx: number;
  readonly vy: number;
  readonly speed: number;
  readonly ax: number;
  readonly ay: number;
  readonly heading: number;
  readonly gaitPhase: number;
  readonly breathPhase: number;
  readonly tailPhase: number;
  readonly earSpring: number;
  readonly semantic: CursorSemantic;
  readonly resizeAxis: ResizeAxis;
  readonly phase: ActivityPhase;
  readonly swatProgress: number;
  readonly tumbleProgress: number;
  readonly wakeBounce: number;
  readonly notAllowedShake: number;
  readonly scale: number;
  readonly opacity: number;
  readonly yieldActive: boolean;
  readonly targetFps: number;
  readonly hidden: boolean;
  readonly mode: UserSettings['mode'];
  readonly dragStretchX: number;
  readonly dragStretchY: number;
  readonly earTwitch: number;
  readonly idleDurationMs: number;
}

interface ShakeSample {
  readonly timeMs: number;
  readonly signX: number;
  readonly signY: number;
}

const MAX_DT_SEC = 0.05;
const SHAKE_WINDOW_MS = 460;
const SHAKE_MIN_SPEED = 540;
const SHAKE_REQUIRED_REVERSALS = 3;

export class PetController {
  private settings: UserSettings;
  private petPack: PetPack;
  private customPacks: readonly PetPack[] = [];

  private pointerX = 240;
  private pointerY = 240;
  private prevPointerX = 240;
  private prevPointerY = 240;
  private pointerSpeed = 0;
  private lastPointerMoveMs = 0;
  private initializedPointer = false;

  private petX = 256;
  private petY = 254;
  private vx = 0;
  private vy = 0;
  private ax = 0;
  private ay = 0;

  private heading = 0.25;
  private gaitPhase = 0;
  private breathPhase = 0;
  private tailPhase = 0;
  private earSpring = 0;
  private earSpringVel = 0;

  private semantic: CursorSemantic = 'default';
  private resizeAxis: ResizeAxis = 'horizontal';
  private forcedPhase: ActivityPhase | null = null;
  private phase: ActivityPhase = 'active';

  private swatStartMs = -10_000;
  private tumbleStartMs = -10_000;
  private wakeBounce = 0;
  private notAllowedPhase = 0;
  private earTwitchTimer = 0;
  private earTwitch = 0;

  private currentScale = 1.0;
  private currentOpacity = 1.0;
  private yieldOffsetX = 0;
  private yieldOffsetY = 0;

  private lastStepMs = 0;
  private lastRenderMs = -10_000;
  private displayMaxFps = 120;

  private shakeSamples: ShakeSample[] = [];
  private lastShakeSignX = 0;
  private lastShakeSignY = 0;

  constructor(
    initialSettings?: Partial<UserSettings>,
    customPacks?: readonly PetPack[],
  ) {
    if (customPacks) {
      this.customPacks = customPacks;
    }
    this.settings = parseUserSettings({ ...DEFAULT_USER_SETTINGS, ...initialSettings });
    this.petPack = getPetPackById(this.settings.activePetId, this.customPacks);
    this.currentScale = PET_SIZE_SCALES[this.settings.size];
  }

  public getSettings(): UserSettings {
    return this.settings;
  }

  public getPetPack(): PetPack {
    return this.petPack;
  }

  public updateSettings(patch: Partial<UserSettings>): UserSettings {
    const merged: UserSettings = parseUserSettings({
      ...this.settings,
      ...patch,
      smartYield: patch.smartYield
        ? { ...this.settings.smartYield, ...patch.smartYield }
        : this.settings.smartYield,
    });
    this.settings = merged;
    this.petPack = getPetPackById(merged.activePetId, this.customPacks);
    return this.settings;
  }

  public registerCustomPacks(packs: readonly PetPack[]): void {
    this.customPacks = packs;
    this.petPack = getPetPackById(this.settings.activePetId, this.customPacks);
  }

  public setDisplayMaxFps(fps: number): void {
    this.displayMaxFps = clampNumber(fps, 30, 240);
  }

  public toggleHidden(): boolean {
    this.settings = { ...this.settings, hidden: !this.settings.hidden };
    return this.settings.hidden;
  }

  public setPointer(x: number, y: number, nowMs: number): void {
    if (!this.initializedPointer) {
      this.initializedPointer = true;
      this.pointerX = x;
      this.pointerY = y;
      this.prevPointerX = x;
      this.prevPointerY = y;
      const offset = this.computeBaseCompanionOffset();
      this.petX = x + offset.x;
      this.petY = y + offset.y;
      this.lastPointerMoveMs = nowMs;
      this.lastStepMs = nowMs;
      return;
    }

    const dx = x - this.pointerX;
    const dy = y - this.pointerY;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.35) {
      const dtMs = Math.max(4, nowMs - this.lastPointerMoveMs);
      const instantSpeed = (dist / dtMs) * 1000;
      this.pointerSpeed = lerp(this.pointerSpeed, instantSpeed, 0.45);

      if (this.phase === 'sleeping' || this.phase === 'sitting') {
        this.wakeBounce = 1.0;
      }
      this.forcedPhase = null;
      this.lastPointerMoveMs = nowMs;

      // Track brisk pointer reversals to trigger cute shake-to-tumble
      if (!this.settings.reducedMotion && instantSpeed >= SHAKE_MIN_SPEED) {
        const signX = Math.abs(dx) >= 4 ? Math.sign(dx) : 0;
        const signY = Math.abs(dy) >= 4 ? Math.sign(dy) : 0;
        const reversedX = signX !== 0 && this.lastShakeSignX !== 0 && signX !== this.lastShakeSignX;
        const reversedY = signY !== 0 && this.lastShakeSignY !== 0 && signY !== this.lastShakeSignY;
        if (signX !== 0) this.lastShakeSignX = signX;
        if (signY !== 0) this.lastShakeSignY = signY;

        if (reversedX || reversedY) {
          this.shakeSamples.push({ timeMs: nowMs, signX, signY });
          this.shakeSamples = this.shakeSamples.filter((s) => nowMs - s.timeMs <= SHAKE_WINDOW_MS);
          if (
            this.shakeSamples.length >= SHAKE_REQUIRED_REVERSALS &&
            nowMs - this.tumbleStartMs > TUMBLE_DURATION_MS + 350
          ) {
            this.tumbleStartMs = nowMs;
            this.shakeSamples = [];
            this.phase = 'tumbling';
          }
        }
      }
    }

    this.prevPointerX = this.pointerX;
    this.prevPointerY = this.pointerY;
    this.pointerX = x;
    this.pointerY = y;
  }

  public setCursorSemantic(semantic: CursorSemantic, resizeAxis?: ResizeAxis): void {
    this.semantic = semantic;
    if (resizeAxis) {
      this.resizeAxis = resizeAxis;
    }
  }

  public triggerClick(nowMs: number): void {
    this.swatStartMs = nowMs;
    if (this.phase === 'sleeping' || this.phase === 'sitting') {
      this.wakeBounce = 1.0;
    }
    this.forcedPhase = null;
    this.lastPointerMoveMs = nowMs;
  }

  public triggerTumble(nowMs: number): void {
    this.tumbleStartMs = nowMs;
    this.forcedPhase = null;
    this.lastPointerMoveMs = nowMs;
    this.phase = 'tumbling';
  }

  public forceIdlePhase(phase: ActivityPhase | null, nowMs: number): void {
    this.forcedPhase = phase;
    if (phase === 'sitting') {
      this.lastPointerMoveMs = nowMs - IDLE_SIT_MS - 500;
    } else if (phase === 'sleeping') {
      this.lastPointerMoveMs = nowMs - IDLE_SLEEP_MS - 500;
    } else if (phase === 'tumbling') {
      this.tumbleStartMs = nowMs;
      this.lastPointerMoveMs = nowMs;
    } else if (phase === 'active') {
      this.lastPointerMoveMs = nowMs;
      this.wakeBounce = 0.85;
    }
  }

  public getTargetFps(nowMs: number): number {
    if (this.settings.hidden) {
      return 0;
    }
    const idleMs = Math.max(0, nowMs - this.lastPointerMoveMs);
    const swatActive = nowMs - this.swatStartMs <= SWAT_DURATION_MS + 40;
    const tumbleActive = nowMs - this.tumbleStartMs <= TUMBLE_DURATION_MS;

    if (swatActive || tumbleActive || this.semantic === 'wait' || this.semantic === 'not-allowed') {
      return Math.min(this.displayMaxFps, 120);
    }
    if (this.phase === 'sleeping') {
      return 10;
    }
    if (this.phase === 'sitting') {
      return 24;
    }
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > 18 || this.pointerSpeed > 25 || idleMs < 1_500) {
      return Math.min(this.displayMaxFps, 120);
    }
    return 30;
  }

  public shouldRender(nowMs: number): boolean {
    const targetFps = this.getTargetFps(nowMs);
    if (targetFps <= 0) {
      return false;
    }
    const minIntervalMs = 1000 / targetFps;
    if (nowMs - this.lastRenderMs >= minIntervalMs - 0.5) {
      this.lastRenderMs = nowMs;
      return true;
    }
    return false;
  }

  public step(nowMs: number): PetRenderSnapshot {
    if (this.lastStepMs === 0) {
      this.lastStepMs = nowMs;
      this.lastPointerMoveMs = nowMs;
    }

    const dtSec = clampNumber((nowMs - this.lastStepMs) / 1000, 0.001, MAX_DT_SEC);
    this.lastStepMs = nowMs;

    // Decay pointer speed smoothly when pointer stops
    const timeSinceMoveMs = Math.max(0, nowMs - this.lastPointerMoveMs);
    if (timeSinceMoveMs > 48) {
      this.pointerSpeed *= Math.exp(-dtSec * 14);
      if (this.pointerSpeed < 2) this.pointerSpeed = 0;
    }

    // Determine activity phase
    const tumbleElapsed = nowMs - this.tumbleStartMs;
    const tumbleProgress =
      tumbleElapsed >= 0 && tumbleElapsed <= TUMBLE_DURATION_MS
        ? tumbleElapsed / TUMBLE_DURATION_MS
        : 0;

    if (tumbleProgress > 0) {
      this.phase = 'tumbling';
    } else if (this.forcedPhase) {
      this.phase = this.forcedPhase;
    } else if (timeSinceMoveMs >= IDLE_SLEEP_MS) {
      this.phase = 'sleeping';
    } else if (timeSinceMoveMs >= IDLE_SIT_MS) {
      this.phase = 'sitting';
    } else {
      this.phase = 'active';
    }

    // Compute Smart Yield adjustments (scale, opacity, backoff offset)
    const yieldState = this.computeSmartYield();
    const baseSizeScale = PET_SIZE_SCALES[this.settings.size];
    const targetScale = baseSizeScale * yieldState.scaleMultiplier;
    const targetOpacity = yieldState.opacity;

    const blendRate = this.settings.reducedMotion ? 1 : 1 - Math.exp(-dtSec * 15);
    this.currentScale = lerp(this.currentScale, targetScale, blendRate);
    this.currentOpacity = lerp(this.currentOpacity, targetOpacity, blendRate);
    this.yieldOffsetX = lerp(this.yieldOffsetX, yieldState.offsetX, blendRate);
    this.yieldOffsetY = lerp(this.yieldOffsetY, yieldState.offsetY, blendRate);

    // Compute desired pet target coordinate
    const baseOffset = this.computeBaseCompanionOffset();
    const targetX = this.pointerX + baseOffset.x + this.yieldOffsetX;
    const targetY = this.pointerY + baseOffset.y + this.yieldOffsetY;

    // Spring-damper physics tuned by pet personality + user stiffness
    const stiffnessFactor =
      this.settings.stiffness * this.petPack.traits.defaultStiffness;
    const dampingFactor = this.petPack.traits.defaultDamping;

    const baseOmega = this.settings.mode === 'avatar' ? 28 : 15.5;
    const omega = baseOmega * Math.sqrt(clampNumber(stiffnessFactor, 0.3, 2.5));
    const stiffnessK = omega * omega;
    const dampingC = 2 * omega * 0.86 * dampingFactor;

    const prevVx = this.vx;
    const prevVy = this.vy;

    if (this.settings.reducedMotion) {
      this.petX = targetX;
      this.petY = targetY;
      this.vx = 0;
      this.vy = 0;
      this.ax = 0;
      this.ay = 0;
    } else {
      const dispX = targetX - this.petX;
      const dispY = targetY - this.petY;
      const forceX = dispX * stiffnessK - this.vx * dampingC;
      const forceY = dispY * stiffnessK - this.vy * dampingC;

      this.vx += forceX * dtSec;
      this.vy += forceY * dtSec;
      this.petX += this.vx * dtSec;
      this.petY += this.vy * dtSec;

      this.ax = (this.vx - prevVx) / dtSec;
      this.ay = (this.vy - prevVy) / dtSec;
    }

    const speed = Math.hypot(this.vx, this.vy);

    // Update heading: follow velocity when trotting, or gently face cursor hotspot
    if (this.semantic === 'wait') {
      this.heading = lerpAngle(this.heading, this.heading + dtSec * 5.6, 1);
    } else if (speed > 26 && this.phase === 'active') {
      const velocityAngle = Math.atan2(this.vy, this.vx);
      this.heading = lerpAngle(this.heading, velocityAngle, 1 - Math.exp(-dtSec * 12));
    } else if (this.phase !== 'sleeping') {
      const toHotspotX = this.pointerX - this.petX;
      const toHotspotY = this.pointerY - this.petY;
      if (Math.hypot(toHotspotX, toHotspotY) > 3) {
        const lookAngle = Math.atan2(toHotspotY, toHotspotX);
        this.heading = lerpAngle(this.heading, lookAngle, 1 - Math.exp(-dtSec * 5.5));
      }
    }

    // Gait & secondary animation phases
    const gaitSpeedMul =
      this.petPack.traits.gait === 'hop'
        ? 0.048
        : this.petPack.traits.gait === 'waddle'
          ? 0.032
          : 0.042;
    this.gaitPhase += Math.min(speed, 700) * gaitSpeedMul * dtSec;

    const breathRate = this.phase === 'sleeping' ? 1.8 : this.phase === 'sitting' ? 2.6 : 3.4;
    this.breathPhase += dtSec * breathRate;

    const tailRate = this.semantic === 'pointer' ? 7.2 : this.phase === 'sleeping' ? 1.2 : 4.2;
    this.tailPhase += dtSec * (tailRate + Math.min(speed * 0.008, 4.5));

    // Secondary spring for floppy ears / capybara citrus wobble
    const earAccel =
      clampNumber(-this.ay * 0.0028 + Math.sin(this.gaitPhase * 2) * (speed > 20 ? 0.8 : 0), -25, 25);
    const earForce = -this.earSpring * 52 - this.earSpringVel * 7.2 + earAccel;
    this.earSpringVel += earForce * dtSec;
    this.earSpring = clampNumber(this.earSpring + this.earSpringVel * dtSec, -1.2, 1.2);

    // Subtle ear twitch on text cursor
    if (this.semantic === 'text') {
      this.earTwitchTimer += dtSec;
      const cycle = this.earTwitchTimer % 2.4;
      this.earTwitch = cycle < 0.18 ? Math.sin((cycle / 0.18) * Math.PI) : 0;
    } else {
      this.earTwitch = lerp(this.earTwitch, 0, 1 - Math.exp(-dtSec * 14));
    }

    // Not-allowed quick head shake
    if (this.semantic === 'not-allowed') {
      this.notAllowedPhase += dtSec * 22;
    } else {
      this.notAllowedPhase = 0;
    }

    // Decay wake bounce
    if (this.wakeBounce > 0.001) {
      this.wakeBounce *= Math.exp(-dtSec * 10);
    } else {
      this.wakeBounce = 0;
    }

    // Swat progress (<= 120ms snappy pulse)
    const swatElapsed = nowMs - this.swatStartMs;
    const swatProgress =
      swatElapsed >= 0 && swatElapsed <= SWAT_DURATION_MS
        ? swatElapsed / SWAT_DURATION_MS
        : 0;

    // Drag squash-and-stretch for grabbing state
    let dragStretchX = 1.0;
    let dragStretchY = 1.0;
    if (this.semantic === 'grabbing') {
      const accelMag = clampNumber(Math.hypot(this.ax, this.ay) / 6000, 0, 0.24);
      const velMag = clampNumber(speed / 1200, 0, 0.22);
      const amount = Math.max(accelMag, velMag);
      dragStretchX = 1 + amount;
      dragStretchY = 1 / Math.sqrt(dragStretchX);
    }

    // Keep overlay bounding box (144x144) anchored around pet center
    const halfCanvas = CANVAS_LOGICAL_SIZE / 2;
    const overlayOriginX = this.petX - halfCanvas;
    const overlayOriginY = this.petY - halfCanvas;

    const localPetX = halfCanvas;
    const localPetY = halfCanvas;
    const localHotspotX = clampNumber(this.pointerX - overlayOriginX, 6, CANVAS_LOGICAL_SIZE - 6);
    const localHotspotY = clampNumber(this.pointerY - overlayOriginY, 6, CANVAS_LOGICAL_SIZE - 6);

    return {
      timestampMs: nowMs,
      pointerX: this.pointerX,
      pointerY: this.pointerY,
      petX: this.petX,
      petY: this.petY,
      overlayOriginX,
      overlayOriginY,
      localPetX,
      localPetY,
      localHotspotX,
      localHotspotY,
      vx: this.vx,
      vy: this.vy,
      speed,
      ax: this.ax,
      ay: this.ay,
      heading: this.heading,
      gaitPhase: this.gaitPhase,
      breathPhase: this.breathPhase,
      tailPhase: this.tailPhase,
      earSpring: this.earSpring,
      semantic: this.semantic,
      resizeAxis: this.resizeAxis,
      phase: this.phase,
      swatProgress,
      tumbleProgress,
      wakeBounce: this.wakeBounce,
      notAllowedShake: this.semantic === 'not-allowed' ? Math.sin(this.notAllowedPhase) : 0,
      scale: this.currentScale,
      opacity: this.currentOpacity,
      yieldActive: yieldState.active,
      targetFps: this.getTargetFps(nowMs),
      hidden: this.settings.hidden,
      mode: this.settings.mode,
      dragStretchX,
      dragStretchY,
      earTwitch: this.earTwitch,
      idleDurationMs: timeSinceMoveMs,
    };
  }

  private computeBaseCompanionOffset(): { readonly x: number; readonly y: number } {
    if (this.settings.mode === 'avatar') {
      // Nose/ear tip sits right on the hotspot; subtle vertical center offset so nose hits (pointerX, pointerY)
      const scale = PET_SIZE_SCALES[this.settings.size];
      const noseForward = (this.petPack.proportions.bodyLength * 0.45 + this.petPack.proportions.headRadius * 0.9) * scale;
      return {
        x: -Math.cos(this.heading) * noseForward * 0.48,
        y: -Math.sin(this.heading) * noseForward * 0.34 + 4 * scale,
      };
    }

    // Companion mode: trail 14-18px behind/beside hardware cursor hotspot
    const moveDx = this.pointerX - this.prevPointerX;
    const moveDy = this.pointerY - this.prevPointerY;
    const moveLen = Math.hypot(moveDx, moveDy);
    const companionDist = 16;

    if (moveLen > 2.5 && this.pointerSpeed > 90) {
      return {
        x: (-moveDx / moveLen) * companionDist + 4,
        y: (-moveDy / moveLen) * companionDist + 8,
      };
    }

    // Rest snugly at bottom-right of hardware cursor tip so tip stays 100% clear
    return { x: 15, y: 14 };
  }

  private computeSmartYield(): {
    readonly active: boolean;
    readonly scaleMultiplier: number;
    readonly opacity: number;
    readonly offsetX: number;
    readonly offsetY: number;
  } {
    const sy = this.settings.smartYield;

    if (this.semantic === 'text' && sy.yieldOnText) {
      // Shrink ~25% and move cleanly bottom-right so it never blocks text input
      return {
        active: true,
        scaleMultiplier: 0.75,
        opacity: 0.92,
        offsetX: this.settings.mode === 'avatar' ? 28 : 16,
        offsetY: this.settings.mode === 'avatar' ? 24 : 15,
      };
    }

    if (this.semantic === 'crosshair' && sy.yieldOnCrosshair) {
      // Fade to ~25% opacity and back off 32px
      return {
        active: true,
        scaleMultiplier: 0.85,
        opacity: 0.25,
        offsetX: 24,
        offsetY: 22, // hypot(24, 22) ~= 32.5px backoff
      };
    }

    if (
      sy.yieldOnRapidMotion &&
      this.pointerSpeed >= sy.rapidMotionThresholdPxPerSec
    ) {
      return {
        active: true,
        scaleMultiplier: 0.92,
        opacity: this.settings.mode === 'avatar' ? 0.45 : 0.62,
        offsetX: 10,
        offsetY: 10,
      };
    }

    return {
      active: false,
      scaleMultiplier: 1.0,
      opacity: 1.0,
      offsetX: 0,
      offsetY: 0,
    };
  }
}
