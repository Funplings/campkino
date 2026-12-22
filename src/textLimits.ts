/** Match Postgres length(text), which counts Unicode code points instead of UTF-16 units. */
export function lengthError(value: string, field: 'title' | 'body' | 'note' | 'reply') {
  const limit = field === 'title' ? 200 : 20_000;
  if (value.length <= limit) return;
  const extra = Array.from(value.trim()).length - limit;
  if (extra > 0) {
    return `Remove ${extra.toLocaleString()} ${extra === 1 ? 'character' : 'characters'} to fit the ${limit.toLocaleString()}-character limit.`;
  }
}
