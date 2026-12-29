import {
  ALLOWED_COLLECTIONS,
  AllowedCollection,
  generateDocId,
  isAllowedCollection,
  isValidDocId,
} from "./sheetsQuery";

export const BACKUP_FORMAT_APP = "LITERASIA";
export const BACKUP_FORMAT_VERSION = 1;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024; // 20 MB

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface BackupDocumentItem {
  id: string;
  data: Record<string, any>;
}

export type BackupCollectionsMap = Partial<
  Record<AllowedCollection, BackupDocumentItem[]>
>;

export interface LiterasiaBackupEnvelope {
  app: typeof BACKUP_FORMAT_APP;
  version: number;
  exportedAt: string;
  counts: Record<AllowedCollection, number>;
  collections: Record<AllowedCollection, BackupDocumentItem[]>;
}

export interface ParsedBackupResult {
  ok: boolean;
  format:
    | "literasia_v1"
    | "collections_map"
    | "nested_data"
    | "single_collection_array"
    | "unknown";
  exportedAt?: string;
  collections: BackupCollectionsMap;
  counts: Partial<Record<AllowedCollection, number>>;
  totalRecords: number;
  skippedKeys: string[];
  warnings: string[];
  needsTargetCollection?: boolean;
  rawArrayLength?: number;
  error?: string;
}

/**
 * Sanitizes any document ID string into a safe Spreadsheet document ID
 * matching `^[a-zA-Z0-9._-]{1,128}$`.
 */
export function normalizeRecordId(
  rawId: unknown,
  fallbackPrefix: string = "doc",
  indexHint?: number
): string {
  if (typeof rawId === "string" || typeof rawId === "number") {
    const trimmed = String(rawId).trim();
    if (trimmed && isValidDocId(trimmed)) return trimmed;
    const sanitized = String(rawId)
      .trim()
      .replace(/\s+/g, "_")
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-_.]+|[-_.]+$/g, "")
      .slice(0, 128);
    if (sanitized && isValidDocId(sanitized)) return sanitized;
  }
  const suffix = indexHint !== undefined ? `_${indexHint + 1}` : "";
  const generated = generateDocId(`${fallbackPrefix}${suffix}`);
  return generated.slice(0, 128);
}

/**
 * Converts Firestore-style timestamp objects ({ seconds, nanoseconds } or
 * { _seconds, _nanoseconds }) to ISO date strings and strips prototype-pollution keys.
 */
export function sanitizeBackupValue(value: any, depth: number = 0): any {
  if (depth > 20) return null;
  if (value === null || value === undefined) return value;
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeBackupValue(item, depth + 1));
  }

  if (typeof value === "object") {
    // Firestore Timestamp serialized form
    const sec =
      typeof value.seconds === "number"
        ? value.seconds
        : typeof value._seconds === "number"
        ? value._seconds
        : undefined;
    const nsec =
      typeof value.nanoseconds === "number"
        ? value.nanoseconds
        : typeof value._nanoseconds === "number"
        ? value._nanoseconds
        : 0;
    const keyCount = Object.keys(value).length;
    if (sec !== undefined && keyCount <= 3) {
      const ms = sec * 1000 + Math.floor(nsec / 1_000_000);
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        return d.toISOString();
      }
    }

    // Firestore REST { stringValue / integerValue / mapValue / ... } minimal unwrap
    if (typeof value.stringValue === "string" && keyCount === 1) {
      return value.stringValue;
    }
    if (typeof value.booleanValue === "boolean" && keyCount === 1) {
      return value.booleanValue;
    }
    if (
      (typeof value.integerValue === "string" ||
        typeof value.integerValue === "number") &&
      keyCount === 1
    ) {
      return Number(value.integerValue);
    }
    if (
      (typeof value.doubleValue === "string" ||
        typeof value.doubleValue === "number") &&
      keyCount === 1
    ) {
      return Number(value.doubleValue);
    }
    if (typeof value.timestampValue === "string" && keyCount === 1) {
      return value.timestampValue;
    }
    if (value.fields && typeof value.fields === "object" && keyCount <= 4) {
      return sanitizeBackupValue(value.fields, depth + 1);
    }

    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (UNSAFE_KEYS.has(k)) continue;
      out[k] = sanitizeBackupValue(v, depth + 1);
    }
    return out;
  }

  return String(value);
}

