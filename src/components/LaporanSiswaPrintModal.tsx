import React, { useState, useMemo } from "react";
import {
  Printer,
  X,
  Star,
  BookOpen,
  PenTool,
  Award,
  CheckCircle2,
  Lightbulb,
  Heart,
  Calendar,
  FileText,
  Sparkles,
  MessageSquare,
  BookMarked,
} from "lucide-react";
import LogoImage from "../assets/images/regenerated_image_1783954963873.png";
import {
  getAssessmentTypeLabel,
  isPdfReadingType,
} from "../lib/assessmentTypes";
import { ensureFormalStudentTone } from "../lib/literasiReview";

export interface StudentInfo {
  id: string;
  namaLengkap: string;
  namaPanggilan?: string;
  nisn?: string;
  nis?: string;
  kelas?: string;
  fase?: string;
  semester?: string;
  tahunAjaran?: string;
}

interface LaporanSiswaPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: StudentInfo;
  responses: any[];
  assessmentsMap: Record<string, any>;
  teacherName: string;
  initialResponseId?: string;
}

export function safeString(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  return s.length > 0 ? s : fallback;
}

export function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => safeString(item))
      .filter((item) => item.length > 0);
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return [];
}

export function safeFormatDate(
  dateStr: unknown,
  options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "long",
    year: "numeric",
  }
): string {
  if (!dateStr) return "-";
  const d = new Date(String(dateStr));
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", options);
}

export function getAssessmentTitle(assessment: any): string {
  if (!assessment) return "Asesmen Literasi";
  return (
    safeString(assessment.title) ||
    safeString(assessment.content?.judul) ||
    safeString(assessment.topic) ||
    "Asesmen Literasi"
  );
}

export function getResponseScore(response: any, assessment: any): number | null {
  if (!response?.analysis) return null;
  const raw =
    assessment?.type === "freewriting"
      ? response.analysis.nilai_akhir
      : response.analysis.rata_rata;
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? Number(num.toFixed(1)) : null;
}

export function getCategoryInfo(score: number | null) {
  if (score === null) {
    return {
      label: "Menunggu Penilaian",
      cheer: "Jawaban siswa telah diterima dan menunggu penilaian guru.",
      stars: 0,
      bg: "bg-slate-100",
      text: "text-slate-700",
      border: "border-slate-200",
      accent: "#64748b",
    };
  }
  if (score >= 9) {
    return {
      label: "Sangat Baik",
      cheer: "Capaian literasi siswa berada pada kategori sangat baik.",
      stars: 5,
      bg: "bg-emerald-100",
      text: "text-emerald-800",
      border: "border-emerald-300",
      accent: "#059669",
    };
  }
  if (score >= 7) {
    return {
      label: "Baik",
      cheer: "Capaian literasi siswa berada pada kategori baik.",
      stars: 4,
      bg: "bg-sky-100",
      text: "text-sky-800",
      border: "border-sky-300",
      accent: "#0284c7",
    };
  }
  if (score >= 5) {
    return {
      label: "Cukup",
      cheer: "Capaian literasi siswa cukup dan masih perlu penguatan terarah.",
      stars: 3,
      bg: "bg-amber-100",
      text: "text-amber-800",
      border: "border-amber-300",
      accent: "#d97706",
    };
  }
  if (score >= 3) {
    return {
      label: "Perlu Bimbingan",
      cheer: "Siswa memerlukan bimbingan terarah dalam memahami dan menulis teks.",
      stars: 2,
      bg: "bg-orange-100",
      text: "text-orange-800",
      border: "border-orange-300",
      accent: "#ea580c",
    };
  }
  return {
    label: "Perlu Pendampingan",
    cheer: "Siswa memerlukan pendampingan intensif dalam kegiatan literasi.",
    stars: 1,
    bg: "bg-rose-100",
    text: "text-rose-800",
    border: "border-rose-300",
    accent: "#e11d48",
  };
}

