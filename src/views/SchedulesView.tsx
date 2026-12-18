import { generateScheduleWithAi } from '../services/aiScheduleGenerator';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Plus,
  Clock,
  MapPin,
  CheckCircle2,
  XCircle,
  Share2,
  Printer,
  Filter,
  Trash2,
  Edit2,
  ChevronLeft,
  ChevronRight,
  Users,
  X,
  RefreshCw,
  Music,
  Sun,
  Volume2,
  History,
  UserCheck,
  Sparkles,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  deleteDoc,
  addDoc,
  setDoc,
  where,
  serverTimestamp,
} from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import {
  AvailabilityStatus,
  MemberAvailability,
  MinistryEvent,
  Repertoire,
  ScheduleItem,
  ScheduleStatus,
  UserProfile,
  OFFICIAL_MUSICAL_ROLES,
} from '../types';
import {
  formatDatePtBr,
  generateScheduleWhatsAppText,
  openWhatsAppShare,
} from '../utils/formatters';
import {
  canEditOwnAvailability,
  canEditOwnScheduleStatus,
} from '../utils/permissions';

import { NotificationPermissionBanner } from '../components/NotificationPermissionBanner';
import { useReactToPrint } from 'react-to-print';
import { SchedulePrintDocument } from '../components/SchedulePrintDocument';
import { SongChordViewerModal } from '../components/SongChordViewerModal';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

import coverConsoleImg from '../assets/images/repertoire_cover_console_1797602258548.jpg';

const EVENT_TYPES = [
  'Culto de Domingo',
  'Culto de Quinta',
  'Ensaio Geral',
  'Vigília',
  'Reunião de Ministério',
  'Outro',
] as const;

type ScheduleTab = 'proximas' | 'minhas' | 'calendario' | 'historico';

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function getMonthIso(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonthIso(monthIso: string, delta: number): string {
  const [yStr, mStr] = monthIso.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || new Date().getMonth() + 1) - 1;
  const target = new Date(y, m + delta, 1);
  return getMonthIso(target);
}

function formatMonthLabel(monthIso: string): string {
  const [yStr, mStr] = monthIso.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  if (!y || m < 0) return monthIso;
  return new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(y, m, 1));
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
        <Music size={24} />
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

const StatusLabel: React.FC<{ status: ScheduleStatus }> = ({ status }) => {
  if (status === 'Confirmado') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 size={13} className="shrink-0" aria-hidden="true" />
        <span>Confirmado</span>
      </span>
    );
  }
  if (status === 'Solicitou Troca') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
        <RefreshCw size={13} className="shrink-0" aria-hidden="true" />
        <span>Solicitou Troca</span>
      </span>
    );
  }
  if (status === 'Indisponível') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
        <XCircle size={13} className="shrink-0" aria-hidden="true" />
        <span>Indisponível</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-300">
      <Clock size={13} className="shrink-0" aria-hidden="true" />
      <span>Aguardando confirmação</span>
    </span>
  );
};

