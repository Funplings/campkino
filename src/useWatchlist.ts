import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@tangible/ui';
import { useEffect } from 'react';
import { useStore } from './store';
import { must, supabase } from './supabase';

const add = (ids: string[]) => must(supabase.from('watchlist')
  .upsert(ids.map(film_id => ({ film_id })), { ignoreDuplicates: true }));

async function load(memberId: string, localKey: string, demo: boolean) {
  let legacy: string | null = null;
  try { legacy = localStorage.getItem(localKey); } catch (error) {
    if (demo) throw error;
  }
  const ids = legacy ? legacy.split(',') : [];
  if (demo) return ids;

  // Each browser imports only this account's old saves. A retry cannot duplicate rows.
  if (legacy) {
    const valid = ids.filter(id => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id));
    for (let i = 0; i < valid.length; i += 100) {
      const films = await must(supabase.from('films').select('id').in('id', valid.slice(i, i + 100)));
      const existing = new Set(films.map(f => f.id));
      const batch = valid.slice(i, i + 100).filter(id => existing.has(id));
      if (batch.length) await add(batch);
    }
    if (localStorage.getItem(localKey) === legacy) localStorage.removeItem(localKey);
  }

  const result: string[] = [];
  for (;;) {
    const page = await must(supabase.from('watchlist').select('film_id').eq('member_id', memberId)
      .order('saved_at').order('film_id').range(result.length, result.length + 999));
    result.push(...page.map(row => row.film_id));
    if (page.length < 1000) return result;
  }
}

export function useWatchlist() {
  const { me, demo, data } = useStore();
  const cache = useQueryClient();
  const { toast } = useToast();
  const key = 'campkino:watchlist:' + (demo ? 'demo:' : '') + me.id;
  const queryKey = ['watchlist', key];
  const query = useQuery({
    queryKey, queryFn: () => load(me.id, key, !!demo),
    staleTime: 0, refetchInterval: 30_000,
  });
  const saved = new Set(query.data);
  // Another device may have added a film since the catalog was cached.
  useEffect(() => {
    if (!demo && query.data?.length) {
      const known = new Set(data.films.map(f => f.id));
      if (query.data.some(id => !known.has(id))) void cache.invalidateQueries({ queryKey: ['films'] });
    }
  }, [query.data, data.films, cache, demo]);

  const change = useMutation({
    mutationFn: async (id: string) => {
      if (demo) {
        const next = new Set(saved);
        if (!next.delete(id)) next.add(id);
        localStorage.setItem(key, [...next].join(','));
      } else if (saved.has(id)) {
        await must(supabase.from('watchlist').delete().eq('member_id', me.id).eq('film_id', id));
      } else {
        await add([id]);
      }
    },
    onSuccess: () => cache.invalidateQueries({ queryKey }),
    onError: () => toast({ stripe: true, theme: 'danger', title: 'Could not update your watchlist. Try again.' }),
  });
  return { saved, toggle: change.mutate, busy: query.isPending || change.isPending,
    failed: query.isError, retry: () => void query.refetch() };
}
