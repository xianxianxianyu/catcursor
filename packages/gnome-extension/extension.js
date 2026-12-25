import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

const CANVAS_SIZE = 144;
const IDLE_SIT_MS = 20_000;
const IDLE_SLEEP_MS = 60_000;
const SWAT_DURATION_MS = 110;
const TUMBLE_DURATION_MS = 950;
const TAIL_NODE_COUNT = 12;
const FIXED_SUBSTEP_SEC = 1 / 240;
const MAX_SUBSTEPS = 12;
const DOUBLE_CLICK_WINDOW_MS = 320;
const BLINK_DURATION_SEC = 0.135;
const BITAN_PAUL_URL = 'https://www.behance.net/bitanpaul';

const CAMERA_ELEVATION_RAD = (23 * Math.PI) / 180;
const CAMERA_SIN_ELEV = Math.sin(CAMERA_ELEVATION_RAD);
const CAMERA_COS_ELEV = Math.cos(CAMERA_ELEVATION_RAD);

const SIZE_SCALES = {
  S: 0.78,
  M: 1.0,
  L: 1.24,
};

const PETS = {
  'black-cat': {
    id: 'black-cat',
    label: '黑猫 · Black Cat',
    species: 'cat',
    gait: 'prowl',
    earStyle: 'pointed',
    tailStyle: 'sleek',
    markings: 'solid',
    accessory: 'none',
    eyeSleepiness: 0.06,
    stiffness: 1.12,
    damping: 1.0,
    bodyLength: 19.2,
    bodyWidth: 12.2,
    bodyHeight: 11.4,
    headRadius: 11.2,
    earLength: 8.6,
    earWidth: 5.5,
    earSpread: 6.4,
    tailLength: 23.0,
    tailThickness: 4.4,
    legLength: 8.2,
    chubbiness: 1.08,
    palette: {
      coat: '#1E212E',
      coatSecondary: '#343A50',
      belly: '#282C3D',
      accent: '#4F5773',
      innerEar: '#D97B97',
      eye: '#FFC233',
      pupil: '#0D0E14',
      nose: '#F08CA8',
      cheek: '#FF7D9F',
      outlineLight: '#F6F6F3',
      outlineDark: '#0D0F17',
    },
  },
  'orange-tabby': {
    id: 'orange-tabby',
    label: '橘猫 · Orange Tabby',
    species: 'cat',
    gait: 'prowl',
    earStyle: 'pointed',
    tailStyle: 'sleek',
    markings: 'tabby-stripes',
    accessory: 'none',
    eyeSleepiness: 0.12,
    stiffness: 0.94,
    damping: 1.04,
    bodyLength: 19.6,
    bodyWidth: 14.4,
    bodyHeight: 12.8,
    headRadius: 11.8,
    earLength: 7.4,
    earWidth: 5.8,
    earSpread: 7.0,
    tailLength: 20.5,
    tailThickness: 5.4,
    legLength: 7.6,
    chubbiness: 1.18,
    palette: {
      coat: '#F29744',
      coatSecondary: '#C45F1A',
      belly: '#FFF5E2',
      accent: '#FFBE76',
      innerEar: '#F8A9B2',
      eye: '#FBD965',
      pupil: '#23160E',
      nose: '#EE7E89',
      cheek: '#FF8DA1',
      outlineLight: '#F6F6F3',
      outlineDark: '#2C1B12',
    },
  },
  'shiba-corgi': {
    id: 'shiba-corgi',
    label: '柴犬/柯基 · Shiba Corgi',
    species: 'dog',
    gait: 'trot',
    earStyle: 'pointed',
    tailStyle: 'curled',
    markings: 'shiba-bib',
    accessory: 'none',
    eyeSleepiness: 0.04,
    stiffness: 1.08,
    damping: 0.96,
    bodyLength: 20.2,
    bodyWidth: 14.0,
    bodyHeight: 12.4,
    headRadius: 11.6,
    earLength: 8.0,
    earWidth: 6.0,
    earSpread: 7.2,
    tailLength: 15.8,
    tailThickness: 6.6,
    legLength: 7.0,
    chubbiness: 1.16,
    palette: {
      coat: '#E5943C',
      coatSecondary: '#BE6B1E',
      belly: '#FFF8EE',
      accent: '#F8CA88',
      innerEar: '#F4A9A2',
      eye: '#3A2319',
      pupil: '#170E0A',
      nose: '#261814',
      cheek: '#FF8FA3',
      outlineLight: '#F6F6F3',
      outlineDark: '#2E1D13',
    },
  },
  'lop-bunny': {
    id: 'lop-bunny',
    label: '垂耳兔 · Lop Bunny',
    species: 'bunny',
    gait: 'hop',
    earStyle: 'floppy',
    tailStyle: 'pom',
    markings: 'lop-blush',
    accessory: 'none',
    eyeSleepiness: 0.05,
    stiffness: 1.04,
    damping: 0.92,
    bodyLength: 17.6,
    bodyWidth: 13.8,
    bodyHeight: 12.8,
    headRadius: 11.4,
    earLength: 14.4,
    earWidth: 5.6,
    earSpread: 7.6,
    tailLength: 7.6,
    tailThickness: 6.4,
    legLength: 7.0,
    chubbiness: 1.18,
    palette: {
      coat: '#F5E5D5',
      coatSecondary: '#DBBFA7',
      belly: '#FFFDF9',
      accent: '#F7B3C3',
      innerEar: '#F7AEBF',
      eye: '#40252C',
      pupil: '#1C0F13',
      nose: '#EE7F9A',
      cheek: '#FF8FAB',
      outlineLight: '#F6F6F3',
      outlineDark: '#3E2A2D',
    },
  },
  'red-fox': {
    id: 'red-fox',
    label: '小狐狸 · Red Fox',
    species: 'fox',
    gait: 'lope',
    earStyle: 'tall-pointed',
    tailStyle: 'bushy',
    markings: 'fox-socks',
    accessory: 'none',
    eyeSleepiness: 0.08,
    stiffness: 1.16,
    damping: 0.98,
    bodyLength: 20.0,
    bodyWidth: 12.4,
    bodyHeight: 11.4,
    headRadius: 11.0,
    earLength: 10.2,
    earWidth: 5.8,
    earSpread: 6.8,
    tailLength: 24.5,
    tailThickness: 8.4,
    legLength: 8.2,
    chubbiness: 1.06,
    palette: {
      coat: '#E5632E',
      coatSecondary: '#2A1F23',
      belly: '#FFF9F0',
      accent: '#FFF9F2',
      innerEar: '#F8BEAC',
      eye: '#FFB830',
      pupil: '#18100E',
      nose: '#221718',
      cheek: '#FF859B',
      outlineLight: '#F6F6F3',
      outlineDark: '#261816',
    },
  },
  capybara: {
    id: 'capybara',
    label: '水豚卡皮巴拉 · Capybara',
    species: 'capybara',
    gait: 'waddle',
    earStyle: 'rounded-small',
    tailStyle: 'stub',
    markings: 'capy-snout',
    accessory: 'citrus',
    eyeSleepiness: 0.72,
    stiffness: 0.62,
    damping: 1.18,
    bodyLength: 21.6,
    bodyWidth: 15.6,
    bodyHeight: 14.2,
    headRadius: 11.8,
    earLength: 4.5,
    earWidth: 4.3,
    earSpread: 7.4,
    tailLength: 3.6,
    tailThickness: 3.4,
    legLength: 5.8,
    chubbiness: 1.28,
    palette: {
      coat: '#9F7652',
      coatSecondary: '#735034',
      belly: '#C49B76',
      accent: '#FF9B24',
      innerEar: '#7D573B',
      eye: '#261A13',
      pupil: '#140D09',
      nose: '#553823',
      cheek: '#F28A8A',
      outlineLight: '#F6F6F3',
      outlineDark: '#291C14',
    },
  },
};

const PET_IDS = Object.keys(PETS);

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function lerpAngle(current, target, t) {
  return normalizeAngle(current + normalizeAngle(target - current) * t);
}

function hexToRgba(hex, alpha = 1.0) {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const num = Number.parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return [r, g, b, alpha];
}

function shadeRgba(hex, amount, alpha = 1.0) {
  const [r, g, b] = hexToRgba(hex, 1.0);
  const target = amount >= 0 ? 1.0 : 0.04;
  const t = clamp(Math.abs(amount), 0, 1);
  return [r + (target - r) * t, g + (target - g) * t, b + (target - b) * t, alpha];
}

function setColor(cr, hex, alpha = 1.0) {
  const [r, g, b, a] = hexToRgba(hex, alpha);
  cr.setSourceRGBA(r, g, b, a);
}

function setShadedColor(cr, hex, amount, alpha = 1.0) {
  const [r, g, b, a] = shadeRgba(hex, amount, alpha);
  cr.setSourceRGBA(r, g, b, a);
}

function projectPoint(local, tf) {
  const sx = local.x * tf.stretchX;
  const sy = local.y * tf.stretchY;
  const sz = local.z * tf.stretchZ;

  const cosR = Math.cos(tf.roll);
  const sinR = Math.sin(tf.roll);
  const ry = sy * cosR - sz * sinR;
  const rz1 = sy * sinR + sz * cosR;

  const cosP = Math.cos(tf.pitch);
  const sinP = Math.sin(tf.pitch);
  const px1 = sx * cosP + rz1 * sinP;
  const pz = -sx * sinP + rz1 * cosP + tf.liftZ;

  const cosY = Math.cos(tf.yaw);
  const sinY = Math.sin(tf.yaw);
  const wx = px1 * cosY - ry * sinY;
  const wy = px1 * sinY + ry * cosY;

  return {
    x: tf.centerX + wx * tf.scale,
    y: tf.centerY + (wy * CAMERA_SIN_ELEV - pz * CAMERA_COS_ELEV) * tf.scale,
    depth: wy * CAMERA_COS_ELEV + pz * CAMERA_SIN_ELEV,
  };
}

function transformHeadLocal(pivot, offset, relYaw, relPitch) {
  const cosP = Math.cos(relPitch);
  const sinP = Math.sin(relPitch);
  const px1 = offset.x * cosP + offset.z * sinP;
  const pz = -offset.x * sinP + offset.z * cosP;

  const cosY = Math.cos(relYaw);
  const sinY = Math.sin(relYaw);
  const hx = px1 * cosY - offset.y * sinY;
  const hy = px1 * sinY + offset.y * cosY;

  return { x: pivot.x + hx, y: pivot.y + hy, z: pivot.z + pz };
}

function solveTwoBoneIK(hip, foot, upperLen, lowerLen, bendDir) {
  const dx = foot.x - hip.x;
  const dz = foot.z - hip.z;
  const rawDist = Math.hypot(dx, dz);
  const minDist = Math.max(0.5, Math.abs(upperLen - lowerLen) + 0.2);
  const maxDist = Math.max(minDist + 0.1, upperLen + lowerLen - 0.12);
  const dist = clamp(rawDist, minDist, maxDist);

  const dirX = rawDist > 0.001 ? dx / rawDist : 0;
  const dirZ = rawDist > 0.001 ? dz / rawDist : -1;

  const along = (upperLen * upperLen - lowerLen * lowerLen + dist * dist) / (2 * dist);
  const perp = Math.sqrt(Math.max(0, upperLen * upperLen - along * along));
  const perpX = -dirZ * bendDir;
  const perpZ = dirX * bendDir;

  return {
    x: hip.x + dirX * along + perpX * perp,
    y: lerp(hip.y, foot.y, 0.48),
    z: hip.z + dirZ * along + perpZ * perp,
  };
}

