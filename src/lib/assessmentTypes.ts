export type NormalizedAssessmentKind = "reading" | "reading_pdf" | "freewriting";

export function normalizeAssessmentType(type?: string | null): NormalizedAssessmentKind {
  if (type === "freewriting") return "freewriting";
  if (type === "reading_pdf") return "reading_pdf";
  return "reading";
}

export function isFreewritingType(type?: string | null): boolean {
  return type === "freewriting";
}

export function isPdfReadingType(type?: string | null): boolean {
  return type === "reading_pdf";
}

export function isReadingLikeType(type?: string | null): boolean {
  return type !== "freewriting";
}

export function getAssessmentTypeLabel(type?: string | null): string {
  if (type === "freewriting") return "Menulis Bebas";
  if (type === "reading_pdf") return "Membaca & Menjawab (PDF)";
  if (type === "reading" || type === "membaca" || !type) {
    return "Membaca & Menjawab";
  }
  return type;
}

export function getAssessmentTypeShortLabel(type?: string | null): string {
  if (type === "freewriting") return "Menulis Bebas";
  if (type === "reading_pdf") return "Membaca (PDF)";
  return "Membaca";
}
