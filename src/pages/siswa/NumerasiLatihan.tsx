import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  addDoc,
  collection,
  getDocs,
  limit,
  query,
  where,
} from "../../lib/sheetsDb";
import { motion, AnimatePresence } from "motion/react";
import { db, handleFirestoreError, OperationType } from "../../firebase";
import SiswaNumerasiLayout from "../../components/SiswaNumerasiLayout";
import {
  ALL_OPERATIONS,
  AdaptiveLevelAnalysis,
  LEVEL_META,
  NumerasiLevel,
  NumerasiOperation,
  NumerasiQuestion,
  NumerasiQuestionResult,
  NumerasiSessionRecord,
  OPERATION_META,
  analyzeAdaptiveLevel,
  formatCountdownClock,
  formatDurationCompact,
  generateNumerasiQuestions,
  getNumerasiMasteryBadge,
  getSessionRules,
  verifyExpressionString,
} from "../../lib/numerasiEngine";
import {
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Flame,
  Clock,
  Star,
  ArrowRight,
  Delete,
  TrendingUp,
  TrendingDown,
  Keyboard,
  CornerDownLeft,
  ArrowLeft,
  Save,
  AlertCircle,
  Gauge,
  ShieldCheck,
  Timer,
  Minus,
} from "lucide-react";

type Phase = "setup" | "playing" | "result";

