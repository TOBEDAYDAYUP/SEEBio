import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { BoundedVersionedCache } from "./cache.ts";

export type ArtifactStatus = "READY" | "UNAVAILABLE" | "CORRUPT";

export type ArtifactDescriptor = {
  path: string;
  sha256: string;
  bytes: number;
  recordCount?: number;
};

export type ProductionManifest = {
  modelVersion: string;
  dataVersion: string;
  schemaVersion: string;
  generatedAt: string;
  sourceTimestamp: string;
  validationStatus: string;
  artifacts: Record<string, ArtifactDescriptor>;
};

export type LoadedArtifact<T> = {
  status: ArtifactStatus;
  manifestVersion: string | null;
  dataVersion: string | null;
  contentHash: string | null;
  generatedAt: string | null;
  data: T | null;
  error: string | null;
};

const _manifestCache = new BoundedVersionedCache<ProductionManifest>("production_manifest", {
  maxEntries: 4,
  ttlMs: 300_000,
});
const _snapshotCache = new BoundedVersionedCache<LoadedArtifact<unknown>>("production_snapshots", {
  maxEntries: 16,
  ttlMs: 300_000,
});

function defaultProdRoot(): string {
  return path.join(process.cwd(), "data", "production");
}

function fileSig(p: string): string {
  if (!existsSync(p)) return "missing";
  const st = statSync(p);
  return `${Math.floor(st.mtimeMs)}:${st.size}`;
}

