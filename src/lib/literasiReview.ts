import React from "react";

export interface StudentReflectionItem {
  yang_sudah_bagus: string;
  letak_kekurangan: string;
  contoh_perbaikan: string;
  poin_penting: string;
}

export interface ContohAcuanKuadran2Item {
  label: string;
  contoh_jawaban_acuan: string;
  bukti_dari_bacaan: string;
  tips_kamu: string;
}

export interface ContohAcuanKuadran3Item {
  bagian: string;
  contoh_jawaban_acuan: string;
  bukti_dari_bacaan: string;
  tips_kamu: string;
}

export interface ContohAcuanKuadran4Item {
  kata: string;
  arti_acuan: string;
  contoh_kalimat_serupa: string;
  tips_kamu: string;
}

export interface ContohAcuanKuadran {
  kuadran2?: ContohAcuanKuadran2Item[];
  kuadran3?: ContohAcuanKuadran3Item[];
  kuadran4?: ContohAcuanKuadran4Item[];
}

export interface ReadingStudentReflection {
  kuadran1?: StudentReflectionItem;
  kuadran2?: StudentReflectionItem;
  kuadran3?: StudentReflectionItem;
  kuadran4?: StudentReflectionItem;
  contoh_acuan_kuadran?: ContohAcuanKuadran;
  pesan_penutup?: string;
  hal_utama_diingat?: string[];
}

export interface FreewritingStudentReflection {
  kesesuaian_topik?: StudentReflectionItem;
  penggunaan_kosakata?: StudentReflectionItem;
  ide_pokok_detail?: StudentReflectionItem;
  keruntutan?: StudentReflectionItem;
  ejaan_kesimpulan?: StudentReflectionItem;
  pesan_penutup?: string;
  hal_utama_diingat?: string[];
}

export function cleanText(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  return s.length > 0 ? s : fallback;
}

/**
 * Strips markdown bold markers (**) for plain formal print text when needed.
 */
export function stripEmphasisMarkers(text: string): string {
  return cleanText(text).replace(/\*\*(.+?)\*\*/g, "$1");
}

/**
 * Normalizes legacy AI review text so printable reports consistently use
 * objective formal Indonesian with "siswa" (never "kamu" or "Ananda").
 */
export function ensureFormalStudentTone(text: unknown): string {
  const raw = stripEmphasisMarkers(cleanText(text));
  if (!raw) return "";
  return raw
    .replace(/\bAnanda\b/g, "Siswa")
    .replace(/\bananda\b/g, "siswa")
    .replace(/\bKamu\b/g, "Siswa")
    .replace(/\bkamu\b/g, "siswa")
    .replace(/\bJawabanmu\b/g, "Jawaban siswa")
    .replace(/\bjawabanmu\b/g, "jawaban siswa")
    .replace(/\bTulisanmu\b/g, "Tulisan siswa")
    .replace(/\btulisanmu\b/g, "tulisan siswa")
    .replace(/\bParagrafmu\b/g, "Paragraf siswa")
    .replace(/\bparagrafmu\b/g, "paragraf siswa")
    .replace(/\bKerangkamu\b/g, "Kerangka siswa")
    .replace(/\bkerangkamu\b/g, "kerangka siswa");
}

/**
 * Fallback adapter for older Firestore records saved before `refleksi_siswa` existed.
 * Keeps student-facing tone warm using "kamu" and softens heavy academic words.
 */
export function adaptLegacyTextForStudent(text: unknown): string {
  const raw = cleanText(text);
  if (!raw) return "";
  return raw
    .replace(/\bPeserta didik\b/g, "Kamu")
    .replace(/\bpeserta didik\b/g, "kamu")
    .replace(/\bSiswa\b/g, "Kamu")
    .replace(/\bsiswa\b/g, "kamu")
    .replace(/\bAnanda\b/g, "Kamu")
    .replace(/\bananda\b/g, "kamu")
    .replace(/\bimplementasi\b/gi, "penerapan")
    .replace(/\bkontekstual\b/gi, "sesuai isi bacaan")
    .replace(/\bkoherensi\b/gi, "keruntutan kalimat")
    .replace(/\bkohesi\b/gi, "keterhubungan kalimat")
    .replace(/\belaborasi\b/gi, "penjelasan lebih lengkap")
    .replace(/\bkomprehensif\b/gi, "lengkap")
    .replace(/\bsignifikan\b/gi, "cukup besar")
    .replace(/\beksplisit\b/gi, "tertulis langsung")
    .replace(/\bimplisit\b/gi, "tersirat");
}

export type HighlightTone =
  | "emerald"
  | "amber"
  | "sky"
  | "violet"
  | "teal"
  | "rose"
  | "indigo"
  | "slate";

const HIGHLIGHT_CLASSES: Record<HighlightTone, string> = {
  emerald: "bg-emerald-200/80 text-emerald-950 font-bold px-1 py-0.5 rounded",
  amber: "bg-amber-200/85 text-amber-950 font-bold px-1 py-0.5 rounded",
  sky: "bg-sky-200/80 text-sky-950 font-bold px-1 py-0.5 rounded",
  violet: "bg-violet-200/80 text-violet-950 font-bold px-1 py-0.5 rounded",
  teal: "bg-teal-200/80 text-teal-950 font-bold px-1 py-0.5 rounded",
  rose: "bg-rose-200/80 text-rose-950 font-bold px-1 py-0.5 rounded",
  indigo: "bg-indigo-200/80 text-indigo-950 font-bold px-1 py-0.5 rounded",
  slate: "bg-slate-200/80 text-slate-900 font-bold px-1 py-0.5 rounded",
};

/**
 * Safely renders inline **emphasized** segments as colored highlight spans
 * for elementary student reflection readability (zero raw HTML injection).
 */
export function renderHighlightedText(
  text: string,
  tone: HighlightTone = "amber"
): React.ReactNode {
  const cleaned = cleanText(text);
  if (!cleaned) return null;

  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    const match = part.match(/^\*\*(.+)\*\*$/);
    if (match) {
      return React.createElement(
        "mark",
        { key: idx, className: HIGHLIGHT_CLASSES[tone] },
        match[1]
      );
    }
    return React.createElement(React.Fragment, { key: idx }, part);
  });
}

export function normalizeReflectionItem(
  raw: any
): StudentReflectionItem | null {
  if (!raw || typeof raw !== "object") return null;
  const yang_sudah_bagus = cleanText(raw.yang_sudah_bagus);
  const letak_kekurangan = cleanText(raw.letak_kekurangan);
  const contoh_perbaikan = cleanText(raw.contoh_perbaikan);
  const poin_penting = cleanText(raw.poin_penting);

  if (
    !yang_sudah_bagus &&
    !letak_kekurangan &&
    !contoh_perbaikan &&
    !poin_penting
  ) {
    return null;
  }

  return {
    yang_sudah_bagus,
    letak_kekurangan,
    contoh_perbaikan,
    poin_penting,
  };
}
