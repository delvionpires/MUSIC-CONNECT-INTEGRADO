import React, { useEffect, useMemo, useState } from 'react';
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
  Search,
  BookOpen,
  X,
  AlertTriangle,
  FileText,
  Video,
  Sun,
  Clock,
  MapPin,
  Users,
  CheckCircle2,
  RefreshCw,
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
import {
  MinistryEvent,
  Repertoire,
  RepertoireSongItem,
  ScheduleItem,
  Song,
} from '../types';
import {
  formatDatePtBr,
  generateRepertoireWhatsAppText,
  openWhatsAppShare,
} from '../utils/formatters';
import { REPERTOIRE_TEMPLATES, createInitialSlots } from '../utils/repertoireTemplates';

import { SongChordViewerModal } from '../components/SongChordViewerModal';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

import coverWorshipImg from '../assets/images/repertoire_cover_worship_1797602258115.jpg';
import coverPianoImg from '../assets/images/repertoire_cover_piano_1797602258287.jpg';
import coverConsoleImg from '../assets/images/repertoire_cover_console_1797602258548.jpg';

const COVER_IMAGES = [coverWorshipImg, coverPianoImg, coverConsoleImg];

type PeriodFilter = 'todos' | 'proximos' | 'recentes';
type TemplateFilter = 'todos' | 'domingo' | 'quinta' | 'personalizado';

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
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

