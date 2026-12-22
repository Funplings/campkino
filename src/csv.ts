/** Minimal CSV reader: quoted fields, doubled quotes, and line breaks inside quotes. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head = [], ...body] = rows;
  return body
    .filter((r) => r.some(Boolean))
    .map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

export type FileKind = 'diary' | 'reviews' | 'watched';
export type Candidate = { tmdb_id: number; title: string; year: number };
export type Imported = {
  title: string; year: number; date: string | null; note: string; tags: string[];
  letterboxd_uri: string | null; logged_on: string | null;
};
export type Matched = Imported & { tmdb_id: number };
export type Pending = { entry: Imported; choices: Candidate[] };

export const cleanTags = (text: string[]) =>
  [...new Set(text.map((t) => t.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 50)).filter(Boolean))].slice(0, 30);

// Both dates are validated ISO calendar days. Avoid parsing them as UTC instants.
export const futureViewings = (entries: Imported[], localDay: string) =>
  entries.filter(entry => entry.date !== null && entry.date > localDay);

function day(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return null;
  const d = new Date(value);
  return Number.isFinite(+d) && d.toISOString().startsWith(value) ? value : null;
}

export function letterboxdFile(name: string, text: string) {
  const rows = parseCsv(text);
  const first = rows[0] ?? {};
  const kind: FileKind = /^watched\.csv$/i.test(name) ? 'watched'
    : 'Review' in first || /^reviews\.csv$/i.test(name) ? 'reviews'
    : 'Watched Date' in first || /^diary\.csv$/i.test(name) ? 'diary' : 'watched';
  const entries: Imported[] = [];
  const skipped: string[] = [];
  if (!('Date' in first && 'Name' in first && 'Year' in first) ||
      (kind === 'watched' && !/^watched\.csv$/i.test(name) && !('Watched Date' in first))) return null;
  for (const [i, row] of rows.entries()) {
    const title = row.Name.trim(), year = Number(row.Year);
    const watched = kind === 'watched' ? '' : row['Watched Date']?.trim();
    const date = watched ? day(watched) : null;
    const logged_on = day(row.Date.trim());
    const letterboxd_uri = row['Letterboxd URI']?.trim() || null;
    if (!title || title.length > 300 || !Number.isInteger(year) || year < 1870 || year > 2100 ||
        (watched && (!date || date < '1890-01-01')) || (row.Date.trim() && !logged_on) ||
        (letterboxd_uri?.length ?? 0) > 2048 || (row.Review?.length ?? 0) > 20000) {
      skipped.push(title || `Row ${i + 2}`);
      continue;
    }
    entries.push({ title, year, date, logged_on, letterboxd_uri, note: row.Review ?? '', tags: cleanTags((row.Tags ?? '').split(',')) });
  }
  return { kind, total: rows.length, entries, skipped };
}

export const titleKey = (e: Pick<Imported, 'title' | 'year'>) => JSON.stringify([e.title.toLowerCase(), e.year]);

// Group repeated searches, but keep an independent choice for each Letterboxd film.
export async function matchEntries(entries: Imported[], known: Map<string, Candidate>,
  search: (queries: { title: string; year: number }[]) => Promise<Candidate[][]>,
  progress: (done: number, total: number) => void) {
  const queries = new Map<string, { title: string; year: number }>();
  const cached = entries.map(e => {
    const previous = e.letterboxd_uri && known.get(e.letterboxd_uri);
    if (previous && previous.year === e.year) return previous;
    queries.set(titleKey(e), { title: e.title, year: e.year });
    return null;
  });
  const unique = [...queries.values()];
  const results = new Map<string, Candidate[]>();
  for (let i = 0; i < unique.length; i += 12) {
    progress(i, unique.length);
    const batch = unique.slice(i, i + 12);
    const hits = await search(batch);
    if (hits.length !== batch.length) throw new Error('Incomplete match results');
    batch.forEach((q, j) => results.set(titleKey(q), hits[j]));
  }
  const ready: Matched[] = [], pending: Pending[] = [], unmatched: Imported[] = [];
  entries.forEach((entry, i) => {
    const hit = cached[i];
    const choices = hit ? [hit] : results.get(titleKey(entry))!;
    if (choices.length === 1) ready.push({ ...entry, tmdb_id: choices[0].tmdb_id });
    else if (choices.length) pending.push({ entry, choices });
    else unmatched.push(entry);
  });
  return { ready, pending, unmatched };
}
