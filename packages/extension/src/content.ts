import {
  CANVAS_LOGICAL_SIZE,
  DEFAULT_USER_SETTINGS,
  PetController,
  isPanicHotkeyEvent,
  mapCssCursorToSemantic,
  parseUserSettings,
  renderPet2D,
  type UserSettings,
} from '@catcursor/pet-core';

const SYNC_KEY = 'catcursor_settings_v1';
const HOST_ID = 'catcursor-mv3-overlay-host';
const AVATAR_STYLE_ID = 'catcursor-mv3-avatar-cursor-style';

function detectPageDarkSurface(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function updateAvatarCursorStyle(enabled: boolean, settings: UserSettings): void {
  let styleEl = document.getElementById(AVATAR_STYLE_ID) as HTMLStyleElement | null;
  if (!enabled) {
    styleEl?.remove();
    return;
  }
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = AVATAR_STYLE_ID;
    (document.head ?? document.documentElement).appendChild(styleEl);
  }
  const textRestore = settings.smartYield.yieldOnText
    ? 'input, textarea, [contenteditable="true"] { cursor: text !important; }'
    : '';
  styleEl.textContent = `
    html, body, a, button, [role="button"] { cursor: none !important; }
    ${textRestore}
  `;
}

function mountExtensionOverlay(): void {
  if (document.getElementById(HOST_ID)) {
    return;
  }

  const controller = new PetController(DEFAULT_USER_SETTINGS);

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText =
    'position:fixed;inset:0;width:0;height:0;pointer-events:none;z-index:2147483647;overflow:visible;';

  const shadow = host.attachShadow({ mode: 'closed' });
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:fixed;top:0;left:0;width:${CANVAS_LOGICAL_SIZE}px;height:${CANVAS_LOGICAL_SIZE}px;pointer-events:none;will-change:transform;transform:translate3d(-999px,-999px,0);`;
  shadow.appendChild(canvas);
  document.documentElement.appendChild(host);

  let ctx = canvas.getContext('2d');
  const configureDpr = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(CANVAS_LOGICAL_SIZE * dpr);
    canvas.height = Math.round(CANVAS_LOGICAL_SIZE * dpr);
    ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  };
  configureDpr();
  window.addEventListener('resize', configureDpr, { passive: true });

  let pointerSeen = false;
  let isPointerDown = false;

  const applySettings = (raw: unknown): void => {
    const parsed = parseUserSettings(raw);
    controller.updateSettings(parsed);
    canvas.style.display = parsed.hidden ? 'none' : 'block';
    updateAvatarCursorStyle(parsed.mode === 'avatar' && !parsed.hidden, parsed);
  };

  // Load initial settings from chrome.storage.sync
  if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
    chrome.storage.sync.get([SYNC_KEY], (items) => {
      if (items && items[SYNC_KEY]) {
        applySettings(items[SYNC_KEY]);
      } else {
        applySettings(DEFAULT_USER_SETTINGS);
      }
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && changes[SYNC_KEY]) {
        applySettings(changes[SYNC_KEY].newValue);
      }
    });
  }

  const updateSemanticFromTarget = (target: EventTarget | null): void => {
    if (!(target instanceof Element)) {
      controller.setCursorSemantic('default');
      return;
    }

    const computed = window.getComputedStyle(target).cursor;
    if (computed && computed !== 'none' && computed !== 'auto') {
      const mapped = mapCssCursorToSemantic(computed, isPointerDown);
      controller.setCursorSemantic(mapped.semantic, mapped.resizeAxis);
      return;
    }

    // Fallback tag detection when avatar mode hides CSS cursor
    if (target.closest('input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]')) {
      controller.setCursorSemantic('text');
    } else if (target.closest('a[href], button, [role="button"], summary')) {
      controller.setCursorSemantic('pointer');
    } else if (target.closest('[disabled], [aria-disabled="true"]')) {
      controller.setCursorSemantic('not-allowed');
    } else {
      controller.setCursorSemantic('default');
    }
  };

  window.addEventListener(
    'pointermove',
    (e) => {
      pointerSeen = true;
      controller.setPointer(e.clientX, e.clientY, performance.now());
      updateSemanticFromTarget(e.target);
    },
    { passive: true },
  );

  window.addEventListener(
    'pointerdown',
    (e) => {
      pointerSeen = true;
      isPointerDown = true;
      controller.setPointer(e.clientX, e.clientY, performance.now());
      if (e.button === 0) {
        controller.triggerClick(performance.now());
      }
      updateSemanticFromTarget(e.target);
    },
    { passive: true },
  );

  window.addEventListener(
    'pointerup',
    () => {
      isPointerDown = false;
    },
    { passive: true },
  );

  window.addEventListener('keydown', (e) => {
    if (isPanicHotkeyEvent(e)) {
      e.preventDefault();
      controller.toggleHidden();
      const updated = controller.getSettings();
      applySettings(updated);
      if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
        chrome.storage.sync.set({ [SYNC_KEY]: updated });
      }
    }
  });

  const frame = (now: number): void => {
    window.requestAnimationFrame(frame);
    if (!pointerSeen || document.hidden || controller.getSettings().hidden || !ctx) {
      return;
    }
    if (!controller.shouldRender(now)) {
      return;
    }
    const snap = controller.step(now);
    canvas.style.transform = `translate3d(${snap.overlayOriginX.toFixed(1)}px, ${snap.overlayOriginY.toFixed(1)}px, 0)`;
    renderPet2D(ctx, snap, controller.getPetPack(), {
      surfaceTheme: detectPageDarkSurface(),
    });
  };

  window.requestAnimationFrame(frame);
}

mountExtensionOverlay();
