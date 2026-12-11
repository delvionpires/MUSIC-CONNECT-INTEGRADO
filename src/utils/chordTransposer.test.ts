import { describe, it, expect } from 'vitest';
import {
  transposeRoot,
  transposeChord,
  transposeKey,
  transposeChordSheet,
  isChord,
} from './chordTransposer';

describe('Algoritmo de Transposição de Acordes e Cifras (chordTransposer)', () => {
  it('transposeRoot handles semitone shifts correctly', () => {
    expect(transposeRoot('C', 1)).toBe('C#');
    expect(transposeRoot('C', 2)).toBe('D');
    expect(transposeRoot('G', 2)).toBe('A');
    expect(transposeRoot('B', 1)).toBe('C');
    expect(transposeRoot('C', -1)).toBe('B');
    expect(transposeRoot('Bb', 2)).toBe('C');
    expect(transposeRoot('F#', 1)).toBe('G');
  });

  it('isChord identifies valid musical chords and rejects non-chords', () => {
    expect(isChord('G')).toBe(true);
    expect(isChord('C#m7')).toBe(true);
    expect(isChord('D/F#')).toBe(true);
    expect(isChord('Bb7M')).toBe(true);
    expect(isChord('C#m7/G#')).toBe(true);
    expect(isChord('Asus4')).toBe(true);
    expect(isChord('F#m7(b5)')).toBe(true);

    // Common lyric words that are not chords
    expect(isChord('amor')).toBe(false);
    expect(isChord('Deus')).toBe(false);
    expect(isChord('gloria')).toBe(false);
    expect(isChord('senhor')).toBe(false);
  });

  it('transposeChord handles simple and complex chords with extensions and slash bass', () => {
    // +1 semitone
    expect(transposeChord('C', 1)).toBe('C#');
    expect(transposeChord('G', 1)).toBe('G#');
    expect(transposeChord('Em', 1)).toBe('Fm');
    expect(transposeChord('Am7', 1)).toBe('A#m7');
    expect(transposeChord('D/F#', 1)).toBe('D#/G');
    expect(transposeChord('C#m7/G#', 1)).toBe('Dm7/A');

    // -1 semitone
    expect(transposeChord('D', -1)).toBe('C#');
    expect(transposeChord('A', -1)).toBe('G#');
    expect(transposeChord('F#m', -1)).toBe('Fm');
    expect(transposeChord('G/B', -1)).toBe('F#/A#');

    // Zero shift leaves chord unchanged
    expect(transposeChord('C#m7/G#', 0)).toBe('C#m7/G#');
  });

  it('transposeKey transposes musical keys accurately', () => {
    expect(transposeKey('G', 2)).toBe('A');
    expect(transposeKey('Em', 2)).toBe('F#m');
    expect(transposeKey('Bb', 2)).toBe('C');
    expect(transposeKey('C#m', -1)).toBe('Cm');
    expect(transposeKey('F', -1)).toBe('E');
  });

  it('transposeChordSheet preserves lyrics and transposes chords in both bracketed and line formats', () => {
    // Bracketed format
    const bracketedInput = '[G] Tu és digno de [D/F#] todo louvor, meu [Em7] Senhor';
    const bracketedExpected = '[A] Tu és digno de [E/G#] todo louvor, meu [F#m7] Senhor';
    expect(transposeChordSheet(bracketedInput, 2)).toBe(bracketedExpected);

    // Chord line format
    const chordLineInput = `G      D/F#      Em7
Tu és fiel, Senhor meu Pai
C9       G/B      Am7
Dia após dia, com bênçãos sem fim`;

    const transposed = transposeChordSheet(chordLineInput, 2);
    const lines = transposed.split('\n');

    // Chord line 1 transposed +2 semitones
    expect(lines[0]).toMatch(/A/);
    expect(lines[0]).toMatch(/E\/G#/);
    expect(lines[0]).toMatch(/F#m7/);

    // Lyric line 2 unchanged
    expect(lines[1]).toBe('Tu és fiel, Senhor meu Pai');

    // Chord line 3 transposed +2 semitones
    expect(lines[2]).toMatch(/D9/);
    expect(lines[2]).toMatch(/A\/C#/);
    expect(lines[2]).toMatch(/Bm7/);

    // Lyric line 4 unchanged
    expect(lines[3]).toBe('Dia após dia, com bênçãos sem fim');
  });
});
