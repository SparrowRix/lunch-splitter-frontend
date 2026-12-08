import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import pkg from './package.json';

// В разработке /api проксируется на lunch-splitter-backend (pnpm start:dev, порт 3000).
// base: './' — сборка работает и из подпапки (например, GitHub Pages /lunch-splitter-frontend/).
export default defineConfig({
  base: './',
  plugins: [react()],
  // Версия из package.json и дата сборки — для раздела «Ilova haqida» в настройках.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
