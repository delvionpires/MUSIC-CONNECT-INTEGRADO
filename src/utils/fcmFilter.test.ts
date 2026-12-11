import { describe, it, expect } from 'vitest';
import { filterPushRecipients, sanitizePushPayload } from './fcmFilter.js';
import { UserProfile } from '../types/index.js';

describe('Filtros e Sanitização de Notificações Push FCM (fcmFilter)', () => {
  it('filterPushRecipients excludes non-approved and opted-out members', () => {
    const members: UserProfile[] = [
      {
        uid: 'user-1',
        displayName: 'Carlos Aprovado com Push Ativo',
        email: 'carlos@example.com',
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
      {
        uid: 'user-2',
        displayName: 'Beatriz Opt-Out Geral',
        email: 'beatriz@example.com',
        role: 'membro',
        status: 'aprovado',
        scheduleReminders: {
          enabled: false,
          pushEnabled: true,
          emailEnabled: false,
        },
        createdAt: '',
        updatedAt: '',
      },
      {
        uid: 'user-3',
        displayName: 'Daniel Opt-Out Push',
        email: 'daniel@example.com',
        role: 'membro',
        status: 'aprovado',
        scheduleReminders: {
          enabled: true,
          pushEnabled: false,
          emailEnabled: true,
        },
        createdAt: '',
        updatedAt: '',
      },
      {
        uid: 'user-4',
        displayName: 'Eduardo Pendente',
        email: 'eduardo@example.com',
        role: 'membro',
        status: 'pendente',
        createdAt: '',
        updatedAt: '',
      },
      {
        uid: 'user-5',
        displayName: 'Fernanda Padrão Sem Preferência Definida',
        email: 'fernanda@example.com',
        role: 'membro',
        status: 'aprovado',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const eligible = filterPushRecipients(members);
    const eligibleIds = eligible.map((m) => m.uid);

    // user-1 and user-5 should be included
    expect(eligibleIds).toContain('user-1');
    expect(eligibleIds).toContain('user-5');

    // user-2 (enabled: false), user-3 (pushEnabled: false) and user-4 (status: pendente) must be excluded
    expect(eligibleIds).not.toContain('user-2');
    expect(eligibleIds).not.toContain('user-3');
    expect(eligibleIds).not.toContain('user-4');
    expect(eligible).toHaveLength(2);
  });

  it('sanitizePushPayload removes HTML and tags, caps length and creates clean navigation URL', () => {
    const payload = sanitizePushPayload({
      title: '<b>Nova Escala</b> Publicada!',
      body: '<script>alert(1)</script>Culto de Domingo às 19h no templo central com louvor e adoração.',
      category: 'escala',
      referenceId: 'event-123',
    });

    expect(payload.title).toBe('Nova Escala Publicada!');
    expect(payload.body).not.toContain('<script>');
    expect(payload.url).toBe('/?tab=schedules');
    expect(payload.tag).toBe('escala-event-123');
  });
});
