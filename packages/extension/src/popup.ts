import {
  CANVAS_LOGICAL_SIZE,
  DEFAULT_USER_SETTINGS,
  PET_PACK_LIST,
  PetController,
  parseUserSettings,
  renderPet2D,
  type PetMode,
  type PetSize,
  type UserSettings,
} from '@catcursor/pet-core';

const SYNC_KEY = 'catcursor_settings_v1';

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function initPopup(): void {
  const enabledToggle = mustGet<HTMLInputElement>('enabled-toggle');
  const petGrid = mustGet<HTMLElement>('pet-grid');
  const stiffnessInput = mustGet<HTMLInputElement>('stiffness-input');
  const stiffnessOut = mustGet<HTMLElement>('stiffness-out');
  const yieldText = mustGet<HTMLInputElement>('yield-text');
  const yieldCrosshair = mustGet<HTMLInputElement>('yield-crosshair');
  const yieldRapid = mustGet<HTMLInputElement>('yield-rapid');

  let settings: UserSettings = DEFAULT_USER_SETTINGS;
  const darkSurface = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

  const persist = (next: UserSettings): void => {
    settings = parseUserSettings(next);
    renderState();
    if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
      chrome.storage.sync.set({ [SYNC_KEY]: settings });
    }
  };

  const renderState = (): void => {
    enabledToggle.checked = !settings.hidden;
    stiffnessInput.value = String(settings.stiffness);
    stiffnessOut.textContent = `${settings.stiffness.toFixed(2)}×`;
    yieldText.checked = settings.smartYield.yieldOnText;
    yieldCrosshair.checked = settings.smartYield.yieldOnCrosshair;
    yieldRapid.checked = settings.smartYield.yieldOnRapidMotion;

    for (const btn of petGrid.querySelectorAll<HTMLButtonElement>('.pet-btn')) {
      btn.classList.toggle('active', btn.dataset['petId'] === settings.activePetId);
    }
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
      btn.classList.toggle('active', btn.dataset['mode'] === settings.mode);
    }
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-size]')) {
      btn.classList.toggle('active', btn.dataset['size'] === settings.size);
    }
  };

  // Build 6 live-rendered pet tiles
  for (const pack of PET_PACK_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pet-btn';
    btn.dataset['petId'] = pack.id;
    btn.title = `${pack.localizedName.zh} (${pack.localizedName.en})`;

    const canvas = document.createElement('canvas');
    const size = 48;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const ratio = size / CANVAS_LOGICAL_SIZE;
      ctx.setTransform(dpr * ratio, 0, 0, dpr * ratio, 0, 0);
      const preview = new PetController({ activePetId: pack.id, size: 'L' });
      preview.setPointer(110, 114, 1000);
      const snap = preview.step(1040);
      renderPet2D(
        ctx,
        {
          ...snap,
          localPetX: CANVAS_LOGICAL_SIZE / 2,
          localPetY: CANVAS_LOGICAL_SIZE / 2 + 4,
          localHotspotX: CANVAS_LOGICAL_SIZE * 0.72,
          localHotspotY: CANVAS_LOGICAL_SIZE * 0.65,
          heading: 0.34,
          scale: 1.5,
        },
        pack,
        { surfaceTheme: darkSurface, showHotspotAnchor: false },
      );
    }

    const span = document.createElement('span');
    span.textContent = pack.localizedName.zh;

    btn.append(canvas, span);
    btn.addEventListener('click', () => persist({ ...settings, activePetId: pack.id }));
    petGrid.append(btn);
  }

  enabledToggle.addEventListener('change', () => {
    persist({ ...settings, hidden: !enabledToggle.checked });
  });

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset['mode'];
      if (mode === 'companion' || mode === 'avatar') {
        persist({ ...settings, mode: mode as PetMode });
      }
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-size]')) {
    btn.addEventListener('click', () => {
      const size = btn.dataset['size'];
      if (size === 'S' || size === 'M' || size === 'L') {
        persist({ ...settings, size: size as PetSize });
      }
    });
  }

  stiffnessInput.addEventListener('input', () => {
    persist({ ...settings, stiffness: Number(stiffnessInput.value) });
  });

  const updateYield = (): void => {
    persist({
      ...settings,
      smartYield: {
        ...settings.smartYield,
        yieldOnText: yieldText.checked,
        yieldOnCrosshair: yieldCrosshair.checked,
        yieldOnRapidMotion: yieldRapid.checked,
      },
    });
  };
  yieldText.addEventListener('change', updateYield);
  yieldCrosshair.addEventListener('change', updateYield);
  yieldRapid.addEventListener('change', updateYield);

  if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
    chrome.storage.sync.get([SYNC_KEY], (items) => {
      settings = parseUserSettings(items?.[SYNC_KEY]);
      renderState();
    });
  } else {
    renderState();
  }
}

initPopup();
