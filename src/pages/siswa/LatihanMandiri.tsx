import React, { useEffect, useRef, useState } from "react";
import {
  addDoc,
  collection,
  getDocs,
  limit,
  query,
  where,
} from "../../lib/sheetsDb";
import { db } from "../../firebase";
import SiswaLayout from "../../components/SiswaLayout";
import MatchingRopeQuestion from "../../components/MatchingRopeQuestion";
import StudentReflectionReview from "../../components/StudentReflectionReview";
import AntiCopyWarningModal from "../../components/AntiCopyWarningModal";
import {
  LatihanActivityType,
  LatihanMandiriSubmission,
  LatihanReadingAnswers,
  LatihanReadingContent,
  LatihanTopicOption,
  OPTION_LETTERS,
  createEmptyLatihanReadingAnswers,
  getLocalDateKeys,
  gradeLatihanK1,
} from "../../lib/latihanMandiri";
import {
  BlockedInputAction,
  VerbatimCopyMatch,
  buildReadingAnswerFields,
  buildReadingReferenceSources,
  detectExactVerbatimCopies,
  getProtectedInputProps,
  getProtectedPassageProps,
} from "../../lib/antiCopyPaste";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  History,
  Loader2,
  PenTool,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";

type Stage =
  | "home"
  | "pick_topic"
  | "working_reading"
  | "working_writing"
  | "result"
  | "history";