export function sha256Buffer(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

export function loadProductionManifest(prodRoot = defaultProdRoot()): LoadedArtifact<ProductionManifest> {
  const manifestPath = path.join(prodRoot, "manifest.json");
  if (!existsSync(manifestPath)) {
    console.warn(`[production-artifacts] Manifest missing at ${manifestPath}`);
    return {
      status: "UNAVAILABLE",
      manifestVersion: null,
      dataVersion: null,
      contentHash: null,
      generatedAt: null,
      data: null,
      error: `Production manifest missing: ${manifestPath}`,
    };
  }
  const sig = fileSig(manifestPath);
  const key = `manifest:${prodRoot}`;
  const cached = _manifestCache.get(key, sig);
  if (cached) {
    return {
      status: "READY",
      manifestVersion: cached.modelVersion,
      dataVersion: cached.dataVersion,
      contentHash: null,
      generatedAt: cached.generatedAt,
      data: cached,
      error: null,
    };
  }
  try {
    const raw = readFileSync(manifestPath);
    const parsed = JSON.parse(raw.toString("utf-8")) as ProductionManifest;
    if (!parsed?.modelVersion || !parsed?.dataVersion || !parsed?.artifacts) {
      throw new Error("Manifest missing required modelVersion/dataVersion/artifacts fields");
    }
    _manifestCache.set(key, parsed, sig);
    return {
      status: "READY",
      manifestVersion: parsed.modelVersion,
      dataVersion: parsed.dataVersion,
      contentHash: sha256Buffer(raw),
      generatedAt: parsed.generatedAt,
      data: parsed,
      error: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[production-artifacts] Corrupt manifest at ${manifestPath}: ${msg}`);
    return {
      status: "CORRUPT",
      manifestVersion: null,
      dataVersion: null,
      contentHash: null,
      generatedAt: null,
      data: null,
      error: msg,
    };
  }
}

export function loadJsonArtifact<T>(
  artifactKey: string,
  prodRoot = defaultProdRoot(),
): LoadedArtifact<T> {
  const m = loadProductionManifest(prodRoot);
  if (m.status !== "READY" || !m.data) {
    return {
      status: m.status,
      manifestVersion: null,
      dataVersion: null,
      contentHash: null,
      generatedAt: null,
      data: null,
      error: m.error ?? "Manifest unavailable",
    };
  }
  const desc = m.data.artifacts[artifactKey];
  if (!desc) {
    console.warn(`[production-artifacts] Artifact key '${artifactKey}' absent from manifest`);
    return {
      status: "UNAVAILABLE",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: null,
      generatedAt: m.generatedAt,
      data: null,
      error: `Artifact '${artifactKey}' not registered in production manifest.`,
    };
  }
  const fp = path.join(prodRoot, desc.path);
  const verKey = `${m.data.dataVersion}:${desc.sha256}:${fileSig(fp)}`;
  const cacheKey = `${prodRoot}:${artifactKey}`;
  const cached = _snapshotCache.get(cacheKey, verKey);
  if (cached) return cached as LoadedArtifact<T>;

  if (!existsSync(fp)) {
    console.warn(`[production-artifacts] Missing artifact file ${fp}`);
    return {
      status: "UNAVAILABLE",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: null,
      generatedAt: m.generatedAt,
      data: null,
      error: `Artifact file missing: ${desc.path}`,
    };
  }
  try {
    const buf = readFileSync(fp);
    const actualHash = sha256Buffer(buf);
    if (desc.sha256 && actualHash !== desc.sha256) {
      console.warn(
        `[production-artifacts] SHA-256 mismatch for ${artifactKey}: expected ${desc.sha256}, got ${actualHash}`,
      );
      return {
        status: "CORRUPT",
        manifestVersion: m.manifestVersion,
        dataVersion: m.dataVersion,
        contentHash: actualHash,
        generatedAt: m.generatedAt,
        data: null,
        error: `SHA-256 mismatch for artifact '${artifactKey}'.`,
      };
    }
    const data = JSON.parse(buf.toString("utf-8")) as T;
    const result: LoadedArtifact<T> = {
      status: "READY",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: actualHash,
      generatedAt: m.generatedAt,
      data,
      error: null,
    };
    _snapshotCache.set(cacheKey, result, verKey);
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[production-artifacts] Failed parsing ${artifactKey}: ${msg}`);
    return {
      status: "CORRUPT",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: null,
      generatedAt: m.generatedAt,
      data: null,
      error: msg,
    };
  }
}

export function loadExcelModelBuffer(
  ticker: string,
  prodRoot = defaultProdRoot(),
): LoadedArtifact<{ buffer: Buffer; filename: string; path: string }> {
  const tk = ticker.trim().toUpperCase();
  const artifactKey = `excelModel:${tk}`;
  const m = loadProductionManifest(prodRoot);
  if (m.status !== "READY" || !m.data) {
    return {
      status: m.status,
      manifestVersion: null,
      dataVersion: null,
      contentHash: null,
      generatedAt: null,
      data: null,
      error: m.error,
    };
  }
  const desc = m.data.artifacts[artifactKey];
  if (!desc) {
    return {
      status: "UNAVAILABLE",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: null,
      generatedAt: m.generatedAt,
      data: null,
      error: `No prebuilt Excel model registered for ${tk}.`,
    };
  }
  const fp = path.join(prodRoot, desc.path);
  if (!existsSync(fp)) {
    return {
      status: "UNAVAILABLE",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: null,
      generatedAt: m.generatedAt,
      data: null,
      error: `Workbook file missing: ${desc.path}`,
    };
  }
  try {
    const buf = readFileSync(fp);
    const actualHash = sha256Buffer(buf);
    if (desc.sha256 && actualHash !== desc.sha256) {
      return {
        status: "CORRUPT",
        manifestVersion: m.manifestVersion,
        dataVersion: m.dataVersion,
        contentHash: actualHash,
        generatedAt: m.generatedAt,
        data: null,
        error: `Workbook SHA-256 mismatch for ${tk}.`,
      };
    }
    return {
      status: "READY",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: actualHash,
      generatedAt: m.generatedAt,
      data: {
        buffer: buf,
        filename: `${tk}_SEEBIO_Model_${m.data.modelVersion}.xlsx`,
        path: desc.path,
      },
      error: null,
    };
  } catch (err) {
    return {
      status: "CORRUPT",
      manifestVersion: m.manifestVersion,
      dataVersion: m.dataVersion,
      contentHash: null,
      generatedAt: m.generatedAt,
      data: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function clearProductionArtifactCaches(): void {
  _manifestCache.invalidate();
  _snapshotCache.invalidate();
}
