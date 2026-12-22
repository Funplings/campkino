import { markThemeSwitch } from '@tangible/ui/utils/color-scheme';
import { deriveThemeTokens } from '@tangible/ui/utils/color/theme';

/**
 * Color experiments, for the owner. They stay in this browser: nobody else sees them.
 * A scheme starts from a few main colors. Tangible works out every shade and keeps text readable.
 * `fixed` holds shades that were set by hand.
 */
export type Mode = 'light' | 'dark';
export type Main = 'accent' | 'second' | 'paper' | 'warning' | 'success' | 'danger';
export type Scheme = {
  main: Partial<Record<Main, string>>;
  /** How much of the paper color shows, 0 to 1. */
  strength: number;
  fixed: Record<Mode, Record<string, string>>;
};
export type Look = 'auto' | Mode;

/** What each main color is when the scheme leaves it alone. */
export const USUAL: Record<Main, string> = {
  accent: '#2942d1', second: '#6b7280', paper: '#6b7280', warning: '#996800', success: '#008a20', danger: '#d63638',
};
export const PLAIN: Scheme = { main: {}, strength: 0, fixed: { light: {}, dark: {} } };

/**
 * The site's colors, from colorhunt.co/palette/09122c872341be3144e17564.
 * Navy tints the page, red is the accent, wine is the second color.
 * On the dark page the accent is salmon, because red is too dark to read on navy.
 */
const NAVY = '#09122C', WINE = '#872341', RED = '#BE3144', SALMON = '#E17564';
const accentShades = (color: string, mode: Mode) => Object.fromEntries(
  Object.entries(deriveThemeTokens({ primary: color, neutral: NAVY, vibrance: 0.6 }, mode) ?? {}).filter(([token]) => token.startsWith('--tui-theme-primary-')),
);
export const SITE: Scheme = {
  main: { accent: RED, second: WINE, paper: NAVY },
  strength: 0.6,
  fixed: {
    light: { '--tui-theme-primary-base': RED, '--tui-theme-secondary-base': WINE },
    dark: {
      ...accentShades(SALMON, 'dark'),
      '--tui-theme-primary-base': SALMON,
      '--tui-color-bg': '#090c12',
      '--tui-color-bg-surface': '#05070b',
      '--tui-color-bg-elevated': '#10141b',
      '--tui-color-bg-muted': '#141820',
      '--tui-color-border': '#252a33',
      '--tui-color-border-control': '#5e6572',
    },
  },
};

export const colorLabEnabled = import.meta.env.DEV && import.meta.env.LOCAL_DB;

const COLORS = 'film-forum-colors', SAVED = 'film-forum-color-schemes', LOOK = 'film-forum-look';

function read<T>(key: string, otherwise: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? otherwise; } catch { return otherwise; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: the change lasts until you reload */ }
}

export const loadColors = () => read<Scheme>(COLORS, SITE);
export const loadLook = () => read<Look>(LOOK, 'auto');
export const loadSaved = () => read<Record<string, Scheme>>(SAVED, {});
export const storeSaved = (all: Record<string, Scheme>) => write(SAVED, all);

function tokens({ main, strength, fixed }: Scheme, mode: Mode): Record<string, string> {
  const all: Record<string, string> = {};
  if (main.accent || main.second || main.paper) {
    Object.assign(all, deriveThemeTokens({ primary: main.accent ?? USUAL.accent, secondary: main.second, neutral: main.paper, vibrance: main.paper ? strength : 0 }, mode));
  }
  for (const name of ['warning', 'success', 'danger'] as const) {
    if (!main[name]) continue;
    // Solve it as if it were the accent, then keep only those shades.
    const solved = deriveThemeTokens({ primary: main[name], neutral: main.paper, vibrance: main.paper ? strength : 0 }, mode) ?? {};
    for (const [token, value] of Object.entries(solved)) {
      if (token.startsWith('--tui-theme-primary-')) all[token.replace('primary', name)] = value;
    }
  }
  return { ...all, ...fixed[mode] };
}

export function toCss(scheme: Scheme) {
  const block = (mode: Mode) => Object.entries(tokens(scheme, mode)).map(([k, v]) => `${k}: ${v};`).join('\n  ');
  const rules = (mode: Mode) => {
    const body = block(mode);
    // :not([data-theme]): a nested interface with its own scheme (Toast's dark
    // root) keeps TUI's palette for that scheme instead of the page's.
    return body && `html[data-theme=${mode}] .tui-interface:not([data-theme]) {\n  ${body}\n}\n@media (prefers-color-scheme: ${mode}) { html[data-theme=auto] .tui-interface:not([data-theme]) {\n  ${body}\n} }\n`;
  };
  return rules('light') + rules('dark');
}

export function applyColors(scheme = colorLabEnabled ? loadColors() : SITE, look: Look = colorLabEnabled ? loadLook() : 'auto') {
  let sheet = document.getElementById('color-scheme');
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.id = 'color-scheme';
    document.head.append(sheet);
  }
  sheet.textContent = toCss(scheme);
  document.documentElement.dataset.theme = look;
}

export function keepColors(scheme: Scheme, look: Look) {
  markThemeSwitch(); // Change at once. Do not fade.
  write(COLORS, scheme);
  write(LOOK, look);
  applyColors(scheme, look);
}

const scheme = (main: Scheme['main'], strength: number): Scheme => ({ ...PLAIN, main, strength });

export const PRESETS: Record<string, Scheme> = {
  'Camp Kino': SITE,
  'Tangible blue': PLAIN,
  'Old paperback': scheme({ accent: '#9c3a1f', second: '#6d5c3d', paper: '#e6d3ad' }, 0.6),
  'Night screening': scheme({ accent: '#d8951a', second: '#5b6f96', paper: '#27406f' }, 0.6),
  Giallo: scheme({ accent: '#b3122d', second: '#8a6d00', paper: '#f2d24b' }, 0.55),
  Technicolor: scheme({ accent: '#c2185b', second: '#00838f', paper: '#ffd9c2' }, 0.5),
  'Green room': scheme({ accent: '#1f6f5c', second: '#7a6a3a', paper: '#cfe3d4' }, 0.6),
  'Blue hour': scheme({ accent: '#5b4bc4', second: '#a8577e', paper: '#c9d4f2' }, 0.6),
  Silver: scheme({ accent: '#5a5a5a', paper: '#808080' }, 0),
};

export function surprise(): Scheme {
  const hue = Math.random() * 360;
  const hsl = (h: number, s: number, l: number) => {
    const f = (n: number) => {
      const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
      return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };
  const step = [30, 60, 150, 180, 210][Math.floor(Math.random() * 5)];
  return scheme({ accent: hsl(hue, 0.65, 0.45), second: hsl(hue + step, 0.4, 0.45), paper: hsl(hue + (Math.random() < 0.5 ? 0 : step), 0.5, 0.75) }, Math.round(Math.random() * 8) / 10);
}
