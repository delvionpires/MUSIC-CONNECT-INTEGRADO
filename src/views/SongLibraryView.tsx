import React, { useEffect, useState } from 'react';
import {
  Music,
  Plus,
  Search,
  ExternalLink,
  Edit2,
  Trash2,
  AlertTriangle,
  Check,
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
import { Song } from '../types';
import { formatDatePtBr } from '../utils/formatters';

import { SongChordViewerModal } from '../components/SongChordViewerModal';
import { getOfflineItems, saveOfflineItems } from '../services/offlineStorage';
import { useOfflineSync } from '../hooks/useOfflineSync';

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

export const SongLibraryView: React.FC = () => {
  const { user, userProfile, isMinister, isLeadership, isAdmin } = useAuth();
  const { assertOnline } = useOfflineSync();
  const canEditLibrary = isMinister || isLeadership || isAdmin;

  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [keyFilter, setKeyFilter] = useState('todos');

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
        // Save fresh snapshot to IndexedDB
        if (user?.uid) {
          saveOfflineItems('songs', list, user.uid);
        }
      },
      (err) => {
        console.warn('Conexão ao Firestore indisponível. Mantendo acervo de músicas do cache offline:', err);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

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

    // Duplicate check: Is there already a song with the exact same title?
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
        const docRef = await addDoc(collection(db, 'songs'), {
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

  const filteredSongs = songs.filter((s) => {
    const matchesSearch =
      s.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.minister && s.minister.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.notes && s.notes.toLowerCase().includes(searchTerm.toLowerCase()));

    const currentKey = s.defaultKey || s.key;
    const matchesKey = keyFilter === 'todos' || currentKey === keyFilter;

    return matchesSearch && matchesKey;
  });

  return (
    <div className="space-y-6 pb-16">
      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <Music className="text-blue-600 dark:text-blue-400" size={24} />
            <span>Biblioteca de Músicas</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Acervo central do ministério: títulos, tom padrão, cifra, BPM e referências de áudio/vídeo.
          </p>
        </div>

        {canEditLibrary && (
          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors self-start cursor-pointer"
          >
            <Plus size={15} />
            <span>Adicionar Música</span>
          </button>
        )}
      </div>

      {/* Filters & Search with Voice Search */}
      <div className="bg-white dark:bg-[#0c1322] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <Search size={15} className="absolute left-3.5 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder={
              isListening
                ? '🎙️ Ouvindo... Fale o nome da música...'
                : 'Buscar por título, ministro, anotações...'
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`w-full pl-9 pr-10 py-1.5 text-xs bg-slate-50 dark:bg-slate-850 border rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-all ${
              isListening
                ? 'border-blue-500 ring-2 ring-blue-400/50 bg-blue-50/50 dark:bg-blue-950/40 font-semibold'
                : 'border-slate-200 dark:border-slate-700/80'
            }`}
          />
          {/* Web Speech API Microphone Trigger */}
          <button
            type="button"
            onClick={isListening ? stopVoiceSearch : startVoiceSearch}
            className={`absolute right-2 top-1.5 p-1 rounded-lg transition-colors cursor-pointer ${
              isListening
                ? 'bg-rose-600 text-white animate-pulse'
                : 'text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
            title={
              !speechSupported
                ? 'Busca por voz não suportada neste navegador'
                : isListening
                ? 'Ouvindo... Clique para pausar captura'
                : 'Buscar música por voz (Web Speech API)'
            }
            aria-label="Buscar música por voz"
          >
            {isListening ? <MicOff size={14} /> : <Mic size={14} />}
          </button>
        </div>

        {speechError && (
          <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 px-3 py-1 rounded-lg border border-amber-500/20 flex items-center gap-1.5 animate-in fade-in">
            <AlertTriangle size={12} className="shrink-0" />
            <span>{speechError}</span>
          </div>
        )}

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end text-xs">
          <label className="text-slate-500 dark:text-slate-400 font-medium">Filtrar por Tom:</label>
          <select
            value={keyFilter}
            onChange={(e) => setKeyFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700/80 rounded-xl text-slate-700 dark:text-slate-200 font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-hidden text-xs cursor-pointer"
          >
            <option value="todos">Todos os Tons</option>
            {COMMON_KEYS.map((k) => (
              <option key={k} value={k}>
                Tom {k}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Song Cards Grid */}
      {loading ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center text-slate-400">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <span>Carregando acervo musical...</span>
        </div>
      ) : filteredSongs.length === 0 ? (
        <div className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-12 text-center">
          <Music size={38} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            Nenhuma música encontrada
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {searchTerm || keyFilter !== 'todos'
              ? 'Tente ajustar os filtros ou a pesquisa acima.'
              : 'Clique em "Adicionar Música" para começar o acervo oficial.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSongs.map((song) => {
            const currentKey = song.defaultKey || song.key || 'G';
            const ytLink = song.youtubeUrl || song.link;

            return (
              <div
                key={song.id}
                className="bg-white dark:bg-[#0c1322] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-2xs flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all group"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-semibold rounded-md border border-blue-500/20">
                        Tom: {currentKey}
                      </span>
                      {song.bpm && (
                        <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold rounded-md border border-slate-200/60 dark:border-slate-700/60 flex items-center gap-1">
                          <Activity size={10} className="text-blue-600 dark:text-blue-400" />
                          <span>{song.bpm} BPM</span>
                        </span>
                      )}
                      {song.timeSignature && (
                        <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold rounded-md border border-slate-200/60 dark:border-slate-700/60 flex items-center gap-1">
                          <Clock size={10} className="text-blue-600 dark:text-blue-400" />
                          <span>{song.timeSignature}</span>
                        </span>
                      )}
                    </div>
                    {canEditLibrary && (
                      <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(song)}
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                          title="Editar Música"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(song)}
                          className="p-1 text-rose-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          title="Excluir Música"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {song.title}
                  </h3>

                  {song.minister && (
                    <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-1 flex items-center gap-1">
                      <User size={11} />
                      <span>{song.minister}</span>
                    </p>
                  )}

                  {song.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 italic mt-2 line-clamp-2">
                      {song.notes}
                    </p>
                  )}
                </div>

                {/* Audio reference player if audioUrl registered */}
                {song.audioUrl && (
                  <div className="w-full mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      <Volume2 size={11} className="text-blue-600 dark:text-blue-400" />
                      <span>Áudio de Referência:</span>
                    </div>
                    <audio
                      controls
                      src={song.audioUrl}
                      preload="metadata"
                      className="w-full h-8 rounded-lg"
                    />
                  </div>
                )}

                {/* Actions: Modo Palco / Cifra + Links */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setChordViewerSong(song)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-semibold rounded-lg text-xs shadow-2xs transition-colors cursor-pointer"
                    title="Abrir no Modo Palco (Wake Lock + Transposição)"
                  >
                    <Sun size={12} />
                    <span>Modo Palco</span>
                  </button>

                  {ytLink && (
                    <a
                      href={ytLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 border border-rose-500/20 rounded-lg text-[11px] font-semibold transition-colors"
                    >
                      <Video size={12} />
                      <span>YouTube</span>
                      <ExternalLink size={10} />
                    </a>
                  )}

                  {song.chordsUrl && (
                    <a
                      href={song.chordsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg text-[11px] font-semibold transition-colors"
                    >
                      <FileText size={12} />
                      <span>Cifra Web</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Song */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto border border-slate-200/80 dark:border-slate-800/80">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingSong ? 'Editar Música do Acervo' : 'Adicionar Nova Música'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Música *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Aclame ao Senhor, Bondade de Deus"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tom Padrão *
                  </label>
                  <select
                    value={defaultKey}
                    onChange={(e) => setDefaultKey(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-bold"
                  >
                    {COMMON_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ministro Habitual
                  </label>
                  <input
                    type="text"
                    value={minister}
                    onChange={(e) => setMinister(e.target.value)}
                    placeholder="Ex: Gabriel, Sarah"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* BPM and Time Signature */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Andamento (BPM)
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="260"
                    value={bpm}
                    onChange={(e) => setBpm(e.target.value)}
                    placeholder="Ex: 72, 120"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fórmula de Compasso
                  </label>
                  <select
                    value={timeSignature}
                    onChange={(e) => setTimeSignature(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-semibold"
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
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Link do YouTube (Vídeo/Áudio de Referência)
                </label>
                <input
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Arquivo ou Link de Áudio de Referência (MP3 / URL de áudio)
                </label>
                <input
                  type="url"
                  value={audioUrl}
                  onChange={(e) => setAudioUrl(e.target.value)}
                  placeholder="https://.../audio.mp3"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Link da Cifra (CifraClub ou partitura externa)
                </label>
                <input
                  type="url"
                  value={chordsUrl}
                  onChange={(e) => setChordsUrl(e.target.value)}
                  placeholder="https://www.cifraclub.com.br/..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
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
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observações de Execução (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Início suave no teclado, dinâmica crescente no refrão..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-sky-500 focus:outline-hidden text-slate-900 dark:text-slate-100"
                />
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
                  {editingSong ? 'Salvar Alterações' : 'Salvar no Acervo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Duplicate Warning Modal */}
      {duplicateWarningOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-amber-300 dark:border-amber-700">
            <div className="flex items-center gap-3 mb-3 text-amber-600 dark:text-amber-400">
              <AlertTriangle size={24} />
              <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                Música já cadastrada
              </h4>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
              Já existe uma música com o título "<strong>{pendingSavePayload?.title}</strong>" no
              acervo. Deseja cadastrar mesmo assim?
            </p>
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setDuplicateWarningOpen(false)}
                className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingSavePayload) executeSave(pendingSavePayload);
                }}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-semibold"
              >
                Cadastrar Mesmo Assim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage Mode (Modo Palco) Modal - Standalone: no setlist, no sequence navigation */}
      <SongChordViewerModal
        isOpen={!!chordViewerSong}
        onClose={() => setChordViewerSong(null)}
        song={chordViewerSong || undefined}
      />
    </div>
  );
};
