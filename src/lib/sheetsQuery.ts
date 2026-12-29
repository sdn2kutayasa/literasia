export const ALLOWED_COLLECTIONS = [
  "teachers",
  "students",
  "assessments",
  "assessment_media",
  "assessment_responses",
  "numerasi_sessions",
  "latihan_mandiri_submissions",
] as const;

export type AllowedCollection = (typeof ALLOWED_COLLECTIONS)[number];

export type FilterOp =
  | "=="
  | "!="
  | "<"
  | "<="
  | ">"
  | ">="
  | "in"
  | "array-contains";

export const ALLOWED_FILTER_OPS: readonly FilterOp[] = [
  "==",
  "!=",
  "<",
  "<=",
  ">",
  ">=",
  "in",
  "array-contains",
];

export interface QueryFilter {
  field: string;
  op: FilterOp;
  value: unknown;
}

export interface QueryOrder {
  field: string;
  direction: "asc" | "desc";
}

export interface SheetRecord {
  id: string;
  [key: string]: any;
}

export const CHUNK_SIZE = 45000;

export const COLLECTION_SUMMARY_FIELDS: Record<AllowedCollection, string[]> = {
  teachers: ["name", "email", "lastLogin"],
  students: ["teacherId", "nisn", "nis", "namaLengkap", "kelas", "username", "fase"],
  assessments: ["teacherId", "title", "type", "token", "isActive", "createdAt"],
  assessment_media: ["assessmentId", "teacherId", "caption", "updatedAt"],
  assessment_responses: [
    "assessmentId",
    "studentId",
    "teacherId",
    "studentName",
    "status",
    "submittedAt",
  ],
  numerasi_sessions: [
    "studentId",
    "teacherId",
    "studentName",
    "studentClass",
    "operation",
    "level",
    "score",
    "accuracy",
    "completedAt",
  ],
  latihan_mandiri_submissions: [
    "studentId",
    "teacherId",
    "studentName",
    "studentClass",
    "activityType",
    "topic",
    "title",
    "score",
    "dateKey",
    "submittedAt",
  ],
};

export const COLLECTION_LABELS: Record<AllowedCollection, string> = {
  teachers: "Data Guru",
  students: "Data Siswa",
  assessments: "Asesmen Literasi",
  assessment_media: "Media & Ilustrasi",
  assessment_responses: "Jawaban Asesmen",
  numerasi_sessions: "Sesi Numerasi",
  latihan_mandiri_submissions: "Latihan Mandiri",
};

export function isAllowedCollection(name: unknown): name is AllowedCollection {
  return (
    typeof name === "string" &&
    (ALLOWED_COLLECTIONS as readonly string[]).includes(name)
  );
}

export function isValidDocId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= 128 &&
    /^[a-zA-Z0-9._-]+$/.test(id)
  );
}

export function isValidFilterOp(op: unknown): op is FilterOp {
  return (
    typeof op === "string" &&
    (ALLOWED_FILTER_OPS as readonly string[]).includes(op)
  );
}

/**
 * Strictly validates that an outbound webhook URL points to a deployed
 * Google Apps Script Web App on script.google.com (prevents SSRF).
 */