function normalizeCollectionEntries(
  collectionName: AllowedCollection,
  rawEntries: unknown,
  warnings: string[]
): BackupDocumentItem[] {
  const result: BackupDocumentItem[] = [];
  const usedIds = new Set<string>();

  const pushEntry = (rawId: unknown, rawData: any, indexHint: number) => {
    if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
      return;
    }
    const sanitizedData = sanitizeBackupValue(rawData) as Record<string, any>;
    const candidateId =
      rawId ??
      sanitizedData.id ??
      sanitizedData.username ??
      sanitizedData.assessmentId ??
      null;

    // Preserve explicit `data` wrapper when exported by our own backup format
    const docData =
      sanitizedData.data &&
      typeof sanitizedData.data === "object" &&
      !Array.isArray(sanitizedData.data) &&
      Object.keys(sanitizedData).every((k) => k === "id" || k === "data")
        ? (sanitizedData.data as Record<string, any>)
        : { ...sanitizedData };

    delete docData.id;

    let finalId = normalizeRecordId(candidateId, collectionName, indexHint);
    if (usedIds.has(finalId)) {
      finalId = normalizeRecordId(
        `${finalId.slice(0, 110)}_${indexHint + 1}`,
        collectionName,
        indexHint
      );
      warnings.push(
        `ID duplikat pada tab "${collectionName}" disesuaikan otomatis menjadi "${finalId}".`
      );
    }
    usedIds.add(finalId);
    result.push({ id: finalId, data: docData });
  };

  if (Array.isArray(rawEntries)) {
    rawEntries.forEach((item, idx) => {
      if (item && typeof item === "object") {
        pushEntry((item as any).id, item, idx);
      }
    });
  } else if (rawEntries && typeof rawEntries === "object") {
    const entries = Object.entries(rawEntries as Record<string, any>);
    entries.forEach(([key, val], idx) => {
      if (UNSAFE_KEYS.has(key)) return;
      pushEntry(key, val, idx);
    });
  }

  return result;
}

/**
 * Parses a JSON backup file into normalized LITERASIA collection items.
 * Supports:
 * - Native LITERASIA v1 backup ({ app, version, collections: { ... } })
 * - Flat collection object ({ students: [...], assessments: { ... } })
 * - Wrapped data object ({ data: { students: [...] } })
 * - Single-collection array ([{ ... }]) when fallbackCollection is provided
 */
