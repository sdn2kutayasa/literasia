import SiswaLayout from "../../components/SiswaLayout";
import MatchingRopeQuestion from "../../components/MatchingRopeQuestion";
import AntiCopyWarningModal from "../../components/AntiCopyWarningModal";
import IllustrationZoomViewer from "../../components/IllustrationZoomViewer";
import React, { useRef, useState } from "react";
import { ShieldAlert, X } from "lucide-react";
import { collection, query, where, getDocs, addDoc, doc, updateDoc, onSnapshot, limit } from "../../lib/sheetsDb";
import { db } from "../../firebase";
import {
  formatFirestoreErrorForUser,
  getCachedAssessmentMedia,
} from "../../lib/firestoreCache";
import {
  OPTION_LETTERS,
  gradeLatihanK1,
  isVariedK1Content,
  LatihanReadingAnswers,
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

const DEFAULT_ANSWERS: any = {
  kuadran1: {},
  kuadran2: { p1: "", p2: "", idePokok: "", detailPendukung: ["", "", "", "", ""], kesimpulan: "" },
  kuadran3: { idePokok: "", detailPendukung: "", kesimpulan: "", paragraf: "" },
  kuadran4: {} as Record<number, string>,
  freewriting: {
    selectedWords: [] as string[],
    checklist: {
      idePokok: false,
      detailPendukung: false,
      runtut: false,
      semuaKosakata: false,
      ejaan: false
    },
    activityLogs: [] as string[],
    refleksi: {
      mudah: "",
      sulit: "",
      langkahSelanjutnya: ""
    }
  }
};

function createInitialAnswers(assessmentData?: any) {
  const varied = isVariedK1Content(assessmentData?.content?.kuadran1);
  return {
    ...DEFAULT_ANSWERS,
    kuadran1: varied
      ? { pg: {}, pgk: {}, bs: {}, jodohkan: {} }
      : {},
    kuadran2: { ...DEFAULT_ANSWERS.kuadran2, detailPendukung: ["", "", "", "", ""] },
    kuadran3: { ...DEFAULT_ANSWERS.kuadran3 },
    kuadran4: {},
    freewriting: {
      selectedWords: [],
      checklist: { ...DEFAULT_ANSWERS.freewriting.checklist },
      activityLogs: [],
      refleksi: { ...DEFAULT_ANSWERS.freewriting.refleksi },
    },
  };
}

function renderUnderlinedText(sentence: string) {
  const parts = String(sentence || "").split(/(<u>.*?<\/u>)/gi);
  return parts.map((part, idx) => {
    const m = part.match(/^<u>(.*?)<\/u>$/i);
    if (m) {
      return (
        <span
          key={idx}
          className="underline decoration-2 decoration-purple-500 font-bold text-purple-900"
        >
          {m[1]}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function isReadingAssessmentRenderable(content: any): boolean {
  if (!content || typeof content !== "object") return false;
  if (typeof content.bacaan !== "string" || content.bacaan.trim().length < 20) {
    return false;
  }

  if (isVariedK1Content(content.kuadran1)) {
    const k1 = content.kuadran1;
    const validPg =
      k1.pg.length >= 2 &&
      k1.pg.every((q: any) => q && q.pertanyaan && Array.isArray(q.opsi) && q.opsi.length >= 5);
    const validPgk =
      k1.pgk.length >= 2 &&
      k1.pgk.every((q: any) => q && q.pertanyaan && Array.isArray(q.opsi) && q.opsi.length >= 5);
    const validBs =
      k1.bs.length >= 2 &&
      k1.bs.every((q: any) => q && Array.isArray(q.pernyataan) && q.pernyataan.length >= 3);
    const validMatch =
      k1.jodohkan.length >= 2 &&
      k1.jodohkan.every(
        (q: any) => q && Array.isArray(q.kiri) && q.kiri.length >= 4 && Array.isArray(q.kanan) && q.kanan.length >= 4
      );
    if (!validPg || !validPgk || !validBs || !validMatch) return false;
  } else if (Array.isArray(content.kuadran1) && content.kuadran1.length > 0) {
    const hasValidK1 = content.kuadran1.every(
      (q: any) =>
        q &&
        typeof q.pertanyaan === "string" &&
        q.pertanyaan.trim().length > 0 &&
        Array.isArray(q.opsi) &&
        q.opsi.length >= 2
    );
    if (!hasValidK1) return false;
  } else {
    return false;
  }

  const k2 = content.kuadran2;
  if (
    !k2 ||
    typeof k2.paragrafTambahan !== "string" ||
    k2.paragrafTambahan.trim().length < 5 ||
    typeof k2.pertanyaan1 !== "string" ||
    k2.pertanyaan1.trim().length < 5 ||
    typeof k2.pertanyaan2 !== "string" ||
    k2.pertanyaan2.trim().length < 5
  ) {
    return false;
  }

  if (!Array.isArray(content.kuadran4) || content.kuadran4.length === 0) {
    return false;
  }
  return true;
}

export default function SiswaAsesmen({ user }: { user: any }) {
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  
  const [assessment, setAssessment] = useState<any>(() => {
    try {
      const saved = localStorage.getItem("activeAssessment");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [responseId, setResponseId] = useState(() => {
    return localStorage.getItem("activeResponseId") || "";
  });
  
  const [answers, setAnswers] = useState(() => {
    try {
      const saved = localStorage.getItem("studentAnswers");
      return saved ? { ...DEFAULT_ANSWERS, ...JSON.parse(saved) } : DEFAULT_ANSWERS;
    } catch {
      return DEFAULT_ANSWERS;
    }
  });
  
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [copyWarningMatches, setCopyWarningMatches] = useState<VerbatimCopyMatch[]>([]);
  const [copyWarningOpen, setCopyWarningOpen] = useState(false);
  const [flaggedFieldKeys, setFlaggedFieldKeys] = useState<Record<string, string>>({});
  const [pasteToast, setPasteToast] = useState("");
  const pasteToastTimerRef = useRef<number | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText: string;
    confirmStyle: string;
    action: () => void;
  } | null>(null);

  React.useEffect(() => {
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
      "Teks bacaan tidak dapat disalin. Pahami isinya lalu ketik jawaban dengan kalimatmu sendiri ya!"
    );
  };

  const handleBlockedInput = (
    fieldLabel: string,
    action: BlockedInputAction,
    attemptedText: string
  ) => {
    const actionText =
      action === "drop" ? "Menarik teks ke kolom" : "Menempel (paste) teks di kolom";
    showPasteToast(
      `${actionText} "${fieldLabel}" dinonaktifkan. Ketik jawabanmu dengan kalimatmu sendiri ya!`
    );

    if (assessment?.type === "freewriting") {
      const logEntry = `[${new Date().toISOString()}] Mencoba ${
        action === "drop" ? "menarik" : "menempel"
      } teks ke ${fieldLabel}: "${attemptedText.substring(0, 100)}${
        attemptedText.length > 100 ? "..." : ""
      }"`;
      setAnswers((prev: any) => ({
        ...prev,
        freewriting: {
          ...prev.freewriting,
          activityLogs: [...(prev.freewriting?.activityLogs || []), logEntry],
        },
      }));
    }
  };

  const jumpToFlaggedField = (fieldKey: string) => {
    setCopyWarningOpen(false);
    window.setTimeout(() => {
      const el = document.getElementById(`asesmen-field-${fieldKey}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
      }
    }, 80);
  };

  React.useEffect(() => {
    if (assessment) {
      try {
        localStorage.setItem("activeAssessment", JSON.stringify(assessment));
      } catch {
        try {
          const lightCopy = {
            ...assessment,
            content: assessment.content
              ? {
                  ...assessment.content,
                  ilustrasiImageUrl: "",
                  ilustrasiSvg: "",
                }
              : assessment.content,
          };
          localStorage.setItem("activeAssessment", JSON.stringify(lightCopy));
        } catch {
          // Ignore storage quota errors; Firestore onSnapshot restores full content.
        }
      }
    } else {
      localStorage.removeItem("activeAssessment");
    }
  }, [assessment]);

  React.useEffect(() => {
    if (responseId) {
      localStorage.setItem("activeResponseId", responseId);
    } else {
      localStorage.removeItem("activeResponseId");
    }
  }, [responseId]);

  React.useEffect(() => {
    if (assessment) {
      localStorage.setItem("studentAnswers", JSON.stringify(answers));
    } else {
      localStorage.removeItem("studentAnswers");
    }
  }, [answers, assessment]);

  const [externalImageUrl, setExternalImageUrl] = useState<string>("");

  const activeAssessmentId = assessment?.id || "";
  const activeMediaFlag = Boolean(assessment?.content?.hasMediaIllustration);
  const activeMediaVersion = assessment?.content?.ilustrasiUpdatedAt || "";

  // Load isolated illustration image from assessment_media/{id} once per version
  React.useEffect(() => {
    if (!activeAssessmentId || !activeMediaFlag || submitted) {
      setExternalImageUrl("");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const media = await getCachedAssessmentMedia(
          activeAssessmentId,
          activeMediaVersion
        );
        if (!cancelled) {
          setExternalImageUrl(media?.imageUrl || "");
        }
      } catch (err) {
        console.warn("Gagal memuat gambar ilustrasi bacaan:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeAssessmentId, activeMediaFlag, activeMediaVersion, submitted]);

  // Real-time listener for assessment document changes (also syncs repaired content!)
  React.useEffect(() => {
    if (!assessment?.id || submitted) return;

    const unsub = onSnapshot(doc(db, "assessments", assessment.id), (docSnap) => {
      if (docSnap.metadata?.fromCache && !docSnap.exists()) return;

      if (!docSnap.exists() || !docSnap.data()?.isActive) {
          localStorage.removeItem("activeAssessment");
          localStorage.removeItem("activeResponseId");
          localStorage.removeItem("studentAnswers");
          
          setAssessment(null);
          setResponseId("");
          setAnswers(DEFAULT_ANSWERS);
          
          if (!docSnap.exists()) {
             setNotice("Sesi asesmen telah dihapus oleh guru.");
          } else {
             setNotice("Sesi asesmen telah ditutup atau direset oleh guru.");
          }
          return;
      }

      const freshData: any = { id: docSnap.id, ...docSnap.data() };
      setAssessment((prev: any) => {
        if (!prev) return freshData;
        const prevContent = JSON.stringify(prev.content || null);
        const nextContent = JSON.stringify(freshData.content || null);
        return prevContent !== nextContent ? freshData : prev;
      });
    }, (err) => {
      console.error("Error listening to assessment changes:", err);
    });

    return () => unsub();
  }, [assessment?.id, submitted]);

  // Real-time listener for assessment response changes
  React.useEffect(() => {
    if (!responseId || submitted) return;

    const unsub = onSnapshot(doc(db, "assessment_responses", responseId), (docSnap) => {
      if (docSnap.metadata?.fromCache && !docSnap.exists()) return;

      if (!docSnap.exists() || docSnap.data()?.status === "submitted") {
          localStorage.removeItem("activeAssessment");
          localStorage.removeItem("activeResponseId");
          localStorage.removeItem("studentAnswers");
          
          setAssessment(null);
          setResponseId("");
          setAnswers(DEFAULT_ANSWERS);
          
          if (!docSnap.exists()) {
              setSubmitted(false);
              setNotice("Sesi asesmen kamu telah dihapus oleh guru.");
          } else {
              setSubmitted(true);
          }
      }
    }, (err) => {
      console.error("Error listening to response changes:", err);
    });

    return () => unsub();
  }, [responseId, submitted]);

  const checkToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedToken = token.trim().toUpperCase();
    if (!cleanedToken) return;

    setLoading(true);
    setError("");
    setNotice("");
    
    try {
      const q = query(
        collection(db, "assessments"),
        where("token", "==", cleanedToken),
        where("isActive", "==", true),
        limit(5)
      );
      const snap = await getDocs(q);
      
      if (snap.empty) {
        setError("Token tidak valid atau sesi sudah ditutup.");
        setLoading(false);
        return;
      }

      const assessmentData: any = { id: snap.docs[0].id, ...snap.docs[0].data() };

      // Verify assessment content is complete before starting session
      if (assessmentData.type === "freewriting") {
        if (
          !Array.isArray(assessmentData.content?.kosaKata) ||
          assessmentData.content.kosaKata.length === 0
        ) {
          setError(
            "Daftar kosa kata pada token ini belum lengkap. Minta Bapak/Ibu Guru membuka ulang sesi asesmen."
          );
          setLoading(false);
          return;
        }
      } else if (!isReadingAssessmentRenderable(assessmentData.content)) {
        setError(
          "Soal pada token ini belum terbentuk lengkap di sisi guru. Minta Bapak/Ibu Guru klik tombol 'Perbaiki & Buat Ulang Soal Token Ini' di menu Asesmen Kognitif, lalu coba masukkan token ini lagi."
        );
        setLoading(false);
        return;
      }

      const studentName = user.namaPanggilan || user.namaLengkap || user.username || "Siswa";
      const studentId = user.id || user.username || "unknown";

      // Check existing responses for this student on this assessment
      const existingQ = query(
        collection(db, "assessment_responses"),
        where("assessmentId", "==", assessmentData.id),
        where("studentId", "==", studentId),
        limit(5)
      );
      const existingSnap = await getDocs(existingQ);
      const alreadySubmitted = existingSnap.docs.find(
        (d) => d.data().status === "submitted"
      );
      if (alreadySubmitted) {
        setError("Kamu sudah pernah mengerjakan dan mengumpulkan asesmen ini.");
        setLoading(false);
        return;
      }

      // Reuse an existing in-progress doc instead of creating duplicate entries
      const existingInProgress = existingSnap.docs.find(
        (d) => d.data().status === "in-progress"
      );
      let activeRespId = existingInProgress?.id || "";

      const resolvedTeacherId = String(
        assessmentData?.teacherId || user?.teacherId || ""
      ).trim();

      if (!activeRespId) {
        const respRef = await addDoc(collection(db, "assessment_responses"), {
          assessmentId: assessmentData.id,
          teacherId: resolvedTeacherId,
          studentId: studentId,
          studentName: studentName,
          status: "in-progress",
          startedAt: new Date().toISOString()
        });
        activeRespId = respRef.id;
      } else if (
        resolvedTeacherId &&
        !existingInProgress?.data()?.teacherId
      ) {
        await updateDoc(doc(db, "assessment_responses", activeRespId), {
          teacherId: resolvedTeacherId,
        });
      }
      
      setResponseId(activeRespId);
      setAnswers(createInitialAnswers(assessmentData));
      setAssessment(assessmentData);
    } catch (e: any) {
      console.error(e);
      setError(formatFirestoreErrorForUser(e, "Terjadi kesalahan saat memulai asesmen"));
    } finally {
      setLoading(false);
    }
  };

  const togglePgkOption = (qIdx: number, optIdx: number) => {
    setAnswers((prev: any) => {
      const k1 = prev?.kuadran1 || {};
      const pgkMap = k1.pgk || {};
      const current: number[] = Array.isArray(pgkMap[qIdx]) ? pgkMap[qIdx] : [];
      if (current.includes(optIdx)) {
        return {
          ...prev,
          kuadran1: {
            ...k1,
            pgk: { ...pgkMap, [qIdx]: current.filter((i) => i !== optIdx) },
          },
        };
      }
      if (current.length >= 3) {
        setNotice("Untuk soal Pilihan Ganda Kompleks, kamu cukup memilih tepat 3 pernyataan benar.");
        return prev;
      }
      setNotice("");
      return {
        ...prev,
        kuadran1: {
          ...k1,
          pgk: { ...pgkMap, [qIdx]: [...current, optIdx].sort((a, b) => a - b) },
        },
      };
    });
  };

  const handleSubmitClick = () => {
    if (!responseId) {
      setError("Sesi tidak valid. Silakan muat ulang halaman.");
      return;
    }

    // Pre-submit check: block exact character & punctuation copies from reading reference texts
    if (assessment?.type !== "freewriting") {
      const k4List = Array.isArray(assessment?.content?.kuadran4)
        ? assessment.content.kuadran4
        : [];
      const matches = detectExactVerbatimCopies(
        buildReadingAnswerFields(answers, k4List),
        buildReadingReferenceSources(assessment?.content)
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
    }
    
    setConfirmModal({
      isOpen: true,
      title: "Kumpulkan Jawaban?",
      message: "Apakah kamu yakin ingin mengumpulkan jawabanmu? Setelah diserahkan, jawaban tidak dapat diubah lagi.",
      confirmText: "Kumpulkan",
      confirmStyle: "bg-emerald-600 hover:bg-emerald-700 text-white",
      action: async () => {
        setConfirmModal(null);
        setSubmitting(true);
        try {
          const answersToSubmit = JSON.parse(JSON.stringify(answers));
          const k1Summary =
            assessment?.type !== "freewriting" &&
            isVariedK1Content(assessment?.content?.kuadran1)
              ? gradeLatihanK1(
                  assessment.content.kuadran1,
                  answersToSubmit.kuadran1 as LatihanReadingAnswers["kuadran1"]
                )
              : null;

          const resolvedTeacherId = String(
            assessment?.teacherId || user?.teacherId || ""
          ).trim();

          await updateDoc(doc(db, "assessment_responses", responseId), {
            ...(resolvedTeacherId ? { teacherId: resolvedTeacherId } : {}),
            answers: answersToSubmit,
            ...(k1Summary ? { k1Summary } : {}),
            status: "submitted",
            submittedAt: new Date().toISOString()
          });
          
          // Auto evaluate in background to speed up teacher's workflow
          try {
            const endpoint = assessment.type === "freewriting" ? "/api/analyze-freewriting" : "/api/analyze-response";
            const res = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ 
                 assessment: assessment, 
                 response: { answers: answersToSubmit, ...(k1Summary ? { k1Summary } : {}) },
                 ...(k1Summary ? { k1Summary } : {})
              }),
            });
            if (res.ok) {
              const analysisData = await res.json();
              await updateDoc(doc(db, "assessment_responses", responseId), {
                ...(resolvedTeacherId ? { teacherId: resolvedTeacherId } : {}),
                analysis: analysisData,
                ...(k1Summary ? { k1Summary } : {})
              });
            }
          } catch (aiError) {
            console.error("Auto analysis failed:", aiError);
            // It's okay, guru can manually evaluate if auto fails
          }

          localStorage.removeItem("activeAssessment");
          localStorage.removeItem("activeResponseId");
          localStorage.removeItem("studentAnswers");
          
          setAssessment(null);
          setResponseId("");
          setAnswers(createInitialAnswers());
          setSubmitted(true);
        } catch (e: any) {
          console.error("Submission error:", e);
          setError("Gagal mengumpulkan jawaban: " + e.message);
        } finally {
          setSubmitting(false);
        }
      }
    });
  };

  const handleSelesaiSesi = () => {
    localStorage.removeItem("activeAssessment");
    localStorage.removeItem("activeResponseId");
    localStorage.removeItem("studentAnswers");
    setAssessment(null);
    setResponseId("");
    setAnswers(createInitialAnswers());
    setSubmitted(false);
    setToken("");
    setCopyWarningMatches([]);
    setCopyWarningOpen(false);
    setFlaggedFieldKeys({});
    setPasteToast("");
  };

  if (submitted) {
    return (
      <SiswaLayout user={user}>
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-10 text-center max-w-lg mx-auto mt-10">
          <div className="text-6xl mb-6">🎉</div>
          <h2 className="text-2xl font-bold text-slate-800 mb-3">Asesmen Awal Selesai</h2>
          <p className="text-sm font-medium text-slate-500 leading-relaxed mb-8">Terima kasih telah mengerjakan asesmen dengan baik. Jawabanmu sudah terkirim ke Bapak/Ibu Guru.</p>
          <button 
            onClick={handleSelesaiSesi}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-8 rounded-xl text-sm transition-colors"
          >
            Selesai & Keluar
          </button>
        </div>
      </SiswaLayout>
    );
  }

  if (!assessment) {
    return (
      <SiswaLayout user={user}>
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-8 max-w-md mx-auto mt-10 flex flex-col gap-6 text-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 mb-2">Mulai Asesmen</h1>
            <p className="text-sm text-slate-500 font-medium">Masukkan token 6 digit dari guru.</p>
          </div>
          
          <form onSubmit={checkToken} className="flex flex-col gap-4">
            {notice && <div className="bg-amber-50 text-amber-800 border border-amber-200 p-3 rounded-lg text-xs font-bold">{notice}</div>}
            {error && <div className="bg-red-50 text-red-600 border border-red-200 p-3 rounded-lg text-xs font-bold leading-relaxed">{error}</div>}
            <div>
              <input 
                type="text" 
                maxLength={8}
                required
                placeholder="XXXXXX"
                className="w-full text-center text-3xl tracking-widest font-mono uppercase font-bold border border-slate-200 bg-slate-50 rounded-xl p-4 outline-none focus:border-emerald-500 focus:bg-white transition-all text-slate-800"
                value={token}
                onChange={e => setToken(e.target.value.replace(/\s+/g, "").toUpperCase().slice(0, 6))}
              />
            </div>
            <button
              type="submit"
              disabled={loading || token.trim().length < 4}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm py-4 rounded-xl transition-colors mt-2 cursor-pointer"
            >
              {loading ? "Mengecek..." : "Mulai Mengerjakan"}
            </button>
          </form>

          <div className="border-t border-slate-100 pt-4 mt-2">
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem("activeAssessment");
                localStorage.removeItem("activeResponseId");
                localStorage.removeItem("studentAnswers");
                setAssessment(null);
                setResponseId("");
                setAnswers(DEFAULT_ANSWERS);
                setToken("");
                setError("");
                setNotice("Sesi dan riwayat pengerjaan lokal berhasil dibersihkan.");
              }}
              className="text-xs text-slate-400 hover:text-red-500 transition-colors font-semibold cursor-pointer"
            >
              Bersihkan Riwayat Sesi Aktif
            </button>
          </div>
        </div>
      </SiswaLayout>
    );
  }

  const { content } = assessment;

  if (assessment.type === "freewriting") {
    return (
      <SiswaLayout user={user}>
        <div onCopy={e => e.preventDefault()} onCut={e => e.preventDefault()} onPaste={e => e.preventDefault()}>
          <header className="flex flex-col items-center mb-6 text-center">
            <h1 className="text-2xl font-bold text-slate-800 uppercase tracking-widest">Asesmen Menulis Bebas</h1>
            <p className="text-sm text-slate-500 font-medium mt-1">Buatlah dan kembangkan paragraf berdasarkan kosa kata pilihanmu.</p>
          </header>

        <div className="grid grid-cols-1 gap-6">
          {/* Kuadran 1: Kosa Kata */}
          <div className="bg-emerald-50 border-2 border-emerald-200 rounded-3xl p-6 flex flex-col gap-4">
            <div className="flex justify-between items-start">
              <span className="px-3 py-1 bg-emerald-600 text-white text-xs font-bold rounded-full uppercase">1</span>
              <span className="text-emerald-700 font-bold text-sm uppercase">Kosa Kata yang Saya Dapatkan</span>
            </div>
            
            <p className="text-sm font-medium text-slate-600 mb-2">Pilih 5-7 kata dari daftar di bawah ini untuk kamu gunakan dalam paragrafmu!</p>
            
            <div className="flex flex-wrap gap-3">
              {assessment.content.kosaKata?.map((kata: string, i: number) => {
                const isSelected = answers.freewriting?.selectedWords?.includes(kata);
                return (
                  <button
                    key={i}
                    onClick={() => {
                      const current = answers.freewriting?.selectedWords || [];
                      if (isSelected) {
                        setAnswers({ ...answers, freewriting: { ...answers.freewriting, selectedWords: current.filter(w => w !== kata) } });
                      } else {
                        if (current.length < 7) {
                          setAnswers({ ...answers, freewriting: { ...answers.freewriting, selectedWords: [...current, kata] } });
                        } else {
                          setNotice("Kamu hanya bisa memilih maksimal 7 kata.");
                        }
                      }
                    }}
                    className={`px-4 py-2 rounded-xl border text-sm font-bold transition-all shadow-sm ${isSelected ? 'bg-emerald-600 text-white border-emerald-700 shadow-emerald-200' : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50'}`}
                  >
                    {kata}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-2 mt-2 text-xs font-semibold text-emerald-700">
              <span className="text-lg">⭐</span> Pastikan kamu menggunakan semua kosa kata yang kamu pilih di atas dalam paragrafmu.
            </div>
          </div>

          {/* Kuadran 2: Susun Ide */}
          <div className="bg-purple-50 border-2 border-purple-200 rounded-3xl p-6 flex flex-col gap-4">
            <div className="flex justify-between items-start">
              <span className="px-3 py-1 bg-purple-600 text-white text-xs font-bold rounded-full uppercase">2</span>
              <span className="text-purple-700 font-bold text-sm uppercase">Susun Ide Pokok, Detail Pendukung, dan Kesimpulan</span>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-2">
              <div className="flex flex-col gap-2">
                 <div className="text-center font-bold text-purple-900 text-sm">Ide Pokok</div>
                 <p className="text-xs text-center text-purple-700 mb-2 h-8">Apa hal utama yang ingin kamu sampaikan dalam paragrafmu?</p>
                 <textarea 
                    {...getProtectedInputProps("Ide Pokok", handleBlockedInput)}
                    className="w-full flex-1 border border-purple-200 bg-white rounded-xl p-4 text-sm font-medium outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 h-32 resize-none transition-all shadow-sm"
                    placeholder="..."
                    value={answers.kuadran2?.idePokok || ""}
                    onChange={e => setAnswers(p => ({ ...p, kuadran2: { ...p.kuadran2, idePokok: e.target.value } }))}
                  />
              </div>
              <div className="flex flex-col gap-2">
                 <div className="text-center font-bold text-purple-900 text-sm">Detail Pendukung</div>
                 <p className="text-xs text-center text-purple-700 mb-2 h-8">Tuliskan fakta, contoh, atau penjelasan yang mendukung ide pokokmu.</p>
                 <div className="flex flex-col gap-2">
                   {[0,1,2,3,4].map(idx => (
                     <input 
                        key={idx}
                        type="text"
                        {...getProtectedInputProps(`Detail Pendukung ${idx + 1}`, handleBlockedInput)}
                        className="w-full border-b border-purple-200 bg-transparent px-2 py-1 text-sm font-medium outline-none focus:border-purple-500 transition-colors"
                        placeholder={`${idx+1}.`}
                        value={answers.kuadran2?.detailPendukung?.[idx] || ""}
                        onChange={e => {
                          const newDetails = [...(answers.kuadran2?.detailPendukung || ["","","","",""])];
                          newDetails[idx] = e.target.value;
                          setAnswers(p => ({ ...p, kuadran2: { ...p.kuadran2, detailPendukung: newDetails } }))
                        }}
                      />
                   ))}
                 </div>
              </div>
              <div className="flex flex-col gap-2">
                 <div className="text-center font-bold text-purple-900 text-sm">Kesimpulan</div>
                 <p className="text-xs text-center text-purple-700 mb-2 h-8">Apa yang dapat disimpulkan dari ide dan detail yang telah kamu tulis?</p>
                 <textarea 
                    {...getProtectedInputProps("Kesimpulan", handleBlockedInput)}
                    className="w-full flex-1 border border-purple-200 bg-white rounded-xl p-4 text-sm font-medium outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 h-32 resize-none transition-all shadow-sm"
                    placeholder="..."
                    value={answers.kuadran2?.kesimpulan || ""}
                    onChange={e => setAnswers(p => ({ ...p, kuadran2: { ...p.kuadran2, kesimpulan: e.target.value } }))}
                  />
              </div>
            </div>
          </div>

          {/* Kuadran 3: Tulis Paragraf */}
          <div className="bg-blue-50 border-2 border-blue-200 rounded-3xl p-6 flex flex-col gap-4">
            <div className="flex justify-between items-start">
              <span className="px-3 py-1 bg-blue-600 text-white text-xs font-bold rounded-full uppercase">3</span>
              <span className="text-blue-700 font-bold text-sm uppercase">Tulis Paragrafmu di Sini</span>
            </div>
            
            <textarea 
              {...getProtectedInputProps("Paragraf", handleBlockedInput)}
              className="w-full border border-blue-200 bg-white rounded-2xl p-4 text-sm font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 shadow-sm min-h-[250px] resize-y transition-all leading-relaxed"
              placeholder="Mulai menulis paragrafmu..."
              value={answers.kuadran3?.paragraf || ""}
              onChange={e => setAnswers(p => ({ ...p, kuadran3: { ...p.kuadran3, paragraf: e.target.value } }))}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Kuadran 4: Cek Paragrafmu */}
            <div className="bg-rose-50 border-2 border-rose-200 rounded-3xl p-6 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 bg-rose-500 text-white text-xs font-bold rounded-full uppercase">4</span>
                <span className="text-rose-600 font-bold text-sm uppercase">Cek Paragrafmu</span>
              </div>
              
              <div className="flex flex-col gap-3">
                {[
                  { key: 'idePokok', label: 'Paragraf memiliki ide pokok yang jelas.' },
                  { key: 'detailPendukung', label: 'Ada detail pendukung yang relevan.' },
                  { key: 'runtut', label: 'Kalimat tersusun runtut dan padu.' },
                  { key: 'semuaKosakata', label: 'Semua kosa kata digunakan.' },
                  { key: 'ejaan', label: 'Ejaan dan tanda baca sudah tepat.' }
                ].map((item, idx) => (
                  <label key={idx} className="flex items-center gap-3 cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="w-5 h-5 rounded border-rose-300 text-rose-500 focus:ring-rose-500"
                      checked={answers.freewriting?.checklist?.[item.key as keyof typeof answers.freewriting.checklist] || false}
                      onChange={e => setAnswers(p => ({ 
                        ...p, 
                        freewriting: { 
                          ...p.freewriting, 
                          checklist: { 
                            ...p.freewriting.checklist, 
                            [item.key]: e.target.checked 
                          } 
                        } 
                      }))}
                    />
                    <span className="text-sm font-medium text-slate-700">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Kuadran 5: Refleksi Diri */}
            <div className="bg-cyan-50 border-2 border-cyan-200 rounded-3xl p-6 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 bg-cyan-500 text-white text-xs font-bold rounded-full uppercase">5</span>
                <span className="text-cyan-700 font-bold text-sm uppercase">Refleksi Diri</span>
              </div>
              
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-slate-700 flex items-center gap-2">❤️ Apa bagian yang paling mudah saat menulis paragraf ini?</label>
                  <input 
                    type="text"
                    {...getProtectedInputProps("Refleksi (Mudah)", handleBlockedInput)}
                    className="w-full border-b border-cyan-300 bg-transparent p-1 text-sm outline-none focus:border-cyan-600"
                    value={answers.freewriting?.refleksi?.mudah || ""}
                    onChange={e => setAnswers(p => ({ ...p, freewriting: { ...p.freewriting, refleksi: { ...p.freewriting.refleksi, mudah: e.target.value } } }))}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-slate-700 flex items-center gap-2">⭐ Apa bagian yang masih sulit?</label>
                  <input 
                    type="text"
                    {...getProtectedInputProps("Refleksi (Sulit)", handleBlockedInput)}
                    className="w-full border-b border-cyan-300 bg-transparent p-1 text-sm outline-none focus:border-cyan-600"
                    value={answers.freewriting?.refleksi?.sulit || ""}
                    onChange={e => setAnswers(p => ({ ...p, freewriting: { ...p.freewriting, refleksi: { ...p.freewriting.refleksi, sulit: e.target.value } } }))}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-slate-700 flex items-center gap-2">🎯 Apa yang akan kamu lakukan agar bisa menulis paragraf lebih baik lagi?</label>
                  <input 
                    type="text"
                    {...getProtectedInputProps("Refleksi (Langkah Selanjutnya)", handleBlockedInput)}
                    className="w-full border-b border-cyan-300 bg-transparent p-1 text-sm outline-none focus:border-cyan-600"
                    value={answers.freewriting?.refleksi?.langkahSelanjutnya || ""}
                    onChange={e => setAnswers(p => ({ ...p, freewriting: { ...p.freewriting, refleksi: { ...p.freewriting.refleksi, langkahSelanjutnya: e.target.value } } }))}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 mb-8">
          <button
            onClick={handleSubmitClick}
            disabled={submitting}
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl text-base uppercase tracking-widest transition-all shadow-md hover:shadow-lg active:scale-[0.98]"
          >
            {submitting ? "Mengirim Jawaban..." : "Serahkan Kepada Guru"}
          </button>
        </div>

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

        {/* Confirmation Modal */}
        {confirmModal && confirmModal.isOpen && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-lg">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">{confirmModal.title}</h3>
              <p className="text-gray-600 mb-6 whitespace-pre-line text-sm">
                {confirmModal.message}
              </p>
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => setConfirmModal(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  onClick={confirmModal.action}
                  className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${confirmModal.confirmStyle}`}
                >
                  {confirmModal.confirmText}
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </SiswaLayout>
    );
  }

  if (!isReadingAssessmentRenderable(content)) {
    return (
      <SiswaLayout user={user}>
        <div className="bg-white rounded-3xl shadow-sm border border-amber-200 p-8 max-w-lg mx-auto mt-10 flex flex-col gap-4 text-center">
          <h2 className="text-xl font-bold text-slate-900">
            Soal Asesmen Belum Lengkap
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Soal untuk token <strong className="font-mono">{assessment.token}</strong> belum terbentuk dengan sempurna. Beritahu Bapak/Ibu Guru untuk menekan tombol{" "}
            <strong>&ldquo;Perbaiki &amp; Buat Ulang Soal Token Ini&rdquo;</strong> di menu Asesmen Kognitif, lalu soal akan otomatis muncul di sini!
          </p>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem("activeAssessment");
              localStorage.removeItem("activeResponseId");
              localStorage.removeItem("studentAnswers");
              setAssessment(null);
              setResponseId("");
              setAnswers(DEFAULT_ANSWERS);
            }}
            className="self-center px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Kembali ke Input Token
          </button>
        </div>
      </SiswaLayout>
    );
  }

  const safeBacaan = typeof content?.bacaan === "string" ? content.bacaan : "";
  const hasVariedK1 = isVariedK1Content(content?.kuadran1);
  const safeKuadran1Legacy = Array.isArray(content?.kuadran1) ? content.kuadran1 : [];
  const safeKuadran2 = content?.kuadran2 || { paragrafTambahan: "", pertanyaan1: "", pertanyaan2: "" };
  const safeKuadran4 = Array.isArray(content?.kuadran4) ? content.kuadran4 : [];
  const variedK1Answers = {
    pg: answers?.kuadran1?.pg || {},
    pgk: answers?.kuadran1?.pgk || {},
    bs: answers?.kuadran1?.bs || {},
    jodohkan: answers?.kuadran1?.jodohkan || {},
  };

  return (
    <SiswaLayout user={user}>
      <div onCopy={e => e.preventDefault()} onCut={e => e.preventDefault()} onPaste={e => e.preventDefault()}>
      <header className="flex flex-col items-center mb-4 text-center">
        <h1 className="text-2xl font-bold text-slate-800 uppercase tracking-widest">Asesmen Kognitif Literasi</h1>
        <p className="text-sm text-slate-500 font-medium mt-1">Kerjakan soal berdasarkan teks di bawah ini.</p>
      </header>

      {notice && (
        <div className="mb-4 bg-amber-50 text-amber-800 border border-amber-200 p-3.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} className="underline cursor-pointer">
            Tutup
          </button>
        </div>
      )}

      {error && (
        <div className="mb-4 bg-red-50 text-red-700 border border-red-200 p-3.5 rounded-xl text-xs font-bold">
          {error}
        </div>
      )}
      
      {/* Teks Bacaan */}
      <div
        {...getProtectedPassageProps(handlePassageCopyAttempt)}
        className="bg-white rounded-3xl shadow-sm border border-slate-200 p-5 sm:p-8 mb-4 select-none"
      >
        <div className="mb-4 pb-4 border-b border-slate-100">
          {content?.judul && (
            <p className="text-xs font-bold text-sky-700 mb-1">
              Topik: {assessment.topic || content.topik || "Literasi"}
            </p>
          )}
          <h2 className="text-lg font-bold text-slate-800">
            {content?.judul || "Teks Bacaan"}
          </h2>
        </div>

        {(content?.ilustrasiSvg || externalImageUrl || content?.ilustrasiImageUrl) && (
          <div className="mb-6">
            <IllustrationZoomViewer
              svg={content?.ilustrasiSvg}
              imageUrl={externalImageUrl || content?.ilustrasiImageUrl}
              caption={content?.ilustrasiCaption}
              alt={content?.ilustrasiAlt}
              title={content?.judul || assessment.topic || "Ilustrasi Bacaan"}
              protectCopy
            />
          </div>
        )}

        <div className="prose max-w-none text-slate-700 text-sm sm:text-base font-medium leading-relaxed">
          {safeBacaan.split('\n').map((p: string, i: number) => p ? <p key={i} className="mb-4">{p}</p> : null)}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {/* Kuadran 1 */}
        {hasVariedK1 ? (
          <section className="bg-sky-50/70 border-2 border-sky-200 rounded-3xl p-5 md:p-6 flex flex-col gap-5">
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
            {content.kuadran1.pg.map((q: any, idx: number) => {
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
                    {(Array.isArray(q.opsi) ? q.opsi : []).map((opt: string, optIdx: number) => {
                      const checked = variedK1Answers.pg[idx] === optIdx;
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
                            name={`ak_pg_${idx}`}
                            checked={checked}
                            onChange={() =>
                              setAnswers((prev: any) => ({
                                ...prev,
                                kuadran1: {
                                  ...(prev?.kuadran1 || {}),
                                  pg: { ...(prev?.kuadran1?.pg || {}), [idx]: optIdx },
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
            {content.kuadran1.pgk.map((q: any, idx: number) => {
              const qNum = 3 + idx;
              const selectedArr: number[] = Array.isArray(variedK1Answers.pgk[idx])
                ? variedK1Answers.pgk[idx]
                : [];
              return (
                <div
                  key={`pgk-${idx}`}
                  className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-emerald-700">
                      Soal {qNum} · Pilihan Ganda Kompleks (Pilih TEPAT 3 pernyataan benar)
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
                    {(Array.isArray(q.opsi) ? q.opsi : []).map((opt: string, optIdx: number) => {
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
            {content.kuadran1.bs.map((q: any, idx: number) => {
              const qNum = 5 + idx;
              const ansMap = variedK1Answers.bs[idx] || {};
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
                    {(Array.isArray(q.pernyataan) ? q.pernyataan : []).map((st: any, sIdx: number) => {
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
                                setAnswers((prev: any) => ({
                                  ...prev,
                                  kuadran1: {
                                    ...(prev?.kuadran1 || {}),
                                    bs: {
                                      ...(prev?.kuadran1?.bs || {}),
                                      [idx]: {
                                        ...(prev?.kuadran1?.bs?.[idx] || {}),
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
                                setAnswers((prev: any) => ({
                                  ...prev,
                                  kuadran1: {
                                    ...(prev?.kuadran1 || {}),
                                    bs: {
                                      ...(prev?.kuadran1?.bs || {}),
                                      [idx]: {
                                        ...(prev?.kuadran1?.bs?.[idx] || {}),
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
            {content.kuadran1.jodohkan.map((q: any, idx: number) => (
              <React.Fragment key={`match-${idx}`}>
                <MatchingRopeQuestion
                  questionNumber={7 + idx}
                  question={q}
                  value={variedK1Answers.jodohkan[idx] || {}}
                  onChange={(nextMap) =>
                    setAnswers((prev: any) => ({
                      ...prev,
                      kuadran1: {
                        ...(prev?.kuadran1 || {}),
                        jodohkan: {
                          ...(prev?.kuadran1?.jodohkan || {}),
                          [idx]: nextMap,
                        },
                      },
                    }))
                  }
                />
              </React.Fragment>
            ))}
          </section>
        ) : (
          <div className="bg-blue-50 border-2 border-blue-200 rounded-3xl p-6 flex flex-col gap-4">
            <div className="flex justify-between items-start">
              <span className="px-2 py-1 bg-blue-600 text-white text-[10px] font-bold rounded uppercase">Kuadran 1</span>
              <span className="text-blue-600 font-bold text-xs uppercase">Pemahaman Literal</span>
            </div>
            
            <div className="flex flex-col gap-4">
              {safeKuadran1Legacy.map((q: any, i: number) => {
                const opsiList = Array.isArray(q?.opsi) ? q.opsi : [];
                return (
                <div key={i} className="bg-white p-5 rounded-2xl border border-blue-100 shadow-sm">
                  <p className="font-bold text-slate-800 mb-3 text-sm">{i+1}. {q?.pertanyaan || ""}</p>
                  <div className="flex flex-col gap-2">
                    {opsiList.map((opt: string, j: number) => (
                      <label key={j} className={`flex items-start gap-3 cursor-pointer p-3 rounded-xl border transition-colors ${answers.kuadran1?.[i] === opt ? 'bg-blue-50 border-blue-300' : 'bg-slate-50 border-slate-100 hover:bg-blue-50/50'}`}>
                        <input 
                          type="radio" 
                          name={`k1_q${i}`} 
                          className="mt-1"
                          checked={answers.kuadran1?.[i] === opt}
                          onChange={() => setAnswers((p: any) => ({ ...p, kuadran1: { ...p.kuadran1, [i]: opt } }))}
                        />
                        <span className="text-sm font-medium text-slate-700">{opt}</span>
                      </label>
                    ))}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Kuadran 2 */}
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-3xl p-6 flex flex-col gap-4">
          <div className="flex justify-between items-start">
            <span className="px-2 py-1 bg-emerald-600 text-white text-[10px] font-bold rounded uppercase">Kuadran 2</span>
            <span className="text-emerald-600 font-bold text-xs uppercase">Inferensi & Penalaran</span>
          </div>
          
          <div
            {...getProtectedPassageProps(handlePassageCopyAttempt)}
            className="bg-white p-5 rounded-2xl border border-emerald-100 text-sm font-medium text-slate-700 italic shadow-sm select-none"
          >
            "{safeKuadran2.paragrafTambahan}"
          </div>

          <div className="flex flex-col gap-6 mt-2">
            <div className="flex flex-col gap-2">
              <p className="font-bold text-slate-800 text-sm">1. {safeKuadran2.pertanyaan1}</p>
              <textarea
                id="asesmen-field-k2_p1"
                {...getProtectedInputProps("Kuadran 2 · Pertanyaan 1", handleBlockedInput)}
                className={`w-full border rounded-2xl p-4 text-sm font-medium outline-none shadow-sm h-28 resize-none transition-all ${
                  flaggedFieldKeys.k2_p1
                    ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                    : "border-slate-200 bg-white focus:border-emerald-500"
                }`}
                placeholder="Tuliskan jawabanmu dengan kalimatmu sendiri..."
                value={answers.kuadran2?.p1 || ""}
                onChange={e => {
                  clearFlaggedField("k2_p1");
                  setAnswers((p: any) => ({ ...p, kuadran2: { ...p.kuadran2, p1: e.target.value } }));
                }}
              />
              {flaggedFieldKeys.k2_p1 && (
                <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                  <ShieldAlert size={14} className="shrink-0" />
                  <span>{flaggedFieldKeys.k2_p1} Ubah dulu dengan kalimatmu sendiri ya.</span>
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <p className="font-bold text-slate-800 text-sm">2. {safeKuadran2.pertanyaan2}</p>
              <textarea
                id="asesmen-field-k2_p2"
                {...getProtectedInputProps("Kuadran 2 · Pertanyaan 2", handleBlockedInput)}
                className={`w-full border rounded-2xl p-4 text-sm font-medium outline-none shadow-sm h-28 resize-none transition-all ${
                  flaggedFieldKeys.k2_p2
                    ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                    : "border-slate-200 bg-white focus:border-emerald-500"
                }`}
                placeholder="Tuliskan alasanmu dengan kalimatmu sendiri..."
                value={answers.kuadran2?.p2 || ""}
                onChange={e => {
                  clearFlaggedField("k2_p2");
                  setAnswers((p: any) => ({ ...p, kuadran2: { ...p.kuadran2, p2: e.target.value } }));
                }}
              />
              {flaggedFieldKeys.k2_p2 && (
                <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                  <ShieldAlert size={14} className="shrink-0" />
                  <span>{flaggedFieldKeys.k2_p2} Ubah dulu dengan kalimatmu sendiri ya.</span>
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Kuadran 3 */}
        <div className="bg-orange-50 border-2 border-orange-200 rounded-3xl p-6 flex flex-col gap-4">
          <div className="flex justify-between items-start">
            <span className="px-2 py-1 bg-orange-600 text-white text-[10px] font-bold rounded uppercase">Kuadran 3</span>
            <span className="text-orange-600 font-bold text-xs uppercase">Analisis Struktur Teks</span>
          </div>
          
          <p className="text-sm font-medium text-slate-600 mb-2">Isilah tabel berikut berdasarkan teks utama memakai kalimatmu sendiri!</p>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex flex-col">
               <div className="bg-orange-100 p-3 rounded-t-xl border-x border-t border-orange-200 text-center font-bold text-orange-900 text-xs uppercase tracking-wide">Ide Pokok</div>
               <textarea
                  id="asesmen-field-k3_idePokok"
                  {...getProtectedInputProps("Kuadran 3 · Ide Pokok", handleBlockedInput)}
                  className={`w-full flex-1 border-x border-b rounded-b-xl p-4 text-sm font-medium outline-none focus:ring-1 h-32 resize-none transition-all shadow-sm ${
                    flaggedFieldKeys.k3_idePokok
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500"
                      : "border-orange-200 bg-white focus:border-orange-500 focus:ring-orange-500"
                  }`}
                  placeholder="..."
                  value={answers.kuadran3?.idePokok || ""}
                  onChange={e => {
                    clearFlaggedField("k3_idePokok");
                    setAnswers((p: any) => ({ ...p, kuadran3: { ...p.kuadran3, idePokok: e.target.value } }));
                  }}
                />
                {flaggedFieldKeys.k3_idePokok && (
                  <p className="text-xs font-bold text-rose-700 flex items-start gap-1.5 mt-1.5">
                    <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                    <span>Tulis ulang dengan kalimatmu sendiri ya.</span>
                  </p>
                )}
            </div>
            <div className="flex flex-col">
               <div className="bg-orange-100 p-3 rounded-t-xl border-x border-t border-orange-200 text-center font-bold text-orange-900 text-xs uppercase tracking-wide">Detail Pendukung</div>
               <textarea
                  id="asesmen-field-k3_detailPendukung"
                  {...getProtectedInputProps("Kuadran 3 · Detail Pendukung", handleBlockedInput)}
                  className={`w-full flex-1 border-x border-b rounded-b-xl p-4 text-sm font-medium outline-none focus:ring-1 h-32 resize-none transition-all shadow-sm ${
                    flaggedFieldKeys.k3_detailPendukung
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500"
                      : "border-orange-200 bg-white focus:border-orange-500 focus:ring-orange-500"
                  }`}
                  placeholder="..."
                  value={answers.kuadran3?.detailPendukung || ""}
                  onChange={e => {
                    clearFlaggedField("k3_detailPendukung");
                    setAnswers((p: any) => ({ ...p, kuadran3: { ...p.kuadran3, detailPendukung: e.target.value } }));
                  }}
                />
                {flaggedFieldKeys.k3_detailPendukung && (
                  <p className="text-xs font-bold text-rose-700 flex items-start gap-1.5 mt-1.5">
                    <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                    <span>Tulis ulang dengan kalimatmu sendiri ya.</span>
                  </p>
                )}
            </div>
            <div className="flex flex-col">
               <div className="bg-orange-100 p-3 rounded-t-xl border-x border-t border-orange-200 text-center font-bold text-orange-900 text-xs uppercase tracking-wide">Kesimpulan</div>
               <textarea
                  id="asesmen-field-k3_kesimpulan"
                  {...getProtectedInputProps("Kuadran 3 · Kesimpulan", handleBlockedInput)}
                  className={`w-full flex-1 border-x border-b rounded-b-xl p-4 text-sm font-medium outline-none focus:ring-1 h-32 resize-none transition-all shadow-sm ${
                    flaggedFieldKeys.k3_kesimpulan
                      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500"
                      : "border-orange-200 bg-white focus:border-orange-500 focus:ring-orange-500"
                  }`}
                  placeholder="..."
                  value={answers.kuadran3?.kesimpulan || ""}
                  onChange={e => {
                    clearFlaggedField("k3_kesimpulan");
                    setAnswers((p: any) => ({ ...p, kuadran3: { ...p.kuadran3, kesimpulan: e.target.value } }));
                  }}
                />
                {flaggedFieldKeys.k3_kesimpulan && (
                  <p className="text-xs font-bold text-rose-700 flex items-start gap-1.5 mt-1.5">
                    <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                    <span>Tulis ulang dengan kalimatmu sendiri ya.</span>
                  </p>
                )}
            </div>
          </div>
        </div>

        {/* Kuadran 4 */}
        <div className="bg-purple-50 border-2 border-purple-200 rounded-3xl p-6 flex flex-col gap-4">
          <div className="flex justify-between items-start">
            <span className="px-2 py-1 bg-purple-600 text-white text-[10px] font-bold rounded uppercase">Kuadran 4</span>
            <span className="text-purple-600 font-bold text-xs uppercase">Kosakata & Konteks</span>
          </div>
          
          <p className="text-sm font-medium text-slate-600 mb-2">Tuliskan makna kata yang digarisbawahi berdasarkan konteks kalimat!</p>
          
          <div className="flex flex-col gap-5 bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
            {safeKuadran4.map((item: any, i: number) => {
              const fieldKey = `k4_${i}`;
              const fieldFlag = flaggedFieldKeys[fieldKey];
              return (
              <div key={i} className="flex flex-col gap-2">
                <p
                  {...getProtectedPassageProps(handlePassageCopyAttempt)}
                  className="text-slate-800 text-sm font-bold select-none"
                >
                  {i+1}. {renderUnderlinedText(item?.kalimat || "")}
                </p>
                <div className={`flex items-center gap-3 pl-4 p-3 rounded-xl border mt-1 ${
                  fieldFlag ? "bg-rose-50/40 border-rose-300" : "bg-slate-50 border-slate-100"
                }`}>
                  <span className="text-purple-400 font-bold">→</span>
                  <span className="text-slate-600 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Makna kata <span className="text-purple-700">"{item?.kata || ""}"</span>:</span>
                  <input
                    id={`asesmen-field-${fieldKey}`}
                    type="text"
                    {...getProtectedInputProps(
                      item?.kata ? `Kuadran 4 · Makna Kata "${item.kata}"` : `Kuadran 4 · Soal ${i + 1}`,
                      handleBlockedInput
                    )}
                    className={`flex-1 bg-white border rounded-lg p-2 text-sm font-medium outline-none transition-colors ${
                      fieldFlag
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-200 focus:border-purple-500"
                    }`}
                    value={answers.kuadran4?.[i] || ""}
                    onChange={e => {
                      clearFlaggedField(fieldKey);
                      setAnswers((p: any) => ({ ...p, kuadran4: { ...p.kuadran4, [i]: e.target.value } }));
                    }}
                  />
                </div>
                {fieldFlag && (
                  <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5 pl-4">
                    <ShieldAlert size={13} className="shrink-0" />
                    <span>Jangan menyalin kalimat soal, tuliskan arti katanya dengan kalimatmu sendiri ya.</span>
                  </p>
                )}
              </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-8 mb-8">
        <button
          onClick={handleSubmitClick}
          disabled={submitting}
          className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl text-base uppercase tracking-widest transition-all shadow-md hover:shadow-lg active:scale-[0.98]"
        >
          {submitting ? "Mengirim Jawaban..." : "Serahkan Kepada Guru"}
        </button>
      </div>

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

      {/* Confirmation Modal */}
      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">{confirmModal.title}</h3>
            <p className="text-gray-600 mb-6 whitespace-pre-line text-sm">
              {confirmModal.message}
            </p>
            <div className="flex justify-end space-x-3">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                onClick={confirmModal.action}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${confirmModal.confirmStyle}`}
              >
                {confirmModal.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

    </SiswaLayout>
  );
}
