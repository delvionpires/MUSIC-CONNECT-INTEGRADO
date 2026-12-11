import React, { useState } from 'react';
import {
  Calendar as CalendarIcon,
  X,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { doc, updateDoc, serverTimestamp } from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { UserProfile } from '../types';
import { formatDatePtBr } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';

interface MemberUnavailabilityModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetMember: UserProfile;
  canEdit: boolean;
  onSaved?: (updatedDates: string[]) => void;
}

export const MemberUnavailabilityModal: React.FC<MemberUnavailabilityModalProps> = ({
  isOpen,
  onClose,
  targetMember,
  canEdit,
  onSaved,
}) => {
  const { userProfile } = useAuth();
  const [dates, setDates] = useState<string[]>(() => {
    return Array.isArray(targetMember.unavailableDates)
      ? [...targetMember.unavailableDates].sort()
      : [];
  });
  const [newDate, setNewDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const today = new Date().toISOString().split('T')[0];

  const handleAddDate = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newDate) return;

    if (dates.includes(newDate)) {
      setErrorMsg('Esta data já está registrada em sua lista de indisponibilidade.');
      setTimeout(() => setErrorMsg(null), 4000);
      return;
    }

    const updated = [...dates, newDate].sort();
    setDates(updated);
    setNewDate('');
    setErrorMsg(null);
  };

  const handleRemoveDate = (dateToRemove: string) => {
    const updated = dates.filter((d) => d !== dateToRemove);
    setDates(updated);
  };

  const handleClearPastDates = () => {
    const updated = dates.filter((d) => d >= today);
    setDates(updated);
  };

  const handleSave = async () => {
    if (!canEdit) return;
    try {
      setSaving(true);
      setErrorMsg(null);

      await updateDoc(doc(db, 'users', targetMember.uid), {
        unavailableDates: dates,
        updatedAt: serverTimestamp(),
      });


      setSuccessMsg('Datas de indisponibilidade salvas com sucesso!');
      if (onSaved) onSaved(dates);
      setTimeout(() => {
        setSuccessMsg(null);
        onClose();
      }, 1500);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetMember.uid}`);
      setErrorMsg('Falha ao salvar datas de indisponibilidade. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const getDayOfWeekName = (dateStr: string) => {
    try {
      const [year, month, day] = dateStr.split('-').map(Number);
      if (year && month && day) {
        // Construct date at midday to avoid any local timezone midnight boundaries
        const d = new Date(year, month - 1, day, 12, 0, 0);
        return d.toLocaleDateString('pt-BR', { weekday: 'long' });
      }
      return '';
    } catch {
      return '';
    }
  };

  const getRelativeStatus = (dateStr: string) => {
    if (dateStr < today) {
      return { text: 'Data passada', color: 'bg-slate-100 dark:bg-slate-800 text-slate-500' };
    }
    if (dateStr === today) {
      return { text: 'Hoje', color: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold' };
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    const target = new Date(y, m - 1, d, 12).getTime();
    const [ty, tm, td] = today.split('-').map(Number);
    const now = new Date(ty, tm - 1, td, 12).getTime();
    const diffDays = Math.round((target - now) / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      return { text: 'Amanhã', color: 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 font-semibold' };
    }
    return {
      text: `Em ${diffDays} dias`,
      color: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
    };
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white dark:bg-[#0c1322] border border-slate-200/80 dark:border-slate-800/80 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-rose-900/60 flex items-center justify-center shrink-0">
              <CalendarIcon size={16} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Calendário de Indisponibilidade
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Membro: <strong className="text-slate-800 dark:text-slate-200">{targetMember.displayName}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Informative Explanation */}
        <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800/80 rounded-xl flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <Info size={15} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Cadastre as datas específicas em que você <strong>não poderá participar</strong> dos cultos e escalas de louvor. O <strong>Gerador com Inteligência Artificial</strong> e a Coordenação respeitam rigorosamente esses bloqueios para nunca escalar você em dias indisponíveis.
          </p>
        </div>

        {/* Feedback messages */}
        {successMsg && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-lg text-xs flex items-center gap-2 font-medium">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 rounded-lg text-xs flex items-center gap-2 font-medium">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Add date selector (if permitted) */}
        {canEdit && (
          <form onSubmit={handleAddDate} className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Adicionar Nova Data de Bloqueio:
            </label>
            <div className="flex gap-2">
              <input
                type="date"
                min={today}
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-slate-200 dark:border-slate-750 rounded-lg bg-slate-50/50 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
              />
              <button
                type="submit"
                disabled={!newDate}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 flex items-center gap-1 shadow-xs shrink-0 cursor-pointer active:scale-[0.98]"
              >
                <Plus size={14} />
                <span>Bloquear Data</span>
              </button>
            </div>
          </form>
        )}

        {/* Blocked Dates List */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Datas Bloqueadas ({dates.length}):
            </span>
            {dates.some((d) => d < today) && canEdit && (
              <button
                type="button"
                onClick={handleClearPastDates}
                className="text-[11px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 underline cursor-pointer"
              >
                Limpar datas passadas
              </button>
            )}
          </div>

          {dates.length === 0 ? (
            <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 text-slate-500 dark:text-slate-400 space-y-1">
              <CheckCircle2 size={22} className="mx-auto text-emerald-500 opacity-80 mb-1" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nenhuma data de indisponibilidade cadastrada
              </p>
              <p className="text-[11px] text-slate-400">
                Você está 100% disponível para as próximas escalas do ministério.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {dates.map((dateStr) => {
                const dayName = getDayOfWeekName(dateStr);
                const rel = getRelativeStatus(dateStr);

                return (
                  <div
                    key={dateStr}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-md bg-rose-50 dark:bg-rose-950/80 border border-rose-200/60 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center justify-center font-bold text-xs shrink-0">
                        {dateStr.split('-')[2]}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatDatePtBr(dateStr)}
                          </span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-md ${rel.color}`}>
                            {rel.text}
                          </span>
                        </div>
                        {dayName && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                            {dayName}
                          </span>
                        )}
                      </div>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveDate(dateStr)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors cursor-pointer"
                        title="Remover este bloqueio de data"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            Fechar
          </button>
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors shadow-xs disabled:opacity-50 cursor-pointer active:scale-[0.98]"
            >
              {saving ? 'Salvando...' : 'Salvar Alterações'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
