import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  XCircle,
  Volume2,
  ArrowRight,
  Bell,
  RefreshCw,
  Star,
  Check,
  AlertCircle,
  AlertTriangle,
  HelpCircle,
  Music,
  BookOpen,
  ListTodo,
  CheckSquare,
  Square,
  ChevronRight,
  Sparkles,
  Cake,
  Gift,
  PartyPopper,
  Shield,
  UserCheck,
  FileText,
  TrendingUp,
  Activity,
  User,
  BarChart2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp,
} from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import {
  Announcement,
  AvailabilityStatus,
  MinistryEvent,
  MinistryTask,
  ScheduleItem,
  ScheduleStatus,
  UserProfile,
} from '../types';
import { formatDatePtBr, isBirthdayInMonth, sortMembersByBirthday } from '../utils/formatters';

import { NavTab } from '../components/Navbar';
import { MemberUnavailabilityModal } from '../components/MemberUnavailabilityModal';
import { UserProfileModal } from '../components/UserProfileModal';

interface HomeViewProps {
  onNavigate: (tab: NavTab) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  const { user, userProfile, isAdmin, isLeadership } = useAuth();
  const { unreadCount } = useNotifications();

  const [nextEvent, setNextEvent] = useState<MinistryEvent | null>(null);
  const [userSchedule, setUserSchedule] = useState<ScheduleItem | null>(null);
  const [userAvailability, setUserAvailability] = useState<AvailabilityStatus | null>(null);
  const [recentAnnouncements, setRecentAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Overview Dashboard states & filter chips
  const [weekEvents, setWeekEvents] = useState<MinistryEvent[]>([]);
  const [upcomingRehearsals, setUpcomingRehearsals] = useState<MinistryEvent[]>([]);
  const [allTasks, setAllTasks] = useState<MinistryTask[]>([]);
  const [taskFilter, setTaskFilter] = useState<'pendentes' | 'todas' | 'concluidas'>('pendentes');
  const [allAnnouncements, setAllAnnouncements] = useState<Announcement[]>([]);
  const [annFilter, setAnnFilter] = useState<'urgentes' | 'todos' | 'recentes'>('urgentes');
  const [tasksLoading, setTasksLoading] = useState(true);

  // Members & Birthdays state
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [birthdayModalOpen, setBirthdayModalOpen] = useState(false);
  const [myBirthDateInput, setMyBirthDateInput] = useState('');
  const [savingBirthDate, setSavingBirthDate] = useState(false);
  const [birthDateSavedSuccess, setBirthDateSavedSuccess] = useState(false);

  // Volunteer Dashboard: "Minha Próxima Escala" in next 7 days
  const [upcomingVolunteerEvent, setUpcomingVolunteerEvent] = useState<MinistryEvent | null>(null);
  const [upcomingVolunteerSchedule, setUpcomingVolunteerSchedule] = useState<ScheduleItem | null>(null);
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [swapReason, setSwapReason] = useState('');
  const [unavailabilityModalOpen, setUnavailabilityModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // Leadership & Admin Team Engagement State (Last 30 Days)
  const [engagementLoading, setEngagementLoading] = useState(true);
  const [engagementData, setEngagementData] = useState<{
    periodo: string;
    presencas: number;
    leituras: number;
  }[]>([]);
  const [engagementTotals, setEngagementTotals] = useState({
    totalPresencas: 0,
    totalEscalas: 0,
    taxaConfirmacao: 0,
    totalLeituras: 0,
  });
  const [engagementError, setEngagementError] = useState<string | null>(null);

  // Fetch upcoming volunteer schedule in next 7 days & next upcoming event
  useEffect(() => {
    if (!user) return;

    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    // Listen to upcoming events
    const eventsQuery = query(
      collection(db, 'events'),
      where('date', '>=', today),
      orderBy('date', 'asc'),
      limit(10)
    );

    const unsubscribeEvents = onSnapshot(
      eventsQuery,
      async (snap) => {
        const upcomingEvents: MinistryEvent[] = [];
        snap.forEach((d) => {
          const data = d.data();
          upcomingEvents.push({
            id: d.id,
            title: data.title,
            type: data.type,
            date: data.date,
            startTime: data.startTime,
            endTime: data.endTime,
            location: data.location,
            description: data.description,
            notes: data.notes,
            rehearsalTimes: data.rehearsalTimes,
            createdBy: data.createdBy,
            createdAt: '',
            updatedAt: '',
          });
        });

        if (upcomingEvents.length > 0) {
          setNextEvent(upcomingEvents[0]);
        } else {
          setNextEvent(null);
        }

        // Filter upcoming week events (cultos e ensaios nos próximos 7 dias)
        const inNext7Days = upcomingEvents.filter((ev) => ev.date <= sevenDaysLater);
        setWeekEvents(inNext7Days.length > 0 ? inNext7Days.slice(0, 4) : upcomingEvents.slice(0, 4));

        // Filter upcoming rehearsals from events
        const rehearsals = upcomingEvents.filter(
          (ev) =>
            (ev.rehearsalTimes && ev.rehearsalTimes.trim().length > 0) ||
            ev.type.toLowerCase().includes('ensaio') ||
            ev.title.toLowerCase().includes('ensaio')
        );
        setUpcomingRehearsals(rehearsals.slice(0, 3));

        // Query user's schedules
        try {
          const schedQuery = query(
            collection(db, 'schedules'),
            where('memberId', '==', user.uid)
          );
          const schedSnap = await getDocs(schedQuery);

          let found7DaysEvent: MinistryEvent | null = null;
          let found7DaysSchedule: ScheduleItem | null = null;

          for (const ev of upcomingEvents) {
            // Is it within next 7 days?
            if (ev.date <= sevenDaysLater) {
              const matchedDoc = schedSnap.docs.find(
                (sd) => sd.data().eventId === ev.id
              );
              if (matchedDoc) {
                const sData = matchedDoc.data();
                found7DaysEvent = ev;
                found7DaysSchedule = {
                  id: matchedDoc.id,
                  eventId: sData.eventId,
                  memberId: sData.memberId,
                  memberName: sData.memberName,
                  roleName: sData.roleName,
                  status: sData.status as ScheduleStatus,
                  swapReason: sData.swapReason || '',
                  updatedBy: sData.updatedBy,
                  updatedAt: '',
                };
                break;
              }
            }
          }

          setUpcomingVolunteerEvent(found7DaysEvent);
          setUpcomingVolunteerSchedule(found7DaysSchedule);

          // If next event exists, check user schedule and availability for it specifically
          if (upcomingEvents.length > 0) {
            const firstEv = upcomingEvents[0];
            const matchedFirst = schedSnap.docs.find(
              (sd) => sd.data().eventId === firstEv.id
            );
            if (matchedFirst) {
              const sData = matchedFirst.data();
              setUserSchedule({
                id: matchedFirst.id,
                eventId: sData.eventId,
                memberId: sData.memberId,
                memberName: sData.memberName,
                roleName: sData.roleName,
                status: sData.status as ScheduleStatus,
                swapReason: sData.swapReason || '',
                updatedBy: sData.updatedBy,
                updatedAt: '',
              });
            } else {
              setUserSchedule(null);
            }

            // Check availability for first event
            const availQuery = query(
              collection(db, 'availabilities'),
              where('eventId', '==', firstEv.id),
              where('userId', '==', user.uid)
            );
            const availSnap = await getDocs(availQuery);
            if (!availSnap.empty) {
              setUserAvailability(availSnap.docs[0].data().status as AvailabilityStatus);
            } else {
              setUserAvailability(null);
            }
          }
        } catch (err) {
          console.error('Erro ao buscar escalas do voluntário:', err);
        }

        setLoading(false);
      },
      (err) => {
        console.error('Erro ao escutar eventos:', err);
        setLoading(false);
      }
    );

    // Fetch published announcements & support filters: Urgentes, Recentes (7 dias), Todos
    const annQuery = query(
      collection(db, 'announcements'),
      where('status', '==', 'Publicado'),
      limit(25)
    );

    const unsubscribeAnn = onSnapshot(
      annQuery,
      (snap) => {
        const list: Announcement[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title,
            description: data.description,
            referenceMonth: data.referenceMonth,
            date: data.date,
            time: data.time,
            location: data.location,
            authorName: data.authorName,
            importance: data.importance,
            status: data.status,
            createdBy: data.createdBy,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: '',
          });
        });
        setRecentAnnouncements(list.slice(0, 4));
        setAllAnnouncements(list);
      },
      (err) => {
        console.error('Erro ao escutar avisos:', err);
      }
    );

    // Fetch all ministry tasks for real-time overview & interactive filters
    const tasksQuery = query(
      collection(db, 'tasks'),
      limit(50)
    );

    const unsubscribeTasks = onSnapshot(
      tasksQuery,
      (snap) => {
        const list: MinistryTask[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            eventId: data.eventId || '',
            eventTitle: data.eventTitle || '',
            assigneeId: data.assigneeId || '',
            assigneeName: data.assigneeName || '',
            status: (data.status as 'Pendente' | 'Concluída') || 'Pendente',
            description: data.description || '',
            dueDate: data.dueDate || '',
            createdBy: data.createdBy || '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });

        // Prioritize tasks assigned to the current user, then by dueDate or createdAt
        list.sort((a, b) => {
          const aMine = a.assigneeId === user.uid ? 1 : 0;
          const bMine = b.assigneeId === user.uid ? 1 : 0;
          if (aMine !== bMine) return bMine - aMine;
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });

        setAllTasks(list);
        setTasksLoading(false);
      },
      (err) => {
        console.error('Erro ao escutar tarefas:', err);
        setTasksLoading(false);
      }
    );

    // Listen to approved members for birthday celebrations
    const usersQuery = query(collection(db, 'users'), where('status', '==', 'aprovado'));
    const unsubscribeUsers = onSnapshot(
      usersQuery,
      (snap) => {
        const uList: UserProfile[] = [];
        snap.forEach((d) => {
          const uData = d.data();
          uList.push({
            uid: d.id,
            email: uData.email || '',
            displayName: uData.displayName || 'Membro',
            photoURL: uData.photoURL,
            role: uData.role || 'membro',
            status: uData.status || 'aprovado',
            birthDate: uData.birthDate || uData.birthday || '',
            unavailableDates: Array.isArray(uData.unavailableDates) ? uData.unavailableDates : [],
            phone: uData.phone || '',
            musicalRoles: uData.musicalRoles || [],
            createdAt: '',
            updatedAt: '',
          });
        });
        setMembers(uList);
      },
      (err) => {
        console.error('Erro ao escutar membros:', err);
      }
    );

    return () => {
      unsubscribeEvents();
      unsubscribeAnn();
      unsubscribeTasks();
      unsubscribeUsers();
    };
  }, [user]);

