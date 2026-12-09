import { Button, DataTable, type DataTableProps } from '@tangible/ui';
import { useQuery } from '@tanstack/react-query';
import { NotFound, useTitle } from '../components';
import { useStore } from '../store';
import { must, supabase } from '../supabase';

type Week = { week: string; joined: number; posters: number; posts: number; discussions: number; viewings: number; links_made: number; links_used: number };
type Stats = {
  totals: { members: number; waiting: number; discussions: number; posts: number; viewings: number; links_made: number; links_used: number; links_open: number };
  weeks: Week[];
};

const WEEKS = 12;
const weekOf = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const n = (x: number) => x.toLocaleString();

const columns: DataTableProps<Week>['columns'] = [
  { id: 'week', header: 'Week of', enableSorting: false, cell: ({ row }) => <span className="nowrap">{weekOf(row.original.week)}</span> },
  { id: 'joined', header: 'Joined', enableSorting: false, cell: ({ row }) => n(row.original.joined) },
  { id: 'posters', header: 'People who posted', enableSorting: false, cell: ({ row }) => n(row.original.posters) },
  { id: 'posts', header: 'Posts', enableSorting: false, cell: ({ row }) => n(row.original.posts) },
  { id: 'discussions', header: 'New discussions', enableSorting: false, cell: ({ row }) => n(row.original.discussions) },
  { id: 'viewings', header: 'Films logged', enableSorting: false, cell: ({ row }) => n(row.original.viewings) },
  { id: 'links', header: 'Links made / used', enableSorting: false, cell: ({ row }) => `${n(row.original.links_made)} / ${n(row.original.links_used)}` },
];

/** Numbers about the site, from the database. Owners only. Visits are in Vercel Analytics. */
export function StatsPage() {
  const { me } = useStore();
  useTitle('Stats');
  const stats = useQuery({
    queryKey: ['site-stats', WEEKS], enabled: me.owner,
    queryFn: async () => (await must(supabase.rpc('site_stats', { weeks: WEEKS }))) as unknown as Stats,
  });
  if (!me.owner) return <NotFound what="This page" />;
  if (stats.isError) return <div className="stack form"><h1 className="h1">Stats</h1><p>The numbers are not available now.</p><div><Button label="Try again" onClick={() => void stats.refetch()} /></div></div>;
  if (!stats.data) return <div className="stack"><h1 className="h1">Stats</h1><p className="meta">Loading…</p></div>;

  const { totals: t, weeks } = stats.data;
  const thisWeek = weeks[0];
  const usedShare = t.links_made ? Math.round((100 * t.links_used) / t.links_made) : 0;
  const tiles: [string, string, string?][] = [
    ['Members', n(t.members), t.waiting ? `${n(t.waiting)} signed in, not joined yet` : undefined],
    ['Posted this week', n(thisWeek?.posters ?? 0), `of ${n(t.members)} members`],
    ['Discussions', n(t.discussions), `${n(t.posts)} posts`],
    ['Films logged', n(t.viewings)],
    ['Invite links used', `${n(t.links_used)} of ${n(t.links_made)}`, t.links_made ? `${usedShare}% · ${n(t.links_open)} still open` : undefined],
  ];

  return (
    <div className="stack">
      <h1 className="h1">Stats</h1>
      <ul className="tiles">
        {tiles.map(([label, value, note]) => (
          <li key={label} className="tile">
            <span className="tile__label">{label}</span>
            <span className="tile__value">{value}</span>
            {note && <span className="meta">{note}</span>}
          </li>
        ))}
      </ul>
      <section className="stack-sm">
        <h2 className="h2">The last {WEEKS} weeks</h2>
        <p className="meta">Weeks start on Monday (UTC). For site visits, open Analytics in Vercel.</p>
        <DataTable className="stats-table" aria-label={`The last ${WEEKS} weeks`} data={weeks} columns={columns} getRowId={(w) => w.week} initialPageSize={WEEKS} renderPagination={() => null} />
      </section>
    </div>
  );
}
