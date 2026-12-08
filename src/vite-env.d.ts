/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Адрес lunch-splitter-backend, например https://api.example.com. Пусто — тот же origin. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Версия из package.json и время сборки (ISO) — подставляет Vite (define в vite.config.ts). */
declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;
