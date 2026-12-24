import { Capacitor, registerPlugin } from '@capacitor/core';

export type AccentPresetId =
  | 'espresso'
  | 'black'
  | 'slate'
  | 'cobalt'
  | 'indigo'
  | 'ocean'
  | 'sage'
  | 'forest'
  | 'plum'
  | 'rose'
  | 'crimson'
  | 'amber';

export interface ThemePreferences {
  useWallpaperAccent: boolean;
  accentPreset: AccentPresetId;
}

export interface AccentPalette {
  id: string;
  label: string;
  swatch: string;
  primary: string;
  primaryHover: string;
  brandFrom: string;
  brandTo: string;
  onPrimary: string;
  softLight: string;
  softHoverLight: string;
  textLight: string;
  borderLight: string;
  accentDark: string;
  softDark: string;
  softHoverDark: string;
  borderDark: string;
  darkCanvas: string;
  darkSurface: string;
  darkSurface2: string;
  darkSurface3: string;
  darkHover: string;
  darkBorder: string;
}

interface NativeDynamicPaletteResult {
  supported: boolean;
  colors?: {
    accent1_100?: string;
    accent1_200?: string;
    accent1_300?: string;
    accent1_500?: string;
    accent1_600?: string;
    accent1_700?: string;
    accent1_800?: string;
    accent1_900?: string;
    accent2_100?: string;
    accent2_200?: string;
    accent2_700?: string;
    accent2_800?: string;
    neutral1_10?: string;
    neutral1_50?: string;
    neutral1_800?: string;
    neutral1_900?: string;
    neutral2_700?: string;
    neutral2_800?: string;
  };
}

interface DynamicThemeNativePlugin {
  getPalette(): Promise<NativeDynamicPaletteResult>;
  setSystemBars(options: { backgroundColor: string; dark: boolean }): Promise<void>;
}

const DynamicThemeNative = registerPlugin<DynamicThemeNativePlugin>('DynamicTheme');

const PREFS_KEY = 'my-notes-theme-prefs';

export const DEFAULT_THEME_PREFS: ThemePreferences = {
  useWallpaperAccent: true,
  accentPreset: 'espresso',
};

