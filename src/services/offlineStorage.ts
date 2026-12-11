// Cache temporário por sessão, sem escrita em disco.
const cache = new Map<string, unknown[]>();
let synced: string | null = null;
export function clearOfflineStorage() {
  cache.clear();
  synced = null;
}
export async function getMetadataValue<T>(_key: string) {
  return synced as T | null;
}
export async function getOfflineItems<T>(name: string, uid: string) {
  return (cache.get(uid + ":" + name) ?? []) as T[];
}
export async function saveOfflineItems<T>(
  name: string,
  items: T[],
  uid: string,
) {
  cache.set(uid + ":" + name, items);
  synced = new Date().toISOString();
}
