import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useToast } from '@tangible/ui';
import { useStore } from './store';
import { must, supabase } from './supabase';
import type { Thread } from './types';
import { repliesFor } from './activity';

type Table = 'reply_reads' | 'thread_follows';
const columns = { reply_reads: 'post_id', thread_follows: 'thread_id' } as const;

function usePrivateIds(table: Table) {
  const { me, demo } = useStore();
  const cache = useQueryClient();
  const { toast } = useToast();
  const queryKey = [table, me.id];
  const key = `campkino:demo:${table}:${me.id}`;
  const column = columns[table];
  const query = useQuery({
    queryKey,
    queryFn: async () => {
      if (demo) return JSON.parse(localStorage.getItem(key) ?? '[]') as string[];
      const ids: string[] = [];
      for (;;) {
        const page = await must(supabase.from(table).select(column).eq('member_id', me.id)
          .order(column).range(ids.length, ids.length + 999));
        ids.push(...page.map(row => 'post_id' in row ? row.post_id : row.thread_id));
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
    onError: () => toast({ stripe: true, theme: 'danger', title: table === 'reply_reads'
      ? 'Could not mark replies as read. Try again.' : 'Could not update followed discussions. Try again.' }),
  });
  return { ids, change: change.mutate, busy: change.isPending, loading: query.isPending,
    failed: query.isError && !query.data, retry: () => void query.refetch() };
}

export function useFollowing() {
  const { ids, change, ...state } = usePrivateIds('thread_follows');
  return { ...state, followed: ids,
    toggle: (id: string) => change(ids.has(id) ? { remove: id } : { add: [id] }) };
}

export function useActivity() {
  const { data, me } = useStore();
  const { ids, change, ...state } = usePrivateIds('reply_reads');
  const items = useMemo(() => repliesFor(data.threads, me.id), [data.threads, me.id]);
  const unread = useMemo(() => new Set(items.filter(item => !ids.has(item.post.id)).map(item => item.post.id)), [items, ids]);
  return { ...state, items, unread, markRead: change };
}

// Opening the inbox or the top of a long thread doesn't mean the replies have been seen.
export function useReadReplies(thread: Thread) {
  const { unread, markRead, loading, failed } = useActivity();
  useEffect(() => {
    if (loading || failed || !unread.size) return;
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
        if (!document.hidden) markRead({ add: [...visible] });
      }, 650);
    }, { rootMargin: '-72px 0px -80px 0px' });
    const watch = () => {
      clearTimeout(timer);
      visible.clear();
      observe.disconnect();
      if (document.hidden) return;
      for (const post of thread.posts) {
        if (!unread.has(post.id)) continue;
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
  }, [thread, loading, failed, unread, markRead]);
}