export const SchedulesView: React.FC = () => {
  const { user, userProfile, canManageEvents, canManageSchedules } = useAuth();
  const { assertOnline } = useOfflineSync();
  const { sendNotification } = useNotifications();

  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [availabilities, setAvailabilities] = useState<MemberAvailability[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [repertoires, setRepertoires] = useState<Repertoire[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);

  // Navigation tabs: 'proximas' | 'minhas' | 'calendario' | 'historico'
  const [activeTab, setActiveTab] = useState<ScheduleTab>('proximas');

  // Calendar state
  const [calendarMonth, setCalendarMonth] = useState<string>(() => getMonthIso());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  // Filters
  const [filterMonth, setFilterMonth] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('todos');
  const [filterMember, setFilterMember] = useState<string>('todos');
  const [filterRole, setFilterRole] = useState<string>('todos');

  // Modals
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<MinistryEvent | null>(null);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [selectedEventForSchedule, setSelectedEventForSchedule] = useState<MinistryEvent | null>(null);
  const [printEvent, setPrintEvent] = useState<MinistryEvent | null>(null);

  // Stage Setlist Viewer state (enables sequence navigation & swipe)
  const [stageSetlistViewer, setStageSetlistViewer] = useState<{
    songs: any[];
    index: number;
    title: string;
  } | null>(null);

  // Print ref and react-to-print hook for clean PDF export
  const printDocumentRef = React.useRef<HTMLDivElement>(null);
  const handlePrintPdf = useReactToPrint({
    contentRef: printDocumentRef,
    documentTitle: printEvent
      ? `Escala_${printEvent.date}_${printEvent.title.replace(/\s+/g, '_')}`
      : 'Escala_MAVN_Music',
  });

  const handleTriggerExportPdf = (ev: MinistryEvent) => {
    setPrintEvent(ev);
    setTimeout(() => {
      handlePrintPdf();
    }, 150);
  };

  // Swap Request Modal for volunteers
  const [swapModalSchedule, setSwapModalSchedule] = useState<ScheduleItem | null>(null);
  const [swapReasonText, setSwapReasonText] = useState('');

  // Form states for Event
  const [eventTitle, setEventTitle] = useState('');
  const [eventType, setEventType] = useState<MinistryEvent['type']>('Culto de Domingo');
  const [eventDate, setEventDate] = useState('');
  const [eventStartTime, setEventStartTime] = useState('18:00');
  const [eventEndTime, setEventEndTime] = useState('20:00');
  const [eventLocation, setEventLocation] = useState('Templo Principal');
  const [eventDescription, setEventDescription] = useState('');
  const [eventNotes, setEventNotes] = useState('');
  const [eventRehearsals, setEventRehearsals] = useState('');

  // Form states for adding member to schedule manually
  const [suggestion, setSuggestion] = useState('');
  const [newScheduleMemberId, setNewScheduleMemberId] = useState('');
  const [newScheduleRole, setNewScheduleRole] = useState<string>(OFFICIAL_MUSICAL_ROLES[0]);

  const todayIso = getLocalTodayIso();

  // Load cached events and schedules on initial mount (Stale-While-Revalidate)
  useEffect(() => {
    if (user?.uid) {
      getOfflineItems<MinistryEvent>('events', user.uid).then((cached) => {
        if (cached && cached.length > 0) {
          setEvents((prev) => (prev.length === 0 ? cached : prev));
          setLoading(false);
        }
      });
      getOfflineItems<ScheduleItem>('schedules', user.uid).then((cached) => {
        if (cached && cached.length > 0) {
          setSchedules((prev) => (prev.length === 0 ? cached : prev));
        }
      });
    }
  }, [user?.uid]);

  // Load events
  useEffect(() => {
    const eventsQuery = query(collection(db, 'events'), orderBy('date', 'asc'));
    const unsubscribe = onSnapshot(
      eventsQuery,
      (snapshot) => {
        const list: MinistryEvent[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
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
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setEvents(list);
        setLoading(false);
        if (user?.uid) {
          saveOfflineItems('events', list, user.uid);
        }
      },
      (err) => {
        console.warn('Conexão ao Firestore indisponível. Mantendo eventos do cache offline:', err);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Load all schedules
  useEffect(() => {
    const schedulesQuery = query(collection(db, 'schedules'));
    const unsubscribe = onSnapshot(
      schedulesQuery,
      (snapshot) => {
        const list: ScheduleItem[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            eventId: data.eventId,
            memberId: data.memberId,
            memberName: data.memberName,
            roleName: data.roleName,
            status: data.status,
            swapReason: data.swapReason || '',
            updatedBy: data.updatedBy,
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setSchedules(list);
        if (user?.uid) {
          saveOfflineItems('schedules', list, user.uid);
        }
      },
      (err) => {
        console.warn('Conexão ao Firestore indisponível. Mantendo escalas do cache offline:', err);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Load availabilities
  useEffect(() => {
    const availQuery = query(collection(db, 'availabilities'));
    const unsubscribe = onSnapshot(
      availQuery,
      (snapshot) => {
        const list: MemberAvailability[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            eventId: data.eventId,
            userId: data.userId,
            status: data.status,
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setAvailabilities(list);
      },
      (err) => {
        console.error('Erro ao buscar disponibilidades:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load members for assignment dropdowns
  useEffect(() => {
    const membersQuery = query(
      collection(db, 'users'),
      where('status', '==', 'aprovado')
    );
    const unsubscribe = onSnapshot(
      membersQuery,
      (snapshot) => {
        const list: UserProfile[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            uid: d.id,
            email: data.email,
            displayName: data.displayName || 'Membro',
            role: data.role,
            status: data.status,
            phone: data.phone,
            musicalRoles: data.musicalRoles || [],
            unavailableDates: data.unavailableDates || [],
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setMembers(list);
        setNewScheduleMemberId((current) =>
          list.some((m) => m.uid === current) ? current : list[0]?.uid ?? ''
        );
      },
      (err) => {
        console.error('Erro ao buscar membros aprovados:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load repertoires
  useEffect(() => {
    const repQuery = query(collection(db, 'repertoires'));
    const unsubscribe = onSnapshot(
      repQuery,
      (snapshot) => {
        const list: Repertoire[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title,
            template: data.template,
            eventId: data.eventId,
            eventTitle: data.eventTitle,
            date: data.date,
            songs: data.songs || [],
            offeringSong: data.offeringSong,
            postSermonSong: data.postSermonSong,
            notes: data.notes,
            privateNotes: data.privateNotes,
            createdBy: data.createdBy,
            createdAt: '',
            updatedAt: '',
          });
        });
        setRepertoires(list);
      },
      (err) => {
        console.error('Erro ao buscar repertórios:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  const schedulesByEventId = useMemo(() => {
    const map = new Map<string, ScheduleItem[]>();
    for (const s of schedules) {
      const list = map.get(s.eventId);
      if (list) list.push(s);
      else map.set(s.eventId, [s]);
    }
    return map;
  }, [schedules]);

  // Sorted upcoming & past base lists (unfiltered for counts & spotlight)
  const upcomingBaseEvents = useMemo(
    () =>
      events
        .filter((ev) => ev.date >= todayIso)
        .sort((a, b) =>
          a.date !== b.date
            ? a.date.localeCompare(b.date)
            : (a.startTime || '').localeCompare(b.startTime || '')
        ),
    [events, todayIso]
  );

  const pastBaseEvents = useMemo(
    () =>
      events
        .filter((ev) => ev.date < todayIso)
        .sort((a, b) =>
          a.date !== b.date
            ? b.date.localeCompare(a.date)
            : (b.startTime || '').localeCompare(a.startTime || '')
        ),
    [events, todayIso]
  );

  const myEventsCount = useMemo(() => {
    if (!user?.uid) return 0;
    return events.filter((ev) =>
      (schedulesByEventId.get(ev.id) || []).some((s) => s.memberId === user.uid)
    ).length;
  }, [events, schedulesByEventId, user?.uid]);

  // Spotlight: next upcoming user participation, or next upcoming event for availability
  const spotlight = useMemo(() => {
    for (const ev of upcomingBaseEvents) {
      const mySched = (schedulesByEventId.get(ev.id) || []).find(
        (s) => s.memberId === user?.uid
      );
      if (mySched) {
        return { event: ev, schedule: mySched };
      }
    }
    if (upcomingBaseEvents.length > 0) {
      return { event: upcomingBaseEvents[0], schedule: null };
    }
    return null;
  }, [upcomingBaseEvents, schedulesByEventId, user?.uid]);

  // Apply attribute filters (type, member, role, optional month)
  const matchesAttributeFilters = (ev: MinistryEvent, applyMonthFilter: boolean) => {
    const matchesMonth =
      !applyMonthFilter || !filterMonth || ev.date.startsWith(filterMonth);
    const matchesType = filterType === 'todos' || ev.type === filterType;
    const eventSchedules = schedulesByEventId.get(ev.id) || [];

    const matchesMember =
      filterMember === 'todos' ||
      eventSchedules.some((s) => s.memberId === filterMember);

    const matchesRole =
      filterRole === 'todos' ||
      eventSchedules.some((s) =>
        s.roleName.toLowerCase().includes(filterRole.toLowerCase())
      );

    return matchesMonth && matchesType && matchesMember && matchesRole;
  };

  const tabFilteredEvents = useMemo(() => {
    if (activeTab === 'proximas') {
      return upcomingBaseEvents.filter((ev) => matchesAttributeFilters(ev, true));
    }
    if (activeTab === 'historico') {
      return pastBaseEvents.filter((ev) => matchesAttributeFilters(ev, true));
    }
    if (activeTab === 'minhas') {
      const myAll = events.filter((ev) => {
        const eventSchedules = schedulesByEventId.get(ev.id) || [];
        return (
          eventSchedules.some((s) => s.memberId === user?.uid) &&
          matchesAttributeFilters(ev, true)
        );
      });
      const upcomingMine = myAll
        .filter((ev) => ev.date >= todayIso)
        .sort((a, b) =>
          a.date !== b.date
            ? a.date.localeCompare(b.date)
            : (a.startTime || '').localeCompare(b.startTime || '')
        );
      const pastMine = myAll
        .filter((ev) => ev.date < todayIso)
        .sort((a, b) =>
          a.date !== b.date
            ? b.date.localeCompare(a.date)
            : (b.startTime || '').localeCompare(a.startTime || '')
        );
      return [...upcomingMine, ...pastMine];
    }
    return [];
  }, [
    activeTab,
    upcomingBaseEvents,
    pastBaseEvents,
    events,
    schedulesByEventId,
    user?.uid,
    todayIso,
    filterMonth,
    filterType,
    filterMember,
    filterRole,
  ]);

  // Calendar events for the currently viewed month
  const calendarMonthEvents = useMemo(() => {
    return events
      .filter(
        (ev) =>
          ev.date.startsWith(calendarMonth) && matchesAttributeFilters(ev, false)
      )
      .sort((a, b) =>
        a.date !== b.date
          ? a.date.localeCompare(b.date)
          : (a.startTime || '').localeCompare(b.startTime || '')
      );
  }, [events, calendarMonth, filterType, filterMember, filterRole, schedulesByEventId]);

  const calendarCells = useMemo(() => {
    const [yStr, mStr] = calendarMonth.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const monthIndex = (Number(mStr) || new Date().getMonth() + 1) - 1;
    const firstWeekday = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ iso: null, day: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`;
      cells.push({ iso, day });
    }
    return cells;
  }, [calendarMonth]);

  const calendarDisplayedEvents = useMemo(() => {
    if (selectedCalendarDate && selectedCalendarDate.startsWith(calendarMonth)) {
      return calendarMonthEvents.filter((ev) => ev.date === selectedCalendarDate);
    }
    return calendarMonthEvents;
  }, [calendarMonthEvents, selectedCalendarDate, calendarMonth]);

  const hasActiveFilters =
    Boolean(filterMonth) ||
    filterType !== 'todos' ||
    filterMember !== 'todos' ||
    filterRole !== 'todos';

  const handleClearFilters = () => {
    setFilterMonth('');
    setFilterType('todos');
    setFilterMember('todos');
    setFilterRole('todos');
  };

  // Open modal to create event
  const handleOpenCreateEvent = () => {
    setEditingEvent(null);
    setEventTitle('');
    setEventType('Culto de Domingo');
    setEventDate(todayIso);
    setEventStartTime('18:00');
    setEventEndTime('20:00');
    setEventLocation('Templo Principal');
    setEventDescription('');
    setEventNotes('');
    setEventRehearsals('17:00 (Passagem de Som)');
    setEventModalOpen(true);
  };

  // Open modal to edit event
  const handleOpenEventModal = (ev: MinistryEvent) => {
    setEditingEvent(ev);
    setEventTitle(ev.title);
    setEventType(ev.type);
    setEventDate(ev.date);
    setEventStartTime(ev.startTime);
    setEventEndTime(ev.endTime || '');
    setEventLocation(ev.location);
    setEventDescription(ev.description || '');
    setEventNotes(ev.notes || '');
    setEventRehearsals(ev.rehearsalTimes || '');
    setEventModalOpen(true);
  };

  // Save Event (Create or Update)
  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline(editingEvent ? 'Editar Evento' : 'Criar Evento')) return;
    if (!canManageEvents || !user) return;

    try {
      if (editingEvent) {
        await updateDoc(doc(db, 'events', editingEvent.id), {
          title: eventTitle.trim(),
          type: eventType,
          date: eventDate,
          startTime: eventStartTime,
          endTime: eventEndTime || '',
          location: eventLocation.trim(),
          description: eventDescription.trim(),
          notes: eventNotes.trim(),
          rehearsalTimes: eventRehearsals.trim(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'events'), {
          title: eventTitle.trim(),
          type: eventType,
          date: eventDate,
          startTime: eventStartTime,
          endTime: eventEndTime || '',
          location: eventLocation.trim(),
          description: eventDescription.trim(),
          notes: eventNotes.trim(),
          rehearsalTimes: eventRehearsals.trim(),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setEventModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'events');
    }
  };

  // Delete Event
  const handleDeleteEvent = async (eventId: string, title: string) => {
    if (!assertOnline('Excluir Evento')) return;
    if (!canManageEvents) return;
    if (
      !window.confirm(
        `Tem certeza que deseja remover o evento "${title}" e todas as suas escalas?`
      )
    ) {
      return;
    }
    try {
      await deleteDoc(doc(db, 'events', eventId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${eventId}`);
    }
  };

  // Add Member to Schedule Manually
  const handleAddScheduleItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline('Escalar Membro')) return;
    if (!selectedEventForSchedule || !newScheduleMemberId || !user || !canManageSchedules)
      return;

    const targetMember = members.find((m) => m.uid === newScheduleMemberId);
    if (!targetMember) return;

    try {
      await addDoc(collection(db, 'schedules'), {
        eventId: selectedEventForSchedule.id,
        memberId: targetMember.uid,
        memberName: targetMember.displayName,
        roleName: newScheduleRole,
        status: 'Aguardando confirmação',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      sendNotification(
        targetMember.uid,
        'Você foi escalado no ministério!',
        `Você foi escalado como ${newScheduleRole} no evento "${selectedEventForSchedule.title}" em ${formatDatePtBr(
          selectedEventForSchedule.date
        )}. Por favor, confirme sua presença.`,
        'escala',
        'schedules'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'schedules');
    }
  };

  // Remove member from schedule
  const handleRemoveScheduleItem = async (
    scheduleId: string,
    memberName: string,
    roleName: string
  ) => {
    if (!assertOnline('Remover da Escala')) return;
    if (!canManageSchedules) return;
    if (!window.confirm(`Remover ${memberName} (${roleName}) desta escala?`)) return;

    try {
      await deleteDoc(doc(db, 'schedules', scheduleId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `schedules/${scheduleId}`);
    }
  };

  // Volunteer confirmation toggle
  const handleToggleMyConfirmation = async (
    scheduleItem: ScheduleItem,
    newStatus: ScheduleStatus
  ) => {
    if (!assertOnline('Confirmar Presença')) return;
    if (!user) return;
    if (!canEditOwnScheduleStatus(user.uid, scheduleItem.memberId, userProfile?.status)) {
      return;
    }
    setActionBusy(true);
    try {
      await updateDoc(doc(db, 'schedules', scheduleItem.id), {
        status: newStatus,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `schedules/${scheduleItem.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  // Volunteer swap request
  const handleConfirmSwapRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline('Solicitar Troca')) return;
    if (!swapModalSchedule || !user) return;
    if (!canEditOwnScheduleStatus(user.uid, swapModalSchedule.memberId, userProfile?.status)) {
      return;
    }

    setActionBusy(true);
    try {
      await updateDoc(doc(db, 'schedules', swapModalSchedule.id), {
        status: 'Solicitou Troca',
        swapReason: swapReasonText.trim(),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      setSwapModalSchedule(null);
      setSwapReasonText('');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `schedules/${swapModalSchedule.id}`
      );
    } finally {
      setActionBusy(false);
    }
  };

  // Member toggle own availability for event
  const handleSetAvailability = async (
    eventId: string,
    status: AvailabilityStatus
  ) => {
    if (!assertOnline('Alterar Disponibilidade')) return;
    if (!user) return;
    if (!canEditOwnAvailability(user.uid, user.uid, userProfile?.status)) return;
    const availId = `${eventId}_${user.uid}`;
    setActionBusy(true);
    try {
      await setDoc(doc(db, 'availabilities', availId), {
        eventId,
        userId: user.uid,
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `availabilities/${availId}`);
    } finally {
      setActionBusy(false);
    }
  };

  const renderEventCard = (ev: MinistryEvent) => {
    const eventSchedules = schedulesByEventId.get(ev.id) || [];
    const mySchedule = eventSchedules.find((s) => s.memberId === user?.uid);
    const matchingRepertoire = repertoires.find(
      (r) => r.eventId === ev.id || r.date === ev.date
    );
    const myAvailability = availabilities.find(
      (a) => a.eventId === ev.id && a.userId === user?.uid
    )?.status;
    const isPast = ev.date < todayIso;
    const canActOnMySchedule =
      Boolean(mySchedule) &&
      !isPast &&
      canEditOwnScheduleStatus(
        user?.uid || '',
        mySchedule!.memberId,
        userProfile?.status
      );
    const canActOnMyAvailability =
      !mySchedule &&
      !isPast &&
      canEditOwnAvailability(user?.uid || '', user?.uid || '', userProfile?.status);

    const validRepertoireSongs = (matchingRepertoire?.songs || []).filter(
      (s) => s.title && s.title.trim()
    );

    return (
      <article
        key={ev.id}
        className="dashboard-surface overflow-hidden transition-colors"
      >
        {/* Header del Evento */}
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-[#1f2e4a]">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="dashboard-section-label">{ev.type}</span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                  {formatDatePtBr(ev.date)}
                </span>
                {isPast && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                      Realizado
                    </span>
                  </>
                )}
                {matchingRepertoire && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                      Repertório ({validRepertoireSongs.length}{' '}
                      {validRepertoireSongs.length === 1 ? 'música' : 'músicas'})
                    </span>
                  </>
                )}
              </div>

              <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug break-words">
                {ev.title}
              </h3>

              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                  <Clock
                    size={13}
                    className="text-blue-600 dark:text-cyan-300 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {ev.startTime}
                    {ev.endTime ? ` às ${ev.endTime}` : ''}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <MapPin
                    size={13}
                    className="text-slate-500 dark:text-slate-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="break-words">{ev.location}</span>
                </span>
                {ev.rehearsalTimes && (
                  <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-cyan-300 font-medium">
                    <Volume2 size={13} className="shrink-0" aria-hidden="true" />
                    <span>Ensaio: {ev.rehearsalTimes}</span>
                  </span>
                )}
              </div>

              {ev.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 leading-relaxed break-words">
                  Obs.: {ev.notes}
                </p>
              )}
            </div>

            {/* Event Action Controls */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const text = generateScheduleWhatsAppText(
                    ev,
                    eventSchedules,
                    matchingRepertoire
                  );
                  openWhatsAppShare(text);
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600/10 hover:bg-emerald-600/18 text-emerald-700 dark:text-emerald-300 border border-emerald-600/20 transition-colors whitespace-nowrap cursor-pointer"
                title="Compartilhar Escala e Repertório no WhatsApp"
              >
                <Share2 size={14} />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => handleTriggerExportPdf(ev)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-[#142340] dark:hover:bg-[#1b2f56] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#24395e] transition-colors whitespace-nowrap cursor-pointer"
                title="Exportar Escala e Repertório em formato PDF para Ensaio"
              >
                <Printer size={14} />
                <span>Exportar PDF</span>
              </button>

              {canManageSchedules && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEventForSchedule(ev);
                    setSuggestion('');
                    setScheduleModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Users size={14} />
                  <span>Escalar equipe</span>
                </button>
              )}

              {canManageEvents && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleOpenEventModal(ev)}
                    aria-label={`Editar ${ev.title}`}
                    title="Editar evento"
                    className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#142340] rounded-xl transition-colors cursor-pointer"
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteEvent(ev.id, ev.title)}
                    aria-label={`Excluir ${ev.title}`}
                    title="Excluir evento"
                    className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] text-rose-600 hover:text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* My Status, Confirmation & Availability Ribbon */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50/70 dark:bg-[#091224] border-b border-slate-100 dark:border-[#1f2e4a] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
            {mySchedule ? (
              <>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Sua escala:
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {mySchedule.roleName}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <StatusLabel status={mySchedule.status} />
                </div>

                {canActOnMySchedule && (
                  <div className="flex flex-wrap items-center gap-2">
                    {mySchedule.status !== 'Confirmado' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          handleToggleMyConfirmation(mySchedule, 'Confirmado')
                        }
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 size={13} />
                        <span>Confirmar presença</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => {
                        setSwapModalSchedule(mySchedule);
                        setSwapReasonText('');
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-white dark:bg-[#142340] hover:bg-slate-100 dark:hover:bg-[#1b2f56] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#24395e] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw size={13} />
                      <span>Solicitar troca</span>
                    </button>
                  </div>
                )}

                {mySchedule.swapReason && (
                  <p className="w-full text-xs text-amber-700 dark:text-amber-300">
                    Motivo da troca: {mySchedule.swapReason}
                  </p>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isPast ? 'Você não foi escalado neste evento' : 'Sua disponibilidade:'}
                </span>

                {canActOnMyAvailability ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { value: 'Disponível', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
                        { value: 'Indisponível', activeClass: 'bg-rose-600 text-white border-rose-600' },
                        { value: 'Não tenho certeza', activeClass: 'bg-amber-600 text-white border-amber-600' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleSetAvailability(ev.id, opt.value)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                          myAvailability === opt.value
                            ? opt.activeClass
                            : 'bg-white dark:bg-[#142340] border-slate-200 dark:border-[#24395e] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1b2f56]'
                        }`}
                      >
                        {opt.value}
                      </button>
                    ))}
                  </div>
                ) : (
                  myAvailability && (
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {myAvailability}
                    </span>
                  )
                )}
              </div>
            )}
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
            <span className="font-bold text-slate-900 dark:text-white">
              {eventSchedules.length}
            </span>{' '}
            {eventSchedules.length === 1 ? 'integrante escalado' : 'integrantes escalados'}
          </div>
        </div>

        {/* Scheduled Team Members */}
        <div className="p-4 sm:p-6 space-y-3">
          <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Integrantes e situação da escala
          </h4>

          {eventSchedules.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Nenhum integrante escalado até o momento.
              {canManageSchedules ? ' Utilize "Escalar equipe" acima para adicionar.' : ''}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {eventSchedules.map((item) => (
                <div
                  key={item.id}
                  className="min-w-0 p-3 rounded-xl bg-slate-50/90 dark:bg-[#111d36]/80 border border-slate-200/80 dark:border-[#1f2e4a] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-semibold text-blue-700 dark:text-cyan-300 break-words">
                      {item.roleName}
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                      {item.memberName}
                    </p>
                    <div className="pt-0.5">
                      <StatusLabel status={item.status} />
                    </div>
                  </div>

                  {canManageSchedules && (
                    <button
                      type="button"
                      onClick={() =>
                        handleRemoveScheduleItem(item.id, item.memberName, item.roleName)
                      }
                      aria-label={`Remover ${item.memberName} da escala`}
                      title="Remover da escala"
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1.5 -mr-1 cursor-pointer transition-colors shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Linked Repertoire / Setlist */}
        {matchingRepertoire && validRepertoireSongs.length > 0 && (
          <div className="px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-[#1f2e4a] bg-slate-50/50 dark:bg-[#091224]/70 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-0">
                <Music
                  size={14}
                  className="text-blue-600 dark:text-cyan-300 shrink-0"
                  aria-hidden="true"
                />
                <span className="break-words">
                  Repertório: <strong className="text-slate-900 dark:text-white">{matchingRepertoire.title}</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  setStageSetlistViewer({
                    songs: validRepertoireSongs,
                    index: 0,
                    title: `${ev.title} - ${matchingRepertoire.title}`,
                  })
                }
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition-colors self-start whitespace-nowrap cursor-pointer"
                title="Abrir Setlist no Modo Palco (com Anterior/Próxima e Gestos Swipe)"
              >
                <Sun size={13} />
                <span>Setlist Modo Palco</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {validRepertoireSongs.map((s, sIdx, allValid) => (
                <button
                  key={`${ev.id}-song-${sIdx}`}
                  type="button"
                  onClick={() =>
                    setStageSetlistViewer({
                      songs: allValid,
                      index: sIdx,
                      title: `${ev.title} - ${matchingRepertoire.title}`,
                    })
                  }
                  className="max-w-full inline-flex items-center gap-2 min-h-[36px] px-3 py-1.5 bg-white dark:bg-[#111d36] hover:bg-blue-50 dark:hover:bg-[#18294a] border border-slate-200 dark:border-[#24395e] rounded-xl text-xs text-slate-800 dark:text-slate-100 font-medium transition-colors cursor-pointer text-left"
                >
                  <span className="tabular-nums font-bold text-blue-600 dark:text-cyan-300">
                    {sIdx + 1}.
                  </span>
                  <span className="font-semibold break-words">{s.title}</span>
                  {s.key && (
                    <span className="font-mono text-xs font-semibold text-slate-600 dark:text-cyan-200 shrink-0">
                      {s.key}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16">
      {/* Push Notification Banner */}
      <NotificationPermissionBanner />

      {/* 1. CABEÇALHO "ESCALAS" & BOTÃO "NOVA ESCALA" */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 print:hidden">
        <div className="min-w-0">
          <p className="dashboard-section-label">Programação ministerial</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Escalas
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
            Acompanhe cultos, ensaios, sua próxima participação, disponibilidades e confirmações da equipe.
          </p>
        </div>

        {canManageEvents && (
          <button
            type="button"
            onClick={handleOpenCreateEvent}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <Plus size={16} />
            <span>Nova Escala</span>
          </button>
        )}
      </header>

      {/* 2. DESTAQUE PARA A PRÓXIMA PARTICIPAÇÃO DO USUÁRIO */}
      <section
        aria-label="Destaque da próxima participação"
        className="dashboard-spotlight p-4 sm:p-6 print:hidden"
      >
        {loading ? (
          <div className="py-4 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin shrink-0" />
            <span>Carregando sua próxima participação...</span>
          </div>
        ) : spotlight ? (
          (() => {
            const ev = spotlight.event;
            const mySched = spotlight.schedule;
            const myAvail = availabilities.find(
              (a) => a.eventId === ev.id && a.userId === user?.uid
            )?.status;
            const spotRep = repertoires.find(
              (r) => r.eventId === ev.id || r.date === ev.date
            );
            const spotSongs = (spotRep?.songs || []).filter(
              (s) => s.title && s.title.trim()
            );
            const canEditMySpotSchedule =
              Boolean(mySched) &&
              canEditOwnScheduleStatus(
                user?.uid || '',
                mySched!.memberId,
                userProfile?.status
              );
            const canEditMySpotAvail =
              !mySched &&
              canEditOwnAvailability(
                user?.uid || '',
                user?.uid || '',
                userProfile?.status
              );

            return (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-6">
                <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-[#24395e]">
                    <MediaCover
                      src={coverConsoleImg}
                      alt={ev.title}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="dashboard-section-label">
                        {mySched ? 'Sua próxima participação' : 'Próximo culto agendado'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {ev.type}
                      </span>
                      {mySched && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <StatusLabel status={mySched.status} />
                        </>
                      )}
                    </div>

                    <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug break-words">
                      {ev.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="tabular-nums font-semibold text-blue-700 dark:text-cyan-300">
                        {formatDatePtBr(ev.date)} às {ev.startTime}
                        {ev.endTime ? ` até ${ev.endTime}` : ''}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="break-words">{ev.location}</span>
                      {mySched ? (
                        <>
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Função: {mySched.roleName}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-600 dark:text-slate-300">
                            Informe sua disponibilidade
                          </span>
                        </>
                      )}
                    </div>

                    {mySched?.swapReason && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 pt-0.5">
                        Troca solicitada: {mySched.swapReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {mySched && canEditMySpotSchedule ? (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy || mySched.status === 'Confirmado'}
                        onClick={() => handleToggleMyConfirmation(mySched, 'Confirmado')}
                        className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          mySched.status === 'Confirmado'
                            ? 'bg-emerald-600 text-white opacity-95 cursor-default'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        <CheckCircle2 size={15} />
                        <span>
                          {mySched.status === 'Confirmado'
                            ? 'Presença confirmada'
                            : 'Confirmar presença'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => {
                          setSwapModalSchedule(mySched);
                          setSwapReasonText('');
                        }}
                        className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 bg-white dark:bg-[#142340] hover:bg-slate-100 dark:hover:bg-[#1b2f56] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#24395e] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <RefreshCw size={14} />
                        <span>Solicitar troca</span>
                      </button>
                    </>
                  ) : !mySched && canEditMySpotAvail ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { value: 'Disponível', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
                          { value: 'Indisponível', activeClass: 'bg-rose-600 text-white border-rose-600' },
                          { value: 'Não tenho certeza', activeClass: 'bg-amber-600 text-white border-amber-600' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleSetAvailability(ev.id, opt.value)}
                          className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                            myAvail === opt.value
                              ? opt.activeClass
                              : 'bg-white dark:bg-[#142340] border-slate-200 dark:border-[#24395e] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1b2f56]'
                          }`}
                        >
                          {opt.value}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {spotRep && spotSongs.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setStageSetlistViewer({
                          songs: spotSongs,
                          index: 0,
                          title: `${ev.title} - ${spotRep.title}`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/80 dark:bg-[#142340] hover:bg-slate-100 dark:hover:bg-[#1b2f56] text-blue-700 dark:text-cyan-300 border border-slate-200 dark:border-[#24395e] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Music size={14} />
                      <span>Ver setlist</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="dashboard-section-label">Sua próxima participação</p>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-1">
                Nenhuma escala futura agendada no momento.
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Quando novos cultos ou ensaios forem publicados, sua próxima escala aparecerá aqui.
              </p>
            </div>
            {canManageEvents && (
              <button
                type="button"
                onClick={handleOpenCreateEvent}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap self-start cursor-pointer"
              >
                <Plus size={15} />
                <span>Nova Escala</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. ABAS & FILTROS */}
      <section aria-label="Navegação e filtros de escalas" className="space-y-4 print:hidden">
        <div
          role="tablist"
          aria-label="Visualizações de escalas"
          className="grid grid-cols-2 sm:inline-flex gap-1.5 p-1.5 bg-slate-100 dark:bg-[#0d1629] border border-slate-200 dark:border-[#1f2e4a] rounded-2xl w-full sm:w-auto"
        >
          {(
            [
              {
                id: 'proximas',
                label: 'Próximas Escalas',
                count: upcomingBaseEvents.length,
                icon: CalendarIcon,
              },
              {
                id: 'minhas',
                label: 'Minhas Escalas',
                count: myEventsCount,
                icon: UserCheck,
              },
              {
                id: 'calendario',
                label: 'Calendário',
                count: null,
                icon: CalendarIcon,
              },
              {
                id: 'historico',
                label: 'Histórico',
                count: pastBaseEvents.length,
                icon: History,
              },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`min-w-0 min-h-[40px] px-2 sm:px-4 py-2 rounded-xl text-xs font-bold transition-colors flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 text-center min-[375px]:whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-[#142340]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`tabular-nums text-xs ${
                      isActive ? 'text-cyan-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Filtros de Pesquisa */}
        <div className="dashboard-surface p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Filter
                size={14}
                className="text-blue-600 dark:text-cyan-300 shrink-0"
                aria-hidden="true"
              />
              <span>Filtros</span>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-xs font-semibold text-blue-600 dark:text-cyan-300 hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeTab !== 'calendario' && (
              <div className="min-w-0">
                <label
                  htmlFor="schedule-filter-month"
                  className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Mês / Ano
                </label>
                <input
                  id="schedule-filter-month"
                  type="month"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="w-full min-w-0 min-h-[40px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-medium"
                />
              </div>
            )}

            <div className="min-w-0">
              <label
                htmlFor="schedule-filter-type"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Tipo de Culto / Evento
              </label>
              <select
                id="schedule-filter-type"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="w-full min-w-0 min-h-[40px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
              >
                <option value="todos">Todos os tipos</option>
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="schedule-filter-member"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Integrante Escalado
              </label>
              <select
                id="schedule-filter-member"
                value={filterMember}
                onChange={(e) => setFilterMember(e.target.value)}
                className="w-full min-w-0 min-h-[40px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
              >
                <option value="todos">Todos os integrantes</option>
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="schedule-filter-role"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Função
              </label>
              <select
                id="schedule-filter-role"
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                className="w-full min-w-0 min-h-[40px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
              >
                <option value="todos">Todas as funções</option>
                {OFFICIAL_MUSICAL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* 4. CONTEÚDO DA ABA SELECIONADA */}
      {loading ? (
        <div className="dashboard-surface p-10 sm:p-12 text-center text-xs text-slate-600 dark:text-slate-300 print:hidden">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando escalas e cultos...</span>
        </div>
      ) : activeTab === 'calendario' ? (
        <section aria-label="Calendário de escalas" className="space-y-5 print:hidden">
          <div className="dashboard-surface p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="dashboard-section-label">Visão mensal</p>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white capitalize mt-0.5">
                  {formatMonthLabel(calendarMonth)}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setCalendarMonth((m) => shiftMonthIso(m, -1));
                    setSelectedCalendarDate(null);
                  }}
                  aria-label="Mês anterior"
                  className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#142340] dark:hover:bg-[#1b2f56] text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalendarMonth(getMonthIso());
                    setSelectedCalendarDate(null);
                  }}
                  className="min-h-[40px] px-3 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-[#142340] dark:hover:bg-[#1b2f56] text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalendarMonth((m) => shiftMonthIso(m, 1));
                    setSelectedCalendarDate(null);
                  }}
                  aria-label="Próximo mês"
                  className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#142340] dark:hover:bg-[#1b2f56] text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center">
              {WEEKDAY_LABELS.map((dayName) => (
                <div
                  key={dayName}
                  className="py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400"
                >
                  {dayName}
                </div>
              ))}

              {calendarCells.map((cell, idx) => {
                if (!cell.iso || cell.day === null) {
                  return <div key={`empty-${idx}`} className="min-h-[44px] sm:min-h-[56px]" />;
                }

                const dayEvents = calendarMonthEvents.filter((ev) => ev.date === cell.iso);
                const hasMine = dayEvents.some((ev) =>
                  (schedulesByEventId.get(ev.id) || []).some(
                    (s) => s.memberId === user?.uid
                  )
                );
                const isToday = cell.iso === todayIso;
                const isSelected = selectedCalendarDate === cell.iso;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() =>
                      setSelectedCalendarDate((prev) =>
                        prev === cell.iso ? null : cell.iso
                      )
                    }
                    className={`min-h-[44px] sm:min-h-[56px] p-1 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600'
                        : isToday
                        ? 'bg-blue-50 dark:bg-[#142c58] border-blue-400 dark:border-cyan-400/60 text-slate-900 dark:text-white'
                        : dayEvents.length > 0
                        ? 'bg-slate-50 dark:bg-[#111d36] border-slate-200 dark:border-[#24395e] text-slate-900 dark:text-white hover:border-blue-400'
                        : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#111d36]/50'
                    }`}
                  >
                    <span className="text-xs font-bold tabular-nums leading-none">
                      {cell.day}
                    </span>

                    {dayEvents.length > 0 && (
                      <div className="w-full space-y-1">
                        <span
                          className={`hidden sm:block text-xs font-semibold truncate ${
                            isSelected
                              ? 'text-cyan-100'
                              : hasMine
                              ? 'text-blue-700 dark:text-cyan-300'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {dayEvents.length}{' '}
                          {dayEvents.length === 1 ? 'evento' : 'eventos'}
                        </span>
                        <div
                          className={`h-1 w-full rounded-full ${
                            isSelected
                              ? 'bg-cyan-200'
                              : hasMine
                              ? 'bg-cyan-400'
                              : 'bg-blue-500/70'
                          }`}
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1f2e4a] text-xs text-slate-600 dark:text-slate-300">
              <span>
                {selectedCalendarDate
                  ? `Mostrando escalas de ${formatDatePtBr(selectedCalendarDate)}`
                  : `${calendarMonthEvents.length} ${
                      calendarMonthEvents.length === 1
                        ? 'evento neste mês'
                        : 'eventos neste mês'
                    }`}
              </span>
              {selectedCalendarDate && (
                <button
                  type="button"
                  onClick={() => setSelectedCalendarDate(null)}
                  className="font-bold text-blue-600 dark:text-cyan-300 hover:underline cursor-pointer"
                >
                  Ver todo o mês
                </button>
              )}
            </div>
          </div>

          {calendarDisplayedEvents.length === 0 ? (
            <div className="dashboard-surface p-8 sm:p-10 text-center space-y-2">
              <CalendarIcon
                size={32}
                className="text-slate-400 dark:text-slate-500 mx-auto"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {selectedCalendarDate
                  ? `Nenhuma escala em ${formatDatePtBr(selectedCalendarDate)}`
                  : 'Nenhum evento neste mês'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
                Selecione outra data no calendário ou ajuste os filtros acima.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {calendarDisplayedEvents.map((ev) => renderEventCard(ev))}
            </div>
          )}
        </section>
      ) : tabFilteredEvents.length === 0 ? (
        <div className="dashboard-surface p-8 sm:p-12 text-center space-y-2 print:hidden">
          <CalendarIcon
            size={34}
            className="text-slate-400 dark:text-slate-500 mx-auto"
            aria-hidden="true"
          />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {activeTab === 'proximas'
              ? 'Nenhuma próxima escala encontrada'
              : activeTab === 'minhas'
              ? 'Você ainda não possui escalas neste filtro'
              : 'Nenhum registro encontrado no histórico'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            {hasActiveFilters
              ? 'Tente limpar ou ajustar os filtros aplicados acima.'
              : canManageEvents && activeTab === 'proximas'
              ? 'Clique em "Nova Escala" para cadastrar um culto ou ensaio.'
              : 'As escalas aparecerão aqui assim que forem publicadas pela liderança.'}
          </p>
          {hasActiveFilters && (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleClearFilters}
                className="min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                Limpar filtros
              </button>
            </div>
          )}
        </div>
      ) : (
        <section
          aria-label="Lista de escalas"
          className="space-y-4 sm:space-y-5 print:hidden"
        >
          {tabFilteredEvents.map((ev) => renderEventCard(ev))}
        </section>
      )}

      {/* Manual Schedule Modal */}
      {scheduleModalOpen && selectedEventForSchedule && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 dark:border-[#1f2e4a]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Adicionar Integrante à Escala
              </h3>
              <button
                type="button"
                onClick={() => setScheduleModalOpen(false)}
                aria-label="Fechar modal"
                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white p-1.5 -mr-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-3 space-y-2">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-blue-600 dark:text-cyan-300 hover:underline text-xs font-bold cursor-pointer"
                onClick={async () => {
                  const month = selectedEventForSchedule.date.slice(0, 7);
                  const result = await generateScheduleWithAi({
                    event: selectedEventForSchedule,
                    approvedMembers: members,
                    availabilities,
                    monthSchedules: schedules.filter((s) =>
                      events.some(
                        (e) => e.id === s.eventId && e.date.startsWith(month)
                      )
                    ),
                    rolesToFill: [newScheduleRole],
                  });
                  const match = result.suggestions[0];
                  if (match) setNewScheduleMemberId(match.memberId);
                  setSuggestion(
                    match?.reason ||
                      result.warnings.join(' ') ||
                      'Nenhuma sugestão disponível.'
                  );
                }}
              >
                <Sparkles size={13} />
                <span>Sugerir integrante para {newScheduleRole}</span>
              </button>
              {suggestion && (
                <p
                  role="status"
                  className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#080f20] p-2.5 rounded-xl border border-slate-200 dark:border-[#1f2e4a]"
                >
                  {suggestion}
                </p>
              )}
            </div>

            <form onSubmit={handleAddScheduleItem} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Membro Aprovado *
                </label>
                <select
                  value={newScheduleMemberId}
                  onChange={(e) => {
                    setSuggestion('');
                    setNewScheduleMemberId(e.target.value);
                  }}
                  className="w-full min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                >
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} (
                      {m.musicalRoles?.join(', ') || 'Sem função reg.'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Função Oficial *
                </label>
                <select
                  value={newScheduleRole}
                  onChange={(e) => {
                    setSuggestion('');
                    setNewScheduleRole(e.target.value);
                  }}
                  className="w-full min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100 font-bold"
                >
                  {OFFICIAL_MUSICAL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="min-h-[40px] px-3.5 py-1.5 border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#142340] font-semibold cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  Adicionar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Volunteer Swap Request Modal */}
      {swapModalSchedule && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 dark:border-[#1f2e4a]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <RefreshCw size={16} className="text-amber-500 shrink-0" />
              <span>Solicitar Troca de Escala</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Função: <strong>{swapModalSchedule.roleName}</strong>
            </p>

            <form onSubmit={handleConfirmSwapRequest} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Motivo da Solicitação de Troca *
                </label>
                <textarea
                  rows={3}
                  required
                  value={swapReasonText}
                  onChange={(e) => setSwapReasonText(e.target.value)}
                  placeholder="Explique o imprevisto para a coordenação ministerial..."
                  className="w-full px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSwapModalSchedule(null)}
                  className="min-h-[40px] px-3.5 py-1.5 border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#142340] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!swapReasonText.trim() || actionBusy}
                  className="min-h-[40px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold disabled:opacity-50 cursor-pointer"
                >
                  Enviar Solicitação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Event Modal */}
      {eventModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 dark:border-[#1f2e4a] max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingEvent ? 'Editar Escala' : 'Nova Escala / Culto'}
              </h3>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                aria-label="Fechar modal"
                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white p-1.5 -mr-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Título do Evento *
                </label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Ex: Culto de Celebração, Ensaio Geral de Louvor"
                  className="w-full min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Tipo de Evento *
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) =>
                      setEventType(e.target.value as MinistryEvent['type'])
                    }
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                  >
                    {EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Data do Evento *
                  </label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Horário de Início *
                  </label>
                  <input
                    type="time"
                    required
                    value={eventStartTime}
                    onChange={(e) => setEventStartTime(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Horário de Término
                  </label>
                  <input
                    type="time"
                    value={eventEndTime}
                    onChange={(e) => setEventEndTime(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Local *
                </label>
                <input
                  type="text"
                  required
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Ex: Templo Principal, Sala de Ensaio"
                  className="w-full min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Horário de Ensaio / Passagem de Som
                </label>
                <input
                  type="text"
                  value={eventRehearsals}
                  onChange={(e) => setEventRehearsals(e.target.value)}
                  placeholder="Ex: 17:00 (Passagem de Som), 17:30 (Oração)"
                  className="w-full min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Observações Gerais da Escala
                </label>
                <textarea
                  rows={2}
                  value={eventNotes}
                  onChange={(e) => setEventNotes(e.target.value)}
                  placeholder="Uniforme, temas, orientações aos voluntários..."
                  className="w-full px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="min-h-[40px] px-3.5 py-1.5 border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#142340] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {editingEvent ? 'Salvar Alterações' : 'Criar Escala'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hidden printable container for react-to-print */}
      <div style={{ display: 'none' }}>
        {printEvent && (
          <SchedulePrintDocument
            ref={printDocumentRef}
            event={printEvent}
            schedules={schedules.filter((s) => s.eventId === printEvent.id)}
            repertoire={repertoires.find(
              (r) =>
                r.eventId === printEvent.id ||
                (r.date && r.date === printEvent.date)
            )}
          />
        )}
      </div>

      {/* Stage Mode (Modo Palco) Setlist Viewer with Anterior / Próxima and Touch Swipe */}
      {stageSetlistViewer && (
        <SongChordViewerModal
          isOpen={true}
          onClose={() => setStageSetlistViewer(null)}
          setlist={stageSetlistViewer.songs}
          initialIndex={stageSetlistViewer.index}
          setlistTitle={stageSetlistViewer.title}
        />
      )}
    </div>
  );
};
