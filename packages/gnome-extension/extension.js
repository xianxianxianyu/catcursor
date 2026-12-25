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
const BITAN_PAUL_URL = 'https://www.behance.net/bitanpaul';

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
    eyeSleepiness: 0.08,
    stiffness: 1.12,
    damping: 1.0,
    bodyLength: 19,
    bodyWidth: 11.5,
    bodyHeight: 10.5,
    headRadius: 9.8,
    earLength: 7.4,
    earWidth: 4.9,
    earSpread: 6.2,
    tailLength: 21,
    tailThickness: 3.1,
    legLength: 7.8,
    chubbiness: 0.96,
    palette: {
      coat: '#1E1F26',
      coatSecondary: '#2C2F3A',
      belly: '#282B36',
      accent: '#393E4F',
      innerEar: '#E995A8',
      eye: '#F7B733',
      pupil: '#121318',
      nose: '#F09BB0',
      cheek: '#EA8BA2',
      outlineLight: '#F6F6F3',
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
    eyeSleepiness: 0.16,
    stiffness: 0.94,
    damping: 1.04,
    bodyLength: 20,
    bodyWidth: 13.6,
    bodyHeight: 11.8,
    headRadius: 10.6,
    earLength: 6.6,
    earWidth: 5.0,
    earSpread: 6.5,
    tailLength: 19,
    tailThickness: 3.9,
    legLength: 7.1,
    chubbiness: 1.18,
    palette: {
      coat: '#EA8C3C',
      coatSecondary: '#C25E1A',
      belly: '#FFF1D6',
      accent: '#D67122',
      innerEar: '#F7B8B2',
      eye: '#FCE694',
      pupil: '#231914',
      nose: '#E47B7B',
      cheek: '#FAD9BE',
      outlineLight: '#F6F6F3',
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
    eyeSleepiness: 0.05,
    stiffness: 1.08,
    damping: 0.96,
    bodyLength: 21,
    bodyWidth: 13.2,
    bodyHeight: 11.4,
    headRadius: 10.4,
    earLength: 7.2,
    earWidth: 5.2,
    earSpread: 6.8,
    tailLength: 13,
    tailThickness: 4.9,
    legLength: 6.8,
    chubbiness: 1.12,
    palette: {
      coat: '#DC8E3B',
      coatSecondary: '#B96F24',
      belly: '#FFF7EA',
      accent: '#F6E5CB',
      innerEar: '#F3B4A4',
      eye: '#3B281E',
      pupil: '#150F0B',
      nose: '#231A17',
      cheek: '#F4A698',
      outlineLight: '#F6F6F3',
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
    eyeSleepiness: 0.06,
    stiffness: 1.04,
    damping: 0.92,
    bodyLength: 17.5,
    bodyWidth: 13.0,
    bodyHeight: 12.2,
    headRadius: 10.2,
    earLength: 12.6,
    earWidth: 4.5,
    earSpread: 7.4,
    tailLength: 6.5,
    tailThickness: 5.2,
    legLength: 6.6,
    chubbiness: 1.15,
    palette: {
      coat: '#FAF4EC',
      coatSecondary: '#EBD9CC',
      belly: '#FFFFFF',
      accent: '#F6BAC7',
      innerEar: '#F8C4CF',
      eye: '#3D2A2E',
      pupil: '#1A1114',
      nose: '#F18FA6',
      cheek: '#F7B7C5',
      outlineLight: '#F6F6F3',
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
    eyeSleepiness: 0.1,
    stiffness: 1.16,
    damping: 0.98,
    bodyLength: 20.5,
    bodyWidth: 11.2,
    bodyHeight: 10.4,
    headRadius: 9.6,
    earLength: 9.4,
    earWidth: 5.0,
    earSpread: 6.4,
    tailLength: 23,
    tailThickness: 6.2,
    legLength: 8.2,
    chubbiness: 0.92,
    palette: {
      coat: '#D95A2B',
      coatSecondary: '#2C2323',
      belly: '#FFF9F0',
      accent: '#FFF7EC',
      innerEar: '#F5C4AE',
      eye: '#E69F2C',
      pupil: '#161110',
      nose: '#201818',
      cheek: '#FFF4E6',
      outlineLight: '#F6F6F3',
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
    bodyLength: 22.5,
    bodyWidth: 15.0,
    bodyHeight: 13.0,
    headRadius: 10.8,
    earLength: 4.1,
    earWidth: 3.8,
    earSpread: 7.2,
    tailLength: 4.0,
    tailThickness: 3.2,
    legLength: 5.8,
    chubbiness: 1.28,
    palette: {
      coat: '#946F4E',
      coatSecondary: '#6F4F35',
      belly: '#B38C69',
      accent: '#F7931E',
      innerEar: '#73533A',
      eye: '#261C15',
      pupil: '#140E0A',
      nose: '#593D28',
      cheek: '#C28A6D',
      outlineLight: '#F6F6F3',
    },
  },
};

const PET_IDS = Object.keys(PETS);

function hexToRgba(hex, alpha = 1.0) {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return [r, g, b, alpha];
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function lerpAngle(current, target, t) {
  return normalizeAngle(current + normalizeAngle(target - current) * t);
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
    y: tf.centerY + (wy * 0.72 - pz * 0.88) * tf.scale,
    depth: wy * 0.7 + pz * 0.45 + wx * 0.02,
  };
}

function setColor(cr, hex, alpha = 1.0) {
  const [r, g, b, a] = hexToRgba(hex, alpha);
  cr.setSourceRGBA(r, g, b, a);
}

function drawCircle(cr, x, y, r) {
  cr.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  cr.fill();
}

function drawCapsule(cr, a, b, width) {
  cr.setLineWidth(Math.max(1, width));
  cr.setLineCap(Cairo.LineCap.ROUND);
  cr.setLineJoin(Cairo.LineJoin.ROUND);
  cr.moveTo(a.x, a.y);
  cr.lineTo(b.x, b.y);
  cr.stroke();
}

function drawPolyline(cr, pts, width) {
  if (pts.length < 2) return;
  cr.setLineWidth(Math.max(1, width));
  cr.setLineCap(Cairo.LineCap.ROUND);
  cr.setLineJoin(Cairo.LineJoin.ROUND);
  cr.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    cr.lineTo(pts[i].x, pts[i].y);
  }
  cr.stroke();
}

function drawTriangle(cr, a, b, c, pad = 0) {
  cr.moveTo(a.x, a.y);
  cr.lineTo(b.x, b.y);
  cr.lineTo(c.x, c.y);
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
    this._petX = initX + 15;
    this._petY = initY + 14;
    this._vx = 0;
    this._vy = 0;
    this._pointerSpeed = 0;
    this._heading = 0.25;
    this._gaitPhase = 0;
    this._breathPhase = 0;
    this._tailPhase = 0;
    this._earSpring = 0;
    this._earSpringVel = 0;
    this._phase = 'active';
    this._opacity = 1.0;
    this._wasButton1Down = false;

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

    // Pet selector submenu (all 6 pets)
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

    // Mode submenu
    const modeSub = new PopupMenu.PopupSubMenuMenuItem('Mode');
    this._modeMenuItems = new Map();
    for (const [modeId, title] of [
      ['companion', 'Companion 贴身随行'],
      ['avatar', 'Avatar 沉浸化身'],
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

    // Size submenu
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

      // Shake-to-tumble detector
      if (instantSpeed >= 540 && Math.abs(dx) >= 4) {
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

    const button1Down = (mods & Clutter.ModifierType.BUTTON1_MASK) !== 0;
    if (button1Down && !this._wasButton1Down) {
      this._swatStartMs = nowMs;
      this._lastMoveMs = nowMs;
    }
    this._wasButton1Down = button1Down;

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

    // Smart Yield on rapid pointer movement
    const rapidYield = this._pointerSpeed > 1650;
    const targetOpacity = rapidYield ? 0.52 : 1.0;
    this._opacity += (targetOpacity - this._opacity) * (1 - Math.exp(-dtSec * 14));

    const pet = PETS[this._settings.activePetId] || PETS['black-cat'];
    const scale = SIZE_SCALES[this._settings.size] || 1.0;

    let offsetX = 15;
    let offsetY = 14;
    if (this._settings.mode === 'avatar') {
      const noseForward = (pet.bodyLength * 0.45 + pet.headRadius * 0.9) * scale;
      offsetX = -Math.cos(this._heading) * noseForward * 0.48;
      offsetY = -Math.sin(this._heading) * noseForward * 0.34 + 4 * scale;
    } else if (moveDist > 2.5 && this._pointerSpeed > 90) {
      offsetX = (-dx / moveDist) * 16 + 4;
      offsetY = (-dy / moveDist) * 16 + 8;
    }

    const targetX = this._pointerX + offsetX;
    const targetY = this._pointerY + offsetY;

    const baseOmega = this._settings.mode === 'avatar' ? 28 : 15.5;
    const omega = baseOmega * Math.sqrt(clamp(this._settings.stiffness * pet.stiffness, 0.3, 2.5));
    const k = omega * omega;
    const c = 2 * omega * 0.86 * pet.damping;

    const fx = (targetX - this._petX) * k - this._vx * c;
    const fy = (targetY - this._petY) * k - this._vy * c;
    const prevVy = this._vy;
    this._vx += fx * dtSec;
    this._vy += fy * dtSec;
    this._petX += this._vx * dtSec;
    this._petY += this._vy * dtSec;

    const speed = Math.hypot(this._vx, this._vy);
    if (speed > 26 && this._phase === 'active') {
      this._heading = lerpAngle(this._heading, Math.atan2(this._vy, this._vx), 1 - Math.exp(-dtSec * 12));
    } else if (this._phase !== 'sleeping') {
      const lookX = this._pointerX - this._petX;
      const lookY = this._pointerY - this._petY;
      if (Math.hypot(lookX, lookY) > 3) {
        this._heading = lerpAngle(this._heading, Math.atan2(lookY, lookX), 1 - Math.exp(-dtSec * 5.5));
      }
    }

    this._gaitPhase += Math.min(speed, 700) * 0.042 * dtSec;
    this._breathPhase += dtSec * (this._phase === 'sleeping' ? 1.8 : 3.2);
    this._tailPhase += dtSec * (4.2 + Math.min(speed * 0.008, 4.5));

    const ay = (this._vy - prevVy) / dtSec;
    const earAccel = clamp(-ay * 0.0028, -24, 24);
    this._earSpringVel += (-this._earSpring * 52 - this._earSpringVel * 7.2 + earAccel) * dtSec;
    this._earSpring = clamp(this._earSpring + this._earSpringVel * dtSec, -1.2, 1.2);

    if (this._wakeBounce > 0.001) {
      this._wakeBounce *= Math.exp(-dtSec * 10);
    } else {
      this._wakeBounce = 0;
    }

    // Keep tight 144x144 actor topmost & reposition cleanly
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

    // Adaptive FPS interval (60fps moving -> 24fps sitting -> 10fps sleeping)
    const desiredInterval =
      this._phase === 'sleeping'
        ? 100
        : this._phase === 'sitting'
          ? 42
          : speed > 18 || this._pointerSpeed > 25 || isTumbling || nowMs - this._swatStartMs <= 160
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
    const speedNorm = clamp(Math.hypot(this._vx, this._vy) / 340, 0, 1);

    const isSleeping = this._phase === 'sleeping';
    const isSitting = this._phase === 'sitting';
    const tumbleElapsed = nowMs - this._tumbleStartMs;
    const tumbleProgress =
      tumbleElapsed >= 0 && tumbleElapsed <= TUMBLE_DURATION_MS
        ? tumbleElapsed / TUMBLE_DURATION_MS
        : 0;
    const isTumbling = tumbleProgress > 0;
    const swatElapsed = nowMs - this._swatStartMs;
    const swatProgress =
      swatElapsed >= 0 && swatElapsed <= SWAT_DURATION_MS
        ? swatElapsed / SWAT_DURATION_MS
        : 0;

    let hopLift = 0;
    let pitch = 0;
    let roll = 0;
    let stretchX = 1.0;
    let stretchY = 1.0;
    let stretchZ = 1.0;

    if (isTumbling) {
      roll = tumbleProgress * Math.PI * 2;
      hopLift = Math.sin(tumbleProgress * Math.PI) * 14;
    } else if (isSleeping) {
      stretchX = 0.86;
      stretchY = 1.18;
      stretchZ = 0.72;
    } else if (isSitting) {
      pitch = -0.25;
      stretchX = 0.86;
      stretchZ = 1.08;
    } else {
      if (pet.gait === 'hop') {
        hopLift = Math.max(0, Math.sin(this._gaitPhase * 2)) * 7.5 * speedNorm;
        pitch = Math.cos(this._gaitPhase * 2) * 0.22 * speedNorm;
      } else if (pet.gait === 'trot') {
        hopLift = Math.abs(Math.sin(this._gaitPhase * 2)) * 3.8 * speedNorm;
      } else if (pet.gait === 'waddle') {
        roll = Math.sin(this._gaitPhase) * 0.14 * speedNorm;
      } else {
        hopLift = Math.abs(Math.sin(this._gaitPhase * 2)) * 2.4 * speedNorm;
      }
      if (this._wakeBounce > 0.02) {
        hopLift += Math.sin(this._wakeBounce * Math.PI) * 6.5;
      }
      if (swatProgress > 0) {
        stretchX *= 1 + Math.sin(swatProgress * Math.PI) * 0.16;
      }
    }

    const half = CANVAS_SIZE / 2;
    const localHotspotX = clamp(this._pointerX - (this._petX - half), 6, CANVAS_SIZE - 6);
    const localHotspotY = clamp(this._pointerY - (this._petY - half), 6, CANVAS_SIZE - 6);

    const tf = {
      centerX: half,
      centerY: half + 5 * scale,
      scale,
      yaw: this._heading,
      pitch,
      roll,
      stretchX,
      stretchY,
      stretchZ,
      liftZ: hopLift,
    };

    // Contact shadow
    cr.save();
    cr.setSourceRGBA(0.06, 0.08, 0.12, 0.24 * this._opacity);
    cr.translate(half, half + 12 * scale);
    cr.scale(
      (pet.bodyLength * 0.72 + pet.headRadius * 0.35) * scale,
      pet.bodyWidth * 0.56 * scale,
    );
    cr.arc(0, 0, 1, 0, Math.PI * 2);
    cr.fill();
    cr.restore();

    const legZ = isSleeping ? 1.5 : pet.legLength;
    const bodyZ = legZ + pet.bodyHeight * 0.45;
    const hipX = -pet.bodyLength * 0.44;
    const shoulderX = pet.bodyLength * 0.42;

    const hipPos = projectPoint({ x: hipX, y: 0, z: bodyZ }, tf);
    const midPos = projectPoint({ x: 0, y: 0, z: bodyZ + 0.8 }, tf);
    const shoulderPos = projectPoint(
      { x: shoulderX, y: 0, z: bodyZ + (isSitting ? 2.8 : 0.6) },
      tf,
    );
    const headLocal = isSleeping
      ? { x: shoulderX * 0.42, y: pet.bodyWidth * 0.34, z: bodyZ - 0.8 }
      : {
          x: shoulderX + pet.headRadius * 0.52,
          y: 0,
          z: bodyZ + pet.bodyHeight * 0.36 + (isSitting ? 3.8 : 0),
        };
    const headPos = projectPoint(headLocal, tf);
    const snoutLocal = {
      x: headLocal.x + pet.headRadius * (pet.species === 'fox' || pet.species === 'dog' ? 0.92 : 0.74),
      y: headLocal.y,
      z: headLocal.z - pet.headRadius * 0.15,
    };
    const snoutPos = projectPoint(snoutLocal, tf);

    const primitives = [];

    // Tail
    const tailPts = [];
    for (let i = 0; i <= 5; i += 1) {
      const t = i / 5;
      const wag = Math.sin(this._tailPhase - t * 2.2) * (isSleeping ? 1.4 : 4.5) * t;
      let tx = hipX - t * pet.tailLength;
      let ty = wag;
      let tz = bodyZ + 1.5 + Math.sin(t * Math.PI * 0.9) * (pet.tailLength * 0.42);
      if (pet.tailStyle === 'curled') {
        const a = t * Math.PI * 1.45;
        tx = hipX - Math.sin(a) * (pet.tailLength * 0.52);
        ty = wag * 0.35 + Math.cos(a) * 1.4;
        tz = bodyZ + 2.2 + (1 - Math.cos(a)) * (pet.tailLength * 0.34);
      } else if (pet.tailStyle === 'pom') {
        tx = hipX - 2.5 - t * 3.5;
        ty = wag * 0.25;
        tz = bodyZ - 0.5 + t * 1.8;
      } else if (pet.tailStyle === 'stub') {
        tx = hipX - 1.5 - t * 3.0;
        ty = wag * 0.15;
        tz = bodyZ - 1.0;
      } else if (isSleeping) {
        const a = t * Math.PI * 1.15;
        tx = hipX + Math.sin(a) * pet.bodyLength * 0.48;
        ty = -pet.bodyWidth * 0.55 - Math.cos(a) * 4.5;
        tz = 2.6;
      }
      tailPts.push(projectPoint({ x: tx, y: ty, z: tz }, tf));
    }

    const tailW = pet.tailThickness * scale;
    primitives.push({
      depth: tailPts.reduce((s, p) => s + p.depth, 0) / tailPts.length - 0.5,
      drawSticker: (c, pad) => {
        if (pet.tailStyle === 'pom') {
          const tip = tailPts[tailPts.length - 1];
          drawCircle(c, tip.x, tip.y, tailW + pad);
        } else {
          drawPolyline(c, tailPts, tailW + pad * 2);
        }
      },
      drawFill: (c) => {
        if (pet.tailStyle === 'pom') {
          const tip = tailPts[tailPts.length - 1];
          setColor(c, pal.belly, this._opacity);
          drawCircle(c, tip.x, tip.y, tailW);
          return;
        }
        setColor(c, pal.coat, this._opacity);
        drawPolyline(c, tailPts, tailW);
        if (pet.tailStyle === 'bushy') {
          setColor(c, pal.accent, this._opacity);
          drawPolyline(c, tailPts.slice(-2), tailW * 0.92);
        }
      },
    });

    // Legs
    if (!isSleeping) {
      const legs = [
        { x: shoulderX + 1.5, y: -pet.bodyWidth * 0.42, p: 0, frontRight: false },
        { x: shoulderX + 1.5, y: pet.bodyWidth * 0.42, p: pet.gait === 'hop' ? 0 : Math.PI, frontRight: true },
        { x: hipX - 0.5, y: -pet.bodyWidth * 0.44, p: Math.PI, frontRight: false },
        { x: hipX - 0.5, y: pet.bodyWidth * 0.44, p: pet.gait === 'hop' ? Math.PI : 0, frontRight: false },
      ];
      for (const leg of legs) {
        const stride = Math.sin(this._gaitPhase * 2 + leg.p) * 4.8 * speedNorm;
        const lift = Math.max(0, Math.cos(this._gaitPhase * 2 + leg.p)) * 3.6 * speedNorm;
        let fx = leg.x + stride;
        let fy = leg.y;
        let fz = lift;
        if (leg.frontRight && swatProgress > 0) {
          const sp = Math.sin(swatProgress * Math.PI);
          fx += 6 + sp * 11;
          fz = pet.legLength * 0.72 + sp * 3.5;
        }
        const a = projectPoint({ x: leg.x, y: leg.y * 0.85, z: bodyZ - 1.2 }, tf);
        const b = projectPoint({ x: fx, y: fy, z: fz }, tf);
        const pw = Math.max(3.6, pet.bodyWidth * 0.3) * scale;
        primitives.push({
          depth: Math.max(a.depth, b.depth),
          drawSticker: (c, pad) => drawCapsule(c, a, b, pw + pad * 2),
          drawFill: (c) => {
            setColor(c, pal.coat, this._opacity);
            drawCapsule(c, a, b, pw);
            const pawHex =
              pet.markings === 'fox-socks'
                ? pal.coatSecondary
                : pet.markings === 'shiba-bib' || pet.markings === 'tabby-stripes'
                  ? pal.belly
                  : pal.coat;
            setColor(c, pawHex, this._opacity);
            drawCircle(c, b.x, b.y, pw * 0.56);
          },
        });
      }
    }

    // Torso
    const torsoW = pet.bodyWidth * pet.chubbiness * 1.28 * scale;
    primitives.push({
      depth: midPos.depth,
      drawSticker: (c, pad) => {
        if (isSleeping) drawCircle(c, midPos.x, midPos.y, torsoW * 0.66 + pad);
        else drawCapsule(c, hipPos, shoulderPos, torsoW + pad * 2);
      },
      drawFill: (c) => {
        setColor(c, pal.coat, this._opacity);
        if (isSleeping) drawCircle(c, midPos.x, midPos.y, torsoW * 0.66);
        else drawCapsule(c, hipPos, shoulderPos, torsoW);

        if (
          pet.markings === 'shiba-bib' ||
          pet.markings === 'tabby-stripes' ||
          pet.markings === 'fox-socks'
        ) {
          const chest = projectPoint(
            { x: shoulderX + 1.2, y: 0, z: bodyZ - pet.bodyHeight * 0.25 },
            tf,
          );
          setColor(c, pal.belly, this._opacity);
          drawCircle(c, chest.x, chest.y, torsoW * 0.34);
        }

        if (pet.markings === 'tabby-stripes') {
          setColor(c, pal.coatSecondary, this._opacity);
          c.setLineWidth(2.0 * scale);
          c.setLineCap(Cairo.LineCap.ROUND);
          for (const off of [-0.25, 0.05, 0.3]) {
            const s1 = projectPoint(
              { x: pet.bodyLength * off, y: -pet.bodyWidth * 0.32, z: bodyZ + pet.bodyHeight * 0.42 },
              tf,
            );
            const s2 = projectPoint(
              { x: pet.bodyLength * off, y: pet.bodyWidth * 0.32, z: bodyZ + pet.bodyHeight * 0.42 },
              tf,
            );
            c.moveTo(s1.x, s1.y);
            c.lineTo(s2.x, s2.y);
            c.stroke();
          }
        }
      },
    });

    // Ears
    for (const side of [-1, 1]) {
      if (pet.earStyle === 'floppy') {
        const root = projectPoint(
          { x: headLocal.x - 0.8, y: headLocal.y + side * pet.earSpread * 0.72, z: headLocal.z + pet.headRadius * 0.42 },
          tf,
        );
        const tip = projectPoint(
          {
            x: headLocal.x - 1.5 - this._earSpring * 2.8,
            y: headLocal.y + side * (pet.earSpread + 3.2),
            z: headLocal.z - pet.earLength * 0.72 + Math.abs(this._earSpring) * 2.5,
          },
          tf,
        );
        const ew = pet.earWidth * 1.35 * scale;
        primitives.push({
          depth: (root.depth + tip.depth) * 0.5 + 1.2,
          drawSticker: (c, pad) => drawCapsule(c, root, tip, ew + pad * 2),
          drawFill: (c) => {
            setColor(c, pal.coat, this._opacity);
            drawCapsule(c, root, tip, ew);
            setColor(c, pal.innerEar, this._opacity);
            drawCapsule(c, root, tip, ew * 0.45);
          },
        });
      } else if (pet.earStyle === 'rounded-small') {
        const ec = projectPoint(
          { x: headLocal.x - 2.6, y: headLocal.y + side * pet.earSpread * 0.78, z: headLocal.z + pet.headRadius * 0.72 },
          tf,
        );
        const er = pet.earWidth * 0.85 * scale;
        primitives.push({
          depth: ec.depth + 0.5,
          drawSticker: (c, pad) => drawCircle(c, ec.x, ec.y, er + pad),
          drawFill: (c) => {
            setColor(c, pal.coatSecondary, this._opacity);
            drawCircle(c, ec.x, ec.y, er);
            setColor(c, pal.innerEar, this._opacity);
            drawCircle(c, ec.x, ec.y, er * 0.5);
          },
        });
      } else {
        const b1 = projectPoint(
          { x: headLocal.x - 1.5, y: headLocal.y + side * pet.earSpread * 0.92, z: headLocal.z + pet.headRadius * 0.45 },
          tf,
        );
        const b2 = projectPoint(
          { x: headLocal.x + 1.2, y: headLocal.y + side * pet.earSpread * 0.25, z: headLocal.z + pet.headRadius * 0.72 },
          tf,
        );
        const tip = projectPoint(
          { x: headLocal.x - 0.8, y: headLocal.y + side * pet.earSpread * 0.95, z: headLocal.z + pet.headRadius * 0.72 + pet.earLength },
          tf,
        );
        const inTip = projectPoint(
          { x: headLocal.x - 0.1, y: headLocal.y + side * pet.earSpread * 0.78, z: headLocal.z + pet.headRadius * 0.65 + pet.earLength * 0.65 },
          tf,
        );
        primitives.push({
          depth: (b1.depth + tip.depth) * 0.5 + 0.4,
          drawSticker: (c, pad) => drawTriangle(c, b1, b2, tip, pad),
          drawFill: (c) => {
            setColor(c, pal.coat, this._opacity);
            drawTriangle(c, b1, b2, tip, 0.8 * scale);
            if (pet.earStyle === 'tall-pointed') {
              const m1 = { x: (b1.x + tip.x) * 0.5, y: (b1.y + tip.y) * 0.5 };
              const m2 = { x: (b2.x + tip.x) * 0.5, y: (b2.y + tip.y) * 0.5 };
              setColor(c, pal.coatSecondary, this._opacity);
              drawTriangle(c, m1, m2, tip, 0.4 * scale);
            }
            setColor(c, pal.innerEar, this._opacity);
            drawTriangle(c, b1, b2, inTip, 0);
          },
        });
      }
    }

    // Head + face
    const headR = pet.headRadius * scale;
    primitives.push({
      depth: headPos.depth + 2.0,
      drawSticker: (c, pad) => {
        drawCircle(c, headPos.x, headPos.y, headR + pad);
        if (pet.species === 'fox' || pet.species === 'dog' || pet.species === 'capybara') {
          drawCircle(c, snoutPos.x, snoutPos.y, headR * 0.58 + pad);
        }
      },
      drawFill: (c) => {
        setColor(c, pal.coat, this._opacity);
        drawCircle(c, headPos.x, headPos.y, headR);

        if (pet.markings === 'shiba-bib' || pet.markings === 'fox-socks') {
          setColor(c, pal.belly, this._opacity);
          drawCircle(c, snoutPos.x, snoutPos.y, headR * 0.58);
        } else if (pet.markings === 'capy-snout') {
          setColor(c, pal.coatSecondary, this._opacity);
          drawCircle(c, snoutPos.x, snoutPos.y, headR * 0.6);
        }

        const gdx = localHotspotX - headPos.x;
        const gdy = localHotspotY - headPos.y;
        const gd = Math.max(1, Math.hypot(gdx, gdy));
        const shiftX = (gdx / gd) * 1.15 * scale;
        const shiftY = (gdy / gd) * 1.15 * scale;

        for (const side of [-1, 1]) {
          const ep = projectPoint(
            {
              x: headLocal.x + pet.headRadius * 0.72,
              y: headLocal.y + side * pet.headRadius * 0.39,
              z: headLocal.z + pet.headRadius * 0.14,
            },
            tf,
          );
          const eyeR = (pet.species === 'capybara' ? 1.85 : 2.35) * scale;

          if (pet.markings === 'shiba-bib') {
            const bp = projectPoint(
              {
                x: headLocal.x + pet.headRadius * 0.65,
                y: headLocal.y + side * pet.headRadius * 0.36,
                z: headLocal.z + pet.headRadius * 0.48,
              },
              tf,
            );
            setColor(c, pal.belly, this._opacity);
            drawCircle(c, bp.x, bp.y, 1.35 * scale);
          }

          if (isSleeping) {
            setColor(c, pal.pupil, this._opacity);
            c.setLineWidth(1.6 * scale);
            c.moveTo(ep.x - eyeR * 0.8, ep.y);
            c.lineTo(ep.x + eyeR * 0.8, ep.y + 0.5 * scale);
            c.stroke();
          } else if (pet.eyeSleepiness >= 0.6) {
            setColor(c, pal.eye, this._opacity);
            c.save();
            c.translate(ep.x, ep.y);
            c.scale(eyeR * 1.05, eyeR * 0.48);
            c.arc(0, 0, 1, 0, Math.PI * 2);
            c.fill();
            c.restore();
          } else {
            setColor(c, pal.eye, this._opacity);
            drawCircle(c, ep.x, ep.y, eyeR);
            setColor(c, pal.pupil, this._opacity);
            drawCircle(c, ep.x + shiftX * 0.65, ep.y + shiftY * 0.65, eyeR * 0.58);
            c.setSourceRGBA(1, 1, 1, this._opacity);
            drawCircle(c, ep.x - eyeR * 0.25, ep.y - eyeR * 0.25, eyeR * 0.25);
          }
        }

        const nose = projectPoint(
          { x: snoutLocal.x + 1.1, y: snoutLocal.y, z: snoutLocal.z + 0.5 },
          tf,
        );
        setColor(c, pal.nose, this._opacity);
        drawCircle(c, nose.x, nose.y, (pet.species === 'capybara' ? 2.1 : 1.5) * scale);
      },
    });

    // Capybara perched orange
    if (pet.accessory === 'citrus') {
      const cp = projectPoint(
        {
          x: headLocal.x + this._earSpring * 1.2,
          y: headLocal.y + this._earSpring * 1.4,
          z: headLocal.z + pet.headRadius + 2.8,
        },
        tf,
      );
      const crR = 4.2 * scale;
      primitives.push({
        depth: cp.depth + 4.5,
        drawSticker: (c, pad) => drawCircle(c, cp.x, cp.y, crR + pad),
        drawFill: (c) => {
          setColor(c, '#F7931E', this._opacity);
          drawCircle(c, cp.x, cp.y, crR);
          setColor(c, '#4C9A2A', this._opacity);
          drawCircle(c, cp.x + crR * 0.4, cp.y - crR * 0.85, crR * 0.35);
        },
      });
    }

    primitives.sort((a, b) => a.depth - b.depth);

    // Pass 1: subtle dark halo so #F6F6F3 sticker pops on pure white apps too
    const pad = 3.2 * scale;
    cr.setSourceRGBA(0.08, 0.09, 0.13, 0.32 * this._opacity);
    for (const prim of primitives) {
      prim.drawSticker(cr, pad + 1.0 * scale);
    }

    // Pass 2: crisp #F6F6F3 sticker outline
    setColor(cr, pal.outlineLight, this._opacity);
    for (const prim of primitives) {
      prim.drawSticker(cr, pad);
    }

    // Pass 3: colored anatomy
    for (const prim of primitives) {
      prim.drawFill(cr);
    }

    // Swat ring FX
    if (swatProgress > 0) {
      setColor(cr, pal.eye, this._opacity * (1 - swatProgress) * 0.8);
      cr.setLineWidth(2.0 * scale);
      cr.arc(localHotspotX, localHotspotY, (5 + swatProgress * 14) * scale, 0, Math.PI * 2);
      cr.stroke();
    }

    // Sleeping Zzz
    if (isSleeping) {
      cr.selectFontFace('Sans', Cairo.FontSlant.NORMAL, Cairo.FontWeight.BOLD);
      for (let i = 0; i < 3; i += 1) {
        const ph = ((this._breathPhase * 0.28 + i * 0.33) % 1 + 1) % 1;
        const zx = headPos.x + (10 + i * 5) * scale;
        const zy = headPos.y - (10 + ph * 20 + i * 3) * scale;
        cr.setFontSize((9 + i * 2) * scale);
        cr.setSourceRGBA(0.3, 0.34, 0.4, Math.sin(ph * Math.PI) * this._opacity);
        cr.moveTo(zx, zy);
        cr.showText(i === 0 ? 'z' : 'Z');
      }
    }

      // Avatar precision anchor
      if (this._settings.mode === 'avatar') {
        cr.setSourceRGBA(0.07, 0.08, 0.1, 1.0);
        drawCircle(cr, localHotspotX, localHotspotY, 3.0);
        cr.setSourceRGBA(0.96, 0.96, 0.95, 1.0);
        drawCircle(cr, localHotspotX, localHotspotY, 2.0);
        cr.setSourceRGBA(0.07, 0.08, 0.1, 1.0);
        drawCircle(cr, localHotspotX, localHotspotY, 0.9);
      }
    } finally {
      cr.$dispose();
    }
  }
}
