import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

type PooledEntry = {
  db: DatabaseSync;
  sig: string;
  schemaCols: Map<string, Set<string>>;
};

const _pool = new Map<string, PooledEntry>();

export function resolveResearchDbPath(file: string): string {
  return path.join(process.cwd(), "database", file);
}

/**
 * Computes a cheap mtime+size signature so pooled connections and caches
 * automatically invalidate whenever a database snapshot is refreshed on disk.
 */
export function getDatabaseFileSignature(file: string): string {
  const full = path.isAbsolute(file) ? file : resolveResearchDbPath(file);
  if (!existsSync(full)) return "missing";
  const st = statSync(full);
  return `${Math.floor(st.mtimeMs)}:${st.size}`;
}

export function getCombinedDatabaseSignature(files: string[]): string {
  return files.map((f) => `${f}=${getDatabaseFileSignature(f)}`).join("|");
}

/**
 * Backward-compatible standalone read-only connection (caller must close).
 */
export function openResearchDatabase(file: string) {
  return new DatabaseSync(resolveResearchDbPath(file), {
    readOnly: true,
  });
}

/**
 * Shared read-only connection pool keyed by file + disk signature (mtime+size).
 * Do NOT call .close() on the returned DatabaseSync instance.
 */
export function getPooledResearchDatabase(file: string): {
  db: DatabaseSync;
  sig: string;
  columnsOf(table: string): Set<string>;
} | null {
  const full = path.isAbsolute(file) ? file : resolveResearchDbPath(file);
  if (!existsSync(full)) return null;
  const sig = getDatabaseFileSignature(full);
  const existing = _pool.get(full);
  if (existing && existing.sig === sig) {
    return {
      db: existing.db,
      sig: existing.sig,
      columnsOf: (table: string) => {
        const hit = existing.schemaCols.get(table);
        if (hit) return hit;
        const cols = new Set(
          (existing.db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map(
            (c) => String(c.name),
          ),
        );
        existing.schemaCols.set(table, cols);
        return cols;
      },
    };
  }
  if (existing) {
    try {
      existing.db.close();
    } catch {
      // Ignore close error during hot snapshot swap
    }
    _pool.delete(full);
  }
  const db = new DatabaseSync(full, { readOnly: true });
  const entry: PooledEntry = { db, sig, schemaCols: new Map() };
  _pool.set(full, entry);
  return {
    db,
    sig,
    columnsOf: (table: string) => {
      const hit = entry.schemaCols.get(table);
      if (hit) return hit;
      const cols = new Set(
        (db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map(
          (c) => String(c.name),
        ),
      );
      entry.schemaCols.set(table, cols);
      return cols;
    },
  };
}

export function clearPooledResearchDatabases(): void {
  for (const [, entry] of _pool) {
    try {
      entry.db.close();
    } catch {
      // Ignore
    }
  }
  _pool.clear();
}
