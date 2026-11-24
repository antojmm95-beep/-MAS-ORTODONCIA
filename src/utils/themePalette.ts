export interface ProgramColorPreset {
  id: string;
  name: string;
  subtitle: string;
  primaryHex: string;
  secondaryHex: string;
  canvasBg: string;
  canvasDarkBg: string;
  chromeDarkBg: string;
}

export const PROGRAM_COLOR_PRESETS: ProgramColorPreset[] = [
  {
    id: 'rosa_pastel',
    name: 'Rosa Cuarzo Pastel',
    subtitle: 'Predeterminado · Malva & Rubor',
    primaryHex: '#B3396C',
    secondaryHex: '#98528F',
    canvasBg: '#FDF8FA',
    canvasDarkBg: '#140D12',
    chromeDarkBg: '#1F141B'
  },
  {
    id: 'lavanda_suave',
    name: 'Lavanda & Lila Suave',
    subtitle: 'Violeta pastel armónico',
    primaryHex: '#6D42C7',
    secondaryHex: '#9A59B5',
    canvasBg: '#FAF8FF',
    canvasDarkBg: '#110E1A',
    chromeDarkBg: '#1B1626'
  },
  {
    id: 'menta_clinica',
    name: 'Menta & Turquesa Pastel',
    subtitle: 'Fresco · Odontología estética',
    primaryHex: '#0F8284',
    secondaryHex: '#256FA3',
    canvasBg: '#F4FBF9',
    canvasDarkBg: '#0B1515',
    chromeDarkBg: '#132121'
  },
  {
    id: 'zafiro_dental',
    name: 'Azul Zafiro Clínico',
    subtitle: 'Clásico odontológico limpio',
    primaryHex: '#0284C7',
    secondaryHex: '#3B6FD8',
    canvasBg: '#F5FAFE',
    canvasDarkBg: '#0B121B',
    chromeDarkBg: '#121D2B'
  },
  {
    id: 'coral_durazno',
    name: 'Coral & Durazno Pastel',
    subtitle: 'Cálido y luminoso',
    primaryHex: '#C84B59',
    secondaryHex: '#D97B48',
    canvasBg: '#FDF7F7',
    canvasDarkBg: '#180E10',
    chromeDarkBg: '#241619'
  },
  {
    id: 'champan_dorado',
    name: 'Champán & Bronce Dorado',
    subtitle: 'En sintonía con el logo dorado',
    primaryHex: '#9F6024',
    secondaryHex: '#B67B3A',
    canvasBg: '#FDF9F3',
    canvasDarkBg: '#16110B',
    chromeDarkBg: '#211A12'
  },
  {
    id: 'salvia_esmeralda',
    name: 'Salvia & Esmeralda Suave',
    subtitle: 'Botánico natural relajante',
    primaryHex: '#1B7F4B',
    secondaryHex: '#158074',
    canvasBg: '#F5FBF7',
    canvasDarkBg: '#0B1610',
    chromeDarkBg: '#122219'
  }
];

