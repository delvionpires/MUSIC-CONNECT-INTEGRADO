import React, { useEffect, useState } from 'react';
import {
  Calendar,
  MapPin,
  CheckCircle2,
  XCircle,
  Volume2,
  ArrowRight,
  Bell,
  RefreshCw,
  Music,
  BookOpen,
  ListTodo,
  CheckSquare,
  Square,
  Cake,
  Gift,
  PartyPopper,
  Shield,
  UserCheck,
  FileText,
  TrendingUp,
  User,
  BarChart2,
  HelpCircle,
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
  Devotional,
  MinistryEvent,
  MinistryTask,
  Repertoire,
  ScheduleItem,
  ScheduleStatus,
  UserProfile,
} from '../types';
import { formatDatePtBr, sortMembersByBirthday } from '../utils/formatters';

import { NavTab } from '../components/Navbar';
import { MemberUnavailabilityModal } from '../components/MemberUnavailabilityModal';
import { UserProfileModal } from '../components/UserProfileModal';

import heroStageImg from '../assets/images/worship_stage_hero_1797602256863.jpg';
import coverWorshipImg from '../assets/images/repertoire_cover_worship_1797602258115.jpg';
import coverPianoImg from '../assets/images/repertoire_cover_piano_1797602258287.jpg';
import coverConsoleImg from '../assets/images/repertoire_cover_console_1797602258548.jpg';

const COVER_IMAGES = [coverWorshipImg, coverPianoImg, coverConsoleImg];

interface HomeViewProps {
  onNavigate: (tab: NavTab) => void;
}

