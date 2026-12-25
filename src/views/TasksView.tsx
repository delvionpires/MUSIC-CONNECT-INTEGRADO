import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  ListTodo,
  Plus,
  Search,
  Square,
  Trash2,
  User,
  X,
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
  where,
  serverTimestamp,
} from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { MinistryEvent, MinistryTask, UserProfile } from '../types';
import { formatDatePtBr } from '../utils/formatters';

type StatusFilter = 'todos' | 'Pendente' | 'Concluída';
type UrgencyFilter = 'todos' | 'atrasadas' | 'proximas' | 'futuras' | 'sem-prazo';
type GroupMode = 'urgencia' | 'evento' | 'prazo';

type TaskUrgency =
  | 'concluida'
  | 'atrasada'
  | 'hoje'
  | 'proxima'
  | 'no-prazo'
  | 'sem-prazo';

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDiffDaysFromToday(dueDate?: string): number | null {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  const todayStr = getTodayIsoLocal();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [dy, dm, dd] = dueDate.split('-').map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const dueUtc = Date.UTC(dy, dm - 1, dd);
  return Math.round((dueUtc - todayUtc) / 86400000);
}

function getTaskUrgency(task: MinistryTask): {
  kind: TaskUrgency;
  label: string;
  diffDays: number | null;
  rank: number;
} {
  if (task.status === 'Concluída') {
    return { kind: 'concluida', label: 'Concluída', diffDays: null, rank: 5 };
  }
  const diff = getDiffDaysFromToday(task.dueDate);
  if (diff === null) {
    return { kind: 'sem-prazo', label: 'Sem prazo', diffDays: null, rank: 4 };
  }
  if (diff < 0) {
    const overdueDays = Math.abs(diff);
    return {
      kind: 'atrasada',
      label: overdueDays === 1 ? 'Atrasada (1 dia)' : `Atrasada (${overdueDays} dias)`,
      diffDays: diff,
      rank: 0,
    };
  }
  if (diff === 0) {
    return { kind: 'hoje', label: 'Vence hoje', diffDays: 0, rank: 1 };
  }
  if (diff <= 3) {
    return {
      kind: 'proxima',
      label: diff === 1 ? 'Vence amanhã' : `Vence em ${diff} dias`,
      diffDays: diff,
      rank: 2,
    };
  }
  return {
    kind: 'no-prazo',
    label: `Em ${diff} dias`,
    diffDays: diff,
    rank: 3,
  };
}

function sortTasksByUrgency(a: MinistryTask, b: MinistryTask): number {
  const ua = getTaskUrgency(a);
  const ub = getTaskUrgency(b);
  if (ua.rank !== ub.rank) return ua.rank - ub.rank;
  if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
    return a.dueDate.localeCompare(b.dueDate);
  }
  return (b.createdAt || '').localeCompare(a.createdAt || '');
}

function getUrgencyTextClass(kind: TaskUrgency): string {
  if (kind === 'atrasada') return 'text-rose-700 dark:text-rose-300';
  if (kind === 'hoje' || kind === 'proxima') return 'text-amber-700 dark:text-amber-300';
  if (kind === 'concluida') return 'text-emerald-700 dark:text-emerald-300';
  if (kind === 'no-prazo') return 'text-blue-700 dark:text-cyan-300';
  return 'text-slate-600 dark:text-slate-400';
}

function getUrgencyCardTint(kind: TaskUrgency): string {
  if (kind === 'atrasada') {
    return 'border-rose-300/80 dark:border-rose-800/70 bg-gradient-to-br from-white via-white to-rose-50/65 dark:from-[#0e1930] dark:via-[#0f1d38] dark:to-[#241322]';
  }
  if (kind === 'hoje' || kind === 'proxima') {
    return 'border-amber-300/80 dark:border-amber-800/70 bg-gradient-to-br from-white via-white to-amber-50/65 dark:from-[#0e1930] dark:via-[#0f1d38] dark:to-[#241f14]';
  }
  if (kind === 'concluida') {
    return 'opacity-80 hover:opacity-100';
  }
  return '';
}

