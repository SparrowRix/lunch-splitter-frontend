import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// В разработке /api проксируется на backend (pnpm start:dev в ../backend).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
