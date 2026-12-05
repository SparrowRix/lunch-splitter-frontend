/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Адрес lunch-splitter-backend, например https://api.example.com. Пусто — тот же origin. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
