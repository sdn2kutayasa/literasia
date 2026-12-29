import { doc, getDoc } from "./sheetsDb";
import { db } from "../firebase";

export interface AssessmentMediaRecord {
  assessmentId: string;
  teacherId?: string;
  imageUrl: string;
  caption?: string;
  alt?: string;
  updatedAt?: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const ASSESSMENT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MEDIA_TTL_MS = 30 * 60 * 1000; // 30 minutes

const assessmentCache = new Map<string, CacheEntry<any | null>>();
const mediaCache = new Map<string, CacheEntry<AssessmentMediaRecord | null>>();

/**
 * Fetches an assessment document by ID with short-lived in-memory caching so
 * navigating between student/teacher literacy views avoids redundant reads.
 */
export async function getCachedAssessment(
  assessmentId: string
): Promise<any | null> {
  if (!assessmentId) return null;
  const now = Date.now();
  const cached = assessmentCache.get(assessmentId);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const snap = await getDoc(doc(db, "assessments", assessmentId));
  const value = snap.exists() ? { id: snap.id, ...snap.data() } : null;
  assessmentCache.set(assessmentId, {
    value,
    expiresAt: now + ASSESSMENT_TTL_MS,
  });
  return value;
}

export function primeAssessmentCache(assessment: any) {
  if (!assessment?.id) return;
  assessmentCache.set(assessment.id, {
    value: assessment,
    expiresAt: Date.now() + ASSESSMENT_TTL_MS,
  });
}

/**
 * Fetches isolated illustration media from `assessment_media/{assessmentId}`
 * with in-memory caching keyed by assessmentId + version timestamp.
 */
export async function getCachedAssessmentMedia(
  assessmentId: string,
  versionKey?: string | number
): Promise<AssessmentMediaRecord | null> {
  if (!assessmentId) return null;
  const cacheKey = `${assessmentId}:${versionKey ?? "latest"}`;
  const now = Date.now();
  const cached = mediaCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const snap = await getDoc(doc(db, "assessment_media", assessmentId));
  const value = snap.exists()
    ? ({
        assessmentId: snap.id,
        ...(snap.data() as Omit<AssessmentMediaRecord, "assessmentId">),
      } as AssessmentMediaRecord)
    : null;

  mediaCache.set(cacheKey, {
    value,
    expiresAt: now + MEDIA_TTL_MS,
  });
  return value;
}

export function setCachedAssessmentMedia(
  assessmentId: string,
  media: AssessmentMediaRecord | null,
  versionKey?: string | number
) {
  if (!assessmentId) return;
  for (const key of Array.from(mediaCache.keys())) {
    if (key.startsWith(`${assessmentId}:`)) {
      mediaCache.delete(key);
    }
  }
  const cacheKey = `${assessmentId}:${versionKey ?? "latest"}`;
  mediaCache.set(cacheKey, {
    value: media,
    expiresAt: Date.now() + MEDIA_TTL_MS,
  });
}

export function isQuotaExceededError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
      ? err
      : String((err as any)?.message || err || "");
  const code = String((err as any)?.code || "").toLowerCase();
  const lower = msg.toLowerCase();
  return (
    code === "resource-exhausted" ||
    lower.includes("quota limit exceeded") ||
    lower.includes("quota exceeded") ||
    lower.includes("resource-exhausted")
  );
}

export function formatFirestoreErrorForUser(
  err: unknown,
  fallbackMessage: string
): string {
  const code = String((err as any)?.code || "");
  if (code === "sheets-not-configured") {
    return "Database Google Spreadsheet belum dihubungkan. Buka menu Database Spreadsheet di Portal Guru untuk memasukkan URL Web App Apps Script.";
  }
  if (isQuotaExceededError(err)) {
    return "Batas kuota layanan database sementara penuh. Mohon tunggu beberapa saat lalu coba lagi.";
  }
  const msg = err instanceof Error ? err.message : "";
  return msg ? `${fallbackMessage} (${msg})` : fallbackMessage;
}
