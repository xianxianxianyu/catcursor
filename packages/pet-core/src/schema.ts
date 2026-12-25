export const CANVAS_LOGICAL_SIZE = 144;
export const SWAT_DURATION_MS = 110;
export const IDLE_SIT_MS = 20_000;
export const IDLE_SLEEP_MS = 60_000;
export const TUMBLE_DURATION_MS = 950;

export const BITAN_PAUL_ATTRIBUTION = {
  creator: 'Bitan Paul',
  url: 'https://www.behance.net/bitanpaul',
  zh: '本项目创意与视觉原型致敬原创作者 Bitan Paul',
  en: 'Original concept & visual inspiration by Bitan Paul',
} as const;

export const BUILTIN_PET_IDS = [
  'black-cat',
  'orange-tabby',
  'shiba-corgi',
  'lop-bunny',
  'red-fox',
  'capybara',
] as const;

export type BuiltInPetId = (typeof BUILTIN_PET_IDS)[number];

export const CURSOR_SEMANTICS = [
  'default',
  'pointer',
  'text',
  'wait',
  'grab',
  'grabbing',
  'resize',
  'not-allowed',
  'crosshair',
] as const;

export type CursorSemantic = (typeof CURSOR_SEMANTICS)[number];

export type ResizeAxis = 'horizontal' | 'vertical' | 'diag-nesw' | 'diag-nwse';

export type PetMode = 'companion' | 'avatar';

export type PetSize = 'S' | 'M' | 'L';

export const PET_SIZE_SCALES: Record<PetSize, number> = {
  S: 0.78,
  M: 1.0,
  L: 1.24,
};

export type ActivityPhase = 'active' | 'sitting' | 'sleeping' | 'tumbling';

export type PetSpecies = 'cat' | 'dog' | 'bunny' | 'fox' | 'capybara';

export type GaitStyle = 'prowl' | 'trot' | 'hop' | 'lope' | 'waddle';

export type EarStyle = 'pointed' | 'tall-pointed' | 'floppy' | 'rounded-small';

export type TailStyle = 'sleek' | 'curled' | 'pom' | 'bushy' | 'stub';

export type PetMarkings =
  | 'solid'
  | 'tabby-stripes'
  | 'shiba-bib'
  | 'lop-blush'
  | 'fox-socks'
  | 'capy-snout';

export type HeadAccessory = 'none' | 'citrus';

export interface LocalizedText {
  readonly zh: string;
  readonly en: string;
}

export interface PetPalette {
  readonly coat: string;
  readonly coatSecondary: string;
  readonly belly: string;
  readonly accent: string;
  readonly innerEar: string;
  readonly eye: string;
  readonly pupil: string;
  readonly nose: string;
  readonly cheek: string;
  readonly outlineLight: string;
  readonly outlineDark: string;
}

export interface PetProportions {
  readonly bodyLength: number;
  readonly bodyWidth: number;
  readonly bodyHeight: number;
  readonly headRadius: number;
  readonly earLength: number;
  readonly earWidth: number;
  readonly earSpread: number;
  readonly tailLength: number;
  readonly tailThickness: number;
  readonly legLength: number;
  readonly chubbiness: number;
}

export interface PetTraits {
  readonly gait: GaitStyle;
  readonly earStyle: EarStyle;
  readonly tailStyle: TailStyle;
  readonly markings: PetMarkings;
  readonly accessory: HeadAccessory;
  /** 0 = wide alert eyes, 1 = cozy half-lidded capybara eyes */
  readonly eyeSleepiness: number;
  /** Multiplier applied to base spring stiffness */
  readonly defaultStiffness: number;
  /** Multiplier applied to base spring damping */
  readonly defaultDamping: number;
}

export interface PetPack {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly localizedName: LocalizedText;
  readonly tagline: LocalizedText;
  readonly species: PetSpecies;
  readonly palette: PetPalette;
  readonly proportions: PetProportions;
  readonly traits: PetTraits;
}

export type PetPackValidationResult =
  | { readonly ok: true; readonly pack: PetPack }
  | { readonly ok: false; readonly errors: readonly string[] };

