import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BITAN_PAUL_ATTRIBUTION,
  BUILTIN_PET_IDS,
  CANVAS_LOGICAL_SIZE,
  CURSOR_SEMANTICS,
  DEFAULT_USER_SETTINGS,
  IDLE_SIT_MS,
  IDLE_SLEEP_MS,
  PET_PACK_LIST,
  PET_PACKS,
  PetController,
  SWAT_DURATION_MS,
  getPetPackById,
  isPanicHotkeyEvent,
  mapCssCursorToSemantic,
  parseUserSettings,
  renderPet2D,
  serializeUserSettings,
  validatePetPack,
  type Canvas2DLike,
  type ResizeAxis,
} from '../src/index.js';

function createRecordingContext(): {
  readonly ctx: Canvas2DLike;
  readonly stats: { drawOps: number; clearOps: number; textOps: number; nanDetected: boolean };
} {
  const stats = { drawOps: 0, clearOps: 0, textOps: 0, nanDetected: false };
  const checkNums = (...nums: number[]): void => {
    for (const n of nums) {
      if (!Number.isFinite(n)) {
        stats.nanDetected = true;
      }
    }
  };

  const ctx: Canvas2DLike = {
    save() {},
    restore() {},
    clearRect(x, y, w, h) {
      checkNums(x, y, w, h);
      stats.clearOps += 1;
    },
    beginPath() {},
    closePath() {},
    moveTo(x, y) {
      checkNums(x, y);
    },
    lineTo(x, y) {
      checkNums(x, y);
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      checkNums(cpx, cpy, x, y);
    },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
      checkNums(cp1x, cp1y, cp2x, cp2y, x, y);
    },
    arc(x, y, r, s, e) {
      checkNums(x, y, r, s, e);
    },
    ellipse(x, y, rx, ry, rot, s, e) {
      checkNums(x, y, rx, ry, rot, s, e);
    },
    fill() {
      stats.drawOps += 1;
    },
    stroke() {
      stats.drawOps += 1;
    },
    fillText(_text, x, y) {
      checkNums(x, y);
      stats.textOps += 1;
    },
    translate(x, y) {
      checkNums(x, y);
    },
    rotate(a) {
      checkNums(a);
    },
    scale(x, y) {
      checkNums(x, y);
    },
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    font: '12px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  };

  return { ctx, stats };
}

