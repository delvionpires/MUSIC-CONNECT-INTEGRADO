import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Calendar,
  Bell,
  Mail,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Plus,
  Shield,
  Smartphone,
  Info,
  Clock,
} from 'lucide-react';
import { doc, updateDoc, serverTimestamp } from '../services/records';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { UserProfile, MemberReminderPreferences } from '../types';
import { getRoleDisplayName } from '../utils/permissions';
import { formatDatePtBr } from '../utils/formatters';
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
  NotificationPermissionState,
} from '../lib/pushNotifications';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  userProfile,
}) => {
  // Unavailability Calendar state
  const [unavailableDates, setUnavailableDates] = useState<string[]>(
    userProfile.unavailableDates || []
  );
  const [newBlockedDate, setNewBlockedDate] = useState('');
  const [savingCalendar, setSavingCalendar] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarSuccess, setCalendarSuccess] = useState(false);

  // Reminders state
  const [remindersEnabled, setRemindersEnabled] = useState(
    userProfile.scheduleReminders?.enabled ?? false
  );
  const [pushEnabled, setPushEnabled] = useState(
    userProfile.scheduleReminders?.pushEnabled ?? false
  );
  const [emailEnabled, setEmailEnabled] = useState(
    userProfile.scheduleReminders?.emailEnabled ?? false
  );
  const [savingReminders, setSavingReminders] = useState(false);
  const [remindersSuccess, setRemindersSuccess] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermissionState>(
    getNotificationPermissionStatus()
  );

  // Sync when userProfile changes
  useEffect(() => {
    setUnavailableDates(userProfile.unavailableDates || []);
    if (userProfile.scheduleReminders) {
      setRemindersEnabled(userProfile.scheduleReminders.enabled);
      setPushEnabled(userProfile.scheduleReminders.pushEnabled);
      setEmailEnabled(userProfile.scheduleReminders.emailEnabled);
    }
  }, [userProfile]);

  // Check notification status on mount
  useEffect(() => {
    setPermissionStatus(getNotificationPermissionStatus());
  }, []);

  if (!isOpen) return null;

  // Handler: Add a blocked date
  const handleAddBlockedDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockedDate) return;

    if (unavailableDates.includes(newBlockedDate)) {
      setCalendarError('Esta data já está registrada como indisponível.');
      return;
    }

    const updated = [...unavailableDates, newBlockedDate].sort();
    try {
      setSavingCalendar(true);
      setCalendarError(null);
      await updateDoc(doc(db, 'users', userProfile.uid), {
        unavailableDates: updated,
        updatedAt: serverTimestamp(),
      });


      setUnavailableDates(updated);
      setNewBlockedDate('');
      setCalendarSuccess(true);
      setTimeout(() => setCalendarSuccess(false), 3000);
    } catch (err) {
      setCalendarError('Falha ao salvar data de indisponibilidade.');
      handleFirestoreError(err, OperationType.UPDATE, `users/${userProfile.uid}`);
    } finally {
      setSavingCalendar(false);
    }
  };

  // Handler: Remove a blocked date
  const handleRemoveBlockedDate = async (dateToRemove: string) => {
    const updated = unavailableDates.filter((d) => d !== dateToRemove);
    try {
      setSavingCalendar(true);
      setCalendarError(null);
      await updateDoc(doc(db, 'users', userProfile.uid), {
        unavailableDates: updated,
        updatedAt: serverTimestamp(),
      });


      setUnavailableDates(updated);
      setCalendarSuccess(true);
      setTimeout(() => setCalendarSuccess(false), 3000);
    } catch (err) {
      setCalendarError('Falha ao remover data de indisponibilidade.');
      handleFirestoreError(err, OperationType.UPDATE, `users/${userProfile.uid}`);
    } finally {
      setSavingCalendar(false);
    }
  };

  // Handler: Request browser push permission
  const handleRequestPushPermission = async () => {
    const result = await requestNotificationPermission(userProfile.uid);
    setPermissionStatus(result);
    if (result === 'granted') {
      setPushEnabled(true);
    }
  };

  // Handler: Save reminder preferences
  const handleSaveReminders = async () => {
    try {
      setSavingReminders(true);
      const reminderPrefs: MemberReminderPreferences = {
        enabled: remindersEnabled,
        pushEnabled: remindersEnabled && permissionStatus === 'granted' ? pushEnabled : false,
        emailEnabled: remindersEnabled && !!userProfile.email ? emailEnabled : false,
        pushToken: userProfile.scheduleReminders?.pushToken || '',
        updatedAt: new Date().toISOString(),
      };

      await updateDoc(doc(db, 'users', userProfile.uid), {
        scheduleReminders: reminderPrefs,
        updatedAt: serverTimestamp(),
      });

      setRemindersSuccess(true);
      setTimeout(() => setRemindersSuccess(false), 3500);
    } catch (err) {
      console.error('Erro ao salvar preferências de lembrete:', err);
      handleFirestoreError(err, OperationType.UPDATE, `users/${userProfile.uid}`);
    } finally {
      setSavingReminders(false);
    }
  };

  const today = new Date().toISOString().split('T')[0];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#0c1322] rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800/80 my-8 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200/70 dark:border-blue-900/70 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold text-base shadow-2xs">
              {userProfile.photoURL ? (
                <img
                  src={userProfile.photoURL}
                  alt={userProfile.displayName}
                  className="w-full h-full rounded-xl object-cover"
                />
              ) : (
                userProfile.displayName.charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {userProfile.displayName}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span>{userProfile.email}</span>
                <span>•</span>
                <span className="font-semibold text-blue-600 dark:text-blue-400">
                  {getRoleDisplayName(userProfile.role)}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Musical Roles & Ministry Info */}
        <div className="mt-4 p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200/70 dark:border-slate-800/80 text-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1.5">
            Suas Funções Oficiais no Ministério
          </span>
          <div className="flex flex-wrap gap-1.5">
            {userProfile.musicalRoles && userProfile.musicalRoles.length > 0 ? (
              userProfile.musicalRoles.map((role) => (
                <span
                  key={role}
                  className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900"
                >
                  {role}
                </span>
              ))
            ) : (
              <span className="text-slate-400 italic">Nenhuma função musical atribuída ainda.</span>
            )}
          </div>
        </div>

        {/* SECTION 1: CALENDÁRIO DE INDISPONIBILIDADE */}
        <section className="mt-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-rose-900/60 flex items-center justify-center shrink-0">
                <Calendar size={16} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Calendário de Disponibilidade
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Bloqueie datas em que você não poderá participar de escalas ou cultos.
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              {unavailableDates.length} {unavailableDates.length === 1 ? 'bloqueio' : 'bloqueios'}
            </span>
          </div>

          {/* Add Date Form */}
          <form onSubmit={handleAddBlockedDate} className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <label htmlFor="block-date-input" className="sr-only">Data de Indisponibilidade</label>
              <input
                id="block-date-input"
                type="date"
                min={today}
                value={newBlockedDate}
                onChange={(e) => setNewBlockedDate(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-slate-50/50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-750 rounded-lg text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-rose-500 focus:outline-hidden font-medium"
              />
            </div>
            <button
              type="submit"
              disabled={savingCalendar || !newBlockedDate}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer active:scale-[0.98]"
            >
              <Plus size={14} />
              <span>Bloquear Data</span>
            </button>
          </form>

          {calendarError && (
            <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0" />
              <span>{calendarError}</span>
            </div>
          )}

          {calendarSuccess && (
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 size={14} className="shrink-0" />
              <span>Disponibilidade atualizada diretamente no seu perfil!</span>
            </div>
          )}

          {/* Blocked Dates List */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              Datas Registradas como Indisponível:
            </span>

            {unavailableDates.length === 0 ? (
              <div className="p-4 text-center rounded-xl bg-slate-50/60 dark:bg-slate-900/40 border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                Nenhuma data de indisponibilidade cadastrada. Você está disponível para as escalas normais.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-0.5">
                {unavailableDates.map((d) => (
                  <div
                    key={d}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 text-xs shadow-2xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatDatePtBr(d)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveBlockedDate(d)}
                      disabled={savingCalendar}
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md transition-colors cursor-pointer"
                      title="Remover indisponibilidade"
                      aria-label={`Remover indisponibilidade do dia ${d}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 2: LEMBRETES INDIVIDUAIS DE ESCALA (24h ANTES) */}
        <section className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/70 border border-blue-200/60 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Clock size={16} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Lembretes Individuais de Escala (24h de antecedência)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Receba alertas automáticos um dia antes dos eventos em que você confirmou presença.
                </p>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={remindersEnabled}
                onChange={(e) => setRemindersEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600" />
            </label>
          </div>

          {remindersEnabled ? (
            <div className="p-3.5 bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/60 rounded-xl space-y-3 text-xs">
              <div className="flex items-start gap-2 text-blue-800 dark:text-blue-300">
                <Info size={15} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                <span>
                  O servidor ministerial checará suas escalas confirmadas com 24 horas de antecedência e enviará avisos exclusivamente pelos canais configurados abaixo:
                </span>
              </div>

              {/* Canal: Push Notification */}
              <div className="p-3 bg-white dark:bg-[#0c1322] rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Smartphone size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Notificações Push (Navegador & Celular)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {permissionStatus === 'granted'
                        ? 'Permissão concedida no navegador. Pronto para alertas.'
                        : permissionStatus === 'denied'
                        ? 'Permissão bloqueada no navegador. Desbloqueie nas opções do site.'
                        : 'Requer autorização explícita do navegador.'}
                    </p>
                  </div>
                </div>

                {permissionStatus === 'granted' ? (
                  <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pushEnabled}
                      onChange={(e) => setPushEnabled(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span>Ativar Push</span>
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={handleRequestPushPermission}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    Ativar Notificações no Navegador
                  </button>
                )}
              </div>

              {/* Canal: E-mail */}
              <div className="p-3 bg-white dark:bg-[#0c1322] rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Mail size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Lembrete por E-mail
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {userProfile.email ? userProfile.email : 'Nenhum e-mail configurado na conta.'}
                    </p>
                  </div>
                </div>

                <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!userProfile.email}
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                  />
                  <span>Ativar E-mail</span>
                </label>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveReminders}
                  disabled={savingReminders}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
                >
                  <CheckCircle2 size={14} />
                  <span>{savingReminders ? 'Salvando...' : 'Salvar Preferências'}</span>
                </button>
              </div>

              {remindersSuccess && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 pt-1">
                  <CheckCircle2 size={14} />
                  <span>Preferências de lembrete salvas com sucesso no banco de dados!</span>
                </p>
              )}
            </div>
          ) : (
            <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              Lembretes automáticos 24h antes estão desativados para sua conta. Ative a chave acima caso deseje ser notificado.
            </div>
          )}
        </section>

        {/* Modal Footer */}
        <div className="mt-8 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            Concluir & Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
