import { Link } from 'react-router-dom';
import { Icon } from '@tangible/ui';
import type { Film } from './film';
import './FilmCard.css';

export interface FilmCardProps {
  film: Film;
  onOpen?: () => void;
  /**
   * `poster` for a grid: the poster with the title under it. `row` for lists
   * and search results: a small poster beside the title.
   */
  layout?: 'poster' | 'row';
}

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
 */
export default function FilmCard({ film, onOpen, layout = 'poster' }: FilmCardProps) {
  return (
    <div className="film-card" data-layout={layout}>
      <span className="film-card__poster">
        {film.poster ? (
          <img src={film.poster} alt="" width={340} height={500} loading="lazy" decoding="async" />
        ) : (
          <Icon name="image" size="lg" className="film-card__no-poster" />
        )}
      </span>
      <span className="film-card__body">
        <Link className="film-card__title" to={film.href} onClick={onOpen}>
          {film.title}
        </Link>
        <span className="film-card__facts">
          <span>
            {film.year}
            <span className="tui-visually-hidden">. </span>
          </span>
          {film.score ? (
            <span className="film-card__score">
              <Icon name="star-solid" size="xs" />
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
    </div>
  );
}
