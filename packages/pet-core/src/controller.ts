import { getPetPackById } from './pets.js';
import { clampNumber, lerp, lerpAngle, normalizeAngle } from './projection.js';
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

export const TAIL_NODE_COUNT = 12;

export interface PoseWeights {
  readonly sit: number;
  readonly sleep: number;
  readonly pointer: number;
  readonly grab: number;
  readonly grabbing: number;
  readonly resize: number;
  readonly wait: number;
  readonly notAllowed: number;
  readonly tumble: number;
}

export interface PetRenderSnapshot {
  readonly timestampMs: number;
  /** Exact synchronous pixel-locked hotspot X (0px spring lag, 0px breathing drift) */
  readonly pointerX: number;
  /** Exact synchronous pixel-locked hotspot Y (0px spring lag, 0px breathing drift) */
  readonly pointerY: number;
  readonly petX: number;
  readonly petY: number;
  /** Top-left coordinate of the tight 144x144 overlay box in viewport/screen pixels */
  readonly overlayOriginX: number;
  readonly overlayOriginY: number;
  /** Pet center inside the 144x144 canvas */
  readonly localPetX: number;
  readonly localPetY: number;
  /** Clamped hotspot coordinate inside the 144x144 canvas for paw-aiming & gaze */
  readonly localHotspotX: number;
  readonly localHotspotY: number;
  /** Unclamped relative hotspot offset from pet center (for exact directional aiming) */
  readonly relHotspotX: number;
  readonly relHotspotY: number;
  readonly vx: number;
  readonly vy: number;
  readonly speed: number;
  readonly ax: number;
  readonly ay: number;
  /** Torso yaw (follows headYaw smoothly via shortest-angle wrap) */
  readonly heading: number;
  /** Head yaw (leads immediately toward velocity / cursor hotspot) */
  readonly headYaw: number;
  /** Smoothed angular turning rate (rad/s) for banking & tail whip */
  readonly turnRate: number;
  /** Distance-driven stride cycle phase (radians) — zero foot-sliding */
  readonly gaitPhase: number;
  /** 0 when stationary, smoothly 1 when walking/running */
  readonly moveBlend: number;
  /** 0 at walk speed, smoothly 1 at brisk sprint */
  readonly runBlend: number;
  readonly breathPhase: number;
  readonly tailPhase: number;
  /** 12-segment travelling damped wave lateral sway along tail */
  readonly tailSway: readonly number[];
  /** Primary floppy-ear / accessory secondary spring */
  readonly earSpring: number;
  /** Distal 2nd-segment floppy-ear spring */
  readonly earSpring2: number;
  /** Micro-inertia offset for capybara yuzu accessory */
  readonly citrusOffsetX: number;
  readonly citrusOffsetY: number;
  /** Natural periodic eye blink (0 = open, 1 = closed) */
  readonly blinkAmount: number;
  readonly semantic: CursorSemantic;
  readonly resizeAxis: ResizeAxis;
  readonly phase: ActivityPhase;
  /** Smoothly interpolated continuous pose blend weights (zero frame snaps) */
  readonly poseWeights: PoseWeights;
  readonly swatProgress: number;
  /** Deterministic click state machine channels */
  readonly isPointerDown: boolean;
  readonly dragLatched: boolean;
  /** Frame-0 instant press latch (1.0 on pointerdown, held while down, decays on up) */
  readonly clickPressAmount: number;
  /** Crisp rebound pulse on pointerup */
  readonly releaseRebound: number;
  /** Second-tap crisp accent on rapid double-click */
  readonly doubleClickAccent: number;
  readonly holdDurationMs: number;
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
const FIXED_SUBSTEP_SEC = 1 / 240;
const MAX_SUBSTEPS = 12;
const SHAKE_WINDOW_MS = 460;
const SHAKE_MIN_SPEED = 540;
const SHAKE_REQUIRED_REVERSALS = 3;
const DRAG_THRESHOLD_PX = 4.0;
const DOUBLE_CLICK_WINDOW_MS = 320;
const BLINK_DURATION_SEC = 0.135;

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

