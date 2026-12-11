import { describe, it, expect } from 'vitest';
import {
  formatDatePtBr,
  generateScheduleWhatsAppText,
  generateRepertoireWhatsAppText,
  generateAnnouncementWhatsAppText,
  parseBirthDate,
  sortMembersByBirthday,
  generateBirthdayCongratulationWhatsAppText,
} from './formatters';
import { MinistryEvent, Repertoire, ScheduleItem, Announcement } from '../types';

describe('Formatadores e Geradores de Texto WhatsApp (formatters)', () => {
  it('formatDatePtBr correctly formats dates', () => {
    expect(formatDatePtBr('2026-11-15')).toBe('15/11/2026');
  });

  it('generateScheduleWhatsAppText generates clean share text', () => {
    const event: MinistryEvent = {
      id: 'evt_1',
      title: 'Culto de Louvor e Adoração',
      type: 'Culto de Domingo',
      date: '2026-11-15',
      startTime: '18:00',
      endTime: '20:00',
      location: 'Templo Principal',
      rehearsalTimes: 'Domingo 16:30',
      notes: 'Chegar 15 minutos antes para oração',
      createdBy: 'admin_1',
      createdAt: '2026-10-01',
      updatedAt: '2026-10-01',
    };

    const schedules: ScheduleItem[] = [
      {
        id: 'sch_1',
        eventId: 'evt_1',
        memberId: 'user_1',
        memberName: 'Gabriel Silva',
        roleName: 'Vocal Principal',
        status: 'Confirmado',
        updatedBy: 'admin_1',
        updatedAt: '2026-10-02',
      },
      {
        id: 'sch_2',
        eventId: 'evt_1',
        memberId: 'user_2',
        memberName: 'Lucas Teclado',
        roleName: 'Teclado',
        status: 'Aguardando confirmação',
        updatedBy: 'admin_1',
        updatedAt: '2026-10-02',
      },
    ];

    const text = generateScheduleWhatsAppText(event, schedules);
    expect(text).toMatch(/MAVN MUSIC CONNECT - ESCALA/);
    expect(text).toMatch(/Culto de Louvor e Adoração/);
    expect(text).toMatch(/15\/11\/2026 às 18:00/);
    expect(text).toMatch(/Templo Principal/);
    expect(text).toMatch(/Domingo 16:30/);
    expect(text).toMatch(/Gabriel Silva \[✅ Confirmado\]/);
    expect(text).toMatch(/Lucas Teclado \[⏳ Aguardando confirmação\]/);
  });

  it('generateRepertoireWhatsAppText excludes private notes', () => {
    const rep: Repertoire = {
      id: 'rep_1',
      title: 'Culto da Família',
      template: 'domingo',
      date: '2026-11-15',
      notes: 'Nota pública de louvor',
      privateNotes: 'CONFIDENCIAL: Liderança favor observar transição sem bateria',
      songs: [
        {
          position: 1,
          title: 'Bondade de Deus',
          key: 'G',
          minister: 'Mariana',
          notes: 'Público: Entrar suave',
          privateNotes: 'Privado: Não cantar a ponte',
        },
      ],
      offeringSong: {
        position: 5,
        title: 'Vim Para Adorar-te',
        key: 'E',
      },
      createdBy: 'admin_1',
      createdAt: '2026-10-01',
      updatedAt: '2026-10-01',
    };

    const text = generateRepertoireWhatsAppText(rep);
    expect(text).toMatch(/MAVN MUSIC CONNECT - REPERTÓRIO/);
    expect(text).toMatch(/Bondade de Deus/);
    expect(text).toMatch(/Nota pública de louvor/);
    expect(text).toMatch(/Vim Para Adorar-te/);
    // Strict check: Private notes must NEVER appear in the shared text
    expect(text.includes('CONFIDENCIAL')).toBe(false);
    expect(text.includes('Não cantar a ponte')).toBe(false);
  });

  it('generateAnnouncementWhatsAppText formats correctly', () => {
    const announcement: Announcement = {
      id: 'ann_1',
      title: 'Ensaio Geral com Todos os Vocais',
      description: 'Trazer garrafa de água e partituras/letras anotadas.',
      referenceMonth: 'Novembro/2026',
      date: '2026-11-10',
      time: '19:30',
      location: 'Sala de Música',
      authorName: 'Pastor de Música',
      importance: 'Importante',
      status: 'Publicado',
      createdBy: 'admin_1',
      createdAt: '2026-10-01',
      updatedAt: '2026-10-01',
    };

    const text = generateAnnouncementWhatsAppText(announcement);
    expect(text).toMatch(/MAVN MUSIC CONNECT - AVISO/);
    expect(text).toMatch(/Ensaio Geral com Todos os Vocais/);
    expect(text).toMatch(/Novembro\/2026/);
    expect(text).toMatch(/10\/11\/2026/);
    expect(text).toMatch(/Pastor de Música/);
  });

  it('parseBirthDate parses various formats safely without timezone shift', () => {
    // YYYY-MM-DD
    const iso = parseBirthDate('1995-05-14');
    expect(iso).toEqual({ year: 1995, month: 5, day: 14, formattedDayMonth: '14/05' });

    // DD/MM/YYYY
    const br = parseBirthDate('25/12/1990');
    expect(br).toEqual({ year: 1990, month: 12, day: 25, formattedDayMonth: '25/12' });

    // DD-MM-YYYY
    const brDash = parseBirthDate('07-09-1988');
    expect(brDash).toEqual({ year: 1988, month: 9, day: 7, formattedDayMonth: '07/09' });

    // DD/MM without year
    const shortBr = parseBirthDate('03/11');
    expect(shortBr).toEqual({ year: undefined, month: 11, day: 3, formattedDayMonth: '03/11' });

    // Invalid strings or empty
    expect(parseBirthDate('')).toBeNull();
    expect(parseBirthDate(null)).toBeNull();
    expect(parseBirthDate(undefined)).toBeNull();
    expect(parseBirthDate('invalid-date')).toBeNull();
  });

  it('sortMembersByBirthday orders members strictly by day ascending for target month', () => {
    const members = [
      { displayName: 'Carlos Bateria', birthDate: '1990-11-28' },
      { displayName: 'Ana Vocal', birthDate: '1998-11-05' },
      { displayName: 'Marcos Teclado', birthDate: '12/11/1994' },
      { displayName: 'Juliana Baixo', birthDate: '2001-05-14' }, // Different month (May)
      { displayName: 'Sem Data', birthDate: '' },
    ];

    // Test for month 11 (November)
    const result = sortMembersByBirthday(members, 11);
    expect(result).toHaveLength(3);
    expect(result[0].member.displayName).toBe('Ana Vocal');
    expect(result[0].day).toBe(5);
    expect(result[0].formatted).toBe('05/11');

    expect(result[1].member.displayName).toBe('Marcos Teclado');
    expect(result[1].day).toBe(12);
    expect(result[1].formatted).toBe('12/11');

    expect(result[2].member.displayName).toBe('Carlos Bateria');
    expect(result[2].day).toBe(28);
    expect(result[2].formatted).toBe('28/11');

    // Congratulation WhatsApp message
    const msg = generateBirthdayCongratulationWhatsAppText('Ana Silva');
    expect(msg).toMatch(/FELIZ ANIVERSÁRIO, ANA/);
    expect(msg).toMatch(/MAVN Music Connect/);
    expect(msg).toMatch(/Números 6:24-25/);
  });
});
