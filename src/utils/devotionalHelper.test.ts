import { describe, it, expect } from 'vitest';
import {
  getBrasiliaDate,
  getDeterministicAiDevotionalId,
  hasDailyAiDevotional,
  buildDevotionalPrompt,
  BRASILIA_TIMEZONE,
} from './devotionalHelper.js';

describe('Ajudantes de Devocionais e Fuso Horário de Brasília (devotionalHelper)', () => {
  it('getBrasiliaDate returns correct YYYY-MM-DD for America/Sao_Paulo timezone', () => {
    // Test a UTC date at 01:00 UTC (which is 22:00 previous day in Brasilia UTC-3)
    const utcDate = new Date('2026-10-31T01:30:00Z');
    const brasiliaDate = getBrasiliaDate(utcDate);
    expect(brasiliaDate).toBe('2026-10-30');

    // Test during daylight hours
    const daytimeUtc = new Date('2026-10-30T15:00:00Z');
    expect(getBrasiliaDate(daytimeUtc)).toBe('2026-10-30');
  });

  it('getDeterministicAiDevotionalId creates unique idempotent key per date', () => {
    const id1 = getDeterministicAiDevotionalId('2026-10-30');
    const id2 = getDeterministicAiDevotionalId('2026-10-30');
    const id3 = getDeterministicAiDevotionalId('2026-10-31');

    expect(id1).toBe('daily_ai_2026-10-30');
    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
  });

  it('hasDailyAiDevotional prevents duplicate automated devotionals on same date', () => {
    const existingList = [
      { id: 'dev-1', date: '2026-10-29', isAiGenerated: false },
      { id: 'daily_ai_2026-10-30', date: '2026-10-30', isAiGenerated: true },
    ];

    // Should detect existing 2026-10-30 devotional
    expect(hasDailyAiDevotional(existingList, '2026-10-30')).toBe(true);

    // Should allow new devotional for 2026-10-31
    expect(hasDailyAiDevotional(existingList, '2026-10-31')).toBe(false);
  });

  it('buildDevotionalPrompt contains required Brasilia timezone and ministry guidelines', () => {
    const prompt = buildDevotionalPrompt('2026-10-30');
    expect(prompt).toContain(BRASILIA_TIMEZONE);
    expect(prompt).toContain('2026-10-30');
    expect(prompt).toContain('MAVN Music Connect');
    expect(prompt).toContain('músicos');
  });
});