function renderUnderlinedSentence(sentence: string): React.ReactNode {
  const parts = String(sentence || "").split(/(<u>.*?<\/u>)/gi);
  return parts.map((part, idx) => {
    const match = part.match(/^<u>(.*?)<\/u>$/i);
    if (match) {
      return (
        <u
          key={idx}
          className="decoration-2 decoration-violet-500 underline-offset-4 font-extrabold text-violet-900 bg-violet-100/70 px-1 rounded"
        >
          {match[1]}
        </u>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function createEmptyWritingAnswers() {
  return {
    freewriting: {
      selectedWords: [] as string[],
      checklist: {
        idePokok: false,
        detailPendukung: false,
        runtut: false,
        semuaKosakata: false,
        ejaan: false,
      },
      refleksi: {
        mudah: "",
        sulit: "",
        langkahSelanjutnya: "",
      },
      activityLogs: [] as string[],
    },
    kuadran2: {
      idePokok: "",
      detailPendukung: ["", "", "", "", ""],
      kesimpulan: "",
    },
    kuadran3: {
      paragraf: "",
    },
  };
}

export default function SiswaLatihanMandiri({ user }: { user: any }) {
  const studentId = String(user?.id || user?.username || "").trim();
  const teacherId = String(user?.teacherId || "").trim();
  const studentName =
    user?.namaLengkap || user?.namaPanggilan || user?.username || "Siswa";
  const studentNick =
    user?.namaPanggilan || String(studentName).split(" ")[0] || "Teman";
  const studentNisn = String(user?.nisn || "").trim();
  const studentClass = String(user?.kelas || "6").trim();

  const [stage, setStage] = useState<Stage>("home");
  const [activityMode, setActivityMode] =
    useState<LatihanActivityType>("reading_mandiri");

  // Topic selection state (Gemini 3 multiple choice topics)
  const [topics, setTopics] = useState<LatihanTopicOption[]>([]);
  const [seenTopicTitles, setSeenTopicTitles] = useState<string[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [customWritingTopic, setCustomWritingTopic] = useState<string>("");
  const [loadingTopics, setLoadingTopics] = useState(false);

  // Generated practice content
  const [generatingContent, setGeneratingContent] = useState(false);
  const [readingContent, setReadingContent] =
    useState<LatihanReadingContent | null>(null);
  const [readingAnswers, setReadingAnswers] = useState<LatihanReadingAnswers>(
    createEmptyLatihanReadingAnswers
  );

  const [writingTopic, setWritingTopic] = useState<string>("");
  const [writingVocab, setWritingVocab] = useState<string[]>([]);
  const [writingAnswers, setWritingAnswers] = useState(
    createEmptyWritingAnswers
  );

  // Submission & feedback
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{
    type: "error" | "info" | "success";
    text: string;
  } | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [copyWarningMatches, setCopyWarningMatches] = useState<
    VerbatimCopyMatch[]
  >([]);
  const [copyWarningOpen, setCopyWarningOpen] = useState(false);
  const [flaggedFieldKeys, setFlaggedFieldKeys] = useState<
    Record<string, string>
  >({});
  const [pasteToast, setPasteToast] = useState("");
  const pasteToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pasteToastTimerRef.current !== null) {
        window.clearTimeout(pasteToastTimerRef.current);
      }
    };
  }, []);

  const showPasteToast = (message: string) => {
    setPasteToast(message);
    if (pasteToastTimerRef.current !== null) {
      window.clearTimeout(pasteToastTimerRef.current);
    }
    pasteToastTimerRef.current = window.setTimeout(() => {
      setPasteToast("");
      pasteToastTimerRef.current = null;
    }, 4500);
  };

  const clearFlaggedField = (fieldKey: string) => {
    setFlaggedFieldKeys((prev) => {
      if (!prev[fieldKey]) return prev;
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
  };

  const handlePassageCopyAttempt = () => {
    showPasteToast(
      "Teks bacaan tidak dapat disalin. Pahami isinya lalu tulis jawaban memakai kalimatmu sendiri ya!"
    );
  };

  const handleReadingBlockedInput = (
    fieldLabel: string,
    action: BlockedInputAction
  ) => {
    const actionText =
      action === "drop"
        ? "Menarik teks ke kolom"
        : "Menempel (paste) teks di kolom";
    showPasteToast(
      `${actionText} "${fieldLabel}" dinonaktifkan. Ketik jawabanmu dengan kalimatmu sendiri ya!`
    );
  };

  const jumpToFlaggedField = (fieldKey: string) => {
    setCopyWarningOpen(false);
    window.setTimeout(() => {
      const el = document.getElementById(`latihan-field-${fieldKey}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
      }
    }, 80);
  };

  const handleRequestSubmitReading = () => {
    if (!readingContent) return;
    const matches = detectExactVerbatimCopies(
      buildReadingAnswerFields(readingAnswers, readingContent.kuadran4),
      buildReadingReferenceSources(readingContent)
    );
    if (matches.length > 0) {
      const nextFlags: Record<string, string> = {};
      matches.forEach((m) => {
        nextFlags[m.fieldKey] = m.reason;
      });
      setFlaggedFieldKeys(nextFlags);
      setCopyWarningMatches(matches);
      setCopyWarningOpen(true);
      return;
    }
    setFlaggedFieldKeys({});
    setConfirmSubmitOpen(true);
  };

  // Active result & history
  const [activeResult, setActiveResult] =
    useState<LatihanMandiriSubmission | null>(null);
  const [showK1Breakdown, setShowK1Breakdown] = useState(true);
  const [historyList, setHistoryList] = useState<LatihanMandiriSubmission[]>(
    []
  );
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadHistory = async () => {
    if (!studentId) return;
    setLoadingHistory(true);
    try {
      const q = query(
        collection(db, "latihan_mandiri_submissions"),
        where("studentId", "==", studentId),
        limit(100)
      );
      const snap = await getDocs(q);
      const list = snap.docs
        .map(
          (d) => ({ id: d.id, ...d.data() } as LatihanMandiriSubmission)
        )
        .sort(
          (a, b) =>
            new Date(b.submittedAt || 0).getTime() -
            new Date(a.submittedAt || 0).getTime()
        );
      setHistoryList(list);
    } catch (err) {
      console.warn("Gagal memuat riwayat latihan mandiri:", err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [studentId]);

  const fetchTopicChoices = async (
    mode: "reading" | "writing",
    exclude: string[] = []
  ) => {
    setLoadingTopics(true);
    setNotice(null);
    setSelectedTopicId("");
    try {
      const res = await fetch("/api/latihan-mandiri/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, excludeTitles: exclude }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          type: "error",
          text:
            data?.error ||
            "Gagal memuat pilihan topik dari Gemini. Coba tekan muat ulang ya.",
        });
        return;
      }
      const nextTopics: LatihanTopicOption[] = Array.isArray(data?.topics)
        ? data.topics
        : [];
      setTopics(nextTopics);
      setSeenTopicTitles((prev) => [
        ...prev,
        ...nextTopics.map((t) => t.judul),
      ]);
      if (nextTopics.length > 0) {
        setSelectedTopicId(nextTopics[0].id);
      }
    } catch {
      setNotice({
        type: "error",
        text: "Koneksi terganggu saat meminta topik ke Gemini. Coba lagi ya.",
      });
    } finally {
      setLoadingTopics(false);
    }
  };

  const handleStartActivity = (mode: LatihanActivityType) => {
    setActivityMode(mode);
    setCustomWritingTopic("");
    setStage("pick_topic");
    void fetchTopicChoices(
      mode === "reading_mandiri" ? "reading" : "writing",
      seenTopicTitles
    );
  };

  const handleGenerateFromSelectedTopic = async () => {
    const picked = topics.find((t) => t.id === selectedTopicId);
    const chosenTitle =
      activityMode === "writing_mandiri" && customWritingTopic.trim()
        ? customWritingTopic.trim()
        : picked?.judul || "";

    if (!chosenTitle) {
      setNotice({
        type: "error",
        text: "Pilih salah satu dari 3 topik terlebih dahulu ya!",
      });
      return;
    }

    setGeneratingContent(true);
    setNotice(null);

    try {
      if (activityMode === "reading_mandiri") {
        const res = await fetch("/api/latihan-mandiri/generate-reading", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: chosenTitle,
            kategori: picked?.kategori || "",
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setNotice({
            type: "error",
            text:
              data?.error ||
              "Gagal membuat bacaan dan soal latihan. Silakan coba lagi.",
          });
          return;
        }
        setReadingContent(data as LatihanReadingContent);
        setReadingAnswers(createEmptyLatihanReadingAnswers());
        setStage("working_reading");
      } else {
        const res = await fetch("/api/generate-vocabulary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic: chosenTitle }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data?.kosaKata)) {
          setNotice({
            type: "error",
            text:
              data?.error ||
              "Gagal membuat daftar 15 kosa kata latihan. Silakan coba lagi.",
          });
          return;
        }
        setWritingTopic(chosenTitle);
        setWritingVocab(data.kosaKata);
        setWritingAnswers(createEmptyWritingAnswers());
        setStage("working_writing");
      }
    } catch {
      setNotice({
        type: "error",
        text: "Koneksi internet terganggu saat menyiapkan soal. Coba lagi ya.",
      });
    } finally {
      setGeneratingContent(false);
    }
  };

  // Toggle PGK option (max 3 selections)
  const togglePgkOption = (qIdx: number, optIdx: number) => {
    setReadingAnswers((prev) => {
      const current = prev.kuadran1.pgk[qIdx] || [];
      if (current.includes(optIdx)) {
        return {
          ...prev,
          kuadran1: {
            ...prev.kuadran1,
            pgk: {
              ...prev.kuadran1.pgk,
              [qIdx]: current.filter((i) => i !== optIdx),
            },
          },
        };
      }
      if (current.length >= 3) {
        setNotice({
          type: "info",
          text: "Untuk Pilihan Ganda Kompleks, kamu cukup memilih tepat 3 pernyataan yang benar ya. Lepas satu centang dulu jika ingin mengganti.",
        });
        return prev;
      }
      setNotice(null);
      return {
        ...prev,
        kuadran1: {
          ...prev.kuadran1,
          pgk: {
            ...prev.kuadran1.pgk,
            [qIdx]: [...current, optIdx].sort((a, b) => a - b),
          },
        },
      };
    });
  };

  const handleSubmitReading = async () => {
    if (!readingContent) return;
    setConfirmSubmitOpen(false);
    setSubmitting(true);
    setNotice(null);

    try {
      const k1Summary = gradeLatihanK1(
        readingContent.kuadran1,
        readingAnswers.kuadran1
      );

      let analysisData: any = null;
      try {
        const res = await fetch("/api/latihan-mandiri/analyze-reading", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: readingContent,
            answers: readingAnswers,
            k1Summary,
            topic: readingContent.topik,
            title: readingContent.judul,
          }),
        });
        if (res.ok) {
          analysisData = await res.json();
        } else {
          const errBody = await res.json().catch(() => ({}));
          setNotice({
            type: "info",
            text:
              errBody?.error ||
              "Jawabanmu sudah disimpan! Ulasan Gemini belum selesai dibuat dan dapat dianalisis ulang oleh guru.",
          });
        }
      } catch {
        setNotice({
          type: "info",
          text: "Jawabanmu berhasil tersimpan! Ulasan Gemini sementara tidak tersedia.",
        });
      }

      const now = new Date();
      const { dateKey, monthKey } = getLocalDateKeys(now);
      const finalScore =
        typeof analysisData?.rata_rata === "number"
          ? analysisData.rata_rata
          : k1Summary.skorSkala10;

      const payload: Omit<LatihanMandiriSubmission, "id"> = {
        studentId,
        teacherId,
        studentName,
        studentNisn,
        studentClass,
        activityType: "reading_mandiri",
        topic: readingContent.topik || readingContent.judul,
        title: readingContent.judul,
        content: readingContent,
        answers: readingAnswers,
        k1Summary,
        analysis: analysisData,
        score: finalScore,
        dateKey,
        monthKey,
        submittedAt: now.toISOString(),
      };

      const docRef = await addDoc(
        collection(db, "latihan_mandiri_submissions"),
        payload
      );
      const saved: LatihanMandiriSubmission = { id: docRef.id, ...payload };
      setActiveResult(saved);
      setHistoryList((prev) => [saved, ...prev]);
      setShowK1Breakdown(true);
      setStage("result");
    } catch (err) {
      console.warn("Gagal menyimpan latihan membaca mandiri:", err);
      setNotice({
        type: "error",
        text: "Gagal menyimpan hasil latihanmu. Periksa koneksi lalu coba lagi.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitWriting = async () => {
    setConfirmSubmitOpen(false);
    setSubmitting(true);
    setNotice(null);

    try {
      const virtualAssessment = {
        type: "freewriting",
        title: writingTopic,
        topic: writingTopic,
        token: "MANDIRI",
        content: { kosaKata: writingVocab },
      };

      let analysisData: any = null;
      try {
        const res = await fetch("/api/analyze-freewriting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assessment: virtualAssessment,
            response: { answers: writingAnswers },
          }),
        });
        if (res.ok) {
          analysisData = await res.json();
        } else {
          const errBody = await res.json().catch(() => ({}));
          setNotice({
            type: "info",
            text:
              errBody?.error ||
              "Tulisanmu sudah disimpan! Ulasan Gemini belum selesai dibuat dan dapat dianalisis ulang oleh guru.",
          });
        }
      } catch {
        setNotice({
          type: "info",
          text: "Tulisanmu berhasil disimpan! Ulasan Gemini sementara tidak tersedia.",
        });
      }

      const now = new Date();
      const { dateKey, monthKey } = getLocalDateKeys(now);
      const finalScore =
        typeof analysisData?.nilai_akhir === "number"
          ? analysisData.nilai_akhir
          : null;

      const payload: Omit<LatihanMandiriSubmission, "id"> = {
        studentId,
        teacherId,
        studentName,
        studentNisn,
        studentClass,
        activityType: "writing_mandiri",
        topic: writingTopic,
        title: `Menulis Bebas: ${writingTopic}`,
        content: { kosaKata: writingVocab, topik: writingTopic },
        answers: writingAnswers,
        analysis: analysisData,
        score: finalScore,
        dateKey,
        monthKey,
        submittedAt: now.toISOString(),
      };

      const docRef = await addDoc(
        collection(db, "latihan_mandiri_submissions"),
        payload
      );
      const saved: LatihanMandiriSubmission = { id: docRef.id, ...payload };
      setActiveResult(saved);
      setHistoryList((prev) => [saved, ...prev]);
      setStage("result");
    } catch (err) {
      console.warn("Gagal menyimpan latihan menulis mandiri:", err);
      setNotice({
        type: "error",
        text: "Gagal menyimpan tulisanmu. Periksa koneksi lalu coba lagi.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWritingBlockedInput = (
    fieldLabel: string,
    action: BlockedInputAction,
    attemptedText: string
  ) => {
    const verb = action === "drop" ? "tarik" : "tempel";
    const entry = `[${new Date().toLocaleTimeString("id-ID")}] Percobaan ${verb} teks di "${fieldLabel}" (${attemptedText.length} karakter)`;
    setWritingAnswers((prev) => ({
      ...prev,
      freewriting: {
        ...prev.freewriting,
        activityLogs: [...prev.freewriting.activityLogs, entry],
      },
    }));
    showPasteToast(
      `Menempel (paste) teks di "${fieldLabel}" dinonaktifkan. Yuk tulis dengan kalimatmu sendiri ya!`
    );
  };

  return (
    <SiswaLayout user={user}>
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-amber-700 tracking-wide">
            Belajar Tanpa Token · Kapan Saja
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-slate-900 mt-0.5">
            Latihan Mandiri
          </h1>
          <p className="text-sm text-slate-600 font-medium mt-1">
            Hai {studentNick}, pilih latihan Membaca &amp; Menjawab atau Menulis
            Bebas sendiri. Semua hasil latihanmu otomatis tercatat untuk guru!
          </p>
        </div>

        {/* Mode Switcher: New Practice vs History */}
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setStage("home");
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              stage !== "history"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Compass size={14} />
            <span>Latihan Baru</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setStage("history");
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              stage === "history"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <History size={14} />
            <span>Riwayatmu ({historyList.length})</span>
          </button>
        </div>
      </header>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 ${
            notice.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : notice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-amber-50 border-amber-200 text-amber-900"
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-bold underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* ==================== STAGE: HOME (CHOOSE ACTIVITY) ==================== */}
      {stage === "home" && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Card 1: Membaca & Menjawab */}
          <button
            type="button"
            onClick={() => handleStartActivity("reading_mandiri")}
            className="group text-left bg-white rounded-3xl border-2 border-slate-200 hover:border-sky-400 p-7 flex flex-col justify-between gap-6 transition-all hover:shadow-md cursor-pointer"
          >
            <div className="flex flex-col gap-4">
              <div className="w-14 h-14 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center">
                <BookOpen size={28} />
              </div>
              <div>
                <p className="text-xs font-bold text-sky-700 mb-1">
                  Tanpa Token · 4 Kuadran + 8 Soal Seru K1
                </p>
                <h2 className="font-display text-2xl font-extrabold text-slate-900 group-hover:text-sky-700 transition-colors">
                  Membaca &amp; Menjawab
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Pilih 1 dari 3 topik seru buatan Gemini, lalu jawab 8 soal
                  Kuadran 1 (Pilihan Ganda 5 opsi, PG Kompleks, Benar/Salah, dan
                  Menjodohkan bertali warna) beserta Kuadran 2, 3, dan 4.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between bg-slate-900 group-hover:bg-sky-600 text-white px-5 py-3.5 rounded-2xl font-bold text-sm transition-colors">
              <span>Pilih Topik Bacaan</span>
              <ArrowRight
                size={18}
                className="transition-transform group-hover:translate-x-1"
              />
            </div>
          </button>

          {/* Card 2: Menulis Bebas */}
          <button
            type="button"
            onClick={() => handleStartActivity("writing_mandiri")}
            className="group text-left bg-white rounded-3xl border-2 border-slate-200 hover:border-emerald-400 p-7 flex flex-col justify-between gap-6 transition-all hover:shadow-md cursor-pointer"
          >
            <div className="flex flex-col gap-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <PenTool size={28} />
              </div>
              <div>
                <p className="text-xs font-bold text-emerald-700 mb-1">
                  Tanpa Token · 15 Kosa Kata + Paragraf
                </p>
                <h2 className="font-display text-2xl font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors">
                  Menulis Bebas
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Pilih topik tulisanmu, dapatkan 15 kosa kata dari Gemini,
                  pilih 5–7 kata favoritmu, susun kerangka ide, lalu tulis
                  paragraf hebat buatanmu sendiri!
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between bg-slate-900 group-hover:bg-emerald-600 text-white px-5 py-3.5 rounded-2xl font-bold text-sm transition-colors">
              <span>Mulai Latihan Menulis</span>
              <ArrowRight
                size={18}
                className="transition-transform group-hover:translate-x-1"
              />
            </div>
          </button>
        </section>
      )}

      {/* ==================== STAGE: PICK 1 OF 3 GEMINI TOPICS ==================== */}
      {stage === "pick_topic" && (
        <section className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => setStage("home")}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 mb-2 cursor-pointer"
              >
                <ArrowLeft size={14} /> Kembali pilih jenis latihan
              </button>
              <h2 className="font-display text-xl md:text-2xl font-extrabold text-slate-900">
                {activityMode === "reading_mandiri"
                  ? "Langkah 1: Pilih 1 Topik Bacaan Favoritmu"
                  : "Langkah 1: Pilih Topik Menulis Bebasmu"}
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Gemini menyiapkan 3 pilihan topik khusus untuk kamu. Klik salah
                satu untuk memulai!
              </p>
            </div>

            <button
              type="button"
              disabled={loadingTopics || generatingContent}
              onClick={() =>
                fetchTopicChoices(
                  activityMode === "reading_mandiri" ? "reading" : "writing",
                  seenTopicTitles
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                size={14}
                className={loadingTopics ? "animate-spin" : ""}
              />
              <span>Ganti 3 Pilihan Topik</span>
            </button>
          </div>

          {loadingTopics ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[0, 1, 2].map((n) => (
                <div
                  key={n}
                  className="h-44 rounded-2xl bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {topics.map((topic, idx) => {
                const isSelected =
                  selectedTopicId === topic.id && !customWritingTopic.trim();
                return (
                  <label
                    key={topic.id || idx}
                    className={`rounded-2xl border-2 p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer ${
                      isSelected
                        ? "bg-sky-50/80 border-sky-500 shadow-xs"
                        : "bg-slate-50/70 border-slate-200 hover:border-slate-300 hover:bg-white"
                    }`}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-sky-700">
                          Pilihan {OPTION_LETTERS[idx]} · {topic.kategori}
                        </span>
                        <input
                          type="radio"
                          name="latihan_topic_choice"
                          checked={isSelected}
                          onChange={() => {
                            setSelectedTopicId(topic.id);
                            setCustomWritingTopic("");
                          }}
                          className="w-4 h-4 accent-sky-600"
                        />
                      </div>
                      <h3 className="font-display text-lg font-extrabold text-slate-900 leading-snug">
                        {topic.judul}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {topic.ringkasan}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {activityMode === "writing_mandiri" && (
            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Atau tulis ide topikmu sendiri (Opsional):
              </label>
              <input
                type="text"
                value={customWritingTopic}
                onChange={(e) => setCustomWritingTopic(e.target.value)}
                placeholder="Contoh: Petualangan Menanam Pohon di Halaman Sekolah"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 px-4 py-2.5 text-sm font-medium outline-none transition-colors"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={
                loadingTopics ||
                generatingContent ||
                (!selectedTopicId && !customWritingTopic.trim())
              }
              onClick={handleGenerateFromSelectedTopic}
              className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-50 text-white font-bold text-sm px-6 py-3.5 rounded-2xl transition-colors cursor-pointer"
            >
              {generatingContent ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>
                    {activityMode === "reading_mandiri"
                      ? "Gemini sedang membuat bacaan & 4 kuadran..."
                      : "Gemini sedang menyiapkan 15 kosa kata..."}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  <span>
                    {activityMode === "reading_mandiri"
                      ? "Buat Bacaan & Soal Latihan"
                      : "Buat 15 Kosa Kata Latihan"}
                  </span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* ==================== STAGE: WORKING READING (4 QUADRANTS, 8-Q K1) ==================== */}
      {stage === "working_reading" && readingContent && (
        <div
          onCopy={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
          onPaste={(e) => e.preventDefault()}
          className="flex flex-col gap-6"
        >
          {/* Reading Passage Card */}
          <section className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-100">
              <div>
                <p className="text-xs font-bold text-sky-700">
                  Bacaan Latihan Mandiri · Topik: {readingContent.topik}
                </p>
                <h2 className="font-display text-xl md:text-2xl font-extrabold text-slate-900 mt-0.5">
                  {readingContent.judul}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFlaggedFieldKeys({});
                  setCopyWarningMatches([]);
                  setCopyWarningOpen(false);
                  setStage("pick_topic");
                }}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Ganti Topik
              </button>
            </div>
            <div
              {...getProtectedPassageProps(handlePassageCopyAttempt)}
              className="text-slate-800 text-sm sm:text-base font-medium leading-relaxed space-y-4 select-none"
            >
              {readingContent.bacaan
                .split(/\n+/)
                .filter(Boolean)
                .map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
            </div>
          </section>

          {/* KUADRAN 1: 8 QUESTIONS (2 PG 5-opt, 2 PGK 3-of-5, 2 BS 3-stmt, 2 Matching 4-pair rope) */}
          <section className="bg-sky-50/70 border border-sky-200 rounded-3xl p-5 md:p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-sky-700">
                  Kuadran 1 · 8 Soal Beragam
                </p>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Memahami Isi Bacaan
                </h3>
              </div>
              <span className="text-xs font-semibold text-slate-600">
                2 PG · 2 PG Kompleks · 2 Benar/Salah · 2 Menjodohkan
              </span>
            </div>

            {/* 1A. 2 Soal Pilihan Ganda (5 opsi, 1 jawaban benar) */}
            {readingContent.kuadran1.pg.map((q, idx) => {
              const qNum = idx + 1;
              return (
                <div
                  key={`pg-${idx}`}
                  className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col gap-3"
                >
                  <p className="text-xs font-bold text-sky-700">
                    Soal {qNum} · Pilihan Ganda (Pilih 1 jawaban benar)
                  </p>
                  <p className="font-bold text-slate-900 text-sm leading-snug">
                    {q.pertanyaan}
                  </p>
                  <div className="flex flex-col gap-2">
                    {q.opsi.map((opt, optIdx) => {
                      const checked = readingAnswers.kuadran1.pg[idx] === optIdx;
                      return (
                        <label
                          key={optIdx}
                          className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                            checked
                              ? "bg-sky-50 border-sky-400"
                              : "bg-slate-50/70 border-slate-200 hover:bg-white"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`lm_pg_${idx}`}
                            checked={checked}
                            onChange={() =>
                              setReadingAnswers((prev) => ({
                                ...prev,
                                kuadran1: {
                                  ...prev.kuadran1,
                                  pg: { ...prev.kuadran1.pg, [idx]: optIdx },
                                },
                              }))
                            }
                            className="mt-0.5 accent-sky-600"
                          />
                          <span className="font-mono text-xs font-extrabold text-slate-500 mt-0.5">
                            {OPTION_LETTERS[optIdx]}.
                          </span>
                          <span className="text-sm font-medium text-slate-800">
                            {opt}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* 1B. 2 Soal Pilihan Ganda Kompleks (5 opsi, 3 jawaban benar) */}
            {readingContent.kuadran1.pgk.map((q, idx) => {
              const qNum = 3 + idx;
              const selectedArr = readingAnswers.kuadran1.pgk[idx] || [];
              return (
                <div
                  key={`pgk-${idx}`}
                  className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-emerald-700">
                      Soal {qNum} · Pilihan Ganda Kompleks (Pilih TEPAT 3
                      pernyataan benar)
                    </p>
                    <span
                      className={`font-mono text-xs font-extrabold tabular-nums ${
                        selectedArr.length === 3
                          ? "text-emerald-700"
                          : "text-amber-700"
                      }`}
                    >
                      Terpilih {selectedArr.length} / 3
                    </span>
                  </div>
                  <p className="font-bold text-slate-900 text-sm leading-snug">
                    {q.pertanyaan}
                  </p>
                  <div className="flex flex-col gap-2">
                    {q.opsi.map((opt, optIdx) => {
                      const checked = selectedArr.includes(optIdx);
                      return (
                        <label
                          key={optIdx}
                          className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                            checked
                              ? "bg-emerald-50 border-emerald-400"
                              : "bg-slate-50/70 border-slate-200 hover:bg-white"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePgkOption(idx, optIdx)}
                            className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                          />
                          <span className="font-mono text-xs font-extrabold text-slate-500 mt-0.5">
                            {OPTION_LETTERS[optIdx]}.
                          </span>
                          <span className="text-sm font-medium text-slate-800">
                            {opt}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* 1C. 2 Soal Benar / Salah (3 pernyataan per soal) */}
            {readingContent.kuadran1.bs.map((q, idx) => {
              const qNum = 5 + idx;
              const ansMap = readingAnswers.kuadran1.bs[idx] || {};
              return (
                <div
                  key={`bs-${idx}`}
                  className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col gap-3"
                >
                  <p className="text-xs font-bold text-amber-700">
                    Soal {qNum} · Benar atau Salah (3 Pernyataan)
                  </p>
                  <p className="font-bold text-slate-900 text-sm leading-snug">
                    {q.pertanyaan}
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {q.pernyataan.map((st, sIdx) => {
                      const val = ansMap[sIdx];
                      return (
                        <div
                          key={sIdx}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                        >
                          <div className="flex items-start gap-2.5 flex-1">
                            <span className="font-mono text-xs font-extrabold text-slate-400 mt-0.5">
                              {sIdx + 1}.
                            </span>
                            <span className="text-sm font-medium text-slate-800 leading-snug">
                              {st.teks}
                            </span>
                          </div>
                          <div className="inline-flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() =>
                                setReadingAnswers((prev) => ({
                                  ...prev,
                                  kuadran1: {
                                    ...prev.kuadran1,
                                    bs: {
                                      ...prev.kuadran1.bs,
                                      [idx]: {
                                        ...(prev.kuadran1.bs[idx] || {}),
                                        [sIdx]: true,
                                      },
                                    },
                                  },
                                }))
                              }
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                val === true
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : "bg-slate-50 text-slate-600 border-slate-200 hover:border-emerald-300"
                              }`}
                            >
                              Benar
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReadingAnswers((prev) => ({
                                  ...prev,
                                  kuadran1: {
                                    ...prev.kuadran1,
                                    bs: {
                                      ...prev.kuadran1.bs,
                                      [idx]: {
                                        ...(prev.kuadran1.bs[idx] || {}),
                                        [sIdx]: false,
                                      },
                                    },
                                  },
                                }))
                              }
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                val === false
                                  ? "bg-rose-600 text-white border-rose-600"
                                  : "bg-slate-50 text-slate-600 border-slate-200 hover:border-rose-300"
                              }`}
                            >
                              Salah
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* 1D. 2 Soal Menjodohkan (4 Pasangan dengan Tali Berwarna) */}
            {readingContent.kuadran1.jodohkan.map((q, idx) => (
              <React.Fragment key={`match-${idx}`}>
                <MatchingRopeQuestion
                  questionNumber={7 + idx}
                  question={q}
                  value={readingAnswers.kuadran1.jodohkan[idx] || {}}
                  onChange={(nextMap) =>
                    setReadingAnswers((prev) => ({
                      ...prev,
                      kuadran1: {
                        ...prev.kuadran1,
                        jodohkan: {
                          ...prev.kuadran1.jodohkan,
                          [idx]: nextMap,
                        },
                      },
                    }))
                  }
                />
              </React.Fragment>
            ))}
          </section>

          {/* KUADRAN 2: Inferensi & Penalaran (Preserved) */}
          <section className="bg-emerald-50/70 border border-emerald-200 rounded-3xl p-5 md:p-6 flex flex-col gap-4">
            <div>
              <p className="text-xs font-bold text-emerald-700">Kuadran 2</p>
              <h3 className="font-display text-lg font-extrabold text-slate-900">
                Inferensi &amp; Penalaran
              </h3>
            </div>

            <div
              {...getProtectedPassageProps(handlePassageCopyAttempt)}
              className="bg-white p-5 rounded-2xl border border-emerald-100 text-sm font-medium text-slate-800 leading-relaxed italic select-none"
            >
              &ldquo;{readingContent.kuadran2.paragrafTambahan}&rdquo;
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <p className="font-bold text-slate-900 text-sm">
                  1. {readingContent.kuadran2.pertanyaan1}
                </p>
                <textarea
                  id="latihan-field-k2_p1"
                  rows={3}
                  {...getProtectedInputProps(
                    "Kuadran 2 · Pertanyaan 1",
                    handleReadingBlockedInput
                  )}
                  value={readingAnswers.kuadran2.p1}
                  onChange={(e) => {
                    clearFlaggedField("k2_p1");
                    setReadingAnswers((prev) => ({
                      ...prev,
                      kuadran2: { ...prev.kuadran2, p1: e.target.value },
                    }));
                  }}
                  placeholder="Tuliskan jawaban dan alasanmu dengan kalimatmu sendiri..."
                  className={`w-full rounded-2xl border p-4 text-sm font-medium outline-none transition-colors resize-none ${
                    flaggedFieldKeys.k2_p1
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                      : "border-slate-200 bg-white focus:border-emerald-500"
                  }`}
                />
                {flaggedFieldKeys.k2_p1 && (
                  <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                    <ShieldAlert size={14} className="shrink-0" />
                    <span>
                      {flaggedFieldKeys.k2_p1} Ubah dulu dengan kalimatmu sendiri
                      ya.
                    </span>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <p className="font-bold text-slate-900 text-sm">
                  2. {readingContent.kuadran2.pertanyaan2}
                </p>
                <textarea
                  id="latihan-field-k2_p2"
                  rows={3}
                  {...getProtectedInputProps(
                    "Kuadran 2 · Pertanyaan 2",
                    handleReadingBlockedInput
                  )}
                  value={readingAnswers.kuadran2.p2}
                  onChange={(e) => {
                    clearFlaggedField("k2_p2");
                    setReadingAnswers((prev) => ({
                      ...prev,
                      kuadran2: { ...prev.kuadran2, p2: e.target.value },
                    }));
                  }}
                  placeholder="Tuliskan alasanmu dengan kalimatmu sendiri..."
                  className={`w-full rounded-2xl border p-4 text-sm font-medium outline-none transition-colors resize-none ${
                    flaggedFieldKeys.k2_p2
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                      : "border-slate-200 bg-white focus:border-emerald-500"
                  }`}
                />
                {flaggedFieldKeys.k2_p2 && (
                  <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                    <ShieldAlert size={14} className="shrink-0" />
                    <span>
                      {flaggedFieldKeys.k2_p2} Ubah dulu dengan kalimatmu sendiri
                      ya.
                    </span>
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* KUADRAN 3: Analisis Struktur Teks (Preserved) */}
          <section className="bg-amber-50/70 border border-amber-200 rounded-3xl p-5 md:p-6 flex flex-col gap-4">
            <div>
              <p className="text-xs font-bold text-amber-800">Kuadran 3</p>
              <h3 className="font-display text-lg font-extrabold text-slate-900">
                Analisis Struktur Teks
              </h3>
              <p className="text-xs text-slate-600 font-medium mt-0.5">
                Isilah tabel berikut berdasarkan teks bacaan utama di atas
                memakai kalimatmu sendiri!
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex flex-col">
                <div className="bg-amber-100 p-3 rounded-t-xl border-x border-t border-amber-200 text-center font-bold text-amber-950 text-xs">
                  Ide Pokok
                </div>
                <textarea
                  id="latihan-field-k3_idePokok"
                  rows={4}
                  {...getProtectedInputProps(
                    "Kuadran 3 · Ide Pokok",
                    handleReadingBlockedInput
                  )}
                  value={readingAnswers.kuadran3.idePokok}
                  onChange={(e) => {
                    clearFlaggedField("k3_idePokok");
                    setReadingAnswers((prev) => ({
                      ...prev,
                      kuadran3: { ...prev.kuadran3, idePokok: e.target.value },
                    }));
                  }}
                  placeholder="Tuliskan inti utama bacaan dengan kalimatmu sendiri..."
                  className={`w-full flex-1 border rounded-b-xl p-3.5 text-sm font-medium outline-none resize-none ${
                    flaggedFieldKeys.k3_idePokok
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                      : "border-amber-200 bg-white focus:border-amber-500"
                  }`}
                />
                {flaggedFieldKeys.k3_idePokok && (
                  <p className="text-xs font-bold text-rose-700 flex items-start gap-1.5 mt-1.5">
                    <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                    <span>Tulis ulang dengan kalimatmu sendiri ya.</span>
                  </p>
                )}
              </div>
              <div className="flex flex-col">
                <div className="bg-amber-100 p-3 rounded-t-xl border-x border-t border-amber-200 text-center font-bold text-amber-950 text-xs">
                  Detail Pendukung
                </div>
                <textarea
                  id="latihan-field-k3_detailPendukung"
                  rows={4}
                  {...getProtectedInputProps(
                    "Kuadran 3 · Detail Pendukung",
                    handleReadingBlockedInput
                  )}
                  value={readingAnswers.kuadran3.detailPendukung}
                  onChange={(e) => {
                    clearFlaggedField("k3_detailPendukung");
                    setReadingAnswers((prev) => ({
                      ...prev,
                      kuadran3: {
                        ...prev.kuadran3,
                        detailPendukung: e.target.value,
                      },
                    }));
                  }}
                  placeholder="Tuliskan fakta atau contoh pendukung dengan kalimatmu sendiri..."
                  className={`w-full flex-1 border rounded-b-xl p-3.5 text-sm font-medium outline-none resize-none ${
                    flaggedFieldKeys.k3_detailPendukung
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                      : "border-amber-200 bg-white focus:border-amber-500"
                  }`}
                />
                {flaggedFieldKeys.k3_detailPendukung && (
                  <p className="text-xs font-bold text-rose-700 flex items-start gap-1.5 mt-1.5">
                    <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                    <span>Tulis ulang dengan kalimatmu sendiri ya.</span>
                  </p>
                )}
              </div>
              <div className="flex flex-col">
                <div className="bg-amber-100 p-3 rounded-t-xl border-x border-t border-amber-200 text-center font-bold text-amber-950 text-xs">
                  Kesimpulan
                </div>
                <textarea
                  id="latihan-field-k3_kesimpulan"
                  rows={4}
                  {...getProtectedInputProps(
                    "Kuadran 3 · Kesimpulan",
                    handleReadingBlockedInput
                  )}
                  value={readingAnswers.kuadran3.kesimpulan}
                  onChange={(e) => {
                    clearFlaggedField("k3_kesimpulan");
                    setReadingAnswers((prev) => ({
                      ...prev,
                      kuadran3: {
                        ...prev.kuadran3,
                        kesimpulan: e.target.value,
                      },
                    }));
                  }}
                  placeholder="Tuliskan rangkuman singkat dengan kalimatmu sendiri..."
                  className={`w-full flex-1 border rounded-b-xl p-3.5 text-sm font-medium outline-none resize-none ${
                    flaggedFieldKeys.k3_kesimpulan
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                      : "border-amber-200 bg-white focus:border-amber-500"
                  }`}
                />
                {flaggedFieldKeys.k3_kesimpulan && (
                  <p className="text-xs font-bold text-rose-700 flex items-start gap-1.5 mt-1.5">
                    <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                    <span>Tulis ulang dengan kalimatmu sendiri ya.</span>
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* KUADRAN 4: Kosakata & Konteks (Preserved, safe underline render) */}
          <section className="bg-violet-50/70 border border-violet-200 rounded-3xl p-5 md:p-6 flex flex-col gap-4">
            <div>
              <p className="text-xs font-bold text-violet-700">Kuadran 4</p>
              <h3 className="font-display text-lg font-extrabold text-slate-900">
                Kosakata &amp; Konteks
              </h3>
              <p className="text-xs text-slate-600 font-medium mt-0.5">
                Tuliskan arti kata yang digarisbawahi sesuai isi kalimatnya!
              </p>
            </div>

            <div className="flex flex-col gap-4 bg-white p-5 rounded-2xl border border-violet-100">
              {readingContent.kuadran4.map((item, idx) => {
                const fieldKey = `k4_${idx}`;
                const fieldFlag = flaggedFieldKeys[fieldKey];
                return (
                  <div key={idx} className="flex flex-col gap-2">
                    <p
                      {...getProtectedPassageProps(handlePassageCopyAttempt)}
                      className="text-slate-900 text-sm font-semibold leading-relaxed select-none"
                    >
                      {idx + 1}. {renderUnderlinedSentence(item.kalimat)}
                    </p>
                    <div
                      className={`flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-xl border ${
                        fieldFlag
                          ? "bg-rose-50/40 border-rose-300"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-600 whitespace-nowrap">
                        Arti kata{" "}
                        <span className="text-violet-700">
                          &ldquo;{item.kata}&rdquo;
                        </span>
                        :
                      </span>
                      <input
                        id={`latihan-field-${fieldKey}`}
                        type="text"
                        {...getProtectedInputProps(
                          item.kata
                            ? `Kuadran 4 · Makna Kata "${item.kata}"`
                            : `Kuadran 4 · Soal ${idx + 1}`,
                          handleReadingBlockedInput
                        )}
                        value={readingAnswers.kuadran4[idx] || ""}
                        onChange={(e) => {
                          clearFlaggedField(fieldKey);
                          setReadingAnswers((prev) => ({
                            ...prev,
                            kuadran4: {
                              ...prev.kuadran4,
                              [idx]: e.target.value,
                            },
                          }));
                        }}
                        placeholder="Tulis artinya dengan kalimatmu sendiri..."
                        className={`flex-1 bg-white border rounded-lg px-3 py-2 text-sm font-medium outline-none ${
                          fieldFlag
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-violet-500"
                        }`}
                      />
                    </div>
                    {fieldFlag && (
                      <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                        <ShieldAlert size={13} className="shrink-0" />
                        <span>
                          Jangan menyalin kalimat soal, tuliskan arti katanya
                          dengan kalimatmu sendiri ya.
                        </span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <button
            type="button"
            disabled={submitting}
            onClick={handleRequestSubmitReading}
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold py-4 rounded-2xl text-sm sm:text-base transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Sedang Menilai &amp; Menyimpan Hasil Latihanmu...</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={18} />
                <span>Selesai &amp; Lihat Hasil Penilaianmu</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* ==================== STAGE: WORKING WRITING (PRESERVED FREEWRITING) ==================== */}
      {stage === "working_writing" && (
        <div
          onCopy={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
          onPaste={(e) => e.preventDefault()}
          className="flex flex-col gap-6"
        >
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-emerald-700">
                Latihan Mandiri · Menulis Bebas
              </p>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                Topik: {writingTopic}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setStage("pick_topic")}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Ganti Topik
            </button>
          </div>

          {/* 1. Kosa Kata */}
          <section className="bg-emerald-50/70 border border-emerald-200 rounded-3xl p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-extrabold text-emerald-950">
                1. Kosa Kata yang Kamu Dapatkan
              </h3>
              <span className="font-mono text-xs font-bold text-emerald-800 tabular-nums">
                Terpilih {writingAnswers.freewriting.selectedWords.length} / 5–7
                kata
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-600">
              Pilih 5 sampai 7 kata di bawah ini untuk kamu pakai di dalam
              paragrafmu!
            </p>
            <div className="flex flex-wrap gap-2.5">
              {writingVocab.map((kata, i) => {
                const isSelected =
                  writingAnswers.freewriting.selectedWords.includes(kata);
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      const curr = writingAnswers.freewriting.selectedWords;
                      if (isSelected) {
                        setWritingAnswers((p) => ({
                          ...p,
                          freewriting: {
                            ...p.freewriting,
                            selectedWords: curr.filter((w) => w !== kata),
                          },
                        }));
                      } else if (curr.length < 7) {
                        setWritingAnswers((p) => ({
                          ...p,
                          freewriting: {
                            ...p.freewriting,
                            selectedWords: [...curr, kata],
                          },
                        }));
                      } else {
                        setNotice({
                          type: "info",
                          text: "Kamu bisa memilih maksimal 7 kosa kata ya.",
                        });
                      }
                    }}
                    className={`px-4 py-2 rounded-xl border text-sm font-bold transition-all cursor-pointer ${
                      isSelected
                        ? "bg-emerald-600 text-white border-emerald-700"
                        : "bg-white text-slate-700 border-slate-200 hover:border-emerald-400"
                    }`}
                  >
                    {kata}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Susun Kerangka */}
          <section className="bg-violet-50/70 border border-violet-200 rounded-3xl p-6 flex flex-col gap-4">
            <h3 className="font-display text-base font-extrabold text-violet-950">
              2. Susun Ide Pokok, Detail Pendukung, dan Kesimpulan
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-violet-900">
                  Ide Pokok
                </label>
                <textarea
                  rows={4}
                  {...getProtectedInputProps(
                    "Ide Pokok",
                    handleWritingBlockedInput
                  )}
                  value={writingAnswers.kuadran2.idePokok}
                  onChange={(e) =>
                    setWritingAnswers((p) => ({
                      ...p,
                      kuadran2: { ...p.kuadran2, idePokok: e.target.value },
                    }))
                  }
                  placeholder="Hal utama yang ingin kamu ceritakan..."
                  className="w-full rounded-xl border border-violet-200 bg-white p-3.5 text-sm font-medium outline-none focus:border-violet-500 resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-violet-900">
                  Detail Pendukung (1–5 poin)
                </label>
                <div className="flex flex-col gap-1.5 bg-white rounded-xl border border-violet-200 p-3">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <input
                      key={idx}
                      type="text"
                      {...getProtectedInputProps(
                        `Detail Pendukung ${idx + 1}`,
                        handleWritingBlockedInput
                      )}
                      value={writingAnswers.kuadran2.detailPendukung[idx] || ""}
                      onChange={(e) => {
                        const next = [
                          ...writingAnswers.kuadran2.detailPendukung,
                        ];
                        next[idx] = e.target.value;
                        setWritingAnswers((p) => ({
                          ...p,
                          kuadran2: { ...p.kuadran2, detailPendukung: next },
                        }));
                      }}
                      placeholder={`${idx + 1}. Tulis fakta/contoh...`}
                      className="w-full border-b border-violet-100 px-1 py-1 text-xs sm:text-sm font-medium outline-none focus:border-violet-500"
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-violet-900">
                  Kesimpulan
                </label>
                <textarea
                  rows={4}
                  {...getProtectedInputProps(
                    "Kesimpulan",
                    handleWritingBlockedInput
                  )}
                  value={writingAnswers.kuadran2.kesimpulan}
                  onChange={(e) =>
                    setWritingAnswers((p) => ({
                      ...p,
                      kuadran2: { ...p.kuadran2, kesimpulan: e.target.value },
                    }))
                  }
                  placeholder="Penutup atau pesan dari paragrafmu..."
                  className="w-full rounded-xl border border-violet-200 bg-white p-3.5 text-sm font-medium outline-none focus:border-violet-500 resize-none"
                />
              </div>
            </div>
          </section>

          {/* 3. Tulis Paragraf */}
          <section className="bg-sky-50/70 border border-sky-200 rounded-3xl p-6 flex flex-col gap-3">
            <h3 className="font-display text-base font-extrabold text-sky-950">
              3. Tulis Paragrafmu di Sini
            </h3>
            <textarea
              rows={7}
              {...getProtectedInputProps("Paragraf", handleWritingBlockedInput)}
              value={writingAnswers.kuadran3.paragraf}
              onChange={(e) =>
                setWritingAnswers((p) => ({
                  ...p,
                  kuadran3: { paragraf: e.target.value },
                }))
              }
              placeholder="Kembangkan kerangkamu menjadi paragraf yang runtut dan memakai kosa kata pilihanmu..."
              className="w-full rounded-2xl border border-sky-200 bg-white p-4 text-sm font-medium leading-relaxed outline-none focus:border-sky-500"
            />
          </section>

          {/* 4 & 5: Checklist + Self-Reflection */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-rose-50/70 border border-rose-200 rounded-3xl p-6 flex flex-col gap-3">
              <h3 className="font-display text-base font-extrabold text-rose-950">
                4. Cek Paragrafmu
              </h3>
              {[
                { key: "idePokok", label: "Paragraf punya ide pokok yang jelas." },
                {
                  key: "detailPendukung",
                  label: "Ada detail pendukung yang sesuai.",
                },
                { key: "runtut", label: "Kalimat tersusun runtut dan nyambung." },
                {
                  key: "semuaKosakata",
                  label: "Semua kosa kata pilihan sudah dipakai.",
                },
                {
                  key: "ejaan",
                  label: "Huruf besar, tanda titik, dan ejaan sudah rapi.",
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-3 cursor-pointer text-sm font-medium text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={
                      writingAnswers.freewriting.checklist[
                        item.key as keyof typeof writingAnswers.freewriting.checklist
                      ]
                    }
                    onChange={(e) =>
                      setWritingAnswers((p) => ({
                        ...p,
                        freewriting: {
                          ...p.freewriting,
                          checklist: {
                            ...p.freewriting.checklist,
                            [item.key]: e.target.checked,
                          },
                        },
                      }))
                    }
                    className="w-4 h-4 accent-rose-600 rounded"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </section>

            <section className="bg-cyan-50/70 border border-cyan-200 rounded-3xl p-6 flex flex-col gap-3">
              <h3 className="font-display text-base font-extrabold text-cyan-950">
                5. Refleksi Diri
              </h3>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Bagian yang paling mudah saat menulis paragraf ini:
                </label>
                <input
                  type="text"
                  {...getProtectedInputProps(
                    "Refleksi (Mudah)",
                    handleWritingBlockedInput
                  )}
                  value={writingAnswers.freewriting.refleksi.mudah}
                  onChange={(e) =>
                    setWritingAnswers((p) => ({
                      ...p,
                      freewriting: {
                        ...p.freewriting,
                        refleksi: {
                          ...p.freewriting.refleksi,
                          mudah: e.target.value,
                        },
                      },
                    }))
                  }
                  className="w-full bg-white border border-cyan-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Bagian yang masih terasa sulit:
                </label>
                <input
                  type="text"
                  {...getProtectedInputProps(
                    "Refleksi (Sulit)",
                    handleWritingBlockedInput
                  )}
                  value={writingAnswers.freewriting.refleksi.sulit}
                  onChange={(e) =>
                    setWritingAnswers((p) => ({
                      ...p,
                      freewriting: {
                        ...p.freewriting,
                        refleksi: {
                          ...p.freewriting.refleksi,
                          sulit: e.target.value,
                        },
                      },
                    }))
                  }
                  className="w-full bg-white border border-cyan-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Rencanamu supaya tulisan berikutnya makin hebat:
                </label>
                <input
                  type="text"
                  {...getProtectedInputProps(
                    "Refleksi (Langkah Selanjutnya)",
                    handleWritingBlockedInput
                  )}
                  value={writingAnswers.freewriting.refleksi.langkahSelanjutnya}
                  onChange={(e) =>
                    setWritingAnswers((p) => ({
                      ...p,
                      freewriting: {
                        ...p.freewriting,
                        refleksi: {
                          ...p.freewriting.refleksi,
                          langkahSelanjutnya: e.target.value,
                        },
                      },
                    }))
                  }
                  className="w-full bg-white border border-cyan-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-cyan-500"
                />
              </div>
            </section>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmSubmitOpen(true)}
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold py-4 rounded-2xl text-sm sm:text-base transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Sedang Menilai &amp; Menyimpan Tulisanmu...</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={18} />
                <span>Selesai &amp; Lihat Hasil Penilaianmu</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* ==================== STAGE: RESULT VIEW ==================== */}
      {stage === "result" && activeResult && (
        <div className="flex flex-col gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-emerald-700">
                Hasil Latihan Mandiri Tersimpan ·{" "}
                {activeResult.activityType === "reading_mandiri"
                  ? "Membaca & Menjawab"
                  : "Menulis Bebas"}
              </p>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                {activeResult.title}
              </h2>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {new Date(activeResult.submittedAt).toLocaleString("id-ID", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStage("home")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-amber-500 hover:text-slate-950 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <Sparkles size={14} />
                <span>Latihan Mandiri Lagi</span>
              </button>
              <button
                type="button"
                onClick={() => setStage("history")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
              >
                <History size={14} />
                <span>Semua Riwayat</span>
              </button>
            </div>
          </div>

          {/* K1 Detailed 8-Question Answer Check for Reading Mandiri */}
          {activeResult.activityType === "reading_mandiri" &&
            activeResult.k1Summary && (
              <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowK1Breakdown((v) => !v)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 bg-sky-50/70 hover:bg-sky-50 text-left transition-colors cursor-pointer"
                >
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-slate-900">
                      Cek Kunci &amp; Jawaban 8 Soal Kuadran 1 (
                      {activeResult.k1Summary.poinDiperoleh}/
                      {activeResult.k1Summary.totalSoal} poin · Skor{" "}
                      {activeResult.k1Summary.skorSkala10}/10)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Benar penuh: {activeResult.k1Summary.benarPenuh} ·
                      Sebagian: {activeResult.k1Summary.sebagianBenar} · Perlu
                      diperbaiki: {activeResult.k1Summary.salahAtauKosong}
                    </p>
                  </div>
                  {showK1Breakdown ? (
                    <ChevronUp size={18} className="text-slate-500" />
                  ) : (
                    <ChevronDown size={18} className="text-slate-500" />
                  )}
                </button>

                {showK1Breakdown && (
                  <div className="p-5 flex flex-col gap-4 border-t border-slate-100">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {activeResult.k1Summary.items
                        .filter((it) => it.jenis !== "jodohkan")
                        .map((item) => (
                          <div
                            key={item.nomor}
                            className={`rounded-xl border p-3.5 text-xs flex flex-col gap-1.5 ${
                              item.status === "BENAR"
                                ? "bg-emerald-50/60 border-emerald-200"
                                : item.status === "SEBAGIAN"
                                ? "bg-amber-50/60 border-amber-200"
                                : "bg-rose-50/60 border-rose-200"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-700">
                                Soal {item.nomor} · {item.jenisLabel}
                              </span>
                              <span
                                className={`font-extrabold inline-flex items-center gap-1 ${
                                  item.status === "BENAR"
                                    ? "text-emerald-700"
                                    : item.status === "SEBAGIAN"
                                    ? "text-amber-700"
                                    : "text-rose-700"
                                }`}
                              >
                                {item.status === "BENAR" ? (
                                  <CheckCircle2 size={13} />
                                ) : (
                                  <XCircle size={13} />
                                )}
                                {item.status}
                              </span>
                            </div>
                            <p className="font-semibold text-slate-900">
                              {item.pertanyaan}
                            </p>
                            <p className="text-slate-700">
                              <strong>Jawabanmu:</strong>{" "}
                              {item.ringkasanJawabanSiswa}
                            </p>
                            <p className="text-emerald-900">
                              <strong>Kunci Benar:</strong>{" "}
                              {item.ringkasanKunci}
                            </p>
                          </div>
                        ))}
                    </div>

                    {/* Visual Rope Matching Review for Q7 & Q8 */}
                    {Array.isArray(activeResult.content?.kuadran1?.jodohkan) &&
                      activeResult.content.kuadran1.jodohkan.map(
                        (q: any, idx: number) => (
                          <React.Fragment key={`rev-match-${idx}`}>
                            <MatchingRopeQuestion
                              questionNumber={7 + idx}
                              question={q}
                              value={
                                activeResult.answers?.kuadran1?.jodohkan?.[
                                  idx
                                ] || {}
                              }
                              readOnly
                              showKey
                            />
                          </React.Fragment>
                        )
                      )}
                  </div>
                )}
              </section>
            )}

          {/* Warm Student Reflection Review */}
          <StudentReflectionReview
            analysis={activeResult.analysis}
            assessment={{
              type:
                activeResult.activityType === "writing_mandiri"
                  ? "freewriting"
                  : "reading",
              title: activeResult.title,
              topic: activeResult.topic,
              content: activeResult.content,
            }}
            answers={activeResult.answers}
          />
        </div>
      )}

      {/* ==================== STAGE: HISTORY ==================== */}
      {stage === "history" && (
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <h2 className="font-display font-extrabold text-slate-900 text-base">
              Riwayat Latihan Mandirimu
            </h2>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {historyList.length} latihan tersimpan
            </span>
          </div>

          {loadingHistory ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Memuat riwayat latihan mandirimu...
            </div>
          ) : historyList.length === 0 ? (
            <div className="p-10 text-center flex flex-col items-center gap-3">
              <Compass size={32} className="text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                Kamu belum pernah mengerjakan Latihan Mandiri.
              </p>
              <button
                type="button"
                onClick={() => setStage("home")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                <span>Mulai Latihan Pertamamu</span>
                <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {historyList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveResult(item);
                    setShowK1Breakdown(true);
                    setStage("result");
                  }}
                  className="w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-slate-900 truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 font-medium mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>
                        {item.activityType === "reading_mandiri"
                          ? "Membaca & Menjawab"
                          : "Menulis Bebas"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} />
                        {new Date(item.submittedAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-base font-extrabold text-emerald-700 tabular-nums">
                      {item.score !== null && item.score !== undefined
                        ? `${Number(item.score).toFixed(1)}/10`
                        : "-"}
                    </span>
                    <span className="text-xs font-bold text-sky-700 inline-flex items-center gap-1">
                      Buka <ArrowRight size={13} />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Floating Anti-Paste Notice */}
      {pasteToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 left-5 sm:left-auto sm:max-w-md z-50 bg-slate-900 text-white border border-amber-400/40 rounded-2xl px-4 py-3.5 shadow-xl flex items-start gap-3"
        >
          <ShieldAlert size={18} className="text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs font-semibold leading-relaxed flex-1">
            {pasteToast}
          </p>
          <button
            type="button"
            onClick={() => setPasteToast("")}
            aria-label="Tutup pemberitahuan"
            className="text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Anti-Copy Verbatim Warning Modal */}
      <AntiCopyWarningModal
        isOpen={copyWarningOpen}
        matches={copyWarningMatches}
        onClose={() => setCopyWarningOpen(false)}
        onJumpToField={jumpToFlaggedField}
      />

      {/* Submit Confirmation Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-sm w-full shadow-xl">
            <h3 className="font-display text-lg font-extrabold text-slate-900 mb-2">
              Kirim Hasil Latihan Mandirimu?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              Pastikan semua jawaban sudah kamu periksa dengan teliti. Setelah
              dikirim, Gemini akan langsung menilai jawabanmu dan hasilnya bisa
              dilihat juga oleh gurumu.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                onClick={
                  stage === "working_reading"
                    ? handleSubmitReading
                    : handleSubmitWriting
                }
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                Ya, Kirim Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </SiswaLayout>
  );
}
