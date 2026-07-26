import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // Cloud Studio / remote IDE preview: listen on all interfaces and skip
    // the dev-server host check (preview URLs use a generated subdomain).
    host: true,
    allowedHosts: true,
    proxy: {
      // Proxy API calls to the Express backend during development.
      '/api': 'http://localhost:8787',
    },
  },
});
