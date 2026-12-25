export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ProjectedPoint {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

export interface RigTransform {
  readonly centerX: number;
  readonly centerY: number;
  readonly scale: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
  readonly stretchX: number;
  readonly stretchY: number;
  readonly stretchZ: number;
  readonly liftZ: number;
  readonly screenStretchAngle?: number;
  readonly screenStretchAmount?: number;
}

export function projectPoint3D(local: Vec3, transform: RigTransform): ProjectedPoint {
  // Apply squash-and-stretch in local pet space
  const sx = local.x * transform.stretchX;
  const sy = local.y * transform.stretchY;
  const sz = local.z * transform.stretchZ;

  // Roll around X axis (banking / tumble)
  const cosR = Math.cos(transform.roll);
  const sinR = Math.sin(transform.roll);
  const ry = sy * cosR - sz * sinR;
  const rz1 = sy * sinR + sz * cosR;

  // Pitch around Y axis (hop tilt / crouch)
  const cosP = Math.cos(transform.pitch);
  const sinP = Math.sin(transform.pitch);
  const px1 = sx * cosP + rz1 * sinP;
  const pz = -sx * sinP + rz1 * cosP + transform.liftZ;

  // Yaw around Z axis (screen heading)
  const cosY = Math.cos(transform.yaw);
  const sinY = Math.sin(transform.yaw);
  const wx = px1 * cosY - ry * sinY;
  const wy = px1 * sinY + ry * cosY;

  // Elevated top-3/4 orthographic projection onto 2D canvas
  let screenDx = wx * transform.scale;
  let screenDy = (wy * 0.72 - pz * 0.88) * transform.scale;

  // Optional screen-aligned stretch (used for resize cursor semantic)
  if (
    transform.screenStretchAngle !== undefined &&
    transform.screenStretchAmount !== undefined &&
    Math.abs(transform.screenStretchAmount - 1) > 0.001
  ) {
    const c = Math.cos(transform.screenStretchAngle);
    const s = Math.sin(transform.screenStretchAngle);
    const along = screenDx * c + screenDy * s;
    const perp = -screenDx * s + screenDy * c;
    const stretchedAlong = along * transform.screenStretchAmount;
    const squashedPerp = perp / Math.sqrt(transform.screenStretchAmount);
    screenDx = stretchedAlong * c - squashedPerp * s;
    screenDy = stretchedAlong * s + squashedPerp * c;
  }

  return {
    x: transform.centerX + screenDx,
    y: transform.centerY + screenDy,
    depth: wy * 0.7 + pz * 0.45 + wx * 0.02,
  };
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
