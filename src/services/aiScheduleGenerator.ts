import { MemberAvailability, MinistryEvent, ScheduleItem, UserProfile, OFFICIAL_MUSICAL_ROLES } from '../types';
import { formatDatePtBr } from '../utils/formatters';

export interface AiScheduleSuggestion {
  roleName: string;
  memberId: string;
  memberName: string;
  reason: string;
}

export interface AiScheduleResult {
  suggestions: AiScheduleSuggestion[];
  warnings: string[];
}

export interface GenerateScheduleParams {
  event: MinistryEvent;
  approvedMembers: UserProfile[];
  availabilities: MemberAvailability[];
  monthSchedules: ScheduleItem[];
  rolesToFill?: string[];
}

/**
 * Normalizes strings for robust matching of musical roles
 */
function normalizeRole(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function memberCanPlayRole(member: UserProfile, targetRole: string): boolean {
  if (!member.musicalRoles || member.musicalRoles.length === 0) return true; // If no roles specified, available for learning/assignment
  const normTarget = normalizeRole(targetRole);

  return member.musicalRoles.some((r) => {
    const norm = normalizeRole(r);
    if (norm === normTarget) return true;
    if (norm.includes('vocal') && normTarget.includes('vocal')) return true;
    if (norm.includes('violao') && normTarget.includes('violao')) return true;
    if (norm.includes('guitarra') && normTarget.includes('guitarra')) return true;
    if (norm.includes('baixo') && normTarget.includes('baixo')) return true;
    if ((norm.includes('bateria') || norm.includes('percussao')) && (normTarget.includes('bateria') || normTarget.includes('percussao'))) return true;
    if ((norm.includes('teclado') || norm.includes('piano')) && (normTarget.includes('teclado') || normTarget.includes('piano'))) return true;
    if ((norm.includes('som') || norm.includes('mesa') || norm.includes('sonoplastia')) && normTarget.includes('sonoplastia')) return true;
    if ((norm.includes('projecao') || norm.includes('midia') || norm.includes('transmissao')) && normTarget.includes('midia')) return true;
    return false;
  });
}

/**
 * Intelligent Schedule Generator implementing the imperative rules:
 * 1. JAMAIS escalar um voluntário em datas sinalizadas como indisponível (perfil ou evento).
 * 2. Validação pós-IA: Alerta de escassez e remoção de membros indisponíveis.
 * 3. Priorizar o rodízio de quem tocou menos no mês.
 * 4. Respeitar as funções que o voluntário sabe exercer.
 * 5. Privacidade total: apenas dados estritamente necessários (sem e-mails ou telefones) enviados à IA.
 */
export async function generateScheduleWithAi(
  params: GenerateScheduleParams
): Promise<AiScheduleResult> {
  const { event, approvedMembers, availabilities, monthSchedules, rolesToFill } = params;

  const targetRoles =
    rolesToFill && rolesToFill.length > 0
      ? rolesToFill
      : [
          'Vocal/Ministro',
          'Backing Vocal',
          'Violão',
          'Teclado/Piano',
          'Baixo',
          'Bateria/Percussão',
          'Sonoplastia/Mesa de Som',
          'Mídia/Projeção/Transmissão',
        ];

  // 1. RULE: Identify all unavailable users for this specific event date
  const unavailableUserIds = new Set<string>();

  // A. Explicit 'Indisponível' response for this event
  availabilities
    .filter((a) => a.eventId === event.id && a.status === 'Indisponível')
    .forEach((a) => unavailableUserIds.add(a.userId));

  // B. Specific blocked calendar dates in member profile (unavailableDates)
  approvedMembers.forEach((m) => {
    if (m.unavailableDates && Array.isArray(m.unavailableDates) && m.unavailableDates.includes(event.date)) {
      unavailableUserIds.add(m.uid);
    }
  });

  const availableMembers = approvedMembers.filter(
    (m) => !unavailableUserIds.has(m.uid)
  );

  const warnings: string[] = [];
  const eventDateFormatted = formatDatePtBr(event.date);

  // Scarcity analysis per role
  for (const role of targetRoles) {
    const totalQualified = approvedMembers.filter((m) => memberCanPlayRole(m, role));
    const availableQualified = totalQualified.filter((m) => !unavailableUserIds.has(m.uid));

    if (totalQualified.length === 0) {
      warnings.push(`Não há voluntários cadastrados para a função "${role}".`);
    } else if (availableQualified.length === 0) {
      warnings.push(
        `Não há voluntários disponíveis para a função "${role}" no dia ${eventDateFormatted} devido a indisponibilidades registradas.`
      );
    }
  }

  // 2. Count how many times each member was scheduled in this month for fair rotation
  const memberMonthlyCount: Record<string, number> = {};

  availableMembers.forEach((m) => {
    memberMonthlyCount[m.uid] = 0;
  });

  monthSchedules.forEach((s) => {
    if (memberMonthlyCount[s.memberId] !== undefined) {
      memberMonthlyCount[s.memberId] = (memberMonthlyCount[s.memberId] || 0) + 1;
    }
  });

  const finalSuggestions: AiScheduleSuggestion[] = [];
  const assignedMemberIds = new Set<string>();
  for (const role of targetRoles) {

    const candidates = availableMembers.filter(
      (m) => !assignedMemberIds.has(m.uid) && memberCanPlayRole(m, role)
    );

    if (candidates.length === 0) {
      // Role cannot be filled due to lack of available members - do NOT force unavailable members
      continue;
    }

    // Sort candidates by least monthly appearances (fair rotation)
    candidates.sort((a, b) => {
      const countA = memberMonthlyCount[a.uid] || 0;
      const countB = memberMonthlyCount[b.uid] || 0;
      if (countA !== countB) return countA - countB;

      const availA = availabilities.find((x) => x.eventId === event.id && x.userId === a.uid)?.status === 'Disponível' ? 0 : 1;
      const availB = availabilities.find((x) => x.eventId === event.id && x.userId === b.uid)?.status === 'Disponível' ? 0 : 1;
      return availA - availB;
    });

    const chosen = candidates[0];
    assignedMemberIds.add(chosen.uid);
    const count = memberMonthlyCount[chosen.uid] || 0;
    const isExplicitlyAvailable =
      availabilities.find((x) => x.eventId === event.id && x.userId === chosen.uid)?.status === 'Disponível';

    finalSuggestions.push({
      roleName: role,
      memberId: chosen.uid,
      memberName: chosen.displayName,
      reason: `Rodízio prioritário (${count}x no mês) • ${
        isExplicitlyAvailable ? 'Confirmou disponibilidade' : 'Sem indisponibilidade'
      }`,
    });
  }

  return {
    suggestions: finalSuggestions,
    warnings,
  };
}
