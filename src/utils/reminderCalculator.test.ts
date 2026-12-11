import { describe, it, expect } from 'vitest';
import {
  isEvent24HoursAhead,
  filterConfirmedMembersForReminder,
  buildReminderNotificationPayload,
} from './reminderCalculator';
import { MinistryEvent, ScheduleItem, UserProfile } from '../types';

describe('Cálculo de Lembretes de Escala com 24h de Antecedência (reminderCalculator)', () => {
  it('isEvent24HoursAhead correctly detects events 24 hours ahead (tomorrow)', () => {
    const baseDate = new Date('2026-11-10T10:00:00Z');
    // Tomorrow is 2026-11-11
    expect(isEvent24HoursAhead('2026-11-11', baseDate)).toBe(true);
    // Today or day after tomorrow should be false
    expect(isEvent24HoursAhead('2026-11-10', baseDate)).toBe(false);
    expect(isEvent24HoursAhead('2026-11-12', baseDate)).toBe(false);
  });

  it('filterConfirmedMembersForReminder strictly filters confirmed members with active reminder preferences', () => {
    const event: MinistryEvent = {
      id: 'ev_1',
      title: 'Culto de Domingo Manhã',
      type: 'Culto de Domingo',
      date: '2026-11-15',
      startTime: '10:00',
      location: 'Templo Sede',
      rehearsalTimes: '09:00',
      createdBy: 'admin',
      createdAt: '',
      updatedAt: '',
    };

    const members: UserProfile[] = [
      {
        uid: 'user_confirmed_with_prefs',
        displayName: 'Alice Silva',
        email: 'alice@mavn.com',
        role: 'membro',
        status: 'aprovado',
        scheduleReminders: {
          enabled: true,
          pushEnabled: true,
          emailEnabled: true,
        },
        createdAt: '',
        updatedAt: '',
      },
      {
        uid: 'user_confirmed_without_prefs',
        displayName: 'Bruno Costa',
        email: 'bruno@mavn.com',
        role: 'membro',
        status: 'aprovado',
        scheduleReminders: {
          enabled: false,
          pushEnabled: false,
          emailEnabled: false,
        },
        createdAt: '',
        updatedAt: '',
      },
      {
        uid: 'user_pending_confirmation',
        displayName: 'Carlos Souza',
        email: 'carlos@mavn.com',
        role: 'membro',
        status: 'aprovado',
        scheduleReminders: {
          enabled: true,
          pushEnabled: true,
          emailEnabled: false,
        },
        createdAt: '',
        updatedAt: '',
      },
    ];

    const schedules: ScheduleItem[] = [
      {
        id: 'sch_1',
        eventId: 'ev_1',
        memberId: 'user_confirmed_with_prefs',
        memberName: 'Alice Silva',
        roleName: 'Vocal/Ministro',
        status: 'Confirmado',
        updatedBy: 'admin',
        updatedAt: '',
      },
      {
        id: 'sch_2',
        eventId: 'ev_1',
        memberId: 'user_confirmed_without_prefs',
        memberName: 'Bruno Costa',
        roleName: 'Teclado/Piano',
        status: 'Confirmado',
        updatedBy: 'admin',
        updatedAt: '',
      },
      {
        id: 'sch_3',
        eventId: 'ev_1',
        memberId: 'user_pending_confirmation',
        memberName: 'Carlos Souza',
        roleName: 'Bateria/Percussão',
        status: 'Aguardando confirmação', // NOT confirmed!
        updatedBy: 'admin',
        updatedAt: '',
      },
    ];

    const candidates = filterConfirmedMembersForReminder(event, schedules, members);

    // Only Alice should be selected: confirmed AND enabled preferences
    expect(candidates).toHaveLength(1);
    expect(candidates[0].member.uid).toBe('user_confirmed_with_prefs');
    expect(candidates[0].schedule.roleName).toBe('Vocal/Ministro');
    expect(candidates[0].channels.push).toBe(true);
    expect(candidates[0].channels.email).toBe(true);
  });

  it('buildReminderNotificationPayload formats respectful, clear text for rehearsal', () => {
    const event: MinistryEvent = {
      id: 'ev_2',
      title: 'Culto de Quinta da Família',
      type: 'Culto de Quinta',
      date: '2026-11-20',
      startTime: '19:30',
      location: 'Templo Central',
      rehearsalTimes: '18:45',
      createdBy: 'admin',
      createdAt: '',
      updatedAt: '',
    };

    const member: UserProfile = {
      uid: 'u_test',
      displayName: 'Daniel Lima',
      email: 'daniel@mavn.com',
      role: 'membro',
      status: 'aprovado',
      createdAt: '',
      updatedAt: '',
    };

    const schedule: ScheduleItem = {
      id: 's_test',
      eventId: 'ev_2',
      memberId: 'u_test',
      memberName: 'Daniel Lima',
      roleName: 'Baixo',
      status: 'Confirmado',
      updatedBy: 'admin',
      updatedAt: '',
    };

    const payload = buildReminderNotificationPayload(event, member, schedule);
    expect(payload.title).toMatch(/Lembrete de Escala/);
    expect(payload.title).toMatch(/Culto de Quinta da Família/);
    expect(payload.message).toMatch(/Daniel Lima/);
    expect(payload.message).toMatch(/Baixo/);
    expect(payload.message).toMatch(/19:30/);
    expect(payload.message).toMatch(/18:45/);
  });
});
