import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Clock,
  Edit2,
  FileText,
  MapPin,
  Megaphone,
  Minus,
  Plus,
  Printer,
  Search,
  Share2,
  Trash2,
  X,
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

type PriorityFilter = 'todos' | AnnouncementImportance;
type StatusFilter = 'todos' | 'Publicado' | 'Rascunho';
type GroupMode = 'prioridade' | 'mes';
type FontScale = 'normal' | 'large' | 'xlarge';

const PRIORITY_ORDER: Record<AnnouncementImportance, number> = {
  Urgente: 0,
  Importante: 1,
  Normal: 2,
  Baixo: 3,
};

const PRIORITY_OPTIONS: AnnouncementImportance[] = [
  'Urgente',
  'Importante',
  'Normal',
  'Baixo',
];

const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function getDefaultReferenceMonth(): string {
  const d = new Date();
  return `${MONTHS_PT[d.getMonth()]}/${d.getFullYear()}`;
}

function getAnnouncementSortTime(ann: Announcement): number {
  const ts = ann.createdAt || ann.updatedAt || '';
  const parsed = ts ? Date.parse(ts) : NaN;
  if (!Number.isNaN(parsed)) return parsed;
  if (ann.date) {
    const dateParsed = Date.parse(`${ann.date}T00:00:00`);
    if (!Number.isNaN(dateParsed)) return dateParsed;
  }
  return 0;
}

function sortByPriorityAndRecency(a: Announcement, b: Announcement): number {
  const pa = PRIORITY_ORDER[a.importance] ?? 9;
  const pb = PRIORITY_ORDER[b.importance] ?? 9;
  if (pa !== pb) return pa - pb;
  return getAnnouncementSortTime(b) - getAnnouncementSortTime(a);
}

function getPriorityTextClass(importance: AnnouncementImportance): string {
  if (importance === 'Urgente') {
    return 'text-rose-700 dark:text-rose-300';
  }
  if (importance === 'Importante') {
    return 'text-amber-700 dark:text-amber-300';
  }
  if (importance === 'Baixo') {
    return 'text-slate-600 dark:text-slate-400';
  }
  return 'text-blue-700 dark:text-cyan-300';
}

function getPrioritySurfaceTint(importance: AnnouncementImportance): string {
  if (importance === 'Urgente') {
    return 'border-rose-300/80 dark:border-rose-800/70 bg-gradient-to-br from-white via-white to-rose-50/70 dark:from-[#0e1930] dark:via-[#0f1d38] dark:to-[#241322]';
  }
  if (importance === 'Importante') {
    return 'border-amber-300/80 dark:border-amber-800/70 bg-gradient-to-br from-white via-white to-amber-50/70 dark:from-[#0e1930] dark:via-[#0f1d38] dark:to-[#241f14]';
  }
  return '';
}

function getPriorityIcon(importance: AnnouncementImportance) {
  if (importance === 'Urgente' || importance === 'Importante') {
    return <AlertTriangle size={13} aria-hidden="true" className="shrink-0" />;
  }
  if (importance === 'Baixo') {
    return <FileText size={13} aria-hidden="true" className="shrink-0" />;
  }
  return <Megaphone size={13} aria-hidden="true" className="shrink-0" />;
}

function formatPublishedTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function getMonthRank(monthLabel: string): number {
  const [name, yearStr] = monthLabel.split('/');
  const year = parseInt(yearStr || '', 10);
  const idx = MONTHS_PT.findIndex((m) => m.toLowerCase() === (name || '').trim().toLowerCase());
  if (!Number.isNaN(year) && idx >= 0) {
    return year * 12 + idx;
  }
  return -1;
}

