type Film = { id: string; title: string; year: number; director: string; tmdbId: number };
type Post = { id: string; authorId: string; at: number; body: string; replyTo?: string };
type Thread = { id: string; title: string; filmIds: string[]; posts: Post[] };

const tags: Record<string, string[]> = { l1: ['70s', 'paranoia'], l2: ['70s', 'slow cinema'], l4: ['70s'], l5: ['paranoia'] };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const film = (id: string, title: string, year: number, director: string, tmdbId: number): Film => ({ id, title, year, director, tmdbId });

export const films: Film[] = [
  film('2001', '2001: A Space Odyssey', 1968, 'Stanley Kubrick', 62),
  film('all-about-eve', 'All About Eve', 1950, 'Joseph L. Mankiewicz', 705),
  film('all-presidents-men', "All the President's Men", 1976, 'Alan J. Pakula', 891),
  film('apocalypse-now', 'Apocalypse Now', 1979, 'Francis Ford Coppola', 28),
  film('barry-lyndon', 'Barry Lyndon', 1975, 'Stanley Kubrick', 3175),
  film('blow-out', 'Blow Out', 1981, 'Brian De Palma', 11644),
  film('blow-up', 'Blow-Up', 1966, 'Michelangelo Antonioni', 1052),
  film('blue-velvet', 'Blue Velvet', 1986, 'David Lynch', 793),
  film('chinatown', 'Chinatown', 1974, 'Roman Polanski', 829),
  film('close-up', 'Close-Up', 1990, 'Abbas Kiarostami', 30017),
  film('chungking-express', 'Chungking Express', 1994, 'Wong Kar-wai', 11104),
  film('citizen-kane', 'Citizen Kane', 1941, 'Orson Welles', 15),
  film('cleo', 'Cléo from 5 to 7', 1962, 'Agnès Varda', 499),
  film('cure', 'Cure', 1997, 'Kiyoshi Kurosawa', 36095),
  film('dog-day', 'Dog Day Afternoon', 1975, 'Sidney Lumet', 968),
  film('do-the-right-thing', 'Do the Right Thing', 1989, 'Spike Lee', 925),
  film('french-connection', 'The French Connection', 1971, 'William Friedkin', 1051),
  film('high-and-low', 'High and Low', 1963, 'Akira Kurosawa', 12493),
  film('house', 'House', 1977, 'Nobuhiko Obayashi', 25623),
  film('in-the-mood', 'In the Mood for Love', 2000, 'Wong Kar-wai', 843),
  film('jeanne-dielman', 'Jeanne Dielman, 23, quai du Commerce, 1080 Bruxelles', 1975, 'Chantal Akerman', 44012),
  film('killer-of-sheep', 'Killer of Sheep', 1978, 'Charles Burnett', 27432),
  film('klute', 'Klute', 1971, 'Alan J. Pakula', 466),
  film('late-spring', 'Late Spring', 1949, 'Yasujirō Ozu', 20530),
  film('m', 'M', 1931, 'Fritz Lang', 832),
  film('mulholland', 'Mulholland Drive', 2001, 'David Lynch', 1018),
  film('network', 'Network', 1976, 'Sidney Lumet', 10774),
  film('paris-texas', 'Paris, Texas', 1984, 'Wim Wenders', 655),
  film('parasite', 'Parasite', 2019, 'Bong Joon-ho', 496243),
  film('persona', 'Persona', 1966, 'Ingmar Bergman', 797),
  film('playtime', 'Playtime', 1967, 'Jacques Tati', 10227),
  film('portrait', 'Portrait of a Lady on Fire', 2019, 'Céline Sciamma', 531428),
  film('rear-window', 'Rear Window', 1954, 'Alfred Hitchcock', 567),
  film('seven-samurai', 'Seven Samurai', 1954, 'Akira Kurosawa', 346),
  film('stalker', 'Stalker', 1979, 'Andrei Tarkovsky', 1398),
  film('sunset-blvd', 'Sunset Boulevard', 1950, 'Billy Wilder', 599),
  film('taxi-driver', 'Taxi Driver', 1976, 'Martin Scorsese', 103),
  film('conversation', 'The Conversation', 1974, 'Francis Ford Coppola', 592),
  film('godfather', 'The Godfather', 1972, 'Francis Ford Coppola', 238),
  film('graduate', 'The Graduate', 1967, 'Mike Nichols', 37247),
  film('lives-of-others', 'The Lives of Others', 2006, 'Florian Henckel von Donnersmarck', 582),
  film('third-man', 'The Third Man', 1949, 'Carol Reed', 1092),
  film('vertigo', 'Vertigo', 1958, 'Alfred Hitchcock', 426),
  film('yi-yi', 'Yi Yi', 2000, 'Edward Yang', 25538),
];