export default function SiswaNumerasiLatihan({ user }: { user: any }) {
  const studentId = String(user?.id || user?.username || "").trim();
  const teacherId = String(user?.teacherId || "").trim();
  const studentName = String(
    user?.namaLengkap || user?.namaPanggilan || "Peserta Didik"
  ).trim();

  // Setup states (level, questionCount, and ketik/numpad input are fixed/automatic)
  const [operation, setOperation] = useState<NumerasiOperation>("penjumlahan");

  // Complete student session history for consistency engine
  const [pastSessions, setPastSessions] = useState<NumerasiSessionRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // Active game states
  const [phase, setPhase] = useState<Phase>("setup");
  const [activeLevel, setActiveLevel] = useState<NumerasiLevel>("dasar");
  const [activeTimeLimit, setActiveTimeLimit] = useState<number>(60);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(60);
  const [questions, setQuestions] = useState<NumerasiQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [results, setResults] = useState<NumerasiQuestionResult[]>([]);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    expected: number;
    given: number;
  } | null>(null);

  // Final result states
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [wasTimedOut, setWasTimedOut] = useState(false);
  const [answeredCountFinal, setAnsweredCountFinal] = useState(0);
  const [postAnalysis, setPostAnalysis] =
    useState<AdaptiveLevelAnalysis | null>(null);
  const [savingResult, setSavingResult] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Mutable refs for safe timer + auto-submit handling without stale closures
  const sessionStartRef = useRef<number>(0);
  const questionStartRef = useRef<number>(0);
  const deadlineRef = useRef<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const finishedRef = useRef<boolean>(false);
  const resultsRef = useRef<NumerasiQuestionResult[]>([]);
  const bestStreakRef = useRef<number>(0);
  const questionsRef = useRef<NumerasiQuestion[]>([]);
  const activeLevelRef = useRef<NumerasiLevel>("dasar");
  const activeTimeLimitRef = useRef<number>(60);
  const operationRef = useRef<NumerasiOperation>("penjumlahan");
  const pastSessionsRef = useRef<NumerasiSessionRecord[]>([]);

  useEffect(() => {
    pastSessionsRef.current = pastSessions;
  }, [pastSessions]);

  // Load ALL numeracy records for this student to analyze consistency
  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;

    const loadHistory = async () => {
      setLoadingHistory(true);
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
              new Date(a.completedAt || 0).getTime() -
              new Date(b.completedAt || 0).getTime()
          );
        setPastSessions(list);
      } catch (err) {
        console.error("Gagal memuat histori numerasi siswa:", err);
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    };

    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  // Compute adaptive analysis across all 5 operations
  const adaptiveMap = useMemo(() => {
    const map: Record<NumerasiOperation, AdaptiveLevelAnalysis> = {} as Record<
      NumerasiOperation,
      AdaptiveLevelAnalysis
    >;
    ALL_OPERATIONS.forEach((op) => {
      map[op] = analyzeAdaptiveLevel(pastSessions, op);
    });
    return map;
  }, [pastSessions]);

  const selectedAnalysis = adaptiveMap[operation];
  const selectedRules = getSessionRules(operation);

  const finalizeSession = async (
    answeredResults: NumerasiQuestionResult[],
    finalBestStreak: number,
    timedOut: boolean
  ) => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    if (advanceTimerRef.current) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }

    const sessionQuestions = questionsRef.current;
    const op = operationRef.current;
    const usedLevel = activeLevelRef.current;
    const limitSec = activeTimeLimitRef.current;

    // Pad any unanswered questions if time ran out
    const paddedResults: NumerasiQuestionResult[] = [...answeredResults];
    for (let i = answeredResults.length; i < sessionQuestions.length; i++) {
      const q = sessionQuestions[i];
      paddedResults.push({
        expression: q.expression,
        operation: q.operation,
        expected: q.answer,
        given: null,
        isCorrect: false,
        timeMs: 0,
      });
    }

    const total = sessionQuestions.length;
    const answeredCount = answeredResults.length;
    const correct = paddedResults.filter((r) => r.isCorrect).length;
    const wrong = total - correct;
    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    const rawElapsed = Math.round((Date.now() - sessionStartRef.current) / 1000);
    const finalDuration = timedOut
      ? limitSec
      : Math.max(1, Math.min(limitSec, rawElapsed));
    const avgSec =
      answeredCount > 0
        ? Number((finalDuration / answeredCount).toFixed(1))
        : limitSec;
    const completedAt = new Date().toISOString();

    // Evaluate updated adaptive level & consistency INCLUDING this new session
    const provisionalRecord: NumerasiSessionRecord = {
      id: `temp-${Date.now()}`,
      studentId,
      teacherId,
      studentName: studentName.slice(0, 150),
      studentNisn: String(user?.nisn || "").trim().slice(0, 32),
      studentClass: String(user?.kelas || "").trim().slice(0, 30),
      operation: op,
      level: usedLevel,
      inputMode: "ketik",
      totalQuestions: total,
      answeredCount,
      correctCount: correct,
      wrongCount: wrong,
      score,
      accuracy: score,
      durationSeconds: finalDuration,
      timeLimitSeconds: limitSec,
      timedOut,
      avgTimePerQuestion: avgSec,
      bestStreak: finalBestStreak,
      details: paddedResults.slice(0, 50),
      completedAt,
    };

    const updatedHistory = [...pastSessionsRef.current, provisionalRecord];
    const nextAnalysis = analyzeAdaptiveLevel(updatedHistory, op);

    setResults(paddedResults);
    setAnsweredCountFinal(answeredCount);
    setWasTimedOut(timedOut);
    setElapsedSeconds(finalDuration);
    setPostAnalysis(nextAnalysis);
    setFeedback(null);
    setPhase("result");

    if (!studentId) return;
    setSavingResult(true);
    setSaveError(null);

    const payload = {
      studentId,
      teacherId,
      studentName: studentName.slice(0, 150),
      studentNisn: String(user?.nisn || "").trim().slice(0, 32),
      studentClass: String(user?.kelas || "").trim().slice(0, 30),
      operation: op,
      level: usedLevel,
      inputMode: "ketik" as const,
      totalQuestions: total,
      answeredCount,
      correctCount: correct,
      wrongCount: wrong,
      score,
      accuracy: score,
      durationSeconds: finalDuration,
      timeLimitSeconds: limitSec,
      timedOut,
      avgTimePerQuestion: avgSec,
      bestStreak: finalBestStreak,
      consistencyScore: nextAnalysis.consistencyScore ?? score,
      recommendedNextLevel: nextAnalysis.currentLevel,
      levelTransition: nextAnalysis.lastTransition,
      details: paddedResults.slice(0, 50),
      completedAt,
    };

    try {
      const docRef = await addDoc(collection(db, "numerasi_sessions"), payload);
      const savedDoc: NumerasiSessionRecord = {
        id: docRef.id,
        ...payload,
      };
      setPastSessions((prev) => [...prev, savedDoc]);
      setSavedSuccess(true);
    } catch (err) {
      setSaveError("Hasil selesai, namun gagal menyimpan ke server.");
      try {
        handleFirestoreError(err, OperationType.CREATE, "numerasi_sessions");
      } catch {
        // handled via UI banner
      }
    } finally {
      setSavingResult(false);
    }
  };

  // Countdown timer loop while playing
  useEffect(() => {
    if (phase !== "playing") return;

    const tick = () => {
      if (finishedRef.current) return;
      const msLeft = deadlineRef.current - Date.now();
      const secsLeft = Math.max(0, Math.ceil(msLeft / 1000));
      setRemainingSeconds(secsLeft);

      if (msLeft <= 0) {
        void finalizeSession(
          resultsRef.current,
          bestStreakRef.current,
          true
        );
      }
    };

    tick();
    const interval = window.setInterval(tick, 200);
    return () => window.clearInterval(interval);
  }, [phase]);

  // Focus text input automatically on each new question
  useEffect(() => {
    if (phase === "playing" && !feedback) {
      inputRef.current?.focus();
    }
  }, [phase, currentIdx, feedback]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) {
        window.clearTimeout(advanceTimerRef.current);
      }
    };
  }, []);

  const startPractice = (targetOp?: NumerasiOperation) => {
    const op = targetOp || operation;
    const analysis = analyzeAdaptiveLevel(pastSessionsRef.current, op);
    const rules = getSessionRules(op);
    const autoLevel = analysis.currentLevel;

    // Collect previously seen expressions from Firestore history + local rolling cache
    // so every new session serves fresh, unique questions
    const excludeSet = new Set<string>();
    pastSessionsRef.current.forEach((sess) => {
      if (sess.operation === op && Array.isArray(sess.details)) {
        sess.details.forEach((d) => {
          if (d?.expression) excludeSet.add(d.expression);
        });
      }
    });

    const storageKey = `numerasi_seen_${studentId || "guest"}_${op}_${autoLevel}`;
    let cachedSeen: string[] = [];
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          cachedSeen = parsed.filter((x): x is string => typeof x === "string");
          cachedSeen.forEach((expr) => excludeSet.add(expr));
        }
      }
    } catch {
      // ignore storage errors
    }

    const generated = generateNumerasiQuestions(
      op,
      autoLevel,
      rules.questionCount,
      excludeSet
    );

    // Record newly generated expressions in rolling cache (max 400 recent items)
    try {
      const merged = [
        ...cachedSeen,
        ...generated.map((q) => q.expression),
      ].slice(-400);
      window.localStorage.setItem(storageKey, JSON.stringify(merged));
    } catch {
      // ignore storage quota errors
    }

    finishedRef.current = false;
    resultsRef.current = [];
    bestStreakRef.current = 0;
    questionsRef.current = generated;
    activeLevelRef.current = autoLevel;
    activeTimeLimitRef.current = rules.timeLimitSeconds;
    operationRef.current = op;

    const now = Date.now();
    sessionStartRef.current = now;
    questionStartRef.current = now;
    deadlineRef.current = now + rules.timeLimitSeconds * 1000;

    setOperation(op);
    setActiveLevel(autoLevel);
    setActiveTimeLimit(rules.timeLimitSeconds);
    setRemainingSeconds(rules.timeLimitSeconds);
    setQuestions(generated);
    setCurrentIdx(0);
    setTypedAnswer("");
    setResults([]);
    setStreak(0);
    setBestStreak(0);
    setFeedback(null);
    setElapsedSeconds(0);
    setWasTimedOut(false);
    setAnsweredCountFinal(0);
    setPostAnalysis(null);
    setSaveError(null);
    setSavedSuccess(false);
    setPhase("playing");
  };

  const submitAnswer = (numericAnswer: number) => {
    if (phase !== "playing" || feedback || finishedRef.current) return;
    const currentQ = questions[currentIdx];
    if (!currentQ) return;

    const now = Date.now();
    const timeMs = Math.max(100, now - questionStartRef.current);
    // Re-verify expected answer directly from the displayed expression string
    const verifiedExpected =
      verifyExpressionString(currentQ.expression) ?? currentQ.answer;
    const isCorrect = numericAnswer === verifiedExpected;

    const nextStreak = isCorrect ? streak + 1 : 0;
    const nextBestStreak = Math.max(bestStreak, nextStreak);
    setStreak(nextStreak);
    setBestStreak(nextBestStreak);
    bestStreakRef.current = nextBestStreak;

    const record: NumerasiQuestionResult = {
      expression: currentQ.expression,
      operation: currentQ.operation,
      expected: verifiedExpected,
      given: numericAnswer,
      isCorrect,
      timeMs,
    };

    const nextResults = [...resultsRef.current, record];
    resultsRef.current = nextResults;
    setResults(nextResults);
    setFeedback({
      isCorrect,
      expected: verifiedExpected,
      given: numericAnswer,
    });

    // Crisp fast pacing for 20 questions in 60s
    const delayMs = isCorrect ? 260 : 620;
    advanceTimerRef.current = window.setTimeout(() => {
      if (finishedRef.current) return;
      setFeedback(null);
      setTypedAnswer("");
      if (currentIdx + 1 >= questions.length) {
        void finalizeSession(nextResults, nextBestStreak, false);
      } else {
        setCurrentIdx((idx) => idx + 1);
        questionStartRef.current = Date.now();
      }
    }, delayMs);
  };

  const handleTypedSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!typedAnswer.trim() || feedback || finishedRef.current) return;
    const parsed = Number(typedAnswer.trim());
    if (!Number.isFinite(parsed)) return;
    submitAnswer(parsed);
  };

  const handleNumpadDigit = (digit: string) => {
    if (feedback || finishedRef.current) return;
    setTypedAnswer((prev) => (prev.length >= 6 ? prev : prev + digit));
  };

  const handleNumpadBackspace = () => {
    if (feedback || finishedRef.current) return;
    setTypedAnswer((prev) => prev.slice(0, -1));
  };

  const currentQuestion = questions[currentIdx];
  const finalCorrect = results.filter((r) => r.isCorrect).length;
  const finalWrong = results.length - finalCorrect;
  const finalScore =
    results.length > 0 ? Math.round((finalCorrect / results.length) * 100) : 0;
  const mastery = getNumerasiMasteryBadge(phase === "result" ? finalScore : null);

  const isTimeCritical = remainingSeconds <= 15;
  const timePercent = Math.max(
    0,
    Math.min(100, Math.round((remainingSeconds / activeTimeLimit) * 100))
  );

  return (
    <SiswaNumerasiLayout user={user}>
      {/* PHASE 1: SETUP */}
      {phase === "setup" && (
        <div className="flex flex-col gap-6">
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
                Portal Numerasi · Level Adaptif Otomatis
              </p>
              <h1 className="font-display text-2xl md:text-3xl font-extrabold text-slate-900 mt-0.5">
                Arena Berhitung
              </h1>
              <p className="text-sm text-slate-500 font-medium mt-1">
                Tingkat kesulitan naik atau turun otomatis berdasarkan konsistensi
                seluruh riwayat latihanmu.
              </p>
            </div>

            <Link
              to="/siswa/numerasi/progres"
              className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-teal-300 text-xs font-bold text-teal-800 transition-colors shrink-0"
            >
              <TrendingUp size={15} />
              <span>Lihat Progresku ({pastSessions.length} Sesi)</span>
            </Link>
          </header>

          {/* Step 1: Select Operation */}
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-base font-bold text-slate-800">
              1. Pilih Operasi Hitung
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {ALL_OPERATIONS.map((opKey) => {
                const meta = OPERATION_META[opKey];
                const rules = getSessionRules(opKey);
                const analysis = adaptiveMap[opKey];
                const levelMeta = LEVEL_META[analysis.currentLevel];
                const isSelected = operation === opKey;

                return (
                  <button
                    key={opKey}
                    type="button"
                    onClick={() => setOperation(opKey)}
                    className={`text-left rounded-2xl p-4 border-2 transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                      isSelected
                        ? "bg-white border-teal-600 shadow-sm ring-2 ring-teal-500/15"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`w-11 h-11 rounded-xl flex items-center justify-center font-display text-2xl font-extrabold shrink-0 ${
                          isSelected
                            ? `${meta.solidBgClass} text-white`
                            : `${meta.bgClass} ${meta.textClass}`
                        }`}
                      >
                        {meta.symbol}
                      </span>
                      <div className="text-right">
                        <span
                          className={`text-[11px] font-extrabold block ${levelMeta.badgeText}`}
                        >
                          {levelMeta.shortLabel}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                          {rules.questionCount} soal · {rules.timeLimitLabel}
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="font-display text-sm font-extrabold text-slate-900">
                        {meta.label}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {analysis.consistencyScore !== null
                          ? `Konsistensi: ${analysis.consistencyScore}% · ${analysis.totalOperationSessions} sesi`
                          : "Belum berlatih · Mulai Dasar"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Adaptive Level Analysis + Fixed Session Rules */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Automatic Adaptive Level Card */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gauge size={18} className="text-teal-700" />
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Analisis Level Otomatis · {OPERATION_META[operation].label}
                    </h2>
                  </div>
                  <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                    {loadingHistory
                      ? "Menganalisis..."
                      : `${selectedAnalysis.totalOperationSessions} rekaman dianalisis`}
                  </span>
                </div>

                {/* Active Auto Level Box */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Tingkat Kesulitan Aktif (Otomatis)
                    </span>
                    <p className="font-display text-xl font-extrabold text-slate-900 mt-0.5">
                      {LEVEL_META[selectedAnalysis.currentLevel].label}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Cakupan:{" "}
                      <strong>
                        {
                          LEVEL_META[selectedAnalysis.currentLevel].rangeHint[
                            operation
                          ]
                        }
                      </strong>
                    </p>
                  </div>

                  <div className="sm:text-right border-t sm:border-t-0 pt-2.5 sm:pt-0 border-slate-200">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Skor Konsistensi
                    </span>
                    <p className="font-display text-2xl font-extrabold text-teal-700 tabular-nums">
                      {selectedAnalysis.consistencyScore !== null
                        ? `${selectedAnalysis.consistencyScore}%`
                        : "—"}
                    </p>
                    <p className="text-[11px] font-bold text-slate-600">
                      {selectedAnalysis.consistencyLabel}
                    </p>
                  </div>
                </div>

                {operation === "campuran" && (
                  <div className="rounded-xl bg-slate-900/5 border border-slate-200 px-3.5 py-2.5 text-[11px] text-slate-700 leading-relaxed flex flex-col gap-1.5">
                    <p className="font-extrabold text-slate-900">
                      Struktur 3 Level Hitung Campuran (+/− dengan ×/÷):
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                      <span
                        className={`px-2 py-1 rounded-lg border ${
                          selectedAnalysis.currentLevel === "dasar"
                            ? "bg-white border-teal-500 font-bold text-teal-900"
                            : "bg-white/70 border-slate-200 text-slate-600"
                        }`}
                      >
                        Lv.1: 3 bilangan · 2 operasi
                      </span>
                      <span
                        className={`px-2 py-1 rounded-lg border ${
                          selectedAnalysis.currentLevel === "menengah"
                            ? "bg-white border-teal-500 font-bold text-teal-900"
                            : "bg-white/70 border-slate-200 text-slate-600"
                        }`}
                      >
                        Lv.2: 4 bilangan · 3 operasi
                      </span>
                      <span
                        className={`px-2 py-1 rounded-lg border ${
                          selectedAnalysis.currentLevel === "mahir"
                            ? "bg-white border-teal-500 font-bold text-teal-900"
                            : "bg-white/70 border-slate-200 text-slate-600"
                        }`}
                      >
                        Lv.3: 5 bilangan · 4 operasi
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-500">
                      Aturan hitung: dahulukan <strong>×</strong> dan{" "}
                      <strong>÷</strong>, lalu kerjakan <strong>+</strong> dan{" "}
                      <strong>−</strong> urut dari kiri ke kanan.
                    </p>
                  </div>
                )}

                {/* Consistency Progress Steps Toward Next Level */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">
                      Progres Konsistensi Naik Level
                    </span>
                    <span className="font-mono font-bold text-teal-700 tabular-nums">
                      {selectedAnalysis.currentLevel === "mahir"
                        ? "Level Maksimal"
                        : `${selectedAnalysis.consistentHighStreak}/${selectedAnalysis.requiredStreakToPromote} sesi konsisten`}
                    </span>
                  </div>

                  {selectedAnalysis.currentLevel !== "mahir" && (
                    <div className="grid grid-cols-3 gap-2">
                      {[1, 2, 3].map((step) => (
                        <div
                          key={step}
                          className={`h-2.5 rounded-full transition-colors ${
                            step <= selectedAnalysis.consistentHighStreak
                              ? "bg-teal-600"
                              : "bg-slate-200"
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-slate-600 leading-relaxed mt-1">
                    {selectedAnalysis.reason}
                  </p>
                  <p className="text-xs font-semibold text-teal-800 bg-teal-50/70 border border-teal-100 rounded-xl px-3 py-2">
                    {selectedAnalysis.nextMilestoneText}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
                <ShieldCheck size={15} className="text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Aturan adaptif: <strong>Naik level</strong> setelah 3 sesi
                  beruntun stabil (skor ≥ 85 &amp; tuntas ≥ 85% soal).{" "}
                  <strong>Turun level</strong> jika 2 sesi beruntun kesulitan
                  (skor &lt; 60 atau tuntas &lt; 50%) agar anak berlatih lebih
                  nyaman.
                </span>
              </div>
            </div>

            {/* Session Rules & Start Panel */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-800 mb-2">
                    2. Aturan Sesi {OPERATION_META[operation].shortLabel}
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Jumlah Soal
                      </span>
                      <p className="font-display text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                        {selectedRules.questionCount} Soal
                      </p>
                      <span className="text-[11px] text-slate-500">
                        Tetap per sesi
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Batas Waktu
                      </span>
                      <p className="font-display text-xl font-extrabold text-teal-700 tabular-nums mt-0.5">
                        {selectedRules.timeLimitLabel}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        Hitung mundur otomatis
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-teal-50/70 border border-teal-200 px-3.5 py-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                    <Keyboard size={17} />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-teal-950">
                      Mode Menjawab: Ketik / Numpad
                    </p>
                    <p className="text-[11px] text-teal-800/90 leading-snug">
                      Ketik angka lewat keyboard (Enter) atau ketuk tombol
                      numpad layar untuk menjawab cepat.
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={loadingHistory}
                onClick={() => startPractice(operation)}
                className="w-full flex items-center justify-center gap-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-sm py-3.5 px-5 rounded-xl transition-colors shadow-sm cursor-pointer"
              >
                <Play size={18} />
                <span>
                  Mulai {OPERATION_META[operation].shortLabel} (
                  {LEVEL_META[selectedAnalysis.currentLevel].shortLabel} ·{" "}
                  {selectedRules.questionCount} Soal)
                </span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* PHASE 2: ACTIVE PRACTICE ARENA WITH COUNTDOWN TIMER */}
      {phase === "playing" && currentQuestion && (
        <div className="max-w-2xl mx-auto w-full flex flex-col gap-5">
          {/* Practice Top Bar with Countdown */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    finishedRef.current = true;
                    setPhase("setup");
                  }}
                  title="Batalkan dan kembali ke menu"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                >
                  <ArrowLeft size={16} />
                </button>
                <div>
                  <p className="text-xs font-extrabold text-slate-900">
                    {OPERATION_META[operation].label} ·{" "}
                    {LEVEL_META[activeLevel].label}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    Soal {currentIdx + 1} dari {questions.length}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
                <div className="flex items-center gap-1 text-amber-600">
                  <Flame size={15} />
                  <span>{streak}</span>
                </div>

                {/* Countdown Clock */}
                <div
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-sm font-extrabold tabular-nums ${
                    isTimeCritical
                      ? "bg-rose-50 border-rose-300 text-rose-700"
                      : "bg-slate-900 border-slate-900 text-white"
                  }`}
                >
                  <Timer size={15} />
                  <span>{formatCountdownClock(remainingSeconds)}</span>
                  {isTimeCritical && (
                    <span className="font-sans text-[10px] font-bold uppercase ml-1">
                      Cepat!
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Dual Progress Bars: Question Progress + Remaining Time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[10px] font-bold text-slate-500 tabular-nums">
                  <span>Progres Soal</span>
                  <span>
                    {currentIdx + (feedback ? 1 : 0)}/{questions.length}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-600 rounded-full transition-[width] duration-200"
                    style={{
                      width: `${Math.round(
                        ((currentIdx + (feedback ? 1 : 0)) / questions.length) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[10px] font-bold text-slate-500 tabular-nums">
                  <span>Sisa Waktu</span>
                  <span className={isTimeCritical ? "text-rose-600" : ""}>
                    {remainingSeconds} dtk
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-200 ${
                      isTimeCritical ? "bg-rose-500" : "bg-sky-500"
                    }`}
                    style={{ width: `${timePercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Focal Question Card */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8 flex flex-col items-center gap-5 shadow-xs">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentQuestion.index}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.14 }}
                className="w-full flex flex-col items-center gap-1.5 text-center"
              >
                <span className="text-xs font-bold uppercase tracking-widest text-teal-700">
                  {currentQuestion.operation === "campuran"
                    ? `Campuran · ${currentQuestion.operands.length} Bilangan, ${currentQuestion.operators.length} Operasi`
                    : OPERATION_META[currentQuestion.operation].label}
                </span>
                <div
                  className={`font-mono font-extrabold text-slate-900 tracking-tight tabular-nums py-2 flex flex-wrap items-center justify-center gap-x-2 sm:gap-x-3 gap-y-1 ${
                    currentQuestion.operands.length >= 5
                      ? "text-2xl sm:text-4xl"
                      : currentQuestion.operands.length === 4
                      ? "text-3xl sm:text-4xl"
                      : currentQuestion.operands.length === 3
                      ? "text-3xl sm:text-5xl"
                      : "text-4xl sm:text-6xl"
                  }`}
                >
                  {currentQuestion.operands.map((num, idx) => (
                    <React.Fragment key={idx}>
                      <span>{num}</span>
                      {idx < currentQuestion.operators.length && (
                        <span className="text-teal-600">
                          {currentQuestion.operators[idx]}
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                  <span className="text-slate-400">=</span>
                  <span>?</span>
                </div>
                {currentQuestion.operation === "campuran" && (
                  <p className="text-[11px] font-semibold text-slate-500">
                    Ingat urutan hitung: kerjakan{" "}
                    <strong className="text-slate-700">× / ÷</strong> lebih dulu,
                    lalu <strong className="text-slate-700">+ / −</strong> urut
                    dari kiri
                  </p>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Feedback Banner */}
            <div className="min-h-[40px] w-full flex items-center justify-center">
              {feedback ? (
                <motion.div
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className={`w-full rounded-xl px-4 py-2 text-sm font-bold flex items-center justify-center gap-2 border ${
                    feedback.isCorrect
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  {feedback.isCorrect ? (
                    <>
                      <CheckCircle2 size={17} className="text-emerald-600" />
                      <span>Tepat! {feedback.expected}</span>
                    </>
                  ) : (
                    <>
                      <XCircle size={17} className="text-rose-600" />
                      <span>
                        Jawaban benar:{" "}
                        <strong className="font-mono">{feedback.expected}</strong>
                      </span>
                    </>
                  )}
                </motion.div>
              ) : (
                <p className="text-xs font-medium text-slate-400">
                  Ketik jawaban atau gunakan numpad, lalu tekan Enter / OK
                </p>
              )}
            </div>

            {/* Answer Zone (Ketik / Numpad Only) */}
            <div className="w-full max-w-sm flex flex-col gap-3.5">
              <form onSubmit={handleTypedSubmit} className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={typedAnswer}
                  disabled={Boolean(feedback)}
                  onChange={(e) => {
                    const onlyDigits = e.target.value.replace(/[^0-9]/g, "");
                    setTypedAnswer(onlyDigits.slice(0, 6));
                  }}
                  placeholder="Jawaban..."
                  className="flex-1 text-center font-mono text-2xl font-extrabold tabular-nums bg-slate-50 border-2 border-slate-300 focus:border-teal-600 focus:bg-white rounded-2xl py-3 px-4 outline-none transition-colors"
                />
                <button
                  type="submit"
                  disabled={!typedAnswer.trim() || Boolean(feedback)}
                  className="bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white font-bold px-5 rounded-2xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <CornerDownLeft size={18} />
                  <span>Kirim</span>
                </button>
              </form>

              {/* Touch-Friendly Numpad */}
              <div className="grid grid-cols-3 gap-2">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={Boolean(feedback)}
                    onClick={() => handleNumpadDigit(d)}
                    className="py-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-900 font-mono text-xl font-extrabold transition-all cursor-pointer disabled:opacity-50"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={Boolean(feedback)}
                  onClick={handleNumpadBackspace}
                  aria-label="Hapus angka"
                  className="py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-sm flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Delete size={18} />
                  <span>Hapus</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(feedback)}
                  onClick={() => handleNumpadDigit("0")}
                  className="py-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-900 font-mono text-xl font-extrabold transition-all cursor-pointer disabled:opacity-50"
                >
                  0
                </button>
                <button
                  type="button"
                  disabled={!typedAnswer.trim() || Boolean(feedback)}
                  onClick={() => handleTypedSubmit()}
                  className="py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white font-bold text-sm transition-colors cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PHASE 3: RESULT SUMMARY + AUTOMATIC LEVEL EVALUATION */}
      {phase === "result" && (
        <div className="max-w-3xl mx-auto w-full flex flex-col gap-5">
          {/* Score Hero Card */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8 flex flex-col items-center text-center gap-4">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((starIdx) => (
                <Star
                  key={starIdx}
                  size={28}
                  className={
                    starIdx <= mastery.stars
                      ? "text-amber-400 fill-amber-400"
                      : "text-slate-200"
                  }
                />
              ))}
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
                {wasTimedOut ? "Waktu Habis" : "Sesi Tuntas"} ·{" "}
                {OPERATION_META[operation].label} ({LEVEL_META[activeLevel].shortLabel})
              </p>
              <h2 className="font-display text-4xl md:text-5xl font-extrabold text-slate-900 tabular-nums mt-1">
                {finalScore}
                <span className="text-xl text-slate-400 font-bold">/100</span>
              </h2>
              <p className={`text-sm font-bold mt-1 ${mastery.textClass}`}>
                Predikat: {mastery.label} · Terjawab {answeredCountFinal}/
                {results.length} soal
              </p>
            </div>

            {/* Automatic Consistency & Level Transition Verdict */}
            {postAnalysis && (
              <div
                className={`w-full rounded-2xl border p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  postAnalysis.lastTransition === "up"
                    ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                    : postAnalysis.lastTransition === "down"
                    ? "bg-amber-50 border-amber-300 text-amber-950"
                    : "bg-slate-50 border-slate-200 text-slate-900"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      postAnalysis.lastTransition === "up"
                        ? "bg-emerald-600 text-white"
                        : postAnalysis.lastTransition === "down"
                        ? "bg-amber-500 text-white"
                        : "bg-teal-600 text-white"
                    }`}
                  >
                    {postAnalysis.lastTransition === "up" ? (
                      <TrendingUp size={20} />
                    ) : postAnalysis.lastTransition === "down" ? (
                      <TrendingDown size={20} />
                    ) : (
                      <Minus size={20} />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider">
                      {postAnalysis.lastTransition === "up"
                        ? `Naik Level Otomatis → ${LEVEL_META[postAnalysis.currentLevel].label}`
                        : postAnalysis.lastTransition === "down"
                        ? `Penyesuaian Level Otomatis → ${LEVEL_META[postAnalysis.currentLevel].label}`
                        : `Level Berikutnya: ${LEVEL_META[postAnalysis.currentLevel].label}`}
                    </p>
                    <p className="text-xs mt-1 leading-relaxed opacity-90">
                      {postAnalysis.reason}
                    </p>
                    <p className="text-[11px] font-bold mt-1">
                      {postAnalysis.nextMilestoneText}
                    </p>
                  </div>
                </div>

                <div className="sm:text-right shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-black/10">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-70 block">
                    Konsistensi
                  </span>
                  <span className="font-display text-2xl font-extrabold tabular-nums">
                    {postAnalysis.consistencyScore ?? finalScore}%
                  </span>
                  <span className="text-[11px] font-bold block">
                    {postAnalysis.consistencyLabel}
                  </span>
                </div>
              </div>
            )}

            {/* Save Status */}
            <div className="text-xs font-semibold">
              {savingResult ? (
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <Save size={14} />
                  Menyimpan rekaman dan memperbarui analisis konsistensi...
                </span>
              ) : saveError ? (
                <span className="inline-flex items-center gap-1.5 text-rose-600">
                  <AlertCircle size={14} />
                  {saveError}
                </span>
              ) : savedSuccess ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <CheckCircle2 size={14} />
                  Rekaman tersimpan otomatis ke Progres Numerasiku
                </span>
              ) : null}
            </div>

            {/* KPI Strip */}
            <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
                <p className="text-[11px] font-bold text-emerald-700">Benar</p>
                <p className="font-display text-2xl font-extrabold text-emerald-900 tabular-nums">
                  {finalCorrect}
                </p>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5">
                <p className="text-[11px] font-bold text-rose-700">
                  Salah / Terlewat
                </p>
                <p className="font-display text-2xl font-extrabold text-rose-900 tabular-nums">
                  {finalWrong}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                <p className="text-[11px] font-bold text-slate-600">
                  Waktu Pakai
                </p>
                <p className="font-display text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatDurationCompact(elapsedSeconds)}
                </p>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5">
                <p className="text-[11px] font-bold text-amber-700">
                  Beruntun Terbaik
                </p>
                <p className="font-display text-2xl font-extrabold text-amber-900 tabular-nums">
                  {bestStreak}
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => startPractice(operation)}
                className="inline-flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm px-5 py-3 rounded-xl transition-colors cursor-pointer"
              >
                <RotateCcw size={16} />
                <span>
                  Latih Lagi (
                  {
                    LEVEL_META[postAnalysis?.currentLevel || activeLevel]
                      .shortLabel
                  }
                  )
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPhase("setup")}
                className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-sm px-5 py-3 rounded-xl transition-colors cursor-pointer"
              >
                <span>Ganti Operasi</span>
              </button>
              <Link
                to="/siswa/numerasi/progres"
                className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm px-5 py-3 rounded-xl transition-colors"
              >
                <span>Lihat Progresku</span>
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>

          {/* Question-by-Question Review */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3">
            <h3 className="font-display text-base font-bold text-slate-900">
              Tinjauan Jawaban Sesi Ini ({results.length} Soal)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {results.map((item, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-2 text-sm ${
                    item.isCorrect
                      ? "bg-emerald-50/40 border-emerald-200"
                      : "bg-rose-50/60 border-rose-200"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-bold text-slate-400 tabular-nums w-5">
                      {idx + 1}.
                    </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {item.expression} = {item.expected}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-xs font-bold tabular-nums">
                    {!item.isCorrect && (
                      <span className="text-rose-700 font-mono">
                        {item.given === null ? (
                          <span className="font-sans text-[11px]">
                            Waktu Habis
                          </span>
                        ) : (
                          <span className="line-through">{item.given}</span>
                        )}
                      </span>
                    )}
                    {item.isCorrect ? (
                      <CheckCircle2 size={16} className="text-emerald-600" />
                    ) : (
                      <XCircle size={16} className="text-rose-600" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </SiswaNumerasiLayout>
  );
}
