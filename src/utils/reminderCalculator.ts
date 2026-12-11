import { MinistryEvent, ScheduleItem, UserProfile } from '../types';
import { formatDatePtBr } from './formatters';

/**
 * Checks whether an event occurs roughly 24 hours from the reference date (e.g., target event date matches tomorrow's date)
 */
export function isEvent24HoursAhead(
  eventDate: string,
  referenceDate: Date = new Date()
): boolean {
  if (!eventDate) return false;
  const tomorrow = new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];
  return eventDate === tomorrowStr;
}

export interface ReminderCandidate {
  member: UserProfile;
  schedule: ScheduleItem;
  event: MinistryEvent;
  channels: {
    push: boolean;
    email: boolean;
  };
}

/**
 * Filters confirmed members who have personal reminders enabled,
 * and determines active channels (push, email).
 */
export function filterConfirmedMembersForReminder(
  event: MinistryEvent,
  schedules: ScheduleItem[],
  members: UserProfile[]
): ReminderCandidate[] {
  const memberMap = new Map<string, UserProfile>();
  members.forEach((m) => memberMap.set(m.uid, m));

  const candidates: ReminderCandidate[] = [];

  for (const s of schedules) {
    if (s.eventId !== event.id) continue;
    // Strictly only confirmed members receive 24h reminders
    if (s.status !== 'Confirmado') continue;

    const member = memberMap.get(s.memberId);
    if (!member) continue;

    // Check if reminders are enabled
    const prefs = member.scheduleReminders;
    if (!prefs || !prefs.enabled) continue;

    const pushActive = !!prefs.pushEnabled;
    const emailActive = !!prefs.emailEnabled && !!member.email;

    // If at least one channel is active
    if (pushActive || emailActive) {
      candidates.push({
        member,
        schedule: s,
        event,
        channels: {
          push: pushActive,
          email: emailActive,
        },
      });
    }
  }

  return candidates;
}

/**
 * Builds the notification payload for the 24h scale reminder
 */
export function buildReminderNotificationPayload(
  event: MinistryEvent,
  member: UserProfile,
  schedule: ScheduleItem
): { title: string; message: string; targetPath: string } {
  const formattedDate = formatDatePtBr(event.date);
  const title = `⏰ Lembrete de Escala (Amanhã): ${event.title}`;
  const message = `Olá, ${member.displayName}! Lembramos que amanhã (${formattedDate}) às ${event.startTime} você está escalado(a) como ${schedule.roleName} no ${event.location}.${event.rehearsalTimes ? ` Passagem de som: ${event.rehearsalTimes}.` : ''} Bom ensaio e louvor!`;

  return {
    title,
    message,
    targetPath: 'schedules',
  };
}
