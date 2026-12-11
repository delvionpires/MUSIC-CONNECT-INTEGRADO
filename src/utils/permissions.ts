import { UserRole, UserStatus } from '../types';

export function isUserApproved(status?: UserStatus): boolean {
  return status === 'aprovado';
}

export function canManageMembers(role?: UserRole): boolean {
  return role === 'admin';
}

export function canManageEvents(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canManageSchedules(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canManageAnnouncements(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canManageDevotionals(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canManageTasks(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canViewAuditLogs(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canViewPrivateNotes(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canManageRepertoires(role?: UserRole): boolean {
  return (
    role === 'admin' ||
    role === 'lideranca' ||
    role === 'ministro_responsavel' ||
    role === 'ministro_assistente' ||
    role === 'ministro_auxiliar'
  );
}

export function canDeleteRepertoires(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canManageSongLibrary(role?: UserRole): boolean {
  return (
    role === 'admin' ||
    role === 'lideranca' ||
    role === 'ministro_responsavel' ||
    role === 'ministro_assistente' ||
    role === 'ministro_auxiliar'
  );
}

export function canDeleteSongs(role?: UserRole): boolean {
  return role === 'admin' || role === 'lideranca';
}

export function canEditOwnScheduleStatus(
  currentUserId: string,
  scheduleMemberId: string,
  userStatus?: UserStatus
): boolean {
  if (!isUserApproved(userStatus)) return false;
  return currentUserId === scheduleMemberId;
}

export function canEditOwnAvailability(
  currentUserId: string,
  targetUserId: string,
  userStatus?: UserStatus
): boolean {
  if (!isUserApproved(userStatus)) return false;
  return currentUserId === targetUserId;
}

export function canMarkOwnDevotionalRead(
  currentUserId: string,
  readUserId: string,
  userStatus?: UserStatus
): boolean {
  if (!isUserApproved(userStatus)) return false;
  return currentUserId === readUserId;
}

export function getRoleDisplayName(role?: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Administrador';
    case 'lideranca':
      return 'Coordenador(a)';
    case 'ministro_responsavel':
      return 'Ministro Responsável';
    case 'ministro_assistente':
      return 'Ministro Assistente';
    case 'ministro_auxiliar':
      return 'Ministro Assistente';
    case 'membro':
      return 'Membro Comum';
    default:
      return 'Membro Comum';
  }
}

export function getStatusDisplayName(status?: UserStatus): string {
  switch (status) {
    case 'aprovado':
      return 'Aprovado';
    case 'pendente':
      return 'Aguardando Aprovação';
    case 'convidado':
      return 'Convidado';
    case 'suspenso':
      return 'Suspenso';
    case 'revogado':
      return 'Acesso Revogado';
    default:
      return 'Pendente';
  }
}