export const TasksView: React.FC = () => {
  const { user, isLeadership } = useAuth();
  const { sendNotification } = useNotifications();

  const [tasks, setTasks] = useState<MinistryTask[]>([]);
  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & Organization
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('todos');
  const [filterUrgency, setFilterUrgency] = useState<UrgencyFilter>('todos');
  const [filterEventId, setFilterEventId] = useState<string>('todos');
  const [onlyMine, setOnlyMine] = useState(false);
  const [groupMode, setGroupMode] = useState<GroupMode>('urgencia');

  // Action feedback states
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<MinistryTask | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [selectedEventId, setSelectedEventId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [status, setStatus] = useState<'Pendente' | 'Concluída'>('Pendente');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');

  // Load tasks
  useEffect(() => {
    const q = query(collection(db, 'tasks'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: MinistryTask[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            eventId: data.eventId || '',
            eventTitle: data.eventTitle || '',
            assigneeId: data.assigneeId || '',
            assigneeName: data.assigneeName || '',
            status: data.status === 'Concluída' ? 'Concluída' : 'Pendente',
            description: data.description || '',
            dueDate: data.dueDate || '',
            createdBy: data.createdBy || '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setTasks(list);
        setLoadError(null);
        setLoading(false);
      },
      (err) => {
        console.error('Erro ao carregar tarefas:', err);
        setLoadError('Não foi possível carregar as tarefas no momento.');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load events (stable subscription without tearing down when selectedEventId changes)
  useEffect(() => {
    const q = query(collection(db, 'events'), orderBy('date', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: MinistryEvent[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            type: data.type,
            date: data.date || '',
            startTime: data.startTime || '',
            location: data.location || '',
            createdBy: data.createdBy || '',
            createdAt: '',
            updatedAt: '',
          });
        });
        setEvents(list);
        if (list.length > 0) {
          setSelectedEventId((prev) => prev || list[0].id);
        }
      },
      (err) => {
        console.error('Erro ao carregar eventos:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load approved members
  useEffect(() => {
    const q = query(collection(db, 'users'), where('status', '==', 'aprovado'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: UserProfile[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            uid: d.id,
            email: data.email || '',
            displayName: data.displayName || 'Membro',
            role: data.role,
            status: data.status,
            createdAt: '',
            updatedAt: '',
          });
        });
        setMembers(list);
      },
      (err) => {
        console.error('Erro ao carregar membros:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Escape closes create/edit modal? No — keep form protected against accidental close.
  const handleOpenCreate = () => {
    setEditingTask(null);
    setFormError(null);
    setTitle('');
    setStatus('Pendente');
    setDescription('');
    setDueDate('');
    setAssigneeId('');
    if (events.length > 0) setSelectedEventId(events[0].id);
    setModalOpen(true);
  };

  const handleOpenEdit = (t: MinistryTask) => {
    setEditingTask(t);
    setFormError(null);
    setTitle(t.title);
    setSelectedEventId(t.eventId);
    setAssigneeId(t.assigneeId || '');
    setStatus(t.status);
    setDescription(t.description || '');
    setDueDate(t.dueDate || '');
    setModalOpen(true);
  };

  // Toggle Task Status (Leadership or Assignee — strictly enforced by backend too)
  const handleToggleStatus = async (task: MinistryTask) => {
    const isAssignee = Boolean(user && task.assigneeId === user.uid);
    if (!isLeadership && !isAssignee) return;
    if (togglingId === task.id) return;

    const nextStatus = task.status === 'Concluída' ? 'Pendente' : 'Concluída';
    setActionError(null);
    setTogglingId(task.id);
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o status da tarefa.'
      );
      try {
        handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
      } catch {
        // Error surfaced inline without crashing the screen
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isLeadership || submitting) return;
    if (!selectedEventId) {
      setFormError('Selecione um evento associado para a tarefa.');
      return;
    }

    const matchedEvent = events.find((ev) => ev.id === selectedEventId);
    const matchedAssignee = members.find((m) => m.uid === assigneeId);

    const payload = {
      title: title.trim(),
      eventId: selectedEventId,
      eventTitle: matchedEvent?.title || '',
      assigneeId: assigneeId || '',
      assigneeName: matchedAssignee?.displayName || '',
      status,
      description: description.trim(),
      dueDate: dueDate || '',
      updatedAt: serverTimestamp(),
    };

    try {
      setSubmitting(true);
      setFormError(null);

      if (editingTask) {
        await updateDoc(doc(db, 'tasks', editingTask.id), payload);

        if (assigneeId && assigneeId !== user.uid) {
          sendNotification(
            assigneeId,
            'Tarefa Atualizada',
            `A tarefa "${payload.title}" associada a "${matchedEvent?.title || ''}" foi atualizada.`,
            'tarefa',
            'tasks'
          );
        }
      } else {
        await addDoc(collection(db, 'tasks'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });

        if (assigneeId && assigneeId !== user.uid) {
          sendNotification(
            assigneeId,
            'Nova Tarefa Atribuída a Você',
            `Você recebeu a tarefa "${payload.title}" para o evento "${matchedEvent?.title || ''}".`,
            'tarefa',
            'tasks'
          );
        }
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível salvar a tarefa.'
      );
      try {
        handleFirestoreError(err, OperationType.WRITE, 'tasks');
      } catch {
        // Error surfaced inline without crashing the modal
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (taskId: string, taskTitle: string) => {
    if (!isLeadership) return;
    if (!window.confirm(`Excluir a tarefa "${taskTitle}"?`)) return;

    setActionError(null);
    try {
      await deleteDoc(doc(db, 'tasks', taskId));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Não foi possível excluir a tarefa.'
      );
      try {
        handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
      } catch {
        // Error surfaced inline without crashing the screen
      }
    }
  };

  // Real progress metrics derived strictly from loaded Firestore tasks
  const stats = useMemo(() => {
    let pendentes = 0;
    let concluidas = 0;
    let atrasadas = 0;
    let proximas = 0;
    let minhasPendentes = 0;

    tasks.forEach((t) => {
      const u = getTaskUrgency(t);
      if (t.status === 'Concluída') {
        concluidas += 1;
      } else {
        pendentes += 1;
        if (u.kind === 'atrasada') atrasadas += 1;
        if (u.kind === 'hoje' || u.kind === 'proxima') proximas += 1;
        if (user && t.assigneeId === user.uid) minhasPendentes += 1;
      }
    });

    const total = tasks.length;
    const progressPct = total > 0 ? Math.round((concluidas / total) * 100) : 0;

    return {
      total,
      pendentes,
      concluidas,
      atrasadas,
      proximas,
      minhasPendentes,
      progressPct,
    };
  }, [tasks, user]);

  // Distinct events present on tasks for clean filtering
  const taskEventOptions = useMemo(() => {
    const map = new Map<string, string>();
    tasks.forEach((t) => {
      if (t.eventId) {
        const label =
          t.eventTitle ||
          events.find((e) => e.id === t.eventId)?.title ||
          'Evento vinculado';
        map.set(t.eventId, label);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [tasks, events]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    filterStatus !== 'todos' ||
    filterUrgency !== 'todos' ||
    filterEventId !== 'todos' ||
    onlyMine;

  const handleClearFilters = () => {
    setSearchQuery('');
    setFilterStatus('todos');
    setFilterUrgency('todos');
    setFilterEventId('todos');
    setOnlyMine(false);
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...tasks]
      .filter((t) => {
        if (filterStatus !== 'todos' && t.status !== filterStatus) return false;
        if (filterEventId !== 'todos' && t.eventId !== filterEventId) return false;
        if (onlyMine && (!user || t.assigneeId !== user.uid)) return false;

        if (filterUrgency !== 'todos') {
          const u = getTaskUrgency(t);
          if (filterUrgency === 'atrasadas' && u.kind !== 'atrasada') return false;
          if (filterUrgency === 'proximas' && u.kind !== 'hoje' && u.kind !== 'proxima') {
            return false;
          }
          if (filterUrgency === 'futuras' && u.kind !== 'no-prazo') return false;
          if (filterUrgency === 'sem-prazo' && u.kind !== 'sem-prazo') return false;
        }

        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          (t.description || '').toLowerCase().includes(q) ||
          (t.eventTitle || '').toLowerCase().includes(q) ||
          (t.assigneeName || '').toLowerCase().includes(q)
        );
      })
      .sort(sortTasksByUrgency);
  }, [tasks, searchQuery, filterStatus, filterUrgency, filterEventId, onlyMine, user]);

  // Grouped by urgency/status sections
  const urgencySections = useMemo(() => {
    const overdue: MinistryTask[] = [];
    const dueSoon: MinistryTask[] = [];
    const otherPending: MinistryTask[] = [];
    const done: MinistryTask[] = [];

    filteredTasks.forEach((t) => {
      const u = getTaskUrgency(t);
      if (u.kind === 'atrasada') overdue.push(t);
      else if (u.kind === 'hoje' || u.kind === 'proxima') dueSoon.push(t);
      else if (u.kind === 'concluida') done.push(t);
      else otherPending.push(t);
    });

    return [
      {
        id: 'atrasadas',
        kicker: 'Atenção imediata',
        title: 'Atrasadas',
        items: overdue,
        accentClass: 'text-rose-700 dark:text-rose-300',
      },
      {
        id: 'proximas',
        kicker: 'Vencimento em até 3 dias',
        title: 'Próximas do vencimento',
        items: dueSoon,
        accentClass: 'text-amber-700 dark:text-amber-300',
      },
      {
        id: 'pendentes',
        kicker: 'Checklist em andamento',
        title: 'Demais pendentes',
        items: otherPending,
        accentClass: 'text-blue-700 dark:text-cyan-300',
      },
      {
        id: 'concluidas',
        kicker: 'Entregas finalizadas',
        title: 'Concluídas',
        items: done,
        accentClass: 'text-emerald-700 dark:text-emerald-300',
      },
    ].filter((s) => s.items.length > 0);
  }, [filteredTasks]);

  // Grouped by event
  const eventSections = useMemo(() => {
    const map = new Map<string, { key: string; label: string; items: MinistryTask[] }>();
    filteredTasks.forEach((t) => {
      const key = t.eventId || 'sem-evento';
      const label =
        t.eventTitle ||
        events.find((e) => e.id === t.eventId)?.title ||
        'Sem evento vinculado';
      const current = map.get(key) || { key, label, items: [] };
      current.items.push(t);
      map.set(key, current);
    });
    return Array.from(map.values()).map((group) => {
      const doneCount = group.items.filter((i) => i.status === 'Concluída').length;
      return {
        ...group,
        doneCount,
        totalCount: group.items.length,
      };
    });
  }, [filteredTasks, events]);

  const handleQuickMetricFilter = (target: 'pendentes' | 'atrasadas' | 'proximas' | 'concluidas') => {
    setOnlyMine(false);
    setFilterEventId('todos');
    if (target === 'pendentes') {
      setFilterStatus('Pendente');
      setFilterUrgency('todos');
    } else if (target === 'concluidas') {
      setFilterStatus('Concluída');
      setFilterUrgency('todos');
    } else if (target === 'atrasadas') {
      setFilterStatus('Pendente');
      setFilterUrgency('atrasadas');
    } else {
      setFilterStatus('Pendente');
      setFilterUrgency('proximas');
    }
  };

  const renderTaskCard = (task: MinistryTask) => {
    const isAssignee = Boolean(user && task.assigneeId === user.uid);
    const canToggle = isLeadership || isAssignee;
    const isDone = task.status === 'Concluída';
    const isToggling = togglingId === task.id;
    const urgency = getTaskUrgency(task);

    return (
      <article
        key={task.id}
        className={`dashboard-media-card p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0 ${getUrgencyCardTint(
          urgency.kind
        )}`}
      >
        <div className="space-y-2.5 min-w-0">
          {/* Top metadata row (zero pills; leadership actions right-aligned so titles stay wide at 320px) */}
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0 pt-0.5">
              <span
                className={`inline-flex items-center gap-1 font-bold ${getUrgencyTextClass(
                  urgency.kind
                )}`}
              >
                {(urgency.kind === 'atrasada' ||
                  urgency.kind === 'hoje' ||
                  urgency.kind === 'proxima') && (
                  <AlertTriangle size={12} aria-hidden="true" className="shrink-0" />
                )}
                {urgency.kind === 'concluida' && (
                  <CheckCircle2 size={12} aria-hidden="true" className="shrink-0" />
                )}
                <span>{urgency.label}</span>
              </span>

              {isAssignee && !isDone && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-blue-700 dark:text-cyan-300">
                    Sua tarefa
                  </span>
                </>
              )}
            </div>

            {isLeadership && (
              <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(task)}
                  aria-label={`Editar ${task.title}`}
                  title="Editar tarefa"
                  className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] text-slate-400 hover:text-blue-600 dark:hover:text-cyan-300 hover:bg-blue-500/10 rounded-lg transition-colors cursor-pointer"
                >
                  <Edit2 size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(task.id, task.title)}
                  aria-label={`Excluir ${task.title}`}
                  title="Excluir tarefa"
                  className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            )}
          </div>

          {/* Checklist toggle + Title + Description */}
          <div className="flex items-start gap-2.5 min-w-0">
            <button
              type="button"
              disabled={!canToggle || isToggling}
              onClick={() => handleToggleStatus(task)}
              aria-pressed={isDone}
              aria-label={
                isDone
                  ? `Reabrir tarefa ${task.title}`
                  : `Concluir tarefa ${task.title}`
              }
              title={
                canToggle
                  ? isDone
                    ? 'Marcar como pendente'
                    : 'Marcar como concluída'
                  : 'Apenas o responsável ou a liderança pode alterar'
              }
              className={`inline-flex items-center justify-center w-9 h-9 -ml-1.5 -mt-1 rounded-xl shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isDone
                  ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                  : 'text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-cyan-300 hover:bg-blue-500/10'
              }`}
            >
              {isDone ? (
                <CheckCircle2 size={20} aria-hidden="true" />
              ) : (
                <Square size={20} aria-hidden="true" />
              )}
            </button>

            <div className="min-w-0 flex-1 space-y-1">
              <h3
                className={`text-sm sm:text-base font-extrabold tracking-tight leading-snug break-words ${
                  isDone
                    ? 'line-through text-slate-500 dark:text-slate-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {task.title}
              </h3>

              {task.description && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">
                  {task.description}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Clean hairline footer with event, assignee & due date */}
        <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
          {task.eventTitle && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-cyan-300 break-words">
              <Calendar size={12} className="shrink-0" aria-hidden="true" />
              <span>{task.eventTitle}</span>
            </span>
          )}

          {task.assigneeName ? (
            <span className="inline-flex items-center gap-1.5 break-words">
              <User size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
              <span>{task.assigneeName}</span>
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400 italic">
              Sem responsável
            </span>
          )}

          {task.dueDate && (
            <span
              className={`inline-flex items-center gap-1.5 tabular-nums font-medium ${getUrgencyTextClass(
                urgency.kind
              )}`}
            >
              <Clock size={12} className="shrink-0" aria-hidden="true" />
              <span>{formatDatePtBr(task.dueDate)}</span>
            </span>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16">
      {/* 1. CABEÇALHO */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="dashboard-section-label">Checklist ministerial</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 text-balance">
            Tarefas e Checklist
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
            Organização de entregas preparatórias para cultos, ensaios e produções da equipe.
          </p>
        </div>

        {isLeadership && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={16} aria-hidden="true" />
            <span>Nova Tarefa</span>
          </button>
        )}
      </header>

      {/* Inline errors */}
      {(loadError || actionError) && (
        <div
          role="alert"
          className="dashboard-surface px-4 py-3 border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3"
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

      {/* Loading State */}
      {loading ? (
        <div className="dashboard-surface p-10 sm:p-12 text-center text-xs text-slate-600 dark:text-slate-300">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando tarefas...</span>
        </div>
      ) : tasks.length === 0 ? (
        <div className="dashboard-surface p-8 sm:p-12 text-center space-y-2.5">
          <ListTodo
            size={36}
            className="text-slate-400 dark:text-slate-500 mx-auto"
            aria-hidden="true"
          />
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Nenhuma tarefa cadastrada ainda
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            A coordenação pode distribuir tarefas e itens de checklist operacionais para a equipe antes de cada culto ou ensaio.
          </p>
          {isLeadership && (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={15} aria-hidden="true" />
                <span>Criar primeira tarefa</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {/* 2. PROGRESSO GERAL (SOMENTE DADOS REAIS) */}
          <section
            aria-label="Progresso das tarefas"
            className="dashboard-spotlight p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div className="min-w-0">
                <p className="dashboard-section-label">Progresso geral</p>
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {stats.concluidas} de {stats.total}{' '}
                  {stats.total === 1 ? 'tarefa concluída' : 'tarefas concluídas'}
                </h2>
              </div>
              <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-blue-700 dark:text-cyan-300 tabular-nums shrink-0">
                {stats.progressPct}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={stats.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Percentual de tarefas concluídas"
              className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-[#162647] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-transform duration-300 origin-left"
                style={{ transform: `scaleX(${stats.progressPct / 100})` }}
              />
            </div>

            {/* Interactive summary counters (single elevation, hairline divided) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleQuickMetricFilter('pendentes')}
                className="text-left p-2.5 sm:p-3 rounded-xl hover:bg-blue-500/8 dark:hover:bg-sky-500/10 transition-colors cursor-pointer min-w-0"
              >
                <span className="block text-xs text-slate-600 dark:text-slate-300 font-medium">
                  Pendentes
                </span>
                <span className="block text-xl font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {stats.pendentes}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickMetricFilter('atrasadas')}
                className="text-left p-2.5 sm:p-3 rounded-xl hover:bg-rose-500/8 transition-colors cursor-pointer min-w-0"
              >
                <span className="block text-xs text-slate-600 dark:text-slate-300 font-medium">
                  Atrasadas
                </span>
                <span
                  className={`block text-xl font-extrabold tabular-nums mt-0.5 ${
                    stats.atrasadas > 0
                      ? 'text-rose-700 dark:text-rose-300'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {stats.atrasadas}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickMetricFilter('proximas')}
                className="text-left p-2.5 sm:p-3 rounded-xl hover:bg-amber-500/8 transition-colors cursor-pointer min-w-0"
              >
                <span className="block text-xs text-slate-600 dark:text-slate-300 font-medium">
                  Próximas (3d)
                </span>
                <span
                  className={`block text-xl font-extrabold tabular-nums mt-0.5 ${
                    stats.proximas > 0
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {stats.proximas}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleQuickMetricFilter('concluidas')}
                className="text-left p-2.5 sm:p-3 rounded-xl hover:bg-emerald-500/8 transition-colors cursor-pointer min-w-0"
              >
                <span className="block text-xs text-slate-600 dark:text-slate-300 font-medium">
                  Concluídas
                </span>
                <span className="block text-xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {stats.concluidas}
                </span>
              </button>
            </div>

            {stats.minhasPendentes > 0 && (
              <div className="pt-3 border-t border-slate-200/70 dark:border-[#1f2e4a] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-slate-200">
                  Você tem{' '}
                  <strong className="tabular-nums text-slate-900 dark:text-white">
                    {stats.minhasPendentes}
                  </strong>{' '}
                  {stats.minhasPendentes === 1
                    ? 'tarefa pendente atribuída a você.'
                    : 'tarefas pendentes atribuídas a você.'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOnlyMine(true);
                    setFilterStatus('Pendente');
                    setFilterUrgency('todos');
                  }}
                  className="font-bold text-blue-700 dark:text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Ver minhas tarefas
                </button>
              </div>
            )}
          </section>

          {/* 3. BUSCA, FILTROS E ORGANIZAÇÃO */}
          <section
            aria-label="Busca e filtros de tarefas"
            className="dashboard-surface p-3.5 sm:p-4 space-y-3"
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
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por título, descrição, evento ou responsável..."
                  aria-label="Buscar tarefas"
                  className="w-full min-w-0 min-h-[42px] pl-10 pr-9 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:flex lg:items-center gap-2.5 lg:shrink-0">
                <select
                  value={filterUrgency}
                  onChange={(e) => setFilterUrgency(e.target.value as UrgencyFilter)}
                  aria-label="Filtrar por prazo"
                  className="w-full lg:w-44 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                >
                  <option value="todos">Todos os prazos</option>
                  <option value="atrasadas">Atrasadas</option>
                  <option value="proximas">Próximas (3 dias)</option>
                  <option value="futuras">No prazo (&gt; 3 dias)</option>
                  <option value="sem-prazo">Sem prazo</option>
                </select>

                <select
                  value={filterEventId}
                  onChange={(e) => setFilterEventId(e.target.value)}
                  aria-label="Filtrar por evento"
                  className="w-full lg:w-48 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                >
                  <option value="todos">Todos os eventos</option>
                  {taskEventOptions.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>

                <select
                  value={groupMode}
                  onChange={(e) => setGroupMode(e.target.value as GroupMode)}
                  aria-label="Organizar tarefas"
                  className="w-full min-[420px]:col-span-2 lg:col-span-1 lg:w-44 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                >
                  <option value="urgencia">Organizar: Status e prazo</option>
                  <option value="evento">Agrupar: Por evento</option>
                  <option value="prazo">Lista: Por vencimento</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1f2e4a]">
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div
                  role="group"
                  aria-label="Filtrar por status"
                  className="flex flex-wrap sm:inline-flex gap-1 p-1 bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl w-full sm:w-auto"
                >
                  {(
                    [
                      { id: 'todos', label: 'Todas', count: stats.total },
                      { id: 'Pendente', label: 'Pendentes', count: stats.pendentes },
                      { id: 'Concluída', label: 'Concluídas', count: stats.concluidas },
                    ] as const
                  ).map((opt) => {
                    const active = filterStatus === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFilterStatus(opt.id)}
                        className={`flex-auto sm:flex-initial min-w-0 min-h-[38px] px-2 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <span>{opt.label}</span>{' '}
                        <span
                          className={`tabular-nums ${active ? 'text-cyan-100' : 'opacity-70'}`}
                        >
                          ({opt.count})
                        </span>
                      </button>
                    );
                  })}
                </div>

                {user && (
                  <button
                    type="button"
                    aria-pressed={onlyMine}
                    onClick={() => setOnlyMine((prev) => !prev)}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer border ${
                      onlyMine
                        ? 'bg-blue-600/12 text-blue-700 dark:text-cyan-300 border-blue-500/35'
                        : 'bg-white dark:bg-[#080f20] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#1f2e4a] hover:bg-slate-50 dark:hover:bg-[#142340]'
                    }`}
                  >
                    <User size={13} aria-hidden="true" />
                    <span>Minhas tarefas</span>
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between w-full sm:w-auto gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span className="tabular-nums">
                  {filteredTasks.length}{' '}
                  {filteredTasks.length === 1 ? 'tarefa' : 'tarefas'}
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

          {/* 4. LISTA / GRUPOS DE TAREFAS */}
          {filteredTasks.length === 0 ? (
            <div className="dashboard-surface p-8 sm:p-10 text-center space-y-2">
              <Search
                size={28}
                className="text-slate-400 dark:text-slate-500 mx-auto"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Nenhuma tarefa encontrada
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
                Ajuste a busca ou limpe os filtros para visualizar todas as tarefas do checklist.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  Limpar filtros
                </button>
              </div>
            </div>
          ) : groupMode === 'urgencia' ? (
            <div className="space-y-6">
              {urgencySections.map((section) => (
                <section key={section.id} className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2 border-b border-slate-200/80 dark:border-[#1f2e4a] pb-2">
                    <div className="min-w-0">
                      <p className={`text-xs font-bold ${section.accentClass}`}>
                        {section.kicker}
                      </p>
                      <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                        {section.title}
                      </h2>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {section.items.length}{' '}
                      {section.items.length === 1 ? 'item' : 'itens'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                    {section.items.map(renderTaskCard)}
                  </div>
                </section>
              ))}
            </div>
          ) : groupMode === 'evento' ? (
            <div className="space-y-6">
              {eventSections.map((group) => (
                <section key={group.key} className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200/80 dark:border-[#1f2e4a] pb-2">
                    <h2 className="dashboard-heading text-slate-900 dark:text-white break-words">
                      {group.label}
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {group.doneCount}/{group.totalCount} concluídas
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                    {group.items.map(renderTaskCard)}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {filteredTasks.map(renderTaskCard)}
            </div>
          )}
        </div>
      )}

      {/* Modal: Create or Edit Task */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-form-title"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 dark:border-[#1f2e4a] max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <h3
                id="task-form-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white"
              >
                {editingTask ? 'Editar Tarefa' : 'Nova Tarefa de Evento'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar formulário"
                className="text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white p-1 -mr-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-3 px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Título da Tarefa *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Trocar cordas do violão, Testar microfones sem fio"
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Evento Associado *
                </label>
                {events.length === 0 ? (
                  <p className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs">
                    Cadastre um evento em Escalas e Cultos antes de vincular uma nova tarefa.
                  </p>
                ) : (
                  <select
                    required
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  >
                    {editingTask &&
                      selectedEventId &&
                      !events.some((ev) => ev.id === selectedEventId) && (
                        <option value={selectedEventId}>
                          {editingTask.eventTitle || 'Evento vinculado'}
                        </option>
                      )}
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {formatDatePtBr(ev.date)} - {ev.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Membro Responsável (Opcional)
                </label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                >
                  <option value="">(Nenhum responsável atribuído)</option>
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} ({m.email})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Descrição e Orientações
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Instruções específicas para a execução..."
                  className="w-full min-w-0 px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 text-xs sm:text-sm leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Prazo / Data Limite
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'Pendente' | 'Concluída')}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-semibold"
                  >
                    <option value="Pendente">Pendente</option>
                    <option value="Concluída">Concluída</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#142340] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || events.length === 0}
                  className="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Salvando...'
                    : editingTask
                    ? 'Salvar Alterações'
                    : 'Criar Tarefa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
