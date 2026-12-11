import { UserProfile } from '../types';

export interface PushNotificationPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
  data?: Record<string, string>;
}

/**
 * Filters members who should receive push notifications based on:
 * 1. Status is strictly 'aprovado'
 * 2. Notification preference is enabled (scheduleReminders.enabled !== false)
 * 3. Push preference is enabled (scheduleReminders.pushEnabled !== false)
 * 4. User is not suspended or revoked
 */
export function filterPushRecipients(members: UserProfile[]): UserProfile[] {
  return members.filter((member) => {
    // 1. Must be approved
    if (member.status !== 'aprovado') return false;

    // 2. Check preferences (if defined, respect opt-out; if undefined, default to opt-in)
    if (member.scheduleReminders) {
      if (member.scheduleReminders.enabled === false) return false;
      if (member.scheduleReminders.pushEnabled === false) return false;
    }

    return true;
  });
}

/**
 * Sanitizes notification payloads to ensure no sensitive data is leaked
 */
export function sanitizePushPayload(params: {
  title: string;
  body: string;
  category: 'escala' | 'devocional' | 'aviso';
  referenceId?: string;
}): PushNotificationPayload {
  // Strip any HTML tags or sensitive strings
  const cleanTitle = params.title.replace(/<[^>]*>?/gm, '').trim();
  const cleanBody = params.body
    .replace(/<[^>]*>?/gm, '')
    .slice(0, 150)
    .trim();

  let targetUrl = '/';
  if (params.category === 'escala') targetUrl = '/?tab=schedules';
  else if (params.category === 'devocional') targetUrl = '/?tab=devotionals';
  else if (params.category === 'aviso') targetUrl = '/?tab=announcements';

  return {
    title: cleanTitle,
    body: cleanBody,
    tag: `${params.category}-${params.referenceId || Date.now()}`,
    url: targetUrl,
    data: {
      category: params.category,
      referenceId: params.referenceId || '',
      timestamp: new Date().toISOString(),
    },
  };
}
