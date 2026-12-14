/** Color theme: a per-device UI preference (not account data), kept in localStorage. */
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

const KEY = 'petproject.theme';
const BAR = { light: '#1f5f86', dark: '#142f42' };

export function getTheme(): Theme {
  const v = localStorage.getItem(KEY);
  return (THEMES as readonly string[]).includes(v ?? '') ? (v as Theme) : 'system';
}

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

/** "system" removes the attribute so the CSS media query decides. */
export function applyTheme(theme: Theme = getTheme()): void {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  const dark = theme === 'dark' || (theme === 'system' && systemDark());
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? BAR.dark : BAR.light);
}

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage blocked: the choice still applies for this session.
  }
  applyTheme(theme);
}

/** Keeps the browser bar color in sync when following the system and it changes. */
export function watchSystemTheme(): void {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => getTheme() === 'system' && applyTheme());
}
