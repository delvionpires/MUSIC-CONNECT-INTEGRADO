import React, { useEffect, useState } from 'react';
import {
  Music,
  Plus,
  Share2,
  Printer,
  Edit2,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  ExternalLink,
  Calendar,
  Search,
  BookOpen,
  X,
  AlertTriangle,
  FileText,
  Video,
  Sun,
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
  serverTimestamp,
} from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { MinistryEvent, Repertoire, RepertoireSongItem, Song } from '../types';
import {
  formatDatePtBr,
  generateRepertoireWhatsAppText,
  openWhatsAppShare,
} from '../utils/formatters';
import { REPERTOIRE_TEMPLATES, createInitialSlots } from '../utils/repertoireTemplates';

import { SongChordViewerModal } from '../components/SongChordViewerModal';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

export const RepertoiresView: React.FC = () => {
  const { user, userProfile, isMinister, isLeadership, isAdmin, canViewPrivateNotes } = useAuth();
  const { assertOnline } = useOfflineSync();
  const canManageRepertoires = isMinister || isLeadership || isAdmin;

  const [repertoires, setRepertoires] = useState<Repertoire[]>([]);
  const [songLibrary, setSongLibrary] = useState<Song[]>([]);
  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [loading, setLoading] = useState(true);

  // Print state
  const [printRepertoire, setPrintRepertoire] = useState<Repertoire | null>(null);

  // Stage Mode Setlist Viewer state (enables sequence navigation & swipe)
  const [activeSetlistViewer, setActiveSetlistViewer] = useState<{
    songs: (Song | RepertoireSongItem)[];
    index: number;
    title: string;
  } | null>(null);

  // Editor Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState<'quinta' | 'domingo' | 'personalizado'>('domingo');
  const [selectedEventId, setSelectedEventId] = useState('');
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [songs, setSongs] = useState<RepertoireSongItem[]>([]);
  const [offeringSong, setOfferingSong] = useState<RepertoireSongItem>({
    position: 99,
    title: '',
    key: '',
    link: '',
    youtubeUrl: '',
    chordsUrl: '',
    minister: '',
    notes: '',
  });
  const [postSermonSong, setPostSermonSong] = useState<RepertoireSongItem>({
    position: 100,
    title: '',
    key: '',
    link: '',
    youtubeUrl: '',
    chordsUrl: '',
    minister: '',
    notes: '',
  });

  // Song Library Selector Modal
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [pickingTarget, setPickingTarget] = useState<'slot' | 'offering' | 'postSermon'>('slot');
  const [pickingIndex, setPickingIndex] = useState<number>(0);
  const [searchLibrary, setSearchLibrary] = useState('');

  // Load cached repertoires from IndexedDB on initial mount (Stale-While-Revalidate)
  useEffect(() => {
    if (user?.uid) {
      getOfflineItems<Repertoire>('repertoires', user.uid).then((cached) => {
        if (cached && cached.length > 0) {
          setRepertoires((prev) => (prev.length === 0 ? cached : prev));
          setLoading(false);
        }
      });
    }
  }, [user?.uid]);

  // Load repertoires
  useEffect(() => {
    const q = query(collection(db, 'repertoires'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Repertoire[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            template: data.template || 'domingo',
            eventId: data.eventId,
            eventTitle: data.eventTitle,
            date: data.date,
            songs: data.songs || [],
            offeringSong: data.offeringSong,
            postSermonSong: data.postSermonSong,
            notes: data.notes,
            privateNotes: data.privateNotes,
            createdBy: data.createdBy,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setRepertoires(list);
        setLoading(false);
        // Save fresh snapshot to IndexedDB
        if (user?.uid) {
          saveOfflineItems('repertoires', list, user.uid);
        }
      },
      (err) => {
        console.warn('Conexão ao Firestore indisponível. Mantendo dados do cache offline:', err);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Load song library for quick selection
  useEffect(() => {
    const q = query(collection(db, 'songs'), orderBy('title', 'asc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Song[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            title: data.title || '',
            defaultKey: data.defaultKey || data.key || 'G',
            key: data.key || data.defaultKey || 'G',
            youtubeUrl: data.youtubeUrl || data.link || '',
            link: data.link || data.youtubeUrl || '',
            chordsUrl: data.chordsUrl || '',
            minister: data.minister || '',
            notes: data.notes || '',
            createdBy: data.createdBy,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setSongLibrary(list);
      },
      (err) => {
        console.error('Erro ao buscar biblioteca de músicas:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load events for optional linkage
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
      },
      (err) => {
        console.error('Erro ao buscar eventos:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Helper: Check if a song was played in the last 30 days
  const getRecentPlayAlert = (songTitle?: string, currentRepDate?: string) => {
    if (!songTitle || !songTitle.trim()) return null;
    const norm = songTitle.trim().toLowerCase();
    const refDate = currentRepDate ? new Date(currentRepDate + 'T12:00:00') : new Date();

    for (const r of repertoires) {
      if (editingId && r.id === editingId) continue;
      if (!r.date) continue;
      const rDate = new Date(r.date + 'T12:00:00');
      if (isNaN(rDate.getTime())) continue;

      const diffDays = Math.round((refDate.getTime() - rDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays <= 30) {
        const hasIt =
          (r.songs || []).some((s) => s.title && s.title.trim().toLowerCase() === norm) ||
          (r.offeringSong?.title && r.offeringSong.title.trim().toLowerCase() === norm) ||
          (r.postSermonSong?.title && r.postSermonSong.title.trim().toLowerCase() === norm);

        if (hasIt) {
          return {
            date: r.date,
            daysAgo: diffDays,
            title: r.title,
          };
        }
      }
    }
    return null;
  };

  // Open modal for Create
  const handleOpenCreate = () => {
    setEditingId(null);
    setTitle('Repertório de Louvor');
    setTemplate('domingo');
    setSelectedEventId('');
    setDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setPrivateNotes('');
    setSongs(createInitialSlots('domingo'));
    setOfferingSong({ position: 99, title: '', key: '', link: '', youtubeUrl: '', chordsUrl: '', minister: '', notes: '' });
    setPostSermonSong({ position: 100, title: '', key: '', link: '', youtubeUrl: '', chordsUrl: '', minister: '', notes: '' });
    setEditorOpen(true);
  };

  // Open modal for Edit
  const handleOpenEdit = (rep: Repertoire) => {
    setEditingId(rep.id);
    setTitle(rep.title);
    setTemplate(rep.template);
    setSelectedEventId(rep.eventId || '');
    setDate(rep.date || '');
    setNotes(rep.notes || '');
    setPrivateNotes(rep.privateNotes || '');
    setSongs(rep.songs && rep.songs.length > 0 ? rep.songs : createInitialSlots(rep.template));
    setOfferingSong(rep.offeringSong || { position: 99, title: '', key: '', link: '', youtubeUrl: '', chordsUrl: '', minister: '', notes: '' });
    setPostSermonSong(rep.postSermonSong || { position: 100, title: '', key: '', link: '', youtubeUrl: '', chordsUrl: '', minister: '', notes: '' });
    setEditorOpen(true);
  };

  // Move song slot up
  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const updated = [...songs];
    const temp = updated[index];
    updated[index] = updated[index - 1];
    updated[index - 1] = temp;
    updated.forEach((s, idx) => {
      s.position = idx + 1;
    });
    setSongs(updated);
  };

  // Move song slot down
  const handleMoveDown = (index: number) => {
    if (index === songs.length - 1) return;
    const updated = [...songs];
    const temp = updated[index];
    updated[index] = updated[index + 1];
    updated[index + 1] = temp;
    updated.forEach((s, idx) => {
      s.position = idx + 1;
    });
    setSongs(updated);
  };

  // Add new slot
  const handleAddSlot = () => {
    setSongs([
      ...songs,
      {
        position: songs.length + 1,
        title: '',
        key: '',
        link: '',
        youtubeUrl: '',
        chordsUrl: '',
        minister: '',
        notes: '',
      },
    ]);
  };

  // Remove slot
  const handleRemoveSlot = (index: number) => {
    const updated = songs.filter((_, idx) => idx !== index);
    updated.forEach((s, idx) => {
      s.position = idx + 1;
    });
    setSongs(updated);
  };

  // Update song field
  const handleUpdateSongField = (
    index: number,
    field: keyof RepertoireSongItem,
    value: string
  ) => {
    const updated = [...songs];
    updated[index] = { ...updated[index], [field]: value };
    // Synchronize link with youtubeUrl if user edits youtubeUrl
    if (field === 'youtubeUrl') {
      updated[index].link = value;
    }
    setSongs(updated);
  };

  // Open library picker for a slot
  const handlePickFromLibrary = (target: 'slot' | 'offering' | 'postSermon', index = 0) => {
    setPickingTarget(target);
    setPickingIndex(index);
    setSearchLibrary('');
    setSongPickerOpen(true);
  };

  // Apply selected song from library
  const handleApplyPickedSong = (song: Song) => {
    const pickedKey = song.defaultKey || song.key;
    const pickedYt = song.youtubeUrl || song.link || '';
    const pickedChords = song.chordsUrl || '';

    if (pickingTarget === 'slot') {
      const updated = [...songs];
      updated[pickingIndex] = {
        ...updated[pickingIndex],
        songId: song.id,
        title: song.title,
        key: pickedKey || updated[pickingIndex].key,
        link: pickedYt || updated[pickingIndex].link,
        youtubeUrl: pickedYt || updated[pickingIndex].youtubeUrl,
        chordsUrl: pickedChords || updated[pickingIndex].chordsUrl,
        minister: song.minister || updated[pickingIndex].minister,
      };
      setSongs(updated);
    } else if (pickingTarget === 'offering') {
      setOfferingSong({
        ...offeringSong,
        songId: song.id,
        title: song.title,
        key: pickedKey || offeringSong.key,
        link: pickedYt || offeringSong.link,
        youtubeUrl: pickedYt || offeringSong.youtubeUrl,
        chordsUrl: pickedChords || offeringSong.chordsUrl,
        minister: song.minister || offeringSong.minister,
      });
    } else if (pickingTarget === 'postSermon') {
      setPostSermonSong({
        ...postSermonSong,
        songId: song.id,
        title: song.title,
        key: pickedKey || postSermonSong.key,
        link: pickedYt || postSermonSong.link,
        youtubeUrl: pickedYt || postSermonSong.youtubeUrl,
        chordsUrl: pickedChords || postSermonSong.chordsUrl,
        minister: song.minister || postSermonSong.minister,
      });
    }
    setSongPickerOpen(false);
  };

  // Save repertoire with automatic song library registration
  const handleSaveRepertoire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline('Salvar Repertório')) return;
    if (!user || !canManageRepertoires) return;

    // Filter out completely blank slots
    const validSongs = songs.filter((s) => s.title && s.title.trim().length > 0);
    const matchedEvent = events.find((ev) => ev.id === selectedEventId);

    const payload = {
      title: title.trim(),
      template,
      eventId: selectedEventId || '',
      eventTitle: matchedEvent?.title || '',
      date: date || '',
      notes: notes.trim(),
      privateNotes: privateNotes.trim(),
      songs: validSongs,
      offeringSong: offeringSong.title?.trim() ? offeringSong : null,
      postSermonSong: postSermonSong.title?.trim() ? postSermonSong : null,
      updatedAt: serverTimestamp(),
    };

    try {
      if (editingId) {
        await updateDoc(doc(db, 'repertoires', editingId), payload);
      } else {
        const docRef = await addDoc(collection(db, 'repertoires'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      // Automatically register any newly typed songs into the songs acervo library
      const songsToCheck = [
        ...validSongs,
        ...(offeringSong.title?.trim() ? [offeringSong] : []),
        ...(postSermonSong.title?.trim() ? [postSermonSong] : []),
      ];

      for (const item of songsToCheck) {
        if (!item.title || !item.title.trim()) continue;
        const norm = item.title.trim().toLowerCase();
        const existsInLib = songLibrary.some(
          (lib) => lib.title.trim().toLowerCase() === norm
        );

        if (!existsInLib) {
          try {
            await addDoc(collection(db, 'songs'), {
              title: item.title.trim(),
              defaultKey: item.key || 'G',
              key: item.key || 'G',
              youtubeUrl: item.youtubeUrl || item.link || '',
              link: item.youtubeUrl || item.link || '',
              chordsUrl: item.chordsUrl || '',
              minister: item.minister || '',
              notes: item.notes || '',
              createdBy: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (songErr) {
            console.warn('Erro ao auto-cadastrar música no acervo:', songErr);
          }
        }
      }

      setEditorOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'repertoires');
    }
  };

  // Delete repertoire
  const handleDeleteRepertoire = async (repId: string, repTitle: string) => {
    if (!assertOnline('Excluir Repertório')) return;
    if (!canManageRepertoires) return;
    if (!window.confirm(`Deseja realmente excluir o repertório "${repTitle}"?`)) return;

    try {
      await deleteDoc(doc(db, 'repertoires', repId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `repertoires/${repId}`);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Clean Printable View */}
      {printRepertoire && (
        <div className="hidden print:block p-8 bg-white text-black max-w-4xl mx-auto">
          <div className="border-b-2 border-black pb-4 mb-6">
            <h1 className="text-2xl font-bold uppercase tracking-wider">
              MAVN Music Connect - Repertório Oficial
            </h1>
            <h2 className="text-xl font-bold mt-1">{printRepertoire.title}</h2>
            <div className="flex gap-4 text-sm mt-2 text-slate-700">
              {printRepertoire.date && <span>Data: {formatDatePtBr(printRepertoire.date)}</span>}
              {printRepertoire.eventTitle && <span>Culto: {printRepertoire.eventTitle}</span>}
            </div>
            {printRepertoire.notes && (
              <p className="mt-2 text-xs italic">
                Observações de Louvor: {printRepertoire.notes}
              </p>
            )}
          </div>

          <h3 className="text-base font-bold uppercase border-b border-black pb-1 mb-4">
            Sequência de Músicas
          </h3>

          <table className="w-full text-left border-collapse mb-6 text-sm">
            <thead>
              <tr className="border-b border-black">
                <th className="py-2 w-12 font-bold">#</th>
                <th className="py-2 font-bold">Música</th>
                <th className="py-2 w-20 font-bold">Tom</th>
                <th className="py-2 font-bold">Ministro</th>
                <th className="py-2 font-bold">Observação</th>
              </tr>
            </thead>
            <tbody>
              {(printRepertoire.songs || [])
                .filter((s) => s.title && s.title.trim())
                .map((song, idx) => (
                  <tr key={idx} className="border-b border-slate-300">
                    <td className="py-2 font-bold">{idx + 1}</td>
                    <td className="py-2 font-semibold">{song.title}</td>
                    <td className="py-2">{song.key || '-'}</td>
                    <td className="py-2">{song.minister || '-'}</td>
                    <td className="py-2 text-xs">{song.notes || '-'}</td>
                  </tr>
                ))}
            </tbody>
          </table>

          {printRepertoire.offeringSong?.title && (
            <div className="mb-4 text-sm">
              <strong>Música de Oferta:</strong> {printRepertoire.offeringSong.title}{' '}
              {printRepertoire.offeringSong.key ? `(Tom: ${printRepertoire.offeringSong.key})` : ''}{' '}
              {printRepertoire.offeringSong.minister ? `- Min.: ${printRepertoire.offeringSong.minister}` : ''}
            </div>
          )}

          {printRepertoire.postSermonSong?.title && (
            <div className="mb-6 text-sm">
              <strong>Música Pós-Palavra:</strong> {printRepertoire.postSermonSong.title}{' '}
              {printRepertoire.postSermonSong.key ? `(Tom: ${printRepertoire.postSermonSong.key})` : ''}{' '}
              {printRepertoire.postSermonSong.minister ? `- Min.: ${printRepertoire.postSermonSong.minister}` : ''}
            </div>
          )}

          <div className="text-xs text-slate-500 text-center border-t border-black pt-4">
            MAVN Music Connect - Ministério de Música. Observações privadas omitidas da impressão.
          </div>
        </div>
      )}

      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <Music className="text-blue-600 dark:text-blue-400" size={24} />
            <span>Repertórios de Louvor</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Planejamento de sequências flexíveis, cifras, tons e integração com a biblioteca de músicas.
          </p>
        </div>

        {canManageRepertoires && (
          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors self-start cursor-pointer"
          >
            <Plus size={15} />
            <span>Criar Repertório</span>
          </button>
        )}
      </div>

      {/* Repertoire List */}
      {loading ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center text-slate-400">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando repertórios...</span>
        </div>
      ) : repertoires.length === 0 ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center">
          <Music size={38} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            Nenhum repertório criado ainda
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Ministros, Coordenador(a) e administrador podem criar listas de músicas com sequências para quintas, domingos ou personalizadas.
          </p>
        </div>
      ) : (
        <div className="space-y-5 print:hidden">
          {repertoires.map((rep) => {
            const validDisplaySongs = (rep.songs || []).filter((s) => s.title && s.title.trim().length > 0);

            return (
              <div
                key={rep.id}
                className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs overflow-hidden hover:border-slate-300 dark:hover:border-slate-700 transition-all"
              >
                <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                        {REPERTOIRE_TEMPLATES[rep.template]?.name || rep.template}
                      </span>
                      {rep.date && (
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                          {formatDatePtBr(rep.date)}
                        </span>
                      )}
                      {rep.eventTitle && (
                        <span className="text-xs text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2.5 py-0.5 rounded-full border border-blue-500/20">
                          Vinculado a: {rep.eventTitle}
                        </span>
                      )}
                    </div>

                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                      {rep.title}
                    </h2>

                    {rep.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                        <strong>Obs:</strong> {rep.notes}
                      </p>
                    )}

                    {/* Private Notes: Visible only to Leadership and Admin */}
                    {canViewPrivateNotes && rep.privateNotes && (
                      <div className="mt-2 p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                        <Lock size={13} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-amber-700 dark:text-amber-300">Nota Privada (Liderança):</strong>{' '}
                          {rep.privateNotes}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Share, Print & Edit Buttons */}
                  <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const text = generateRepertoireWhatsAppText(rep);
                        openWhatsAppShare(text);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                      title="Compartilhar Repertório no WhatsApp"
                    >
                      <Share2 size={13} />
                      <span className="hidden sm:inline">WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPrintRepertoire(rep);
                        setTimeout(() => window.print(), 200);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer border border-slate-200/60 dark:border-slate-700/60"
                      title="Imprimir Repertório em formato limpo"
                    >
                      <Printer size={13} />
                      <span className="hidden sm:inline">Imprimir</span>
                    </button>

                    {validDisplaySongs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSetlistViewer({
                            songs: validDisplaySongs,
                            index: 0,
                            title: rep.title,
                          });
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-xs font-bold transition-colors shadow-2xs cursor-pointer"
                        title="Abrir Setlist no Modo Palco (com Anterior/Próxima e Swipe no Mobile)"
                      >
                        <Sun size={13} className="text-slate-950" />
                        <span className="hidden sm:inline">Setlist Modo Palco</span>
                      </button>
                    )}

                    {canManageRepertoires && (
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(rep)}
                        className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        title="Editar Repertório"
                      >
                        <Edit2 size={15} />
                      </button>
                    )}

                    {canManageRepertoires && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRepertoire(rep.id, rep.title)}
                        className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                        title="Excluir Repertório"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Songs Grid */}
                <div className="p-5 sm:p-6 space-y-3">
                  <h4 className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                    Músicas Cadastradas ({validDisplaySongs.length})
                  </h4>

                  {validDisplaySongs.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">Nenhuma música adicionada na sequência principal.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {validDisplaySongs.map((song, idx) => {
                        const alert = getRecentPlayAlert(song.title, rep.date);
                        const ytLink = song.youtubeUrl || song.link;

                        return (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-850 flex flex-col justify-between gap-2 shadow-2xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="w-5 h-5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold text-[10px] flex items-center justify-center">
                                  {idx + 1}
                                </span>
                                {song.key && (
                                  <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-semibold border border-blue-500/20">
                                    Tom: {song.key}
                                  </span>
                                )}
                              </div>

                              <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                                {song.title}
                              </h5>

                              {song.minister && (
                                <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">
                                  Ministro: {song.minister}
                                </p>
                              )}

                              {song.notes && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic mt-0.5">
                                  {song.notes}
                                </p>
                              )}

                              {/* 30-day repetition warning */}
                              {alert && (
                                <div className="mt-1.5 px-2 py-1 bg-amber-500/10 border border-amber-500/20 rounded-md text-[10px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                                  <AlertTriangle size={11} className="text-amber-600 dark:text-amber-400 shrink-0" />
                                  <span>
                                    Tocada há {alert.daysAgo === 0 ? 'poucas horas' : `${alert.daysAgo} dias`} ({formatDatePtBr(alert.date)})
                                  </span>
                                </div>
                              )}

                              {/* Private note for this song */}
                              {canViewPrivateNotes && song.privateNotes && (
                                <p className="text-[10px] text-amber-700 dark:text-amber-400 font-medium mt-1 bg-amber-500/10 p-1 rounded-sm border border-amber-500/20">
                                  🔒 {song.privateNotes}
                                </p>
                              )}
                            </div>

                            {/* Links: YouTube, Chords and Modo Palco */}
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSetlistViewer({
                                    songs: validDisplaySongs,
                                    index: idx,
                                    title: rep.title,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 border border-amber-500/30 rounded-md text-[10px] font-semibold transition-colors cursor-pointer"
                                title="Abrir esta música no Modo Palco com navegação no Setlist"
                              >
                                <Sun size={10} />
                                <span>Modo Palco</span>
                              </button>

                              {ytLink && (
                                <a
                                  href={ytLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                                >
                                  <Video size={11} />
                                  <span>Vídeo</span>
                                  <ExternalLink size={9} />
                                </a>
                              )}
                              {song.chordsUrl && (
                                <a
                                  href={song.chordsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                                >
                                  <FileText size={11} />
                                  <span>Cifra</span>
                                  <ExternalLink size={9} />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Offering and Post-Sermon Cards if registered */}
                  {(rep.offeringSong?.title || rep.postSermonSong?.title) && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {rep.offeringSong?.title && (
                        <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs">
                          <span className="font-bold text-amber-800 dark:text-amber-300">🌾 Oferta:</span>{' '}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{rep.offeringSong.title}</span>{' '}
                          {rep.offeringSong.key && <span className="font-bold">({rep.offeringSong.key})</span>}
                          {rep.offeringSong.minister && <span className="text-slate-500 dark:text-slate-400"> - Min: {rep.offeringSong.minister}</span>}
                          {(rep.offeringSong.youtubeUrl || rep.offeringSong.link) && (
                            <a
                              href={rep.offeringSong.youtubeUrl || rep.offeringSong.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-2 inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                            >
                              <ExternalLink size={10} />
                              <span>Vídeo</span>
                            </a>
                          )}
                        </div>
                      )}

                      {rep.postSermonSong?.title && (
                        <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl text-xs">
                          <span className="font-bold text-blue-600 dark:text-blue-400">🕊️ Pós-Palavra:</span>{' '}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{rep.postSermonSong.title}</span>{' '}
                          {rep.postSermonSong.key && <span className="font-bold">({rep.postSermonSong.key})</span>}
                          {rep.postSermonSong.minister && <span className="text-slate-500 dark:text-slate-400"> - Min: {rep.postSermonSong.minister}</span>}
                          {(rep.postSermonSong.youtubeUrl || rep.postSermonSong.link) && (
                            <a
                              href={rep.postSermonSong.youtubeUrl || rep.postSermonSong.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-2 inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                            >
                              <ExternalLink size={10} />
                              <span>Vídeo</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Editor Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-4xl w-full p-5 sm:p-6 shadow-2xl animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto border border-slate-200/80 dark:border-slate-800/80">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Editar Repertório de Louvor' : 'Criar Novo Repertório'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRepertoire} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Título do Repertório *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data do Culto
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Vincular a um Culto/Evento Cadastrado
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => {
                    setSelectedEventId(e.target.value);
                    const ev = events.find((x) => x.id === e.target.value);
                    if (ev && ev.date) setDate(ev.date);
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200"
                >
                  <option value="">(Nenhum vínculo automático)</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} - {formatDatePtBr(ev.date)} ({ev.startTime})
                    </option>
                  ))}
                </select>
              </div>

              {/* Songs Sequence */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                    Sequência de Músicas do Culto ({songs.length})
                  </label>
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="flex items-center gap-1 px-3 py-1 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 rounded-lg text-xs font-semibold"
                  >
                    <Plus size={13} />
                    <span>Adicionar Música</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {songs.map((song, index) => {
                    const alert = getRecentPlayAlert(song.title, date);

                    return (
                      <div
                        key={index}
                        className="p-3 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-700 dark:text-slate-300 text-xs">
                            Música #{index + 1}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handlePickFromLibrary('slot', index)}
                              className="px-2 py-1 bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg text-xs font-semibold flex items-center gap-1 hover:bg-sky-50"
                              title="Buscar da Biblioteca"
                            >
                              <BookOpen size={12} />
                              <span>Escolher do Acervo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveUp(index)}
                              disabled={index === 0}
                              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                              title="Mover para Cima"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveDown(index)}
                              disabled={index === songs.length - 1}
                              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                              title="Mover para Baixo"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSlot(index)}
                              className="p-1 text-rose-500 hover:text-rose-700"
                              title="Remover Música"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              placeholder="Nome da música (ou selecione do acervo acima)"
                              value={song.title}
                              onChange={(e) => handleUpdateSongField(index, 'title', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <input
                              type="text"
                              placeholder="Tom (ex: G, Em, Bb)"
                              value={song.key}
                              onChange={(e) => handleUpdateSongField(index, 'key', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        {/* Recent play alert in editor */}
                        {alert && (
                          <div className="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-lg text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle size={13} className="text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>
                              Atenção: Esta música foi tocada há {alert.daysAgo === 0 ? 'poucas horas' : `${alert.daysAgo} dias`} no culto de {formatDatePtBr(alert.date)}.
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="url"
                            placeholder="Link do YouTube (vídeo)"
                            value={song.youtubeUrl || song.link || ''}
                            onChange={(e) => handleUpdateSongField(index, 'youtubeUrl', e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="url"
                            placeholder="Link da Cifra"
                            value={song.chordsUrl || ''}
                            onChange={(e) => handleUpdateSongField(index, 'chordsUrl', e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Ministro"
                            value={song.minister || ''}
                            onChange={(e) => handleUpdateSongField(index, 'minister', e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            placeholder="Observações (ex: ponte forte, entrada suave)"
                            value={song.notes || ''}
                            onChange={(e) => handleUpdateSongField(index, 'notes', e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Offering & Post-Sermon slots */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-amber-50/50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-900 dark:text-amber-300 text-xs">Música de Oferta (Opcional)</span>
                    <button
                      type="button"
                      onClick={() => handlePickFromLibrary('offering')}
                      className="px-2 py-0.5 bg-white dark:bg-slate-800 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-md font-semibold text-[10px]"
                    >
                      Acervo
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Nome da música"
                    value={offeringSong.title}
                    onChange={(e) => setOfferingSong({ ...offeringSong, title: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Tom"
                      value={offeringSong.key}
                      onChange={(e) => setOfferingSong({ ...offeringSong, key: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg text-xs"
                    />
                    <input
                      type="url"
                      placeholder="Link YouTube"
                      value={offeringSong.youtubeUrl || offeringSong.link || ''}
                      onChange={(e) => setOfferingSong({ ...offeringSong, youtubeUrl: e.target.value, link: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="p-3 bg-sky-50/50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-900 dark:text-sky-300 text-xs">Música Pós-Palavra (Opcional)</span>
                    <button
                      type="button"
                      onClick={() => handlePickFromLibrary('postSermon')}
                      className="px-2 py-0.5 bg-white dark:bg-slate-800 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700 rounded-md font-semibold text-[10px]"
                    >
                      Acervo
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Nome da música"
                    value={postSermonSong.title}
                    onChange={(e) => setPostSermonSong({ ...postSermonSong, title: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Tom"
                      value={postSermonSong.key}
                      onChange={(e) => setPostSermonSong({ ...postSermonSong, key: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 rounded-lg text-xs"
                    />
                    <input
                      type="url"
                      placeholder="Link YouTube"
                      value={postSermonSong.youtubeUrl || postSermonSong.link || ''}
                      onChange={(e) => setPostSermonSong({ ...postSermonSong, youtubeUrl: e.target.value, link: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observações Gerais da Equipe
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Instruções para os músicos, momentos de transição..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              {canViewPrivateNotes && (
                <div>
                  <label className="block font-semibold text-amber-800 dark:text-amber-300 mb-1">
                    🔒 Observações Privadas (visíveis apenas para Coordenador(a) e administradores)
                  </label>
                  <textarea
                    rows={2}
                    value={privateNotes}
                    onChange={(e) => setPrivateNotes(e.target.value)}
                    placeholder="Anotações reservadas da coordenação ministerial..."
                    className="w-full px-3 py-2 bg-amber-50/50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-xl text-amber-900 dark:text-amber-200"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-semibold shadow-xs"
                >
                  {editingId ? 'Salvar Alterações' : 'Salvar Repertório'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Song Picker Modal */}
      {songPickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <BookOpen size={16} className="text-sky-600 dark:text-sky-400" />
                <span>Selecionar da Biblioteca</span>
              </h4>
              <button
                type="button"
                onClick={() => setSongPickerOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X size={18} />
              </button>
            </div>

            <div className="py-3">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Pesquisar por título ou ministro..."
                  value={searchLibrary}
                  onChange={(e) => setSearchLibrary(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 divide-y divide-slate-100 dark:divide-slate-800">
              {songLibrary
                .filter((s) => s.title.toLowerCase().includes(searchLibrary.toLowerCase()))
                .map((song) => {
                  const key = song.defaultKey || song.key;
                  return (
                    <div
                      key={song.id}
                      onClick={() => handleApplyPickedSong(song)}
                      className="pt-2 first:pt-0 p-2 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer transition-colors flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{song.title}</p>
                        {song.minister && (
                          <p className="text-[11px] text-sky-700 dark:text-sky-400">Min: {song.minister}</p>
                        )}
                      </div>
                      <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-[10px] font-bold rounded-md">
                        {key}
                      </span>
                    </div>
                  );
                })}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-right">
              <button
                type="button"
                onClick={() => setSongPickerOpen(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-50"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage Mode (Modo Palco) Setlist Viewer with Anterior / Próxima and Touch Swipe */}
      {activeSetlistViewer && (
        <SongChordViewerModal
          isOpen={true}
          onClose={() => setActiveSetlistViewer(null)}
          setlist={activeSetlistViewer.songs}
          initialIndex={activeSetlistViewer.index}
          setlistTitle={activeSetlistViewer.title}
        />
      )}
    </div>
  );
};