export interface SmartYieldConfig {
  readonly yieldOnText: boolean;
  readonly yieldOnCrosshair: boolean;
  readonly yieldOnRapidMotion: boolean;
  readonly rapidMotionThresholdPxPerSec: number;
}

export type SurfaceThemePreference = 'auto' | 'light' | 'dark';

export interface UserSettings {
  readonly schemaVersion: 1;
  readonly activePetId: string;
  readonly mode: PetMode;
  readonly size: PetSize;
  readonly stiffness: number;
  readonly smartYield: SmartYieldConfig;
  readonly panicHotkey: string;
  readonly hidden: boolean;
  readonly hideSystemCursor: boolean;
  readonly reducedMotion: boolean;
  readonly surfaceTheme: SurfaceThemePreference;
}

export const DEFAULT_SMART_YIELD: SmartYieldConfig = {
  yieldOnText: true,
  yieldOnCrosshair: true,
  yieldOnRapidMotion: true,
  rapidMotionThresholdPxPerSec: 1650,
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  schemaVersion: 1,
  activePetId: 'black-cat',
  mode: 'companion',
  size: 'M',
  stiffness: 1.0,
  smartYield: DEFAULT_SMART_YIELD,
  panicHotkey: 'Alt+Shift+P',
  hidden: false,
  hideSystemCursor: false,
  reducedMotion: false,
  surfaceTheme: 'auto',
};

const VALID_SPECIES: ReadonlySet<string> = new Set<PetSpecies>([
  'cat',
  'dog',
  'bunny',
  'fox',
  'capybara',
]);

const VALID_GAITS: ReadonlySet<string> = new Set<GaitStyle>([
  'prowl',
  'trot',
  'hop',
  'lope',
  'waddle',
]);

const VALID_EARS: ReadonlySet<string> = new Set<EarStyle>([
  'pointed',
  'tall-pointed',
  'floppy',
  'rounded-small',
]);

const VALID_TAILS: ReadonlySet<string> = new Set<TailStyle>([
  'sleek',
  'curled',
  'pom',
  'bushy',
  'stub',
]);

const VALID_MARKINGS: ReadonlySet<string> = new Set<PetMarkings>([
  'solid',
  'tabby-stripes',
  'shiba-bib',
  'lop-blush',
  'fox-socks',
  'capy-snout',
]);

const VALID_ACCESSORIES: ReadonlySet<string> = new Set<HeadAccessory>([
  'none',
  'citrus',
]);

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isFiniteRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

