/**
 * Bounded, TTL-expiring, version-invalidated in-memory cache with LRU eviction
 * and hit/miss/eviction observability (R8-09).
 */

export type CacheStats = {
  name: string;
  size: number;
  maxEntries: number;
  ttlMs: number;
  hits: number;
  misses: number;
  evictions: number;
  versionInvalidations: number;
  expiredEvictions: number;
};

type Entry<T> = {
  value: T;
  version: string;
  expiresAt: number;
};

const _registry = new Set<{ stats(): CacheStats }>();

export class BoundedVersionedCache<T> {
  private readonly name: string;
  private readonly opts: { maxEntries: number; ttlMs: number };
  private readonly map = new Map<string, Entry<T>>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private versionInvalidations = 0;
  private expiredEvictions = 0;

  constructor(
    name: string,
    opts: { maxEntries: number; ttlMs: number },
  ) {
    this.name = name;
    this.opts = opts;
    _registry.add(this);
  }

  get(key: string, currentVersion: string, nowMs = Date.now()): T | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.version !== currentVersion) {
      this.map.delete(key);
      this.versionInvalidations += 1;
      this.misses += 1;
      return undefined;
    }
    if (nowMs >= entry.expiresAt) {
      this.map.delete(key);
      this.expiredEvictions += 1;
      this.misses += 1;
      return undefined;
    }
    // Refresh LRU order
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key: string, value: T, version: string, nowMs = Date.now()): void {
    if (this.map.has(key)) this.map.delete(key);
    while (this.map.size >= this.opts.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
      this.evictions += 1;
    }
    this.map.set(key, {
      value,
      version,
      expiresAt: nowMs + this.opts.ttlMs,
    });
  }

  invalidate(key?: string): void {
    if (key === undefined) {
      this.map.clear();
    } else {
      this.map.delete(key);
    }
  }

  stats(): CacheStats {
    return {
      name: this.name,
      size: this.map.size,
      maxEntries: this.opts.maxEntries,
      ttlMs: this.opts.ttlMs,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      versionInvalidations: this.versionInvalidations,
      expiredEvictions: this.expiredEvictions,
    };
  }
}

export function getGlobalCacheRegistryStats(): CacheStats[] {
  return [..._registry].map((c) => c.stats());
}
