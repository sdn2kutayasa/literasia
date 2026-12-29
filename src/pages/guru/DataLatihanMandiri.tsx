import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
} from "../../lib/sheetsDb";
import { db } from "../../firebase";
import GuruLayout from "../../components/GuruLayout";
import MatchingRopeQuestion from "../../components/MatchingRopeQuestion";
import StudentReflectionReview from "../../components/StudentReflectionReview";
import {
  K1GradingSummary,
  LatihanMandiriSubmission,
  LatihanReadingContent,
  getLocalDateKeys,
  gradeLatihanK1,
} from "../../lib/latihanMandiri";
import {
  cleanText,
  ensureFormalStudentTone,
} from "../../lib/literasiReview";
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  BookOpen,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Eye,
  FileText,
  Filter,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";

type SortKey =
  | "tanggal_desc"
  | "tanggal_asc"
  | "bulan_desc"
  | "bulan_asc"
  | "kelas_asc"
  | "kelas_desc"
  | "nama_asc"
  | "nama_desc"
  | "skor_desc"
  | "skor_asc";

interface EnrichedSubmission extends LatihanMandiriSubmission {
  resolvedClass: string;
  resolvedName: string;
  resolvedNisn: string;
  resolvedDateKey: string;
  resolvedMonthKey: string;
  resolvedScore: number | null;
}

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split("-");
  if (parts.length !== 2) return monthKey;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${MONTH_NAMES_ID[monthIdx]} ${year}`;
}

function formatDateTimeId(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatShortDateId(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function renderUnderlinedSentence(sentence: string) {
  const parts = String(sentence || "").split(/(<u>.*?<\/u>)/gi);
  return parts.map((part, idx) => {
    const m = part.match(/^<u>(.*?)<\/u>$/i);
    if (m) {
      return (
        <span
          key={idx}
          className="underline decoration-2 decoration-violet-500 font-bold text-violet-900"
        >
          {m[1]}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function extractNumericScore(sub: LatihanMandiriSubmission): number | null {
  if (typeof sub.score === "number" && Number.isFinite(sub.score)) {
    return sub.score;
  }
  const analysis = sub.analysis;
  if (!analysis) return null;
  const raw =
    sub.activityType === "writing_mandiri"
      ? analysis.nilai_akhir
      : analysis.rata_rata;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function GuruDataLatihanMandiri({ user }: { user: any }) {
  const [submissions, setSubmissions] = useState<EnrichedSubmission[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  // Filters & Sorting
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterMonth, setFilterMonth] = useState("ALL");
  const [filterClass, setFilterClass] = useState("ALL");
  const [filterStudent, setFilterStudent] = useState("ALL");
  const [filterType, setFilterType] = useState<
    "ALL" | "reading_mandiri" | "writing_mandiri"
  >("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("tanggal_desc");

  // Selection & Detail View State
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"review" | "answers">("review");
  const [reviewRegister, setReviewRegister] = useState<"formal" | "student">(
    "formal"
  );
  const [showPassage, setShowPassage] = useState(false);

  // Actions
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedSubmission | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const loadData = async () => {
    if (!user?.uid) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const [stuSnap, subSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "students"),
            where("teacherId", "==", user.uid),
            limit(400)
          )
        ),
        getDocs(query(collection(db, "latihan_mandiri_submissions"), limit(500))),
      ]);

      const stuList = stuSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as any),
      }));
      setStudents(stuList);

      const stuById = new Map<string, any>();
      const stuByNisn = new Map<string, any>();
      stuList.forEach((s) => {
        stuById.set(s.id, s);
        if (s.username) stuById.set(String(s.username), s);
        if (s.nisn) stuByNisn.set(String(s.nisn), s);
      });

      const list: EnrichedSubmission[] = [];
      subSnap.docs.forEach((d) => {
        const raw = {
          id: d.id,
          ...(d.data() as Omit<LatihanMandiriSubmission, "id">),
        };
        const matchedStudent =
          stuById.get(raw.studentId) ||
          (raw.studentNisn ? stuByNisn.get(String(raw.studentNisn)) : null);

        const belongsToTeacher =
          raw.teacherId === user.uid || Boolean(matchedStudent);
        if (!belongsToTeacher) return;

        const submittedDate = raw.submittedAt
          ? new Date(raw.submittedAt)
          : new Date();
        const fallbackKeys = Number.isNaN(submittedDate.getTime())
          ? getLocalDateKeys(new Date())
          : getLocalDateKeys(submittedDate);

        const resolvedDateKey = raw.dateKey || fallbackKeys.dateKey;
        const resolvedMonthKey =
          raw.monthKey || resolvedDateKey.slice(0, 7) || fallbackKeys.monthKey;

        list.push({
          ...raw,
          resolvedName:
            matchedStudent?.namaLengkap ||
            raw.studentName ||
            "Peserta Didik",
          resolvedClass:
            String(matchedStudent?.kelas || raw.studentClass || "Lainnya").trim(),
          resolvedNisn:
            String(matchedStudent?.nisn || raw.studentNisn || "-").trim(),
          resolvedDateKey,
          resolvedMonthKey,
          resolvedScore: extractNumericScore(raw),
        });
      });

      list.sort((a, b) =>
        String(b.submittedAt || "").localeCompare(String(a.submittedAt || ""))
      );
      setSubmissions(list);
      setSelectedId((prev) => {
        if (prev && list.some((item) => item.id === prev)) return prev;
        return list[0]?.id || null;
      });
    } catch (err: any) {
      console.error("Failed loading latihan mandiri:", err);
      setErrorMsg(
        err?.message || "Gagal memuat data Latihan Mandiri dari server."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.uid]);

  // Distinct filter options
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    submissions.forEach((s) => {
      if (s.resolvedMonthKey) set.add(s.resolvedMonthKey);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [submissions]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.kelas) set.add(String(s.kelas).trim());
    });
    submissions.forEach((s) => {
      if (s.resolvedClass) set.add(s.resolvedClass);
    });
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, "id", { numeric: true })
    );
  }, [students, submissions]);

  const availableStudents = useMemo(() => {
    const map = new Map<string, { id: string; name: string; kelas: string }>();
    students.forEach((s) => {
      map.set(s.id, {
        id: s.id,
        name: s.namaLengkap || s.namaPanggilan || s.id,
        kelas: String(s.kelas || ""),
      });
    });
    submissions.forEach((s) => {
      if (!map.has(s.studentId)) {
        map.set(s.studentId, {
          id: s.studentId,
          name: s.resolvedName,
          kelas: s.resolvedClass,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "id")
    );
  }, [students, submissions]);

  const hasActiveFilter =
    searchQuery.trim() !== "" ||
    filterDate !== "" ||
    filterMonth !== "ALL" ||
    filterClass !== "ALL" ||
    filterStudent !== "ALL" ||
    filterType !== "ALL" ||
    sortBy !== "tanggal_desc";

  const resetFilters = () => {
    setSearchQuery("");
    setFilterDate("");
    setFilterMonth("ALL");
    setFilterClass("ALL");
    setFilterStudent("ALL");
    setFilterType("ALL");
    setSortBy("tanggal_desc");
  };

  // Filtered and Sorted submissions
  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = submissions.filter((item) => {
      if (filterDate && item.resolvedDateKey !== filterDate) return false;
      if (filterMonth !== "ALL" && item.resolvedMonthKey !== filterMonth)
        return false;
      if (filterClass !== "ALL" && item.resolvedClass !== filterClass)
        return false;
      if (filterStudent !== "ALL" && item.studentId !== filterStudent)
        return false;
      if (filterType !== "ALL" && item.activityType !== filterType) return false;
      if (q) {
        const hay =
          `${item.resolvedName} ${item.resolvedClass} ${item.resolvedNisn} ${item.topic} ${item.title}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      const timeA = String(a.submittedAt || "");
      const timeB = String(b.submittedAt || "");
      const scoreA = a.resolvedScore ?? -1;
      const scoreB = b.resolvedScore ?? -1;

      switch (sortBy) {
        case "tanggal_asc":
          return timeA.localeCompare(timeB);
        case "tanggal_desc":
          return timeB.localeCompare(timeA);
        case "bulan_desc":
          return (
            b.resolvedMonthKey.localeCompare(a.resolvedMonthKey) ||
            timeB.localeCompare(timeA)
          );
        case "bulan_asc":
          return (
            a.resolvedMonthKey.localeCompare(b.resolvedMonthKey) ||
            timeA.localeCompare(timeB)
          );
        case "kelas_asc":
          return (
            a.resolvedClass.localeCompare(b.resolvedClass, "id", {
              numeric: true,
            }) || a.resolvedName.localeCompare(b.resolvedName, "id")
          );
        case "kelas_desc":
          return (
            b.resolvedClass.localeCompare(a.resolvedClass, "id", {
              numeric: true,
            }) || a.resolvedName.localeCompare(b.resolvedName, "id")
          );
        case "nama_asc":
          return (
            a.resolvedName.localeCompare(b.resolvedName, "id") ||
            timeB.localeCompare(timeA)
          );
        case "nama_desc":
          return (
            b.resolvedName.localeCompare(a.resolvedName, "id") ||
            timeB.localeCompare(timeA)
          );
        case "skor_desc":
          return scoreB - scoreA || timeB.localeCompare(timeA);
        case "skor_asc":
          return scoreA - scoreB || timeB.localeCompare(timeA);
        default:
          return timeB.localeCompare(timeA);
      }
    });

    return sorted;
  }, [
    submissions,
    searchQuery,
    filterDate,
    filterMonth,
    filterClass,
    filterStudent,
    filterType,
    sortBy,
  ]);

  // Keep selected item synchronized with filtered list
  const selectedSubmission = useMemo(() => {
    if (!filteredSubmissions.length) return null;
    const found = filteredSubmissions.find((s) => s.id === selectedId);
    return found || filteredSubmissions[0];
  }, [filteredSubmissions, selectedId]);

  useEffect(() => {
    setShowPassage(false);
    setActionNotice(null);
  }, [selectedSubmission?.id]);

  // KPI metrics (computed on current filtered slice for live feedback)
  const kpis = useMemo(() => {
    const total = filteredSubmissions.length;
    const readingCount = filteredSubmissions.filter(
      (s) => s.activityType === "reading_mandiri"
    ).length;
    const writingCount = filteredSubmissions.filter(
      (s) => s.activityType === "writing_mandiri"
    ).length;
    const scored = filteredSubmissions.filter(
      (s) => typeof s.resolvedScore === "number"
    );
    const avgScore =
      scored.length > 0
        ? (
            scored.reduce((acc, s) => acc + (s.resolvedScore || 0), 0) /
            scored.length
          ).toFixed(1)
        : "-";
    const activeStudents = new Set(
      filteredSubmissions.map((s) => s.studentId)
    ).size;

    return { total, readingCount, writingCount, avgScore, activeStudents };
  }, [filteredSubmissions]);

  const handleReanalyze = async (sub: EnrichedSubmission) => {
    setReanalyzingId(sub.id);
    setActionNotice(null);
    try {
      let analysisData: any = null;
      let nextScore: number | null = null;
      let nextK1Summary: K1GradingSummary | undefined = sub.k1Summary;

      if (sub.activityType === "reading_mandiri") {
        const content = sub.content as LatihanReadingContent;
        const computedK1 = gradeLatihanK1(
          content?.kuadran1,
          sub.answers?.kuadran1
        );
        nextK1Summary = computedK1;

        const resp = await fetch("/api/latihan-mandiri/analyze-reading", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: sub.topic,
            title: sub.title,
            content,
            answers: sub.answers,
            k1Summary: computedK1,
            studentName: sub.resolvedName,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(
            data?.error || "Gagal menganalisis ulang hasil Membaca & Menjawab."
          );
        }
        analysisData = data;
        nextScore = Number(data?.rata_rata ?? computedK1.skorSkala10);
      } else {
        const resp = await fetch("/api/analyze-freewriting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: sub.topic || sub.title,
            studentName: sub.resolvedName,
            selectedWords: sub.answers?.freewriting?.selectedWords || [],
            framework: sub.answers?.freewriting?.framework || {},
            paragraph: sub.answers?.freewriting?.paragraph || "",
            reflection: sub.answers?.freewriting?.reflection || {},
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(
            data?.error || "Gagal menganalisis ulang hasil Menulis Bebas."
          );
        }
        analysisData = data;
        nextScore = Number(data?.nilai_akhir ?? 0);
      }

      const payload: Record<string, any> = {
        analysis: analysisData,
        score: Number.isFinite(nextScore) ? nextScore : null,
      };
      if (nextK1Summary) {
        payload.k1Summary = nextK1Summary;
      }

      await updateDoc(doc(db, "latihan_mandiri_submissions", sub.id), payload);

      setSubmissions((prev) =>
        prev.map((item) =>
          item.id === sub.id
            ? {
                ...item,
                analysis: analysisData,
                score: payload.score,
                k1Summary: nextK1Summary,
                resolvedScore: payload.score,
              }
            : item
        )
      );
      setActionNotice({
        type: "success",
        text: "Review Gemini berhasil diperbarui dan disimpan.",
      });
    } catch (err: any) {
      console.error("Reanalyze latihan mandiri failed:", err);
      setActionNotice({
        type: "error",
        text: err?.message || "Gagal memperbarui review Gemini.",
      });
    } finally {
      setReanalyzingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, "latihan_mandiri_submissions", deleteTarget.id));
      setSubmissions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
      setActionNotice({
        type: "success",
        text: "Data latihan mandiri berhasil dihapus.",
      });
    } catch (err: any) {
      console.error("Delete latihan mandiri failed:", err);
      setActionNotice({
        type: "error",
        text: err?.message || "Gagal menghapus data latihan mandiri.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const renderFormalReview = (sub: EnrichedSubmission) => {
    const a = sub.analysis;
    if (!a) {
      return (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="font-bold text-amber-950 text-sm">
              Belum Ada Review Gemini pada Data Ini
            </h4>
            <p className="text-xs text-amber-800 mt-1">
              Klik tombol Analisis Ulang untuk menghasilkan penilaian skor dan
              catatan perbaikan otomatis.
            </p>
          </div>
          <button
            type="button"
            disabled={reanalyzingId === sub.id}
            onClick={() => handleReanalyze(sub)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {reanalyzingId === sub.id ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            <span>Analisis Sekarang</span>
          </button>
        </div>
      );
    }

    if (sub.activityType === "reading_mandiri") {
      const quadrants = [
        {
          label: "Kuadran 1 · Memahami Isi Bacaan (8 Soal)",
          score: a.skor_kuadran1,
          desc: ensureFormalStudentTone(a.deskripsi_kuadran1),
          example: ensureFormalStudentTone(a.contoh_perbaikan_kuadran1),
        },
        {
          label: "Kuadran 2 · Inferensi & Penalaran",
          score: a.skor_kuadran2,
          desc: ensureFormalStudentTone(a.deskripsi_kuadran2),
          example: ensureFormalStudentTone(a.contoh_perbaikan_kuadran2),
        },
        {
          label: "Kuadran 3 · Analisis Struktur Teks",
          score: a.skor_kuadran3,
          desc: ensureFormalStudentTone(a.deskripsi_kuadran3),
          example: ensureFormalStudentTone(a.contoh_perbaikan_kuadran3),
        },
        {
          label: "Kuadran 4 · Kosakata & Konteks",
          score: a.skor_kuadran4,
          desc: ensureFormalStudentTone(a.deskripsi_kuadran4),
          example: ensureFormalStudentTone(a.contoh_perbaikan_kuadran4),
        },
      ];

      return (
        <div className="flex flex-col gap-4">
          {/* Score Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {quadrants.map((q, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <p className="text-[11px] font-bold text-slate-500">
                  Kuadran {idx + 1}
                </p>
                <p className="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {q.score ?? "-"}
                  <span className="text-xs font-semibold text-slate-400">
                    /10
                  </span>
                </p>
              </div>
            ))}
            <div className="rounded-xl border border-slate-900 bg-slate-900 text-white p-3 col-span-2 sm:col-span-1">
              <p className="text-[11px] font-bold text-slate-300">Rata-Rata</p>
              <p className="font-mono text-xl font-extrabold text-emerald-300 tabular-nums mt-0.5">
                {a.rata_rata ?? "-"}
                <span className="text-xs font-semibold text-slate-400">
                  /10
                </span>
              </p>
            </div>
          </div>

          {a.kesimpulan && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Kesimpulan Umum (Bahasa Baku)
              </p>
              <p className="text-sm text-slate-700 leading-relaxed">
                {ensureFormalStudentTone(a.kesimpulan)}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3">
            {quadrants.map((q, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h5 className="font-bold text-sm text-slate-900">{q.label}</h5>
                  <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                    {q.score ?? "-"}/10
                  </span>
                </div>
                {q.desc && (
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {q.desc}
                  </p>
                )}
                {q.example && (
                  <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 text-xs text-sky-950 leading-relaxed">
                    <span className="font-bold text-sky-900 block mb-0.5">
                      Contoh Perbaikan Acuan:
                    </span>
                    {q.example}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    // Menulis Bebas Formal Review
    const r = a.rincian || {};
    const aspects = [
      {
        label: "1. Kesesuaian Topik",
        score: r.kesesuaian_topik,
        desc: ensureFormalStudentTone(r.analisis_kesesuaian_topik),
        example: ensureFormalStudentTone(r.contoh_perbaikan_kesesuaian_topik),
      },
      {
        label: "2. Penggunaan Kosakata",
        score: r.penggunaan_kosakata,
        desc: ensureFormalStudentTone(r.analisis_penggunaan_kosakata),
        example: ensureFormalStudentTone(r.contoh_perbaikan_penggunaan_kosakata),
      },
      {
        label: "3. Ide Pokok & Detail Pendukung",
        score: r.ide_pokok_detail,
        desc: ensureFormalStudentTone(r.analisis_ide_pokok_detail),
        example: ensureFormalStudentTone(r.contoh_perbaikan_ide_pokok_detail),
      },
      {
        label: "4. Keruntutan Paragraf",
        score: r.keruntutan,
        desc: ensureFormalStudentTone(r.analisis_keruntutan),
        example: ensureFormalStudentTone(r.contoh_perbaikan_keruntutan),
      },
      {
        label: "5. Ejaan & Kesimpulan",
        score: r.ejaan_kesimpulan,
        desc: ensureFormalStudentTone(r.analisis_ejaan_kesimpulan),
        example: ensureFormalStudentTone(r.contoh_perbaikan_ejaan_kesimpulan),
      },
    ];

    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-900 bg-slate-900 text-white p-4">
            <p className="text-[11px] font-bold text-slate-300 uppercase">
              Nilai Akhir Menulis
            </p>
            <p className="font-mono text-2xl font-extrabold text-emerald-300 tabular-nums mt-0.5">
              {a.nilai_akhir ?? "-"}
              <span className="text-xs text-slate-400">/10</span>
            </p>
            <p className="text-xs text-slate-300 mt-1">
              Predikat: <strong className="text-white">{a.kategori || "-"}</strong>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-2 flex flex-col justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Umpan Balik Umum (Bahasa Baku)
              </p>
              <p className="text-sm text-slate-700 leading-relaxed mt-1">
                {ensureFormalStudentTone(a.umpan_balik)}
              </p>
            </div>
            {a.indikasi_ai && (
              <p className="text-xs text-slate-500 border-t border-slate-100 pt-2">
                <strong>Indikasi Penulisan:</strong> {a.indikasi_ai.status} —{" "}
                {a.indikasi_ai.alasan}
              </p>
            )}
          </div>
        </div>

        {(Array.isArray(a.kosakata_digunakan) ||
          Array.isArray(a.kosakata_belum_digunakan)) && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs flex flex-col gap-1.5">
            {Array.isArray(a.kosakata_digunakan) &&
              a.kosakata_digunakan.length > 0 && (
                <p className="text-slate-700">
                  <strong className="text-emerald-700">
                    Kosakata digunakan:{" "}
                  </strong>
                  {a.kosakata_digunakan.join(", ")}
                </p>
              )}
            {Array.isArray(a.kosakata_belum_digunakan) &&
              a.kosakata_belum_digunakan.length > 0 && (
                <p className="text-slate-700">
                  <strong className="text-rose-700">
                    Kosakata belum digunakan:{" "}
                  </strong>
                  {a.kosakata_belum_digunakan.join(", ")}
                </p>
              )}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {aspects.map((asp, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h5 className="font-bold text-sm text-slate-900">{asp.label}</h5>
                <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                  {asp.score ?? "-"}/2
                </span>
              </div>
              {asp.desc && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  {asp.desc}
                </p>
              )}
              {asp.example && (
                <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 text-xs text-sky-950 leading-relaxed">
                  <span className="font-bold text-sky-900 block mb-0.5">
                    Contoh Perbaikan Acuan:
                  </span>
                  {asp.example}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderStudentAnswers = (sub: EnrichedSubmission) => {
    if (sub.activityType === "reading_mandiri") {
      const content = sub.content as LatihanReadingContent | undefined;
      const ans = sub.answers || {};
      const k1Summary =
        sub.k1Summary ||
        (content?.kuadran1
          ? gradeLatihanK1(content.kuadran1, ans.kuadran1)
          : null);

      return (
        <div className="flex flex-col gap-5">
          {/* Collapsible Reading Passage */}
          {content?.bacaan && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPassage((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <BookOpen size={16} className="text-sky-600 shrink-0" />
                  <span>Lihat Teks Bacaan ({content.judul || sub.title})</span>
                </div>
                {showPassage ? (
                  <ChevronUp size={16} className="text-slate-500" />
                ) : (
                  <ChevronDown size={16} className="text-slate-500" />
                )}
              </button>
              {showPassage && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/70 space-y-2.5 text-sm text-slate-700 leading-relaxed">
                  {String(content.bacaan)
                    .split("\n")
                    .map((p, idx) =>
                      p.trim() ? <p key={idx}>{p.trim()}</p> : null
                    )}
                </div>
              )}
            </div>
          )}

          {/* Kuadran 1: Full 8 Questions Inspection */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-display font-bold text-slate-900 text-base">
                  Kuadran 1 · Memahami Isi Bacaan (8 Soal)
                </h4>
                {k1Summary && (
                  <p className="text-xs text-slate-500 font-medium mt-0.5 tabular-nums">
                    {k1Summary.benarPenuh} benar penuh ·{" "}
                    {k1Summary.sebagianBenar} sebagian ·{" "}
                    {k1Summary.salahAtauKosong} salah/kosong · Poin{" "}
                    {k1Summary.poinDiperoleh}/{k1Summary.totalSoal}
                  </p>
                )}
              </div>
              {k1Summary && (
                <span className="font-mono text-lg font-extrabold text-sky-700 tabular-nums">
                  {k1Summary.skorSkala10}/10
                </span>
              )}
            </div>

            {/* Items 1-6: PG, PGK, BS */}
            {k1Summary && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {k1Summary.items
                  .filter((it) => it.jenis !== "jodohkan")
                  .map((it) => (
                    <div
                      key={it.nomor}
                      className={`rounded-xl border p-3.5 text-xs flex flex-col gap-1.5 ${
                        it.status === "BENAR"
                          ? "bg-emerald-50/60 border-emerald-200"
                          : it.status === "SEBAGIAN"
                          ? "bg-amber-50/70 border-amber-200"
                          : "bg-rose-50/60 border-rose-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span className="text-slate-800">
                          Soal {it.nomor} · {it.jenisLabel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            it.status === "BENAR"
                              ? "text-emerald-700"
                              : it.status === "SEBAGIAN"
                              ? "text-amber-700"
                              : "text-rose-700"
                          }`}
                        >
                          {it.status === "BENAR" ? (
                            <CheckCircle2 size={13} />
                          ) : (
                            <XCircle size={13} />
                          )}
                          {it.status}
                        </span>
                      </div>
                      <p className="font-semibold text-slate-900 leading-snug">
                        {it.pertanyaan}
                      </p>
                      <p className="text-slate-700">
                        <strong>Jawaban Siswa:</strong>{" "}
                        {it.ringkasanJawabanSiswa}
                      </p>
                      {it.status !== "BENAR" && (
                        <p className="text-emerald-800">
                          <strong>Kunci:</strong> {it.ringkasanKunci}
                        </p>
                      )}
                    </div>
                  ))}
              </div>
            )}

            {/* Items 7-8: Matching Rope Visual Replay */}
            {Array.isArray(content?.kuadran1?.jodohkan) &&
              content.kuadran1.jodohkan.length > 0 && (
                <div className="flex flex-col gap-4 pt-2">
                  <p className="text-xs font-bold text-violet-800 uppercase tracking-wider">
                    Tampilan Tali Berwarna Siswa (Soal 7 & 8 Menjodohkan)
                  </p>
                  {content.kuadran1.jodohkan.map((q, idx) => (
                    <React.Fragment key={idx}>
                      <MatchingRopeQuestion
                        questionNumber={7 + idx}
                        question={q}
                        value={ans?.kuadran1?.jodohkan?.[idx] || {}}
                        readOnly
                        showKey
                      />
                    </React.Fragment>
                  ))}
                </div>
              )}
          </div>

          {/* Kuadran 2 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-3">
            <h4 className="font-display font-bold text-slate-900 text-base">
              Kuadran 2 · Inferensi & Penalaran
            </h4>
            {content?.kuadran2?.paragrafTambahan && (
              <p className="text-xs italic text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                &ldquo;{content.kuadran2.paragrafTambahan}&rdquo;
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="font-bold text-slate-800 mb-1">
                  1. {content?.kuadran2?.pertanyaan1 || "Pertanyaan 1"}
                </p>
                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {cleanText(ans?.kuadran2?.p1, "(Tidak dijawab)")}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="font-bold text-slate-800 mb-1">
                  2. {content?.kuadran2?.pertanyaan2 || "Pertanyaan 2"}
                </p>
                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {cleanText(ans?.kuadran2?.p2, "(Tidak dijawab)")}
                </p>
              </div>
            </div>
          </div>

          {/* Kuadran 3 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-3">
            <h4 className="font-display font-bold text-slate-900 text-base">
              Kuadran 3 · Analisis Struktur Teks
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="font-bold text-slate-800 mb-1">Ide Pokok</p>
                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {cleanText(ans?.kuadran3?.idePokok, "(Tidak dijawab)")}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="font-bold text-slate-800 mb-1">
                  Detail Pendukung
                </p>
                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {cleanText(ans?.kuadran3?.detailPendukung, "(Tidak dijawab)")}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="font-bold text-slate-800 mb-1">Kesimpulan</p>
                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {cleanText(ans?.kuadran3?.kesimpulan, "(Tidak dijawab)")}
                </p>
              </div>
            </div>
          </div>

          {/* Kuadran 4 */}
          {Array.isArray(content?.kuadran4) && content.kuadran4.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-3">
              <h4 className="font-display font-bold text-slate-900 text-base">
                Kuadran 4 · Kosakata & Konteks
              </h4>
              <div className="flex flex-col gap-2.5">
                {content.kuadran4.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs flex flex-col gap-1"
                  >
                    <p className="text-slate-800 leading-relaxed">
                      <strong>{idx + 1}. </strong>
                      {renderUnderlinedSentence(item.kalimat)}
                    </p>
                    <p className="text-slate-700">
                      <strong>Jawaban Siswa ({item.kata}):</strong>{" "}
                      {cleanText(ans?.kuadran4?.[idx], "(Tidak dijawab)")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    // Menulis Bebas Answers
    const fw = sub.answers?.freewriting || {};
    const selectedWords: string[] = Array.isArray(fw.selectedWords)
      ? fw.selectedWords
      : [];
    const framework = fw.framework || {};
    const reflection = fw.reflection || {};

    return (
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-3">
          <h4 className="font-display font-bold text-slate-900 text-base">
            Kosa Kata Pilihan Siswa ({selectedWords.length} kata)
          </h4>
          {selectedWords.length > 0 ? (
            <p className="text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              {selectedWords.join(" · ")}
            </p>
          ) : (
            <p className="text-xs text-slate-500">Tidak ada data kosa kata.</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-3">
          <h4 className="font-display font-bold text-slate-900 text-base">
            Kerangka Tulisan
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="font-bold text-slate-800 mb-1">Ide Pokok</p>
              <p className="text-slate-700 leading-relaxed">
                {cleanText(framework.idePokok, "-")}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="font-bold text-slate-800 mb-1">Detail Pendukung</p>
              <p className="text-slate-700 leading-relaxed">
                {cleanText(framework.detailPendukung, "-")}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="font-bold text-slate-800 mb-1">Kesimpulan</p>
              <p className="text-slate-700 leading-relaxed">
                {cleanText(framework.kesimpulan, "-")}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-2">
          <h4 className="font-display font-bold text-slate-900 text-base">
            Paragraf Hasil Tulisan Siswa
          </h4>
          <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap bg-slate-50 border border-slate-200 rounded-xl p-4">
            {cleanText(fw.paragraph, "(Paragraf kosong)")}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-3">
          <h4 className="font-display font-bold text-slate-900 text-base">
            Refleksi Diri Siswa
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="font-bold text-slate-800 mb-1">
                Kata yang baru dipelajari:
              </p>
              <p className="text-slate-700">
                {cleanText(reflection.newWords, "-")}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="font-bold text-slate-800 mb-1">
                Hal menarik dari tulisan ini:
              </p>
              <p className="text-slate-700">
                {cleanText(reflection.interesting, "-")}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <GuruLayout user={user}>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-amber-700 mb-1">
            Portal Literasi · Pemantauan Mandiri
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Data Latihan Mandiri
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Periksa semua hasil latihan <strong>Membaca &amp; Menjawab</strong>{" "}
            serta <strong>Menulis Bebas</strong> siswa, lengkap dengan sortir
            tanggal, bulan, kelas, dan nama siswa.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          <span>Muat Ulang Data</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 4 Compact KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">
              Total Latihan Ditampilkan
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {kpis.total}
            </p>
            <p className="text-[11px] text-slate-400 font-medium tabular-nums">
              dari {submissions.length} total data
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <BookOpenCheck size={20} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">
              Membaca &amp; Menulis
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {kpis.readingCount}{" "}
              <span className="text-sm font-bold text-slate-400">/</span>{" "}
              {kpis.writingCount}
            </p>
            <p className="text-[11px] text-slate-400 font-medium">
              Membaca · Menulis Bebas
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
            <ClipboardList size={20} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">
              Rata-Rata Skor
            </p>
            <p className="font-display text-2xl font-extrabold text-emerald-700 tabular-nums mt-0.5">
              {kpis.avgScore}
              <span className="text-xs font-bold text-slate-400">/10</span>
            </p>
            <p className="text-[11px] text-slate-400 font-medium">
              skala penilaian literasi
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Award size={20} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">
              Siswa Aktif Berlatih
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {kpis.activeStudents}
            </p>
            <p className="text-[11px] text-slate-400 font-medium">
              peserta didik unik
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
            <Users size={20} />
          </div>
        </div>
      </div>

      {/* Filter & Sort Controls Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Filter size={14} className="text-slate-500" />
            <span>Filter &amp; Sortir Data Latihan Mandiri</span>
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Reset Filter</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Search */}
          <div className="relative">
            <Search
              size={15}
              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama siswa atau topik..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400 bg-slate-50/50"
            />
          </div>

          {/* Filter Tanggal */}
          <div className="relative flex items-center">
            <Calendar
              size={14}
              className="text-slate-400 absolute left-3 pointer-events-none"
            />
            <input
              type="date"
              aria-label="Filter Tanggal"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-400 bg-slate-50/50"
            />
          </div>

          {/* Filter Bulan */}
          <select
            aria-label="Filter Bulan"
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-400 bg-slate-50/50 cursor-pointer"
          >
            <option value="ALL">Semua Bulan</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>

          {/* Filter Kelas */}
          <select
            aria-label="Filter Kelas"
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-400 bg-slate-50/50 cursor-pointer"
          >
            <option value="ALL">Semua Kelas</option>
            {availableClasses.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>

          {/* Filter Nama Siswa */}
          <select
            aria-label="Filter Nama Siswa"
            value={filterStudent}
            onChange={(e) => setFilterStudent(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-400 bg-slate-50/50 cursor-pointer"
          >
            <option value="ALL">Semua Nama Siswa</option>
            {availableStudents.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
                {st.kelas ? ` (Kelas ${st.kelas})` : ""}
              </option>
            ))}
          </select>

          {/* Filter Jenis Latihan */}
          <select
            aria-label="Filter Jenis Latihan"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as any)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-400 bg-slate-50/50 cursor-pointer"
          >
            <option value="ALL">Semua Jenis Kegiatan</option>
            <option value="reading_mandiri">Membaca &amp; Menjawab</option>
            <option value="writing_mandiri">Menulis Bebas</option>
          </select>

          {/* Sortir */}
          <div className="relative sm:col-span-2 flex items-center">
            <ArrowUpDown
              size={14}
              className="text-slate-500 absolute left-3 pointer-events-none"
            />
            <select
              aria-label="Urutkan Data"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-500 bg-white cursor-pointer"
            >
              <option value="tanggal_desc">Urutkan: Tanggal Terbaru</option>
              <option value="tanggal_asc">Urutkan: Tanggal Terlama</option>
              <option value="bulan_desc">Urutkan: Bulan Terbaru</option>
              <option value="bulan_asc">Urutkan: Bulan Terlama</option>
              <option value="kelas_asc">Urutkan: Kelas (A – Z)</option>
              <option value="kelas_desc">Urutkan: Kelas (Z – A)</option>
              <option value="nama_asc">Urutkan: Nama Siswa (A – Z)</option>
              <option value="nama_desc">Urutkan: Nama Siswa (Z – A)</option>
              <option value="skor_desc">Urutkan: Skor Tertinggi</option>
              <option value="skor_asc">Urutkan: Skor Terendah</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Master-Detail Workspace */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 size={28} className="animate-spin text-amber-600" />
          <p className="text-sm font-semibold">
            Memuat data Latihan Mandiri siswa...
          </p>
        </div>
      ) : filteredSubmissions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
            <BookOpenCheck size={24} />
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            {submissions.length === 0
              ? "Belum Ada Siswa yang Mengerjakan Latihan Mandiri"
              : "Tidak Ada Data yang Cocok dengan Filter"}
          </h3>
          <p className="text-sm text-slate-500 max-w-md">
            {submissions.length === 0
              ? "Saat siswa mengerjakan menu Latihan Mandiri (Membaca & Menjawab atau Menulis Bebas), seluruh hasilnya akan langsung muncul di sini."
              : "Coba ubah pilihan tanggal, bulan, kelas, atau nama siswa untuk melihat data lainnya."}
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-1 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              Reset Semua Filter
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Master List */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs font-bold text-slate-500">
              <span>Daftar Latihan ({filteredSubmissions.length})</span>
              <span className="font-mono text-[11px] text-slate-400">
                Skor /10
              </span>
            </div>

            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredSubmissions.map((item) => {
                const isSelected = selectedSubmission?.id === item.id;
                const isReading = item.activityType === "reading_mandiri";
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      isSelected
                        ? "bg-amber-50/90"
                        : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {item.resolvedName}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500 mt-0.5 truncate">
                        Kelas {item.resolvedClass} ·{" "}
                        <span
                          className={
                            isReading ? "text-sky-700" : "text-emerald-700"
                          }
                        >
                          {isReading ? "Membaca" : "Menulis Bebas"}
                        </span>{" "}
                        · {formatShortDateId(item.submittedAt)}
                      </p>
                      <p className="text-xs text-slate-600 mt-1 truncate">
                        {item.title || item.topic}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`font-mono text-base font-extrabold tabular-nums ${
                          item.resolvedScore === null
                            ? "text-slate-400"
                            : item.resolvedScore >= 8
                            ? "text-emerald-700"
                            : item.resolvedScore >= 6
                            ? "text-sky-700"
                            : "text-amber-700"
                        }`}
                      >
                        {item.resolvedScore !== null
                          ? item.resolvedScore.toFixed(1)
                          : "—"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Detail Panel */}
          {selectedSubmission && (
            <div className="lg:col-span-8 flex flex-col gap-4">
              {/* Detail Header Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500 mb-1">
                      <span
                        className={
                          selectedSubmission.activityType === "reading_mandiri"
                            ? "text-sky-700"
                            : "text-emerald-700"
                        }
                      >
                        {selectedSubmission.activityType === "reading_mandiri"
                          ? "Membaca & Menjawab (4 Kuadran)"
                          : "Menulis Bebas"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Kelas {selectedSubmission.resolvedClass}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        NISN {selectedSubmission.resolvedNisn}
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-extrabold text-slate-900 leading-tight">
                      {selectedSubmission.resolvedName}
                    </h2>
                    <p className="text-sm font-semibold text-slate-700 mt-1">
                      {selectedSubmission.title || selectedSubmission.topic}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Dikerjakan pada{" "}
                      <span className="font-semibold text-slate-700">
                        {formatDateTimeId(selectedSubmission.submittedAt)}
                      </span>{" "}
                      ({formatMonthLabel(selectedSubmission.resolvedMonthKey)})
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <div className="text-right">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Skor Akhir
                      </span>
                      <span className="font-mono text-3xl font-extrabold text-slate-900 tabular-nums leading-none">
                        {selectedSubmission.resolvedScore !== null
                          ? selectedSubmission.resolvedScore.toFixed(1)
                          : "—"}
                        <span className="text-sm font-bold text-slate-400">
                          /10
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={reanalyzingId === selectedSubmission.id}
                        onClick={() => handleReanalyze(selectedSubmission)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {reanalyzingId === selectedSubmission.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Sparkles size={13} className="text-[#ffca13]" />
                        )}
                        <span>
                          {selectedSubmission.analysis
                            ? "Analisis Ulang"
                            : "Analisis AI"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(selectedSubmission)}
                        title="Hapus data latihan ini"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 size={13} />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                </div>

                {actionNotice && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
                      actionNotice.type === "success"
                        ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                        : "bg-rose-50 border border-rose-200 text-rose-800"
                    }`}
                  >
                    <span>{actionNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setActionNotice(null)}
                      className="cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {/* Detail Section Tabs */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <div className="inline-flex rounded-xl bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setDetailTab("review")}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        detailTab === "review"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Award size={14} />
                      <span>Review &amp; Skor Gemini</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab("answers")}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        detailTab === "answers"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <FileText size={14} />
                      <span>Jawaban Lengkap Siswa</span>
                    </button>
                  </div>

                  {detailTab === "review" && selectedSubmission.analysis && (
                    <div className="inline-flex rounded-xl bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => setReviewRegister("formal")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          reviewRegister === "formal"
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Laporan Baku (Siswa)
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewRegister("student")}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          reviewRegister === "student"
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <Eye size={12} />
                        <span>Tampilan Siswa (Kamu)</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Detail Body */}
              {detailTab === "review" ? (
                reviewRegister === "formal" || !selectedSubmission.analysis ? (
                  renderFormalReview(selectedSubmission)
                ) : (
                  <StudentReflectionReview
                    analysis={selectedSubmission.analysis}
                    assessment={{
                      type:
                        selectedSubmission.activityType === "writing_mandiri"
                          ? "freewriting"
                          : "reading",
                      topic: selectedSubmission.topic,
                      title: selectedSubmission.title,
                      content: selectedSubmission.content,
                    }}
                    answers={selectedSubmission.answers}
                    showStimulusToggle
                  />
                )
              ) : (
                renderStudentAnswers(selectedSubmission)
              )}
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 flex flex-col gap-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Hapus Data Latihan Mandiri?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Data latihan <strong>{deleteTarget.resolvedName}</strong> (
                  {deleteTarget.title || deleteTarget.topic}) akan dihapus
                  permanen dan tidak dapat dikembalikan.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 size={13} className="animate-spin" />}
                <span>Ya, Hapus Data</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </GuruLayout>
  );
}
