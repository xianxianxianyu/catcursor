import {
  CANVAS_LOGICAL_SIZE,
  DEFAULT_USER_SETTINGS,
  PET_PACK_LIST,
  PetController,
  isPanicHotkeyEvent,
  mapCssCursorToSemantic,
  parseUserSettings,
  renderPet2D,
  serializeUserSettings,
  type PetMode,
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

function renderPetThumbnails(container: HTMLElement, controller: PetController, onSelect: (id: string) => void): void {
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
      const snap = previewCtrl.step(1040);
      renderPet2D(
        ctx,
        {
          ...snap,
          localPetX: CANVAS_LOGICAL_SIZE / 2,
          localPetY: CANVAS_LOGICAL_SIZE / 2 + 4,
          localHotspotX: CANVAS_LOGICAL_SIZE * 0.72,
          localHotspotY: CANVAS_LOGICAL_SIZE * 0.65,
          heading: 0.32,
          scale: 1.52,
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

function bootstrap(): void {
  const initial = loadSavedSettings();
  const controller = new PetController(initial);

  const overlayCanvas = requireElement<HTMLCanvasElement>('pet-overlay');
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
  const stripYield = requireElement<HTMLElement>('strip-yield');
  const hudFps = requireElement<HTMLElement>('hud-fps');
  const hudTarget = requireElement<HTMLElement>('hud-target');
  const hudMs = requireElement<HTMLElement>('hud-ms');

  let isDraggingCard = false;
  let activeResizeAxis: ResizeAxis | null = null;
  let isSimulatedWait = false;
  let hudVisible = true;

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

  // Initial theme & thumbnails
  const initialTheme: 'light' | 'dark' =
    initial.surfaceTheme === 'dark'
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
    if (isSimulatedWait) {
      controller.setCursorSemantic('wait');
      return;
    }
    if (isDraggingCard) {
      controller.setCursorSemantic('grabbing');
      return;
    }
    if (activeResizeAxis) {
      controller.setCursorSemantic('resize', activeResizeAxis);
      return;
    }
    if (!(target instanceof Element)) {
      controller.setCursorSemantic('default');
      return;
    }

    // In avatar mode, computed cursor is 'none', so inspect semantic attributes/tags directly too
    const resizeEl = target.closest<HTMLElement>('[data-resize]');
    if (resizeEl) {
      const axis = resizeEl.dataset['resize'] as ResizeAxis;
      controller.setCursorSemantic('resize', axis);
      return;
    }
    if (target.closest('.crosshair-pad')) {
      controller.setCursorSemantic('crosshair');
      return;
    }
    if (target.closest('.locked-btn')) {
      controller.setCursorSemantic('not-allowed');
      return;
    }
    if (target.closest('.progress-hover-chip')) {
      controller.setCursorSemantic('wait');
      return;
    }
    if (target.closest('[data-drag-card]')) {
      controller.setCursorSemantic(isDraggingCard ? 'grabbing' : 'grab');
      return;
    }
    if (target.closest('textarea, input[type="text"], [contenteditable="true"]')) {
      controller.setCursorSemantic('text');
      return;
    }
    if (target.closest('button, a, label.toggle-item, input[type="range"]')) {
      controller.setCursorSemantic('pointer');
      return;
    }

    const computed = window.getComputedStyle(target).cursor;
    const mapped = mapCssCursorToSemantic(computed, isDraggingCard);
    controller.setCursorSemantic(mapped.semantic, mapped.resizeAxis);
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      controller.setPointer(e.clientX, e.clientY, performance.now());
      detectSemanticUnderTarget(e.target);
    },
    { passive: true },
  );

  window.addEventListener(
    'pointerdown',
    (e) => {
      controller.setPointer(e.clientX, e.clientY, performance.now());
      if (e.button === 0) {
        controller.triggerClick(performance.now());
      }
      detectSemanticUnderTarget(e.target);
    },
    { passive: true },
  );

  // Initialize pet cleanly near top-center so it's visible immediately on load
  controller.setPointer(window.innerWidth * 0.45, 220, performance.now());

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
    });
    lastRenderDurationMs = performance.now() - t0;

    framesInSecond += 1;
    if (now - fpsWindowStart >= 500) {
      lastMeasuredFps = Math.round((framesInSecond * 1000) / (now - fpsWindowStart));
      framesInSecond = 0;
      fpsWindowStart = now;
    }

    if (now - lastHudSyncMs >= 120) {
      lastHudSyncMs = now;
      stripSemantic.textContent = snapshot.semantic;
      stripPhase.textContent = snapshot.phase;
      stripYield.textContent = snapshot.yieldActive ? 'YIELDING' : 'standby';
      hudFps.textContent = String(lastMeasuredFps);
      hudTarget.textContent = String(snapshot.targetFps);
      hudMs.textContent = lastRenderDurationMs.toFixed(2);
    }
  }

  window.requestAnimationFrame(frame);
}

bootstrap();