export const isoDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function makeSeed() {
  const now = Date.now();
  const day = (n: number) => isoDay(now - n * DAY);

  /** Rows are [author, hours ago, body, index of the post it answers]. */
  const thread = (id: string, title: string, filmIds: string[], rows: [string, number, string, number?][]): Thread => ({
    id, title, filmIds,
    posts: rows.map(([authorId, hours, body, to], i): Post => ({
      id: `${id}-${i}`, authorId, at: now - hours * HOUR, body, replyTo: to === undefined ? undefined : `${id}-${to}`,
    })),
  });

  return {
    meId: 'you',
    films,
    members: [
      { id: 'you', name: 'Guest', bio: '' },
      { id: 'ines', name: 'Ines', bio: 'I rewatch more than I watch.' },
      { id: 'theo', name: 'Theo', bio: 'Mostly 1970s thrillers. Happy to be argued out of anything I post.' },
      { id: 'mara', name: 'Mara', bio: 'Endings, mostly.' },
      { id: 'wren', name: 'Wren', bio: 'Slow films, and horror that behaves like a slow film.' },
      { id: 'dev', name: 'Dev', bio: 'Working through Kubrick in order.' },
      { id: 'sam', name: 'Sam', bio: 'Hong Kong, Taiwan, anything shot in a hallway.' },
    ],
    logs: [
      { id: 'l1', memberId: 'you', filmId: 'conversation', date: day(1), note: "He ruins his own apartment looking for the microphone. Is the film sorry for him? I can't tell if he deserves it." },
      { id: 'l2', memberId: 'you', filmId: 'jeanne-dielman', date: day(6), note: 'The potatoes. I was more tense about the potatoes than about any thriller this year.' },
      { id: 'l3', memberId: 'you', filmId: 'graduate', date: day(10), note: 'Their faces on the bus. Watch it again before deciding.' },
      { id: 'l4', memberId: 'you', filmId: 'barry-lyndon', date: day(23), note: '' },
      { id: 'l5', memberId: 'you', filmId: 'blow-out', date: day(760), note: '' },
      { id: 'l6', memberId: 'ines', filmId: 'conversation', date: day(2), note: '' },
      { id: 'l7', memberId: 'theo', filmId: 'conversation', date: day(34), note: '' },
      { id: 'l8', memberId: 'theo', filmId: 'blow-out', date: day(5), note: '' },
      { id: 'l9', memberId: 'theo', filmId: 'klute', date: day(9), note: '' },
      { id: 'l10', memberId: 'mara', filmId: 'conversation', date: day(2600), note: '' },
      { id: 'l11', memberId: 'mara', filmId: 'graduate', date: day(4), note: '' },
      { id: 'l12', memberId: 'wren', filmId: 'cure', date: day(3), note: '' },
      { id: 'l13', memberId: 'wren', filmId: 'jeanne-dielman', date: day(8), note: '' },
      { id: 'l14', memberId: 'dev', filmId: 'barry-lyndon', date: day(7), note: '' },
      { id: 'l15', memberId: 'dev', filmId: '2001', date: day(40), note: '' },
      { id: 'l16', memberId: 'sam', filmId: 'in-the-mood', date: day(240), note: '' },
      { id: 'l17', memberId: 'sam', filmId: 'yi-yi', date: day(15), note: '' },
      { id: 'l18', memberId: 'ines', filmId: 'jeanne-dielman', date: day(300), note: '' },
      { id: 'l19', memberId: 'sam', filmId: 'cure', date: day(90), note: '' },
      { id: 'l20', memberId: 'mara', filmId: 'vertigo', date: day(55), note: '' },
    ].map((l) => ({ ...l, tags: tags[l.id] ?? [] })),
    flags: [
      { memberId: 'ines', filmId: 'conversation', at: now - 2 * DAY },
      { memberId: 'theo', filmId: 'blow-out', at: now - 4 * DAY },
      { memberId: 'wren', filmId: 'cure', at: now - 3 * DAY },
    ],
    threads: [
      thread('jeanne', 'I think Jeanne Dielman is a suspense film', ['jeanne-dielman'], [
        ['wren', 120, 'By the second evening I was watching a pot of potatoes the way I would watch a bomb under a table. Nothing has happened, and I know exactly what it would look like if something did. Is there a better definition of suspense?'],
        ['ines', 98, 'It also teaches you the rules first, which is what a good thriller does. The whole first day is there so that you notice a button left undone on the second.', 0],
        ['dev', 75, "I'm not convinced. Suspense needs me to want something for her, and I never knew what she wanted.", 0],
        ['wren', 70, 'Maybe she wants the day to hold together. I wanted that so badly it was embarrassing.', 2],
        ['mara', 27, 'Then does the ending break the suspense or pay it off? I felt cheated the first time. A killing is what an ordinary thriller would have given me.', 0],
        ['sam', 3, 'For me the ending is the long sit at the table afterwards. The killing is only how she gets there.', 4],
      ]),
      thread('listening', 'Is Blow Out crueler to its hero than The Conversation?', ['conversation'], [
        ['theo', 96, "Harry Caul mishears one sentence. Jack Terry hears everything correctly and it doesn't help. I think De Palma's film is crueler, because being right is worth nothing in it."],
        ['mara', 80, 'Coppola is crueler. Jack fails someone he loves. Harry fails people he never let himself care about, and the film makes him know the difference.', 0],
        ['ines', 30, "What Jack does with the scream settles it for me. He turns the worst moment of his life into work. Harry at least can't work anymore.", 0],
        ['theo', 1, 'So one is destroyed by his craft and the other hides in it. I need to rewatch both in one night.', 2],
      ]),
      thread('graduate', 'Disagree with me: The Graduate ends happily', ['graduate'], [
        ['mara', 60, 'Everyone reads the bus as dread. I see two people who have never made a decision before, frightened by how it feels. That is as close to freedom as the film gets.'],
        ['dev', 45, "Their smiles fade at different times, though. If it were shared fear, I'd believe you. They're each alone on that seat.", 0],
        ['wren', 26, 'She looks at him and he never looks back. I kept waiting for it.', 1],
      ]),
      thread('punishment', 'Is the ending of The Conversation a punishment?', ['conversation'], [
        ['ines', 46, "Harry pulls up his own floor and finds nothing. I can't tell if the film pities him or thinks he earned it. What makes you lean one way?"],
        ['theo', 28, 'To me it is a confession. He goes to the priest and starts with stolen newspapers. Tearing up the apartment is the first time he searches himself.', 0],
        ['mara', 24, 'I disagree. A confession needs a listener who can forgive you. The only one here is whoever planted the bug.', 1],
        ['theo', 0.4, 'That is a better reading than mine, and a bleaker one. So is the saxophone for the bug, or for himself?', 2],
      ]),
      thread('cure', 'Does anyone in Cure act freely?', ['cure'], [
        ['wren', 70, 'Mamiya mostly asks people who they are. I keep wondering if he plants anything at all, or if he only removes the reason not to.'],
        ['sam', 50, 'Then Takabe is the scariest person in it. He is the one who has the most practice at holding something down.', 0],
        ['ines', 20, 'I read the last scene at the restaurant as proof that it spreads. Now I want to know who was already carrying it.', 1],
      ]),
      thread('barry', 'Is Barry Lyndon cold, or is the narrator?', ['barry-lyndon'], [
        ['dev', 50, 'The narrator tells you the bad news before it happens, so you get no hope and no shock. But look at the faces he talks over. I think the pictures are grieving and the voice is not.'],
        ['ines', 25, 'Yes. The candlelight is doing all the feeling that nobody in the room is allowed to do.', 0],
      ]),
      thread('corridors', 'What do the corridors remember?', ['in-the-mood'], [
        ['sam', 5800, 'We see the same hallways so often that I started to feel they knew more than the two people walking through them.'],
        ['mara', 5750, 'We almost never see the spouses, so the rooms become the only witnesses.', 0],
        ['wren', 48, 'Came here eight months late, just saw it. The wall at Angkor Wat is the last corridor. It is the only one that gets told.', 0],
      ]),
      thread('saxophone', 'What does the saxophone give Harry?', ['conversation'], [
        ['mara', 520, 'He plays along with records, so even his music is a conversation with people who cannot hear him.'],
        ['dev', 500, 'Until the end. No record, no applause from the record. First time he plays alone.', 0],
      ]),
      thread('klute', 'Does Klute belong to Bree or to the tapes?', ['klute'], [
        ['theo', 220, "Her voice keeps getting taken from her and played back. Then the last thing we hear is her, contradicting what we're looking at. I think she gets the film back in that moment."],
        ['mara', 200, 'Or she has become one more recording laid over a picture. I go back and forth.', 0],
      ]),
    ],
  };
}
