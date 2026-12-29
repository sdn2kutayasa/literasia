import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, limit, query, where } from "../../lib/sheetsDb";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { db } from "../../firebase";
import SiswaNumerasiLayout from "../../components/SiswaNumerasiLayout";
import {
  ALL_OPERATIONS,
  CORE_OPERATIONS,
  LEVEL_META,
  NumerasiOperation,
  NumerasiSessionRecord,
  OPERATION_META,
  analyzeAdaptiveLevel,
  formatDurationCompact,
  getNumerasiMasteryBadge,
} from "../../lib/numerasiEngine";
import {
  Calculator,
  CheckCircle2,
  XCircle,
  Clock,
  Flame,
  TrendingUp,
  Award,
  Play,
} from "lucide-react";

export default function SiswaNumerasiProgres({ user }: { user: any }) {
  const studentId = String(user?.id || user?.username || "").trim();

  const [sessions, setSessions] = useState<NumerasiSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [opFilter, setOpFilter] = useState<"all" | NumerasiOperation>("all");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;

    const loadSessions = async () => {
      setLoading(true);
      try {
        const q = query(
          collection(db, "numerasi_sessions"),
          where("studentId", "==", studentId),
          limit(500)
        );
        const snap = await getDocs(q);
        if (cancelled) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as NumerasiSessionRecord))
          .sort(
            (a, b) =>
              new Date(b.completedAt || 0).getTime() -
              new Date(a.completedAt || 0).getTime()
          );
        setSessions(list);
        if (list.length > 0) {
          setSelectedSessionId(list[0].id);
        }
      } catch (err) {
        console.error("Gagal memuat progres numerasi siswa:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadSessions();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const filteredSessions = useMemo(() => {
    if (opFilter === "all") return sessions;
    return sessions.filter((s) => s.operation === opFilter);
  }, [sessions, opFilter]);

  const selectedSession = useMemo(() => {
    return (
      filteredSessions.find((s) => s.id === selectedSessionId) ||
      filteredSessions[0] ||
      null
    );
  }, [filteredSessions, selectedSessionId]);

  // Overall KPIs
  const summary = useMemo(() => {
    if (sessions.length === 0) {
      return {
        totalSessions: 0,
        avgScore: null as number | null,
        totalQuestions: 0,
        bestStreak: 0,
      };
    }
    const sumScore = sessions.reduce((acc, s) => acc + (Number(s.score) || 0), 0);
    const totalQuestions = sessions.reduce(
      (acc, s) => acc + (Number(s.totalQuestions) || 0),
      0
    );
    const bestStreak = sessions.reduce(
      (max, s) => Math.max(max, Number(s.bestStreak) || 0),
      0
    );
    return {
      totalSessions: sessions.length,
      avgScore: Math.round(sumScore / sessions.length),
      totalQuestions,
      bestStreak,
    };
  }, [sessions]);

  // Per-operation adaptive level & consistency map across all 5 modes
  const operationMastery = useMemo(() => {
    return ALL_OPERATIONS.map((op) => {
      const analysis = analyzeAdaptiveLevel(sessions, op);
      const opSessions = sessions.filter((s) => s.operation === op);
      let correct = 0;
      let total = 0;

      if (op === "campuran") {
        opSessions.forEach((s) => {
          total += Number(s.totalQuestions) || 0;
          correct += Number(s.correctCount) || 0;
        });
      } else {
        sessions.forEach((s) => {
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
        sessionsCount: opSessions.length,
        totalQuestions: total,
        accuracy,
        badge: getNumerasiMasteryBadge(accuracy),
        analysis,
      };
    });
  }, [sessions]);

  // Chronological trend data for LineChart
  const chartData = useMemo(() => {
    return [...filteredSessions]
      .reverse()
      .slice(-20)
      .map((s, idx) => ({
        label: `#${idx + 1}`,
        tanggal: new Date(s.completedAt).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
        }),
        skor: Number(s.score) || 0,
        operasi: OPERATION_META[s.operation]?.shortLabel || s.operation,
      }));
  }, [filteredSessions]);

  return (
    <SiswaNumerasiLayout user={user}>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
            Catatan Perkembangan Terpisah · Numerasi
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-slate-900 mt-0.5">
            Progres Numerasiku
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-1">
            Pantau perkembangan skor berhitungmu pada penjumlahan, pengurangan,
            perkalian, dan pembagian.
          </p>
        </div>

        <Link
          to="/siswa/numerasi"
          className="inline-flex items-center gap-2 self-start sm:self-auto bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-colors shrink-0"
        >
          <Play size={14} />
          <span>Latihan Berhitung Baru</span>
        </Link>
      </header>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Memuat data progres numerasi...
        </div>
      ) : sessions.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">
            <Calculator size={28} />
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Belum Ada Riwayat Latihan Numerasi
          </h2>
          <p className="text-sm text-slate-500 max-w-md">
            Selesaikan satu sesi latihan berhitung di Arena Berhitung agar
            grafik dan peta penguasaan operasimu mulai tercatat di sini.
          </p>
          <Link
            to="/siswa/numerasi"
            className="mt-2 inline-flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold px-5 py-3 rounded-xl transition-colors"
          >
            <Play size={16} />
            <span>Mulai Latihan Pertama</span>
          </Link>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                <Calculator size={20} />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Total Sesi
                </p>
                <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                  {summary.totalSessions}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Award size={20} />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Rata-Rata Skor
                </p>
                <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                  {summary.avgScore ?? "-"}
                  <span className="text-xs font-bold text-slate-400">/100</span>
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                <TrendingUp size={20} />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Soal Dikerjakan
                </p>
                <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                  {summary.totalQuestions}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Flame size={20} />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Rekor Beruntun
                </p>
                <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                  {summary.bestStreak}
                </p>
              </div>
            </div>
          </section>

          {/* 5-Operation Adaptive Level & Consistency Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {operationMastery.map((item) => {
              const lvlMeta = LEVEL_META[item.analysis.currentLevel];
              return (
                <div
                  key={item.op}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-display text-xl font-extrabold shrink-0 ${item.meta.bgClass} ${item.meta.textClass}`}
                    >
                      {item.meta.symbol}
                    </span>
                    <div className="text-right">
                      <span
                        className={`text-[11px] font-extrabold block ${lvlMeta.badgeText}`}
                      >
                        {lvlMeta.shortLabel}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                        {item.sessionsCount} sesi
                      </span>
                    </div>
                  </div>

                  <div>
                    <p className="font-display text-sm font-bold text-slate-900">
                      {item.meta.shortLabel}
                    </p>
                    <div className="flex items-baseline justify-between mt-1">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Konsistensi
                      </span>
                      <span className="font-display text-base font-extrabold text-slate-900 tabular-nums">
                        {item.analysis.consistencyScore !== null
                          ? `${item.analysis.consistencyScore}%`
                          : "—"}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mt-1.5">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${item.analysis.consistencyScore ?? 0}%`,
                          backgroundColor: item.meta.colorHex,
                        }}
                      />
                    </div>
                    <p className="text-[10px] font-bold text-slate-600 mt-1.5">
                      {item.analysis.consistencyLabel}
                    </p>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Score Trend Chart */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Grafik Perkembangan Skor Numerasi
                </h2>
                <p className="text-xs text-slate-500">
                  20 sesi latihan terakhir berdasarkan urutan waktu
                </p>
              </div>
              <select
                value={opFilter}
                onChange={(e) =>
                  setOpFilter(e.target.value as "all" | NumerasiOperation)
                }
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-teal-600"
              >
                <option value="all">Semua Operasi ({sessions.length})</option>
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

            <div className="h-[240px] w-full">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chartData}
                    margin={{ top: 8, right: 16, bottom: 0, left: -12 }}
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
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-slate-400">
                  Belum ada data sesi untuk operasi yang dipilih.
                </div>
              )}
            </div>
          </section>

          {/* Session History & Question Detail Inspector */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[480px]">
              <div className="p-4 border-b border-slate-100 bg-slate-50/70">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Riwayat Latihan ({filteredSessions.length})
                </h2>
              </div>
              <div className="overflow-y-auto p-3 flex flex-col gap-2 custom-scrollbar">
                {filteredSessions.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Belum ada sesi pada filter ini.
                  </p>
                ) : (
                  filteredSessions.map((sess) => {
                    const meta = OPERATION_META[sess.operation];
                    const isActive = selectedSession?.id === sess.id;
                    return (
                      <button
                        key={sess.id}
                        type="button"
                        onClick={() => setSelectedSessionId(sess.id)}
                        className={`text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                          isActive
                            ? "bg-teal-50/70 border-teal-400"
                            : "bg-white border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-9 h-9 rounded-lg flex items-center justify-center font-display text-lg font-extrabold shrink-0 ${meta.bgClass} ${meta.textClass}`}
                          >
                            {meta.symbol}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 truncate">
                              {meta.label} · {LEVEL_META[sess.level]?.label}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {new Date(sess.completedAt).toLocaleDateString(
                                "id-ID",
                                {
                                  day: "numeric",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                }
                              )}{" "}
                              · {formatDurationCompact(sess.durationSeconds)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-display text-lg font-extrabold text-slate-900 tabular-nums">
                            {sess.score}
                          </p>
                          <p className="text-[10px] font-bold text-slate-500 tabular-nums">
                            {sess.correctCount}/{sess.totalQuestions} benar
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4 max-h-[480px] overflow-y-auto custom-scrollbar">
              {selectedSession ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Detail Sesi:{" "}
                        {OPERATION_META[selectedSession.operation]?.label}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {LEVEL_META[selectedSession.level]?.label} ·{" "}
                        {selectedSession.correctCount} Benar,{" "}
                        {selectedSession.wrongCount} Salah
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-bold text-slate-600 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={14} />
                        {formatDurationCompact(selectedSession.durationSeconds)}
                      </span>
                      <span className="font-display text-lg text-teal-700">
                        Skor {selectedSession.score}
                      </span>
                    </div>
                  </div>

                  {Array.isArray(selectedSession.details) &&
                  selectedSession.details.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedSession.details.map((item, idx) => (
                        <div
                          key={idx}
                          className={`rounded-xl border p-2.5 flex items-center justify-between text-xs ${
                            item.isCorrect
                              ? "bg-emerald-50/40 border-emerald-200"
                              : "bg-rose-50/60 border-rose-200"
                          }`}
                        >
                          <span className="font-mono font-bold text-slate-800 tabular-nums">
                            {idx + 1}. {item.expression} = {item.expected}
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
                              <XCircle size={14} className="text-rose-600" />
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Rincian butir soal tidak tersedia untuk sesi ini.
                    </p>
                  )}
                </>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-slate-400">
                  Pilih salah satu riwayat latihan untuk melihat detail soal.
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </SiswaNumerasiLayout>
  );
}
