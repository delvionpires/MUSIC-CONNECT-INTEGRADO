import React, { useEffect, useState } from 'react';
import {
  ListTodo,
  Plus,
  CheckCircle2,
  Clock,
  Calendar,
  User,
  Trash2,
  Edit2,
  X,
  CheckSquare,
  Square,
  AlertCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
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


export const TasksView: React.FC = () => {
  const { user, userProfile, isLeadership } = useAuth();
  const { sendNotification } = useNotifications();

  const [tasks, setTasks] = useState<MinistryTask[]>([]);
  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Status Filter: 'todos' | 'Pendente' | 'Concluída'
  const [filterStatus, setFilterStatus] = useState<string>('todos');

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<MinistryTask | null>(null);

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
            title: data.title,
            eventId: data.eventId,
            eventTitle: data.eventTitle,
            assigneeId: data.assigneeId,
            assigneeName: data.assigneeName,
            status: data.status,
            description: data.description,
            dueDate: data.dueDate,
            createdBy: data.createdBy,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setTasks(list);
        setLoading(false);
      },
      (err) => {
        console.error('Erro ao carregar tarefas:', err);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load events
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
            title: data.title,
            type: data.type,
            date: data.date,
            startTime: data.startTime,
            location: data.location,
            createdBy: data.createdBy,
            createdAt: '',
            updatedAt: '',
          });
        });
        setEvents(list);
        if (list.length > 0 && !selectedEventId) {
          setSelectedEventId(list[0].id);
        }
      },
      (err) => {
        console.error('Erro ao carregar eventos:', err);
      }
    );
    return () => unsubscribe();
  }, [selectedEventId]);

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
            email: data.email,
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

  const handleOpenCreate = () => {
    setEditingTask(null);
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
    setTitle(t.title);
    setSelectedEventId(t.eventId);
    setAssigneeId(t.assigneeId || '');
    setStatus(t.status);
    setDescription(t.description || '');
    setDueDate(t.dueDate || '');
    setModalOpen(true);
  };

  // Toggle Task Status (Leadership or Assignee)
  const handleToggleStatus = async (task: MinistryTask) => {
    const nextStatus = task.status === 'Concluída' ? 'Pendente' : 'Concluída';
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isLeadership) return;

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
      if (editingTask) {
        await updateDoc(doc(db, 'tasks', editingTask.id), payload);

        if (assigneeId && assigneeId !== user.uid) {
          sendNotification(
            assigneeId,
            'Tarefa Atualizada',
            `A tarefa "${title}" associada a "${matchedEvent?.title}" foi atualizada.`,
            'tarefa',
            'tasks'
          );
        }
      } else {
        const docRef = await addDoc(collection(db, 'tasks'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });

        if (assigneeId && assigneeId !== user.uid) {
          sendNotification(
            assigneeId,
            'Nova Tarefa Atribuída a Você',
            `Você recebeu a tarefa "${title}" para o evento "${matchedEvent?.title}".`,
            'tarefa',
            'tasks'
          );
        }
      }
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'tasks');
    }
  };

  const handleDelete = async (taskId: string, taskTitle: string) => {
    if (!isLeadership) return;
    if (!window.confirm(`Excluir a tarefa "${taskTitle}"?`)) return;

    try {
      await deleteDoc(doc(db, 'tasks', taskId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
    }
  };

  const filteredTasks = tasks.filter((t) => {
    if (filterStatus !== 'todos' && t.status !== filterStatus) return false;
    return true;
  });

  return (
    <div className="space-y-6 pb-16">
      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <ListTodo className="text-blue-600 dark:text-blue-400" size={24} />
            <span>Tarefas de Eventos</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Organização de tarefas preparatórias para cultos, ensaios e produções.
          </p>
        </div>

        {isLeadership && (
          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors self-start cursor-pointer"
          >
            <Plus size={15} />
            <span>Nova Tarefa</span>
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit">
        <button
          onClick={() => setFilterStatus('todos')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            filterStatus === 'todos'
              ? 'bg-white dark:bg-[#0c1322] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Todas ({tasks.length})
        </button>
        <button
          onClick={() => setFilterStatus('Pendente')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            filterStatus === 'Pendente'
              ? 'bg-white dark:bg-[#0c1322] text-amber-600 dark:text-amber-400 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Pendentes ({tasks.filter((t) => t.status === 'Pendente').length})
        </button>
        <button
          onClick={() => setFilterStatus('Concluída')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            filterStatus === 'Concluída'
              ? 'bg-white dark:bg-[#0c1322] text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Concluídas ({tasks.filter((t) => t.status === 'Concluída').length})
        </button>
      </div>

      {/* Tasks List */}
      {loading ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center text-slate-400">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando tarefas...</span>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center">
          <ListTodo size={38} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            Nenhuma tarefa cadastrada nesta categoria
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            A coordenação pode distribuir tarefas operacionais para a equipe antes de cada culto.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredTasks.map((task) => {
            const isAssignee = task.assigneeId === user?.uid;
            const canToggle = isLeadership || isAssignee;

            return (
              <div
                key={task.id}
                className={`p-4 bg-white dark:bg-[#0c1322] rounded-xl border transition-all flex items-start justify-between gap-3 ${
                  task.status === 'Concluída'
                    ? 'border-slate-200/60 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-850/30 opacity-75'
                    : 'border-slate-200/80 dark:border-slate-800/80 shadow-2xs hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    disabled={!canToggle}
                    onClick={() => handleToggleStatus(task)}
                    className={`mt-0.5 p-1 rounded-md transition-colors cursor-pointer ${
                      task.status === 'Concluída'
                        ? 'text-emerald-600 dark:text-emerald-400 hover:text-emerald-700'
                        : 'text-slate-300 dark:text-slate-600 hover:text-blue-600'
                    } disabled:cursor-not-allowed`}
                    title={canToggle ? 'Alternar status da tarefa' : 'Apenas o responsável ou liderança pode alterar'}
                  >
                    {task.status === 'Concluída' ? (
                      <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Square size={18} />
                    )}
                  </button>

                  <div className="space-y-1">
                    <h3
                      className={`text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 ${
                        task.status === 'Concluída' ? 'line-through text-slate-400 dark:text-slate-500' : ''
                      }`}
                    >
                      {task.title}
                    </h3>

                    {task.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {task.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      {task.eventTitle && (
                        <span className="flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                          <Calendar size={11} />
                          <span>{task.eventTitle}</span>
                        </span>
                      )}

                      {task.assigneeName ? (
                        <span className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                          <User size={11} />
                          <span>Responsável: <strong>{task.assigneeName}</strong></span>
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Sem responsável atribuído</span>
                      )}

                      {task.dueDate && (
                        <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                          <Clock size={11} />
                          <span>Prazo: {formatDatePtBr(task.dueDate)}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {isLeadership && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(task)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="Editar tarefa"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(task.id, task.title)}
                      className="p-1.5 text-rose-400 hover:text-rose-600 rounded-lg hover:bg-rose-500/10 transition-colors cursor-pointer"
                      title="Excluir tarefa"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create or Edit Task */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl animate-in fade-in zoom-in-95 border border-slate-200/80 dark:border-slate-800/80">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingTask ? 'Editar Tarefa' : 'Nova Tarefa de Evento'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Título da Tarefa *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Trocar cordas do violão, Testar microfones sem fio"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Evento Associado *
                </label>
                <select
                  required
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {formatDatePtBr(ev.date)} - {ev.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Membro Responsável (Opcional)
                </label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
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
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Descrição e Orientações
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Instruções específicas para a execução..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prazo / Data Limite
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'Pendente' | 'Concluída')}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-bold"
                  >
                    <option value="Pendente">Pendente</option>
                    <option value="Concluída">Concluída</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  {editingTask ? 'Salvar Alterações' : 'Criar Tarefa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
