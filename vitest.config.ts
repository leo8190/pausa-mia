import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // El servidor no usa navegador: armarle uno a cada archivo sólo demora.
    environmentMatchGlobs: [['server/**', 'node']],
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', 'voice-service/**'],
  },
});
