/*
  More of what TMDB knows about a film, for the filters on the Films page.
  Like director and poster, these are copied from TMDB and copied again within 6 months (tmdb_at).
  Null means "not copied yet": the film service fills them in the next time it is asked about the film.
*/
alter table public.films
  add column genres   text[] check (cardinality(genres) <= 20),
  add column country  text check (length(country) <= 100),   -- where the film is from, in words: "France"
  add column language text check (length(language) <= 100),  -- its original language, in words: "French"
  add column runtime  int check (runtime between 1 and 1500), -- minutes
  add column top_cast text[] check (cardinality(top_cast) <= 10);
