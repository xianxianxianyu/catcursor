import { TAIL_NODE_COUNT, type PetRenderSnapshot } from './controller.js';
import {
  CAMERA_COS_ELEV,
  clampNumber,
  lerp,
  normalizeAngle,
  projectPoint3D,
  solveTwoBoneIK,
  transformHeadLocal,
  type ProjectedPoint,
  type RigTransform,
  type Vec3,
} from './projection.js';
import { CANVAS_LOGICAL_SIZE, type PetPack, type ResizeAxis } from './schema.js';

export interface Canvas2DLike {
  save(): void;
  restore(): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  strokeText?(text: string, x: number, y: number): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  clip?(): void;
  fillRect?(x: number, y: number, w: number, h: number): void;
  drawImage?(...args: unknown[]): void;
  createRadialGradient?(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradient;
  createLinearGradient?(x0: number, y0: number, x1: number, y1: number): CanvasGradient;
  globalCompositeOperation?: GlobalCompositeOperation;
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
}

export interface RenderPetOptions {
  readonly surfaceTheme?: 'light' | 'dark';
  readonly clear?: boolean;
  /** Disable offscreen silhouette caching (e.g. for custom vector inspection) */
  readonly forceDirectVector?: boolean;
}

interface DrawPart {
  readonly depth: number;
  readonly drawSilhouette: (ctx: Canvas2DLike, pad: number) => void;
  readonly drawBody: (ctx: Canvas2DLike) => void;
}

interface SpineSample {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

// Reusable 2x HiDPI offscreen canvases for razor-sharp unified anime die-cut sticker compositing
const OFFSCREEN_SCALE = 2;
const OFFSCREEN_PX = CANVAS_LOGICAL_SIZE * OFFSCREEN_SCALE;

interface OffscreenPipeline {
  readonly bodyCanvas: HTMLCanvasElement;
  readonly bodyCtx: CanvasRenderingContext2D;
  readonly maskCanvas: HTMLCanvasElement;
  readonly maskCtx: CanvasRenderingContext2D;
  readonly compCanvas: HTMLCanvasElement;
  readonly compCtx: CanvasRenderingContext2D;
}

let cachedPipeline: OffscreenPipeline | null = null;

function getOffscreenPipeline(targetCtx: Canvas2DLike): OffscreenPipeline | null {
  if (typeof targetCtx.drawImage !== 'function') {
    return null;
  }
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  if (cachedPipeline) {
    return cachedPipeline;
  }
  const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] | null => {
    const c = document.createElement('canvas');
    c.width = OFFSCREEN_PX;
    c.height = OFFSCREEN_PX;
    const cx = c.getContext('2d');
    if (!cx) return null;
    return [c, cx];
  };
  const b = make();
  const m = make();
  const comp = make();
  if (!b || !m || !comp) {
    return null;
  }
  cachedPipeline = {
    bodyCanvas: b[0],
    bodyCtx: b[1],
    maskCanvas: m[0],
    maskCtx: m[1],
    compCanvas: comp[0],
    compCtx: comp[1],
  };
  return cachedPipeline;
}

// 24-direction circular dilation for ultra-smooth anime ink contour & bold vinyl sticker border
const OUTLINE_DIRECTIONS: readonly (readonly [number, number])[] = Array.from(
  { length: 24 },
  (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)] as const;
  },
);

function parseHexRgb(hex: string): readonly [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [32, 34, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function shadeHex(hex: string, amount: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const target = amount >= 0 ? 255 : 10;
  const t = clampNumber(Math.abs(amount), 0, 1);
  const nr = Math.round(r + (target - r) * t);
  const ng = Math.round(g + (target - g) * t);
  const nb = Math.round(b + (target - b) * t);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

function getResizeAngle(axis: ResizeAxis): number {
  switch (axis) {
    case 'horizontal':
      return 0;
    case 'vertical':
      return Math.PI / 2;
    case 'diag-nesw':
      return -Math.PI / 4;
    case 'diag-nwse':
      return Math.PI / 4;
    default: {
      const _exhaustive: never = axis;
      return _exhaustive;
    }
  }
}

function drawCircle(ctx: Canvas2DLike, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.4, r), 0, Math.PI * 2);
  ctx.fill();
}

function drawSparkleStar(ctx: Canvas2DLike, x: number, y: number, size: number): void {
  const inner = size * 0.32;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + inner, y - inner);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + inner, y + inner);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - inner, y + inner);
  ctx.lineTo(x - size, y);
  ctx.lineTo(x - inner, y - inner);
  ctx.closePath();
  ctx.fill();
}

/**
 * Exact external-tangent hull bridging two circles (ax, ay, ra) -> (bx, by, rb).
 * Produces a seamless, pinch-free organic tapered capsule for torsos, limbs, ears, and tails.
 */
function pathTaperedHull(
  ctx: Canvas2DLike,
  ax: number,
  ay: number,
  ra: number,
  bx: number,
  by: number,
  rb: number,
): void {
  const rA = Math.max(0.35, ra);
  const rB = Math.max(0.35, rb);
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy);

  ctx.beginPath();
  if (d <= Math.abs(rA - rB) + 0.08) {
    if (rA >= rB) {
      ctx.arc(ax, ay, rA, 0, Math.PI * 2);
    } else {
      ctx.arc(bx, by, rB, 0, Math.PI * 2);
    }
    ctx.closePath();
    return;
  }

  const angle = Math.atan2(dy, dx);
  const cosAlpha = clampNumber((rA - rB) / d, -1, 1);
  const alpha = Math.acos(cosAlpha);
  const a1 = angle + alpha;
  const a2 = angle - alpha;

  ctx.arc(ax, ay, rA, a1, a2, false);
  ctx.arc(bx, by, rB, a2, a1, false);
  ctx.closePath();
}

function fillTaperedHull(
  ctx: Canvas2DLike,
  ax: number,
  ay: number,
  ra: number,
  bx: number,
  by: number,
  rb: number,
): void {
  pathTaperedHull(ctx, ax, ay, ra, bx, by, rb);
  ctx.fill();
}

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Densifies a spine/limb/tail chain via Catmull-Rom spline interpolation so every
 * transition between pelvis -> waist -> chest -> neck -> head is C1-smooth with zero pinch.
 */
function sampleSmoothSpine(
  nodes: readonly SpineSample[],
  subdivisionsPerSpan: number,
): SpineSample[] {
  if (nodes.length <= 1) return [...nodes];
  const out: SpineSample[] = [];
  const lastIdx = nodes.length - 1;
  for (let i = 0; i < lastIdx; i += 1) {
    const n0 = nodes[Math.max(0, i - 1)]!;
    const n1 = nodes[i]!;
    const n2 = nodes[i + 1]!;
    const n3 = nodes[Math.min(lastIdx, i + 2)]!;
    const steps = i === lastIdx - 1 ? subdivisionsPerSpan : subdivisionsPerSpan - 1;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / subdivisionsPerSpan;
      out.push({
        x: catmullRom1D(n0.x, n1.x, n2.x, n3.x, t),
        y: catmullRom1D(n0.y, n1.y, n2.y, n3.y, t),
        r: Math.max(0.5, catmullRom1D(n0.r, n1.r, n2.r, n3.r, t)),
      });
    }
  }
  return out;
}

function fillSmoothChain(
  ctx: Canvas2DLike,
  samples: readonly SpineSample[],
  rOffset = 0,
  yOffset = 0,
): void {
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    fillTaperedHull(
      ctx,
      a.x,
      a.y + yOffset,
      Math.max(0.6, a.r + rOffset),
      b.x,
      b.y + yOffset,
      Math.max(0.6, b.r + rOffset),
    );
  }
}

/**
 * Plush curved anime ear with soft rounded tip and wide organic base that seats seamlessly into skull.
 */
