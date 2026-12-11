import { useEffect, useState, useCallback } from 'react';
import { getMetadataValue } from '../services/offlineStorage';

export interface OfflineSyncStatus {
  isOnline: boolean;
  isOffline: boolean;
  lastSyncedAt: string | null;
  assertOnline: (actionName?: string) => boolean;
}

export function useOfflineSync(): OfflineSyncStatus {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      fetchLastSync();
    };

    const handleOffline = () => {
      setIsOnline(false);
      fetchLastSync();
    };

    const fetchLastSync = async () => {
      try {
        const val = await getMetadataValue<string>('last_sync_all');
        if (val) setLastSyncedAt(val);
      } catch {
        // ignore
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    fetchLastSync();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  /**
   * Guards against mutations in offline mode to preserve data integrity and prevent
   * silent overwrite conflicts with the server.
   * Returns true if online, false if offline (displaying alert message).
   */
  const assertOnline = useCallback((actionName?: string): boolean => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const msg = actionName
        ? `Ação bloqueada ("${actionName}"): O aplicativo está operando em Modo Offline (somente leitura). Conecte-se à internet para realizar alterações e sincronizar com o servidor.`
        : 'Ação bloqueada: O aplicativo está operando em Modo Offline (somente leitura). Conecte-se à internet para realizar alterações.';
      alert(msg);
      return false;
    }
    return true;
  }, []);

  return {
    isOnline,
    isOffline: !isOnline,
    lastSyncedAt,
    assertOnline,
  };
}