  private heading = 0.22;
  private headYaw = 0.22;
  private turnRate = 0;
  private gaitPhase = 0;
  private moveBlend = 0;
  private runBlend = 0;
  private breathPhase = 0;
  private tailPhase = 0;

  private tailSway: number[] = new Array<number>(TAIL_NODE_COUNT).fill(0);
  private tailVel: number[] = new Array<number>(TAIL_NODE_COUNT).fill(0);

  private earSpring = 0;
  private earSpringVel = 0;
  private earSpring2 = 0;
  private earSpring2Vel = 0;
  private citrusOffsetX = 0;
  private citrusOffsetY = 0;
  private citrusVelX = 0;
  private citrusVelY = 0;

  private blinkCooldownSec = 3.2;
  private blinkTimerSec = -1;
  private blinkAmount = 0;

  private semantic: CursorSemantic = 'default';
  private resizeAxis: ResizeAxis = 'horizontal';
  private forcedPhase: ActivityPhase | null = null;
  private phase: ActivityPhase = 'active';

  // Continuous pose weights for seamless zero-snap blending
  private wSit = 0;
  private wSleep = 0;
  private wPointer = 0;
  private wGrab = 0;
  private wGrabbing = 0;
  private wResize = 0;
  private wWait = 0;
  private wNotAllowed = 0;
  private wTumble = 0;

  // Deterministic click state machine
  private isPointerDown = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownMs = -10_000;
  private pointerUpMs = -10_000;
  private doubleClickMs = -10_000;
  private lastPointerDownMs = -10_000;
  private dragLatched = false;
  private clickPressAmount = 0;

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

    // Deterministic drag latch (> 4px while held)
    if (this.isPointerDown && !this.dragLatched) {
      const dragDist = Math.hypot(x - this.pointerDownX, y - this.pointerDownY);
      if (dragDist > DRAG_THRESHOLD_PX) {
        this.dragLatched = true;
        if (this.semantic === 'grab') {
          this.semantic = 'grabbing';
        }
      }
    }

