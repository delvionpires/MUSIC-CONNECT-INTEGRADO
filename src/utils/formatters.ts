import { Announcement, MinistryEvent, Repertoire, ScheduleItem } from '../types';

export function formatDatePtBr(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-');
    if (year && month && day) {
      return `${day}/${month}/${year}`;
    }
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('pt-BR');
  } catch {
    return dateStr;
  }
}

export function formatDateTimePtBr(isoStr: string): string {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    return isNaN(d.getTime())
      ? isoStr
      : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return isoStr;
  }
}

/**
 * Generates clean text for sharing a schedule via WhatsApp with team by role and repertoire songs.
 * Strips private notes and administration internals.
 */
export function generateScheduleWhatsAppText(
  event: MinistryEvent,
  schedules: ScheduleItem[],
  repertoire?: Repertoire | null
): string {
  const lines: string[] = [];
  lines.push(`🎵 *MAVN MUSIC CONNECT - ESCALA & CULTO* 🎵`);
  lines.push(`🏛️ *${event.title}*`);
  lines.push(`📅 Data: ${formatDatePtBr(event.date)} às ${event.startTime}${event.endTime ? ` até ${event.endTime}` : ''}`);
  lines.push(`📍 Local: ${event.location}`);

  if (event.rehearsalTimes) {
    lines.push(`⏰ Ensaio: ${event.rehearsalTimes}`);
  }

  if (event.notes) {
    lines.push(`📝 Observações: ${event.notes}`);
  }

  lines.push('');
  lines.push(`👥 *EQUIPE ESCALADA:*`);

  if (!schedules || schedules.length === 0) {
    lines.push(`(Nenhum membro escalado até o momento)`);
  } else {
    schedules.forEach((item) => {
      const statusIcon =
        item.status === 'Confirmado'
          ? '✅'
          : item.status === 'Indisponível'
          ? '❌'
          : item.status === 'Solicitou Troca'
          ? '🔄'
          : '⏳';
      lines.push(`• *${item.roleName}*: ${item.memberName} [${statusIcon} ${item.status}]`);
    });
  }

  // Include repertoire songs if available
  if (repertoire) {
    const validSongs = (repertoire.songs || []).filter(
      (s) => s.title && s.title.trim().length > 0
    );
    if (validSongs.length > 0 || repertoire.offeringSong?.title || repertoire.postSermonSong?.title) {
      lines.push('');
      lines.push(`🎶 *REPERTÓRIO DE LOUVOR:*`);
      validSongs.forEach((song, idx) => {
        const parts = [`${idx + 1}. *${song.title}*`];
        const key = song.key;
        if (key) parts.push(`(Tom: ${key})`);
        if (song.minister) parts.push(`- Min.: ${song.minister}`);
        lines.push(parts.join(' '));
        const yt = song.youtubeUrl || song.link;
        if (yt) lines.push(`   ▶️ YouTube: ${yt}`);
        if (song.chordsUrl) lines.push(`   📄 Cifra: ${song.chordsUrl}`);
      });

      if (repertoire.offeringSong && repertoire.offeringSong.title) {
        lines.push(`🎁 *Oferta:* ${repertoire.offeringSong.title} ${repertoire.offeringSong.key ? `(Tom: ${repertoire.offeringSong.key})` : ''}`);
        const yt = repertoire.offeringSong.youtubeUrl || repertoire.offeringSong.link;
        if (yt) lines.push(`   ▶️ YouTube: ${yt}`);
      }

      if (repertoire.postSermonSong && repertoire.postSermonSong.title) {
        lines.push(`🕊️ *Pós-Palavra:* ${repertoire.postSermonSong.title} ${repertoire.postSermonSong.key ? `(Tom: ${repertoire.postSermonSong.key})` : ''}`);
        const yt = repertoire.postSermonSong.youtubeUrl || repertoire.postSermonSong.link;
        if (yt) lines.push(`   ▶️ YouTube: ${yt}`);
      }
    }
  }

  lines.push('');
  lines.push(`"Cantai-lhe um cântico novo; tocai bem e com júbilo." - Salmos 33:3`);
  lines.push(`_Por favor, acesse o MAVN Music Connect para confirmar sua presença._`);
  return lines.join('\n');
}

/**
 * Generates clean text for sharing a repertoire via WhatsApp.
 * STRICT: Excludes private notes!
 */
