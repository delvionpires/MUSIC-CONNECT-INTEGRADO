import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Plus,
  CheckCircle2,
  MessageSquare,
  Send,
  Trash2,
  X,
  ExternalLink,
  Video,
  Search,
  Clock,
  ArrowRight,
  Image as ImageIcon,
  FileCheck2,
  Minus,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  serverTimestamp,
} from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { Devotional, DevotionalComment, DevotionalRead } from '../types';
import { formatDatePtBr } from '../utils/formatters';

import { NotificationPermissionBanner } from '../components/NotificationPermissionBanner';
import { BRASILIA_TIMEZONE, getBrasiliaDate } from '../utils/devotionalHelper';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

import coverOpenBookImg from '../assets/images/devotional_cover_open_book_1797976028437.jpg';
import coverSanctuaryImg from '../assets/images/devotional_cover_sanctuary_light_1797976027930.jpg';
import coverAcousticImg from '../assets/images/devotional_cover_acoustic_dawn_1797976029645.jpg';

const DEVOTIONAL_COVERS = [coverOpenBookImg, coverSanctuaryImg, coverAcousticImg];

type ReadFilter = 'todos' | 'lidos' | 'nao-lidos';
type FontScale = 'normal' | 'large' | 'xlarge';

function getYouTubeEmbedUrl(url?: string): string | null {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? `https://www.youtube.com/embed/${match[2]}` : null;
}

function isLikelyImageUrl(url?: string): boolean {
  if (!url) return false;
  return (
    /\.(jpeg|jpg|gif|png|webp|svg)(\?.*)?$/i.test(url) ||
    url.includes('images.unsplash.com') ||
    url.includes('lh3.googleusercontent.com') ||
    url.includes('firebasestorage.googleapis.com')
  );
}

function estimateReadingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

function getCoverForDevotional(dev: Devotional, fallbackIndex = 0): string {
  if (dev.mediaUrl && isLikelyImageUrl(dev.mediaUrl)) {
    return dev.mediaUrl;
  }
  const seed = `${dev.id || ''}-${dev.title || ''}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return DEVOTIONAL_COVERS[(hash + fallbackIndex) % DEVOTIONAL_COVERS.length];
}

function isPublishedStage(stage?: Devotional['stage']): boolean {
  return !stage || stage === 'published';
}

const MediaCover: React.FC<{
  src: string;
  fallbackSrc: string;
  alt: string;
  className?: string;
}> = ({ src, fallbackSrc, alt, className = '' }) => {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setCurrentSrc(src);
    setFailedAll(false);
  }, [src]);

  if (failedAll) {
    return (
      <div
        className={`bg-gradient-to-br from-[#071024] via-[#0d2149] to-[#0891b2] flex items-center justify-center text-cyan-200/80 ${className}`}
        aria-label={alt}
      >
        <BookOpen size={28} />
      </div>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (currentSrc !== fallbackSrc) {
          setCurrentSrc(fallbackSrc);
        } else {
          setFailedAll(true);
        }
      }}
      className={className}
    />
  );
};

