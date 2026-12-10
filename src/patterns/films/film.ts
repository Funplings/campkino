/** What a card, a list row or a search result needs to show a film */
export interface Film {
  id: string;
  title: string;
  year: number;
  /** The film's own page */
  href: string;
  /** Poster URL, about 2:3. Without one, a placeholder fills the space. */
  poster?: string;
  /**
   * The average of members' ratings, 1 to 10, and how many there are.
   * Left out when nobody has rated the film yet.
   */
  score?: { average: number; ratings: number };
}

/**
 * Where the film stands with the signed-in member. One or neither, never
 * both: marking a film seen takes it off the watchlist.
 */
export type FilmMark = 'seen' | 'watchlist';

/**
 * A film as the listing needs it: its card, and what the filters ask about.
 *
 * Camp Kino change: genres, country, language and runtime are optional,
 * because the site doesn't copy them from TMDB yet. A filter whose field no
 * film has is not offered.
 */
export interface ListedFilm extends Film {
  genres?: string[];
  /** As shown to people: "France", not a code */
  country?: string;
  /** As shown to people: "French" */
  language?: string;
  /** In minutes */
  runtime?: number;
  /** Cast and crew, by name */
  people: string[];
}
