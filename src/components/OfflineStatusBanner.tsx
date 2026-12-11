import React from 'react';
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { useOfflineSync } from '../hooks/useOfflineSync';

export const OfflineStatusBanner: React.FC = () => {
  const { isOffline, lastSyncedAt } = useOfflineSync();

  if (!isOffline) return null;

  const formattedTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-between shadow-xs sticky top-0 z-50 animate-in slide-in-from-top-2">
      <div className="flex items-center gap-2 max-w-4xl mx-auto w-full justify-between">
        <div className="flex items-center gap-2">
          <CloudOff size={16} className="shrink-0 animate-pulse text-amber-200" />
          <span>
            <strong>Modo Offline Ativo:</strong> Você está sem conexão com a internet. Exibindo
            dados salvos localmente (Escalas, Repertórios, Cifras e Devocionais) em{' '}
            <strong>modo somente leitura</strong>.
          </span>
        </div>
        {formattedTime && (
          <div className="hidden sm:flex items-center gap-1.5 shrink-0 text-amber-100 text-[11px] bg-amber-700/60 px-2.5 py-0.5 rounded-lg border border-amber-500">
            <RefreshCw size={11} />
            <span>Última sincronização: {formattedTime}</span>
          </div>
        )}
      </div>
    </div>
  );
};
