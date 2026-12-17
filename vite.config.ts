import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { demoPlugin } from './demo-plugin.ts';
import { localSupabase } from './local-supabase.ts';

export default defineConfig(({ command, mode }) => {
  const demo = mode === 'demo';
  const production = command === 'build' && mode === 'production';
  const local = !production && !demo ? localSupabase() : undefined;
  return {
    // Never expose inherited production settings through the dev server.
    envPrefix: production ? 'VITE_' : 'CAMPKINO_PUBLIC_',
    define: {
      'import.meta.env.LOCAL_DB': JSON.stringify(!!local),
      ...(!production && {
        'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(local?.url ?? 'http://localhost'),
        'import.meta.env.VITE_SUPABASE_KEY': JSON.stringify(local?.key ?? 'none'),
      }),
    },
    plugins: [
      react(),
      local?.plugin,
      demo && demoPlugin(loadEnv(mode, import.meta.dirname, 'TMDB_').TMDB_READ_TOKEN ?? ''),
    ],
  };
});