export function normalizeHexColor(input: string | undefined, fallback = '#B3396C'): string {
  const clean = (input || '').trim();
  const shortMatch = clean.match(/^#?([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const fullMatch = clean.match(/^#?([0-9a-fA-F]{6})$/);
  if (fullMatch) {
    return `#${fullMatch[1]}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex);
  const raw = normalized.slice(1);
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16)
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hn < 60) {
    r1 = c;
    g1 = x;
  } else if (hn < 120) {
    r1 = x;
    g1 = c;
  } else if (hn < 180) {
    g1 = c;
    b1 = x;
  } else if (hn < 240) {
    g1 = x;
    b1 = c;
  } else if (hn < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return rgbToHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linear = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/**
 * Ensures white text (#FFFFFF) achieves at least targetRatio (4.5:1 WCAG AA)
 * on primary buttons even if the operator selects a very bright pastel color.
 */
export function ensureAccessibleAccentHex(rawHex: string, targetRatio = 4.5): string {
  const normalized = normalizeHexColor(rawHex);
  if (getContrastRatio(normalized, '#FFFFFF') >= targetRatio) {
    return normalized;
  }
  const { r, g, b } = hexToRgb(normalized);
  const { h, s } = rgbToHsl(r, g, b);
  let { l } = rgbToHsl(r, g, b);
  const safeSat = Math.max(s, 36);
  while (l > 12) {
    l -= 2;
    const candidate = hslToHex(h, safeSat, l);
    if (getContrastRatio(candidate, '#FFFFFF') >= targetRatio) {
      return candidate;
    }
  }
  return hslToHex(h, safeSat, 28);
}

export function buildThemeCssVariables(
  presetId?: string,
  customThemeColor?: string
): Record<string, string> {
  const matchedPreset = PROGRAM_COLOR_PRESETS.find((p) => p.id === presetId);

  const isCustom = presetId === 'custom' || (!matchedPreset && Boolean(customThemeColor));
  const rawPrimary = isCustom
    ? normalizeHexColor(customThemeColor, '#B3396C')
    : (matchedPreset || PROGRAM_COLOR_PRESETS[0]).primaryHex;

  const { r, g, b } = hexToRgb(rawPrimary);
  const { h, s } = rgbToHsl(r, g, b);

  // Preserve exact curated Rosa Pastel defaults on initial preset so verified visuals match pixel-for-pixel
  if (!isCustom && (!matchedPreset || matchedPreset.id === 'rosa_pastel')) {
    return {
      '--color-sky-50': '#FFF5F8',
      '--color-sky-100': '#FCE8F0',
      '--color-sky-200': '#F7CFE0',
      '--color-sky-300': '#EEA7C4',
      '--color-sky-400': '#DF76A1',
      '--color-sky-500': '#CA4E82',
      '--color-sky-600': '#B3396C',
      '--color-sky-700': '#932B57',
      '--color-sky-800': '#782347',
      '--color-sky-900': '#601E3A',
      '--color-sky-950': '#390F22',
      '--color-slate-50': '#FCF7F9',
      '--color-slate-100': '#F7EDF2',
      '--color-slate-200': '#EAD6E1',
      '--color-slate-300': '#D8BECA',
      '--color-slate-400': '#99798B',
      '--color-slate-500': '#765768',
      '--color-slate-600': '#5B3F4F',
      '--color-slate-700': '#462D3B',
      '--color-slate-800': '#2C1D26',
      '--color-slate-900': '#1F141B',
      '--color-slate-950': '#140D12',
      '--app-canvas-bg': '#FDF8FA',
      '--app-canvas-dark': '#140D12',
      '--app-chrome-surface': '#FFFFFF',
      '--app-chrome-surface-dark': '#1F141B',
      '--app-chrome-border': '#F4C6D9',
      '--app-chrome-border-dark': '#5E233C',
      '--app-gradient-from': '#B3396C',
      '--app-gradient-to': '#98528F',
      '--app-toast-bg': '#4A2033',
      '--app-scrollbar-thumb': '#E8C4D5',
      '--app-scrollbar-thumb-dark': '#4C3141'
    };
  }

  const accessiblePrimary = ensureAccessibleAccentHex(rawPrimary, 4.5);
  const { h: ah, s: as, l: al } = rgbToHsl(...Object.values(hexToRgb(accessiblePrimary)) as [number, number, number]);

  const secondaryHex = isCustom
    ? hslToHex((h + 26) % 360, Math.min(82, Math.max(35, s)), Math.max(34, Math.min(50, al)))
    : matchedPreset!.secondaryHex;

  const softSat = Math.max(20, Math.min(70, as));
  const neutralSat = Math.min(18, Math.max(6, Math.round(as * 0.25)));

  const sky50 = hslToHex(ah, Math.min(85, softSat + 15), 97);
  const sky100 = hslToHex(ah, Math.min(80, softSat + 12), 93);
  const sky200 = hslToHex(ah, Math.min(76, softSat + 8), 86);
  const sky300 = hslToHex(ah, softSat, 74);
  const sky400 = hslToHex(ah, softSat, 62);
  const sky500 = hslToHex(ah, Math.max(42, as), Math.min(54, al + 6));
  const sky600 = accessiblePrimary;
  const sky700 = hslToHex(ah, Math.max(40, as), Math.max(24, al - 8));
  const sky800 = hslToHex(ah, Math.max(38, as), Math.max(19, al - 14));
  const sky900 = hslToHex(ah, Math.max(36, as), Math.max(15, al - 19));
  const sky950 = hslToHex(ah, Math.max(36, as), 10);

  const canvasBg = isCustom ? hslToHex(ah, Math.min(55, neutralSat + 18), 98) : matchedPreset!.canvasBg;
  const canvasDarkBg = isCustom ? hslToHex(ah, Math.min(35, neutralSat + 10), 6) : matchedPreset!.canvasDarkBg;
  const chromeDarkBg = isCustom ? hslToHex(ah, Math.min(32, neutralSat + 10), 10) : matchedPreset!.chromeDarkBg;

  return {
    '--color-sky-50': sky50,
    '--color-sky-100': sky100,
    '--color-sky-200': sky200,
    '--color-sky-300': sky300,
    '--color-sky-400': sky400,
    '--color-sky-500': sky500,
    '--color-sky-600': sky600,
    '--color-sky-700': sky700,
    '--color-sky-800': sky800,
    '--color-sky-900': sky900,
    '--color-sky-950': sky950,
    '--color-slate-50': hslToHex(ah, neutralSat, 98),
    '--color-slate-100': hslToHex(ah, neutralSat, 95),
    '--color-slate-200': hslToHex(ah, neutralSat, 88),
    '--color-slate-300': hslToHex(ah, neutralSat, 78),
    '--color-slate-400': hslToHex(ah, neutralSat, 54),
    '--color-slate-500': hslToHex(ah, neutralSat, 41),
    '--color-slate-600': hslToHex(ah, neutralSat, 31),
    '--color-slate-700': hslToHex(ah, neutralSat, 23),
    '--color-slate-800': hslToHex(ah, neutralSat + 4, 15),
    '--color-slate-900': hslToHex(ah, neutralSat + 5, 10),
    '--color-slate-950': hslToHex(ah, neutralSat + 6, 6),
    '--app-canvas-bg': canvasBg,
    '--app-canvas-dark': canvasDarkBg,
    '--app-chrome-surface': '#FFFFFF',
    '--app-chrome-surface-dark': chromeDarkBg,
    '--app-chrome-border': sky200,
    '--app-chrome-border-dark': sky800,
    '--app-gradient-from': sky600,
    '--app-gradient-to': secondaryHex,
    '--app-toast-bg': sky900,
    '--app-scrollbar-thumb': sky200,
    '--app-scrollbar-thumb-dark': sky800
  };
}

export function applyThemeToDocument(presetId?: string, customThemeColor?: string): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const vars = buildThemeCssVariables(presetId, customThemeColor);
  Object.entries(vars).forEach(([key, value]) => {
    document.documentElement.style.setProperty(key, value);
  });
}
