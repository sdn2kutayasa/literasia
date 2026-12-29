import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  where,
} from "../../lib/sheetsDb";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { db, handleFirestoreError, OperationType } from "../../firebase";
import GuruNumerasiLayout from "../../components/GuruNumerasiLayout";
import {
  ALL_OPERATIONS,
  LEVEL_META,
  NumerasiOperation,
  NumerasiSessionRecord,
  OPERATION_META,
  analyzeAdaptiveLevel,
  formatDurationCompact,
  getNumerasiMasteryBadge,
} from "../../lib/numerasiEngine";
import {
  Search,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  IdCard,
  AlertCircle,
  Calculator,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface StudentIdentity {
  id: string;
  namaLengkap?: string;
  namaPanggilan?: string;
  nisn?: string;
  kelas?: string;
  fase?: string;
}

export default function GuruNumerasiProgres({ user }: { user: any }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStudentId = searchParams.get("studentId") || "";

  const [students, setStudents] = useState<StudentIdentity[]>([]);
  const [sessions, setSessions] = useState<NumerasiSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedClass, setSelectedClass] = useState<string>("all");
  const [searchText, setSearchText] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [opFilter, setOpFilter] = useState<"all" | NumerasiOperation>("all");
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    null
  );
  const [sessionToDelete, setSessionToDelete] =
    useState<NumerasiSessionRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;

    const loadAll = async () => {
      setLoading(true);
      try {
        const [stuSnap, sessSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "students"),
              where("teacherId", "==", user.uid),
              limit(300)
            )
          ),
          getDocs(
            query(
              collection(db, "numerasi_sessions"),
              where("teacherId", "==", user.uid),
              limit(500)
            )
          ),
        ]);
        if (cancelled) return;

        const stuList = stuSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as StudentIdentity))
          .sort((a, b) =>
            String(a.namaLengkap || "").localeCompare(
              String(b.namaLengkap || ""),
              "id"
            )
          );
        const sessList = sessSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as NumerasiSessionRecord))
          .sort(
            (a, b) =>
              new Date(b.completedAt || 0).getTime() -
              new Date(a.completedAt || 0).getTime()
          );

        setStudents(stuList);
        setSessions(sessList);

        if (stuList.length > 0) {
          if (
            initialStudentId &&
            stuList.some((s) => s.id === initialStudentId)
          ) {
            setSelectedStudentId(initialStudentId);
          } else {
            setSelectedStudentId(stuList[0].id);
          }
        }
      } catch (err) {
        console.error("Gagal memuat progres numerasi per siswa:", err);
        showNotice("error", "Gagal memuat data progres numerasi siswa.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, initialStudentId]);

  const classList = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      const k = String(s.kelas || "").trim();
      if (k) set.add(k);
    });
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, "id", { numeric: true, sensitivity: "base" })
    );
  }, [students]);

  // Pre-aggregate session stats by studentId
  const statsByStudent = useMemo(() => {
    const map: Record<
      string,
      { count: number; avgScore: number | null; sessions: NumerasiSessionRecord[] }
    > = {};

    sessions.forEach((s) => {
      if (!map[s.studentId]) {
        map[s.studentId] = { count: 0, avgScore: null, sessions: [] };
      }
      map[s.studentId].sessions.push(s);
    });

    Object.keys(map).forEach((id) => {
      const list = map[id].sessions;
      map[id].count = list.length;
      map[id].avgScore =
        list.length > 0
          ? Math.round(
              list.reduce((sum, item) => sum + (Number(item.score) || 0), 0) /
                list.length
            )
          : null;
    });

    return map;
  }, [sessions]);

  const filteredStudents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return students.filter((s) => {
      if (
        selectedClass !== "all" &&
        String(s.kelas || "").trim() !== selectedClass
      ) {
        return false;
      }
      if (!q) return true;
      return `${s.namaLengkap || ""} ${s.nisn || ""} ${s.kelas || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [students, selectedClass, searchText]);

  const selectedStudent = useMemo(() => {
    return (
      students.find((s) => s.id === selectedStudentId) ||
      filteredStudents[0] ||
      null
    );
  }, [students, selectedStudentId, filteredStudents]);

  const studentSessions = useMemo(() => {
    if (!selectedStudent) return [];
    const list = statsByStudent[selectedStudent.id]?.sessions || [];
    if (opFilter === "all") return list;
    return list.filter((s) => s.operation === opFilter);
  }, [selectedStudent, statsByStudent, opFilter]);

  const allSelectedStudentSessions = useMemo(() => {
    if (!selectedStudent) return [];
    return statsByStudent[selectedStudent.id]?.sessions || [];
  }, [selectedStudent, statsByStudent]);

  // 5-operation adaptive level & consistency breakdown for selected student
  const studentOpBreakdown = useMemo(() => {
    return ALL_OPERATIONS.map((op) => {
      const analysis = analyzeAdaptiveLevel(allSelectedStudentSessions, op);
      const opSessions = allSelectedStudentSessions.filter(
        (s) => s.operation === op
      );
      let correct = 0;
      let total = 0;

      if (op === "campuran") {
        opSessions.forEach((s) => {
          total += Number(s.totalQuestions) || 0;
          correct += Number(s.correctCount) || 0;
        });
      } else {
        allSelectedStudentSessions.forEach((s) => {
          if (Array.isArray(s.details) && s.details.length > 0) {
            s.details.forEach((d) => {
              if (d.operation === op) {
                total += 1;
                if (d.isCorrect) correct += 1;
              }
            });
          } else if (s.operation === op) {
            total += Number(s.totalQuestions) || 0;
            correct += Number(s.correctCount) || 0;
          }
        });
      }

      const accuracy = total > 0 ? Math.round((correct / total) * 100) : null;
      return {
        op,
        meta: OPERATION_META[op],
        total,
        accuracy,
        badge: getNumerasiMasteryBadge(accuracy),
        analysis,
      };
    });
  }, [allSelectedStudentSessions]);

  const studentChartData = useMemo(() => {
    return [...studentSessions]
      .reverse()
      .slice(-20)
      .map((s) => ({
        tanggal: new Date(s.completedAt).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
        }),
        skor: Number(s.score) || 0,
      }));
  }, [studentSessions]);

  const handleSelectStudent = (id: string) => {
    setSelectedStudentId(id);
    setExpandedSessionId(null);
    if (searchParams.get("studentId")) {
      setSearchParams({}, { replace: true });
    }
  };

  const confirmDeleteSession = async () => {
    if (!sessionToDelete) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, "numerasi_sessions", sessionToDelete.id));
      setSessions((prev) => prev.filter((s) => s.id !== sessionToDelete.id));
      setSessionToDelete(null);
      showNotice("success", "Sesi latihan numerasi berhasil dihapus.");
    } catch (err) {
      showNotice("error", "Gagal menghapus sesi latihan numerasi.");
      try {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `numerasi_sessions/${sessionToDelete.id}`
        );
      } catch {
        // handled via UI banner
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <GuruNumerasiLayout user={user}>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
            Portal Numerasi · Identitas Unik Siswa
          </p>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 mt-0.5">
            Progres Numerasi Per Siswa
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-0.5">
            Pantau perkembangan berhitung setiap peserta didik secara terpisah
            dari penilaian literasi.
          </p>
        </div>
      </header>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-semibold flex items-center justify-between gap-3 ${
            notice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === "success" ? (
              <CheckCircle2 size={16} />
            ) : (
              <AlertCircle size={16} />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Memuat daftar siswa dan progres numerasi...
        </div>
      ) : students.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center flex flex-col items-center gap-3">
          <Users size={28} className="text-slate-400" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Belum Ada Data Peserta Didik
          </h2>
          <p className="text-sm text-slate-500 max-w-md">
            Tambahkan data siswa di menu Data Siswa terlebih dahulu agar progres
            numerasi mereka dapat dipantau.
          </p>
          <Link
            to="/guru/siswa"
            className="mt-1 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-xl"
          >
            Buka Data Siswa
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Student Directory */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[720px]">
            <div className="p-4 border-b border-slate-100 flex flex-col gap-2.5 bg-slate-50/70">
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-teal-600"
              >
                <option value="all">Semua Kelas ({students.length})</option>
                {classList.map((k) => (
                  <option key={k} value={k}>
                    Kelas {k}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Cari nama atau NISN..."
                  className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div className="overflow-y-auto p-2.5 flex flex-col gap-1.5 custom-scrollbar">
              {filteredStudents.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Siswa tidak ditemukan.
                </p>
              ) : (
                filteredStudents.map((stu) => {
                  const st = statsByStudent[stu.id];
                  const isActive = selectedStudent?.id === stu.id;
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => handleSelectStudent(stu.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? "bg-teal-50 border-teal-400"
                          : "bg-white border-transparent hover:bg-slate-50 hover:border-slate-200"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 truncate">
                          {stu.namaLengkap || stu.namaPanggilan || "Siswa"}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums truncate">
                          Kelas {stu.kelas || "-"} · NISN {stu.nisn || "-"}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-display text-sm font-extrabold text-teal-700 tabular-nums">
                          {st?.avgScore !== null && st?.avgScore !== undefined
                            ? st.avgScore
                            : "—"}
                        </p>
                        <p className="text-[10px] font-semibold text-slate-400 tabular-nums">
                          {st?.count || 0} sesi
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Selected Student Numeracy Profile */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            {selectedStudent && (
              <>
                {/* Identity Strip */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                      Identitas Unik Peserta Didik
                    </p>
                    <h2 className="font-display text-xl font-extrabold text-slate-900">
                      {selectedStudent.namaLengkap ||
                        selectedStudent.namaPanggilan}
                    </h2>
                    <p className="text-xs text-slate-500 font-medium tabular-nums mt-0.5">
                      NISN {selectedStudent.nisn || "-"} · Kelas{" "}
                      {selectedStudent.kelas || "-"} · Fase{" "}
                      {selectedStudent.fase || "C"}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right pr-2 border-r border-slate-200">
                      <p className="text-[11px] font-bold text-slate-400">
                        Rata-rata Numerasi
                      </p>
                      <p className="font-display text-2xl font-extrabold text-teal-700 tabular-nums">
                        {statsByStudent[selectedStudent.id]?.avgScore ?? "—"}
                        <span className="text-xs font-bold text-slate-400">
                          /100
                        </span>
                      </p>
                    </div>
                    <Link
                      to={`/guru/kartu-login?studentId=${encodeURIComponent(
                        selectedStudent.id
                      )}`}
                      className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl transition-colors"
                    >
                      <IdCard size={14} />
                      <span>Kartu Login</span>
                    </Link>
                  </div>
                </div>

                {/* 5 Operations Adaptive Level & Consistency Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {studentOpBreakdown.map((item) => {
                    const lvlMeta = LEVEL_META[item.analysis.currentLevel];
                    return (
                      <div
                        key={item.op}
                        className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center font-display text-base font-extrabold ${item.meta.bgClass} ${item.meta.textClass}`}
                          >
                            {item.meta.symbol}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold ${lvlMeta.badgeText}`}
                          >
                            {lvlMeta.shortLabel}
                          </span>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-800">
                            {item.meta.shortLabel}
                          </p>
                          <div className="flex items-baseline justify-between text-[11px] mt-0.5">
                            <span className="text-slate-400">Konsistensi</span>
                            <span className="font-display font-extrabold text-slate-900 tabular-nums">
                              {item.analysis.consistencyScore !== null
                                ? `${item.analysis.consistencyScore}%`
                                : "—"}
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mt-1">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${item.analysis.consistencyScore ?? 0}%`,
                                backgroundColor: item.meta.colorHex,
                              }}
                            />
                          </div>
                          <p className="text-[10px] font-semibold text-slate-500 mt-1 tabular-nums">
                            {item.analysis.consistencyLabel}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Student Trend Chart */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Grafik Progres Numerasi Anak
                    </h3>
                    <select
                      value={opFilter}
                      onChange={(e) =>
                        setOpFilter(e.target.value as "all" | NumerasiOperation)
                      }
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-teal-600"
                    >
                      <option value="all">
                        Semua Operasi ({allSelectedStudentSessions.length})
                      </option>
                      {(
                        [
                          "penjumlahan",
                          "pengurangan",
                          "perkalian",
                          "pembagian",
                          "campuran",
                        ] as NumerasiOperation[]
                      ).map((op) => (
                        <option key={op} value={op}>
                          {OPERATION_META[op].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="h-[200px] w-full">
                    {studentChartData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={studentChartData}
                          margin={{ top: 8, right: 12, bottom: 0, left: -16 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="#e2e8f0"
                          />
                          <XAxis
                            dataKey="tanggal"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#64748b", fontSize: 11 }}
                          />
                          <YAxis
                            domain={[0, 100]}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#64748b", fontSize: 11 }}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #e2e8f0",
                              fontSize: "12px",
                            }}
                          />
                          <Line
                            type="monotone"
                            name="Skor"
                            dataKey="skor"
                            stroke="#0d9488"
                            strokeWidth={3}
                            dot={{ r: 4, fill: "#0d9488" }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs">
                        <Calculator size={28} className="mb-1.5 opacity-30" />
                        <span>
                          Siswa ini belum memiliki sesi latihan pada filter
                          terpilih.
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Session History List with Expandable Question Audit */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Riwayat Latihan Numerasi ({studentSessions.length})
                  </h3>

                  {studentSessions.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      Belum ada riwayat latihan numerasi untuk siswa ini.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {studentSessions.map((sess) => {
                        const meta = OPERATION_META[sess.operation];
                        const isExpanded = expandedSessionId === sess.id;
                        return (
                          <div
                            key={sess.id}
                            className="rounded-xl border border-slate-200 overflow-hidden"
                          >
                            <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSessionId(
                                    isExpanded ? null : sess.id
                                  )
                                }
                                className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                              >
                                <span
                                  className={`w-9 h-9 rounded-lg flex items-center justify-center font-display text-lg font-extrabold shrink-0 ${meta.bgClass} ${meta.textClass}`}
                                >
                                  {meta.symbol}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-xs font-extrabold text-slate-900">
                                    {meta.label} ·{" "}
                                    {LEVEL_META[sess.level]?.shortLabel}
                                    {sess.levelTransition === "up" && (
                                      <span className="ml-1.5 text-emerald-700">
                                        ↑ Naik Level
                                      </span>
                                    )}
                                    {sess.levelTransition === "down" && (
                                      <span className="ml-1.5 text-amber-700">
                                        ↓ Penyesuaian Level
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[11px] text-slate-500 tabular-nums">
                                    {new Date(
                                      sess.completedAt
                                    ).toLocaleDateString("id-ID", {
                                      day: "numeric",
                                      month: "short",
                                      year: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}{" "}
                                    · {sess.correctCount}/{sess.totalQuestions}{" "}
                                    benar ·{" "}
                                    {formatDurationCompact(
                                      sess.durationSeconds
                                    )}
                                    {sess.timedOut ? " (Waktu Habis)" : ""}
                                    {typeof sess.consistencyScore === "number"
                                      ? ` · Konsistensi ${sess.consistencyScore}%`
                                      : ""}
                                  </p>
                                </div>
                              </button>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-display text-lg font-extrabold text-teal-700 tabular-nums mr-1">
                                  {sess.score}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedSessionId(
                                      isExpanded ? null : sess.id
                                    )
                                  }
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                                  title="Lihat rincian soal"
                                >
                                  {isExpanded ? (
                                    <ChevronUp size={15} />
                                  ) : (
                                    <ChevronDown size={15} />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSessionToDelete(sess)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Hapus sesi ini"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </div>

                            {isExpanded &&
                              Array.isArray(sess.details) &&
                              sess.details.length > 0 && (
                                <div className="p-3.5 bg-slate-50 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {sess.details.map((item, idx) => (
                                    <div
                                      key={idx}
                                      className={`rounded-lg border px-2.5 py-2 flex items-center justify-between text-xs ${
                                        item.isCorrect
                                          ? "bg-white border-emerald-200"
                                          : "bg-rose-50/70 border-rose-200"
                                      }`}
                                    >
                                      <span className="font-mono font-bold text-slate-800 tabular-nums">
                                        {idx + 1}. {item.expression} ={" "}
                                        {item.expected}
                                      </span>
                                      <span className="inline-flex items-center gap-1.5 font-mono font-bold tabular-nums">
                                        {!item.isCorrect && (
                                          <span className="text-rose-700">
                                            {item.given === null ? (
                                              <span className="font-sans text-[10px]">
                                                Waktu Habis
                                              </span>
                                            ) : (
                                              <span className="line-through">
                                                {item.given}
                                              </span>
                                            )}
                                          </span>
                                        )}
                                        {item.isCorrect ? (
                                          <CheckCircle2
                                            size={14}
                                            className="text-emerald-600"
                                          />
                                        ) : (
                                          <XCircle
                                            size={14}
                                            className="text-rose-600"
                                          />
                                        )}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {sessionToDelete && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full border border-slate-200 shadow-xl flex flex-col gap-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Hapus Sesi Latihan Numerasi?
            </h3>
            <p className="text-sm text-slate-600">
              Sesi{" "}
              <strong>
                {OPERATION_META[sessionToDelete.operation]?.label}
              </strong>{" "}
              (Skor {sessionToDelete.score}) milik{" "}
              <strong>{sessionToDelete.studentName}</strong> akan dihapus dari
              riwayat numerasi.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setSessionToDelete(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteSession}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {deleting ? "Menghapus..." : "Hapus Sesi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </GuruNumerasiLayout>
  );
}