export function isValidAppsScriptUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname !== "script.google.com") return false;
    if (!/^\/macros\/s\/[a-zA-Z0-9_-]+\/exec\/?$/.test(parsed.pathname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Splits a JSON string into chunks safely below Google Sheets' 50,000-character cell limit.
 */
export function splitPayloadChunks(
  jsonText: string,
  chunkSize: number = CHUNK_SIZE
): string[] {
  if (!jsonText) return [""];
  if (jsonText.length <= chunkSize) return [jsonText];
  const chunks: string[] = [];
  for (let i = 0; i < jsonText.length; i += chunkSize) {
    chunks.push(jsonText.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Reassembles chunked JSON strings back into a parsed object.
 */
export function joinPayloadChunks(chunks: Array<string | null | undefined>): any {
  const joined = chunks.map((part) => (part == null ? "" : String(part))).join("");
  if (!joined.trim()) return {};
  return JSON.parse(joined);
}

/**
 * Reads nested fields using dot notation (e.g. "analysis.rata_rata").
 */
export function getNestedValue(obj: any, fieldPath: string): any {
  if (!obj || typeof obj !== "object" || !fieldPath) return undefined;
  const parts = fieldPath.split(".");
  let current: any = obj;
  for (const part of parts) {
    if (current == null || typeof current !== "object") return undefined;
    current = current[part];
  }
  return current;
}

export function compareValues(a: any, b: any): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

export function matchesFilter(doc: SheetRecord, filter: QueryFilter): boolean {
  const actual = filter.field === "__name__" ? doc.id : getNestedValue(doc, filter.field);
  const expected = filter.value;

  switch (filter.op) {
    case "==":
      return actual === expected;
    case "!=":
      return actual !== expected;
    case "<":
      return actual !== undefined && compareValues(actual, expected) < 0;
    case "<=":
      return actual !== undefined && compareValues(actual, expected) <= 0;
    case ">":
      return actual !== undefined && compareValues(actual, expected) > 0;
    case ">=":
      return actual !== undefined && compareValues(actual, expected) >= 0;
    case "in":
      return Array.isArray(expected) && expected.includes(actual);
    case "array-contains":
      return Array.isArray(actual) && actual.includes(expected);
    default:
      return false;
  }
}

export function applyQueryToRecords(
  records: SheetRecord[],
  options: {
    filters?: QueryFilter[];
    orders?: QueryOrder[];
    limitCount?: number;
  } = {}
): SheetRecord[] {
  let result = Array.isArray(records) ? [...records] : [];

  if (options.filters && options.filters.length > 0) {
    result = result.filter((doc) =>
      options.filters!.every((f) => matchesFilter(doc, f))
    );
  }

  if (options.orders && options.orders.length > 0) {
    result.sort((a, b) => {
      for (const ord of options.orders!) {
        const av = ord.field === "__name__" ? a.id : getNestedValue(a, ord.field);
        const bv = ord.field === "__name__" ? b.id : getNestedValue(b, ord.field);
        const cmp = compareValues(av, bv);
        if (cmp !== 0) return ord.direction === "desc" ? -cmp : cmp;
      }
      return 0;
    });
  }

  if (
    typeof options.limitCount === "number" &&
    Number.isFinite(options.limitCount) &&
    options.limitCount >= 0
  ) {
    result = result.slice(0, Math.floor(options.limitCount));
  }

  return result;
}

/**
 * Performs a deep-ish Firestore-style patch merge (supports dot-notation keys like "a.b").
 */
export function applyUpdatePatch(
  existing: SheetRecord,
  patch: Record<string, any>
): SheetRecord {
  const next: SheetRecord = { ...existing };
  for (const [key, value] of Object.entries(patch || {})) {
    if (key === "id") continue;
    if (key.includes(".")) {
      const parts = key.split(".");
      let cursor: any = next;
      for (let i = 0; i < parts.length - 1; i++) {
        const segment = parts[i];
        const prev = cursor[segment];
        cursor[segment] =
          prev && typeof prev === "object" && !Array.isArray(prev)
            ? { ...prev }
            : {};
        cursor = cursor[segment];
      }
      cursor[parts[parts.length - 1]] = value;
    } else {
      next[key] = value;
    }
  }
  return next;
}

export function normalizeFilters(raw: unknown): QueryFilter[] {
  if (!Array.isArray(raw)) return [];
  const valid: QueryFilter[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as any).field === "string" &&
      (item as any).field.length > 0 &&
      (item as any).field.length <= 128 &&
      isValidFilterOp((item as any).op)
    ) {
      valid.push({
        field: (item as any).field,
        op: (item as any).op,
        value: (item as any).value,
      });
    }
  }
  return valid;
}

export function normalizeOrders(raw: unknown): QueryOrder[] {
  if (!Array.isArray(raw)) return [];
  const valid: QueryOrder[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as any).field === "string" &&
      (item as any).field.length > 0 &&
      (item as any).field.length <= 128
    ) {
      valid.push({
        field: (item as any).field,
        direction: (item as any).direction === "desc" ? "desc" : "asc",
      });
    }
  }
  return valid;
}

export function generateDocId(prefix: string = "doc"): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  const safePrefix = prefix.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6) || "doc";
  return `${safePrefix}_${ts}_${rand}`;
}
