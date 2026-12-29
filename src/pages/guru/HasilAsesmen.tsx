import React, { useState, useEffect, useMemo } from "react";
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  limit,
} from "../../lib/sheetsDb";
import { db } from "../../firebase";
import GuruLayout from "../../components/GuruLayout";
import LaporanSiswaPrintModal, {
  StudentInfo,
  getAssessmentTitle,
  getResponseScore,
  getCategoryInfo,
  safeString,
  toStringArray,
  safeFormatDate,
} from "../../components/LaporanSiswaPrintModal";
import StudentReflectionReview from "../../components/StudentReflectionReview";
import MatchingRopeQuestion from "../../components/MatchingRopeQuestion";
import { ensureFormalStudentTone } from "../../lib/literasiReview";
import {
  gradeLatihanK1,
  isVariedK1Content,
  LatihanReadingAnswers,
} from "../../lib/latihanMandiri";
import {
  getAssessmentTypeLabel,
  getAssessmentTypeShortLabel,
  isPdfReadingType,
} from "../../lib/assessmentTypes";
import {
  CheckCircle,
  AlertCircle,
  Bot,
  BrainCircuit,
  PenTool,
  LayoutTemplate,
  MessageSquare,
  FileText,
  Trash2,
  Printer,
  Users,
  KeyRound,
  Search,
  BookOpen,
  BookMarked,
  Calendar,
  Award,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lightbulb,
  X,
} from "lucide-react";

type ViewMode = "token" | "student";

