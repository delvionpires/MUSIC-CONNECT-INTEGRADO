import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, X, Sparkles, AlertTriangle, Calendar, BookOpen } from 'lucide-react';
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
  NotificationPermissionState,
} from '../lib/pushNotifications';
import { useAuth } from '../context/AuthContext';

export const NotificationPermissionBanner: React.FC = () => {
  const { user } = useAuth();
  const [permission, setPermission] = useState<NotificationPermissionState>('unsupported');
  const [dismissed, setDismissed] = useState(false);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    if (getNotificationPermissionStatus() === 'unsupported') return;
    const isDismissed = sessionStorage.getItem('mavn_notif_banner_dismissed') === 'true';
    setDismissed(isDismissed);
    setPermission(getNotificationPermissionStatus());
  }, []);

  if (dismissed || permission === 'unsupported' || permission === 'granted' || permission === 'denied') {
    return null;
  }

  const handleRequest = async () => {
    setRequesting(true);
    const newStatus = await requestNotificationPermission(user?.uid);
    setPermission(newStatus);
    setRequesting(false);
    if (newStatus === 'granted') {
      setTimeout(() => setDismissed(true), 3000);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    sessionStorage.setItem('mavn_notif_banner_dismissed', 'true');
  };

  return (
    <div className="mb-6 rounded-xl bg-slate-900 dark:bg-[#0c1322] border border-blue-500/30 p-4 sm:p-5 text-white shadow-xs relative overflow-hidden transition-all animate-fade-in">
      <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
            <Bell size={18} className="text-blue-400" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/30 px-2 py-0.5 rounded-md">
                Alertas Ministeriais
              </span>
              <span className="text-xs text-slate-400 flex items-center gap-1">
                <Sparkles size={11} className="text-blue-400" />
                Em tempo real
              </span>
            </div>
            <h3 className="font-bold text-sm sm:text-base leading-tight text-slate-100">
              Ativar notificações no navegador ou celular
            </h3>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              O ministério avisa você instantaneamente quando:
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300 pt-1">
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} className="text-blue-400" />
                Nova escala for publicada ou alterada
              </span>
              <span className="inline-flex items-center gap-1">
                <AlertTriangle size={12} className="text-amber-400" />
                Aviso urgente da liderança
              </span>
              <span className="inline-flex items-center gap-1">
                <BookOpen size={12} className="text-emerald-400" />
                Novo devocional compartilhado
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 w-full md:w-auto justify-end shrink-0 pt-2 md:pt-0">
          <button
            type="button"
            onClick={handleDismiss}
            className="px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            Depois
          </button>
          <button
            type="button"
            disabled={requesting}
            onClick={handleRequest}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-all cursor-pointer active:scale-[0.98]"
          >
            <Bell size={13} />
            <span>{requesting ? 'Ativando...' : 'Ativar Notificações'}</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            title="Fechar"
            className="text-slate-500 hover:text-slate-300 p-1 rounded-lg transition-colors ml-1 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </div>
  );
};
