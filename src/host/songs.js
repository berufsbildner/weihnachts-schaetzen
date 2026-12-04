// Background music: three traditional Christmas tunes, all in the public domain, arranged here
// (melody in semitones above D4, null = rest, durations in beats; one chord per bar).
//  - "Jingle Bells" (James Lord Pierpont, published 1857): public domain.
//  - "We Wish You a Merry Christmas" (traditional English, West Country, 16th century folk carol): public domain.
//  - "Deck the Halls" (traditional Welsh melody "Nos Galan", 16th century): public domain.
// Everything is transposed to D major so the cue sounds of the game (also in D) fit over it.
const b = (chord, ...notes) => ({ chord, notes });

const jingleA = [
  b('D', [4, 1], [4, 1], [4, 2]),
  b('D', [4, 1], [4, 1], [4, 2]),
  b('D', [4, 1], [7, 1], [0, 1.5], [2, .5]),
  b('D', [4, 4]),
  b('G', [5, 1], [5, 1], [5, 1.5], [5, .5]),
  b('D', [5, 1], [4, 1], [4, 1], [4, .5], [4, .5]),
];
export const SONGS = [
  {
    title: 'Jingle Bells', bpm: 150, bells: 1,
    bars: [
      ...jingleA,
      b('E', [4, 1], [2, 1], [2, 1], [4, 1]),
      b('A', [2, 2], [7, 2]),
      ...jingleA,
      b('A', [7, 1], [7, 1], [5, 1], [2, 1]),
      b('D', [0, 3], [null, 1]),
    ],
  },
  {
    title: 'We Wish You a Merry Christmas', bpm: 132, bells: .7,
    bars: [
      b('A', [-5, 1]),
      b('D', [0, 1], [0, .5], [2, .5], [0, .5], [-1, .5]),
      b('Bm', [-3, 1], [-3, 1], [-3, 1]),
      b('E', [2, 1], [2, .5], [4, .5], [2, .5], [0, .5]),
      b('A', [-1, 1], [-5, 1], [-5, 1]),
      b('F#', [4, 1], [4, .5], [5, .5], [4, .5], [2, .5]),
      b('G', [0, 1], [-3, 1], [-5, .5], [-5, .5]),
      b('A', [-3, 1], [2, 1], [-1, 1]),
      b('D', [0, 2], [null, 1]),
    ],
  },
  {
    title: 'Deck the Halls', bpm: 126, bells: .8,
    bars: [
      b('D', [7, 1.5], [5, .5], [4, 1], [2, 1]),
      b('D', [0, 1], [2, 1], [4, 1], [0, 1]),
      b('A', [2, .5], [4, .5], [5, .5], [2, .5], [4, 1.5], [2, .5]),
      b('D', [0, 1], [-1, 1], [0, 2]),
      b('D', [7, 1.5], [5, .5], [4, 1], [2, 1]),
      b('D', [0, 1], [2, 1], [4, 1], [0, 1]),
      b('A', [2, .5], [4, .5], [5, .5], [2, .5], [4, 1.5], [2, .5]),
      b('D', [0, 1], [-1, 1], [0, 2]),
      b('A', [2, 1.5], [4, .5], [5, 1], [2, 1]),
      b('D', [4, 1.5], [5, .5], [7, 1], [2, 1]),
      b('E', [4, .5], [6, .5], [7, 1], [9, .5], [11, .5], [12, 1]),
      b('A', [11, 1], [9, 1], [7, 2]),
      b('D', [7, 1.5], [5, .5], [4, 1], [2, 1]),
      b('D', [0, 1], [2, 1], [4, 1], [0, 1]),
      b('G', [9, .5], [9, .5], [9, .5], [9, .5], [7, 1.5], [5, .5]),
      b('A', [4, 1], [2, 1], [0, 2]),
    ],
  },
];

// chord name → root (semitones above D) and triad
const ROOT = { D: 0, E: 2, 'F#': 4, G: 5, A: 7, B: 9 };
export function chordTones(name) {
  const minor = name.endsWith('m'), r = ROOT[minor ? name.slice(0, -1) : name];
  return { root: r, tones: [r, r + (minor ? 3 : 4), r + 7] };
}
