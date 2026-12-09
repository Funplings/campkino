import { createClient } from '@supabase/supabase-js';

/** The demo has sample data and no server: npm run demo. */
export const DEMO = import.meta.env.MODE === 'demo';

// Both values are public by design. The database rules decide what each person can see.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost';
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? 'none';
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce' },
});

/** Supabase returns errors. This throws them. */
export async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw error;
  return data as NonNullable<T>;
}