export function validatePetPack(input: unknown): PetPackValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: ['PetPack must be a JSON object'] };
  }

  if (input['schemaVersion'] !== 1) {
    errors.push('schemaVersion must equal 1');
  }
  if (typeof input['id'] !== 'string' || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(input['id'])) {
    errors.push('id must be a lowercase kebab-case slug (2-48 chars)');
  }
  if (typeof input['name'] !== 'string' || input['name'].trim().length === 0) {
    errors.push('name must be a non-empty string');
  }

  const localizedName = input['localizedName'];
  if (
    !isRecord(localizedName) ||
    typeof localizedName['zh'] !== 'string' ||
    typeof localizedName['en'] !== 'string'
  ) {
    errors.push('localizedName must contain string fields zh and en');
  }

  const tagline = input['tagline'];
  if (
    !isRecord(tagline) ||
    typeof tagline['zh'] !== 'string' ||
    typeof tagline['en'] !== 'string'
  ) {
    errors.push('tagline must contain string fields zh and en');
  }

  if (typeof input['species'] !== 'string' || !VALID_SPECIES.has(input['species'])) {
    errors.push('species must be one of cat, dog, bunny, fox, capybara');
  }

  const palette = input['palette'];
  const requiredPaletteKeys: readonly (keyof PetPalette)[] = [
    'coat',
    'coatSecondary',
    'belly',
    'accent',
    'innerEar',
    'eye',
    'pupil',
    'nose',
    'cheek',
    'outlineLight',
    'outlineDark',
  ];
  if (!isRecord(palette)) {
    errors.push('palette must be an object');
  } else {
    for (const key of requiredPaletteKeys) {
      if (!isHexColor(palette[key])) {
        errors.push(`palette.${key} must be a valid hex color`);
      }
    }
  }

  const proportions = input['proportions'];
  const requiredProportionKeys: readonly (keyof PetProportions)[] = [
    'bodyLength',
    'bodyWidth',
    'bodyHeight',
    'headRadius',
    'earLength',
    'earWidth',
    'earSpread',
    'tailLength',
    'tailThickness',
    'legLength',
    'chubbiness',
  ];
  if (!isRecord(proportions)) {
    errors.push('proportions must be an object');
  } else {
    for (const key of requiredProportionKeys) {
      if (!isFinitePositive(proportions[key])) {
        errors.push(`proportions.${key} must be a finite positive number`);
      }
    }
  }

  const traits = input['traits'];
  if (!isRecord(traits)) {
    errors.push('traits must be an object');
  } else {
    if (typeof traits['gait'] !== 'string' || !VALID_GAITS.has(traits['gait'])) {
      errors.push('traits.gait is invalid');
    }
    if (typeof traits['earStyle'] !== 'string' || !VALID_EARS.has(traits['earStyle'])) {
      errors.push('traits.earStyle is invalid');
    }
    if (typeof traits['tailStyle'] !== 'string' || !VALID_TAILS.has(traits['tailStyle'])) {
      errors.push('traits.tailStyle is invalid');
    }
    if (typeof traits['markings'] !== 'string' || !VALID_MARKINGS.has(traits['markings'])) {
      errors.push('traits.markings is invalid');
    }
    if (typeof traits['accessory'] !== 'string' || !VALID_ACCESSORIES.has(traits['accessory'])) {
      errors.push('traits.accessory is invalid');
    }
    if (!isFiniteRange(traits['eyeSleepiness'], 0, 1)) {
      errors.push('traits.eyeSleepiness must be in [0, 1]');
    }
    if (!isFiniteRange(traits['defaultStiffness'], 0.3, 2.5)) {
      errors.push('traits.defaultStiffness must be in [0.3, 2.5]');
    }
    if (!isFiniteRange(traits['defaultDamping'], 0.3, 2.5)) {
      errors.push('traits.defaultDamping must be in [0.3, 2.5]');
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    pack: input as unknown as PetPack,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parseUserSettings(input: unknown): UserSettings {
  if (!isRecord(input)) {
    return { ...DEFAULT_USER_SETTINGS, smartYield: { ...DEFAULT_SMART_YIELD } };
  }

  const activePetId =
    typeof input['activePetId'] === 'string' && input['activePetId'].trim().length > 0
      ? input['activePetId'].trim()
      : DEFAULT_USER_SETTINGS.activePetId;

  const mode: PetMode =
    input['mode'] === 'avatar' || input['mode'] === 'companion'
      ? input['mode']
      : DEFAULT_USER_SETTINGS.mode;

  const size: PetSize =
    input['size'] === 'S' || input['size'] === 'M' || input['size'] === 'L'
      ? input['size']
      : DEFAULT_USER_SETTINGS.size;

  const stiffness =
    typeof input['stiffness'] === 'number' && Number.isFinite(input['stiffness'])
      ? clamp(input['stiffness'], 0.4, 2.0)
      : DEFAULT_USER_SETTINGS.stiffness;

  const rawYield = isRecord(input['smartYield']) ? input['smartYield'] : {};
  const smartYield: SmartYieldConfig = {
    yieldOnText:
      typeof rawYield['yieldOnText'] === 'boolean'
        ? rawYield['yieldOnText']
        : DEFAULT_SMART_YIELD.yieldOnText,
    yieldOnCrosshair:
      typeof rawYield['yieldOnCrosshair'] === 'boolean'
        ? rawYield['yieldOnCrosshair']
        : DEFAULT_SMART_YIELD.yieldOnCrosshair,
    yieldOnRapidMotion:
      typeof rawYield['yieldOnRapidMotion'] === 'boolean'
        ? rawYield['yieldOnRapidMotion']
        : DEFAULT_SMART_YIELD.yieldOnRapidMotion,
    rapidMotionThresholdPxPerSec:
      typeof rawYield['rapidMotionThresholdPxPerSec'] === 'number' &&
      Number.isFinite(rawYield['rapidMotionThresholdPxPerSec'])
        ? clamp(rawYield['rapidMotionThresholdPxPerSec'], 600, 4000)
        : DEFAULT_SMART_YIELD.rapidMotionThresholdPxPerSec,
  };

  const panicHotkey =
    typeof input['panicHotkey'] === 'string' && input['panicHotkey'].trim().length > 0
      ? input['panicHotkey'].trim()
      : DEFAULT_USER_SETTINGS.panicHotkey;

  const hidden =
    typeof input['hidden'] === 'boolean' ? input['hidden'] : DEFAULT_USER_SETTINGS.hidden;

  const hideSystemCursor =
    typeof input['hideSystemCursor'] === 'boolean'
      ? input['hideSystemCursor']
      : DEFAULT_USER_SETTINGS.hideSystemCursor;

  const reducedMotion =
    typeof input['reducedMotion'] === 'boolean'
      ? input['reducedMotion']
      : DEFAULT_USER_SETTINGS.reducedMotion;

  const surfaceTheme: SurfaceThemePreference =
    input['surfaceTheme'] === 'light' ||
    input['surfaceTheme'] === 'dark' ||
    input['surfaceTheme'] === 'auto'
      ? input['surfaceTheme']
      : DEFAULT_USER_SETTINGS.surfaceTheme;

  return {
    schemaVersion: 1,
    activePetId,
    mode,
    size,
    stiffness,
    smartYield,
    panicHotkey,
    hidden,
    hideSystemCursor,
    reducedMotion,
    surfaceTheme,
  };
}

export function serializeUserSettings(settings: UserSettings): string {
  return JSON.stringify(parseUserSettings(settings), null, 2);
}

export interface CssCursorMapping {
  readonly semantic: CursorSemantic;
  readonly resizeAxis?: ResizeAxis;
}

export function mapCssCursorToSemantic(
  cssCursor: string,
  isDragging = false,
): CssCursorMapping {
  const normalized = cssCursor.trim().toLowerCase();

  if (normalized === 'grabbing') {
    return { semantic: 'grabbing' };
  }
  if (normalized === 'grab') {
    return { semantic: isDragging ? 'grabbing' : 'grab' };
  }
  if (normalized === 'pointer' || normalized === 'alias' || normalized === 'context-menu') {
    return { semantic: 'pointer' };
  }
  if (normalized === 'text' || normalized === 'vertical-text') {
    return { semantic: 'text' };
  }
  if (normalized === 'wait' || normalized === 'progress') {
    return { semantic: 'wait' };
  }
  if (normalized === 'not-allowed' || normalized === 'no-drop') {
    return { semantic: 'not-allowed' };
  }
  if (normalized === 'crosshair' || normalized === 'cell') {
    return { semantic: 'crosshair' };
  }
  if (
    normalized === 'ew-resize' ||
    normalized === 'e-resize' ||
    normalized === 'w-resize' ||
    normalized === 'col-resize'
  ) {
    return { semantic: 'resize', resizeAxis: 'horizontal' };
  }
  if (
    normalized === 'ns-resize' ||
    normalized === 'n-resize' ||
    normalized === 's-resize' ||
    normalized === 'row-resize'
  ) {
    return { semantic: 'resize', resizeAxis: 'vertical' };
  }
  if (normalized === 'nesw-resize' || normalized === 'ne-resize' || normalized === 'sw-resize') {
    return { semantic: 'resize', resizeAxis: 'diag-nesw' };
  }
  if (normalized === 'nwse-resize' || normalized === 'nw-resize' || normalized === 'se-resize') {
    return { semantic: 'resize', resizeAxis: 'diag-nwse' };
  }
  if (normalized === 'move' || normalized === 'all-scroll') {
    return { semantic: isDragging ? 'grabbing' : 'grab' };
  }

  return { semantic: 'default' };
}

export function isPanicHotkeyEvent(event: {
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly key: string;
  readonly code?: string;
}): boolean {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  return event.code === 'KeyP' || event.key.toLowerCase() === 'p';
}