function sampleStrideCycle(phaseRad) {
  const u = (((phaseRad / (Math.PI * 2)) % 1) + 1) % 1;
  const stanceSplit = 0.58;
  if (u < stanceSplit) {
    const t = u / stanceSplit;
    return { forward: 1 - 2 * t, lift: 0 };
  }
  const s = (u - stanceSplit) / (1 - stanceSplit);
  const eased = 0.5 - 0.5 * Math.cos(s * Math.PI);
  return { forward: -1 + 2 * eased, lift: Math.sin(s * Math.PI) };
}

function catmullRom1D(p0, p1, p2, p3, t) {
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

function sampleSmoothSpine(nodes, subdivisionsPerSpan) {
  if (nodes.length <= 1) return [...nodes];
  const out = [];
  const lastIdx = nodes.length - 1;
  for (let i = 0; i < lastIdx; i += 1) {
    const n0 = nodes[Math.max(0, i - 1)];
    const n1 = nodes[i];
    const n2 = nodes[i + 1];
    const n3 = nodes[Math.min(lastIdx, i + 2)];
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

function drawCircle(cr, x, y, r) {
  cr.arc(x, y, Math.max(0.4, r), 0, Math.PI * 2);
  cr.fill();
}

function drawEllipse(cr, x, y, rx, ry, rot = 0) {
  cr.save();
  cr.translate(x, y);
  if (rot !== 0) cr.rotate(rot);
  cr.scale(Math.max(0.4, rx), Math.max(0.4, ry));
  cr.arc(0, 0, 1, 0, Math.PI * 2);
  cr.restore();
  cr.fill();
}

function drawSparkleStar(cr, x, y, size) {
  const inner = size * 0.32;
  cr.newPath();
  cr.moveTo(x, y - size);
  cr.lineTo(x + inner, y - inner);
  cr.lineTo(x + size, y);
  cr.lineTo(x + inner, y + inner);
  cr.lineTo(x, y + size);
  cr.lineTo(x - inner, y + inner);
  cr.lineTo(x - size, y);
  cr.lineTo(x - inner, y - inner);
  cr.closePath();
  cr.fill();
}

function quadToCubic(cr, x0, y0, cpx, cpy, x1, y1) {
  cr.curveTo(
    x0 + (2 / 3) * (cpx - x0),
    y0 + (2 / 3) * (cpy - y0),
    x1 + (2 / 3) * (cpx - x1),
    y1 + (2 / 3) * (cpy - y1),
    x1,
    y1,
  );
}

function fillTaperedHull(cr, ax, ay, ra, bx, by, rb) {
  const rA = Math.max(0.35, ra);
  const rB = Math.max(0.35, rb);
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy);

  cr.newPath();
  if (d <= Math.abs(rA - rB) + 0.08) {
    if (rA >= rB) cr.arc(ax, ay, rA, 0, Math.PI * 2);
    else cr.arc(bx, by, rB, 0, Math.PI * 2);
    cr.closePath();
    cr.fill();
    return;
  }

  const angle = Math.atan2(dy, dx);
  const cosAlpha = clamp((rA - rB) / d, -1, 1);
  const alpha = Math.acos(cosAlpha);
  const a1 = angle + alpha;
  const a2 = angle - alpha;

  cr.arc(ax, ay, rA, a1, a2);
  cr.arc(bx, by, rB, a2, a1);
  cr.closePath();
  cr.fill();
}

function fillSmoothChain(cr, samples, rOffset = 0, yOffset = 0) {
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    fillTaperedHull(
      cr,
      a.x,
      a.y + yOffset,
      Math.max(0.6, a.r + rOffset),
      b.x,
      b.y + yOffset,
      Math.max(0.6, b.r + rOffset),
    );
  }
}

function fillCurvedEar(cr, baseOuter, baseInner, tip, bulge, pad = 0) {
  const midOuterX = (baseOuter.x + tip.x) * 0.5 + (baseOuter.x - baseInner.x) * bulge;
  const midOuterY = (baseOuter.y + tip.y) * 0.5 + (baseOuter.y - baseInner.y) * bulge;
  const midInnerX = (baseInner.x + tip.x) * 0.5 + (baseInner.x - baseOuter.x) * (bulge * 0.62);
  const midInnerY = (baseInner.y + tip.y) * 0.5 + (baseInner.y - baseOuter.y) * (bulge * 0.62);

  const tipL = {
    x: lerp(midOuterX, tip.x, 0.84),
    y: lerp(midOuterY, tip.y, 0.84),
  };
  const tipR = {
    x: lerp(midInnerX, tip.x, 0.84),
    y: lerp(midInnerY, tip.y, 0.84),
  };

  cr.newPath();
  cr.moveTo(baseOuter.x, baseOuter.y);
  quadToCubic(cr, baseOuter.x, baseOuter.y, midOuterX, midOuterY, tipL.x, tipL.y);
  quadToCubic(cr, tipL.x, tipL.y, tip.x, tip.y, tipR.x, tipR.y);
  quadToCubic(cr, tipR.x, tipR.y, midInnerX, midInnerY, baseInner.x, baseInner.y);
  cr.closePath();
  if (pad > 0) {
    cr.fillPreserve();
    cr.setLineWidth(pad * 2);
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.stroke();
  } else {
    cr.fill();
  }
}

function getConfigPath() {
  return GLib.build_filenamev([GLib.get_user_config_dir(), 'catcursor', 'settings.json']);
}

function loadSharedSettings() {
  const defaults = {
    schemaVersion: 1,
    activePetId: 'black-cat',
    mode: 'companion',
    size: 'M',
    stiffness: 1.0,
    smartYield: {
      yieldOnText: true,
      yieldOnCrosshair: true,
      yieldOnRapidMotion: true,
      rapidMotionThresholdPxPerSec: 1650,
    },
    panicHotkey: 'Alt+Shift+P',
    hidden: false,
    hideSystemCursor: false,
    reducedMotion: false,
    surfaceTheme: 'auto',
  };

  try {
    const file = Gio.File.new_for_path(getConfigPath());
    if (!file.query_exists(null)) return defaults;
    const [ok, bytes] = file.load_contents(null);
    if (!ok) return defaults;
    const text = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(text);
    return {
      ...defaults,
      activePetId: PETS[parsed.activePetId] ? parsed.activePetId : defaults.activePetId,
      mode: parsed.mode === 'avatar' ? 'avatar' : 'companion',
      size: SIZE_SCALES[parsed.size] ? parsed.size : 'M',
      stiffness:
        typeof parsed.stiffness === 'number'
          ? clamp(parsed.stiffness, 0.4, 2.0)
          : defaults.stiffness,
      hidden: Boolean(parsed.hidden),
      hideSystemCursor: Boolean(parsed.hideSystemCursor),
      reducedMotion: Boolean(parsed.reducedMotion),
    };
  } catch {
    return defaults;
  }
}

function saveSharedSettings(settings) {
  try {
    const dirPath = GLib.build_filenamev([GLib.get_user_config_dir(), 'catcursor']);
    GLib.mkdir_with_parents(dirPath, 0o755);
    const file = Gio.File.new_for_path(getConfigPath());
    const payload = new TextEncoder().encode(JSON.stringify(settings, null, 2));
    file.replace_contents(payload, null, false, Gio.FileCreateFlags.NONE, null);
  } catch {
    // Ignore write failures in read-only sandboxes
  }
}

export default class CatCursorExtension extends Extension {
  enable() {
    this._settings = loadSharedSettings();
    this._timerId = 0;
    this._currentIntervalMs = 16;

    const [initX, initY] = global.get_pointer();
    this._pointerX = initX;
    this._pointerY = initY;
    this._prevPointerX = initX;
    this._prevPointerY = initY;
    this._petX = initX + 16;
    this._petY = initY + 15;
    this._vx = 0;
    this._vy = 0;
    this._ax = 0;
    this._ay = 0;
    this._pointerSpeed = 0;
    this._heading = 0.28;
    this._headYaw = 0.44;
    this._turnRate = 0;
    this._gaitPhase = 0;
    this._moveBlend = 0;
    this._runBlend = 0;
    this._breathPhase = 0;
    this._tailPhase = 0;
    this._tailSway = new Array(TAIL_NODE_COUNT).fill(0);
    this._tailVel = new Array(TAIL_NODE_COUNT).fill(0);
    this._earSpring = 0;
    this._earSpringVel = 0;
    this._earSpring2 = 0;
    this._earSpring2Vel = 0;
    this._citrusOffsetX = 0;
    this._citrusOffsetY = 0;
    this._citrusVelX = 0;
    this._citrusVelY = 0;
    this._blinkCooldown = 3.2;
    this._blinkTimer = -1;
    this._blinkAmount = 0;
    this._phase = 'active';
    this._wSit = 0;
    this._wSleep = 0;
    this._wTumble = 0;
    this._opacity = 1.0;

    // Deterministic click state
    this._wasButton1Down = false;
    this._isButton1Down = false;
    this._clickPressAmount = 0;
    this._pointerUpMs = -10_000;
    this._doubleClickMs = -10_000;
    this._lastDownMs = -10_000;

    const nowMs = GLib.get_monotonic_time() / 1000;
    this._lastStepMs = nowMs;
    this._lastMoveMs = nowMs;
    this._swatStartMs = -10_000;
    this._tumbleStartMs = -10_000;
    this._wakeBounce = 0;
    this._shakeSamples = [];
    this._lastShakeSignX = 0;

    // Tight 144x144 click-through overlay actor on GNOME uiGroup
    this._overlay = new St.DrawingArea({
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
      reactive: false,
      can_focus: false,
    });
    this._repaintSignalId = this._overlay.connect('repaint', (area) => {
      this._drawPet(area);
    });
    Main.layoutManager.uiGroup.add_child(this._overlay);
    Main.layoutManager.uiGroup.set_child_above_sibling(this._overlay, null);
    this._overlay.set_position(
      Math.round(this._petX - CANVAS_SIZE / 2),
      Math.round(this._petY - CANVAS_SIZE / 2),
    );
    this._overlay.visible = !this._settings.hidden;

    this._buildPanelIndicator();
    this._scheduleLoop(16);
  }

  disable() {
    this._clearLoop();
    if (this._overlay) {
      if (this._repaintSignalId) {
        this._overlay.disconnect(this._repaintSignalId);
        this._repaintSignalId = 0;
      }
      const parent = this._overlay.get_parent();
      if (parent) {
        parent.remove_child(this._overlay);
      }
      this._overlay.destroy();
      this._overlay = null;
    }
    if (this._indicator) {
      this._indicator.destroy();
      this._indicator = null;
    }
    this._toggleItem = null;
    this._petMenuItems?.clear();
    this._petMenuItems = null;
    this._modeMenuItems?.clear();
    this._modeMenuItems = null;
    this._sizeMenuItems?.clear();
    this._sizeMenuItems = null;
    this._shakeSamples = [];
  }

  _clearLoop() {
    if (this._timerId) {
      GLib.Source.remove(this._timerId);
      this._timerId = 0;
    }
  }

  _scheduleLoop(intervalMs) {
    this._clearLoop();
    if (this._settings.hidden) {
      return;
    }
    this._currentIntervalMs = intervalMs;
    this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, intervalMs, () => {
      this._tick();
      return GLib.SOURCE_CONTINUE;
    });
  }

  _buildPanelIndicator() {
    this._indicator = new PanelMenu.Button(0.0, 'catcursor', false);
    const label = new St.Label({
      text: '🐾',
      y_align: Clutter.ActorAlign.CENTER,
    });
    this._indicator.add_child(label);

    this._toggleItem = new PopupMenu.PopupSwitchMenuItem(
      'Active (Pause / Resume)',
      !this._settings.hidden,
    );
    this._toggleItem.connect('toggled', (_item, state) => {
      this._settings.hidden = !state;
      saveSharedSettings(this._settings);
      if (this._overlay) {
        this._overlay.visible = !this._settings.hidden;
      }
      if (this._settings.hidden) {
        this._clearLoop();
      } else {
        this._lastStepMs = GLib.get_monotonic_time() / 1000;
        this._lastMoveMs = this._lastStepMs;
        this._scheduleLoop(16);
        this._overlay?.queue_repaint();
      }
    });
    this._indicator.menu.addMenuItem(this._toggleItem);
    this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

    const petSub = new PopupMenu.PopupSubMenuMenuItem('Pet Pack (6)');
    this._petMenuItems = new Map();
    for (const id of PET_IDS) {
      const pet = PETS[id];
      const item = new PopupMenu.PopupMenuItem(pet.label);
      item.setOrnament(
        id === this._settings.activePetId
          ? PopupMenu.Ornament.DOT
          : PopupMenu.Ornament.NONE,
      );
      item.connect('activate', () => {
        this._settings.activePetId = id;
        saveSharedSettings(this._settings);
        this._refreshMenuOrnaments();
        this._overlay?.queue_repaint();
      });
      petSub.menu.addMenuItem(item);
      this._petMenuItems.set(id, item);
    }
    this._indicator.menu.addMenuItem(petSub);

    const modeSub = new PopupMenu.PopupSubMenuMenuItem('Mode');
    this._modeMenuItems = new Map();
    for (const [modeId, title] of [
      ['companion', 'Companion 贴身随行'],
      ['avatar', 'Avatar 沉浸化身 (真实鼠标 · 无准星)'],
    ]) {
      const item = new PopupMenu.PopupMenuItem(title);
      item.setOrnament(
        modeId === this._settings.mode
          ? PopupMenu.Ornament.DOT
          : PopupMenu.Ornament.NONE,
      );
      item.connect('activate', () => {
        this._settings.mode = modeId;
        saveSharedSettings(this._settings);
        this._refreshMenuOrnaments();
        this._overlay?.queue_repaint();
      });
      modeSub.menu.addMenuItem(item);
      this._modeMenuItems.set(modeId, item);
    }
    this._indicator.menu.addMenuItem(modeSub);

    const sizeSub = new PopupMenu.PopupSubMenuMenuItem('Size');
    this._sizeMenuItems = new Map();
    for (const sz of ['S', 'M', 'L']) {
      const item = new PopupMenu.PopupMenuItem(`Size ${sz}`);
      item.setOrnament(
        sz === this._settings.size
          ? PopupMenu.Ornament.DOT
          : PopupMenu.Ornament.NONE,
      );
      item.connect('activate', () => {
        this._settings.size = sz;
        saveSharedSettings(this._settings);
        this._refreshMenuOrnaments();
        this._overlay?.queue_repaint();
      });
      sizeSub.menu.addMenuItem(item);
      this._sizeMenuItems.set(sz, item);
    }
    this._indicator.menu.addMenuItem(sizeSub);

    const reloadItem = new PopupMenu.PopupMenuItem('Reload ~/.config/catcursor/settings.json');
    reloadItem.connect('activate', () => {
      this._settings = loadSharedSettings();
      this._refreshMenuOrnaments();
      if (this._overlay) {
        this._overlay.visible = !this._settings.hidden;
      }
      if (this._settings.hidden) {
        this._clearLoop();
      } else {
        this._lastStepMs = GLib.get_monotonic_time() / 1000;
        this._scheduleLoop(16);
        this._overlay?.queue_repaint();
      }
    });
    this._indicator.menu.addMenuItem(reloadItem);
    this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

    const creditItem = new PopupMenu.PopupMenuItem('Credit: Bitan Paul (behance.net/bitanpaul)');
    creditItem.connect('activate', () => {
      try {
        Gio.AppInfo.launch_default_for_uri(BITAN_PAUL_URL, null);
      } catch {
        // Ignore if no URI handler
      }
    });
    this._indicator.menu.addMenuItem(creditItem);

    Main.panel.addToStatusArea(this.uuid, this._indicator);
  }

  _refreshMenuOrnaments() {
    if (this._toggleItem) {
      this._toggleItem.setToggleState(!this._settings.hidden);
    }
    for (const [id, item] of this._petMenuItems) {
      item.setOrnament(
        id === this._settings.activePetId
          ? PopupMenu.Ornament.DOT
          : PopupMenu.Ornament.NONE,
      );
    }
    for (const [modeId, item] of this._modeMenuItems) {
      item.setOrnament(
        modeId === this._settings.mode
          ? PopupMenu.Ornament.DOT
          : PopupMenu.Ornament.NONE,
      );
    }
    for (const [sz, item] of this._sizeMenuItems) {
      item.setOrnament(
        sz === this._settings.size
          ? PopupMenu.Ornament.DOT
          : PopupMenu.Ornament.NONE,
      );
    }
  }

  _tick() {
    if (!this._overlay || this._settings.hidden) return;

    const nowMs = GLib.get_monotonic_time() / 1000;
    const dtSec = clamp((nowMs - this._lastStepMs) / 1000, 0.004, 0.05);
    this._lastStepMs = nowMs;

    const [px, py, mods] = global.get_pointer();
    const dx = px - this._pointerX;
    const dy = py - this._pointerY;
    const moveDist = Math.hypot(dx, dy);

    if (moveDist > 0.5) {
      const instantSpeed = moveDist / dtSec;
      this._pointerSpeed = this._pointerSpeed * 0.55 + instantSpeed * 0.45;
      if (this._phase === 'sleeping' || this._phase === 'sitting') {
        this._wakeBounce = 1.0;
      }
      this._lastMoveMs = nowMs;

      if (!this._isButton1Down && instantSpeed >= 540 && Math.abs(dx) >= 4) {
        const signX = Math.sign(dx);
        if (this._lastShakeSignX !== 0 && signX !== this._lastShakeSignX) {
          this._shakeSamples.push(nowMs);
          this._shakeSamples = this._shakeSamples.filter((t) => nowMs - t <= 460);
          if (
            this._shakeSamples.length >= 3 &&
            nowMs - this._tumbleStartMs > TUMBLE_DURATION_MS + 350
          ) {
            this._tumbleStartMs = nowMs;
            this._shakeSamples = [];
          }
        }
        this._lastShakeSignX = signX;
      }
    } else {
      this._pointerSpeed *= Math.exp(-dtSec * 14);
    }

    // Deterministic button-1 press/hold/release/double-click latch
    const button1Down = (mods & Clutter.ModifierType.BUTTON1_MASK) !== 0;
    if (button1Down && !this._wasButton1Down) {
      if (nowMs - this._lastDownMs <= DOUBLE_CLICK_WINDOW_MS) {
        this._doubleClickMs = nowMs;
      }
      this._lastDownMs = nowMs;
      this._swatStartMs = nowMs;
      this._clickPressAmount = 1.0;
      this._lastMoveMs = nowMs;
      if (this._phase === 'sleeping' || this._phase === 'sitting') {
        this._wakeBounce = 1.0;
      }
    } else if (!button1Down && this._wasButton1Down) {
      this._pointerUpMs = nowMs;
    }
    this._wasButton1Down = button1Down;
    this._isButton1Down = button1Down;

    this._prevPointerX = this._pointerX;
    this._prevPointerY = this._pointerY;
    this._pointerX = px;
    this._pointerY = py;

    const idleMs = Math.max(0, nowMs - this._lastMoveMs);
    const tumbleElapsed = nowMs - this._tumbleStartMs;
    const isTumbling = tumbleElapsed >= 0 && tumbleElapsed <= TUMBLE_DURATION_MS;

    if (isTumbling) {
      this._phase = 'tumbling';
    } else if (idleMs >= IDLE_SLEEP_MS) {
      this._phase = 'sleeping';
    } else if (idleMs >= IDLE_SIT_MS) {
      this._phase = 'sitting';
    } else {
      this._phase = 'active';
    }

    // Continuous pose weights
    const poseRate = 1 - Math.exp(-dtSec * 12);
    this._wSit = lerp(this._wSit, this._phase === 'sitting' ? 1 : 0, poseRate);
    this._wSleep = lerp(this._wSleep, this._phase === 'sleeping' ? 1 : 0, poseRate);
    this._wTumble = lerp(this._wTumble, isTumbling ? 1 : 0, 1 - Math.exp(-dtSec * 18));

    const rapidYield = this._pointerSpeed > 1650;
    const targetOpacity = rapidYield ? 0.52 : 1.0;
    this._opacity += (targetOpacity - this._opacity) * (1 - Math.exp(-dtSec * 14));

    const pet = PETS[this._settings.activePetId] || PETS['black-cat'];
    const scale = SIZE_SCALES[this._settings.size] || 1.0;

    let offsetX = 16;
    let offsetY = 15;
    if (this._settings.mode === 'avatar') {
      // Avatar mode: hugs tightly beside real OS pointer with zero reticle & unobstructed tip!
      offsetX = 31 * scale;
      offsetY = 30 * scale;
    } else if (moveDist > 2.5 && this._pointerSpeed > 90) {
      offsetX = (-dx / moveDist) * 20 + 4;
      offsetY = (-dy / moveDist) * 20 + 8;
    }

    const targetX = this._pointerX + offsetX;
    const targetY = this._pointerY + offsetY;

    // Sub-stepped critically-damped spring integration + distance-driven stride IK
    const baseOmega = this._settings.mode === 'avatar' ? 34 : 15.2;
    const omega = baseOmega * Math.sqrt(clamp(this._settings.stiffness * pet.stiffness, 0.3, 2.5));
    const k = omega * omega;
    const c = 2 * omega * 0.94 * pet.damping;

    const strideMul =
      pet.gait === 'hop' ? 4.4 : pet.gait === 'trot' ? 2.9 : pet.gait === 'waddle' ? 2.6 : 3.1;
    const strideLenPx = Math.max(8, pet.legLength * strideMul * scale);

    const substeps = clamp(Math.ceil(dtSec / FIXED_SUBSTEP_SEC), 1, MAX_SUBSTEPS);
    const subDt = dtSec / substeps;
    const prevVx = this._vx;
    const prevVy = this._vy;
    const prevHeading = this._heading;

    for (let s = 0; s < substeps; s += 1) {
      const fx = (targetX - this._petX) * k - this._vx * c;
      const fy = (targetY - this._petY) * k - this._vy * c;
      this._vx += fx * subDt;
      this._vy += fy * subDt;
      this._petX += this._vx * subDt;
      this._petY += this._vy * subDt;

      const subSpeed = Math.hypot(this._vx, this._vy);
      if (subSpeed > 3 && this._phase === 'active') {
        const ds = Math.min(subSpeed, 900) * subDt;
        this._gaitPhase = (this._gaitPhase + (ds / strideLenPx) * Math.PI * 2) % (Math.PI * 200);
      }
    }

    this._ax = (this._vx - prevVx) / dtSec;
    this._ay = (this._vy - prevVy) / dtSec;
    const speed = Math.hypot(this._vx, this._vy);

    this._moveBlend = lerp(
      this._moveBlend,
      this._phase === 'active' ? clamp((speed - 8) / 72, 0, 1) : 0,
      1 - Math.exp(-dtSec * 14),
    );
    this._runBlend = lerp(
      this._runBlend,
      this._phase === 'active' ? clamp((speed - 180) / 360, 0, 1) : 0,
      1 - Math.exp(-dtSec * 10),
    );

    // Lead-and-follow headYaw -> bodyYaw with viewer-friendly 3/4 resting look-angle
    const lookX = this._pointerX - this._petX;
    const lookY = this._pointerY - this._petY;
    const lookDist = Math.hypot(lookX, lookY);
    if (this._phase !== 'sleeping') {
      if (speed > 28 && this._phase === 'active') {
        const velA = Math.atan2(this._vy, this._vx);
        const headGoal =
          lookDist > 6 && lookDist < 110 ? lerpAngle(velA, Math.atan2(lookY, lookX), 0.42) : velA;
        this._headYaw = lerpAngle(this._headYaw, headGoal, 1 - Math.exp(-dtSec * 18));
        this._heading = lerpAngle(this._heading, velA, 1 - Math.exp(-dtSec * 10.5));
      } else if (lookDist > 3.5) {
        const friendlyY = Math.max(lookY * 0.22, 10);
        const lookA = Math.atan2(friendlyY, lookX);
        this._headYaw = lerpAngle(this._headYaw, lookA, 1 - Math.exp(-dtSec * 14));
        this._heading = lerpAngle(this._heading, this._headYaw, 1 - Math.exp(-dtSec * 5.2));
      }
      const twist = clamp(normalizeAngle(this._headYaw - this._heading), -0.78, 0.78);
      this._headYaw = normalizeAngle(this._heading + twist);
    }

    const rawTurn = normalizeAngle(this._heading - prevHeading) / dtSec;
    this._turnRate = lerp(this._turnRate, clamp(rawTurn, -14, 14), 1 - Math.exp(-dtSec * 14));

    this._breathPhase += dtSec * (this._phase === 'sleeping' ? 1.7 : 3.2);
    this._tailPhase += dtSec * (3.9 + Math.min(speed * 0.006, 3.8));

    // Periodic blinking
    if (this._phase === 'sleeping' || isTumbling) {
      this._blinkAmount = 0;
      this._blinkTimer = -1;
    } else if (this._blinkTimer >= 0) {
      this._blinkTimer += dtSec;
      if (this._blinkTimer >= BLINK_DURATION_SEC) {
        this._blinkTimer = -1;
        this._blinkAmount = 0;
        this._blinkCooldown = 3.2 + Math.abs(Math.sin(nowMs * 0.0017)) * 1.8;
      } else {
        this._blinkAmount = Math.sin((this._blinkTimer / BLINK_DURATION_SEC) * Math.PI);
      }
    } else {
      this._blinkCooldown -= dtSec;
      if (this._blinkCooldown <= 0) this._blinkTimer = 0;
      this._blinkAmount = 0;
    }

    // 12-segment travelling damped wave tail physics
    const wagAmp = this._phase === 'sleeping' ? 0.22 : pet.species === 'dog' ? 1.15 : 0.65;
    const rootTarget = Math.sin(this._tailPhase) * wagAmp - clamp(this._turnRate * 0.24, -1.6, 1.6);
    const tailDt = Math.min(dtSec, 0.025);
    for (let i = 0; i < TAIL_NODE_COUNT; i += 1) {
      const t = i / (TAIL_NODE_COUNT - 1);
      const prevN = i === 0 ? rootTarget : this._tailSway[i - 1];
      const wave = Math.sin(this._tailPhase - t * 2.7) * wagAmp * (0.35 + t * 0.85);
      const goal = lerp(prevN, wave, 0.24) - this._turnRate * 0.14 * t;
      const st = 62 - t * 22;
      const dm = 10.5 - t * 2.2;
      const acc = (goal - this._tailSway[i]) * st - this._tailVel[i] * dm;
      this._tailVel[i] += acc * tailDt;
      this._tailSway[i] = clamp(this._tailSway[i] + this._tailVel[i] * tailDt, -2.4, 2.4);
    }

    // 2-segment floppy ear + capybara citrus micro-inertia
    const gaitImpulse =
      Math.sin(this._gaitPhase * 2) * this._moveBlend * (pet.gait === 'hop' ? 2.2 : 0.9);
    const earAcc1 = clamp(-this._ay * 0.0032 + gaitImpulse * 4.5, -28, 28);
    this._earSpringVel += (-this._earSpring * 54 - this._earSpringVel * 7.0 + earAcc1) * dtSec;
    this._earSpring = clamp(this._earSpring + this._earSpringVel * dtSec, -1.35, 1.35);

    this._earSpring2Vel +=
      ((this._earSpring - this._earSpring2) * 44 -
        this._earSpring2Vel * 5.8 -
        this._ax * 0.0014) *
      dtSec;
    this._earSpring2 = clamp(this._earSpring2 + this._earSpring2Vel * dtSec, -1.6, 1.6);

    const cTx = clamp(-this._ax * 0.00028, -1.4, 1.4);
    const cTy = clamp(-this._ay * 0.00028, -1.2, 1.2);
    this._citrusVelX += ((cTx - this._citrusOffsetX) * 68 - this._citrusVelX * 11.5) * dtSec;
    this._citrusVelY += ((cTy - this._citrusOffsetY) * 68 - this._citrusVelY * 11.5) * dtSec;
    this._citrusOffsetX = clamp(this._citrusOffsetX + this._citrusVelX * dtSec, -1.8, 1.8);
    this._citrusOffsetY = clamp(this._citrusOffsetY + this._citrusVelY * dtSec, -1.6, 1.6);

    // Click press latch decay
    const swatElapsed = nowMs - this._swatStartMs;
    const swatProg =
      swatElapsed >= 0 && swatElapsed <= SWAT_DURATION_MS ? swatElapsed / SWAT_DURATION_MS : 0;
    if (this._isButton1Down) {
      this._clickPressAmount = lerp(this._clickPressAmount, 0.9, 1 - Math.exp(-dtSec * 18));
    } else if (swatProg > 0) {
      this._clickPressAmount = Math.max(0, 1 - swatProg * 0.85);
    } else {
      this._clickPressAmount *= Math.exp(-dtSec * 24);
      if (this._clickPressAmount < 0.005) this._clickPressAmount = 0;
    }

    if (this._wakeBounce > 0.001) {
      this._wakeBounce *= Math.exp(-dtSec * 10);
    } else {
      this._wakeBounce = 0;
    }

    const parent = this._overlay.get_parent();
    if (parent && parent.get_last_child() !== this._overlay) {
      parent.set_child_above_sibling(this._overlay, null);
    }
    if (Number.isFinite(this._petX) && Number.isFinite(this._petY)) {
      this._overlay.set_position(
        Math.round(this._petX - CANVAS_SIZE / 2),
        Math.round(this._petY - CANVAS_SIZE / 2),
      );
    }
    this._overlay.queue_repaint();

    const desiredInterval =
      this._phase === 'sleeping'
        ? 100
        : this._phase === 'sitting'
          ? 42
          : speed > 14 ||
              this._pointerSpeed > 20 ||
              isTumbling ||
              this._isButton1Down ||
              nowMs - this._swatStartMs <= 160
            ? 16
            : 33;

    if (desiredInterval !== this._currentIntervalMs) {
      this._scheduleLoop(desiredInterval);
    }
  }

  _drawPet(area) {
    const cr = area.get_context();
    try {
      cr.setOperator(Cairo.Operator.CLEAR);
      cr.paint();
      cr.setOperator(Cairo.Operator.OVER);

      if (this._settings.hidden || this._opacity <= 0.01) {
        return;
      }

      const [surfaceW, surfaceH] = area.get_surface_size();
      if (surfaceW > 0 && surfaceH > 0) {
        cr.scale(surfaceW / CANVAS_SIZE, surfaceH / CANVAS_SIZE);
      }

      const nowMs = GLib.get_monotonic_time() / 1000;
      const pet = PETS[this._settings.activePetId] || PETS['black-cat'];
      const pal = pet.palette;
      const scale = SIZE_SCALES[this._settings.size] || 1.0;

      const isSleeping = this._phase === 'sleeping';
      const tumbleElapsed = nowMs - this._tumbleStartMs;
      const tumbleProgress =
        tumbleElapsed >= 0 && tumbleElapsed <= TUMBLE_DURATION_MS
          ? tumbleElapsed / TUMBLE_DURATION_MS
          : 0;
      const swatElapsed = nowMs - this._swatStartMs;
      const swatProgress =
        swatElapsed >= 0 && swatElapsed <= SWAT_DURATION_MS
          ? swatElapsed / SWAT_DURATION_MS
          : 0;
      const releaseElapsed = nowMs - this._pointerUpMs;
      const releaseRebound =
        !this._isButton1Down && releaseElapsed >= 0 && releaseElapsed <= 140
          ? Math.max(0, 1 - releaseElapsed / 140)
          : 0;
      const dblElapsed = nowMs - this._doubleClickMs;
      const doubleClickAccent =
        dblElapsed >= 0 && dblElapsed <= 200 ? Math.max(0, 1 - dblElapsed / 200) : 0;

      const moveBlend = this._moveBlend * (1 - this._wSleep) * (1 - this._wSit);
      const runBlend = this._runBlend * moveBlend;
      const clickActive = Math.max(this._clickPressAmount, Math.sin(swatProgress * Math.PI));
      const isHappy =
        this._wTumble > 0.25 || doubleClickAccent > 0.16 || this._wakeBounce > 0.35;

      let hopLift = 0;
      let pitch = 0;
      let roll = clamp(-this._turnRate * 0.025 * moveBlend, -0.18, 0.18);
      let stretchX = 1.0;
      let stretchY = 1.0;
      let stretchZ = 1.0;

      if (pet.gait === 'hop') {
        const hc = Math.max(0, Math.sin(this._gaitPhase));
        const landSq = Math.max(0, -Math.sin(this._gaitPhase));
        hopLift += Math.pow(hc, 0.82) * (7.8 + runBlend * 3.8) * moveBlend;
        pitch += Math.cos(this._gaitPhase) * 0.24 * moveBlend;
        stretchX *= 1 + hc * 0.1 * moveBlend - landSq * 0.06 * moveBlend;
        stretchZ *= 1 + hc * 0.08 * moveBlend - landSq * 0.1 * moveBlend;
      } else if (pet.gait === 'trot') {
        hopLift += Math.abs(Math.sin(this._gaitPhase)) * 3.2 * moveBlend;
        roll += Math.sin(this._gaitPhase) * 0.08 * moveBlend;
      } else if (pet.gait === 'waddle') {
        hopLift += Math.abs(Math.sin(this._gaitPhase)) * 1.4 * moveBlend;
        roll += Math.sin(this._gaitPhase) * 0.15 * moveBlend;
      } else {
        hopLift += Math.abs(Math.sin(this._gaitPhase)) * (2.2 + runBlend * 1.6) * moveBlend;
      }

      if (this._wakeBounce > 0.01) {
        hopLift += Math.sin(this._wakeBounce * Math.PI) * 6.0;
        stretchZ *= 1 + this._wakeBounce * 0.12;
      }

      pitch += lerp(0, -0.32, this._wSit) + clickActive * 0.14 - releaseRebound * 0.07;
      stretchX *=
        lerp(1, 0.9, this._wSit) * lerp(1, 0.9, this._wSleep) * (1 + clickActive * 0.1);
      stretchY *= lerp(1, 1.16, this._wSleep);
      stretchZ *=
        lerp(1, 1.05, this._wSit) *
        lerp(1, 0.72, this._wSleep) *
        (1 - clickActive * 0.09 + releaseRebound * 0.06);

      if (this._wTumble > 0.01) {
        roll += tumbleProgress * Math.PI * 2 * this._wTumble;
        hopLift += Math.sin(tumbleProgress * Math.PI) * 14 * this._wTumble;
      }

      const breath = Math.sin(this._breathPhase) * (0.024 + this._wSleep * 0.014);
      stretchY *= 1 + breath;
      stretchZ *= 1 - breath * 0.5;

      const half = CANVAS_SIZE / 2;
      const relHotspotX = this._pointerX - this._petX;
      const relHotspotY = this._pointerY - this._petY;
      const localHotspotX = clamp(this._pointerX - (this._petX - half), 6, CANVAS_SIZE - 6);
      const localHotspotY = clamp(this._pointerY - (this._petY - half), 6, CANVAS_SIZE - 6);

      const tf = {
        centerX: half,
        centerY: half + 10.0 * scale,
        scale,
        yaw: this._heading,
        pitch,
        roll,
        stretchX,
        stretchY,
        stretchZ,
        liftZ: hopLift,
      };

      // Dynamic contact shadow
      const shadowScale = clamp(1 - hopLift / 34, 0.5, 1.04);
      cr.save();
      cr.setSourceRGBA(
        0.06,
        0.08,
        0.14,
        0.2 * this._opacity * clamp(1 - hopLift / 28, 0.34, 1.0),
      );
      drawEllipse(
        cr,
        half,
        half + 12.2 * scale,
        (pet.bodyLength * 0.78 + pet.headRadius * 0.32) * scale * shadowScale,
        pet.bodyWidth * 0.44 * scale * shadowScale,
      );
      cr.restore();

      const legZ = lerp(pet.legLength, 1.3, this._wSleep);
      const bodyZ = legZ + pet.bodyHeight * 0.4;
      const pelvisX = -pet.bodyLength * 0.42;
      const waistX = -pet.bodyLength * 0.02;
      const chestX = pet.bodyLength * 0.36;
      const neckX = pet.bodyLength * 0.5;
      const spineArch = pet.species === 'cat' ? 1.1 : pet.species === 'bunny' ? 1.6 : 0.6;

      const pelvisLocal = { x: pelvisX, y: 0, z: bodyZ - this._wSit * 2.6 };
      const waistLocal = { x: waistX, y: 0, z: bodyZ + spineArch - this._wSit * 0.6 };
      const chestLocal = { x: chestX, y: 0, z: bodyZ + 0.8 + this._wSit * 2.0 };
      const neckLocal = {
        x: lerp(neckX, chestX * 0.72, this._wSleep),
        y: lerp(0, pet.bodyWidth * 0.2, this._wSleep),
        z: bodyZ + pet.bodyHeight * 0.22 + this._wSit * 3.0 - this._wSleep * 1.8,
      };

      const relHeadYaw = clamp(
        normalizeAngle(this._headYaw - this._heading) * (1 - this._wSleep),
        -0.78,
        0.78,
      );
      const relHeadPitch = -0.05 - this._wSit * 0.1 + clickActive * 0.07;
      const headOffset = {
        x: pet.headRadius * (pet.species === 'capybara' ? 0.26 : 0.22),
        y: lerp(0, pet.bodyWidth * 0.14, this._wSleep),
        z: pet.headRadius * 0.28,
      };
      const headLocal = transformHeadLocal(neckLocal, headOffset, relHeadYaw, relHeadPitch);
      const headBridgeLocal = transformHeadLocal(
        neckLocal,
        { x: headOffset.x * 0.52, y: headOffset.y * 0.5, z: headOffset.z * 0.45 },
        relHeadYaw * 0.6,
        relHeadPitch * 0.5,
      );

      const pelvisPos = projectPoint(pelvisLocal, tf);
      const waistPos = projectPoint(waistLocal, tf);
      const chestPos = projectPoint(chestLocal, tf);
      const neckPos = projectPoint(neckLocal, tf);
      const headBridgePos = projectPoint(headBridgeLocal, tf);
      const headPos = projectPoint(headLocal, tf);

      const baseBodyR = pet.bodyWidth * pet.chubbiness * 0.62 * scale;
      const headR = pet.headRadius * scale;
      const pelvisR =
        baseBodyR *
        (pet.species === 'bunny'
          ? 1.12
          : pet.species === 'capybara'
            ? 1.06
            : pet.species === 'fox'
              ? 0.98
              : 1.02);
      const waistR =
        baseBodyR *
        (pet.species === 'cat' || pet.species === 'fox'
          ? 0.94
          : pet.species === 'capybara'
            ? 1.08
            : 1.01);
      const chestR =
        baseBodyR *
        (pet.species === 'dog' ? 1.06 : pet.species === 'capybara' ? 1.05 : 1.0);
      const neckR = Math.max(chestR * 0.86, headR * 0.78);
      const headBridgeR = headR * 0.88;

      const setCelShadow = (c, a = 1.0) => {
        if (pet.id === 'black-cat') setColor(c, '#11131C', a);
        else setShadedColor(c, pal.coat, -0.17, a);
      };
      const setCelFar = (c, a = 1.0) => {
        if (pet.id === 'black-cat') setColor(c, '#131520', a);
        else setShadedColor(c, pal.coat, -0.19, a);
      };
      const setCelHighlight = (c, a = 1.0) => {
        if (pet.id === 'black-cat') setColor(c, '#485170', a);
        else setShadedColor(c, pal.coat, 0.28, a);
      };

      const parts = [];

      // 1. Seamless plush Catmull-Rom tail with flared rump root
      const tailCtrl = [];
      const tailCtrlR = [];
      for (let i = 0; i < TAIL_NODE_COUNT; i += 1) {
        const t = i / (TAIL_NODE_COUNT - 1);
        const sw = this._tailSway[i] * 4.0;
        const rootInset = (1 - Math.min(1, t * 4.2)) * 2.4;
        let tx = pelvisLocal.x + rootInset - t * pet.tailLength;
        let ty = sw * (0.2 + t * 0.85);
        let tz =
          pelvisLocal.z +
          0.8 +
          Math.sin(t * Math.PI * 0.95) * (pet.tailLength * 0.44) +
          Math.pow(t, 1.45) * (pet.tailLength * 0.22);

        if (pet.tailStyle === 'curled') {
          const a = t * Math.PI * 1.52;
          tx = pelvisLocal.x + rootInset * 0.8 - 0.8 - Math.sin(a) * (pet.tailLength * 0.44);
          ty = sw * 0.22 + Math.cos(a * 0.5) * 1.0;
          tz = pelvisLocal.z + 2.0 + (1 - Math.cos(a)) * (pet.tailLength * 0.36);
        } else if (pet.tailStyle === 'bushy') {
          tx = pelvisLocal.x + rootInset - 0.6 - t * pet.tailLength * 0.96;
          ty = sw * (0.25 + t * 0.92);
          tz = pelvisLocal.z + 0.6 + Math.sin(t * Math.PI * 1.08) * 5.6 - t * 1.4;
        } else if (pet.tailStyle === 'pom') {
          tx = pelvisLocal.x - 1.8 - t * 2.6;
          ty = sw * 0.14;
          tz = pelvisLocal.z - 0.2 + t * 1.3;
        } else if (pet.tailStyle === 'stub') {
          tx = pelvisLocal.x - 0.8 - t * 2.2;
          ty = sw * 0.12;
          tz = pelvisLocal.z - 1.0;
        }

        if (this._wSleep > 0.01) {
          const a = t * Math.PI * 1.2;
          tx = lerp(tx, pelvisLocal.x + Math.sin(a) * pet.bodyLength * 0.54, this._wSleep);
          ty = lerp(ty, -pet.bodyWidth * 0.56 - Math.cos(a) * 4.2, this._wSleep);
          tz = lerp(tz, 2.6 + t * 0.5, this._wSleep);
        }

        tailCtrl.push(projectPoint({ x: tx, y: ty, z: tz }, tf));
        const baseR = pet.tailThickness * 0.58 * scale;
        const rootFlare =
          Math.pow(Math.max(0, 1 - t / 0.26), 1.6) * Math.max(0, pelvisR * 0.42 - baseR * 0.35);
        let prof = 1.06 - t * 0.36;
        if (pet.tailStyle === 'bushy') {
          prof = 0.64 + Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.94;
          if (t > 0.86) prof *= lerp(1, 0.44, (t - 0.86) / 0.14);
        } else if (pet.tailStyle === 'curled') {
          prof = 0.84 + Math.sin(t * Math.PI * 0.82) * 0.42;
        } else if (pet.tailStyle === 'sleek') {
          prof = 1.06 - Math.pow(t, 1.35) * 0.34;
        }
        tailCtrlR.push(Math.max(1.8 * scale, baseR * prof + rootFlare));
      }

      if (pet.tailStyle === 'pom') {
        const pomC = tailCtrl[tailCtrl.length - 1];
        const pomR = pet.tailThickness * 0.96 * scale;
        parts.push({
          depth: pomC.depth,
          drawSilhouette: (c, pad) => {
            drawCircle(c, pomC.x, pomC.y, pomR + pad);
            drawCircle(c, pomC.x - pomR * 0.34, pomC.y - pomR * 0.22, pomR * 0.66 + pad);
          },
          drawBody: (c) => {
            setColor(c, pal.coatSecondary, 1.0);
            drawCircle(c, pomC.x, pomC.y + pomR * 0.14, pomR * 0.98);
            setColor(c, pal.belly, 1.0);
            drawCircle(c, pomC.x, pomC.y - pomR * 0.04, pomR * 0.92);
            drawCircle(c, pomC.x - pomR * 0.34, pomC.y - pomR * 0.24, pomR * 0.64);
          },
        });
      } else if (pet.tailStyle !== 'stub') {
        const smoothTail = [];
        const lastT = TAIL_NODE_COUNT - 1;
        for (let i = 0; i < lastT; i += 1) {
          const p0 = tailCtrl[Math.max(0, i - 1)];
          const p1 = tailCtrl[i];
          const p2 = tailCtrl[i + 1];
          const p3 = tailCtrl[Math.min(lastT, i + 2)];
          const r0 = tailCtrlR[Math.max(0, i - 1)];
          const r1 = tailCtrlR[i];
          const r2 = tailCtrlR[i + 1];
          const r3 = tailCtrlR[Math.min(lastT, i + 2)];
          const endS = i === lastT - 1 ? 2 : 1;
          for (let s = 0; s <= endS; s += 1) {
            const u = s / 2;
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
          const a = smoothTail[i];
          const b = smoothTail[i + 1];
          const tMid = (a.t + b.t) * 0.5;
          const segDepth = (a.depth + b.depth) * 0.5;
          const isFoxTip = pet.tailStyle === 'bushy' && tMid >= 0.62;
          const isShibaTip = pet.tailStyle === 'curled' && tMid >= 0.72;
          const isTabbyBand =
            pet.markings === 'tabby-stripes' && tMid > 0.16 && Math.floor(tMid * 7) % 2 === 1;
          const isFar = segDepth < pelvisPos.depth - 3.2;
          parts.push({
            depth: segDepth,
            drawSilhouette: (c, pad) => fillTaperedHull(c, a.x, a.y, a.r + pad, b.x, b.y, b.r + pad),
            drawBody: (c) => {
              if (isFoxTip) setColor(c, pal.accent, 1.0);
              else if (isShibaTip) setColor(c, pal.belly, 1.0);
              else if (isTabbyBand) setColor(c, pal.coatSecondary, 1.0);
              else if (isFar) setCelFar(c, 1.0);
              else setColor(c, pal.coat, 1.0);
              fillTaperedHull(c, a.x, a.y, a.r, b.x, b.y, b.r);

              if (isFoxTip && tMid < 0.7) {
                setColor(c, pal.accent, 1.0);
                drawCircle(c, a.x, a.y - a.r * 0.25, a.r * 0.55);
                drawCircle(c, a.x, a.y + a.r * 0.25, a.r * 0.55);
              } else if (!isFoxTip && !isShibaTip && !isTabbyBand && !isFar && tMid > 0.14 && tMid < 0.85) {
                setCelHighlight(c, pet.id === 'black-cat' ? 0.5 : 0.34);
                fillTaperedHull(
                  c,
                  a.x,
                  a.y - a.r * 0.34,
                  a.r * 0.3,
                  b.x,
                  b.y - b.r * 0.34,
                  b.r * 0.3,
                );
              }
            },
          });
        }
      }

      // 2. Four chunky plush 2-segment IK legs with flared organic shoulder/haunch roots
      if (this._wSleep < 0.92) {
        const legVis = 1 - this._wSleep;
        const gOff =
          pet.gait === 'hop'
            ? { fl: 0, fr: 0.28, bl: Math.PI * 0.88, br: Math.PI * 0.96 }
            : pet.gait === 'waddle'
              ? { fl: 0, bl: Math.PI * 0.5, fr: Math.PI, br: Math.PI * 1.5 }
              : pet.gait === 'trot'
                ? { fl: 0, br: 0.25, fr: Math.PI, bl: Math.PI + 0.25 }
                : { fl: 0, br: 0.45, fr: Math.PI, bl: Math.PI + 0.45 };

        const legs = [
          { hx: chestX + 0.8, hy: -pet.bodyWidth * 0.4, ph: gOff.fl, isFront: true, isRight: false },
          { hx: chestX + 0.8, hy: pet.bodyWidth * 0.4, ph: gOff.fr, isFront: true, isRight: true },
          { hx: pelvisX + 0.2, hy: -pet.bodyWidth * 0.42, ph: gOff.bl, isFront: false, isRight: false },
          { hx: pelvisX + 0.2, hy: pet.bodyWidth * 0.42, ph: gOff.br, isFront: false, isRight: true },
        ];

        const hsDx = relHotspotX / Math.max(0.4, scale);
        const hsDy = relHotspotY / Math.max(0.4, scale * 0.55);
        const cosNY = Math.cos(-this._heading);
        const sinNY = Math.sin(-this._heading);
        const hsLX = hsDx * cosNY - hsDy * sinNY;
        const hsLY = hsDx * sinNY + hsDy * cosNY;
        const hsLen = Math.max(1, Math.hypot(hsLX, hsLY));
        const reachRight = hsLY >= -1.5;

        const limbFactor =
          pet.species === 'cat'
            ? 0.265
            : pet.species === 'fox'
              ? 0.255
              : pet.species === 'capybara'
                ? 0.265
                : 0.275;

        for (const leg of legs) {
          const cyc = sampleStrideCycle(this._gaitPhase + leg.ph);
          const sAmp =
            (pet.gait === 'hop' ? 6.0 : pet.gait === 'waddle' ? 3.4 : 5.0) *
            (1 + runBlend * 0.22) *
            moveBlend;
          const lAmp =
            (pet.gait === 'hop' ? 5.2 : pet.gait === 'waddle' ? 2.0 : 3.8) *
            (1 + runBlend * 0.28) *
            moveBlend;

          const rootL = {
            x: leg.hx + (leg.isFront ? -0.6 : 0.8),
            y: leg.hy * 0.56,
            z: (leg.isFront ? chestLocal.z : pelvisLocal.z) + pet.bodyHeight * 0.04,
          };
          const hipL = {
            x: leg.hx,
            y: leg.hy * 0.84,
            z: (leg.isFront ? chestLocal.z : pelvisLocal.z) - pet.bodyHeight * 0.14,
          };
          let fx = leg.hx + cyc.forward * sAmp;
          let fy = leg.hy * 0.96;
          let fz = cyc.lift * lAmp;

          if (this._wSit > 0.01 && !leg.isFront) {
            fx = lerp(fx, leg.hx + 4.0, this._wSit);
            fz = lerp(fz, 0.2, this._wSit);
          }

          if (leg.isFront && leg.isRight === reachRight && clickActive > 0.02) {
            const dirX = clamp(hsLX / hsLen, 0.25, 1.0);
            const dirY = clamp(hsLY / hsLen, -0.75, 0.75);
            fx = lerp(fx, leg.hx + dirX * (clickActive * 9.0) + 2.2, clickActive);
            fy = lerp(fy, leg.hy * 0.68 + dirY * 4.8, clickActive);
            fz = lerp(fz, pet.legLength * 0.56 + clickActive * 2.8, clickActive);
          }

          const footL = { x: fx, y: fy, z: fz };
          const jointL = solveTwoBoneIK(hipL, footL, pet.legLength * 0.58, pet.legLength * 0.56, -1);

          const rootP = projectPoint(rootL, tf);
          const hipP = projectPoint(hipL, tf);
          const jointP = projectPoint(jointL, tf);
          const footP = projectPoint(footL, tf);
          const isFar = (hipP.depth + footP.depth) * 0.5 < waistPos.depth - 0.6;
          const upperR = Math.max(2.8, pet.bodyWidth * limbFactor * pet.chubbiness) * scale * legVis;
          const rootR = upperR * 1.38;
          const jointR = upperR * 0.86;
          const pawR = upperR * 0.94;

          parts.push({
            depth: (hipP.depth + jointP.depth) * 0.5,
            drawSilhouette: (c, pad) => {
              fillTaperedHull(c, rootP.x, rootP.y, rootR + pad, hipP.x, hipP.y, upperR + pad);
              fillTaperedHull(c, hipP.x, hipP.y, upperR + pad, jointP.x, jointP.y, jointR + pad);
            },
            drawBody: (c) => {
              if (isFar) setCelFar(c, 1.0);
              else setColor(c, pal.coat, 1.0);
              fillTaperedHull(c, rootP.x, rootP.y, rootR, hipP.x, hipP.y, upperR);
              fillTaperedHull(c, hipP.x, hipP.y, upperR, jointP.x, jointP.y, jointR);
            },
          });

          parts.push({
            depth: (jointP.depth + footP.depth) * 0.5 + 0.16,
            drawSilhouette: (c, pad) => {
              fillTaperedHull(c, jointP.x, jointP.y, jointR + pad, footP.x, footP.y, pawR * 0.92 + pad);
              drawCircle(c, footP.x, footP.y + pawR * 0.08, pawR + pad);
            },
            drawBody: (c) => {
              if (pet.markings === 'fox-socks') setColor(c, pal.coatSecondary, 1.0);
              else if (isFar) setCelFar(c, 1.0);
              else setColor(c, pal.coat, 1.0);
              fillTaperedHull(c, jointP.x, jointP.y, jointR, footP.x, footP.y, pawR * 0.92);

              if (pet.markings === 'fox-socks') setColor(c, pal.coatSecondary, 1.0);
              else if (pet.markings === 'shiba-bib' || pet.markings === 'tabby-stripes') {
                if (isFar) setShadedColor(c, pal.belly, -0.1, 1.0);
                else setColor(c, pal.belly, 1.0);
              } else if (isFar) setCelFar(c, 1.0);
              else setColor(c, pal.coat, 1.0);
              drawEllipse(c, footP.x, footP.y + pawR * 0.1, pawR * 1.12, pawR * 0.88);
            },
          });
        }
      }

      // 3. Seamless organic Catmull-Rom torso + neck bridge + clean 2-tone cel shading
      const smoothSpine = sampleSmoothSpine(
        [
          { x: pelvisPos.x, y: pelvisPos.y, r: pelvisR },
          { x: waistPos.x, y: waistPos.y, r: waistR },
          { x: chestPos.x, y: chestPos.y, r: chestR },
          { x: neckPos.x, y: neckPos.y, r: neckR },
          { x: headBridgePos.x, y: headBridgePos.y, r: headBridgeR },
        ],
        4,
      );

      parts.push({
        depth: (pelvisPos.depth + waistPos.depth + chestPos.depth) / 3,
        drawSilhouette: (c, pad) => {
          if (this._wSleep > 0.75) {
            drawEllipse(
              c,
              waistPos.x,
              waistPos.y + 1.2 * scale,
              baseBodyR * 1.32 + pad,
              baseBodyR * 1.08 + pad,
            );
            return;
          }
          fillSmoothChain(c, smoothSpine, pad, 0);
        },
        drawBody: (c) => {
          if (this._wSleep > 0.75) {
            setColor(c, pal.coat, 1.0);
            drawEllipse(c, waistPos.x, waistPos.y + 1.2 * scale, baseBodyR * 1.32, baseBodyR * 1.08);
            c.save();
            c.translate(waistPos.x, waistPos.y + 1.2 * scale);
            c.scale(baseBodyR * 1.32, baseBodyR * 1.08);
            c.arc(0, 0, 1, 0, Math.PI * 2);
            c.clip();
            c.restore();
            return;
          }

          setColor(c, pal.coat, 1.0);
          fillSmoothChain(c, smoothSpine, 0, 0);

          // 2-tone anime underbelly cel shadow
          setCelShadow(c, 1.0);
          for (let i = 0; i < smoothSpine.length - 5; i += 1) {
            const a = smoothSpine[i];
            const b = smoothSpine[i + 1];
            fillTaperedHull(c, a.x, a.y + a.r * 0.34, a.r * 0.64, b.x, b.y + b.r * 0.34, b.r * 0.64);
          }

          // Clean dorsal cel gloss pill
          setCelHighlight(c, pet.id === 'black-cat' ? 0.56 : 0.44);
          const hiS = smoothSpine[2] || pelvisPos;
          const hiM = smoothSpine[Math.floor(smoothSpine.length * 0.42)] || waistPos;
          const hiE = smoothSpine[Math.floor(smoothSpine.length * 0.65)] || chestPos;
          fillTaperedHull(c, hiS.x, hiS.y - pelvisR * 0.56, 1.55 * scale, hiM.x, hiM.y - waistR * 0.62, 1.9 * scale);
          fillTaperedHull(c, hiM.x, hiM.y - waistR * 0.62, 1.9 * scale, hiE.x, hiE.y - chestR * 0.56, 1.45 * scale);

          if (pet.markings === 'shiba-bib' || pet.markings === 'fox-socks' || pet.markings === 'tabby-stripes') {
            const chestF = projectPoint({ x: chestX + 3.0, y: 0, z: chestLocal.z - pet.bodyHeight * 0.22 }, tf);
            const bellyM = projectPoint({ x: waistX + 0.4, y: 0, z: waistLocal.z - pet.bodyHeight * 0.38 }, tf);
            setColor(c, pal.belly, 1.0);
            fillTaperedHull(c, bellyM.x, bellyM.y, waistR * 0.48, chestF.x, chestF.y, chestR * 0.62);
          }

          if (pet.markings === 'tabby-stripes') {
            setColor(c, pal.coatSecondary, 1.0);
            c.setLineWidth(2.35 * scale);
            c.setLineCap(Cairo.LineCap.ROUND);
            for (const frac of [-0.26, -0.02, 0.22]) {
              const sL = projectPoint({ x: pet.bodyLength * frac, y: -pet.bodyWidth * 0.34, z: waistLocal.z + pet.bodyHeight * 0.34 }, tf);
              const sC = projectPoint({ x: pet.bodyLength * (frac + 0.03), y: 0, z: waistLocal.z + pet.bodyHeight * 0.46 }, tf);
              const sR = projectPoint({ x: pet.bodyLength * frac, y: pet.bodyWidth * 0.34, z: waistLocal.z + pet.bodyHeight * 0.34 }, tf);
              c.moveTo(sL.x, sL.y);
              quadToCubic(c, sL.x, sL.y, sC.x, sC.y, sR.x, sR.y);
              c.stroke();
            }
          }
        },
      });

      // 4. Plush curved anime ears (organic skull roots)
      const earPin = clamp(runBlend * 0.32 + clickActive * 0.28, 0, 0.6);
      for (const side of [-1, 1]) {
        if (pet.earStyle === 'floppy') {
          const rPt = projectPoint(transformHeadLocal(headLocal, { x: -2.4, y: side * pet.earSpread * 0.7, z: pet.headRadius * 0.4 }, relHeadYaw, relHeadPitch), tf);
          const mPt = projectPoint(transformHeadLocal(headLocal, { x: -3.2 - this._earSpring * 1.8, y: side * (pet.earSpread * 1.04 + Math.abs(this._earSpring) * 1.0), z: -pet.earLength * 0.22 + Math.abs(this._earSpring) * 1.8 }, relHeadYaw, relHeadPitch), tf);
          const tPt = projectPoint(transformHeadLocal(headLocal, { x: -3.6 - this._earSpring2 * 2.8, y: side * (pet.earSpread * 1.2 + Math.abs(this._earSpring2) * 1.5), z: -pet.earLength * 0.76 + Math.abs(this._earSpring2) * 2.5 }, relHeadYaw, relHeadPitch), tf);
          const rR = pet.earWidth * 0.62 * scale;
          const mR = pet.earWidth * 0.84 * scale;
          const tR = pet.earWidth * 0.96 * scale;
          const eDepth = (rPt.depth + mPt.depth + tPt.depth) / 3;
          const isFar = eDepth < headPos.depth - 0.8;
          parts.push({
            depth: eDepth + (isFar ? -0.35 : 1.55),
            drawSilhouette: (c, pad) => {
              fillTaperedHull(c, rPt.x, rPt.y, rR + pad, mPt.x, mPt.y, mR + pad);
              fillTaperedHull(c, mPt.x, mPt.y, mR + pad, tPt.x, tPt.y, tR + pad);
            },
            drawBody: (c) => {
              setColor(c, isFar ? pal.coatSecondary : pal.coat, 1.0);
              fillTaperedHull(c, rPt.x, rPt.y, rR, mPt.x, mPt.y, mR);
              fillTaperedHull(c, mPt.x, mPt.y, mR, tPt.x, tPt.y, tR);
              setColor(c, pal.innerEar, 0.78);
              fillTaperedHull(c, mPt.x, mPt.y, mR * 0.48, tPt.x, tPt.y - tR * 0.06, tR * 0.56);
            },
          });
        } else if (pet.earStyle === 'rounded-small') {
          const ec = projectPoint(transformHeadLocal(headLocal, { x: -3.0, y: side * pet.earSpread * 0.74, z: pet.headRadius * 0.68 }, relHeadYaw, relHeadPitch), tf);
          const er = pet.earWidth * 0.88 * scale;
          const isFar = ec.depth < headPos.depth;
          parts.push({
            depth: ec.depth + (isFar ? -0.4 : 0.85),
            drawSilhouette: (c, pad) => drawCircle(c, ec.x, ec.y, er + pad),
            drawBody: (c) => {
              if (isFar) setCelShadow(c, 1.0);
              else setColor(c, pal.coatSecondary, 1.0);
              drawCircle(c, ec.x, ec.y, er);
              setColor(c, pal.innerEar, 1.0);
              drawCircle(c, ec.x, ec.y + er * 0.08, er * 0.55);
            },
          });
        } else {
          const b1 = projectPoint(transformHeadLocal(headLocal, { x: -2.0, y: side * pet.earSpread * 0.96, z: pet.headRadius * 0.24 }, relHeadYaw, relHeadPitch), tf);
          const b2 = projectPoint(transformHeadLocal(headLocal, { x: 1.4, y: side * pet.earSpread * 0.16, z: pet.headRadius * 0.66 }, relHeadYaw, relHeadPitch), tf);
          const tip = projectPoint(transformHeadLocal(headLocal, { x: -1.0 - earPin * 4.0, y: side * (pet.earSpread * 1.02 + earPin * 2.0), z: pet.headRadius * 0.66 + pet.earLength * (1 - earPin * 0.2) }, relHeadYaw, relHeadPitch), tf);
          const inTip = projectPoint(transformHeadLocal(headLocal, { x: -0.2 - earPin * 2.4, y: side * (pet.earSpread * 0.76 + earPin * 1.1), z: pet.headRadius * 0.6 + pet.earLength * 0.62 }, relHeadYaw, relHeadPitch), tf);
          const eDepth = (b1.depth + b2.depth + tip.depth) / 3;
          const isFar = eDepth < headPos.depth - 0.5;
          const bulge = pet.species === 'dog' ? 0.28 : 0.22;
          parts.push({
            depth: eDepth + (isFar ? -0.4 : 0.85),
            drawSilhouette: (c, pad) => fillCurvedEar(c, b1, b2, tip, bulge, pad),
            drawBody: (c) => {
              if (isFar) setCelFar(c, 1.0);
              else setColor(c, pal.coat, 1.0);
              fillCurvedEar(c, b1, b2, tip, bulge, 0.85 * scale);
              if (pet.earStyle === 'tall-pointed') {
                setColor(c, pal.coatSecondary, 1.0);
                fillCurvedEar(
                  c,
                  { x: lerp(b1.x, tip.x, 0.48), y: lerp(b1.y, tip.y, 0.48) },
                  { x: lerp(b2.x, tip.x, 0.48), y: lerp(b2.y, tip.y, 0.48) },
                  tip,
                  0.12,
                  0.45 * scale,
                );
              }
              if (!isFar || b2.depth - b1.depth > -1.5) {
                setColor(c, pal.innerEar, 1.0);
                fillCurvedEar(
                  c,
                  { x: lerp(b1.x, b2.x, 0.22), y: lerp(b1.y, b2.y, 0.22) },
                  { x: lerp(b2.x, b1.x, 0.16), y: lerp(b2.y, b1.y, 0.16) },
                  inTip,
                  0.12,
                  0,
                );
              }
            },
          });
        }
      }

      // 5. Chibi-anime head, plump cheeks, glossy eyes, blush & ω mouth
      const snoutLen =
        pet.species === 'fox'
          ? pet.headRadius * 0.92
          : pet.species === 'capybara'
            ? pet.headRadius * 0.98
            : pet.species === 'dog'
              ? pet.headRadius * 0.78
              : pet.headRadius * 0.46;
      const snoutPos = projectPoint(transformHeadLocal(headLocal, { x: snoutLen, y: 0, z: -pet.headRadius * (pet.species === 'capybara' ? 0.06 : 0.18) }, relHeadYaw, relHeadPitch), tf);
      const cheekL = projectPoint(transformHeadLocal(headLocal, { x: pet.headRadius * 0.14, y: -pet.headRadius * 0.56, z: -pet.headRadius * 0.2 }, relHeadYaw, relHeadPitch), tf);
      const cheekR = projectPoint(transformHeadLocal(headLocal, { x: pet.headRadius * 0.14, y: pet.headRadius * 0.56, z: -pet.headRadius * 0.2 }, relHeadYaw, relHeadPitch), tf);
      const snoutR = pet.species === 'capybara' ? headR * 0.72 : pet.species === 'fox' ? headR * 0.42 : pet.species === 'dog' ? headR * 0.52 : headR * 0.42;
      const chR = pet.species === 'bunny' || pet.id === 'orange-tabby' ? headR * 0.62 : headR * 0.56;
      const headWorldYaw = normalizeAngle(this._heading + relHeadYaw);
      const faceToward = Math.sin(headWorldYaw) * CAMERA_COS_ELEV;

      parts.push({
        depth: headPos.depth + 0.65,
        drawSilhouette: (c, pad) => {
          drawEllipse(c, headPos.x, headPos.y, headR * 1.06 + pad, headR * 0.96 + pad);
          drawCircle(c, cheekL.x, cheekL.y, chR + pad);
          drawCircle(c, cheekR.x, cheekR.y, chR + pad);
          fillTaperedHull(c, headPos.x, headPos.y, headR * 0.78 + pad, snoutPos.x, snoutPos.y, snoutR + pad);
        },
        drawBody: (c) => {
          setColor(c, pal.coat, 1.0);
          drawEllipse(c, headPos.x, headPos.y, headR * 1.06, headR * 0.96);
          drawCircle(c, cheekL.x, cheekL.y, chR);
          drawCircle(c, cheekR.x, cheekR.y, chR);
          fillTaperedHull(c, headPos.x, headPos.y, headR * 0.78, snoutPos.x, snoutPos.y, snoutR);

          // Crown cel shine crescent
          setCelHighlight(c, pet.id === 'black-cat' ? 0.52 : 0.36);
          drawEllipse(c, headPos.x - headR * 0.24, headPos.y - headR * 0.52, headR * 0.38, headR * 0.17, -0.32);

          if (pet.markings === 'shiba-bib' || pet.markings === 'fox-socks') {
            setColor(c, pal.belly, 1.0);
            drawCircle(c, cheekL.x, cheekL.y + 0.6 * scale, chR * 0.88);
            drawCircle(c, cheekR.x, cheekR.y + 0.6 * scale, chR * 0.88);
            fillTaperedHull(c, lerp(headPos.x, snoutPos.x, 0.25), lerp(headPos.y, snoutPos.y, 0.25) + 0.8 * scale, headR * 0.5, snoutPos.x, snoutPos.y + 0.25 * scale, snoutR * 0.94);
          } else if (pet.markings === 'capy-snout') {
            setColor(c, pal.coatSecondary, 1.0);
            fillTaperedHull(c, lerp(headPos.x, snoutPos.x, 0.26), lerp(headPos.y, snoutPos.y, 0.26), headR * 0.58, snoutPos.x, snoutPos.y, snoutR * 0.94);
          } else if (pet.markings === 'tabby-stripes') {
            setColor(c, pal.belly, 1.0);
            drawCircle(c, cheekL.x, cheekL.y + 0.7 * scale, chR * 0.74);
            drawCircle(c, cheekR.x, cheekR.y + 0.7 * scale, chR * 0.74);
            drawCircle(c, snoutPos.x, snoutPos.y + 0.4 * scale, snoutR * 0.86);
            setColor(c, pal.coatSecondary, 1.0);
            c.setLineWidth(1.65 * scale);
            c.setLineCap(Cairo.LineCap.ROUND);
            for (const off of [-0.26, 0, 0.26]) {
              const f1 = projectPoint(transformHeadLocal(headLocal, { x: pet.headRadius * 0.46, y: off * pet.headRadius, z: pet.headRadius * 0.54 }, relHeadYaw, relHeadPitch), tf);
              const f2 = projectPoint(transformHeadLocal(headLocal, { x: pet.headRadius * 0.06, y: off * pet.headRadius * 0.7, z: pet.headRadius * 0.8 }, relHeadYaw, relHeadPitch), tf);
              c.moveTo(f1.x, f1.y);
              c.lineTo(f2.x, f2.y);
              c.stroke();
            }
          }

          // Glossy anime eyes + rosy cheek blush
          const gdx = localHotspotX - headPos.x;
          const gdy = localHotspotY - headPos.y;
          const gd = Math.max(1, Math.hypot(gdx, gdy));
          const shiftX = (gdx / gd) * 0.85 * scale;
          const shiftY = (gdy / gd) * 0.85 * scale;
          const cosH = Math.cos(headWorldYaw);
          const sinH = Math.sin(headWorldYaw);

          for (const side of [-1, 1]) {
            const eyeFacing = (0.76 * sinH + side * 0.65 * cosH) * CAMERA_COS_ELEV;
            if (eyeFacing < 0.04) continue;
            const foreshorten = clamp((eyeFacing - 0.04) / 0.48, 0.42, 1.0);

            const ep = projectPoint(
              transformHeadLocal(
                headLocal,
                {
                  x: pet.headRadius * (pet.species === 'capybara' ? 0.54 : 0.64),
                  y: side * pet.headRadius * (pet.species === 'capybara' ? 0.5 : 0.48),
                  z: pet.headRadius * (pet.species === 'capybara' ? 0.16 : 0.08),
                },
                relHeadYaw,
                relHeadPitch,
              ),
              tf,
            );

            // Soft rosy anime blush
            const bpBlush = projectPoint(
              transformHeadLocal(
                headLocal,
                { x: pet.headRadius * 0.5, y: side * pet.headRadius * 0.62, z: -pet.headRadius * 0.24 },
                relHeadYaw,
                relHeadPitch,
              ),
              tf,
            );
            setColor(
              c,
              pal.cheek,
              pet.id === 'black-cat' ? 0.44 : pet.species === 'bunny' ? 0.68 : 0.56,
            );
            drawEllipse(c, bpBlush.x, bpBlush.y, 2.35 * scale * foreshorten, 1.25 * scale, -0.12 * side);

            const eyeR =
              (pet.species === 'capybara'
                ? 2.25
                : pet.species === 'cat'
                  ? 3.0
                  : pet.species === 'bunny'
                    ? 2.75
                    : 2.65) * scale;
            const eyeRx = eyeR * 0.94 * lerp(0.7, 1.0, foreshorten);
            const eyeRy = eyeR * 1.08;

            if (pet.markings === 'shiba-bib') {
              const brow = projectPoint(transformHeadLocal(headLocal, { x: pet.headRadius * 0.56, y: side * pet.headRadius * 0.44, z: pet.headRadius * 0.48 }, relHeadYaw, relHeadPitch), tf);
              setColor(c, pal.belly, 1.0);
              drawEllipse(c, brow.x, brow.y, 1.55 * scale * foreshorten, 1.05 * scale);
            }

            const lineCol = pet.id === 'black-cat' ? pal.eye : pal.outlineDark;
            if (this._wSleep > 0.55 || this._blinkAmount > 0.62) {
              setColor(c, lineCol, 1.0);
              c.setLineWidth(1.65 * scale);
              c.setLineCap(Cairo.LineCap.ROUND);
              c.moveTo(ep.x - eyeRx * 0.88, ep.y - eyeRy * 0.08);
              quadToCubic(c, ep.x - eyeRx * 0.88, ep.y - eyeRy * 0.08, ep.x, ep.y + eyeRy * 0.52, ep.x + eyeRx * 0.88, ep.y - eyeRy * 0.08);
              c.stroke();
            } else if (isHappy) {
              setColor(c, lineCol, 1.0);
              c.setLineWidth(1.85 * scale);
              c.setLineCap(Cairo.LineCap.ROUND);
              c.moveTo(ep.x - eyeRx * 0.88, ep.y + eyeRy * 0.28);
              quadToCubic(c, ep.x - eyeRx * 0.88, ep.y + eyeRy * 0.28, ep.x, ep.y - eyeRy * 0.72, ep.x + eyeRx * 0.88, ep.y + eyeRy * 0.28);
              c.stroke();
            } else if (pet.eyeSleepiness >= 0.6) {
              setColor(c, pal.eye, 1.0);
              drawEllipse(c, ep.x, ep.y + 0.15 * scale, eyeRx * 1.05, eyeR * 0.44);
              setColor(c, pal.outlineDark, 1.0);
              c.setLineWidth(1.55 * scale);
              c.setLineCap(Cairo.LineCap.ROUND);
              c.moveTo(ep.x - eyeRx * 1.18, ep.y - eyeR * 0.22);
              quadToCubic(c, ep.x - eyeRx * 1.18, ep.y - eyeR * 0.22, ep.x, ep.y - eyeR * 0.44, ep.x + eyeRx * 1.18, ep.y - eyeR * 0.22);
              c.stroke();
              c.setSourceRGBA(1, 1, 1, 1.0);
              drawCircle(c, ep.x - eyeRx * 0.3, ep.y + 0.05 * scale, eyeR * 0.18);
            } else {
              const lidSq = 1 - this._blinkAmount * 0.72;
              const curRy = Math.max(0.8, eyeRy * lidSq);
              const isLuminous = pet.species === 'cat' || pet.species === 'fox';
              setColor(c, pal.outlineDark, 1.0);
              drawEllipse(c, ep.x, ep.y, eyeRx * 1.05, curRy * 1.05);
              setColor(c, pal.eye, 1.0);
              drawEllipse(c, ep.x, ep.y, eyeRx * (isLuminous ? 0.96 : 0.92), curRy * (isLuminous ? 0.96 : 0.92));
              setShadedColor(c, pal.eye, 0.48, 1.0);
              drawEllipse(c, ep.x, ep.y + curRy * 0.34, eyeRx * 0.7, curRy * 0.4);
              setColor(c, pal.pupil, 1.0);
              drawEllipse(
                c,
                ep.x + shiftX * 0.38 * foreshorten,
                ep.y + shiftY * 0.38 - curRy * 0.04,
                isLuminous ? eyeRx * 0.42 : eyeRx * 0.58,
                Math.max(0.55, curRy * (isLuminous ? 0.62 : 0.66)),
              );
              c.setSourceRGBA(1, 1, 1, 1.0);
              drawCircle(c, ep.x - eyeRx * 0.32 + shiftX * 0.1, ep.y - curRy * 0.3 + shiftY * 0.1, eyeR * 0.3);
              drawCircle(c, ep.x + eyeRx * 0.32 + shiftX * 0.08, ep.y + curRy * 0.34 + shiftY * 0.08, eyeR * 0.14);
            }
          }

          // Cute anime nose + ω mouth
          const nose = projectPoint(transformHeadLocal(headLocal, { x: snoutLen + 0.9, y: 0, z: -pet.headRadius * (pet.species === 'capybara' ? 0.04 : 0.14) }, relHeadYaw, relHeadPitch), tf);
          if (nose.depth >= headPos.depth - headR * 0.25 || faceToward >= -0.35) {
            setColor(c, pal.nose, 1.0);
            const nr = (pet.species === 'capybara' ? 2.1 : pet.species === 'fox' || pet.species === 'dog' ? 1.75 : 1.45) * scale;
            drawEllipse(c, nose.x, nose.y, nr * 1.12, nr * 0.78);
            if (pet.species !== 'capybara') {
              c.setSourceRGBA(1, 1, 1, 0.72);
              drawCircle(c, nose.x - nr * 0.3, nose.y - nr * 0.22, nr * 0.26);
            }

            const mouth = projectPoint(transformHeadLocal(headLocal, { x: snoutLen + 0.75, y: 0, z: -pet.headRadius * (pet.species === 'capybara' ? 0.24 : 0.3) }, relHeadYaw, relHeadPitch), tf);
            const mw = (pet.species === 'capybara' ? 2.1 : 1.95) * scale;
            if (isHappy) {
              setColor(c, '#F27D98', 1.0);
              c.arc(mouth.x, mouth.y + 0.35 * scale, mw * 0.56, 0, Math.PI);
              c.fill();
            }
            setColor(c, pet.id === 'black-cat' ? '#F2A3B8' : pal.outlineDark, 1.0);
            c.setLineWidth(1.15 * scale);
            c.setLineCap(Cairo.LineCap.ROUND);
            c.setLineJoin(Cairo.LineJoin.ROUND);
            c.moveTo(mouth.x - mw, mouth.y - 0.1 * scale);
            quadToCubic(c, mouth.x - mw, mouth.y - 0.1 * scale, mouth.x - mw * 0.48, mouth.y + 1.25 * scale, mouth.x, mouth.y + 0.08 * scale);
            quadToCubic(c, mouth.x, mouth.y + 0.08 * scale, mouth.x + mw * 0.48, mouth.y + 1.25 * scale, mouth.x + mw, mouth.y - 0.1 * scale);
            c.stroke();
          }
        },
      });

      // 6. Capybara plump glossy anime yuzu accessory
      if (pet.accessory === 'citrus') {
        const cp = projectPoint(
          transformHeadLocal(headLocal, { x: 0.2 + this._citrusOffsetX, y: this._citrusOffsetY, z: pet.headRadius * 0.94 + 2.2 }, relHeadYaw, relHeadPitch * 0.4),
          tf,
        );
        const crR = 4.9 * scale;
        parts.push({
          depth: cp.depth + 2.8,
          drawSilhouette: (c, pad) => {
            drawEllipse(c, cp.x, cp.y, crR * 1.08 + pad, crR * 0.94 + pad);
            drawEllipse(c, cp.x + crR * 0.56, cp.y - crR * 0.88, crR * 0.58 + pad * 0.7, crR * 0.28 + pad * 0.7, -0.42);
          },
          drawBody: (c) => {
            setColor(c, pal.outlineDark, 1.0);
            drawEllipse(c, cp.x, cp.y + 0.1 * scale, crR * 1.15, crR * 1.01);
            setColor(c, '#E0720B', 1.0);
            drawEllipse(c, cp.x, cp.y + 0.2 * scale, crR * 1.06, crR * 0.92);
            setColor(c, '#FFA024', 1.0);
            drawEllipse(c, cp.x - 0.15 * scale, cp.y - 0.2 * scale, crR * 0.96, crR * 0.84);
            setColor(c, '#FFE08A', 1.0);
            drawCircle(c, cp.x - crR * 0.28, cp.y - crR * 0.26, crR * 0.32);
            c.setSourceRGBA(1, 1, 1, 1.0);
            drawCircle(c, cp.x - crR * 0.36, cp.y - crR * 0.34, crR * 0.16);
            setColor(c, '#3E9E29', 1.0);
            drawEllipse(c, cp.x + crR * 0.56, cp.y - crR * 0.88, crR * 0.58, crR * 0.27, -0.42);
            setColor(c, '#7CE052', 1.0);
            drawEllipse(c, cp.x + crR * 0.5, cp.y - crR * 0.95, crR * 0.34, crR * 0.12, -0.42);
          },
        });
      }

      parts.sort((a, b) => a.depth - b.depth);

      // 4-Layer Unified Anime Die-Cut Vinyl Sticker Compositing in offscreen Cairo group:
      // Outer Shadow -> Bold #F6F6F3 Vinyl Border -> Crisp Dark Anime Ink -> Cel-Shaded Body
      cr.pushGroup();
      const inkPad = 1.65 * scale;
      const stickerPad = inkPad + 2.85 * scale;
      const outerPad = stickerPad + 1.05 * scale;

      cr.setSourceRGBA(0.08, 0.1, 0.15, 0.28);
      for (const part of parts) {
        part.drawSilhouette(cr, outerPad);
      }
      setColor(cr, pal.outlineLight, 1.0);
      for (const part of parts) {
        part.drawSilhouette(cr, stickerPad);
      }
      setColor(cr, pal.outlineDark, 1.0);
      for (const part of parts) {
        part.drawSilhouette(cr, inkPad);
      }
      for (const part of parts) {
        part.drawBody(cr);
      }
      cr.popGroupToSource();
      cr.paintWithAlpha(this._opacity);

      // Soft anime click sparkle & paw-ripple at click point (ZERO crosshair reticle!)
      if (swatProgress > 0 || doubleClickAccent > 0.05) {
        const t = swatProgress > 0 ? swatProgress : 1 - doubleClickAccent;
        const fade = Math.max(0, 1 - t);
        const accentStar = pet.id === 'black-cat' ? pal.eye : pal.cheek;

        setColor(cr, accentStar, this._opacity * fade * 0.78);
        cr.setLineWidth((2.0 - t * 0.8) * scale);
        cr.arc(localHotspotX, localHotspotY, (4.0 + t * 13.5) * scale, 0, Math.PI * 2);
        cr.stroke();

        const starAngles = [-0.65, 0.85, 2.35, -2.1];
        for (let i = 0; i < starAngles.length; i += 1) {
          const a = starAngles[i] + t * 0.35;
          const dist = (6.5 + t * (12.5 + (i % 2) * 3.5)) * scale;
          const sx = localHotspotX + Math.cos(a) * dist;
          const sy = localHotspotY + Math.sin(a) * dist;
          const starSize = (i % 2 === 0 ? 3.2 : 2.3) * scale * (0.55 + fade * 0.6);
          setColor(cr, i % 2 === 0 ? '#FFD15C' : accentStar, this._opacity * fade * 0.92);
          drawSparkleStar(cr, sx, sy, starSize);
        }
      }

      // Sleeping Zzz
      if (isSleeping) {
        cr.selectFontFace('Sans', Cairo.FontSlant.NORMAL, Cairo.FontWeight.BOLD);
        for (let i = 0; i < 3; i += 1) {
          const ph = (((this._breathPhase * 0.28 + i * 0.33) % 1) + 1) % 1;
          const zx = headPos.x + (11 + i * 5) * scale;
          const zy = headPos.y - (11 + ph * 20 + i * 3) * scale;
          cr.setFontSize((9.5 + i * 2) * scale);
          cr.setSourceRGBA(0.3, 0.34, 0.42, Math.sin(ph * Math.PI) * this._opacity);
          cr.moveTo(zx, zy);
          cr.showText(i === 0 ? 'z' : 'Z');
        }
      }
    } finally {
      cr.$dispose();
    }
  }
}
