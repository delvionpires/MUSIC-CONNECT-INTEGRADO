import React, { useEffect, useState } from 'react';
import {
  Clock,
  Plus,
  Share2,
  Printer,
  Edit2,
  Trash2,
  AlertCircle,
  Filter,
  Calendar,
  MapPin,
  User,
  X,
  Send,
  Eye,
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
import { Announcement, AnnouncementImportance } from '../types';
import {
  formatDatePtBr,
  generateAnnouncementWhatsAppText,
  openWhatsAppShare,
} from '../utils/formatters';



export const AnnouncementsView: React.FC = () => {
  const { user, userProfile, isLeadership } = useAuth();
  const { sendNotification } = useNotifications();

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filterMonth, setFilterMonth] = useState<string>('todos');
  const [filterImportance, setFilterImportance] = useState<string>('todos');

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [referenceMonth, setReferenceMonth] = useState('Novembro/2026');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [importance, setImportance] = useState<AnnouncementImportance>('Normal');
  const [status, setStatus] = useState<'Rascunho' | 'Publicado'>('Publicado');

  // Print state
  const [printAnnouncement, setPrintAnnouncement] = useState<Announcement | null>(null);

  useEffect(() => {
    // If leadership, can view all (including drafts); if regular member, only 'Publicado'
    const q = isLeadership
      ? query(collection(db, 'announcements'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'announcements'),
          where('status', '==', 'Publicado')
        );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Announcement[] = [];
        snapshot.forEach((d) => {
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
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setAnnouncements(list);
        setLoading(false);
      },
      (err) => {
        console.error('Erro ao buscar avisos:', err);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [isLeadership]);

  const handleOpenCreate = () => {
    setEditingAnnouncement(null);
    setTitle('');
    setDescription('');
    const d = new Date();
    const months = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    setReferenceMonth(`${months[d.getMonth()]}/${d.getFullYear()}`);
    setDate('');
    setTime('');
    setLocation('Templo Principal');
    setImportance('Normal');
    setStatus('Publicado');
    setModalOpen(true);
  };

  const handleOpenEdit = (ann: Announcement) => {
    setEditingAnnouncement(ann);
    setTitle(ann.title);
    setDescription(ann.description);
    setReferenceMonth(ann.referenceMonth);
    setDate(ann.date || '');
    setTime(ann.time || '');
    setLocation(ann.location || '');
    setImportance(ann.importance);
    setStatus(ann.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isLeadership) return;

    const payload = {
      title: title.trim(),
      description: description.trim(),
      referenceMonth: referenceMonth.trim(),
      date: date || '',
      time: time || '',
      location: location.trim(),
      authorName: userProfile?.displayName || 'Coordenador(a)',
      importance,
      status,
      updatedAt: serverTimestamp(),
    };

    try {
      if (editingAnnouncement) {
        await updateDoc(doc(db, 'announcements', editingAnnouncement.id), payload);
      } else {
        const docRef = await addDoc(collection(db, 'announcements'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });

        // If published, notify all approved members and trigger push notification if urgent
        if (status === 'Publicado') {
          if (importance === 'Urgente' || importance === 'Importante') {
          }

          const membersSnap = await getDocs(
            query(collection(db, 'users'), where('status', '==', 'aprovado'))
          );
          membersSnap.forEach((mDoc) => {
            if (mDoc.id !== user.uid) {
              sendNotification(
                mDoc.id,
                `Novo Aviso do Ministério: ${title}`,
                description.substring(0, 120) + (description.length > 120 ? '...' : ''),
                'aviso',
                'announcements'
              );
            }
          });
        }
      }
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'announcements');
    }
  };

  const handleDelete = async (annId: string, annTitle: string) => {
    if (!isLeadership) return;
    if (!window.confirm(`Deseja excluir o aviso "${annTitle}"?`)) return;

    try {
      await deleteDoc(doc(db, 'announcements', annId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `announcements/${annId}`);
    }
  };

  // Distinct months for filter
  const allMonths = Array.from(new Set(announcements.map((a) => a.referenceMonth).filter(Boolean)));

  const filteredAnnouncements = announcements.filter((a) => {
    if (filterMonth !== 'todos' && a.referenceMonth !== filterMonth) return false;
    if (filterImportance !== 'todos' && a.importance !== filterImportance) return false;
    return true;
  });

  return (
    <div className="space-y-6 pb-16">
      {/* Clean Printable View */}
      {printAnnouncement && (
        <div className="hidden print:block p-8 bg-white text-black max-w-3xl mx-auto">
          <div className="border-b-2 border-black pb-4 mb-6 text-center">
            <h1 className="text-2xl font-bold uppercase tracking-wider">
              MAVN Music Connect - Comunicado Oficial
            </h1>
            <h2 className="text-xl font-bold mt-2">{printAnnouncement.title}</h2>
            <div className="mt-2 text-sm">
              <span><strong>Mês:</strong> {printAnnouncement.referenceMonth}</span>
              {printAnnouncement.date && <span className="ml-4"><strong>Data:</strong> {formatDatePtBr(printAnnouncement.date)}</span>}
              {printAnnouncement.time && <span className="ml-4"><strong>Horário:</strong> {printAnnouncement.time}</span>}
              {printAnnouncement.location && <span className="ml-4"><strong>Local:</strong> {printAnnouncement.location}</span>}
            </div>
          </div>

          <div className="text-base leading-relaxed whitespace-pre-line mb-8">
            {printAnnouncement.description}
          </div>

          <div className="border-t border-black pt-4 flex justify-between items-center text-xs">
            <span><strong>Responsável:</strong> {printAnnouncement.authorName}</span>
            <span>Impresso em {new Date().toLocaleDateString('pt-BR')}</span>
          </div>
        </div>
      )}

      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/80">
              <Clock size={12} className="text-blue-600 dark:text-blue-400" />
              Mural do Ministério
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500">•</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{filteredAnnouncements.length} comunicados</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-1">
            Agenda e Avisos
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Comunicados ministeriais, convocações de ensaios e orientações oficiais da liderança.
          </p>
        </div>

        {isLeadership && (
          <button
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors self-start cursor-pointer active:scale-[0.98]"
          >
            <Plus size={15} />
            <span>Novo Aviso</span>
          </button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-[#0c1322] rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-3 sm:p-4 shadow-xs flex flex-col sm:flex-row gap-3 print:hidden">
        <div className="flex-1">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
            Mês de Referência
          </label>
          <select
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="w-full text-xs px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
          >
            <option value="todos">Todos os meses</option>
            {allMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:w-56">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
            Nível de Importância
          </label>
          <select
            value={filterImportance}
            onChange={(e) => setFilterImportance(e.target.value)}
            className="w-full text-xs px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
          >
            <option value="todos">Todas as importâncias</option>
            <option value="Urgente">🚨 Urgente</option>
            <option value="Importante">⚠️ Importante</option>
            <option value="Normal">📢 Normal</option>
            <option value="Baixo">ℹ️ Baixo</option>
          </select>
        </div>
      </div>

      {/* Announcements Cards */}
      {loading ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center text-slate-400 dark:text-slate-500">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span className="text-xs font-medium">Carregando comunicados...</span>
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center">
          <Clock size={36} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Nenhum aviso encontrado
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Não há comunicados publicados para os filtros selecionados.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5 print:hidden">
          {filteredAnnouncements.map((ann) => (
            <div
              key={ann.id}
              className={`bg-white dark:bg-[#0c1322] rounded-xl border p-4 sm:p-5 transition-all shadow-xs ${
                ann.importance === 'Urgente'
                  ? 'border-l-4 border-l-rose-500 border-slate-200/80 dark:border-slate-800/80'
                  : ann.importance === 'Importante'
                  ? 'border-l-4 border-l-amber-500 border-slate-200/80 dark:border-slate-800/80'
                  : 'border-slate-200/80 dark:border-slate-800/80'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                        ann.importance === 'Urgente'
                          ? 'bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900'
                          : ann.importance === 'Importante'
                          ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900'
                          : 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900'
                      }`}
                    >
                      {ann.importance}
                    </span>

                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/70 px-2 py-0.5 rounded-md border border-slate-200/60 dark:border-slate-700/60">
                      {ann.referenceMonth}
                    </span>

                    {isLeadership && ann.status === 'Rascunho' && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700">
                        Rascunho
                      </span>
                    )}
                  </div>

                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    {ann.title}
                  </h2>
                </div>

                {/* WhatsApp & Print Actions */}
                <div className="flex items-center gap-1.5 self-start shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const text = generateAnnouncementWhatsAppText(ann);
                      openWhatsAppShare(text);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    title="Compartilhar aviso no WhatsApp"
                  >
                    <Share2 size={13} />
                    <span className="hidden sm:inline">WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPrintAnnouncement(ann);
                      setTimeout(() => window.print(), 200);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    title="Imprimir comunicado"
                  >
                    <Printer size={13} />
                    <span className="hidden sm:inline">Imprimir</span>
                  </button>

                  {isLeadership && (
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(ann)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="Editar aviso"
                    >
                      <Edit2 size={15} />
                    </button>
                  )}

                  {isLeadership && (
                    <button
                      type="button"
                      onClick={() => handleDelete(ann.id, ann.title)}
                      className="p-1.5 text-rose-400 hover:text-rose-600 dark:hover:text-rose-300 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                      title="Excluir aviso"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>

              {/* Description */}
              <p className="mt-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {ann.description}
              </p>

              {/* Footer info: Date, Time, Location, Author */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-slate-500 dark:text-slate-400">
                {ann.date && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={13} className="text-blue-600 dark:text-blue-400" />
                    <span>Data: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{formatDatePtBr(ann.date)}</strong></span>
                  </span>
                )}
                {ann.time && (
                  <span className="inline-flex items-center gap-1">
                    <Clock size={13} className="text-blue-600 dark:text-blue-400" />
                    <span>Horário: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{ann.time}</strong></span>
                  </span>
                )}
                {ann.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={13} className="text-slate-400 dark:text-slate-500" />
                    <span>Local: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{ann.location}</strong></span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 ml-auto">
                  <User size={13} className="text-slate-400 dark:text-slate-500" />
                  <span>Publicado por: <strong className="text-slate-700 dark:text-slate-200">{ann.authorName}</strong></span>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Create or Edit Announcement */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingAnnouncement ? 'Editar Comunicado' : 'Novo Comunicado'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Publique avisos e comunicados importantes para a equipe de louvor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Título do Aviso *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Ensaio Geral com Todos os Músicos"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mês de Referência *
                  </label>
                  <input
                    type="text"
                    required
                    value={referenceMonth}
                    onChange={(e) => setReferenceMonth(e.target.value)}
                    placeholder="Ex: Novembro/2026"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nível de Importância *
                  </label>
                  <select
                    value={importance}
                    onChange={(e) => setImportance(e.target.value as AnnouncementImportance)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Normal">📢 Normal</option>
                    <option value="Importante">⚠️ Importante</option>
                    <option value="Urgente">🚨 Urgente</option>
                    <option value="Baixo">ℹ️ Baixo</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Texto Completo do Aviso *
                </label>
                <textarea
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Orientações detalhadas para o ministério..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data (Opcional)
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Horário (Opcional)
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Local (Opcional)
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Ex: Sala de Música"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Status de Publicação
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'Rascunho' | 'Publicado')}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100"
                >
                  <option value="Publicado">Publicado (Visível para todos os membros)</option>
                  <option value="Rascunho">Rascunho (Visível apenas para Coordenador(a))</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-semibold shadow-xs cursor-pointer active:scale-[0.98]"
                >
                  {editingAnnouncement ? 'Salvar Alterações' : 'Publicar Aviso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
