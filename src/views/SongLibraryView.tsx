import React, { useEffect, useMemo, useState } from 'react';
import {
  Music,
  Plus,
  Search,
  ExternalLink,
  Edit2,
  Trash2,
  AlertTriangle,
  X,
  FileText,
  User,
  Video,
  Mic,
  MicOff,
  Sun,
  Activity,
  Clock,
  Volume2,
  SlidersHorizontal,
  TrendingUp,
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
import { Repertoire, Song } from '../types';
import { formatDatePtBr } from '../utils/formatters';

import { SongChordViewerModal } from '../components/SongChordViewerModal';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

import coverWorshipImg from '../assets/images/repertoire_cover_worship_1797602258115.jpg';
import coverPianoImg from '../assets/images/repertoire_cover_piano_1797602258287.jpg';
import coverConsoleImg from '../assets/images/repertoire_cover_console_1797602258548.jpg';
import coverStageImg from '../assets/images/worship_stage_hero_1797602256863.jpg';

const COVER_IMAGES = [coverWorshipImg, coverPianoImg, coverConsoleImg, coverStageImg];

const COMMON_KEYS = [
  'C',
  'C#',
  'Db',
  'D',
  'D#',
  'Eb',
  'E',
  'F',
  'F#',
  'Gb',
  'G',
  'G#',
  'Ab',
  'A',
  'A#',
  'Bb',
  'B',
  'Cm',
  'Dm',
  'Em',
  'F#m',
  'Gm',
  'Am',
  'Bm',
];

type SortOption = 'alfabetica' | 'recentes' | 'mais-usadas';
type MaterialFilter = 'todos' | 'cifra' | 'audio' | 'video';

const MediaCover: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`bg-gradient-to-br from-[#071024] via-[#0d2149] to-[#0891b2] flex items-center justify-center text-cyan-200/80 ${className}`}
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

