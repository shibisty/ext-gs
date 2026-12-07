// Специальные возможности: размер текста, высокий контраст, удобочитаемый шрифт, меньше движения, заметная рамка фокуса.
// Хранятся в localStorage («gsv.a11y»); по умолчанию — из настроек системы (prefers-reduced-motion, prefers-contrast,
// forced-colors). apply() ставит на <html> классы hc / rf / rm / fr и переменную --fs (множитель размеров шрифта в CSS).
// Флаг «gsv.onboarded» — приветствие с настройками уже показано (после установки расширения).

export interface A11ySettings {
  /** Множитель размера текста, 1–1.75. */
  textSize: number;
  contrast: boolean;
  readableFont: boolean;
  reduceMotion: boolean;
  focusRing: boolean;
}

const KEY = 'gsv.a11y', ONBOARDED = 'gsv.onboarded';
export const TEXT_SIZES = [1, 1.125, 1.25, 1.375, 1.5, 1.75] as const;

const media = (q: string) => { try { return globalThis.matchMedia?.(q).matches ?? false; } catch { return false; } };
export const defaults = (): A11ySettings => ({
  textSize: 1,
  contrast: media('(prefers-contrast: more)') || media('(forced-colors: active)'),
  readableFont: false,
  reduceMotion: media('(prefers-reduced-motion: reduce)'),
  focusRing: false,
});

let current: A11ySettings = load();
const listeners: ((s: A11ySettings) => void)[] = [];

function load(): A11ySettings {
  const d = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<A11ySettings> | null;
    if (!raw) return d;
    const size = Number(raw.textSize);
    return {
      textSize: Number.isFinite(size) ? Math.min(1.75, Math.max(1, size)) : d.textSize,
      contrast: typeof raw.contrast === 'boolean' ? raw.contrast : d.contrast,
      readableFont: !!raw.readableFont,
      reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : d.reduceMotion,
      focusRing: !!raw.focusRing,
    };
  } catch { return d; }
}

export const settings = (): A11ySettings => current;

/** Применить настройки к странице. */
export function apply(s: A11ySettings = current): void {
  const el = document.documentElement;
  el.classList.toggle('hc', s.contrast);
  el.classList.toggle('rf', s.readableFont);
  el.classList.toggle('rm', s.reduceMotion);
  el.classList.toggle('fr', s.focusRing);
  el.style.setProperty('--fs', String(s.textSize));
}

/** Изменить, сохранить и сразу применить. */
export function update(patch: Partial<A11ySettings>): A11ySettings {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* приватный режим */ }
  apply(current);
  for (const fn of listeners) fn(current);
  return current;
}
export function reset(): A11ySettings {
  try { localStorage.removeItem(KEY); } catch { /* ничего */ }
  current = defaults();
  apply(current);
  for (const fn of listeners) fn(current);
  return current;
}
export const onA11yChange = (fn: (s: A11ySettings) => void): void => { listeners.push(fn); };

export const isOnboarded = (): boolean => { try { return localStorage.getItem(ONBOARDED) === '1'; } catch { return true; } };
export const setOnboarded = (): void => { try { localStorage.setItem(ONBOARDED, '1'); } catch { /* ничего */ } };