  // Fetch real team engagement data for Admin & Leadership (Last 30 Days)
  useEffect(() => {
    if (!user || (!isAdmin && !isLeadership)) {
      setEngagementLoading(false);
      return;
    }

    const fetchEngagementMetrics = async () => {
      try {
        setEngagementLoading(true);
        setEngagementError(null);

        const now = new Date();
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split('T')[0];
        const thirtyDaysAgoISO = thirtyDaysAgo.toISOString();

        // 1. Fetch events in the last 30 days
        const eventsQuery = query(
          collection(db, 'events'),
          where('date', '>=', thirtyDaysAgoStr)
        );
        const eventsSnap = await getDocs(eventsQuery);
        const eventMap = new Map<string, { date: string; title: string }>();
        eventsSnap.forEach((d) => {
          const data = d.data();
          if (data.date) {
            eventMap.set(d.id, { date: data.date, title: data.title });
          }
        });

        // 2. Fetch schedules for these events
        let confirmedCount = 0;
        let totalSchedCount = 0;
        const confirmedDates: string[] = [];

        if (eventMap.size > 0) {
          const schedSnap = await getDocs(collection(db, 'schedules'));
          schedSnap.forEach((d) => {
            const data = d.data();
            if (data.eventId && eventMap.has(data.eventId)) {
              totalSchedCount++;
              if (data.present === true) {
                confirmedCount++;
                const evInfo = eventMap.get(data.eventId)!;
                confirmedDates.push(evInfo.date);
              }
            }
          });
        }

        // 3. Fetch devotional reads in the last 30 days
        const readsSnap = await getDocs(collection(db, 'devotional_reads'));
        const recentReadDates: string[] = [];
        readsSnap.forEach((d) => {
          const data = d.data();
          if (data.readAt && data.readAt >= thirtyDaysAgoISO) {
            recentReadDates.push(data.readAt);
          }
        });

        // 4. Divide into 4 weekly buckets
        const msPerDay = 24 * 60 * 60 * 1000;
        const nowMs = now.getTime();

        const buckets = [
          { label: 'Sem 1 (22-30d)', minDay: 22, maxDay: 30, presencas: 0, leituras: 0 },
          { label: 'Sem 2 (15-21d)', minDay: 15, maxDay: 21, presencas: 0, leituras: 0 },
          { label: 'Sem 3 (8-14d)', minDay: 8, maxDay: 14, presencas: 0, leituras: 0 },
          { label: 'Sem 4 (Atual)', minDay: 0, maxDay: 7, presencas: 0, leituras: 0 },
        ];

        confirmedDates.forEach((dateStr) => {
          const itemMs = new Date(dateStr).getTime();
          const daysAgo = Math.floor((nowMs - itemMs) / msPerDay);
          for (const b of buckets) {
            if (daysAgo >= b.minDay && daysAgo <= b.maxDay) {
              b.presencas++;
              break;
            }
          }
        });

        recentReadDates.forEach((dateISO) => {
          const itemMs = new Date(dateISO).getTime();
          const daysAgo = Math.floor((nowMs - itemMs) / msPerDay);
          for (const b of buckets) {
            if (daysAgo >= b.minDay && daysAgo <= b.maxDay) {
              b.leituras++;
              break;
            }
          }
        });

        const taxa = totalSchedCount > 0 ? Math.round((confirmedCount / totalSchedCount) * 100) : 0;

        setEngagementData(
          buckets.map((b) => ({
            periodo: b.label,
            presencas: b.presencas,
            leituras: b.leituras,
          }))
        );

        setEngagementTotals({
          totalPresencas: confirmedCount,
          totalEscalas: totalSchedCount,
          taxaConfirmacao: taxa,
          totalLeituras: recentReadDates.length,
        });

        setEngagementLoading(false);
      } catch (err: any) {
        console.error('Erro ao carregar métricas de engajamento:', err);
        setEngagementError('Falha ao processar métricas de engajamento.');
        setEngagementLoading(false);
      }
    };

    fetchEngagementMetrics();
  }, [user, isAdmin, isLeadership]);