export const RepertoiresView: React.FC = () => {
  const { user, isMinister, isLeadership, isAdmin, canViewPrivateNotes } = useAuth();
  const { assertOnline } = useOfflineSync();
  const canManageRepertoires = isMinister || isLeadership || isAdmin;

  const [repertoires, setRepertoires] = useState<Repertoire[]>([]);
  const [songLibrary, setSongLibrary] = useState<Song[]>([]);
  const [events, setEvents] = useState<MinistryEvent[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Search and filters
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('todos');
  const [templateFilter, setTemplateFilter] = useState<TemplateFilter>('todos');

  // Print state
  const [printRepertoire, setPrintRepertoire] = useState<Repertoire | null>(null);

  // Stage Mode Setlist Viewer state (enables sequence navigation, transposition & swipe)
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

  const todayIso = getLocalTodayIso();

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

  // Load song library for quick selection and chord enrichment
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
            chordsContent: data.chordsContent || '',
            bpm: data.bpm,
            timeSignature: data.timeSignature || '',
            audioUrl: data.audioUrl || '',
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

  // Load events for linkage & service details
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
            endTime: data.endTime,
            location: data.location,
            rehearsalTimes: data.rehearsalTimes,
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

  // Load schedules (read-only) to show team members assigned to linked services
  useEffect(() => {
    const q = query(collection(db, 'schedules'));
    const unsubscribe = onSnapshot(
      q,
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
      },
      (err) => {
        console.warn('Escalas indisponíveis no momento:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Enrich repertoire song items with chord sheet / BPM / audio from library if missing
  const enrichSongsForViewer = (items: RepertoireSongItem[]): RepertoireSongItem[] => {
    return items.map((item) => {
      const libMatch = songLibrary.find(
        (lib) =>
          (item.songId && lib.id === item.songId) ||
          (item.title &&
            lib.title.trim().toLowerCase() === item.title.trim().toLowerCase())
      );
      if (!libMatch) return item;
      return {
        ...item,
        chordsContent: item.chordsContent || libMatch.chordsContent || '',
        chordsUrl: item.chordsUrl || libMatch.chordsUrl || '',
        youtubeUrl: item.youtubeUrl || item.link || libMatch.youtubeUrl || libMatch.link || '',
        link: item.link || item.youtubeUrl || libMatch.link || libMatch.youtubeUrl || '',
        bpm: item.bpm ?? libMatch.bpm,
        timeSignature: item.timeSignature || libMatch.timeSignature || '',
        audioUrl: item.audioUrl || libMatch.audioUrl || '',
      };
    });
  };

  const getLinkedEvent = (rep: Repertoire): MinistryEvent | undefined => {
    if (rep.eventId) {
      const byId = events.find((ev) => ev.id === rep.eventId);
      if (byId) return byId;
    }
    if (rep.date) {
      return events.find((ev) => ev.date === rep.date);
    }
    return undefined;
  };

  // Sort: upcoming (date >= today) chronologically first, then recent past/undated descending
  const sortedRepertoires = useMemo(() => {
    const upcoming = repertoires
      .filter((r) => Boolean(r.date) && (r.date as string) >= todayIso)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const recent = repertoires
      .filter((r) => !r.date || r.date < todayIso)
      .sort((a, b) => {
        if (a.date && b.date && a.date !== b.date) return b.date.localeCompare(a.date);
        if (a.date && !b.date) return -1;
        if (!a.date && b.date) return 1;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });

    return [...upcoming, ...recent];
  }, [repertoires, todayIso]);

  const upcomingCount = useMemo(
    () => repertoires.filter((r) => Boolean(r.date) && (r.date as string) >= todayIso).length,
    [repertoires, todayIso]
  );

  const recentCount = useMemo(
    () => repertoires.filter((r) => !r.date || r.date < todayIso).length,
    [repertoires, todayIso]
  );

  const spotlightRepertoire = useMemo(() => {
    if (sortedRepertoires.length === 0) return null;
    return sortedRepertoires[0];
  }, [sortedRepertoires]);

  const filteredRepertoires = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return sortedRepertoires.filter((rep) => {
      const isUpcoming = Boolean(rep.date) && (rep.date as string) >= todayIso;
      if (periodFilter === 'proximos' && !isUpcoming) return false;
      if (periodFilter === 'recentes' && isUpcoming) return false;

      if (templateFilter !== 'todos' && rep.template !== templateFilter) return false;

      if (!q) return true;

      const linkedEvent = getLinkedEvent(rep);
      const eventSchedules = linkedEvent
        ? schedules.filter((s) => s.eventId === linkedEvent.id)
        : [];

      const songMatches = (rep.songs || []).some(
        (s) =>
          s.title?.toLowerCase().includes(q) ||
          s.key?.toLowerCase().includes(q) ||
          s.minister?.toLowerCase().includes(q)
      );

      const specialMatches =
        rep.offeringSong?.title?.toLowerCase().includes(q) ||
        rep.postSermonSong?.title?.toLowerCase().includes(q);

      const teamMatches = eventSchedules.some(
        (s) =>
          s.memberName.toLowerCase().includes(q) ||
          s.roleName.toLowerCase().includes(q)
      );

      return (
        rep.title.toLowerCase().includes(q) ||
        (rep.eventTitle || '').toLowerCase().includes(q) ||
        (linkedEvent?.title || '').toLowerCase().includes(q) ||
        (linkedEvent?.location || '').toLowerCase().includes(q) ||
        (rep.notes || '').toLowerCase().includes(q) ||
        songMatches ||
        Boolean(specialMatches) ||
        teamMatches
      );
    });
  }, [
    sortedRepertoires,
    searchQuery,
    periodFilter,
    templateFilter,
    todayIso,
    events,
    schedules,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    periodFilter !== 'todos' ||
    templateFilter !== 'todos';

  const handleClearFilters = () => {
    setSearchQuery('');
    setPeriodFilter('todos');
    setTemplateFilter('todos');
  };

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

      const diffDays = Math.round(
        (refDate.getTime() - rDate.getTime()) / (1000 * 60 * 60 * 24)
      );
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
    setDate(todayIso);
    setNotes('');
    setPrivateNotes('');
    setSongs(createInitialSlots('domingo'));
    setOfferingSong({
      position: 99,
      title: '',
      key: '',
      link: '',
      youtubeUrl: '',
      chordsUrl: '',
      minister: '',
      notes: '',
    });
    setPostSermonSong({
      position: 100,
      title: '',
      key: '',
      link: '',
      youtubeUrl: '',
      chordsUrl: '',
      minister: '',
      notes: '',
    });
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
    setOfferingSong(
      rep.offeringSong || {
        position: 99,
        title: '',
        key: '',
        link: '',
        youtubeUrl: '',
        chordsUrl: '',
        minister: '',
        notes: '',
      }
    );
    setPostSermonSong(
      rep.postSermonSong || {
        position: 100,
        title: '',
        key: '',
        link: '',
        youtubeUrl: '',
        chordsUrl: '',
        minister: '',
        notes: '',
      }
    );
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
        chordsContent: song.chordsContent || updated[pickingIndex].chordsContent,
        bpm: song.bpm ?? updated[pickingIndex].bpm,
        timeSignature: song.timeSignature || updated[pickingIndex].timeSignature,
        audioUrl: song.audioUrl || updated[pickingIndex].audioUrl,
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
        chordsContent: song.chordsContent || offeringSong.chordsContent,
        bpm: song.bpm ?? offeringSong.bpm,
        timeSignature: song.timeSignature || offeringSong.timeSignature,
        audioUrl: song.audioUrl || offeringSong.audioUrl,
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
        chordsContent: song.chordsContent || postSermonSong.chordsContent,
        bpm: song.bpm ?? postSermonSong.bpm,
        timeSignature: song.timeSignature || postSermonSong.timeSignature,
        audioUrl: song.audioUrl || postSermonSong.audioUrl,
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
        await addDoc(collection(db, 'repertoires'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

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

  const openViewerForRepertoire = (rep: Repertoire, startIndex = 0) => {
    const validSongs = (rep.songs || []).filter((s) => s.title && s.title.trim().length > 0);
    if (validSongs.length === 0) return;
    setActiveSetlistViewer({
      songs: enrichSongsForViewer(validSongs),
      index: startIndex,
      title: rep.title,
    });
  };

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16">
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
              {printRepertoire.offeringSong.minister
                ? `- Min.: ${printRepertoire.offeringSong.minister}`
                : ''}
            </div>
          )}

          {printRepertoire.postSermonSong?.title && (
            <div className="mb-6 text-sm">
              <strong>Música Pós-Palavra:</strong> {printRepertoire.postSermonSong.title}{' '}
              {printRepertoire.postSermonSong.key
                ? `(Tom: ${printRepertoire.postSermonSong.key})`
                : ''}{' '}
              {printRepertoire.postSermonSong.minister
                ? `- Min.: ${printRepertoire.postSermonSong.minister}`
                : ''}
            </div>
          )}

          <div className="text-xs text-slate-500 text-center border-t border-black pt-4">
            MAVN Music Connect - Ministério de Música. Observações privadas omitidas da impressão.
          </div>
        </div>
      )}

      {/* 1. CABEÇALHO */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 print:hidden">
        <div className="min-w-0">
          <p className="dashboard-section-label">Louvor e ministração</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Repertórios
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
            Sequências musicais, tons, cifras com transposição em tempo real e cultos vinculados.
          </p>
        </div>

        {canManageRepertoires && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <Plus size={16} />
            <span>Novo Repertório</span>
          </button>
        )}
      </header>

      {/* 2. DESTAQUE PARA O REPERTÓRIO MAIS RECENTE / PRÓXIMO */}
      {!loading && spotlightRepertoire && (() => {
        const spotSongs = (spotlightRepertoire.songs || []).filter(
          (s) => s.title && s.title.trim().length > 0
        );
        const linkedEv = getLinkedEvent(spotlightRepertoire);
        const spotSchedules = linkedEv
          ? schedules.filter((s) => s.eventId === linkedEv.id)
          : [];
        const isSpotUpcoming =
          Boolean(spotlightRepertoire.date) &&
          (spotlightRepertoire.date as string) >= todayIso;

        return (
          <section
            aria-label="Destaque do repertório"
            className="dashboard-spotlight p-4 sm:p-6 print:hidden"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-6">
              <div className="flex items-start sm:items-center gap-3 sm:gap-5 min-w-0">
                <div className="w-16 h-16 min-[375px]:w-20 min-[375px]:h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-[#24395e]">
                  <MediaCover
                    src={coverWorshipImg}
                    alt={spotlightRepertoire.title}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="dashboard-section-label">
                      {isSpotUpcoming ? 'Próximo repertório' : 'Repertório mais recente'}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {REPERTOIRE_TEMPLATES[spotlightRepertoire.template]?.name ||
                        spotlightRepertoire.template}
                    </span>
                    {spotlightRepertoire.date && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-semibold text-blue-700 dark:text-cyan-300 tabular-nums">
                          {formatDatePtBr(spotlightRepertoire.date)}
                        </span>
                      </>
                    )}
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="tabular-nums text-slate-600 dark:text-slate-300">
                      {spotSongs.length} {spotSongs.length === 1 ? 'música' : 'músicas'}
                    </span>
                  </div>

                  <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug break-words">
                    {spotlightRepertoire.title}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {(linkedEv?.title || spotlightRepertoire.eventTitle) && (
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        Culto: {linkedEv?.title || spotlightRepertoire.eventTitle}
                      </span>
                    )}
                    {linkedEv?.startTime && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock size={12} className="text-blue-600 dark:text-cyan-300" aria-hidden="true" />
                        <span>{linkedEv.startTime}</span>
                      </span>
                    )}
                    {linkedEv?.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} className="text-slate-500 dark:text-slate-400" aria-hidden="true" />
                        <span>{linkedEv.location}</span>
                      </span>
                    )}
                    {spotSchedules.length > 0 && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Users size={12} className="text-blue-600 dark:text-cyan-300" aria-hidden="true" />
                        <span>
                          {spotSchedules.length}{' '}
                          {spotSchedules.length === 1 ? 'integrante' : 'integrantes'}
                        </span>
                      </span>
                    )}
                  </div>

                  {spotSongs.length > 0 && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Sequência:
                      </span>{' '}
                      {spotSongs
                        .slice(0, 4)
                        .map((s) => `${s.title}${s.key ? ` (${s.key})` : ''}`)
                        .join(' · ')}
                      {spotSongs.length > 4 ? ` +${spotSongs.length - 4}` : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {spotSongs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openViewerForRepertoire(spotlightRepertoire, 0)}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Sun size={15} />
                    <span>Modo Palco e Cifras</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const text = generateRepertoireWhatsAppText(spotlightRepertoire);
                    openWhatsAppShare(text);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600/10 hover:bg-emerald-600/18 text-emerald-700 dark:text-emerald-300 border border-emerald-600/20 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Share2 size={14} />
                  <span>WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPrintRepertoire(spotlightRepertoire);
                    setTimeout(() => window.print(), 200);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#142340] hover:bg-slate-100 dark:hover:bg-[#1b2f56] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#24395e] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Imprimir</span>
                </button>

                {canManageRepertoires && (
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(spotlightRepertoire)}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Edit2 size={14} />
                    <span>Editar</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* 3. BUSCA E FILTROS */}
      <section aria-label="Busca e filtros de repertórios" className="dashboard-surface p-4 sm:p-5 space-y-3 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search input */}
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
              placeholder="Buscar por repertório, música, tom, culto ou integrante..."
              aria-label="Buscar repertórios"
              className="w-full min-w-0 min-h-[42px] pl-10 pr-9 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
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

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0 shrink-0">
            {/* Period Filter */}
            <div
              role="group"
              aria-label="Filtrar por período"
              className="flex flex-wrap sm:inline-flex gap-1 p-1 bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl"
            >
              {(
                [
                  { id: 'todos', label: 'Todos', count: repertoires.length },
                  { id: 'proximos', label: 'Próximos', count: upcomingCount },
                  { id: 'recentes', label: 'Recentes', count: recentCount },
                ] as const
              ).map((opt) => {
                const active = periodFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodFilter(opt.id)}
                    className={`flex-1 sm:flex-initial min-w-0 min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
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

            {/* Template Filter */}
            <select
              aria-label="Filtrar por modelo de culto"
              value={templateFilter}
              onChange={(e) => setTemplateFilter(e.target.value as TemplateFilter)}
              className="w-full sm:w-auto min-w-0 min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
            >
              <option value="todos">Todos os cultos</option>
              <option value="domingo">Domingos</option>
              <option value="quinta">Quintas-feiras</option>
              <option value="personalizado">Personalizado / Vigílias</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="min-h-[42px] px-3 py-2 text-xs font-bold text-blue-600 dark:text-cyan-300 hover:underline whitespace-nowrap cursor-pointer text-left sm:text-center"
              >
                Limpar
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4. LISTA DE REPERTÓRIOS */}
      {loading ? (
        <div className="dashboard-surface p-10 sm:p-12 text-center text-xs text-slate-600 dark:text-slate-300 print:hidden">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando repertórios...</span>
        </div>
      ) : repertoires.length === 0 ? (
        <div className="dashboard-surface p-8 sm:p-12 text-center space-y-2 print:hidden">
          <Music
            size={36}
            className="text-slate-400 dark:text-slate-500 mx-auto"
            aria-hidden="true"
          />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Nenhum repertório criado ainda
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Ministros, Coordenador(a) e administradores podem criar listas com sequências, tons e cifras para os cultos.
          </p>
          {canManageRepertoires && (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={15} />
                <span>Criar Primeiro Repertório</span>
              </button>
            </div>
          )}
        </div>
      ) : filteredRepertoires.length === 0 ? (
        <div className="dashboard-surface p-8 sm:p-12 text-center space-y-2 print:hidden">
          <Search
            size={32}
            className="text-slate-400 dark:text-slate-500 mx-auto"
            aria-hidden="true"
          />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Nenhum repertório encontrado para este filtro
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
            Ajuste os termos de busca ou limpe os filtros para visualizar todos os repertórios.
          </p>
          <div className="pt-2">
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
        <div className="space-y-5 print:hidden">
          {filteredRepertoires.map((rep, repIdx) => {
            const validDisplaySongs = (rep.songs || []).filter(
              (s) => s.title && s.title.trim().length > 0
            );
            const coverSrc = COVER_IMAGES[repIdx % COVER_IMAGES.length];
            const linkedEvent = getLinkedEvent(rep);
            const linkedSchedules = linkedEvent
              ? schedules.filter((s) => s.eventId === linkedEvent.id)
              : [];
            const isUpcoming = Boolean(rep.date) && (rep.date as string) >= todayIso;

            return (
              <article
                key={rep.id}
                className="dashboard-surface overflow-hidden transition-colors"
              >
                {/* Musical Cover & Service Header */}
                <div className="relative overflow-hidden border-b border-slate-100 dark:border-[#1f2e4a] bg-gradient-to-r from-[#071024] via-[#0d2149] to-[#102d66] text-white p-4 sm:p-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0 flex-1">
                      <div className="w-full sm:w-36 md:w-40 aspect-[16/9] sm:aspect-[4/3] rounded-xl overflow-hidden shrink-0 border border-white/15 bg-[#081229]">
                        <MediaCover
                          src={coverSrc}
                          alt={rep.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="font-bold text-cyan-300">
                            {REPERTOIRE_TEMPLATES[rep.template]?.name || rep.template}
                          </span>
                          {rep.date && (
                            <>
                              <span className="text-white/35" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-white tabular-nums">
                                {formatDatePtBr(rep.date)}
                              </span>
                            </>
                          )}
                          {isUpcoming && (
                            <>
                              <span className="text-white/35" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-emerald-300">
                                Próximo culto
                              </span>
                            </>
                          )}
                          <span className="text-white/35" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-200 tabular-nums">
                            {validDisplaySongs.length}{' '}
                            {validDisplaySongs.length === 1 ? 'música' : 'músicas'}
                          </span>
                        </div>

                        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-snug break-words">
                          {rep.title}
                        </h2>

                        {(linkedEvent || rep.eventTitle) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-200">
                            <span className="font-semibold text-cyan-200">
                              Culto: {linkedEvent?.title || rep.eventTitle}
                            </span>
                            {linkedEvent?.startTime && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Clock size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                                <span>
                                  {linkedEvent.startTime}
                                  {linkedEvent.endTime ? ` às ${linkedEvent.endTime}` : ''}
                                </span>
                              </span>
                            )}
                            {linkedEvent?.location && (
                              <span className="inline-flex items-center gap-1 min-w-0">
                                <MapPin size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                                <span className="break-words">{linkedEvent.location}</span>
                              </span>
                            )}
                          </div>
                        )}

                        {rep.notes && (
                          <p className="text-xs text-slate-200/90 leading-relaxed break-words pt-0.5">
                            Obs.: {rep.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:shrink-0">
                      {validDisplaySongs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openViewerForRepertoire(rep, 0)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                          title="Abrir Setlist no Modo Palco (Cifras, Transposição e Swipe)"
                        >
                          <Sun size={14} />
                          <span>Setlist Modo Palco</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const text = generateRepertoireWhatsAppText(rep);
                          openWhatsAppShare(text);
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 bg-emerald-500/18 hover:bg-emerald-500/28 text-emerald-200 border border-emerald-400/30 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                        title="Compartilhar Repertório no WhatsApp"
                      >
                        <Share2 size={14} />
                        <span>WhatsApp</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPrintRepertoire(rep);
                          setTimeout(() => window.print(), 200);
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 bg-white/10 hover:bg-white/18 text-white border border-white/20 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                        title="Imprimir Repertório em formato limpo"
                      >
                        <Printer size={14} />
                        <span>Imprimir</span>
                      </button>

                      {canManageRepertoires && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(rep)}
                            aria-label={`Editar ${rep.title}`}
                            title="Editar Repertório"
                            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] text-slate-200 hover:text-white hover:bg-white/12 rounded-xl transition-colors cursor-pointer"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRepertoire(rep.id, rep.title)}
                            aria-label={`Excluir ${rep.title}`}
                            title="Excluir Repertório"
                            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] text-rose-300 hover:text-rose-200 hover:bg-rose-500/20 rounded-xl transition-colors cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Private Leadership Note */}
                {canViewPrivateNotes && rep.privateNotes && (
                  <div className="px-4 sm:px-6 py-3 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <Lock
                      size={14}
                      className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <strong className="text-amber-800 dark:text-amber-300">
                        Nota Privada (Liderança):
                      </strong>{' '}
                      <span className="break-words">{rep.privateNotes}</span>
                    </div>
                  </div>
                )}

                {/* Linked Event Scheduled Team */}
                {linkedSchedules.length > 0 && (
                  <div className="px-4 sm:px-6 py-3 bg-slate-50/70 dark:bg-[#091224] border-b border-slate-100 dark:border-[#1f2e4a] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <Users
                          size={14}
                          className="text-blue-600 dark:text-cyan-300 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Integrantes escalados ({linkedSchedules.length})</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                      {linkedSchedules.map((sched) => (
                        <div
                          key={sched.id}
                          className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
                        >
                          {sched.status === 'Confirmado' ? (
                            <CheckCircle2
                              size={12}
                              className="text-emerald-600 dark:text-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                          ) : sched.status === 'Solicitou Troca' ? (
                            <RefreshCw
                              size={12}
                              className="text-amber-600 dark:text-amber-400 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <Clock
                              size={12}
                              className="text-blue-600 dark:text-cyan-300 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {sched.memberName}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-blue-700 dark:text-cyan-300 font-medium">
                            {sched.roleName}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tracklist of Songs */}
                <div className="p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Sequência de músicas e tons ({validDisplaySongs.length})
                    </h3>
                    {validDisplaySongs.length > 0 && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                        Clique em uma música para abrir cifra e transposição
                      </span>
                    )}
                  </div>

                  {validDisplaySongs.length === 0 ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Nenhuma música adicionada na sequência principal.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
                      {validDisplaySongs.map((song, idx) => {
                        const alert = getRecentPlayAlert(song.title, rep.date);
                        const ytLink = song.youtubeUrl || song.link;

                        return (
                          <div
                            key={`${rep.id}-song-${idx}`}
                            className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <span className="w-7 h-7 rounded-lg bg-blue-600/10 dark:bg-sky-500/15 text-blue-700 dark:text-cyan-300 font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                                {String(idx + 1).padStart(2, '0')}
                              </span>

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                  <button
                                    type="button"
                                    onClick={() => openViewerForRepertoire(rep, idx)}
                                    className="text-sm font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-cyan-300 text-left break-words transition-colors cursor-pointer"
                                  >
                                    {song.title}
                                  </button>

                                  {song.key && (
                                    <span className="font-mono text-xs font-bold text-blue-700 dark:text-cyan-300 shrink-0">
                                      Tom {song.key}
                                    </span>
                                  )}

                                  {song.minister && (
                                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                      · Min.: {song.minister}
                                    </span>
                                  )}
                                </div>

                                {song.notes && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                                    {song.notes}
                                  </p>
                                )}

                                {alert && (
                                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                                    <AlertTriangle
                                      size={13}
                                      className="shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      Tocada há{' '}
                                      {alert.daysAgo === 0
                                        ? 'poucas horas'
                                        : `${alert.daysAgo} dias`}{' '}
                                      ({formatDatePtBr(alert.date)})
                                    </span>
                                  </div>
                                )}

                                {canViewPrivateNotes && song.privateNotes && (
                                  <p className="text-xs text-amber-700 dark:text-amber-300 font-medium inline-flex items-center gap-1">
                                    <Lock size={12} className="shrink-0" aria-hidden="true" />
                                    <span>{song.privateNotes}</span>
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Track Actions: Cifra/Transposição (Modo Palco), Vídeo, Cifra externa */}
                            <div className="flex flex-wrap items-center gap-2 pl-0 min-[375px]:pl-10 sm:pl-0 shrink-0">
                              <button
                                type="button"
                                onClick={() => openViewerForRepertoire(rep, idx)}
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-blue-600/10 hover:bg-blue-600/18 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-blue-700 dark:text-cyan-300 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                                title="Abrir Cifra, Transposição e Modo Palco"
                              >
                                <Sun size={13} />
                                <span>Cifra & Modo Palco</span>
                              </button>

                              {ytLink && (
                                <a
                                  href={ytLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
                                >
                                  <Video size={13} />
                                  <span>Vídeo</span>
                                  <ExternalLink size={11} />
                                </a>
                              )}

                              {song.chordsUrl && (
                                <a
                                  href={song.chordsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#142340] transition-colors whitespace-nowrap"
                                >
                                  <FileText size={13} />
                                  <span>Cifra link</span>
                                  <ExternalLink size={11} />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Offering & Post-Sermon */}
                  {(rep.offeringSong?.title || rep.postSermonSong?.title) && (
                    <div className="pt-4 border-t border-slate-100 dark:border-[#1f2e4a] grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {rep.offeringSong?.title && (
                        <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-[#111d36]/80 border border-slate-200/80 dark:border-[#1f2e4a] flex flex-col justify-between gap-2 text-xs">
                          <div className="space-y-0.5">
                            <span className="font-bold text-amber-700 dark:text-amber-300 block">
                              Oferta
                            </span>
                            <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                              {rep.offeringSong.title}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              {rep.offeringSong.key && (
                                <span className="font-mono font-bold text-blue-700 dark:text-cyan-300 mr-2">
                                  Tom {rep.offeringSong.key}
                                </span>
                              )}
                              {rep.offeringSong.minister && (
                                <span>Min.: {rep.offeringSong.minister}</span>
                              )}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setActiveSetlistViewer({
                                  songs: enrichSongsForViewer([rep.offeringSong!]),
                                  index: 0,
                                  title: `${rep.title} · Oferta`,
                                })
                              }
                              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-600/10 text-blue-700 dark:bg-sky-500/15 dark:text-cyan-300 hover:bg-blue-600/18 cursor-pointer"
                            >
                              <Sun size={12} />
                              <span>Cifra</span>
                            </button>
                            {(rep.offeringSong.youtubeUrl || rep.offeringSong.link) && (
                              <a
                                href={rep.offeringSong.youtubeUrl || rep.offeringSong.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 min-h-[34px] px-2 py-1 text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                              >
                                <Video size={12} />
                                <span>Vídeo</span>
                                <ExternalLink size={11} />
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      {rep.postSermonSong?.title && (
                        <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-[#111d36]/80 border border-slate-200/80 dark:border-[#1f2e4a] flex flex-col justify-between gap-2 text-xs">
                          <div className="space-y-0.5">
                            <span className="font-bold text-blue-700 dark:text-cyan-300 block">
                              Pós-Palavra
                            </span>
                            <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                              {rep.postSermonSong.title}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              {rep.postSermonSong.key && (
                                <span className="font-mono font-bold text-blue-700 dark:text-cyan-300 mr-2">
                                  Tom {rep.postSermonSong.key}
                                </span>
                              )}
                              {rep.postSermonSong.minister && (
                                <span>Min.: {rep.postSermonSong.minister}</span>
                              )}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setActiveSetlistViewer({
                                  songs: enrichSongsForViewer([rep.postSermonSong!]),
                                  index: 0,
                                  title: `${rep.title} · Pós-Palavra`,
                                })
                              }
                              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-600/10 text-blue-700 dark:bg-sky-500/15 dark:text-cyan-300 hover:bg-blue-600/18 cursor-pointer"
                            >
                              <Sun size={12} />
                              <span>Cifra</span>
                            </button>
                            {(rep.postSermonSong.youtubeUrl || rep.postSermonSong.link) && (
                              <a
                                href={
                                  rep.postSermonSong.youtubeUrl || rep.postSermonSong.link
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 min-h-[34px] px-2 py-1 text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                              >
                                <Video size={12} />
                                <span>Vídeo</span>
                                <ExternalLink size={11} />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Editor Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-4xl w-full p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto border border-slate-200 dark:border-[#1f2e4a]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingId ? 'Editar Repertório de Louvor' : 'Criar Novo Repertório'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Fechar editor"
                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white p-1.5 -mr-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRepertoire} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2 min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Título do Repertório *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Modelo
                  </label>
                  <select
                    value={template}
                    onChange={(e) => {
                      const nextTpl = e.target.value as 'quinta' | 'domingo' | 'personalizado';
                      setTemplate(nextTpl);
                      if (!editingId && songs.every((s) => !s.title.trim())) {
                        setSongs(createInitialSlots(nextTpl));
                      }
                    }}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
                  >
                    <option value="domingo">Domingos</option>
                    <option value="quinta">Quintas-feiras</option>
                    <option value="personalizado">Personalizado</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Data do Culto
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Vincular a um Culto/Evento Cadastrado
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => {
                    setSelectedEventId(e.target.value);
                    const ev = events.find((x) => x.id === e.target.value);
                    if (ev && ev.date) setDate(ev.date);
                  }}
                  className="w-full min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-900 dark:text-slate-100"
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
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                    Sequência de Músicas do Culto ({songs.length})
                  </label>
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 bg-blue-600/10 dark:bg-sky-500/15 text-blue-700 dark:text-cyan-300 hover:bg-blue-600/18 border border-blue-600/20 rounded-xl text-xs font-semibold cursor-pointer"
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
                        className="p-3 bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-700 dark:text-slate-200 text-xs tabular-nums">
                            Música #{index + 1}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handlePickFromLibrary('slot', index)}
                              className="min-h-[34px] px-2.5 py-1 bg-white dark:bg-[#142340] text-blue-700 dark:text-cyan-300 border border-slate-200 dark:border-[#24395e] rounded-lg text-xs font-semibold flex items-center gap-1 hover:bg-blue-50 cursor-pointer"
                              title="Buscar da Biblioteca"
                            >
                              <BookOpen size={12} />
                              <span>Escolher do Acervo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveUp(index)}
                              disabled={index === 0}
                              aria-label="Mover música para cima"
                              className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                              title="Mover para Cima"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveDown(index)}
                              disabled={index === songs.length - 1}
                              aria-label="Mover música para baixo"
                              className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                              title="Mover para Baixo"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSlot(index)}
                              aria-label="Remover música"
                              className="p-1.5 text-rose-500 hover:text-rose-700 cursor-pointer"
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
                              onChange={(e) =>
                                handleUpdateSongField(index, 'title', e.target.value)
                              }
                              className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0d1629] border border-slate-300 dark:border-[#24395e] rounded-lg text-xs text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <input
                              type="text"
                              placeholder="Tom (ex: G, Em, Bb)"
                              value={song.key}
                              onChange={(e) =>
                                handleUpdateSongField(index, 'key', e.target.value)
                              }
                              className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0d1629] border border-slate-300 dark:border-[#24395e] rounded-lg text-xs font-bold text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        {alert && (
                          <div className="px-2.5 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-lg text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle
                              size={13}
                              className="text-amber-600 dark:text-amber-400 shrink-0"
                            />
                            <span>
                              Atenção: Esta música foi tocada há{' '}
                              {alert.daysAgo === 0
                                ? 'poucas horas'
                                : `${alert.daysAgo} dias`}{' '}
                              no culto de {formatDatePtBr(alert.date)}.
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="url"
                            placeholder="Link do YouTube (vídeo)"
                            value={song.youtubeUrl || song.link || ''}
                            onChange={(e) =>
                              handleUpdateSongField(index, 'youtubeUrl', e.target.value)
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0d1629] border border-slate-300 dark:border-[#24395e] rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="url"
                            placeholder="Link da Cifra"
                            value={song.chordsUrl || ''}
                            onChange={(e) =>
                              handleUpdateSongField(index, 'chordsUrl', e.target.value)
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0d1629] border border-slate-300 dark:border-[#24395e] rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Ministro"
                            value={song.minister || ''}
                            onChange={(e) =>
                              handleUpdateSongField(index, 'minister', e.target.value)
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0d1629] border border-slate-300 dark:border-[#24395e] rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            placeholder="Observações (ex: ponte forte, entrada suave)"
                            value={song.notes || ''}
                            onChange={(e) =>
                              handleUpdateSongField(index, 'notes', e.target.value)
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0d1629] border border-slate-300 dark:border-[#24395e] rounded-lg text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Offering & Post-Sermon slots */}
              <div className="pt-2 border-t border-slate-200 dark:border-[#1f2e4a] grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-amber-50/50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-900 dark:text-amber-300 text-xs">
                      Música de Oferta (Opcional)
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePickFromLibrary('offering')}
                      className="min-h-[30px] px-2.5 py-0.5 bg-white dark:bg-[#142340] text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-md font-semibold text-xs cursor-pointer"
                    >
                      Acervo
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Nome da música"
                    value={offeringSong.title}
                    onChange={(e) =>
                      setOfferingSong({ ...offeringSong, title: e.target.value })
                    }
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#080f20] border border-amber-300 dark:border-amber-800 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Tom"
                      value={offeringSong.key}
                      onChange={(e) =>
                        setOfferingSong({ ...offeringSong, key: e.target.value })
                      }
                      className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#080f20] border border-amber-300 dark:border-amber-800 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="url"
                      placeholder="Link YouTube"
                      value={offeringSong.youtubeUrl || offeringSong.link || ''}
                      onChange={(e) =>
                        setOfferingSong({
                          ...offeringSong,
                          youtubeUrl: e.target.value,
                          link: e.target.value,
                        })
                      }
                      className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#080f20] border border-amber-300 dark:border-amber-800 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="p-3 bg-sky-50/50 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-800/70 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sky-900 dark:text-cyan-300 text-xs">
                      Música Pós-Palavra (Opcional)
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePickFromLibrary('postSermon')}
                      className="min-h-[30px] px-2.5 py-0.5 bg-white dark:bg-[#142340] text-sky-800 dark:text-cyan-300 border border-sky-300 dark:border-sky-700 rounded-md font-semibold text-xs cursor-pointer"
                    >
                      Acervo
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Nome da música"
                    value={postSermonSong.title}
                    onChange={(e) =>
                      setPostSermonSong({ ...postSermonSong, title: e.target.value })
                    }
                    className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#080f20] border border-sky-300 dark:border-sky-800 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Tom"
                      value={postSermonSong.key}
                      onChange={(e) =>
                        setPostSermonSong({ ...postSermonSong, key: e.target.value })
                      }
                      className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#080f20] border border-sky-300 dark:border-sky-800 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="url"
                      placeholder="Link YouTube"
                      value={postSermonSong.youtubeUrl || postSermonSong.link || ''}
                      onChange={(e) =>
                        setPostSermonSong({
                          ...postSermonSong,
                          youtubeUrl: e.target.value,
                          link: e.target.value,
                        })
                      }
                      className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#080f20] border border-sky-300 dark:border-sky-800 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Observações Gerais da Equipe
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Instruções para os músicos, momentos de transição..."
                  className="w-full px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              {canViewPrivateNotes && (
                <div>
                  <label className="block font-semibold text-amber-800 dark:text-amber-300 mb-1">
                    Observações Privadas (visíveis apenas para Coordenador(a) e administradores)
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

              <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="min-h-[40px] px-4 py-2 border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#142340] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl border border-slate-200 dark:border-[#1f2e4a] max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <BookOpen size={16} className="text-blue-600 dark:text-cyan-300" />
                <span>Selecionar da Biblioteca</span>
              </h4>
              <button
                type="button"
                onClick={() => setSongPickerOpen(false)}
                aria-label="Fechar biblioteca"
                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white p-1.5 -mr-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="py-3">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Pesquisar por título ou ministro..."
                  value={searchLibrary}
                  onChange={(e) => setSearchLibrary(e.target.value)}
                  className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 divide-y divide-slate-100 dark:divide-[#1f2e4a]">
              {songLibrary
                .filter(
                  (s) =>
                    s.title.toLowerCase().includes(searchLibrary.toLowerCase()) ||
                    (s.minister || '').toLowerCase().includes(searchLibrary.toLowerCase())
                )
                .map((song) => {
                  const key = song.defaultKey || song.key;
                  return (
                    <button
                      key={song.id}
                      type="button"
                      onClick={() => handleApplyPickedSong(song)}
                      className="w-full text-left pt-2 first:pt-0 p-2 rounded-xl hover:bg-blue-50 dark:hover:bg-[#142340] cursor-pointer transition-colors flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white break-words">
                          {song.title}
                        </p>
                        {song.minister && (
                          <p className="text-xs text-blue-700 dark:text-cyan-300 break-words">
                            Min.: {song.minister}
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-xs font-bold text-blue-700 dark:text-cyan-300 shrink-0">
                        {key}
                      </span>
                    </button>
                  );
                })}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-[#1f2e4a] text-right">
              <button
                type="button"
                onClick={() => setSongPickerOpen(false)}
                className="min-h-[38px] px-3.5 py-1.5 text-xs border border-slate-300 dark:border-[#24395e] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#142340] cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage Mode (Modo Palco) Setlist Viewer with Cifra, Transposição & Swipe */}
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