export const DevotionalsView: React.FC = () => {
  const { user, userProfile, isApproved, isAdmin, isLeadership } = useAuth();
  const { assertOnline } = useOfflineSync();

  const [devotionals, setDevotionals] = useState<Devotional[]>([]);
  const [reads, setReads] = useState<DevotionalRead[]>([]);
  const [comments, setComments] = useState<DevotionalComment[]>([]);
  const [loading, setLoading] = useState(true);

  // Library search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [readFilter, setReadFilter] = useState<ReadFilter>('todos');

  // Reader modal state
  const [readingId, setReadingId] = useState<string | null>(null);
  const [fontScale, setFontScale] = useState<FontScale>('normal');
  const [stageUpdatingId, setStageUpdatingId] = useState<string | null>(null);
  const [stageError, setStageError] = useState<string | null>(null);

  // New Devotional Modal (Any approved member can create manually)
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [bibleRef, setBibleRef] = useState('');
  const [content, setContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [allowComments, setAllowComments] = useState(true);
  const [date, setDate] = useState(() => getBrasiliaDate());
  const [submittingDevotional, setSubmittingDevotional] = useState(false);

  // Comment input per devotional: { [devotionalId]: text }
  const [commentTexts, setCommentTexts] = useState<Record<string, string>>({});
  const [submittingComment, setSubmittingComment] = useState(false);

  // Load cached devotionals from IndexedDB on initial mount (Stale-While-Revalidate)
  useEffect(() => {
    if (user?.uid) {
      getOfflineItems<Devotional>('devotionals', user.uid).then((cached) => {
        if (cached && cached.length > 0) {
          setDevotionals((prev) => (prev.length === 0 ? cached : prev));
          setLoading(false);
        }
      });
    }
  }, [user?.uid]);

  // Load devotionals from Firestore and update IndexedDB cache
  useEffect(() => {
    const q = query(collection(db, 'devotionals'), orderBy('date', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Devotional[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            stage: data.stage,
            bibleRef: data.bibleRef || data.scripture || '',
            scripture: data.scripture || data.bibleRef || '',
            date: data.date || '',
            content: data.content || '',
            mediaUrl: data.mediaUrl || '',
            authorName: data.authorName || '',
            allowComments: data.allowComments ?? true,
            createdBy: data.createdBy,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setDevotionals(list);
        setLoading(false);
        if (user?.uid) {
          saveOfflineItems('devotionals', list, user.uid);
        }
      },
      (err) => {
        console.warn('Conexão ao Firestore indisponível. Mantendo dados do cache offline:', err);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Load read confirmations
  useEffect(() => {
    const q = query(collection(db, 'devotional_reads'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: DevotionalRead[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            devotionalId: data.devotionalId,
            userId: data.userId,
            userName: data.userName,
            readAt: data.readAt?.toDate ? data.readAt.toDate().toISOString() : '',
          });
        });
        setReads(list);
      },
      (err) => {
        console.error('Erro ao buscar confirmações de leitura:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load comments
  useEffect(() => {
    const q = query(collection(db, 'devotional_comments'), orderBy('createdAt', 'asc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: DevotionalComment[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            devotionalId: data.devotionalId,
            userId: data.userId,
            userName: data.userName,
            content: data.content,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
          });
        });
        setComments(list);
      },
      (err) => {
        console.error('Erro ao buscar comentários:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Escape closes reader modal cleanly
  useEffect(() => {
    if (!readingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReadingId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readingId]);

  // Sort strictly by date desc, then createdAt desc
  const sortedDevotionals = useMemo(() => {
    return [...devotionals].sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [devotionals]);

  const publishedDevotionals = useMemo(
    () => sortedDevotionals.filter((d) => isPublishedStage(d.stage)),
    [sortedDevotionals]
  );

  const pendingDevotionals = useMemo(
    () => sortedDevotionals.filter((d) => !isPublishedStage(d.stage)),
    [sortedDevotionals]
  );

  const featuredDevotional = publishedDevotionals[0] || null;
  const archiveDevotionals = useMemo(
    () => publishedDevotionals.slice(1),
    [publishedDevotionals]
  );

  const readCountByStatus = useMemo(() => {
    const readIds = new Set(
      user ? reads.filter((r) => r.userId === user.uid).map((r) => r.devotionalId) : []
    );
    const lidos = archiveDevotionals.filter((d) => readIds.has(d.id)).length;
    return {
      total: archiveDevotionals.length,
      lidos,
      naoLidos: archiveDevotionals.length - lidos,
      readIds,
    };
  }, [archiveDevotionals, reads, user]);

  const filteredArchive = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return archiveDevotionals.filter((dev) => {
      const isRead = readCountByStatus.readIds.has(dev.id);
      if (readFilter === 'lidos' && !isRead) return false;
      if (readFilter === 'nao-lidos' && isRead) return false;
      if (!q) return true;
      return (
        dev.title.toLowerCase().includes(q) ||
        (dev.bibleRef || '').toLowerCase().includes(q) ||
        (dev.authorName || '').toLowerCase().includes(q) ||
        (dev.content || '').toLowerCase().includes(q)
      );
    });
  }, [archiveDevotionals, searchQuery, readFilter, readCountByStatus.readIds]);

  const readingDevotional = useMemo(
    () => sortedDevotionals.find((d) => d.id === readingId) || null,
    [sortedDevotionals, readingId]
  );

  const hasActiveFilters = Boolean(searchQuery.trim()) || readFilter !== 'todos';

  const handleClearFilters = () => {
    setSearchQuery('');
    setReadFilter('todos');
  };

  // Toggle "Eu Li" confirmation
  const handleToggleRead = async (devotionalId: string) => {
    if (!assertOnline('Confirmar Leitura')) return;
    if (!user) return;
    const readId = `${devotionalId}_${user.uid}`;
    const alreadyRead = reads.some(
      (r) => r.devotionalId === devotionalId && r.userId === user.uid
    );

    try {
      if (alreadyRead) {
        await deleteDoc(doc(db, 'devotional_reads', readId));
      } else {
        await setDoc(doc(db, 'devotional_reads', readId), {
          devotionalId,
          userId: user.uid,
          userName: userProfile?.displayName || 'Membro',
          readAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `devotional_reads/${readId}`);
    }
  };

  // Review/Publish transition (strictly enforced by backend editorial rules)
  const handleAdvanceStage = async (dev: Devotional) => {
    if (!assertOnline(dev.stage === 'review' ? 'Aprovar texto' : 'Publicar')) return;
    if (!user || dev.createdBy === user.uid) return;
    if (dev.stage !== 'review' && dev.stage !== 'approved') return;
    const nextStage = dev.stage === 'review' ? 'approved' : 'published';
    setStageError(null);
    setStageUpdatingId(dev.id);
    try {
      await updateDoc(doc(db, 'devotionals', dev.id), { stage: nextStage });
    } catch (error) {
      setStageError(
        error instanceof Error
          ? error.message
          : 'Você não possui permissão para executar esta etapa editorial.'
      );
      try {
        handleFirestoreError(error, OperationType.UPDATE, 'devotionals');
      } catch {
        // Error surfaced inline without crashing the screen
      }
    } finally {
      setStageUpdatingId(null);
    }
  };

  // Add Comment (Any approved member can comment)
  const handleAddComment = async (devotionalId: string) => {
    if (!assertOnline('Enviar Comentário')) return;
    if (!user || !isApproved) return;
    const text = (commentTexts[devotionalId] || '').trim();
    if (!text) return;

    try {
      setSubmittingComment(true);
      await addDoc(collection(db, 'devotional_comments'), {
        devotionalId,
        userId: user.uid,
        userName: userProfile?.displayName || 'Membro',
        content: text,
        createdAt: serverTimestamp(),
      });
      setCommentTexts((prev) => ({ ...prev, [devotionalId]: '' }));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'devotional_comments');
    } finally {
      setSubmittingComment(false);
    }
  };

  // Delete Comment: Exclusively allowed and visible for Administrator ('admin')
  const handleDeleteComment = async (commentId: string, authorName: string) => {
    if (!assertOnline('Excluir Comentário')) return;
    if (!isAdmin) return;
    if (!window.confirm(`Excluir o comentário de "${authorName}"?`)) return;
    try {
      await deleteDoc(doc(db, 'devotional_comments', commentId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `devotional_comments/${commentId}`);
    }
  };

  // Create Devotional (Any approved member can create manually; enters review)
  const handleCreateDevotional = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline('Enviar para revisão')) return;
    if (!user || !isApproved || submittingDevotional) return;

    try {
      setSubmittingDevotional(true);
      const author = userProfile?.displayName || 'Membro';

      await addDoc(collection(db, 'devotionals'), {
        stage: 'review',
        title: title.trim(),
        bibleRef: bibleRef.trim(),
        scripture: bibleRef.trim(),
        date,
        content: content.trim(),
        mediaUrl: mediaUrl.trim(),
        allowComments,
        authorName: author,
        isAiGenerated: false,
        timezone: BRASILIA_TIMEZONE,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setModalOpen(false);
      setTitle('');
      setBibleRef('');
      setContent('');
      setMediaUrl('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'devotionals');
    } finally {
      setSubmittingDevotional(false);
    }
  };

  // Delete Devotional (Leadership and Admin)
  const handleDeleteDevotional = async (devId: string, devTitle: string) => {
    if (!isLeadership) return;
    if (!window.confirm(`Tem certeza que deseja excluir o devocional "${devTitle}"?`)) return;

    try {
      await deleteDoc(doc(db, 'devotionals', devId));
      if (readingId === devId) setReadingId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `devotionals/${devId}`);
    }
  };

  const readingBodyClass =
    fontScale === 'xlarge'
      ? 'text-lg sm:text-xl leading-[1.8]'
      : fontScale === 'large'
      ? 'text-base sm:text-lg leading-[1.78]'
      : 'text-sm sm:text-base leading-[1.75]';

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16">
      {/* Push Notification Banner */}
      <NotificationPermissionBanner />

      {/* 1. CABEÇALHO */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="dashboard-section-label">Edificação da equipe</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Devocionais
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
            Palavras de encorajamento, fundamentação bíblica e reflexões enviadas pelos integrantes do ministério.
          </p>
        </div>

        {isApproved && (
          <button
            type="button"
            onClick={() => {
              setTitle('');
              setBibleRef('');
              setContent('');
              setMediaUrl('');
              setAllowComments(true);
              setDate(getBrasiliaDate());
              setModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <Plus size={16} />
            <span>Novo Devocional</span>
          </button>
        )}
      </header>

      {/* Inline error feedback if a review/publish action is rejected */}
      {stageError && (
        <div
          role="alert"
          className="dashboard-surface px-4 py-3 border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3"
        >
          <span className="break-words">{stageError}</span>
          <button
            type="button"
            onClick={() => setStageError(null)}
            aria-label="Fechar aviso"
            className="p-1 text-rose-600 dark:text-rose-300 hover:opacity-80 shrink-0 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Loading / Empty states */}
      {loading ? (
        <div className="dashboard-surface p-10 sm:p-12 text-center text-xs text-slate-600 dark:text-slate-300">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando devocionais...</span>
        </div>
      ) : devotionals.length === 0 ? (
        <div className="dashboard-surface p-8 sm:p-12 text-center space-y-2.5">
          <BookOpen
            size={36}
            className="text-slate-400 dark:text-slate-500 mx-auto"
            aria-hidden="true"
          />
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Nenhum devocional publicado ainda
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            Compartilhe uma mensagem bíblica, reflexão ou testemunho de louvor. Novos envios passam por revisão e publicação pelos responsáveis autorizados.
          </p>
          {isApproved && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setTitle('');
                  setBibleRef('');
                  setContent('');
                  setMediaUrl('');
                  setAllowComments(true);
                  setDate(getBrasiliaDate());
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={15} />
                <span>Escrever primeiro devocional</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 2. DESTAQUE PARA O DEVOCIONAL MAIS RECENTE PUBLICADO */}
          {featuredDevotional && (() => {
            const devReads = reads.filter((r) => r.devotionalId === featuredDevotional.id);
            const userHasRead = user ? devReads.some((r) => r.userId === user.uid) : false;
            const devComments = comments.filter((c) => c.devotionalId === featuredDevotional.id);
            const fallbackCover = DEVOTIONAL_COVERS[0];
            const coverSrc = getCoverForDevotional(featuredDevotional, 0);
            const readMins = estimateReadingMinutes(featuredDevotional.content);

            return (
              <section
                aria-label="Devocional mais recente"
                className="dashboard-spotlight overflow-hidden"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  {/* Cover image panel */}
                  <button
                    type="button"
                    onClick={() => setReadingId(featuredDevotional.id)}
                    className="relative lg:col-span-5 aspect-[16/9] lg:aspect-auto lg:min-h-[260px] bg-[#071024] overflow-hidden text-left group cursor-pointer"
                    aria-label={`Abrir leitura de ${featuredDevotional.title}`}
                  >
                    <MediaCover
                      src={coverSrc}
                      fallbackSrc={fallbackCover}
                      alt={featuredDevotional.title}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#071024]/90 via-[#071024]/25 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-[#071024]/35"
                      aria-hidden="true"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-4 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white">
                      <span className="font-bold text-cyan-300">Em destaque</span>
                      <span className="text-white/45" aria-hidden="true">·</span>
                      <span className="tabular-nums font-medium">
                        {readMins} min de leitura
                      </span>
                    </div>
                  </button>

                  {/* Copy & Actions panel */}
                  <div className="lg:col-span-7 p-4 sm:p-6 lg:p-7 flex flex-col justify-between gap-4 min-w-0">
                    <div className="space-y-2.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                        <span className="dashboard-section-label">Mais recente</span>
                        {featuredDevotional.date && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                            <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                              {formatDatePtBr(featuredDevotional.date)}
                            </span>
                          </>
                        )}
                        {featuredDevotional.authorName && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                            <span className="break-words">{featuredDevotional.authorName}</span>
                          </>
                        )}
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-xl sm:text-2xl lg:text-[28px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight break-words text-balance">
                          {featuredDevotional.title}
                        </h2>
                        {isLeadership && (
                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteDevotional(
                                featuredDevotional.id,
                                featuredDevotional.title
                              )
                            }
                            aria-label={`Excluir ${featuredDevotional.title}`}
                            title="Excluir Devocional"
                            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg transition-colors shrink-0 cursor-pointer"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>

                      {featuredDevotional.bibleRef && (
                        <p className="text-xs sm:text-sm font-semibold text-blue-700 dark:text-cyan-300 italic break-words">
                          {featuredDevotional.bibleRef}
                        </p>
                      )}

                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 break-words max-w-[65ch]">
                        {featuredDevotional.content}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                        <span className="tabular-nums">
                          <strong className="text-slate-800 dark:text-slate-200">
                            {devReads.length}
                          </strong>{' '}
                          {devReads.length === 1 ? 'leitura confirmada' : 'leituras confirmadas'}
                        </span>
                        {featuredDevotional.allowComments && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {devComments.length}{' '}
                              {devComments.length === 1 ? 'comentário' : 'comentários'}
                            </span>
                          </>
                        )}
                        {featuredDevotional.mediaUrl && getYouTubeEmbedUrl(featuredDevotional.mediaUrl) && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                              <Video size={12} aria-hidden="true" />
                              <span>Inclui vídeo</span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200/70 dark:border-[#1f2e4a]">
                      <button
                        type="button"
                        onClick={() => setReadingId(featuredDevotional.id)}
                        className="inline-flex items-center justify-center gap-2 w-full min-[390px]:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <BookOpen size={15} />
                        <span>Ler devocional</span>
                        <ArrowRight size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleRead(featuredDevotional.id)}
                        className={`inline-flex items-center justify-center gap-1.5 w-full min-[390px]:w-auto min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          userHasRead
                            ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                            : 'bg-white dark:bg-[#142340] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#24395e] hover:bg-slate-50 dark:hover:bg-[#1b2f56]'
                        }`}
                      >
                        <CheckCircle2 size={15} aria-hidden="true" />
                        <span>{userHasRead ? 'Lido por você' : 'Marcar como lido'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* 3. REVISÃO E PUBLICAÇÃO (SOMENTE TEXTOS PENDENTES VISÍVEIS AO USUÁRIO) */}
          {pendingDevotionals.length > 0 && (
            <section
              aria-label="Devocionais em revisão e aprovação"
              className="space-y-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <p className="dashboard-section-label">Fluxo editorial</p>
                  <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                    Em revisão e publicação ({pendingDevotionals.length})
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingDevotionals.map((dev, idx) => {
                  const canAdvance = Boolean(
                    user &&
                      (dev.stage === 'review' || dev.stage === 'approved') &&
                      dev.createdBy !== user.uid
                  );
                  const isUpdating = stageUpdatingId === dev.id;
                  const stageLabel =
                    dev.stage === 'review' ? 'Em revisão' : 'Aguardando publicação';
                  const actionLabel =
                    dev.stage === 'review' ? 'Aprovar texto' : 'Publicar';

                  return (
                    <article
                      key={dev.id}
                      className="dashboard-surface p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0"
                    >
                      <div className="space-y-2.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0">
                            <span className="font-bold text-amber-700 dark:text-amber-300">
                              {stageLabel}
                            </span>
                            {dev.date && (
                              <>
                                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                                <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                                  {formatDatePtBr(dev.date)}
                                </span>
                              </>
                            )}
                          </div>

                          {isLeadership && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDevotional(dev.id, dev.title)}
                              aria-label={`Excluir ${dev.title}`}
                              title="Excluir Devocional"
                              className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] -mr-1.5 -my-1 text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg shrink-0 cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>

                        <div className="flex items-start gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => setReadingId(dev.id)}
                            className="w-16 h-16 min-[375px]:w-20 min-[375px]:h-16 rounded-xl overflow-hidden shrink-0 border border-slate-200 dark:border-[#24395e] bg-[#071024] cursor-pointer"
                            aria-label={`Abrir prévia de ${dev.title}`}
                          >
                            <MediaCover
                              src={getCoverForDevotional(dev, idx + 1)}
                              fallbackSrc={DEVOTIONAL_COVERS[(idx + 1) % DEVOTIONAL_COVERS.length]}
                              alt={dev.title}
                              className="w-full h-full object-cover"
                            />
                          </button>

                          <div className="min-w-0 flex-1 space-y-1">
                            <button
                              type="button"
                              onClick={() => setReadingId(dev.id)}
                              className="text-left text-sm sm:text-base font-extrabold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-cyan-300 leading-snug break-words cursor-pointer"
                            >
                              {dev.title}
                            </button>

                            <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                              {dev.authorName || 'Integrante'}
                              {dev.bibleRef ? ` · ${dev.bibleRef}` : ''}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-[#1f2e4a]">
                        <button
                          type="button"
                          onClick={() => setReadingId(dev.id)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#142340] cursor-pointer"
                        >
                          <BookOpen size={14} />
                          <span>Ler texto</span>
                        </button>

                        {canAdvance && (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleAdvanceStage(dev)}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <FileCheck2 size={14} />
                            <span>{isUpdating ? 'Salvando...' : actionLabel}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* 4. BIBLIOTECA VISUAL DE DEVOCIONAIS ANTERIORES */}
          {archiveDevotionals.length > 0 && (
            <section
              aria-label="Biblioteca de devocionais anteriores"
              className="space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="dashboard-section-label">Arquivo de leitura</p>
                  <h2 className="dashboard-heading text-slate-900 dark:text-white mt-0.5">
                    Biblioteca de devocionais
                  </h2>
                </div>
                <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  {filteredArchive.length}{' '}
                  {filteredArchive.length === 1 ? 'publicação' : 'publicações'}
                </span>
              </div>

              {/* Search & Read Filter */}
              <div className="dashboard-surface p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
                    placeholder="Buscar por título, passagem bíblica ou autor..."
                    aria-label="Buscar devocionais"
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

                <div className="flex flex-wrap items-center gap-2 shrink-0 min-w-0">
                  <div
                    role="group"
                    aria-label="Filtrar por leitura"
                    className="flex flex-wrap sm:inline-flex gap-1 p-1 bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl w-full sm:w-auto"
                  >
                    {(
                      [
                        { id: 'todos', label: 'Todos', count: readCountByStatus.total },
                        { id: 'nao-lidos', label: 'Não lidos', count: readCountByStatus.naoLidos },
                        { id: 'lidos', label: 'Lidos', count: readCountByStatus.lidos },
                      ] as const
                    ).map((opt) => {
                      const active = readFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setReadFilter(opt.id)}
                          className={`flex-auto sm:flex-initial min-w-0 min-h-[38px] px-2 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <span>{opt.label}</span>{' '}
                          <span className={`tabular-nums ${active ? 'text-cyan-100' : 'opacity-70'}`}>
                            ({opt.count})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="min-h-[38px] px-2.5 py-1 text-xs font-bold text-blue-600 dark:text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>

              {filteredArchive.length === 0 ? (
                <div className="dashboard-surface p-8 text-center space-y-2">
                  <Search
                    size={28}
                    className="text-slate-400 dark:text-slate-500 mx-auto"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Nenhum devocional encontrado
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Ajuste a pesquisa ou limpe os filtros para ver todo o arquivo.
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
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {filteredArchive.map((dev, idx) => {
                    const devReads = reads.filter((r) => r.devotionalId === dev.id);
                    const userHasRead = user ? devReads.some((r) => r.userId === user.uid) : false;
                    const devComments = comments.filter((c) => c.devotionalId === dev.id);
                    const fallbackCover = DEVOTIONAL_COVERS[(idx + 1) % DEVOTIONAL_COVERS.length];
                    const coverSrc = getCoverForDevotional(dev, idx + 1);
                    const readMins = estimateReadingMinutes(dev.content);

                    return (
                      <article
                        key={dev.id}
                        className="dashboard-media-card flex flex-col justify-between min-w-0"
                      >
                        <div>
                          <button
                            type="button"
                            onClick={() => setReadingId(dev.id)}
                            className="relative w-full aspect-[16/9] bg-[#071024] overflow-hidden block text-left group cursor-pointer"
                            aria-label={`Ler devocional ${dev.title}`}
                          >
                            <MediaCover
                              src={coverSrc}
                              fallbackSrc={fallbackCover}
                              alt={dev.title}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                            <div
                              className="absolute inset-0 bg-gradient-to-t from-[#071024]/92 via-[#071024]/30 to-transparent"
                              aria-hidden="true"
                            />
                            <div className="absolute inset-x-0 bottom-0 p-3.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white">
                              {dev.date && (
                                <span className="font-semibold tabular-nums">
                                  {formatDatePtBr(dev.date)}
                                </span>
                              )}
                              <span className="text-white/45" aria-hidden="true">·</span>
                              <span className="tabular-nums text-cyan-200 font-medium">
                                {readMins} min
                              </span>
                            </div>
                          </button>

                          <div className="p-4 sm:p-5 space-y-2 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setReadingId(dev.id)}
                                className="text-left text-base font-extrabold tracking-tight text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-cyan-300 leading-snug break-words flex-1 cursor-pointer"
                              >
                                {dev.title}
                              </button>

                              {isLeadership && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDevotional(dev.id, dev.title)}
                                  aria-label={`Excluir ${dev.title}`}
                                  title="Excluir Devocional"
                                  className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] -mr-1.5 -mt-1 text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg shrink-0 cursor-pointer"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                              {dev.authorName && (
                                <span className="font-medium break-words">{dev.authorName}</span>
                              )}
                              {dev.authorName && dev.bibleRef && (
                                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                              )}
                              {dev.bibleRef && (
                                <span className="font-semibold text-blue-700 dark:text-cyan-300 italic break-words">
                                  {dev.bibleRef}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 break-words">
                              {dev.content}
                            </p>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                              <span className="tabular-nums">
                                {devReads.length} {devReads.length === 1 ? 'leu' : 'leram'}
                              </span>
                              {dev.allowComments && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {devComments.length}{' '}
                                    {devComments.length === 1 ? 'comentário' : 'comentários'}
                                  </span>
                                </>
                              )}
                              {userHasRead && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    Lido
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setReadingId(dev.id)}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600/10 hover:bg-blue-600/18 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-blue-700 dark:text-cyan-300 transition-colors cursor-pointer"
                          >
                            <BookOpen size={14} />
                            <span>Ler</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleRead(dev.id)}
                            aria-label={
                              userHasRead
                                ? `Desmarcar leitura de ${dev.title}`
                                : `Marcar ${dev.title} como lido`
                            }
                            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                              userHasRead
                                ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#142340]'
                            }`}
                          >
                            <CheckCircle2 size={14} aria-hidden="true" />
                            <span>{userHasRead ? 'Lido' : 'Eu li'}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* READER MODAL: Immersive, comfortable reading experience on mobile & desktop */}
      {readingDevotional && (() => {
        const dev = readingDevotional;
        const devReads = reads.filter((r) => r.devotionalId === dev.id);
        const userHasRead = user ? devReads.some((r) => r.userId === user.uid) : false;
        const devComments = comments.filter((c) => c.devotionalId === dev.id);
        const ytEmbed = getYouTubeEmbedUrl(dev.mediaUrl);
        const isImage = isLikelyImageUrl(dev.mediaUrl);
        const fallbackCover = DEVOTIONAL_COVERS[0];
        const coverSrc = getCoverForDevotional(dev, 0);
        const isPublished = isPublishedStage(dev.stage);
        const readMins = estimateReadingMinutes(dev.content);
        const canAdvance = Boolean(
          user &&
            (dev.stage === 'review' || dev.stage === 'approved') &&
            dev.createdBy !== user.uid
        );

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="devotional-reader-title"
            className="fixed inset-0 z-50 bg-black/72 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setReadingId(null);
            }}
          >
            <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-3xl w-full max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 dark:border-[#1f2e4a] shadow-2xl">
              {/* Reader top bar */}
              <div className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-slate-100 dark:border-[#1f2e4a] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                  <span className="font-bold text-blue-700 dark:text-cyan-300 truncate">
                    {isPublished ? (
                      <>
                        <span className="sm:hidden">Leitura</span>
                        <span className="hidden sm:inline">Leitura devocional</span>
                      </>
                    ) : dev.stage === 'review' ? (
                      <>
                        <span className="sm:hidden">Revisão</span>
                        <span className="hidden sm:inline">Em revisão</span>
                      </>
                    ) : (
                      <>
                        <span className="sm:hidden">Aprovação</span>
                        <span className="hidden sm:inline">Aguardando publicação</span>
                      </>
                    )}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums shrink-0 whitespace-nowrap">
                    <Clock size={12} aria-hidden="true" />
                    <span>{readMins} min</span>
                  </span>
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  {/* Text size controls for comfortable reading */}
                  <div
                    role="group"
                    aria-label="Tamanho da fonte"
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setFontScale((prev) =>
                          prev === 'xlarge' ? 'large' : 'normal'
                        )
                      }
                      disabled={fontScale === 'normal'}
                      aria-label="Diminuir fonte"
                      className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#142340] disabled:opacity-35 cursor-pointer"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="px-1 sm:px-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 select-none">
                      Aa
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFontScale((prev) =>
                          prev === 'normal' ? 'large' : 'xlarge'
                        )
                      }
                      disabled={fontScale === 'xlarge'}
                      aria-label="Aumentar fonte"
                      className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#142340] disabled:opacity-35 cursor-pointer"
                    >
                      <Plus size={13} />
                    </button>
                  </div>

                  {isLeadership && (
                    <button
                      type="button"
                      onClick={() => handleDeleteDevotional(dev.id, dev.title)}
                      aria-label={`Excluir ${dev.title}`}
                      title="Excluir Devocional"
                      className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                    >
                      <Trash2 size={16} />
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

              {/* Scrollable Editorial Body */}
              <div className="flex-1 overflow-y-auto">
                {/* Cover Banner or Embedded Video */}
                {ytEmbed ? (
                  <div className="aspect-video w-full bg-black">
                    <iframe
                      src={ytEmbed}
                      title={dev.title}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full bg-[#071024] overflow-hidden">
                    <MediaCover
                      src={coverSrc}
                      fallbackSrc={fallbackCover}
                      alt={dev.title}
                      className="w-full h-full object-cover"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#071024]/85 via-[#071024]/25 to-transparent"
                      aria-hidden="true"
                    />
                  </div>
                )}

                <div className="px-4 sm:px-8 py-6 sm:py-8 max-w-[68ch] mx-auto space-y-6">
                  {/* Editorial Heading */}
                  <div className="space-y-2.5 border-b border-slate-100 dark:border-[#1f2e4a] pb-5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {dev.date && (
                        <span className="font-semibold tabular-nums">
                          {formatDatePtBr(dev.date)}
                        </span>
                      )}
                      {dev.date && dev.authorName && (
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      )}
                      {dev.authorName && <span>{dev.authorName}</span>}
                    </div>

                    <h2
                      id="devotional-reader-title"
                      className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight break-words text-balance"
                    >
                      {dev.title}
                    </h2>

                    {dev.bibleRef && (
                      <p className="text-sm sm:text-base font-semibold text-blue-700 dark:text-cyan-300 italic break-words">
                        {dev.bibleRef}
                      </p>
                    )}

                    {/* Editorial review / publish action inside reader */}
                    {!isPublished && (
                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          {dev.stage === 'review'
                            ? 'Aguardando revisão editorial para aprovação.'
                            : 'Texto aprovado. Aguardando publicação oficial.'}
                        </span>
                        {canAdvance && (
                          <button
                            type="button"
                            disabled={stageUpdatingId === dev.id}
                            onClick={() => handleAdvanceStage(dev)}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
                          >
                            <FileCheck2 size={14} />
                            <span>
                              {stageUpdatingId === dev.id
                                ? 'Salvando...'
                                : dev.stage === 'review'
                                ? 'Aprovar texto'
                                : 'Publicar'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* External non-image / non-YouTube attachment link */}
                  {dev.mediaUrl && !ytEmbed && !isImage && (
                    <a
                      href={dev.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 bg-blue-600/10 dark:bg-sky-500/15 text-blue-700 dark:text-cyan-300 rounded-xl text-xs font-semibold hover:underline"
                    >
                      <ExternalLink size={14} />
                      <span>Abrir mídia / anexo ilustrativo</span>
                    </a>
                  )}

                  {/* Main Reading Prose */}
                  <div
                    className={`${readingBodyClass} text-slate-800 dark:text-slate-200 whitespace-pre-line font-normal break-words`}
                  >
                    {dev.content}
                  </div>

                  {/* Read confirmation bar */}
                  <div className="pt-5 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleRead(dev.id)}
                      className={`inline-flex items-center justify-center gap-2 w-full min-[400px]:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                        userHasRead
                          ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>
                        {userHasRead
                          ? 'Você marcou como lido'
                          : 'Confirmar leitura ("Eu li")'}
                      </span>
                    </button>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {devReads.length}
                      </span>{' '}
                      {devReads.length === 1 ? 'membro leu' : 'membros leram'}
                      {devReads.length > 0 && (
                        <span
                          className="ml-1 text-slate-500 dark:text-slate-400"
                          title={devReads.map((r) => r.userName).join(', ')}
                        >
                          ({devReads.slice(0, 3).map((r) => r.userName.split(' ')[0]).join(', ')}
                          {devReads.length > 3 ? '...' : ''})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Comments Section (only for published devotionals allowing comments) */}
                  {dev.allowComments && isPublished && (
                    <div className="pt-5 border-t border-slate-100 dark:border-[#1f2e4a] space-y-4">
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        <MessageSquare
                          size={15}
                          className="text-blue-600 dark:text-cyan-300"
                          aria-hidden="true"
                        />
                        <span>Comentários ({devComments.length})</span>
                      </div>

                      {devComments.length > 0 && (
                        <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
                          {devComments.map((comment) => (
                            <div key={comment.id} className="py-3 first:pt-0 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {comment.userName}
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  {comment.createdAt && (
                                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                      {new Date(comment.createdAt).toLocaleDateString('pt-BR', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  )}
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDeleteComment(comment.id, comment.userName)
                                      }
                                      aria-label={`Excluir comentário de ${comment.userName}`}
                                      title="Excluir comentário (Administrador)"
                                      className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed break-words">
                                {comment.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-col min-[375px]:flex-row gap-2">
                        <input
                          type="text"
                          placeholder="Deixe uma reflexão ou agradecimento..."
                          value={commentTexts[dev.id] || ''}
                          onChange={(e) =>
                            setCommentTexts((prev) => ({
                              ...prev,
                              [dev.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddComment(dev.id);
                            }
                          }}
                          className="flex-1 min-w-0 min-h-[42px] text-xs sm:text-sm px-3.5 py-2 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                        />
                        <button
                          type="button"
                          disabled={submittingComment || !(commentTexts[dev.id] || '').trim()}
                          onClick={() => handleAddComment(dev.id)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          <Send size={14} />
                          <span>Comentar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: New Devotional (Any approved member can create manually; enters review) */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-devotional-title"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-xl w-full p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto border border-slate-200 dark:border-[#1f2e4a]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <h3
                id="new-devotional-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white"
              >
                Novo Devocional Ministerial
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar formulário"
                className="text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white p-1.5 -mr-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateDevotional} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Tema do Devocional *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Coração de Adorador, A Excelência no Altar"
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Referência Bíblica
                  </label>
                  <input
                    type="text"
                    value={bibleRef}
                    onChange={(e) => setBibleRef(e.target.value)}
                    placeholder="Ex: Salmos 100:1-5, João 4:23-24"
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Data da Leitura *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Mídia Ilustrativa (URL opcional de imagem ou vídeo do YouTube)
                </label>
                <div className="relative">
                  <input
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=... ou https://.../imagem.jpg"
                    className="w-full min-w-0 min-h-[40px] pl-9 pr-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 text-xs"
                  />
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                    {mediaUrl && isLikelyImageUrl(mediaUrl) ? (
                      <ImageIcon size={14} />
                    ) : (
                      <Video size={14} />
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Opcional. Se não informar uma imagem, o card utilizará uma capa visual padrão do ministério.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Texto do Devocional *
                </label>
                <textarea
                  rows={6}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Escreva a mensagem inspiradora para a equipe de música..."
                  className="w-full min-w-0 px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 text-xs sm:text-sm leading-relaxed"
                />
              </div>

              <div className="flex items-start gap-2.5 pt-1">
                <input
                  type="checkbox"
                  id="allowComments"
                  checked={allowComments}
                  onChange={(e) => setAllowComments(e.target.checked)}
                  className="mt-0.5 rounded-sm border-slate-300 dark:border-[#24395e] text-blue-600 focus:ring-blue-500"
                />
                <label
                  htmlFor="allowComments"
                  className="font-semibold text-slate-700 dark:text-slate-200 leading-snug"
                >
                  Permitir comentários da equipe neste devocional
                </label>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Todo novo devocional é enviado inicialmente para revisão editorial e só é publicado após aprovação e liberação dos responsáveis autorizados.
              </p>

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
                  disabled={submittingDevotional}
                  className="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold disabled:opacity-50 cursor-pointer"
                >
                  {submittingDevotional ? 'Enviando...' : 'Enviar para revisão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
