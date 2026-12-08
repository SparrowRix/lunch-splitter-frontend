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
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const tg: TelegramWebApp | undefined = window.Telegram?.WebApp;

export function initTelegram(): void {
  tg?.ready();
  tg?.expand();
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
