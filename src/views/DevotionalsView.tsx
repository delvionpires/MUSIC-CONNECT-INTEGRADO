import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Plus,
  CheckCircle,
  MessageSquare,
  Send,
  Trash2,
  Calendar,
  User,
  Heart,
  X,
  ExternalLink,
  Image as ImageIcon,
  Video,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc, updateDoc,
  deleteDoc,
  addDoc,
  serverTimestamp,
} from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { Devotional, DevotionalComment, DevotionalRead } from '../types';
import { formatDatePtBr } from '../utils/formatters';


import { NotificationPermissionBanner } from '../components/NotificationPermissionBanner';
import { BRASILIA_TIMEZONE } from '../utils/devotionalHelper';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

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

export const DevotionalsView: React.FC = () => {
  const { user, userProfile, isApproved, isAdmin, isLeadership } = useAuth();
  const { assertOnline } = useOfflineSync();

  const [devotionals, setDevotionals] = useState<Devotional[]>([]);
  const [reads, setReads] = useState<DevotionalRead[]>([]);
  const [comments, setComments] = useState<DevotionalComment[]>([]);
  const [loading, setLoading] = useState(true);

  // New Devotional Modal (Any approved member can create)
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [bibleRef, setBibleRef] = useState('');
  const [content, setContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [allowComments, setAllowComments] = useState(true);
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);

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
            title: data.title || '', stage:data.stage,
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
        // Stale-While-Revalidate: save fresh snapshot to local IndexedDB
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

  // Toggle "Eu Li" confirmation
  const handleToggleRead = async (devotionalId: string) => {
    if (!assertOnline('Confirmar Leitura')) return;
    if (!user) return;
    const readId = `${devotionalId}_${user.uid}`;
    const alreadyRead = reads.some((r) => r.devotionalId === devotionalId && r.userId === user.uid);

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
      setCommentTexts({ ...commentTexts, [devotionalId]: '' });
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

  // Create Devotional (Any approved member can create manually)
  const handleCreateDevotional = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline('Enviar para revisão')) return;
    if (!user || !isApproved) return;

    try {
      const author = userProfile?.displayName || 'Membro';

      await addDoc(collection(db, 'devotionals'), {
        stage:'review',
        title: title.trim(),
        bibleRef: bibleRef.trim(),
        scripture: bibleRef.trim(), // backward compatibility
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
    }
  };

  // Delete Devotional (Leadership and Admin)
  const handleDeleteDevotional = async (devId: string, devTitle: string) => {
    if (!isLeadership) return;
    if (!window.confirm(`Tem certeza que deseja excluir o devocional "${devTitle}"?`)) return;

    try {
      await deleteDoc(doc(db, 'devotionals', devId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `devotionals/${devId}`);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Push Notification Banner */}
      <NotificationPermissionBanner />

      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <BookOpen className="text-blue-600 dark:text-blue-400" size={24} />
            <span>Devocionais do Ministério</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Palavras de encorajamento, fundamentação bíblica para o louvor e edificação mútua da equipe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {/* Any approved member can create devotionals manually */}
          {isApproved && (
            <button
              onClick={() => {
                setTitle('');
                setBibleRef('');
                setContent('');
                setMediaUrl('');
                setDate(new Date().toISOString().split('T')[0]);
                setModalOpen(true);
              }}
              className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Plus size={15} />
              <span>Novo Devocional</span>
            </button>
          )}
        </div>
      </div>

      {/* Devotionals List */}
      {loading ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center text-slate-400">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando devocionais...</span>
        </div>
      ) : devotionals.length === 0 ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center">
          <BookOpen size={38} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            Nenhum devocional publicado ainda
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Compartilhe uma mensagem bíblica, reflexão ou testemunho de louvor com todo o ministério.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {devotionals.map((dev) => {
            const devReads = reads.filter((r) => r.devotionalId === dev.id);
            const userHasRead = user ? devReads.some((r) => r.userId === user.uid) : false;
            const devComments = comments.filter((c) => c.devotionalId === dev.id);
            const ytEmbed = getYouTubeEmbedUrl(dev.mediaUrl);
            const isImage = isLikelyImageUrl(dev.mediaUrl);

            return (
              <article
                key={dev.id}
                className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs overflow-hidden transition-all hover:border-slate-300 dark:hover:border-slate-700"
              >
                {/* Header */}
                <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                      <span className="flex items-center gap-1 font-medium">
                        <Calendar size={13} className="text-blue-600 dark:text-blue-400" />
                        {formatDatePtBr(dev.date)}
                      </span>
                      {dev.authorName && (
                        <>
                          <span>•</span>
                          <span className="flex items-center gap-1">
                            <User size={13} className="text-slate-400" />
                            {dev.authorName}
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                      {dev.title}
                    </h2>

                     {dev.stage && dev.stage !== 'published' && <div className="my-3 text-sm">
                      {dev.stage==='review'?'Em revisão':'Aguardando publicação'}
                      {dev.createdBy!==user.uid && <button className="ml-3 text-blue-500 font-bold" onClick={async()=>{
                        try{await updateDoc(doc(db,'devotionals',dev.id),{stage:dev.stage==='review'?'approved':'published'})}
                        catch(error){handleFirestoreError(error,OperationType.UPDATE,'devotionals')}
                      }}>{dev.stage==='review'?'Aprovar texto':'Publicar'}</button>}
                    </div>}
                    {dev.bibleRef && (
                      <div className="mt-2 pl-3 border-l-2 border-blue-600 py-0.5">
                        <p className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5 italic">
                          <Heart size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>{dev.bibleRef}</span>
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Actions for leadership or author */}
                  {isLeadership && (
                    <button
                      type="button"
                      onClick={() => handleDeleteDevotional(dev.id, dev.title)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg transition-colors self-start cursor-pointer"
                      title="Excluir Devocional"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                {/* Media Illustration (Optional image or video) */}
                {dev.mediaUrl && (
                  <div className="px-5 sm:px-6 pt-4">
                    {ytEmbed ? (
                      <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black">
                        <iframe
                          src={ytEmbed}
                          title={dev.title}
                          className="w-full h-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    ) : isImage ? (
                      <div className="max-h-96 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-850 flex items-center justify-center">
                        <img
                          src={dev.mediaUrl}
                          alt={dev.title}
                          className="max-h-96 w-full object-contain"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                      </div>
                    ) : (
                      <a
                        href={dev.mediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-3 py-2 bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 rounded-xl text-xs font-semibold hover:underline"
                      >
                        <ExternalLink size={13} />
                        <span>Abrir Mídia / Anexo Ilustrativo</span>
                      </a>
                    )}
                  </div>
                )}

                {/* Content - Editorial Typography */}
                <div className="p-5 sm:p-6 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line font-normal">
                  {dev.content}
                </div>

                {/* "Eu li" Read Confirmation bar */}
                <div className="px-5 sm:px-6 py-3 bg-slate-50/70 dark:bg-slate-850/50 border-t border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => handleToggleRead(dev.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer text-xs ${
                      userHasRead
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <CheckCircle
                      size={14}
                      className={userHasRead ? 'text-emerald-600 fill-emerald-600' : 'text-slate-400'}
                    />
                    <span>{userHasRead ? 'Você marcou como lido' : 'Marcar como Lido ("Eu li")'}</span>
                  </button>

                  <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                    <span className="font-bold text-slate-800 dark:text-slate-200">{devReads.length}</span>{' '}
                    {devReads.length === 1 ? 'membro leu' : 'membros leram'}
                    {devReads.length > 0 && (
                      <span className="ml-1 text-slate-400" title={devReads.map((r) => r.userName).join(', ')}>
                        ({devReads.slice(0, 3).map((r) => r.userName.split(' ')[0]).join(', ')}
                        {devReads.length > 3 ? '...' : ''})
                      </span>
                    )}
                  </div>
                </div>

                {/* Comments Section */}
                {dev.allowComments && (!dev.stage || dev.stage==='published') && (
                  <div className="p-5 sm:p-6 bg-slate-50/40 dark:bg-slate-850/30 space-y-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <MessageSquare size={14} className="text-blue-600 dark:text-blue-400" />
                      <span>Comentários ({devComments.length})</span>
                    </div>

                    {devComments.length > 0 && (
                      <div className="space-y-2">
                        {devComments.map((comment) => (
                          <div
                            key={comment.id}
                            className="bg-white dark:bg-slate-850 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/80 text-xs shadow-2xs"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {comment.userName}
                              </span>
                              <div className="flex items-center gap-2">
                                {comment.createdAt && (
                                  <span className="text-[10px] text-slate-400">
                                    {new Date(comment.createdAt).toLocaleDateString('pt-BR', {
                                      day: '2-digit',
                                      month: '2-digit',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                )}
                                {/* Admin can delete comments */}
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteComment(comment.id, comment.userName)}
                                    className="text-slate-400 hover:text-rose-600 transition-colors p-0.5 cursor-pointer"
                                    title="Excluir comentário (Administrador)"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                              {comment.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* New comment input */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Deixe uma reflexão ou agradecimento..."
                        value={commentTexts[dev.id] || ''}
                        onChange={(e) =>
                          setCommentTexts({ ...commentTexts, [dev.id]: e.target.value })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddComment(dev.id);
                          }
                        }}
                        className="flex-1 text-xs px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        disabled={submittingComment || !(commentTexts[dev.id] || '').trim()}
                        onClick={() => handleAddComment(dev.id)}
                        className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors disabled:opacity-40 flex items-center gap-1 shadow-xs cursor-pointer"
                      >
                        <Send size={13} />
                        <span className="hidden sm:inline">Comentar</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: New Devotional (Any approved member can create) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto border border-slate-200/80 dark:border-slate-800/80">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Novo Devocional Ministerial
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateDevotional} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tema do Devocional *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Coração de Adorador, A Excelência no Altar, O Som da Gratidão"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Referência Bíblica
                  </label>
                  <input
                    type="text"
                    value={bibleRef}
                    onChange={(e) => setBibleRef(e.target.value)}
                    placeholder="Ex: Salmos 100:1-5, João 4:23-24"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data da Leitura *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mídia Ilustrativa (URL opcional de imagem ou vídeo do YouTube)
                </label>
                <div className="relative">
                  <input
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=... ou https://.../imagem.jpg"
                    className="w-full pl-8 pr-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100 text-xs"
                  />
                  <div className="absolute left-2.5 top-2.5 text-slate-400">
                    <Video size={14} />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Você pode colar um link de clipe do YouTube ou imagem para enriquecer o estudo.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Texto do Devocional *
                </label>
                <textarea
                  rows={6}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Escreva a mensagem inspiradora para a equipe de música..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="allowComments"
                  checked={allowComments}
                  onChange={(e) => setAllowComments(e.target.checked)}
                  className="rounded-sm border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500"
                />
                <label htmlFor="allowComments" className="font-semibold text-slate-700 dark:text-slate-300">
                  Permitir comentários da equipe neste devocional
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-semibold shadow-xs"
                >
                  Enviar para revisão
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
