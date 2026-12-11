import React, { useEffect, useMemo, useState } from 'react';
import {
  UserCheck,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Filter,
  Printer,
  Share2,
  Users,
  TrendingUp,
  Clock,
  Shield,
  ArrowRight,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { doc, updateDoc, collection, onSnapshot, query, orderBy } from '../services/records';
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

export const AttendanceReportView: React.FC<{ onNavigateToSchedule?: () => void }> = ({
  onNavigateToSchedule,
}) => {
  const { userProfile, isAdmin, isLeadership } = useAuth();

  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [periodFilter, setPeriodFilter] = useState<'30' | '90' | 'all'>('90');
  const [roleFilter, setRoleFilter] = useState<string>('todos');
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  // Security Gate: strictly restricted to 'admin' and 'lideranca'
  const isAuthorized = isAdmin || isLeadership;

  // Real-time Firestore Listeners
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
      }
    );

    const unsubSchedules = onSnapshot(collection(db, 'schedules'), (snapshot) => {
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
          status: data.status || 'Aguardando confirmação',present:data.present,
          swapReason: data.swapReason || '',
          updatedBy: data.updatedBy || '',
          updatedAt: '',
        });
      });
      setSchedules(list);
    });

    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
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
    });

    return () => {
      unsubEvents();
      unsubSchedules();
      unsubUsers();
    };
  }, [isAuthorized]);

  // Filter events by period
  const periodFilteredEvents = useMemo(() => {
    if (periodFilter === 'all') return events;
    const days = parseInt(periodFilter, 10);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const cutoffStr = cutoff.toISOString().split('T')[0];
    return events.filter((ev) => ev.date >= cutoffStr);
  }, [events, periodFilter]);

  const periodEventIds = useMemo(() => {
    return new Set(periodFilteredEvents.map((e) => e.id));
  }, [periodFilteredEvents]);

  // Schedules matching period
  const periodSchedules = useMemo(() => {
    return schedules.filter((s) => periodEventIds.has(s.eventId));
  }, [schedules, periodEventIds]);

  // Pending Swap Requests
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

  // Aggregate statistics per volunteer
  const volunteerStatsList = useMemo<VolunteerStats[]>(() => {
    const statsMap: Record<string, VolunteerStats> = {};

    // Initialize all approved members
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

    // Populate with period schedules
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
      if (s.present===true) st.confirmed += 1;
      else if (s.status === 'Solicitou Troca') st.swaps += 1;
      else if (s.status === 'Indisponível') st.unavailable += 1;
      else st.pending += 1;
    });

    // Calculate rates and filter
    const result = Object.values(statsMap).map((st) => {
      const rate = st.totalAssigned > 0 ? Math.round((st.confirmed / st.totalAssigned) * 100) : 0;
      return {
        ...st,
        attendanceRate: rate,
      };
    });

    // Sort by attendance rate desc, then total assigned desc
    return result.sort((a, b) => {
      if (b.totalAssigned !== a.totalAssigned) {
        return b.totalAssigned - a.totalAssigned;
      }
      return b.attendanceRate - a.attendanceRate;
    });
  }, [members, periodSchedules]);

  // Overall KPIs
  const totalAssignments = periodSchedules.length;
  const totalConfirmed = periodSchedules.filter((s) => s.present===true).length;
  const totalSwaps = periodSchedules.filter((s) => s.status === 'Solicitou Troca').length;
  const totalUnavailable = periodSchedules.filter((s) => s.status === 'Indisponível').length;
  const overallAttendanceRate =
    totalAssignments > 0 ? Math.round((totalConfirmed / totalAssignments) * 100) : 0;

  // Filtered volunteers for display
  const displayedVolunteers = useMemo(() => {
    return volunteerStatsList.filter((v) => {
      const matchSearch =
        v.memberName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        v.musicalRoles.some((r) => r.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchRole =
        roleFilter === 'todos' ||
        v.musicalRoles.some((r) => r.toLowerCase() === roleFilter.toLowerCase());

      return matchSearch && matchRole;
    });
  }, [volunteerStatsList, searchTerm, roleFilter]);

  // Export summary to WhatsApp for leadership
  const handleExportWhatsApp = () => {
    const text = [
      `📊 *MAVN Music Connect - Relatório de Presença e Assiduidade*`,
      `Período: ${periodFilter === 'all' ? 'Histórico Completo' : `Últimos ${periodFilter} dias`}`,
      ``,
      `📈 *Métricas Gerais da Equipe:*`,
      `• Total de Escalas: ${totalAssignments}`,
      `• Presenças Confirmadas: ${totalConfirmed} (${overallAttendanceRate}%)`,
      `• Trocas Solicitadas: ${totalSwaps}`,
      `• Ausências/Indisponibilidades: ${totalUnavailable}`,
      `• Voluntários Ativos: ${volunteerStatsList.filter((v) => v.totalAssigned > 0).length}`,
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
      `_Gerado pelo(a) Coordenador(a) via MAVN Music Connect._`,
    ].join('\n');

    openWhatsAppShare(text);
  };

  const handlePrint = () => {
    window.print();
  };

  // If unauthorized
  if (!isAuthorized) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center max-w-xl mx-auto my-12 space-y-4">
        <div className="w-16 h-16 bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto">
          <Shield size={32} />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Acesso Restrito à Coordenação
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          O painel de Relatório de Presença e Acompanhamento da Equipe é restrito aos papéis de
          <strong> Administrador ('admin')</strong> e <strong>Coordenação ('lideranca')</strong>.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-12 text-center">
        <div className="w-8 h-8 border-3 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs font-semibold text-slate-500">
          Consolidando dados de presença e engajamento...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 print:space-y-4 print:pb-0">
      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wider mb-1">
            <UserCheck size={14} />
            <span>Gestão Ministerial & Assiduidade</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span>Relatório de Presença da Equipe</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Acompanhamento consolidado de confirmações, ausências, trocas de escala e assiduidade dos voluntários.
          </p>
        </div>

        {/* Header Actions */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportWhatsApp}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all hover:scale-102"
            title="Exportar resumo para WhatsApp do(a) Coordenador(a)"
          >
            <Share2 size={14} />
            <span>Compartilhar WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors"
            title="Imprimir ou Salvar PDF"
          >
            <Printer size={14} />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-4">
        {/* KPI 1: Taxa de Assiduidade */}
        <div className="col-span-2 sm:col-span-1 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span className="font-semibold">Assiduidade Geral</span>
            <TrendingUp size={16} className="text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
              {overallAttendanceRate}%
            </span>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              {totalConfirmed}/{totalAssignments} presenças
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden mt-3">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                overallAttendanceRate >= 80
                  ? 'bg-emerald-500'
                  : overallAttendanceRate >= 60
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${overallAttendanceRate}%` }}
            />
          </div>
        </div>

        {/* KPI 2: Presenças Confirmadas */}
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span className="font-semibold">Confirmadas</span>
            <CheckCircle2 size={16} className="text-emerald-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {totalConfirmed}
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
            Escalas cumpridas com sucesso
          </p>
        </div>

        {/* KPI 3: Trocas Solicitadas em Aberto */}
        <div className={`p-4 sm:p-5 rounded-2xl border shadow-2xs transition-all ${
          openSwapRequests.length > 0
            ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
        }`}>
          <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-400 mb-1">
            <span className="font-bold">Trocas Pendentes</span>
            <RefreshCw size={16} className={openSwapRequests.length > 0 ? 'animate-spin-slow' : ''} />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 dark:text-amber-400">
            {openSwapRequests.length}
          </p>
          <p className="text-[10px] text-amber-700/80 dark:text-amber-400/80 mt-1">
            {openSwapRequests.length === 1 ? 'Necessita remanejamento' : 'Requerem atenção do(a) Coordenador(a)'}
          </p>
        </div>

        {/* KPI 4: Ausências / Indisponibilidades */}
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span className="font-semibold">Ausências</span>
            <XCircle size={16} className="text-rose-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-rose-600 dark:text-rose-400">
            {totalUnavailable}
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
            Indisponibilidades informadas
          </p>
        </div>

        {/* KPI 5: Voluntários Escalados */}
        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span className="font-semibold">Voluntários</span>
            <Users size={16} className="text-sky-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-sky-600 dark:text-sky-400">
            {volunteerStatsList.filter((v) => v.totalAssigned > 0).length}
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
            De {members.length} membros aprovados
          </p>
        </div>
      </div>

      {/* SEÇÃO DE SOLICITAÇÕES DE TROCA EM ABERTO (Chamativa se houver trocas) */}
      {openSwapRequests.length > 0 && (
        <section
          aria-label="Trocas de Escala Pendentes"
          className="bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-800 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-sm sm:text-base">
              <AlertTriangle size={18} className="text-amber-600 animate-bounce" />
              <span>Solicitações de Troca de Escala em Aberto ({openSwapRequests.length})</span>
            </div>
            <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">
              A equipe precisa de substituição nestes cultos
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {openSwapRequests.map((req) => (
              <div
                key={req.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200 dark:border-amber-800/80 p-4 shadow-2xs space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950 px-2 py-0.5 rounded-md">
                      {req.roleName}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Clock size={11} />
                      {formatDatePtBr(req.eventDate)} {req.eventTime ? `às ${req.eventTime}` : ''}
                    </span>
                  </div>

                  <p className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {req.memberName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate">
                    {req.eventTitle}
                  </p>

                  <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    <strong>Motivo informado:</strong> {req.swapReason || 'Sem motivo detalhado.'}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  {req.memberPhone ? (
                    <button
                      type="button"
                      onClick={() =>
                        openWhatsAppShare(
                          `Olá ${req.memberName}, recebemos sua solicitação de troca na escala de ${req.roleName} para ${formatDatePtBr(req.eventDate)} ("${req.eventTitle}"). Estamos providenciando o ajuste!`
                        )
                      }
                      className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold flex items-center gap-1"
                    >
                      <Share2 size={12} />
                      <span>Falar no WhatsApp</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">Telefone não cadastrado</span>
                  )}

                  {onNavigateToSchedule && (
                    <button
                      type="button"
                      onClick={onNavigateToSchedule}
                      className="text-sky-600 dark:text-sky-400 hover:underline font-bold flex items-center gap-1"
                    >
                      <span>Ajustar Escala</span>
                      <ArrowRight size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* FILTER BAR & PERIOD SELECTOR */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs space-y-3 print:hidden">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar voluntário por nome ou função musical..."
              className="w-full text-xs pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>

          {/* Period selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Período:
            </span>
            <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setPeriodFilter('30')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors ${
                  periodFilter === '30'
                    ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                30 Dias
              </button>
              <button
                type="button"
                onClick={() => setPeriodFilter('90')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors ${
                  periodFilter === '90'
                    ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                90 Dias
              </button>
              <button
                type="button"
                onClick={() => setPeriodFilter('all')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors ${
                  periodFilter === 'all'
                    ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Tudo
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* TABELA CONSOLIDADA DE ASSIDUIDADE POR VOLUNTÁRIO */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users size={18} className="text-sky-600 dark:text-sky-400" />
              <span>Assiduidade e Engajamento por Voluntário ({displayedVolunteers.length})</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Percentual de confirmação, ausências e engajamento da equipe musical no período selecionado.
            </p>
          </div>
          <span className="hidden sm:inline-block text-[11px] font-semibold text-slate-400">
            Ordenado por assiduidade
          </span>
        </div>

        {displayedVolunteers.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-1">
            <Users size={32} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Nenhum voluntário encontrado
            </p>
            <p className="text-xs">Tente ajustar a busca ou o período selecionado.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-850/80 text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-3.5 px-4">Voluntário</th>
                  <th className="py-3.5 px-3 text-center">Escalas</th>
                  <th className="py-3.5 px-3 text-center text-emerald-600 dark:text-emerald-400">
                    Confirmadas
                  </th>
                  <th className="py-3.5 px-3 text-center text-amber-600 dark:text-amber-400">
                    Trocas
                  </th>
                  <th className="py-3.5 px-3 text-center text-rose-600 dark:text-rose-400">
                    Ausências
                  </th>
                  <th className="py-3.5 px-4 min-w-[180px]">Taxa de Assiduidade</th>
                  <th className="py-3.5 px-4 text-center">Engajamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedVolunteers.map((vol) => {
                  const rate = vol.attendanceRate;
                  const isHigh = rate >= 80;
                  const isMedium = rate >= 60 && rate < 80;
                  const isLow = rate < 60 && vol.totalAssigned > 0;

                  return (
                    <tr
                      key={vol.memberId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-850/50 transition-colors"
                    >
                      {/* Volunteer Name & Roles */}
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {vol.memberName}
                        </p>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {vol.musicalRoles.length > 0 ? (
                            vol.musicalRoles.slice(0, 2).map((r) => (
                              <span
                                key={r}
                                className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium"
                              >
                                {r}
                              </span>
                            ))
                          ) : (
                            <span className="text-[10px] text-slate-400">Sem função vinculada</span>
                          )}
                          {vol.musicalRoles.length > 2 && (
                            <span className="text-[10px] text-slate-400">
                              +{vol.musicalRoles.length - 2}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Total Assigned */}
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700 dark:text-slate-200">
                        {vol.totalAssigned}
                      </td>

                      {/* Confirmed */}
                      <td className="py-3.5 px-3 text-center font-bold text-emerald-600 dark:text-emerald-400">
                        {vol.confirmed}
                      </td>

                      {/* Swaps */}
                      <td className="py-3.5 px-3 text-center font-semibold text-amber-600 dark:text-amber-400">
                        {vol.swaps > 0 ? (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800">
                            {vol.swaps}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>

                      {/* Unavailable */}
                      <td className="py-3.5 px-3 text-center font-semibold text-rose-600 dark:text-rose-400">
                        {vol.unavailable > 0 ? (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800">
                            {vol.unavailable}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>

                      {/* Progress Bar & Rate */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span
                              className={
                                isHigh
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : isMedium
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : isLow
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-slate-400'
                              }
                            >
                              {vol.totalAssigned === 0 ? 'Sem escalas' : `${rate}%`}
                            </span>
                            <span className="text-[10px] font-normal text-slate-400">
                              {vol.confirmed} de {vol.totalAssigned}
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isHigh
                                  ? 'bg-emerald-500'
                                  : isMedium
                                  ? 'bg-amber-500'
                                  : isLow
                                  ? 'bg-rose-500'
                                  : 'bg-slate-300 dark:bg-slate-700'
                              }`}
                              style={{ width: `${vol.totalAssigned === 0 ? 0 : rate}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Engagement Badge */}
                      <td className="py-3.5 px-4 text-center">
                        {vol.totalAssigned === 0 ? (
                          <span className="text-[10px] font-semibold text-slate-400">
                            Não escalado
                          </span>
                        ) : isHigh ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100/70 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <CheckCircle2 size={11} />
                            Exemplar
                          </span>
                        ) : isMedium ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100/70 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            Regular
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100/70 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                            <AlertTriangle size={11} />
                            Atenção
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* HISTÓRICO DE ENGAJAMENTO NOS ÚLTIMOS CULTOS */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calendar size={18} className="text-sky-600 dark:text-sky-400" />
            <span>Engajamento nos Últimos Cultos Realizados</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Presença confirmada da equipe musical em cada culto agendado.
          </p>
        </div>

        <div className="space-y-3">
          {periodFilteredEvents.slice(0, 6).map((ev) => {
            const evSchedules = schedules.filter((s) => s.eventId === ev.id);
            const total = evSchedules.length;
            const confirmed = evSchedules.filter((s) => s.present===true).length;
            const swaps = evSchedules.filter((s) => s.status === 'Solicitou Troca').length;
            const unavail = evSchedules.filter((s) => s.status === 'Indisponível').length;
            const rate = total > 0 ? Math.round((confirmed / total) * 100) : 0;
            const isExpanded = expandedEventId === ev.id;

            return (
              <div
                key={ev.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-all"
              >
                <div
                  onClick={() => setExpandedEventId(isExpanded ? null : ev.id)}
                  className="p-4 bg-slate-50/70 dark:bg-slate-850/50 hover:bg-slate-100/60 dark:hover:bg-slate-800/60 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
                        {ev.type}
                      </span>
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {formatDatePtBr(ev.date)} {ev.startTime ? `às ${ev.startTime}` : ''}
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                      {ev.title}
                    </h3>
                  </div>

                  {/* Confirmation Stats */}
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {confirmed} de {total} presentes ({rate}%)
                      </span>
                      <div className="w-28 sm:w-36 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden mt-1">
                        <div
                          className={`h-full rounded-full ${
                            rate >= 80 ? 'bg-emerald-500' : rate >= 60 ? 'bg-amber-500' : 'bg-rose-500'
                          }`}
                          style={{ width: `${rate}%` }}
                        />
                      </div>
                    </div>

                    <div className="text-slate-400">
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>
                </div>

                {/* Expanded Details: List of Team Members for this event */}
                {isExpanded && (
                  <div className="p-4 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Equipe Escalada no Culto:
                    </p>
                    {evSchedules.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {evSchedules.map((sc) => (
                          <div
                            key={sc.id}
                            className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                              sc.present===true
                                ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60'
                                : sc.status === 'Solicitou Troca'
                                ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
                                : 'bg-slate-50 dark:bg-slate-850 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div>
                              <p className="font-bold text-slate-900 dark:text-slate-100">
                                {sc.memberName}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                {sc.roleName}
                              </p>
                            </div>
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                                sc.present===true
                                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                  : sc.status === 'Solicitou Troca'
                                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <button type="button" className="cursor-pointer underline" onClick={async()=>{
                                try{await updateDoc(doc(db,'schedules',sc.id),{present:!sc.present})}
                                catch{alert('Não foi possível registrar a presença.')}
                              }}>{sc.present?'Presente · desfazer':'Registrar presença'}</button>
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">
                        Nenhuma escala registrada para este evento.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
