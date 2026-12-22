import type { Film, Log } from './types';

export const watchedOrders = {
  watched: 'Recently watched',
  watchedAsc: 'Watched longest ago',
  logged: 'Recently logged',
  loggedAsc: 'Logged longest ago',
  year: 'Newest releases',
  yearAsc: 'Oldest releases',
  title: 'A to Z',
  titleDesc: 'Z to A',
  short: 'Shortest first',
  long: 'Longest first',
};

const titles = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export function watchedFilms(films: Film[], logs: Log[], tags: string[], order: string) {
  const history = new Map<string, { watched: string; logged: number; tags: Set<string> }>();
  for (const log of logs) {
    const stats = history.get(log.filmId) ?? { watched: log.date ?? '', logged: 0, tags: new Set<string>() };
    if (log.date && log.date > stats.watched) stats.watched = log.date;
    stats.logged = Math.max(stats.logged, Date.parse(log.createdAt || log.date || '') || 0);
    for (const tag of log.tags) stats.tags.add(tag);
    history.set(log.filmId, stats);
  }

  return films.filter(f => {
    const stats = history.get(f.id);
    return stats && tags.every(tag => stats.tags.has(tag));
  }).sort((a, b) => {
    const x = history.get(a.id)!;
    const y = history.get(b.id)!;
    const byTitle = titles.compare(a.title, b.title) || a.year - b.year;
    switch (order) {
      case 'title': return byTitle;
      case 'titleDesc': return -byTitle;
      case 'year': return b.year - a.year || byTitle;
      case 'yearAsc': return a.year - b.year || byTitle;
      case 'short':
      case 'long':
        if (!a.runtime || !b.runtime) return Number(!!b.runtime) - Number(!!a.runtime) || byTitle;
        return (order === 'short' ? a.runtime - b.runtime : b.runtime - a.runtime) || byTitle;
      case 'logged': return y.logged - x.logged || byTitle;
      case 'loggedAsc': return x.logged - y.logged || byTitle;
      default:
        if (!x.watched || !y.watched) return Number(!!y.watched) - Number(!!x.watched) || byTitle;
        return (order === 'watchedAsc' ? x.watched.localeCompare(y.watched) : y.watched.localeCompare(x.watched)) || byTitle;
    }
  });
}
