import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { tg } from '../telegram';
import { en } from './en';
import { ru } from './ru';
import { Dict, uz } from './uz';

export type { Dict };

/** Языки интерфейса; узбекский — основной. Те же, что на backend (src/i18n). */
export const LANGS = ['uz', 'ru', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_LABELS: Record<Lang, string> = { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' };

const DICTS: Record<Lang, Dict> = { uz, ru, en };
const STORAGE_KEY = 'lunch-splitter:lang';

function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/**
 * Язык до ответа сервера (экран загрузки, ошибка входа): последний выбранный на
 * этом устройстве, иначе язык Telegram, иначе узбекский. После /api/me язык
 * берётся с сервера — там хранится выбор человека.
 */
function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    // WebView без storage
  }
  const code = tg?.initDataUnsafe.user?.language_code?.toLowerCase().split(/[-_]/)[0];
  return isLang(code) ? code : 'uz';
}

let current: Lang = initialLang();

/** Словарь вне React (клиент API): тот же язык, что на экране. */
export function dict(): Dict {
  return DICTS[current];
}

const LangContext = createContext<{ lang: Lang; t: Dict; setLang: (lang: Lang) => void }>({
  lang: current,
  t: DICTS[current],
  setLang: () => undefined,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(current);
  const setLang = useCallback((next: Lang) => {
    current = next;
    document.documentElement.lang = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // не запомнили — язык всё равно придёт с сервера
    }
    setState(next);
  }, []);
  const value = useMemo(() => ({ lang, t: DICTS[lang], setLang }), [lang, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

/** Тексты на языке пользователя: `const t = useT(); t.home.myDebts`. */
export function useT(): Dict {
  return useContext(LangContext).t;
}

export function useLang(): { lang: Lang; setLang: (lang: Lang) => void } {
  const { lang, setLang } = useContext(LangContext);
  return { lang, setLang };
}