// Safely render sentences containing <u>word</u> without dangerouslySetInnerHTML
function renderSentenceWithUnderline(sentence: string) {
  const parts = safeString(sentence).split(/(<u>.*?<\/u>)/gi);
  return parts.map((part, index) => {
    const match = part.match(/^<u>(.*?)<\/u>$/i);
    if (match) {
      return (
        <span
          key={index}
          className="underline decoration-2 decoration-violet-500 font-bold text-violet-900"
        >
          {match[1]}
        </span>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

export default function LaporanSiswaPrintModal({
  isOpen,
  onClose,
  student,
  responses,
  assessmentsMap,
  teacherName,
  initialResponseId,
}: LaporanSiswaPrintModalProps) {
  const [scope, setScope] = useState<
    "all" | "reading" | "reading_pdf" | "freewriting" | "single"
  >("all");
  const [includePassage, setIncludePassage] = useState(true);
  const [includeAnswers, setIncludeAnswers] = useState(true);
  const [teacherNote, setTeacherNote] = useState("");

  const filteredResponses = useMemo(() => {
    const sorted = [...responses].sort(
      (a, b) =>
        new Date(b.submittedAt || 0).getTime() -
        new Date(a.submittedAt || 0).getTime()
    );
    if (scope === "single" && initialResponseId) {
      return sorted.filter((r) => r.id === initialResponseId);
    }
    if (scope === "reading") {
      return sorted.filter((r) => {
        const t = assessmentsMap[r.assessmentId]?.type;
        return t !== "freewriting" && t !== "reading_pdf";
      });
    }
    if (scope === "reading_pdf") {
      return sorted.filter(
        (r) => assessmentsMap[r.assessmentId]?.type === "reading_pdf"
      );
    }
    if (scope === "freewriting") {
      return sorted.filter(
        (r) => assessmentsMap[r.assessmentId]?.type === "freewriting"
      );
    }
    return sorted;
  }, [responses, scope, initialResponseId, assessmentsMap]);

  const summary = useMemo(() => {
    const readingList: any[] = [];
    const writingList: any[] = [];
    const allScores: number[] = [];

    filteredResponses.forEach((r) => {
      const a = assessmentsMap[r.assessmentId];
      const sc = getResponseScore(r, a);
      if (sc !== null) allScores.push(sc);
      if (a?.type === "freewriting") {
        writingList.push(r);
      } else {
        readingList.push(r);
      }
    });

    const avgScore =
      allScores.length > 0
        ? Number(
            (allScores.reduce((acc, s) => acc + s, 0) / allScores.length).toFixed(
              1
            )
          )
        : null;

    const gradedReading = readingList.filter((r) => r.analysis);
    const readingAverages =
      gradedReading.length > 0
        ? {
            k1: Number(
              (
                gradedReading.reduce(
                  (s, r) => s + (Number(r.analysis.skor_kuadran1) || 0),
                  0
                ) / gradedReading.length
              ).toFixed(1)
            ),
            k2: Number(
              (
                gradedReading.reduce(
                  (s, r) => s + (Number(r.analysis.skor_kuadran2) || 0),
                  0
                ) / gradedReading.length
              ).toFixed(1)
            ),
            k3: Number(
              (
                gradedReading.reduce(
                  (s, r) => s + (Number(r.analysis.skor_kuadran3) || 0),
                  0
                ) / gradedReading.length
              ).toFixed(1)
            ),
            k4: Number(
              (
                gradedReading.reduce(
                  (s, r) => s + (Number(r.analysis.skor_kuadran4) || 0),
                  0
                ) / gradedReading.length
              ).toFixed(1)
            ),
          }
        : null;

    const gradedWriting = writingList.filter((r) => r.analysis?.rincian);
    const writingAverages =
      gradedWriting.length > 0
        ? {
            topik: Number(
              (
                gradedWriting.reduce(
                  (s, r) =>
                    s + (Number(r.analysis.rincian?.kesesuaian_topik) || 0),
                  0
                ) / gradedWriting.length
              ).toFixed(1)
            ),
            kosakata: Number(
              (
                gradedWriting.reduce(
                  (s, r) =>
                    s + (Number(r.analysis.rincian?.penggunaan_kosakata) || 0),
                  0
                ) / gradedWriting.length
              ).toFixed(1)
            ),
            ide: Number(
              (
                gradedWriting.reduce(
                  (s, r) =>
                    s + (Number(r.analysis.rincian?.ide_pokok_detail) || 0),
                  0
                ) / gradedWriting.length
              ).toFixed(1)
            ),
            keruntutan: Number(
              (
                gradedWriting.reduce(
                  (s, r) => s + (Number(r.analysis.rincian?.keruntutan) || 0),
                  0
                ) / gradedWriting.length
              ).toFixed(1)
            ),
            ejaan: Number(
              (
                gradedWriting.reduce(
                  (s, r) =>
                    s + (Number(r.analysis.rincian?.ejaan_kesimpulan) || 0),
                  0
                ) / gradedWriting.length
              ).toFixed(1)
            ),
          }
        : null;

    return {
      total: filteredResponses.length,
      gradedCount: allScores.length,
      readingCount: readingList.length,
      writingCount: writingList.length,
      avgScore,
      readingAverages,
      writingAverages,
    };
  }, [filteredResponses, assessmentsMap]);

  if (!isOpen) return null;

  const overallCat = getCategoryInfo(summary.avgScore);
  const printDate = new Date().toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const displayName =
    safeString(student.namaLengkap) ||
    safeString(student.namaPanggilan) ||
    "Siswa";

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 overflow-y-auto p-4 md:p-8 print:static print:inset-auto print:bg-white print:p-0 print:overflow-visible print:backdrop-blur-none">
      {/* Control Toolbar (Hidden on Print) */}
      <div className="max-w-[860px] mx-auto mb-5 bg-white rounded-2xl border border-slate-200 shadow-lg p-4 md:p-5 flex flex-col gap-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-800 flex items-center gap-2">
              <Printer size={20} className="text-sky-600" />
              Pratinjau & Cetak Laporan Anak
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Atur isi laporan sebelum mencetak atau menyimpan sebagai PDF untuk
              orang tua & siswa.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-2 bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm px-5 py-2.5 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0"
            >
              <Printer size={16} />
              Cetak / Simpan PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <X size={16} />
              Tutup
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                scope === "all"
                  ? "bg-white text-sky-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Semua Asesmen ({responses.length})
            </button>
            {initialResponseId && (
              <button
                type="button"
                onClick={() => setScope("single")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  scope === "single"
                    ? "bg-white text-sky-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Hanya Asesmen Ini
              </button>
            )}
            <button
              type="button"
              onClick={() => setScope("reading")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                scope === "reading"
                  ? "bg-white text-sky-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Membaca & Menjawab
            </button>
            <button
              type="button"
              onClick={() => setScope("reading_pdf")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                scope === "reading_pdf"
                  ? "bg-white text-amber-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Membaca (PDF)
            </button>
            <button
              type="button"
              onClick={() => setScope("freewriting")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                scope === "freewriting"
                  ? "bg-white text-sky-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Menulis Bebas
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePassage}
                onChange={(e) => setIncludePassage(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              Sertakan Bacaan / Paragraf Diujikan
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeAnswers}
                onChange={(e) => setIncludeAnswers(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              Sertakan Jawaban Siswa
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1.5">
            Catatan Tambahan Guru untuk Siswa & Orang Tua (Opsional)
          </label>
          <textarea
            rows={2}
            value={teacherNote}
            onChange={(e) => setTeacherNote(e.target.value)}
            placeholder="Contoh: Siswa menunjukkan ketekunan yang baik saat membaca teks. Disarankan rutin berlatih menyusun paragraf di rumah."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:bg-white transition-colors resize-none"
          />
        </div>
      </div>

      {/* Printable Report Sheet */}
      <article className="max-w-[860px] mx-auto bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 print:max-w-none print:shadow-none print:rounded-none print:border-0">
        {/* 1. Colorful Header Banner */}
        <div className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-6 md:p-8 print:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white p-1.5 shadow-md shrink-0 overflow-hidden">
                <img
                  src={LogoImage}
                  alt="Logo LITERASIA"
                  className="w-full h-full object-cover rounded-xl"
                />
              </div>
              <div>
                <p className="text-xs font-bold tracking-wider text-sky-100">
                  LITERASIA · PORTAL ASESMEN LITERASI
                </p>
                <h1 className="font-display text-2xl md:text-3xl font-extrabold tracking-tight text-white leading-tight mt-0.5">
                  Laporan Perkembangan Literasi Siswa
                </h1>
                <p className="text-sm text-sky-100 font-medium mt-0.5">
                  Laporan Evaluasi Objektif Hasil Belajar Literasi Siswa
                </p>
              </div>
            </div>

            <div className="bg-amber-300 text-slate-900 rounded-2xl px-4 py-3 shadow-sm shrink-0 text-left sm:text-right">
              <p className="text-[11px] font-bold text-amber-950/80">
                Tanggal Laporan
              </p>
              <p className="text-sm font-extrabold">{printDate}</p>
              <p className="text-xs font-bold text-amber-950/80 mt-0.5">
                Kelas {safeString(student.kelas, "6")} · Fase{" "}
                {safeString(student.fase, "C")}
              </p>
            </div>
          </div>
        </div>

        {/* Rainbow Decorative Stripe */}
        <div className="h-2 w-full bg-gradient-to-r from-amber-400 via-rose-400 via-50% to-emerald-400" />

        <div className="p-6 md:p-8 print:p-6 flex flex-col gap-6">
          {/* 2. Student Identity & Achievement Banner */}
          <section className="grid grid-cols-1 md:grid-cols-12 gap-4 print-avoid-break">
            {/* Identity Card */}
            <div className="md:col-span-7 bg-amber-50 border-2 border-amber-200 rounded-2xl p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-400 text-amber-950 font-display font-extrabold text-xl flex items-center justify-center shadow-sm shrink-0">
                  {displayName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-xs font-bold text-amber-800">
                    Identitas Peserta Didik
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-slate-900 leading-tight">
                    {displayName}
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-3 border-t border-amber-200/80 text-xs">
                <div>
                  <span className="text-amber-900/70 font-semibold block">
                    Nama Panggilan
                  </span>
                  <span className="font-bold text-slate-800 text-sm">
                    {safeString(student.namaPanggilan, "-")}
                  </span>
                </div>
                <div>
                  <span className="text-amber-900/70 font-semibold block">
                    NISN / ID Siswa
                  </span>
                  <span className="font-bold text-slate-800 text-sm font-mono tabular-nums">
                    {safeString(student.nisn) || safeString(student.id, "-")}
                  </span>
                </div>
                <div>
                  <span className="text-amber-900/70 font-semibold block">
                    Kelas / Fase
                  </span>
                  <span className="font-bold text-slate-800 text-sm">
                    Kelas {safeString(student.kelas, "6")} · Fase{" "}
                    {safeString(student.fase, "C")}
                  </span>
                </div>
                <div>
                  <span className="text-amber-900/70 font-semibold block">
                    Semester / Tahun Ajaran
                  </span>
                  <span className="font-bold text-slate-800 text-sm">
                    Sem {safeString(student.semester, "1")} ·{" "}
                    {safeString(student.tahunAjaran, "-")}
                  </span>
                </div>
              </div>
            </div>

            {/* Star Achievement Card */}
            <div className="md:col-span-5 bg-gradient-to-br from-violet-50 to-fuchsia-50 border-2 border-violet-200 rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-2">
              <div className="w-11 h-11 rounded-2xl bg-violet-600 text-white flex items-center justify-center shadow-sm">
                <Award size={24} />
              </div>
              <p className="text-xs font-bold text-violet-700">
                Capaian Literasi Siswa
              </p>
              <div className="flex items-center gap-1 my-0.5">
                {[1, 2, 3, 4, 5].map((starIdx) => (
                  <Star
                    key={starIdx}
                    size={22}
                    className={
                      starIdx <= overallCat.stars
                        ? "text-amber-400 fill-amber-400"
                        : "text-slate-300"
                    }
                  />
                ))}
              </div>
              <p className="font-display text-lg font-extrabold text-violet-950 leading-snug">
                {overallCat.cheer}
              </p>
              <p className="text-xs font-bold text-violet-700">
                Predikat: {overallCat.label}
              </p>
            </div>
          </section>

          {/* 3. Colorful KPI Summary Strip */}
          <section className="grid grid-cols-3 gap-3 md:gap-4 print-avoid-break">
            <div className="bg-sky-50 border-2 border-sky-200 rounded-2xl p-4 text-center">
              <p className="text-xs font-bold text-sky-700">Total Asesmen</p>
              <p className="font-display text-3xl font-extrabold text-sky-900 tabular-nums mt-1">
                {summary.total}
              </p>
              <p className="text-[11px] font-semibold text-sky-700/80 mt-0.5">
                {summary.readingCount} Membaca · {summary.writingCount} Menulis
              </p>
            </div>

            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4 text-center">
              <p className="text-xs font-bold text-emerald-700">
                Rata-Rata Nilai
              </p>
              <p className="font-display text-3xl font-extrabold text-emerald-900 tabular-nums mt-1">
                {summary.avgScore !== null ? `${summary.avgScore}` : "-"}
                <span className="text-base font-bold text-emerald-700/70">
                  /10
                </span>
              </p>
              <p className="text-[11px] font-semibold text-emerald-700/80 mt-0.5">
                Dari {summary.gradedCount} asesmen dinilai
              </p>
            </div>

            <div className="bg-rose-50 border-2 border-rose-200 rounded-2xl p-4 text-center">
              <p className="text-xs font-bold text-rose-700">Kategori Umum</p>
              <p className="font-display text-xl md:text-2xl font-extrabold text-rose-900 mt-1.5 leading-tight">
                {overallCat.label}
              </p>
              <p className="text-[11px] font-semibold text-rose-700/80 mt-1">
                Skala Penilaian 0–10
              </p>
            </div>
          </section>

          {/* 4. Visual Skill Bars (Reading & Free Writing Averages) */}
          {(summary.readingAverages || summary.writingAverages) && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4 print-avoid-break">
              {summary.readingAverages && (
                <div className="bg-sky-50/70 border-2 border-sky-200 rounded-2xl p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2 border-b border-sky-200 pb-2.5">
                    <BookOpen size={18} className="text-sky-600" />
                    <h3 className="font-display font-bold text-sky-950 text-base">
                      Peta Kemampuan Membaca
                    </h3>
                  </div>
                  {[
                    {
                      label: "Pemahaman Literal",
                      val: summary.readingAverages.k1,
                      max: 10,
                      bar: "bg-sky-500",
                    },
                    {
                      label: "Inferensi & Penalaran",
                      val: summary.readingAverages.k2,
                      max: 10,
                      bar: "bg-emerald-500",
                    },
                    {
                      label: "Analisis Struktur Teks",
                      val: summary.readingAverages.k3,
                      max: 10,
                      bar: "bg-amber-500",
                    },
                    {
                      label: "Kosakata & Konteks",
                      val: summary.readingAverages.k4,
                      max: 10,
                      bar: "bg-violet-500",
                    },
                  ].map((item) => (
                    <div key={item.label} className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs font-bold text-slate-700">
                        <span>{item.label}</span>
                        <span className="tabular-nums text-slate-900">
                          {item.val} / {item.max}
                        </span>
                      </div>
                      <div className="h-3 w-full bg-white rounded-full overflow-hidden border border-sky-200/80">
                        <div
                          className={`h-full rounded-full ${item.bar}`}
                          style={{
                            width: `${Math.min(100, (item.val / item.max) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {summary.writingAverages && (
                <div className="bg-fuchsia-50/70 border-2 border-fuchsia-200 rounded-2xl p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2 border-b border-fuchsia-200 pb-2.5">
                    <PenTool size={18} className="text-fuchsia-600" />
                    <h3 className="font-display font-bold text-fuchsia-950 text-base">
                      Peta Kemampuan Menulis Bebas
                    </h3>
                  </div>
                  {[
                    {
                      label: "Kesesuaian Topik",
                      val: summary.writingAverages.topik,
                      max: 2,
                      bar: "bg-sky-500",
                    },
                    {
                      label: "Penggunaan Kosa Kata",
                      val: summary.writingAverages.kosakata,
                      max: 2,
                      bar: "bg-emerald-500",
                    },
                    {
                      label: "Ide Pokok & Detail",
                      val: summary.writingAverages.ide,
                      max: 2,
                      bar: "bg-violet-500",
                    },
                    {
                      label: "Keruntutan Paragraf",
                      val: summary.writingAverages.keruntutan,
                      max: 2,
                      bar: "bg-amber-500",
                    },
                    {
                      label: "Ejaan & Kesimpulan",
                      val: summary.writingAverages.ejaan,
                      max: 2,
                      bar: "bg-rose-500",
                    },
                  ].map((item) => (
                    <div key={item.label} className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs font-bold text-slate-700">
                        <span>{item.label}</span>
                        <span className="tabular-nums text-slate-900">
                          {item.val} / {item.max}
                        </span>
                      </div>
                      <div className="h-3 w-full bg-white rounded-full overflow-hidden border border-fuchsia-200/80">
                        <div
                          className={`h-full rounded-full ${item.bar}`}
                          style={{
                            width: `${Math.min(100, (item.val / item.max) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 5. Detailed List of Assessments */}
          <section className="flex flex-col gap-5">
            <div className="flex items-center justify-between border-b-2 border-slate-100 pb-2">
              <h3 className="font-display text-lg font-extrabold text-slate-800 flex items-center gap-2">
                <FileText size={20} className="text-indigo-600" />
                Rincian Hasil Asesmen yang Diikuti
              </h3>
              <span className="text-xs font-bold text-slate-500 tabular-nums">
                {filteredResponses.length} Asesmen
              </span>
            </div>

            {filteredResponses.length === 0 ? (
              <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center text-slate-500 text-sm font-medium">
                Belum ada asesmen yang cocok dengan filter pilihan.
              </div>
            ) : (
              filteredResponses.map((resp, idx) => {
                const assessment = assessmentsMap[resp.assessmentId];
                const isFreewriting = assessment?.type === "freewriting";
                const score = getResponseScore(resp, assessment);
                const cat = getCategoryInfo(score);
                const submittedDate = safeFormatDate(resp.submittedAt);

                // Safe arrays & fields
                const selectedWords = toStringArray(
                  resp.answers?.freewriting?.selectedWords
                );
                const detailPendukung = toStringArray(
                  resp.answers?.kuadran2?.detailPendukung
                );
                const allVocabPrompt = toStringArray(
                  assessment?.content?.kosaKata
                );
                const kelebihanList = toStringArray(resp.analysis?.kelebihan);
                const perluPerbaikanList = toStringArray(
                  resp.analysis?.perlu_perbaikan
                );
                const kosakataDigunakan = toStringArray(
                  resp.analysis?.kosakata_digunakan
                );
                const kosakataBelumDigunakan = toStringArray(
                  resp.analysis?.kosakata_belum_digunakan
                );
                const readingPassage = safeString(assessment?.content?.bacaan);
                const k2ExtraParagraph = safeString(
                  assessment?.content?.kuadran2?.paragrafTambahan
                );
                const k4Items = Array.isArray(assessment?.content?.kuadran4)
                  ? assessment.content.kuadran4
                  : [];

                return (
                  <div
                    key={resp.id}
                    className={`rounded-2xl border-2 overflow-hidden ${
                      isFreewriting
                        ? "border-fuchsia-200 bg-white"
                        : "border-sky-200 bg-white"
                    }`}
                  >
                    {/* Card Header */}
                    <div
                      className={`print-avoid-break p-4 md:p-5 flex flex-wrap items-center justify-between gap-3 ${
                        isFreewriting
                          ? "bg-gradient-to-r from-fuchsia-100/90 via-purple-50 to-rose-100/80 border-b border-fuchsia-200"
                          : "bg-gradient-to-r from-sky-100/90 via-blue-50 to-emerald-100/70 border-b border-sky-200"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-extrabold text-white shrink-0 shadow-sm ${
                            isFreewriting ? "bg-fuchsia-600" : "bg-sky-600"
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600">
                            <span
                              className={
                                isFreewriting
                                  ? "text-fuchsia-700"
                                  : isPdfReadingType(assessment?.type)
                                  ? "text-amber-700"
                                  : "text-sky-700"
                              }
                            >
                              {getAssessmentTypeLabel(assessment?.type)}
                            </span>
                            {assessment?.sourcePdf?.fileName && (
                              <>
                                <span>·</span>
                                <span className="text-slate-600">
                                  {assessment.sourcePdf.sourceKind === "camera"
                                    ? "Sumber Foto Kamera:"
                                    : "Sumber PDF:"}{" "}
                                  {safeString(assessment.sourcePdf.fileName)}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <span className="font-mono">
                              Token: {safeString(assessment?.token, "-")}
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={12} />
                              {submittedDate}
                            </span>
                          </div>
                          <h4 className="font-display text-lg font-extrabold text-slate-900 mt-0.5">
                            {getAssessmentTitle(assessment)}
                          </h4>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 bg-white/90 px-4 py-2 rounded-2xl border border-white shadow-sm">
                        <div className="text-right">
                          <p className="text-[11px] font-bold text-slate-500">
                            Nilai Akhir
                          </p>
                          <p className={`text-xs font-extrabold ${cat.text}`}>
                            {safeString(resp.analysis?.kategori) || cat.label}
                          </p>
                        </div>
                        <div
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center font-display font-extrabold text-lg tabular-nums ${cat.bg} ${cat.text} border ${cat.border}`}
                        >
                          {score !== null ? score : "-"}
                        </div>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-4 md:p-5 flex flex-col gap-4">
                      {/* A. TESTED PASSAGE / PARAGRAPH REFERENCE (Shown ABOVE analysis as direct reference!) */}
                      {includePassage && (
                        <>
                          {!isFreewriting ? (
                            (readingPassage || k2ExtraParagraph || k4Items.length > 0) && (
                              <div className="flex flex-col gap-3">
                                {readingPassage && (
                                  <div className="print-avoid-break bg-sky-50/50 border-2 border-sky-200 rounded-xl p-4 flex flex-col gap-2">
                                    <div className="flex items-center justify-between border-b border-sky-200/80 pb-2">
                                      <h5 className="text-xs font-extrabold text-sky-900 flex items-center gap-1.5">
                                        <BookMarked
                                          size={15}
                                          className="text-sky-600"
                                        />
                                        Teks Bacaan yang Diujikan (Acuan Analisis)
                                      </h5>
                                      {assessment?.topic && (
                                        <span className="text-[11px] font-bold text-sky-700">
                                          Topik: {assessment.topic}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs sm:text-[13px] text-slate-800 leading-relaxed space-y-2 font-medium">
                                      {readingPassage
                                        .split("\n")
                                        .map((para, pIdx) =>
                                          para.trim() ? (
                                            <p key={pIdx}>{para.trim()}</p>
                                          ) : null
                                        )}
                                    </div>
                                  </div>
                                )}

                                {k2ExtraParagraph && (
                                  <div className="print-avoid-break bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5 flex flex-col gap-1.5">
                                    <h5 className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                                      <BookOpen
                                        size={14}
                                        className="text-emerald-600"
                                      />
                                      Paragraf Tambahan (Acuan Kuadran 2 · Inferensi & Penalaran)
                                    </h5>
                                    <p className="text-xs sm:text-[13px] text-slate-800 leading-relaxed italic bg-white/80 rounded-lg p-3 border border-emerald-100">
                                      &ldquo;{k2ExtraParagraph}&rdquo;
                                    </p>
                                    {(assessment?.content?.kuadran2?.pertanyaan1 ||
                                      assessment?.content?.kuadran2?.pertanyaan2) && (
                                      <div className="text-[11px] text-emerald-900/90 mt-1 space-y-0.5 font-medium">
                                        {assessment.content.kuadran2.pertanyaan1 && (
                                          <p>
                                            <strong>Soal 1:</strong>{" "}
                                            {assessment.content.kuadran2.pertanyaan1}
                                          </p>
                                        )}
                                        {assessment.content.kuadran2.pertanyaan2 && (
                                          <p>
                                            <strong>Soal 2:</strong>{" "}
                                            {assessment.content.kuadran2.pertanyaan2}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {k4Items.length > 0 && (
                                  <div className="print-avoid-break bg-violet-50/50 border border-violet-200 rounded-xl p-3.5 flex flex-col gap-1.5">
                                    <h5 className="text-xs font-extrabold text-violet-900">
                                      Kalimat Kosakata yang Diuji (Acuan Kuadran 4)
                                    </h5>
                                    <div className="space-y-1 text-xs text-slate-700">
                                      {k4Items.map((item: any, k4Idx: number) => (
                                        <p key={k4Idx} className="leading-relaxed">
                                          <strong className="text-violet-800">
                                            {k4Idx + 1}.{" "}
                                          </strong>
                                          {renderSentenceWithUnderline(
                                            item?.kalimat || ""
                                          )}
                                          {item?.kata && (
                                            <span className="text-violet-700 font-bold">
                                              {" "}
                                              (Kata: {item.kata})
                                            </span>
                                          )}
                                        </p>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )
                          ) : (
                            <div className="flex flex-col gap-3">
                              {/* Freewriting Topic & Vocabulary Bank */}
                              <div className="print-avoid-break bg-fuchsia-50/50 border-2 border-fuchsia-200 rounded-xl p-4 flex flex-col gap-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fuchsia-200/80 pb-2">
                                  <h5 className="text-xs font-extrabold text-fuchsia-900 flex items-center gap-1.5">
                                    <BookMarked
                                      size={15}
                                      className="text-fuchsia-600"
                                    />
                                    Topik & Kosa Kata yang Diujikan (Acuan Penulisan)
                                  </h5>
                                  <span className="text-xs font-bold text-fuchsia-800">
                                    Topik:{" "}
                                    {safeString(
                                      assessment?.topic,
                                      getAssessmentTitle(assessment)
                                    )}
                                  </span>
                                </div>

                                {allVocabPrompt.length > 0 && (
                                  <div className="flex flex-col gap-1.5">
                                    <p className="text-[11px] font-bold text-slate-600">
                                      15 Kosa Kata Acuan (warna hijau = dipilih siswa):
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {allVocabPrompt.map((word, wIdx) => {
                                        const isChosen = selectedWords.some(
                                          (sw) =>
                                            sw.toLowerCase() ===
                                            word.toLowerCase()
                                        );
                                        return (
                                          <span
                                            key={wIdx}
                                            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                                              isChosen
                                                ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                                                : "bg-white text-slate-600 border-slate-200"
                                            }`}
                                          >
                                            {isChosen ? `✓ ${word}` : word}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Student Written Paragraph & Framework (direct reference for freewriting analysis) */}
                              <div className="print-avoid-break bg-amber-50/60 border-2 border-amber-200 rounded-xl p-4 flex flex-col gap-2.5">
                                <h5 className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5 border-b border-amber-200/80 pb-2">
                                  <PenTool
                                    size={14}
                                    className="text-amber-600"
                                  />
                                  Paragraf & Kerangka Karya Siswa (Acuan Analisis)
                                </h5>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                                  <div className="bg-white/90 rounded-lg p-2.5 border border-amber-200/80">
                                    <span className="font-extrabold text-purple-900 block mb-0.5">
                                      Ide Pokok:
                                    </span>
                                    <p className="text-slate-700 leading-relaxed">
                                      {safeString(
                                        resp.answers?.kuadran2?.idePokok,
                                        "-"
                                      )}
                                    </p>
                                  </div>
                                  <div className="bg-white/90 rounded-lg p-2.5 border border-amber-200/80">
                                    <span className="font-extrabold text-purple-900 block mb-0.5">
                                      Detail Pendukung:
                                    </span>
                                    {detailPendukung.length > 0 ? (
                                      <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                                        {detailPendukung.map((d, dIdx) => (
                                          <li key={dIdx}>{d}</li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <p className="text-slate-400">-</p>
                                    )}
                                  </div>
                                  <div className="bg-white/90 rounded-lg p-2.5 border border-amber-200/80">
                                    <span className="font-extrabold text-purple-900 block mb-0.5">
                                      Kesimpulan:
                                    </span>
                                    <p className="text-slate-700 leading-relaxed">
                                      {safeString(
                                        resp.answers?.kuadran2?.kesimpulan,
                                        "-"
                                      )}
                                    </p>
                                  </div>
                                </div>

                                <div className="bg-white border border-amber-300/80 rounded-xl p-3.5 text-xs sm:text-[13px] text-slate-800 leading-relaxed whitespace-pre-line font-medium">
                                  <span className="text-[11px] font-extrabold text-amber-800 block mb-1">
                                    Paragraf Lengkap Karya Siswa:
                                  </span>
                                  {safeString(
                                    resp.answers?.kuadran3?.paragraf,
                                    "(Siswa belum menuliskan paragraf)"
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {/* B. AI ANALYSIS & RUBRIC RESULTS (FORMAL & OBJECTIVE FOR PRINT) */}
                      {!resp.analysis ? (
                        <div className="print-avoid-break bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900 font-medium">
                          Jawaban siswa telah diterima dan sedang menunggu
                          evaluasi lengkap dari guru pengampu.
                        </div>
                      ) : isFreewriting ? (
                        <>
                          {/* Freewriting Rubric Breakdown */}
                          <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {[
                              {
                                title: "Kesesuaian Topik",
                                val: resp.analysis.rincian?.kesesuaian_topik,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.rincian?.analisis_kesesuaian_topik
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.rincian
                                    ?.contoh_perbaikan_kesesuaian_topik
                                ),
                                box: "bg-sky-50/70 border-sky-200",
                                titleCol: "text-sky-900",
                                bar: "bg-sky-500",
                              },
                              {
                                title: "Penggunaan Kosa Kata",
                                val: resp.analysis.rincian?.penggunaan_kosakata,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.rincian
                                    ?.analisis_penggunaan_kosakata
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.rincian
                                    ?.contoh_perbaikan_penggunaan_kosakata
                                ),
                                box: "bg-emerald-50/70 border-emerald-200",
                                titleCol: "text-emerald-900",
                                bar: "bg-emerald-500",
                              },
                              {
                                title: "Ide Pokok & Detail Pendukung",
                                val: resp.analysis.rincian?.ide_pokok_detail,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.rincian?.analisis_ide_pokok_detail
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.rincian
                                    ?.contoh_perbaikan_ide_pokok_detail
                                ),
                                box: "bg-violet-50/70 border-violet-200",
                                titleCol: "text-violet-900",
                                bar: "bg-violet-500",
                              },
                              {
                                title: "Keruntutan Paragraf",
                                val: resp.analysis.rincian?.keruntutan,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.rincian?.analisis_keruntutan
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.rincian
                                    ?.contoh_perbaikan_keruntutan
                                ),
                                box: "bg-amber-50/70 border-amber-200",
                                titleCol: "text-amber-900",
                                bar: "bg-amber-500",
                              },
                              {
                                title: "Ejaan, Tanda Baca, & Kesimpulan",
                                val: resp.analysis.rincian?.ejaan_kesimpulan,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.rincian?.analisis_ejaan_kesimpulan
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.rincian
                                    ?.contoh_perbaikan_ejaan_kesimpulan
                                ),
                                box: "bg-rose-50/70 border-rose-200 sm:col-span-2",
                                titleCol: "text-rose-900",
                                bar: "bg-rose-500",
                              },
                            ].map((item) => (
                              <div
                                key={item.title}
                                className={`rounded-xl p-3.5 border ${item.box} flex flex-col gap-1.5`}
                              >
                                <div className="flex items-center justify-between">
                                  <span
                                    className={`text-xs font-extrabold ${item.titleCol}`}
                                  >
                                    {item.title}
                                  </span>
                                  <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                                    {item.val ?? "-"}/2
                                  </span>
                                </div>
                                <div className="h-2 w-full bg-white rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${item.bar}`}
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        ((Number(item.val) || 0) / 2) * 100
                                      )}%`,
                                    }}
                                  />
                                </div>
                                {item.desc && (
                                  <p className="text-xs text-slate-800 leading-relaxed mt-0.5">
                                    {item.desc}
                                  </p>
                                )}
                                {item.example && (
                                  <div className="mt-1 rounded-lg bg-white/90 border border-slate-200/90 px-2.5 py-2 text-[11px] text-slate-700 leading-relaxed">
                                    <span className="font-extrabold text-sky-900 block mb-0.5">
                                      Contoh Perbaikan yang Tepat:
                                    </span>
                                    <span>{item.example}</span>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>

                          {/* Strengths & Improvements */}
                          <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                              <h5 className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5 mb-1.5">
                                <CheckCircle2
                                  size={14}
                                  className="text-emerald-600"
                                />
                                Kekuatan Tulisan Siswa
                              </h5>
                              <ul className="list-disc list-inside text-xs text-emerald-950 space-y-1">
                                {kelebihanList.length > 0 ? (
                                  kelebihanList.map((k, i) => (
                                    <li key={i}>{ensureFormalStudentTone(k)}</li>
                                  ))
                                ) : (
                                  <li>
                                    Siswa telah berupaya menyusun paragraf sesuai
                                    instruksi.
                                  </li>
                                )}
                              </ul>
                            </div>

                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5">
                              <h5 className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5 mb-1.5">
                                <Lightbulb
                                  size={14}
                                  className="text-amber-600"
                                />
                                Aspek yang Perlu Ditingkatkan Siswa
                              </h5>
                              <ul className="list-disc list-inside text-xs text-amber-950 space-y-1">
                                {perluPerbaikanList.length > 0 ? (
                                  perluPerbaikanList.map((k, i) => (
                                    <li key={i}>{ensureFormalStudentTone(k)}</li>
                                  ))
                                ) : (
                                  <li>
                                    Siswa diharapkan mempertahankan konsistensi
                                    penulisan paragraf yang terstruktur.
                                  </li>
                                )}
                              </ul>
                            </div>
                          </div>

                          {/* Vocabulary usage report */}
                          {(kosakataDigunakan.length > 0 ||
                            kosakataBelumDigunakan.length > 0) && (
                            <div className="print-avoid-break bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs flex flex-wrap gap-x-6 gap-y-1">
                              <div>
                                <span className="font-extrabold text-emerald-700">
                                  Kosa Kata Digunakan Siswa:{" "}
                                </span>
                                <span className="text-slate-700 font-medium">
                                  {kosakataDigunakan.length > 0
                                    ? kosakataDigunakan.join(", ")
                                    : "-"}
                                </span>
                              </div>
                              {kosakataBelumDigunakan.length > 0 && (
                                <div>
                                  <span className="font-extrabold text-rose-700">
                                    Kosa Kata Belum Digunakan:{" "}
                                  </span>
                                  <span className="text-slate-700 font-medium">
                                    {kosakataBelumDigunakan.join(", ")}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Formal Objective Feedback */}
                          {resp.analysis.umpan_balik && (
                            <div className="print-avoid-break bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 flex items-start gap-2.5">
                              <Sparkles
                                size={16}
                                className="text-indigo-600 shrink-0 mt-0.5"
                              />
                              <div>
                                <p className="text-xs font-extrabold text-indigo-900">
                                  Evaluasi dan Rekomendasi Pembelajaran Siswa
                                </p>
                                <p className="text-xs text-indigo-950 leading-relaxed mt-0.5">
                                  {ensureFormalStudentTone(
                                    resp.analysis.umpan_balik
                                  )}
                                </p>
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {/* Reading Assessment 4 Quadrants */}
                          <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {[
                              {
                                title: "K1 · Pemahaman Literal",
                                val: resp.analysis.skor_kuadran1,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.deskripsi_kuadran1
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.contoh_perbaikan_kuadran1
                                ),
                                box: "bg-sky-50/70 border-sky-200",
                                titleCol: "text-sky-900",
                                bar: "bg-sky-500",
                              },
                              {
                                title: "K2 · Inferensi & Penalaran",
                                val: resp.analysis.skor_kuadran2,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.deskripsi_kuadran2
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.contoh_perbaikan_kuadran2
                                ),
                                box: "bg-emerald-50/70 border-emerald-200",
                                titleCol: "text-emerald-900",
                                bar: "bg-emerald-500",
                              },
                              {
                                title: "K3 · Analisis Struktur Teks",
                                val: resp.analysis.skor_kuadran3,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.deskripsi_kuadran3
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.contoh_perbaikan_kuadran3
                                ),
                                box: "bg-amber-50/70 border-amber-200",
                                titleCol: "text-amber-900",
                                bar: "bg-amber-500",
                              },
                              {
                                title: "K4 · Kosakata & Konteks",
                                val: resp.analysis.skor_kuadran4,
                                desc: ensureFormalStudentTone(
                                  resp.analysis.deskripsi_kuadran4
                                ),
                                example: ensureFormalStudentTone(
                                  resp.analysis.contoh_perbaikan_kuadran4
                                ),
                                box: "bg-violet-50/70 border-violet-200",
                                titleCol: "text-violet-900",
                                bar: "bg-violet-500",
                              },
                            ].map((q) => (
                              <div
                                key={q.title}
                                className={`rounded-xl p-3.5 border ${q.box} flex flex-col gap-1.5`}
                              >
                                <div className="flex items-center justify-between">
                                  <span
                                    className={`text-xs font-extrabold ${q.titleCol}`}
                                  >
                                    {q.title}
                                  </span>
                                  <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                                    {q.val ?? "-"}/10
                                  </span>
                                </div>
                                <div className="h-2 w-full bg-white rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${q.bar}`}
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        ((Number(q.val) || 0) / 10) * 100
                                      )}%`,
                                    }}
                                  />
                                </div>
                                {q.desc && (
                                  <p className="text-xs text-slate-800 leading-relaxed mt-0.5">
                                    {q.desc}
                                  </p>
                                )}
                                {q.example && (
                                  <div className="mt-1 rounded-lg bg-white/90 border border-slate-200/90 px-2.5 py-2 text-[11px] text-slate-700 leading-relaxed">
                                    <span className="font-extrabold text-sky-900 block mb-0.5">
                                      Contoh Perbaikan yang Tepat:
                                    </span>
                                    <span>{q.example}</span>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>

                          {/* Reading Conclusion */}
                          {(resp.analysis.kesimpulan ||
                            resp.analysis.deskripsi) && (
                            <div className="print-avoid-break bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 flex items-start gap-2.5">
                              <Sparkles
                                size={16}
                                className="text-indigo-600 shrink-0 mt-0.5"
                              />
                              <div>
                                <p className="text-xs font-extrabold text-indigo-900">
                                  Kesimpulan dan Rekomendasi Perkembangan Siswa
                                </p>
                                <p className="text-xs text-indigo-950 leading-relaxed mt-0.5">
                                  {ensureFormalStudentTone(
                                    resp.analysis.kesimpulan ||
                                      resp.analysis.deskripsi
                                  )}
                                </p>
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {/* C. Optional Student Answers Showcase */}
                      {includeAnswers && resp.answers && (
                        <>
                          {!isFreewriting ? (
                            <div className="print-avoid-break bg-amber-50/50 border border-amber-200 rounded-xl p-4 flex flex-col gap-2.5">
                              <p className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                                <MessageSquare
                                  size={14}
                                  className="text-amber-600"
                                />
                                Ringkasan Jawaban Siswa
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
                                {/* K1 */}
                                <div className="bg-white border border-amber-200/70 rounded-lg p-2.5">
                                  <strong className="text-sky-900 block mb-1">
                                    K1 · Pemahaman Literal:
                                  </strong>
                                  {resp.answers.kuadran1 &&
                                  typeof resp.answers.kuadran1 === "object" &&
                                  Object.keys(resp.answers.kuadran1).length >
                                    0 ? (
                                    Object.keys(resp.answers.kuadran1).map(
                                      (k) => (
                                        <p key={k}>
                                          Soal {Number(k) + 1}:{" "}
                                          {safeString(
                                            resp.answers.kuadran1[k],
                                            "-"
                                          )}
                                        </p>
                                      )
                                    )
                                  ) : (
                                    <p className="text-slate-400">-</p>
                                  )}
                                </div>

                                {/* K2 */}
                                <div className="bg-white border border-amber-200/70 rounded-lg p-2.5">
                                  <strong className="text-emerald-900 block mb-1">
                                    K2 · Inferensi & Penalaran:
                                  </strong>
                                  <p>
                                    1.{" "}
                                    {safeString(resp.answers.kuadran2?.p1, "-")}
                                  </p>
                                  <p>
                                    2.{" "}
                                    {safeString(resp.answers.kuadran2?.p2, "-")}
                                  </p>
                                </div>

                                {/* K3 */}
                                <div className="bg-white border border-amber-200/70 rounded-lg p-2.5">
                                  <strong className="text-amber-900 block mb-1">
                                    K3 · Struktur Teks:
                                  </strong>
                                  <p>
                                    Ide Pokok:{" "}
                                    {safeString(
                                      resp.answers.kuadran3?.idePokok,
                                      "-"
                                    )}
                                  </p>
                                  <p>
                                    Detail:{" "}
                                    {safeString(
                                      resp.answers.kuadran3?.detailPendukung,
                                      "-"
                                    )}
                                  </p>
                                  <p>
                                    Kesimpulan:{" "}
                                    {safeString(
                                      resp.answers.kuadran3?.kesimpulan,
                                      "-"
                                    )}
                                  </p>
                                </div>

                                {/* K4 */}
                                <div className="bg-white border border-amber-200/70 rounded-lg p-2.5">
                                  <strong className="text-violet-900 block mb-1">
                                    K4 · Makna Kosakata:
                                  </strong>
                                  {resp.answers.kuadran4 &&
                                  typeof resp.answers.kuadran4 === "object" &&
                                  Object.keys(resp.answers.kuadran4).length >
                                    0 ? (
                                    Object.keys(resp.answers.kuadran4).map(
                                      (k) => (
                                        <p key={k}>
                                          Kata {Number(k) + 1}:{" "}
                                          {safeString(
                                            resp.answers.kuadran4[k],
                                            "-"
                                          )}
                                        </p>
                                      )
                                    )
                                  ) : (
                                    <p className="text-slate-400">-</p>
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            /* Freewriting reflection & fallback if passage toggle was off */
                            <div className="print-avoid-break bg-cyan-50/60 border border-cyan-200 rounded-xl p-4 flex flex-col gap-2 text-xs text-slate-700">
                              <p className="font-extrabold text-cyan-900 flex items-center gap-1.5">
                                <MessageSquare
                                  size={14}
                                  className="text-cyan-600"
                                />
                                Refleksi Diri Siswa
                              </p>
                              {!includePassage && (
                                <div className="bg-white border border-cyan-200/80 rounded-lg p-3 text-slate-800 whitespace-pre-line leading-relaxed mb-1">
                                  <strong className="block text-amber-800 mb-1">
                                    Paragraf Karya Siswa:
                                  </strong>
                                  {safeString(
                                    resp.answers.kuadran3?.paragraf,
                                    "-"
                                  )}
                                </div>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="bg-white/90 rounded-lg p-2.5 border border-cyan-100">
                                  <strong className="text-cyan-900 block mb-0.5">
                                    Bagian Paling Mudah:
                                  </strong>
                                  <p>
                                    {safeString(
                                      resp.answers.freewriting?.refleksi?.mudah,
                                      "-"
                                    )}
                                  </p>
                                </div>
                                <div className="bg-white/90 rounded-lg p-2.5 border border-cyan-100">
                                  <strong className="text-cyan-900 block mb-0.5">
                                    Bagian yang Masih Sulit:
                                  </strong>
                                  <p>
                                    {safeString(
                                      resp.answers.freewriting?.refleksi?.sulit,
                                      "-"
                                    )}
                                  </p>
                                </div>
                                <div className="bg-white/90 rounded-lg p-2.5 border border-cyan-100">
                                  <strong className="text-cyan-900 block mb-0.5">
                                    Target Berikutnya:
                                  </strong>
                                  <p>
                                    {safeString(
                                      resp.answers.freewriting?.refleksi
                                        ?.langkahSelanjutnya,
                                      "-"
                                    )}
                                  </p>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>

          {/* 6. Parent Guide & Home Tips */}
          <section className="bg-teal-50 border-2 border-teal-200 rounded-2xl p-5 flex flex-col gap-3 print-avoid-break">
            <h3 className="font-display text-base font-extrabold text-teal-950 flex items-center gap-2">
              <Heart size={18} className="text-teal-600" />
              Keterangan Kriteria Nilai & Panduan Pendampingan di Rumah
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="bg-emerald-100 text-emerald-900 rounded-xl p-2.5 text-center font-bold">
                <div className="font-extrabold tabular-nums">9.0 – 10</div>
                <div>Sangat Baik</div>
              </div>
              <div className="bg-sky-100 text-sky-900 rounded-xl p-2.5 text-center font-bold">
                <div className="font-extrabold tabular-nums">7.0 – 8.9</div>
                <div>Baik</div>
              </div>
              <div className="bg-amber-100 text-amber-900 rounded-xl p-2.5 text-center font-bold">
                <div className="font-extrabold tabular-nums">5.0 – 6.9</div>
                <div>Cukup</div>
              </div>
              <div className="bg-rose-100 text-rose-900 rounded-xl p-2.5 text-center font-bold">
                <div className="font-extrabold tabular-nums">0 – 4.9</div>
                <div>Perlu Bimbingan</div>
              </div>
            </div>
            <ul className="text-xs text-teal-950 space-y-1 list-disc list-inside leading-relaxed">
              <li>
                Orang tua disarankan mendampingi siswa membaca bacaan ringan
                selama 10–15 menit setiap hari serta meminta siswa menjelaskan
                kembali isi bacaan secara lisan.
              </li>
              <li>
                Siswa perlu diberikan apresiasi terhadap setiap tulisan dan ide
                yang disusun agar rasa percaya diri dalam menulis terus
                berkembang.
              </li>
              <li>
                Orang tua dapat mendiskusikan 1–2 kosa kata baru bersama siswa
                dari bacaan harian untuk memperkaya pemahaman bahasa.
              </li>
            </ul>
          </section>

          {/* 7. Optional Teacher Note */}
          {teacherNote.trim() && (
            <section className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-5 print-avoid-break">
              <h3 className="font-display text-sm font-extrabold text-amber-950 mb-1">
                Pesan Khusus dari Guru Pengampu
              </h3>
              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                {teacherNote}
              </p>
            </section>
          )}

          {/* 8. Signature Footer */}
          <footer className="grid grid-cols-2 gap-8 pt-6 mt-2 border-t-2 border-slate-100 text-center text-xs text-slate-700 print-avoid-break">
            <div className="flex flex-col items-center">
              <p className="font-semibold text-slate-500">Mengetahui,</p>
              <p className="font-bold text-slate-800">
                Orang Tua / Wali Murid
              </p>
              <div className="h-16" />
              <div className="w-44 border-b border-slate-400" />
              <p className="text-[11px] text-slate-500 mt-1">
                ( ........................................ )
              </p>
            </div>
            <div className="flex flex-col items-center">
              <p className="font-semibold text-slate-500">{printDate}</p>
              <p className="font-bold text-slate-800">Guru Pengampu</p>
              <div className="h-16" />
              <div className="w-44 border-b border-slate-400" />
              <p className="font-bold text-slate-800 mt-1">
                {teacherName || "Guru LITERASIA"}
              </p>
            </div>
          </footer>
        </div>
      </article>
    </div>
  );
}
