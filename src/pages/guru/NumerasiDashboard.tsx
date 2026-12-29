import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, limit, query, where } from "../../lib/sheetsDb";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { db } from "../../firebase";
import GuruNumerasiLayout from "../../components/GuruNumerasiLayout";
import {
  CORE_OPERATIONS,
  LEVEL_META,
  NumerasiSessionRecord,
  OPERATION_META,
  formatDurationCompact,
  getNumerasiMasteryBadge,
} from "../../lib/numerasiEngine";
import {
  Calculator,
  Users,
  Award,
  Clock,
  TrendingUp,
  BarChart3,
  ArrowRight,
  RefreshCw,
} from "lucide-react";

interface StudentIdentity {
  id: string;
  namaLengkap?: string;
  namaPanggilan?: string;
  nisn?: string;
  kelas?: string;
  fase?: string;
}

export default function GuruNumerasiDashboard({ user }: { user: any }) {
  const [students, setStudents] = useState<StudentIdentity[]>([]);
  const [sessions, setSessions] = useState<NumerasiSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedClass, setSelectedClass] = useState<string>("all");

  const loadData = async () => {
    if (!user?.uid) return;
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

      const stuList = stuSnap.docs.map(
        (d) => ({ id: d.id, ...d.data() } as StudentIdentity)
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
    } catch (err) {
      console.error("Gagal memuat dashboard numerasi:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user?.uid]);

  const studentMap = useMemo(() => {
    const map: Record<string, StudentIdentity> = {};
    students.forEach((s) => {
      map[s.id] = s;
    });
    return map;
  }, [students]);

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

  const filteredStudents = useMemo(() => {
    if (selectedClass === "all") return students;
    return students.filter(
      (s) => String(s.kelas || "").trim() === selectedClass
    );
  }, [students, selectedClass]);

  const filteredSessions = useMemo(() => {
    if (selectedClass === "all") return sessions;
    return sessions.filter((sess) => {
      const stu = studentMap[sess.studentId];
      const cls = String(stu?.kelas || sess.studentClass || "").trim();
      return cls === selectedClass;
    });
  }, [sessions, selectedClass, studentMap]);

  // KPI metrics
  const kpis = useMemo(() => {
    const activeStudentIds = new Set(filteredSessions.map((s) => s.studentId));
    const totalSessions = filteredSessions.length;
    const avgScore =
      totalSessions > 0
        ? Math.round(
            filteredSessions.reduce((sum, s) => sum + (Number(s.score) || 0), 0) /
              totalSessions
          )
        : null;

    const totalQuestions = filteredSessions.reduce(
      (sum, s) => sum + (Number(s.totalQuestions) || 0),
      0
    );
    const totalSeconds = filteredSessions.reduce(
      (sum, s) => sum + (Number(s.durationSeconds) || 0),
      0
    );
    const avgSpeedSec =
      totalQuestions > 0
        ? Number((totalSeconds / totalQuestions).toFixed(1))
        : null;

    return {
      activeStudents: activeStudentIds.size,
      totalStudents: filteredStudents.length,
      totalSessions,
      avgScore,
      avgSpeedSec,
    };
  }, [filteredSessions, filteredStudents.length]);

  // 4-Operation bar comparison
  const operationComparison = useMemo(() => {
    return CORE_OPERATIONS.map((op) => {
      let correct = 0;
      let total = 0;
      filteredSessions.forEach((s) => {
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

      const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
      return {
        op,
        name: OPERATION_META[op].shortLabel,
        label: OPERATION_META[op].label,
        symbol: OPERATION_META[op].symbol,
        color: OPERATION_META[op].colorHex,
        akurasi: accuracy,
        hasData: total > 0,
        totalSoal: total,
      };
    });
  }, [filteredSessions]);

  // Daily trend chart
  const trendData = useMemo(() => {
    const byDate = new Map<string, { label: string; sum: number; count: number }>();
    [...filteredSessions]
      .reverse()
      .forEach((s) => {
        const dt = new Date(s.completedAt);
        if (Number.isNaN(dt.getTime())) return;
        const key = dt.toISOString().slice(0, 10);
        const label = dt.toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
        });
        const existing = byDate.get(key) || { label, sum: 0, count: 0 };
        existing.sum += Number(s.score) || 0;
        existing.count += 1;
        byDate.set(key, existing);
      });

    return Array.from(byDate.values())
      .slice(-14)
      .map((entry) => ({
        tanggal: entry.label,
        rataSkor: Math.round(entry.sum / entry.count),
        sesi: entry.count,
      }));
  }, [filteredSessions]);

  return (
    <GuruNumerasiLayout user={user}>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
            Portal Numerasi · Data & Progres Terpisah
          </p>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 mt-0.5">
            Dashboard Analitik Numerasi
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-0.5">
            Ringkasan performa berhitung peserta didik pada penjumlahan,
            pengurangan, perkalian, dan pembagian.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-teal-600"
          >
            <option value="all">Semua Kelas ({students.length} Siswa)</option>
            {classList.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Muat Ulang</span>
          </button>

          <Link
            to="/guru/numerasi/progres"
            className="inline-flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap"
          >
            <span>Progres Per Siswa</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Users size={22} />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Siswa Berlatih
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {kpis.activeStudents}
              <span className="text-sm font-bold text-slate-400">
                /{kpis.totalStudents}
              </span>
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <Calculator size={22} />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Sesi Latihan
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {kpis.totalSessions}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Award size={22} />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Rata-Rata Skor
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {kpis.avgScore !== null ? kpis.avgScore : "—"}
              <span className="text-sm font-bold text-slate-400">/100</span>
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Clock size={22} />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Kecepatan Rata-Rata
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {kpis.avgSpeedSec !== null ? `${kpis.avgSpeedSec}s` : "—"}
              <span className="text-xs font-bold text-slate-400"> /soal</span>
            </p>
          </div>
        </div>
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 4-Operation Comparison */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <BarChart3 size={18} />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Penguasaan 4 Operasi Hitung
              </h2>
              <p className="text-xs text-slate-500">
                Persentase ketepatan jawaban siswa per operasi
              </p>
            </div>
          </div>

          <div className="h-[260px] w-full">
            {filteredSessions.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={operationComparison}
                  margin={{ top: 10, right: 16, bottom: 0, left: -12 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#475569", fontSize: 12, fontWeight: 600 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#64748b", fontSize: 11 }}
                  />
                  <Tooltip
                    formatter={(val: any) => [`${val}%`, "Akurasi"]}
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="akurasi" radius={[8, 8, 0, 0]} maxBarSize={56}>
                    {operationComparison.map((entry) => (
                      <Cell key={entry.op} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm">
                <BarChart3 size={36} className="mb-2 opacity-30" />
                <span>Belum ada data latihan numerasi siswa.</span>
              </div>
            )}
          </div>
        </div>

        {/* Daily Average Score Trend */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
              <TrendingUp size={18} />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Tren Skor Harian Numerasi
              </h2>
              <p className="text-xs text-slate-500">
                Rata-rata nilai latihan berhitung 14 hari aktif terakhir
              </p>
            </div>
          </div>

          <div className="h-[260px] w-full">
            {trendData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={trendData}
                  margin={{ top: 10, right: 16, bottom: 0, left: -12 }}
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
                    tick={{ fill: "#475569", fontSize: 11 }}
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
                    name="Rata-rata Skor"
                    dataKey="rataSkor"
                    stroke="#0d9488"
                    strokeWidth={3}
                    dot={{ r: 4, fill: "#0d9488" }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm">
                <TrendingUp size={36} className="mb-2 opacity-30" />
                <span>Grafik akan muncul setelah siswa menyelesaikan latihan.</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Recent Numerasi Activity Table */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Aktivitas Latihan Berhitung Terbaru
            </h2>
            <p className="text-xs text-slate-500">
              Menampilkan 12 sesi terbaru dari peserta didik
            </p>
          </div>
          <Link
            to="/guru/numerasi/progres"
            className="text-xs font-bold text-teal-700 hover:text-teal-900 inline-flex items-center gap-1"
          >
            <span>Lihat Semua Siswa</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Peserta Didik</th>
                <th className="py-3 px-3">Operasi & Level</th>
                <th className="py-3 px-3 text-right">Benar</th>
                <th className="py-3 px-3 text-right">Skor</th>
                <th className="py-3 px-3 text-right">Durasi</th>
                <th className="py-3 px-4 text-right">Waktu Selesai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSessions.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 px-4 text-center text-sm text-slate-500"
                  >
                    Belum ada sesi latihan numerasi yang tercatat. Arahkan siswa
                    memilih menu <strong>Numerasi</strong> di portal awal siswa
                    untuk mulai berlatih.
                  </td>
                </tr>
              ) : (
                filteredSessions.slice(0, 12).map((sess) => {
                  const stu = studentMap[sess.studentId];
                  const meta = OPERATION_META[sess.operation];
                  const badge = getNumerasiMasteryBadge(sess.score);
                  return (
                    <tr
                      key={sess.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <Link
                          to={`/guru/numerasi/progres?studentId=${encodeURIComponent(
                            sess.studentId
                          )}`}
                          className="font-bold text-slate-900 hover:text-teal-700 transition-colors"
                        >
                          {stu?.namaLengkap || sess.studentName}
                        </Link>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Kelas {stu?.kelas || sess.studentClass || "-"} · NISN{" "}
                          {stu?.nisn || sess.studentNisn || "-"}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-bold text-slate-800 text-xs">
                          <span className={`font-mono mr-1.5 ${meta.textClass}`}>
                            {meta.symbol}
                          </span>
                          {meta.label}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {LEVEL_META[sess.level]?.shortLabel}
                          {sess.levelTransition === "up" && (
                            <span className="ml-1.5 font-bold text-emerald-700">
                              ↑ Naik Level
                            </span>
                          )}
                          {sess.levelTransition === "down" && (
                            <span className="ml-1.5 font-bold text-amber-700">
                              ↓ Penyesuaian
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-bold text-slate-700 tabular-nums">
                        {sess.correctCount}/{sess.totalQuestions}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span
                          className={`font-display text-sm font-extrabold tabular-nums ${badge.textClass}`}
                        >
                          {sess.score}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right text-xs font-semibold text-slate-600 tabular-nums">
                        {formatDurationCompact(sess.durationSeconds)}
                        {sess.timedOut && (
                          <span className="block text-[10px] font-bold text-rose-600">
                            Waktu Habis
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {new Date(sess.completedAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </GuruNumerasiLayout>
  );
}
