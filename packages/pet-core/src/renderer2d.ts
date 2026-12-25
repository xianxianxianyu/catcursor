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
  readonly showHotspotAnchor?: boolean;
  /** Disable offscreen silhouette caching (e.g. for custom vector inspection) */
  readonly forceDirectVector?: boolean;
}

interface DrawPart {
  readonly depth: number;
  readonly drawSilhouette: (ctx: Canvas2DLike, pad: number) => void;
  readonly drawBody: (ctx: Canvas2DLike) => void;
}

// Reusable 2x HiDPI offscreen canvases for razor-sharp unified die-cut sticker compositing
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

const OUTLINE_DIRECTIONS: readonly (readonly [number, number])[] = Array.from(
  { length: 16 },
  (_, i) => {
    const a = (i / 16) * Math.PI * 2;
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
  const midInnerX = (baseInner.x + tip.x) * 0.5 + (baseInner.x - baseOuter.x) * (bulge * 0.55);
  const midInnerY = (baseInner.y + tip.y) * 0.5 + (baseInner.y - baseOuter.y) * (bulge * 0.55);

  ctx.beginPath();
  ctx.moveTo(baseOuter.x, baseOuter.y);
  ctx.quadraticCurveTo(midOuterX, midOuterY, tip.x, tip.y);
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

  // Continuous smoothly blended body transform
  let hopLift = 0;
  let pitch = 0;
  let roll = clampNumber(-snapshot.turnRate * 0.025 * moveBlend, -0.18, 0.18);
  let stretchX = snapshot.dragStretchX;
  let stretchY = snapshot.dragStretchY;
  let stretchZ = 1.0;

  // Locomotion gait vertical arc & pitch
  if (traits.gait === 'hop') {
    const hopCycle = Math.max(0, Math.sin(snapshot.gaitPhase));
    hopLift += Math.pow(hopCycle, 0.85) * (7.2 + runBlend * 3.8) * moveBlend;
    pitch += Math.cos(snapshot.gaitPhase) * 0.24 * moveBlend;
    stretchX *= 1 + hopCycle * 0.08 * moveBlend;
  } else if (traits.gait === 'trot') {
    hopLift += Math.abs(Math.sin(snapshot.gaitPhase)) * 3.2 * moveBlend;
    roll += Math.sin(snapshot.gaitPhase) * 0.08 * moveBlend;
  } else if (traits.gait === 'waddle') {
    hopLift += Math.abs(Math.sin(snapshot.gaitPhase)) * 1.4 * moveBlend;
    roll += Math.sin(snapshot.gaitPhase) * 0.14 * moveBlend;
  } else {
    hopLift += Math.abs(Math.sin(snapshot.gaitPhase)) * (2.0 + runBlend * 1.6) * moveBlend;
    pitch += Math.sin(snapshot.gaitPhase * 2) * 0.05 * moveBlend;
  }

  // Wake bounce
  if (snapshot.wakeBounce > 0.01) {
    hopLift += Math.sin(snapshot.wakeBounce * Math.PI) * 6.0;
    stretchZ *= 1 + snapshot.wakeBounce * 0.12;
  }

  // Sit & Sleep continuous blending
  pitch += lerp(0, -0.34, w.sit);
  stretchX *= lerp(1, 0.88, w.sit);
  stretchZ *= lerp(1, 1.06, w.sit);

  stretchX *= lerp(1, 0.88, w.sleep);
  stretchY *= lerp(1, 1.18, w.sleep);
  stretchZ *= lerp(1, 0.7, w.sleep);

  // Pointer crouch & click strike lunge + release rebound
  pitch += w.pointer * 0.14 + clickActive * 0.14 - snapshot.releaseRebound * 0.07;
  stretchZ *= 1 - w.pointer * 0.08 - clickActive * 0.09 + snapshot.releaseRebound * 0.06;
  stretchX *= 1 + w.pointer * 0.06 + clickActive * 0.11;

  // Grab / grabbing cling
  pitch -= w.grab * 0.1;
  hopLift += w.grabbing * 3.2;
  roll += clampNumber(snapshot.vx * 0.00045, -0.22, 0.22) * w.grabbing;

  // Not-allowed puff up
  stretchX *= 1 + w.notAllowed * 0.1;
  stretchY *= 1 + w.notAllowed * 0.14;
  stretchZ *= 1 + w.notAllowed * 0.09;
  roll += snapshot.notAllowedShake * 0.13 * w.notAllowed;

  // Tumble roll & hop
  if (w.tumble > 0.01) {
    const t = snapshot.tumbleProgress;
    roll += t * Math.PI * 2 * w.tumble;
    hopLift += Math.sin(t * Math.PI) * 14 * w.tumble;
  }

  // Gentle organic breathing
  const breath = Math.sin(snapshot.breathPhase) * (0.022 + w.sleep * 0.012);
  stretchY *= 1 + breath;
  stretchZ *= 1 - breath * 0.55;

  const activeYaw = isNotAllowed
    ? snapshot.heading + snapshot.notAllowedShake * 0.3
    : snapshot.heading;

  const transform: RigTransform = {
    centerX: snapshot.localPetX,
    centerY: snapshot.localPetY + 10.5 * scale,
    scale,
    yaw: activeYaw,
    pitch,
    roll,
    stretchX,
    stretchY,
    stretchZ,
    liftZ: hopLift,
    screenStretchAngle: isResize ? getResizeAngle(snapshot.resizeAxis) : undefined,
    screenStretchAmount: isResize ? 1 + 0.36 * Math.max(w.resize, 0.5) : undefined,
  };

  // Color palette shading tokens for volumetric 3D feel
  const coatBase = pal.coat;
  const coatFar = petPack.id === 'black-cat' ? '#121319' : shadeHex(pal.coat, -0.17);
  const coatDark = petPack.id === 'black-cat' ? '#101116' : shadeHex(pal.coat, -0.24);
  const coatRim = petPack.id === 'black-cat' ? '#3F4558' : shadeHex(pal.coat, 0.22);
  const coatSoftLit = petPack.id === 'black-cat' ? '#2A2E3B' : shadeHex(pal.coat, 0.11);

  // Core anatomical spine landmarks
  const legZ = lerp(p.legLength, 1.4, w.sleep);
  const bodyZ = legZ + p.bodyHeight * 0.44;
  const pelvisX = -p.bodyLength * 0.43;
  const waistX = -p.bodyLength * 0.04;
  const chestX = p.bodyLength * 0.36;
  const neckX = p.bodyLength * 0.5;

  const spineArch =
    petPack.species === 'cat'
      ? 1.4 + w.notAllowed * 3.0
      : petPack.species === 'fox'
        ? 0.9
        : petPack.species === 'bunny'
          ? 2.0
          : 0.4;

  const pelvisLocal: Vec3 = { x: pelvisX, y: 0, z: bodyZ - w.sit * 3.0 };
  const waistLocal: Vec3 = { x: waistX, y: 0, z: bodyZ + spineArch - w.sit * 0.8 };
  const chestLocal: Vec3 = { x: chestX, y: 0, z: bodyZ + 0.8 + w.sit * 2.4 };
  const neckLocal: Vec3 = {
    x: lerp(neckX, chestX * 0.72, w.sleep),
    y: lerp(0, p.bodyWidth * 0.24, w.sleep),
    z: bodyZ + p.bodyHeight * 0.28 + w.sit * 3.8 - w.sleep * 2.2,
  };

  // Relative head lead-and-follow twist (clamped to anatomical neck range)
  const relHeadYaw = clampNumber(
    normalizeAngle(snapshot.headYaw - activeYaw) * (1 - w.sleep),
    -0.82,
    0.82,
  );
  const relHeadPitch =
    -0.06 - w.sit * 0.12 + w.pointer * 0.08 + clickActive * 0.08 - runBlend * 0.06;

  const headCenterOffset: Vec3 = {
    x: p.headRadius * (petPack.species === 'capybara' ? 0.38 : 0.32),
    y: lerp(0, p.bodyWidth * 0.18, w.sleep),
    z: p.headRadius * 0.34,
  };
  const headLocal = transformHeadLocal(neckLocal, headCenterOffset, relHeadYaw, relHeadPitch);

  const pelvisPos = projectPoint3D(pelvisLocal, transform);
  const waistPos = projectPoint3D(waistLocal, transform);
  const chestPos = projectPoint3D(chestLocal, transform);
  const neckPos = projectPoint3D(neckLocal, transform);
  const headPos = projectPoint3D(headLocal, transform);

  const parts: DrawPart[] = [];

  // =========================================================================
  // 1. 12-SEGMENT TAPERED PHYSICS TAIL (each segment individually Z-sorted!)
  // =========================================================================
  const tailLocalPts: Vec3[] = [];
  const tailProjPts: ProjectedPoint[] = [];
  const tailRadii: number[] = [];

  for (let i = 0; i < TAIL_NODE_COUNT; i += 1) {
    const t = i / (TAIL_NODE_COUNT - 1);
    const swayVal = (snapshot.tailSway[i] ?? 0) * 4.4;
    let tx = pelvisLocal.x - t * p.tailLength;
    let ty = swayVal * (0.25 + t * 0.85);
    let tz =
      pelvisLocal.z +
      1.2 +
      Math.sin(t * Math.PI * 0.95) * (p.tailLength * 0.46) +
      Math.pow(t, 1.5) * (p.tailLength * 0.22);

    if (traits.tailStyle === 'curled') {
      // Shiba/Corgi high curled spitz plume curling warmly over the rump
      const a = t * Math.PI * 1.55;
      tx = pelvisLocal.x - 1.0 - Math.sin(a) * (p.tailLength * 0.44);
      ty = swayVal * 0.26 + Math.cos(a * 0.5) * 1.2;
      tz = pelvisLocal.z + 2.4 + (1 - Math.cos(a)) * (p.tailLength * 0.34);
    } else if (traits.tailStyle === 'bushy') {
      // Red fox sweeping lush horizontal-S brush tail
      tx = pelvisLocal.x - 1.0 - t * p.tailLength * 0.96;
      ty = swayVal * (0.3 + t * 0.95);
      tz = pelvisLocal.z + 0.5 + Math.sin(t * Math.PI * 1.1) * 5.2 - t * 1.6;
    } else if (traits.tailStyle === 'pom') {
      tx = pelvisLocal.x - 2.4 - t * 2.8;
      ty = swayVal * 0.16;
      tz = pelvisLocal.z - 0.3 + t * 1.4;
    } else if (traits.tailStyle === 'stub') {
      tx = pelvisLocal.x - 1.2 - t * 2.2;
      ty = swayVal * 0.12;
      tz = pelvisLocal.z - 1.2;
    }

    // Smooth blend into curled sleeping tail or wait chase tail
    if (w.sleep > 0.01) {
      const a = t * Math.PI * 1.22;
      const sx = pelvisLocal.x + Math.sin(a) * p.bodyLength * 0.52;
      const sy = -p.bodyWidth * 0.58 - Math.cos(a) * 4.4;
      const sz = 2.5 + t * 0.5;
      tx = lerp(tx, sx, w.sleep);
      ty = lerp(ty, sy, w.sleep);
      tz = lerp(tz, sz, w.sleep);
    }
    if (w.wait > 0.01) {
      const a = t * Math.PI * 1.3;
      const wx = pelvisLocal.x - Math.sin(a) * p.tailLength * 0.56;
      const wy = Math.cos(a) * 10.5;
      const wz = pelvisLocal.z + 2.0 + t * 2.8;
      tx = lerp(tx, wx, w.wait);
      ty = lerp(ty, wy, w.wait);
      tz = lerp(tz, wz, w.wait);
    }

    const pt3: Vec3 = { x: tx, y: ty, z: tz };
    tailLocalPts.push(pt3);
    tailProjPts.push(projectPoint3D(pt3, transform));

    // Species-sculpted taper profile along the 12 nodes
    const baseR = p.tailThickness * 0.54 * scale * (1 + w.notAllowed * 0.34);
    let profile = 1 - t * 0.42;
    if (traits.tailStyle === 'bushy') {
      // Fox lush brush swells richly in the middle and tapers sharply at tip
      profile = 0.58 + Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.92;
      if (t > 0.85) profile *= lerp(1, 0.42, (t - 0.85) / 0.15);
    } else if (traits.tailStyle === 'curled') {
      profile = 0.72 + Math.sin(t * Math.PI * 0.85) * 0.46;
    } else if (traits.tailStyle === 'sleek') {
      profile = 1.02 - Math.pow(t, 1.3) * 0.45;
    }
    tailRadii.push(Math.max(1.1 * scale, baseR * profile));
  }

  if (traits.tailStyle === 'pom') {
    // Lop-bunny sculpted multi-lobe cotton-ball pom tail
    const pomCenter = tailProjPts[tailProjPts.length - 1] ?? pelvisPos;
    const pomR = p.tailThickness * 0.95 * scale;
    parts.push({
      depth: pomCenter.depth,
      drawSilhouette: (c, pad) => {
        drawCircle(c, pomCenter.x, pomCenter.y, pomR + pad);
        drawCircle(c, pomCenter.x - pomR * 0.35, pomCenter.y - pomR * 0.25, pomR * 0.65 + pad);
        drawCircle(c, pomCenter.x + pomR * 0.3, pomCenter.y + pomR * 0.2, pomR * 0.65 + pad);
      },
      drawBody: (c) => {
        c.fillStyle = pal.coatSecondary;
        drawCircle(c, pomCenter.x, pomCenter.y + pomR * 0.12, pomR * 0.96);
        c.fillStyle = pal.belly;
        drawCircle(c, pomCenter.x, pomCenter.y, pomR * 0.92);
        drawCircle(c, pomCenter.x - pomR * 0.34, pomCenter.y - pomR * 0.26, pomR * 0.62);
        drawCircle(c, pomCenter.x + pomR * 0.28, pomCenter.y - pomR * 0.18, pomR * 0.54);
      },
    });
  } else if (traits.tailStyle !== 'stub') {
    for (let i = 0; i < TAIL_NODE_COUNT - 1; i += 1) {
      const a = tailProjPts[i];
      const b = tailProjPts[i + 1];
      const ra = tailRadii[i] ?? 2;
      const rb = tailRadii[i + 1] ?? 1.5;
      if (!a || !b) continue;

      const tMid = (i + 0.5) / (TAIL_NODE_COUNT - 1);
      const segDepth = (a.depth + b.depth) * 0.5;
      const isFoxWhiteTip = traits.tailStyle === 'bushy' && tMid >= 0.66;
      const isTabbyBand = traits.markings === 'tabby-stripes' && i > 0 && i % 2 === 1;
      const isShibaUnder = traits.tailStyle === 'curled' && tMid > 0.35;

      const segFill = isFoxWhiteTip
        ? pal.accent
        : isTabbyBand
          ? pal.coatSecondary
          : segDepth < pelvisPos.depth - 2
            ? coatFar
            : coatBase;

      parts.push({
        depth: segDepth,
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, a.x, a.y, ra + pad, b.x, b.y, rb + pad);
        },
        drawBody: (c) => {
          c.fillStyle = segFill;
          fillTaperedHull(c, a.x, a.y, ra, b.x, b.y, rb);

          // Subtle smooth shading along tail (soft gradient sheen, no hard step blobs)
          if (!isFoxWhiteTip && !isTabbyBand && !isShibaUnder) {
            c.save();
            c.globalAlpha *= 0.28;
            c.fillStyle = coatSoftLit;
            fillTaperedHull(
              c,
              a.x,
              a.y - ra * 0.28,
              ra * 0.36,
              b.x,
              b.y - rb * 0.28,
              rb * 0.36,
            );
            c.restore();
          } else if (isShibaUnder) {
            c.save();
            c.globalAlpha *= 0.52;
            c.fillStyle = pal.belly;
            fillTaperedHull(
              c,
              a.x,
              a.y + ra * 0.16,
              ra * 0.44,
              b.x,
              b.y + rb * 0.16,
              rb * 0.44,
            );
            c.restore();
          }
        },
      });
    }
  }

  // =========================================================================
  // 2. FOUR 2-SEGMENT IK LEGS (upper -> knee/elbow -> lower -> paw)
  // =========================================================================
  if (w.sleep < 0.92) {
    const legAlphaVis = 1 - w.sleep;
    const gaitOffsets =
      traits.gait === 'hop'
        ? { fl: 0, fr: 0.32, bl: Math.PI * 0.88, br: Math.PI * 0.98 }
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
      { id: 'fl', hipX: chestX + 1.4, hipY: -p.bodyWidth * 0.42, phaseOffset: gaitOffsets.fl, isFront: true, isRight: false },
      { id: 'fr', hipX: chestX + 1.4, hipY: p.bodyWidth * 0.42, phaseOffset: gaitOffsets.fr, isFront: true, isRight: true },
      { id: 'bl', hipX: pelvisX - 0.4, hipY: -p.bodyWidth * 0.44, phaseOffset: gaitOffsets.bl, isFront: false, isRight: false },
      { id: 'br', hipX: pelvisX - 0.4, hipY: p.bodyWidth * 0.44, phaseOffset: gaitOffsets.br, isFront: false, isRight: true },
    ];

    // Project cursor hotspot direction into pet local X-Y plane for exact click paw-reach!
    const hsWorldDx = snapshot.relHotspotX / Math.max(0.4, scale);
    const hsWorldDy = snapshot.relHotspotY / Math.max(0.4, scale * 0.55);
    const cosNegY = Math.cos(-activeYaw);
    const sinNegY = Math.sin(-activeYaw);
    const hsLocalX = hsWorldDx * cosNegY - hsWorldDy * sinNegY;
    const hsLocalY = hsWorldDx * sinNegY + hsWorldDy * cosNegY;
    const hsLocalLen = Math.max(1, Math.hypot(hsLocalX, hsLocalY));

    // Choose whichever front paw is closer to the hotspot (or right front paw by default)
    const reachRightPaw = hsLocalY >= -1.5;

    for (const leg of legSpecs) {
      const cycle = sampleStrideCycle(snapshot.gaitPhase + leg.phaseOffset);
      const strideAmp =
        (traits.gait === 'hop' ? 6.4 : traits.gait === 'waddle' ? 3.8 : 5.4) *
        (1 + runBlend * 0.25) *
        moveBlend;
      const liftAmp =
        (traits.gait === 'hop' ? 5.6 : traits.gait === 'waddle' ? 2.2 : 4.2) *
        (1 + runBlend * 0.3) *
        moveBlend;

      const hipLocal: Vec3 = {
        x: leg.hipX,
        y: leg.hipY * 0.88,
        z: (leg.isFront ? chestLocal.z : pelvisLocal.z) - p.bodyHeight * 0.16,
      };

      let footX = leg.hipX + cycle.forward * strideAmp;
      let footY = leg.hipY;
      let footZ = cycle.lift * liftAmp;

      // Sitting tucks hind legs forward & settles paws neatly
      if (w.sit > 0.01 && !leg.isFront) {
        footX = lerp(footX, leg.hipX + 4.2, w.sit);
        footZ = lerp(footZ, 0.2, w.sit);
      }

      // Pointer hover ready paw + deterministic frame-0 click swat toward EXACT hotspot vector!
      const isSwatPaw = leg.isFront && (leg.isRight === reachRightPaw);
      if (isSwatPaw && (w.pointer > 0.02 || clickActive > 0.02)) {
        const reachWeight = clampNumber(w.pointer * 0.55 + clickActive * 1.0, 0, 1);
        const dirX = clampNumber(hsLocalX / hsLocalLen, 0.25, 1.0);
        const dirY = clampNumber(hsLocalY / hsLocalLen, -0.75, 0.75);
        const reachDist = 4.8 * w.pointer + clickActive * 9.5;
        footX = lerp(footX, leg.hipX + dirX * reachDist + 2.5, reachWeight);
        footY = lerp(footY, leg.hipY * 0.7 + dirY * 5.2, reachWeight);
        footZ = lerp(footZ, p.legLength * 0.58 + clickActive * 2.8, reachWeight);
      }

      // Grab / grabbing hugging paws
      if (leg.isFront && (w.grab > 0.02 || w.grabbing > 0.02)) {
        const gW = Math.max(w.grab, w.grabbing);
        footX = lerp(footX, leg.hipX + (w.grabbing > 0.5 ? 7.2 : 5.0), gW);
        footY = lerp(footY, leg.hipY * (w.grabbing > 0.5 ? 0.62 : 1.12), gW);
        footZ = lerp(footZ, p.legLength * (w.grabbing > 0.5 ? 0.64 : 0.45), gW);
      }

      // Not-allowed: front paws lifted to cover eyes!
      if (leg.isFront && w.notAllowed > 0.02) {
        const coverFoot = transformHeadLocal(
          headLocal,
          { x: p.headRadius * 0.62, y: (leg.isRight ? 1 : -1) * p.headRadius * 0.38, z: 0.8 },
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
      // Front elbow bends gently back (-1); hind hock bends naturally back (-1)
      const jointLocal = solveTwoBoneIK(hipLocal, footLocal, upperLen, lowerLen, -1);

      const hipPt = projectPoint3D(hipLocal, transform);
      const jointPt = projectPoint3D(jointLocal, transform);
      const footPt = projectPoint3D(footLocal, transform);

      // True depth-aware far-side shading (creates unmistakable 3D volume!)
      const isFarSide = (hipPt.depth + footPt.depth) * 0.5 < waistPos.depth - 0.8;
      const limbSlimFactor =
        petPack.species === 'cat'
          ? 0.195
          : petPack.species === 'fox'
            ? 0.185
            : petPack.species === 'capybara'
              ? 0.22
              : 0.21;
      const upperR = Math.max(1.85, p.bodyWidth * limbSlimFactor * p.chubbiness) * scale * legAlphaVis;
      const jointR = upperR * 0.74;
      const pawR = upperR * 0.78;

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

      // Upper limb segment (thigh / upper arm)
      parts.push({
        depth: (hipPt.depth + jointPt.depth) * 0.5 + notAllowedBoost,
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, hipPt.x, hipPt.y, upperR + pad, jointPt.x, jointPt.y, jointR + pad);
        },
        drawBody: (c) => {
          c.fillStyle = upperColor;
          fillTaperedHull(c, hipPt.x, hipPt.y, upperR, jointPt.x, jointPt.y, jointR);
        },
      });

      // Lower limb segment (shin / forearm + sculpted paw)
      parts.push({
        depth: (jointPt.depth + footPt.depth) * 0.5 + 0.15 + notAllowedBoost,
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, jointPt.x, jointPt.y, jointR + pad, footPt.x, footPt.y, pawR * 0.86 + pad);
          drawCircle(c, footPt.x, footPt.y + pawR * 0.12, pawR + pad);
        },
        drawBody: (c) => {
          c.fillStyle = lowerColor;
          fillTaperedHull(c, jointPt.x, jointPt.y, jointR, footPt.x, footPt.y, pawR * 0.86);
          c.fillStyle = pawColor;
          c.beginPath();
          c.ellipse(
            footPt.x,
            footPt.y + pawR * 0.14,
            Math.max(1, pawR * 1.08),
            Math.max(1, pawR * 0.82),
            0,
            0,
            Math.PI * 2,
          );
          c.fill();
        },
      });
    }
  }

  // =========================================================================
  // 3. SCULPTED ORGANIC TORSO HULL (pelvis -> waist -> chest -> neck)
  // =========================================================================
  const baseBodyR = p.bodyWidth * p.chubbiness * 0.62 * scale;
  const pelvisR =
    baseBodyR *
    (petPack.species === 'bunny'
      ? 1.14
      : petPack.species === 'capybara'
        ? 1.08
        : petPack.species === 'fox'
          ? 0.92
          : 1.0);
  const waistR =
    baseBodyR *
    (petPack.species === 'cat' || petPack.species === 'fox'
      ? 0.88
      : petPack.species === 'capybara'
        ? 1.1
        : 0.98);
  const chestR =
    baseBodyR *
    (petPack.species === 'dog'
      ? 1.06
      : petPack.species === 'capybara'
        ? 1.04
        : petPack.species === 'bunny'
          ? 0.96
          : 0.98);
  const neckR = Math.min(chestR * 0.78, p.headRadius * 0.66 * scale);

  const spineNodes: readonly { readonly pt: ProjectedPoint; readonly r: number }[] = [
    { pt: pelvisPos, r: pelvisR },
    { pt: waistPos, r: waistR },
    { pt: chestPos, r: chestR },
    { pt: neckPos, r: neckR },
  ];

  // Push torso as a cohesive depth-sorted sculpted block centered at waist/chest depth
  const torsoDepth = (pelvisPos.depth + waistPos.depth + chestPos.depth) / 3;
  parts.push({
    depth: torsoDepth,
    drawSilhouette: (c, pad) => {
      if (w.sleep > 0.75) {
        c.beginPath();
        c.ellipse(
          waistPos.x,
          waistPos.y + 1.5 * scale,
          baseBodyR * 1.32 + pad,
          baseBodyR * 1.06 + pad,
          0,
          0,
          Math.PI * 2,
        );
        c.fill();
        return;
      }
      for (let i = 0; i < spineNodes.length - 1; i += 1) {
        const n1 = spineNodes[i];
        const n2 = spineNodes[i + 1];
        if (n1 && n2) {
          fillTaperedHull(c, n1.pt.x, n1.pt.y, n1.r + pad, n2.pt.x, n2.pt.y, n2.r + pad);
        }
      }
    },
    drawBody: (c) => {
      const drawTorsoHull = (rOffset = 0, yOffset = 0): void => {
        if (w.sleep > 0.75) {
          c.beginPath();
          c.ellipse(
            waistPos.x,
            waistPos.y + 1.5 * scale + yOffset,
            Math.max(1, baseBodyR * 1.32 + rOffset),
            Math.max(1, baseBodyR * 1.06 + rOffset),
            0,
            0,
            Math.PI * 2,
          );
          c.fill();
          return;
        }
        for (let i = 0; i < spineNodes.length - 1; i += 1) {
          const n1 = spineNodes[i];
          const n2 = spineNodes[i + 1];
          if (n1 && n2) {
            fillTaperedHull(
              c,
              n1.pt.x,
              n1.pt.y + yOffset,
              Math.max(0.8, n1.r + rOffset),
              n2.pt.x,
              n2.pt.y + yOffset,
              Math.max(0.8, n2.r + rOffset),
            );
          }
        }
      };

      // Smooth volumetric studio gradient fill (replaces flat toy bars with silky 3D form!)
      let torsoFill: string | CanvasGradient = coatBase;
      if (typeof c.createLinearGradient === 'function') {
        const grad = c.createLinearGradient(
          waistPos.x,
          waistPos.y - baseBodyR * 1.15,
          waistPos.x,
          waistPos.y + baseBodyR * 1.05,
        );
        grad.addColorStop(0, coatSoftLit);
        grad.addColorStop(0.52, coatBase);
        grad.addColorStop(1, coatDark);
        torsoFill = grad;
      }

      c.fillStyle = torsoFill;
      drawTorsoHull(0, 0);

      // Whisper-thin curved studio rim highlight along the dorsal edge only
      if (w.sleep <= 0.75) {
        c.save();
        c.globalAlpha *= petPack.id === 'black-cat' ? 0.42 : 0.3;
        c.strokeStyle = coatRim;
        c.lineWidth = 1.35 * scale;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(pelvisPos.x + 1.2 * scale, pelvisPos.y - pelvisR * 0.72);
        c.quadraticCurveTo(
          waistPos.x,
          waistPos.y - waistR * 0.84,
          chestPos.x - 0.8 * scale,
          chestPos.y - chestR * 0.74,
        );
        c.stroke();
        c.restore();
      }

      // Species-specific chest bib / belly markings
      if (
        traits.markings === 'shiba-bib' ||
        traits.markings === 'fox-socks' ||
        traits.markings === 'tabby-stripes'
      ) {
        const chestFront = projectPoint3D(
          { x: chestX + 3.2, y: 0, z: chestLocal.z - p.bodyHeight * 0.28 },
          transform,
        );
        const bellyMid = projectPoint3D(
          { x: waistX + 0.5, y: 0, z: waistLocal.z - p.bodyHeight * 0.42 },
          transform,
        );
        c.fillStyle = pal.belly;
        fillTaperedHull(
          c,
          bellyMid.x,
          bellyMid.y,
          waistR * 0.44,
          chestFront.x,
          chestFront.y,
          chestR * 0.56,
        );
      }

      // Orange tabby dorsal stripes cleanly nestled on back
      if (traits.markings === 'tabby-stripes') {
        c.strokeStyle = pal.coatSecondary;
        c.lineWidth = 2.0 * scale;
        c.lineCap = 'round';
        for (const frac of [-0.26, -0.02, 0.22]) {
          const sL = projectPoint3D(
            { x: p.bodyLength * frac, y: -p.bodyWidth * 0.36, z: waistLocal.z + p.bodyHeight * 0.36 },
            transform,
          );
          const sC = projectPoint3D(
            { x: p.bodyLength * (frac + 0.03), y: 0, z: waistLocal.z + p.bodyHeight * 0.48 },
            transform,
          );
          const sR = projectPoint3D(
            { x: p.bodyLength * frac, y: p.bodyWidth * 0.36, z: waistLocal.z + p.bodyHeight * 0.36 },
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
  // 4. SCULPTED EARS (depth-sorted individually around head!)
  // =========================================================================
  const earPinBack = clampNumber(runBlend * 0.36 + clickActive * 0.32 + w.notAllowed * 0.4, 0, 0.65);

  for (const side of [-1, 1] as const) {
    const twitchOffset = side === 1 ? snapshot.earTwitch * 2.2 : 0;

    if (traits.earStyle === 'floppy') {
      // Lop-bunny 2-segment weighted articulated floppy ears!
      const rootLocal = transformHeadLocal(
        headLocal,
        { x: -1.0, y: side * p.earSpread * 0.72, z: p.headRadius * 0.42 },
        relHeadYaw,
        relHeadPitch,
      );
      const midLocal = transformHeadLocal(
        headLocal,
        {
          x: -1.6 - snapshot.earSpring * 1.8 - earPinBack * 2.2,
          y: side * (p.earSpread * 1.05 + Math.abs(snapshot.earSpring) * 1.1),
          z: -p.earLength * 0.24 + Math.abs(snapshot.earSpring) * 1.8 + twitchOffset * 0.4,
        },
        relHeadYaw,
        relHeadPitch,
      );
      const tipLocal = transformHeadLocal(
        headLocal,
        {
          x: -2.0 - snapshot.earSpring2 * 3.0 - earPinBack * 3.5,
          y: side * (p.earSpread * 1.24 + Math.abs(snapshot.earSpring2) * 1.6),
          z: -p.earLength * 0.82 + Math.abs(snapshot.earSpring2) * 2.6 + twitchOffset,
        },
        relHeadYaw,
        relHeadPitch,
      );

      const rootPt = projectPoint3D(rootLocal, transform);
      const midPt = projectPoint3D(midLocal, transform);
      const tipPt = projectPoint3D(tipLocal, transform);

      const rRoot = p.earWidth * 0.52 * scale;
      const rMid = p.earWidth * 0.76 * scale;
      const rTip = p.earWidth * 0.88 * scale;
      const earDepth = (rootPt.depth + midPt.depth + tipPt.depth) / 3;
      const isFar = earDepth < headPos.depth - 0.8;

      parts.push({
        depth: earDepth + (isFar ? -0.3 : 1.5),
        drawSilhouette: (c, pad) => {
          fillTaperedHull(c, rootPt.x, rootPt.y, rRoot + pad, midPt.x, midPt.y, rMid + pad);
          fillTaperedHull(c, midPt.x, midPt.y, rMid + pad, tipPt.x, tipPt.y, rTip + pad);
        },
        drawBody: (c) => {
          c.fillStyle = isFar ? pal.coatSecondary : pal.coat;
          fillTaperedHull(c, rootPt.x, rootPt.y, rRoot, midPt.x, midPt.y, rMid);
          fillTaperedHull(c, midPt.x, midPt.y, rMid, tipPt.x, tipPt.y, rTip);

          // Soft blush inner lobe shading
          c.fillStyle = pal.innerEar;
          c.save();
          c.globalAlpha *= 0.62;
          fillTaperedHull(
            c,
            midPt.x,
            midPt.y,
            rMid * 0.44,
            tipPt.x,
            tipPt.y - rTip * 0.08,
            rTip * 0.5,
          );
          c.restore();
        },
      });
    } else if (traits.earStyle === 'rounded-small') {
      // Capybara small rounded ears set cleanly back along crown
      const earCenter = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: -3.2, y: side * p.earSpread * 0.76, z: p.headRadius * 0.68 + twitchOffset * 0.4 },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      const earR = p.earWidth * 0.82 * scale;
      const isFar = earCenter.depth < headPos.depth;
      parts.push({
        depth: earCenter.depth + (isFar ? -0.4 : 0.8),
        drawSilhouette: (c, pad) => {
          drawCircle(c, earCenter.x, earCenter.y, earR + pad);
        },
        drawBody: (c) => {
          c.fillStyle = isFar ? coatDark : pal.coatSecondary;
          drawCircle(c, earCenter.x, earCenter.y, earR);
          c.fillStyle = pal.innerEar;
          drawCircle(c, earCenter.x, earCenter.y + earR * 0.08, earR * 0.52);
        },
      });
    } else {
      // Sculpted curved triangular ears (cats, shiba, red fox)
      const baseOuter = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: -1.8, y: side * (p.earSpread * 0.94), z: p.headRadius * 0.36 },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      const baseInner = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: 1.4, y: side * (p.earSpread * 0.22), z: p.headRadius * 0.72 },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      const tip = projectPoint3D(
        transformHeadLocal(
          headLocal,
          {
            x: -1.0 - earPinBack * 4.2 - twitchOffset * 0.4,
            y: side * (p.earSpread * 1.02 + earPinBack * 2.2 + twitchOffset * 0.8),
            z: p.headRadius * 0.68 + p.earLength * (1 - earPinBack * 0.22) + twitchOffset,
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
            x: -0.2 - earPinBack * 2.6,
            y: side * (p.earSpread * 0.78 + earPinBack * 1.2),
            z: p.headRadius * 0.62 + p.earLength * 0.62,
          },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );

      const earDepth = (baseOuter.depth + baseInner.depth + tip.depth) / 3;
      const isFar = earDepth < headPos.depth - 0.5;
      const earBulge = petPack.species === 'dog' ? 0.22 : 0.14;

      parts.push({
        depth: earDepth + (isFar ? -0.4 : 0.75),
        drawSilhouette: (c, pad) => {
          fillCurvedEar(c, baseOuter, baseInner, tip, earBulge, pad);
        },
        drawBody: (c) => {
          c.fillStyle = isFar ? coatFar : coatBase;
          c.strokeStyle = isFar ? coatFar : coatBase;
          fillCurvedEar(c, baseOuter, baseInner, tip, earBulge, 0.7 * scale);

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
            fillCurvedEar(c, mOuter, mInner, tip, 0.08, 0.4 * scale);
          }

          // Inner ear only visible when ear faces forward toward camera
          const forwardDepth = baseInner.depth - baseOuter.depth;
          if (!isFar || forwardDepth > -1.5) {
            const inBaseO: ProjectedPoint = {
              x: lerp(baseOuter.x, baseInner.x, 0.2),
              y: lerp(baseOuter.y, baseInner.y, 0.2),
              depth: baseOuter.depth,
            };
            const inBaseI: ProjectedPoint = {
              x: lerp(baseInner.x, baseOuter.x, 0.15),
              y: lerp(baseInner.y, baseOuter.y, 0.15),
              depth: baseInner.depth,
            };
            c.fillStyle = pal.innerEar;
            fillCurvedEar(c, inBaseO, inBaseI, innerTip, 0.08, 0);
          }
        },
      });
    }
  }

  // =========================================================================
  // 5. SCULPTED 3D HEAD, CHEEKS, MUZZLE & EXPRESSIVE FACE
  // =========================================================================
  const headR = p.headRadius * scale;
  const snoutLen =
    petPack.species === 'fox'
      ? p.headRadius * 1.15
      : petPack.species === 'capybara'
        ? p.headRadius * 1.08
        : petPack.species === 'dog'
          ? p.headRadius * 0.96
          : p.headRadius * 0.62;

  const snoutLocal = transformHeadLocal(
    headLocal,
    { x: snoutLen, y: 0, z: -p.headRadius * (petPack.species === 'capybara' ? 0.06 : 0.18) },
    relHeadYaw,
    relHeadPitch,
  );
  const snoutPos = projectPoint3D(snoutLocal, transform);

  const cheekLLocal = transformHeadLocal(
    headLocal,
    { x: p.headRadius * 0.18, y: -p.headRadius * 0.52, z: -p.headRadius * 0.18 },
    relHeadYaw,
    relHeadPitch,
  );
  const cheekRLocal = transformHeadLocal(
    headLocal,
    { x: p.headRadius * 0.18, y: p.headRadius * 0.52, z: -p.headRadius * 0.18 },
    relHeadYaw,
    relHeadPitch,
  );
  const cheekLPos = projectPoint3D(cheekLLocal, transform);
  const cheekRPos = projectPoint3D(cheekRLocal, transform);

  const snoutR =
    petPack.species === 'capybara'
      ? headR * 0.68
      : petPack.species === 'fox'
        ? headR * 0.36
        : petPack.species === 'dog'
          ? headR * 0.48
          : headR * 0.38;

  const cheekR =
    petPack.species === 'bunny' || petPack.id === 'orange-tabby'
      ? headR * 0.56
      : petPack.species === 'fox' || petPack.species === 'dog'
        ? headR * 0.52
        : headR * 0.48;

  // How much the head front faces the camera (for crisp 3D facial occlusion on 360° turns!)
  const headWorldYaw = normalizeAngle(activeYaw + relHeadYaw);
  // Front normal of head in world space is (cos(headWorldYaw), sin(headWorldYaw), 0)
  // Projected onto camera view axis N = (0, cos(elev), sin(elev)):
  const faceTowardCamera = Math.sin(headWorldYaw) * CAMERA_COS_ELEV;

  parts.push({
    depth: headPos.depth + 0.6,
    drawSilhouette: (c, pad) => {
      // Sculpted skull + cheek contour
      c.beginPath();
      c.ellipse(headPos.x, headPos.y, headR * 1.04 + pad, headR * 0.94 + pad, 0, 0, Math.PI * 2);
      c.fill();
      drawCircle(c, cheekLPos.x, cheekLPos.y, cheekR + pad);
      drawCircle(c, cheekRPos.x, cheekRPos.y, cheekR + pad);
      // Tapered organic snout bridge
      fillTaperedHull(c, headPos.x, headPos.y, headR * 0.72 + pad, snoutPos.x, snoutPos.y, snoutR + pad);
    },
    drawBody: (c) => {
      // Volumetric spherical gradient on sculpted skull & muzzle (zero flat toy circles!)
      let headFill: string | CanvasGradient = coatBase;
      if (typeof c.createRadialGradient === 'function') {
        const g = c.createRadialGradient(
          headPos.x - headR * 0.28,
          headPos.y - headR * 0.34,
          headR * 0.12,
          headPos.x,
          headPos.y + headR * 0.1,
          headR * 1.25,
        );
        g.addColorStop(0, coatSoftLit);
        g.addColorStop(0.58, coatBase);
        g.addColorStop(1, coatDark);
        headFill = g;
      }

      c.fillStyle = headFill;
      c.beginPath();
      c.ellipse(headPos.x, headPos.y, headR * 1.03, headR * 0.93, 0, 0, Math.PI * 2);
      c.fill();
      drawCircle(c, cheekLPos.x, cheekLPos.y, cheekR * 0.96);
      drawCircle(c, cheekRPos.x, cheekRPos.y, cheekR * 0.96);
      fillTaperedHull(
        c,
        headPos.x,
        headPos.y,
        headR * 0.72,
        snoutPos.x,
        snoutPos.y,
        snoutR * 0.96,
      );

      // Subtle curved studio crown specular rim arc
      c.save();
      c.globalAlpha *= petPack.id === 'black-cat' ? 0.36 : 0.24;
      c.strokeStyle = coatRim;
      c.lineWidth = 1.25 * scale;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(headPos.x, headPos.y, headR * 0.82, -Math.PI * 0.78, -Math.PI * 0.34);
      c.stroke();
      c.restore();

      // Species-specific facial masks & sculpted muzzles
      if (traits.markings === 'shiba-bib' || traits.markings === 'fox-socks') {
        c.fillStyle = pal.belly;
        drawCircle(c, cheekLPos.x, cheekLPos.y + 0.8 * scale, cheekR * 0.84);
        drawCircle(c, cheekRPos.x, cheekRPos.y + 0.8 * scale, cheekR * 0.84);
        fillTaperedHull(
          c,
          lerp(headPos.x, snoutPos.x, 0.32),
          lerp(headPos.y, snoutPos.y, 0.32) + 1.0 * scale,
          headR * 0.44,
          snoutPos.x,
          snoutPos.y + 0.3 * scale,
          snoutR * 0.92,
        );
      } else if (traits.markings === 'capy-snout') {
        // Iconic calm darker blunt capybara muzzle
        c.fillStyle = pal.coatSecondary;
        fillTaperedHull(
          c,
          lerp(headPos.x, snoutPos.x, 0.28),
          lerp(headPos.y, snoutPos.y, 0.28),
          headR * 0.56,
          snoutPos.x,
          snoutPos.y,
          snoutR * 0.94,
        );
      } else if (traits.markings === 'tabby-stripes') {
        // Plush cream tabby cheeks + clean forehead "M" stripes
        c.fillStyle = pal.cheek;
        drawCircle(c, cheekLPos.x, cheekLPos.y + 0.7 * scale, cheekR * 0.72);
        drawCircle(c, cheekRPos.x, cheekRPos.y + 0.7 * scale, cheekR * 0.72);
        c.strokeStyle = pal.coatSecondary;
        c.lineWidth = 1.45 * scale;
        c.lineCap = 'round';
        for (const off of [-0.26, 0, 0.26]) {
          const f1 = projectPoint3D(
            transformHeadLocal(
              headLocal,
              { x: p.headRadius * 0.5, y: off * p.headRadius, z: p.headRadius * 0.62 },
              relHeadYaw,
              relHeadPitch,
            ),
            transform,
          );
          const f2 = projectPoint3D(
            transformHeadLocal(
              headLocal,
              { x: p.headRadius * 0.08, y: off * p.headRadius * 0.72, z: p.headRadius * 0.84 },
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
      } else if (traits.markings === 'lop-blush') {
        c.save();
        c.globalAlpha *= 0.68;
        c.fillStyle = pal.cheek;
        drawCircle(c, cheekLPos.x, cheekLPos.y + 0.4 * scale, cheekR * 0.44);
        drawCircle(c, cheekRPos.x, cheekRPos.y + 0.4 * scale, cheekR * 0.44);
        c.restore();
      }

      // Eye-tracking gaze toward cursor hotspot
      const gazeDx = snapshot.localHotspotX - headPos.x;
      const gazeDy = snapshot.localHotspotY - headPos.y;
      const gazeDist = Math.max(1, Math.hypot(gazeDx, gazeDy));
      const pupilShiftX = (gazeDx / gazeDist) * 0.95 * scale;
      const pupilShiftY = (gazeDy / gazeDist) * 0.95 * scale;

      // Render eyes with true 3D profile foreshortening & far-side occlusion (never touching/googly!)
      const cosHead = Math.cos(headWorldYaw);
      const sinHead = Math.sin(headWorldYaw);
      for (const side of [-1, 1] as const) {
        // Outward normal of this eye socket in world space:
        // local normal ~ (0.82, side * 0.57, 0)
        const nLocalX = 0.8;
        const nLocalY = side * 0.6;
        const nWorldY = nLocalX * sinHead + nLocalY * cosHead;
        const eyeFacing = nWorldY * CAMERA_COS_ELEV;

        // Smoothly occlude far-side eye when turning into side-profile or facing away!
        if (eyeFacing < 0.08) {
          continue;
        }
        const foreshorten = clampNumber((eyeFacing - 0.08) / 0.52, 0.38, 1.0);

        const eyeLocal = transformHeadLocal(
          headLocal,
          {
            x: p.headRadius * (petPack.species === 'capybara' ? 0.52 : 0.66),
            y: side * p.headRadius * (petPack.species === 'capybara' ? 0.48 : 0.47),
            z: p.headRadius * (petPack.species === 'capybara' ? 0.24 : 0.16),
          },
          relHeadYaw,
          relHeadPitch,
        );
        const eyePt = projectPoint3D(eyeLocal, transform);

        const eyeR =
          (petPack.species === 'capybara'
            ? 1.75
            : petPack.species === 'cat'
              ? 1.95
              : 1.72) * scale;
        const eyeRx = eyeR * lerp(0.68, 1.0, foreshorten);

        // Shiba cute cream eyebrow dots (mame-mayu)
        if (traits.markings === 'shiba-bib') {
          const browPt = projectPoint3D(
            transformHeadLocal(
              headLocal,
              { x: p.headRadius * 0.58, y: side * p.headRadius * 0.42, z: p.headRadius * 0.52 },
              relHeadYaw,
              relHeadPitch,
            ),
            transform,
          );
          c.fillStyle = pal.belly;
          c.beginPath();
          c.ellipse(browPt.x, browPt.y, 1.3 * scale * foreshorten, 0.92 * scale, 0, 0, Math.PI * 2);
          c.fill();
        }

        const isClosedBlink = snapshot.blinkAmount > 0.62;

        if (w.sleep > 0.55 || isClosedBlink) {
          c.strokeStyle = petPack.id === 'black-cat' ? pal.eye : pal.pupil;
          c.lineWidth = 1.45 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeRx * 0.85, eyePt.y);
          c.quadraticCurveTo(eyePt.x, eyePt.y + eyeR * 0.42, eyePt.x + eyeRx * 0.85, eyePt.y);
          c.stroke();
        } else if (w.tumble > 0.3) {
          // Happy ^ ^ eyes during tumble
          c.strokeStyle = petPack.id === 'black-cat' ? pal.eye : pal.pupil;
          c.lineWidth = 1.55 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeRx * 0.85, eyePt.y + 0.5 * scale);
          c.lineTo(eyePt.x, eyePt.y - eyeR * 0.58);
          c.lineTo(eyePt.x + eyeRx * 0.85, eyePt.y + 0.5 * scale);
          c.stroke();
        } else if (traits.eyeSleepiness >= 0.6) {
          // Capybara iconic serene horizontal half-lidded eye
          c.fillStyle = pal.eye;
          c.beginPath();
          c.ellipse(eyePt.x, eyePt.y, eyeRx * 1.15, eyeR * 0.42, 0, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = pal.coatSecondary;
          c.lineWidth = 1.3 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeRx * 1.25, eyePt.y - eyeR * 0.34);
          c.lineTo(eyePt.x + eyeRx * 1.25, eyePt.y - eyeR * 0.34);
          c.stroke();
        } else {
          // Luminous expressive iris + tracking pupil + crisp catchlight
          const lidSq = 1 - snapshot.blinkAmount * 0.72;
          c.fillStyle = pal.eye;
          c.beginPath();
          c.ellipse(eyePt.x, eyePt.y, eyeRx, Math.max(0.6, eyeR * lidSq), 0, 0, Math.PI * 2);
          c.fill();

          c.fillStyle = pal.pupil;
          const pupilRx = (petPack.species === 'cat' ? eyeRx * 0.46 : eyeRx * 0.56);
          const pupilRy = Math.max(0.5, eyeR * 0.66 * lidSq);
          c.beginPath();
          c.ellipse(
            eyePt.x + pupilShiftX * 0.5 * foreshorten,
            eyePt.y + pupilShiftY * 0.5,
            pupilRx,
            pupilRy,
            0,
            0,
            Math.PI * 2,
          );
          c.fill();

          // Crisp catchlight sparkle
          c.fillStyle = '#FFFFFF';
          drawCircle(
            c,
            eyePt.x - eyeRx * 0.28 + pupilShiftX * 0.14,
            eyePt.y - eyeR * 0.28 * lidSq + pupilShiftY * 0.14,
            eyeR * 0.26,
          );
        }
      }

      // Sculpted nose (occluded cleanly when facing directly away)
      const nosePt = projectPoint3D(
        transformHeadLocal(
          headLocal,
          { x: snoutLen + 1.2, y: 0, z: -p.headRadius * (petPack.species === 'capybara' ? 0.02 : 0.12) },
          relHeadYaw,
          relHeadPitch,
        ),
        transform,
      );
      if (nosePt.depth >= headPos.depth - headR * 0.22 || faceTowardCamera >= -0.35) {
        c.fillStyle = pal.nose;
        if (petPack.species === 'capybara') {
          c.beginPath();
          c.ellipse(nosePt.x, nosePt.y, 2.4 * scale, 1.5 * scale, 0, 0, Math.PI * 2);
          c.fill();
        } else {
          // Delicate rounded-triangle animal nose
          const nr = (petPack.species === 'fox' || petPack.species === 'dog' ? 1.8 : 1.45) * scale;
          c.beginPath();
          c.ellipse(nosePt.x, nosePt.y, nr * 1.12, nr * 0.82, 0, 0, Math.PI * 2);
          c.fill();
        }
      }

      // Subtle cat whiskers (2 delicate pairs, crisp and understated)
      if (petPack.species === 'cat' && faceTowardCamera > -0.45) {
        c.strokeStyle =
          petPack.id === 'black-cat' ? 'rgba(246, 246, 243, 0.55)' : 'rgba(65, 42, 26, 0.38)';
        c.lineWidth = 0.85 * scale;
        c.lineCap = 'round';
        for (const side of [-1, 1] as const) {
          for (const pitchOff of [-0.08, 0.12]) {
            const wBase = projectPoint3D(
              transformHeadLocal(
                headLocal,
                { x: p.headRadius * 0.62, y: side * p.headRadius * 0.44, z: -1.1 + pitchOff * 4 },
                relHeadYaw,
                relHeadPitch,
              ),
              transform,
            );
            const wTip = projectPoint3D(
              transformHeadLocal(
                headLocal,
                { x: p.headRadius * 0.54, y: side * p.headRadius * 1.06, z: -1.6 + pitchOff * 8 },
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
  // 6. CAPYBARA SCULPTED YUZU / ORANGE ACCESSORY (with micro-inertia!)
  // =========================================================================
  if (traits.accessory === 'citrus') {
    const citrusLocal = transformHeadLocal(
      headLocal,
      {
        x: 0.4 + snapshot.citrusOffsetX,
        y: snapshot.citrusOffsetY,
        z: p.headRadius * 0.98 + 2.4,
      },
      relHeadYaw,
      relHeadPitch * 0.4,
    );
    const citrusPos = projectPoint3D(citrusLocal, transform);
    const citrusR = 4.35 * scale;

    parts.push({
      depth: citrusPos.depth + 2.8,
      drawSilhouette: (c, pad) => {
        c.beginPath();
        c.ellipse(citrusPos.x, citrusPos.y, citrusR * 1.06 + pad, citrusR * 0.94 + pad, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.ellipse(
          citrusPos.x + citrusR * 0.52,
          citrusPos.y - citrusR * 0.88,
          citrusR * 0.56 + pad * 0.7,
          citrusR * 0.28 + pad * 0.7,
          -0.42,
          0,
          Math.PI * 2,
        );
        c.fill();
      },
      drawBody: (c) => {
        // Warm 3D shaded yuzu body
        c.fillStyle = '#D96B0C';
        c.beginPath();
        c.ellipse(citrusPos.x, citrusPos.y + 0.3 * scale, citrusR * 1.06, citrusR * 0.94, 0, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = '#F7931E';
        c.beginPath();
        c.ellipse(citrusPos.x, citrusPos.y - 0.15 * scale, citrusR * 1.0, citrusR * 0.88, 0, 0, Math.PI * 2);
        c.fill();

        // Warm sunlit upper highlight + crisp specular dot
        c.fillStyle = '#FFC96B';
        drawCircle(c, citrusPos.x - citrusR * 0.28, citrusPos.y - citrusR * 0.26, citrusR * 0.34);
        c.fillStyle = '#FFF4D4';
        drawCircle(c, citrusPos.x - citrusR * 0.35, citrusPos.y - citrusR * 0.34, citrusR * 0.14);

        // Tiny stem
        c.strokeStyle = '#4B6B24';
        c.lineWidth = 1.15 * scale;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(citrusPos.x, citrusPos.y - citrusR * 0.78);
        c.lineTo(citrusPos.x + citrusR * 0.12, citrusPos.y - citrusR * 1.08);
        c.stroke();

        // Sculpted green leaf
        c.fillStyle = '#4A9C2D';
        c.beginPath();
        c.ellipse(
          citrusPos.x + citrusR * 0.52,
          citrusPos.y - citrusR * 0.88,
          citrusR * 0.56,
          citrusR * 0.26,
          -0.42,
          0,
          Math.PI * 2,
        );
        c.fill();
        c.fillStyle = '#73C44E';
        c.beginPath();
        c.ellipse(
          citrusPos.x + citrusR * 0.48,
          citrusPos.y - citrusR * 0.94,
          citrusR * 0.34,
          citrusR * 0.11,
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

  // 1. Dynamic ground contact shadow (tracks height above ground cleanly!)
  const shadowScale = clampNumber(1 - hopLift / 34, 0.52, 1.04);
  const shadowRx = (p.bodyLength * 0.72 + p.headRadius * 0.32) * scale * shadowScale;
  const shadowRy = p.bodyWidth * 0.46 * scale * shadowScale;
  ctx.save();
  ctx.globalAlpha = snapshot.opacity * clampNumber(1 - hopLift / 28, 0.35, 1.0);
  ctx.fillStyle = surfaceTheme === 'dark' ? 'rgba(0, 0, 0, 0.46)' : 'rgba(18, 22, 36, 0.17)';
  ctx.beginPath();
  ctx.ellipse(
    snapshot.localPetX,
    snapshot.localPetY + 12.5 * scale,
    Math.max(4, shadowRx),
    Math.max(2.2, shadowRy),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // 2. Unified Outer Sticker Outline + Depth-Sorted Volumetric Pet Body
  const stickerPad = 2.65 * scale;
  const outerRimPad = stickerPad + 1.0 * scale;
  const pipeline = options.forceDirectVector ? null : getOffscreenPipeline(ctx);

  if (pipeline) {
    // True Offscreen Silhouette Compositing:
    // Renders body once at 100% opacity, dilates exact outer silhouette mask uniformly
    // into ONE continuous #F6F6F3 die-cut sticker outline with zero internal seams or alpha overlap!
    const { bodyCanvas, bodyCtx, maskCanvas, maskCtx, compCanvas, compCtx } = pipeline;

    bodyCtx.setTransform(OFFSCREEN_SCALE, 0, 0, OFFSCREEN_SCALE, 0, 0);
    bodyCtx.clearRect(0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
    bodyCtx.globalAlpha = 1;
    bodyCtx.globalCompositeOperation = 'source-over';
    for (const part of parts) {
      part.drawBody(bodyCtx);
    }

    // Build solid silhouette mask in maskCanvas (pixel coords)
    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.clearRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);
    maskCtx.globalCompositeOperation = 'source-over';
    maskCtx.drawImage(bodyCanvas, 0, 0);

    // Prepare composite canvas
    compCtx.setTransform(1, 0, 0, 1, 0, 0);
    compCtx.clearRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);
    compCtx.globalCompositeOperation = 'source-over';

    // Pass A: Whisper-thin outer dark contrast halo + soft studio drop shadow
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = surfaceTheme === 'dark' ? '#05060A' : '#181C26';
    maskCtx.fillRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);

    const outerPx = outerRimPad * OFFSCREEN_SCALE;
    compCtx.globalAlpha = surfaceTheme === 'dark' ? 0.44 : 0.26;
    for (const [dx, dy] of OUTLINE_DIRECTIONS) {
      compCtx.drawImage(maskCanvas, dx * outerPx, dy * outerPx);
    }
    // Subtle downward lift drop shadow behind sticker
    compCtx.globalAlpha = surfaceTheme === 'dark' ? 0.3 : 0.14;
    compCtx.drawImage(maskCanvas, 0, (outerRimPad + 1.6 * scale) * OFFSCREEN_SCALE);

    // Pass B: Unified razor-sharp #F6F6F3 die-cut outer sticker border
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = pal.outlineLight;
    maskCtx.fillRect(0, 0, OFFSCREEN_PX, OFFSCREEN_PX);

    const padPx = stickerPad * OFFSCREEN_SCALE;
    compCtx.globalAlpha = 1.0;
    for (const [dx, dy] of OUTLINE_DIRECTIONS) {
      compCtx.drawImage(maskCanvas, dx * padPx, dy * padPx);
    }
    compCtx.drawImage(maskCanvas, 0, 0);

    // Pass C: Crisp full-color sculpted body composited cleanly on top
    compCtx.drawImage(bodyCanvas, 0, 0);

    // Blit unified composite ONCE onto target canvas at snapshot.opacity (zero alpha seams!)
    ctx.save();
    ctx.globalAlpha = snapshot.opacity;
    ctx.drawImage?.(compCanvas, 0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
    ctx.restore();
  } else {
    // Clean 3-pass vector fallback for headless mock contexts / tests
    ctx.save();
    ctx.globalAlpha = snapshot.opacity;

    const rimColor = surfaceTheme === 'dark' ? 'rgba(0, 0, 0, 0.42)' : 'rgba(24, 28, 38, 0.26)';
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

    for (const part of parts) {
      part.drawBody(ctx);
    }

    ctx.restore();
  }

  // =========================================================================
  // 3. SEMANTIC & DETERMINISTIC CLICK MICRO-FX
  // =========================================================================
  ctx.globalAlpha = snapshot.opacity;

  // 3a. Crisp micro-contact ring centered at exact (localHotspotX, localHotspotY)
  if (snapshot.swatProgress > 0 || snapshot.doubleClickAccent > 0.05) {
    const t = snapshot.swatProgress > 0 ? snapshot.swatProgress : 1 - snapshot.doubleClickAccent;
    const ringR = (3.5 + t * 13.5) * scale;
    ctx.save();
    ctx.globalAlpha = snapshot.opacity * (1 - t) * 0.85;
    ctx.strokeStyle = pal.eye;
    ctx.lineWidth = (2.1 - t * 0.8) * scale;
    ctx.beginPath();
    ctx.arc(snapshot.localHotspotX, snapshot.localHotspotY, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp second concentric pulse on rapid double-click
    if (snapshot.doubleClickAccent > 0.08) {
      const t2 = 1 - snapshot.doubleClickAccent;
      ctx.globalAlpha = snapshot.opacity * snapshot.doubleClickAccent * 0.72;
      ctx.strokeStyle = pal.outlineLight;
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.arc(
        snapshot.localHotspotX,
        snapshot.localHotspotY,
        (6 + t2 * 16) * scale,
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
    const orbitR = 30 * scale;
    ctx.save();
    ctx.strokeStyle = pal.outlineLight;
    ctx.lineWidth = 4.8 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(snapshot.localPetX, snapshot.localPetY, orbitR, spinAngle, spinAngle + 1.85);
    ctx.stroke();

    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.arc(snapshot.localPetX, snapshot.localPetY, orbitR, spinAngle, spinAngle + 1.85);
    ctx.stroke();
    ctx.restore();
  }

  // 3c. Resize semantic: dual-end stretch chevrons along resize axis
  if (isResize) {
    const angle = getResizeAngle(snapshot.resizeAxis);
    const dist = 31 * scale;
    ctx.save();
    ctx.translate(snapshot.localPetX, snapshot.localPetY);
    ctx.rotate(angle);
    ctx.strokeStyle = pal.outlineLight;
    ctx.lineWidth = 4.0 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(dir * (dist - 4 * scale), -4.5 * scale);
      ctx.lineTo(dir * (dist + 2 * scale), 0);
      ctx.lineTo(dir * (dist - 4 * scale), 4.5 * scale);
      ctx.stroke();
    }
    ctx.strokeStyle = petPack.id === 'black-cat' ? pal.eye : pal.coat;
    ctx.lineWidth = 1.9 * scale;
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(dir * (dist - 4 * scale), -4.5 * scale);
      ctx.lineTo(dir * (dist + 2 * scale), 0);
      ctx.lineTo(dir * (dist - 4 * scale), 4.5 * scale);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3d. Not-allowed semantic: puffed fur alert bursts
  if (isNotAllowed) {
    ctx.save();
    ctx.strokeStyle = '#E5484D';
    ctx.lineWidth = 2.0 * scale;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const a = -Math.PI * 0.85 + i * 0.55;
      const r1 = 22 * scale;
      const r2 = 28 * scale;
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
      const zx = headPos.x + (10 + i * 5 + Math.sin(phase * Math.PI * 2) * 2.5) * scale;
      const zy = headPos.y - (10 + phase * 22 + i * 3) * scale;
      const alpha = Math.sin(phase * Math.PI) * snapshot.opacity;
      const fontSize = Math.round((9 + i * 2.2) * scale);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${fontSize}px ui-rounded, system-ui, sans-serif`;
      ctx.strokeStyle = surfaceTheme === 'dark' ? '#141720' : pal.outlineLight;
      ctx.lineWidth = 3 * scale;
      ctx.lineJoin = 'round';
      ctx.strokeText?.(labels[i] ?? 'z', zx, zy);
      ctx.fillStyle = surfaceTheme === 'dark' ? '#E2E8F0' : '#475569';
      ctx.fillText(labels[i] ?? 'z', zx, zy);
    }
    ctx.restore();
  }

  // 3f. Tumble happy purr sparkles
  if (isTumbling) {
    const t = snapshot.tumbleProgress;
    const alpha = Math.sin(t * Math.PI) * snapshot.opacity;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#F7B733';
    for (let i = 0; i < 3; i += 1) {
      const a = t * 5 + i * ((Math.PI * 2) / 3);
      const r = (22 + Math.sin(t * Math.PI) * 8) * scale;
      const sx = snapshot.localPetX + Math.cos(a) * r;
      const sy = snapshot.localPetY + Math.sin(a) * r * 0.8;
      const s = 3.2 * scale;
      ctx.beginPath();
      ctx.moveTo(sx, sy - s);
      ctx.lineTo(sx + s * 0.35, sy - s * 0.35);
      ctx.lineTo(sx + s, sy);
      ctx.lineTo(sx + s * 0.35, sy + s * 0.35);
      ctx.lineTo(sx, sy + s);
      ctx.lineTo(sx - s * 0.35, sy + s * 0.35);
      ctx.lineTo(sx - s, sy);
      ctx.lineTo(sx - s * 0.35, sy - s * 0.35);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // 3g. High-contrast pixel-locked precision reticle (when drawn inside canvas, e.g. capture mode or GNOME)
  if (snapshot.mode === 'avatar' && (options.showHotspotAnchor ?? true)) {
    const hx = snapshot.localHotspotX;
    const hy = snapshot.localHotspotY;
    const pressed = snapshot.isPointerDown || snapshot.clickPressAmount > 0.35;
    const outerR = pressed ? 3.2 : 4.2;
    ctx.save();
    ctx.globalAlpha = 1;
    // Crisp dark outer ring + light inner halo + 1px precision core
    ctx.strokeStyle = '#11131A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(hx, hy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#F6F6F3';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(hx, hy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    // 4 micro precision ticks (never drifts with breathing/idle!)
    const tickIn = outerR + 1.4;
    const tickOut = outerR + 3.4;
    ctx.strokeStyle = '#11131A';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    for (const [tx, ty] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      ctx.beginPath();
      ctx.moveTo(hx + tx * tickIn, hy + ty * tickIn);
      ctx.lineTo(hx + tx * tickOut, hy + ty * tickOut);
      ctx.stroke();
    }
    ctx.strokeStyle = '#F6F6F3';
    ctx.lineWidth = 1.0;
    for (const [tx, ty] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      ctx.beginPath();
      ctx.moveTo(hx + tx * tickIn, hy + ty * tickIn);
      ctx.lineTo(hx + tx * tickOut, hy + ty * tickOut);
      ctx.stroke();
    }

    // Exact 1px center precision dot
    ctx.fillStyle = pressed ? '#F7B733' : '#11131A';
    drawCircle(ctx, hx, hy, 1.05);
    ctx.restore();
  }

  ctx.restore();
}
