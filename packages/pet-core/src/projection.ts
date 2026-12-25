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

/**
 * Elevated 3/4 orthographic studio camera (~23 deg elevation):
 *   U (screen right) = (1, 0, 0)
 *   V (screen down)  = (0, sin(elev), -cos(elev))
 *   N (toward eye)   = (0, cos(elev),  sin(elev))
 * Exact orthonormal basis so 360-degree turning depth-sorts limbs, ears,
 * torso segments, and tail segments cleanly without popping.
 */
const CAMERA_ELEVATION_RAD = (23 * Math.PI) / 180;
export const CAMERA_SIN_ELEV = Math.sin(CAMERA_ELEVATION_RAD);
export const CAMERA_COS_ELEV = Math.cos(CAMERA_ELEVATION_RAD);

export function projectPoint3D(local: Vec3, transform: RigTransform): ProjectedPoint {
  // Apply squash-and-stretch in local pet space
  const sx = local.x * transform.stretchX;
  const sy = local.y * transform.stretchY;
  const sz = local.z * transform.stretchZ;

  // Roll around X axis (banking / waddle / tumble)
  const cosR = Math.cos(transform.roll);
  const sinR = Math.sin(transform.roll);
  const ry = sy * cosR - sz * sinR;
  const rz1 = sy * sinR + sz * cosR;

  // Pitch around Y axis (+pitch bows nose down, -pitch sits upright)
  const cosP = Math.cos(transform.pitch);
  const sinP = Math.sin(transform.pitch);
  const px1 = sx * cosP + rz1 * sinP;
  const pz = -sx * sinP + rz1 * cosP + transform.liftZ;

  // Yaw around Z axis (screen heading)
  const cosY = Math.cos(transform.yaw);
  const sinY = Math.sin(transform.yaw);
  const wx = px1 * cosY - ry * sinY;
  const wy = px1 * sinY + ry * cosY;

  let screenDx = wx * transform.scale;
  let screenDy = (wy * CAMERA_SIN_ELEV - pz * CAMERA_COS_ELEV) * transform.scale;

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
    depth: wy * CAMERA_COS_ELEV + pz * CAMERA_SIN_ELEV,
  };
}

/**
 * Rotate a local head-space offset around a neck pivot by relative head yaw/pitch,
 * returning pet-body local coordinates for seamless head lead-and-follow.
 */
export function transformHeadLocal(
  pivot: Vec3,
  offset: Vec3,
  relYaw: number,
  relPitch: number,
  relRoll = 0,
): Vec3 {
  const cosR = Math.cos(relRoll);
  const sinR = Math.sin(relRoll);
  const ry = offset.y * cosR - offset.z * sinR;
  const rz1 = offset.y * sinR + offset.z * cosR;

  const cosP = Math.cos(relPitch);
  const sinP = Math.sin(relPitch);
  const px1 = offset.x * cosP + rz1 * sinP;
  const pz = -offset.x * sinP + rz1 * cosP;

  const cosY = Math.cos(relYaw);
  const sinY = Math.sin(relYaw);
  const hx = px1 * cosY - ry * sinY;
  const hy = px1 * sinY + ry * cosY;

  return {
    x: pivot.x + hx,
    y: pivot.y + hy,
    z: pivot.z + pz,
  };
}

/**
 * Analytical 2-bone limb IK in the sagittal (X-Z) plane with lateral Y interpolation.
 * bendDir = +1 bends the middle joint forward (+X), -1 bends backward (-X).
 */
export function solveTwoBoneIK(
  hip: Vec3,
  foot: Vec3,
  upperLen: number,
  lowerLen: number,
  bendDir: 1 | -1,
): Vec3 {
  const dx = foot.x - hip.x;
  const dz = foot.z - hip.z;
  const rawDist = Math.hypot(dx, dz);
  const minDist = Math.max(0.5, Math.abs(upperLen - lowerLen) + 0.2);
  const maxDist = Math.max(minDist + 0.1, upperLen + lowerLen - 0.12);
  const dist = clampNumber(rawDist, minDist, maxDist);

  const dirX = rawDist > 0.001 ? dx / rawDist : 0;
  const dirZ = rawDist > 0.001 ? dz / rawDist : -1;

  // Law of cosines for distance along hip->foot axis
  const along = (upperLen * upperLen - lowerLen * lowerLen + dist * dist) / (2 * dist);
  const perpSq = Math.max(0, upperLen * upperLen - along * along);
  const perp = Math.sqrt(perpSq);

  // Perpendicular to (dirX, dirZ) pointing in +X when leg hangs straight down (dirX=0, dirZ=-1):
  // (-dirZ, dirX) = (+1, 0) -> forward!
  const perpX = -dirZ * bendDir;
  const perpZ = dirX * bendDir;

  return {
    x: hip.x + dirX * along + perpX * perp,
    y: lerp(hip.y, foot.y, 0.48),
    z: hip.z + dirZ * along + perpZ * perp,
  };
}

export function normalizeAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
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