export function parseBackupJson(
  rawText: string,
  fallbackCollection?: AllowedCollection
): ParsedBackupResult {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return {
      ok: false,
      format: "unknown",
      collections: {},
      counts: {},
      totalRecords: 0,
      skippedKeys: [],
      warnings: [],
      error: "File JSON kosong.",
    };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      format: "unknown",
      collections: {},
      counts: {},
      totalRecords: 0,
      skippedKeys: [],
      warnings: [],
      error: "Format file bukan JSON yang valid. Pastikan file tidak rusak.",
    };
  }

  const warnings: string[] = [];
  const skippedKeys: string[] = [];
  const collections: BackupCollectionsMap = {};
  const counts: Partial<Record<AllowedCollection, number>> = {};

  // Case 1: bare JSON array (single collection export)
  if (Array.isArray(parsed)) {
    if (!fallbackCollection || !isAllowedCollection(fallbackCollection)) {
      return {
        ok: false,
        format: "single_collection_array",
        collections: {},
        counts: {},
        totalRecords: 0,
        skippedKeys: [],
        warnings: [],
        needsTargetCollection: true,
        rawArrayLength: parsed.length,
        error:
          "File berisi daftar data tunggal (array). Pilih tab tujuan Spreadsheet terlebih dahulu.",
      };
    }
    const items = normalizeCollectionEntries(fallbackCollection, parsed, warnings);
    collections[fallbackCollection] = items;
    counts[fallbackCollection] = items.length;
    return {
      ok: items.length > 0,
      format: "single_collection_array",
      collections,
      counts,
      totalRecords: items.length,
      skippedKeys,
      warnings,
      error:
        items.length === 0
          ? "Tidak ada baris data objek yang valid di dalam array JSON."
          : undefined,
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      ok: false,
      format: "unknown",
      collections: {},
      counts: {},
      totalRecords: 0,
      skippedKeys: [],
      warnings: [],
      error: "Struktur JSON tidak dikenali.",
    };
  }

  // Case 2: determine root map of collections
  let format: ParsedBackupResult["format"] = "collections_map";
  let sourceMap: Record<string, any> = parsed;
  let exportedAt: string | undefined;

  if (parsed.collections && typeof parsed.collections === "object" && !Array.isArray(parsed.collections)) {
    format = parsed.app === BACKUP_FORMAT_APP ? "literasia_v1" : "collections_map";
    sourceMap = parsed.collections;
    if (typeof parsed.exportedAt === "string") exportedAt = parsed.exportedAt;
  } else if (
    parsed.data &&
    typeof parsed.data === "object" &&
    !Array.isArray(parsed.data) &&
    Object.keys(parsed.data).some((k) => isAllowedCollection(k))
  ) {
    format = "nested_data";
    sourceMap = parsed.data;
    if (typeof parsed.exportedAt === "string") exportedAt = parsed.exportedAt;
  } else {
    if (typeof parsed.exportedAt === "string") exportedAt = parsed.exportedAt;
  }

  const ignoredMetaKeys = new Set([
    "app",
    "version",
    "exportedAt",
    "counts",
    "totalRecords",
    "metadata",
  ]);

  let totalRecords = 0;
  for (const [key, value] of Object.entries(sourceMap)) {
    if (UNSAFE_KEYS.has(key) || ignoredMetaKeys.has(key)) continue;
    if (!isAllowedCollection(key)) {
      skippedKeys.push(key);
      continue;
    }
    const normalized = normalizeCollectionEntries(key, value, warnings);
    collections[key] = normalized;
    counts[key] = normalized.length;
    totalRecords += normalized.length;
  }

  if (Object.keys(collections).length === 0) {
    return {
      ok: false,
      format,
      exportedAt,
      collections: {},
      counts: {},
      totalRecords: 0,
      skippedKeys,
      warnings,
      error:
        "Tidak ditemukan nama koleksi LITERASIA (students, assessments, assessment_responses, teachers, assessment_media, numerasi_sessions, atau latihan_mandiri_submissions) di dalam file JSON.",
    };
  }

  if (skippedKeys.length > 0) {
    warnings.push(
      `Kunci lain diabaikan: ${skippedKeys.slice(0, 5).join(", ")}${
        skippedKeys.length > 5 ? "..." : ""
      }.`
    );
  }

  return {
    ok: true,
    format,
    exportedAt,
    collections,
    counts,
    totalRecords,
    skippedKeys,
    warnings,
  };
}

export function buildBackupPayload(
  collectionsMap: BackupCollectionsMap,
  nowIso: string = new Date().toISOString()
): LiterasiaBackupEnvelope {
  const collections = {} as Record<AllowedCollection, BackupDocumentItem[]>;
  const counts = {} as Record<AllowedCollection, number>;

  for (const col of ALLOWED_COLLECTIONS) {
    const items = Array.isArray(collectionsMap[col]) ? collectionsMap[col]! : [];
    collections[col] = items.map((entry) => ({
      id: entry.id,
      data: sanitizeBackupValue(entry.data) || {},
    }));
    counts[col] = collections[col].length;
  }

  return {
    app: BACKUP_FORMAT_APP,
    version: BACKUP_FORMAT_VERSION,
    exportedAt: nowIso,
    counts,
    collections,
  };
}

export function formatBackupFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
  return `literasia-backup-${stamp}.json`;
}
