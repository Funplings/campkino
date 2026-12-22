import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useToast } from '@tangible/ui';
import { useStore } from './store';
import { must, supabase } from './supabase';
import type { Thread } from './types';
import { repliesFor } from './activity';

import { legacyVisits, micros, postTime } from './discussionVisits';

function usePrivateIds() {
  const table = 'thread_follows';
  const { me, demo } = useStore();
  const cache = useQueryClient();
  const { toast } = useToast();
  const queryKey = [table, me.id];
  const key = `campkino:demo:${table}:${me.id}`;
  const column = 'thread_id';
  const query = useQuery({
    queryKey,
    queryFn: async () => {
      if (demo) return JSON.parse(localStorage.getItem(key) ?? '[]') as string[];
      const ids: string[] = [];
      for (;;) {
        const page = await must(supabase.from(table).select(column).eq('member_id', me.id)
          .order(column).range(ids.length, ids.length + 999));
        ids.push(...page.map(row => row.thread_id));
        if (page.length < 1000) return ids;
      }
    },
    refetchInterval: 60_000,
  });
  const ids = useMemo(() => new Set(query.data), [query.data]);
  const change = useMutation({
    mutationFn: async ({ add, remove }: { add?: string[]; remove?: string }) => {
      if (demo) {
        const next = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]'));
        if (remove) next.delete(remove);
        for (const id of add ?? []) next.add(id);
        localStorage.setItem(key, JSON.stringify([...next]));
      } else if (remove) {
        await must(supabase.from(table).delete().eq('member_id', me.id).eq(column, remove));
      } else if (add?.length) {
        await must(supabase.from(table).upsert(add.map(id => ({ [column]: id })), { ignoreDuplicates: true }));
      }
    },
    onSuccess: () => cache.invalidateQueries({ queryKey }),
    onError: () => toast({ stripe: true, theme: 'danger', title: 'Could not update followed discussions. Try again.' }),
  });
  return { ids, change: change.mutate, busy: change.isPending, loading: query.isPending,
    failed: query.isError && !query.data, retry: () => void query.refetch() };
}

export function useFollowing() {
  const { ids, change, ...state } = usePrivateIds();
  return { ...state, followed: ids,
    toggle: (id: string) => change(ids.has(id) ? { remove: id } : { add: [id] }) };
}

export function useThreadReads() {
  const { data, me, demo } = useStore();
  const cache = useQueryClient();
  const { toast } = useToast();
  const queryKey = ['thread_reads', me.id];
  const query = useQuery({
    queryKey, refetchInterval: demo ? false : 30_000, refetchOnWindowFocus: 'always',
    queryFn: async () => {
      if (demo) return cache.getQueryData<Map<string, number>>(queryKey) ?? new Map<string, number>();
      const reads = new Map<string, number>();
      for (;;) {
        const page = await must(supabase.from('thread_reads').select('thread_id,read_until')
          .eq('member_id', me.id).order('thread_id').range(reads.size, reads.size + 999));
        for (const row of page) reads.set(row.thread_id, micros(row.read_until));
        if (page.length < 1000) break;
      }
      const key = 'campkino:visits:' + me.id;
      let old: string[] = [];
      try { old = legacyVisits(localStorage.getItem(key) ?? '[]', data.threads, reads); } catch { /* Unavailable or invalid legacy data. */ }
      if (old.length) {
        await must(supabase.rpc('mark_thread_reads', { post_ids: old }));
        const migrated = new Set(old);
        for (const t of data.threads) for (const p of t.posts) if (migrated.has(p.id)) reads.set(t.id, postTime(p));
      }
      try { localStorage.removeItem(key); } catch { /* Storage disabled. */ }
      return reads;
    },
  });
  const mark = useMutation({
    mutationFn: async (ids: string[]) => {
      if (!demo) await must(supabase.rpc('mark_thread_reads', { post_ids: ids }));
    },
    onSuccess: async (_, ids) => {
      await cache.cancelQueries({ queryKey });
      const seen = new Set(ids);
      cache.setQueryData<Map<string, number>>(queryKey, current => {
        const next = new Map(current);
        for (const t of data.threads) for (const p of t.posts) {
          if (seen.has(p.id)) next.set(t.id, Math.max(postTime(p), next.get(t.id) ?? 0));
        }
        return next;
      });
    },
    onError: () => toast({ stripe: true, theme: 'danger', title: 'Could not save your reading progress.' }),
  });
  return { reads: query.data, markRead: mark.mutate, loading: query.isPending, busy: mark.isPending,
    failed: query.isError && !query.data, retry: () => void query.refetch() };
}

export function useActivity() {
  const { data, me } = useStore();
  const { reads, ...state } = useThreadReads();
  const items = useMemo(() => repliesFor(data.threads, me.id), [data.threads, me.id]);
  const unread = useMemo(() => new Set(reads ? items.filter(({ thread, post }) =>
    postTime(post) > (reads.get(thread.id) ?? 0)).map(item => item.post.id) : []), [items, reads]);
  return { ...state, items, unread };
}

// Opening the inbox or the top of a long thread doesn't mean the replies have been seen.
export function useReadReplies(thread: Thread) {
  const { reads, markRead } = useThreadReads();
  const since = reads?.get(thread.id) ?? 0;
  useEffect(() => {
    if (!reads || !thread.posts.some(p => postTime(p) > since)) return;
    const visible = new Set<string>();
    let timer: number;
    const observe = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = entry.target.id.slice('post-'.length);
        if (entry.isIntersecting) visible.add(id);
        else visible.delete(id);
      }
      clearTimeout(timer);
      if (visible.size) timer = window.setTimeout(() => {
        if (!document.hidden) markRead([...visible]);
      }, 650);
    }, { rootMargin: '-72px 0px -80px 0px' });
    const watch = () => {
      clearTimeout(timer);
      visible.clear();
      observe.disconnect();
      if (document.hidden) return;
      for (const post of thread.posts) {
        if (postTime(post) <= since) continue;
        const element = document.getElementById('post-' + post.id);
        if (element) observe.observe(element);
      }
    };
    watch();
    document.addEventListener('visibilitychange', watch);
    return () => {
      clearTimeout(timer);
      observe.disconnect();
      document.removeEventListener('visibilitychange', watch);
    };
  }, [thread, reads, since, markRead]);
}
