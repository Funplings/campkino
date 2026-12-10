import { Chip, Icon } from '@tangible/ui';
import type { Film, FilmMark } from './film';
import './FilmCard.css';

export interface FilmCardProps {
  film: Film;
  /** The signed-in member's mark on the film, if they have one */
  mark?: FilmMark;
  /**
   * `poster` for a grid: the poster with the title under it. `row` for lists
   * and search results: a small poster beside the title.
   */
  layout?: 'poster' | 'row';
  /** Camp Kino change: leave out the score line on a site that has no ratings */
  scored?: boolean;
}

const MARKS: Record<FilmMark, { label: string; icon: 'system/check' | 'lms/bookmark-fill' }> = {
  seen: { label: 'Seen', icon: 'system/check' },
  watchlist: { label: 'Watchlist', icon: 'lms/bookmark-fill' },
};

const SCORE = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const COUNT = new Intl.NumberFormat('en');

/**
 * One film: poster, title, year and its score out of ten.
 * From the Tangible UI pattern "Film card".
 *
 * - The title is the link, stretched over the whole card, so there is one
 *   link per film and its name is the film's. Put cards in a list: a `<ul>`
 *   with `role="list"`, which Safari drops once the bullets are styled away.
 * - The poster is decoration beside its own title, so its alt is empty.
 *   Without a poster, a placeholder keeps the card's shape.
 * - The score is the plain average of members' ratings. Screen readers get
 *   "out of 10" and the number of ratings; a film nobody has rated says so.
 * - The mark says where the film stands with the signed-in member. Over a
 *   poster it's an icon that opens into its word when the card is hovered or
 *   focused; where there's no hover (touch), and in a row, the word is
 *   always shown. Screen readers get the word either way.
 */
export default function FilmCard({ film, mark, layout = 'poster', scored = true }: FilmCardProps) {
  const marked = mark && MARKS[mark];
  return (
    <div className="film-card" data-layout={layout}>
      <span className="film-card__poster">
        {film.poster ? (
          <img src={film.poster} alt="" width={340} height={500} loading="lazy" decoding="async" />
        ) : (
          <Icon name="system/image" size="lg" className="film-card__no-poster" />
        )}
      </span>
      <span className="film-card__body">
        <a className="film-card__title" href={film.href}>
          {film.title}
        </a>
        <span className="film-card__facts">
          <span>
            {film.year}
            <span className="tui-visually-hidden">. </span>
          </span>
          {!scored ? null : film.score ? (
            <span className="film-card__score">
              <Icon name="system/star-fill" size="xs" />
              {SCORE.format(film.score.average)}
              <span className="tui-visually-hidden">
                {' '}
                out of 10, from {COUNT.format(film.score.ratings)} {film.score.ratings === 1 ? 'rating' : 'ratings'}.{' '}
              </span>
            </span>
          ) : (
            <span>
              No ratings yet
              <span className="tui-visually-hidden">. </span>
            </span>
          )}
        </span>
      </span>
      {marked && (
        <Chip size="xs" theme="secondary" variant="solid" className="film-card__mark" leftIcon={<Icon name={marked.icon} />}>
          <span className="film-card__mark-label">
            <span>{marked.label}</span>
          </span>
        </Chip>
      )}
    </div>
  );
}