export default function HasilAsesmen({ user }: { user: any }) {
  const [viewMode, setViewMode] = useState<ViewMode>("token");

  // Core data fetched from Firestore
  const [assessments, setAssessments] = useState<any[]>([]);
  const [students, setStudents] = useState<StudentInfo[]>([]);
  const [allResponses, setAllResponses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Selection states
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string>("");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [studentSearch, setStudentSearch] = useState<string>("");
  const [studentTypeFilter, setStudentTypeFilter] = useState<
    "all" | "reading" | "reading_pdf" | "freewriting"
  >("all");
  const [selectedResponseId, setSelectedResponseId] = useState<string | null>(
    null
  );

  // Action states
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisViewTab, setAnalysisViewTab] = useState<"formal" | "student">(
    "formal"
  );
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText: string;
    confirmStyle: string;
    action: () => void;
  } | null>(null);

  // Print Report Modal state
  const [printTarget, setPrintTarget] = useState<{
    student: StudentInfo;
    initialResponseId?: string;
  } | null>(null);
  const [showTestedMaterial, setShowTestedMaterial] = useState(true);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const fetchAllData = async () => {
    if (!user?.uid) return;
    setLoading(true);
    try {
      const [asmSnap, stuSnap, respSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "assessments"),
            where("teacherId", "==", user.uid),
            limit(100)
          )
        ),
        getDocs(
          query(
            collection(db, "students"),
            where("teacherId", "==", user.uid),
            limit(300)
          )
        ),
        getDocs(
          query(
            collection(db, "assessment_responses"),
            where("status", "==", "submitted"),
            limit(500)
          )
        ),
      ]);

      const teacherAssessments = asmSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as any))
        .sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() -
            new Date(a.createdAt || 0).getTime()
        );

      const teacherAssessmentIds = new Set(teacherAssessments.map((a) => a.id));

      const submittedResponses = respSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as any))
        .filter((r) => teacherAssessmentIds.has(r.assessmentId))
        .sort(
          (a, b) =>
            new Date(b.submittedAt || 0).getTime() -
            new Date(a.submittedAt || 0).getTime()
        );

      const teacherStudents: StudentInfo[] = stuSnap.docs
        .map((d) => {
          const data = d.data() as any;
          const namaLengkap =
            safeString(data.namaLengkap) ||
            safeString(data.namaPanggilan) ||
            d.id;
          return {
            id: d.id,
            namaLengkap,
            namaPanggilan: safeString(data.namaPanggilan),
            nisn: safeString(data.nisn),
            nis: safeString(data.nis),
            kelas: safeString(data.kelas) || "6",
            fase: safeString(data.fase) || "C",
            semester: safeString(data.semester) || "1",
            tahunAjaran: safeString(data.tahunAjaran),
            username: safeString(data.username) || d.id,
          } as StudentInfo & { username?: string };
        })
        .sort((a, b) =>
          safeString(a.namaLengkap).localeCompare(
            safeString(b.namaLengkap),
            "id"
          )
        );

      setAssessments(teacherAssessments);
      setStudents(teacherStudents);
      setAllResponses(submittedResponses);

      // Default selected assessment (first that has responses)
      const withResponses = teacherAssessments.filter((a) =>
        submittedResponses.some((r) => r.assessmentId === a.id)
      );
      setSelectedAssessmentId((prev) => {
        if (prev && withResponses.some((a) => a.id === prev)) return prev;
        return withResponses[0]?.id || "";
      });
    } catch (error) {
      console.error("Error fetching hasil asesmen data:", error);
      showNotice("error", "Gagal memuat data hasil asesmen dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.uid) {
      fetchAllData();
    }
  }, [user?.uid]);

  const assessmentsMap = useMemo(() => {
    const map: Record<string, any> = {};
    assessments.forEach((a) => {
      map[a.id] = a;
    });
    return map;
  }, [assessments]);

  const assessmentsWithResponses = useMemo(() => {
    return assessments.filter((a) =>
      allResponses.some((r) => r.assessmentId === a.id)
    );
  }, [assessments, allResponses]);

  // Helper: find which student object matches a response
  const findStudentForResponse = (resp: any): StudentInfo => {
    const respSid = safeString(resp?.studentId);
    const match = students.find(
      (s: any) =>
        safeString(s.id) === respSid ||
        (s.username && safeString(s.username) === respSid) ||
        (s.nisn && safeString(s.nisn) === respSid)
    );
    if (match) return match;
    return {
      id: respSid || resp?.id || "unknown",
      namaLengkap: safeString(resp?.studentName) || "Siswa",
      namaPanggilan: safeString(resp?.studentName),
      nisn: respSid && respSid !== "unknown" ? respSid : "",
      kelas: "6",
      fase: "C",
    };
  };

  // Build unified student directory (registered students + any extra students found in responses)
  const studentDirectory = useMemo(() => {
    const list: Array<StudentInfo & { responses: any[] }> = [];
    const matchedResponseIds = new Set<string>();

    students.forEach((s: any) => {
      const stuResponses = allResponses.filter((r) => {
        const respSid = safeString(r.studentId);
        const isMatch =
          respSid === safeString(s.id) ||
          (s.username && respSid === safeString(s.username)) ||
          (s.nisn && respSid === safeString(s.nisn));
        if (isMatch) matchedResponseIds.add(r.id);
        return isMatch;
      });
      list.push({ ...s, responses: stuResponses });
    });

    // Include any responses whose studentId wasn't in the registered student table
    const orphanMap: Record<string, StudentInfo & { responses: any[] }> = {};
    allResponses.forEach((r) => {
      if (matchedResponseIds.has(r.id)) return;
      const respSid = safeString(r.studentId);
      const respName = safeString(r.studentName);
      const key = respSid || respName || r.id;
      if (!orphanMap[key]) {
        orphanMap[key] = {
          id: key,
          namaLengkap: respName || key,
          namaPanggilan: respName,
          nisn: key !== "unknown" ? key : "",
          kelas: "6",
          fase: "C",
          responses: [],
        };
      }
      orphanMap[key].responses.push(r);
    });

    const combined = [...list, ...Object.values(orphanMap)];
    // Sort: students with responses first, then alphabetically
    combined.sort((a, b) => {
      if (b.responses.length !== a.responses.length) {
        return b.responses.length - a.responses.length;
      }
      return safeString(a.namaLengkap).localeCompare(
        safeString(b.namaLengkap),
        "id"
      );
    });
    return combined;
  }, [students, allResponses]);

  // Auto-select first student with responses when entering student mode
  useEffect(() => {
    if (viewMode === "student" && !selectedStudentId && studentDirectory.length > 0) {
      setSelectedStudentId(studentDirectory[0].id);
    }
  }, [viewMode, selectedStudentId, studentDirectory]);

  const filteredStudentDirectory = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return studentDirectory;
    return studentDirectory.filter(
      (s) =>
        safeString(s.namaLengkap).toLowerCase().includes(q) ||
        safeString(s.namaPanggilan).toLowerCase().includes(q) ||
        safeString(s.nisn).toLowerCase().includes(q)
    );
  }, [studentDirectory, studentSearch]);

  const activeStudent = useMemo(() => {
    return (
      filteredStudentDirectory.find((s) => s.id === selectedStudentId) ||
      filteredStudentDirectory[0] ||
      null
    );
  }, [filteredStudentDirectory, selectedStudentId]);

  // Responses shown in the left list depending on current mode
  const tokenModeResponses = useMemo(() => {
    if (!selectedAssessmentId) return [];
    return allResponses.filter((r) => r.assessmentId === selectedAssessmentId);
  }, [allResponses, selectedAssessmentId]);

  const studentModeResponses = useMemo(() => {
    if (!activeStudent) return [];
    return activeStudent.responses.filter((r) => {
      const asm = assessmentsMap[r.assessmentId];
      if (studentTypeFilter === "all") return true;
      if (studentTypeFilter === "freewriting") return asm?.type === "freewriting";
      if (studentTypeFilter === "reading_pdf") return asm?.type === "reading_pdf";
      return asm?.type !== "freewriting" && asm?.type !== "reading_pdf";
    });
  }, [activeStudent, studentTypeFilter, assessmentsMap]);

  // Active selected response
  const selectedResponse = useMemo(() => {
    const pool =
      viewMode === "token" ? tokenModeResponses : studentModeResponses;
    if (!selectedResponseId) return null;
    return pool.find((r) => r.id === selectedResponseId) || null;
  }, [viewMode, tokenModeResponses, studentModeResponses, selectedResponseId]);

  // Auto-select first response when switching student in Student Mode so details appear right away
  useEffect(() => {
    if (viewMode === "student") {
      if (studentModeResponses.length > 0) {
        setSelectedResponseId((prev) =>
          studentModeResponses.some((r) => r.id === prev)
            ? prev
            : studentModeResponses[0].id
        );
      } else {
        setSelectedResponseId(null);
      }
    }
  }, [viewMode, activeStudent?.id, studentTypeFilter, studentModeResponses.length]);

  const activeAssessmentForSelected = selectedResponse
    ? assessmentsMap[selectedResponse.assessmentId]
    : assessmentsMap[selectedAssessmentId];

  // Student summary metrics for Student Mode banner
  const activeStudentStats = useMemo(() => {
    if (!activeStudent) return null;
    const resps = activeStudent.responses;
    const readingCount = resps.filter(
      (r) => assessmentsMap[r.assessmentId]?.type !== "freewriting"
    ).length;
    const writingCount = resps.filter(
      (r) => assessmentsMap[r.assessmentId]?.type === "freewriting"
    ).length;
    const scores = resps
      .map((r) => getResponseScore(r, assessmentsMap[r.assessmentId]))
      .filter((s): s is number => s !== null);
    const avg =
      scores.length > 0
        ? Number(
            (scores.reduce((acc, s) => acc + s, 0) / scores.length).toFixed(1)
          )
        : null;
    return {
      total: resps.length,
      readingCount,
      writingCount,
      gradedCount: scores.length,
      avg,
      category: getCategoryInfo(avg),
    };
  }, [activeStudent, assessmentsMap]);

  const handleAnalyze = async () => {
    if (!selectedResponse) return;
    const assessment = assessmentsMap[selectedResponse.assessmentId];
    if (!assessment) return;

    setAnalyzing(true);
    try {
      const endpoint =
        assessment.type === "freewriting"
          ? "/api/analyze-freewriting"
          : "/api/analyze-response";

      const k1Summary =
        assessment.type !== "freewriting" &&
        isVariedK1Content(assessment.content?.kuadran1)
          ? gradeLatihanK1(
              assessment.content.kuadran1,
              selectedResponse.answers?.kuadran1 as LatihanReadingAnswers["kuadran1"]
            )
          : null;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assessment,
          response: selectedResponse,
          ...(k1Summary ? { k1Summary } : {}),
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        showNotice(
          "error",
          errBody?.error ||
            "Gagal menganalisis jawaban dengan AI. Silakan coba lagi."
        );
        return;
      }

      const analysisData = await res.json();

      // Update local state
      setAllResponses((prev) =>
        prev.map((r) =>
          r.id === selectedResponse.id
            ? { ...r, analysis: analysisData, ...(k1Summary ? { k1Summary } : {}) }
            : r
        )
      );

      // Save to Firestore
      await updateDoc(doc(db, "assessment_responses", selectedResponse.id), {
        analysis: analysisData,
        ...(k1Summary ? { k1Summary } : {}),
      });

      showNotice("success", "Analisis AI Gemini berhasil diperbarui.");
    } catch (error) {
      console.warn("Gagal menganalisis jawaban:", error);
      showNotice(
        "error",
        "Gagal menghubungkan ke layanan analisis AI. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleClearData = () => {
    if (!selectedAssessmentId) return;
    const assessment = assessmentsMap[selectedAssessmentId];

    setConfirmModal({
      isOpen: true,
      title: "Bersihkan Data Asesmen?",
      message: `Apakah Anda yakin ingin menghapus SEMUA data jawaban siswa untuk asesmen "${getAssessmentTitle(
        assessment
      )}" (${assessment?.token || "-"})?\nData yang dihapus tidak dapat dikembalikan.`,
      confirmText: "Hapus Semua Data",
      confirmStyle: "bg-red-600 hover:bg-red-700 text-white",
      action: async () => {
        setConfirmModal(null);
        setLoading(true);
        try {
          for (const response of tokenModeResponses) {
            await deleteDoc(doc(db, "assessment_responses", response.id));
          }
          showNotice(
            "success",
            "Semua data jawaban siswa untuk asesmen ini berhasil dihapus."
          );
          setSelectedResponseId(null);
          await fetchAllData();
        } catch (error) {
          console.error("Error clearing data:", error);
          showNotice("error", "Gagal menghapus data asesmen.");
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const openPrintForStudent = (student: StudentInfo, initialRespId?: string) => {
    setPrintTarget({ student, initialResponseId: initialRespId });
  };

  // Responses for whichever student is currently being printed
  const printTargetResponses = useMemo(() => {
    if (!printTarget) return [];
    const targetId = safeString(printTarget.student.id);
    const found = studentDirectory.find((s) => safeString(s.id) === targetId);
    if (found) return found.responses;
    return allResponses.filter((r) => safeString(r.studentId) === targetId);
  }, [printTarget, studentDirectory, allResponses]);

  const isSelectedFreewriting =
    activeAssessmentForSelected?.type === "freewriting";

  return (
    <GuruLayout user={user}>
      <div className={printTarget ? "print:hidden flex flex-col gap-6" : "flex flex-col gap-6"}>
        {/* Header & Mode Switcher */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-800">
              Hasil Asesmen & Analisis
            </h1>
            <p className="text-sm text-slate-500 font-medium">
              Kelompokkan hasil berdasarkan token asesmen atau telusuri riwayat
              lengkap per nama siswa beserta cetak laporan anak.
            </p>
          </div>

          {/* Segmented View Mode Toggle */}
          <div className="flex items-center gap-1 bg-white border border-slate-200 p-1.5 rounded-2xl shadow-sm self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                setViewMode("token");
                setSelectedResponseId(null);
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === "token"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <KeyRound size={15} />
              <span>Berdasarkan Token</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode("student");
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === "student"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Users size={15} />
              <span>Berdasarkan Nama Siswa</span>
            </button>
          </div>
        </header>

        {/* Inline Notice Banner */}
        {notice && (
          <div
            className={`rounded-2xl px-4 py-3 border text-sm font-semibold flex items-center justify-between gap-3 ${
              notice.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === "success" ? (
                <CheckCircle size={18} className="shrink-0" />
              ) : (
                <AlertCircle size={18} className="shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              onClick={() => setNotice(null)}
              className="p-1 hover:bg-black/5 rounded-lg"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Filter Bar */}
        {viewMode === "token" ? (
          <div className="bg-white rounded-3xl p-5 md:p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row gap-4 items-stretch md:items-center">
            <div className="font-bold text-slate-700 text-sm whitespace-nowrap flex items-center gap-2">
              <KeyRound size={16} className="text-blue-600" />
              Pilih Asesmen (Token):
            </div>
            <select
              className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-medium outline-none focus:border-blue-500 transition-colors min-w-[220px]"
              value={selectedAssessmentId}
              onChange={(e) => {
                setSelectedAssessmentId(e.target.value);
                setSelectedResponseId(null);
              }}
            >
              {assessmentsWithResponses.map((a) => {
                const count = allResponses.filter(
                  (r) => r.assessmentId === a.id
                ).length;
                const typeLabel = getAssessmentTypeShortLabel(a.type);
                return (
                  <option key={a.id} value={a.id}>
                    {getAssessmentTitle(a)} — Token: {a.token} ({typeLabel} ·{" "}
                    {count} siswa)
                  </option>
                );
              })}
              {assessmentsWithResponses.length === 0 && (
                <option value="">Belum ada asesmen dengan jawaban</option>
              )}
            </select>
            <button
              onClick={handleClearData}
              disabled={!selectedAssessmentId || tokenModeResponses.length === 0}
              className="bg-red-50 hover:bg-red-100 text-red-600 disabled:opacity-50 disabled:cursor-not-allowed font-bold py-3 px-4 text-sm rounded-xl transition-colors shadow-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Trash2 size={16} /> Bersihkan Data
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-3xl p-5 md:p-6 border border-slate-200 shadow-sm flex flex-col gap-4">
            <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center">
              {/* Search Student */}
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  size={16}
                  className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Cari nama siswa atau NISN..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm font-medium outline-none focus:border-blue-500 focus:bg-white transition-colors"
                />
              </div>

              {/* Select Student Dropdown */}
              <div className="flex items-center gap-3 flex-1 min-w-[240px]">
                <span className="font-bold text-slate-700 text-sm whitespace-nowrap hidden sm:inline">
                  Nama Siswa:
                </span>
                <select
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 transition-colors"
                  value={activeStudent?.id || ""}
                  onChange={(e) => {
                    setSelectedStudentId(e.target.value);
                    setSelectedResponseId(null);
                  }}
                >
                  {filteredStudentDirectory.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.namaLengkap}
                      {s.nisn ? ` (${s.nisn})` : ""} — {s.responses.length}{" "}
                      asesmen
                    </option>
                  ))}
                  {filteredStudentDirectory.length === 0 && (
                    <option value="">Siswa tidak ditemukan</option>
                  )}
                </select>
              </div>
            </div>

            {/* Active Student Summary Card + Print Report Button */}
            {activeStudent && activeStudentStats && (
              <div className="pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white font-display font-extrabold text-lg flex items-center justify-center shadow-sm shrink-0">
                    {(safeString(activeStudent.namaLengkap) || "S")
                      .charAt(0)
                      .toUpperCase()}
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-extrabold text-slate-800 leading-tight">
                      {activeStudent.namaLengkap}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium mt-0.5">
                      <span>NISN: {activeStudent.nisn || activeStudent.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Kelas {activeStudent.kelas || "6"} / Fase{" "}
                        {activeStudent.fase || "C"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {activeStudentStats.total} Asesmen (
                        {activeStudentStats.readingCount} Membaca,{" "}
                        {activeStudentStats.writingCount} Menulis)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-indigo-700 tabular-nums">
                        Rata-rata:{" "}
                        {activeStudentStats.avg !== null
                          ? `${activeStudentStats.avg}/10 (${activeStudentStats.category.label})`
                          : "Belum dinilai"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Type Filter in Student Mode */}
                  <select
                    value={studentTypeFilter}
                    onChange={(e) =>
                      setStudentTypeFilter(e.target.value as any)
                    }
                    className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="all">Semua Jenis Asesmen</option>
                    <option value="reading">Membaca & Menjawab</option>
                    <option value="reading_pdf">Membaca & Menjawab (PDF)</option>
                    <option value="freewriting">Menulis Bebas</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => openPrintForStudent(activeStudent)}
                    disabled={activeStudent.responses.length === 0}
                    className="flex items-center gap-2 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm px-5 py-2.5 rounded-xl transition-all shadow-sm whitespace-nowrap shrink-0"
                  >
                    <Printer size={16} />
                    <span>Cetak Laporan Anak</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main 2-Zone Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LEFT PANEL: Student List (Token Mode) OR Assessment History List (Student Mode) */}
          <div className="col-span-1 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[640px]">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50">
              {viewMode === "token" ? (
                <>
                  <h2 className="font-bold text-slate-800">Daftar Siswa</h2>
                  <p className="text-xs text-slate-500">
                    {tokenModeResponses.length} siswa telah mengumpulkan jawaban
                  </p>
                </>
              ) : (
                <>
                  <h2 className="font-bold text-slate-800">
                    Riwayat Asesmen Siswa
                  </h2>
                  <p className="text-xs text-slate-500">
                    {studentModeResponses.length} tes asesmen yang telah diikuti
                  </p>
                </>
              )}
            </div>

            <div className="overflow-y-auto flex-1 p-2.5 custom-scrollbar">
              {loading ? (
                <div className="p-6 text-center text-slate-500 text-sm">
                  Memuat data...
                </div>
              ) : viewMode === "token" ? (
                tokenModeResponses.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 text-sm">
                    Belum ada siswa yang mengumpulkan pada asesmen ini.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {tokenModeResponses.map((r) => {
                      const stu = findStudentForResponse(r);
                      const asm = assessmentsMap[r.assessmentId];
                      const sc = getResponseScore(r, asm);
                      return (
                        <button
                          key={r.id}
                          onClick={() => setSelectedResponseId(r.id)}
                          className={`text-left p-4 rounded-2xl border transition-all ${
                            selectedResponse?.id === r.id
                              ? "bg-blue-50 border-blue-300 shadow-sm"
                              : "bg-white border-slate-100 hover:border-blue-200 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex justify-between items-start gap-2 mb-1">
                            <div className="font-bold text-slate-800 text-sm leading-snug">
                              {stu.namaLengkap}
                            </div>
                            {sc !== null ? (
                              <span className="text-xs font-extrabold text-emerald-700 tabular-nums shrink-0">
                                {sc}/10
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-amber-600 shrink-0">
                                Belum dinilai
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 flex items-center gap-1.5">
                            <span>
                              {safeFormatDate(r.submittedAt, {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {safeFormatDate(r.submittedAt, {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : studentModeResponses.length === 0 ? (
                <div className="p-6 text-center text-slate-500 text-sm">
                  Siswa ini belum mengikuti asesmen sesuai filter yang dipilih.
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {studentModeResponses.map((r) => {
                    const asm = assessmentsMap[r.assessmentId];
                    const isFW = asm?.type === "freewriting";
                    const sc = getResponseScore(r, asm);
                    return (
                      <button
                        key={r.id}
                        onClick={() => setSelectedResponseId(r.id)}
                        className={`text-left p-4 rounded-2xl border transition-all flex flex-col gap-1.5 ${
                          selectedResponse?.id === r.id
                            ? "bg-blue-50 border-blue-300 shadow-sm"
                            : "bg-white border-slate-100 hover:border-blue-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div className="font-bold text-slate-800 text-sm leading-snug">
                            {getAssessmentTitle(asm)}
                          </div>
                          {sc !== null ? (
                            <span className="text-xs font-extrabold text-emerald-700 tabular-nums shrink-0">
                              {sc}/10
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-amber-600 shrink-0">
                              Menunggu
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 font-medium">
                          <span
                            className={
                              isFW
                                ? "text-fuchsia-700 font-semibold"
                                : isPdfReadingType(asm?.type)
                                ? "text-amber-700 font-semibold"
                                : "text-sky-700 font-semibold"
                            }
                          >
                            {getAssessmentTypeLabel(asm?.type)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">
                            Token: {asm?.token || "-"}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-400 flex items-center gap-1">
                          <Calendar size={11} />
                          <span>
                            {safeFormatDate(r.submittedAt, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANEL: Full Assessment Info + Raw Answers + AI Analysis */}
          <div className="col-span-1 lg:col-span-2 flex flex-col gap-5 pb-6">
            {!selectedResponse ? (
              <div className="bg-slate-100 border border-slate-200 border-dashed rounded-3xl h-[640px] flex flex-col items-center justify-center text-slate-400 p-8 text-center w-full">
                <FileText size={48} className="mb-4 opacity-50" />
                <p className="font-bold text-slate-600">
                  {viewMode === "token"
                    ? "Pilih siswa di panel sebelah kiri"
                    : "Pilih salah satu asesmen siswa di sebelah kiri"}
                </p>
                <p className="text-sm mt-1">
                  Untuk melihat jawaban lengkap, analisis AI Gemini, dan
                  mencetak laporan anak.
                </p>
              </div>
            ) : (
              <>
                {/* Selected Assessment Context Strip */}
                <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
                      <span
                        className={
                          isSelectedFreewriting
                            ? "text-fuchsia-700 font-bold"
                            : isPdfReadingType(activeAssessmentForSelected?.type)
                            ? "text-amber-700 font-bold"
                            : "text-sky-700 font-bold"
                        }
                      >
                        {getAssessmentTypeLabel(
                          activeAssessmentForSelected?.type
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        Token: {activeAssessmentForSelected?.token || "-"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Diserahkan:{" "}
                        {safeFormatDate(selectedResponse.submittedAt, {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-extrabold text-slate-800 mt-0.5">
                      {getAssessmentTitle(activeAssessmentForSelected)} —{" "}
                      <span className="text-blue-600">
                        {findStudentForResponse(selectedResponse).namaLengkap}
                      </span>
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openPrintForStudent(
                        findStudentForResponse(selectedResponse),
                        selectedResponse.id
                      )
                    }
                    className="flex items-center gap-2 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Printer size={15} />
                    <span>Cetak Laporan Anak</span>
                  </button>
                </div>

                {/* Side-by-side Raw Answers & AI Analysis */}
                <div className="flex flex-col xl:flex-row gap-6">
                  {/* Raw Answers Card (Left) */}
                  <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col gap-5 flex-1 min-w-[290px] max-h-[760px] overflow-y-auto custom-scrollbar">
                    <h3 className="text-base font-bold text-slate-800 border-b border-slate-100 pb-3 shrink-0 flex items-center gap-2">
                      <BookOpen size={18} className="text-blue-600" />
                      Bacaan & Data Jawaban Siswa
                    </h3>

                    {/* Reference Material: Tested Reading Passage / Freewriting Topic & Vocabulary */}
                    {activeAssessmentForSelected && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 overflow-hidden shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowTestedMaterial((v) => !v)}
                          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-amber-100/50 transition-colors"
                        >
                          <span className="text-xs font-extrabold text-amber-900 flex items-center gap-2">
                            <BookMarked size={15} className="text-amber-600 shrink-0" />
                            {isSelectedFreewriting
                              ? "Topik & Daftar Kosa Kata yang Diujikan"
                              : "Teks Bacaan & Paragraf yang Diujikan"}
                          </span>
                          {showTestedMaterial ? (
                            <ChevronUp size={15} className="text-amber-700 shrink-0" />
                          ) : (
                            <ChevronDown size={15} className="text-amber-700 shrink-0" />
                          )}
                        </button>

                        {showTestedMaterial && (
                          <div className="px-4 pb-4 pt-1 border-t border-amber-200/70 flex flex-col gap-3">
                            {isSelectedFreewriting ? (
                              <>
                                <p className="text-xs text-amber-950 font-semibold">
                                  Topik:{" "}
                                  <span className="font-bold">
                                    {getAssessmentTitle(
                                      activeAssessmentForSelected
                                    )}
                                  </span>
                                </p>
                                {toStringArray(
                                  activeAssessmentForSelected?.content?.kosaKata
                                ).length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {toStringArray(
                                      activeAssessmentForSelected.content
                                        .kosaKata
                                    ).map((word, idx) => {
                                      const chosen = toStringArray(
                                        selectedResponse.answers?.freewriting
                                          ?.selectedWords
                                      ).some(
                                        (w) =>
                                          w.toLowerCase() === word.toLowerCase()
                                      );
                                      return (
                                        <span
                                          key={`${word}-${idx}`}
                                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                                            chosen
                                              ? "bg-emerald-100 border-emerald-300 text-emerald-900"
                                              : "bg-white border-amber-200 text-slate-600"
                                          }`}
                                        >
                                          {word}
                                          {chosen ? " ✓" : ""}
                                        </span>
                                      );
                                    })}
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                {activeAssessmentForSelected?.sourcePdf
                                  ?.fileName && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 bg-white/80 rounded-xl px-3 py-2 border border-amber-200/80">
                                    <span className="font-semibold truncate">
                                      {activeAssessmentForSelected.sourcePdf
                                        .sourceKind === "camera"
                                        ? "Foto Kamera:"
                                        : "Dokumen PDF:"}{" "}
                                      <strong>
                                        {
                                          activeAssessmentForSelected.sourcePdf
                                            .fileName
                                        }
                                      </strong>
                                    </span>
                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                      {activeAssessmentForSelected.sourcePdf
                                        .driveWebViewLink && (
                                        <a
                                          href={
                                            activeAssessmentForSelected
                                              .sourcePdf.driveWebViewLink
                                          }
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-blue-700 hover:underline font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                        >
                                          <span>Buka di Google Drive</span>
                                          <ExternalLink size={12} />
                                        </a>
                                      )}
                                      {Array.isArray(
                                        activeAssessmentForSelected.sourcePdf
                                          .additionalDriveLinks
                                      ) &&
                                        activeAssessmentForSelected.sourcePdf.additionalDriveLinks.map(
                                          (
                                            extra: {
                                              name: string;
                                              webViewLink: string;
                                            },
                                            idx: number
                                          ) => (
                                            <a
                                              key={extra.webViewLink || idx}
                                              href={extra.webViewLink}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="text-blue-700 hover:underline font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                            >
                                              <span>Foto {idx + 2}</span>
                                              <ExternalLink size={11} />
                                            </a>
                                          )
                                        )}
                                    </div>
                                  </div>
                                )}

                                {safeString(
                                  activeAssessmentForSelected?.content?.bacaan
                                ) ? (
                                  <div className="bg-white rounded-xl p-3.5 border border-amber-100 text-xs text-slate-800 whitespace-pre-line leading-relaxed max-h-56 overflow-y-auto custom-scrollbar">
                                    {safeString(
                                      activeAssessmentForSelected.content.bacaan
                                    )}
                                  </div>
                                ) : (
                                  <p className="text-xs text-amber-800 italic">
                                    Teks bacaan tidak tersedia pada data asesmen
                                    ini.
                                  </p>
                                )}

                                {safeString(
                                  activeAssessmentForSelected?.content?.kuadran2
                                    ?.paragrafTambahan
                                ) && (
                                  <div className="bg-emerald-50/80 rounded-xl p-3 border border-emerald-200 flex flex-col gap-1">
                                    <span className="text-[11px] font-extrabold text-emerald-800">
                                      Paragraf Tambahan (Acuan K2 · Inferensi)
                                    </span>
                                    <p className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                                      {safeString(
                                        activeAssessmentForSelected.content
                                          .kuadran2.paragrafTambahan
                                      )}
                                    </p>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {isSelectedFreewriting ? (
                      <div className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                          <span className="font-bold text-slate-500 text-xs">
                            Kosa Kata Terpilih
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {toStringArray(
                              selectedResponse.answers?.freewriting
                                ?.selectedWords
                            ).length > 0 ? (
                              toStringArray(
                                selectedResponse.answers?.freewriting
                                  ?.selectedWords
                              ).map((w, i) => (
                                <span
                                  key={i}
                                  className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg text-xs font-bold"
                                >
                                  {w}
                                </span>
                              ))
                            ) : (
                              <span className="text-sm text-slate-400">-</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-slate-500 text-xs">
                            Ide Pokok
                          </span>
                          <p className="text-slate-800 font-medium text-sm bg-slate-50 p-3 rounded-xl border border-slate-100">
                            {safeString(
                              selectedResponse.answers?.kuadran2?.idePokok
                            ) || "-"}
                          </p>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-slate-500 text-xs">
                            Detail Pendukung
                          </span>
                          <ul className="list-disc list-inside text-slate-800 font-medium text-sm bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
                            {toStringArray(
                              selectedResponse.answers?.kuadran2
                                ?.detailPendukung
                            ).length > 0 ? (
                              toStringArray(
                                selectedResponse.answers?.kuadran2
                                  ?.detailPendukung
                              ).map((d, i) => <li key={i}>{d}</li>)
                            ) : (
                              <li className="list-none text-slate-400">-</li>
                            )}
                          </ul>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-slate-500 text-xs">
                            Kesimpulan
                          </span>
                          <p className="text-slate-800 font-medium text-sm bg-slate-50 p-3 rounded-xl border border-slate-100">
                            {selectedResponse.answers?.kuadran2?.kesimpulan ||
                              "-"}
                          </p>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-slate-500 text-xs">
                            Paragraf Bebas
                          </span>
                          <p className="text-slate-800 font-medium text-sm bg-slate-50 p-4 rounded-xl border border-slate-100 whitespace-pre-line leading-relaxed">
                            {selectedResponse.answers?.kuadran3?.paragraf ||
                              "-"}
                          </p>
                        </div>

                        {/* Checklist Mandiri */}
                        {selectedResponse.answers?.freewriting?.checklist && (
                          <div className="flex flex-col gap-1">
                            <span className="font-bold text-slate-500 text-xs flex items-center gap-1.5">
                              <CheckSquare size={13} className="text-rose-500" />
                              Checklist Mandiri Siswa
                            </span>
                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs flex flex-col gap-1.5 text-slate-700">
                              {[
                                {
                                  key: "idePokok",
                                  label: "Ide pokok jelas",
                                },
                                {
                                  key: "detailPendukung",
                                  label: "Detail pendukung relevan",
                                },
                                {
                                  key: "runtut",
                                  label: "Kalimat runtut & padu",
                                },
                                {
                                  key: "semuaKosakata",
                                  label: "Semua kosa kata digunakan",
                                },
                                {
                                  key: "ejaan",
                                  label: "Ejaan & tanda baca tepat",
                                },
                              ].map((item) => {
                                const checked = Boolean(
                                  selectedResponse.answers.freewriting
                                    .checklist[item.key]
                                );
                                return (
                                  <div
                                    key={item.key}
                                    className="flex items-center gap-2"
                                  >
                                    <span
                                      className={
                                        checked
                                          ? "text-emerald-600 font-bold"
                                          : "text-slate-400"
                                      }
                                    >
                                      {checked ? "✓" : "○"}
                                    </span>
                                    <span
                                      className={
                                        checked
                                          ? "text-slate-800 font-medium"
                                          : "text-slate-400"
                                      }
                                    >
                                      {item.label}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-slate-500 text-xs">
                            Refleksi Diri
                          </span>
                          <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-sm flex flex-col gap-2 text-slate-700">
                            <p>
                              <strong>Paling Mudah:</strong>{" "}
                              {selectedResponse.answers?.freewriting?.refleksi
                                ?.mudah || "-"}
                            </p>
                            <p>
                              <strong>Paling Sulit:</strong>{" "}
                              {selectedResponse.answers?.freewriting?.refleksi
                                ?.sulit || "-"}
                            </p>
                            <p>
                              <strong>Langkah Selanjutnya:</strong>{" "}
                              {selectedResponse.answers?.freewriting?.refleksi
                                ?.langkahSelanjutnya || "-"}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Kuadran 1 */}
                        {isVariedK1Content(activeAssessmentForSelected?.content?.kuadran1) ? (
                          (() => {
                            const k1Summary =
                              selectedResponse.k1Summary?.items?.length > 0
                                ? selectedResponse.k1Summary
                                : gradeLatihanK1(
                                    activeAssessmentForSelected.content.kuadran1,
                                    selectedResponse.answers
                                      ?.kuadran1 as LatihanReadingAnswers["kuadran1"]
                                  );
                            return (
                              <div className="flex flex-col gap-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                                    <PenTool size={14} className="text-blue-500" /> K1:
                                    Memahami Isi Bacaan (8 Soal Bervariasi)
                                  </h4>
                                  <span className="text-xs font-extrabold text-sky-800 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg tabular-nums">
                                    {k1Summary.poinDiperoleh} / {k1Summary.totalSoal} poin · Skor {k1Summary.skorSkala10}/10
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 gap-2.5">
                                  {k1Summary.items
                                    .filter((it: any) => it.jenis !== "jodohkan")
                                    .map((it: any) => (
                                      <div
                                        key={it.nomor}
                                        className={`rounded-xl border p-3.5 text-xs flex flex-col gap-1.5 ${
                                          it.status === "BENAR"
                                            ? "bg-emerald-50/60 border-emerald-200"
                                            : it.status === "SEBAGIAN"
                                            ? "bg-amber-50/60 border-amber-200"
                                            : "bg-rose-50/60 border-rose-200"
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-bold text-slate-700">
                                            Soal {it.nomor} · {it.jenisLabel}
                                          </span>
                                          <span
                                            className={`font-extrabold ${
                                              it.status === "BENAR"
                                                ? "text-emerald-700"
                                                : it.status === "SEBAGIAN"
                                                ? "text-amber-700"
                                                : "text-rose-700"
                                            }`}
                                          >
                                            {it.status} ({Math.round(it.skorSoal * 100)}%)
                                          </span>
                                        </div>
                                        <p className="font-semibold text-slate-800">
                                          {it.pertanyaan}
                                        </p>
                                        <p className="text-slate-700">
                                          <strong className="text-slate-500">Jawaban Siswa:</strong>{" "}
                                          {it.ringkasanJawabanSiswa}
                                        </p>
                                        <p className="text-emerald-800">
                                          <strong>Kunci:</strong> {it.ringkasanKunci}
                                        </p>
                                      </div>
                                    ))}
                                </div>

                                {activeAssessmentForSelected.content.kuadran1.jodohkan.map(
                                  (q: any, idx: number) => (
                                    <React.Fragment key={`guru-match-${idx}`}>
                                      <MatchingRopeQuestion
                                        questionNumber={7 + idx}
                                        question={q}
                                        value={
                                          selectedResponse.answers?.kuadran1
                                            ?.jodohkan?.[idx] || {}
                                        }
                                        onChange={() => {}}
                                        readOnly
                                        showKey
                                      />
                                    </React.Fragment>
                                  )
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          <div className="flex flex-col gap-2.5">
                            <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                              <PenTool size={14} className="text-blue-500" /> K1:
                              Pemahaman Literal
                            </h4>
                            <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 text-sm flex flex-col gap-2">
                              {selectedResponse.answers?.kuadran1 &&
                              typeof selectedResponse.answers.kuadran1 ===
                                "object" &&
                              Object.keys(selectedResponse.answers.kuadran1)
                                .length > 0 ? (
                                Object.keys(
                                  selectedResponse.answers.kuadran1
                                ).map((k) => (
                                  <div key={k} className="flex gap-2">
                                    <span className="font-bold text-slate-500 shrink-0">
                                      Soal {Number(k) + 1}:
                                    </span>
                                    <span className="text-slate-800 font-medium">
                                      {safeString(
                                        selectedResponse.answers.kuadran1[k]
                                      ) || "-"}
                                    </span>
                                  </div>
                                ))
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Kuadran 2 */}
                        <div className="flex flex-col gap-2.5">
                          <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                            <BrainCircuit
                              size={14}
                              className="text-emerald-500"
                            />{" "}
                            K2: Inferensi & Penalaran
                          </h4>
                          <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 text-sm flex flex-col gap-3">
                            <div className="flex flex-col gap-1">
                              <span className="font-bold text-slate-500">
                                Soal 1:
                              </span>
                              <span className="text-slate-800 font-medium">
                                {selectedResponse.answers?.kuadran2?.p1 || "-"}
                              </span>
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="font-bold text-slate-500">
                                Soal 2:
                              </span>
                              <span className="text-slate-800 font-medium">
                                {selectedResponse.answers?.kuadran2?.p2 || "-"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Kuadran 3 */}
                        <div className="flex flex-col gap-2.5">
                          <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                            <LayoutTemplate
                              size={14}
                              className="text-orange-500"
                            />{" "}
                            K3: Analisis Struktur Teks
                          </h4>
                          <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 text-sm flex flex-col gap-3">
                            <div className="flex flex-col gap-1">
                              <span className="font-bold text-slate-500">
                                Ide Pokok:
                              </span>
                              <span className="text-slate-800 font-medium">
                                {selectedResponse.answers?.kuadran3?.idePokok ||
                                  "-"}
                              </span>
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="font-bold text-slate-500">
                                Detail Pendukung:
                              </span>
                              <span className="text-slate-800 font-medium">
                                {selectedResponse.answers?.kuadran3
                                  ?.detailPendukung || "-"}
                              </span>
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="font-bold text-slate-500">
                                Kesimpulan:
                              </span>
                              <span className="text-slate-800 font-medium">
                                {selectedResponse.answers?.kuadran3
                                  ?.kesimpulan || "-"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Kuadran 4 */}
                        <div className="flex flex-col gap-2.5">
                          <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                            <MessageSquare
                              size={14}
                              className="text-purple-500"
                            />{" "}
                            K4: Kosakata & Konteks
                          </h4>
                          <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 text-sm flex flex-col gap-2">
                            {selectedResponse.answers?.kuadran4 &&
                            typeof selectedResponse.answers.kuadran4 ===
                              "object" &&
                            Object.keys(selectedResponse.answers.kuadran4)
                              .length > 0 ? (
                              Object.keys(
                                selectedResponse.answers.kuadran4
                              ).map((k) => (
                                <div key={k} className="flex gap-2">
                                  <span className="font-bold text-slate-500 shrink-0">
                                    Kosakata {Number(k) + 1}:
                                  </span>
                                  <span className="text-slate-800 font-medium">
                                    {safeString(
                                      selectedResponse.answers.kuadran4[k]
                                    ) || "-"}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* AI Analysis Card (Right) */}
                  <div className="bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-100 rounded-3xl p-6 shadow-sm flex flex-col gap-5 relative overflow-x-hidden overflow-y-auto custom-scrollbar flex-1 min-w-[290px] max-h-[760px]">
                    <div className="flex justify-between items-start relative z-10 flex-col sm:flex-row gap-3">
                      <div>
                        <h3 className="text-base font-bold text-indigo-900 flex items-center gap-2">
                          <Bot size={20} className="text-indigo-600" /> Analisis
                          AI Gemini
                        </h3>
                        <p className="text-xs text-indigo-700/75 font-medium mt-0.5">
                          Evaluasi otomatis & rekomendasi belajar
                        </p>
                      </div>

                      <button
                        onClick={handleAnalyze}
                        disabled={analyzing}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold py-2 px-4 text-xs rounded-xl transition-colors shadow-sm flex items-center gap-2 shrink-0 whitespace-nowrap"
                      >
                        <BrainCircuit size={15} />
                        {analyzing
                          ? selectedResponse.analysis
                            ? "Menganalisis Ulang..."
                            : "Menganalisis..."
                          : selectedResponse.analysis
                          ? "Analisis Ulang"
                          : "Mulai Analisis"}
                      </button>
                    </div>

                    {selectedResponse.analysis ? (
                      <div className="relative z-10 flex flex-col gap-4">
                        {/* View Switcher: Objective Print/Teacher Text ('siswa') vs Student Reflection Preview ('kamu') */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white/80 rounded-xl p-1.5 border border-indigo-100">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setAnalysisViewTab("formal")}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                analysisViewTab === "formal"
                                  ? "bg-indigo-600 text-white shadow-xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              Laporan Baku (Siswa)
                            </button>
                            <button
                              type="button"
                              onClick={() => setAnalysisViewTab("student")}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                analysisViewTab === "student"
                                  ? "bg-emerald-600 text-white shadow-xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              Pratinjau Halaman Siswa (Kamu)
                            </button>
                          </div>
                          <span className="text-[11px] font-medium text-slate-500 px-2">
                            {analysisViewTab === "formal"
                              ? "Bahasa baku & objektif untuk laporan cetak"
                              : "Bahasa ramah anak SD untuk refleksi siswa"}
                          </span>
                        </div>

                        {analysisViewTab === "student" ? (
                          <StudentReflectionReview
                            analysis={selectedResponse.analysis}
                            assessment={activeAssessmentForSelected}
                            answers={selectedResponse.answers}
                            showStimulusToggle={false}
                          />
                        ) : isSelectedFreewriting ? (
                          <>
                            {[
                              {
                                title: "Kesesuaian dengan Topik",
                                score:
                                  selectedResponse.analysis.rincian
                                    ?.kesesuaian_topik,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.analisis_kesesuaian_topik
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.contoh_perbaikan_kesesuaian_topik
                                ),
                              },
                              {
                                title: "Penggunaan Kosa Kata",
                                score:
                                  selectedResponse.analysis.rincian
                                    ?.penggunaan_kosakata,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.analisis_penggunaan_kosakata
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.contoh_perbaikan_penggunaan_kosakata
                                ),
                                vocab: true,
                              },
                              {
                                title: "Ide Pokok & Detail",
                                score:
                                  selectedResponse.analysis.rincian
                                    ?.ide_pokok_detail,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.analisis_ide_pokok_detail
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.contoh_perbaikan_ide_pokok_detail
                                ),
                              },
                              {
                                title: "Keruntutan Paragraf",
                                score:
                                  selectedResponse.analysis.rincian?.keruntutan,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.analisis_keruntutan
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.contoh_perbaikan_keruntutan
                                ),
                              },
                              {
                                title: "Ejaan & Kesimpulan",
                                score:
                                  selectedResponse.analysis.rincian
                                    ?.ejaan_kesimpulan,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.analisis_ejaan_kesimpulan
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis.rincian
                                    ?.contoh_perbaikan_ejaan_kesimpulan
                                ),
                              },
                            ].map((item) => (
                              <div
                                key={item.title}
                                className="bg-white rounded-2xl p-4 border border-indigo-100 shadow-sm flex flex-col gap-2"
                              >
                                <div className="flex justify-between items-center border-b border-indigo-50 pb-2">
                                  <span className="font-bold text-indigo-900 text-sm">
                                    {item.title}
                                  </span>
                                  <span className="font-black text-indigo-800 text-sm tabular-nums">
                                    {item.score ?? "-"}/2
                                  </span>
                                </div>
                                <p className="text-sm text-slate-700 leading-relaxed">
                                  {item.desc || "-"}
                                </p>
                                {item.example && (
                                  <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-3 text-xs text-sky-950 leading-relaxed">
                                    <span className="font-extrabold text-sky-900 flex items-center gap-1.5 mb-0.5">
                                      <Lightbulb
                                        size={13}
                                        className="text-sky-600"
                                      />
                                      Contoh Perbaikan yang Tepat:
                                    </span>
                                    <span>{item.example}</span>
                                  </div>
                                )}
                                {item.vocab && (
                                  <div className="flex flex-col gap-1 mt-1 text-xs">
                                    <p>
                                      <strong className="text-emerald-600">
                                        Digunakan:
                                      </strong>{" "}
                                      {toStringArray(
                                        selectedResponse.analysis
                                          .kosakata_digunakan
                                      ).join(", ") || "-"}
                                    </p>
                                    <p>
                                      <strong className="text-rose-600">
                                        Belum Digunakan:
                                      </strong>{" "}
                                      {toStringArray(
                                        selectedResponse.analysis
                                          .kosakata_belum_digunakan
                                      ).join(", ") || "-"}
                                    </p>
                                  </div>
                                )}
                              </div>
                            ))}

                            {selectedResponse.analysis.deteksi_ai && (
                              <div
                                className={`rounded-2xl p-4 border shadow-sm flex flex-col gap-2 ${
                                  selectedResponse.analysis.deteksi_ai
                                    .terindikasi_ai
                                    ? "bg-rose-50 border-rose-200"
                                    : "bg-emerald-50 border-emerald-200"
                                }`}
                              >
                                <div
                                  className={`flex justify-between items-center border-b pb-2 ${
                                    selectedResponse.analysis.deteksi_ai
                                      .terindikasi_ai
                                      ? "border-rose-200"
                                      : "border-emerald-200"
                                  }`}
                                >
                                  <span
                                    className={`font-bold text-sm flex items-center gap-2 ${
                                      selectedResponse.analysis.deteksi_ai
                                        .terindikasi_ai
                                        ? "text-rose-900"
                                        : "text-emerald-900"
                                    }`}
                                  >
                                    <Bot size={15} /> Deteksi AI
                                  </span>
                                  <span
                                    className={`font-black text-sm tabular-nums ${
                                      selectedResponse.analysis.deteksi_ai
                                        .terindikasi_ai
                                        ? "text-rose-900"
                                        : "text-emerald-900"
                                    }`}
                                  >
                                    {
                                      selectedResponse.analysis.deteksi_ai
                                        .persentase_kemungkinan
                                    }
                                    % AI
                                  </span>
                                </div>
                                <p
                                  className={`text-sm leading-relaxed ${
                                    selectedResponse.analysis.deteksi_ai
                                      .terindikasi_ai
                                      ? "text-rose-800"
                                      : "text-emerald-800"
                                  }`}
                                >
                                  {
                                    selectedResponse.analysis.deteksi_ai
                                      .alasan_deteksi
                                  }
                                </p>
                                {toStringArray(
                                  selectedResponse.answers?.freewriting
                                    ?.activityLogs
                                ).length > 0 && (
                                  <div className="mt-2 bg-white/70 p-3 rounded-xl border border-rose-200">
                                    <h5 className="text-xs font-bold text-rose-800 mb-1.5">
                                      Log Aktivitas Copy-Paste Terdeteksi
                                    </h5>
                                    <ul className="text-xs text-rose-700 space-y-1 font-mono">
                                      {toStringArray(
                                        selectedResponse.answers?.freewriting
                                          ?.activityLogs
                                      ).map((log, i) => (
                                        <li key={i}>{log}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="bg-white rounded-2xl p-4 border border-indigo-100 shadow-sm flex flex-col gap-2">
                              <h4 className="font-bold text-indigo-900 text-sm border-b border-indigo-50 pb-2">
                                Kekuatan Tulisan Siswa
                              </h4>
                              <ul className="list-disc list-inside text-sm text-slate-700 space-y-1">
                                {toStringArray(
                                  selectedResponse.analysis.kelebihan
                                ).length > 0 ? (
                                  toStringArray(
                                    selectedResponse.analysis.kelebihan
                                  ).map((k, i) => (
                                    <li key={i}>
                                      {ensureFormalStudentTone(k)}
                                    </li>
                                  ))
                                ) : (
                                  <li className="list-none text-slate-400">
                                    -
                                  </li>
                                )}
                              </ul>
                            </div>

                            <div className="bg-white rounded-2xl p-4 border border-indigo-100 shadow-sm flex flex-col gap-2">
                              <h4 className="font-bold text-indigo-900 text-sm border-b border-indigo-50 pb-2">
                                Aspek yang Perlu Ditingkatkan
                              </h4>
                              <ul className="list-disc list-inside text-sm text-slate-700 space-y-1">
                                {toStringArray(
                                  selectedResponse.analysis.perlu_perbaikan
                                ).length > 0 ? (
                                  toStringArray(
                                    selectedResponse.analysis.perlu_perbaikan
                                  ).map((k, i) => (
                                    <li key={i}>
                                      {ensureFormalStudentTone(k)}
                                    </li>
                                  ))
                                ) : (
                                  <li className="list-none text-slate-400">
                                    -
                                  </li>
                                )}
                              </ul>
                            </div>

                            <div className="bg-indigo-600 rounded-2xl p-5 shadow-md flex flex-col gap-3 text-white mt-1">
                              <div className="flex justify-between items-center border-b border-indigo-500/50 pb-3">
                                <span className="font-bold text-indigo-100 flex items-center gap-2">
                                  <Award size={18} />
                                  Nilai Akhir (
                                  {selectedResponse.analysis.kategori})
                                </span>
                                <span className="text-3xl font-black text-white tabular-nums">
                                  {selectedResponse.analysis.nilai_akhir}/10
                                </span>
                              </div>
                              <div>
                                <h4 className="text-xs font-bold text-indigo-200 mb-1">
                                  Umpan Balik Baku (Laporan Cetak)
                                </h4>
                                <p className="text-sm font-medium leading-relaxed">
                                  {ensureFormalStudentTone(
                                    selectedResponse.analysis.umpan_balik
                                  ) || "-"}
                                </p>
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            {[
                              {
                                title: "Kuadran 1: Pemahaman Literal",
                                score: selectedResponse.analysis.skor_kuadran1,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.deskripsi_kuadran1
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis
                                    .contoh_perbaikan_kuadran1
                                ),
                              },
                              {
                                title: "Kuadran 2: Inferensi & Penalaran",
                                score: selectedResponse.analysis.skor_kuadran2,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.deskripsi_kuadran2
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis
                                    .contoh_perbaikan_kuadran2
                                ),
                              },
                              {
                                title: "Kuadran 3: Analisis Struktur Teks",
                                score: selectedResponse.analysis.skor_kuadran3,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.deskripsi_kuadran3
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis
                                    .contoh_perbaikan_kuadran3
                                ),
                              },
                              {
                                title: "Kuadran 4: Kosakata & Konteks",
                                score: selectedResponse.analysis.skor_kuadran4,
                                desc: ensureFormalStudentTone(
                                  selectedResponse.analysis.deskripsi_kuadran4
                                ),
                                example: ensureFormalStudentTone(
                                  selectedResponse.analysis
                                    .contoh_perbaikan_kuadran4
                                ),
                              },
                            ].map((q) => (
                              <div
                                key={q.title}
                                className="bg-white rounded-2xl p-4 border border-indigo-100 shadow-sm flex flex-col gap-2"
                              >
                                <div className="flex justify-between items-center border-b border-indigo-50 pb-2">
                                  <span className="font-bold text-indigo-900 text-sm">
                                    {q.title}
                                  </span>
                                  <span className="font-black text-indigo-800 text-sm tabular-nums">
                                    {q.score ?? "-"}/10
                                  </span>
                                </div>
                                <p className="text-sm text-slate-700 leading-relaxed">
                                  {q.desc || "-"}
                                </p>
                                {q.example && (
                                  <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-3 text-xs text-sky-950 leading-relaxed">
                                    <span className="font-extrabold text-sky-900 flex items-center gap-1.5 mb-0.5">
                                      <Lightbulb
                                        size={13}
                                        className="text-sky-600"
                                      />
                                      Contoh Perbaikan yang Tepat:
                                    </span>
                                    <span>{q.example}</span>
                                  </div>
                                )}
                              </div>
                            ))}

                            <div className="bg-indigo-600 rounded-2xl p-5 shadow-md flex flex-col gap-3 text-white mt-1">
                              <div className="flex justify-between items-center border-b border-indigo-500/50 pb-3">
                                <span className="font-bold text-indigo-100 flex items-center gap-2">
                                  <Award size={18} />
                                  Rata-rata Skor Keseluruhan
                                </span>
                                <span className="text-3xl font-black text-white tabular-nums">
                                  {selectedResponse.analysis.rata_rata}/10
                                </span>
                              </div>
                              <div>
                                <h4 className="text-xs font-bold text-indigo-200 mb-1">
                                  Kesimpulan Akhir (Laporan Cetak)
                                </h4>
                                <p className="text-sm font-medium leading-relaxed">
                                  {ensureFormalStudentTone(
                                    selectedResponse.analysis.kesimpulan ||
                                      selectedResponse.analysis.deskripsi
                                  ) || "-"}
                                </p>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="bg-indigo-100/50 mt-2 rounded-2xl p-6 border border-indigo-100 text-center flex flex-col items-center gap-3 relative z-10">
                        <Bot size={40} className="text-indigo-300" />
                        <p className="text-sm font-medium text-indigo-800/80">
                          Belum ada analisis untuk jawaban ini.
                        </p>
                        <p className="text-xs text-indigo-600/70">
                          Klik tombol &quot;Mulai Analisis&quot; di sudut kanan
                          atas untuk meminta Gemini mengevaluasi jawaban siswa.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Confirmation Modal */}
        {confirmModal && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl flex flex-col gap-4">
              <div className="flex items-center gap-4 text-red-600 mb-1">
                <div className="bg-red-100 p-3 rounded-full">
                  <Trash2 size={24} />
                </div>
                <h2 className="text-xl font-bold text-slate-800">
                  {confirmModal.title}
                </h2>
              </div>
              <p className="text-slate-600 font-medium whitespace-pre-line leading-relaxed text-sm">
                {confirmModal.message}
              </p>
              <div className="flex justify-end gap-3 mt-4">
                <button
                  onClick={() => setConfirmModal(null)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                  disabled={loading}
                >
                  Batal
                </button>
                <button
                  onClick={confirmModal.action}
                  disabled={loading}
                  className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-colors shadow-sm flex items-center gap-2 ${
                    confirmModal.confirmStyle
                  } ${loading ? "opacity-50 cursor-wait" : ""}`}
                >
                  {loading ? "Memproses..." : confirmModal.confirmText}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Printable Student Report Modal */}
      {printTarget && (
        <LaporanSiswaPrintModal
          isOpen={true}
          onClose={() => setPrintTarget(null)}
          student={printTarget.student}
          responses={printTargetResponses}
          assessmentsMap={assessmentsMap}
          teacherName={user?.name || user?.displayName || "Guru Pengampu"}
          initialResponseId={printTarget.initialResponseId}
        />
      )}
    </GuruLayout>
  );
}
