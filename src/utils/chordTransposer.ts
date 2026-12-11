const SHARP_KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Map of canonical root note to semitone index (0 to 11)
const ROOT_TO_SEMITONE: Record<string, number> = {
  'C': 0, 'B#': 0,
  'C#': 1, 'Db': 1,
  'D': 2,
  'D#': 3, 'Eb': 3,
  'E': 4, 'Fb': 4,
  'F': 5, 'E#': 5,
  'F#': 6, 'Gb': 6,
  'G': 7,
  'G#': 8, 'Ab': 8,
  'A': 9,
  'A#': 10, 'Bb': 10,
  'B': 11, 'Cb': 11,
};

/**
 * Transposes a single note root (e.g. 'C', 'C#', 'Bb') by given semitones (+ or -)
 */
export function transposeRoot(root: string, semitones: number, preferFlats?: boolean): string {
  const currentIdx = ROOT_TO_SEMITONE[root];
  if (currentIdx === undefined) return root;

  let newIdx = (currentIdx + semitones) % 12;
  if (newIdx < 0) newIdx += 12;

  // Determine whether to use flats or sharps
  const useFlats = preferFlats !== undefined ? preferFlats : root.includes('b');
  return useFlats ? FLAT_KEYS[newIdx] : SHARP_KEYS[newIdx];
}

/**
 * Regex matching standard chord structures:
 * e.g. C, C#m, D7M, F#m7, Bbsus4, C#m7/G#, G/B, D/F#
 */
const CHORD_REGEX = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?)(.*))?$/;

/**
 * Checks if a string is a valid musical chord
 */
export function isChord(token: string): boolean {
  const clean = token.trim();
  if (!clean) return false;
  const match = clean.match(CHORD_REGEX);
  if (!match) return false;

  const root = match[1];
  const suffix = match[2];
  const bass = match[3];

  if (ROOT_TO_SEMITONE[root] === undefined) return false;
  if (bass && ROOT_TO_SEMITONE[bass] === undefined) return false;

  // Validate allowed chord suffix characters (including b for flat alterations like b5, b9)
  const validSuffixRegex = /^(m|M|maj|min|dim|aug|sus|add|omit|[0-9+()#°øb\-])*$/;
  return validSuffixRegex.test(suffix);
}

/**
 * Transposes a single chord string (e.g. 'C#m7/G#' or 'G/B' or 'F#')
 */
export function transposeChord(chord: string, semitones: number): string {
  if (semitones === 0) return chord;
  const match = chord.trim().match(CHORD_REGEX);
  if (!match) return chord;

  const root = match[1];
  const suffix = match[2] || '';
  const bass = match[3];
  const bassSuffix = match[4] || '';

  const preferFlats = root.includes('b') || (bass ? bass.includes('b') : false);
  const newRoot = transposeRoot(root, semitones, preferFlats);
  const newBass = bass ? transposeRoot(bass, semitones, preferFlats) : '';

  if (newBass) {
    return `${newRoot}${suffix}/${newBass}${bassSuffix}`;
  }
  return `${newRoot}${suffix}`;
}

/**
 * Transposes a key name (e.g. 'G', 'Em', 'C#m')
 */
export function transposeKey(keyStr: string, semitones: number): string {
  if (!keyStr || semitones === 0) return keyStr;
  const match = keyStr.trim().match(/^([A-G][#b]?)(.*)$/);
  if (!match) return keyStr;
  const root = match[1];
  const suffix = match[2] || '';
  const newRoot = transposeRoot(root, semitones);
  return `${newRoot}${suffix}`;
}

/**
 * Determines whether a line of text is predominantly a chord line vs lyrics
 */
function isChordLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  // Split line by whitespace
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  let chordCount = 0;
  for (const token of tokens) {
    if (isChord(token)) {
      chordCount++;
    }
  }

  // If at least 70% of tokens are valid chords, or if it has chords and no typical portuguese lyric words
  return chordCount / tokens.length >= 0.6;
}

/**
 * Transposes entire chord sheet content by given semitones.
 * Preserves lyrics intact, supports [Bracketed] chords and chord-only lines.
 */
export function transposeChordSheet(content: string, semitones: number): string {
  if (!content || semitones === 0) return content;

  // 1. If content contains bracketed chords [C] [G/B]
  if (content.includes('[') && content.includes(']')) {
    return content.replace(/\[([A-G][#b]?[^\]]*)\]/g, (match, chordInside) => {
      if (isChord(chordInside)) {
        return `[${transposeChord(chordInside, semitones)}]`;
      }
      return match;
    });
  }

  // 2. Otherwise process line-by-line
  const lines = content.split('\n');
  const transposedLines = lines.map((line) => {
    if (!isChordLine(line)) {
      return line;
    }

    // Preserve exact whitespace spacing on chord lines
    // Match tokens or spaces
    return line.replace(/([^\s]+)/g, (token) => {
      if (isChord(token)) {
        return transposeChord(token, semitones);
      }
      return token;
    });
  });

  return transposedLines.join('\n');
}