export const ACCENT_PRESETS: Record<AccentPresetId, AccentPalette> = {
  espresso: {
    id: 'espresso',
    label: 'Brown',
    swatch: '#7A4F30',
    primary: '#6B442A',
    primaryHover: '#583721',
    brandFrom: '#2A1B12',
    brandTo: '#472E1E',
    onPrimary: '#FFFFFF',
    softLight: '#F3EAE1',
    softHoverLight: '#E8DACB',
    textLight: '#6B442A',
    borderLight: '#8B5E3C',
    accentDark: '#E2B488',
    softDark: '#3A2B20',
    softHoverDark: '#493628',
    borderDark: '#E2B488',
    darkCanvas: '#1A1410',
    darkSurface: '#241C16',
    darkSurface2: '#2C221B',
    darkSurface3: '#352920',
    darkHover: '#3E3026',
    darkBorder: '#453629',
  },
  black: {
    id: 'black',
    label: 'Pitch Black',
    swatch: '#000000',
    primary: '#000000',
    primaryHover: '#1A1A1A',
    brandFrom: '#000000',
    brandTo: '#000000',
    onPrimary: '#FFFFFF',
    softLight: '#ECECEC',
    softHoverLight: '#DEDEDE',
    textLight: '#0A0A0A',
    borderLight: '#404040',
    accentDark: '#FFFFFF',
    softDark: '#000000',
    softHoverDark: '#141414',
    borderDark: '#525252',
    darkCanvas: '#000000',
    darkSurface: '#000000',
    darkSurface2: '#000000',
    darkSurface3: '#000000',
    darkHover: '#141414',
    darkBorder: '#262626',
  },
  slate: {
    id: 'slate',
    label: 'Slate',
    swatch: '#475569',
    primary: '#334155',
    primaryHover: '#1E293B',
    brandFrom: '#1E293B',
    brandTo: '#334155',
    onPrimary: '#FFFFFF',
    softLight: '#EEF2F6',
    softHoverLight: '#E0E7EE',
    textLight: '#334155',
    borderLight: '#64748B',
    accentDark: '#CBD5E1',
    softDark: '#232B36',
    softHoverDark: '#2E3847',
    borderDark: '#94A3B8',
    darkCanvas: '#0F1216',
    darkSurface: '#161B21',
    darkSurface2: '#1D242C',
    darkSurface3: '#252E38',
    darkHover: '#2D3744',
    darkBorder: '#354150',
  },
  cobalt: {
    id: 'cobalt',
    label: 'Cobalt',
    swatch: '#2D62B5',
    primary: '#235199',
    primaryHover: '#1B407A',
    brandFrom: '#172E54',
    brandTo: '#214275',
    onPrimary: '#FFFFFF',
    softLight: '#E8EFFA',
    softHoverLight: '#D5E2F5',
    textLight: '#1E4785',
    borderLight: '#2D62B5',
    accentDark: '#94BAFA',
    softDark: '#1E2C42',
    softHoverDark: '#273957',
    borderDark: '#94BAFA',
    darkCanvas: '#10141C',
    darkSurface: '#171D29',
    darkSurface2: '#1E2636',
    darkSurface3: '#252F42',
    darkHover: '#2C384F',
    darkBorder: '#34415C',
  },
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    swatch: '#4F46A5',
    primary: '#433894',
    primaryHover: '#352C7A',
    brandFrom: '#231D4F',
    brandTo: '#362D75',
    onPrimary: '#FFFFFF',
    softLight: '#EEECFA',
    softHoverLight: '#E0DCF5',
    textLight: '#3B3185',
    borderLight: '#5B50B5',
    accentDark: '#B8B1FA',
    softDark: '#242040',
    softHoverDark: '#302A54',
    borderDark: '#B8B1FA',
    darkCanvas: '#11101B',
    darkSurface: '#181626',
    darkSurface2: '#201D32',
    darkSurface3: '#28243E',
    darkHover: '#312C4C',
    darkBorder: '#3A3459',
  },
  ocean: {
    id: 'ocean',
    label: 'Teal',
    swatch: '#1F7A8C',
    primary: '#166575',
    primaryHover: '#11515E',
    brandFrom: '#103B45',
    brandTo: '#195461',
    onPrimary: '#FFFFFF',
    softLight: '#E3F2F5',
    softHoverLight: '#CFE8ED',
    textLight: '#145D6B',
    borderLight: '#1F7A8C',
    accentDark: '#7AD3E3',
    softDark: '#1A3136',
    softHoverDark: '#224047',
    borderDark: '#7AD3E3',
    darkCanvas: '#101618',
    darkSurface: '#162023',
    darkSurface2: '#1D292D',
    darkSurface3: '#243338',
    darkHover: '#2B3D43',
    darkBorder: '#31454B',
  },
  sage: {
    id: 'sage',
    label: 'Sage',
    swatch: '#4D8065',
    primary: '#3B6950',
    primaryHover: '#2E5440',
    brandFrom: '#1E382A',
    brandTo: '#2E523F',
    onPrimary: '#FFFFFF',
    softLight: '#E9F2EC',
    softHoverLight: '#D8E8DD',
    textLight: '#2F5943',
    borderLight: '#4D8065',
    accentDark: '#9AD4B4',
    softDark: '#1E3127',
    softHoverDark: '#263F32',
    borderDark: '#9AD4B4',
    darkCanvas: '#111614',
    darkSurface: '#18201C',
    darkSurface2: '#1F2A24',
    darkSurface3: '#26332C',
    darkHover: '#2E3D35',
    darkBorder: '#34453C',
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    swatch: '#235E3A',
    primary: '#1E5232',
    primaryHover: '#163F26',
    brandFrom: '#102B1A',
    brandTo: '#1C472D',
    onPrimary: '#FFFFFF',
    softLight: '#E4F0E8',
    softHoverLight: '#CFE5D6',
    textLight: '#1B4B2E',
    borderLight: '#2E7349',
    accentDark: '#82D1A0',
    softDark: '#172E20',
    softHoverDark: '#1F3D2B',
    borderDark: '#82D1A0',
    darkCanvas: '#0D1410',
    darkSurface: '#131E18',
    darkSurface2: '#1A2820',
    darkSurface3: '#213328',
    darkHover: '#283E31',
    darkBorder: '#2F4839',
  },
  plum: {
    id: 'plum',
    label: 'Plum',
    swatch: '#7A4F9E',
    primary: '#663E87',
    primaryHover: '#53316E',
    brandFrom: '#362147',
    brandTo: '#4E3166',
    onPrimary: '#FFFFFF',
    softLight: '#F1EBF6',
    softHoverLight: '#E4DAF0',
    textLight: '#5C377A',
    borderLight: '#7A4F9E',
    accentDark: '#D2B0F0',
    softDark: '#2F223B',
    softHoverDark: '#3B2B4A',
    borderDark: '#D2B0F0',
    darkCanvas: '#16121A',
    darkSurface: '#1F1A24',
    darkSurface2: '#28212F',
    darkSurface3: '#312839',
    darkHover: '#3A3044',
    darkBorder: '#43374F',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    swatch: '#B54A6A',
    primary: '#993956',
    primaryHover: '#7D2C45',
    brandFrom: '#4A1E2C',
    brandTo: '#6B2B3F',
    onPrimary: '#FFFFFF',
    softLight: '#F8EBEF',
    softHoverLight: '#F0DAE2',
    textLight: '#8E334E',
    borderLight: '#B54A6A',
    accentDark: '#F2A7BD',
    softDark: '#381F27',
    softHoverDark: '#472832',
    borderDark: '#F2A7BD',
    darkCanvas: '#1A1214',
    darkSurface: '#24191D',
    darkSurface2: '#2E2025',
    darkSurface3: '#38272D',
    darkHover: '#422E35',
    darkBorder: '#4C363E',
  },
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    swatch: '#9E2A2B',
    primary: '#8A2425',
    primaryHover: '#701C1D',
    brandFrom: '#421213',
    brandTo: '#631B1C',
    onPrimary: '#FFFFFF',
    softLight: '#F7E9E9',
    softHoverLight: '#EED6D6',
    textLight: '#7E2021',
    borderLight: '#A83233',
    accentDark: '#F29A9A',
    softDark: '#361A1A',
    softHoverDark: '#462222',
    borderDark: '#F29A9A',
    darkCanvas: '#191010',
    darkSurface: '#231717',
    darkSurface2: '#2D1E1E',
    darkSurface3: '#372525',
    darkHover: '#422C2C',
    darkBorder: '#4D3333',
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    swatch: '#C2821E',
    primary: '#9A6310',
    primaryHover: '#7E500C',
    brandFrom: '#422C0A',
    brandTo: '#634210',
    onPrimary: '#FFFFFF',
    softLight: '#FBF2E1',
    softHoverLight: '#F5E4C3',
    textLight: '#87560C',
    borderLight: '#C2821E',
    accentDark: '#F2C46D',
    softDark: '#362A14',
    softHoverDark: '#45351A',
    borderDark: '#F2C46D',
    darkCanvas: '#17130C',
    darkSurface: '#211B11',
    darkSurface2: '#2B2316',
    darkSurface3: '#352B1B',
    darkHover: '#403421',
    darkBorder: '#4A3C26',
  },
};

