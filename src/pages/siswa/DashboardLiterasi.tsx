import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from "../../lib/sheetsDb";
import { getCachedAssessment } from "../../lib/firestoreCache";
import {
  Area,
  AreaChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { motion } from "motion/react";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  Lightbulb,
  Lock,
  PenTool,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { db } from "../../firebase";
import SiswaLayout from "../../components/SiswaLayout";
import {
  EnrichedLiteracyRecord,
  LiteracyBadge,
  LiteracyFilterType,
  SkillStat,
  buildEnrichedLiteracyRecords,
  computeLiteracyBadges,
  computeLiteracyLevel,
  computeReadingSkills,
  computeWritingSkills,
  getKidScoreBand,
} from "../../lib/literasiStats";

const FILTER_OPTIONS: Array<{ id: LiteracyFilterType; label: string }> = [
  { id: "all", label: "Semua Tugas" },
  { id: "reading", label: "Membaca" },
  { id: "reading_pdf", label: "Membaca PDF" },
  { id: "freewriting", label: "Menulis Bebas" },
];

const BADGE_ACCENT_STYLES: Record<
  LiteracyBadge["accent"],
  { bg: string; border: string; iconBg: string; iconText: string; text: string }
> = {
  amber: {
    bg: "bg-amber-50/70",
    border: "border-amber-200",
    iconBg: "bg-amber-100",
    iconText: "text-amber-700",
    text: "text-amber-900",
  },
  emerald: {
    bg: "bg-emerald-50/70",
    border: "border-emerald-200",
    iconBg: "bg-emerald-100",
    iconText: "text-emerald-700",
    text: "text-emerald-900",
  },
  sky: {
    bg: "bg-sky-50/70",
    border: "border-sky-200",
    iconBg: "bg-sky-100",
    iconText: "text-sky-700",
    text: "text-sky-900",
  },
  violet: {
    bg: "bg-violet-50/70",
    border: "border-violet-200",
    iconBg: "bg-violet-100",
    iconText: "text-violet-700",
    text: "text-violet-900",
  },
  rose: {
    bg: "bg-rose-50/70",
    border: "border-rose-200",
    iconBg: "bg-rose-100",
    iconText: "text-rose-700",
    text: "text-rose-900",
  },
  teal: {
    bg: "bg-teal-50/70",
    border: "border-teal-200",
    iconBg: "bg-teal-100",
    iconText: "text-teal-700",
    text: "text-teal-900",
  },
};

export default function DashboardLiterasi({ user }: { user: any }) {
  const navigate = useNavigate();
  const studentId = String(user?.id || user?.username || "").trim();
  const studentNick =
    user?.namaPanggilan ||
    (user?.namaLengkap ? String(user.namaLengkap).split(" ")[0] : "Teman");

  const [records, setRecords] = useState<EnrichedLiteracyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Interactive UI controls
  const [typeFilter, setTypeFilter] = useState<LiteracyFilterType>("all");
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [skillMode, setSkillMode] = useState<"reading" | "writing">("reading");
  const [selectedSkillKey, setSelectedSkillKey] = useState<string | null>(null);
  const [selectedBadgeId, setSelectedBadgeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const loadLiteracyData = async () => {
    if (!studentId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const q = query(
        collection(db, "assessment_responses"),
        where("studentId", "==", studentId),
        where("status", "==", "submitted"),
        limit(100)
      );
      const snap = await getDocs(q);
      const rawResponses = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as any[];

      const uniqueAssessmentIds = Array.from(
        new Set(rawResponses.map((r) => r.assessmentId).filter(Boolean))
      ) as string[];

      const assessmentDict: Record<string, any> = {};
      await Promise.all(
        uniqueAssessmentIds.map(async (aid) => {
          try {
            const aData = await getCachedAssessment(aid);
            if (aData) {
              assessmentDict[aid] = aData;
            }
          } catch {
            // Skip deleted or inaccessible assessment doc gracefully
          }
        })
      );

      const enriched = buildEnrichedLiteracyRecords(rawResponses, assessmentDict);
      setRecords(enriched);

      if (enriched.length > 0) {
        const firstGraded = enriched.find((r) => r.hasAnalysis) || enriched[0];
        setSelectedRecordId(firstGraded.id);

        const hasReadingGraded = enriched.some(
          (r) =>
            (r.assessmentType === "reading" ||
              r.assessmentType === "reading_pdf") &&
            r.hasAnalysis
        );
        const hasWritingGraded = enriched.some(
          (r) => r.assessmentType === "freewriting" && r.hasAnalysis
        );
        if (!hasReadingGraded && hasWritingGraded) {
          setSkillMode("writing");
        }
      }
    } catch (err) {
      console.warn("Gagal memuat dashboard literasi siswa:", err);
      setErrorMsg(
        "Data perkembangan literasimu belum bisa dimuat saat ini. Coba muat ulang ya."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLiteracyData();
  }, [studentId]);

  const gradedRecords = useMemo(
    () => records.filter((r) => r.hasAnalysis && r.score !== null),
    [records]
  );

  const readingSkills = useMemo(() => computeReadingSkills(records), [records]);
  const writingSkills = useMemo(() => computeWritingSkills(records), [records]);

  const activeSkills: SkillStat[] =
    skillMode === "reading" ? readingSkills : writingSkills;

  // Keep selected skill valid when switching skillMode
  const selectedSkill: SkillStat | null = useMemo(() => {
    if (activeSkills.length === 0) return null;
    const found = activeSkills.find((s) => s.key === selectedSkillKey);
    if (found) return found;
    // Prefer the lowest-scoring measured skill as a helpful focus, or first skill
    const measured = activeSkills.filter((s) => s.avgOutOf10 !== null);
    if (measured.length > 0) {
      return [...measured].sort(
        (a, b) => (a.avgOutOf10 ?? 10) - (b.avgOutOf10 ?? 10)
      )[0];
    }
    return activeSkills[0];
  }, [activeSkills, selectedSkillKey]);

  // Overall KPIs
  const summary = useMemo(() => {
    const total = records.length;
    const readingCount = records.filter(
      (r) => r.assessmentType === "reading" || r.assessmentType === "reading_pdf"
    ).length;
    const writingCount = records.filter(
      (r) => r.assessmentType === "freewriting"
    ).length;

    const avgScore =
      gradedRecords.length > 0
        ? Number(
            (
              gradedRecords.reduce((acc, r) => acc + (r.score ?? 0), 0) /
              gradedRecords.length
            ).toFixed(1)
          )
        : null;

    let highestRecord: EnrichedLiteracyRecord | null = null;
    for (const r of gradedRecords) {
      if (!highestRecord || (r.score ?? 0) > (highestRecord.score ?? 0)) {
        highestRecord = r;
      }
    }

    const latestDelta =
      gradedRecords.length >= 2
        ? Number(
            ((gradedRecords[0].score ?? 0) - (gradedRecords[1].score ?? 0)).toFixed(
              1
            )
          )
        : null;

    const allMeasuredSkills = [...readingSkills, ...writingSkills].filter(
      (s) => s.avgOutOf10 !== null
    );
    const strongestSkill =
      allMeasuredSkills.length > 0
        ? [...allMeasuredSkills].sort(
            (a, b) => (b.avgOutOf10 ?? 0) - (a.avgOutOf10 ?? 0)
          )[0]
        : null;

    return {
      total,
      gradedCount: gradedRecords.length,
      readingCount,
      writingCount,
      avgScore,
      highestRecord,
      latestDelta,
      strongestSkill,
    };
  }, [records, gradedRecords, readingSkills, writingSkills]);

  const milestone = useMemo(
    () => computeLiteracyLevel(summary.total, summary.avgScore),
    [summary.total, summary.avgScore]
  );

  const badges = useMemo(() => computeLiteracyBadges(records), [records]);
  const unlockedBadgesCount = useMemo(
    () => badges.filter((b) => b.unlocked).length,
    [badges]
  );

  const activeBadge = useMemo(
    () => badges.find((b) => b.id === selectedBadgeId) || null,
    [badges, selectedBadgeId]
  );

  // Filtered records for chart + history
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (typeFilter !== "all" && r.assessmentType !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          r.token.toLowerCase().includes(q) ||
          r.typeLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [records, typeFilter, searchQuery]);

  // Chronological chart data (oldest -> newest) from graded filtered records
  const chartData = useMemo(() => {
    const gradedFiltered = filteredRecords.filter(
      (r) => r.hasAnalysis && r.score !== null
    );
    return [...gradedFiltered]
      .reverse()
      .slice(-15)
      .map((r, idx) => ({
        id: r.id,
        urutan: `#${idx + 1}`,
        tanggal: r.dateShort,
        judul: r.title,
        jenis: r.typeLabel,
        skor: r.score ?? 0,
      }));
  }, [filteredRecords]);

  // Currently spotlighted record
  const spotlightRecord = useMemo(() => {
    if (filteredRecords.length === 0) return records[0] || null;
    return (
      filteredRecords.find((r) => r.id === selectedRecordId) ||
      filteredRecords.find((r) => r.hasAnalysis) ||
      filteredRecords[0]
    );
  }, [filteredRecords, selectedRecordId, records]);

  // Radar data for active skill mode
  const radarData = useMemo(
    () =>
      activeSkills.map((s) => ({
        skill: s.shortLabel,
        nilai: s.avgOutOf10 ?? 0,
        fullMark: 10,
      })),
    [activeSkills]
  );

  const openReflectionPage = (responseId: string) => {
    navigate(`/siswa/hasil-penilaian?responseId=${encodeURIComponent(responseId)}`);
  };

  const renderBadgeIcon = (badge: LiteracyBadge) => {
    if (!badge.unlocked) return <Lock size={18} />;
    switch (badge.id) {
      case "first-step":
        return <Compass size={18} />;
      case "avid-reader":
        return <BookOpen size={18} />;
      case "creative-writer":
        return <PenTool size={18} />;
      case "star-score":
        return <Star size={18} />;
      case "level-up":
        return <TrendingUp size={18} />;
      default:
        return <Award size={18} />;
    }
  };

  return (
    <SiswaLayout user={user}>
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-amber-700 tracking-wide">
            Ruang Perkembangan Literasi · Kelas {user?.kelas || "6"}
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-slate-900 mt-0.5 text-balance">
            Dashboard Literasiku
          </h1>
          <p className="text-sm text-slate-600 font-medium mt-1">
            Hai {studentNick}, lihat grafik nilaimu, kenali kekuatan membaca dan
            menulismu, lalu buka contoh perbaikan dari tugasmu.
          </p>
        </div>

        <Link
          to="/siswa/asesmen"
          className="inline-flex items-center justify-center gap-2 self-start sm:self-auto bg-slate-900 hover:bg-amber-500 hover:text-slate-950 text-white font-bold text-xs px-4 py-3 rounded-xl transition-colors whitespace-nowrap shrink-0"
        >
          <PenTool size={15} />
          <span>Kerjakan Asesmen Baru</span>
        </Link>
      </header>

      {/* Error State */}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-800">
          <span className="font-semibold">{errorMsg}</span>
          <button
            type="button"
            onClick={loadLiteracyData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-rose-200 text-rose-700 font-bold text-xs hover:bg-rose-100 transition-colors cursor-pointer"
          >
            <RefreshCw size={13} />
            <span>Coba Muat Ulang</span>
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="flex flex-col gap-5">
          <div className="h-36 rounded-3xl bg-slate-200/70 animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="h-24 rounded-2xl bg-slate-200/70 animate-pulse" />
            <div className="h-24 rounded-2xl bg-slate-200/70 animate-pulse" />
            <div className="h-24 rounded-2xl bg-slate-200/70 animate-pulse" />
            <div className="h-24 rounded-2xl bg-slate-200/70 animate-pulse" />
          </div>
          <div className="h-72 rounded-2xl bg-slate-200/70 animate-pulse" />
        </div>
      ) : records.length === 0 ? (
        /* Empty State */
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="bg-white rounded-3xl border border-slate-200 p-8 md:p-12 text-center flex flex-col items-center gap-4"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <BookOpen size={30} />
          </div>
          <div className="max-w-md">
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              Peta Literasimu Masih Menunggu Tugas Pertamamu!
            </h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Setelah kamu menyelesaikan asesmen Membaca atau Menulis Bebas,
              grafik nilaimu, peta kemampuan, dan lencana belajarmu akan langsung
              muncul di sini.
            </p>
          </div>
          <Link
            to="/siswa/asesmen"
            className="mt-1 inline-flex items-center gap-2 bg-[#ffca13] hover:bg-amber-400 text-slate-950 font-extrabold text-sm px-6 py-3.5 rounded-xl transition-colors"
          >
            <PenTool size={16} />
            <span>Mulai Asesmen Pertamamu</span>
            <ArrowRight size={16} />
          </Link>
        </motion.section>
      ) : (
        <>
          {/* 1. Hero Milestone Progress Banner */}
          <motion.section
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="bg-slate-900 text-white rounded-3xl p-6 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="flex items-start gap-4 flex-1 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-[#ffca13] text-slate-950 flex items-center justify-center shrink-0">
                <Trophy size={26} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-300">
                  <span>Tingkat {milestone.levelIndex} dari 5</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {unlockedBadgesCount} dari {badges.length} Lencana Terbuka
                  </span>
                </div>
                <h2 className="font-display text-2xl md:text-3xl font-extrabold text-white mt-0.5 tracking-tight">
                  {milestone.title}
                </h2>
                <p className="text-sm text-slate-300 mt-1 leading-relaxed max-w-2xl">
                  {milestone.subtitle}
                </p>
              </div>
            </div>

            <div className="w-full lg:w-80 bg-slate-800/80 border border-slate-700/80 rounded-2xl p-4 flex flex-col gap-2.5 shrink-0">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-300">
                  {milestone.nextTitle
                    ? `Menuju ${milestone.nextTitle}`
                    : "Tingkat Tertinggi Tercapai"}
                </span>
                <span className="font-mono text-amber-300 tabular-nums">
                  {milestone.progressPercent}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-700 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#ffca13] transition-all duration-300"
                  style={{ width: `${milestone.progressPercent}%` }}
                />
              </div>
              <p className="text-xs text-slate-300 leading-snug">
                {milestone.nextRequirementText}
              </p>
            </div>
          </motion.section>

          {/* 2. Full-Width 4-Column KPI Summary Row */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Average Score */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  Rata-rata Nilaimu
                </span>
                <Star size={17} className="text-amber-500" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-extrabold text-slate-900 tabular-nums">
                  {summary.avgScore !== null ? summary.avgScore.toFixed(1) : "-"}
                </span>
                <span className="text-sm font-bold text-slate-400">/10</span>
              </div>
              <div className="text-xs font-semibold flex items-center gap-1.5">
                {summary.latestDelta !== null ? (
                  summary.latestDelta > 0 ? (
                    <span className="text-emerald-700 inline-flex items-center gap-1">
                      <TrendingUp size={13} />
                      Naik +{summary.latestDelta} dari tugas sebelumnya
                    </span>
                  ) : summary.latestDelta < 0 ? (
                    <span className="text-amber-700 inline-flex items-center gap-1">
                      <TrendingDown size={13} />
                      Turun {summary.latestDelta} · Ayo kejar lagi!
                    </span>
                  ) : (
                    <span className="text-sky-700 inline-flex items-center gap-1">
                      <CheckCircle2 size={13} />
                      Nilaimu stabil mantap
                    </span>
                  )
                ) : (
                  <span className={getKidScoreBand(summary.avgScore).textClass}>
                    {getKidScoreBand(summary.avgScore).label}
                  </span>
                )}
              </div>
            </div>

            {/* Completed Assessments */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  Tugas Selesai
                </span>
                <FileText size={17} className="text-sky-600" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-extrabold text-slate-900 tabular-nums">
                  {summary.total}
                </span>
                <span className="text-sm font-semibold text-slate-500">
                  asesmen
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium tabular-nums">
                {summary.readingCount} Membaca · {summary.writingCount} Menulis
              </p>
            </div>

            {/* Highest Score */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  Nilai Tertinggimu
                </span>
                <Trophy size={17} className="text-emerald-600" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-extrabold text-emerald-700 tabular-nums">
                  {summary.highestRecord?.score !== null &&
                  summary.highestRecord?.score !== undefined
                    ? summary.highestRecord.score.toFixed(1)
                    : "-"}
                </span>
                <span className="text-sm font-bold text-slate-400">/10</span>
              </div>
              <p className="text-xs text-slate-600 font-medium truncate">
                {summary.highestRecord
                  ? `Di tugas "${summary.highestRecord.title}"`
                  : "Menunggu penilaian pertama"}
              </p>
            </div>

            {/* Strongest Skill */}
            <button
              type="button"
              onClick={() => {
                if (!summary.strongestSkill) return;
                const isReading = readingSkills.some(
                  (s) => s.key === summary.strongestSkill?.key
                );
                setSkillMode(isReading ? "reading" : "writing");
                setSelectedSkillKey(summary.strongestSkill.key);
                document
                  .getElementById("peta-kekuatan-literasi")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="text-left bg-white rounded-2xl border border-slate-200 hover:border-violet-300 p-5 flex flex-col justify-between gap-2 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">
                  Bakat Terkuatmu
                </span>
                <Sparkles size={17} className="text-violet-600" />
              </div>
              <div className="font-display text-lg font-extrabold text-slate-900 leading-snug line-clamp-2">
                {summary.strongestSkill
                  ? summary.strongestSkill.kidLabel
                  : "Sedang Dihitung"}
              </div>
              <p className="text-xs text-violet-700 font-semibold tabular-nums">
                {summary.strongestSkill &&
                summary.strongestSkill.avgOutOf10 !== null
                  ? `Rata-rata ${summary.strongestSkill.avgOutOf10.toFixed(1)}/10 · Klik lihat peta`
                  : "Selesaikan tugas bernilai dulu"}
              </p>
            </button>
          </section>

          {/* 3. Interactive Score Journey Chart + Selected Task Spotlight */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left: Interactive Area Chart */}
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 md:p-6 flex flex-col gap-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    Grafik Perjalanan Nilaimu
                  </h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Klik titik pada grafik untuk melihat ringkasan tugas dan
                    tombol contoh perbaikannya.
                  </p>
                </div>

                {/* Interactive Segmented Filter */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto max-w-full">
                  {FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTypeFilter(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        typeFilter === opt.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {chartData.length === 0 ? (
                <div className="flex-1 min-h-[260px] rounded-xl bg-slate-50 border border-dashed border-slate-200 flex flex-col items-center justify-center p-6 text-center text-slate-500">
                  <Clock size={28} className="text-slate-400 mb-2" />
                  <p className="text-sm font-bold text-slate-700">
                    Belum ada nilai untuk kategori ini
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    Coba pilih kategori &ldquo;Semua Tugas&rdquo; atau tunggu
                    penilaian tugasmu selesai ya.
                  </p>
                </div>
              ) : (
                <div className="w-full h-[270px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={chartData}
                      margin={{ top: 12, right: 16, left: -16, bottom: 4 }}
                      onClick={(state: any) => {
                        const clickedId =
                          state?.activePayload?.[0]?.payload?.id;
                        if (clickedId) setSelectedRecordId(clickedId);
                      }}
                    >
                      <defs>
                        <linearGradient
                          id="literacyScoreFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#0284c7"
                            stopOpacity={0.28}
                          />
                          <stop
                            offset="95%"
                            stopColor="#0284c7"
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#e2e8f0"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="tanggal"
                        tick={{ fontSize: 11, fill: "#64748b", fontWeight: 600 }}
                        axisLine={{ stroke: "#e2e8f0" }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 10]}
                        ticks={[0, 2, 4, 6, 8, 10]}
                        tick={{ fontSize: 11, fill: "#64748b", fontWeight: 600 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <ReferenceLine
                        y={7.5}
                        stroke="#10b981"
                        strokeDasharray="4 4"
                        label={{
                          value: "Target Hebat 7.5",
                          position: "insideTopRight",
                          fill: "#047857",
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const item = payload[0].payload;
                          const band = getKidScoreBand(item.skor);
                          return (
                            <div className="bg-white border border-slate-200 rounded-xl shadow-md p-3 text-xs max-w-[230px]">
                              <p className="font-bold text-slate-900 leading-snug">
                                {item.judul}
                              </p>
                              <p className="text-slate-500 mt-0.5">
                                {item.jenis} · {item.tanggal}
                              </p>
                              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                                <span className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                                  {Number(item.skor).toFixed(1)}/10
                                </span>
                                <span className={`font-bold ${band.textClass}`}>
                                  {band.label}
                                </span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="skor"
                        stroke="#0284c7"
                        strokeWidth={3}
                        fill="url(#literacyScoreFill)"
                        dot={(props: any) => {
                          const { cx, cy, payload } = props;
                          if (cx === undefined || cy === undefined) return null;
                          const isSelected = payload?.id === spotlightRecord?.id;
                          return (
                            <circle
                              key={payload?.id || `${cx}-${cy}`}
                              cx={cx}
                              cy={cy}
                              r={isSelected ? 7 : 5}
                              fill={isSelected ? "#f59e0b" : "#0284c7"}
                              stroke="#ffffff"
                              strokeWidth={2.5}
                              style={{ cursor: "pointer" }}
                              onClick={() => {
                                if (payload?.id) setSelectedRecordId(payload.id);
                              }}
                            />
                          );
                        }}
                        activeDot={{
                          r: 8,
                          fill: "#f59e0b",
                          stroke: "#ffffff",
                          strokeWidth: 2.5,
                        }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Right: Spotlight Selected Assessment Inspector */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 md:p-6 flex flex-col justify-between gap-4">
              {spotlightRecord ? (
                <>
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-500">
                        Sorotan Tugas Terpilih
                      </span>
                      <span
                        className={`text-xs font-extrabold ${
                          getKidScoreBand(spotlightRecord.score).textClass
                        }`}
                      >
                        {getKidScoreBand(spotlightRecord.score).label}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-display text-lg font-extrabold text-slate-900 leading-snug">
                        {spotlightRecord.title}
                      </h3>
                      <p className="text-xs text-slate-500 font-medium mt-1">
                        {spotlightRecord.typeLabel}
                        {spotlightRecord.token
                          ? ` · Token ${spotlightRecord.token}`
                          : ""}{" "}
                        · {spotlightRecord.dateLong}
                      </p>
                    </div>

                    <div
                      className={`rounded-xl border p-4 flex items-center justify-between ${
                        getKidScoreBand(spotlightRecord.score).bgClass
                      } ${getKidScoreBand(spotlightRecord.score).borderClass}`}
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-600">
                          Nilai Tugas Ini
                        </p>
                        <p
                          className={`text-xs font-semibold mt-0.5 ${
                            getKidScoreBand(spotlightRecord.score).textClass
                          }`}
                        >
                          {spotlightRecord.hasAnalysis
                            ? "Sudah dinilai & ada contoh perbaikan"
                            : "Menunggu penilaian guru"}
                        </p>
                      </div>
                      <div className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                        {spotlightRecord.score !== null
                          ? `${spotlightRecord.score.toFixed(1)}`
                          : "-"}
                        <span className="text-xs font-bold text-slate-500">
                          /10
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-50 rounded-xl p-3.5 text-xs text-slate-700 leading-relaxed">
                      <p className="font-bold text-slate-900 mb-1">
                        Pesan Refleksi untuk Kamu
                      </p>
                      <p className="line-clamp-4">
                        {spotlightRecord.summaryTip ||
                          "Buka halaman hasil penilaian untuk membaca ulasan lengkap beserta contoh perbaikan yang benar dari bacaan ini."}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openReflectionPage(spotlightRecord.id)}
                    className="w-full inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-sky-700 text-white font-bold text-xs px-4 py-3 rounded-xl transition-colors cursor-pointer"
                  >
                    <span>Baca Catatan &amp; Contoh Perbaikan</span>
                    <ArrowRight size={14} />
                  </button>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-400 text-xs p-4">
                  Pilih salah satu tugas untuk melihat ringkasannya.
                </div>
              )}
            </div>
          </section>

          {/* 4. Interactive Skill Strength Explorer (Radar + Clickable Skill Bars + Live Tips) */}
          <section
            id="peta-kekuatan-literasi"
            className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 flex flex-col gap-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Peta Kekuatan Literasimu
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Klik salah satu kemampuan di bawah untuk melihat tips latihan
                  yang pas buat kamu.
                </p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setSkillMode("reading");
                    setSelectedSkillKey(null);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    skillMode === "reading"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Membaca (4 Bagian)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSkillMode("writing");
                    setSelectedSkillKey(null);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    skillMode === "writing"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Menulis Bebas (5 Bagian)
                </button>
              </div>
            </div>

            {activeSkills.every((s) => s.avgOutOf10 === null) ? (
              <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-8 text-center flex flex-col items-center gap-2">
                <Target size={28} className="text-slate-400" />
                <p className="text-sm font-bold text-slate-700">
                  Belum ada data penilaian{" "}
                  {skillMode === "reading" ? "Membaca" : "Menulis Bebas"}
                </p>
                <p className="text-xs text-slate-500 max-w-md">
                  Kerjakan minimal satu tugas{" "}
                  {skillMode === "reading"
                    ? "Membaca & Menjawab"
                    : "Menulis Bebas"}{" "}
                  agar peta kekuatanmu di bagian ini bisa tergambar otomatis.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Radar Visualization */}
                <div className="lg:col-span-4 flex flex-col items-center justify-center bg-slate-50/70 rounded-2xl p-4">
                  <div className="w-full h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart
                        cx="50%"
                        cy="50%"
                        outerRadius="72%"
                        data={radarData}
                      >
                        <PolarGrid stroke="#cbd5e1" />
                        <PolarAngleAxis
                          dataKey="skill"
                          tick={{
                            fill: "#334155",
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        />
                        <PolarRadiusAxis
                          angle={30}
                          domain={[0, 10]}
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          tickCount={6}
                        />
                        <Radar
                          name="Nilaimu"
                          dataKey="nilai"
                          stroke={
                            skillMode === "reading" ? "#0284c7" : "#7c3aed"
                          }
                          fill={skillMode === "reading" ? "#0ea5e9" : "#8b5cf6"}
                          fillOpacity={0.28}
                          strokeWidth={2.5}
                        />
                        <Tooltip
                          formatter={(val: any) => [
                            `${Number(val).toFixed(1)} / 10`,
                            "Rata-rata",
                          ]}
                        />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-500 text-center mt-1">
                    Semakin melebar bentuknya, semakin merata kemampuanmu!
                  </p>
                </div>

                {/* Clickable Skill Bars */}
                <div className="lg:col-span-4 flex flex-col gap-2.5">
                  {activeSkills.map((skill) => {
                    const isSelected = selectedSkill?.key === skill.key;
                    const band = getKidScoreBand(skill.avgOutOf10);
                    const pct =
                      skill.avgOutOf10 !== null
                        ? Math.round((skill.avgOutOf10 / 10) * 100)
                        : 0;
                    return (
                      <button
                        key={skill.key}
                        type="button"
                        onClick={() => setSelectedSkillKey(skill.key)}
                        className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? "bg-sky-50/70 border-sky-400"
                            : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-xs font-extrabold text-slate-900">
                            {skill.kidLabel}
                          </span>
                          <span className="font-mono text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                            {skill.avgOutOf10 !== null
                              ? skill.maxRaw === 2
                                ? `${skill.avgRaw?.toFixed(1)}/2`
                                : `${skill.avgOutOf10.toFixed(1)}/10`
                              : "-"}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${band.barClass}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] mt-1.5">
                          <span className={`font-bold ${band.textClass}`}>
                            {band.label}
                          </span>
                          <span className="text-slate-400 font-medium tabular-nums">
                            {skill.count} tugas
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Interactive Tips Deck for Selected Skill */}
                <div className="lg:col-span-4 bg-amber-50/60 border border-amber-200 rounded-2xl p-5 flex flex-col gap-4">
                  {selectedSkill && (
                    <>
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                          <Lightbulb size={20} />
                        </div>
                        <div>
                          <p className="text-[11px] font-bold text-amber-800">
                            Tips Khusus untuk Kamu
                          </p>
                          <h3 className="font-display text-base font-extrabold text-slate-900 leading-snug">
                            {selectedSkill.kidLabel}
                          </h3>
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed">
                        {selectedSkill.description}
                      </p>

                      <div className="flex flex-col gap-2">
                        {selectedSkill.tips.map((tip, idx) => (
                          <div
                            key={idx}
                            className="bg-white rounded-xl border border-amber-200/80 p-3 text-xs text-slate-800 leading-relaxed flex items-start gap-2.5"
                          >
                            <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-900 font-mono text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <span>{tip}</span>
                          </div>
                        ))}
                      </div>

                      {selectedSkill.focusRecordId && (
                        <button
                          type="button"
                          onClick={() =>
                            openReflectionPage(selectedSkill.focusRecordId!)
                          }
                          className="w-full inline-flex items-center justify-between gap-2 bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-950 font-bold text-xs px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
                        >
                          <span className="truncate">
                            Pelajari ulang: {selectedSkill.focusRecordTitle}
                          </span>
                          <ArrowRight size={14} className="shrink-0" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 5. Real Milestone Badges */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Koleksi Lencana Belajarmu
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Setiap lencana terbuka otomatis dari hasil kerja kerasmu. Klik
                  lencana untuk melihat syaratnya!
                </p>
              </div>
              <span className="text-xs font-extrabold text-amber-800 tabular-nums">
                {unlockedBadgesCount} / {badges.length} Terbuka
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {badges.map((badge) => {
                const style = BADGE_ACCENT_STYLES[badge.accent];
                const isSelected = activeBadge?.id === badge.id;
                return (
                  <button
                    key={badge.id}
                    type="button"
                    onClick={() =>
                      setSelectedBadgeId(isSelected ? null : badge.id)
                    }
                    className={`text-left p-3.5 rounded-2xl border transition-all flex flex-col gap-2.5 cursor-pointer ${
                      badge.unlocked
                        ? `${style.bg} ${
                            isSelected ? "ring-2 ring-slate-900" : ""
                          } ${style.border}`
                        : `bg-slate-50/80 border-slate-200 opacity-80 hover:opacity-100 ${
                            isSelected ? "ring-2 ring-slate-400" : ""
                          }`
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        badge.unlocked
                          ? `${style.iconBg} ${style.iconText}`
                          : "bg-slate-200/80 text-slate-500"
                      }`}
                    >
                      {renderBadgeIcon(badge)}
                    </div>
                    <div>
                      <p
                        className={`text-xs font-extrabold leading-snug ${
                          badge.unlocked ? style.text : "text-slate-700"
                        }`}
                      >
                        {badge.title}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500 mt-0.5 tabular-nums">
                        {badge.progressText}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {activeBadge && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-800">
                  <CheckCircle2
                    size={15}
                    className={
                      activeBadge.unlocked
                        ? "text-emerald-600 shrink-0"
                        : "text-slate-400 shrink-0"
                    }
                  />
                  <span>
                    <strong>{activeBadge.title}:</strong>{" "}
                    {activeBadge.description}
                  </span>
                </div>
                <span className="font-bold text-slate-600 tabular-nums">
                  Status: {activeBadge.unlocked ? "Sudah Kamu Raih!" : activeBadge.progressText}
                </span>
              </div>
            )}
          </section>

          {/* 6. Searchable Assessment History List */}
          <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 md:px-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Riwayat Tugas Literasimu
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Semua tugas membaca dan menulis yang sudah kamu kumpulkan.
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari judul atau token..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-sky-500 outline-none text-xs font-medium text-slate-800 transition-colors"
                />
              </div>
            </div>

            {filteredRecords.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Tidak ada tugas yang cocok dengan pencarianmu.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => {
                  const band = getKidScoreBand(rec.score);
                  const isSpotlit = spotlightRecord?.id === rec.id;
                  return (
                    <div
                      key={rec.id}
                      className={`px-5 md:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        isSpotlit ? "bg-sky-50/50" : "hover:bg-slate-50/70"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedRecordId(rec.id)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <p className="font-bold text-sm text-slate-900 truncate">
                          {rec.title}
                        </p>
                        <p className="text-xs text-slate-500 font-medium mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{rec.typeLabel}</span>
                          {rec.token && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px]">
                                Token {rec.token}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{rec.dateLong}</span>
                        </p>
                      </button>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-right">
                          <span className="font-mono text-base font-extrabold text-slate-900 tabular-nums block leading-none">
                            {rec.score !== null ? `${rec.score.toFixed(1)}/10` : "-"}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${band.textClass}`}
                          >
                            {band.shortLabel}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => openReflectionPage(rec.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-800 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Lihat Review</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </SiswaLayout>
  );
}
