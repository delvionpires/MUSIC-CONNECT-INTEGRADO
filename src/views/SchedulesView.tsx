import {generateScheduleWithAi} from '../services/aiScheduleGenerator'
import React, { useEffect, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Plus,
  Clock,
  MapPin,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Share2,
  Printer,
  Filter,
  UserCheck,
  Trash2,
  Edit2,
  ChevronLeft,
  ChevronRight,
  List,
  Grid,
  Users,
  Search,
  Check,
  X,
  RefreshCw,
  HelpCircle,
  Video,
  Music,
  Sun,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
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


import { NotificationPermissionBanner } from '../components/NotificationPermissionBanner';
import { useReactToPrint } from 'react-to-print';
import { SchedulePrintDocument } from '../components/SchedulePrintDocument';
import { SongChordViewerModal } from '../components/SongChordViewerModal';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

const EVENT_TYPES = [
  'Culto de Domingo',
  'Culto de Quinta',
  'Ensaio Geral',
  'Vigília',
  'Reunião de Ministério',
  'Outro',
] as const;

export const SchedulesView: React.FC = () => {
  const { user, userProfile, canManageEvents, canManageSchedules, isLeadership, isAdmin } = useAuth();
  const { assertOnline } = useOfflineSync();
  const { sendNotification } = useNotifications();

  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [availabilities, setAvailabilities] = useState<MemberAvailability[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [repertoires, setRepertoires] = useState<Repertoire[]>([]);
  const [loading, setLoading] = useState(true);

  // View state: 'list' | 'calendar'
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');

  // Filters
  const [filterMonth, setFilterMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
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
    documentTitle: printEvent ? `Escala_${printEvent.date}_${printEvent.title.replace(/\s+/g, '_')}` : 'Escala_MAVN_Music',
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
  const [suggestion,setSuggestion]=useState('')
  const [newScheduleMemberId, setNewScheduleMemberId] = useState('');
  const [newScheduleRole, setNewScheduleRole] = useState<string>(OFFICIAL_MUSICAL_ROLES[0]);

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
        // Save fresh snapshot to IndexedDB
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
        // Save fresh snapshot to IndexedDB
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
            musicalRoles: data.musicalRoles || [],unavailableDates:data.unavailableDates || [],
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setMembers(list);
        setNewScheduleMemberId(current=>list.some(m=>m.uid===current)?current:list[0]?.uid??'');
      },
      (err) => {
        console.error('Erro ao buscar membros aprovados:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load repertoires to link songs and YouTube references into WhatsApp share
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

  // Filter events based on criteria
  const filteredEvents = events.filter((ev) => {
    const matchesMonth = ev.date.startsWith(filterMonth);
    const matchesType = filterType === 'todos' || ev.type === filterType;

    const eventSchedules = schedules.filter((s) => s.eventId === ev.id);

    const matchesMember =
      filterMember === 'todos' ||
      eventSchedules.some((s) => s.memberId === filterMember);

    const matchesRole =
      filterRole === 'todos' ||
      eventSchedules.some((s) =>
        s.roleName.toLowerCase().includes(filterRole.toLowerCase())
      );

    return matchesMonth && matchesType && matchesMember && matchesRole;
  });

  // Open modal to create event
  const handleOpenCreateEvent = () => {
    setEditingEvent(null);
    setEventTitle('');
    setEventType('Culto de Domingo');
    setEventDate(new Date().toISOString().split('T')[0]);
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
        const docRef = await addDoc(collection(db, 'events'), {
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
    if (!window.confirm(`Tem certeza que deseja remover o evento "${title}" e todas as suas escalas?`)) {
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
    if (!selectedEventForSchedule || !newScheduleMemberId || !user || !canManageSchedules) return;

    const targetMember = members.find((m) => m.uid === newScheduleMemberId);
    if (!targetMember) return;

    try {
      const docRef = await addDoc(collection(db, 'schedules'), {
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
        `Você foi escalado como ${newScheduleRole} no evento "${selectedEventForSchedule.title}" em ${formatDatePtBr(selectedEventForSchedule.date)}. Por favor, confirme sua presença.`,
        'escala',
        'schedules'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'schedules');
    }
  };

  // Remove member from schedule
  const handleRemoveScheduleItem = async (scheduleId: string, memberName: string, roleName: string) => {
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
  const handleToggleMyConfirmation = async (scheduleItem: ScheduleItem, newStatus: ScheduleStatus) => {
    if (!assertOnline('Confirmar Presença')) return;
    if (!user) return;
    try {
      await updateDoc(doc(db, 'schedules', scheduleItem.id), {
        status: newStatus,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `schedules/${scheduleItem.id}`);
    }
  };

  // Volunteer swap request
  const handleConfirmSwapRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline('Solicitar Troca')) return;
    if (!swapModalSchedule || !user) return;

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
      handleFirestoreError(err, OperationType.UPDATE, `schedules/${swapModalSchedule.id}`);
    }
  };

  // Member toggle own availability for event
  const handleSetAvailability = async (eventId: string, status: AvailabilityStatus) => {
    if (!assertOnline('Alterar Disponibilidade')) return;
    if (!user) return;
    const availId = `${eventId}_${user.uid}`;
    try {
      await setDoc(doc(db, 'availabilities', availId), {
        eventId,
        userId: user.uid,
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `availabilities/${availId}`);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Push Notification Banner */}
      <NotificationPermissionBanner />

      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <CalendarIcon className="text-blue-600 dark:text-blue-400" size={24} />
            <span>Escalas & Cultos</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Gestão de escalas, confirmações de presença, repertórios e cultos da equipe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {canManageEvents && (
            <button
              onClick={handleOpenCreateEvent}
              className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Plus size={15} />
              <span>Criar Culto / Ensaio</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-[#0c1322] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs print:hidden space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <Filter size={14} className="text-blue-600 dark:text-blue-400" />
          <span>Filtros de Pesquisa</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Mês / Ano
            </label>
            <input
              type="month"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700/80 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-medium"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Tipo de Evento
            </label>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700/80 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
            >
              <option value="todos">Todos os tipos</option>
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Membro Escalado
            </label>
            <select
              value={filterMember}
              onChange={(e) => setFilterMember(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700/80 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
            >
              <option value="todos">Todos os membros</option>
              {members.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Função Oficial
            </label>
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700/80 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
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

      {/* Events List */}
      {loading ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center text-slate-400">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando escalas e eventos...</span>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center">
          <CalendarIcon size={38} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            Nenhum evento encontrado para o filtro selecionado
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Altere o mês ou os filtros de pesquisa, ou clique em "Criar Culto / Ensaio".
          </p>
        </div>
      ) : (
        <div className="space-y-5 print:hidden">
          {filteredEvents.map((ev) => {
            const eventSchedules = schedules.filter((s) => s.eventId === ev.id);
            const mySchedule = eventSchedules.find((s) => s.memberId === user?.uid);
            const matchingRepertoire = repertoires.find(
              (r) => r.eventId === ev.id || r.date === ev.date
            );

            const myAvailability = availabilities.find(
              (a) => a.eventId === ev.id && a.userId === user?.uid
            )?.status;

            return (
              <div
                key={ev.id}
                className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs overflow-hidden transition-all hover:border-slate-300 dark:hover:border-slate-700"
              >
                {/* Event Header Banner */}
                <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                          {ev.type}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                          {formatDatePtBr(ev.date)}
                        </span>
                        {matchingRepertoire && (
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20 flex items-center gap-1 font-semibold">
                            <span>Repertório Pronto ({matchingRepertoire.songs?.length || 0} músicas)</span>
                          </span>
                        )}
                      </div>

                      <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                        {ev.title}
                      </h2>

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                        <span className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                          <Clock size={13} className="text-blue-600 dark:text-blue-400" />
                          {ev.startTime}{ev.endTime ? ` às ${ev.endTime}` : ''}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin size={13} className="text-slate-400" />
                          {ev.location}
                        </span>
                        {ev.rehearsalTimes && (
                          <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                            <strong>Ensaio:</strong> {ev.rehearsalTimes}
                          </span>
                        )}
                      </div>

                      {ev.notes && (
                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 italic">
                          Obs: {ev.notes}
                        </p>
                      )}
                    </div>

                    {/* Actions: WhatsApp Share, Print, AI Scale, Manual Scale, Edit/Delete */}
                    <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                      {/* WhatsApp Share Button */}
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
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                        title="Compartilhar Escala e Repertório no WhatsApp"
                      >
                        <Share2 size={13} />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </button>

                      {/* Exportar PDF */}
                      <button
                        type="button"
                        onClick={() => handleTriggerExportPdf(ev)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer border border-slate-700/50"
                        title="Exportar Escala e Repertório em formato PDF para Ensaio"
                      >
                        <Printer size={13} />
                        <span>Exportar PDF</span>
                      </button>

                      {/* Manage Team Scale Button (Leadership only) */}
                      {canManageSchedules && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEventForSchedule(ev);
                            setSuggestion(''); setScheduleModalOpen(true);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                        >
                          <Users size={13} />
                          <span>Escalar Manual</span>
                        </button>
                      )}

                      {/* Edit Event (Leadership) */}
                      {canManageEvents && (
                        <button
                          type="button"
                          onClick={() => handleOpenEventModal(ev)}
                          className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                          title="Editar evento"
                        >
                          <Edit2 size={15} />
                        </button>
                      )}

                      {/* Delete Event (Leadership) */}
                      {canManageEvents && (
                        <button
                          type="button"
                          onClick={() => handleDeleteEvent(ev.id, ev.title)}
                          className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          title="Excluir evento"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* My Confirmation & Availability Ribbon */}
                <div className="bg-slate-50/70 dark:bg-slate-850/60 px-5 sm:px-6 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Sua Situação:</span>
                    {mySchedule ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-900 dark:text-slate-100 font-bold">
                          {mySchedule.roleName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold text-[11px] border ${
                            mySchedule.status === 'Confirmado'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                              : mySchedule.status === 'Solicitou Troca'
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                              : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                          }`}
                        >
                          {mySchedule.status}
                        </span>
                        {/* Direct Confirm or Swap */}
                        <div className="flex items-center gap-1.5 ml-2">
                          {mySchedule.status !== 'Confirmado' && (
                            <button
                              type="button"
                              onClick={() => handleToggleMyConfirmation(mySchedule, 'Confirmado')}
                              className="px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md font-semibold text-[11px] shadow-xs cursor-pointer"
                            >
                              Confirmar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSwapModalSchedule(mySchedule);
                              setSwapReasonText('');
                            }}
                            className="px-2.5 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded-md font-semibold text-[11px] shadow-xs cursor-pointer"
                          >
                            Pedir Troca
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Não escalado</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleSetAvailability(ev.id, 'Disponível')}
                            className={`px-2.5 py-0.5 rounded-md font-semibold text-[11px] cursor-pointer transition-colors ${
                              myAvailability === 'Disponível'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            Disponível
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetAvailability(ev.id, 'Indisponível')}
                            className={`px-2.5 py-0.5 rounded-md font-semibold text-[11px] cursor-pointer transition-colors ${
                              myAvailability === 'Indisponível'
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            Indisponível
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                    <span className="font-bold text-slate-800 dark:text-slate-200">{eventSchedules.length}</span>{' '}
                    membros escalados
                  </div>
                </div>

                {/* Scheduled Team List */}
                <div className="p-5 sm:p-6 space-y-2">
                  <h4 className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2.5">
                    Equipe Escalada por Função ({eventSchedules.length})
                  </h4>

                  {eventSchedules.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      Nenhum voluntário escalado ainda. Utilize "Escalar Manual".
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {eventSchedules.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-850 flex items-center justify-between gap-2 shadow-2xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                        >
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                              {item.roleName}
                            </span>
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block mt-0.5">
                              {item.memberName}
                            </span>
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                item.status === 'Confirmado'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  : item.status === 'Solicitou Troca'
                                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                  : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                              }`}
                            >
                              {item.status}
                            </span>
                          </div>

                          {canManageSchedules && (
                            <button
                              type="button"
                              onClick={() => handleRemoveScheduleItem(item.id, item.memberName, item.roleName)}
                              className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer transition-colors"
                              title="Remover da escala"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Linked Repertoire / Setlist for this scale */}
                {matchingRepertoire &&
                  (matchingRepertoire.songs || []).filter((s) => s.title && s.title.trim()).length >
                    0 && (
                    <div className="px-5 sm:px-6 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-850/30">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          <Music size={14} className="text-blue-600 dark:text-blue-400" />
                          <span>Repertório: <strong>{matchingRepertoire.title}</strong></span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const validSongs = (matchingRepertoire.songs || []).filter(
                              (s) => s.title && s.title.trim()
                            );
                            setStageSetlistViewer({
                              songs: validSongs,
                              index: 0,
                              title: `${ev.title} - ${matchingRepertoire.title}`,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs shadow-2xs transition-colors self-start cursor-pointer"
                          title="Abrir Setlist no Modo Palco (com Anterior/Próxima e Gestos Swipe)"
                        >
                          <Sun size={13} className="text-slate-950" />
                          <span>Setlist Modo Palco</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(matchingRepertoire.songs || [])
                          .filter((s) => s.title && s.title.trim())
                          .map((s, sIdx, allValid) => (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => {
                                setStageSetlistViewer({
                                  songs: allValid,
                                  index: sIdx,
                                  title: `${ev.title} - ${matchingRepertoire.title}`,
                                });
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-700 rounded-lg text-xs text-slate-800 dark:text-slate-200 font-medium transition-colors cursor-pointer"
                            >
                              <span className="w-4 h-4 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-bold flex items-center justify-center">
                                {sIdx + 1}
                              </span>
                              <span className="font-semibold">{s.title}</span>
                              {s.key && (
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                                  ({s.key})
                                </span>
                              )}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      )}

      {/* Manual Schedule Modal */}
      {scheduleModalOpen && selectedEventForSchedule && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Adicionar Membro à Escala
              </h3>
              <button
                type="button"
                onClick={() => setScheduleModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <button type="button" className="text-blue-500 text-xs font-bold cursor-pointer" onClick={async()=>{
              const month=selectedEventForSchedule.date.slice(0,7)
              const result=await generateScheduleWithAi({
                event:selectedEventForSchedule, approvedMembers:members,availabilities,
                monthSchedules:schedules.filter(s=>events.some(e=>e.id===s.eventId&&e.date.startsWith(month))),
                rolesToFill:[newScheduleRole]
              })
              const match=result.suggestions[0]
              if(match)setNewScheduleMemberId(match.memberId)
              setSuggestion(match?.reason||result.warnings.join(' ')||'Nenhuma sugestão disponível.')
            }}>Sugerir integrante para {newScheduleRole}</button>
            <p role="status" className="text-xs">{suggestion}</p>
            <form onSubmit={handleAddScheduleItem} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Membro Aprovado *
                </label>
                <select
                  value={newScheduleMemberId}
                  onChange={(e) => {setSuggestion('');setNewScheduleMemberId(e.target.value)}}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} ({m.musicalRoles?.join(', ') || 'Sem função reg.'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Função Oficial *
                </label>
                <select
                  value={newScheduleRole}
                  onChange={(e) => {setSuggestion('');setNewScheduleRole(e.target.value)}}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 font-bold"
                >
                  {OFFICIAL_MUSICAL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <RefreshCw size={16} className="text-amber-500" />
              <span>Solicitar Troca de Escala</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Função: <strong>{swapModalSchedule.roleName}</strong>
            </p>

            <form onSubmit={handleConfirmSwapRequest} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Motivo da Solicitação de Troca *
                </label>
                <textarea
                  rows={3}
                  required
                  value={swapReasonText}
                  onChange={(e) => setSwapReasonText(e.target.value)}
                  placeholder="Explique o imprevisto para a coordenação ministerial..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSwapModalSchedule(null)}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!swapReasonText.trim()}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingEvent ? 'Editar Evento' : 'Criar Novo Culto ou Ensaio'}
              </h3>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Título do Evento *
                </label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Ex: Culto de Celebração, Ensaio Geral de Louvor"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Evento *
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as MinistryEvent['type'])}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  >
                    {EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data do Evento *
                  </label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Horário de Início *
                  </label>
                  <input
                    type="time"
                    required
                    value={eventStartTime}
                    onChange={(e) => setEventStartTime(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Horário de Término
                  </label>
                  <input
                    type="time"
                    value={eventEndTime}
                    onChange={(e) => setEventEndTime(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Local *
                </label>
                <input
                  type="text"
                  required
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Ex: Templo Principal, Sala de Ensaio"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Horário de Ensaio / Passagem de Som
                </label>
                <input
                  type="text"
                  value={eventRehearsals}
                  onChange={(e) => setEventRehearsals(e.target.value)}
                  placeholder="Ex: 17:00 (Passagem de Som), 17:30 (Oração)"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observações Gerais da Escala
                </label>
                <textarea
                  rows={2}
                  value={eventNotes}
                  onChange={(e) => setEventNotes(e.target.value)}
                  placeholder="Uniforme, temas, orientações aos voluntários..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  {editingEvent ? 'Salvar Alterações' : 'Criar Evento'}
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
              (r) => r.eventId === printEvent.id || (r.date && r.date === printEvent.date)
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
