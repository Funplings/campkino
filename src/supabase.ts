import { createClient } from '@supabase/supabase-js';

/** The demo has sample data and no server: npm run demo. */
export const LOCAL_DB = import.meta.env.LOCAL_DB === true;
export const DEMO = import.meta.env.MODE === 'demo';

// Both values are public by design. The database rules decide what each person can see.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost';
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? 'none';
if (LOCAL_DB && SUPABASE_URL !== 'http://127.0.0.1:54321') {
  throw new Error('Local development requires the Docker Supabase API.');
}
if (!DEMO && !LOCAL_DB && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  throw new Error('Production builds cannot run on localhost. Use npm run dev or npm run preview.');
}
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce' },
});

/** Supabase returns errors. This throws them. */
export async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw error;
  return data as NonNullable<T>;
}
