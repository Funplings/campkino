import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { demoPlugin } from './demo-plugin.ts';

// Only names that start with VITE_ reach the browser. The TMDB token stays in this process.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    (mode === 'demo' || mode === 'development') &&
      demoPlugin(loadEnv(mode, import.meta.dirname, 'TMDB_').TMDB_READ_TOKEN ?? '', mode === 'development'),
  ],
}));