export const AnnouncementsView: React.FC = () => {
  const { user, userProfile, isLeadership } = useAuth();
  const { sendNotification } = useNotifications();

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & organization
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMonth, setFilterMonth] = useState<string>('todos');
  const [filterImportance, setFilterImportance] = useState<PriorityFilter>('todos');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('todos');
  const [groupMode, setGroupMode] = useState<GroupMode>('prioridade');

  // Reader modal state
  const [readingId, setReadingId] = useState<string | null>(null);
  const [fontScale, setFontScale] = useState<FontScale>('normal');

  // Create/Edit modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [referenceMonth, setReferenceMonth] = useState(() => getDefaultReferenceMonth());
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
      : query(collection(db, 'announcements'), where('status', '==', 'Publicado'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Announcement[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            description: data.description || '',
            referenceMonth: data.referenceMonth || '',
            date: data.date || '',
            time: data.time || '',
            location: data.location || '',
            authorName: data.authorName || '',
            importance: (data.importance as AnnouncementImportance) || 'Normal',
            status: data.status === 'Rascunho' ? 'Rascunho' : 'Publicado',
            createdBy: data.createdBy || '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setAnnouncements(list);
        setLoadError(null);
        setLoading(false);
      },
      (err) => {
        console.error('Erro ao buscar avisos:', err);
        setLoadError('Não foi possível carregar os comunicados no momento.');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [isLeadership]);

  // Escape closes reader modal cleanly (never closes create/edit form to avoid losing drafted text)
  useEffect(() => {
    if (!readingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReadingId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readingId]);

  const handleOpenCreate = () => {
    setEditingAnnouncement(null);
    setFormError(null);
    setTitle('');
    setDescription('');
    setReferenceMonth(getDefaultReferenceMonth());
    setDate('');
    setTime('');
    setLocation('Templo Principal');
    setImportance('Normal');
    setStatus('Publicado');
    setModalOpen(true);
  };

  const handleOpenEdit = (ann: Announcement) => {
    setEditingAnnouncement(ann);
    setFormError(null);
    setTitle(ann.title);
    setDescription(ann.description);
    setReferenceMonth(ann.referenceMonth || getDefaultReferenceMonth());
    setDate(ann.date || '');
    setTime(ann.time || '');
    setLocation(ann.location || '');
    setImportance(ann.importance);
    setStatus(ann.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isLeadership || submitting) return;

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
      setSubmitting(true);
      setFormError(null);

      if (editingAnnouncement) {
        await updateDoc(doc(db, 'announcements', editingAnnouncement.id), payload);
      } else {
        await addDoc(collection(db, 'announcements'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });

        // If published, notify all approved members
        if (status === 'Publicado') {
          const membersSnap = await getDocs(
            query(collection(db, 'users'), where('status', '==', 'aprovado'))
          );
          membersSnap.forEach((mDoc) => {
            if (mDoc.id !== user.uid) {
              sendNotification(
                mDoc.id,
                `Novo Aviso do Ministério: ${payload.title}`,
                payload.description.substring(0, 120) +
                  (payload.description.length > 120 ? '...' : ''),
                'aviso',
                'announcements'
              );
            }
          });
        }
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível salvar o comunicado.'
      );
      try {
        handleFirestoreError(err, OperationType.WRITE, 'announcements');
      } catch {
        // Error surfaced inline without crashing the modal
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (annId: string, annTitle: string) => {
    if (!isLeadership) return;
    if (!window.confirm(`Deseja excluir o aviso "${annTitle}"?`)) return;

    try {
      await deleteDoc(doc(db, 'announcements', annId));
      if (readingId === annId) setReadingId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `announcements/${annId}`);
    }
  };

  const handlePrint = (ann: Announcement) => {
    setPrintAnnouncement(ann);
    setTimeout(() => window.print(), 200);
  };

  const handleShareWhatsApp = (ann: Announcement) => {
    const text = generateAnnouncementWhatsAppText(ann);
    openWhatsAppShare(text);
  };

  const sortedAnnouncements = useMemo(
    () => [...announcements].sort(sortByPriorityAndRecency),
    [announcements]
  );

  // Distinct months for filter, sorted newest first when formatted as "Mês/YYYY"
  const allMonths = useMemo(() => {
    const set = new Set(announcements.map((a) => a.referenceMonth).filter(Boolean));
    return Array.from(set).sort((a, b) => {
      const ra = getMonthRank(a);
      const rb = getMonthRank(b);
      if (ra !== -1 && rb !== -1 && ra !== rb) return rb - ra;
      return b.localeCompare(a, 'pt-BR');
    });
  }, [announcements]);

  const countsByPriority = useMemo(() => {
    const base = announcements.filter((a) => {
      if (isLeadership && filterStatus !== 'todos' && a.status !== filterStatus) return false;
      if (filterMonth !== 'todos' && a.referenceMonth !== filterMonth) return false;
      return true;
    });
    const map: Record<PriorityFilter, number> = {
      todos: base.length,
      Urgente: 0,
      Importante: 0,
      Normal: 0,
      Baixo: 0,
    };
    base.forEach((a) => {
      if (map[a.importance] !== undefined) {
        map[a.importance] += 1;
      }
    });
    return map;
  }, [announcements, filterMonth, filterStatus, isLeadership]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    filterMonth !== 'todos' ||
    filterImportance !== 'todos' ||
    (isLeadership && filterStatus !== 'todos');

  const handleClearFilters = () => {
    setSearchQuery('');
    setFilterMonth('todos');
    setFilterImportance('todos');
    setFilterStatus('todos');
  };

  const filteredAnnouncements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedAnnouncements.filter((a) => {
      if (isLeadership && filterStatus !== 'todos' && a.status !== filterStatus) return false;
      if (filterMonth !== 'todos' && a.referenceMonth !== filterMonth) return false;
      if (filterImportance !== 'todos' && a.importance !== filterImportance) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.authorName.toLowerCase().includes(q) ||
        (a.location || '').toLowerCase().includes(q) ||
        (a.referenceMonth || '').toLowerCase().includes(q)
      );
    });
  }, [sortedAnnouncements, searchQuery, filterMonth, filterImportance, filterStatus, isLeadership]);

  // Spotlight: highest-priority most recent published announcement (when browsing unfiltered)
  const featuredAnnouncement = useMemo(() => {
    if (hasActiveFilters) return null;
    const published = sortedAnnouncements.filter((a) => a.status === 'Publicado');
    return published[0] || null;
  }, [sortedAnnouncements, hasActiveFilters]);

  const draftAnnouncements = useMemo(() => {
    if (!isLeadership || hasActiveFilters) return [];
    return sortedAnnouncements.filter((a) => a.status === 'Rascunho');
  }, [sortedAnnouncements, isLeadership, hasActiveFilters]);

  const mainList = useMemo(() => {
    if (hasActiveFilters) return filteredAnnouncements;
    return filteredAnnouncements.filter((a) => {
      if (featuredAnnouncement && a.id === featuredAnnouncement.id) return false;
      if (isLeadership && a.status === 'Rascunho') return false;
      return true;
    });
  }, [filteredAnnouncements, featuredAnnouncement, hasActiveFilters, isLeadership]);

  const groupedByMonth = useMemo(() => {
    const map = new Map<string, Announcement[]>();
    mainList.forEach((ann) => {
      const key = ann.referenceMonth || 'Sem mês definido';
      const current = map.get(key) || [];
      current.push(ann);
      map.set(key, current);
    });
    return Array.from(map.entries()).sort(([a], [b]) => {
      const ra = getMonthRank(a);
      const rb = getMonthRank(b);
      if (ra !== -1 && rb !== -1 && ra !== rb) return rb - ra;
      return b.localeCompare(a, 'pt-BR');
    });
  }, [mainList]);

  const readingAnnouncement = useMemo(
    () => announcements.find((a) => a.id === readingId) || null,
    [announcements, readingId]
  );

  const readingBodyClass =
    fontScale === 'xlarge'
      ? 'text-lg sm:text-xl leading-[1.8]'
      : fontScale === 'large'
      ? 'text-base sm:text-lg leading-[1.78]'
      : 'text-sm sm:text-base leading-[1.75]';

  const renderCard = (ann: Announcement) => {
    const isPriorityHighlight = ann.importance === 'Urgente' || ann.importance === 'Importante';
    const publishedLabel = formatPublishedTimestamp(ann.createdAt);

    return (
      <article
        key={ann.id}
        className={`dashboard-media-card p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-w-0 ${
          isPriorityHighlight ? getPrioritySurfaceTint(ann.importance) : ''
        }`}
      >
        <div className="space-y-2.5 min-w-0">
          {/* Top metadata row (zero pills, leadership controls right-aligned) */}
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0 pt-0.5">
              <span
                className={`inline-flex items-center gap-1 font-bold ${getPriorityTextClass(
                  ann.importance
                )}`}
              >
                {getPriorityIcon(ann.importance)}
                <span>{ann.importance}</span>
              </span>

              {ann.referenceMonth && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 font-medium break-words">
                    {ann.referenceMonth}
                  </span>
                </>
              )}

              {isLeadership && ann.status === 'Rascunho' && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    Rascunho
                  </span>
                </>
              )}
            </div>

            {isLeadership && (
              <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(ann)}
                  aria-label={`Editar ${ann.title}`}
                  title="Editar aviso"
                  className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] text-slate-400 hover:text-blue-600 dark:hover:text-cyan-300 hover:bg-blue-500/10 rounded-lg transition-colors cursor-pointer"
                >
                  <Edit2 size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(ann.id, ann.title)}
                  aria-label={`Excluir ${ann.title}`}
                  title="Excluir aviso"
                  className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setReadingId(ann.id)}
            className="text-left text-base sm:text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-cyan-300 leading-snug break-words text-balance cursor-pointer block w-full"
          >
            {ann.title}
          </button>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 break-words">
            {ann.description}
          </p>

          {/* Unboxed detail metadata */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
            {ann.date && (
              <span className="inline-flex items-center gap-1 tabular-nums text-slate-700 dark:text-slate-200 font-medium">
                <Calendar size={12} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
                <span>{formatDatePtBr(ann.date)}</span>
              </span>
            )}
            {ann.time && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock size={12} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
                <span>{ann.time}</span>
              </span>
            )}
            {ann.location && (
              <span className="inline-flex items-center gap-1 break-words">
                <MapPin size={12} className="shrink-0 opacity-75" aria-hidden="true" />
                <span>{ann.location}</span>
              </span>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="break-words">
              Por <strong className="text-slate-700 dark:text-slate-200 font-semibold">{ann.authorName}</strong>
            </span>
            {publishedLabel && <span className="tabular-nums shrink-0">{publishedLabel}</span>}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setReadingId(ann.id)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600/10 hover:bg-blue-600/18 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-blue-700 dark:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText size={14} aria-hidden="true" />
              <span>Ler comunicado</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleShareWhatsApp(ann)}
                aria-label={`Compartilhar ${ann.title} no WhatsApp`}
                title="Compartilhar aviso no WhatsApp"
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 py-1.5 bg-emerald-600/10 hover:bg-emerald-600/18 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Share2 size={13} aria-hidden="true" />
                <span className="hidden min-[400px]:inline">WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => handlePrint(ann)}
                aria-label={`Imprimir ${ann.title}`}
                title="Imprimir comunicado"
                className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] bg-slate-100 dark:bg-[#142340] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#1b2f56] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                <Printer size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16">
      {/* Clean Printable View with official MUSIC CONNECT logo */}
      {printAnnouncement && (
        <div className="hidden print:block p-8 bg-white text-black max-w-3xl mx-auto">
          <div className="border-b-2 border-black pb-4 mb-6 text-center space-y-2">
            <img
              src="/assets/music-connect-logo-light.png"
              alt="MUSIC CONNECT"
              className="h-12 w-auto mx-auto object-contain"
            />
            <p className="text-xs font-semibold tracking-wide text-neutral-700">
              Comunicado Oficial
            </p>
            <h2 className="text-xl font-bold mt-2">{printAnnouncement.title}</h2>
            <div className="mt-2 text-sm flex flex-wrap justify-center gap-x-4 gap-y-1">
              <span>
                <strong>Prioridade:</strong> {printAnnouncement.importance}
              </span>
              {printAnnouncement.referenceMonth && (
                <span>
                  <strong>Mês:</strong> {printAnnouncement.referenceMonth}
                </span>
              )}
              {printAnnouncement.date && (
                <span>
                  <strong>Data:</strong> {formatDatePtBr(printAnnouncement.date)}
                </span>
              )}
              {printAnnouncement.time && (
                <span>
                  <strong>Horário:</strong> {printAnnouncement.time}
                </span>
              )}
              {printAnnouncement.location && (
                <span>
                  <strong>Local:</strong> {printAnnouncement.location}
                </span>
              )}
            </div>
          </div>

          <div className="text-base leading-relaxed whitespace-pre-line mb-8">
            {printAnnouncement.description}
          </div>

          <div className="border-t border-black pt-4 flex justify-between items-center text-xs">
            <span>
              <strong>Responsável:</strong> {printAnnouncement.authorName}
            </span>
            <span>Impresso em {new Date().toLocaleDateString('pt-BR')}</span>
          </div>
        </div>
      )}

      {/* 1. CABEÇALHO */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 print:hidden">
        <div className="min-w-0">
          <p className="dashboard-section-label">Comunicação da equipe</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 text-balance">
            Avisos e Comunicados
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
            Comunicados ministeriais, convocações de ensaios e orientações oficiais da liderança.
          </p>
        </div>

        {isLeadership && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={16} aria-hidden="true" />
            <span>Novo Aviso</span>
          </button>
        )}
      </header>

      {/* Load error alert */}
      {loadError && (
        <div
          role="alert"
          className="dashboard-surface px-4 py-3 border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 print:hidden"
        >
          {loadError}
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <div className="dashboard-surface p-10 sm:p-12 text-center text-xs text-slate-600 dark:text-slate-300 print:hidden">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando comunicados...</span>
        </div>
      ) : announcements.length === 0 ? (
        <div className="dashboard-surface p-8 sm:p-12 text-center space-y-2.5 print:hidden">
          <Megaphone
            size={36}
            className="text-slate-400 dark:text-slate-500 mx-auto"
            aria-hidden="true"
          />
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Nenhum comunicado publicado ainda
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            Orientações oficiais, datas de ensaios e avisos importantes da liderança aparecerão aqui.
          </p>
          {isLeadership && (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={15} aria-hidden="true" />
                <span>Publicar primeiro aviso</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5 sm:space-y-6 print:hidden">
          {/* 2. DESTAQUE DO COMUNICADO MAIS IMPORTANTE E RECENTE */}
          {featuredAnnouncement && (() => {
            const ann = featuredAnnouncement;
            const publishedLabel = formatPublishedTimestamp(ann.createdAt);
            const isHigh = ann.importance === 'Urgente' || ann.importance === 'Importante';

            return (
              <section
                aria-label="Comunicado em destaque"
                className={`dashboard-spotlight overflow-hidden ${
                  isHigh ? getPrioritySurfaceTint(ann.importance) : ''
                }`}
              >
                <div className="p-4 sm:p-6 lg:p-7 flex flex-col gap-4 min-w-0">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0 pt-0.5">
                        <span className="dashboard-section-label">Em destaque</span>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${getPriorityTextClass(
                            ann.importance
                          )}`}
                        >
                          {getPriorityIcon(ann.importance)}
                          <span>{ann.importance}</span>
                        </span>
                        {ann.referenceMonth && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-600 dark:text-slate-300 font-medium">
                              {ann.referenceMonth}
                            </span>
                          </>
                        )}
                      </div>

                      {isLeadership && (
                        <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(ann)}
                            aria-label={`Editar ${ann.title}`}
                            title="Editar aviso"
                            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] text-slate-400 hover:text-blue-600 dark:hover:text-cyan-300 hover:bg-blue-500/10 rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(ann.id, ann.title)}
                            aria-label={`Excluir ${ann.title}`}
                            title="Excluir aviso"
                            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>

                    <h2 className="text-xl sm:text-2xl lg:text-[28px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight break-words text-balance">
                      {ann.title}
                    </h2>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed line-clamp-3 break-words max-w-[70ch]">
                    {ann.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {ann.date && (
                      <span className="inline-flex items-center gap-1.5 tabular-nums font-medium">
                        <Calendar size={13} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
                        <span>{formatDatePtBr(ann.date)}</span>
                      </span>
                    )}
                    {ann.time && (
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock size={13} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
                        <span>{ann.time}</span>
                      </span>
                    )}
                    {ann.location && (
                      <span className="inline-flex items-center gap-1.5 break-words">
                        <MapPin size={13} className="text-slate-400 dark:text-slate-400 shrink-0" aria-hidden="true" />
                        <span>{ann.location}</span>
                      </span>
                    )}
                    <span className="break-words">
                      Por <strong className="text-slate-900 dark:text-white font-semibold">{ann.authorName}</strong>
                      {publishedLabel ? ` · ${publishedLabel}` : ''}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-[#1f2e4a]">
                    <button
                      type="button"
                      onClick={() => setReadingId(ann.id)}
                      className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <FileText size={15} aria-hidden="true" />
                      <span>Ler comunicado completo</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareWhatsApp(ann)}
                      className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600/10 hover:bg-emerald-600/18 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Share2 size={14} aria-hidden="true" />
                      <span>WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePrint(ann)}
                      className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#142340] border border-slate-200 dark:border-[#24395e] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1b2f56] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Printer size={14} aria-hidden="true" />
                      <span>Imprimir</span>
                    </button>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* 3. BARRA DE BUSCA, FILTROS E ORGANIZAÇÃO */}
          <section
            aria-label="Busca e filtros de comunicados"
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
                  placeholder="Buscar por título, conteúdo, local ou autor..."
                  aria-label="Buscar comunicados"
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
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  aria-label="Filtrar por mês de referência"
                  className="w-full lg:w-44 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                >
                  <option value="todos">Todos os meses</option>
                  {allMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                {isLeadership && (
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value as StatusFilter)}
                    aria-label="Filtrar por status de publicação"
                    className="w-full lg:w-40 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  >
                    <option value="todos">Todos os status</option>
                    <option value="Publicado">Publicados</option>
                    <option value="Rascunho">Rascunhos</option>
                  </select>
                )}

                <select
                  value={groupMode}
                  onChange={(e) => setGroupMode(e.target.value as GroupMode)}
                  aria-label="Organizar comunicados"
                  className={`w-full lg:w-40 min-w-0 min-h-[42px] text-xs px-3 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 ${
                    isLeadership ? 'min-[420px]:col-span-2 lg:col-span-1' : ''
                  }`}
                >
                  <option value="prioridade">Ordem: Prioridade</option>
                  <option value="mes">Agrupar: Por mês</option>
                </select>
              </div>
            </div>

            {/* Segmented priority filter buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1f2e4a]">
              <div
                role="group"
                aria-label="Filtrar por prioridade"
                className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl w-full sm:w-auto"
              >
                {(['todos', ...PRIORITY_OPTIONS] as const).map((opt) => {
                  const active = filterImportance === opt;
                  const label = opt === 'todos' ? 'Todas' : opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setFilterImportance(opt)}
                      className={`flex-auto sm:flex-initial min-w-0 min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span>{label}</span>{' '}
                      <span
                        className={`tabular-nums ${active ? 'text-cyan-100' : 'opacity-70'}`}
                      >
                        ({countsByPriority[opt]})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between w-full sm:w-auto gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span className="tabular-nums">
                  {filteredAnnouncements.length}{' '}
                  {filteredAnnouncements.length === 1 ? 'comunicado' : 'comunicados'}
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

          {/* 4. RASCUNHOS (VISÍVEL APENAS PARA LIDERANÇA) */}
          {draftAnnouncements.length > 0 && (
            <section aria-label="Rascunhos" className="space-y-3">
              <div>
                <p className="dashboard-section-label">Área da coordenação</p>
                <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                  Rascunhos ({draftAnnouncements.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {draftAnnouncements.map(renderCard)}
              </div>
            </section>
          )}

          {/* 5. LISTA PRINCIPAL / AGRUPADA POR MÊS */}
          {hasActiveFilters && filteredAnnouncements.length === 0 ? (
            <div className="dashboard-surface p-8 sm:p-10 text-center space-y-2">
              <Search
                size={28}
                className="text-slate-400 dark:text-slate-500 mx-auto"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Nenhum comunicado encontrado
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
                Ajuste a pesquisa ou limpe os filtros para visualizar os comunicados disponíveis.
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
          ) : mainList.length > 0 ? (
            groupMode === 'mes' ? (
              <div className="space-y-6">
                {groupedByMonth.map(([monthLabel, items]) => (
                  <section key={monthLabel} className="space-y-3">
                    <div className="flex items-baseline justify-between gap-2 border-b border-slate-200/80 dark:border-[#1f2e4a] pb-2">
                      <h2 className="dashboard-heading text-slate-900 dark:text-white break-words">
                        {monthLabel}
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {items.length} {items.length === 1 ? 'aviso' : 'avisos'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                      {items.map(renderCard)}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <section aria-label="Todos os comunicados" className="space-y-3">
                {!hasActiveFilters && (
                  <div>
                    <p className="dashboard-section-label">Mural oficial</p>
                    <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                      Demais comunicados
                    </h2>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {mainList.map(renderCard)}
                </div>
              </section>
            )
          ) : null}
        </div>
      )}

      {/* READER MODAL: Clean, comfortable reading experience on mobile & desktop */}
      {readingAnnouncement && (() => {
        const ann = readingAnnouncement;
        const publishedLabel = formatPublishedTimestamp(ann.createdAt);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="announcement-reader-title"
            className="fixed inset-0 z-50 bg-black/72 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setReadingId(null);
            }}
          >
            <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-2xl w-full max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 dark:border-[#1f2e4a] shadow-2xl">
              {/* Top reading bar */}
              <div className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-slate-100 dark:border-[#1f2e4a] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 font-bold truncate ${getPriorityTextClass(
                      ann.importance
                    )}`}
                  >
                    {getPriorityIcon(ann.importance)}
                    <span>{ann.importance}</span>
                  </span>
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  <div
                    role="group"
                    aria-label="Tamanho da fonte"
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setFontScale((prev) => (prev === 'xlarge' ? 'large' : 'normal'))
                      }
                      disabled={fontScale === 'normal'}
                      aria-label="Diminuir fonte"
                      className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#142340] disabled:opacity-35 cursor-pointer"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="px-1 sm:px-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 select-none">
                      Aa
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFontScale((prev) => (prev === 'normal' ? 'large' : 'xlarge'))
                      }
                      disabled={fontScale === 'xlarge'}
                      aria-label="Aumentar fonte"
                      className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#142340] disabled:opacity-35 cursor-pointer"
                    >
                      <Plus size={13} />
                    </button>
                  </div>

                  {isLeadership && (
                    <button
                      type="button"
                      onClick={() => {
                        setReadingId(null);
                        handleOpenEdit(ann);
                      }}
                      aria-label={`Editar ${ann.title}`}
                      title="Editar aviso"
                      className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 text-slate-400 hover:text-blue-600 dark:hover:text-cyan-300 hover:bg-blue-500/10 rounded-lg cursor-pointer"
                    >
                      <Edit2 size={15} />
                    </button>
                  )}

                  {isLeadership && (
                    <button
                      type="button"
                      onClick={() => handleDelete(ann.id, ann.title)}
                      aria-label={`Excluir ${ann.title}`}
                      title="Excluir aviso"
                      className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setReadingId(null)}
                    aria-label="Fechar leitura"
                    className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#142340] rounded-lg cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Scrollable editorial body */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-7">
                <div className="max-w-[68ch] mx-auto space-y-5">
                  <div className="space-y-2.5 border-b border-slate-100 dark:border-[#1f2e4a] pb-4">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {ann.referenceMonth && (
                        <span className="font-semibold text-blue-700 dark:text-cyan-300">
                          {ann.referenceMonth}
                        </span>
                      )}
                      {ann.referenceMonth && publishedLabel && (
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                      )}
                      {publishedLabel && (
                        <span className="tabular-nums">Publicado em {publishedLabel}</span>
                      )}
                      {isLeadership && ann.status === 'Rascunho' && (
                        <>
                          {(ann.referenceMonth || publishedLabel) && (
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                              ·
                            </span>
                          )}
                          <span className="font-semibold text-amber-700 dark:text-amber-300">
                            Rascunho
                          </span>
                        </>
                      )}
                    </div>

                    <h2
                      id="announcement-reader-title"
                      className="text-xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight break-words text-balance"
                    >
                      {ann.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 dark:text-slate-300">
                      {ann.date && (
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Calendar size={13} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
                          <span>
                            Data:{' '}
                            <strong className="text-slate-900 dark:text-white font-semibold">
                              {formatDatePtBr(ann.date)}
                            </strong>
                          </span>
                        </span>
                      )}
                      {ann.time && (
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Clock size={13} className="text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />
                          <span>
                            Horário:{' '}
                            <strong className="text-slate-900 dark:text-white font-semibold">
                              {ann.time}
                            </strong>
                          </span>
                        </span>
                      )}
                      {ann.location && (
                        <span className="inline-flex items-center gap-1.5 break-words">
                          <MapPin size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
                          <span>
                            Local:{' '}
                            <strong className="text-slate-900 dark:text-white font-semibold">
                              {ann.location}
                            </strong>
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className={`${readingBodyClass} text-slate-800 dark:text-slate-200 whitespace-pre-line font-normal break-words`}
                  >
                    {ann.description}
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-[#1f2e4a] text-xs text-slate-600 dark:text-slate-300">
                    Responsável:{' '}
                    <strong className="text-slate-900 dark:text-white font-semibold">
                      {ann.authorName}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Footer actions */}
              <div className="px-4 sm:px-6 py-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap items-center gap-2 shrink-0 bg-slate-50/70 dark:bg-[#080f20]/60">
                <button
                  type="button"
                  onClick={() => handleShareWhatsApp(ann)}
                  className="inline-flex items-center justify-center gap-2 flex-1 min-[420px]:flex-initial min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Share2 size={14} aria-hidden="true" />
                  <span>Compartilhar no WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrint(ann)}
                  className="inline-flex items-center justify-center gap-2 flex-1 min-[420px]:flex-initial min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#142340] border border-slate-200 dark:border-[#24395e] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1b2f56] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>Imprimir</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Create or Edit Announcement */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="announcement-form-title"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 print:hidden"
        >
          <div className="bg-white dark:bg-[#0d1629] border border-slate-200 dark:border-[#1f2e4a] rounded-2xl max-w-xl w-full p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <div className="min-w-0">
                <h3
                  id="announcement-form-title"
                  className="text-sm sm:text-base font-bold text-slate-900 dark:text-white"
                >
                  {editingAnnouncement ? 'Editar Comunicado' : 'Novo Comunicado'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Publique avisos e comunicados importantes para a equipe de louvor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar formulário"
                className="text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white p-1.5 -mr-1 rounded-lg shrink-0 cursor-pointer"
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
                  Título do Aviso *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Ensaio Geral com Todos os Músicos"
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Mês de Referência *
                  </label>
                  <input
                    type="text"
                    required
                    value={referenceMonth}
                    onChange={(e) => setReferenceMonth(e.target.value)}
                    placeholder="Ex: Dezembro/2026"
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Nível de Importância *
                  </label>
                  <select
                    value={importance}
                    onChange={(e) => setImportance(e.target.value as AnnouncementImportance)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Importante">Importante</option>
                    <option value="Urgente">Urgente</option>
                    <option value="Baixo">Baixo</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Texto Completo do Aviso *
                </label>
                <textarea
                  rows={5}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Orientações detalhadas para o ministério..."
                  className="w-full min-w-0 px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100 text-xs sm:text-sm leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Data (Opcional)
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Horário (Opcional)
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Local (Opcional)
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Ex: Sala de Música"
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Status de Publicação
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'Rascunho' | 'Publicado')}
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-[#080f20] text-slate-900 dark:text-slate-100"
                >
                  <option value="Publicado">Publicado (Visível para todos os membros)</option>
                  <option value="Rascunho">Rascunho (Visível apenas para Coordenador(a))</option>
                </select>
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
                  disabled={submitting}
                  className="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Salvando...'
                    : editingAnnouncement
                    ? 'Salvar Alterações'
                    : 'Publicar Aviso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
