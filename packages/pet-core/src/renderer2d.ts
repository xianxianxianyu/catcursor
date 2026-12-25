import type { PetRenderSnapshot } from './controller.js';
import { clampNumber, projectPoint3D, type ProjectedPoint, type RigTransform, type Vec3 } from './projection.js';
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
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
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
}

interface DrawPrimitive {
  readonly depth: number;
  readonly drawSticker: (ctx: Canvas2DLike, pad: number) => void;
  readonly drawFill: (ctx: Canvas2DLike) => void;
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

function drawCapsule(
  ctx: Canvas2DLike,
  a: ProjectedPoint,
  b: ProjectedPoint,
  thickness: number,
): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineWidth = Math.max(1, thickness);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawPolyline(
  ctx: Canvas2DLike,
  points: readonly ProjectedPoint[],
  thickness: number,
): void {
  if (points.length < 2) return;
  const first = points[0];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt) {
      ctx.lineTo(pt.x, pt.y);
    }
  }
  ctx.lineWidth = Math.max(1, thickness);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawCircle(ctx: Canvas2DLike, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  ctx.fill();
}

function drawTriangle(
  ctx: Canvas2DLike,
  a: ProjectedPoint,
  b: ProjectedPoint,
  c: ProjectedPoint,
  strokePad = 0,
): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.closePath();
  ctx.fill();
  if (strokePad > 0) {
    ctx.lineWidth = strokePad * 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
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
  const traits = petPack.traits;
  const scale = snapshot.scale;

  const isSleeping = snapshot.phase === 'sleeping';
  const isSitting = snapshot.phase === 'sitting';
  const isTumbling = snapshot.phase === 'tumbling';
  const isPointer = snapshot.semantic === 'pointer';
  const isGrab = snapshot.semantic === 'grab';
  const isGrabbing = snapshot.semantic === 'grabbing';
  const isResize = snapshot.semantic === 'resize';
  const isNotAllowed = snapshot.semantic === 'not-allowed';
  const isWait = snapshot.semantic === 'wait';

  // Compute dynamic hop, crouch, tumble, and breathing deformation
  const speedNorm = clampNumber(snapshot.speed / 340, 0, 1);
  let hopLift = 0;
  let pitch = 0;
  let roll = 0;
  let stretchX = snapshot.dragStretchX;
  let stretchY = snapshot.dragStretchY;
  let stretchZ = 1.0;

  if (isTumbling) {
    const t = snapshot.tumbleProgress;
    roll = t * Math.PI * 2;
    hopLift = Math.sin(t * Math.PI) * 14;
    stretchX = 1.06;
    stretchZ = 0.94;
  } else if (isSleeping) {
    stretchX = 0.86 + Math.sin(snapshot.breathPhase) * 0.03;
    stretchY = 1.18 + Math.sin(snapshot.breathPhase) * 0.03;
    stretchZ = 0.72;
  } else if (isSitting) {
    pitch = -0.26;
    stretchX = 0.86;
    stretchZ = 1.08 + Math.sin(snapshot.breathPhase) * 0.025;
  } else {
    if (traits.gait === 'hop') {
      hopLift = Math.max(0, Math.sin(snapshot.gaitPhase * 2)) * 7.5 * speedNorm;
      pitch = Math.cos(snapshot.gaitPhase * 2) * 0.22 * speedNorm;
    } else if (traits.gait === 'trot') {
      hopLift = Math.abs(Math.sin(snapshot.gaitPhase * 2)) * 3.8 * speedNorm;
      roll = Math.sin(snapshot.gaitPhase) * 0.1 * speedNorm;
    } else if (traits.gait === 'waddle') {
      hopLift = Math.abs(Math.sin(snapshot.gaitPhase)) * 1.6 * speedNorm;
      roll = Math.sin(snapshot.gaitPhase) * 0.14 * speedNorm;
    } else {
      hopLift = Math.abs(Math.sin(snapshot.gaitPhase * 2)) * 2.4 * speedNorm;
    }

    // Wake bounce
    if (snapshot.wakeBounce > 0.02) {
      hopLift += Math.sin(snapshot.wakeBounce * Math.PI) * 6.5;
      stretchZ += snapshot.wakeBounce * 0.14;
    }

    // Pointer crouch & ready stance
    if (isPointer) {
      pitch += 0.18;
      stretchZ *= 0.88;
      stretchX *= 1.08;
    }

    // Swat lunge impulse
    if (snapshot.swatProgress > 0) {
      const swatArc = Math.sin(snapshot.swatProgress * Math.PI);
      stretchX *= 1 + swatArc * 0.16;
      pitch += swatArc * 0.18;
    }

    // Grab / grabbing cling stretch
    if (isGrab) {
      stretchZ *= 1.05;
      pitch -= 0.12;
    } else if (isGrabbing) {
      hopLift += 3.5;
      roll += clampNumber(snapshot.vx * 0.0005, -0.25, 0.25);
    }

    // Not-allowed puff up
    if (isNotAllowed) {
      stretchX *= 1.12;
      stretchY *= 1.16;
      stretchZ *= 1.1;
      roll += snapshot.notAllowedShake * 0.14;
    }

    // Breathing
    const breath = Math.sin(snapshot.breathPhase) * 0.025;
    stretchY += breath;
    stretchZ -= breath * 0.6;
  }

  const transform: RigTransform = {
    centerX: snapshot.localPetX,
    centerY: snapshot.localPetY + 5 * scale,
    scale,
    yaw: isNotAllowed ? snapshot.heading + snapshot.notAllowedShake * 0.34 : snapshot.heading,
    pitch,
    roll,
    stretchX,
    stretchY,
    stretchZ,
    liftZ: hopLift,
    screenStretchAngle: isResize ? getResizeAngle(snapshot.resizeAxis) : undefined,
    screenStretchAmount: isResize ? 1.38 : undefined,
  };

  ctx.save();
  ctx.globalAlpha = snapshot.opacity;

  // 1. Subtle ground contact shadow
  const shadowScale = clampNumber(1 - hopLift / 38, 0.58, 1.05);
  const shadowRx = (p.bodyLength * 0.72 + p.headRadius * 0.35) * scale * shadowScale;
  const shadowRy = (p.bodyWidth * 0.62) * scale * shadowScale;
  ctx.save();
  ctx.fillStyle =
    options.surfaceTheme === 'dark' ? 'rgba(0, 0, 0, 0.42)' : 'rgba(18, 22, 34, 0.18)';
  ctx.beginPath();
  ctx.ellipse(
    snapshot.localPetX,
    snapshot.localPetY + 12 * scale,
    Math.max(4, shadowRx),
    Math.max(2.5, shadowRy),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // Compute projected 3D skeleton landmarks
  const legZ = isSleeping ? 1.5 : p.legLength;
  const bodyZ = legZ + p.bodyHeight * 0.45;
  const hipX = -p.bodyLength * 0.44;
  const shoulderX = p.bodyLength * 0.42;

  const hipPos = projectPoint3D({ x: hipX, y: 0, z: bodyZ }, transform);
  const midPos = projectPoint3D({ x: 0, y: 0, z: bodyZ + 0.8 }, transform);
  const shoulderPos = projectPoint3D({ x: shoulderX, y: 0, z: bodyZ + (isSitting ? 2.8 : 0.6) }, transform);

  const headLocal: Vec3 = isSleeping
    ? { x: shoulderX * 0.42, y: p.bodyWidth * 0.34, z: bodyZ - 0.8 }
    : {
        x: shoulderX + p.headRadius * 0.52,
        y: 0,
        z: bodyZ + p.bodyHeight * 0.36 + (isSitting ? 3.8 : 0),
      };
  const headPos = projectPoint3D(headLocal, transform);

  const snoutLocal: Vec3 = {
    x: headLocal.x + p.headRadius * (petPack.species === 'fox' || petPack.species === 'dog' ? 0.92 : 0.74),
    y: headLocal.y,
    z: headLocal.z - p.headRadius * 0.15,
  };
  const snoutPos = projectPoint3D(snoutLocal, transform);

  const primitives: DrawPrimitive[] = [];

  // --- Tail geometry ---
  const tailSegments = 5;
  const tailPts: ProjectedPoint[] = [];
  for (let i = 0; i <= tailSegments; i += 1) {
    const t = i / tailSegments;
    const wag = Math.sin(snapshot.tailPhase - t * 2.2) * (isSleeping ? 1.4 : 4.5) * t;
    let tx = hipX - t * p.tailLength;
    let ty = wag;
    let tz = bodyZ + 1.5 + Math.sin(t * Math.PI * 0.9) * (p.tailLength * 0.42);

    if (traits.tailStyle === 'curled') {
      const curlAngle = t * Math.PI * 1.45;
      tx = hipX - Math.sin(curlAngle) * (p.tailLength * 0.52);
      ty = wag * 0.35 + Math.cos(curlAngle) * 1.4;
      tz = bodyZ + 2.2 + (1 - Math.cos(curlAngle)) * (p.tailLength * 0.34);
    } else if (traits.tailStyle === 'pom') {
      tx = hipX - 2.5 - t * 3.5;
      ty = wag * 0.25;
      tz = bodyZ - 0.5 + t * 1.8;
    } else if (traits.tailStyle === 'stub') {
      tx = hipX - 1.5 - t * 3.0;
      ty = wag * 0.15;
      tz = bodyZ - 1.0;
    } else if (isSleeping) {
      // Curled snugly around sleeping body
      const sleepCurl = t * Math.PI * 1.15;
      tx = hipX + Math.sin(sleepCurl) * p.bodyLength * 0.48;
      ty = -p.bodyWidth * 0.55 - Math.cos(sleepCurl) * 4.5;
      tz = 2.6;
    } else if (isWait) {
      // Chasing own tail
      const chaseAngle = t * Math.PI * 1.25;
      tx = hipX - Math.sin(chaseAngle) * p.tailLength * 0.6;
      ty = Math.cos(chaseAngle) * 9.5;
      tz = bodyZ + 2 + t * 3;
    }

    tailPts.push(projectPoint3D({ x: tx, y: ty, z: tz }, transform));
  }

  const tailAvgDepth =
    tailPts.reduce((sum, pt) => sum + pt.depth, 0) / Math.max(1, tailPts.length);
  const tailStrokeWidth = p.tailThickness * scale * (isNotAllowed ? 1.32 : 1.0);

  primitives.push({
    depth: tailAvgDepth - 0.5,
    drawSticker: (c, pad) => {
      if (traits.tailStyle === 'pom') {
        const tip = tailPts[tailPts.length - 1];
        if (tip) drawCircle(c, tip.x, tip.y, p.tailThickness * scale + pad);
        return;
      }
      drawPolyline(c, tailPts, tailStrokeWidth + pad * 2);
    },
    drawFill: (c) => {
      if (traits.tailStyle === 'pom') {
        const tip = tailPts[tailPts.length - 1];
        if (tip) {
          c.fillStyle = pal.belly;
          drawCircle(c, tip.x, tip.y, p.tailThickness * scale);
        }
        return;
      }
      c.strokeStyle = pal.coat;
      drawPolyline(c, tailPts, tailStrokeWidth);

      // Fox white fluffy tail tip
      if (traits.tailStyle === 'bushy' && tailPts.length >= 3) {
        const tipSegment = tailPts.slice(tailPts.length - 2);
        c.strokeStyle = pal.accent;
        drawPolyline(c, tipSegment, tailStrokeWidth * 0.92);
      }

      // Tabby tail stripes
      if (traits.markings === 'tabby-stripes') {
        c.fillStyle = pal.coatSecondary;
        for (let i = 1; i < tailPts.length; i += 2) {
          const pt = tailPts[i];
          if (pt) drawCircle(c, pt.x, pt.y, tailStrokeWidth * 0.36);
        }
      }
    },
  });

  // --- Four Articulated Legs / Paws ---
  if (!isSleeping) {
    const legSpecs: readonly {
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly phaseOffset: number;
      readonly isFront: boolean;
      readonly isRight: boolean;
    }[] = [
      { id: 'fl', x: shoulderX + 1.5, y: -p.bodyWidth * 0.42, phaseOffset: 0, isFront: true, isRight: false },
      { id: 'fr', x: shoulderX + 1.5, y: p.bodyWidth * 0.42, phaseOffset: traits.gait === 'hop' ? 0 : Math.PI, isFront: true, isRight: true },
      { id: 'bl', x: hipX - 0.5, y: -p.bodyWidth * 0.44, phaseOffset: traits.gait === 'hop' ? Math.PI : Math.PI, isFront: false, isRight: false },
      { id: 'br', x: hipX - 0.5, y: p.bodyWidth * 0.44, phaseOffset: traits.gait === 'hop' ? Math.PI : 0, isFront: false, isRight: true },
    ];

    for (const leg of legSpecs) {
      const stride = Math.sin(snapshot.gaitPhase * 2 + leg.phaseOffset) * 4.8 * speedNorm;
      const lift = Math.max(0, Math.cos(snapshot.gaitPhase * 2 + leg.phaseOffset)) * 3.6 * speedNorm;

      let footX = leg.x + stride;
      let footY = leg.y;
      let footZ = lift;

      // Pointer raised front right paw + snappy <=120ms swat toward hotspot
      if (leg.isFront && leg.isRight && (isPointer || snapshot.swatProgress > 0)) {
        const swatPulse = Math.sin(snapshot.swatProgress * Math.PI);
        footX += 5.5 + swatPulse * 11.5;
        footY += 1.5 - swatPulse * 2.2;
        footZ = p.legLength * 0.72 + swatPulse * 3.5;
      }

      // Grab / grabbing outstretched hugging paws
      if (leg.isFront && (isGrab || isGrabbing)) {
        footX += isGrabbing ? 7.0 : 5.2;
        footY *= isGrabbing ? 0.65 : 1.15;
        footZ = p.legLength * (isGrabbing ? 0.65 : 0.45);
      }

      // Not-allowed: front paws lifted over eyes!
      if (leg.isFront && isNotAllowed) {
        footX = headLocal.x + p.headRadius * 0.42;
        footY = leg.isRight ? p.headRadius * 0.36 : -p.headRadius * 0.36;
        footZ = headLocal.z + 1.2;
      }

      const hipJoint = projectPoint3D({ x: leg.x, y: leg.y * 0.85, z: bodyZ - 1.2 }, transform);
      const footPos = projectPoint3D({ x: footX, y: footY, z: footZ }, transform);
      const pawWidth = Math.max(3.6, p.bodyWidth * 0.3) * scale;
      const pawColor =
        traits.markings === 'fox-socks'
          ? pal.coatSecondary
          : traits.markings === 'shiba-bib' || traits.markings === 'tabby-stripes'
            ? pal.belly
            : pal.coat;

      primitives.push({
        depth: Math.max(hipJoint.depth, footPos.depth) + (leg.isFront && isNotAllowed ? 8 : 0),
        drawSticker: (c, pad) => {
          drawCapsule(c, hipJoint, footPos, pawWidth + pad * 2);
        },
        drawFill: (c) => {
          c.strokeStyle = pal.coat;
          drawCapsule(c, hipJoint, footPos, pawWidth);
          c.fillStyle = pawColor;
          drawCircle(c, footPos.x, footPos.y, pawWidth * 0.56);
        },
      });
    }
  }

  // --- Torso ---
  const torsoWidth = p.bodyWidth * p.chubbiness * 1.28 * scale;
  primitives.push({
    depth: midPos.depth,
    drawSticker: (c, pad) => {
      if (isSleeping) {
        drawCircle(c, midPos.x, midPos.y, torsoWidth * 0.66 + pad);
      } else {
        drawCapsule(c, hipPos, shoulderPos, torsoWidth + pad * 2);
      }
    },
    drawFill: (c) => {
      if (isSleeping) {
        c.fillStyle = pal.coat;
        drawCircle(c, midPos.x, midPos.y, torsoWidth * 0.66);
      } else {
        c.strokeStyle = pal.coat;
        drawCapsule(c, hipPos, shoulderPos, torsoWidth);
      }

      // Belly / chest markings
      if (
        traits.markings === 'shiba-bib' ||
        traits.markings === 'tabby-stripes' ||
        traits.markings === 'fox-socks'
      ) {
        const chest = projectPoint3D(
          { x: shoulderX + 1.2, y: 0, z: bodyZ - p.bodyHeight * 0.25 },
          transform,
        );
        c.fillStyle = pal.belly;
        drawCircle(c, chest.x, chest.y, torsoWidth * 0.34);
      }

      // Tabby back stripes
      if (traits.markings === 'tabby-stripes') {
        c.strokeStyle = pal.coatSecondary;
        c.lineWidth = 2.1 * scale;
        c.lineCap = 'round';
        for (const offset of [-0.25, 0.05, 0.3]) {
          const s1 = projectPoint3D(
            { x: p.bodyLength * offset, y: -p.bodyWidth * 0.32, z: bodyZ + p.bodyHeight * 0.42 },
            transform,
          );
          const s2 = projectPoint3D(
            { x: p.bodyLength * offset, y: p.bodyWidth * 0.32, z: bodyZ + p.bodyHeight * 0.42 },
            transform,
          );
          c.beginPath();
          c.moveTo(s1.x, s1.y);
          c.lineTo(s2.x, s2.y);
          c.stroke();
        }
      }
    },
  });

  // --- Ears (left & right, depth-sorted around head) ---
  const earSides: readonly (-1 | 1)[] = [-1, 1];
  for (const side of earSides) {
    const twitchOffset = side === 1 ? snapshot.earTwitch * 2.2 : 0;

    if (traits.earStyle === 'floppy') {
      // Lop-bunny physics floppy ears hanging down with secondary spring swing
      const earRoot = projectPoint3D(
        {
          x: headLocal.x - 0.8,
          y: headLocal.y + side * p.earSpread * 0.72,
          z: headLocal.z + p.headRadius * 0.42,
        },
        transform,
      );
      const earTip = projectPoint3D(
        {
          x: headLocal.x - 1.5 - snapshot.earSpring * 2.8,
          y: headLocal.y + side * (p.earSpread + 3.2 + Math.abs(snapshot.earSpring) * 1.4),
          z: headLocal.z - p.earLength * 0.72 + Math.abs(snapshot.earSpring) * 2.5 + twitchOffset,
        },
        transform,
      );
      const earW = p.earWidth * 1.35 * scale;
      primitives.push({
        depth: (earRoot.depth + earTip.depth) * 0.5 + 1.2,
        drawSticker: (c, pad) => {
          drawCapsule(c, earRoot, earTip, earW + pad * 2);
        },
        drawFill: (c) => {
          c.strokeStyle = pal.coat;
          drawCapsule(c, earRoot, earTip, earW);
          c.strokeStyle = pal.innerEar;
          drawCapsule(c, earRoot, earTip, earW * 0.45);
        },
      });
    } else if (traits.earStyle === 'rounded-small') {
      // Capybara small rounded ears
      const earCenter = projectPoint3D(
        {
          x: headLocal.x - 2.6,
          y: headLocal.y + side * p.earSpread * 0.78,
          z: headLocal.z + p.headRadius * 0.72 + twitchOffset * 0.5,
        },
        transform,
      );
      const earR = p.earWidth * 0.85 * scale;
      primitives.push({
        depth: earCenter.depth + 0.5,
        drawSticker: (c, pad) => {
          drawCircle(c, earCenter.x, earCenter.y, earR + pad);
        },
        drawFill: (c) => {
          c.fillStyle = pal.coatSecondary;
          drawCircle(c, earCenter.x, earCenter.y, earR);
          c.fillStyle = pal.innerEar;
          drawCircle(c, earCenter.x, earCenter.y, earR * 0.5);
        },
      });
    } else {
      // Pointed / Tall-pointed ears (cats, shiba, red fox)
      const baseOuter = projectPoint3D(
        {
          x: headLocal.x - 1.5,
          y: headLocal.y + side * (p.earSpread * 0.92),
          z: headLocal.z + p.headRadius * 0.45,
        },
        transform,
      );
      const baseInner = projectPoint3D(
        {
          x: headLocal.x + 1.2,
          y: headLocal.y + side * (p.earSpread * 0.25),
          z: headLocal.z + p.headRadius * 0.72,
        },
        transform,
      );
      const tip = projectPoint3D(
        {
          x: headLocal.x - 0.8 - twitchOffset * 0.5,
          y: headLocal.y + side * (p.earSpread * 0.95 + twitchOffset * 0.8),
          z: headLocal.z + p.headRadius * 0.72 + p.earLength + twitchOffset,
        },
        transform,
      );

      const innerTip = projectPoint3D(
        {
          x: headLocal.x - 0.1,
          y: headLocal.y + side * (p.earSpread * 0.78),
          z: headLocal.z + p.headRadius * 0.65 + p.earLength * 0.65,
        },
        transform,
      );

      primitives.push({
        depth: (baseOuter.depth + tip.depth) * 0.5 + 0.4,
        drawSticker: (c, pad) => {
          drawTriangle(c, baseOuter, baseInner, tip, pad);
        },
        drawFill: (c) => {
          c.fillStyle = pal.coat;
          drawTriangle(c, baseOuter, baseInner, tip, 0.8 * scale);

          // Red fox dark ear tips
          if (traits.earStyle === 'tall-pointed') {
            const midA: ProjectedPoint = {
              x: (baseOuter.x + tip.x) * 0.5,
              y: (baseOuter.y + tip.y) * 0.5,
              depth: tip.depth,
            };
            const midB: ProjectedPoint = {
              x: (baseInner.x + tip.x) * 0.5,
              y: (baseInner.y + tip.y) * 0.5,
              depth: tip.depth,
            };
            c.fillStyle = pal.coatSecondary;
            drawTriangle(c, midA, midB, tip, 0.4 * scale);
          }

          c.fillStyle = pal.innerEar;
          drawTriangle(c, baseOuter, baseInner, innerTip, 0);
        },
      });
    }
  }

  // --- Head + Face + Eyes Tracking Hotspot ---
  const headR = p.headRadius * scale;
  primitives.push({
    depth: headPos.depth + 2.0,
    drawSticker: (c, pad) => {
      drawCircle(c, headPos.x, headPos.y, headR + pad);
      // Slight snout silhouette bulge for dogs, foxes, capybaras
      if (petPack.species === 'fox' || petPack.species === 'dog' || petPack.species === 'capybara') {
        drawCircle(c, snoutPos.x, snoutPos.y, headR * 0.58 + pad);
      }
    },
    drawFill: (c) => {
      // Main head sphere
      c.fillStyle = pal.coat;
      drawCircle(c, headPos.x, headPos.y, headR);

      // Species cheek & muzzle patches
      if (traits.markings === 'shiba-bib' || traits.markings === 'fox-socks') {
        c.fillStyle = pal.belly;
        drawCircle(c, snoutPos.x, snoutPos.y, headR * 0.58);
        const cheekL = projectPoint3D(
          { x: headLocal.x + p.headRadius * 0.2, y: headLocal.y - p.headRadius * 0.5, z: headLocal.z - 2.0 },
          transform,
        );
        const cheekR = projectPoint3D(
          { x: headLocal.x + p.headRadius * 0.2, y: headLocal.y + p.headRadius * 0.5, z: headLocal.z - 2.0 },
          transform,
        );
        drawCircle(c, cheekL.x, cheekL.y, headR * 0.36);
        drawCircle(c, cheekR.x, cheekR.y, headR * 0.36);
      } else if (traits.markings === 'capy-snout') {
        c.fillStyle = pal.coatSecondary;
        drawCircle(c, snoutPos.x, snoutPos.y, headR * 0.6);
      } else if (traits.markings === 'tabby-stripes') {
        // Chubby cream cheeks + forehead M stripes
        const cheekL = projectPoint3D(
          { x: headLocal.x + p.headRadius * 0.3, y: headLocal.y - p.headRadius * 0.45, z: headLocal.z - 2.2 },
          transform,
        );
        const cheekR = projectPoint3D(
          { x: headLocal.x + p.headRadius * 0.3, y: headLocal.y + p.headRadius * 0.45, z: headLocal.z - 2.2 },
          transform,
        );
        c.fillStyle = pal.cheek;
        drawCircle(c, cheekL.x, cheekL.y, headR * 0.34);
        drawCircle(c, cheekR.x, cheekR.y, headR * 0.34);

        c.strokeStyle = pal.coatSecondary;
        c.lineWidth = 1.5 * scale;
        for (const offset of [-0.25, 0, 0.25]) {
          const f1 = projectPoint3D(
            { x: headLocal.x + p.headRadius * 0.45, y: headLocal.y + offset * p.headRadius, z: headLocal.z + p.headRadius * 0.65 },
            transform,
          );
          const f2 = projectPoint3D(
            { x: headLocal.x + p.headRadius * 0.1, y: headLocal.y + offset * p.headRadius * 0.8, z: headLocal.z + p.headRadius * 0.82 },
            transform,
          );
          c.beginPath();
          c.moveTo(f1.x, f1.y);
          c.lineTo(f2.x, f2.y);
          c.stroke();
        }
      } else if (traits.markings === 'lop-blush') {
        const cheekL = projectPoint3D(
          { x: headLocal.x + p.headRadius * 0.4, y: headLocal.y - p.headRadius * 0.52, z: headLocal.z - 1.5 },
          transform,
        );
        const cheekR = projectPoint3D(
          { x: headLocal.x + p.headRadius * 0.4, y: headLocal.y + p.headRadius * 0.52, z: headLocal.z - 1.5 },
          transform,
        );
        c.fillStyle = pal.cheek;
        drawCircle(c, cheekL.x, cheekL.y, headR * 0.24);
        drawCircle(c, cheekR.x, cheekR.y, headR * 0.24);
      }

      // Compute eye-tracking gaze vector toward cursor hotspot
      const gazeDx = snapshot.localHotspotX - headPos.x;
      const gazeDy = snapshot.localHotspotY - headPos.y;
      const gazeDist = Math.max(1, Math.hypot(gazeDx, gazeDy));
      const pupilShiftX = (gazeDx / gazeDist) * 1.15 * scale;
      const pupilShiftY = (gazeDy / gazeDist) * 1.15 * scale;

      const eyeSides: readonly (-1 | 1)[] = [-1, 1];
      for (const side of eyeSides) {
        const eyePt = projectPoint3D(
          {
            x: headLocal.x + p.headRadius * 0.72,
            y: headLocal.y + side * p.headRadius * 0.39,
            z: headLocal.z + p.headRadius * 0.14,
          },
          transform,
        );
        const eyeR = (petPack.species === 'capybara' ? 1.85 : 2.35) * scale;

        // Shiba cute white eyebrow dots
        if (traits.markings === 'shiba-bib') {
          const browPt = projectPoint3D(
            {
              x: headLocal.x + p.headRadius * 0.65,
              y: headLocal.y + side * p.headRadius * 0.36,
              z: headLocal.z + p.headRadius * 0.48,
            },
            transform,
          );
          c.fillStyle = pal.belly;
          drawCircle(c, browPt.x, browPt.y, 1.35 * scale);
        }

        if (isSleeping) {
          c.strokeStyle = pal.pupil;
          c.lineWidth = 1.6 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeR * 0.85, eyePt.y);
          c.lineTo(eyePt.x + eyeR * 0.85, eyePt.y + 0.5 * scale);
          c.stroke();
        } else if (isTumbling) {
          // Happy ^ ^ squint eyes during tumble/purr
          c.strokeStyle = pal.eye === '#F7B733' ? pal.eye : pal.pupil;
          c.lineWidth = 1.7 * scale;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(eyePt.x - eyeR * 0.85, eyePt.y + 0.6 * scale);
          c.lineTo(eyePt.x, eyePt.y - eyeR * 0.65);
          c.lineTo(eyePt.x + eyeR * 0.85, eyePt.y + 0.6 * scale);
          c.stroke();
        } else if (traits.eyeSleepiness >= 0.6) {
          // Capybara iconic calm half-lidded horizontal eye
          c.fillStyle = pal.eye;
          c.beginPath();
          c.ellipse(eyePt.x, eyePt.y, eyeR * 1.05, eyeR * 0.5, 0, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = pal.coatSecondary;
          c.lineWidth = 1.3 * scale;
          c.beginPath();
          c.moveTo(eyePt.x - eyeR * 1.1, eyePt.y - eyeR * 0.35);
          c.lineTo(eyePt.x + eyeR * 1.1, eyePt.y - eyeR * 0.35);
          c.stroke();
        } else {
          // Expressive iris + tracking pupil + specular sparkle
          c.fillStyle = pal.eye;
          drawCircle(c, eyePt.x, eyePt.y, eyeR);
          c.fillStyle = pal.pupil;
          drawCircle(
            c,
            eyePt.x + pupilShiftX * 0.65,
            eyePt.y + pupilShiftY * 0.65,
            eyeR * 0.58,
          );
          c.fillStyle = '#FFFFFF';
          drawCircle(
            c,
            eyePt.x - eyeR * 0.28 + pupilShiftX * 0.2,
            eyePt.y - eyeR * 0.28 + pupilShiftY * 0.2,
            eyeR * 0.25,
          );
        }
      }

      // Cute nose
      const nosePt = projectPoint3D(
        {
          x: snoutLocal.x + 1.1,
          y: snoutLocal.y,
          z: snoutLocal.z + 0.5,
        },
        transform,
      );
      c.fillStyle = pal.nose;
      drawCircle(c, nosePt.x, nosePt.y, (petPack.species === 'capybara' ? 2.1 : 1.5) * scale);

      // Subtle cat whiskers
      if (petPack.species === 'cat') {
        c.strokeStyle =
          petPack.id === 'black-cat' ? 'rgba(246, 246, 243, 0.65)' : 'rgba(60, 42, 30, 0.45)';
        c.lineWidth = 0.9 * scale;
        c.lineCap = 'round';
        for (const side of [-1, 1] as const) {
          const wBase = projectPoint3D(
            { x: headLocal.x + p.headRadius * 0.6, y: headLocal.y + side * p.headRadius * 0.48, z: headLocal.z - 1.2 },
            transform,
          );
          const wTip = projectPoint3D(
            { x: headLocal.x + p.headRadius * 0.55, y: headLocal.y + side * (p.headRadius * 1.05), z: headLocal.z - 1.6 },
            transform,
          );
          c.beginPath();
          c.moveTo(wBase.x, wBase.y);
          c.lineTo(wTip.x, wTip.y);
          c.stroke();
        }
      }
    },
  });

  // --- Capybara Perched Citrus Accessory ---
  if (traits.accessory === 'citrus') {
    const citrusPos = projectPoint3D(
      {
        x: headLocal.x + snapshot.earSpring * 1.2,
        y: headLocal.y + snapshot.earSpring * 1.4,
        z: headLocal.z + p.headRadius + 2.8,
      },
      transform,
    );
    const citrusR = 4.2 * scale;
    primitives.push({
      depth: citrusPos.depth + 4.5,
      drawSticker: (c, pad) => {
        drawCircle(c, citrusPos.x, citrusPos.y, citrusR + pad);
      },
      drawFill: (c) => {
        c.fillStyle = '#F7931E';
        drawCircle(c, citrusPos.x, citrusPos.y, citrusR);
        // Specular highlight
        c.fillStyle = '#FFD07B';
        drawCircle(c, citrusPos.x - citrusR * 0.3, citrusPos.y - citrusR * 0.3, citrusR * 0.25);
        // Tiny green leaf
        c.fillStyle = '#4C9A2A';
        c.beginPath();
        c.ellipse(
          citrusPos.x + citrusR * 0.45,
          citrusPos.y - citrusR * 0.95,
          citrusR * 0.55,
          citrusR * 0.26,
          -0.45,
          0,
          Math.PI * 2,
        );
        c.fill();
      },
    });
  }

  // Sort primitives back-to-front by 3D projected depth
  primitives.sort((a, b) => a.depth - b.depth);

  // PASS 1: Whisper-thin outer contrast halo so the light sticker edge pops on bright white docs too
  const stickerPad = 3.2 * scale;
  const outerRimPad = stickerPad + 1.05 * scale;
  const rimColor =
    options.surfaceTheme === 'dark' ? 'rgba(0, 0, 0, 0.42)' : 'rgba(24, 28, 38, 0.28)';
  ctx.save();
  ctx.fillStyle = rimColor;
  ctx.strokeStyle = rimColor;
  for (const prim of primitives) {
    prim.drawSticker(ctx, outerRimPad);
  }
  ctx.restore();

  // PASS 2: Unified crisp die-cut sticker outline (#F6F6F3)
  const stickerColor = pal.outlineLight;
  ctx.save();
  ctx.fillStyle = stickerColor;
  ctx.strokeStyle = stickerColor;
  for (const prim of primitives) {
    prim.drawSticker(ctx, stickerPad);
  }
  ctx.restore();

  // PASS 3: Full-color depth-sorted procedural pet body
  for (const prim of primitives) {
    prim.drawFill(ctx);
  }

  // PASS 4: Semantic & Lifecycle Micro-FX

  // 4a. Click paw swat crisp ring toward hotspot
  if (snapshot.swatProgress > 0) {
    const t = snapshot.swatProgress;
    const ringR = (5 + t * 14) * scale;
    ctx.save();
    ctx.globalAlpha = snapshot.opacity * (1 - t) * 0.82;
    ctx.strokeStyle = pal.eye;
    ctx.lineWidth = 2.0 * scale;
    ctx.beginPath();
    ctx.arc(snapshot.localHotspotX, snapshot.localHotspotY, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4b. Wait semantic: tiny sticker spinner arc orbiting pet
  if (isWait) {
    const spinAngle = (snapshot.timestampMs * 0.007) % (Math.PI * 2);
    const orbitR = 26 * scale;
    ctx.save();
    ctx.strokeStyle = pal.outlineLight;
    ctx.lineWidth = 5 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(snapshot.localPetX, snapshot.localPetY, orbitR, spinAngle, spinAngle + 1.7);
    ctx.stroke();

    ctx.strokeStyle = pal.eye;
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.arc(snapshot.localPetX, snapshot.localPetY, orbitR, spinAngle, spinAngle + 1.7);
    ctx.stroke();
    ctx.restore();
  }

  // 4c. Resize semantic: crisp dual-end stretch chevrons along resize axis
  if (isResize) {
    const angle = getResizeAngle(snapshot.resizeAxis);
    const dist = 31 * scale;
    ctx.save();
    ctx.translate(snapshot.localPetX, snapshot.localPetY);
    ctx.rotate(angle);
    ctx.strokeStyle = pal.outlineLight;
    ctx.lineWidth = 4.2 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(dir * (dist - 4 * scale), -4.5 * scale);
      ctx.lineTo(dir * (dist + 2 * scale), 0);
      ctx.lineTo(dir * (dist - 4 * scale), 4.5 * scale);
      ctx.stroke();
    }
    ctx.strokeStyle = pal.coat === '#1E1F26' ? pal.eye : pal.coat;
    ctx.lineWidth = 2.0 * scale;
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(dir * (dist - 4 * scale), -4.5 * scale);
      ctx.lineTo(dir * (dist + 2 * scale), 0);
      ctx.lineTo(dir * (dist - 4 * scale), 4.5 * scale);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4d. Not-allowed semantic: puffed fur alert bursts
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

  // 4e. Sleeping Zzz floating bubbles
  if (isSleeping) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labels = ['z', 'Z', 'Z'] as const;
    for (let i = 0; i < labels.length; i += 1) {
      const phase = ((snapshot.breathPhase * 0.28 + i * 0.33) % 1 + 1) % 1;
      const zx = headPos.x + (10 + i * 5 + Math.sin(phase * Math.PI * 2) * 2.5) * scale;
      const zy = headPos.y - (10 + phase * 22 + i * 3) * scale;
      const alpha = Math.sin(phase * Math.PI) * snapshot.opacity;
      const fontSize = Math.round((9 + i * 2.2) * scale);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${fontSize}px ui-rounded, system-ui, sans-serif`;
      ctx.strokeStyle = pal.outlineLight;
      ctx.lineWidth = 3 * scale;
      ctx.lineJoin = 'round';
      ctx.fillStyle = '#4B5563';
      ctx.fillText(labels[i] ?? 'z', zx, zy);
    }
    ctx.restore();
  }

  // 4f. Tumble happy purr sparkles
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

  // 4g. Avatar mode 1px high-contrast precision anchor at exact hotspot
  if (snapshot.mode === 'avatar' && (options.showHotspotAnchor ?? true)) {
    const hx = snapshot.localHotspotX;
    const hy = snapshot.localHotspotY;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#11131A';
    drawCircle(ctx, hx, hy, 3.0);
    ctx.fillStyle = '#F6F6F3';
    drawCircle(ctx, hx, hy, 2.0);
    ctx.fillStyle = '#11131A';
    drawCircle(ctx, hx, hy, 0.9);
    ctx.restore();
  }

  ctx.restore();
}