export function generateRepertoireWhatsAppText(repertoire: Repertoire): string {
  const lines: string[] = [];
  lines.push(`🎶 *MAVN MUSIC CONNECT - REPERTÓRIO*`);
  lines.push(`📖 *${repertoire.title}*`);
  if (repertoire.date) {
    lines.push(`🗓️ Data: ${formatDatePtBr(repertoire.date)}`);
  }
  if (repertoire.notes) {
    lines.push(`📝 Observação: ${repertoire.notes}`);
  }
  lines.push('');
  lines.push(`🎼 *SEQUÊNCIA DE LOUVOR:*`);

  if (!repertoire.songs || repertoire.songs.length === 0) {
    lines.push(`(Nenhuma música adicionada)`);
  } else {
    repertoire.songs.forEach((song, idx) => {
      const parts = [`${idx + 1}. *${song.title}*`];
      if (song.key) parts.push(`(Tom: ${song.key})`);
      if (song.minister) parts.push(`- Min.: ${song.minister}`);
      lines.push(parts.join(' '));
      if (song.link) lines.push(`   🔗 ${song.link}`);
      if (song.notes) lines.push(`   💡 ${song.notes}`);
    });
  }

  if (repertoire.offeringSong && repertoire.offeringSong.title) {
    lines.push('');
    lines.push(`🌾 *MÚSICA DE OFERTA:*`);
    lines.push(`• *${repertoire.offeringSong.title}* ${repertoire.offeringSong.key ? `(Tom: ${repertoire.offeringSong.key})` : ''} ${repertoire.offeringSong.minister ? `- Min.: ${repertoire.offeringSong.minister}` : ''}`);
    if (repertoire.offeringSong.link) lines.push(`  🔗 ${repertoire.offeringSong.link}`);
  }

  if (repertoire.postSermonSong && repertoire.postSermonSong.title) {
    lines.push('');
    lines.push(`🕊️ *MÚSICA PÓS-PALAVRA:*`);
    lines.push(`• *${repertoire.postSermonSong.title}* ${repertoire.postSermonSong.key ? `(Tom: ${repertoire.postSermonSong.key})` : ''} ${repertoire.postSermonSong.minister ? `- Min.: ${repertoire.postSermonSong.minister}` : ''}`);
    if (repertoire.postSermonSong.link) lines.push(`  🔗 ${repertoire.postSermonSong.link}`);
  }

  return lines.join('\n');
}

/**
 * Generates clean text for sharing an announcement via WhatsApp.
 */
export function generateAnnouncementWhatsAppText(announcement: Announcement): string {
  const lines: string[] = [];
  const priorityIcon =
    announcement.importance === 'Urgente'
      ? '🚨'
      : announcement.importance === 'Importante'
      ? '⚠️'
      : '📢';

  lines.push(`${priorityIcon} *MAVN MUSIC CONNECT - AVISO*`);
  lines.push(`📌 *${announcement.title}*`);
  lines.push(`🗓️ Mês: ${announcement.referenceMonth}`);
  if (announcement.date) lines.push(`📅 Data: ${formatDatePtBr(announcement.date)}`);
  if (announcement.time) lines.push(`⏰ Horário: ${announcement.time}`);
  if (announcement.location) lines.push(`📍 Local: ${announcement.location}`);
  lines.push('');
  lines.push(announcement.description);
  lines.push('');
  lines.push(`✍️ _Responsável: ${announcement.authorName}_`);
  return lines.join('\n');
}

/**
 * Triggers WhatsApp share via web link on explicit user action.
 */
export function openWhatsAppShare(text: string): void {
  const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export interface ParsedBirthDate {
  day: number;
  month: number; // 1 to 12
  year?: number;
  formattedDayMonth: string; // e.g. "14/05"
}

/**
 * Parses birthday string safely without timezone conversion drift.
 * Handles YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, YYYY/MM/DD.
 */
export function parseBirthDate(birthDateStr?: string | null): ParsedBirthDate | null {
  if (!birthDateStr || typeof birthDateStr !== 'string') return null;
  const trimmed = birthDateStr.trim();
  if (!trimmed) return null;

  // Case 1: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        year,
        month,
        day,
        formattedDayMonth: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
      };
    }
  }

  // Case 2: DD/MM/YYYY or DD-MM-YYYY
  const brMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?/);
  if (brMatch) {
    const day = parseInt(brMatch[1], 10);
    const month = parseInt(brMatch[2], 10);
    const year = brMatch[3] ? parseInt(brMatch[3], 10) : undefined;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        year,
        month,
        day,
        formattedDayMonth: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
      };
    }
  }

  return null;
}

/**
 * Checks if a member's birthday falls in the target month (1-12).
 * Defaults to current month if not provided.
 */
export function isBirthdayInMonth(birthDateStr?: string | null, targetMonth?: number): boolean {
  const parsed = parseBirthDate(birthDateStr);
  if (!parsed) return false;
  const monthToCheck = targetMonth !== undefined ? targetMonth : new Date().getMonth() + 1;
  return parsed.month === monthToCheck;
}

/**
 * Filters and sorts members by day of the month ascending (1..31).
 */
export function sortMembersByBirthday<T extends { birthDate?: string }>(
  members: T[],
  targetMonth?: number
): { member: T; day: number; formatted: string }[] {
  const monthToCheck = targetMonth !== undefined ? targetMonth : new Date().getMonth() + 1;

  const result: { member: T; day: number; formatted: string }[] = [];

  for (const m of members) {
    const parsed = parseBirthDate(m.birthDate);
    if (parsed && parsed.month === monthToCheck) {
      result.push({
        member: m,
        day: parsed.day,
        formatted: parsed.formattedDayMonth,
      });
    }
  }

  // Sort by day ascending
  result.sort((a, b) => a.day - b.day);
  return result;
}

/**
 * Generates an uplifting birthday greeting message for WhatsApp sharing.
 */
export function generateBirthdayCongratulationWhatsAppText(memberName: string): string {
  const firstName = memberName ? memberName.split(' ')[0] : 'Irmão(ã)';
  return `🎉 *FELIZ ANIVERSÁRIO, ${firstName.toUpperCase()}!* 🎂\n\nA liderança e toda a equipe do *MAVN Music Connect* louvam a Deus pela sua vida e seu ministério!\n\nQue o Senhor continue derramando graça, unção e sabedoria sobre você neste novo ano de vida.\n\n_"O Senhor te abençoe e te guarde; o Senhor faça resplandecer o seu rosto sobre ti." (Números 6:24-25)_ ✨`;
}