export function loadThemePreferences(): ThemePreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_THEME_PREFS;
    const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
    const validPreset: AccentPresetId =
      parsed.accentPreset && parsed.accentPreset in ACCENT_PRESETS
        ? (parsed.accentPreset as AccentPresetId)
        : 'espresso';
    return {
      useWallpaperAccent:
        typeof parsed.useWallpaperAccent === 'boolean' ? parsed.useWallpaperAccent : true,
      accentPreset: validPreset,
    };
  } catch {
    return DEFAULT_THEME_PREFS;
  }
}

export function saveThemePreferences(prefs: ThemePreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mixHex(a: string, b: string, weightB: number): string {
  const rgbA = hexToRgb(a);
  const rgbB = hexToRgb(b);
  if (!rgbA || !rgbB) return a;
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(rgbA[0] * (1 - w) + rgbB[0] * w);
  const g = Math.round(rgbA[1] * (1 - w) + rgbB[1] * w);
  const bl = Math.round(rgbA[2] * (1 - w) + rgbB[2] * w);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function getContrastInk(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#FFFFFF';
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.45 ? '#161310' : '#FFFFFF';
}

function paletteFromAndroidSystem(
  colors: NonNullable<NativeDynamicPaletteResult['colors']>,
): AccentPalette | null {
  const a1_600 = colors.accent1_600;
  const a1_200 = colors.accent1_200;
  const a1_800 = colors.accent1_800;
  if (!a1_600 || !a1_200) return null;

  const primary = a1_600;
  const primaryHover = colors.accent1_700 || mixHex(primary, '#000000', 0.16);
  const brandFrom = a1_800 || mixHex(primary, '#000000', 0.45);
  const brandTo = colors.accent1_700 || mixHex(primary, '#000000', 0.28);
  const softLight = colors.accent1_100 || mixHex(primary, '#FFFFFF', 0.86);
  const softHoverLight = mixHex(softLight, primary, 0.12);

  const neutralDarkBase = colors.neutral1_900 || mixHex(brandFrom, '#12100E', 0.72);
  const darkCanvas = mixHex(neutralDarkBase, '#0D0B0A', 0.2);
  const darkSurface = mixHex(neutralDarkBase, colors.accent2_800 || primary, 0.1);
  const darkSurface2 = mixHex(darkSurface, '#FFFFFF', 0.05);
  const darkSurface3 = mixHex(darkSurface, '#FFFFFF', 0.09);
  const darkHover = mixHex(darkSurface, '#FFFFFF', 0.13);
  const darkBorder = colors.neutral2_700
    ? mixHex(colors.neutral2_700, darkSurface, 0.45)
    : mixHex(darkSurface, '#FFFFFF', 0.16);

  return {
    id: 'wallpaper',
    label: 'Wallpaper',
    swatch: primary,
    primary,
    primaryHover,
    brandFrom,
    brandTo,
    onPrimary: getContrastInk(primary),
    softLight,
    softHoverLight,
    textLight: colors.accent1_700 || primary,
    borderLight: primary,
    accentDark: a1_200,
    softDark: mixHex(darkSurface, a1_200, 0.18),
    softHoverDark: mixHex(darkSurface, a1_200, 0.27),
    borderDark: a1_200,
    darkCanvas,
    darkSurface,
    darkSurface2,
    darkSurface3,
    darkHover,
    darkBorder,
  };
}

export interface AppliedThemeStatus {
  source: 'wallpaper' | 'preset';
  swatch: string;
  wallpaperSupported: boolean;
}

function writePaletteCssVars(palette: AccentPalette): void {
  const root = document.documentElement.style;
  root.setProperty('--accent-primary', palette.primary);
  root.setProperty('--accent-primary-hover', palette.primaryHover);
  root.setProperty('--accent-on-primary', palette.onPrimary);
  root.setProperty('--brand-from', palette.brandFrom);
  root.setProperty('--brand-to', palette.brandTo);
  root.setProperty('--accent-soft', palette.softLight);
  root.setProperty('--accent-soft-hover', palette.softHoverLight);
  root.setProperty('--accent-text', palette.textLight);
  root.setProperty('--accent-border', palette.borderLight);
  root.setProperty('--accent-dark', palette.accentDark);
  root.setProperty('--accent-soft-dark', palette.softDark);
  root.setProperty('--accent-soft-hover-dark', palette.softHoverDark);
  root.setProperty('--accent-border-dark', palette.borderDark);
  root.setProperty('--dark-canvas', palette.darkCanvas);
  root.setProperty('--dark-surface', palette.darkSurface);
  root.setProperty('--dark-surface-2', palette.darkSurface2);
  root.setProperty('--dark-surface-3', palette.darkSurface3);
  root.setProperty('--dark-hover', palette.darkHover);
  root.setProperty('--dark-border', palette.darkBorder);
}

export async function applyDynamicTheme(
  darkMode: boolean,
  prefs: ThemePreferences,
): Promise<AppliedThemeStatus> {
  const rootEl = document.documentElement;
  let wallpaperPalette: AccentPalette | null = null;
  let wallpaperSupported = false;

  if (Capacitor.isNativePlatform()) {
    try {
      const res = await DynamicThemeNative.getPalette();
      wallpaperSupported = Boolean(res?.supported);
      if (prefs.useWallpaperAccent && res?.supported && res.colors) {
        wallpaperPalette = paletteFromAndroidSystem(res.colors);
      }
    } catch {
      wallpaperSupported = false;
    }
  }

  const activePalette =
    wallpaperPalette || ACCENT_PRESETS[prefs.accentPreset] || ACCENT_PRESETS.espresso;
  const source: AppliedThemeStatus['source'] = wallpaperPalette ? 'wallpaper' : 'preset';

  rootEl.classList.add('has-custom-accent');
  rootEl.classList.toggle('pitch-black', source === 'preset' && prefs.accentPreset === 'black');
  writePaletteCssVars(activePalette);

  const isPitchBlack = source === 'preset' && prefs.accentPreset === 'black';
  const systemBarColor = darkMode
    ? isPitchBlack
      ? '#000000'
      : activePalette.darkCanvas
    : '#F6F8FB';

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', systemBarColor);
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await DynamicThemeNative.setSystemBars({
        backgroundColor: systemBarColor,
        dark: darkMode,
      });
    } catch {
      // ignore if older APK lacks setSystemBars
    }
  }

  return {
    source,
    swatch: darkMode ? activePalette.accentDark : activePalette.primary,
    wallpaperSupported,
  };
}