describe('.petpack schema & 6 built-in pets', () => {
  it('validates all 6 built-in pets cleanly', () => {
    assert.equal(PET_PACK_LIST.length, 6);
    assert.deepEqual(
      PET_PACK_LIST.map((p) => p.id),
      [...BUILTIN_PET_IDS],
    );

    for (const pack of PET_PACK_LIST) {
      const result = validatePetPack(pack);
      assert.equal(result.ok, true, `Expected ${pack.id} to be valid`);
      assert.ok(pack.localizedName.zh.length > 0);
      assert.ok(pack.localizedName.en.length > 0);
      assert.equal(pack.palette.outlineLight, '#F6F6F3');
    }

    // Capybara should carry its citrus accessory and chill stiffness
    assert.equal(PET_PACKS.capybara.traits.accessory, 'citrus');
    assert.ok(PET_PACKS.capybara.traits.defaultStiffness < 0.75);
    assert.equal(PET_PACKS['lop-bunny'].traits.earStyle, 'floppy');
    assert.equal(PET_PACKS['red-fox'].traits.tailStyle, 'bushy');
    assert.equal(PET_PACKS['shiba-corgi'].traits.tailStyle, 'curled');
  });

  it('rejects malformed .petpack payloads with actionable errors', () => {
    const res = validatePetPack({
      schemaVersion: 2,
      id: 'BAD ID!',
      name: '',
      species: 'dragon',
      palette: { coat: 'not-hex' },
      proportions: { bodyLength: -5 },
      traits: { gait: 'fly', eyeSleepiness: 3 },
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.ok(res.errors.length >= 6);
    }
  });

  it('falls back safely to black-cat for unknown pet IDs', () => {
    assert.equal(getPetPackById('nonexistent-pet').id, 'black-cat');
  });

  it('preserves Bitan Paul attribution constant', () => {
    assert.equal(BITAN_PAUL_ATTRIBUTION.creator, 'Bitan Paul');
    assert.equal(BITAN_PAUL_ATTRIBUTION.url, 'https://www.behance.net/bitanpaul');
  });
});

describe('UserSettings sync schema & CSS cursor mapper', () => {
  it('roundtrips serialized settings and clamps out-of-range values', () => {
    const parsed = parseUserSettings({
      activePetId: 'capybara',
      mode: 'avatar',
      size: 'L',
      stiffness: 99,
      smartYield: { yieldOnText: false, rapidMotionThresholdPxPerSec: 10 },
      hidden: true,
    });
    assert.equal(parsed.activePetId, 'capybara');
    assert.equal(parsed.mode, 'avatar');
    assert.equal(parsed.size, 'L');
    assert.equal(parsed.stiffness, 2.0);
    assert.equal(parsed.smartYield.yieldOnText, false);
    assert.equal(parsed.smartYield.rapidMotionThresholdPxPerSec, 600);
    assert.equal(parsed.hidden, true);

    const roundtripped = parseUserSettings(JSON.parse(serializeUserSettings(parsed)));
    assert.deepEqual(roundtripped, parsed);
    assert.deepEqual(parseUserSettings(null), DEFAULT_USER_SETTINGS);
  });

  it('maps CSS cursor names to all 9 semantic forms and resize axes', () => {
    assert.equal(mapCssCursorToSemantic('auto').semantic, 'default');
    assert.equal(mapCssCursorToSemantic('pointer').semantic, 'pointer');
    assert.equal(mapCssCursorToSemantic('text').semantic, 'text');
    assert.equal(mapCssCursorToSemantic('wait').semantic, 'wait');
    assert.equal(mapCssCursorToSemantic('progress').semantic, 'wait');
    assert.equal(mapCssCursorToSemantic('grab', false).semantic, 'grab');
    assert.equal(mapCssCursorToSemantic('grab', true).semantic, 'grabbing');
    assert.equal(mapCssCursorToSemantic('grabbing').semantic, 'grabbing');
    assert.equal(mapCssCursorToSemantic('not-allowed').semantic, 'not-allowed');
    assert.equal(mapCssCursorToSemantic('crosshair').semantic, 'crosshair');

    const resizeCases: readonly [string, ResizeAxis][] = [
      ['ew-resize', 'horizontal'],
      ['ns-resize', 'vertical'],
      ['nesw-resize', 'diag-nesw'],
      ['nwse-resize', 'diag-nwse'],
    ];
    for (const [css, axis] of resizeCases) {
      const mapped = mapCssCursorToSemantic(css);
      assert.equal(mapped.semantic, 'resize');
      assert.equal(mapped.resizeAxis, axis);
    }
  });

  it('detects Alt+Shift+P panic hotkey accurately', () => {
    assert.equal(
      isPanicHotkeyEvent({ altKey: true, shiftKey: true, key: 'P', code: 'KeyP' }),
      true,
    );
    assert.equal(
      isPanicHotkeyEvent({ altKey: true, shiftKey: false, key: 'p', code: 'KeyP' }),
      false,
    );
  });
});

describe('PetController physics, Smart Yield, lifecycle, and adaptive FPS', () => {
  it('follows beside hotspot in companion mode and supports <=120ms paw swat', () => {
    const ctrl = new PetController({ mode: 'companion', activePetId: 'black-cat' });
    ctrl.setPointer(300, 300, 1000);
    for (let t = 1016; t <= 1600; t += 16) {
      ctrl.step(t);
    }
    const settled = ctrl.step(1616);
    const dist = Math.hypot(settled.petX - settled.pointerX, settled.petY - settled.pointerY);
    assert.ok(dist >= 12 && dist <= 24, `Expected companion rest offset ~15-20px, got ${dist}`);

    assert.ok(SWAT_DURATION_MS <= 120);
    ctrl.setCursorSemantic('pointer');
    ctrl.triggerClick(2000);
    const midSwat = ctrl.step(2055);
    assert.ok(midSwat.swatProgress > 0.4 && midSwat.swatProgress < 0.6);
    const postSwat = ctrl.step(2150);
    assert.equal(postSwat.swatProgress, 0);
  });

  it('applies Smart Yield for text (~25% shrink + offset) and crosshair (~25% opacity + 32px backoff)', () => {
    const ctrl = new PetController({ mode: 'companion', size: 'M' });
    ctrl.setPointer(400, 400, 1000);

    ctrl.setCursorSemantic('text');
    let snap = ctrl.step(1016);
    for (let t = 1032; t <= 2200; t += 16) {
      snap = ctrl.step(t);
    }
    assert.equal(snap.yieldActive, true);
    assert.ok(snap.scale < 0.78 && snap.scale > 0.72, `Expected ~0.75 scale, got ${snap.scale}`);
    assert.ok(snap.petX > snap.pointerX + 20 && snap.petY > snap.pointerY + 20);

    ctrl.setCursorSemantic('crosshair');
    for (let t = 2216; t <= 3600; t += 16) {
      snap = ctrl.step(t);
    }
    assert.equal(snap.yieldActive, true);
    assert.ok(snap.opacity < 0.3 && snap.opacity > 0.2, `Expected ~0.25 opacity, got ${snap.opacity}`);
    const backoff = Math.hypot(snap.petX - snap.pointerX, snap.petY - snap.pointerY);
    assert.ok(backoff >= 32, `Expected >=32px backoff on crosshair, got ${backoff}`);
  });

  it('transitions active -> sitting (20s) -> sleeping (60s) -> instant wake & adaptive FPS', () => {
    const ctrl = new PetController();
    ctrl.setPointer(200, 200, 1000);
    const activeSnap = ctrl.step(1016);
    assert.equal(activeSnap.phase, 'active');
    assert.ok(activeSnap.targetFps >= 60);

    const sitSnap = ctrl.step(1000 + IDLE_SIT_MS + 100);
    assert.equal(sitSnap.phase, 'sitting');
    assert.equal(sitSnap.targetFps, 24);

    const sleepSnap = ctrl.step(1000 + IDLE_SLEEP_MS + 100);
    assert.equal(sleepSnap.phase, 'sleeping');
    assert.equal(sleepSnap.targetFps, 10);

    // Pointer move wakes immediately
    ctrl.setPointer(220, 210, 1000 + IDLE_SLEEP_MS + 200);
    const awakeSnap = ctrl.step(1000 + IDLE_SLEEP_MS + 216);
    assert.equal(awakeSnap.phase, 'active');
    assert.ok(awakeSnap.wakeBounce > 0.5);

    // Hidden mode drops target FPS to 0 and blocks rendering
    ctrl.toggleHidden();
    assert.equal(ctrl.getTargetFps(1000 + IDLE_SLEEP_MS + 300), 0);
    assert.equal(ctrl.shouldRender(1000 + IDLE_SLEEP_MS + 300), false);
  });

  it('triggers cute tumble when user shakes pointer briskly', () => {
    const ctrl = new PetController();
    ctrl.setPointer(300, 300, 1000);
    ctrl.setPointer(390, 300, 1050);
    ctrl.setPointer(290, 300, 1100);
    ctrl.setPointer(395, 300, 1150);
    ctrl.setPointer(285, 300, 1200);

    const snap = ctrl.step(1220);
    assert.equal(snap.phase, 'tumbling');
    assert.ok(snap.tumbleProgress > 0);
  });
});

describe('renderPet2D headless smoke test across all 6 pets & 9 forms', () => {
  it('renders every pet across every semantic form without NaN or errors', () => {
    const ctrl = new PetController({ mode: 'avatar' });
    ctrl.setPointer(250, 250, 1000);

    for (const pack of PET_PACK_LIST) {
      ctrl.updateSettings({ activePetId: pack.id });

      for (const semantic of CURSOR_SEMANTICS) {
        ctrl.setCursorSemantic(semantic, semantic === 'resize' ? 'diag-nesw' : undefined);
        if (semantic === 'pointer') {
          ctrl.triggerClick(1500);
        }
        const snap = ctrl.step(1540);
        const { ctx, stats } = createRecordingContext();
        renderPet2D(ctx, snap, pack, { surfaceTheme: 'light' });

        assert.equal(stats.nanDetected, false, `NaN detected rendering ${pack.id} in ${semantic}`);
        assert.ok(stats.drawOps > 20, `Expected rich draw ops for ${pack.id} in ${semantic}`);
        assert.equal(stats.clearOps, 1);
        assert.equal(CANVAS_LOGICAL_SIZE, 144);
      }
    }

    // Sleeping renders Zzz text ops
    ctrl.forceIdlePhase('sleeping', 100_000);
    const sleepSnap = ctrl.step(100_016);
    const sleepRec = createRecordingContext();
    renderPet2D(sleepRec.ctx, sleepSnap, PET_PACKS.capybara, { surfaceTheme: 'dark' });
    assert.equal(sleepRec.stats.nanDetected, false);
    assert.ok(sleepRec.stats.textOps >= 3);

    // Hidden draws nothing after clear
    ctrl.updateSettings({ hidden: true });
    const hiddenSnap = ctrl.step(100_032);
    const hiddenRec = createRecordingContext();
    renderPet2D(hiddenRec.ctx, hiddenSnap, PET_PACKS['black-cat']);
    assert.equal(hiddenRec.stats.drawOps, 0);
  });
});