function getCoverForSong(song: Song, fallbackIndex: number): string {
  const seed = `${song.id || ''}-${song.title || ''}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return COVER_IMAGES[(hash + fallbackIndex) % COVER_IMAGES.length];
}

export const SongLibraryView: React.FC = () => {
  const { user, isMinister, isLeadership, isAdmin } = useAuth();
  const { assertOnline } = useOfflineSync();
  const canEditLibrary = isMinister || isLeadership || isAdmin;

  const [songs, setSongs] = useState<Song[]>([]);
  const [repertoires, setRepertoires] = useState<Repertoire[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & filters
  const [searchTerm, setSearchTerm] = useState('');
  const [keyFilter, setKeyFilter] = useState('todos');
  const [artistFilter, setArtistFilter] = useState('todos');
  const [materialFilter, setMaterialFilter] = useState<MaterialFilter>('todos');
  const [sortBy, setSortBy] = useState<SortOption>('alfabetica');

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [chordViewerSong, setChordViewerSong] = useState<Song | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [defaultKey, setDefaultKey] = useState('G');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [chordsUrl, setChordsUrl] = useState('');
  const [chordsContent, setChordsContent] = useState('');
  const [bpm, setBpm] = useState<string>('');
  const [timeSignature, setTimeSignature] = useState<string>('4/4');
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [minister, setMinister] = useState('');
  const [notes, setNotes] = useState('');

  // Voice Search via Web Speech API
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = React.useRef<any>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  const startVoiceSearch = () => {
    if (!speechSupported) {
      setSpeechError('Busca por voz não é suportada neste navegador.');
      setTimeout(() => setSpeechError(null), 4000);
      return;
    }

    try {
      setSpeechError(null);
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      recognition.lang = 'pt-BR';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          setSearchTerm(transcript);
        }
        setIsListening(false);
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed') {
          setSpeechError('Permissão do microfone negada pelo navegador.');
        } else if (event.error !== 'no-speech') {
          setSpeechError('Não foi possível capturar o áudio. Tente novamente.');
        }
        setIsListening(false);
        setTimeout(() => setSpeechError(null), 4000);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setSpeechError('Erro ao iniciar reconhecimento de voz.');
      setTimeout(() => setSpeechError(null), 4000);
    }
  };

  const stopVoiceSearch = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }
  };

  // Duplicate Warning Modal state
  const [duplicateWarningOpen, setDuplicateWarningOpen] = useState(false);
  const [pendingSavePayload, setPendingSavePayload] = useState<Partial<Song> | null>(null);

  // Load cached songs from IndexedDB on initial mount (Stale-While-Revalidate)
  useEffect(() => {
    if (user?.uid) {
      getOfflineItems<Song>('songs', user.uid).then((cached) => {
        if (cached && cached.length > 0) {
          setSongs((prev) => (prev.length === 0 ? cached : prev));
          setLoading(false);
        }
      });
    }
  }, [user?.uid]);

  // Load songs collection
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
            bpm: data.bpm || '',
            timeSignature: data.timeSignature || '',
            audioUrl: data.audioUrl || '',
            minister: data.minister || '',
            notes: data.notes || '',
            createdBy: data.createdBy,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : '',
          });
        });
        setSongs(list);
        setLoading(false);
        if (user?.uid) {
          saveOfflineItems('songs', list, user.uid);
        }
      },
      (err) => {
        console.warn(
          'Conexão ao Firestore indisponível. Mantendo acervo de músicas do cache offline:',
          err
        );
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Read-only listener on repertoires to derive real song usage counts
  useEffect(() => {
    const q = query(collection(db, 'repertoires'));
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
      },
      (err) => {
        console.warn('Repertórios indisponíveis para contagem de uso:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Compute real usage count and last repertoire date per song
  const songUsageMap = useMemo(() => {
    const map = new Map<string, { count: number; lastDate: string }>();

    for (const rep of repertoires) {
      const seenInRep = new Set<string>();
      const allItems = [
        ...(rep.songs || []),
        ...(rep.offeringSong?.title ? [rep.offeringSong] : []),
        ...(rep.postSermonSong?.title ? [rep.postSermonSong] : []),
      ];
      for (const item of allItems) {
        const matched = songs.find(
          (s) =>
            (item.songId && s.id === item.songId) ||
            (item.title && s.title.trim().toLowerCase() === item.title.trim().toLowerCase())
        );
        if (matched && !seenInRep.has(matched.id)) {
          seenInRep.add(matched.id);
          const prev = map.get(matched.id) || { count: 0, lastDate: '' };
          const nextDate =
            rep.date && (!prev.lastDate || rep.date > prev.lastDate) ? rep.date : prev.lastDate;
          map.set(matched.id, { count: prev.count + 1, lastDate: nextDate });
        }
      }
    }

    return map;
  }, [songs, repertoires]);

  // Distinct available keys & artists from real data
  const availableKeys = useMemo(() => {
    const set = new Set<string>(COMMON_KEYS);
    for (const s of songs) {
      const k = (s.defaultKey || s.key || '').trim();
      if (k) set.add(k);
    }
    return Array.from(set);
  }, [songs]);

  const availableArtists = useMemo(() => {
    const set = new Set<string>();
    for (const s of songs) {
      const m = (s.minister || '').trim();
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [songs]);

  // Highlights from real data only: most used & recently updated/added
  const mostUsedSongs = useMemo(() => {
    return songs
      .map((song) => ({
        song,
        usage: songUsageMap.get(song.id) || { count: 0, lastDate: '' },
      }))
      .filter((entry) => entry.usage.count > 0)
      .sort((a, b) => {
        if (b.usage.count !== a.usage.count) return b.usage.count - a.usage.count;
        return a.song.title.localeCompare(b.song.title, 'pt-BR');
      })
      .slice(0, 3);
  }, [songs, songUsageMap]);

  const recentSongs = useMemo(() => {
    return songs
      .filter((s) => Boolean(s.updatedAt || s.createdAt))
      .sort((a, b) => {
        const tsB = b.updatedAt || b.createdAt || '';
        const tsA = a.updatedAt || a.createdAt || '';
        return tsB.localeCompare(tsA);
      })
      .slice(0, 3);
  }, [songs]);

  const filteredSongs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    const list = songs.filter((s) => {
      const currentKey = s.defaultKey || s.key || '';
      const matchesSearch =
        !q ||
        s.title.toLowerCase().includes(q) ||
        (s.minister && s.minister.toLowerCase().includes(q)) ||
        currentKey.toLowerCase().includes(q) ||
        (s.notes && s.notes.toLowerCase().includes(q)) ||
        (s.chordsContent && s.chordsContent.toLowerCase().includes(q));

      const matchesKey = keyFilter === 'todos' || currentKey === keyFilter;
      const matchesArtist =
        artistFilter === 'todos' ||
        (s.minister || '').trim().toLowerCase() === artistFilter.toLowerCase();

      const hasChords = Boolean(s.chordsContent?.trim() || s.chordsUrl?.trim());
      const hasAudio = Boolean(s.audioUrl?.trim());
      const hasVideo = Boolean((s.youtubeUrl || s.link || '').trim());

      const matchesMaterial =
        materialFilter === 'todos' ||
        (materialFilter === 'cifra' && hasChords) ||
        (materialFilter === 'audio' && hasAudio) ||
        (materialFilter === 'video' && hasVideo);

      return matchesSearch && matchesKey && matchesArtist && matchesMaterial;
    });

    if (sortBy === 'mais-usadas') {
      return [...list].sort((a, b) => {
        const countB = songUsageMap.get(b.id)?.count || 0;
        const countA = songUsageMap.get(a.id)?.count || 0;
        if (countB !== countA) return countB - countA;
        return a.title.localeCompare(b.title, 'pt-BR');
      });
    }

    if (sortBy === 'recentes') {
      return [...list].sort((a, b) => {
        const tsB = b.updatedAt || b.createdAt || '';
        const tsA = a.updatedAt || a.createdAt || '';
        if (tsB !== tsA) return tsB.localeCompare(tsA);
        return a.title.localeCompare(b.title, 'pt-BR');
      });
    }

    return [...list].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }, [songs, searchTerm, keyFilter, artistFilter, materialFilter, sortBy, songUsageMap]);

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    keyFilter !== 'todos' ||
    artistFilter !== 'todos' ||
    materialFilter !== 'todos' ||
    sortBy !== 'alfabetica';

  const handleClearFilters = () => {
    setSearchTerm('');
    setKeyFilter('todos');
    setArtistFilter('todos');
    setMaterialFilter('todos');
    setSortBy('alfabetica');
  };

  const handleOpenCreate = () => {
    setEditingSong(null);
    setTitle('');
    setDefaultKey('G');
    setYoutubeUrl('');
    setChordsUrl('');
    setChordsContent('');
    setBpm('');
    setTimeSignature('4/4');
    setAudioUrl('');
    setMinister('');
    setNotes('');
    setModalOpen(true);
  };

  const handleOpenEdit = (s: Song) => {
    setEditingSong(s);
    setTitle(s.title);
    setDefaultKey(s.defaultKey || s.key || 'G');
    setYoutubeUrl(s.youtubeUrl || s.link || '');
    setChordsUrl(s.chordsUrl || '');
    setChordsContent(s.chordsContent || '');
    setBpm(s.bpm ? String(s.bpm) : '');
    setTimeSignature(s.timeSignature || '4/4');
    setAudioUrl(s.audioUrl || '');
    setMinister(s.minister || '');
    setNotes(s.notes || '');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assertOnline(editingSong ? 'Editar Música' : 'Cadastrar Música')) return;
    if (!title.trim()) return;

    const normalizedNewTitle = title.trim().toLowerCase();
    const isDuplicate = songs.some(
      (s) => s.id !== editingSong?.id && s.title.trim().toLowerCase() === normalizedNewTitle
    );

    const payload = {
      title: title.trim(),
      defaultKey: defaultKey.trim(),
      key: defaultKey.trim(),
      youtubeUrl: youtubeUrl.trim(),
      link: youtubeUrl.trim(),
      chordsUrl: chordsUrl.trim(),
      chordsContent: chordsContent.trim(),
      bpm: bpm.trim() ? bpm.trim() : '',
      timeSignature: timeSignature.trim() ? timeSignature.trim() : '',
      audioUrl: audioUrl.trim(),
      minister: minister.trim(),
      notes: notes.trim(),
    };

    if (isDuplicate) {
      setPendingSavePayload(payload);
      setDuplicateWarningOpen(true);
    } else {
      executeSave(payload);
    }
  };

  const executeSave = async (payload: Partial<Song>) => {
    if (!user) return;
    try {
      if (editingSong) {
        await updateDoc(doc(db, 'songs', editingSong.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'songs'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setModalOpen(false);
      setDuplicateWarningOpen(false);
      setPendingSavePayload(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'songs');
    }
  };

  const handleDelete = async (s: Song) => {
    if (!assertOnline('Excluir Música')) return;
    if (!canEditLibrary) return;
    if (!window.confirm(`Tem certeza que deseja remover a música "${s.title}" da biblioteca?`)) return;

    try {
      await deleteDoc(doc(db, 'songs', s.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `songs/${s.id}`);
    }
  };

  const showHighlights = !loading && (mostUsedSongs.length > 0 || recentSongs.length > 0);

  return (
    <div className="workspace-dashboard min-w-0 space-y-5 sm:space-y-6 pb-12 sm:pb-16">
      {/* 1. CABEÇALHO */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="dashboard-section-label">Acervo oficial</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Biblioteca Musical
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
            Cifras, letras, transposição de tom em tempo real, BPM e referências de áudio e vídeo.
          </p>
        </div>

        {canEditLibrary && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <Plus size={16} />
            <span>Adicionar Música</span>
          </button>
        )}
      </header>

      {/* 2. DESTAQUES (SOMENTE QUANDO HOUVER DADOS REAIS DISPONÍVEIS) */}
      {showHighlights && (
        <section
          aria-label="Músicas em destaque"
          className={`grid grid-cols-1 ${
            mostUsedSongs.length > 0 && recentSongs.length > 0 ? 'lg:grid-cols-2' : ''
          } gap-4`}
        >
          {mostUsedSongs.length > 0 && (
            <div className="dashboard-spotlight p-4 sm:p-5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingUp
                    size={16}
                    className="text-blue-700 dark:text-cyan-300 shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                    Mais utilizadas nos repertórios
                  </h2>
                </div>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {mostUsedSongs.length} {mostUsedSongs.length === 1 ? 'música' : 'músicas'}
                </span>
              </div>

              <div className="divide-y divide-slate-200/70 dark:divide-[#1f2e4a]">
                {mostUsedSongs.map(({ song, usage }, idx) => {
                  const songKey = song.defaultKey || song.key || 'G';
                  return (
                    <div
                      key={`top-${song.id}`}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => setChordViewerSong(song)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left group cursor-pointer"
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-slate-200/80 dark:border-[#24395e]">
                          <MediaCover
                            src={getCoverForSong(song, idx)}
                            alt={song.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-cyan-300 transition-colors break-words">
                            {song.title}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                            <span className="font-mono font-bold text-blue-700 dark:text-cyan-300">
                              Tom {songKey}
                            </span>
                            {song.minister ? ` · ${song.minister}` : ''}
                            {' · '}
                            <span className="tabular-nums font-semibold">
                              {usage.count} {usage.count === 1 ? 'repertório' : 'repertórios'}
                            </span>
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setChordViewerSong(song)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600/10 hover:bg-blue-600/18 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-blue-700 dark:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Sun size={13} />
                        <span>Cifra</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {recentSongs.length > 0 && (
            <div className="dashboard-surface p-4 sm:p-5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock
                    size={16}
                    className="text-blue-700 dark:text-cyan-300 shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                    Recentes no acervo
                  </h2>
                </div>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {recentSongs.length} {recentSongs.length === 1 ? 'música' : 'músicas'}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-[#1f2e4a]">
                {recentSongs.map((song, idx) => {
                  const songKey = song.defaultKey || song.key || 'G';
                  const isoDate = (song.updatedAt || song.createdAt || '').slice(0, 10);
                  return (
                    <div
                      key={`recent-${song.id}`}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => setChordViewerSong(song)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left group cursor-pointer"
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-slate-200/80 dark:border-[#24395e]">
                          <MediaCover
                            src={getCoverForSong(song, idx + 1)}
                            alt={song.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-cyan-300 transition-colors break-words">
                            {song.title}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                            <span className="font-mono font-bold text-blue-700 dark:text-cyan-300">
                              Tom {songKey}
                            </span>
                            {song.minister ? ` · ${song.minister}` : ''}
                            {isoDate ? ` · ${formatDatePtBr(isoDate)}` : ''}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setChordViewerSong(song)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600/10 hover:bg-blue-600/18 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-blue-700 dark:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Sun size={13} />
                        <span>Cifra</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 3. BUSCA E FILTROS (TÍTULO, ARTISTA/MINISTRO, TOM E MATERIAIS) */}
      <section
        aria-label="Busca e filtros da biblioteca"
        className="dashboard-surface p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Search input with Voice Search */}
          <div className="relative flex-1 min-w-0">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              placeholder={
                isListening
                  ? 'Ouvindo... fale o nome da música ou ministro'
                  : 'Buscar por título, artista/ministro, tom ou letra...'
              }
              aria-label="Buscar músicas por título, artista, tom ou letra"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`w-full min-w-0 min-h-[42px] pl-10 ${
                searchTerm ? 'pr-20' : 'pr-11'
              } py-2 text-xs sm:text-sm bg-slate-50 dark:bg-[#080f20] border rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${
                isListening
                  ? 'border-blue-500 ring-2 ring-blue-400/50 bg-blue-50/50 dark:bg-blue-950/40 font-semibold'
                  : 'border-slate-200 dark:border-[#1f2e4a]'
              }`}
            />

            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpar busca"
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={isListening ? stopVoiceSearch : startVoiceSearch}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-400 hover:text-blue-600 dark:hover:text-cyan-300 hover:bg-slate-200/60 dark:hover:bg-[#142340]'
                }`}
                title={
                  !speechSupported
                    ? 'Busca por voz não suportada neste navegador'
                    : isListening
                    ? 'Ouvindo... Clique para pausar captura'
                    : 'Buscar música por voz'
                }
                aria-label="Buscar música por voz"
              >
                {isListening ? <MicOff size={15} /> : <Mic size={15} />}
              </button>
            </div>
          </div>

          {/* Selects: Artist/Minister + Key + Material */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0 min-w-0">
            <select
              aria-label="Filtrar por artista ou ministro"
              value={artistFilter}
              onChange={(e) => setArtistFilter(e.target.value)}
              className="w-full min-w-0 min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-hidden cursor-pointer"
            >
              <option value="todos">Todos os ministros</option>
              {availableArtists.map((artist) => (
                <option key={artist} value={artist}>
                  {artist}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por tom"
              value={keyFilter}
              onChange={(e) => setKeyFilter(e.target.value)}
              className="w-full min-w-0 min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-hidden cursor-pointer"
            >
              <option value="todos">Todos os tons</option>
              {availableKeys.map((k) => (
                <option key={k} value={k}>
                  Tom {k}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por material disponível"
              value={materialFilter}
              onChange={(e) => setMaterialFilter(e.target.value as MaterialFilter)}
              className="w-full min-w-0 min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-hidden cursor-pointer"
            >
              <option value="todos">Todos os materiais</option>
              <option value="cifra">Com cifra ou letra</option>
              <option value="audio">Com áudio de referência</option>
              <option value="video">Com vídeo (YouTube)</option>
            </select>
          </div>
        </div>

        {/* Sort & Active Count Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 border-t border-slate-100 dark:border-[#1f2e4a]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold tabular-nums">
              {filteredSongs.length}{' '}
              {filteredSongs.length === 1 ? 'música encontrada' : 'músicas encontradas'}
            </span>
            {hasActiveFilters && (
              <>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="font-bold text-blue-600 dark:text-cyan-300 hover:underline cursor-pointer"
                >
                  Limpar filtros
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>Ordenar:</span>
            </span>
            <div
              role="group"
              aria-label="Ordenar músicas"
              className="flex flex-wrap sm:inline-flex gap-1 p-1 bg-slate-100 dark:bg-[#080f20] border border-slate-200 dark:border-[#1f2e4a] rounded-xl w-full sm:w-auto"
            >
              {(
                [
                  { id: 'alfabetica', label: 'A–Z' },
                  { id: 'mais-usadas', label: 'Mais usadas' },
                  { id: 'recentes', label: 'Recentes' },
                ] as const
              ).map((opt) => {
                const active = sortBy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortBy(opt.id)}
                    className={`flex-1 sm:flex-initial min-w-0 min-h-[34px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {speechError && (
          <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-500/10 px-3 py-2 rounded-xl border border-amber-500/20 flex items-center gap-2">
            <AlertTriangle size={14} className="shrink-0" />
            <span>{speechError}</span>
          </div>
        )}
      </section>

      {/* 4. GRADE DE CARDS DAS MÚSICAS */}
      {loading ? (
        <div className="dashboard-surface p-10 sm:p-12 text-center text-xs text-slate-600 dark:text-slate-300">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando acervo musical...</span>
        </div>
      ) : filteredSongs.length === 0 ? (
        <div className="dashboard-surface p-8 sm:p-12 text-center space-y-2">
          <Music
            size={36}
            className="text-slate-400 dark:text-slate-500 mx-auto"
            aria-hidden="true"
          />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Nenhuma música encontrada
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            {hasActiveFilters
              ? 'Tente ajustar os termos da busca ou limpar os filtros selecionados.'
              : 'Clique em "Adicionar Música" para começar o acervo oficial.'}
          </p>
          {hasActiveFilters ? (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleClearFilters}
                className="min-h-[38px] px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            canEditLibrary && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  <Plus size={15} />
                  <span>Adicionar Primeira Música</span>
                </button>
              </div>
            )
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredSongs.map((song, idx) => {
            const currentKey = song.defaultKey || song.key || 'G';
            const ytLink = song.youtubeUrl || song.link;
            const usage = songUsageMap.get(song.id);
            const coverSrc = getCoverForSong(song, idx);
            const hasInternalChords = Boolean(song.chordsContent && song.chordsContent.trim());

            return (
              <article
                key={song.id}
                className="dashboard-media-card flex flex-col justify-between min-w-0"
              >
                <div>
                  {/* Cover & Scrim Header */}
                  <div className="relative aspect-[16/9] bg-[#071024] overflow-hidden">
                    <MediaCover
                      src={coverSrc}
                      alt={song.title}
                      className="w-full h-full object-cover"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#071024]/95 via-[#071024]/35 to-transparent"
                      aria-hidden="true"
                    />

                    {/* Key & Musical Metrics on Scrim */}
                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 flex items-end justify-between gap-2 text-white">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs min-w-0">
                        <span className="font-mono font-extrabold text-cyan-300 text-sm">
                          Tom {currentKey}
                        </span>
                        {song.bpm && (
                          <>
                            <span className="text-white/40" aria-hidden="true">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums text-slate-100 font-semibold">
                              <Activity size={12} className="text-cyan-300" aria-hidden="true" />
                              <span>{song.bpm} BPM</span>
                            </span>
                          </>
                        )}
                        {song.timeSignature && (
                          <>
                            <span className="text-white/40" aria-hidden="true">
                              ·
                            </span>
                            <span className="tabular-nums text-slate-100 font-semibold">
                              {song.timeSignature}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Body: Title, Artist, Usage, Preview/Notes */}
                  <div className="p-4 sm:p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <button
                          type="button"
                          onClick={() => setChordViewerSong(song)}
                          className="text-left text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-cyan-300 leading-snug break-words transition-colors cursor-pointer"
                        >
                          {song.title}
                        </button>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {song.minister && (
                            <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-cyan-300">
                              <User size={12} className="shrink-0" aria-hidden="true" />
                              <span className="break-words">{song.minister}</span>
                            </span>
                          )}
                          {song.minister && usage && usage.count > 0 && (
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                              ·
                            </span>
                          )}
                          {usage && usage.count > 0 && (
                            <span className="tabular-nums font-medium">
                              {usage.count}{' '}
                              {usage.count === 1 ? 'repertório' : 'repertórios'}
                            </span>
                          )}
                        </div>
                      </div>

                      {canEditLibrary && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(song)}
                            aria-label={`Editar ${song.title}`}
                            title="Editar Música"
                            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#142340] rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(song)}
                            aria-label={`Excluir ${song.title}`}
                            title="Excluir Música"
                            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>

                    {song.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 break-words">
                        {song.notes}
                      </p>
                    )}

                    {/* Organized Musical Materials Summary */}
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {hasInternalChords
                        ? 'Cifra e letra disponíveis com transposição'
                        : 'Transposição de tom disponível no Modo Palco'}
                    </div>

                    {/* Reference Audio Player if registered */}
                    {song.audioUrl && (
                      <div className="pt-2.5 border-t border-slate-100 dark:border-[#1f2e4a] space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <Volume2
                            size={13}
                            className="text-blue-600 dark:text-cyan-300 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Áudio de referência</span>
                        </div>
                        <audio
                          controls
                          src={song.audioUrl}
                          preload="metadata"
                          className="w-full max-w-full h-9 rounded-lg"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer: Cifras, Letras, Transposição & Links */}
                <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-slate-100 dark:border-[#1f2e4a] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setChordViewerSong(song)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition-colors whitespace-nowrap cursor-pointer"
                    title="Abrir Cifra, Letra, Transposição e Modo Palco"
                  >
                    <Sun size={14} />
                    <span>Cifra e Modo Palco</span>
                  </button>

                  {ytLink && (
                    <a
                      href={ytLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/18 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Video size={13} />
                      <span>YouTube</span>
                      <ExternalLink size={11} />
                    </a>
                  )}

                  {song.chordsUrl && (
                    <a
                      href={song.chordsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 bg-blue-600/10 dark:bg-sky-500/15 text-blue-700 dark:text-cyan-300 hover:bg-blue-600/18 dark:hover:bg-sky-500/25 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <FileText size={13} />
                      <span>Cifra Link</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Song */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-[#1f2e4a]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#1f2e4a]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingSong ? 'Editar Música do Acervo' : 'Adicionar Nova Música'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar formulário"
                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white p-1.5 -mr-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Nome da Música *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Aclame ao Senhor, Bondade de Deus"
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Tom Padrão *
                  </label>
                  <select
                    value={defaultKey}
                    onChange={(e) => setDefaultKey(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-bold"
                  >
                    {COMMON_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Ministro / Artista Habitual
                  </label>
                  <input
                    type="text"
                    value={minister}
                    onChange={(e) => setMinister(e.target.value)}
                    placeholder="Ex: Gabriel, Sarah"
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Andamento (BPM)
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="260"
                    value={bpm}
                    onChange={(e) => setBpm(e.target.value)}
                    placeholder="Ex: 72, 120"
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Fórmula de Compasso
                  </label>
                  <select
                    value={timeSignature}
                    onChange={(e) => setTimeSignature(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-semibold"
                  >
                    <option value="4/4">4/4 (Quaternário)</option>
                    <option value="3/4">3/4 (Ternário)</option>
                    <option value="6/8">6/8 (Composto)</option>
                    <option value="2/4">2/4 (Binário)</option>
                    <option value="12/8">12/8 (Lento / Balada)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Link do YouTube (Vídeo/Áudio de Referência)
                </label>
                <input
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Arquivo ou Link de Áudio de Referência (MP3 / URL de áudio)
                </label>
                <input
                  type="url"
                  value={audioUrl}
                  onChange={(e) => setAudioUrl(e.target.value)}
                  placeholder="https://.../audio.mp3"
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Link da Cifra (CifraClub ou partitura externa)
                </label>
                <input
                  type="url"
                  value={chordsUrl}
                  onChange={(e) => setChordsUrl(e.target.value)}
                  placeholder="https://www.cifraclub.com.br/..."
                  className="w-full min-w-0 min-h-[40px] px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Cifra / Letra com Acordes (Para exibição no Modo Palco)
                </label>
                <textarea
                  rows={4}
                  value={chordsContent}
                  onChange={(e) => setChordsContent(e.target.value)}
                  placeholder="Cole aqui a cifra completa. Ex:
[Tom: G]
G                 D/F#
Deus é bom em todo tempo
Em7              C9
Em todo tempo Deus é bom..."
                  className="w-full min-w-0 px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Observações de Execução (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Início suave no teclado, dinâmica crescente no refrão..."
                  className="w-full min-w-0 px-3 py-2 bg-white dark:bg-[#080f20] border border-slate-300 dark:border-[#24395e] rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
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
                  className="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {editingSong ? 'Salvar Alterações' : 'Salvar no Acervo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Duplicate Warning Modal */}
      {duplicateWarningOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#0d1629] rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-amber-300 dark:border-amber-700">
            <div className="flex items-center gap-3 mb-3 text-amber-600 dark:text-amber-400">
              <AlertTriangle size={22} className="shrink-0" />
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                Música já cadastrada
              </h4>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
              Já existe uma música com o título "<strong>{pendingSavePayload?.title}</strong>" no
              acervo. Deseja cadastrar mesmo assim?
            </p>
            <div className="flex flex-wrap justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setDuplicateWarningOpen(false)}
                className="min-h-[38px] px-3.5 py-1.5 border border-slate-300 dark:border-[#24395e] rounded-xl font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#142340] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingSavePayload) executeSave(pendingSavePayload);
                }}
                className="min-h-[38px] px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold cursor-pointer"
              >
                Cadastrar Mesmo Assim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage Mode (Modo Palco) Modal - Standalone: Cifra, Letra, Transposição & Mídia */}
      <SongChordViewerModal
        isOpen={!!chordViewerSong}
        onClose={() => setChordViewerSong(null)}
        song={chordViewerSong || undefined}
      />
    </div>
  );
};
