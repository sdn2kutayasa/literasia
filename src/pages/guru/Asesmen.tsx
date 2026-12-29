import GuruLayout from "../../components/GuruLayout";
import PdfAssessmentBuilder, {
  PdfPublishPayload,
} from "../../components/PdfAssessmentBuilder";
import IllustrationZoomViewer from "../../components/IllustrationZoomViewer";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  collection,
  query,
  where,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  setDoc,
  deleteDoc,
  getDocs,
  limit,
} from "../../lib/sheetsDb";
import { db } from "../../firebase";
import { getAssessmentTypeLabel } from "../../lib/assessmentTypes";
import { isVariedK1Content } from "../../lib/latihanMandiri";
import { compressImageFileToDataUrl } from "../../lib/imageUpload";
import {
  formatFirestoreErrorForUser,
  getCachedAssessmentMedia,
  setCachedAssessmentMedia,
} from "../../lib/firestoreCache";
import {
  Loader2,
  Play,
  RotateCcw,
  FileText,
  ExternalLink,
  CheckCircle,
  AlertCircle,
  X,
  Upload,
  Trash2,
  Check,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

type AssessmentBuilderTab = "reading" | "reading_pdf" | "freewriting";

const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateSixCharToken(): string {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
  }
  return out;
}

function isReadingContentComplete(content: any): boolean {
  if (!content || typeof content !== "object") return false;
  if (typeof content.bacaan !== "string" || content.bacaan.trim().length < 40) {
    return false;
  }

  if (isVariedK1Content(content.kuadran1)) {
    const k1 = content.kuadran1;
    if (
      k1.pg.length < 2 ||
      k1.pgk.length < 2 ||
      k1.bs.length < 2 ||
      k1.jodohkan.length < 2
    ) {
      return false;
    }
    for (const q of k1.pg) {
      if (!q || !q.pertanyaan || !Array.isArray(q.opsi) || q.opsi.length < 5) {
        return false;
      }
    }
    for (const q of k1.pgk) {
      if (
        !q ||
        !q.pertanyaan ||
        !Array.isArray(q.opsi) ||
        q.opsi.length < 5 ||
        !Array.isArray(q.kunciIndices) ||
        q.kunciIndices.length < 3
      ) {
        return false;
      }
    }
    for (const q of k1.bs) {
      if (!q || !Array.isArray(q.pernyataan) || q.pernyataan.length < 3) {
        return false;
      }
    }
    for (const q of k1.jodohkan) {
      if (
        !q ||
        !Array.isArray(q.kiri) ||
        q.kiri.length < 4 ||
        !Array.isArray(q.kanan) ||
        q.kanan.length < 4
      ) {
        return false;
      }
    }
  } else if (Array.isArray(content.kuadran1) && content.kuadran1.length > 0) {
    for (const q of content.kuadran1) {
      if (
        !q ||
        typeof q.pertanyaan !== "string" ||
        q.pertanyaan.trim().length < 5 ||
        !Array.isArray(q.opsi) ||
        q.opsi.length < 2
      ) {
        return false;
      }
    }
  } else {
    return false;
  }

  const k2 = content.kuadran2;
  if (
    !k2 ||
    typeof k2.paragrafTambahan !== "string" ||
    k2.paragrafTambahan.trim().length < 15 ||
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
  for (const item of content.kuadran4) {
    if (
      !item ||
      typeof item.kalimat !== "string" ||
      item.kalimat.trim().length < 8 ||
      typeof item.kata !== "string" ||
      item.kata.trim().length < 2
    ) {
      return false;
    }
  }
  return true;
}

type StudentProgressStatus = "submitted" | "in-progress" | "not-started";

interface StudentProgressRow {
  key: string;
  studentId: string;
  studentName: string;
  studentClass: string;
  status: StudentProgressStatus;
}

export default function GuruAsesmen({ user }: { user: any }) {
  const [topic, setTopic] = useState("");
  const [generating, setGenerating] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingCaption, setSavingCaption] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [captionInput, setCaptionInput] = useState("");
  const [uploadedMediaUrl, setUploadedMediaUrl] = useState("");
  const [showPassagePreview, setShowPassagePreview] = useState(true);
  const [activeSession, setActiveSession] = useState<any>(null);
  const [responses, setResponses] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [progressFilter, setProgressFilter] = useState<
    "all" | StudentProgressStatus
  >("all");
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const [assessmentType, setAssessmentType] =
    useState<AssessmentBuilderTab>("reading");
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

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  useEffect(() => {
    if (!user?.uid) return;
    let unsubResponses: (() => void) | null = null;

    const q = query(
      collection(db, "assessments"),
      where("teacherId", "==", user.uid),
      where("isActive", "==", true),
      limit(5)
    );
    const unsub = onSnapshot(q, (snap) => {
      if (unsubResponses) {
        unsubResponses();
        unsubResponses = null;
      }

      if (!snap.empty) {
        const sessionDoc = snap.docs[0];
        setActiveSession({ id: sessionDoc.id, ...sessionDoc.data() });

        const respQ = query(
          collection(db, "assessment_responses"),
          where("assessmentId", "==", sessionDoc.id),
          limit(200)
        );
        unsubResponses = onSnapshot(respQ, (respSnap) => {
          setResponses(
            respSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
          );
        });
      } else {
        setActiveSession(null);
        setResponses([]);
      }
    });

    return () => {
      unsub();
      if (unsubResponses) unsubResponses();
    };
  }, [user?.uid]);

  // One-time student roster read (no persistent real-time listener needed)
  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;
    const studentsQ = query(
      collection(db, "students"),
      where("teacherId", "==", user.uid),
      limit(300)
    );
    void getDocs(studentsQ)
      .then((snap) => {
        if (!cancelled) {
          setStudents(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        }
      })
      .catch((err) => {
        console.error("Gagal memuat daftar siswa:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const activeSessionId = activeSession?.id || "";
  const activeIllustrationCaption = activeSession?.content?.ilustrasiCaption || "";
  const activeHasMedia = Boolean(activeSession?.content?.hasMediaIllustration);
  const activeMediaUpdatedAt = activeSession?.content?.ilustrasiUpdatedAt || "";

  useEffect(() => {
    setCaptionInput(activeIllustrationCaption);
  }, [activeSessionId, activeIllustrationCaption]);

  useEffect(() => {
    if (!activeSessionId || !activeHasMedia) {
      setUploadedMediaUrl("");
      return;
    }
    let cancelled = false;
    void getCachedAssessmentMedia(activeSessionId, activeMediaUpdatedAt)
      .then((media) => {
        if (!cancelled) {
          setUploadedMediaUrl(media?.imageUrl || "");
        }
      })
      .catch((err) => {
        console.warn("Gagal memuat gambar ilustrasi dari assessment_media:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, activeHasMedia, activeMediaUpdatedAt]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      const cls = String(s.className || "").trim();
      if (cls) set.add(cls);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const progressRows = useMemo<StudentProgressRow[]>(() => {
    const responseByStudentId = new Map<string, any>();
    responses.forEach((resp) => {
      const sid = String(resp.studentId || "");
      if (!sid) return;
      const existing = responseByStudentId.get(sid);
      if (!existing || (existing.status !== "submitted" && resp.status === "submitted")) {
        responseByStudentId.set(sid, resp);
      }
    });

    const rows: StudentProgressRow[] = [];
    const seenIds = new Set<string>();

    students.forEach((st) => {
      const sid = String(st.id);
      seenIds.add(sid);
      const resp = responseByStudentId.get(sid);
      const status: StudentProgressStatus = resp
        ? resp.status === "submitted"
          ? "submitted"
          : "in-progress"
        : "not-started";
      rows.push({
        key: sid,
        studentId: sid,
        studentName: String(st.name || resp?.studentName || "Siswa"),
        studentClass: String(st.className || ""),
        status,
      });
    });

    // Include any responses from students no longer in roster
    responseByStudentId.forEach((resp, sid) => {
      if (seenIds.has(sid)) return;
      rows.push({
        key: resp.id || sid,
        studentId: sid,
        studentName: String(resp.studentName || "Siswa"),
        studentClass: "",
        status: resp.status === "submitted" ? "submitted" : "in-progress",
      });
    });

    const statusOrder: Record<StudentProgressStatus, number> = {
      "in-progress": 0,
      submitted: 1,
      "not-started": 2,
    };

    return rows.sort((a, b) => {
      if (statusOrder[a.status] !== statusOrder[b.status]) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      return a.studentName.localeCompare(b.studentName, "id");
    });
  }, [students, responses]);

  const classFilteredRows = useMemo(() => {
    if (classFilter === "ALL") return progressRows;
    return progressRows.filter((r) => r.studentClass === classFilter);
  }, [progressRows, classFilter]);

  const progressCounts = useMemo(() => {
    let submitted = 0;
    let inProgress = 0;
    let notStarted = 0;
    classFilteredRows.forEach((r) => {
      if (r.status === "submitted") submitted += 1;
      else if (r.status === "in-progress") inProgress += 1;
      else notStarted += 1;
    });
    return {
      total: classFilteredRows.length,
      submitted,
      inProgress,
      notStarted,
    };
  }, [classFilteredRows]);

  const visibleProgressRows = useMemo(() => {
    if (progressFilter === "all") return classFilteredRows;
    return classFilteredRows.filter((r) => r.status === progressFilter);
  }, [classFilteredRows, progressFilter]);

  const closeExistingSessionsAndInProgress = async () => {
    // 1. Mark any existing active sessions for this teacher as inactive
    const activeQ = query(
      collection(db, "assessments"),
      where("teacherId", "==", user.uid),
      where("isActive", "==", true),
      limit(10)
    );
    const activeSnap = await getDocs(activeQ);
    for (const assessmentDoc of activeSnap.docs) {
      await updateDoc(doc(db, "assessments", assessmentDoc.id), {
        isActive: false,
      });
    }

    // 2. Check in-progress responses first; skip reading all historical assessments if none exist
    const inProgressSnap = await getDocs(
      query(
        collection(db, "assessment_responses"),
        where("status", "==", "in-progress"),
        limit(200)
      )
    );
    if (inProgressSnap.empty) return;

    const teacherAssessmentsSnap = await getDocs(
      query(
        collection(db, "assessments"),
        where("teacherId", "==", user.uid),
        limit(100)
      )
    );
    const teacherAssessmentIds = new Set(
      teacherAssessmentsSnap.docs.map((d) => d.id)
    );

    const teacherInProgress = inProgressSnap.docs.filter((d) =>
      teacherAssessmentIds.has(d.data().assessmentId)
    );

    for (const respDoc of teacherInProgress) {
      await updateDoc(doc(db, "assessment_responses", respDoc.id), {
        status: "submitted",
        submittedAt: new Date().toISOString(),
      });
    }
  };

  const handleResetClick = () => {
    setConfirmModal({
      isOpen: true,
      title: "Reset Semua Sesi Aktif?",
      message:
        "Apakah Anda yakin ingin mereset semua sesi aktif? Semua siswa yang sedang mengerjakan akan otomatis dipaksa selesai dan jawabannya disimpan.",
      confirmText: "Reset Sesi",
      confirmStyle: "bg-rose-600 hover:bg-rose-700 text-white",
      action: async () => {
        setConfirmModal(null);
        setGenerating(true);
        try {
          await closeExistingSessionsAndInProgress();
          showNotice(
            "success",
            "Semua sesi aktif berhasil direset dan ditutup. Sesi pengerjaan siswa yang menggantung telah diselesaikan."
          );
        } catch (e: any) {
          console.error(e);
          showNotice("error", "Gagal melakukan reset sesi: " + e.message);
        } finally {
          setGenerating(false);
        }
      },
    });
  };

  const generateReadingAssessmentContent = async (topicText: string) => {
    const res = await fetch("/api/generate-assessment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: topicText }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        payload?.error || "Gagal menyusun bacaan dan soal asesmen dengan Gemini."
      );
    }
    if (!isReadingContentComplete(payload)) {
      throw new Error(
        "Soal yang dihasilkan Gemini belum lengkap. Silakan klik Mulai Sesi Asesmen sekali lagi."
      );
    }
    return payload;
  };

  const startNewSession = async () => {
    if (!topic.trim()) {
      showNotice("error", "Silakan masukkan topik teks bacaan terlebih dahulu.");
      return;
    }
    setGenerating(true);
    try {
      await closeExistingSessionsAndInProgress();

      let content: any;
      if (assessmentType === "freewriting") {
        const res = await fetch("/api/generate-vocabulary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic: topic.trim() }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload?.error || "Gagal generate kosa kata");
        if (!Array.isArray(payload?.kosaKata) || payload.kosaKata.length < 5) {
          throw new Error("Daftar kosa kata yang dihasilkan belum lengkap. Silakan coba lagi.");
        }
        content = payload;
      } else {
        content = await generateReadingAssessmentContent(topic.trim());
      }

      const token = generateSixCharToken();

      await addDoc(collection(db, "assessments"), {
        teacherId: user.uid,
        topic: topic.trim(),
        token,
        content,
        type: assessmentType,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
      setTopic("");
      setShowPassagePreview(true);
      showNotice(
        "success",
        assessmentType === "reading"
          ? `Sesi asesmen dibuka (Token: ${token}). Silakan upload gambar ilustrasi bacaan pada kolom di bawah jika diperlukan.`
          : `Sesi asesmen berhasil dibuka dengan token ${token}.`
      );
    } catch (e: any) {
      console.error(e);
      showNotice("error", "Terjadi kesalahan saat memulai sesi: " + e.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleRepairActiveSession = async () => {
    if (!activeSession || activeSession.type === "freewriting") return;
    setGenerating(true);
    try {
      const payload = await generateReadingAssessmentContent(
        activeSession.topic || "Literasi SD"
      );
      const preservedImage =
        activeSession.content?.hasMediaIllustration ||
        activeSession.content?.ilustrasiImageUrl
          ? {
              ...(activeSession.content?.hasMediaIllustration
                ? {
                    hasMediaIllustration: true,
                    ilustrasiUpdatedAt:
                      activeSession.content.ilustrasiUpdatedAt || "",
                  }
                : {
                    ilustrasiImageUrl: activeSession.content.ilustrasiImageUrl,
                  }),
              ilustrasiCaption: activeSession.content.ilustrasiCaption || "",
              ilustrasiAlt:
                activeSession.content.ilustrasiAlt ||
                payload.judul ||
                activeSession.topic ||
                "Ilustrasi bacaan",
            }
          : {};
      await updateDoc(doc(db, "assessments", activeSession.id), {
        content: {
          ...payload,
          ...preservedImage,
        },
      });
      showNotice(
        "success",
        `Bacaan dan soal untuk token ${activeSession.token} berhasil diperbaiki! Siswa kini bisa langsung memasukkan token tersebut.`
      );
    } catch (e: any) {
      console.error(e);
      showNotice(
        "error",
        formatFirestoreErrorForUser(e, "Gagal memperbaiki soal sesi aktif.")
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleImageFileSelected = async (file: File | null | undefined) => {
    if (!file || !activeSession?.id || !activeSession?.content || !user?.uid) return;
    setUploadingImage(true);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      const updatedAt = new Date().toISOString();
      const caption =
        captionInput.trim() || activeSession.content?.ilustrasiCaption || "";
      const alt =
        activeSession.content?.judul ||
        activeSession.topic ||
        "Ilustrasi bacaan";

      // Store heavy base64 image in isolated collection so listing assessments stays tiny
      await setDoc(doc(db, "assessment_media", activeSession.id), {
        assessmentId: activeSession.id,
        teacherId: user.uid,
        imageUrl: compressed.dataUrl,
        caption,
        alt,
        updatedAt,
      });

      setCachedAssessmentMedia(
        activeSession.id,
        {
          assessmentId: activeSession.id,
          teacherId: user.uid,
          imageUrl: compressed.dataUrl,
          caption,
          alt,
          updatedAt,
        },
        updatedAt
      );
      setUploadedMediaUrl(compressed.dataUrl);

      await updateDoc(doc(db, "assessments", activeSession.id), {
        content: {
          ...activeSession.content,
          hasMediaIllustration: true,
          ilustrasiUpdatedAt: updatedAt,
          ilustrasiImageUrl: "",
          ilustrasiSvg: "",
          ilustrasiCaption: caption,
          ilustrasiAlt: alt,
        },
      });
      showNotice(
        "success",
        `Gambar ilustrasi berhasil diupload (${compressed.sizeKb} KB) dan langsung tampil di atas bacaan siswa.`
      );
    } catch (e: any) {
      console.error(e);
      showNotice(
        "error",
        formatFirestoreErrorForUser(e, "Gagal mengupload gambar ilustrasi bacaan.")
      );
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleSaveCaption = async () => {
    if (!activeSession?.id || !activeSession?.content) return;
    setSavingCaption(true);
    try {
      await updateDoc(doc(db, "assessments", activeSession.id), {
        content: {
          ...activeSession.content,
          ilustrasiCaption: captionInput.trim(),
        },
      });
      showNotice("success", "Keterangan gambar berhasil disimpan.");
    } catch (e: any) {
      console.error(e);
      showNotice(
        "error",
        formatFirestoreErrorForUser(e, "Gagal menyimpan keterangan gambar.")
      );
    } finally {
      setSavingCaption(false);
    }
  };

  const handleRemoveImage = async () => {
    if (!activeSession?.id || !activeSession?.content) return;
    setUploadingImage(true);
    try {
      await deleteDoc(doc(db, "assessment_media", activeSession.id)).catch(
        () => {}
      );
      setCachedAssessmentMedia(activeSession.id, null);
      setUploadedMediaUrl("");

      await updateDoc(doc(db, "assessments", activeSession.id), {
        content: {
          ...activeSession.content,
          hasMediaIllustration: false,
          ilustrasiUpdatedAt: "",
          ilustrasiImageUrl: "",
          ilustrasiSvg: "",
          ilustrasiCaption: "",
          ilustrasiAlt: "",
        },
      });
      setCaptionInput("");
      showNotice("success", "Gambar ilustrasi berhasil dihapus dari bacaan.");
    } catch (e: any) {
      console.error(e);
      showNotice(
        "error",
        formatFirestoreErrorForUser(e, "Gagal menghapus gambar ilustrasi.")
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handlePublishPdfSession = async (payload: PdfPublishPayload) => {
    await closeExistingSessionsAndInProgress();
    const token = generateSixCharToken();

    await addDoc(collection(db, "assessments"), {
      teacherId: user.uid,
      topic: payload.topic,
      token,
      content: payload.content,
      type: "reading_pdf",
      sourcePdf: payload.sourcePdf,
      isActive: true,
      createdAt: new Date().toISOString(),
    });

    const sourceLabel =
      payload.sourcePdf.sourceKind === "camera" ? "Foto kamera" : "PDF";
    showNotice(
      "success",
      `${sourceLabel} berhasil disimpan ke Google Drive dan sesi dibuka dengan token ${token}.`
    );
  };

  const handleEndClick = () => {
    if (!activeSession) return;
    const inProgress = responses.filter((r) => r.status === "in-progress");

    let message = "Apakah Anda yakin ingin menutup sesi ini?";
    if (inProgress.length > 0) {
      message = `Ada ${inProgress.length} siswa yang masih mengerjakan (${inProgress
        .map((r) => r.studentName)
        .join(
          ", "
        )}).\n\nApakah Anda yakin ingin menutup sesi? Siswa ini tidak akan bisa mengirimkan jawabannya setelah sesi ditutup. Gunakan "Reset Sesi" jika Anda ingin otomatis menyimpan jawaban mereka.`;
    }

    setConfirmModal({
      isOpen: true,
      title: "Tutup Sesi Aktif?",
      message,
      confirmText: "Tutup Sesi",
      confirmStyle: "bg-red-600 hover:bg-red-700 text-white",
      action: async () => {
        setConfirmModal(null);
        await updateDoc(doc(db, "assessments", activeSession.id), {
          isActive: false,
        });
        showNotice("success", "Sesi aktif berhasil ditutup.");
      },
    });
  };

  return (
    <GuruLayout user={user}>
      <div className="flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold text-slate-800">
            Asesmen Kognitif Literasi
          </h1>
          <p className="text-sm text-slate-500 font-medium">
            Kelola sesi asesmen membaca, membaca berbasis dokumen PDF atau
            kamera (Gemini Vision), dan menulis bebas.
          </p>
        </header>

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
              type="button"
              onClick={() => setNotice(null)}
              className="p-1 hover:bg-black/5 rounded-lg"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {!activeSession ? (
          <div className="flex flex-col gap-6">
            {/* 3-Tab Assessment Type Switcher */}
            <div className="bg-slate-100 p-1.5 rounded-2xl inline-flex flex-wrap sm:flex-nowrap gap-1 self-start border border-slate-200/70">
              <button
                type="button"
                onClick={() => setAssessmentType("reading")}
                className={`px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  assessmentType === "reading"
                    ? "bg-white text-blue-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Membaca & Menjawab
              </button>
              <button
                type="button"
                onClick={() => setAssessmentType("reading_pdf")}
                className={`px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  assessmentType === "reading_pdf"
                    ? "bg-white text-blue-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileText size={15} />
                <span>Membaca & Menjawab (PDF / Kamera)</span>
              </button>
              <button
                type="button"
                onClick={() => setAssessmentType("freewriting")}
                className={`px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  assessmentType === "freewriting"
                    ? "bg-white text-blue-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Menulis Bebas
              </button>
            </div>

            {assessmentType === "reading_pdf" ? (
              <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 md:p-8 flex flex-col gap-6">
                <PdfAssessmentBuilder
                  onPublish={handlePublishPdfSession}
                  onError={(msg) => showNotice("error", msg)}
                  onSuccess={(msg) => showNotice("success", msg)}
                  disabled={generating}
                />

                <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-400 font-medium leading-normal max-w-xl">
                    Jika masih ada sesi lama atau pengerjaan murid yang
                    menggantung, Anda dapat mereset semua sesi aktif sebelum
                    memulai sesi baru.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetClick}
                    disabled={generating}
                    className="flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 px-4 py-2.5 rounded-xl transition-all font-bold text-xs whitespace-nowrap shrink-0"
                  >
                    <RotateCcw size={14} />
                    <span>Reset Semua Sesi Aktif Guru</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-8 max-w-xl flex flex-col gap-6">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-800 mb-2">
                    Mulai Sesi Baru (
                    {assessmentType === "reading" ? "Membaca" : "Menulis"})
                  </h2>
                  <p className="text-sm text-slate-500 font-medium leading-relaxed">
                    {assessmentType === "reading"
                      ? "Gemini akan menyusun teks bacaan sesuai topik beserta soal 4 kuadran lengkap (Kuadran 1 berisi 8 soal bervariasi: 2 PG, 2 PG Kompleks, 2 Benar/Salah, 2 Menjodohkan). Setelah bacaan jadi, Anda dapat langsung mengupload gambar pendukung tepat di atas bacaan."
                      : "Generate 15 kosa kata acak menggunakan Gemini AI berdasarkan topik yang Anda tentukan untuk asesmen menulis bebas."}
                  </p>
                </div>

                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Topik{" "}
                      {assessmentType === "reading" ? "Bacaan" : "Kosa Kata"}
                    </label>
                    <input
                      type="text"
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 text-sm font-medium outline-none focus:border-blue-500 focus:bg-white transition-all"
                      placeholder={
                        assessmentType === "reading"
                          ? "Contoh: Hari Pertama Masuk Sekolah..."
                          : "Contoh: Lingkungan Hidup, Pahlawan..."
                      }
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={startNewSession}
                    disabled={generating || !topic.trim()}
                    className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white p-4 rounded-xl transition-colors font-bold text-sm mt-2 cursor-pointer"
                  >
                    {generating ? (
                      <Loader2 className="animate-spin" size={18} />
                    ) : (
                      <Play size={18} />
                    )}
                    <span>
                      {generating
                        ? assessmentType === "reading"
                          ? "Menyusun Bacaan & Soal..."
                          : "Membuat Koleksi Kosa Kata..."
                        : assessmentType === "reading"
                        ? "Mulai Sesi Asesmen"
                        : "Buat Koleksi Kosa Kata"}
                    </span>
                  </button>

                  <div className="border-t border-slate-100 pt-4 mt-2 flex flex-col gap-2">
                    <p className="text-[11px] text-slate-400 font-medium leading-normal">
                      Sesi baru tidak bisa dibuat jika masih ada murid yang
                      sedang mengerjakan. Jika ada sesi lama atau pengerjaan
                      murid yang menggantung, Anda dapat melakukan reset total
                      di bawah.
                    </p>
                    <button
                      type="button"
                      onClick={handleResetClick}
                      disabled={generating}
                      className="w-full flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-500 p-2.5 rounded-xl transition-all font-bold text-xs"
                    >
                      <RotateCcw size={14} />
                      <span>Reset Semua Sesi Aktif Guru</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-8 flex flex-col gap-6">
              <div className="bg-slate-900 rounded-3xl shadow-sm text-white p-8 flex flex-col items-center justify-center text-center relative overflow-hidden">
                <div className="absolute inset-0 bg-blue-600 opacity-20 blur-3xl rounded-full" />
                <p className="text-xs text-slate-400 font-semibold mb-2 z-10">
                  Token Aktif · {getAssessmentTypeLabel(activeSession.type)}
                </p>
                <h2 className="text-6xl font-mono font-bold tracking-widest text-blue-400 z-10 tabular-nums">
                  {activeSession.token}
                </h2>
                <p className="mt-4 text-sm text-slate-300 font-medium z-10">
                  Topik:{" "}
                  <span className="text-white font-bold">
                    {activeSession.topic}
                  </span>
                </p>

                {activeSession.sourcePdf?.driveWebViewLink && (
                  <div className="mt-3 z-10 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-300">
                    <span>
                      {activeSession.sourcePdf.sourceKind === "camera"
                        ? "Foto Kamera"
                        : "PDF"}
                      : {activeSession.sourcePdf.fileName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <a
                      href={activeSession.sourcePdf.driveWebViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-300 hover:text-sky-200 font-semibold inline-flex items-center gap-1 underline underline-offset-2"
                    >
                      <span>Buka di Google Drive</span>
                      <ExternalLink size={12} />
                    </a>
                    {Array.isArray(activeSession.sourcePdf.additionalDriveLinks) &&
                      activeSession.sourcePdf.additionalDriveLinks.map(
                        (extra: { name: string; webViewLink: string }, idx: number) => (
                          <span
                            key={extra.webViewLink || idx}
                            className="inline-flex items-center gap-2"
                          >
                            <span aria-hidden="true">·</span>
                            <a
                              href={extra.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sky-300 hover:text-sky-200 font-semibold inline-flex items-center gap-1 underline underline-offset-2"
                            >
                              <span>Foto {idx + 2}</span>
                              <ExternalLink size={11} />
                            </a>
                          </span>
                        )
                      )}
                  </div>
                )}

                {activeSession.type !== "freewriting" &&
                  !isReadingContentComplete(activeSession.content) && (
                    <div className="mt-5 z-10 w-full max-w-lg rounded-2xl bg-amber-500/15 border border-amber-400/50 p-4 text-left flex flex-col gap-3">
                      <div className="flex items-start gap-2.5 text-amber-200 text-xs leading-relaxed">
                        <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-300" />
                        <div>
                          <p className="font-bold text-amber-100">
                            Soal pada token ini terdeteksi belum lengkap
                          </p>
                          <p className="mt-0.5 text-amber-200/90">
                            Opsi pilihan ganda atau pertanyaan kuadran tidak terbentuk sempurna saat sesi dibuat sehingga soal tidak muncul di layar siswa. Klik tombol di bawah untuk memperbaiki soal dengan token yang sama.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleRepairActiveSession}
                        disabled={generating}
                        className="self-start inline-flex items-center gap-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer"
                      >
                        {generating ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <RotateCcw size={14} />
                        )}
                        <span>
                          {generating
                            ? "Membuat Ulang Soal..."
                            : "Perbaiki & Buat Ulang Soal Token Ini"}
                        </span>
                      </button>
                    </div>
                  )}

                <div className="flex flex-wrap gap-4 mt-8 z-10 justify-center">
                  <button
                    type="button"
                    onClick={handleEndClick}
                    className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-6 py-3 rounded-xl text-sm font-bold transition-colors"
                  >
                    Tutup Sesi
                  </button>
                  <button
                    type="button"
                    onClick={handleResetClick}
                    disabled={generating}
                    className="bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white px-6 py-3 rounded-xl text-sm font-bold transition-colors shadow-md shadow-rose-900/20"
                  >
                    Reset Sesi (Paksa Selesai)
                  </button>
                </div>
              </div>

              {/* Upload Gambar Ilustrasi & Pratinjau Bacaan untuk Guru */}
              {activeSession.type !== "freewriting" &&
                typeof activeSession.content?.bacaan === "string" &&
                activeSession.content.bacaan.trim().length > 0 && (
                  <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 flex flex-col gap-4">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) =>
                        handleImageFileSelected(e.target.files?.[0])
                      }
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-sky-700">
                          Gambar Ilustrasi &amp; Pratinjau Bacaan Siswa
                        </p>
                        <h3 className="font-display text-lg font-extrabold text-slate-900 mt-0.5">
                          {activeSession.content?.judul || activeSession.topic}
                        </h3>
                      </div>

                      {(uploadedMediaUrl ||
                        activeSession.content?.ilustrasiImageUrl ||
                        activeSession.content?.ilustrasiSvg) && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploadingImage || generating}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 hover:text-sky-800 disabled:opacity-50 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {uploadingImage ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Upload size={14} />
                            )}
                            <span>
                              {uploadingImage ? "Mengupload..." : "Ganti Gambar"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveImage}
                            disabled={uploadingImage || generating}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Trash2 size={14} />
                            <span>Hapus</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {uploadedMediaUrl ||
                    activeSession.content?.ilustrasiImageUrl ||
                    activeSession.content?.ilustrasiSvg ? (
                      <div className="flex flex-col gap-3">
                        <IllustrationZoomViewer
                          svg={activeSession.content?.ilustrasiSvg}
                          imageUrl={
                            uploadedMediaUrl ||
                            activeSession.content?.ilustrasiImageUrl
                          }
                          caption={activeSession.content?.ilustrasiCaption}
                          alt={activeSession.content?.ilustrasiAlt}
                          title={
                            activeSession.content?.judul || activeSession.topic
                          }
                          compact
                        />

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={captionInput}
                            onChange={(e) => setCaptionInput(e.target.value)}
                            placeholder="Tambahkan keterangan gambar singkat (opsional)..."
                            maxLength={140}
                            className="flex-1 border border-slate-200 bg-slate-50 focus:bg-white focus:border-sky-500 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 outline-none transition-colors"
                          />
                          <button
                            type="button"
                            onClick={handleSaveCaption}
                            disabled={
                              savingCaption ||
                              captionInput.trim() ===
                                (activeSession.content?.ilustrasiCaption || "")
                            }
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {savingCaption ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Check size={14} />
                            )}
                            <span>Simpan Keterangan</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDragOver(true);
                        }}
                        onDragLeave={() => setIsDragOver(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDragOver(false);
                          const droppedFile = e.dataTransfer.files?.[0];
                          if (droppedFile) {
                            handleImageFileSelected(droppedFile);
                          }
                        }}
                        className={`rounded-2xl border-2 border-dashed p-6 text-center flex flex-col items-center gap-3 transition-colors ${
                          isDragOver
                            ? "border-sky-500 bg-sky-50"
                            : "border-slate-300 bg-slate-50/80 hover:border-sky-400 hover:bg-sky-50/40"
                        }`}
                      >
                        <div className="w-11 h-11 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center">
                          {uploadingImage ? (
                            <Loader2 size={22} className="animate-spin" />
                          ) : (
                            <Upload size={22} />
                          )}
                        </div>
                        <div className="max-w-md space-y-1">
                          <p className="text-sm font-bold text-slate-800">
                            Upload Gambar Ilustrasi Bacaan
                          </p>
                          <p className="text-xs font-medium text-slate-500 leading-relaxed">
                            Pilih atau tarik gambar pendukung yang sesuai dengan
                            isi bacaan di bawah. Gambar akan langsung tampil
                            tepat di atas bacaan siswa dan mendukung zoom
                            in/out di HP &amp; tablet.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploadingImage || generating}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {uploadingImage ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Upload size={15} />
                          )}
                          <span>
                            {uploadingImage
                              ? "Mengupload & Mengoptimalkan..."
                              : "Pilih Gambar dari Perangkat"}
                          </span>
                        </button>
                        <p className="text-[11px] font-medium text-slate-400">
                          Format JPG, PNG, atau WEBP · Maks. 12 MB
                        </p>
                      </div>
                    )}

                    <div className="border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => setShowPassagePreview((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {showPassagePreview ? (
                          <ChevronUp size={15} />
                        ) : (
                          <ChevronDown size={15} />
                        )}
                        <span>
                          {showPassagePreview
                            ? "Sembunyikan Teks Bacaan"
                            : "Lihat Teks Bacaan Lengkap"}
                        </span>
                      </button>
                      {showPassagePreview && (
                        <div className="mt-3 text-sm text-slate-700 leading-relaxed space-y-3 bg-slate-50 rounded-2xl p-4 border border-slate-100">
                          {activeSession.content.bacaan
                            .split(/\n+/)
                            .filter(Boolean)
                            .map((para: string, idx: number) => (
                              <p key={idx}>{para}</p>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
            </div>

            <div className="md:col-span-4 bg-white rounded-3xl shadow-sm border border-slate-200 p-6 flex flex-col gap-4 max-h-[640px]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-800">Progres Siswa</h3>
                  <p className="text-[11px] font-medium text-slate-500">
                    Total {progressCounts.total} siswa terdaftar
                  </p>
                </div>
                {classOptions.length > 1 && (
                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    aria-label="Filter kelas"
                    className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-500"
                  >
                    <option value="ALL">Semua Kelas</option>
                    {classOptions.map((cls) => (
                      <option key={cls} value={cls}>
                        Kelas {cls}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* 3-Status Live Counters */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setProgressFilter((prev) =>
                      prev === "submitted" ? "all" : "submitted"
                    )
                  }
                  className={`rounded-xl p-2.5 text-left border transition-colors cursor-pointer ${
                    progressFilter === "submitted"
                      ? "bg-emerald-50 border-emerald-400"
                      : "bg-emerald-50/60 border-emerald-200/80 hover:border-emerald-300"
                  }`}
                >
                  <p className="text-[11px] font-bold text-emerald-700 leading-tight">
                    Selesai
                  </p>
                  <p className="text-xl font-extrabold text-emerald-900 tabular-nums mt-0.5">
                    {progressCounts.submitted}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setProgressFilter((prev) =>
                      prev === "in-progress" ? "all" : "in-progress"
                    )
                  }
                  className={`rounded-xl p-2.5 text-left border transition-colors cursor-pointer ${
                    progressFilter === "in-progress"
                      ? "bg-amber-50 border-amber-400"
                      : "bg-amber-50/60 border-amber-200/80 hover:border-amber-300"
                  }`}
                >
                  <p className="text-[11px] font-bold text-amber-700 leading-tight">
                    Sedang
                  </p>
                  <p className="text-xl font-extrabold text-amber-900 tabular-nums mt-0.5">
                    {progressCounts.inProgress}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setProgressFilter((prev) =>
                      prev === "not-started" ? "all" : "not-started"
                    )
                  }
                  className={`rounded-xl p-2.5 text-left border transition-colors cursor-pointer ${
                    progressFilter === "not-started"
                      ? "bg-rose-50 border-rose-400"
                      : "bg-slate-50 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <p className="text-[11px] font-bold text-rose-700 leading-tight">
                    Belum
                  </p>
                  <p className="text-xl font-extrabold text-rose-900 tabular-nums mt-0.5">
                    {progressCounts.notStarted}
                  </p>
                </button>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
                {(
                  [
                    { id: "all", label: `Semua (${progressCounts.total})` },
                    { id: "submitted", label: "Selesai" },
                    { id: "in-progress", label: "Sedang" },
                    { id: "not-started", label: "Belum" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProgressFilter(tab.id)}
                    className={`flex-1 py-1.5 px-2 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      progressFilter === tab.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 flex flex-col gap-2.5 overflow-y-auto pr-0.5">
                {visibleProgressRows.length === 0 ? (
                  <p className="text-slate-500 text-xs text-center font-medium py-8">
                    {progressCounts.total === 0
                      ? "Belum ada siswa terdaftar di akun guru."
                      : "Tidak ada siswa pada status ini."}
                  </p>
                ) : (
                  visibleProgressRows.map((row) => (
                    <div
                      key={row.key}
                      className={`p-3 rounded-xl flex items-center gap-3 border ${
                        row.status === "submitted"
                          ? "bg-emerald-50/40 border-emerald-100"
                          : row.status === "in-progress"
                          ? "bg-amber-50/50 border-amber-100"
                          : "bg-slate-50/70 border-slate-100"
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center font-bold text-xs uppercase ${
                          row.status === "submitted"
                            ? "bg-emerald-100 text-emerald-700"
                            : row.status === "in-progress"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {row.studentName.charAt(0)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-800 truncate">
                            {row.studentName}
                          </p>
                          {row.studentClass && (
                            <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                              Kls {row.studentClass}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[11px] font-semibold ${
                            row.status === "submitted"
                              ? "text-emerald-700"
                              : row.status === "in-progress"
                              ? "text-amber-700"
                              : "text-rose-600"
                          }`}
                        >
                          {row.status === "submitted"
                            ? "Selesai"
                            : row.status === "in-progress"
                            ? "Sedang Mengerjakan..."
                            : "Belum Mengerjakan"}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Confirmation Modal */}
        {confirmModal && confirmModal.isOpen && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-lg">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                {confirmModal.title}
              </h3>
              <p className="text-gray-600 mb-6 whitespace-pre-line text-sm">
                {confirmModal.message}
              </p>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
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
    </GuruLayout>
  );
}
