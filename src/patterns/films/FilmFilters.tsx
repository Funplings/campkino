import { useEffect, useRef, useState } from 'react';
import { Combobox, Field, MultiSelect, Select, Switch } from '@tangible/ui';
import { LENGTHS, SCORES, type FilmFilterValues, type FilmLength, type filterOptions } from './filtering';

export interface FilmFiltersProps {
  values: FilmFilterValues;
  onChange: (values: FilmFilterValues) => void;
  options: ReturnType<typeof filterOptions>;
  /** Offer "Not seen by me": only a signed-in member has anything seen */
  member: boolean;
}

/**
 * The listing's filters, as one column of labelled fields: beside the grid
 * on a wide screen, in a drawer on a narrow one. Each applies as it's set;
 * there's no Apply button to find. The labels are there for screen readers
 * but not shown: each empty field says what it is ("Any decade"), and each
 * choice reads for itself ("1990s", "Rated 8 and up"), so a visible label
 * would say it twice. Each can be cleared from its own field,
 * and shows nothing chosen when it's cleared from elsewhere (a chip, Clear
 * all).
 *
 * Camp Kino change: a filter is left out when no film has the data for it.
 */
export default function FilmFilters({ values, onChange, options, member }: FilmFiltersProps) {
  const set = (update: Partial<FilmFilterValues>) => onChange({ ...values, ...update });
  return (
    <div className="film-filters">
      {options.genres.length > 0 && (
        <Field>
          <Field.Label hidden>Genre</Field.Label>
          <Field.Control>
            <MultiSelect
              value={values.genres}
              onValueChange={(genres) => set({ genres: genres.map(String) })}
              placeholder="Any genre"
            >
              <MultiSelect.Trigger />
              <MultiSelect.Content>
                {options.genres.map((genre) => (
                  <MultiSelect.Option key={genre} value={genre}>
                    {genre}
                  </MultiSelect.Option>
                ))}
              </MultiSelect.Content>
            </MultiSelect>
          </Field.Control>
        </Field>
      )}

      <FilterSelect
        label="Decade"
        placeholder="Any decade"
        value={values.decade}
        onChange={(decade) => set({ decade: decade === undefined ? undefined : Number(decade) })}
        options={options.decades.map((decade) => ({ value: decade, label: `${decade}s` }))}
      />
      {options.scored && (
        <FilterSelect
          label="Score"
          placeholder="Any score"
          value={values.score}
          onChange={(score) => set({ score: score === undefined ? undefined : Number(score) })}
          options={SCORES.map((score) => ({ value: score, label: `Rated ${score} and up` }))}
        />
      )}
      {options.countries.length > 0 && (
        <FilterSelect
          label="Country"
          placeholder="Any country"
          value={values.country}
          onChange={(country) => set({ country: country === undefined ? undefined : String(country) })}
          options={options.countries.map((country) => ({ value: country, label: country }))}
        />
      )}
      {options.languages.length > 0 && (
        <FilterSelect
          label="Language"
          placeholder="Any language"
          value={values.language}
          onChange={(language) => set({ language: language === undefined ? undefined : String(language) })}
          options={options.languages.map((language) => ({ value: language, label: language }))}
        />
      )}
      {options.timed && (
        <FilterSelect
          label="Length"
          placeholder="Any length"
          value={values.length}
          onChange={(length) => set({ length: length === undefined ? undefined : (String(length) as FilmLength) })}
          options={LENGTHS.map((length) => ({ value: length.value, label: length.label }))}
        />
      )}

      {options.people.length > 0 && (
        <PersonFilter value={values.person} onChange={(person) => set({ person })} people={options.people} />
      )}

      {member && <Switch checked={values.unseen} onCheckedChange={(unseen) => set({ unseen })} label="Not seen by me" />}
    </div>
  );
}

/**
 * Workaround for a gap in TUI (0.3.1): Select and Combobox have no
 * controlled "nothing chosen". `value={undefined}` means "manage it
 * yourself", so a field cleared from outside keeps showing its old choice.
 * Until TUI has one, a cleared field is mounted afresh: this key changes
 * each time the value goes from something to nothing.
 */
function useClearedKey(value: unknown) {
  const state = useRef({ previous: value, key: 0 });
  if (state.current.previous !== undefined && value === undefined) state.current.key += 1;
  state.current.previous = value;
  return state.current.key;
}

/** One choice or none, with the field's own clear button */
function FilterSelect({
  label,
  placeholder,
  value,
  onChange,
  options,
}: {
  label: string;
  placeholder: string;
  value: string | number | undefined;
  onChange: (value: string | number | undefined) => void;
  options: { value: string | number; label: string }[];
}) {
  const key = useClearedKey(value);
  const wrap = useRef<HTMLDivElement>(null);
  // Cleared from the field itself, the fresh field takes focus back
  const refocus = useRef(false);
  useEffect(() => {
    if (refocus.current) wrap.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    refocus.current = false;
  }, [key]);
  return (
    <div ref={wrap}>
      <Field>
        <Field.Label hidden>{label}</Field.Label>
        <Field.Control>
          <Select
            key={key}
            value={value}
            onValueChange={(next) => {
              const cleared = next === undefined || next === '';
              refocus.current = cleared;
              onChange(cleared ? undefined : next);
            }}
            placeholder={placeholder}
            clearable
          >
            <Select.Trigger />
            <Select.Content>
              {options.map((option) => (
                <Select.Option key={option.value} value={option.value}>
                  {option.label}
                </Select.Option>
              ))}
            </Select.Content>
          </Select>
        </Field.Control>
      </Field>
    </div>
  );
}

/** How many names the list shows at once: type more to narrow it */
const PEOPLE_SHOWN = 50;

/**
 * A name from the cast or crew, found by typing: there are far too many to
 * scroll. The list narrows as you type; the field shows the name once
 * picked, and goes back to it (or to empty) if you leave with something
 * half-typed, so the field never shows a name that isn't filtering.
 */
function PersonFilter({
  value,
  onChange,
  people,
}: {
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  people: string[];
}) {
  const key = useClearedKey(value);
  const [typed, setTyped] = useState(value ?? '');
  // Cleared or set from outside (a chip, Clear all): the field follows
  useEffect(() => setTyped(value ?? ''), [value]);

  const q = typed.trim().toLowerCase();
  const matches = q && typed !== value ? people.filter((person) => person.toLowerCase().includes(q)) : people;

  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setTyped(value ?? '');
      }}
    >
      <Field>
        <Field.Label hidden>Cast and crew</Field.Label>
        <Field.Control>
          <Combobox
            key={key}
            value={value}
            onValueChange={(person) => {
              onChange(person ? String(person) : undefined);
              setTyped(person ? String(person) : '');
            }}
            inputValue={typed}
            onInputChange={setTyped}
            placeholder="Any cast or crew"
            clearable
          >
            <Combobox.Content>
              {matches.slice(0, PEOPLE_SHOWN).map((person) => (
                <Combobox.Option key={person} value={person}>
                  {person}
                </Combobox.Option>
              ))}
              {matches.length === 0 && (
                <Combobox.Option value="" disabled>
                  No one by that name
                </Combobox.Option>
              )}
            </Combobox.Content>
          </Combobox>
        </Field.Control>
      </Field>
    </div>
  );
}
