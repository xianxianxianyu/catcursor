import {
  CANVAS_LOGICAL_SIZE,
  DEFAULT_USER_SETTINGS,
  PET_PACK_LIST,
  PET_PACKS,
  PetController,
  isPanicHotkeyEvent,
  mapCssCursorToSemantic,
  parseUserSettings,
  renderPet2D,
  serializeUserSettings,
  type CursorSemantic,
  type PetMode,
  type PetPack,
  type PetRenderSnapshot,
  type PetSize,
  type ResizeAxis,
  type UserSettings,
} from '@catcursor/pet-core';

const STORAGE_KEY = 'catcursor.v1.settings';

function loadSavedSettings(): UserSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_USER_SETTINGS;
    return parseUserSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

function saveSettings(settings: UserSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeUserSettings(settings));
  } catch {
    // Ignore private-browsing storage quota issues
  }
}

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

function getActiveTheme(): 'light' | 'dark' {
  return document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';
}

function setupCanvasDpr(canvas: HTMLCanvasElement, logicalSize: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(logicalSize * dpr);
  canvas.height = Math.round(logicalSize * dpr);
  canvas.style.width = `${logicalSize}px`;
  canvas.style.height = `${logicalSize}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context');
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function renderPetThumbnails(
  container: HTMLElement,
  controller: PetController,
  onSelect: (id: string) => void,
): void {
  container.innerHTML = '';
  const theme = getActiveTheme();

  for (const pack of PET_PACK_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pet-tile';
    btn.dataset['petId'] = pack.id;
    btn.title = `${pack.localizedName.zh} (${pack.localizedName.en}) — ${pack.tagline.zh}`;

    const canvas = document.createElement('canvas');
    const previewSize = 56;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(previewSize * dpr);
    canvas.height = Math.round(previewSize * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const ratio = previewSize / CANVAS_LOGICAL_SIZE;
      ctx.setTransform(dpr * ratio, 0, 0, dpr * ratio, 0, 0);
      const previewCtrl = new PetController({
        activePetId: pack.id,
        mode: 'companion',
        size: 'L',
      });
      previewCtrl.setPointer(112, 118, 1000);
      previewCtrl.snapPoseForCapture(0.32, 0.36);
      const snap = previewCtrl.step(1040);
      renderPet2D(
        ctx,
        {
          ...snap,
          localPetX: CANVAS_LOGICAL_SIZE / 2,
          localPetY: CANVAS_LOGICAL_SIZE / 2 + 2,
          localHotspotX: CANVAS_LOGICAL_SIZE * 0.78,
          localHotspotY: CANVAS_LOGICAL_SIZE * 0.56,
          heading: 0.3,
          headYaw: 0.36,
          scale: 1.56,
        },
        pack,
        { surfaceTheme: theme, showHotspotAnchor: false },
      );
    }

    const label = document.createElement('span');
    label.textContent = pack.localizedName.zh;

    btn.append(canvas, label);
    btn.addEventListener('click', () => onSelect(pack.id));
    container.append(btn);
  }

  syncActivePetTile(container, controller.getSettings().activePetId);
}

function syncActivePetTile(container: HTMLElement, activePetId: string): void {
  const tiles = container.querySelectorAll<HTMLButtonElement>('.pet-tile');
  for (const tile of tiles) {
    const isActive = tile.dataset['petId'] === activePetId;
    tile.classList.toggle('active', isActive);
    tile.setAttribute('aria-checked', String(isActive));
  }
}

// ============================================================================
// DETERMINISTIC FRAME CAPTURE INSPECTOR (?capture=hero | walk | click)
// ============================================================================
function createCaptureCard(
  label: string,
  sizePx: number,
  darkBg: boolean,
  drawFn: (ctx: CanvasRenderingContext2D) => void,
): HTMLElement {
  const card = document.createElement('div');
  card.className = darkBg ? 'capture-card dark-bg' : 'capture-card';

  const canvas = document.createElement('canvas');
  const dpr = 2;
  canvas.width = sizePx * dpr;
  canvas.height = sizePx * dpr;
  canvas.style.width = `${sizePx}px`;
  canvas.style.height = `${sizePx}px`;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const ratio = sizePx / CANVAS_LOGICAL_SIZE;
    ctx.setTransform(dpr * ratio, 0, 0, dpr * ratio, 0, 0);
    drawFn(ctx);
  }

  const cap = document.createElement('div');
  cap.className = 'capture-card-label';
  cap.textContent = label;
  card.append(canvas, cap);
  return card;
}

function renderCaptureSheet(mode: string): void {
  // Hide interactive app chrome cleanly for pure frame inspection
  for (const sel of ['.topbar', '.workspace', '.tray-panel', '.perf-hud', '.pet-overlay', '.hotspot-reticle']) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el) el.style.display = 'none';
  }

  const stage = requireElement<HTMLElement>('capture-stage');
  stage.hidden = false;
  stage.innerHTML = '';

  if (mode === 'hero') {
    const h = document.createElement('h1');
    h.className = 'capture-title';
    h.innerHTML =
      'catcursor — Sheet 1: All 6 Pets Hero Modeling (Light & Dark Studio) <span>Unified Offscreen Sticker · 23° 3D Rig · Sculpted Species Craft</span>';
    stage.append(h);

    const grid = document.createElement('div');
    grid.className = 'capture-sheet-grid';
    grid.style.gridTemplateColumns = 'repeat(6, 1fr)';

    for (const theme of ['light', 'dark'] as const) {
      for (const pack of PET_PACK_LIST) {
        const ctrl = new PetController({ activePetId: pack.id, mode: 'companion', size: 'L' });
        ctrl.setPointer(300, 300, 1000);
        // Step a few ticks to get gentle tail curve, then freeze in hero 3/4 pose
        let snap = ctrl.step(1016);
        for (let t = 1032; t <= 1200; t += 16) {
          snap = ctrl.step(t);
        }
        const heroSnap: PetRenderSnapshot = {
          ...snap,
          localPetX: CANVAS_LOGICAL_SIZE / 2,
          localPetY: CANVAS_LOGICAL_SIZE / 2 + 3,
          localHotspotX: CANVAS_LOGICAL_SIZE * 0.8,
          localHotspotY: CANVAS_LOGICAL_SIZE * 0.45,
          heading: 0.24,
          headYaw: 0.34,
          moveBlend: 0,
          scale: 1.72,
          opacity: 1,
        };
        grid.append(
          createCaptureCard(
            `${pack.localizedName.zh} (${theme})`,
            188,
            theme === 'dark',
            (ctx) => {
              renderPet2D(ctx, heroSnap, pack, { surfaceTheme: theme, showHotspotAnchor: false });
            },
          ),
        );
      }
    }
    stage.append(grid);
  } else if (mode === 'walk') {
    const h = document.createElement('h1');
    h.className = 'capture-title';
    h.innerHTML =
      'catcursor — Sheet 2: Distance-Driven Stride IK & 360° Depth-Sorted Turn <span>Row 1: Black Cat Walk · Row 2: Lop Bunny Hop · Row 3: Red Fox 0°→315° Turn</span>';
    stage.append(h);

    const makeRow = (cols: number): HTMLElement => {
      const g = document.createElement('div');
      g.className = 'capture-sheet-grid';
      g.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      g.style.marginBottom = '12px';
      return g;
    };

    // Row 1: 8 consecutive walk frames of black-cat spanning 1 clean stride cycle (0 -> 2π)
    const row1 = makeRow(8);
    const walkCtrl = new PetController({ activePetId: 'black-cat', mode: 'companion', size: 'M' });
    walkCtrl.setPointer(100, 200, 1000);
    let walkSnap = walkCtrl.step(1016);
    for (let f = 1; f <= 20; f += 1) {
      walkCtrl.setPointer(100 + f * 6, 200, 1000 + f * 16);
      walkSnap = walkCtrl.step(1000 + f * 16);
    }
    for (let i = 0; i < 8; i += 1) {
      const phi = (i / 8) * Math.PI * 2;
      const renderSnap: PetRenderSnapshot = {
        ...walkSnap,
        localPetX: CANVAS_LOGICAL_SIZE / 2,
        localPetY: CANVAS_LOGICAL_SIZE / 2 + 2,
        heading: 0.06,
        headYaw: 0.14,
        gaitPhase: phi,
        moveBlend: 0.92,
        runBlend: 0.25,
        scale: 1.48,
      };
      row1.append(
        createCaptureCard(`Walk #${i + 1} (φ=${phi.toFixed(2)})`, 144, false, (ctx) => {
          ctx.strokeStyle = 'rgba(37,99,235,0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(10, 92);
          ctx.lineTo(134, 92);
          ctx.stroke();
          renderPet2D(ctx, renderSnap, PET_PACKS['black-cat'], {
            clear: false,
            surfaceTheme: 'light',
            showHotspotAnchor: false,
          });
        }),
      );
    }
    stage.append(row1);

    // Row 2: 8 consecutive hop frames of lop-bunny spanning 1 clean bound cycle (0 -> 2π)
    const row2 = makeRow(8);
    const hopCtrl = new PetController({ activePetId: 'lop-bunny', mode: 'companion', size: 'M' });
    hopCtrl.setPointer(100, 200, 1000);
    let hopSnap = hopCtrl.step(1016);
    for (let f = 1; f <= 18; f += 1) {
      hopCtrl.setPointer(100 + f * 7, 200, 1000 + f * 16);
      hopSnap = hopCtrl.step(1000 + f * 16);
    }
    for (let i = 0; i < 8; i += 1) {
      const phi = (i / 8) * Math.PI * 2;
      const earWave = Math.sin(phi - 0.6) * 0.72;
      const renderSnap: PetRenderSnapshot = {
        ...hopSnap,
        localPetX: CANVAS_LOGICAL_SIZE / 2,
        localPetY: CANVAS_LOGICAL_SIZE / 2 + 4,
        heading: 0.08,
        headYaw: 0.16,
        gaitPhase: phi,
        moveBlend: 0.95,
        runBlend: 0.35,
        earSpring: earWave,
        earSpring2: Math.sin(phi - 1.1) * 0.95,
        scale: 1.46,
      };
      row2.append(
        createCaptureCard(`Hop #${i + 1}`, 144, true, (ctx) => {
          ctx.strokeStyle = 'rgba(96,165,250,0.26)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(10, 94);
          ctx.lineTo(134, 94);
          ctx.stroke();
          renderPet2D(ctx, renderSnap, PET_PACKS['lop-bunny'], {
            clear: false,
            surfaceTheme: 'dark',
            showHotspotAnchor: false,
          });
        }),
      );
    }
    stage.append(row2);

    // Row 3: 8 turning angles 0° -> 45° -> 90° -> 135° -> 180° -> 225° -> 270° -> 315° on Red Fox
    const row3 = makeRow(8);
    const anglesDeg = [0, 45, 90, 135, 180, 225, 270, 315] as const;
    const foxPack: PetPack = PET_PACKS['red-fox'];
    for (const deg of anglesDeg) {
      const rad = (deg * Math.PI) / 180;
      const turnCtrl = new PetController({ activePetId: foxPack.id, mode: 'companion', size: 'M' });
      turnCtrl.setPointer(200, 200, 1000);
      turnCtrl.snapPoseForCapture(rad, rad + 0.14);
      const snap = turnCtrl.step(1016);
      const renderSnap: PetRenderSnapshot = {
        ...snap,
        localPetX: CANVAS_LOGICAL_SIZE / 2,
        localPetY: CANVAS_LOGICAL_SIZE / 2 + 3,
        localHotspotX: CANVAS_LOGICAL_SIZE / 2 + Math.cos(rad) * 42,
        localHotspotY: CANVAS_LOGICAL_SIZE / 2 + Math.sin(rad) * 42,
        heading: rad,
        headYaw: rad + 0.14,
        gaitPhase: 1.1,
        moveBlend: 0.72,
        scale: 1.45,
      };
      row3.append(
        createCaptureCard(`Turn ${deg}°`, 144, false, (ctx) => {
          renderPet2D(ctx, renderSnap, foxPack, { surfaceTheme: 'light', showHotspotAnchor: false });
        }),
      );
    }
    stage.append(row3);
  } else if (mode === 'click') {
    const h = document.createElement('h1');
    h.className = 'capture-title';
    h.innerHTML =
      'catcursor — Sheet 3: Deterministic Click Sequence & All Semantic States <span>Row 1: Pixel-Locked Click t=0..120ms + Up · Row 2: All Semantic Forms & Lifecycle</span>';
    stage.append(h);

    const makeRow = (cols: number): HTMLElement => {
      const g = document.createElement('div');
      g.className = 'capture-sheet-grid';
      g.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      g.style.marginBottom = '12px';
      return g;
    };

    // Row 1: Pointer hover -> pointerdown t=0, 40, 80, 120ms -> pointerup (avatar mode showing exact reticle alignment!)
    const row1 = makeRow(6);
    const clickCtrl = new PetController({ activePetId: 'black-cat', mode: 'avatar', size: 'L' });
    const hx = 240;
    const hy = 240;
    clickCtrl.setPointer(hx, hy, 1000);
    clickCtrl.setCursorSemantic('pointer');
    for (let t = 1016; t <= 1450; t += 16) {
      clickCtrl.step(t);
    }

    const clickFrames: { label: string; snap: PetRenderSnapshot }[] = [];
    clickFrames.push({ label: 'Hover (pointer)', snap: clickCtrl.step(1466) });

    // Frame-0 pointerdown!
    clickCtrl.pointerDown(hx, hy, 1500, 0);
    clickFrames.push({ label: 'Down t=0ms', snap: clickCtrl.step(1501) });
    clickFrames.push({ label: 'Hold t=40ms', snap: clickCtrl.step(1540) });
    clickFrames.push({ label: 'Hold t=80ms', snap: clickCtrl.step(1580) });
    clickFrames.push({ label: 'Hold t=120ms', snap: clickCtrl.step(1620) });

    clickCtrl.pointerUp(hx, hy, 1640, 0);
    clickFrames.push({ label: 'Up + Rebound', snap: clickCtrl.step(1656) });

    for (const item of clickFrames) {
      row1.append(
        createCaptureCard(item.label, 176, false, (ctx) => {
          // Crosshair target axes centered at exact localHotspotX/Y to prove 0px drift!
          const tx = item.snap.localHotspotX;
          const ty = item.snap.localHotspotY;
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.38)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(tx - 18, ty);
          ctx.lineTo(tx + 18, ty);
          ctx.moveTo(tx, ty - 18);
          ctx.lineTo(tx, ty + 18);
          ctx.stroke();

          renderPet2D(ctx, item.snap, PET_PACKS['black-cat'], {
            clear: false,
            surfaceTheme: 'light',
            showHotspotAnchor: true,
          });
        }),
      );
    }
    stage.append(row1);

    // Row 2: Semantic & Lifecycle showcase across species
    const stateSpecs: readonly {
      readonly label: string;
      readonly petId: keyof typeof PET_PACKS;
      readonly semantic: CursorSemantic;
      readonly resizeAxis?: ResizeAxis;
      readonly phase?: 'sitting' | 'sleeping' | 'tumbling';
      readonly dark?: boolean;
    }[] = [
      { label: 'text (Smart Yield)', petId: 'orange-tabby', semantic: 'text' },
      { label: 'wait (spin)', petId: 'shiba-corgi', semantic: 'wait' },
      { label: 'grabbing (cling)', petId: 'black-cat', semantic: 'grabbing' },
      { label: 'resize (diag)', petId: 'red-fox', semantic: 'resize', resizeAxis: 'diag-nwse' },
      { label: 'not-allowed', petId: 'black-cat', semantic: 'not-allowed', dark: true },
      { label: 'crosshair (25%)', petId: 'lop-bunny', semantic: 'crosshair', dark: true },
      { label: 'sit (20s idle)', petId: 'shiba-corgi', semantic: 'default', phase: 'sitting' },
      { label: 'sleep (60s Zzz)', petId: 'capybara', semantic: 'default', phase: 'sleeping', dark: true },
    ];

    const row2 = makeRow(8);
    for (const spec of stateSpecs) {
      const c = new PetController({ activePetId: spec.petId, mode: 'companion', size: 'M' });
      c.setPointer(240, 240, 1000);
      c.setCursorSemantic(spec.semantic, spec.resizeAxis);
      if (spec.phase) {
        c.forceIdlePhase(spec.phase, 1000);
      }
      let s = c.step(1016);
      for (let t = 1032; t <= 1650; t += 16) {
        s = c.step(t);
      }
      const outSnap: PetRenderSnapshot = {
        ...s,
        localPetX: CANVAS_LOGICAL_SIZE / 2,
        localPetY: CANVAS_LOGICAL_SIZE / 2 + 2,
        heading: 0.25,
        headYaw: 0.32,
        scale: s.scale * 1.38,
      };
      row2.append(
        createCaptureCard(spec.label, 144, Boolean(spec.dark), (ctx) => {
          renderPet2D(ctx, outSnap, PET_PACKS[spec.petId], {
            surfaceTheme: spec.dark ? 'dark' : 'light',
            showHotspotAnchor: false,
          });
        }),
      );
    }
    stage.append(row2);
  }

  (window as unknown as Record<string, unknown>)['__CATCURSOR_READY__'] = true;
}

