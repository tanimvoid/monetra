const responseCache = new Map<string, { data: unknown; ts: number }>();

export function getCachedData<T>(key: string): T | null {
  const entry = responseCache.get(key);
  return entry ? (entry.data as T) : null;
}

export function setCachedData<T>(key: string, data: T): void {
  responseCache.set(key, { data, ts: Date.now() });
}

export function clearClientCache(): void {
  responseCache.clear();
}
