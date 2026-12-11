import { describe, it, expect } from 'vitest';
import { generateScheduleWithAi, memberCanPlayRole } from './aiScheduleGenerator';
import { MinistryEvent, UserProfile, ScheduleItem } from '../types';

describe('Geração Inteligente de Escalas e Rodízio Ministerial (aiScheduleGenerator)', () => {
  it('memberCanPlayRole normalizes and matches official musical roles', () => {
    const member: UserProfile = {
      uid: 'u1',
      email: 'test@example.com',
      displayName: 'João Silva',
      role: 'membro',
      status: 'aprovado',
      musicalRoles: ['Vocal/Ministro', 'Violão Acústico'],
      createdAt: '',
      updatedAt: '',
    };

    expect(memberCanPlayRole(member, 'Vocal/Ministro')).toBe(true);
    expect(memberCanPlayRole(member, 'Backing Vocal')).toBe(true);
    expect(memberCanPlayRole(member, 'Violão')).toBe(true);
    expect(memberCanPlayRole(member, 'Bateria/Percussão')).toBe(false);
    expect(memberCanPlayRole(member, 'Baixo')).toBe(false);
  });

  it('generateScheduleWithAi strictly excludes members with unavailableDates for event date', async () => {
    const event: MinistryEvent = {
      id: 'evt_sunday',
      title: 'Culto de Celebração',
      type: 'Culto de Domingo',
      date: '2026-11-15',
      startTime: '18:00',
      location: 'Templo Principal',
      createdBy: 'admin_1',
      createdAt: '',
      updatedAt: '',
    };

    const members: UserProfile[] = [
      {
        uid: 'u_bass_1',
        email: 'bass1@example.com',
        displayName: 'Baixista Indisponível',
        role: 'membro',
        status: 'aprovado',
        musicalRoles: ['Baixo'],
        unavailableDates: ['2026-11-15'], // Blocked on this date!
        createdAt: '',
        updatedAt: '',
      },
      {
        uid: 'u_bass_2',
        email: 'bass2@example.com',
        displayName: 'Baixista Disponível',
        role: 'membro',
        status: 'aprovado',
        musicalRoles: ['Baixo'],
        unavailableDates: ['2026-11-22'], // Blocked on another date, available today
        createdAt: '',
        updatedAt: '',
      },
    ];

    const result = await generateScheduleWithAi({
      event,
      approvedMembers: members,
      availabilities: [],
      monthSchedules: [],
      rolesToFill: ['Baixo'],
    });

    // Verify only available member is scheduled
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].memberId).toBe('u_bass_2');
    expect(result.suggestions[0].memberName).toBe('Baixista Disponível');
    expect(result.suggestions.some((s) => s.memberId === 'u_bass_1')).toBe(false);
  });

  it('generateScheduleWithAi emits scarcity warning and never forces unavailable member when all candidates are blocked', async () => {
    const event: MinistryEvent = {
      id: 'evt_thursday',
      title: 'Culto de Oração',
      type: 'Culto de Quinta',
      date: '2026-11-19',
      startTime: '19:30',
      location: 'Templo Principal',
      createdBy: 'admin_1',
      createdAt: '',
      updatedAt: '',
    };

    const members: UserProfile[] = [
      {
        uid: 'u_drum_1',
        email: 'drum1@example.com',
        displayName: 'Baterista Viajando',
        role: 'membro',
        status: 'aprovado',
        musicalRoles: ['Bateria/Percussão'],
        unavailableDates: ['2026-11-19'], // Blocked!
        createdAt: '',
        updatedAt: '',
      },
    ];

    const result = await generateScheduleWithAi({
      event,
      approvedMembers: members,
      availabilities: [],
      monthSchedules: [],
      rolesToFill: ['Bateria/Percussão'],
    });

    // Must NOT schedule the unavailable drummer
    expect(result.suggestions).toHaveLength(0);

    // Must include clear, friendly scarcity warning
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toMatch(
      /Não há voluntários disponíveis para a função "Bateria\/Percussão" no dia 19\/11\/2026/
    );
  });

  it('generateScheduleWithAi prioritizes fair rotation among available members', async () => {
    const event: MinistryEvent = {
      id: 'evt_rotation',
      title: 'Culto de Domingo',
      type: 'Culto de Domingo',
      date: '2026-11-08',
      startTime: '18:00',
      location: 'Templo Principal',
      createdBy: 'admin_1',
      createdAt: '',
      updatedAt: '',
    };

    const members: UserProfile[] = [
      {
        uid: 'u_voc_1',
        email: 'voc1@example.com',
        displayName: 'Vocal que tocou 3x',
        role: 'membro',
        status: 'aprovado',
        musicalRoles: ['Vocal/Ministro'],
        createdAt: '',
        updatedAt: '',
      },
      {
        uid: 'u_voc_2',
        email: 'voc2@example.com',
        displayName: 'Vocal que tocou 0x',
        role: 'membro',
        status: 'aprovado',
        musicalRoles: ['Vocal/Ministro'],
        createdAt: '',
        updatedAt: '',
      },
    ];

    // Month schedules simulating u_voc_1 played 3 times this month
    const monthSchedules: ScheduleItem[] = [
      {
        id: 's1',
        eventId: 'e1',
        memberId: 'u_voc_1',
        memberName: '',
        roleName: 'Vocal/Ministro',
        status: 'Confirmado',
        updatedBy: '',
        updatedAt: '',
      },
      {
        id: 's2',
        eventId: 'e2',
        memberId: 'u_voc_1',
        memberName: '',
        roleName: 'Vocal/Ministro',
        status: 'Confirmado',
        updatedBy: '',
        updatedAt: '',
      },
      {
        id: 's3',
        eventId: 'e3',
        memberId: 'u_voc_1',
        memberName: '',
        roleName: 'Vocal/Ministro',
        status: 'Confirmado',
        updatedBy: '',
        updatedAt: '',
      },
    ];

    const result = await generateScheduleWithAi({
      event,
      approvedMembers: members,
      availabilities: [],
      monthSchedules,
      rolesToFill: ['Vocal/Ministro'],
    });

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].memberId).toBe('u_voc_2');
    expect(result.suggestions[0].memberName).toBe('Vocal que tocou 0x');
  });
});