function bootstrap(): void {
  const params = new URLSearchParams(window.location.search);
  const captureMode = params.get('capture');
  if (captureMode) {
    renderCaptureSheet(captureMode);
    return;
  }

  const initial = loadSavedSettings();
  const controller = new PetController(initial);

  // Optional theme override via URL ?theme=dark|light for screenshot checks
  const urlTheme = params.get('theme');

  const overlayCanvas = requireElement<HTMLCanvasElement>('pet-overlay');
  const hotspotReticle = requireElement<HTMLElement>('hotspot-reticle');
  let overlayCtx = setupCanvasDpr(overlayCanvas, CANVAS_LOGICAL_SIZE);

  window.addEventListener('resize', () => {
    overlayCtx = setupCanvasDpr(overlayCanvas, CANVAS_LOGICAL_SIZE);
  });

  // UI elements
  const trayPanel = requireElement<HTMLElement>('tray-panel');
  const trayToggle = requireElement<HTMLButtonElement>('tray-toggle');
  const trayClose = requireElement<HTMLButtonElement>('tray-close');
  const petWheel = requireElement<HTMLElement>('pet-wheel');
  const themeToggle = requireElement<HTMLButtonElement>('theme-toggle');
  const themeLabel = requireElement<HTMLElement>('theme-label');
  const hudToggle = requireElement<HTMLButtonElement>('hud-toggle');
  const hudState = requireElement<HTMLElement>('hud-state');
  const perfHud = requireElement<HTMLElement>('perf-hud');
  const panicBtn = requireElement<HTMLButtonElement>('panic-btn');
  const panicLabel = requireElement<HTMLElement>('panic-label');
  const stiffnessRange = requireElement<HTMLInputElement>('stiffness-range');
  const stiffnessVal = requireElement<HTMLElement>('stiffness-val');
  const yieldText = requireElement<HTMLInputElement>('yield-text');
  const yieldCrosshair = requireElement<HTMLInputElement>('yield-crosshair');
  const yieldRapid = requireElement<HTMLInputElement>('yield-rapid');
  const exportBtn = requireElement<HTMLButtonElement>('export-json');
  const importBtn = requireElement<HTMLButtonElement>('import-json');
  const resetBtn = requireElement<HTMLButtonElement>('reset-settings');
  const configBox = requireElement<HTMLTextAreaElement>('config-json-box');
  const configFeedback = requireElement<HTMLElement>('config-feedback');

  // Live strip & HUD elements
  const stripPet = requireElement<HTMLElement>('strip-pet');
  const stripSemantic = requireElement<HTMLElement>('strip-semantic');
  const stripPhase = requireElement<HTMLElement>('strip-phase');
  const stripClick = requireElement<HTMLElement>('strip-click');
  const stripYield = requireElement<HTMLElement>('strip-yield');
  const hudFps = requireElement<HTMLElement>('hud-fps');
  const hudTarget = requireElement<HTMLElement>('hud-target');
  const hudMs = requireElement<HTMLElement>('hud-ms');

  // Precision Lab elements
  const labDelta = requireElement<HTMLElement>('lab-delta');
  const labLatency = requireElement<HTMLElement>('lab-latency');
  const labHits = requireElement<HTMLElement>('lab-hits');
  const labDbl = requireElement<HTMLElement>('lab-dbl');
  const microDeck = requireElement<HTMLElement>('micro-target-deck');
  const rapidDblBtn = requireElement<HTMLButtonElement>('rapid-dbl-btn');
  const rapidTapCount = requireElement<HTMLElement>('rapid-tap-count');
  const latchDragHandle = requireElement<HTMLElement>('latch-drag-handle');
  const latchState = requireElement<HTMLElement>('latch-state');
  const bullseyePad = requireElement<HTMLElement>('bullseye-pad');
  const bullseyeReadout = requireElement<HTMLElement>('bullseye-readout');
  const bullseyeHitDot = requireElement<HTMLElement>('bullseye-hit-dot');
  const charSelectInput = requireElement<HTMLInputElement>('char-select-input');
  const charSelReadout = requireElement<HTMLElement>('char-sel-readout');

  let isDraggingCard = false;
  let activeResizeAxis: ResizeAxis | null = null;
  let isSimulatedWait = false;
  let hudVisible = true;

  // Synchronous pixel-locked anchor coordinates (0px spring lag!)
  let syncHotspotX = window.innerWidth * 0.45;
  let syncHotspotY = 220;
  let pulseTimer: number | null = null;

  function syncHotspotLayer(x: number, y: number): void {
    syncHotspotX = x;
    syncHotspotY = y;
    hotspotReticle.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  function triggerReticlePulse(): void {
    hotspotReticle.classList.remove('pulse-active');
    // Force reflow so rapid double-clicks re-trigger pulse on frame 0
    void hotspotReticle.offsetWidth;
    hotspotReticle.classList.add('pulse-active');
    if (pulseTimer !== null) {
      window.clearTimeout(pulseTimer);
    }
    pulseTimer = window.setTimeout(() => {
      hotspotReticle.classList.remove('pulse-active');
    }, 170);
  }

  function applySettingsToDom(settings: UserSettings): void {
    saveSettings(settings);
    const root = document.documentElement;
    root.classList.toggle('catcursor-avatar-mode', settings.mode === 'avatar' && !settings.hidden);
    root.classList.toggle('catcursor-yield-native-text', settings.smartYield.yieldOnText);
    root.classList.toggle('catcursor-yield-native-crosshair', settings.smartYield.yieldOnCrosshair);

    syncActivePetTile(petWheel, settings.activePetId);

    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
      btn.classList.toggle('active', btn.dataset['mode'] === settings.mode);
    }
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-size]')) {
      btn.classList.toggle('active', btn.dataset['size'] === settings.size);
    }

    stiffnessRange.value = String(settings.stiffness);
    stiffnessVal.textContent = `${settings.stiffness.toFixed(2)}×`;
    yieldText.checked = settings.smartYield.yieldOnText;
    yieldCrosshair.checked = settings.smartYield.yieldOnCrosshair;
    yieldRapid.checked = settings.smartYield.yieldOnRapidMotion;

    panicLabel.textContent = settings.hidden ? 'Show Pet' : 'Hide Pet';
    overlayCanvas.style.display = settings.hidden ? 'none' : 'block';
    hotspotReticle.style.display = settings.hidden ? 'none' : 'block';

    const pack = controller.getPetPack();
    stripPet.textContent = `${pack.localizedName.zh} ${pack.localizedName.en}`;
  }

  function applyTheme(theme: 'light' | 'dark'): void {
    document.documentElement.dataset['theme'] = theme;
    themeLabel.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    renderPetThumbnails(petWheel, controller, (petId) => {
      applySettingsToDom(controller.updateSettings({ activePetId: petId }));
    });
  }

  const initialTheme: 'light' | 'dark' =
    urlTheme === 'dark' || urlTheme === 'light'
      ? urlTheme
      : initial.surfaceTheme === 'dark'
        ? 'dark'
        : initial.surfaceTheme === 'light'
          ? 'light'
          : window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
  applyTheme(initialTheme);
  applySettingsToDom(controller.getSettings());

  // Topbar & Tray Controls
  themeToggle.addEventListener('click', () => {
    const next: 'light' | 'dark' = getActiveTheme() === 'dark' ? 'light' : 'dark';
    applySettingsToDom(controller.updateSettings({ surfaceTheme: next }));
    applyTheme(next);
  });

  hudToggle.addEventListener('click', () => {
    hudVisible = !hudVisible;
    hudState.textContent = hudVisible ? 'ON' : 'OFF';
    perfHud.classList.toggle('hidden', !hudVisible);
  });

  const toggleTray = (): void => {
    const collapsed = trayPanel.classList.toggle('collapsed');
    document.body.classList.toggle('tray-collapsed', collapsed);
    trayToggle.setAttribute('aria-expanded', String(!collapsed));
  };
  trayToggle.addEventListener('click', toggleTray);
  trayClose.addEventListener('click', toggleTray);

  const togglePanic = (): void => {
    controller.toggleHidden();
    applySettingsToDom(controller.getSettings());
  };
  panicBtn.addEventListener('click', togglePanic);

  window.addEventListener('keydown', (event) => {
    if (isPanicHotkeyEvent(event)) {
      event.preventDefault();
      togglePanic();
    }
  });

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset['mode'];
      if (mode === 'companion' || mode === 'avatar') {
        applySettingsToDom(controller.updateSettings({ mode: mode as PetMode }));
      }
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-size]')) {
    btn.addEventListener('click', () => {
      const size = btn.dataset['size'];
      if (size === 'S' || size === 'M' || size === 'L') {
        applySettingsToDom(controller.updateSettings({ size: size as PetSize }));
      }
    });
  }

  stiffnessRange.addEventListener('input', () => {
    const val = Number(stiffnessRange.value);
    applySettingsToDom(controller.updateSettings({ stiffness: val }));
  });

  const syncYieldToggles = (): void => {
    applySettingsToDom(
      controller.updateSettings({
        smartYield: {
          ...controller.getSettings().smartYield,
          yieldOnText: yieldText.checked,
          yieldOnCrosshair: yieldCrosshair.checked,
          yieldOnRapidMotion: yieldRapid.checked,
        },
      }),
    );
  };
  yieldText.addEventListener('change', syncYieldToggles);
  yieldCrosshair.addEventListener('change', syncYieldToggles);
  yieldRapid.addEventListener('change', syncYieldToggles);

  exportBtn.addEventListener('click', () => {
    const json = serializeUserSettings(controller.getSettings());
    configBox.hidden = false;
    configBox.value = json;
    configBox.select();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).catch(() => undefined);
    }
    configFeedback.textContent = 'Exported UserSettings JSON (also copied if permitted).';
  });

  importBtn.addEventListener('click', () => {
    if (configBox.hidden) {
      configBox.hidden = false;
      configBox.value = serializeUserSettings(controller.getSettings());
      configFeedback.textContent = 'Paste JSON above and click Import JSON again.';
      return;
    }
    try {
      const parsed = parseUserSettings(JSON.parse(configBox.value));
      applySettingsToDom(controller.updateSettings(parsed));
      configFeedback.textContent = 'Imported and applied settings cleanly.';
    } catch {
      configFeedback.textContent = 'Invalid JSON — please check syntax.';
    }
  });

  resetBtn.addEventListener('click', () => {
    applySettingsToDom(controller.updateSettings(DEFAULT_USER_SETTINGS));
    configFeedback.textContent = 'Restored default settings.';
  });

  // --- Deterministic Click Precision Lab ---
  let microHits = 0;
  let microAttempts = 0;
  microDeck.addEventListener('pointerdown', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    microAttempts += 1;
    const microBtn = target.closest<HTMLButtonElement>('[data-micro-btn]');
    if (microBtn) {
      microHits += 1;
      microBtn.classList.add('hit-flash');
      window.setTimeout(() => microBtn.classList.remove('hit-flash'), 180);
    }
    labHits.textContent = `${microHits} / ${microAttempts}`;
  });

  let rapidTaps = 0;
  let dblCount = 0;
  let lastTapMs = 0;
  rapidDblBtn.addEventListener('pointerdown', () => {
    const now = performance.now();
    rapidTaps += 1;
    rapidTapCount.textContent = String(rapidTaps);
    if (now - lastTapMs <= 320) {
      dblCount += 1;
      labDbl.textContent = String(dblCount);
    }
    lastTapMs = now;
  });

  // Drag-latch test handle (>4px locks grabbing deterministically)
  latchDragHandle.addEventListener('pointerdown', (e) => {
    latchDragHandle.setPointerCapture(e.pointerId);
    latchDragHandle.classList.add('dragging');
    latchState.textContent = 'down';
    const startX = e.clientX;
    const startY = e.clientY;
    const onMove = (ev: PointerEvent): void => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (dist > 4) {
        isDraggingCard = true;
        latchState.textContent = `latched (${Math.round(dist)}px)`;
        controller.setCursorSemantic('grabbing');
      }
    };
    const onEnd = (): void => {
      isDraggingCard = false;
      latchDragHandle.classList.remove('dragging');
      latchState.textContent = 'idle';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  });

  // Pixel-precision bullseye pad
  bullseyePad.addEventListener('pointerdown', (e) => {
    const rect = bullseyePad.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const errCenter = Math.hypot(clickX - centerX, clickY - centerY);
    const anchorDx = Math.abs(e.clientX - syncHotspotX);
    const anchorDy = Math.abs(e.clientY - syncHotspotY);

    bullseyeHitDot.hidden = false;
    bullseyeHitDot.style.left = `${clickX}px`;
    bullseyeHitDot.style.top = `${clickY}px`;

    labDelta.textContent = `${anchorDx.toFixed(1)}px, ${anchorDy.toFixed(1)}px`;
    bullseyeReadout.textContent = `Anchor Δ=(${anchorDx.toFixed(1)}, ${anchorDy.toFixed(1)})px · Bullseye r=${errCenter.toFixed(1)}px`;
  });

  // Character-level selection box
  const updateCharSel = (): void => {
    const start = charSelectInput.selectionStart ?? 0;
    const end = charSelectInput.selectionEnd ?? 0;
    if (start === end) {
      charSelReadout.textContent = `Caret at col ${start}`;
    } else {
      const slice = charSelectInput.value.slice(start, end);
      charSelReadout.textContent = `Selected [${start}:${end}] "${slice}"`;
    }
  };
  charSelectInput.addEventListener('select', updateCharSel);
  charSelectInput.addEventListener('click', updateCharSel);
  charSelectInput.addEventListener('keyup', updateCharSel);

  // --- Interactive Playground Zones ---

  // 1. Pointer swat counter & random pet
  let swatCount = 0;
  const swatCountEl = requireElement<HTMLElement>('swat-count');
  requireElement<HTMLButtonElement>('swat-target-1').addEventListener('click', () => {
    swatCount += 1;
    swatCountEl.textContent = String(swatCount);
  });
  requireElement<HTMLButtonElement>('swat-target-2').addEventListener('click', () => {
    const currentId = controller.getSettings().activePetId;
    const candidates = PET_PACK_LIST.filter((p) => p.id !== currentId);
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) {
      applySettingsToDom(controller.updateSettings({ activePetId: pick.id }));
    }
  });

  // 3. Draggable cards (grab / grabbing)
  const dragArena = requireElement<HTMLElement>('drag-arena');
  for (const card of dragArena.querySelectorAll<HTMLElement>('[data-drag-card]')) {
    let startPointerX = 0;
    let startPointerY = 0;
    let startLeft = 0;
    let startTop = 0;

    card.addEventListener('pointerdown', (e) => {
      isDraggingCard = true;
      card.classList.add('dragging');
      card.setPointerCapture(e.pointerId);
      startPointerX = e.clientX;
      startPointerY = e.clientY;
      startLeft = card.offsetLeft;
      startTop = card.offsetTop;
      controller.setCursorSemantic('grabbing');
    });

    card.addEventListener('pointermove', (e) => {
      if (!isDraggingCard || !card.classList.contains('dragging')) return;
      const maxX = dragArena.clientWidth - card.offsetWidth - 8;
      const maxY = dragArena.clientHeight - card.offsetHeight - 8;
      const nextLeft = Math.max(8, Math.min(maxX, startLeft + (e.clientX - startPointerX)));
      const nextTop = Math.max(8, Math.min(maxY, startTop + (e.clientY - startPointerY)));
      card.style.left = `${nextLeft}px`;
      card.style.top = `${nextTop}px`;
    });

    const endDrag = (): void => {
      isDraggingCard = false;
      card.classList.remove('dragging');
      controller.setCursorSemantic('grab');
    };
    card.addEventListener('pointerup', endDrag);
    card.addEventListener('pointercancel', endDrag);
  }

  // 4. Resizable box (ew / ns / nwse / nesw)
  const resizableBox = requireElement<HTMLElement>('resizable-box');
  const resizeDim = requireElement<HTMLElement>('resize-dim');
  for (const handle of resizableBox.querySelectorAll<HTMLElement>('[data-resize]')) {
    const axis = handle.dataset['resize'] as ResizeAxis;
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      activeResizeAxis = axis;
      handle.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = resizableBox.offsetWidth;
      const startH = resizableBox.offsetHeight;

      const onMove = (ev: PointerEvent): void => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        let nextW = startW;
        let nextH = startH;
        if (axis === 'horizontal' || axis === 'diag-nwse' || axis === 'diag-nesw') {
          nextW = Math.max(130, Math.min(340, startW + dx));
        }
        if (axis === 'vertical' || axis === 'diag-nwse') {
          nextH = Math.max(76, Math.min(180, startH + dy));
        } else if (axis === 'diag-nesw') {
          nextH = Math.max(76, Math.min(180, startH - dy));
        }
        resizableBox.style.width = `${Math.round(nextW)}px`;
        resizableBox.style.height = `${Math.round(nextH)}px`;
        resizeDim.textContent = `${Math.round(nextW)} × ${Math.round(nextH)} px`;
      };

      const onUp = (): void => {
        activeResizeAxis = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  // 5. Simulated wait button
  const waitBtn = requireElement<HTMLButtonElement>('wait-sim-btn');
  waitBtn.addEventListener('click', () => {
    if (isSimulatedWait) return;
    isSimulatedWait = true;
    waitBtn.textContent = 'Loading... (wait cursor)';
    waitBtn.classList.add('wait-active');
    document.body.classList.add('wait-active');
    controller.setCursorSemantic('wait');
    window.setTimeout(() => {
      isSimulatedWait = false;
      waitBtn.textContent = 'Simulate 3s Loading';
      waitBtn.classList.remove('wait-active');
      document.body.classList.remove('wait-active');
      controller.setCursorSemantic('default');
    }, 3000);
  });

  // 7. Precision Crosshair Pad
  const crosshairPad = requireElement<HTMLElement>('crosshair-pad');
  const crosshairReadout = requireElement<HTMLElement>('crosshair-readout');
  const crosshairMarker = requireElement<HTMLElement>('crosshair-marker');
  crosshairPad.addEventListener('pointermove', (e) => {
    const rect = crosshairPad.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    crosshairReadout.textContent = `X: ${String(x).padStart(3, '0')} · Y: ${String(y).padStart(3, '0')}`;
  });
  crosshairPad.addEventListener('click', (e) => {
    const rect = crosshairPad.getBoundingClientRect();
    crosshairMarker.hidden = false;
    crosshairMarker.style.left = `${e.clientX - rect.left}px`;
    crosshairMarker.style.top = `${e.clientY - rect.top}px`;
  });

  // 8. Lifecycle & tumble previews
  requireElement<HTMLButtonElement>('preview-tumble').addEventListener('click', () => {
    controller.triggerTumble(performance.now());
  });
  requireElement<HTMLButtonElement>('preview-sit').addEventListener('click', () => {
    controller.forceIdlePhase('sitting', performance.now());
  });
  requireElement<HTMLButtonElement>('preview-sleep').addEventListener('click', () => {
    controller.forceIdlePhase('sleeping', performance.now());
  });
  requireElement<HTMLButtonElement>('preview-wake').addEventListener('click', () => {
    controller.forceIdlePhase('active', performance.now());
  });

  // --- Global Pointer & Semantic Cursor Detection ---
  function detectSemanticUnderTarget(target: EventTarget | null): void {
    let semantic: CursorSemantic = 'default';
    let axis: ResizeAxis | undefined;

    if (isSimulatedWait) {
      semantic = 'wait';
    } else if (isDraggingCard) {
      semantic = 'grabbing';
    } else if (activeResizeAxis) {
      semantic = 'resize';
      axis = activeResizeAxis;
    } else if (target instanceof Element) {
      const resizeEl = target.closest<HTMLElement>('[data-resize]');
      if (resizeEl) {
        semantic = 'resize';
        axis = resizeEl.dataset['resize'] as ResizeAxis;
      } else if (target.closest('.crosshair-pad')) {
        semantic = 'crosshair';
      } else if (target.closest('.locked-btn')) {
        semantic = 'not-allowed';
      } else if (target.closest('.progress-hover-chip')) {
        semantic = 'wait';
      } else if (target.closest('[data-drag-card], .latch-drag-handle')) {
        semantic = isDraggingCard ? 'grabbing' : 'grab';
      } else if (target.closest('textarea, input[type="text"], [contenteditable="true"]')) {
        semantic = 'text';
      } else if (target.closest('button, a, label.toggle-item, input[type="range"], .bullseye-pad')) {
        semantic = 'pointer';
      } else {
        const computed = window.getComputedStyle(target).cursor;
        const mapped = mapCssCursorToSemantic(computed, isDraggingCard);
        semantic = mapped.semantic;
        axis = mapped.resizeAxis;
      }
    }

    controller.setCursorSemantic(semantic, axis);

    // Yield custom avatar reticle when Smart Yield restores native text/crosshair cursor
    const settings = controller.getSettings();
    const yieldNative =
      (semantic === 'text' && settings.smartYield.yieldOnText) ||
      (semantic === 'crosshair' && settings.smartYield.yieldOnCrosshair);
    hotspotReticle.classList.toggle('yield-native', yieldNative);
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      syncHotspotLayer(e.clientX, e.clientY);
      controller.setPointer(e.clientX, e.clientY, performance.now());
      detectSemanticUnderTarget(e.target);
    },
    { passive: true },
  );

  window.addEventListener(
    'pointerdown',
    (e) => {
      const tStart = performance.now();
      syncHotspotLayer(e.clientX, e.clientY);
      if (e.button === 0) {
        hotspotReticle.classList.add('pressed');
        triggerReticlePulse();
        controller.pointerDown(e.clientX, e.clientY, tStart, e.button);

        // Render frame-0 immediately on pointerdown for true 0ms press-to-visual contact latch!
        if (!controller.getSettings().hidden) {
          const snap = controller.step(tStart);
          overlayCanvas.style.transform = `translate3d(${snap.overlayOriginX.toFixed(1)}px, ${snap.overlayOriginY.toFixed(1)}px, 0)`;
          renderPet2D(overlayCtx, snap, controller.getPetPack(), {
            surfaceTheme: getActiveTheme(),
            showHotspotAnchor: false,
          });
        }
        const latencyMs = Math.max(0, performance.now() - tStart);
        labLatency.textContent = `${latencyMs.toFixed(1)}ms`;
        labDelta.textContent = '0.0px, 0.0px';
      }
      detectSemanticUnderTarget(e.target);
    },
    { passive: true },
  );

  const handlePointerRelease = (e: PointerEvent): void => {
    syncHotspotLayer(e.clientX, e.clientY);
    hotspotReticle.classList.remove('pressed');
    controller.pointerUp(e.clientX, e.clientY, performance.now(), e.button);
    detectSemanticUnderTarget(e.target);
  };
  window.addEventListener('pointerup', handlePointerRelease, { passive: true });
  window.addEventListener('pointercancel', handlePointerRelease, { passive: true });

  // Initialize pet cleanly in open space right of hero status strip facing 3/4 forward
  const initX = Math.min(window.innerWidth - 440, 860);
  const initY = 178;
  syncHotspotLayer(initX, initY);
  controller.setPointer(initX - 42, initY - 12, performance.now() - 80);
  controller.setPointer(initX, initY, performance.now());
  controller.snapPoseForCapture(0.24, 0.32);

  // --- Adaptive FPS Animation Loop ---
  let framesInSecond = 0;
  let fpsWindowStart = performance.now();
  let lastMeasuredFps = 0;
  let lastRenderDurationMs = 0;
  let lastHudSyncMs = 0;

  function frame(now: number): void {
    window.requestAnimationFrame(frame);

    if (document.hidden || controller.getSettings().hidden) {
      return;
    }
    if (!controller.shouldRender(now)) {
      return;
    }

    const t0 = performance.now();
    const snapshot = controller.step(now);
    overlayCanvas.style.transform = `translate3d(${snapshot.overlayOriginX.toFixed(1)}px, ${snapshot.overlayOriginY.toFixed(1)}px, 0)`;
    renderPet2D(overlayCtx, snapshot, controller.getPetPack(), {
      surfaceTheme: getActiveTheme(),
      showHotspotAnchor: false,
    });
    lastRenderDurationMs = performance.now() - t0;

    framesInSecond += 1;
    if (now - fpsWindowStart >= 500) {
      lastMeasuredFps = Math.round((framesInSecond * 1000) / (now - fpsWindowStart));
      framesInSecond = 0;
      fpsWindowStart = now;
    }

    if (now - lastHudSyncMs >= 110) {
      lastHudSyncMs = now;
      stripSemantic.textContent = snapshot.semantic;
      stripPhase.textContent = snapshot.phase;
      stripClick.textContent = snapshot.dragLatched
        ? 'drag-latched'
        : snapshot.isPointerDown
          ? 'down (latched)'
          : snapshot.doubleClickAccent > 0.1
            ? 'double-tap'
            : 'idle';
      stripYield.textContent = snapshot.yieldActive ? 'YIELDING' : 'standby';
      hudFps.textContent = String(lastMeasuredFps);
      hudTarget.textContent = String(snapshot.targetFps);
      hudMs.textContent = lastRenderDurationMs.toFixed(2);
    }
  }

  window.requestAnimationFrame(frame);
}

bootstrap();
