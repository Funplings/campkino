import { execFileSync } from 'node:child_process';
import type { Connect, Plugin } from 'vite';

/** Resolve the running project's Docker API. Never inherit a hosted URL or key. */
export function localSupabase() {
  let status: string;
  try {
    status = execFileSync('supabase', ['status', '-o', 'env'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    throw new Error('Camp Kino needs local Supabase. Start Docker and run supabase start, then retry.');
  }
  const value = (name: string) => status.match(new RegExp(`^${name}="([^"]+)"$`, 'm'))?.[1];
  const url = value('API_URL');
  const key = value('ANON_KEY');
  const admin = value('SERVICE_ROLE_KEY');
  if (url !== 'http://127.0.0.1:54321' || !key || !admin) {
    throw new Error('Expected the local Camp Kino Supabase API at http://127.0.0.1:54321.');
  }

  // The server generates a one-time login for the seeded guest only. The
  // browser verifies it with local Auth, so all normal member policies apply.
  const guest: Connect.NextHandleFunction = async (req, res) => {
    const host = req.headers.host;
    if (req.method !== 'POST' || !host || !/^(localhost|127\.0\.0\.1):\d+$/.test(host)
      || req.headers.origin !== `http://${host}` || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) {
      res.writeHead(403).end();
      return;
    }
    try {
      const response = await fetch(`${url}/auth/v1/admin/generate_link`, {
        method: 'POST', headers: { apikey: admin, Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'magiclink', email: 'guest@example.test' }),
      });
      if (!response.ok) throw new Error();
      const { hashed_token } = await response.json();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ token_hash: hashed_token }));
    } catch {
      res.writeHead(503).end();
    }
  };
  const plugin: Plugin = {
    name: 'local-supabase',
    configureServer(server) { server.middlewares.use('/api/local-guest', guest); },
    configurePreviewServer(server) { server.middlewares.use('/api/local-guest', guest); },
  };
  return { url, key, plugin };
}
