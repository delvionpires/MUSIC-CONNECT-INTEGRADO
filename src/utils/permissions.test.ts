import { describe, it, expect } from 'vitest';
import {
  canManageMembers,
  canManageEvents,
  canManageSchedules,
  canManageRepertoires,
  canDeleteRepertoires,
  canViewPrivateNotes,
  canViewAuditLogs,
  canEditOwnScheduleStatus,
  canEditOwnAvailability,
  canMarkOwnDevotionalRead,
  isUserApproved,
} from './permissions';

describe('Permissões e RBAC (Role-Based Access Control)', () => {
  it('User approval checks', () => {
    expect(isUserApproved('aprovado')).toBe(true);
    expect(isUserApproved('pendente')).toBe(false);
    expect(isUserApproved('convidado')).toBe(false);
    expect(isUserApproved('suspenso')).toBe(false);
    expect(isUserApproved('revogado')).toBe(false);
    expect(isUserApproved(undefined)).toBe(false);
  });

  it('RBAC - Admin permissions', () => {
    expect(canManageMembers('admin')).toBe(true);
    expect(canManageEvents('admin')).toBe(true);
    expect(canManageSchedules('admin')).toBe(true);
    expect(canManageRepertoires('admin')).toBe(true);
    expect(canDeleteRepertoires('admin')).toBe(true);
    expect(canViewPrivateNotes('admin')).toBe(true);
    expect(canViewAuditLogs('admin')).toBe(true);
  });

  it('RBAC - Leadership permissions', () => {
    expect(canManageMembers('lideranca')).toBe(false); // Only admin manages members
    expect(canManageEvents('lideranca')).toBe(true);
    expect(canManageSchedules('lideranca')).toBe(true);
    expect(canManageRepertoires('lideranca')).toBe(true);
    expect(canDeleteRepertoires('lideranca')).toBe(true);
    expect(canViewPrivateNotes('lideranca')).toBe(true);
    expect(canViewAuditLogs('lideranca')).toBe(true);
  });

  it('RBAC - Minister (responsavel & assistente/auxiliar) permissions', () => {
    expect(canManageMembers('ministro_responsavel')).toBe(false);
    expect(canManageEvents('ministro_responsavel')).toBe(false);
    expect(canManageSchedules('ministro_responsavel')).toBe(false);
    expect(canManageRepertoires('ministro_responsavel')).toBe(true);
    expect(canManageRepertoires('ministro_assistente')).toBe(true);
    expect(canManageRepertoires('ministro_auxiliar')).toBe(true);
    expect(canDeleteRepertoires('ministro_responsavel')).toBe(false);
    expect(canViewPrivateNotes('ministro_responsavel')).toBe(false);
    expect(canViewAuditLogs('ministro_responsavel')).toBe(false);
  });

  it('RBAC - Common Member restrictions', () => {
    expect(canManageMembers('membro')).toBe(false);
    expect(canManageEvents('membro')).toBe(false);
    expect(canManageSchedules('membro')).toBe(false);
    expect(canManageRepertoires('membro')).toBe(false);
    expect(canDeleteRepertoires('membro')).toBe(false);
    expect(canViewPrivateNotes('membro')).toBe(false);
    expect(canViewAuditLogs('membro')).toBe(false);
  });

  it('Self-only actions for members', () => {
    // Member can update only their own schedule status
    expect(canEditOwnScheduleStatus('user_123', 'user_123', 'aprovado')).toBe(true);
    expect(canEditOwnScheduleStatus('user_123', 'user_456', 'aprovado')).toBe(false);
    expect(canEditOwnScheduleStatus('user_123', 'user_123', 'pendente')).toBe(false);

    // Member can update only their own availability
    expect(canEditOwnAvailability('user_123', 'user_123', 'aprovado')).toBe(true);
    expect(canEditOwnAvailability('user_123', 'user_456', 'aprovado')).toBe(false);

    // Member can mark only their own devotional reading
    expect(canMarkOwnDevotionalRead('user_123', 'user_123', 'aprovado')).toBe(true);
    expect(canMarkOwnDevotionalRead('user_123', 'user_456', 'aprovado')).toBe(false);
  });
});
