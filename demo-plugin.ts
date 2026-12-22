import type { Plugin } from 'vite';
import { validCatalog } from './supabase/functions/films/catalog.ts';
import { tmdbWith } from './supabase/functions/films/tmdb.ts';

/** Film search and posters for the demo. The demo works without them too. */
export function demoPlugin(token: string): Plugin {
  const tmdb = tmdbWith(token);
  return {
    name: 'demo-films',
    configureServer: (server) => {
      server.middlewares.use('/api/films', async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        try {
          if (req.method !== 'POST') return send(405, {});
          if (!token) return send(503, { error: 'TMDB_READ_TOKEN is missing from .env.local' });
          let text = '';
          for await (const part of req) text += part;
          const ask = JSON.parse(text);
          if (Array.isArray(ask.importMatches) && ask.importMatches.length <= 12)
            return send(200, await Promise.all(ask.importMatches.map((q: { title: string; year: number }) => tmdb.candidates(q.title, q.year))));
          if (ask.catalogOptions === true) return send(200, await tmdb.catalogOptions());
          if (validCatalog(ask.catalog)) return send(200, await tmdb.catalog(ask.catalog));
          if (Number.isInteger(ask.overview) && ask.overview > 0) return send(200, await tmdb.overview(ask.overview));
          if (typeof ask.search === 'string') return send(200, await tmdb.search(ask.search));
          const id = ask.tmdbId ?? (await tmdb.match(String(ask.title), Number(ask.year)));
          const film = Number.isInteger(id) ? await tmdb.details(id) : null;
          send(film ? 200 : 404, film ?? {});
        } catch (e) {
          console.error('[demo-films]', e instanceof Error ? e.message : e);
          send(502, {});
        }
      });
    },
  };
}