function fillCurvedEar(
  ctx: Canvas2DLike,
  baseOuter: ProjectedPoint,
  baseInner: ProjectedPoint,
  tip: ProjectedPoint,
  bulge: number,
  pad = 0,
): void {
  const midOuterX = (baseOuter.x + tip.x) * 0.5 + (baseOuter.x - baseInner.x) * bulge;
  const midOuterY = (baseOuter.y + tip.y) * 0.5 + (baseOuter.y - baseInner.y) * bulge;
  const midInnerX = (baseInner.x + tip.x) * 0.5 + (baseInner.x - baseOuter.x) * (bulge * 0.62);
  const midInnerY = (baseInner.y + tip.y) * 0.5 + (baseInner.y - baseOuter.y) * (bulge * 0.62);

  // Pull ear tip slightly rounded via twin control handles around tip
  const tipL = {
    x: lerp(midOuterX, tip.x, 0.84),
    y: lerp(midOuterY, tip.y, 0.84),
  };
  const tipR = {
    x: lerp(midInnerX, tip.x, 0.84),
    y: lerp(midInnerY, tip.y, 0.84),
  };

  ctx.beginPath();
  ctx.moveTo(baseOuter.x, baseOuter.y);
  ctx.quadraticCurveTo(midOuterX, midOuterY, tipL.x, tipL.y);
  ctx.quadraticCurveTo(tip.x, tip.y, tipR.x, tipR.y);
  ctx.quadraticCurveTo(midInnerX, midInnerY, baseInner.x, baseInner.y);
  ctx.closePath();
  ctx.fill();
  if (pad > 0) {
    ctx.lineWidth = pad * 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

/**
 * Asymmetric quadruped stance/swing stride curve driven by distance-integrated phase:
 * - Stance (0..0.58): foot stays planted on ground moving linearly backward -> ZERO foot-sliding
 * - Swing  (0.58..1): foot lifts cleanly in a smooth parabolic arc forward
 */
function sampleStrideCycle(phaseRad: number): { readonly forward: number; readonly lift: number } {
  const u = (((phaseRad / (Math.PI * 2)) % 1) + 1) % 1;
  const stanceSplit = 0.58;
  if (u < stanceSplit) {
    const t = u / stanceSplit;
    return {
      forward: 1 - 2 * t,
      lift: 0,
    };
  }
  const s = (u - stanceSplit) / (1 - stanceSplit);
  const eased = 0.5 - 0.5 * Math.cos(s * Math.PI);
  return {
    forward: -1 + 2 * eased,
    lift: Math.sin(s * Math.PI),
  };
}

function buildSculptedPetParts(
  snapshot: PetRenderSnapshot,
  petPack: PetPack,
): {
  readonly parts: DrawPart[];
  readonly transform: RigTransform;
  readonly headPos: ProjectedPoint;
  readonly hopLift: number;
  readonly isSleeping: boolean;
  readonly isWait: boolean;
  readonly isResize: boolean;
  readonly isNotAllowed: boolean;
  readonly isTumbling: boolean;
} {
  const p = petPack.proportions;
  const pal = petPack.palette;
  const traits = petPack.traits;
  const scale = snapshot.scale;
  const w = snapshot.poseWeights;

  const isSleeping = snapshot.phase === 'sleeping';
  const isWait = snapshot.semantic === 'wait';
  const isResize = snapshot.semantic === 'resize';
  const isNotAllowed = snapshot.semantic === 'not-allowed';
  const isTumbling = snapshot.phase === 'tumbling';

  const moveBlend = snapshot.moveBlend * (1 - w.sleep) * (1 - w.sit);
  const runBlend = snapshot.runBlend * moveBlend;
  const clickActive = Math.max(
    snapshot.clickPressAmount,
    Math.sin(snapshot.swatProgress * Math.PI),
  );
  const isHappy =
    w.tumble > 0.25 || snapshot.doubleClickAccent > 0.16 || snapshot.wakeBounce > 0.35;

  // Continuous smoothly blended body transform
  let hopLift = 0;
  let pitch = 0;
  let roll = clampNumber(-snapshot.turnRate * 0.025 * moveBlend, -0.18, 0.18);
  let stretchX = snapshot.dragStretchX;
  let stretchY = snapshot.dragStretchY;
  let stretchZ = 1.0;

  // Locomotion gait vertical arc & bouncy squash-and-stretch
  if (traits.gait === 'hop') {
    const hopCycle = Math.max(0, Math.sin(snapshot.gaitPhase));
    const landSquash = Math.max(0, -Math.sin(snapshot.gaitPhase));
    hopLift += Math.pow(hopCycle, 0.82) * (7.8 + runBlend * 3.8) * moveBlend;
    pitch += Math.cos(snapshot.gaitPhase) * 0.24 * moveBlend;
    stretchX *= 1 + hopCycle * 0.1 * moveBlend - landSquash * 0.06 * moveBlend;
    stretchZ *= 1 + hopCycle * 0.08 * moveBlend - landSquash * 0.1 * moveBlend;
  } else if (traits.gait === 'trot') {
    hopLift += Math.abs(Math.sin(snapshot.gaitPhase)) * 3.2 * moveBlend;
    roll += Math.sin(snapshot.gaitPhase) * 0.08 * moveBlend;
  } else if (traits.gait === 'waddle') {
    hopLift += Math.abs(Math.sin(snapshot.gaitPhase)) * 1.4 * moveBlend;
    roll += Math.sin(snapshot.gaitPhase) * 0.15 * moveBlend;
  } else {
    hopLift += Math.abs(Math.sin(snapshot.gaitPhase)) * (2.2 + runBlend * 1.6) * moveBlend;
    pitch += Math.sin(snapshot.gaitPhase * 2) * 0.05 * moveBlend;
  }

  // Wake bounce
  if (snapshot.wakeBounce > 0.01) {
    hopLift += Math.sin(snapshot.wakeBounce * Math.PI) * 6.0;
    stretchZ *= 1 + snapshot.wakeBounce * 0.12;
  }

  // Sit & Sleep continuous blending
  pitch += lerp(0, -0.32, w.sit);
  stretchX *= lerp(1, 0.9, w.sit);
  stretchZ *= lerp(1, 1.05, w.sit);

  stretchX *= lerp(1, 0.9, w.sleep);
  stretchY *= lerp(1, 1.16, w.sleep);
  stretchZ *= lerp(1, 0.72, w.sleep);

  // Pointer crouch & click strike lunge + release rebound
  pitch += w.pointer * 0.12 + clickActive * 0.14 - snapshot.releaseRebound * 0.07;
  stretchZ *= 1 - w.pointer * 0.07 - clickActive * 0.09 + snapshot.releaseRebound * 0.06;
  stretchX *= 1 + w.pointer * 0.05 + clickActive * 0.1;

  // Grab / grabbing cling
  pitch -= w.grab * 0.09;
  hopLift += w.grabbing * 3.0;
  roll += clampNumber(snapshot.vx * 0.00045, -0.22, 0.22) * w.grabbing;

  // Not-allowed puff up
  stretchX *= 1 + w.notAllowed * 0.09;
  stretchY *= 1 + w.notAllowed * 0.14;
  stretchZ *= 1 + w.notAllowed * 0.08;
  roll += snapshot.notAllowedShake * 0.13 * w.notAllowed;

  // Tumble roll & hop
  if (w.tumble > 0.01) {
    const t = snapshot.tumbleProgress;
    roll += t * Math.PI * 2 * w.tumble;
    hopLift += Math.sin(t * Math.PI) * 14 * w.tumble;
  }

  // Gentle organic breathing
  const breath = Math.sin(snapshot.breathPhase) * (0.024 + w.sleep * 0.014);
  stretchY *= 1 + breath;
  stretchZ *= 1 - breath * 0.5;

  const activeYaw = isNotAllowed
    ? snapshot.heading + snapshot.notAllowedShake * 0.3
    : snapshot.heading;

  const transform: RigTransform = {
    centerX: snapshot.localPetX,
    centerY: snapshot.localPetY + 10.0 * scale,
    scale,
    yaw: activeYaw,
    pitch,
    roll,
    stretchX,
    stretchY,
    stretchZ,
    liftZ: hopLift,
    screenStretchAngle: isResize ? getResizeAngle(snapshot.resizeAxis) : undefined,
    screenStretchAmount: isResize ? 1 + 0.34 * Math.max(w.resize, 0.5) : undefined,
  };

  // Clean 2-tone anime cel-shading color tokens (crisp & vibrant, NOT muddy gradients!)
  const coatBase = pal.coat;
  const coatCelShadow = petPack.id === 'black-cat' ? '#11131C' : shadeHex(pal.coat, -0.17);
  const coatFar = petPack.id === 'black-cat' ? '#131520' : shadeHex(pal.coat, -0.19);
  const coatCelHighlight = petPack.id === 'black-cat' ? '#485170' : shadeHex(pal.coat, 0.28);
  const inkColor = pal.outlineDark;

  // Core anatomical spine landmarks (compact plush chibi proportions)
  const legZ = lerp(p.legLength, 1.3, w.sleep);
  const bodyZ = legZ + p.bodyHeight * 0.4;
  const pelvisX = -p.bodyLength * 0.42;
  const waistX = -p.bodyLength * 0.02;
  const chestX = p.bodyLength * 0.36;
  const neckX = p.bodyLength * 0.5;

  const spineArch =
    petPack.species === 'cat'
      ? 1.1 + w.notAllowed * 2.6
      : petPack.species === 'fox'
        ? 0.8
        : petPack.species === 'bunny'
          ? 1.6
          : 0.4;

  const pelvisLocal: Vec3 = { x: pelvisX, y: 0, z: bodyZ - w.sit * 2.6 };
  const waistLocal: Vec3 = { x: waistX, y: 0, z: bodyZ + spineArch - w.sit * 0.6 };
  const chestLocal: Vec3 = { x: chestX, y: 0, z: bodyZ + 0.8 + w.sit * 2.0 };
  const neckLocal: Vec3 = {
    x: lerp(neckX, chestX * 0.72, w.sleep),
    y: lerp(0, p.bodyWidth * 0.2, w.sleep),
    z: bodyZ + p.bodyHeight * 0.22 + w.sit * 3.0 - w.sleep * 1.8,
  };

  // Relative head lead-and-follow twist (clamped to smooth anatomical range)
  const relHeadYaw = clampNumber(
    normalizeAngle(snapshot.headYaw - activeYaw) * (1 - w.sleep),
    -0.78,
    0.78,
  );
  const relHeadPitch =
    -0.05 - w.sit * 0.1 + w.pointer * 0.07 + clickActive * 0.07 - runBlend * 0.05;

  // Seat chibi head warmly onto neck so head <-> neck <-> shoulders form ONE lush curve
  const headCenterOffset: Vec3 = {
    x: p.headRadius * (petPack.species === 'capybara' ? 0.26 : 0.22),
    y: lerp(0, p.bodyWidth * 0.14, w.sleep),
    z: p.headRadius * 0.28,
  };
  const headLocal = transformHeadLocal(neckLocal, headCenterOffset, relHeadYaw, relHeadPitch);
  const headBridgeLocal = transformHeadLocal(
    neckLocal,
    { x: headCenterOffset.x * 0.52, y: headCenterOffset.y * 0.5, z: headCenterOffset.z * 0.45 },
    relHeadYaw * 0.6,
    relHeadPitch * 0.5,
  );

  const pelvisPos = projectPoint3D(pelvisLocal, transform);
  const waistPos = projectPoint3D(waistLocal, transform);
  const chestPos = projectPoint3D(chestLocal, transform);
  const neckPos = projectPoint3D(neckLocal, transform);
  const headBridgePos = projectPoint3D(headBridgeLocal, transform);
  const headPos = projectPoint3D(headLocal, transform);

  // Chibi-plush torso radii (generous smooth transitions, zero pinched waist or neck!)
  const baseBodyR = p.bodyWidth * p.chubbiness * 0.62 * scale;
  const headR = p.headRadius * scale;
  const pelvisR =
    baseBodyR *
    (petPack.species === 'bunny'
      ? 1.12
      : petPack.species === 'capybara'
        ? 1.06
        : petPack.species === 'fox'
          ? 0.98
          : 1.02);
  const waistR =
    baseBodyR *
    (petPack.species === 'cat' || petPack.species === 'fox'
      ? 0.94
      : petPack.species === 'capybara'
        ? 1.08
        : 1.01);
  const chestR =
    baseBodyR *
    (petPack.species === 'dog'
      ? 1.06
      : petPack.species === 'capybara'
        ? 1.05
        : 1.0);
  const neckR = Math.max(chestR * 0.86, headR * 0.78);
  const headBridgeR = headR * 0.88;

  const parts: DrawPart[] = [];

  // =========================================================================
  // 1. SEAMLESS PLUSH PHYSICS TAIL (flared rump root -> smooth Catmull-Rom curve)
  // =========================================================================
  const tailCtrlPts: ProjectedPoint[] = [];
  const tailCtrlRadii: number[] = [];

  for (let i = 0; i < TAIL_NODE_COUNT; i += 1) {
    const t = i / (TAIL_NODE_COUNT - 1);
    const swayVal = (snapshot.tailSway[i] ?? 0) * 4.0;
    // Start node 0 snugly inside rump (+2.2x) so tail flows smoothly out of pelvis with zero V-notch!
    const rootInset = (1 - Math.min(1, t * 4.2)) * 2.4;
    let tx = pelvisLocal.x + rootInset - t * p.tailLength;
    let ty = swayVal * (0.2 + t * 0.85);
    let tz =
      pelvisLocal.z +
      0.8 +
      Math.sin(t * Math.PI * 0.95) * (p.tailLength * 0.44) +
      Math.pow(t, 1.45) * (p.tailLength * 0.22);

    if (traits.tailStyle === 'curled') {
      // Shiba/Corgi big fluffy plush donut-curl tail nestled smoothly over rump
      const a = t * Math.PI * 1.52;
      tx = pelvisLocal.x + rootInset * 0.8 - 0.8 - Math.sin(a) * (p.tailLength * 0.44);
      ty = swayVal * 0.22 + Math.cos(a * 0.5) * 1.0;
      tz = pelvisLocal.z + 2.0 + (1 - Math.cos(a)) * (p.tailLength * 0.36);
    } else if (traits.tailStyle === 'bushy') {
      // Red fox huge lush anime kitsune brush tail sweeping in one fluid S-arc
      tx = pelvisLocal.x + rootInset - 0.6 - t * p.tailLength * 0.96;
      ty = swayVal * (0.25 + t * 0.92);
      tz = pelvisLocal.z + 0.6 + Math.sin(t * Math.PI * 1.08) * 5.6 - t * 1.4;
    } else if (traits.tailStyle === 'pom') {
      tx = pelvisLocal.x - 1.8 - t * 2.6;
      ty = swayVal * 0.14;
      tz = pelvisLocal.z - 0.2 + t * 1.3;
    } else if (traits.tailStyle === 'stub') {
      tx = pelvisLocal.x - 0.8 - t * 2.2;
      ty = swayVal * 0.12;
      tz = pelvisLocal.z - 1.0;
    }

    if (w.sleep > 0.01) {
      const a = t * Math.PI * 1.2;
      const sx = pelvisLocal.x + Math.sin(a) * p.bodyLength * 0.54;
      const sy = -p.bodyWidth * 0.56 - Math.cos(a) * 4.2;
      const sz = 2.6 + t * 0.5;
      tx = lerp(tx, sx, w.sleep);
      ty = lerp(ty, sy, w.sleep);
      tz = lerp(tz, sz, w.sleep);
    }
    if (w.wait > 0.01) {
      const a = t * Math.PI * 1.3;
      const wx = pelvisLocal.x - Math.sin(a) * p.tailLength * 0.56;
      const wy = Math.cos(a) * 10.0;
      const wz = pelvisLocal.z + 2.0 + t * 2.8;
      tx = lerp(tx, wx, w.wait);
      ty = lerp(ty, wy, w.wait);
      tz = lerp(tz, wz, w.wait);
    }

    tailCtrlPts.push(projectPoint3D({ x: tx, y: ty, z: tz }, transform));

    // Plush tapered profile with flared rump fairing at t=0..0.22
    const baseR = p.tailThickness * 0.58 * scale * (1 + w.notAllowed * 0.28);
    const rootFlare = Math.pow(Math.max(0, 1 - t / 0.26), 1.6) * Math.max(0, pelvisR * 0.42 - baseR * 0.35);
    let profile = 1.06 - t * 0.36;
    if (traits.tailStyle === 'bushy') {
      // Huge plush kitsune brush: swells richly in mid-tail and tapers gently to a soft anime point
      profile = 0.64 + Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.94;
      if (t > 0.86) profile *= lerp(1, 0.44, (t - 0.86) / 0.14);
    } else if (traits.tailStyle === 'curled') {
      // Smooth full donut-plume (no scalloped pinch)
      profile = 0.84 + Math.sin(t * Math.PI * 0.82) * 0.42;
    } else if (traits.tailStyle === 'sleek') {
      // Chunky plush anime cat tail tapering smoothly to a soft rounded tip
      profile = 1.06 - Math.pow(t, 1.35) * 0.34;
    }
    tailCtrlRadii.push(Math.max(1.8 * scale, baseR * profile + rootFlare));
  }

  if (traits.tailStyle === 'pom') {
    // Lop-bunny fluffy multi-lobe cotton pom tail
    const pomCenter = tailCtrlPts[tailCtrlPts.length - 1] ?? pelvisPos;
    const pomR = p.tailThickness * 0.96 * scale;
    parts.push({
      depth: pomCenter.depth,
      drawSilhouette: (c, pad) => {
        drawCircle(c, pomCenter.x, pomCenter.y, pomR + pad);
        drawCircle(c, pomCenter.x - pomR * 0.34, pomCenter.y - pomR * 0.22, pomR * 0.66 + pad);
        drawCircle(c, pomCenter.x + pomR * 0.28, pomCenter.y + pomR * 0.18, pomR * 0.62 + pad);
      },
      drawBody: (c) => {
        c.fillStyle = pal.coatSecondary;
        drawCircle(c, pomCenter.x, pomCenter.y + pomR * 0.14, pomR * 0.98);
        c.fillStyle = pal.belly;
        drawCircle(c, pomCenter.x, pomCenter.y - pomR * 0.04, pomR * 0.92);
        drawCircle(c, pomCenter.x - pomR * 0.34, pomCenter.y - pomR * 0.24, pomR * 0.64);
        drawCircle(c, pomCenter.x + pomR * 0.26, pomCenter.y - pomR * 0.16, pomR * 0.56);
      },
    });
  } else if (traits.tailStyle !== 'stub') {
    // Subdivide tail into 22 silky-smooth interpolated segments so curled/brush/whip tails never show ridges!
    const smoothTail: { readonly x: number; readonly y: number; readonly depth: number; readonly r: number; readonly t: number }[] = [];
    const lastT = TAIL_NODE_COUNT - 1;
    const subPerSpan = 2;
    for (let i = 0; i < lastT; i += 1) {
      const p0 = tailCtrlPts[Math.max(0, i - 1)]!;
      const p1 = tailCtrlPts[i]!;
      const p2 = tailCtrlPts[i + 1]!;
      const p3 = tailCtrlPts[Math.min(lastT, i + 2)]!;
      const r0 = tailCtrlRadii[Math.max(0, i - 1)]!;
      const r1 = tailCtrlRadii[i]!;
      const r2 = tailCtrlRadii[i + 1]!;
      const r3 = tailCtrlRadii[Math.min(lastT, i + 2)]!;
      const endS = i === lastT - 1 ? subPerSpan : subPerSpan - 1;
      for (let s = 0; s <= endS; s += 1) {
        const u = s / subPerSpan;
        smoothTail.push({
          x: catmullRom1D(p0.x, p1.x, p2.x, p3.x, u),
          y: catmullRom1D(p0.y, p1.y, p2.y, p3.y, u),
          depth: lerp(p1.depth, p2.depth, u),
          r: Math.max(1.5 * scale, catmullRom1D(r0, r1, r2, r3, u)),
          t: (i + u) / lastT,
        });
      }
    }

    for (let i = 0; i < smoothTail.length - 1; i += 1) {
      const a = smoothTail[i]!;
      const b = smoothTail[i + 1]!;
      const tMid = (a.t + b.t) * 0.5;
      const segDepth = (a.depth + b.depth) * 0.5;
      const isFoxWhiteTip = traits.tailStyle === 'bushy' && tMid >= 0.62;
      const isShibaCreamTip = traits.tailStyle === 'curled' && tMid >= 0.72;
      const isTabbyBand =
        traits.markings === 'tabby-stripes' &&
        tMid > 0.16 &&
        Math.floor(tMid * 7) % 2 === 1;
      const isFarTail = segDepth < pelvisPos.depth - 3.2;

      const segFill = isFoxWhiteTip
        ? pal.accent
        : isShibaCreamTip
          ? pal.belly
          : isTabbyBand
            ? pal.coatSecondary
            : isFarTail
              ? coatFar
              : coatBase;

      parts.push({
        depth: segDepth,
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, a.x, a.y, a.r + pad, b.x, b.y, b.r + pad);
        },
        drawBody: (c) => {
          c.fillStyle = segFill;
          fillTaperedHull(c, a.x, a.y, a.r, b.x, b.y, b.r);

          // Clean cel shading along plush tails (zero stray dots or bumpy blobs!)
          if (isFoxWhiteTip && tMid < 0.7) {
            // Fluffy anime tuft overlap at fox white-tip transition
            c.fillStyle = pal.accent;
            drawCircle(c, a.x, a.y - a.r * 0.25, a.r * 0.55);
            drawCircle(c, a.x, a.y + a.r * 0.25, a.r * 0.55);
          } else if (
            !isFoxWhiteTip &&
            !isShibaCreamTip &&
            !isTabbyBand &&
            !isFarTail &&
            tMid > 0.14 &&
            tMid < 0.85
          ) {
            // Clean anime dorsal cel highlight along plush tail
            c.save();
            c.globalAlpha *= petPack.id === 'black-cat' ? 0.5 : 0.34;
            c.fillStyle = coatCelHighlight;
            fillTaperedHull(
              c,
              a.x,
              a.y - a.r * 0.34,
              a.r * 0.3,
              b.x,
              b.y - b.r * 0.34,
              b.r * 0.3,
            );
            c.restore();
          }
        },
      });
    }
  }

  // =========================================================================
  // 2. FOUR CHUNKY PLUSH 2-SEGMENT IK LEGS WITH FLARED ORGANIC SOCKET FILLETS
  // =========================================================================
  if (w.sleep < 0.92) {
    const legAlphaVis = 1 - w.sleep;
    const gaitOffsets =
      traits.gait === 'hop'
        ? { fl: 0, fr: 0.28, bl: Math.PI * 0.88, br: Math.PI * 0.96 }
        : traits.gait === 'waddle'
          ? { fl: 0, bl: Math.PI * 0.5, fr: Math.PI, br: Math.PI * 1.5 }
          : traits.gait === 'trot'
            ? { fl: 0, br: 0.25, fr: Math.PI, bl: Math.PI + 0.25 }
            : { fl: 0, br: 0.45, fr: Math.PI, bl: Math.PI + 0.45 };

    const legSpecs: readonly {
      readonly id: 'fl' | 'fr' | 'bl' | 'br';
      readonly hipX: number;
      readonly hipY: number;
      readonly phaseOffset: number;
      readonly isFront: boolean;
      readonly isRight: boolean;
    }[] = [
      { id: 'fl', hipX: chestX + 0.8, hipY: -p.bodyWidth * 0.4, phaseOffset: gaitOffsets.fl, isFront: true, isRight: false },
      { id: 'fr', hipX: chestX + 0.8, hipY: p.bodyWidth * 0.4, phaseOffset: gaitOffsets.fr, isFront: true, isRight: true },
      { id: 'bl', hipX: pelvisX + 0.2, hipY: -p.bodyWidth * 0.42, phaseOffset: gaitOffsets.bl, isFront: false, isRight: false },
      { id: 'br', hipX: pelvisX + 0.2, hipY: p.bodyWidth * 0.42, phaseOffset: gaitOffsets.br, isFront: false, isRight: true },
    ];

    // Project cursor hotspot direction into pet local X-Y plane for exact click paw-reach
    const hsWorldDx = snapshot.relHotspotX / Math.max(0.4, scale);
    const hsWorldDy = snapshot.relHotspotY / Math.max(0.4, scale * 0.55);
    const cosNegY = Math.cos(-activeYaw);
    const sinNegY = Math.sin(-activeYaw);
    const hsLocalX = hsWorldDx * cosNegY - hsWorldDy * sinNegY;
    const hsLocalY = hsWorldDx * sinNegY + hsWorldDy * cosNegY;
    const hsLocalLen = Math.max(1, Math.hypot(hsLocalX, hsLocalY));
    const reachRightPaw = hsLocalY >= -1.5;

    // Chunkier plush anime limb radii (~30-45% thicker than stick legs!)
    const limbFactor =
      petPack.species === 'cat'
        ? 0.265
        : petPack.species === 'fox'
          ? 0.255
          : petPack.species === 'capybara'
            ? 0.265
            : 0.275;

    for (const leg of legSpecs) {
      const cycle = sampleStrideCycle(snapshot.gaitPhase + leg.phaseOffset);
      const strideAmp =
        (traits.gait === 'hop' ? 6.0 : traits.gait === 'waddle' ? 3.4 : 5.0) *
        (1 + runBlend * 0.22) *
        moveBlend;
      const liftAmp =
        (traits.gait === 'hop' ? 5.2 : traits.gait === 'waddle' ? 2.0 : 3.8) *
        (1 + runBlend * 0.28) *
        moveBlend;

      // Flared organic shoulder/haunch root embedded smoothly inside torso volume
      const rootLocal: Vec3 = {
        x: leg.hipX + (leg.isFront ? -0.6 : 0.8),
        y: leg.hipY * 0.56,
        z: (leg.isFront ? chestLocal.z : pelvisLocal.z) + p.bodyHeight * 0.04,
      };
      const hipLocal: Vec3 = {
        x: leg.hipX,
        y: leg.hipY * 0.84,
        z: (leg.isFront ? chestLocal.z : pelvisLocal.z) - p.bodyHeight * 0.14,
      };

      let footX = leg.hipX + cycle.forward * strideAmp;
      let footY = leg.hipY * 0.96;
      let footZ = cycle.lift * liftAmp;

      if (w.sit > 0.01 && !leg.isFront) {
        footX = lerp(footX, leg.hipX + 4.0, w.sit);
        footZ = lerp(footZ, 0.2, w.sit);
      }

      const isSwatPaw = leg.isFront && leg.isRight === reachRightPaw;
      if (isSwatPaw && (w.pointer > 0.02 || clickActive > 0.02)) {
        const reachWeight = clampNumber(w.pointer * 0.5 + clickActive * 1.0, 0, 1);
        const dirX = clampNumber(hsLocalX / hsLocalLen, 0.25, 1.0);
        const dirY = clampNumber(hsLocalY / hsLocalLen, -0.75, 0.75);
        const reachDist = 4.4 * w.pointer + clickActive * 9.0;
        footX = lerp(footX, leg.hipX + dirX * reachDist + 2.2, reachWeight);
        footY = lerp(footY, leg.hipY * 0.68 + dirY * 4.8, reachWeight);
        footZ = lerp(footZ, p.legLength * 0.56 + clickActive * 2.8, reachWeight);
      }

      if (leg.isFront && (w.grab > 0.02 || w.grabbing > 0.02)) {
        const gW = Math.max(w.grab, w.grabbing);
        footX = lerp(footX, leg.hipX + (w.grabbing > 0.5 ? 6.8 : 4.6), gW);
        footY = lerp(footY, leg.hipY * (w.grabbing > 0.5 ? 0.62 : 1.08), gW);
        footZ = lerp(footZ, p.legLength * (w.grabbing > 0.5 ? 0.62 : 0.44), gW);
      }

      if (leg.isFront && w.notAllowed > 0.02) {
        const coverFoot = transformHeadLocal(
          headLocal,
          { x: p.headRadius * 0.58, y: (leg.isRight ? 1 : -1) * p.headRadius * 0.36, z: 0.6 },
          relHeadYaw,
          relHeadPitch,
        );
        footX = lerp(footX, coverFoot.x, w.notAllowed);
        footY = lerp(footY, coverFoot.y, w.notAllowed);
        footZ = lerp(footZ, coverFoot.z, w.notAllowed);
      }

      const footLocal: Vec3 = { x: footX, y: footY, z: footZ };
      const upperLen = p.legLength * 0.58;
      const lowerLen = p.legLength * 0.56;
      const jointLocal = solveTwoBoneIK(hipLocal, footLocal, upperLen, lowerLen, -1);

      const rootPt = projectPoint3D(rootLocal, transform);
      const hipPt = projectPoint3D(hipLocal, transform);
      const jointPt = projectPoint3D(jointLocal, transform);
      const footPt = projectPoint3D(footLocal, transform);

      const isFarSide = (hipPt.depth + footPt.depth) * 0.5 < waistPos.depth - 0.6;
      const upperR = Math.max(2.8, p.bodyWidth * limbFactor * p.chubbiness) * scale * legAlphaVis;
      const rootR = upperR * 1.38;
      const jointR = upperR * 0.86;
      const pawR = upperR * 0.94;

      const upperColor = isFarSide ? coatFar : coatBase;
      const lowerColor =
        traits.markings === 'fox-socks'
          ? pal.coatSecondary
          : isFarSide
            ? coatFar
            : coatBase;
      const pawColor =
        traits.markings === 'fox-socks'
          ? pal.coatSecondary
          : traits.markings === 'shiba-bib' || traits.markings === 'tabby-stripes'
            ? isFarSide
              ? shadeHex(pal.belly, -0.1)
              : pal.belly
            : isFarSide
              ? coatFar
              : coatBase;

      const notAllowedBoost = leg.isFront ? w.notAllowed * 14 : 0;

      // Flared shoulder/haunch root + upper plush leg (merges organically out of torso!)
      parts.push({
        depth: (hipPt.depth + jointPt.depth) * 0.5 + notAllowedBoost,
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, rootPt.x, rootPt.y, rootR + pad, hipPt.x, hipPt.y, upperR + pad);
          fillTaperedHull(c, hipPt.x, hipPt.y, upperR + pad, jointPt.x, jointPt.y, jointR + pad);
        },
        drawBody: (c) => {
          c.fillStyle = upperColor;
          fillTaperedHull(c, rootPt.x, rootPt.y, rootR, hipPt.x, hipPt.y, upperR);
          fillTaperedHull(c, hipPt.x, hipPt.y, upperR, jointPt.x, jointPt.y, jointR);
        },
      });

      // Lower plush leg + soft rounded stubby paw
      parts.push({
        depth: (jointPt.depth + footPt.depth) * 0.5 + 0.16 + notAllowedBoost,
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, jointPt.x, jointPt.y, jointR + pad, footPt.x, footPt.y, pawR * 0.92 + pad);
          drawCircle(c, footPt.x, footPt.y + pawR * 0.08, pawR + pad);
        },
        drawBody: (c) => {
          c.fillStyle = lowerColor;
          fillTaperedHull(c, jointPt.x, jointPt.y, jointR, footPt.x, footPt.y, pawR * 0.92);
          c.fillStyle = pawColor;
          c.beginPath();
          c.ellipse(
            footPt.x,
            footPt.y + pawR * 0.1,
            Math.max(1.2, pawR * 1.12),
            Math.max(1.0, pawR * 0.88),
            0,
            0,
            Math.PI * 2,
          );
          c.fill();

          // Subtle anime cel-crease separating near leg from torso softly
          if (!isFarSide && w.sleep < 0.25) {
            c.save();
            c.globalAlpha *= 0.28;
            c.strokeStyle = inkColor;
            c.lineWidth = 1.05 * scale;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(
              lerp(hipPt.x, jointPt.x, 0.2) - (leg.isFront ? -1 : 1) * upperR * 0.45,
              lerp(hipPt.y, jointPt.y, 0.2),
            );
            c.quadraticCurveTo(
              hipPt.x,
              hipPt.y - upperR * 0.18,
              lerp(hipPt.x, rootPt.x, 0.45),
              lerp(hipPt.y, rootPt.y, 0.45),
            );
            c.stroke();
            c.restore();
          }
        },
      });
    }
  }

  // =========================================================================
  // 3. SEAMLESS ORGANIC TORSO + NECK BRIDGE (Catmull-Rom smooth hull + 2-tone cel shading)
  // =========================================================================
  const spineCtrl: readonly SpineSample[] = [
    { x: pelvisPos.x, y: pelvisPos.y, r: pelvisR },
    { x: waistPos.x, y: waistPos.y, r: waistR },
    { x: chestPos.x, y: chestPos.y, r: chestR },
    { x: neckPos.x, y: neckPos.y, r: neckR },
    { x: headBridgePos.x, y: headBridgePos.y, r: headBridgeR },
  ];
  const smoothSpine = sampleSmoothSpine(spineCtrl, 4);

  const torsoDepth = (pelvisPos.depth + waistPos.depth + chestPos.depth) / 3;
  parts.push({
    depth: torsoDepth,
    drawSilhouette: (c, pad) => {
      if (w.sleep > 0.75) {
        c.beginPath();
        c.ellipse(
          waistPos.x,
          waistPos.y + 1.2 * scale,
          baseBodyR * 1.32 + pad,
          baseBodyR * 1.08 + pad,
          0,
          0,
          Math.PI * 2,
        );
        c.fill();
        return;
      }
      fillSmoothChain(c, smoothSpine, pad, 0);
    },
    drawBody: (c) => {
      if (w.sleep > 0.75) {
        // Curled sleeping plush loaf with clean 2-tone anime cel shading
        c.fillStyle = coatBase;
        c.beginPath();
        c.ellipse(waistPos.x, waistPos.y + 1.2 * scale, baseBodyR * 1.32, baseBodyR * 1.08, 0, 0, Math.PI * 2);
        c.fill();

        // Crisp lower cel shadow band clipped cleanly inside sleeping loaf
        if (typeof c.clip === 'function') {
          c.save();
          c.beginPath();
          c.ellipse(waistPos.x, waistPos.y + 1.2 * scale, baseBodyR * 1.32, baseBodyR * 1.08, 0, 0, Math.PI * 2);
          c.clip();
          c.fillStyle = coatCelShadow;
          c.beginPath();
          c.ellipse(
            waistPos.x,
            waistPos.y + baseBodyR * 0.72,
            baseBodyR * 1.45,
            baseBodyR * 0.82,
            0,
            0,
            Math.PI * 2,
          );
          c.fill();
          c.restore();
        }
        return;
      }

      // Base vibrant solid anime coat fill across smooth C1 torso + neck bridge
      c.fillStyle = coatBase;
      fillSmoothChain(c, smoothSpine, 0, 0);

      // Clean 2-tone anime cel-shadow along underbelly (inset cleanly so zero spill!)
      c.fillStyle = coatCelShadow;
      for (let i = 0; i < smoothSpine.length - 1; i += 1) {
        const a = smoothSpine[i]!;
        const b = smoothSpine[i + 1]!;
        // Keep shadow strictly on lower belly curve (pelvis -> chest)
        if (i < smoothSpine.length - 4) {
          fillTaperedHull(
            c,
            a.x,
            a.y + a.r * 0.34,
            a.r * 0.64,
            b.x,
            b.y + b.r * 0.34,
            b.r * 0.64,
          );
        }
      }

      // Clean anime cel gloss pill highlight along upper dorsal curve
      c.save();
      c.globalAlpha *= petPack.id === 'black-cat' ? 0.56 : 0.44;
      c.fillStyle = coatCelHighlight;
      const hiStart = smoothSpine[2] ?? pelvisPos;
      const hiMid = smoothSpine[Math.floor(smoothSpine.length * 0.42)] ?? waistPos;
      const hiEnd = smoothSpine[Math.floor(smoothSpine.length * 0.65)] ?? chestPos;
      fillTaperedHull(
        c,
        hiStart.x,
        hiStart.y - pelvisR * 0.56,
        1.55 * scale,
        hiMid.x,
        hiMid.y - waistR * 0.62,
        1.9 * scale,
      );
      fillTaperedHull(
        c,
        hiMid.x,
        hiMid.y - waistR * 0.62,
        1.9 * scale,
        hiEnd.x,
        hiEnd.y - chestR * 0.56,
        1.45 * scale,
      );
      c.restore();

      // Species-specific plush chest ruff / cream belly markings
      if (
        traits.markings === 'shiba-bib' ||
        traits.markings === 'fox-socks' ||
        traits.markings === 'tabby-stripes'
      ) {
        const chestFront = projectPoint3D(
          { x: chestX + 3.0, y: 0, z: chestLocal.z - p.bodyHeight * 0.22 },
          transform,
        );
        const bellyMid = projectPoint3D(
          { x: waistX + 0.4, y: 0, z: waistLocal.z - p.bodyHeight * 0.38 },
          transform,
        );
        c.fillStyle = pal.belly;
        fillTaperedHull(
          c,
          bellyMid.x,
          bellyMid.y,
          waistR * 0.48,
          chestFront.x,
          chestFront.y,
          chestR * 0.62,
        );
      }

      // Orange tabby crisp anime dorsal stripes
      if (traits.markings === 'tabby-stripes') {
        c.strokeStyle = pal.coatSecondary;
        c.lineWidth = 2.35 * scale;
        c.lineCap = 'round';
        for (const frac of [-0.26, -0.02, 0.22]) {
          const sL = projectPoint3D(
            { x: p.bodyLength * frac, y: -p.bodyWidth * 0.34, z: waistLocal.z + p.bodyHeight * 0.34 },
            transform,
          );
          const sC = projectPoint3D(
            { x: p.bodyLength * (frac + 0.03), y: 0, z: waistLocal.z + p.bodyHeight * 0.46 },
            transform,
          );
          const sR = projectPoint3D(
            { x: p.bodyLength * frac, y: p.bodyWidth * 0.34, z: waistLocal.z + p.bodyHeight * 0.34 },
            transform,
          );
          c.beginPath();
          c.moveTo(sL.x, sL.y);
          c.quadraticCurveTo(sC.x, sC.y, sR.x, sR.y);
          c.stroke();
        }
      }
    },
  });

  // =========================================================================
  // 4. PLUSH CURVED ANIME EARS (organic skull roots, depth-sorted around head)
  // =========================================================================
  const earPinBack = clampNumber(runBlend * 0.32 + clickActive * 0.28 + w.notAllowed * 0.38, 0, 0.6);

  for (const side of [-1, 1] as const) {
    const twitchOffset = side === 1 ? snapshot.earTwitch * 2.2 : 0;

    if (traits.earStyle === 'floppy') {
      // Lop-bunny thick plush 2-segment weighted articulated floppy ears (seated cleanly behind eye/blush!)
      const rootLocal = transformHeadLocal(
        headLocal,
        { x: -2.4, y: side * p.earSpread * 0.7, z: p.headRadius * 0.4 },
        relHeadYaw,
        relHeadPitch,
      );
      const midLocal = transformHeadLocal(
        headLocal,
        {
          x: -3.2 - snapshot.earSpring * 1.8 - earPinBack * 2.0,
          y: side * (p.earSpread * 1.04 + Math.abs(snapshot.earSpring) * 1.0),
          z: -p.earLength * 0.22 + Math.abs(snapshot.earSpring) * 1.8 + twitchOffset * 0.4,
        },
        relHeadYaw,
        relHeadPitch,
      );
      const tipLocal = transformHeadLocal(
        headLocal,
        {
          x: -3.6 - snapshot.earSpring2 * 2.8 - earPinBack * 3.2,
          y: side * (p.earSpread * 1.2 + Math.abs(snapshot.earSpring2) * 1.5),
          z: -p.earLength * 0.76 + Math.abs(snapshot.earSpring2) * 2.5 + twitchOffset,
        },
        relHeadYaw,
        relHeadPitch,
      );

      const rootPt = projectPoint3D(rootLocal, transform);
      const midPt = projectPoint3D(midLocal, transform);
      const tipPt = projectPoint3D(tipLocal, transform);

      const rRoot = p.earWidth * 0.62 * scale;
      const rMid = p.earWidth * 0.84 * scale;
      const rTip = p.earWidth * 0.96 * scale;
      const earDepth = (rootPt.depth + midPt.depth + tipPt.depth) / 3;
      const isFar = earDepth < headPos.depth - 0.8;

      parts.push({
        depth: earDepth + (isFar ? -0.35 : 1.55),
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, rootPt.x, rootPt.y, rRoot + pad, midPt.x, midPt.y, rMid + pad);
          fillTaperedHull(c, midPt.x, midPt.y, rMid + pad, tipPt.x, tipPt.y, rTip + pad);
        },
        drawBody: (c) => {
          c.fillStyle = isFar ? pal.coatSecondary : pal.coat;
          fillTaperedHull(c, rootPt.x, rootPt.y, rRoot, midPt.x, midPt.y, rMid);
          fillTaperedHull(c, midPt.x, midPt.y, rMid, tipPt.x, tipPt.y, rTip);

          // Cute strawberry-pink inner floppy ear pad
          c.fillStyle = pal.innerEar;
          c.save();
          c.globalAlpha *= 0.78;
          fillTaperedHull(
            c,
            midPt.x,
            midPt.y,
            rMid * 0.48,
            tipPt.x,
            tipPt.y - rTip * 0.06,
            rTip * 0.56,
          );
          c.restore();

          // Subtle anime ink fold line along near floppy ear edge so it pops cleanly over head!
          if (!isFar) {
            c.save();
            c.globalAlpha *= 0.46;
            c.strokeStyle = inkColor;
            c.lineWidth = 1.25 * scale;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(rootPt.x, rootPt.y);
            c.quadraticCurveTo(
              midPt.x - rMid * 0.65,
              midPt.y,
              tipPt.x - rTip * 0.55,
              tipPt.y + rTip * 0.3,
            );
            c.stroke();
            c.restore();
          }
        },
      });
    } else if (traits.earStyle === 'rounded-small') {
      // Capybara plush rounded ears seated cleanly on upper crown
      const earCenter = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: -3.0, y: side * p.earSpread * 0.74, z: p.headRadius * 0.68 + twitchOffset * 0.4 },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      const earR = p.earWidth * 0.88 * scale;
      const isFar = earCenter.depth < headPos.depth;
      parts.push({
        depth: earCenter.depth + (isFar ? -0.4 : 0.85),
        drawSilhouette: (c, pad) => {
          drawCircle(c, earCenter.x, earCenter.y, earR + pad);
        },
        drawBody: (c) => {
          c.fillStyle = isFar ? coatCelShadow : pal.coatSecondary;
          drawCircle(c, earCenter.x, earCenter.y, earR);
          c.fillStyle = pal.innerEar;
          drawCircle(c, earCenter.x, earCenter.y + earR * 0.08, earR * 0.55);
        },
      });
    } else {
      // Plush curved anime ears (cats, shiba, red fox) with wide organic bases & soft rounded tips
      const baseOuter = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: -2.0, y: side * (p.earSpread * 0.96), z: p.headRadius * 0.24 },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      const baseInner = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: 1.4, y: side * (p.earSpread * 0.16), z: p.headRadius * 0.66 },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      const tip = projectPoint3D(
        transformHeadLocal(
          headLocal,
          {
            x: -1.0 - earPinBack * 4.0 - twitchOffset * 0.4,
            y: side * (p.earSpread * 1.02 + earPinBack * 2.0 + twitchOffset * 0.8),
            z: p.headRadius * 0.66 + p.earLength * (1 - earPinBack * 0.2) + twitchOffset,
          },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      const innerTip = projectPoint3D(
        transformHeadLocal(
          headLocal,
          {
            x: -0.2 - earPinBack * 2.4,
            y: side * (p.earSpread * 0.76 + earPinBack * 1.1),
            z: p.headRadius * 0.6 + p.earLength * 0.62,
          },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );

      const earDepth = (baseOuter.depth + baseInner.depth + tip.depth) / 3;
      const isFar = earDepth < headPos.depth - 0.5;
      const earBulge = petPack.species === 'dog' ? 0.28 : 0.22;

      parts.push({
        depth: earDepth + (isFar ? -0.4 : 0.85),
        drawSilhouette: (c, pad) => {
          fillCurvedEar(c, baseOuter, baseInner, tip, earBulge, pad);
        },
        drawBody: (c) => {
          c.fillStyle = isFar ? coatFar : coatBase;
          c.strokeStyle = isFar ? coatFar : coatBase;
          fillCurvedEar(c, baseOuter, baseInner, tip, earBulge, 0.85 * scale);

          // Red fox signature dark espresso ear tips
          if (traits.earStyle === 'tall-pointed') {
            const mOuter: ProjectedPoint = {
              x: lerp(baseOuter.x, tip.x, 0.48),
              y: lerp(baseOuter.y, tip.y, 0.48),
              depth: tip.depth,
            };
            const mInner: ProjectedPoint = {
              x: lerp(baseInner.x, tip.x, 0.48),
              y: lerp(baseInner.y, tip.y, 0.48),
              depth: tip.depth,
            };
            c.fillStyle = pal.coatSecondary;
            c.strokeStyle = pal.coatSecondary;
            fillCurvedEar(c, mOuter, mInner, tip, 0.12, 0.45 * scale);
          }

          // Cute anime inner ear tint (visible when facing forward)
          const forwardDepth = baseInner.depth - baseOuter.depth;
          if (!isFar || forwardDepth > -1.5) {
            const inBaseO: ProjectedPoint = {
              x: lerp(baseOuter.x, baseInner.x, 0.22),
              y: lerp(baseOuter.y, baseInner.y, 0.22),
              depth: baseOuter.depth,
            };
            const inBaseI: ProjectedPoint = {
              x: lerp(baseInner.x, baseOuter.x, 0.16),
              y: lerp(baseInner.y, baseOuter.y, 0.16),
              depth: baseInner.depth,
            };
            c.fillStyle = pal.innerEar;
            fillCurvedEar(c, inBaseO, inBaseI, innerTip, 0.12, 0);
          }
        },
      });
    }
  }

  // =========================================================================
  // 5. CHIBI-ANIME HEAD, PLUMP CHEEKS, GLOSSY EYES, BLUSH & ω MOUTH
  // =========================================================================
  const snoutLen =
    petPack.species === 'fox'
      ? p.headRadius * 0.92
      : petPack.species === 'capybara'
        ? p.headRadius * 0.98
        : petPack.species === 'dog'
          ? p.headRadius * 0.78
          : p.headRadius * 0.46;

  const snoutLocal = transformHeadLocal(
    headLocal,
    { x: snoutLen, y: 0, z: -p.headRadius * (petPack.species === 'capybara' ? 0.06 : 0.18) },
    relHeadYaw,
    relHeadPitch,
  );
  const snoutPos = projectPoint3D(snoutLocal, transform);

  const cheekLLocal = transformHeadLocal(
    headLocal,
    { x: p.headRadius * 0.14, y: -p.headRadius * 0.56, z: -p.headRadius * 0.2 },
    relHeadYaw,
    relHeadPitch,
  );
  const cheekRLocal = transformHeadLocal(
    headLocal,
    { x: p.headRadius * 0.14, y: p.headRadius * 0.56, z: -p.headRadius * 0.2 },
    relHeadYaw,
    relHeadPitch,
  );
  const cheekLPos = projectPoint3D(cheekLLocal, transform);
  const cheekRPos = projectPoint3D(cheekRLocal, transform);

  const snoutR =
    petPack.species === 'capybara'
      ? headR * 0.72
      : petPack.species === 'fox'
        ? headR * 0.42
        : petPack.species === 'dog'
          ? headR * 0.52
          : headR * 0.42;

  const cheekR =
    petPack.species === 'bunny' || petPack.id === 'orange-tabby'
      ? headR * 0.62
      : petPack.species === 'fox' || petPack.species === 'dog'
        ? headR * 0.58
        : headR * 0.56;

  const headWorldYaw = normalizeAngle(activeYaw + relHeadYaw);
  const faceTowardCamera = Math.sin(headWorldYaw) * CAMERA_COS_ELEV;

  parts.push({
    depth: headPos.depth + 0.65,
    drawSilhouette: (c, pad) => {
      c.beginPath();
      c.ellipse(headPos.x, headPos.y, headR * 1.06 + pad, headR * 0.96 + pad, 0, 0, Math.PI * 2);
      c.fill();
      drawCircle(c, cheekLPos.x, cheekLPos.y, cheekR + pad);
      drawCircle(c, cheekRPos.x, cheekRPos.y, cheekR + pad);
      fillTaperedHull(c, headPos.x, headPos.y, headR * 0.78 + pad, snoutPos.x, snoutPos.y, snoutR + pad);
    },
    drawBody: (c) => {
      // Clean solid vibrant anime base fill for round chibi skull + plump cheeks + snout
      c.fillStyle = coatBase;
      c.beginPath();
      c.ellipse(headPos.x, headPos.y, headR * 1.06, headR * 0.96, 0, 0, Math.PI * 2);
      c.fill();
      drawCircle(c, cheekLPos.x, cheekLPos.y, cheekR);
      drawCircle(c, cheekRPos.x, cheekRPos.y, cheekR);
      fillTaperedHull(c, headPos.x, headPos.y, headR * 0.78, snoutPos.x, snoutPos.y, snoutR);

      // Clean 2-tone cel shadow along chin/underside of chibi head
      if (typeof c.clip === 'function') {
        c.save();
        c.beginPath();
        c.ellipse(headPos.x, headPos.y, headR * 1.05, headR * 0.95, 0, 0, Math.PI * 2);
        c.clip();
        c.fillStyle = coatCelShadow;
        c.beginPath();
        c.ellipse(
          headPos.x,
          headPos.y + headR * 0.88,
          headR * 1.2,
          headR * 0.58,
          0,
          0,
          Math.PI * 2,
        );
        c.fill();
        c.restore();
      }

      // Cute anime cel-highlight shine crescent on upper-left crown of skull
      c.save();
      c.globalAlpha *= petPack.id === 'black-cat' ? 0.52 : 0.36;
      c.fillStyle = coatCelHighlight;
      c.beginPath();
      c.ellipse(
        headPos.x - headR * 0.24,
        headPos.y - headR * 0.52,
        headR * 0.38,
        headR * 0.17,
        -0.32,
        0,
        Math.PI * 2,
      );
      c.fill();
      c.restore();

      // Species-specific fluffy facial masks & muzzles
      if (traits.markings === 'shiba-bib' || traits.markings === 'fox-socks') {
        c.fillStyle = pal.belly;
        drawCircle(c, cheekLPos.x, cheekLPos.y + 0.6 * scale, cheekR * 0.88);
        drawCircle(c, cheekRPos.x, cheekRPos.y + 0.6 * scale, cheekR * 0.88);
        fillTaperedHull(
          c,
          lerp(headPos.x, snoutPos.x, 0.25),
          lerp(headPos.y, snoutPos.y, 0.25) + 0.8 * scale,
          headR * 0.5,
          snoutPos.x,
          snoutPos.y + 0.25 * scale,
          snoutR * 0.94,
        );
      } else if (traits.markings === 'capy-snout') {
        c.fillStyle = pal.coatSecondary;
        fillTaperedHull(
          c,
          lerp(headPos.x, snoutPos.x, 0.26),
          lerp(headPos.y, snoutPos.y, 0.26),
          headR * 0.58,
          snoutPos.x,
          snoutPos.y,
          snoutR * 0.94,
        );
      } else if (traits.markings === 'tabby-stripes') {
        // Cream anime muzzle & cheeks + crisp forehead "M" stripes
        c.fillStyle = pal.belly;
        drawCircle(c, cheekLPos.x, cheekLPos.y + 0.7 * scale, cheekR * 0.74);
        drawCircle(c, cheekRPos.x, cheekRPos.y + 0.7 * scale, cheekR * 0.74);
        drawCircle(c, snoutPos.x, snoutPos.y + 0.4 * scale, snoutR * 0.86);
        c.strokeStyle = pal.coatSecondary;
        c.lineWidth = 1.65 * scale;
        c.lineCap = 'round';
        for (const off of [-0.26, 0, 0.26]) {
          const f1 = projectPoint3D(
            transformHeadLocal(
              headLocal,
              { x: p.headRadius * 0.46, y: off * p.headRadius, z: p.headRadius * 0.54 },
              relHeadYaw,
              relHeadPitch,
            ),
            transform,
          );
          const f2 = projectPoint3D(
            transformHeadLocal(
              headLocal,
              { x: p.headRadius * 0.06, y: off * p.headRadius * 0.7, z: p.headRadius * 0.8 },
              relHeadYaw,
              relHeadPitch,
            ),
            transform,
          );
          c.beginPath();
          c.moveTo(f1.x, f1.y);
          c.lineTo(f2.x, f2.y);
          c.stroke();
        }
      }

      // Eye-tracking gaze toward real mouse pointer
      const gazeDx = snapshot.localHotspotX - headPos.x;
      const gazeDy = snapshot.localHotspotY - headPos.y;
      const gazeDist = Math.max(1, Math.hypot(gazeDx, gazeDy));
      const pupilShiftX = (gazeDx / gazeDist) * 0.85 * scale;
      const pupilShiftY = (gazeDy / gazeDist) * 0.85 * scale;

      // Render large glossy anime eyes + rosy cheek blush with true 3D occlusion across 360° turns
      const cosHead = Math.cos(headWorldYaw);
      const sinHead = Math.sin(headWorldYaw);
      for (const side of [-1, 1] as const) {
        const nLocalX = 0.76;
        const nLocalY = side * 0.65;
        const nWorldY = nLocalX * sinHead + nLocalY * cosHead;
        const eyeFacing = nWorldY * CAMERA_COS_ELEV;

        if (eyeFacing < 0.04) {
          continue;
        }
        const foreshorten = clampNumber((eyeFacing - 0.04) / 0.48, 0.42, 1.0);

        // Chibi-anime eye placement: slightly lower & larger for maximum kawaii appeal
        const eyeLocal = transformHeadLocal(
          headLocal,
          {
            x: p.headRadius * (petPack.species === 'capybara' ? 0.54 : 0.64),
            y: side * p.headRadius * (petPack.species === 'capybara' ? 0.5 : 0.48),
            z: p.headRadius * (petPack.species === 'capybara' ? 0.16 : 0.08),
          },
          relHeadYaw,
          relHeadPitch,
        );
        const eyePt = projectPoint3D(eyeLocal, transform);

        // Soft rosy anime cheek blush oval nestled below each visible eye!
        const blushPt = projectPoint3D(
          transformHeadLocal(
            headLocal,
            {
              x: p.headRadius * 0.5,
              y: side * p.headRadius * 0.62,
              z: -p.headRadius * 0.24,
            },
            relHeadYaw,
            relHeadPitch,
          ),
          transform,
        );
        c.save();
        c.globalAlpha *=
          petPack.id === 'black-cat'
            ? 0.44
            : petPack.species === 'bunny'
              ? 0.68
              : 0.56;
        c.fillStyle = pal.cheek;
        c.beginPath();
        c.ellipse(
          blushPt.x,
          blushPt.y,
          2.35 * scale * foreshorten,
          1.25 * scale,
          -0.12 * side,
          0,
          Math.PI * 2,
        );
        c.fill();
        c.restore();

        const eyeR =
          (petPack.species === 'capybara'
            ? 2.25
            : petPack.species === 'cat'
              ? 3.0
              : petPack.species === 'bunny'
                ? 2.75
                : 2.65) * scale;
        const eyeRx = eyeR * 0.94 * lerp(0.7, 1.0, foreshorten);
        const eyeRy = eyeR * 1.08;

        // Shiba iconic cream bean eyebrows (mame-mayu)
        if (traits.markings === 'shiba-bib') {
          const browPt = projectPoint3D(
            transformHeadLocal(
              headLocal,
              { x: p.headRadius * 0.56, y: side * p.headRadius * 0.44, z: p.headRadius * 0.48 },
              relHeadYaw,
              relHeadPitch,
            ),
            transform,
          );
          c.fillStyle = pal.belly;
          c.beginPath();
          c.ellipse(browPt.x, browPt.y, 1.55 * scale * foreshorten, 1.05 * scale, 0, 0, Math.PI * 2);
          c.fill();
        }

        const isClosedBlink = snapshot.blinkAmount > 0.62;
        const lineStroke = petPack.id === 'black-cat' ? pal.eye : inkColor;

        if (w.sleep > 0.55 || isClosedBlink) {
          // Peaceful curved closed eyes ︶ ︶
          c.strokeStyle = lineStroke;
          c.lineWidth = 1.65 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeRx * 0.88, eyePt.y - eyeRy * 0.08);
          c.quadraticCurveTo(eyePt.x, eyePt.y + eyeRy * 0.52, eyePt.x + eyeRx * 0.88, eyePt.y - eyeRy * 0.08);
          c.stroke();
        } else if (isHappy) {
          // Joyful anime ^ ^ arched eyes on double-click / tumble / wake!
          c.strokeStyle = lineStroke;
          c.lineWidth = 1.85 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeRx * 0.88, eyePt.y + eyeRy * 0.28);
          c.quadraticCurveTo(eyePt.x, eyePt.y - eyeRy * 0.72, eyePt.x + eyeRx * 0.88, eyePt.y + eyeRy * 0.28);
          c.stroke();
        } else if (traits.eyeSleepiness >= 0.6) {
          // Capybara serene chill anime half-closed eye with subtle glossy glint
          c.fillStyle = pal.eye;
          c.beginPath();
          c.ellipse(eyePt.x, eyePt.y + 0.15 * scale, eyeRx * 1.05, eyeR * 0.44, 0, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = inkColor;
          c.lineWidth = 1.55 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeRx * 1.18, eyePt.y - eyeR * 0.22);
          c.quadraticCurveTo(eyePt.x, eyePt.y - eyeR * 0.44, eyePt.x + eyeRx * 1.18, eyePt.y - eyeR * 0.22);
          c.stroke();
          // Tiny chill shine dot
          c.fillStyle = '#FFFFFF';
          drawCircle(c, eyePt.x - eyeRx * 0.3, eyePt.y + 0.05 * scale, eyeR * 0.18);
        } else {
          // Full glossy anime jewel eye: crisp rim + vibrant iris + lower glow + expressive pupil + double catchlights!
          const lidSq = 1 - snapshot.blinkAmount * 0.72;
          const curRy = Math.max(0.8, eyeRy * lidSq);
          const isLuminousIris =
            petPack.species === 'cat' || petPack.species === 'fox';

          // 1. Dark anime outer iris rim
          c.fillStyle = inkColor;
          c.beginPath();
          c.ellipse(eyePt.x, eyePt.y, eyeRx * 1.05, curRy * 1.05, 0, 0, Math.PI * 2);
          c.fill();

          // 2. Luminous colored iris (fills generously so black-cat / orange-tabby / fox eyes glow!)
          c.fillStyle = pal.eye;
          c.beginPath();
          c.ellipse(
            eyePt.x,
            eyePt.y,
            eyeRx * (isLuminousIris ? 0.96 : 0.92),
            curRy * (isLuminousIris ? 0.96 : 0.92),
            0,
            0,
            Math.PI * 2,
          );
          c.fill();

          // 3. Lower-iris bright anime crescent glow
          c.fillStyle = shadeHex(pal.eye, 0.48);
          c.beginPath();
          c.ellipse(
            eyePt.x,
            eyePt.y + curRy * 0.34,
            eyeRx * 0.7,
            curRy * 0.4,
            0,
            0,
            Math.PI * 2,
          );
          c.fill();

          // 4. Deep glossy tracking pupil (refined vertical oval on cats/foxes so golden iris shines!)
          c.fillStyle = pal.pupil;
          const pupilRx = isLuminousIris ? eyeRx * 0.42 : eyeRx * 0.58;
          const pupilRy = Math.max(0.55, curRy * (isLuminousIris ? 0.62 : 0.66));
          c.beginPath();
          c.ellipse(
            eyePt.x + pupilShiftX * 0.38 * foreshorten,
            eyePt.y + pupilShiftY * 0.38 - curRy * 0.04,
            pupilRx,
            pupilRy,
            0,
            0,
            Math.PI * 2,
          );
          c.fill();

          // 5. Crisp curved upper anime eyelid / eyelash arc
          c.strokeStyle = inkColor;
          c.lineWidth = 1.45 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.arc(eyePt.x, eyePt.y + curRy * 0.08, Math.max(1, eyeRx * 1.04), -Math.PI * 0.9, -Math.PI * 0.1);
          c.stroke();

          // 6. Double white anime catchlights (large upper-left + tiny lower-right sparkle!)
          c.fillStyle = '#FFFFFF';
          drawCircle(
            c,
            eyePt.x - eyeRx * 0.32 + pupilShiftX * 0.1,
            eyePt.y - curRy * 0.3 + pupilShiftY * 0.1,
            eyeR * 0.3,
          );
          drawCircle(
            c,
            eyePt.x + eyeRx * 0.32 + pupilShiftX * 0.08,
            eyePt.y + curRy * 0.34 + pupilShiftY * 0.08,
            eyeR * 0.14,
          );
        }
      }

      // Cute anime nose + expressive ω / o / happy mouth
      const nosePt = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: snoutLen + 0.9, y: 0, z: -p.headRadius * (petPack.species === 'capybara' ? 0.04 : 0.14) },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      if (nosePt.depth >= headPos.depth - headR * 0.25 || faceTowardCamera >= -0.35) {
        c.fillStyle = pal.nose;
        if (petPack.species === 'capybara') {
          c.beginPath();
          c.ellipse(nosePt.x, nosePt.y, 2.3 * scale, 1.45 * scale, 0, 0, Math.PI * 2);
          c.fill();
        } else {
          // Cute tiny inverted-rounded anime nose
          const nr = (petPack.species === 'fox' || petPack.species === 'dog' ? 1.75 : 1.45) * scale;
          c.beginPath();
          c.ellipse(nosePt.x, nosePt.y, nr * 1.12, nr * 0.78, 0, 0, Math.PI * 2);
          c.fill();
          // Tiny nose gloss dot
          c.fillStyle = 'rgba(255, 255, 255, 0.72)';
          drawCircle(c, nosePt.x - nr * 0.3, nosePt.y - nr * 0.22, nr * 0.26);
        }

        // Cute anime mouth right beneath the nose!
        const mouthPt = projectPoint3D(
          transformHeadLocal(
            headLocal,
            { x: snoutLen + 0.75, y: 0, z: -p.headRadius * (petPack.species === 'capybara' ? 0.24 : 0.3) },
            relHeadYaw,
            relHeadPitch,
          ),
          transform,
        );
        const mouthColor = petPack.id === 'black-cat' ? '#F2A3B8' : inkColor;
        const mw = (petPack.species === 'capybara' ? 2.1 : 1.95) * scale;

        if (w.notAllowed > 0.35) {
          // Cute startled tiny "o" mouth
          c.fillStyle = '#E86A82';
          c.strokeStyle = mouthColor;
          c.lineWidth = 1.0 * scale;
          c.beginPath();
          c.ellipse(mouthPt.x, mouthPt.y + 0.4 * scale, 1.35 * scale, 1.65 * scale, 0, 0, Math.PI * 2);
          c.fill();
          c.stroke();
        } else {
          // Happy tiny pink open smile beneath ω during double-click / tumble
          if (isHappy) {
            c.fillStyle = '#F27D98';
            c.beginPath();
            c.arc(mouthPt.x, mouthPt.y + 0.35 * scale, mw * 0.56, 0, Math.PI);
            c.fill();
          }
          // Classic cute anime "ω" mouth
          c.strokeStyle = mouthColor;
          c.lineWidth = 1.15 * scale;
          c.lineCap = 'round';
          c.lineJoin = 'round';
          c.beginPath();
          c.moveTo(mouthPt.x - mw, mouthPt.y - 0.1 * scale);
          c.quadraticCurveTo(mouthPt.x - mw * 0.48, mouthPt.y + 1.25 * scale, mouthPt.x, mouthPt.y + 0.08 * scale);
          c.quadraticCurveTo(mouthPt.x + mw * 0.48, mouthPt.y + 1.25 * scale, mouthPt.x + mw, mouthPt.y - 0.1 * scale);
          c.stroke();
        }
      }

      // Delicate anime cat whiskers framing outer cheek edge (never crossing over eyes or mouth!)
      if (petPack.species === 'cat' && faceTowardCamera > -0.45) {
        c.strokeStyle =
          petPack.id === 'black-cat' ? 'rgba(246, 246, 243, 0.52)' : 'rgba(56, 34, 20, 0.38)';
        c.lineWidth = 0.85 * scale;
        c.lineCap = 'round';
        for (const side of [-1, 1] as const) {
          // Only draw whiskers on the cheek side facing away from obstructing the eyes
          const cheekFacing = (0.3 * sinHead + side * 0.95 * cosHead) * CAMERA_COS_ELEV;
          if (cheekFacing < -0.25) continue;
          for (const pitchOff of [-0.08, 0.12]) {
            const wBase = projectPoint3D(
              transformHeadLocal(
                headLocal,
                { x: p.headRadius * 0.28, y: side * p.headRadius * 0.86, z: -2.0 + pitchOff * 3.2 },
                relHeadYaw,
                relHeadPitch,
              ),
              transform,
            );
            const wTip = projectPoint3D(
              transformHeadLocal(
                headLocal,
                { x: p.headRadius * 0.2, y: side * p.headRadius * 1.32, z: -2.4 + pitchOff * 6.5 },
                relHeadYaw,
                relHeadPitch,
              ),
              transform,
            );
            c.beginPath();
            c.moveTo(wBase.x, wBase.y);
            c.lineTo(wTip.x, wTip.y);
            c.stroke();
          }
        }
      }
    },
  });

  // =========================================================================
  // 6. CAPYBARA PLUMP GLOSSY ANIME YUZU & LEAF (with micro-inertia!)
  // =========================================================================
  if (traits.accessory === 'citrus') {
    const citrusLocal = transformHeadLocal(
      headLocal,
      {
        x: 0.2 + snapshot.citrusOffsetX,
        y: snapshot.citrusOffsetY,
        z: p.headRadius * 0.94 + 2.2,
      },
      relHeadYaw,
      relHeadPitch * 0.4,
    );
    const citrusPos = projectPoint3D(citrusLocal, transform);
    const citrusR = 4.9 * scale;

    parts.push({
      depth: citrusPos.depth + 2.8,
      drawSilhouette: (c, pad) => {
        c.beginPath();
        c.ellipse(citrusPos.x, citrusPos.y, citrusR * 1.08 + pad, citrusR * 0.94 + pad, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.ellipse(
          citrusPos.x + citrusR * 0.56,
          citrusPos.y - citrusR * 0.88,
          citrusR * 0.58 + pad * 0.7,
          citrusR * 0.28 + pad * 0.7,
          -0.42,
          0,
          Math.PI * 2,
        );
        c.fill();
      },
      drawBody: (c) => {
        // Crisp dark anime ink collar separating yuzu snugly from capybara crown
        c.fillStyle = inkColor;
        c.beginPath();
        c.ellipse(citrusPos.x, citrusPos.y + 0.1 * scale, citrusR * 1.15, citrusR * 1.01, 0, 0, Math.PI * 2);
        c.fill();

        // Clean 2-tone cel-shaded anime yuzu
        c.fillStyle = '#E0720B';
        c.beginPath();
        c.ellipse(citrusPos.x, citrusPos.y + 0.2 * scale, citrusR * 1.06, citrusR * 0.92, 0, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = '#FFA024';
        c.beginPath();
        c.ellipse(citrusPos.x - 0.15 * scale, citrusPos.y - 0.2 * scale, citrusR * 0.96, citrusR * 0.84, 0, 0, Math.PI * 2);
        c.fill();

        // Anime glossy specular shine dot + secondary sparkle
        c.fillStyle = '#FFE08A';
        drawCircle(c, citrusPos.x - citrusR * 0.28, citrusPos.y - citrusR * 0.26, citrusR * 0.32);
        c.fillStyle = '#FFFFFF';
        drawCircle(c, citrusPos.x - citrusR * 0.36, citrusPos.y - citrusR * 0.34, citrusR * 0.16);

        // Stem + vibrant cel-shaded green leaf
        c.strokeStyle = '#3F631D';
        c.lineWidth = 1.25 * scale;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(citrusPos.x, citrusPos.y - citrusR * 0.76);
        c.lineTo(citrusPos.x + citrusR * 0.12, citrusPos.y - citrusR * 1.08);
        c.stroke();

        c.fillStyle = '#3E9E29';
        c.beginPath();
        c.ellipse(
          citrusPos.x + citrusR * 0.56,
          citrusPos.y - citrusR * 0.88,
          citrusR * 0.58,
          citrusR * 0.27,
          -0.42,
          0,
          Math.PI * 2,
        );
        c.fill();
        c.fillStyle = '#7CE052';
        c.beginPath();
        c.ellipse(
          citrusPos.x + citrusR * 0.5,
          citrusPos.y - citrusR * 0.95,
          citrusR * 0.34,
          citrusR * 0.12,
          -0.42,
          0,
          Math.PI * 2,
        );
        c.fill();
      },
    });
  }

  parts.sort((a, b) => a.depth - b.depth);

  return {
    parts,
    transform,
    headPos,
    hopLift,
    isSleeping,
    isWait,
    isResize,
    isNotAllowed,
    isTumbling,
  };
}

export function renderPet2D(
  ctx: Canvas2DLike,
  snapshot: PetRenderSnapshot,
  petPack: PetPack,
  options: RenderPetOptions = {},
): void {
  const shouldClear = options.clear ?? true;
  if (shouldClear) {
    ctx.clearRect(0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
  }
  if (snapshot.hidden || snapshot.opacity <= 0.01) {
    return;
  }

  const p = petPack.proportions;
  const pal = petPack.palette;
  const scale = snapshot.scale;
  const surfaceTheme = options.surfaceTheme ?? 'light';

  const {
    parts,
    headPos,
    hopLift,
    isSleeping,
    isWait,
    isResize,
    isNotAllowed,
    isTumbling,
  } = buildSculptedPetParts(snapshot, petPack);

  ctx.save();

  // 1. Soft ground contact shadow (scales cleanly with hop height)
  const shadowScale = clampNumber(1 - hopLift / 34, 0.5, 1.04);
  const shadowRx = (p.bodyLength * 0.78 + p.headRadius * 0.32) * scale * shadowScale;
  const shadowRy = p.bodyWidth * 0.44 * scale * shadowScale;
  ctx.save();
  ctx.globalAlpha = snapshot.opacity * clampNumber(1 - hopLift / 28, 0.34, 1.0);
  ctx.fillStyle = surfaceTheme === 'dark' ? 'rgba(0, 0, 0, 0.48)' : 'rgba(18, 22, 36, 0.16)';
  ctx.beginPath();
  ctx.ellipse(
    snapshot.localPetX,
    snapshot.localPetY + 12.2 * scale,
    Math.max(4, shadowRx),
    Math.max(2.4, shadowRy),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // 2. Unified 4-Layer Anime Die-Cut Vinyl Sticker Compositing:
  //    Outer Shadow -> Bold #F6F6F3 Vinyl Border -> Crisp Dark Anime Ink Contour -> Cel-Shaded Body
  const inkPad = 1.65 * scale;
  const stickerPad = inkPad + 2.85 * scale;
  const outerRimPad = stickerPad + 1.05 * scale;
  const pipeline = options.forceDirectVector ? null : getOffscreenPipeline(ctx);

  if (pipeline) {
    const { bodyCanvas, bodyCtx, maskCanvas, maskCtx, compCanvas, compCtx } = pipeline;

    bodyCtx.setTransform(OFFSCREEN_SCALE, 0, 0, OFFSCREEN_SCALE, 0, 0);
    bodyCtx.clearRect(0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
    bodyCtx.globalAlpha = 1;
    bodyCtx.globalCompositeOperation = 'source-over';
    for (const part of parts) {
      part.drawBody(bodyCtx);
    }

    // Build solid silhouette mask in maskCanvas
    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.clearRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);
    maskCtx.globalCompositeOperation = 'source-over';
    maskCtx.drawImage(bodyCanvas, 0, 0);

    // Prepare composite canvas
    compCtx.setTransform(1, 0, 0, 1, 0, 0);
    compCtx.clearRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);
    compCtx.globalCompositeOperation = 'source-over';

    // Pass A: Soft outer contrast halo + subtle vinyl sticker lift shadow
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = surfaceTheme === 'dark' ? '#040508' : '#181C26';
    maskCtx.fillRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);

    const outerPx = outerRimPad * OFFSCREEN_SCALE;
    compCtx.globalAlpha = surfaceTheme === 'dark' ? 0.44 : 0.24;
    for (const [dx, dy] of OUTLINE_DIRECTIONS) {
      compCtx.drawImage(maskCanvas, dx * outerPx, dy * outerPx);
    }
    compCtx.globalAlpha = surfaceTheme === 'dark' ? 0.32 : 0.14;
    compCtx.drawImage(maskCanvas, 0, (outerRimPad + 1.7 * scale) * OFFSCREEN_SCALE);

    // Pass B: Bold plush #F6F6F3 die-cut vinyl sticker border
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = pal.outlineLight;
    maskCtx.fillRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);

    const stickerPx = stickerPad * OFFSCREEN_SCALE;
    compCtx.globalAlpha = 1.0;
    for (const [dx, dy] of OUTLINE_DIRECTIONS) {
      compCtx.drawImage(maskCanvas, dx * stickerPx, dy * stickerPx);
    }
    compCtx.drawImage(maskCanvas, 0, 0);

    // Pass C: Crisp dark anime ink contour (~1.65px) tightly framing the entire unified silhouette
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = pal.outlineDark;
    maskCtx.fillRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);

    const inkPx = inkPad * OFFSCREEN_SCALE;
    compCtx.globalAlpha = 1.0;
    for (const [dx, dy] of OUTLINE_DIRECTIONS) {
      compCtx.drawImage(maskCanvas, dx * inkPx, dy * inkPx);
    }
    compCtx.drawImage(maskCanvas, 0, 0);

    // Pass D: Full-color cel-shaded anime character composited crisply on top
    compCtx.drawImage(bodyCanvas, 0, 0);

    ctx.save();
    ctx.globalAlpha = snapshot.opacity;
    ctx.drawImage?.(compCanvas, 0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
    ctx.restore();
  } else {
    // Clean 4-pass vector fallback for headless mock contexts / tests
    ctx.save();
    ctx.globalAlpha = snapshot.opacity;

    const rimColor = surfaceTheme === 'dark' ? 'rgba(0, 0, 0, 0.42)' : 'rgba(24, 28, 38, 0.24)';
    ctx.save();
    ctx.fillStyle = rimColor;
    ctx.strokeStyle = rimColor;
    for (const part of parts) {
      part.drawSilhouette(ctx, outerRimPad);
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = pal.outlineLight;
    ctx.strokeStyle = pal.outlineLight;
    for (const part of parts) {
      part.drawSilhouette(ctx, stickerPad);
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = pal.outlineDark;
    ctx.strokeStyle = pal.outlineDark;
    for (const part of parts) {
      part.drawSilhouette(ctx, inkPad);
    }
    ctx.restore();

    for (const part of parts) {
      part.drawBody(ctx);
    }

    ctx.restore();
  }

  // =========================================================================
  // 3. ANIME CLICK SPARKLE / PAW-RIPPLE & SEMANTIC MICRO-FX (ZERO RETICLE!)
  // =========================================================================
  ctx.globalAlpha = snapshot.opacity;

  // 3a. Soft anime click paw-ripple & twinkling mini-stars at click point (non-occluding, NO reticle!)
  if (snapshot.swatProgress > 0 || snapshot.doubleClickAccent > 0.05) {
    const t = snapshot.swatProgress > 0 ? snapshot.swatProgress : 1 - snapshot.doubleClickAccent;
    const fade = Math.max(0, 1 - t);
    const ringR = (4.0 + t * 13.5) * scale;
    const accentStar = petPack.id === 'black-cat' ? pal.eye : pal.cheek;

    ctx.save();
    ctx.globalAlpha = snapshot.opacity * fade * 0.78;
    ctx.strokeStyle = accentStar;
    ctx.lineWidth = (2.0 - t * 0.8) * scale;
    ctx.beginPath();
    ctx.arc(snapshot.localHotspotX, snapshot.localHotspotY, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // 4 cute anime 4-point twinkling stars bursting gently outward from the click point
    const starAngles = [-0.65, 0.85, 2.35, -2.1] as const;
    for (let i = 0; i < starAngles.length; i += 1) {
      const a = starAngles[i]! + t * 0.35;
      const dist = (6.5 + t * (12.5 + (i % 2) * 3.5)) * scale;
      const sx = snapshot.localHotspotX + Math.cos(a) * dist;
      const sy = snapshot.localHotspotY + Math.sin(a) * dist;
      const starSize = (i % 2 === 0 ? 3.2 : 2.3) * scale * (0.55 + fade * 0.6);
      ctx.globalAlpha = snapshot.opacity * fade * 0.92;
      ctx.fillStyle = i % 2 === 0 ? '#FFD15C' : accentStar;
      drawSparkleStar(ctx, sx, sy, starSize);
    }

    // Extra joyful pastel halo on rapid double-click
    if (snapshot.doubleClickAccent > 0.08) {
      const t2 = 1 - snapshot.doubleClickAccent;
      ctx.globalAlpha = snapshot.opacity * snapshot.doubleClickAccent * 0.65;
      ctx.strokeStyle = pal.outlineLight;
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.arc(
        snapshot.localHotspotX,
        snapshot.localHotspotY,
        (7 + t2 * 16) * scale,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3b. Wait semantic: crisp sticker spinner arc orbiting pet
  if (isWait) {
    const spinAngle = (snapshot.timestampMs * 0.007) % (Math.PI * 2);
    const orbitR = 32 * scale;
    ctx.save();
    ctx.strokeStyle = pal.outlineLight;
    ctx.lineWidth = 5.0 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(snapshot.localPetX, snapshot.localPetY, orbitR, spinAngle, spinAngle + 1.85);
    ctx.stroke();

    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.arc(snapshot.localPetX, snapshot.localPetY, orbitR, spinAngle, spinAngle + 1.85);
    ctx.stroke();
    ctx.restore();
  }

  // 3c. Resize semantic: dual-end stretch chevrons along resize axis
  if (isResize) {
    const angle = getResizeAngle(snapshot.resizeAxis);
    const dist = 33 * scale;
    ctx.save();
    ctx.translate(snapshot.localPetX, snapshot.localPetY);
    ctx.rotate(angle);
    ctx.strokeStyle = pal.outlineLight;
    ctx.lineWidth = 4.2 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(dir * (dist - 4 * scale), -4.8 * scale);
      ctx.lineTo(dir * (dist + 2.2 * scale), 0);
      ctx.lineTo(dir * (dist - 4 * scale), 4.8 * scale);
      ctx.stroke();
    }
    ctx.strokeStyle = petPack.id === 'black-cat' ? pal.eye : pal.coat;
    ctx.lineWidth = 2.0 * scale;
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(dir * (dist - 4 * scale), -4.8 * scale);
      ctx.lineTo(dir * (dist + 2.2 * scale), 0);
      ctx.lineTo(dir * (dist - 4 * scale), 4.8 * scale);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3d. Not-allowed semantic: anime shock-mark bursts
  if (isNotAllowed) {
    ctx.save();
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2.2 * scale;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const a = -Math.PI * 0.85 + i * 0.55;
      const r1 = 23 * scale;
      const r2 = 29.5 * scale;
      ctx.beginPath();
      ctx.moveTo(headPos.x + Math.cos(a) * r1, headPos.y + Math.sin(a) * r1);
      ctx.lineTo(headPos.x + Math.cos(a) * r2, headPos.y + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3e. Sleeping Zzz floating bubbles
  if (isSleeping) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labels = ['z', 'Z', 'Z'] as const;
    for (let i = 0; i < labels.length; i += 1) {
      const phase = (((snapshot.breathPhase * 0.28 + i * 0.33) % 1) + 1) % 1;
      const zx = headPos.x + (11 + i * 5 + Math.sin(phase * Math.PI * 2) * 2.5) * scale;
      const zy = headPos.y - (11 + phase * 22 + i * 3) * scale;
      const alpha = Math.sin(phase * Math.PI) * snapshot.opacity;
      const fontSize = Math.round((9.5 + i * 2.2) * scale);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${fontSize}px ui-rounded, system-ui, sans-serif`;
      ctx.strokeStyle = surfaceTheme === 'dark' ? '#141720' : pal.outlineLight;
      ctx.lineWidth = 3.2 * scale;
      ctx.lineJoin = 'round';
      ctx.strokeText?.(labels[i] ?? 'z', zx, zy);
      ctx.fillStyle = surfaceTheme === 'dark' ? '#E2E8F0' : '#475569';
      ctx.fillText(labels[i] ?? 'z', zx, zy);
    }
    ctx.restore();
  }

  // 3f. Tumble happy anime sparkles
  if (isTumbling) {
    const t = snapshot.tumbleProgress;
    const alpha = Math.sin(t * Math.PI) * snapshot.opacity;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#FFD15C';
    for (let i = 0; i < 3; i += 1) {
      const a = t * 5 + i * ((Math.PI * 2) / 3);
      const r = (24 + Math.sin(t * Math.PI) * 8) * scale;
      const sx = snapshot.localPetX + Math.cos(a) * r;
      const sy = snapshot.localPetY + Math.sin(a) * r * 0.8;
      drawSparkleStar(ctx, sx, sy, 3.6 * scale);
    }
    ctx.restore();
  }

  ctx.restore();
}