const MediaCover: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`bg-gradient-to-br from-[#0d2149] via-[#133b8a] to-[#0891b2] flex items-center justify-center text-cyan-200/80 ${className}`}
        aria-label={alt}
      >
        <Music size={28} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  const { user, userProfile, isAdmin, isLeadership } = useAuth();
  const { unreadCount } = useNotifications();

  const [nextEvent, setNextEvent] = useState<MinistryEvent | null>(null);
  const [userSchedule, setUserSchedule] = useState<ScheduleItem | null>(null);
  const [userAvailability, setUserAvailability] = useState<AvailabilityStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Overview Dashboard states & filter tabs
  const [weekEvents, setWeekEvents] = useState<MinistryEvent[]>([]);
  const [recentRepertoires, setRecentRepertoires] = useState<Repertoire[]>([]);
  const [repertoiresLoading, setRepertoiresLoading] = useState(true);
  const [recentDevotional, setRecentDevotional] = useState<Devotional | null>(null);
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

        setNextEvent(upcomingEvents.length > 0 ? upcomingEvents[0] : null);

        const inNext7Days = upcomingEvents.filter((ev) => ev.date <= sevenDaysLater);
        setWeekEvents(inNext7Days.length > 0 ? inNext7Days.slice(0, 4) : upcomingEvents.slice(0, 4));

        try {
          const schedQuery = query(
            collection(db, 'schedules'),
            where('memberId', '==', user.uid)
          );
          const schedSnap = await getDocs(schedQuery);

          let found7DaysEvent: MinistryEvent | null = null;
          let found7DaysSchedule: ScheduleItem | null = null;

          for (const ev of upcomingEvents) {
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

    // Fetch recent repertoires using existing records layer
    const repQuery = query(collection(db, 'repertoires'), limit(6));
    const unsubscribeRepertoires = onSnapshot(
      repQuery,
      (snap) => {
        const list: Repertoire[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || 'Repertório de Louvor',
            template: data.template || 'domingo',
            eventId: data.eventId || '',
            eventTitle: data.eventTitle || '',
            date: data.date || '',
            songs: Array.isArray(data.songs) ? data.songs : [],
            offeringSong: data.offeringSong,
            postSermonSong: data.postSermonSong,
            notes: data.notes || '',
            privateNotes: data.privateNotes || '',
            createdBy: data.createdBy || '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        list.sort((a, b) => (b.date || b.createdAt || '').localeCompare(a.date || a.createdAt || ''));
        setRecentRepertoires(list.slice(0, 3));
        setRepertoiresLoading(false);
      },
      (err) => {
        console.error('Erro ao escutar repertórios:', err);
        setRepertoiresLoading(false);
      }
    );

    // Fetch latest devotional
    const devQuery = query(collection(db, 'devotionals'), limit(5));
    const unsubscribeDevotional = onSnapshot(
      devQuery,
      (snap) => {
        const list: Devotional[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            stage: data.stage,
            title: data.title || '',
            bibleRef: data.bibleRef || data.scripture || '',
            scripture: data.scripture || '',
            date: data.date || '',
            content: data.content || '',
            mediaUrl: data.mediaUrl || '',
            authorName: data.authorName || '',
            allowComments: data.allowComments !== false,
            createdBy: data.createdBy || '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: '',
          });
        });
        const published = list.filter((item) => !item.stage || item.stage === 'published');
        published.sort((a, b) => (b.date || b.createdAt || '').localeCompare(a.date || a.createdAt || ''));
        setRecentDevotional(published[0] ?? null);
      },
      (err) => {
        console.error('Erro ao escutar devocionais:', err);
      }
    );

    // Fetch published announcements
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
        setAllAnnouncements(list);
      },
      (err) => {
        console.error('Erro ao escutar avisos:', err);
      }
    );

    // Fetch all ministry tasks
    const tasksQuery = query(collection(db, 'tasks'), limit(50));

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
      unsubscribeRepertoires();
      unsubscribeDevotional();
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

        const readsSnap = await getDocs(collection(db, 'devotional_reads'));
        const recentReadDates: string[] = [];
        readsSnap.forEach((d) => {
          const data = d.data();
          if (data.readAt && data.readAt >= thirtyDaysAgoISO) {
            recentReadDates.push(data.readAt);
          }
        });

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

  useEffect(() => {
    if (userProfile?.birthDate) {
      setMyBirthDateInput(userProfile.birthDate);
    }
  }, [userProfile?.birthDate]);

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

  const handleConfirmSchedule = async (scheduleItem: ScheduleItem) => {
    if (!user) return;
    try {
      setActionLoading(true);
      await updateDoc(doc(db, 'schedules', scheduleItem.id), {
        status: 'Confirmado',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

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

  const handleRequestSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSchedule = upcomingVolunteerSchedule || userSchedule;
    if (!targetSchedule || !user) return;

    try {
      setActionLoading(true);
      await updateDoc(doc(db, 'schedules', targetSchedule.id), {
        status: 'Solicitou Troca',
        swapReason: swapReason.trim(),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      const updated = {
        ...targetSchedule,
        status: 'Solicitou Troca' as ScheduleStatus,
        swapReason: swapReason.trim(),
      };
      if (upcomingVolunteerSchedule?.id === targetSchedule.id) {
        setUpcomingVolunteerSchedule(updated);
      }
      if (userSchedule?.id === targetSchedule.id) {
        setUserSchedule(updated);
      }

      setSwapModalOpen(false);
      setSwapReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `schedules/${targetSchedule.id}`);
    } finally {
      setActionLoading(false);
    }
  };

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

  // Computed data for dashboard sections
  const pendingTasksList = allTasks.filter((t) => t.status === 'Pendente');
  const completedTasksList = allTasks.filter((t) => t.status === 'Concluída');
  const displayedTasks =
    taskFilter === 'pendentes'
      ? pendingTasksList
      : taskFilter === 'concluidas'
      ? completedTasksList
      : allTasks;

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

  const currentMonthNumber = new Date().getMonth() + 1;
  const birthdayMembers = sortMembersByBirthday(members, currentMonthNumber).map((b) => b.member);

  const spotlightSchedule = upcomingVolunteerSchedule || userSchedule;
  const spotlightEvent = upcomingVolunteerEvent || nextEvent;
  const swapTargetEvent = upcomingVolunteerEvent || nextEvent;

  const compactShortcuts = [
    {
      id: 'schedules',
      title: 'Escalas & Cultos',
      meta: weekEvents.length > 0 ? `${weekEvents.length} nesta semana` : 'Agenda oficial',
      icon: Calendar,
      accent: 'bg-blue-600/12 text-blue-600 dark:bg-sky-500/15 dark:text-sky-300',
      action: () => onNavigate('schedules'),
    },
    {
      id: 'repertoires',
      title: 'Repertórios',
      meta: recentRepertoires.length > 0 ? `${recentRepertoires.length} recentes` : 'Listas e cifras',
      icon: Music,
      accent: 'bg-cyan-600/12 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300',
      action: () => onNavigate('repertoires'),
    },
    {
      id: 'songs',
      title: 'Biblioteca',
      meta: 'Acervo de músicas',
      icon: FileText,
      accent: 'bg-slate-600/10 text-slate-700 dark:bg-slate-700/40 dark:text-slate-200',
      action: () => onNavigate('songs'),
    },
    {
      id: 'devotionals',
      title: 'Devocionais',
      meta: 'Palavra e edificação',
      icon: BookOpen,
      accent: 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      action: () => onNavigate('devotionals'),
    },
    {
      id: 'announcements',
      title: 'Mural de Avisos',
      meta: urgentAnnouncementsList.length > 0
        ? `${urgentAnnouncementsList.length} prioritário${urgentAnnouncementsList.length > 1 ? 's' : ''}`
        : 'Comunicados',
      icon: Bell,
      accent: 'bg-sky-600/12 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
      action: () => onNavigate('announcements'),
    },
    {
      id: 'tasks',
      title: 'Tarefas',
      meta: pendingTasksList.length > 0 ? `${pendingTasksList.length} pendentes` : 'Em dia',
      icon: ListTodo,
      accent: 'bg-amber-600/12 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
      action: () => onNavigate('tasks'),
    },
    {
      id: 'birthdays',
      title: 'Aniversariantes',
      meta: birthdayMembers.length > 0 ? `${birthdayMembers.length} no mês` : 'Equipe',
      icon: Cake,
      accent: 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
      action: () => setBirthdayModalOpen(true),
    },
    ...(isAdmin || isLeadership
      ? [
          {
            id: 'attendance',
            title: 'Presenças',
            meta: 'Frequência da equipe',
            icon: UserCheck,
            accent: 'bg-teal-600/12 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
            action: () => onNavigate('attendance'),
          },
          {
            id: 'admin',
            title: 'Administração',
            meta: 'Gestão e acessos',
            icon: Shield,
            accent: 'bg-blue-700/12 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
            action: () => onNavigate('admin'),
          },
        ]
      : []),
    {
      id: 'help',
      title: 'Orientações',
      meta: 'Manual e suporte',
      icon: HelpCircle,
      accent: 'bg-slate-600/10 text-slate-600 dark:bg-slate-700/40 dark:text-slate-300',
      action: () => onNavigate('help'),
    },
  ];

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-7 pb-4 sm:pb-8">
      {/* 1. BANNER DE BOAS-VINDAS REFINADO */}
      <section aria-labelledby="dashboard-title" className="dashboard-welcome">
        <div className="dashboard-welcome-media" aria-hidden="true">
          <img src={heroStageImg} alt="" referrerPolicy="no-referrer" />
        </div>
        <div className="dashboard-welcome-scrim" aria-hidden="true" />

        <div className="dashboard-welcome-copy">
          <p className="dashboard-date">
            {new Intl.DateTimeFormat('pt-BR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            }).format(new Date())}
          </p>

          <h1 id="dashboard-title">
            Graça e Paz, {userProfile?.displayName || 'Membro'}!
          </h1>

          <p className="dashboard-welcome-subtitle">
            Sua central de louvor com a próxima escala, repertórios recentes e alinhamentos do ministério.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              className="dashboard-agenda"
              onClick={() => onNavigate('schedules')}
            >
              <Calendar size={16} />
              <span>Ver agenda</span>
              <ArrowRight size={15} />
            </button>

            <button
              type="button"
              onClick={() => setUnavailabilityModalOpen(true)}
              className="inline-flex items-center gap-2 min-h-[2.75rem] px-4 py-2 rounded-full text-xs sm:text-sm font-semibold text-white bg-white/10 hover:bg-white/18 border border-white/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Minha disponibilidade</span>
            </button>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="inline-flex items-center gap-2 min-h-[2.5rem] px-1 sm:px-3 text-xs font-semibold text-cyan-200 hover:text-white transition-colors text-left cursor-pointer"
              >
                <Bell size={14} className="shrink-0" />
                <span className="tabular-nums">
                  {unreadCount} {unreadCount === 1 ? 'notificação não lida' : 'notificações não lidas'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. DESTAQUE: PRÓXIMA ESCALA & CONFIRMAÇÃO DE PRESENÇA */}
      <section aria-label="Próxima Escala e Confirmação de Presença" className="dashboard-spotlight p-4 sm:p-6">
        {loading ? (
          <div className="py-5 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span>Carregando sua próxima escala...</span>
          </div>
        ) : spotlightEvent ? (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-6">
            <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
              <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-700/80">
                <MediaCover
                  src={coverConsoleImg}
                  alt={spotlightEvent.title}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="dashboard-section-label">
                    {upcomingVolunteerSchedule ? 'Sua próxima escala' : 'Próximo culto'}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-600 dark:text-slate-300 font-medium">
                    {spotlightEvent.type}
                  </span>
                  {spotlightSchedule && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          spotlightSchedule.status === 'Confirmado'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : spotlightSchedule.status === 'Solicitou Troca'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-blue-700 dark:text-cyan-300'
                        }`}
                      >
                        {spotlightSchedule.status}
                      </span>
                    </>
                  )}
                </div>

                <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug break-words">
                  {spotlightEvent.title}
                </h2>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <span className="tabular-nums font-semibold text-blue-700 dark:text-cyan-300">
                    {formatDatePtBr(spotlightEvent.date)} às {spotlightEvent.startTime}
                    {spotlightEvent.endTime ? ` até ${spotlightEvent.endTime}` : ''}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="break-words">{spotlightEvent.location}</span>
                  {spotlightSchedule && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        Função: {spotlightSchedule.roleName}
                      </span>
                    </>
                  )}
                </div>

                {spotlightSchedule?.swapReason && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 pt-1">
                    Troca solicitada: {spotlightSchedule.swapReason}
                  </p>
                )}
              </div>
            </div>

            {/* Direct Confirmation / Availability Actions */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
              {spotlightSchedule ? (
                <>
                  <button
                    type="button"
                    disabled={actionLoading || spotlightSchedule.status === 'Confirmado'}
                    onClick={() => handleConfirmSchedule(spotlightSchedule)}
                    className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      spotlightSchedule.status === 'Confirmado'
                        ? 'bg-emerald-600 text-white opacity-90 cursor-default'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    <CheckCircle2 size={15} />
                    <span>
                      {spotlightSchedule.status === 'Confirmado'
                        ? 'Presença confirmada'
                        : 'Confirmar presença'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => setSwapModalOpen(true)}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 bg-white dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw size={14} />
                    <span>Solicitar troca</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProfileModalOpen(true)}
                    className="inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-cyan-300 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    title="Meu Perfil, Lembretes 24h e Calendário de Disponibilidade"
                  >
                    <User size={14} />
                    <span>Perfil e lembretes</span>
                  </button>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                    Disponibilidade:
                  </span>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleSetAvailability('Disponível')}
                    className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                      userAvailability === 'Disponível'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    Disponível
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleSetAvailability('Indisponível')}
                    className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                      userAvailability === 'Indisponível'
                        ? 'bg-rose-600 text-white'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    Indisponível
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleSetAvailability('Não tenho certeza')}
                    className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                      userAvailability === 'Não tenho certeza'
                        ? 'bg-amber-600 text-white'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    Dúvida
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="dashboard-section-label">Sua próxima escala</p>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mt-1">
                Nenhum culto ou ensaio agendado para os próximos dias.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('schedules')}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap self-start cursor-pointer"
            >
              <span>Ver agenda completa</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </section>

      {/* 3. REPERTÓRIOS RECENTES & PRÓXIMOS CULTOS (Spotify Editorial Visual Cards) */}
      <section aria-label="Repertórios recentes e próximos cultos" className="space-y-3 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
          <div className="min-w-0">
            <h2 className="dashboard-heading text-slate-900 dark:text-white leading-snug">
              Repertórios recentes & próximos cultos
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Listas oficiais de louvor e programação da semana.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('repertoires')}
              className="inline-flex items-center min-h-[36px] text-xs font-bold text-blue-600 dark:text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver repertórios
            </button>
            <button
              type="button"
              onClick={() => onNavigate('schedules')}
              className="inline-flex items-center min-h-[36px] text-xs font-bold text-slate-700 dark:text-slate-200 hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver escalas
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {/* Repertórios Recentes (Large Cover Cards - 7 cols) */}
          <div className="lg:col-span-7 flex flex-col">
            {repertoiresLoading ? (
              <div className="dashboard-surface p-6 sm:p-8 flex-1 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Carregando repertórios...
              </div>
            ) : recentRepertoires.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 flex-1">
                {recentRepertoires.slice(0, 2).map((rep, idx) => {
                  const songList = (rep.songs || []).filter((s) => s.title?.trim());
                  const coverSrc = COVER_IMAGES[idx % COVER_IMAGES.length];

                  return (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => onNavigate('repertoires')}
                      className="dashboard-media-card text-left flex flex-col cursor-pointer group"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden">
                        <MediaCover
                          src={coverSrc}
                          alt={rep.title}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-103"
                        />
                        <div
                          className="absolute inset-0 bg-gradient-to-t from-[#071024]/92 via-[#071024]/35 to-transparent"
                          aria-hidden="true"
                        />
                        <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                          <p className="text-xs font-semibold text-cyan-300 tabular-nums">
                            {rep.date ? formatDatePtBr(rep.date) : 'Repertório oficial'}
                            <span className="mx-1.5 text-white/40" aria-hidden="true">·</span>
                            {songList.length} {songList.length === 1 ? 'música' : 'músicas'}
                          </p>
                          <h3 className="text-base font-extrabold tracking-tight line-clamp-2 sm:truncate mt-0.5">
                            {rep.title}
                          </h3>
                        </div>
                      </div>

                      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3 w-full">
                        {songList.length > 0 ? (
                          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                            {songList.slice(0, 3).map((song, sIdx) => (
                              <li
                                key={`${rep.id}-${sIdx}`}
                                className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                              >
                                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                  <span className="tabular-nums text-slate-500 dark:text-slate-400 mr-2">{sIdx + 1}.</span>
                                  {song.title}
                                </span>
                                {song.key && (
                                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-cyan-300 shrink-0">
                                    {song.key}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Abrir lista para visualizar músicas e cifras.
                          </p>
                        )}

                        <div className="flex items-center justify-between text-xs font-bold text-blue-600 dark:text-cyan-300 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                          <span>Abrir repertório</span>
                          <ArrowRight size={14} />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="dashboard-surface p-4 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                <div className="flex items-center gap-3.5 sm:gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0">
                    <MediaCover
                      src={coverWorshipImg}
                      alt="Repertórios do Ministério"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Nenhum repertório cadastrado ainda
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Crie ou consulte as listas de músicas e cifras para os próximos cultos.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('repertoires')}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors self-start whitespace-nowrap cursor-pointer"
                >
                  <span>Acessar repertórios</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            )}
          </div>

          {/* Próximos Cultos & Ensaios (5 cols) */}
          <div className="lg:col-span-5 dashboard-surface p-4 sm:p-5 flex flex-col justify-between">
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Próximos cultos e ensaios
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    {weekEvents.length} {weekEvents.length === 1 ? 'evento agendado' : 'eventos agendados'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('schedules')}
                  className="inline-flex items-center min-h-[36px] text-xs font-bold text-blue-600 dark:text-cyan-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ver escala
                </button>
              </div>

              {weekEvents.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {weekEvents.slice(0, 3).map((ev) => (
                    <div key={ev.id} className="py-2.5 sm:py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-blue-600 dark:text-cyan-300 tabular-nums">
                          {formatDatePtBr(ev.date)} · {ev.startTime}
                        </span>
                        <span className="text-xs text-slate-600 dark:text-slate-300">
                          {ev.type}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words sm:truncate">
                        {ev.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <MapPin size={12} className="shrink-0" />
                          <span className="break-words sm:truncate">{ev.location}</span>
                        </span>
                        {ev.rehearsalTimes && (
                          <span className="inline-flex items-center gap-1 text-blue-700 dark:text-cyan-300 font-medium">
                            <Volume2 size={12} className="shrink-0" />
                            <span>Passagem: {ev.rehearsalTimes}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-600 dark:text-slate-300">
                  Nenhum evento agendado para a semana.
                </div>
              )}

              {nextEvent && !spotlightSchedule && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300">
                  Sua disponibilidade para <strong className="text-slate-800 dark:text-slate-100">{nextEvent.title}</strong>: {userAvailability || 'Não respondida'}.
                </div>
              )}
            </div>

            <div className="pt-3.5 mt-3.5 sm:pt-4 sm:mt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('schedules')}
                className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Escala completa
              </button>
              <button
                type="button"
                onClick={() => onNavigate('songs')}
                className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
              >
                Acervo de músicas
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. ATALHOS RÁPIDOS COMPACTOS (Spotify Quick-Access Grid) */}
      <section aria-label="Atalhos rápidos" className="space-y-3">
        <h2 className="dashboard-heading text-slate-900 dark:text-white">
          Atalhos rápidos
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {compactShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.action}
                className="dashboard-tile group"
              >
                <div className="flex items-center justify-between w-full sm:w-auto">
                  <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center shrink-0 ${item.accent}`}>
                    <Icon size={17} />
                  </div>
                  <ArrowRight size={14} className="dashboard-tile-arrow sm:hidden" aria-hidden="true" />
                </div>
                <div className="min-w-0 w-full sm:flex-1">
                  <p className="dashboard-tile-title text-slate-900 dark:text-white">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums leading-snug">
                    {item.meta}
                  </p>
                </div>
                <ArrowRight size={14} className="dashboard-tile-arrow hidden sm:block" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. TAREFAS, DEVOCIONAIS, COMUNICADOS & ADMINISTRAÇÃO */}
      <section aria-label="Operação, Devocionais e Comunicados" className="space-y-3 sm:space-y-4">
        <div>
          <h2 className="dashboard-heading text-slate-900 dark:text-white">
            Acompanhamento do ministério
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Tarefas da equipe, palavra devocional e mural de comunicados.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {/* CARD 1: Tarefas do Ministério */}
          <div className="dashboard-surface p-4 sm:p-5 flex flex-col justify-between">
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Tarefas da equipe
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    {pendingTasksList.length} pendentes
                  </p>
                </div>
                <ListTodo size={18} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
              </div>

              <div className="flex flex-wrap min-[400px]:flex-nowrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTaskFilter('pendentes')}
                  className={`flex-1 min-h-[36px] py-1.5 px-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    taskFilter === 'pendentes'
                      ? 'bg-white dark:bg-[#0d1629] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Pendentes ({pendingTasksList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTaskFilter('todas')}
                  className={`flex-1 min-h-[36px] py-1.5 px-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    taskFilter === 'todas'
                      ? 'bg-white dark:bg-[#0d1629] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Todas ({allTasks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTaskFilter('concluidas')}
                  className={`flex-1 min-h-[36px] py-1.5 px-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    taskFilter === 'concluidas'
                      ? 'bg-white dark:bg-[#0d1629] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Feitas ({completedTasksList.length})
                </button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {tasksLoading ? (
                  <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    Carregando tarefas...
                  </div>
                ) : displayedTasks.length > 0 ? (
                  displayedTasks.slice(0, 4).map((t) => {
                    const isMyTask = t.assigneeId === user?.uid;
                    const isDone = t.status === 'Concluída';

                    return (
                      <div key={t.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => handleToggleTaskStatus(t, e)}
                          title={isDone ? 'Reabrir tarefa' : 'Marcar como concluída'}
                          aria-label={isDone ? `Reabrir ${t.title}` : `Concluir ${t.title}`}
                          className="mt-0.5 p-1 -m-1 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-cyan-300 transition-colors shrink-0 cursor-pointer"
                        >
                          {isDone ? (
                            <CheckSquare size={18} className="text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Square size={18} />
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-xs font-semibold break-words sm:truncate ${
                              isDone
                                ? 'line-through text-slate-500 dark:text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {t.title}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                            {isMyTask ? 'Sua tarefa' : t.assigneeName || 'Equipe Geral'}
                            {t.dueDate ? ` · ${formatDatePtBr(t.dueDate)}` : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-5 text-center text-xs text-slate-600 dark:text-slate-300">
                    {taskFilter === 'concluidas'
                      ? 'Nenhuma tarefa concluída ainda.'
                      : 'Nenhuma pendência aberta.'}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="pt-3 mt-3 sm:mt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between min-h-[38px] text-xs font-bold text-blue-600 dark:text-cyan-300 hover:underline w-full cursor-pointer"
            >
              <span>Abrir painel de tarefas</span>
              <ArrowRight size={14} />
            </button>
          </div>

          {/* CARD 2: Comunicados & Avisos */}
          <div className="dashboard-surface p-4 sm:p-5 flex flex-col justify-between">
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Avisos e comunicados
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    {urgentAnnouncementsList.length > 0
                      ? `${urgentAnnouncementsList.length} prioritário${urgentAnnouncementsList.length > 1 ? 's' : ''}`
                      : 'Mural atualizado'}
                  </p>
                </div>
                <Bell size={18} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
              </div>

              <div className="flex flex-wrap min-[400px]:flex-nowrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAnnFilter('urgentes')}
                  className={`flex-1 min-h-[36px] py-1.5 px-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    annFilter === 'urgentes'
                      ? 'bg-white dark:bg-[#0d1629] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Urgentes ({urgentAnnouncementsList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAnnFilter('recentes')}
                  className={`flex-1 min-h-[36px] py-1.5 px-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    annFilter === 'recentes'
                      ? 'bg-white dark:bg-[#0d1629] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Recentes ({recentAnnouncementsList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAnnFilter('todos')}
                  className={`flex-1 min-h-[36px] py-1.5 px-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    annFilter === 'todos'
                      ? 'bg-white dark:bg-[#0d1629] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Todos ({allAnnouncements.length})
                </button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayedAnnouncements.length > 0 ? (
                  displayedAnnouncements.slice(0, 3).map((ann) => (
                    <button
                      key={ann.id}
                      type="button"
                      onClick={() => onNavigate('announcements')}
                      className="w-full text-left py-2.5 first:pt-0 last:pb-0 space-y-0.5 hover:opacity-80 transition-opacity cursor-pointer"
                    >
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <span
                          className={`font-semibold ${
                            ann.importance === 'Urgente'
                              ? 'text-rose-600 dark:text-rose-400'
                              : ann.importance === 'Importante'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-blue-600 dark:text-cyan-300'
                          }`}
                        >
                          {ann.importance}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{ann.referenceMonth || (ann.date ? formatDatePtBr(ann.date) : '')}</span>
                      </p>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 break-words sm:truncate">
                        {ann.title}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1">
                        {ann.description}
                      </p>
                    </button>
                  ))
                ) : (
                  <div className="py-5 text-center text-xs text-slate-600 dark:text-slate-300">
                    Nenhum comunicado neste filtro.
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="pt-3 mt-3 sm:mt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between min-h-[38px] text-xs font-bold text-blue-600 dark:text-cyan-300 hover:underline w-full cursor-pointer"
            >
              <span>Acessar mural de avisos</span>
              <ArrowRight size={14} />
            </button>
          </div>

          {/* CARD 3: Devocionais & Edificação */}
          <div className="dashboard-surface p-4 sm:p-5 flex flex-col justify-between">
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Devocionais do ministério
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Palavra e alinhamento espiritual
                  </p>
                </div>
                <BookOpen size={18} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
              </div>

              <div className="relative h-28 rounded-xl overflow-hidden border border-slate-200/70 dark:border-slate-800">
                <MediaCover
                  src={coverPianoImg}
                  alt="Devocionais do Ministério de Louvor"
                  className="w-full h-full object-cover"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#071024]/85 via-[#071024]/30 to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute bottom-2.5 left-3 right-3 text-white">
                  <p className="text-xs font-semibold text-cyan-300">
                    {recentDevotional?.bibleRef || 'Edificação semanal'}
                  </p>
                  <p className="text-xs font-bold line-clamp-2 sm:truncate">
                    {recentDevotional?.title || 'Reflexões para a equipe de louvor'}
                  </p>
                </div>
              </div>

              {recentDevotional ? (
                <div className="space-y-1">
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    {recentDevotional.date ? formatDatePtBr(recentDevotional.date) : 'Publicado'}
                    {recentDevotional.authorName ? ` · ${recentDevotional.authorName}` : ''}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-3 leading-relaxed">
                    {recentDevotional.content}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Acesse os devocionais publicados pela liderança, registre sua leitura e participe das reflexões da equipe.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('devotionals')}
              className="pt-3 mt-3 sm:mt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between min-h-[38px] text-xs font-bold text-blue-600 dark:text-cyan-300 hover:underline w-full cursor-pointer"
            >
              <span>Ler devocionais</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </section>

      {/* ADMINISTRAÇÃO & ENGAJAMENTO DA EQUIPE (Restrito a Admin e Liderança) */}
      {(isAdmin || isLeadership) && (
        <section
          aria-label="Administração e Engajamento da Equipe"
          className="dashboard-surface p-4 sm:p-6 space-y-4 sm:space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="dashboard-section-label">
                Liderança · Últimos 30 dias
              </p>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
                <TrendingUp size={18} className="text-blue-600 dark:text-cyan-300 shrink-0" />
                <span>Engajamento e administração</span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Presenças confirmadas, leituras devocionais e acesso direto ao painel administrativo.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
              >
                Relatório de presenças
              </button>
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <Shield size={14} />
                <span>Painel administrativo</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="min-w-0 p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 block leading-snug">
                Presenças confirmadas
              </span>
              <span className="text-2xl font-extrabold text-blue-600 dark:text-cyan-300 block mt-1 tabular-nums">
                {engagementTotals.totalPresencas}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300 block mt-0.5">Últimos 30 dias</span>
            </div>

            <div className="min-w-0 p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 block leading-snug">
                Leituras devocionais
              </span>
              <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 block mt-1 tabular-nums">
                {engagementTotals.totalLeituras}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300 block mt-0.5">Confirmações no app</span>
            </div>

            <div className="min-w-0 p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 block leading-snug">
                Taxa de confirmação
              </span>
              <span className="text-2xl font-extrabold text-blue-700 dark:text-blue-300 block mt-1 tabular-nums">
                {engagementTotals.taxaConfirmacao}%
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300 block mt-0.5 tabular-nums">
                De {engagementTotals.totalEscalas} escalas
              </span>
            </div>

            <div className="min-w-0 p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 block leading-snug">
                Status geral
              </span>
              <span className="text-sm font-bold text-slate-800 dark:text-slate-100 block mt-2">
                {engagementTotals.totalPresencas > 0 ? 'Equipe ativa' : 'Aguardando escalas'}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300 block mt-0.5">Assiduidade geral</span>
            </div>
          </div>

          {engagementLoading ? (
            <div className="py-8 sm:py-10 flex flex-col items-center justify-center text-xs text-slate-600 dark:text-slate-300">
              <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-2" />
              <span>Consolidando métricas em tempo real...</span>
            </div>
          ) : engagementError ? (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300">
              {engagementError}
            </div>
          ) : engagementTotals.totalPresencas === 0 && engagementTotals.totalLeituras === 0 ? (
            <div className="py-6 sm:py-8 px-4 text-center rounded-xl bg-slate-50/60 dark:bg-slate-800/30 border border-dashed border-slate-200 dark:border-slate-800 space-y-1.5">
              <BarChart2 size={24} className="mx-auto text-slate-500 dark:text-slate-400 opacity-80" />
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Nenhum registro de presença ou leitura nos últimos 30 dias
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto leading-relaxed">
                Conforme a equipe registrar presenças e leituras nos devocionais, o gráfico será atualizado automaticamente.
              </p>
            </div>
          ) : (
            <div className="pt-1 sm:pt-2 min-w-0">
              <div className="h-56 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={engagementData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                    <XAxis
                      dataKey="periodo"
                      tick={{ fontSize: 12, fill: '#64748b' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 12, fill: '#64748b' }}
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
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    <Bar
                      dataKey="presencas"
                      name="Presenças Confirmadas"
                      fill="#2563eb"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="leituras"
                      name="Leituras de Devocionais"
                      fill="#06b6d4"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Modal: Aniversariantes do Mês */}
      {birthdayModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-cyan-300 border border-blue-500/20 flex items-center justify-center shrink-0">
                  <Cake size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Aniversariantes da Equipe
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 capitalize">
                    Mês de {new Date().toLocaleString('pt-BR', { month: 'long' })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBirthdayModalOpen(false)}
                aria-label="Fechar modal"
                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 p-2 -mr-1 cursor-pointer shrink-0"
              >
                <XCircle size={18} />
              </button>
            </div>

            <div className="mt-4 p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-slate-800 dark:text-slate-200 flex items-start gap-3">
              <PartyPopper size={18} className="text-blue-600 dark:text-cyan-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Celebração & Gratidão por mais um ano de vida!</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  <em>"Ensina-nos a contar os nossos dias para que o nosso coração alcance sabedoria." (Salmos 90:12)</em>
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Membros Aniversariantes deste Mês
              </h4>

              {(() => {
                const currentMonthNum = new Date().getMonth() + 1;
                const bList = members.filter((m) => {
                  if (!m.birthDate) return false;
                  const parts = m.birthDate.split(/[-/]/);
                  if (parts.length === 3) {
                    const month = parseInt(parts[1], 10);
                    return month === currentMonthNum;
                  }
                  if (parts.length === 2) {
                    return parseInt(parts[1], 10) === currentMonthNum;
                  }
                  return false;
                });

                if (bList.length === 0) {
                  return (
                    <div className="p-5 sm:p-6 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-800">
                      <Gift size={22} className="mx-auto text-blue-500 mb-2" />
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Nenhum aniversariante cadastrado neste mês
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-xs mx-auto leading-relaxed">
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
                            <div className="w-8 h-8 rounded-full bg-blue-500/10 text-blue-600 dark:text-cyan-300 font-bold text-xs flex items-center justify-center shrink-0 tabular-nums">
                              {day}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {m.displayName}
                              </p>
                              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                {m.musicalRoles?.join(', ') || 'Voluntário(a)'}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-blue-600 dark:text-cyan-300 shrink-0 tabular-nums">
                            Dia {day}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                <Gift size={13} className="text-blue-600 dark:text-cyan-300" />
                <span>Minha Data de Aniversário</span>
              </h4>

              <form onSubmit={handleSaveMyBirthDate} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="date"
                  value={myBirthDateInput}
                  onChange={(e) => setMyBirthDateInput(e.target.value)}
                  className="w-full min-w-0 flex-1 min-h-[40px] px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
                <button
                  type="submit"
                  disabled={savingBirthDate || !myBirthDateInput}
                  className="min-h-[40px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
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
      {swapModalOpen && spotlightSchedule && swapTargetEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <RefreshCw size={16} className="text-amber-500 shrink-0" />
              <span>Solicitar Troca de Escala</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              Culto: <strong>{swapTargetEvent.title}</strong> em {formatDatePtBr(swapTargetEvent.date)} ({spotlightSchedule.roleName}).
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

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSwapModalOpen(false)}
                  className="min-h-[40px] px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !swapReason.trim()}
                  className="min-h-[40px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50 cursor-pointer"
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