  // Sync myBirthDateInput with userProfile
  useEffect(() => {
    if (userProfile?.birthDate) {
      setMyBirthDateInput(userProfile.birthDate);
    }
  }, [userProfile?.birthDate]);

  // Handle saving my own birthday
  const handleSaveMyBirthDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !myBirthDateInput) return;
    try {
      setSavingBirthDate(true);
      await updateDoc(doc(db, 'users', user.uid), {
        birthDate: myBirthDateInput,
        updatedAt: serverTimestamp(),
      });
      setBirthDateSavedSuccess(true);
      setTimeout(() => setBirthDateSavedSuccess(false), 4000);
    } catch (err) {
      console.error('Erro ao salvar data de nascimento:', err);
    } finally {
      setSavingBirthDate(false);
    }
  };

  // Handle toggling task status (Pendente <-> Concluída) directly from the overview card
  const handleToggleTaskStatus = async (task: MinistryTask, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    const nextStatus = task.status === 'Concluída' ? 'Pendente' : 'Concluída';
    try {
      setActionLoading(true);
      await updateDoc(doc(db, 'tasks', task.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Handle immediate schedule confirmation
  const handleConfirmSchedule = async (scheduleItem: ScheduleItem) => {
    if (!user) return;
    try {
      setActionLoading(true);
      await updateDoc(doc(db, 'schedules', scheduleItem.id), {
        status: 'Confirmado',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      // Update local states
      const updated = { ...scheduleItem, status: 'Confirmado' as ScheduleStatus };
      if (upcomingVolunteerSchedule?.id === scheduleItem.id) {
        setUpcomingVolunteerSchedule(updated);
      }
      if (userSchedule?.id === scheduleItem.id) {
        setUserSchedule(updated);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `schedules/${scheduleItem.id}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Handle schedule swap request
  const handleRequestSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upcomingVolunteerSchedule || !user) return;

    try {
      setActionLoading(true);
      await updateDoc(doc(db, 'schedules', upcomingVolunteerSchedule.id), {
        status: 'Solicitou Troca',
        swapReason: swapReason.trim(),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      const updated = {
        ...upcomingVolunteerSchedule,
        status: 'Solicitou Troca' as ScheduleStatus,
        swapReason: swapReason.trim(),
      };
      setUpcomingVolunteerSchedule(updated);
      if (userSchedule?.id === upcomingVolunteerSchedule.id) {
        setUserSchedule(updated);
      }

      setSwapModalOpen(false);
      setSwapReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `schedules/${upcomingVolunteerSchedule.id}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Handle immediate availability response
  const handleSetAvailability = async (status: AvailabilityStatus) => {
    if (!nextEvent || !user) return;
    const availId = `${nextEvent.id}_${user.uid}`;
    try {
      setActionLoading(true);
      await setDoc(doc(db, 'availabilities', availId), {
        eventId: nextEvent.id,
        userId: user.uid,
        status,
        updatedAt: serverTimestamp(),
      });
      setUserAvailability(status);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `availabilities/${availId}`);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Welcome Banner (Linear / Apple SaaS Style) */}
      <section
        aria-label="Boas-vindas"
        className="bg-gradient-to-br from-slate-900 via-[#0B1120] to-[#070B16] dark:from-[#0B1120] dark:via-[#080D1A] dark:to-[#060911] border border-slate-800 dark:border-white/10 rounded-2xl p-6 sm:p-7 text-white shadow-sm relative overflow-hidden"
      >
        <div className="relative z-10 max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-blue-500/20 text-blue-400 border border-blue-500/30">
            <Volume2 size={13} />
            <span style={{ color: '#ffffff' }} className="text-white">Saudações!</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Graça e Paz, {userProfile?.displayName || 'Membro'}!
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-xl">
            Bem-vindo ao <strong>MAVN Music Connect</strong>. Visualize suas escalas, consulte os repertórios do próximo culto, estude cifras e acesse os devocionais da equipe.
          </p>
        </div>
      </section>

      {/* DASHBOARD DO VOLUNTÁRIO: "Minha Próxima Escala" (Destaque nos próximos 7 dias) */}
      {upcomingVolunteerSchedule && upcomingVolunteerEvent && (
        <section
          aria-label="Minha Próxima Escala"
          className="bg-white dark:bg-[#0c1322] border border-blue-500/30 rounded-2xl p-5 sm:p-6 shadow-xs transition-all animate-in fade-in"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 text-xs font-bold uppercase tracking-wider rounded-md border border-blue-500/30 flex items-center gap-1">
                  <Star size={12} className="fill-current" />
                  <span>Sua Próxima Escala</span>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                    upcomingVolunteerSchedule.status === 'Confirmado'
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      : upcomingVolunteerSchedule.status === 'Solicitou Troca'
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                      : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                  }`}
                >
                  Status: {upcomingVolunteerSchedule.status}
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {upcomingVolunteerEvent.title}
              </h2>

              <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-slate-600 dark:text-slate-400">
                <span className="flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
                  <Calendar size={14} />
                  <span className="tabular-nums">
                    {formatDatePtBr(upcomingVolunteerEvent.date)} às {upcomingVolunteerEvent.startTime}
                    {upcomingVolunteerEvent.endTime ? ` até ${upcomingVolunteerEvent.endTime}` : ''}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin size={14} className="text-slate-400" />
                  {upcomingVolunteerEvent.location}
                </span>
                <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-md font-semibold text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                  Função: <span className="text-blue-600 dark:text-blue-400">{upcomingVolunteerSchedule.roleName}</span>
                </span>
              </div>

              {upcomingVolunteerSchedule.swapReason && (
                <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 p-2 rounded-xl border border-amber-500/20">
                  <strong>Troca Solicitada:</strong> {upcomingVolunteerSchedule.swapReason}
                </p>
              )}
            </div>

            {/* Direct Action Buttons: Confirm Presence & Request Swap */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={actionLoading || upcomingVolunteerSchedule.status === 'Confirmado'}
                onClick={() => handleConfirmSchedule(upcomingVolunteerSchedule)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shadow-xs cursor-pointer ${
                  upcomingVolunteerSchedule.status === 'Confirmado'
                    ? 'bg-emerald-600 text-white cursor-default opacity-90'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white hover:scale-102'
                }`}
              >
                <CheckCircle2 size={15} />
                <span>
                  {upcomingVolunteerSchedule.status === 'Confirmado' ? 'Confirmado' : 'Confirmar Presença'}
                </span>
              </button>

              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setSwapModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 rounded-xl text-xs font-semibold transition-all cursor-pointer"
              >
                <RefreshCw size={14} />
                <span>Solicitar Troca</span>
              </button>

              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-medium transition-all border border-slate-200 dark:border-slate-700 cursor-pointer"
                title="Meu Perfil, Lembretes 24h e Calendário de Disponibilidade"
              >
                <User size={14} className="text-blue-500" />
                <span>Disponibilidade</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* MENU PRINCIPAL: Grid de Botões Responsivo */}
      {(() => {
        const pendingTasksCount = allTasks.filter((t) => t.status === 'Pendente').length;
        const urgentAnnouncementsCount = allAnnouncements.filter(
          (a) => a.importance === 'Urgente' || a.importance === 'Importante'
        ).length;
        const currentMonthNumber = new Date().getMonth() + 1;
        const currentMonthName = new Date().toLocaleString('pt-BR', { month: 'long' });

        const birthdayMembers = sortMembersByBirthday(members, currentMonthNumber).map((b) => b.member);

        const menuGridButtons = [
          {
            id: 'schedules',
            title: 'Escalas & Cultos',
            subtitle: 'Consulte escalas e confirme presença',
            badge: weekEvents.length > 0 ? `${weekEvents.length} nesta semana` : 'Agendadas',
            badgeColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
            icon: <Calendar size={20} />,
            iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
            borderColor: 'hover:border-blue-500/40',
            action: () => onNavigate('schedules'),
          },
          {
            id: 'repertoires',
            title: 'Repertórios',
            subtitle: 'Músicas e cifras oficiais por culto',
            badge: 'Setlists',
            badgeColor: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
            icon: <Music size={20} />,
            iconBg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
            borderColor: 'hover:border-indigo-500/40',
            action: () => onNavigate('repertoires'),
          },
          {
            id: 'songs',
            title: 'Biblioteca de Músicas',
            subtitle: 'Acervo geral, tons e links YouTube',
            badge: 'Acervo',
            badgeColor: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
            icon: <FileText size={20} />,
            iconBg: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20',
            borderColor: 'hover:border-slate-500/40',
            action: () => onNavigate('songs'),
          },
          {
            id: 'devotionals',
            title: 'Devocionais',
            subtitle: 'Palavra bíblica, edificação e reflexões',
            badge: 'Edificação',
            badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
            icon: <BookOpen size={20} />,
            iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
            borderColor: 'hover:border-emerald-500/40',
            action: () => onNavigate('devotionals'),
          },
          {
            id: 'announcements',
            title: 'Mural de Avisos',
            subtitle: 'Comunicados e orientações do ministério',
            badge: urgentAnnouncementsCount > 0 ? `${urgentAnnouncementsCount} urgente${urgentAnnouncementsCount > 1 ? 's' : ''}` : 'Atualizados',
            badgeColor: urgentAnnouncementsCount > 0 ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20' : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
            icon: <Clock size={20} />,
            iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
            borderColor: 'hover:border-rose-500/40',
            action: () => onNavigate('announcements'),
          },
          {
            id: 'tasks',
            title: 'Tarefas da Equipe',
            subtitle: 'Checklists de palco, som e organização',
            badge: pendingTasksCount > 0 ? `${pendingTasksCount} pendente${pendingTasksCount > 1 ? 's' : ''}` : 'Em dia',
            badgeColor: pendingTasksCount > 0 ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
            icon: <ListTodo size={20} />,
            iconBg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
            borderColor: 'hover:border-amber-500/40',
            action: () => onNavigate('tasks'),
          },
          {
            id: 'birthdays',
            title: 'Aniversariantes',
            subtitle: `Comemorações e aniversários em ${currentMonthName}`,
            badge: birthdayMembers.length > 0 ? `${birthdayMembers.length} no mês` : 'Celebração',
            badgeColor: 'bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/20',
            icon: <Cake size={20} />,
            iconBg: 'bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20',
            borderColor: 'hover:border-pink-500/40',
            action: () => setBirthdayModalOpen(true),
          },
          ...(isAdmin || isLeadership
            ? [
                {
                  id: 'attendance',
                  title: 'Relatório de Presença',
                  subtitle: 'Assiduidade, presenças e trocas abertas',
                  badge: 'Liderança',
                  badgeColor: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20',
                  icon: <UserCheck size={20} />,
                  iconBg: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20',
                  borderColor: 'hover:border-teal-500/40',
                  action: () => onNavigate('attendance'),
                },
                {
                  id: 'admin',
                  title: 'Administração & Equipe',
                  subtitle: 'Funções oficiais, membros e escalas',
                  badge: 'Gestão',
                  badgeColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
                  icon: <Shield size={20} />,
                  iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
                  borderColor: 'hover:border-blue-500/40',
                  action: () => onNavigate('admin'),
                },
              ]
            : []),
          {
            id: 'help',
            title: 'Ajuda & Orientações',
            subtitle: 'Regras, manual do voluntário e contatos',
            badge: 'Orientações',
            badgeColor: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
            icon: <HelpCircle size={20} />,
            iconBg: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20',
            borderColor: 'hover:border-slate-500/40',
            action: () => onNavigate('help'),
          },
        ];

        return (
          <section aria-label="Menu Principal do Ministério" className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <span>Acessos Rápidos</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Navegue com facilidade pelas principais ferramentas do ministério.
                </p>
              </div>
            </div>

            {/* Grid de Botões / Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {menuGridButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={btn.action}
                  className={`group relative p-4 rounded-2xl bg-white dark:bg-[#0c1322] border border-slate-200/80 dark:border-slate-800/80 shadow-2xs hover:shadow-xs transition-all duration-150 text-left flex flex-col justify-between min-h-[135px] focus:outline-hidden focus:ring-2 focus:ring-blue-500/40 cursor-pointer ${btn.borderColor}`}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${btn.iconBg}`}>
                      {btn.icon}
                    </div>
                    {btn.badge && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border truncate max-w-[110px] ${btn.badgeColor}`}>
                        {btn.badge}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 space-y-0.5 w-full">
                    <h3 className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {btn.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                      {btn.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        );
      })()}

      {/* DASHBOARD DE VISÃO GERAL: Próximos Ensaios e Cultos, Tarefas Pendentes e Avisos Urgentes */}
      {(() => {
        // Computed task lists
        const pendingTasksList = allTasks.filter((t) => t.status === 'Pendente');
        const completedTasksList = allTasks.filter((t) => t.status === 'Concluída');
        const displayedTasks =
          taskFilter === 'pendentes'
            ? pendingTasksList
            : taskFilter === 'concluidas'
            ? completedTasksList
            : allTasks;

        // Computed announcement lists
        const urgentAnnouncementsList = allAnnouncements.filter(
          (a) => a.importance === 'Urgente' || a.importance === 'Importante'
        );
        const nowTime = new Date().getTime();
        const recentAnnouncementsList = allAnnouncements.filter((a) => {
          const rawDate = a.date || a.createdAt;
          if (!rawDate) return false;
          const d = new Date(rawDate);
          if (isNaN(d.getTime())) return false;
          return Math.abs(nowTime - d.getTime()) <= 7 * 24 * 60 * 60 * 1000;
        });
        const displayedAnnouncements =
          annFilter === 'urgentes'
            ? urgentAnnouncementsList
            : annFilter === 'recentes'
            ? recentAnnouncementsList
            : allAnnouncements;

        return (
          <section aria-label="Visão Geral do Ministério" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wider mb-0.5">
                  <Sparkles size={13} />
                  <span>Painel de Atividades & Alinhamento</span>
                </div>
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <span>Visão Geral do Ministério</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Resumo dinâmico dos cultos e ensaios da semana, tarefas da equipe e comunicados prioritários.
                </p>
              </div>
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 hidden sm:inline-block">
                Dados do ambiente local
              </span>
            </div>

            {/* 3 Informative Cards Grid (3 cols on desktop, 1 col on mobile) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              {/* CARD 1: Próximos Ensaios e Cultos com Atalhos Diretos */}
              <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-2xs flex flex-col justify-between hover:border-blue-500/40 transition-all">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
                        <Clock size={16} />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          Próximos Ensaios & Cultos
                        </h3>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500">
                          Agenda da semana
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {weekEvents.length} {weekEvents.length === 1 ? 'evento' : 'eventos'}
                    </span>
                  </div>

                  {/* List of week events */}
                  <div className="space-y-2 pt-1">
                    {weekEvents.length > 0 ? (
                      weekEvents.slice(0, 3).map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 hover:bg-blue-50/40 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-800 transition-colors space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                              <Clock size={12} />
                              <span className="tabular-nums">{formatDatePtBr(ev.date)} às {ev.startTime}</span>
                            </span>
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.2 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {ev.type}
                            </span>
                          </div>

                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {ev.title}
                          </p>

                          {/* Rehearsal times highlighted if present */}
                          {ev.rehearsalTimes && (
                            <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/40 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Volume2 size={11} />
                              <span>Passagem: {ev.rehearsalTimes}</span>
                            </div>
                          )}

                          {/* Location & notes */}
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                            <span className="flex items-center gap-1 truncate max-w-[150px]">
                              <MapPin size={11} className="text-slate-400 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </span>
                            {ev.notes && (
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 italic truncate max-w-[120px]">
                                {ev.notes}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="py-6 px-3 text-center rounded-xl bg-slate-50/50 dark:bg-slate-850/50 border border-dashed border-slate-200 dark:border-slate-800">
                        <Music size={20} className="mx-auto text-slate-400 mb-1.5 opacity-60" />
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          Nenhum evento agendado para a semana
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Direct Action Shortcuts: Ver Escala & Ver Repertório */}
                <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('schedules')}
                    className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 border border-blue-500/20 transition-colors cursor-pointer"
                  >
                    <Calendar size={13} className="shrink-0" />
                    <span>Ver Escala</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('repertoires')}
                    className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    <Music size={13} className="shrink-0 text-slate-400" />
                    <span>Repertório</span>
                  </button>
                </div>
              </div>

              {/* CARD 2: Tarefas Pendentes com Filtros Interativos */}
              <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-2xs flex flex-col justify-between hover:border-amber-500/40 transition-all">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
                        <ListTodo size={16} />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          Tarefas do Ministério
                        </h3>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500">
                          Checklist operacional
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                      {pendingTasksList.length} pendentes
                    </span>
                  </div>

                  {/* Filter segmented buttons */}
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setTaskFilter('pendentes')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        taskFilter === 'pendentes'
                          ? 'bg-white dark:bg-[#0c1322] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Pendentes ({pendingTasksList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskFilter('todas')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        taskFilter === 'todas'
                          ? 'bg-white dark:bg-[#0c1322] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Todas ({allTasks.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskFilter('concluidas')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        taskFilter === 'concluidas'
                          ? 'bg-white dark:bg-[#0c1322] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Feitas ({completedTasksList.length})
                    </button>
                  </div>

                  {/* Tasks List */}
                  <div className="space-y-2 pt-1">
                    {tasksLoading ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        <div className="w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-1" />
                        Carregando tarefas...
                      </div>
                    ) : displayedTasks.length > 0 ? (
                      displayedTasks.slice(0, 3).map((t) => {
                        const isMyTask = t.assigneeId === user?.uid;
                        const isDone = t.status === 'Concluída';

                        return (
                          <div
                            key={t.id}
                            className={`p-2.5 rounded-xl border transition-colors flex items-start gap-2.5 ${
                              isDone
                                ? 'bg-slate-50/60 dark:bg-slate-850/60 border-slate-100 dark:border-slate-800 opacity-70'
                                : isMyTask
                                ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/50 dark:border-amber-800/40'
                                : 'bg-slate-50 dark:bg-slate-850 border-slate-100 dark:border-slate-800'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => handleToggleTaskStatus(t, e)}
                              title={isDone ? 'Reabrir tarefa' : 'Marcar como concluída'}
                              className="mt-0.5 text-slate-400 hover:text-emerald-500 transition-colors shrink-0 cursor-pointer"
                            >
                              {isDone ? (
                                <CheckSquare size={16} className="text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Square size={16} className="hover:text-amber-500" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p
                                className={`text-xs font-semibold truncate ${
                                  isDone
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {t.title}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                {isMyTask ? (
                                  <span className="px-1.5 py-0.2 rounded font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                                    Sua Tarefa
                                  </span>
                                ) : (
                                  <span className="text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
                                    {t.assigneeName || 'Equipe Geral'}
                                  </span>
                                )}
                                {t.dueDate && (
                                  <span className="text-slate-400 dark:text-slate-500">
                                    • {formatDatePtBr(t.dueDate)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-6 px-3 text-center rounded-xl bg-slate-50/50 dark:bg-slate-850/50 border border-dashed border-slate-200 dark:border-slate-800">
                        <CheckCircle2 size={20} className="mx-auto text-emerald-500 mb-1.5" />
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {taskFilter === 'concluidas'
                            ? 'Nenhuma tarefa concluída ainda'
                            : 'Nenhuma pendência aberta'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer Button */}
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors w-full group cursor-pointer"
                >
                  <span>Abrir Painel de Tarefas</span>
                  <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>

              {/* CARD 3: Avisos Urgentes com Filtros */}
              <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-2xs flex flex-col justify-between hover:border-rose-500/40 transition-all">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        urgentAnnouncementsList.length > 0
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      }`}>
                        {urgentAnnouncementsList.length > 0 ? (
                          <AlertTriangle size={16} />
                        ) : (
                          <CheckCircle2 size={16} />
                        )}
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          Avisos & Comunicados
                        </h3>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500">
                          Mural da liderança
                        </p>
                      </div>
                    </div>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                      urgentAnnouncementsList.length > 0
                        ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                        : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                    }`}>
                      {urgentAnnouncementsList.length > 0
                        ? `${urgentAnnouncementsList.length} ${urgentAnnouncementsList.length === 1 ? 'urgente' : 'urgentes'}`
                        : 'Em dia'}
                    </span>
                  </div>

                  {/* Filter segmented buttons */}
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setAnnFilter('urgentes')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        annFilter === 'urgentes'
                          ? 'bg-white dark:bg-[#0c1322] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Urgentes ({urgentAnnouncementsList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnFilter('recentes')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        annFilter === 'recentes'
                          ? 'bg-white dark:bg-[#0c1322] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Recentes ({recentAnnouncementsList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnFilter('todos')}
                      className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        annFilter === 'todos'
                          ? 'bg-white dark:bg-[#0c1322] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Todos ({allAnnouncements.length})
                    </button>
                  </div>

                  {/* Announcements List */}
                  <div className="space-y-2 pt-1">
                    {displayedAnnouncements.length > 0 ? (
                      displayedAnnouncements.slice(0, 3).map((ann) => {
                        const isUrgent = ann.importance === 'Urgente' || ann.importance === 'Importante';

                        return (
                          <div
                            key={ann.id}
                            onClick={() => onNavigate('announcements')}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-800 transition-colors cursor-pointer space-y-1"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span
                                className={`text-[10px] font-bold uppercase px-1.5 py-0.2 rounded flex items-center gap-1 ${
                                  ann.importance === 'Urgente'
                                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                                    : ann.importance === 'Importante'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {isUrgent && <AlertTriangle size={10} />}
                                <span>{ann.importance}</span>
                              </span>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                {ann.referenceMonth || (ann.date ? formatDatePtBr(ann.date) : '')}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {ann.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 leading-snug">
                              {ann.description}
                            </p>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-6 px-3 text-center rounded-xl bg-slate-50/50 dark:bg-slate-850/50 border border-dashed border-slate-200 dark:border-slate-800">
                        <CheckCircle2 size={20} className="mx-auto text-emerald-500 mb-1.5" />
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Nenhum comunicado no filtro
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer Button */}
                <button
                  type="button"
                  onClick={() => onNavigate('announcements')}
                  className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 transition-colors w-full group"
                >
                  <span>Acessar Mural Completo de Avisos</span>
                  <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
            </div>
          </section>
        );
      })()}

      {/* DASHBOARD DE ENGAJAMENTO DA EQUIPE (Restrito a Admin e Coordenador(a)) */}
      {(isAdmin || isLeadership) && (
        <section
          aria-label="Dashboard de Engajamento da Equipe"
          className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-5 sm:p-6 shadow-2xs space-y-5 transition-all"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 mb-1.5">
                <Activity size={12} />
                <span>Métricas de Liderança (Últimos 30 Dias)</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <TrendingUp size={18} className="text-blue-600 dark:text-blue-400" />
                <span>Engajamento & Assiduidade da Equipe</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Acompanhamento consolidado de presenças confirmadas em escalas e leituras de devocionais.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/60 dark:border-slate-700/60">
                Exclusivo Liderança
              </span>
            </div>
          </div>

          {/* Quick Metrics Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Presenças Confirmadas
              </span>
              <span className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 block mt-0.5">
                {engagementTotals.totalPresencas}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Últimos 30 dias</span>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Leituras Devocionais
              </span>
              <span className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 block mt-0.5">
                {engagementTotals.totalLeituras}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Confirmações no app</span>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Taxa de Confirmação
              </span>
              <span className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 block mt-0.5">
                {engagementTotals.taxaConfirmacao}%
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">De {engagementTotals.totalEscalas} escalas</span>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Status Geral
              </span>
              <span className="text-sm font-bold text-slate-800 dark:text-slate-200 block truncate mt-1.5">
                {engagementTotals.totalPresencas > 0 ? 'Equipe Ativa' : 'Aguardando Escalas'}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Assiduidade geral</span>
            </div>
          </div>

          {/* Chart Content Area */}
          {engagementLoading ? (
            <div className="py-12 flex flex-col items-center justify-center text-xs text-slate-400">
              <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-3" />
              <span>Consolidando métricas em tempo real...</span>
            </div>
          ) : engagementError ? (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300">
              {engagementError}
            </div>
          ) : engagementTotals.totalPresencas === 0 && engagementTotals.totalLeituras === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl bg-slate-50/50 dark:bg-slate-850/50 border border-dashed border-slate-200 dark:border-slate-800 space-y-1.5">
              <BarChart2 size={26} className="mx-auto text-slate-400 mb-1 opacity-60" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nenhum registro de presença ou leitura nos últimos 30 dias
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                Conforme a equipe registrar presenças e leituras nos devocionais, o gráfico interativo será atualizado automaticamente.
              </p>
            </div>
          ) : (
            <div className="pt-2">
              <div className="h-64 sm:h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={engagementData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                    <XAxis
                      dataKey="periodo"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0b1120',
                        borderColor: '#1e293b',
                        borderRadius: '10px',
                        color: '#f8fafc',
                        fontSize: '12px',
                        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.4)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar
                      dataKey="presencas"
                      name="Presenças Confirmadas"
                      fill="#2563eb"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="leituras"
                      name="Leituras de Devocionais"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[10px] text-right text-slate-400 mt-2">
                * Dados consolidados a partir dos registros locais (últimos 30 dias).
              </p>
            </div>
          )}
        </section>
      )}

      {/* Unread Notifications Banner (if any) */}
      {unreadCount > 0 && (
        <div className="bg-blue-500/10 dark:bg-blue-500/10 border border-blue-500/20 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Bell size={18} />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Você tem {unreadCount} {unreadCount === 1 ? 'nova notificação' : 'novas notificações'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Consulte avisos recentes e atualizações de escalas do ministério.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('announcements')}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors shrink-0 shadow-xs cursor-pointer"
          >
            Ver Avisos
          </button>
        </div>
      )}

      {/* Main Grid: Next Event & Monthly Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Next Event Card (2 cols) */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="text-blue-600 dark:text-blue-400" size={18} />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Próximo Culto / Ensaio
              </h2>
            </div>
            <button
              onClick={() => onNavigate('schedules')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Ver todas as escalas</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {loading ? (
            <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-8 text-center text-slate-400">
              <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              Carregando próximo evento...
            </div>
          ) : nextEvent ? (
            <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 mb-2">
                    {nextEvent.type}
                  </span>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {nextEvent.title}
                  </h3>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                    <span className="flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200">
                      <Calendar size={13} className="text-blue-600 dark:text-blue-400" />
                      {formatDatePtBr(nextEvent.date)} às {nextEvent.startTime}
                      {nextEvent.endTime ? ` até ${nextEvent.endTime}` : ''}
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin size={13} className="text-slate-400" />
                      {nextEvent.location}
                    </span>
                  </div>
                  {nextEvent.rehearsalTimes && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/20 inline-flex">
                      <Clock size={13} />
                      <span><strong>Ensaio:</strong> {nextEvent.rehearsalTimes}</span>
                    </div>
                  )}
                </div>

                <button
                  onClick={() => onNavigate('schedules')}
                  className="px-3.5 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg transition-colors self-start cursor-pointer"
                >
                  Ver Escala Completa
                </button>
              </div>

              {nextEvent.notes && (
                <div className="bg-slate-50 dark:bg-slate-850 rounded-xl p-3 text-xs text-slate-600 dark:text-slate-300 border border-slate-100 dark:border-slate-800">
                  <strong className="text-slate-700 dark:text-slate-200 font-semibold">Orientações:</strong> {nextEvent.notes}
                </div>
              )}

              {/* User Schedule Status Section */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="bg-slate-50/80 dark:bg-slate-850 rounded-xl p-4 border border-slate-200/80 dark:border-slate-800/80">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                        Sua Atribuição Neste Evento
                      </span>
                      {userSchedule ? (
                        <div className="mt-1 flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            Função: {userSchedule.roleName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              userSchedule.status === 'Confirmado'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : userSchedule.status === 'Indisponível'
                                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                            }`}
                          >
                            {userSchedule.status}
                          </span>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Você não está escalado para este evento, mas pode registrar sua disponibilidade abaixo.
                        </p>
                      )}
                    </div>

                    {/* Quick Confirmation or Availability Buttons */}
                    {userSchedule ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={actionLoading || userSchedule.status === 'Confirmado'}
                          onClick={() => handleConfirmSchedule(userSchedule)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                        >
                          <CheckCircle2 size={13} />
                          <span>Confirmar</span>
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => setSwapModalOpen(true)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                        >
                          <RefreshCw size={13} />
                          <span>Pedir Troca</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Disponibilidade:</span>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleSetAvailability('Disponível')}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            userAvailability === 'Disponível'
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Disponível
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleSetAvailability('Indisponível')}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            userAvailability === 'Indisponível'
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Indisponível
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleSetAvailability('Não tenho certeza')}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            userAvailability === 'Não tenho certeza'
                              ? 'bg-amber-600 text-white shadow-xs'
                              : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Dúvida
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-8 text-center text-slate-500 dark:text-slate-400">
              Nenhum culto agendado para os próximos dias.
            </div>
          )}
        </div>

        {/* Monthly Announcements (1 col) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="text-blue-600 dark:text-blue-400" size={18} />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Avisos do Mês
              </h2>
            </div>
            <button
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Ver todos</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="space-y-2.5">
            {recentAnnouncements.length === 0 ? (
              <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-6 text-center text-xs text-slate-400">
                Nenhum aviso publicado para este mês.
              </div>
            ) : (
              recentAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  className="bg-white dark:bg-[#0c1322] rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-4 shadow-2xs hover:border-slate-300 dark:hover:border-slate-700 transition-all space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                        ann.importance === 'Urgente'
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                          : ann.importance === 'Importante'
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                          : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                      }`}
                    >
                      {ann.importance}
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {ann.referenceMonth}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {ann.title}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {ann.description}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal: Aniversariantes do Mês */}
      {birthdayModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20 flex items-center justify-center shadow-2xs">
                  <Cake size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Aniversariantes da Equipe
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                    Mês de {new Date().toLocaleString('pt-BR', { month: 'long' })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBirthdayModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <XCircle size={18} />
              </button>
            </div>

            {/* Celebratory Banner */}
            <div className="mt-4 p-3.5 rounded-xl bg-pink-500/10 border border-pink-500/20 text-xs text-pink-900 dark:text-pink-200 flex items-start gap-3">
              <PartyPopper size={18} className="text-pink-600 dark:text-pink-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-pink-800 dark:text-pink-300">Celebração & Gratidão por mais um ano de vida!</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  <em>"Ensina-nos a contar os nossos dias para que o nosso coração alcance sabedoria." (Salmos 90:12)</em>
                </p>
              </div>
            </div>

            {/* List of birthday members */}
            <div className="mt-4 space-y-2.5">
              <h4 className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Membros Aniversariantes deste Mês
              </h4>

              {(() => {
                const currentMonthNum = new Date().getMonth() + 1;
                const bList = members.filter((m) => {
                  if (!m.birthDate) return false;
                  const parts = m.birthDate.split(/[-/]/);
                  if (parts.length === 3) {
                    const month = parts[0].length === 4 ? parseInt(parts[1], 10) : parseInt(parts[1], 10);
                    return month === currentMonthNum;
                  }
                  if (parts.length === 2) {
                    return parseInt(parts[1], 10) === currentMonthNum;
                  }
                  return false;
                });

                if (bList.length === 0) {
                  return (
                    <div className="p-6 text-center rounded-xl bg-slate-50 dark:bg-slate-850 border border-dashed border-slate-200 dark:border-slate-800">
                      <Gift size={22} className="mx-auto text-pink-400 mb-2" />
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Nenhum aniversariante cadastrado neste mês
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-xs mx-auto">
                        Registre sua data de nascimento abaixo para que a equipe possa celebrar com você!
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {bList.map((m) => {
                      const parts = (m.birthDate || '').split(/[-/]/);
                      const day = parts.length === 3 ? (parts[0].length === 4 ? parts[2] : parts[0]) : parts[0];

                      return (
                        <div key={m.uid} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-pink-500/10 text-pink-600 dark:text-pink-400 font-bold text-xs flex items-center justify-center shrink-0 border border-pink-500/20">
                              {day}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {m.displayName}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {m.musicalRoles?.join(', ') || 'Voluntário(a)'}
                              </p>
                            </div>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20 shrink-0">
                            Dia {day}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Quick Birthday Form for Logged Member */}
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                <Gift size={13} className="text-pink-600 dark:text-pink-400" />
                <span>Minha Data de Aniversário</span>
              </h4>

              <form onSubmit={handleSaveMyBirthDate} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="date"
                  value={myBirthDateInput}
                  onChange={(e) => setMyBirthDateInput(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
                <button
                  type="submit"
                  disabled={savingBirthDate || !myBirthDateInput}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {savingBirthDate ? 'Salvando...' : 'Salvar Data'}
                </button>
              </form>

              {birthDateSavedSuccess && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-2 flex items-center gap-1">
                  <CheckCircle2 size={13} />
                  <span>Sua data de nascimento foi atualizada com sucesso!</span>
                </p>
              )}
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setBirthdayModalOpen(false)}
                className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Solicitar Troca de Escala */}
      {swapModalOpen && upcomingVolunteerSchedule && upcomingVolunteerEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80 animate-in fade-in zoom-in-95">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <RefreshCw size={16} className="text-amber-500" />
              <span>Solicitar Troca de Escala</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Culto: <strong>{upcomingVolunteerEvent.title}</strong> em {formatDatePtBr(upcomingVolunteerEvent.date)} ({upcomingVolunteerSchedule.roleName}).
            </p>

            <form onSubmit={handleRequestSwap} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Motivo da Solicitação de Troca *
                </label>
                <textarea
                  rows={3}
                  required
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="Ex: Estarei em viagem de trabalho / compromisso inadiável. Sugiro fulano para me substituir..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSwapModalOpen(false)}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !swapReason.trim()}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  Confirmar Solicitação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Minha Indisponibilidade */}
      {unavailabilityModalOpen && userProfile && (
        <MemberUnavailabilityModal
          isOpen={unavailabilityModalOpen}
          onClose={() => setUnavailabilityModalOpen(false)}
          targetMember={userProfile}
          canEdit={true}
        />
      )}

      {/* Modal: Meu Perfil, Lembretes 24h & Calendário de Disponibilidade */}
      {profileModalOpen && userProfile && (
        <UserProfileModal
          isOpen={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          userProfile={userProfile}
        />
      )}
    </div>
  );
};
