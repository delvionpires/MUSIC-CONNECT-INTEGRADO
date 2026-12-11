export type UserRole =
  | 'admin'
  | 'lideranca'
  | 'ministro_responsavel'
  | 'ministro_assistente'
  | 'ministro_auxiliar'
  | 'membro';

export type UserStatus =
  | 'convidado'
  | 'pendente'
  | 'aprovado'
  | 'suspenso'
  | 'revogado';

export const OFFICIAL_MUSICAL_ROLES = [
  'Vocal/Ministro',
  'Backing Vocal',
  'Violão',
  'Guitarra',
  'Baixo',
  'Bateria/Percussão',
  'Teclado/Piano',
  'Sonoplastia/Mesa de Som',
  'Mídia/Projeção/Transmissão',
] as const;

export type MusicalRole = (typeof OFFICIAL_MUSICAL_ROLES)[number];

export interface MemberReminderPreferences {
  enabled: boolean;
  pushEnabled: boolean;
  emailEnabled: boolean;
  pushToken?: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: UserStatus;
  phone?: string;
  birthDate?: string;
  unavailableDates?: string[];
  musicalRoles?: string[];
  scheduleReminders?: MemberReminderPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface MinistryEvent {
  id: string;
  title: string;
  type: 'Culto de Domingo' | 'Culto de Quinta' | 'Ensaio Geral' | 'Vigília' | 'Reunião de Ministério' | 'Outro';
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string;
  location: string;
  description?: string;
  notes?: string;
  rehearsalTimes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type ScheduleStatus =
  | 'Aguardando confirmação'
  | 'Confirmado'
  | 'Solicitou Troca'
  | 'Indisponível';

export interface ScheduleItem {
  present?: boolean;
  id: string;
  eventId: string;
  memberId: string;
  memberName: string;
  memberEmail?: string;
  roleName: string; // From OFFICIAL_MUSICAL_ROLES or specific role
  status: ScheduleStatus;
  swapReason?: string;
  updatedBy: string;
  updatedAt: string;
}

export type AvailabilityStatus = 'Disponível' | 'Indisponível' | 'Não tenho certeza';

export interface MemberAvailability {
  id: string; // `${eventId}_${userId}`
  eventId: string;
  userId: string;
  status: AvailabilityStatus;
  updatedAt: string;
}

export interface Song {
  id: string;
  title: string; // Nome da Música
  key: string; // Tom
  defaultKey?: string; // Tom Padrão
  youtubeUrl?: string; // Link do YouTube
  link?: string; // fallback / compatibility link
  chordsUrl?: string; // Link da Cifra externa
  chordsContent?: string; // Conteúdo textual da cifra com acordes
  bpm?: number | string; // Andamento (BPM)
  timeSignature?: string; // Fórmula de Compasso (ex: '4/4', '6/8')
  audioUrl?: string; // Link ou arquivo de áudio de referência
  minister?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RepertoireSongItem {
  position: number;
  songId?: string;
  title: string;
  key: string;
  link?: string;
  youtubeUrl?: string;
  chordsUrl?: string;
  chordsContent?: string;
  bpm?: number | string;
  timeSignature?: string;
  audioUrl?: string;
  minister?: string;
  notes?: string;
  privateNotes?: string;
}

export interface Repertoire {
  id: string;
  title: string;
  template: 'quinta' | 'domingo' | 'personalizado';
  eventId?: string; // Optional link to event
  eventTitle?: string;
  date?: string;
  songs: RepertoireSongItem[];
  offeringSong?: RepertoireSongItem;
  postSermonSong?: RepertoireSongItem;
  notes?: string;
  privateNotes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type AnnouncementImportance = 'Baixo' | 'Normal' | 'Importante' | 'Urgente';

export interface Announcement {
  id: string;
  title: string;
  description: string;
  referenceMonth: string; // e.g. "Novembro/2026"
  date?: string;
  time?: string;
  location?: string;
  authorName: string;
  importance: AnnouncementImportance;
  status: 'Rascunho' | 'Publicado';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Devotional {
  stage?: 'review' | 'approved' | 'published';
  id: string;
  title: string; // Tema
  bibleRef?: string; // Referência Bíblica
  scripture?: string; // Compatibility
  date: string;
  content: string; // Texto
  mediaUrl?: string; // Mídia Ilustrativa (URL opcional de imagem ou vídeo)
  authorName?: string;
  allowComments: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DevotionalRead {
  id: string; // `${devotionalId}_${userId}`
  devotionalId: string;
  userId: string;
  userName: string;
  readAt: string;
}

export interface DevotionalComment {
  id: string;
  devotionalId: string;
  userId: string;
  userName: string;
  content: string;
  createdAt: string;
}

export interface MinistryTask {
  id: string;
  title: string;
  eventId: string;
  eventTitle?: string;
  assigneeId?: string;
  assigneeName?: string;
  status: 'Pendente' | 'Concluída';
  description?: string;
  dueDate?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InAppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'escala' | 'aviso' | 'tarefa' | 'devocional' | 'acesso';
  targetPath?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  action: 'CRIAR' | 'EDITAR' | 'EXCLUIR' | 'CONFIRMAR_ESCALA' | 'ALTERAR_DISPONIBILIDADE' | 'ALTERAR_PAPEL' | 'APROVAR_MEMBRO';
  entityType: 'escala' | 'evento' | 'repertorio' | 'musica' | 'aviso' | 'devocional' | 'tarefa' | 'usuario' | 'configuracao';
  entityId: string;
  userId: string;
  userEmail: string;
  userName: string;
  summary: string;
  createdAt: string;
}

export interface SystemSettings {
  id: string;
  ministryName: string;
  contactEmail: string;
  contactPhone?: string;
  leadershipNotes?: string;
  updatedAt: string;
}
