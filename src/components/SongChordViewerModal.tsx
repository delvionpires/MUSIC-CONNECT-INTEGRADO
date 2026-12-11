import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  X,
  Sun,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Plus,
  Minus,
  Video,
  Volume2,
  ExternalLink,
  Music,
  Clock,
  Activity,
  FileText,
  Sparkles,
} from 'lucide-react';
import { Song, RepertoireSongItem } from '../types';
import { transposeChordSheet, transposeKey } from '../utils/chordTransposer';

interface SongChordViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  // If setlist is passed, sequential navigation & swipe are enabled!
  setlist?: (Song | RepertoireSongItem)[];
  initialIndex?: number;
  // If single song is passed without setlist:
  song?: Song | RepertoireSongItem;
  setlistTitle?: string;
}

export const SongChordViewerModal: React.FC<SongChordViewerModalProps> = ({
  isOpen,
  onClose,
  setlist,
  initialIndex = 0,
  song: singleSong,
  setlistTitle,
}) => {
  const isSetlistMode = Array.isArray(setlist) && setlist.length > 0;
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  // Sync index when initialIndex changes
  useEffect(() => {
    setCurrentIndex(initialIndex);
  }, [initialIndex]);

  const currentItem = isSetlistMode ? setlist[currentIndex] : singleSong;

  // Transposition state in semitones (0 = original)
  const [semitones, setSemitones] = useState(0);

  // Reset semitones when changing song in setlist
  useEffect(() => {
    setSemitones(0);
  }, [currentIndex, singleSong?.title]);

  // Screen Wake Lock API state
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<any>(null);

  // Request Screen Wake Lock gracefully
  const requestWakeLock = useCallback(async () => {
    if (typeof window === 'undefined' || !('wakeLock' in navigator)) {
      return;
    }
    try {
      wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
      setWakeLockActive(true);

      wakeLockRef.current.addEventListener('release', () => {
        setWakeLockActive(false);
      });
    } catch {
      // Graceful fallback: silently continue without interrupting the user
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      } catch {
        // Ignore release errors
      }
      setWakeLockActive(false);
    }
  }, []);

  // Manage Wake Lock lifecycle
  useEffect(() => {
    if (!isOpen) {
      releaseWakeLock();
      return;
    }

    requestWakeLock();

    // Re-acquire lock if tab becomes visible again
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isOpen) {
        requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      releaseWakeLock();
    };
  }, [isOpen, requestWakeLock, releaseWakeLock]);

  // Swipe handling for touch devices (Mobile Stage Experience)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isSetlistMode) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isSetlistMode || !touchStartRef.current) return;
    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Must be predominantly horizontal gesture (> 60px and deltaX > 1.4 * deltaY)
    if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
      if (deltaX < 0) {
        // Swipe left -> Next
        handleNextSong();
      } else {
        // Swipe right -> Previous
        handlePrevSong();
      }
    }
  };

  const handlePrevSong = () => {
    if (isSetlistMode && currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const handleNextSong = () => {
    if (isSetlistMode && setlist && currentIndex < setlist.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    }
  };

  if (!isOpen || !currentItem) return null;

  const originalKey = currentItem.key || (currentItem as Song).defaultKey || 'G';
  const currentKey = transposeKey(originalKey, semitones);

  // Extract YouTube embed URL if valid
  const ytUrl = currentItem.youtubeUrl || currentItem.link || '';
  const getYouTubeEmbedUrl = (url: string): string | null => {
    if (!url) return null;
    const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/;
    const match = url.match(regExp);
    return match && match[1] ? `https://www.youtube-nocookie.com/embed/${match[1]}` : null;
  };
  const embedYtUrl = getYouTubeEmbedUrl(ytUrl);

  // Prepare chord content
  const rawChords =
    currentItem.chordsContent ||
    (currentItem.notes && currentItem.notes.includes('[') ? currentItem.notes : '') ||
    `[${originalKey}] Tom Original: ${originalKey}\n\nObservação de Ensaio: ${currentItem.notes || 'Consulte o link da cifra ou acompanhe a harmonia principal.'}`;

  const displayedChords = transposeChordSheet(rawChords, semitones);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="bg-[#080c15] text-slate-100 rounded-2xl max-w-4xl w-full p-5 sm:p-7 shadow-2xl border border-slate-800/90 my-4 flex flex-col max-h-[94vh] animate-in fade-in zoom-in-95">
        {/* Stage Header: Controls, Wake Lock badge & Metadata */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              {/* Screen Wake Lock Status Badge */}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                  wakeLockActive
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
                title={
                  wakeLockActive
                    ? 'Modo Palco Ativo: A tela do seu aparelho não apagará durante o louvor.'
                    : 'Screen Wake Lock não suportado ou inativo.'
                }
              >
                <Sun size={12} className={wakeLockActive ? 'text-amber-400' : 'text-slate-500'} />
                <span>{wakeLockActive ? 'Tela Ativa (Wake Lock)' : 'Modo Palco'}</span>
              </span>

              {/* Setlist Context Badge */}
              {isSetlistMode && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  {setlistTitle || 'Setlist da Escala'} ({currentIndex + 1} de {setlist.length})
                </span>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {currentItem.title}
            </h2>

            <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-400">
              {currentItem.minister && (
                <span className="text-slate-300 font-medium">Ministro: {currentItem.minister}</span>
              )}

              {/* BPM Badge */}
              {currentItem.bpm && (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                  <Activity size={11} />
                  <span>{currentItem.bpm} BPM</span>
                </span>
              )}

              {/* Time Signature */}
              {currentItem.timeSignature && (
                <span className="inline-flex items-center gap-1 font-semibold text-teal-300 bg-teal-500/10 px-2 py-0.5 rounded-md border border-teal-500/20">
                  <Clock size={11} />
                  <span>{currentItem.timeSignature}</span>
                </span>
              )}
            </div>
          </div>

          {/* Close button */}
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              aria-label="Fechar Modo Palco"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Setlist Sequence Navigation Ribbon (ONLY rendered when opened from scale/setlist) */}
        {isSetlistMode && setlist && (
          <div className="py-2.5 px-3 bg-[#0c1322] rounded-xl border border-slate-800/80 flex items-center justify-between my-3 text-xs">
            <button
              type="button"
              onClick={handlePrevSong}
              disabled={currentIndex === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
              title="Música anterior (ou deslize para a direita)"
            >
              <ChevronLeft size={15} />
              <span className="hidden sm:inline">Anterior</span>
            </button>

            <span className="text-slate-400 font-medium text-[11px] text-center">
              Deslize para os lados (swipe) para navegar no setlist
            </span>

            <button
              type="button"
              onClick={handleNextSong}
              disabled={currentIndex === setlist.length - 1}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
              title="Próxima música (ou deslize para a esquerda)"
            >
              <span className="hidden sm:inline">Próxima</span>
              <ChevronRight size={15} />
            </button>
          </div>
        )}

        {/* Transposition Controls Ribbon */}
        <div className="bg-[#0c1322] p-3 rounded-xl border border-slate-800/80 flex flex-wrap items-center justify-between gap-3 my-2 text-xs">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-medium">Tom Original:</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-bold">
                {originalKey}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-medium">Tom Atual:</span>
              <span className="px-2.5 py-0.5 rounded-md bg-blue-600 text-white font-bold text-xs shadow-xs">
                {currentKey} {semitones !== 0 ? `(${semitones > 0 ? `+${semitones}` : semitones})` : ''}
              </span>
            </div>
          </div>

          {/* Stepper Buttons: -1 semitom, +1 semitom, Voltar ao Tom Original */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSemitones((prev) => prev - 1)}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-semibold transition-colors border border-slate-700 cursor-pointer"
              title="Abaixar 1 semitom"
            >
              <Minus size={13} />
              <span>-1</span>
            </button>

            <button
              type="button"
              onClick={() => setSemitones((prev) => prev + 1)}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-semibold transition-colors border border-slate-700 cursor-pointer"
              title="Aumentar 1 semitom"
            >
              <Plus size={13} />
              <span>+1</span>
            </button>

            {semitones !== 0 && (
              <button
                type="button"
                onClick={() => setSemitones(0)}
                className="flex items-center gap-1 px-2.5 py-1 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30 rounded-lg font-semibold transition-colors cursor-pointer"
                title="Voltar ao tom original"
              >
                <RotateCcw size={12} />
                <span>Original</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Center: Chords & Embedded Media */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1 mt-2">
          {/* Embedded Reference Media: YouTube / Audio */}
          {(embedYtUrl || currentItem.audioUrl) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 bg-slate-900/60 rounded-2xl border border-slate-800">
              {embedYtUrl && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rose-400">
                    <Video size={14} />
                    <span>Vídeo de Referência (YouTube)</span>
                  </div>
                  <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800">
                    <iframe
                      src={embedYtUrl}
                      title={`Vídeo ${currentItem.title}`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full"
                    />
                  </div>
                </div>
              )}

              {currentItem.audioUrl && (
                <div className="space-y-1.5 flex flex-col justify-center">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-sky-400">
                    <Volume2 size={14} />
                    <span>Áudio de Referência</span>
                  </div>
                  <audio
                    controls
                    src={currentItem.audioUrl}
                    className="w-full rounded-lg bg-slate-800"
                  >
                    Seu navegador não suporta reprodução de áudio.
                  </audio>
                </div>
              )}
            </div>
          )}

          {/* Chord Sheet Viewer Area */}
          <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 shadow-inner">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <FileText size={14} className="text-sky-400" />
                <span>Cifra e Letra Transposta ({currentKey})</span>
              </span>

              {currentItem.chordsUrl && (
                <a
                  href={currentItem.chordsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-sky-400 hover:text-sky-300 font-bold flex items-center gap-1"
                >
                  <span>Abrir Link Externo</span>
                  <ExternalLink size={12} />
                </a>
              )}
            </div>

            <pre className="font-mono text-sm sm:text-base leading-relaxed text-slate-200 whitespace-pre-wrap overflow-x-auto select-text selection:bg-sky-600 selection:text-white">
              {displayedChords}
            </pre>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="pt-3 border-t border-slate-800 flex items-center justify-between mt-3 text-xs text-slate-400">
          <span className="text-[11px]">
            * A transposição é aplicada somente na tela e preserva o tom original intacto no banco de dados.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition-colors"
          >
            Fechar Modo Palco
          </button>
        </div>
      </div>
    </div>
  );
};
