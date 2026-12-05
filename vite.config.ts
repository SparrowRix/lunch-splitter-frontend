import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// В разработке /api проксируется на lunch-splitter-backend (pnpm start:dev, порт 3000).
// base: './' — сборка работает и из подпапки (например, GitHub Pages /lunch-splitter-frontend/).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
