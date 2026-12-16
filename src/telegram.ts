/** Минимальные типы Telegram WebApp SDK (telegram-web-app.js), которые использует приложение. */
interface TelegramWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { id: number; first_name: string; language_code?: string } };
  colorScheme: 'light' | 'dark';
  /** 'unknown' — открыто не из клиента Telegram (например, ссылкой из dev:seed). */
  platform: string;
  ready(): void;
  expand(): void;
  showAlert?(message: string, callback?: () => void): void;
  showConfirm?(message: string, callback: (ok: boolean) => void): void;
  HapticFeedback?: {
    impactOccurred(style: 'light' | 'medium' | 'heavy'): void;
    notificationOccurred(type: 'success' | 'warning' | 'error'): void;
  };
  isVersionAtLeast?(version: string): boolean;
  enableClosingConfirmation?(): void;
  disableClosingConfirmation?(): void;
  openTelegramLink?(url: string): void;
  onEvent?(event: 'themeChanged', handler: () => void): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const tg: TelegramWebApp | undefined = window.Telegram?.WebApp;

export function initTelegram(): void {
  applyTheme();
  try {
    tg?.onEvent?.('themeChanged', () => applyTheme());
  } catch {
    // старый клиент Telegram — тема просто не переключится на лету
  }
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());
  tg?.ready();
  tg?.expand();
}

/** Выбор в «Sozlamalar → Ko‘rinish»: auto — как в Telegram (или в системе). */
export type ThemePref = 'auto' | 'light' | 'dark';
const THEME_KEY = 'lunch-splitter:theme';

export function themePref(): ThemePref {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

/** Запоминает выбор на этом устройстве (на сервер не уходит) и сразу применяет. */
export function setThemePref(pref: ThemePref): void {
  try {
    if (pref === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    // без storage выбор действует до закрытия приложения
  }
  applyTheme(pref);
}

/** Какая тема сейчас на экране — для отзыва («Ilova: … · dark»). */
export function currentTheme(): 'light' | 'dark' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/**
 * Светлая или тёмная палитра (styles.css, `html[data-theme]`): выбранная в
 * настройках, иначе внутри Telegram — по теме клиента, в браузере — по настройке
 * системы. Шапку и фон Telegram красим в цвет фона приложения, чтобы не было
 * полосы другого цвета.
 */
function applyTheme(pref: ThemePref = themePref()): void {
  const inTelegram = tg !== undefined && tg.platform !== 'unknown';
  const dark =
    pref !== 'auto'
      ? pref === 'dark'
      : inTelegram
        ? tg!.colorScheme === 'dark'
        : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (!inTelegram || !bg) return;
  try {
    if (tg!.isVersionAtLeast?.('6.1')) tg!.setBackgroundColor?.(bg);
    if (tg!.isVersionAtLeast?.('6.9')) tg!.setHeaderColor?.(bg);
  } catch {
    // клиент не умеет менять цвета — останутся цвета Telegram
  }
}

export function initData(): string {
  return tg?.initData ?? '';
}

/**
 * Открывает ссылку t.me: внутри Telegram — чат или профиль прямо в клиенте,
 * в обычном браузере — новой вкладкой.
 */
export function openTelegramLink(url: string): void {
  try {
    if (tg?.openTelegramLink && tg.platform !== 'unknown') {
      tg.openTelegramLink(url);
      return;
    }
  } catch {
    // старый клиент Telegram — откроем как обычную ссылку
  }
  window.open(url, '_blank', 'noopener');
}

/** Пока идёт важная операция, Telegram переспросит перед закрытием Mini App. */
export function setClosingConfirmation(on: boolean): void {
  try {
    if (on) tg?.enableClosingConfirmation?.();
    else tg?.disableClosingConfirmation?.();
  } catch {
    // старый клиент Telegram — просто без подтверждения
  }
}

export function haptic(type: 'success' | 'warning' | 'error' | 'light'): void {
  try {
    if (type === 'light') tg?.HapticFeedback?.impactOccurred('light');
    else tg?.HapticFeedback?.notificationOccurred(type);
  } catch {
    // старые клиенты Telegram без haptic
  }
}

/** Подтверждение: нативное окно Telegram (6.2+), вне клиента Telegram — браузерное. */
export function confirmAction(message: string): Promise<boolean> {
  if (tg?.showConfirm && tg.platform !== 'unknown' && tg.isVersionAtLeast?.('6.2')) {
    return new Promise((resolve) => tg!.showConfirm!(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // WebView без Clipboard API — через временное поле.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}