    if (dist > 0.35) {
      const dtMs = Math.max(4, nowMs - this.lastPointerMoveMs);
      const instantSpeed = (dist / dtMs) * 1000;
      this.pointerSpeed = lerp(this.pointerSpeed, instantSpeed, 0.45);

      if (this.phase === 'sleeping' || this.phase === 'sitting') {
        this.wakeBounce = 1.0;
      }
      this.forcedPhase = null;
      this.lastPointerMoveMs = nowMs;

      // Track brisk pointer reversals to trigger cute shake-to-tumble (suppressed while dragging)
      if (!this.settings.reducedMotion && !this.isPointerDown && instantSpeed >= SHAKE_MIN_SPEED) {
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
    // While drag-latched in grabbing, do not oscillate back to grab/default
    if (this.dragLatched && this.semantic === 'grabbing' && (semantic === 'grab' || semantic === 'default')) {
      return;
    }
    this.semantic = semantic;
    if (resizeAxis) {
      this.resizeAxis = resizeAxis;
    }
  }

  /**
   * Deterministic frame-0 pointerdown latch:
   * - Immediately updates hotspot (hx, hy) synchronously
   * - Instant frame-0 clickPressAmount = 1.0 (zero ramp delay)
   * - Detects rapid double-click (<320ms) for crisp second-tap accent
   * - Keeps press held while button remains down
   */
  public pointerDown(x: number, y: number, nowMs: number, button = 0): void {
    this.setPointer(x, y, nowMs);
    if (button !== 0) {
      return;
    }

    const isRapidDouble = nowMs - this.lastPointerDownMs <= DOUBLE_CLICK_WINDOW_MS;
    this.lastPointerDownMs = nowMs;
    this.pointerDownMs = nowMs;
    this.pointerDownX = x;
    this.pointerDownY = y;
    this.isPointerDown = true;
    this.dragLatched = false;

    this.clickPressAmount = 1.0;
    this.swatStartMs = nowMs;
    if (isRapidDouble) {
      this.doubleClickMs = nowMs;
    }

    if (this.phase === 'sleeping' || this.phase === 'sitting') {
      this.wakeBounce = 1.0;
    }
    this.forcedPhase = null;
    this.lastPointerMoveMs = nowMs;
  }

  /**
   * Deterministic pointerup release:
   * - Releases hold & drag latch cleanly
   * - Triggers crisp spring release rebound
   */
  public pointerUp(x: number, y: number, nowMs: number, button = 0): void {
    this.setPointer(x, y, nowMs);
    if (button !== 0) {
      return;
    }
    if (this.isPointerDown) {
      this.pointerUpMs = nowMs;
    }
    this.isPointerDown = false;
    this.dragLatched = false;
  }

  /** Backwards-compatible fire-and-forget click trigger (instant press pulse) */
  public triggerClick(nowMs: number): void {
    const isRapidDouble = nowMs - this.lastPointerDownMs <= DOUBLE_CLICK_WINDOW_MS;
    this.lastPointerDownMs = nowMs;
    this.pointerDownMs = nowMs;
    this.swatStartMs = nowMs;
    this.clickPressAmount = 1.0;
    if (isRapidDouble) {
      this.doubleClickMs = nowMs;
    }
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

  /** Snap pose weights & orientation immediately (useful for deterministic frame-capture & thumbnails) */
  public snapPoseForCapture(headingRad: number, headYawRad = headingRad): void {
    this.heading = normalizeAngle(headingRad);
    this.headYaw = normalizeAngle(headYawRad);
    this.turnRate = 0;
    this.wSit = this.phase === 'sitting' ? 1 : 0;
    this.wSleep = this.phase === 'sleeping' ? 1 : 0;
    this.wTumble = this.phase === 'tumbling' ? 1 : 0;
    this.wPointer = this.semantic === 'pointer' ? 1 : 0;
    this.wGrab = this.semantic === 'grab' ? 1 : 0;
    this.wGrabbing = this.semantic === 'grabbing' ? 1 : 0;
    this.wResize = this.semantic === 'resize' ? 1 : 0;
    this.wWait = this.semantic === 'wait' ? 1 : 0;
    this.wNotAllowed = this.semantic === 'not-allowed' ? 1 : 0;
  }

  public getTargetFps(nowMs: number): number {
    if (this.settings.hidden) {
      return 0;
    }
    const idleMs = Math.max(0, nowMs - this.lastPointerMoveMs);
    const swatActive =
      this.isPointerDown ||
      nowMs - this.swatStartMs <= SWAT_DURATION_MS + 60 ||
      nowMs - this.pointerUpMs <= 160 ||
      nowMs - this.doubleClickMs <= 220 ||
      this.clickPressAmount > 0.03;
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
    if (speed > 14 || this.pointerSpeed > 20 || idleMs < 1_500) {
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

    // Smooth continuous pose channel blending (zero abrupt frame snaps)
    const poseRate = this.settings.reducedMotion ? 1 : 1 - Math.exp(-dtSec * 12);
    const fastPoseRate = this.settings.reducedMotion ? 1 : 1 - Math.exp(-dtSec * 18);
    this.wSit = lerp(this.wSit, this.phase === 'sitting' ? 1 : 0, poseRate);
    this.wSleep = lerp(this.wSleep, this.phase === 'sleeping' ? 1 : 0, poseRate);
    this.wTumble = lerp(this.wTumble, this.phase === 'tumbling' ? 1 : 0, fastPoseRate);
    this.wPointer = lerp(this.wPointer, this.semantic === 'pointer' ? 1 : 0, fastPoseRate);
    this.wGrab = lerp(this.wGrab, this.semantic === 'grab' ? 1 : 0, fastPoseRate);
    this.wGrabbing = lerp(
      this.wGrabbing,
      this.semantic === 'grabbing' || (this.dragLatched && this.semantic === 'grab') ? 1 : 0,
      fastPoseRate,
    );
    this.wResize = lerp(this.wResize, this.semantic === 'resize' ? 1 : 0, fastPoseRate);
    this.wWait = lerp(this.wWait, this.semantic === 'wait' ? 1 : 0, poseRate);
    this.wNotAllowed = lerp(this.wNotAllowed, this.semantic === 'not-allowed' ? 1 : 0, fastPoseRate);

    // Compute desired pet target coordinate
    const baseOffset = this.computeBaseCompanionOffset();
    const targetX = this.pointerX + baseOffset.x + this.yieldOffsetX;
    const targetY = this.pointerY + baseOffset.y + this.yieldOffsetY;

    // Sub-stepped critically-damped spring physics (60Hz/120Hz/240Hz identical feel, zero jitter)
    const stiffnessFactor =
      this.settings.stiffness * this.petPack.traits.defaultStiffness;
    const dampingFactor = this.petPack.traits.defaultDamping;

    const baseOmega = this.settings.mode === 'avatar' ? 34 : 15.2;
    const omega = baseOmega * Math.sqrt(clampNumber(stiffnessFactor, 0.3, 2.5));
    const stiffnessK = omega * omega;
    // Critically damped zeta ~ 0.94 * dampingFactor for zero jittery overshoot
    const dampingC = 2 * omega * 0.94 * dampingFactor;

    const substeps = this.settings.reducedMotion
      ? 1
      : clampNumber(Math.ceil(dtSec / FIXED_SUBSTEP_SEC), 1, MAX_SUBSTEPS);
    const subDt = dtSec / substeps;

    const strideLenPx = this.computeStrideLengthPx();
    const prevHeading = this.heading;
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
      for (let s = 0; s < substeps; s += 1) {
        const dispX = targetX - this.petX;
        const dispY = targetY - this.petY;
        const forceX = dispX * stiffnessK - this.vx * dampingC;
        const forceY = dispY * stiffnessK - this.vy * dampingC;

        // Semi-implicit Euler at 240Hz substep = rock-solid symplectic stability
        this.vx += forceX * subDt;
        this.vy += forceY * subDt;
        this.petX += this.vx * subDt;
        this.petY += this.vy * subDt;

        // Distance-driven stride integration (zero foot-sliding!)
        const subSpeed = Math.hypot(this.vx, this.vy);
        if (subSpeed > 3 && this.phase === 'active') {
          const ds = Math.min(subSpeed, 900) * subDt;
          this.gaitPhase = (this.gaitPhase + (ds / strideLenPx) * Math.PI * 2) % (Math.PI * 200);
        }
      }

      this.ax = (this.vx - prevVx) / dtSec;
      this.ay = (this.vy - prevVy) / dtSec;
    }

    const speed = Math.hypot(this.vx, this.vy);

    // Smooth locomotion blend channels (returns legs gracefully to neutral stance on stop)
    const targetMoveBlend =
      this.phase === 'active' && !this.settings.reducedMotion
        ? clampNumber((speed - 8) / 72, 0, 1)
        : 0;
    const targetRunBlend =
      this.phase === 'active' && !this.settings.reducedMotion
        ? clampNumber((speed - 180) / 360, 0, 1)
        : 0;
    this.moveBlend = lerp(this.moveBlend, targetMoveBlend, 1 - Math.exp(-dtSec * 14));
    this.runBlend = lerp(this.runBlend, targetRunBlend, 1 - Math.exp(-dtSec * 10));

    // Lead-and-follow orientation: headYaw leads swiftly, bodyYaw follows smoothly
    const toHotspotX = this.pointerX - this.petX;
    const toHotspotY = this.pointerY - this.petY;
    const distToHotspot = Math.hypot(toHotspotX, toHotspotY);

    if (this.semantic === 'wait') {
      this.heading = normalizeAngle(this.heading + dtSec * 5.2);
      this.headYaw = normalizeAngle(this.heading + 0.42);
    } else if (this.phase !== 'sleeping') {
      let desiredHeadYaw = this.headYaw;
      let desiredBodyYaw = this.heading;

      if (speed > 28 && this.phase === 'active') {
        const velAngle = Math.atan2(this.vy, this.vx);
        desiredBodyYaw = velAngle;
        // Head anticipates slightly toward hotspot when close, or leads along velocity
        if (distToHotspot > 6 && distToHotspot < 110) {
          const hotAngle = Math.atan2(toHotspotY, toHotspotX);
          desiredHeadYaw = lerpAngle(velAngle, hotAngle, 0.42);
        } else {
          desiredHeadYaw = velAngle;
        }
        this.headYaw = lerpAngle(this.headYaw, desiredHeadYaw, 1 - Math.exp(-dtSec * 18));
        this.heading = lerpAngle(this.heading, desiredBodyYaw, 1 - Math.exp(-dtSec * 10.5));
      } else if (distToHotspot > 3.5) {
        // Viewer-friendly 3/4 look angle when settled beside cursor: face horizontally toward
        // the pointer while maintaining a slight forward tilt (+Y) so the user always sees
        // the pet's expressive anime face instead of the back of its head!
        const friendlyY = Math.max(toHotspotY * 0.22, 10);
        const lookAngle = Math.atan2(friendlyY, toHotspotX);
        this.headYaw = lerpAngle(this.headYaw, lookAngle, 1 - Math.exp(-dtSec * 14));
        const yawGap = Math.abs(normalizeAngle(this.headYaw - this.heading));
        const bodyFollowRate = yawGap > 0.45 ? 7.5 : 3.8;
        this.heading = lerpAngle(this.heading, this.headYaw, 1 - Math.exp(-dtSec * bodyFollowRate));
      }

      // Clamp head-to-body twist within realistic anatomical neck range (±0.85 rad)
      const neckTwist = clampNumber(normalizeAngle(this.headYaw - this.heading), -0.85, 0.85);
      this.headYaw = normalizeAngle(this.heading + neckTwist);
    }

    const rawTurnRate = normalizeAngle(this.heading - prevHeading) / dtSec;
    this.turnRate = lerp(this.turnRate, clampNumber(rawTurnRate, -14, 14), 1 - Math.exp(-dtSec * 14));

    // Organic breathing & periodic natural blinking
    const breathRate = this.phase === 'sleeping' ? 1.7 : this.phase === 'sitting' ? 2.5 : 3.2;
    this.breathPhase += dtSec * breathRate;

    if (this.phase === 'sleeping' || this.phase === 'tumbling' || this.settings.reducedMotion) {
      this.blinkAmount = 0;
      this.blinkTimerSec = -1;
    } else if (this.blinkTimerSec >= 0) {
      this.blinkTimerSec += dtSec;
      if (this.blinkTimerSec >= BLINK_DURATION_SEC) {
        this.blinkTimerSec = -1;
        this.blinkAmount = 0;
        // Deterministic pseudo-organic interval 3.2..5.0s
        const jitter = Math.abs(Math.sin(nowMs * 0.0017)) * 1.8;
        this.blinkCooldownSec = 3.2 + jitter;
      } else {
        this.blinkAmount = Math.sin((this.blinkTimerSec / BLINK_DURATION_SEC) * Math.PI);
      }
    } else {
      this.blinkCooldownSec -= dtSec;
      if (this.blinkCooldownSec <= 0) {
        this.blinkTimerSec = 0;
      }
      this.blinkAmount = 0;
    }

    // 12-segment travelling damped wave tail physics with turn & brake inertia
    const tailRate =
      this.semantic === 'pointer'
        ? 6.6
        : this.phase === 'sleeping'
          ? 1.15
          : this.phase === 'sitting'
            ? 2.8
            : 3.9;
    this.tailPhase += dtSec * (tailRate + Math.min(speed * 0.006, 3.8));

    const tailWagAmp =
      this.phase === 'sleeping'
        ? 0.22
        : this.semantic === 'pointer'
          ? 0.95
          : this.petPack.species === 'dog'
            ? 1.15
            : 0.65;
    const rootTarget =
      Math.sin(this.tailPhase) * tailWagAmp - clampNumber(this.turnRate * 0.24, -1.6, 1.6);

    const tailSubDt = Math.min(dtSec, 0.025);
    for (let i = 0; i < TAIL_NODE_COUNT; i += 1) {
      const t = i / (TAIL_NODE_COUNT - 1);
      const prevNode = i === 0 ? rootTarget : (this.tailSway[i - 1] ?? 0);
      const waveBias = Math.sin(this.tailPhase - t * 2.7) * tailWagAmp * (0.35 + t * 0.85);
      const targetNode = lerp(prevNode, waveBias, 0.24) - this.turnRate * 0.14 * t;
      const stiffness = 62 - t * 22;
      const damping = 10.5 - t * 2.2;
      const cur = this.tailSway[i] ?? 0;
      const vel = this.tailVel[i] ?? 0;
      const acc = (targetNode - cur) * stiffness - vel * damping;
      const nextVel = vel + acc * tailSubDt;
      const nextVal = clampNumber(cur + nextVel * tailSubDt, -2.4, 2.4);
      this.tailVel[i] = nextVel;
      this.tailSway[i] = nextVal;
    }

    // 2-segment secondary spring for lop-bunny floppy ears & step bounce
    const gaitBounceImpulse =
      Math.sin(this.gaitPhase * 2) * this.moveBlend * (this.petPack.traits.gait === 'hop' ? 2.2 : 0.9);
    const earAccel1 = clampNumber(-this.ay * 0.0032 + gaitBounceImpulse * 4.5, -28, 28);
    const earForce1 = -this.earSpring * 54 - this.earSpringVel * 7.0 + earAccel1;
    this.earSpringVel += earForce1 * dtSec;
    this.earSpring = clampNumber(this.earSpring + this.earSpringVel * dtSec, -1.35, 1.35);

    // Distal ear segment trails proximal segment with realistic weight lag
    const earForce2 =
      (this.earSpring - this.earSpring2) * 44 - this.earSpring2Vel * 5.8 - this.ax * 0.0014;
    this.earSpring2Vel += earForce2 * dtSec;
    this.earSpring2 = clampNumber(this.earSpring2 + this.earSpring2Vel * dtSec, -1.6, 1.6);

    // Gentle micro-inertia for capybara perched citrus (stays stably balanced on crown)
    const citrusTargetX = clampNumber(-this.ax * 0.00028, -1.4, 1.4);
    const citrusTargetY = clampNumber(-this.ay * 0.00028, -1.2, 1.2);
    this.citrusVelX += ((citrusTargetX - this.citrusOffsetX) * 68 - this.citrusVelX * 11.5) * dtSec;
    this.citrusVelY += ((citrusTargetY - this.citrusOffsetY) * 68 - this.citrusVelY * 11.5) * dtSec;
    this.citrusOffsetX = clampNumber(this.citrusOffsetX + this.citrusVelX * dtSec, -1.8, 1.8);
    this.citrusOffsetY = clampNumber(this.citrusOffsetY + this.citrusVelY * dtSec, -1.6, 1.6);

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

    // Deterministic click animation channels
    const swatElapsed = nowMs - this.swatStartMs;
    const swatProgress =
      swatElapsed >= 0 && swatElapsed <= SWAT_DURATION_MS
        ? swatElapsed / SWAT_DURATION_MS
        : 0;

    if (this.isPointerDown) {
      // Held deterministically while button stays pressed
      this.clickPressAmount = lerp(this.clickPressAmount, 0.9, 1 - Math.exp(-dtSec * 18));
    } else if (swatProgress > 0) {
      this.clickPressAmount = Math.max(0, 1 - swatProgress * 0.85);
    } else {
      this.clickPressAmount *= Math.exp(-dtSec * 24);
      if (this.clickPressAmount < 0.005) this.clickPressAmount = 0;
    }

    const releaseElapsed = nowMs - this.pointerUpMs;
    const releaseRebound =
      !this.isPointerDown && releaseElapsed >= 0 && releaseElapsed <= 140
        ? Math.max(0, 1 - releaseElapsed / 140)
        : 0;

    const dblElapsed = nowMs - this.doubleClickMs;
    const doubleClickAccent =
      dblElapsed >= 0 && dblElapsed <= 200
        ? Math.max(0, 1 - dblElapsed / 200)
        : 0;

    const holdDurationMs = this.isPointerDown ? Math.max(0, nowMs - this.pointerDownMs) : 0;

    // Drag squash-and-stretch for grabbing state
    let dragStretchX = 1.0;
    let dragStretchY = 1.0;
    if (this.wGrabbing > 0.02) {
      const accelMag = clampNumber(Math.hypot(this.ax, this.ay) / 5600, 0, 0.22);
      const velMag = clampNumber(speed / 1150, 0, 0.2);
      const amount = Math.max(accelMag, velMag) * this.wGrabbing;
      dragStretchX = 1 + amount;
      dragStretchY = 1 / Math.sqrt(dragStretchX);
    }

    // Tight 144x144 overlay anchored around pet center
    const halfCanvas = CANVAS_LOGICAL_SIZE / 2;
    const overlayOriginX = this.petX - halfCanvas;
    const overlayOriginY = this.petY - halfCanvas;

    const localPetX = halfCanvas;
    const localPetY = halfCanvas;
    const relHotspotX = this.pointerX - this.petX;
    const relHotspotY = this.pointerY - this.petY;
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
      relHotspotX,
      relHotspotY,
      vx: this.vx,
      vy: this.vy,
      speed,
      ax: this.ax,
      ay: this.ay,
      heading: this.heading,
      headYaw: this.headYaw,
      turnRate: this.turnRate,
      gaitPhase: this.gaitPhase,
      moveBlend: this.moveBlend,
      runBlend: this.runBlend,
      breathPhase: this.breathPhase,
      tailPhase: this.tailPhase,
      tailSway: this.tailSway.slice(),
      earSpring: this.earSpring,
      earSpring2: this.earSpring2,
      citrusOffsetX: this.citrusOffsetX,
      citrusOffsetY: this.citrusOffsetY,
      blinkAmount: this.blinkAmount,
      semantic: this.semantic,
      resizeAxis: this.resizeAxis,
      phase: this.phase,
      poseWeights: {
        sit: this.wSit,
        sleep: this.wSleep,
        pointer: this.wPointer,
        grab: this.wGrab,
        grabbing: this.wGrabbing,
        resize: this.wResize,
        wait: this.wWait,
        notAllowed: this.wNotAllowed,
        tumble: this.wTumble,
      },
      swatProgress,
      isPointerDown: this.isPointerDown,
      dragLatched: this.dragLatched,
      clickPressAmount: this.clickPressAmount,
      releaseRebound,
      doubleClickAccent,
      holdDurationMs,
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

  private computeStrideLengthPx(): number {
    const scale = Math.max(0.5, this.currentScale);
    const legLen = this.petPack.proportions.legLength;
    switch (this.petPack.traits.gait) {
      case 'hop':
        return legLen * 4.4 * scale;
      case 'trot':
        return legLen * 2.9 * scale;
      case 'waddle':
        return legLen * 2.6 * scale;
      case 'lope':
        return legLen * 3.4 * scale;
      case 'prowl':
      default:
        return legLen * 3.1 * scale;
    }
  }

  private computeBaseCompanionOffset(): { readonly x: number; readonly y: number } {
    const scale = PET_SIZE_SCALES[this.settings.size];

    if (this.settings.mode === 'avatar') {
      // Avatar mode (real OS cursor directly usable, ZERO reticle!):
      // Hugs tightly beside the bottom-right of the real mouse pointer with near-0 latency
      // while leaving crisp breathing room around the OS arrow tip (zero overlap with ears!).
      return {
        x: 31 * scale,
        y: 30 * scale,
      };
    }

    // Companion mode: playful spring trailing behind/beside the real mouse cursor
    const moveDx = this.pointerX - this.prevPointerX;
    const moveDy = this.pointerY - this.prevPointerY;
    const moveLen = Math.hypot(moveDx, moveDy);
    const companionDist = 20;

    if (moveLen > 2.5 && this.pointerSpeed > 90) {
      return {
        x: (-moveDx / moveLen) * companionDist + 4,
        y: (-moveDy / moveLen) * companionDist + 8,
      };
    }

    // Rest warmly at bottom-right of real cursor tip so tip stays 100% clear
    return { x: 16, y: 15 };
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
      return {
        active: true,
        scaleMultiplier: 0.75,
        opacity: 0.92,
        offsetX: this.settings.mode === 'avatar' ? 28 : 16,
        offsetY: this.settings.mode === 'avatar' ? 24 : 15,
      };
    }

    if (this.semantic === 'crosshair' && sy.yieldOnCrosshair) {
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
