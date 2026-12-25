import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Printer,
  RefreshCw,
  Search,
  Share2,
  Shield,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from '../services/records';
import { db } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { MinistryEvent, ScheduleItem, UserProfile } from '../types';
import { formatDatePtBr, openWhatsAppShare } from '../utils/formatters';

interface VolunteerStats {
  memberId: string;
  memberName: string;
  musicalRoles: string[];
  totalAssigned: number;
  confirmed: number;
  swaps: number;
  unavailable: number;
  pending: number;
  attendanceRate: number; // Percentage (0-100)
}

type PeriodFilter = '30' | '90' | 'all';
type SortMode = 'escalas' | 'assiduidade' | 'nome';

function getRateLabel(vol: VolunteerStats): {
  label: string;
  textClass: string;
  barClass: string;
} {
  if (vol.totalAssigned === 0) {
    return {
      label: 'Sem escalas',
      textClass: 'text-slate-500 dark:text-slate-400',
      barClass: 'bg-slate-300 dark:bg-slate-700',
    };
  }
  if (vol.attendanceRate >= 80) {
    return {
      label: 'Exemplar',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      barClass: 'bg-emerald-500',
    };
  }
  if (vol.attendanceRate >= 60) {
    return {
      label: 'Regular',
      textClass: 'text-amber-700 dark:text-amber-300',
      barClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Atenção',
    textClass: 'text-rose-700 dark:text-rose-300',
    barClass: 'bg-rose-500',
  };
}

function getEventBarClass(rate: number, total: number): string {
  if (total === 0) return 'bg-slate-300 dark:bg-slate-700';
  if (rate >= 80) return 'bg-gradient-to-r from-blue-600 to-cyan-400';
  if (rate >= 60) return 'bg-amber-500';
  return 'bg-rose-500';
}

export const AttendanceReportView: React.FC<{ onNavigateToSchedule?: () => void }> = ({
  onNavigateToSchedule,
}) => {
  const { isAdmin, isLeadership } = useAuth();

  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Action feedback (replaces window.alert)
  const [updatingScheduleId, setUpdatingScheduleId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Filters & view state
  const [searchTerm, setSearchTerm] = useState('');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('90');
  const [roleFilter, setRoleFilter] = useState<string>('todos');
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('todos');
  const [sortMode, setSortMode] = useState<SortMode>('escalas');
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [showAllEvents, setShowAllEvents] = useState(false);

  // Security Gate: strictly restricted to 'admin' and 'lideranca'
  const isAuthorized = isAdmin || isLeadership;

  // Real-time Firestore Listeners (only initialized for authorized leadership/admin)
  useEffect(() => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }

    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), orderBy('date', 'desc')),
      (snapshot) => {
        const list: MinistryEvent[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            type: data.type || 'Culto de Domingo',
            date: data.date || '',
            startTime: data.startTime || '',
            endTime: data.endTime || '',
            location: data.location || '',
            description: data.description || '',
            notes: data.notes || '',
            rehearsalTimes: data.rehearsalTimes || '',
            createdBy: data.createdBy || '',
            createdAt: '',
            updatedAt: '',
          });
        });
        setEvents(list);
      },
      (err) => {
        console.error('Erro ao carregar eventos:', err);
        setLoadError('Não foi possível carregar os cultos e eventos.');
      }
    );

    const unsubSchedules = onSnapshot(
      collection(db, 'schedules'),
      (snapshot) => {
        const list: ScheduleItem[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            eventId: data.eventId || '',
            memberId: data.memberId || '',
            memberName: data.memberName || '',
            memberEmail: data.memberEmail || '',
            roleName: data.roleName || '',
            status: data.status || 'Aguardando confirmação',
            present: data.present,
            swapReason: data.swapReason || '',
            updatedBy: data.updatedBy || '',
            updatedAt: '',
          });
        });
        setSchedules(list);
      },
      (err) => {
        console.error('Erro ao carregar escalas:', err);
        setLoadError('Não foi possível carregar os registros de presença.');
      }
    );

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const list: UserProfile[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (data.status === 'aprovado') {
            list.push({
              uid: d.id,
              email: data.email || '',
              displayName: data.displayName || 'Membro',
              role: data.role || 'membro',
              status: data.status || 'aprovado',
              phone: data.phone || '',
              musicalRoles: data.musicalRoles || [],
              createdAt: '',
              updatedAt: '',
            });
          }
        });
        setMembers(list);
        setLoading(false);
      },
      (err) => {
        console.error('Erro ao carregar membros:', err);
        setLoadError('Não foi possível carregar os integrantes aprovados.');
        setLoading(false);
      }
    );

    return () => {
      unsubEvents();
      unsubSchedules();
      unsubUsers();
    };
  }, [isAuthorized]);

  // Available event types derived strictly from real events
  const availableEventTypes = useMemo(() => {
    return Array.from(new Set(events.map((e) => e.type).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR')
    );
  }, [events]);

  // Available musical roles derived strictly from real approved members
  const availableRoles = useMemo(() => {
    const set = new Set<string>();
    members.forEach((m) => {
      if (Array.isArray(m.musicalRoles)) {
        m.musicalRoles.forEach((r) => {
          if (r && r.trim()) set.add(r.trim());
        });
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [members]);

  // Filter events by period and event type
  const periodFilteredEvents = useMemo(() => {
    let list = events;
    if (periodFilter !== 'all') {
      const days = parseInt(periodFilter, 10);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      const cutoffStr = cutoff.toISOString().split('T')[0];
      list = list.filter((ev) => ev.date >= cutoffStr);
    }
    if (eventTypeFilter !== 'todos') {
      list = list.filter((ev) => ev.type === eventTypeFilter);
    }
    return list;
  }, [events, periodFilter, eventTypeFilter]);

  const periodEventIds = useMemo(
    () => new Set(periodFilteredEvents.map((e) => e.id)),
    [periodFilteredEvents]
  );

  // Schedules matching period & event type
  const periodSchedules = useMemo(
    () => schedules.filter((s) => periodEventIds.has(s.eventId)),
    [schedules, periodEventIds]
  );

  // Pending Swap Requests (real open swaps across schedules)
  const openSwapRequests = useMemo(() => {
    return schedules
      .filter((s) => s.status === 'Solicitou Troca')
      .map((s) => {
        const event = events.find((e) => e.id === s.eventId);
        const member = members.find((m) => m.uid === s.memberId);
        return {
          ...s,
          eventTitle: event?.title || 'Culto/Evento',
          eventDate: event?.date || '',
          eventTime: event?.startTime || '',
          memberPhone: member?.phone || '',
        };
      })
      .sort((a, b) => (b.eventDate || '').localeCompare(a.eventDate || ''));
  }, [schedules, events, members]);

  // Aggregate statistics per volunteer strictly from real records
  const volunteerStatsList = useMemo<VolunteerStats[]>(() => {
    const statsMap: Record<string, VolunteerStats> = {};

    members.forEach((m) => {
      statsMap[m.uid] = {
        memberId: m.uid,
        memberName: m.displayName,
        musicalRoles: Array.isArray(m.musicalRoles) ? m.musicalRoles : [],
        totalAssigned: 0,
        confirmed: 0,
        swaps: 0,
        unavailable: 0,
        pending: 0,
        attendanceRate: 0,
      };
    });

    periodSchedules.forEach((s) => {
      if (!statsMap[s.memberId]) {
        statsMap[s.memberId] = {
          memberId: s.memberId,
          memberName: s.memberName,
          musicalRoles: [],
          totalAssigned: 0,
          confirmed: 0,
          swaps: 0,
          unavailable: 0,
          pending: 0,
          attendanceRate: 0,
        };
      }

      const st = statsMap[s.memberId];
      st.totalAssigned += 1;
      if (s.present === true) st.confirmed += 1;
      else if (s.status === 'Solicitou Troca') st.swaps += 1;
      else if (s.status === 'Indisponível') st.unavailable += 1;
      else st.pending += 1;
    });

    return Object.values(statsMap).map((st) => ({
      ...st,
      attendanceRate:
        st.totalAssigned > 0 ? Math.round((st.confirmed / st.totalAssigned) * 100) : 0,
    }));
  }, [members, periodSchedules]);

  // Overall KPIs (strictly real counts)
  const totalAssignments = periodSchedules.length;
  const totalConfirmed = periodSchedules.filter((s) => s.present === true).length;
  const totalSwaps = periodSchedules.filter(
    (s) => s.present !== true && s.status === 'Solicitou Troca'
  ).length;
  const totalUnavailable = periodSchedules.filter(
    (s) => s.present !== true && s.status === 'Indisponível'
  ).length;
  const totalPending = Math.max(
    0,
    totalAssignments - totalConfirmed - totalSwaps - totalUnavailable
  );
  const overallAttendanceRate =
    totalAssignments > 0 ? Math.round((totalConfirmed / totalAssignments) * 100) : 0;
  const activeVolunteersCount = volunteerStatsList.filter((v) => v.totalAssigned > 0).length;

  // Shares for stacked breakdown chart
  const shareConfirmed = totalAssignments > 0 ? (totalConfirmed / totalAssignments) * 100 : 0;
  const sharePending = totalAssignments > 0 ? (totalPending / totalAssignments) * 100 : 0;
  const shareSwaps = totalAssignments > 0 ? (totalSwaps / totalAssignments) * 100 : 0;
  const shareUnavailable =
    totalAssignments > 0 ? (totalUnavailable / totalAssignments) * 100 : 0;

  // Filtered and sorted volunteers
  const displayedVolunteers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = volunteerStatsList.filter((v) => {
      const matchSearch =
        !q ||
        v.memberName.toLowerCase().includes(q) ||
        v.musicalRoles.some((r) => r.toLowerCase().includes(q));
      const matchRole =
        roleFilter === 'todos' ||
        v.musicalRoles.some((r) => r.toLowerCase() === roleFilter.toLowerCase());
      return matchSearch && matchRole;
    });

    return list.sort((a, b) => {
      if (sortMode === 'nome') {
        return a.memberName.localeCompare(b.memberName, 'pt-BR');
      }
      if (sortMode === 'assiduidade') {
        if (b.attendanceRate !== a.attendanceRate) return b.attendanceRate - a.attendanceRate;
        return b.totalAssigned - a.totalAssigned;
      }
      if (b.totalAssigned !== a.totalAssigned) return b.totalAssigned - a.totalAssigned;
      return b.attendanceRate - a.attendanceRate;
    });
  }, [volunteerStatsList, searchTerm, roleFilter, sortMode]);

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    roleFilter !== 'todos' ||
    eventTypeFilter !== 'todos' ||
    periodFilter !== '90';

  const handleClearFilters = () => {
    setSearchTerm('');
    setRoleFilter('todos');
    setEventTypeFilter('todos');
    setPeriodFilter('90');
  };

  // Toggle attendance record for a schedule item
  const handleTogglePresence = async (sc: ScheduleItem) => {
    if (!isAuthorized || updatingScheduleId === sc.id) return;
    setActionError(null);
    setUpdatingScheduleId(sc.id);
    try {
      await updateDoc(doc(db, 'schedules', sc.id), { present: !sc.present });
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar a presença. Tente novamente.'
      );
    } finally {
      setUpdatingScheduleId(null);
    }
  };

  // Export summary to WhatsApp for leadership
  const handleExportWhatsApp = () => {
    const text = [
      `📊 *MUSIC CONNECT - Relatório de Presença e Assiduidade*`,
      `Período: ${periodFilter === 'all' ? 'Histórico Completo' : `Últimos ${periodFilter} dias`}`,
      eventTypeFilter !== 'todos' ? `Tipo de culto: ${eventTypeFilter}` : null,
      ``,
      `📈 *Métricas Gerais da Equipe:*`,
      `• Total de Escalas: ${totalAssignments}`,
      `• Presenças Confirmadas: ${totalConfirmed} (${overallAttendanceRate}%)`,
      `• Pendentes de Lançamento: ${totalPending}`,
      `• Trocas Solicitadas: ${totalSwaps}`,
      `• Ausências/Indisponibilidades: ${totalUnavailable}`,
      `• Voluntários Escalados: ${activeVolunteersCount}`,
      ``,
      openSwapRequests.length > 0
        ? `⚠️ *Solicitações de Troca em Aberto (${openSwapRequests.length}):*\n` +
          openSwapRequests
            .map(
              (s) =>
                `• ${s.memberName} (${s.roleName}) em "${s.eventTitle}" (${formatDatePtBr(s.eventDate)}): "${s.swapReason || 'Sem motivo detalhado'}"`
            )
            .join('\n')
        : `✅ *Nenhuma troca pendente no momento.*`,
      ``,
      `_Gerado pela Coordenação via MUSIC CONNECT._`,
    ]
      .filter((line) => line !== null)
      .join('\n');

    openWhatsAppShare(text);
  };

  const handlePrint = () => {
    window.print();
  };

  const eventsForChart = useMemo(
    () =>
      periodFilteredEvents
        .map((ev) => {
          const evSchedules = schedules.filter((s) => s.eventId === ev.id);
          const total = evSchedules.length;
          const confirmed = evSchedules.filter((s) => s.present === true).length;
          const rate = total > 0 ? Math.round((confirmed / total) * 100) : 0;
          return { ev, total, confirmed, rate };
        })
        .filter((item) => item.total > 0)
        .slice(0, 6),
    [periodFilteredEvents, schedules]
  );

  const visibleHistoryEvents = showAllEvents
    ? periodFilteredEvents
    : periodFilteredEvents.slice(0, 6);

  // If unauthorized (strict privacy gate preserved)
  if (!isAuthorized) {
    return (
      <div className="workspace-dashboard py-8 sm:py-12">
        <div className="dashboard-surface p-8 sm:p-12 text-center max-w-xl mx-auto space-y-4">
          <div className="w-14 h-14 bg-rose-500/12 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto">
            <Shield size={28} aria-hidden="true" />
          </div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Acesso restrito à coordenação
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            O Relatório de Presença da Equipe reúne dados consolidados de participação e é restrito aos perfis de{' '}
            <strong>Administrador</strong> e <strong>Coordenação</strong>.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="workspace-dashboard">
        <div className="dashboard-surface p-12 text-center text-xs text-slate-600 dark:text-slate-300">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Consolidando dados de presença e participação...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16 print:space-y-4 print:pb-0">
      {/* Print-only Official Header with MUSIC CONNECT Logo */}
      <div className="hidden print:block border-b-2 border-black pb-4 mb-4 text-center space-y-1.5 text-black">
        <img
          src="/assets/music-connect-logo-light.png"
          alt="MUSIC CONNECT"
          className="h-11 w-auto mx-auto object-contain"
        />
        <h1 className="text-lg font-bold">Relatório de Presença da Equipe</h1>
        <p className="text-xs text-neutral-700">
          Período: {periodFilter === 'all' ? 'Histórico completo' : `Últimos ${periodFilter} dias`}
          {eventTypeFilter !== 'todos' ? ` · Tipo: ${eventTypeFilter}` : ''} · Emitido em{' '}
          {new Date().toLocaleDateString('pt-BR')}
        </p>
      </div>

      {/* 1. CABEÇALHO */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 print:hidden">
        <div className="min-w-0">
          <p className="dashboard-section-label">Gestão e assiduidade</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 text-balance">
            Relatórios de Presença
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
            Indicadores reais de presença confirmada, ausências, trocas e lançamentos por culto e integrante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={handleExportWhatsApp}
            className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            title="Exportar resumo para WhatsApp da coordenação"
          >
            <Share2 size={14} aria-hidden="true" />
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial min-h-[42px] px-4 py-2 bg-white dark:bg-[#142340] border border-slate-200 dark:border-[#24395e] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1b2f56] rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            title="Imprimir ou salvar PDF"
          >
            <Printer size={14} aria-hidden="true" />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </header>

      {/* Inline error notices */}
      {(loadError || actionError) && (
        <div
          role="alert"
          className="dashboard-surface px-4 py-3 border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3 print:hidden"
        >
          <span className="break-words">{loadError || actionError}</span>
          {actionError && (
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Fechar aviso"
              className="p-1 text-rose-600 dark:text-rose-300 hover:opacity-80 shrink-0 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>
      )}

      {/* 2. PAINEL DE INDICADORES REAIS */}
      <section aria-label="Indicadores de presença" className="dashboard-spotlight p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="dashboard-section-label">
              {periodFilter === 'all' ? 'Histórico completo' : `Últimos ${periodFilter} dias`}
              {eventTypeFilter !== 'todos' ? ` · ${eventTypeFilter}` : ''}
            </p>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {totalAssignments > 0
                ? `${totalConfirmed} de ${totalAssignments} presenças registradas`
                : 'Nenhuma escala no período selecionado'}
            </h2>
          </div>

          <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-blue-700 dark:text-cyan-300 tabular-nums shrink-0">
            {totalAssignments > 0 ? `${overallAttendanceRate}%` : '—'}
          </span>
        </div>

        {/* Stacked proportional bar chart (real data only) */}
        {totalAssignments > 0 && (
          <div className="space-y-2.5">
            <div
              role="img"
              aria-label={`Distribuição: ${totalConfirmed} presentes, ${totalPending} pendentes, ${totalSwaps} trocas e ${totalUnavailable} ausências`}
              className="h-3 w-full rounded-full bg-slate-200/80 dark:bg-[#162647] overflow-hidden flex"
            >
              {shareConfirmed > 0 && (
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${shareConfirmed}%` }}
                  title={`Presentes: ${totalConfirmed}`}
                />
              )}
              {sharePending > 0 && (
                <div
                  className="h-full bg-sky-500 transition-all duration-300"
                  style={{ width: `${sharePending}%` }}
                  title={`Pendentes de lançamento: ${totalPending}`}
                />
              )}
              {shareSwaps > 0 && (
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${shareSwaps}%` }}
                  title={`Trocas solicitadas: ${totalSwaps}`}
                />
              )}
              {shareUnavailable > 0 && (
                <div
                  className="h-full bg-rose-500 transition-all duration-300"
                  style={{ width: `${shareUnavailable}%` }}
                  title={`Ausências: ${totalUnavailable}`}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 shrink-0" aria-hidden="true" />
                <span>Presentes: <strong className="text-slate-900 dark:text-white">{totalConfirmed}</strong></span>
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 shrink-0" aria-hidden="true" />
                <span>Pendentes: <strong className="text-slate-900 dark:text-white">{totalPending}</strong></span>
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 shrink-0" aria-hidden="true" />
                <span>Trocas: <strong className="text-slate-900 dark:text-white">{totalSwaps}</strong></span>
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 shrink-0" aria-hidden="true" />
                <span>Ausências: <strong className="text-slate-900 dark:text-white">{totalUnavailable}</strong></span>
              </span>
            </div>
          </div>
        )}

        {/* Clean hairline-divided metrics strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-4 border-t border-slate-200/70 dark:border-[#1f2e4a]">
          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Presentes</span>
            </span>
            <p className="text-2xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
              {totalConfirmed}
            </p>
          </div>

          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Clock size={13} className="text-sky-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
              <span>Pendentes</span>
            </span>
            <p className="text-2xl font-extrabold tabular-nums text-blue-700 dark:text-cyan-300 mt-1">
              {totalPending}
            </p>
          </div>

          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <RefreshCw size={13} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>Trocas abertas</span>
            </span>
            <p
              className={`text-2xl font-extrabold tabular-nums mt-1 ${
                openSwapRequests.length > 0
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {openSwapRequests.length}
            </p>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              total em aberto
            </span>
          </div>

          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <XCircle size={13} className="text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
              <span>Ausências</span>
            </span>
            <p
              className={`text-2xl font-extrabold tabular-nums mt-1 ${
                totalUnavailable > 0
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {totalUnavailable}
            </p>
          </div>

          <div className="col-span-2 sm:col-span-1 min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Users size={13} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
              <span>Escalados</span>
            </span>
            <p className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
              {activeVolunteersCount}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                / {members.length}
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* 3. SOLICITAÇÕES DE TROCA EM ABERTO */}
      {openSwapRequests.length > 0 && (
        <section
          aria-label="Solicitações de troca em aberto"
          className="dashboard-surface p-4 sm:p-6 border-amber-300/80 dark:border-amber-800/70 bg-gradient-to-br from-white via-white to-amber-50/55 dark:from-[#0e1930] dark:via-[#0f1d38] dark:to-[#241f14] space-y-4 print:hidden"
        >
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
                <AlertTriangle size={13} aria-hidden="true" />
                <span>Atenção da coordenação</span>
              </p>
              <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                Trocas de escala em aberto ({openSwapRequests.length})
              </h2>
            </div>
            {onNavigateToSchedule && (
              <button
                type="button"
                onClick={onNavigateToSchedule}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-cyan-300 hover:underline self-start sm:self-auto whitespace-nowrap cursor-pointer"
              >
                <span>Ir para Escalas</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {openSwapRequests.map((req) => (
              <article
                key={req.id}
                className="p-4 rounded-xl bg-white/80 dark:bg-[#080f20]/65 border border-amber-200/80 dark:border-amber-900/60 flex flex-col justify-between gap-3 min-w-0"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-bold text-amber-800 dark:text-amber-300">
                      {req.roleName}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatDatePtBr(req.eventDate)}
                      {req.eventTime ? ` · ${req.eventTime}` : ''}
                    </span>
                  </div>

                  <p className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                    {req.memberName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium break-words">
                    {req.eventTitle}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed pt-1 break-words">
                    <strong>Motivo:</strong> {req.swapReason || 'Sem motivo detalhado.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-[#1f2e4a] text-xs">
                  {req.memberPhone ? (
                    <button
                      type="button"
                      onClick={() =>
                        openWhatsAppShare(
                          `Olá ${req.memberName}, recebemos sua solicitação de troca na escala de ${req.roleName} para ${formatDatePtBr(req.eventDate)} ("${req.eventTitle}"). Estamos providenciando o ajuste!`
                        )
                      }
                      className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      <Share2 size={12} aria-hidden="true" />
                      <span>Falar no WhatsApp</span>
                    </button>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      Telefone não cadastrado
                    </span>
                  )}

                  {onNavigateToSchedule && (
                    <button
                      type="button"
                      onClick={onNavigateToSchedule}
                      className="inline-flex items-center gap-1 font-bold text-blue-700 dark:text-cyan-300 hover:underline cursor-pointer"
                    >
                      <span>Ajustar</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 4. FILTROS POR PERÍODO, TIPO DE CULTO, FUNÇÃO E BUSCA */}
      <section
        aria-label="Filtros do relatório"
        className="dashboard-surface p-3.5 sm:p-4 space-y-3 print:hidden"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar integrante por nome ou função musical..."
              aria-label="Buscar integrante"
              className="w-full min-w-0 min-h-[42px] pl-10 pr-9 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:flex lg:items-center gap-2.5 lg:shrink-0">
            <select
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value)}
              aria-label="Filtrar por tipo de culto"
              className="w-full lg:w-44 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
            >
              <option value="todos">Todos os cultos</option>
              {availableEventTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filtrar por função musical"
              className="w-full lg:w-44 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
            >
              <option value="todos">Todas as funções</option>
              {availableRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Ordenar integrantes"
              className="w-full min-[420px]:col-span-2 lg:col-span-1 lg:w-40 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
            >
              <option value="escalas">Ordem: Escalas</option>
              <option value="assiduidade">Ordem: Frequência</option>
              <option value="nome">Ordem: Nome (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1f2e4a]">
          <div
            role="group"
            aria-label="Selecionar período"
            className="flex flex-wrap sm:inline-flex gap-1 p-1 bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl w-full sm:w-auto"
          >
            {(
              [
                { id: '30', label: '30 dias' },
                { id: '90', label: '90 dias' },
                { id: 'all', label: 'Tudo' },
              ] as const
            ).map((opt) => {
              const active = periodFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodFilter(opt.id)}
                  className={`flex-1 sm:flex-initial min-w-0 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between w-full sm:w-auto gap-3 text-xs text-slate-600 dark:text-slate-300">
            <span className="tabular-nums">
              {periodFilteredEvents.length}{' '}
              {periodFilteredEvents.length === 1 ? 'culto' : 'cultos'} ·{' '}
              {displayedVolunteers.length}{' '}
              {displayedVolunteers.length === 1 ? 'integrante' : 'integrantes'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="min-h-[34px] px-2 font-bold text-blue-600 dark:text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 5. GRÁFICO SIMPLES DE FREQUÊNCIA POR CULTO */}
      {eventsForChart.length > 0 && (
        <section
          aria-label="Frequência por culto recente"
          className="dashboard-surface p-4 sm:p-6 space-y-4 print:break-inside-avoid"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="dashboard-section-label">Análise visual</p>
              <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                Participação nos últimos cultos
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Clique em um culto para lançar ou revisar presenças
            </span>
          </div>

          <div className="space-y-3">
            {eventsForChart.map(({ ev, total, confirmed, rate }) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => {
                  setExpandedEventId(ev.id);
                  const el = document.getElementById(`attendance-event-${ev.id}`);
                  el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }}
                className="w-full text-left group space-y-1.5 cursor-pointer"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-cyan-300 break-words">
                    {ev.title}{' '}
                    <span className="font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      · {formatDatePtBr(ev.date)}
                    </span>
                  </span>
                  <span className="tabular-nums font-bold text-slate-800 dark:text-slate-200 shrink-0">
                    {confirmed}/{total} ({rate}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#162647] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getEventBarClass(
                      rate,
                      total
                    )}`}
                    style={{ width: `${rate}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 6. ASSIDUIDADE POR INTEGRANTE (CARDS NO CELULAR, TABELA NO DESKTOP) */}
      <section
        aria-label="Assiduidade por integrante"
        className="dashboard-surface overflow-hidden print:break-inside-avoid"
      >
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-[#1f2e4a] flex flex-wrap items-baseline justify-between gap-2">
          <div className="min-w-0">
            <p className="dashboard-section-label">Por integrante</p>
            <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
              Assiduidade da equipe ({displayedVolunteers.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {periodFilter === 'all' ? 'Histórico completo' : `Últimos ${periodFilter} dias`}
          </span>
        </div>

        {displayedVolunteers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users size={30} className="text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Nenhum integrante encontrado
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Ajuste a busca, função musical ou período selecionado.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile cards (< md) — zero horizontal scrolling */}
            <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a] md:hidden print:hidden">
              {displayedVolunteers.map((vol) => {
                const status = getRateLabel(vol);
                return (
                  <article key={vol.memberId} className="p-4 space-y-3 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                          {vol.memberName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 break-words mt-0.5">
                          {vol.musicalRoles.length > 0
                            ? vol.musicalRoles.join(' · ')
                            : 'Sem função vinculada'}
                        </p>
                      </div>
                      <span className={`text-xs font-bold shrink-0 ${status.textClass}`}>
                        {status.label}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className={`font-bold ${status.textClass}`}>
                          {vol.totalAssigned === 0 ? '—' : `${vol.attendanceRate}%`}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {vol.confirmed}/{vol.totalAssigned} pres.
                          {vol.pending > 0 ? ` · ${vol.pending} pend.` : ''}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#162647] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${status.barClass}`}
                          style={{
                            width: `${vol.totalAssigned === 0 ? 0 : vol.attendanceRate}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-1 text-center tabular-nums">
                      <div>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          Escalas
                        </span>
                        <span className="block text-sm font-bold text-slate-900 dark:text-white">
                          {vol.totalAssigned}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          Pres.
                        </span>
                        <span className="block text-sm font-bold text-emerald-700 dark:text-emerald-300">
                          {vol.confirmed}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          Trocas
                        </span>
                        <span className="block text-sm font-bold text-amber-700 dark:text-amber-300">
                          {vol.swaps}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          Aus.
                        </span>
                        <span className="block text-sm font-bold text-rose-700 dark:text-rose-300">
                          {vol.unavailable}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table (md+ and print) */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-[#080f20]/70 text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-[#1f2e4a] font-bold">
                    <th className="py-3.5 px-5">Integrante</th>
                    <th className="py-3.5 px-3 text-right">Escalas</th>
                    <th className="py-3.5 px-3 text-right text-emerald-700 dark:text-emerald-300">
                      Presentes
                    </th>
                    <th className="py-3.5 px-3 text-right text-blue-700 dark:text-cyan-300">
                      Pendentes
                    </th>
                    <th className="py-3.5 px-3 text-right text-amber-700 dark:text-amber-300">
                      Trocas
                    </th>
                    <th className="py-3.5 px-3 text-right text-rose-700 dark:text-rose-300">
                      Ausências
                    </th>
                    <th className="py-3.5 px-4 min-w-[180px]">Frequência</th>
                    <th className="py-3.5 px-5 text-right">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
                  {displayedVolunteers.map((vol) => {
                    const status = getRateLabel(vol);
                    return (
                      <tr
                        key={vol.memberId}
                        className="hover:bg-slate-50/70 dark:hover:bg-[#142340]/45 transition-colors"
                      >
                        <td className="py-3.5 px-5">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {vol.memberName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {vol.musicalRoles.length > 0
                              ? vol.musicalRoles.slice(0, 3).join(' · ') +
                                (vol.musicalRoles.length > 3
                                  ? ` (+${vol.musicalRoles.length - 3})`
                                  : '')
                              : 'Sem função vinculada'}
                          </p>
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold tabular-nums text-slate-800 dark:text-slate-100">
                          {vol.totalAssigned}
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                          {vol.confirmed}
                        </td>
                        <td className="py-3.5 px-3 text-right font-semibold tabular-nums text-blue-700 dark:text-cyan-300">
                          {vol.pending}
                        </td>
                        <td className="py-3.5 px-3 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                          {vol.swaps}
                        </td>
                        <td className="py-3.5 px-3 text-right font-semibold tabular-nums text-rose-700 dark:text-rose-300">
                          {vol.unavailable}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs tabular-nums">
                              <span className={`font-bold ${status.textClass}`}>
                                {vol.totalAssigned === 0 ? '—' : `${vol.attendanceRate}%`}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {vol.confirmed}/{vol.totalAssigned}
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#162647] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${status.barClass}`}
                                style={{
                                  width: `${vol.totalAssigned === 0 ? 0 : vol.attendanceRate}%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <span className={`font-bold ${status.textClass}`}>
                            {status.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* 7. HISTÓRICO POR CULTO E LANÇAMENTO DE PRESENÇA */}
      <section aria-label="Histórico e lançamento por culto" className="space-y-3.5 print:hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="dashboard-section-label">Por culto</p>
            <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
              Histórico e lançamento de presenças
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {periodFilteredEvents.length}{' '}
            {periodFilteredEvents.length === 1 ? 'culto no período' : 'cultos no período'}
          </span>
        </div>

        {periodFilteredEvents.length === 0 ? (
          <div className="dashboard-surface p-8 text-center space-y-2">
            <Calendar size={28} className="text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Nenhum culto encontrado neste período
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Amplie o período ou altere o tipo de culto para visualizar o histórico.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleHistoryEvents.map((ev) => {
              const evSchedules = schedules.filter((s) => s.eventId === ev.id);
              const total = evSchedules.length;
              const confirmed = evSchedules.filter((s) => s.present === true).length;
              const swaps = evSchedules.filter(
                (s) => s.present !== true && s.status === 'Solicitou Troca'
              ).length;
              const unavail = evSchedules.filter(
                (s) => s.present !== true && s.status === 'Indisponível'
              ).length;
              const pending = Math.max(0, total - confirmed - swaps - unavail);
              const rate = total > 0 ? Math.round((confirmed / total) * 100) : 0;
              const isExpanded = expandedEventId === ev.id;

              return (
                <article
                  id={`attendance-event-${ev.id}`}
                  key={ev.id}
                  className="dashboard-surface overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedEventId(isExpanded ? null : ev.id)}
                    className="w-full p-4 sm:p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#142340]/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-bold text-blue-700 dark:text-cyan-300">
                          {ev.type}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatDatePtBr(ev.date)}
                          {ev.startTime ? ` às ${ev.startTime}` : ''}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white break-words">
                        {ev.title}
                      </h3>
                      {total > 0 && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {confirmed} pres. · {pending} pend.
                          {swaps > 0 ? ` · ${swaps} troca${swaps > 1 ? 's' : ''}` : ''}
                          {unavail > 0 ? ` · ${unavail} aus.` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 w-full sm:w-auto">
                      <div className="space-y-1 flex-1 sm:flex-initial sm:w-40">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {confirmed}/{total}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300 font-semibold">
                            {total > 0 ? `${rate}%` : '—'}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-[#162647] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${getEventBarClass(rate, total)}`}
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-slate-400 shrink-0" aria-hidden="true">
                        {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-[#1f2e4a] bg-slate-50/50 dark:bg-[#080f20]/45 space-y-3">
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Equipe escalada e lançamento de presença
                      </p>

                      {evSchedules.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                          Nenhuma escala registrada para este evento.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/70 dark:divide-[#1f2e4a]">
                          {evSchedules.map((sc) => {
                            const isPresent = sc.present === true;
                            const isSwap = !isPresent && sc.status === 'Solicitou Troca';
                            const isAbsent = !isPresent && sc.status === 'Indisponível';
                            const isBusy = updatingScheduleId === sc.id;

                            const statusLabel = isPresent
                              ? 'Presente'
                              : isSwap
                              ? 'Troca solicitada'
                              : isAbsent
                              ? 'Ausência / Indisponível'
                              : 'Pendente';

                            const statusColor = isPresent
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : isSwap
                              ? 'text-amber-700 dark:text-amber-300'
                              : isAbsent
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-blue-700 dark:text-cyan-300';

                            return (
                              <div
                                key={sc.id}
                                className="py-3 first:pt-1 last:pb-1 flex flex-col min-[420px]:flex-row min-[420px]:items-center justify-between gap-2.5"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                                    {sc.memberName}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mt-0.5">
                                    <span className="text-slate-600 dark:text-slate-300">
                                      {sc.roleName}
                                    </span>
                                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className={`font-semibold ${statusColor}`}>
                                      {statusLabel}
                                    </span>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleTogglePresence(sc)}
                                  className={`inline-flex items-center justify-center gap-1.5 w-full min-[420px]:w-auto min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                                    isPresent
                                      ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 hover:bg-emerald-600/20'
                                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                                  }`}
                                >
                                  <UserCheck size={14} aria-hidden="true" />
                                  <span>
                                    {isBusy
                                      ? 'Salvando...'
                                      : isPresent
                                      ? 'Desfazer presença'
                                      : 'Registrar presença'}
                                  </span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}

            {periodFilteredEvents.length > 6 && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setShowAllEvents((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#142340] border border-slate-200 dark:border-[#24395e] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1b2f56] transition-colors cursor-pointer"
                >
                  <span>
                    {showAllEvents
                      ? 'Mostrar apenas os 6 mais recentes'
                      : `Mostrar todos os ${periodFilteredEvents.length} cultos`}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
