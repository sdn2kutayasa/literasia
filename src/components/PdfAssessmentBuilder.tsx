import React, { useState, useEffect, useRef } from "react";
import {
  Upload,
  FileText,
  Camera,
  Sparkles,
  ScanText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  ArrowLeft,
  ExternalLink,
  HardDrive,
  Plus,
  Trash2,
  BookOpen,
  PenTool,
  BrainCircuit,
  LayoutTemplate,
  MessageSquare,
  FolderOpen,
  Play,
  X,
} from "lucide-react";
import {
  connectGoogleDrive,
  getDriveAccessToken,
  clearDriveAccessToken,
  subscribeDriveAccessToken,
  isPopupDismissedError,
  getAuthErrorMessage,
} from "../firebase";
import {
  DriveAuthExpiredError,
  DrivePdfFile,
  LITERASIA_DRIVE_FOLDER,
  blobToBase64,
  downloadDrivePdfAsBase64,
  listTeacherDrivePdfs,
  uploadPdfToGoogleDrive,
  uploadImageToGoogleDrive,
} from "../lib/googleDrive";
import CameraCapturePanel, { CapturedCameraImage } from "./CameraCapturePanel";

export interface PdfAssessmentDraft {
  judul: string;
  bacaan: string;
  kuadran1: Array<{
    pertanyaan: string;
    opsi: string[];
    jawaban: string;
  }>;
  kuadran2: {
    paragrafTambahan: string;
    pertanyaan1: string;
    pertanyaan2: string;
  };
  kuadran4: Array<{
    kalimat: string;
    kata: string;
  }>;
}

export interface PdfPublishPayload {
  topic: string;
  content: {
    bacaan: string;
    kuadran1: PdfAssessmentDraft["kuadran1"];
    kuadran2: PdfAssessmentDraft["kuadran2"];
    kuadran4: PdfAssessmentDraft["kuadran4"];
  };
  sourcePdf: {
    sourceKind: "pdf" | "camera";
    fileName: string;
    fileSize: number;
    mode: "adapt" | "original";
    focusNote: string;
    driveFileId: string;
    driveWebViewLink: string;
    driveFolderName: string;
    savedAt: string;
    imageCount?: number;
    additionalDriveLinks?: Array<{ name: string; webViewLink: string }>;
  };
}

interface PdfAssessmentBuilderProps {
  onPublish: (payload: PdfPublishPayload) => Promise<void>;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  disabled?: boolean;
}

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function countWords(text: string): number {
  const trimmed = (text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function renderSentenceWithUnderline(sentence: string): React.ReactNode {
  const safe = sentence || "";
  const parts = safe.split(/(<u>.*?<\/u>)/gi);
  return parts.map((part, idx) => {
    const match = part.match(/^<u>(.*?)<\/u>$/i);
    if (match) {
      return (
        <span
          key={idx}
          className="underline decoration-2 decoration-purple-600 font-bold text-purple-900"
        >
          {match[1]}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function PdfAssessmentBuilder({
  onPublish,
  onError,
  onSuccess,
  disabled = false,
}: PdfAssessmentBuilderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Source selector: PDF file OR Camera Capture (Gemini Vision)
  const [sourceKind, setSourceKind] = useState<"pdf" | "camera">("pdf");

  // Google Drive auth state (in-memory token only)
  const [driveToken, setDriveToken] = useState<string | null>(() =>
    getDriveAccessToken()
  );
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DrivePdfFile[]>([]);
  const [loadingDriveFiles, setLoadingDriveFiles] = useState(false);
  const [showDrivePicker, setShowDrivePicker] = useState(false);

  // PDF source state
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [selectedDriveFile, setSelectedDriveFile] =
    useState<DrivePdfFile | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string>("");
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [pdfFileSize, setPdfFileSize] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);

  // Camera + Gemini Vision source state
  const [cameraImages, setCameraImages] = useState<CapturedCameraImage[]>([]);
  const [savingCameraDriveId, setSavingCameraDriveId] = useState<string | null>(
    null
  );
  const [extractingVision, setExtractingVision] = useState(false);
  const [visionExtractedText, setVisionExtractedText] = useState<string>("");
  const [visionQualityNote, setVisionQualityNote] = useState<string>("");
  const [visionReady, setVisionReady] = useState(false);

  // Generation configuration
  const [pdfMode, setPdfMode] = useState<"adapt" | "original">("adapt");
  const [topicInput, setTopicInput] = useState("");
  const [focusNote, setFocusNote] = useState("");

  // Workflow stage
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState<string>("");
  const [draft, setDraft] = useState<PdfAssessmentDraft | null>(null);
  const [localNotice, setLocalNotice] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);

  useEffect(() => {
    const unsub = subscribeDriveAccessToken((token) => {
      setDriveToken(token);
    });
    return unsub;
  }, []);

  const handleConnectDrive = async (): Promise<string | null> => {
    setConnectingDrive(true);
    setLocalNotice(null);
    try {
      const { accessToken } = await connectGoogleDrive();
      setDriveToken(accessToken);
      onSuccess(
        `Google Drive berhasil terhubung. Berkas akan tersimpan di folder ${LITERASIA_DRIVE_FOLDER}.`
      );
      return accessToken;
    } catch (err: any) {
      if (isPopupDismissedError(err)) {
        const msg =
          "Jendela login Google Drive ditutup sebelum selesai. Klik tombol hubungkan lagi jika ingin melanjutkan.";
        setLocalNotice({ type: "info", text: msg });
        return null;
      }
      const msg =
        err?.code
          ? getAuthErrorMessage(err).message
          : err?.message ||
            "Gagal menghubungkan Google Drive. Pastikan pop-up diizinkan lalu coba lagi.";
      setLocalNotice({ type: "error", text: msg });
      onError(msg);
      return null;
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleLoadDriveFiles = async () => {
    let token = driveToken;
    if (!token) {
      token = await handleConnectDrive();
      if (!token) return;
    }
    setShowDrivePicker(true);
    setLoadingDriveFiles(true);
    setLocalNotice(null);
    try {
      const files = await listTeacherDrivePdfs(token);
      setDriveFiles(files);
    } catch (err: any) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalNotice({ type: "error", text: err.message });
      } else {
        setLocalNotice({
          type: "error",
          text: err?.message || "Gagal memuat file PDF dari Google Drive.",
        });
      }
    } finally {
      setLoadingDriveFiles(false);
    }
  };

  const handlePickDriveFile = async (file: DrivePdfFile) => {
    if (!driveToken) {
      setLocalNotice({
        type: "error",
        text: "Hubungkan Google Drive terlebih dahulu untuk membuka file ini.",
      });
      return;
    }
    setLoadingDriveFiles(true);
    setLocalNotice(null);
    try {
      const { base64, size } = await downloadDrivePdfAsBase64(
        driveToken,
        file.id
      );
      if (size > MAX_PDF_BYTES) {
        setLocalNotice({
          type: "error",
          text: "Ukuran file PDF melebihi batas maksimal 15 MB.",
        });
        return;
      }
      setLocalFile(null);
      setSelectedDriveFile(file);
      setPdfBase64(base64);
      setPdfFileName(file.name);
      setPdfFileSize(size || Number(file.size || 0));
      setShowDrivePicker(false);
      if (!topicInput.trim()) {
        setTopicInput(file.name.replace(/\.pdf$/i, ""));
      }
    } catch (err: any) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
      }
      setLocalNotice({
        type: "error",
        text: err?.message || "Gagal mengunduh PDF dari Google Drive.",
      });
    } finally {
      setLoadingDriveFiles(false);
    }
  };

  const processLocalPdf = async (file: File) => {
    setLocalNotice(null);
    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setLocalNotice({
        type: "error",
        text: "Format file tidak didukung. Silakan pilih dokumen berformat PDF (.pdf).",
      });
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setLocalNotice({
        type: "error",
        text: `Ukuran file terlalu besar (${formatBytes(file.size)}). Batas maksimal adalah 15 MB.`,
      });
      return;
    }

    try {
      const base64 = await blobToBase64(file);
      setLocalFile(file);
      setSelectedDriveFile(null);
      setPdfBase64(base64);
      setPdfFileName(file.name);
      setPdfFileSize(file.size);
      if (!topicInput.trim()) {
        setTopicInput(file.name.replace(/\.pdf$/i, ""));
      }
    } catch (err: any) {
      setLocalNotice({
        type: "error",
        text: err?.message || "Gagal membaca file PDF yang dipilih.",
      });
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      processLocalPdf(f);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      processLocalPdf(f);
    }
  };

  const clearSelectedFile = () => {
    setLocalFile(null);
    setSelectedDriveFile(null);
    setPdfBase64("");
    setPdfFileName("");
    setPdfFileSize(0);
    setDraft(null);
    setLocalNotice(null);
  };

  // Camera handlers
  const handleAddCameraImage = (img: CapturedCameraImage) => {
    setCameraImages((prev) => [...prev, img]);
  };

  const handleRemoveCameraImage = (id: string) => {
    setCameraImages((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveSingleImageToDrive = async (img: CapturedCameraImage) => {
    setSavingCameraDriveId(img.id);
    setLocalNotice(null);
    try {
      let token = driveToken;
      if (!token) {
        token = await handleConnectDrive();
        if (!token) return;
      }

      const uploaded = await uploadImageToGoogleDrive(
        token,
        img.blob,
        img.fileName
      );
      setCameraImages((prev) =>
        prev.map((item) =>
          item.id === img.id ? { ...item, driveFile: uploaded } : item
        )
      );
      onSuccess(
        `Gambar "${uploaded.name}" berhasil disimpan ke Google Drive (${LITERASIA_DRIVE_FOLDER}).`
      );
    } catch (err: any) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
      }
      const msg = err?.message || "Gagal menyimpan gambar ke Google Drive.";
      setLocalNotice({ type: "error", text: msg });
      onError(msg);
    } finally {
      setSavingCameraDriveId(null);
    }
  };

  // Step A for Camera: Extract text using Gemini Vision so teacher can verify & edit first
  const handleExtractVisionText = async () => {
    if (cameraImages.length === 0) {
      setLocalNotice({
        type: "error",
        text: "Ambil atau pilih minimal 1 foto bacaan terlebih dahulu.",
      });
      return;
    }

    setExtractingVision(true);
    setLocalNotice(null);
    try {
      const res = await fetch("/api/extract-text-from-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: cameraImages.map((img) => ({
            base64: img.base64,
            mimeType: img.mimeType,
          })),
          focusNote: focusNote.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data?.error || "Gagal membaca teks dari gambar dengan Gemini Vision."
        );
      }

      const extracted = String(data.teksHasilBaca || "").trim();
      setVisionExtractedText(extracted);
      setVisionQualityNote(String(data.catatanKualitas || ""));
      setVisionReady(true);
      setPdfMode("original"); // Default to preserving teacher-verified Vision text
      if (!topicInput.trim() && data.judul) {
        setTopicInput(String(data.judul).trim());
      }
      onSuccess(
        "Gemini Vision selesai membaca gambar. Silakan cek dan perbaiki teks hasil konversi sebelum menyusun 4 kuadran."
      );
    } catch (err: any) {
      const msg =
        err?.message || "Terjadi kesalahan saat membaca gambar dengan Gemini Vision.";
      setLocalNotice({ type: "error", text: msg });
      onError(msg);
    } finally {
      setExtractingVision(false);
    }
  };

  // Normalize API response into editable 4-quadrant draft
  const applyDraftFromResponse = (data: any, fallbackTitle: string) => {
    const normalizedK1 = Array.isArray(data.kuadran1)
      ? data.kuadran1.map((item: any) => {
          const opsi =
            Array.isArray(item?.opsi) && item.opsi.length > 0
              ? item.opsi.map((o: any) => String(o ?? ""))
              : ["A. ", "B. ", "C. ", "D. "];
          const jawaban =
            typeof item?.jawaban === "string" && item.jawaban.trim()
              ? item.jawaban
              : opsi[0];
          return {
            pertanyaan: String(item?.pertanyaan ?? ""),
            opsi,
            jawaban,
          };
        })
      : [];

    const normalizedK4 = Array.isArray(data.kuadran4)
      ? data.kuadran4.map((item: any) => ({
          kalimat: String(item?.kalimat ?? ""),
          kata: String(item?.kata ?? ""),
        }))
      : [];

    setDraft({
      judul:
        topicInput.trim() ||
        String(data.judul || "").trim() ||
        fallbackTitle,
      bacaan: String(data.bacaan || ""),
      kuadran1: normalizedK1,
      kuadran2: {
        paragrafTambahan: String(data?.kuadran2?.paragrafTambahan || ""),
        pertanyaan1: String(data?.kuadran2?.pertanyaan1 || ""),
        pertanyaan2: String(data?.kuadran2?.pertanyaan2 || ""),
      },
      kuadran4: normalizedK4,
    });

    onSuccess(
      `Berhasil menyusun draf 4 kuadran (${normalizedK1.length} soal pilihan ganda K1). Silakan tinjau atau edit sebelum menerbitkan token.`
    );
  };

  // Generate 4-quadrant draft (either from PDF or from teacher-verified Gemini Vision text)
  const handleGenerateDraft = async () => {
    if (sourceKind === "pdf") {
      if (!pdfBase64) {
        setLocalNotice({
          type: "error",
          text: "Silakan unggah atau pilih file PDF terlebih dahulu.",
        });
        return;
      }

      setGenerating(true);
      setLocalNotice(null);
      try {
        const res = await fetch("/api/generate-assessment-from-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pdfBase64,
            fileName: pdfFileName,
            mode: pdfMode,
            topic: topicInput.trim(),
            focusNote: focusNote.trim(),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data?.error || "Gagal menyusun soal 4 kuadran dari file PDF."
          );
        }

        applyDraftFromResponse(
          data,
          pdfFileName.replace(/\.pdf$/i, "") || "Asesmen Bacaan PDF"
        );
      } catch (err: any) {
        const msg =
          err?.message || "Terjadi kesalahan saat memproses PDF dengan Gemini.";
        setLocalNotice({ type: "error", text: msg });
        onError(msg);
      } finally {
        setGenerating(false);
      }
      return;
    }

    // Camera source -> generate 4 quadrants from teacher-verified Vision text
    if (!visionExtractedText.trim()) {
      setLocalNotice({
        type: "error",
        text: "Teks hasil pembacaan gambar belum tersedia atau kosong. Klik 'Baca Teks dengan Gemini Vision' terlebih dahulu.",
      });
      return;
    }

    setGenerating(true);
    setLocalNotice(null);
    try {
      const res = await fetch("/api/generate-assessment-from-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extractedText: visionExtractedText.trim(),
          mode: pdfMode,
          topic: topicInput.trim(),
          focusNote: focusNote.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data?.error ||
            "Gagal menyusun soal 4 kuadran dari teks hasil pembacaan kamera."
        );
      }

      applyDraftFromResponse(data, "Asesmen Bacaan Foto Kamera");
    } catch (err: any) {
      const msg =
        err?.message ||
        "Terjadi kesalahan saat menyusun 4 kuadran dengan Gemini.";
      setLocalNotice({ type: "error", text: msg });
      onError(msg);
    } finally {
      setGenerating(false);
    }
  };

  // Editor mutation helpers
  const updateK1Question = (idx: number, pertanyaan: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.kuadran1];
      next[idx] = { ...next[idx], pertanyaan };
      return { ...prev, kuadran1: next };
    });
  };

  const updateK1Option = (qIdx: number, optIdx: number, value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.kuadran1];
      const oldOpt = next[qIdx].opsi[optIdx];
      const newOpsi = [...next[qIdx].opsi];
      newOpsi[optIdx] = value;
      const newJawaban =
        next[qIdx].jawaban === oldOpt ? value : next[qIdx].jawaban;
      next[qIdx] = { ...next[qIdx], opsi: newOpsi, jawaban: newJawaban };
      return { ...prev, kuadran1: next };
    });
  };

  const updateK1Answer = (qIdx: number, jawaban: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.kuadran1];
      next[qIdx] = { ...next[qIdx], jawaban };
      return { ...prev, kuadran1: next };
    });
  };

  const addK1Question = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        kuadran1: [
          ...prev.kuadran1,
          {
            pertanyaan: "",
            opsi: ["A. ", "B. ", "C. ", "D. "],
            jawaban: "A. ",
          },
        ],
      };
    });
  };

  const removeK1Question = (idx: number) => {
    setDraft((prev) => {
      if (!prev || prev.kuadran1.length <= 1) return prev;
      return {
        ...prev,
        kuadran1: prev.kuadran1.filter((_, i) => i !== idx),
      };
    });
  };

  const updateK4Item = (
    idx: number,
    field: "kalimat" | "kata",
    value: string
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.kuadran4];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, kuadran4: next };
    });
  };

  const applyUnderlineToK4 = (idx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const item = prev.kuadran4[idx];
      const word = item.kata.trim();
      if (!word) return prev;
      const stripped = item.kalimat.replace(/<\/?u>/gi, "");
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(${escaped})`, "i");
      if (!regex.test(stripped)) return prev;
      const next = [...prev.kuadran4];
      next[idx] = {
        ...item,
        kalimat: stripped.replace(regex, "<u>$1</u>"),
      };
      return { ...prev, kuadran4: next };
    });
  };

  const handlePublishSession = async () => {
    if (!draft) return;

    if (!draft.judul.trim()) {
      setLocalNotice({
        type: "error",
        text: "Judul asesmen tidak boleh kosong.",
      });
      return;
    }
    if (!draft.bacaan.trim()) {
      setLocalNotice({
        type: "error",
        text: "Teks bacaan utama tidak boleh kosong.",
      });
      return;
    }
    if (draft.kuadran1.some((q) => !q.pertanyaan.trim())) {
      setLocalNotice({
        type: "error",
        text: "Masih ada pertanyaan Kuadran 1 yang kosong. Lengkapi atau hapus soal kosong sebelum menerbitkan.",
      });
      return;
    }

    setPublishing(true);
    setLocalNotice(null);

    try {
      if (sourceKind === "pdf") {
        let driveFileResult: DrivePdfFile | null = selectedDriveFile;

        if (localFile && !driveFileResult) {
          let token = driveToken;
          if (!token) {
            setPublishStatus("Menghubungkan akun Google Drive guru...");
            token = await handleConnectDrive();
            if (!token) {
              setPublishing(false);
              setPublishStatus("");
              return;
            }
          }

          setPublishStatus(
            `Menyimpan PDF ke Google Drive (${LITERASIA_DRIVE_FOLDER})...`
          );
          try {
            driveFileResult = await uploadPdfToGoogleDrive(
              token,
              localFile,
              draft.judul.trim()
            );
            setSelectedDriveFile(driveFileResult);
          } catch (err: any) {
            if (err instanceof DriveAuthExpiredError) {
              clearDriveAccessToken();
              setLocalNotice({
                type: "error",
                text: "Sesi Google Drive berakhir. Klik 'Hubungkan Google Drive' lalu tekan terbitkan kembali.",
              });
              setPublishing(false);
              setPublishStatus("");
              return;
            }
            throw err;
          }
        }

        if (!driveFileResult) {
          throw new Error(
            "Berkas PDF belum tersimpan di Google Drive. Silakan hubungkan Google Drive terlebih dahulu."
          );
        }

        setPublishStatus("Menerbitkan sesi asesmen & membuat token...");
        await onPublish({
          topic: draft.judul.trim(),
          content: {
            bacaan: draft.bacaan.trim(),
            kuadran1: draft.kuadran1,
            kuadran2: draft.kuadran2,
            kuadran4: draft.kuadran4,
          },
          sourcePdf: {
            sourceKind: "pdf",
            fileName: driveFileResult.name || pdfFileName,
            fileSize: pdfFileSize,
            mode: pdfMode,
            focusNote: focusNote.trim(),
            driveFileId: driveFileResult.id,
            driveWebViewLink: driveFileResult.webViewLink,
            driveFolderName: LITERASIA_DRIVE_FOLDER,
            savedAt: new Date().toISOString(),
          },
        });
      } else {
        // Camera source: ensure captured image(s) are uploaded to teacher's Google Drive
        let updatedImages = [...cameraImages];
        const unsaved = updatedImages.filter((img) => !img.driveFile);

        if (unsaved.length > 0) {
          let token = driveToken;
          if (!token) {
            setPublishStatus("Menghubungkan akun Google Drive guru...");
            token = await handleConnectDrive();
            if (!token) {
              setPublishing(false);
              setPublishStatus("");
              return;
            }
          }

          try {
            for (let i = 0; i < updatedImages.length; i++) {
              const img = updatedImages[i];
              if (img.driveFile) continue;
              setPublishStatus(
                `Menyimpan foto halaman ${i + 1}/${updatedImages.length} ke Google Drive...`
              );
              const titleLabel =
                updatedImages.length > 1
                  ? `${draft.judul.trim()} - Hal ${i + 1}`
                  : draft.judul.trim();
              const uploaded = await uploadImageToGoogleDrive(
                token,
                img.blob,
                titleLabel
              );
              updatedImages[i] = { ...img, driveFile: uploaded };
            }
            setCameraImages(updatedImages);
          } catch (err: any) {
            if (err instanceof DriveAuthExpiredError) {
              clearDriveAccessToken();
              setLocalNotice({
                type: "error",
                text: "Sesi Google Drive berakhir. Klik 'Hubungkan Google Drive' lalu tekan terbitkan kembali.",
              });
              setPublishing(false);
              setPublishStatus("");
              return;
            }
            throw err;
          }
        }

        const primaryImage = updatedImages[0];
        const primaryDrive = primaryImage?.driveFile;
        const totalSize = updatedImages.reduce((acc, i) => acc + i.size, 0);

        setPublishStatus("Menerbitkan sesi asesmen & membuat token...");
        await onPublish({
          topic: draft.judul.trim(),
          content: {
            bacaan: draft.bacaan.trim(),
            kuadran1: draft.kuadran1,
            kuadran2: draft.kuadran2,
            kuadran4: draft.kuadran4,
          },
          sourcePdf: {
            sourceKind: "camera",
            fileName:
              primaryDrive?.name ||
              primaryImage?.fileName ||
              `${draft.judul.trim()}.jpg`,
            fileSize: totalSize,
            mode: pdfMode,
            focusNote: focusNote.trim(),
            driveFileId: primaryDrive?.id || "",
            driveWebViewLink: primaryDrive?.webViewLink || "",
            driveFolderName: LITERASIA_DRIVE_FOLDER,
            savedAt: new Date().toISOString(),
            imageCount: updatedImages.length,
            additionalDriveLinks: updatedImages
              .slice(1)
              .filter((img) => img.driveFile)
              .map((img) => ({
                name: img.driveFile!.name,
                webViewLink: img.driveFile!.webViewLink,
              })),
          },
        });
      }
    } catch (err: any) {
      const msg =
        err?.message ||
        "Gagal menyimpan berkas ke Google Drive atau menerbitkan sesi.";
      setLocalNotice({ type: "error", text: msg });
      onError(msg);
    } finally {
      setPublishing(false);
      setPublishStatus("");
    }
  };

  // =========================================================================
  // STAGE 2: TWO-ZONE PREVIEW & EDITOR WORKSPACE
  // =========================================================================
  if (draft) {
    const wordCount = countWords(draft.bacaan);
    const allCameraImagesSaved =
      sourceKind === "camera" &&
      cameraImages.length > 0 &&
      cameraImages.every((img) => Boolean(img.driveFile));
    const isMediaAlreadySaved =
      sourceKind === "pdf" ? Boolean(selectedDriveFile) : allCameraImagesSaved;

    return (
      <div className="flex flex-col gap-6">
        {localNotice && (
          <div
            className={`rounded-2xl px-4 py-3 border text-sm font-semibold flex items-center justify-between gap-3 ${
              localNotice.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-sky-50 border-sky-200 text-sky-800"
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertCircle size={17} className="shrink-0" />
              <span>{localNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setLocalNotice(null)}
              className="p-1 hover:bg-black/5 rounded-lg"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT / MAIN ZONE (~68%): Passage & 4-Quadrant Editor */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            {/* Title & Main Reading Passage */}
            <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-800">
                    Pratinjau & Editor Asesmen{" "}
                    {sourceKind === "camera" ? "Foto Kamera" : "PDF"}
                  </h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Periksa dan sunting teks bacaan serta seluruh 4 kuadran
                    sebelum token diterbitkan kepada siswa.
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {wordCount} kata · {draft.kuadran1.length} soal K1
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Judul / Topik Asesmen
                </label>
                <input
                  type="text"
                  value={draft.judul}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, judul: e.target.value } : p))
                  }
                  className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 rounded-xl px-4 py-3 text-sm font-bold text-slate-800 outline-none transition-colors"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <BookOpen size={14} className="text-blue-600" />
                    Teks Bacaan Utama (
                    {pdfMode === "adapt"
                      ? "Adaptasi Ramah SD"
                      : sourceKind === "camera"
                      ? "Teks Terverifikasi Kamera"
                      : "Teks Asli PDF"}
                    )
                  </label>
                  <span className="text-xs text-slate-400 font-medium tabular-nums">
                    {wordCount} kata
                  </span>
                </div>
                <textarea
                  rows={9}
                  value={draft.bacaan}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, bacaan: e.target.value } : p))
                  }
                  className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 rounded-2xl p-4 text-sm text-slate-800 leading-relaxed outline-none transition-colors resize-y"
                />
              </div>
            </section>

            {/* Kuadran 1: 10 Soal Pilihan Ganda */}
            <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <PenTool size={17} className="text-blue-600" />
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-800">
                      Kuadran 1: Pemahaman Literal
                    </h3>
                    <p className="text-xs text-slate-500">
                      {draft.kuadran1.length} soal pilihan ganda · Pilih radio
                      di samping opsi untuk menetapkan kunci jawaban.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={addK1Question}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus size={14} />
                  <span>Tambah Soal</span>
                </button>
              </div>

              <div className="flex flex-col gap-5 divide-y divide-slate-100">
                {draft.kuadran1.map((q, qIdx) => (
                  <div
                    key={qIdx}
                    className={
                      qIdx === 0
                        ? "flex flex-col gap-3"
                        : "pt-5 flex flex-col gap-3"
                    }
                  >
                    <div className="flex items-start justify-between gap-3">
                      <label className="text-xs font-bold text-slate-600 tabular-nums pt-2 shrink-0">
                        Soal {qIdx + 1}
                      </label>
                      <input
                        type="text"
                        value={q.pertanyaan}
                        onChange={(e) => updateK1Question(qIdx, e.target.value)}
                        placeholder={`Tulis pertanyaan nomor ${qIdx + 1}...`}
                        className="flex-1 border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none transition-colors"
                      />
                      {draft.kuadran1.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeK1Question(qIdx)}
                          title="Hapus soal"
                          className="p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors shrink-0"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pl-0 sm:pl-14">
                      {q.opsi.map((opt, optIdx) => {
                        const isKey = q.jawaban === opt && opt.trim() !== "";
                        return (
                          <div
                            key={optIdx}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors ${
                              isKey
                                ? "bg-emerald-50/70 border-emerald-300"
                                : "bg-slate-50/60 border-slate-200"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`preview_k1_key_${qIdx}`}
                              checked={isKey}
                              onChange={() => updateK1Answer(qIdx, opt)}
                              title="Jadikan kunci jawaban"
                              className="accent-emerald-600 cursor-pointer shrink-0"
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) =>
                                updateK1Option(qIdx, optIdx, e.target.value)
                              }
                              className="flex-1 bg-transparent text-xs font-medium text-slate-800 outline-none"
                            />
                            {isKey && (
                              <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 shrink-0 whitespace-nowrap">
                                <CheckCircle2 size={12} /> Kunci
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Kuadran 2: Inferensi & Penalaran */}
            <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col gap-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <BrainCircuit size={17} className="text-emerald-600" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-800">
                    Kuadran 2: Inferensi & Penalaran
                  </h3>
                  <p className="text-xs text-slate-500">
                    Paragraf pengayaan dan 2 pertanyaan terbuka berbasis alasan.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Paragraf Singkat Tambahan
                </label>
                <textarea
                  rows={4}
                  value={draft.kuadran2.paragrafTambahan}
                  onChange={(e) =>
                    setDraft((p) =>
                      p
                        ? {
                            ...p,
                            kuadran2: {
                              ...p.kuadran2,
                              paragrafTambahan: e.target.value,
                            },
                          }
                        : p
                    )
                  }
                  className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 rounded-xl p-3.5 text-sm text-slate-800 leading-relaxed outline-none transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Pertanyaan Terbuka 1
                  </label>
                  <textarea
                    rows={3}
                    value={draft.kuadran2.pertanyaan1}
                    onChange={(e) =>
                      setDraft((p) =>
                        p
                          ? {
                              ...p,
                              kuadran2: {
                                ...p.kuadran2,
                                pertanyaan1: e.target.value,
                              },
                            }
                          : p
                      )
                    }
                    className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 rounded-xl p-3 text-sm text-slate-800 outline-none transition-colors"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Pertanyaan Terbuka 2
                  </label>
                  <textarea
                    rows={3}
                    value={draft.kuadran2.pertanyaan2}
                    onChange={(e) =>
                      setDraft((p) =>
                        p
                          ? {
                              ...p,
                              kuadran2: {
                                ...p.kuadran2,
                                pertanyaan2: e.target.value,
                              },
                            }
                          : p
                      )
                    }
                    className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 rounded-xl p-3 text-sm text-slate-800 outline-none transition-colors"
                  />
                </div>
              </div>
            </section>

            {/* Kuadran 3: Analisis Struktur Teks */}
            <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <LayoutTemplate size={17} className="text-amber-600" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-800">
                    Kuadran 3: Analisis Struktur Teks
                  </h3>
                  <p className="text-xs text-slate-500">
                    Disiapkan otomatis bagi siswa berdasarkan teks bacaan utama.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700">
                <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 font-semibold">
                  1. Ide Pokok
                </div>
                <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 font-semibold">
                  2. Detail Pendukung
                </div>
                <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 font-semibold">
                  3. Kesimpulan
                </div>
              </div>
            </section>

            {/* Kuadran 4: Kosakata & Konteks */}
            <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col gap-5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <MessageSquare size={17} className="text-purple-600" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-800">
                    Kuadran 4: Kosakata & Konteks
                  </h3>
                  <p className="text-xs text-slate-500">
                    Gunakan tag <code>&lt;u&gt;kata&lt;/u&gt;</code> atau tekan
                    tombol garis bawahi otomatis untuk menandai kata target.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-5">
                {draft.kuadran4.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-2.5 pb-4 border-b border-slate-100 last:border-b-0 last:pb-0"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2 flex flex-col gap-1">
                        <label className="text-xs font-bold text-slate-600">
                          Kalimat {idx + 1}
                        </label>
                        <input
                          type="text"
                          value={item.kalimat}
                          onChange={(e) =>
                            updateK4Item(idx, "kalimat", e.target.value)
                          }
                          className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 outline-none"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-xs font-bold text-slate-600">
                          Kata Target
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={item.kata}
                            onChange={(e) =>
                              updateK4Item(idx, "kata", e.target.value)
                            }
                            className="flex-1 min-w-0 border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-500 rounded-xl px-3 py-2.5 text-sm font-semibold text-purple-900 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => applyUnderlineToK4(idx)}
                            className="px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-bold whitespace-nowrap shrink-0"
                          >
                            Garis Bawahi
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-100">
                      <span className="font-semibold text-slate-400 mr-2">
                        Pratinjau:
                      </span>
                      {renderSentenceWithUnderline(item.kalimat)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* RIGHT / CONTROL DECK (~32%): Summary, Drive Save Status, & Publish CTA */}
          <aside className="lg:col-span-4 lg:sticky lg:top-6 flex flex-col gap-4">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col gap-5">
              <div>
                <h3 className="font-display text-base font-bold text-slate-800">
                  Ringkasan & Penerbitan
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {sourceKind === "camera"
                    ? "Foto jepretan kamera akan disimpan ke Google Drive akun Anda saat sesi diterbitkan."
                    : "File PDF akan disimpan ke Google Drive akun Anda saat sesi diterbitkan."}
                </p>
              </div>

              <div className="flex flex-col gap-2.5 text-xs text-slate-600 border-y border-slate-100 py-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-400">Sumber Bacaan</span>
                  <span className="font-bold text-slate-800 text-right truncate max-w-[190px]">
                    {sourceKind === "camera"
                      ? `Kamera (${cameraImages.length} foto)`
                      : pdfFileName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Mode Teks</span>
                  <span className="font-semibold text-slate-800">
                    {pdfMode === "adapt"
                      ? "Adaptasi Ramah SD"
                      : sourceKind === "camera"
                      ? "Teks Terverifikasi"
                      : "Teks Asli PDF"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Komposisi Soal</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    K1: {draft.kuadran1.length} PG · K2: 2 · K3: Tabel · K4:{" "}
                    {draft.kuadran4.length}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Google Drive</span>
                  {isMediaAlreadySaved ? (
                    <a
                      href={
                        sourceKind === "pdf"
                          ? selectedDriveFile?.webViewLink
                          : cameraImages[0]?.driveFile?.webViewLink
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-emerald-700 hover:underline flex items-center gap-1"
                    >
                      <span>Tersimpan</span>
                      <ExternalLink size={12} />
                    </a>
                  ) : driveToken ? (
                    <span className="font-bold text-emerald-700">
                      Siap simpan ke Drive
                    </span>
                  ) : (
                    <span className="font-bold text-amber-700">
                      Perlu hubungkan Drive
                    </span>
                  )}
                </div>
              </div>

              {!driveToken && !isMediaAlreadySaved && (
                <div className="rounded-2xl bg-amber-50/80 border border-amber-200 p-4 flex flex-col gap-3">
                  <p className="text-xs text-amber-900 font-medium leading-relaxed">
                    Hubungkan Google Drive terlebih dahulu agar{" "}
                    {sourceKind === "camera" ? "gambar kamera" : "file PDF"}{" "}
                    otomatis tersimpan di folder{" "}
                    <strong>{LITERASIA_DRIVE_FOLDER}</strong> pada akun Anda.
                  </p>
                  <button
                    type="button"
                    onClick={handleConnectDrive}
                    disabled={connectingDrive}
                    className="w-full flex items-center justify-center gap-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs py-2.5 px-4 rounded-xl transition-colors shadow-sm"
                  >
                    <img
                      src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                      alt="Google"
                      className="w-4 h-4"
                    />
                    <span>
                      {connectingDrive
                        ? "Menghubungkan..."
                        : "Hubungkan Google Drive"}
                    </span>
                  </button>
                </div>
              )}

              {publishStatus && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs font-semibold text-sky-800 flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin shrink-0" />
                  <span>{publishStatus}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handlePublishSession}
                disabled={publishing || generating || disabled}
                className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm py-3.5 px-5 rounded-xl transition-colors shadow-sm"
              >
                {publishing ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <Play size={17} />
                )}
                <span>
                  {publishing
                    ? "Menyimpan & Menerbitkan..."
                    : isMediaAlreadySaved
                    ? "Terbitkan Sesi & Buat Token"
                    : "Simpan ke Drive & Terbitkan Token"}
                </span>
              </button>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleGenerateDraft}
                  disabled={generating || publishing}
                  className="w-full flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-bold text-xs py-2.5 px-4 rounded-xl transition-colors"
                >
                  {generating ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  <span>
                    {generating
                      ? "Menyusun Ulang..."
                      : sourceKind === "camera"
                      ? "Susun Ulang 4 Kuadran dari Teks"
                      : "Susun Ulang 4 Kuadran dari PDF"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  disabled={generating || publishing}
                  className="w-full flex items-center justify-center gap-2 text-slate-500 hover:text-slate-800 font-semibold text-xs py-2 px-4 rounded-xl transition-colors"
                >
                  <ArrowLeft size={14} />
                  <span>
                    {sourceKind === "camera"
                      ? "Kembali ke Cek Teks Kamera"
                      : "Kembali ke Pengaturan PDF"}
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: SOURCE SELECTION (PDF OR CAMERA + GEMINI VISION)
  // =========================================================================
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-800 mb-1">
            Membaca & Menjawab Berbasis PDF atau Kamera
          </h2>
          <p className="text-sm text-slate-500 font-medium leading-relaxed">
            Gunakan file PDF atau jepret halaman bacaan langsung dari kamera
            untuk dibaca Gemini Vision, diperiksa guru, lalu disusun menjadi 4
            kuadran literasi (10 soal pilihan ganda K1).
          </p>
        </div>

        {/* Source Kind Toggle: PDF vs Camera */}
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80 self-start md:self-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setSourceKind("pdf");
              setLocalNotice(null);
            }}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              sourceKind === "pdf"
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileText size={14} />
            <span>Unggah PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceKind("camera");
              setLocalNotice(null);
            }}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              sourceKind === "camera"
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Camera size={14} />
            <span>Buka Kamera (Vision)</span>
          </button>
        </div>
      </div>

      {/* Google Drive Connection Bar */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-white border border-slate-200 text-blue-600 shrink-0">
            <HardDrive size={18} />
          </div>
          <div className="text-xs">
            <div className="font-bold text-slate-800">
              Penyimpanan Google Drive Guru
            </div>
            <p className="text-slate-500 mt-0.5 leading-relaxed">
              {driveToken ? (
                <>
                  Terhubung · Folder{" "}
                  <span className="font-semibold text-slate-700">
                    {LITERASIA_DRIVE_FOLDER}
                  </span>
                </>
              ) : (
                "Hubungkan akun Google Drive Anda agar file PDF maupun foto kamera otomatis tersimpan di Drive."
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {driveToken ? (
            sourceKind === "pdf" && (
              <button
                type="button"
                onClick={handleLoadDriveFiles}
                disabled={loadingDriveFiles}
                className="flex items-center gap-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs px-3.5 py-2 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                {loadingDriveFiles ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FolderOpen size={14} className="text-blue-600" />
                )}
                <span>Pilih PDF dari Drive</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={handleConnectDrive}
              disabled={connectingDrive}
              className="flex items-center gap-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs px-3.5 py-2 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0"
            >
              <img
                src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                alt="Google"
                className="w-4 h-4"
              />
              <span>
                {connectingDrive
                  ? "Menghubungkan..."
                  : "Hubungkan Google Drive"}
              </span>
            </button>
          )}
        </div>
      </div>

      {localNotice && (
        <div
          className={`rounded-2xl px-4 py-3 border text-xs font-semibold flex items-center justify-between gap-2 ${
            localNotice.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-sky-50 border-sky-200 text-sky-800"
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{localNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setLocalNotice(null)}
            className="p-0.5 hover:bg-black/5 rounded"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {sourceKind === "pdf" ? (
        <>
          {/* Optional Drive PDF Picker List */}
          {showDrivePicker && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  File PDF Tersimpan di Google Drive Anda
                </span>
                <button
                  type="button"
                  onClick={() => setShowDrivePicker(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Tutup
                </button>
              </div>
              {loadingDriveFiles ? (
                <div className="py-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Memuat file PDF dari Google Drive...</span>
                </div>
              ) : driveFiles.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  Belum ada file PDF yang tersimpan dari aplikasi ini di Google
                  Drive Anda. Unggah file baru di bawah untuk menyimpannya
                  otomatis.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                  {driveFiles.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handlePickDriveFile(f)}
                      className="w-full text-left bg-white hover:bg-blue-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText
                          size={16}
                          className="text-rose-500 shrink-0"
                        />
                        <span className="text-xs font-bold text-slate-800 truncate">
                          {f.name}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {f.size ? formatBytes(Number(f.size)) : "PDF"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PDF Dropzone OR Selected File Card */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFileInputChange}
            className="hidden"
          />

          {!pdfBase64 ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-7 text-center cursor-pointer transition-all flex flex-col items-center gap-2.5 ${
                isDragging
                  ? "border-blue-500 bg-blue-50/70"
                  : "border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/30"
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-blue-600 shadow-sm">
                <Upload size={22} />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800">
                  Klik untuk memilih file PDF atau seret ke sini
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Format .pdf · Ukuran maksimal 15 MB · Otomatis diarsipkan ke
                  Google Drive Anda
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white border border-emerald-200 text-rose-600 flex items-center justify-center shrink-0">
                  <FileText size={20} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-800 truncate">
                    {pdfFileName}
                  </p>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="tabular-nums">
                      {formatBytes(pdfFileSize)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 font-semibold">
                      {selectedDriveFile
                        ? "Dari Google Drive Anda"
                        : "Siap dianalisis & disimpan ke Drive"}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
                >
                  Ganti
                </button>
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  title="Hapus file"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}

          {/* Passage Presentation Mode Selector */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-slate-700">
              Penyajian Teks Bacaan untuk Siswa
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPdfMode("adapt")}
                className={`text-left p-3.5 rounded-2xl border transition-all flex flex-col gap-1 ${
                  pdfMode === "adapt"
                    ? "bg-blue-50/70 border-blue-400 shadow-sm"
                    : "bg-white border-slate-200 hover:border-slate-300"
                }`}
              >
                <span
                  className={`text-xs font-bold ${
                    pdfMode === "adapt" ? "text-blue-700" : "text-slate-800"
                  }`}
                >
                  Adaptasi & Ringkas untuk SD (Fase C)
                </span>
                <span className="text-[11px] text-slate-500 leading-relaxed">
                  Gemini menyusun ulang inti PDF menjadi bacaan 200–320 kata
                  yang ramah siswa Kelas 6.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPdfMode("original")}
                className={`text-left p-3.5 rounded-2xl border transition-all flex flex-col gap-1 ${
                  pdfMode === "original"
                    ? "bg-blue-50/70 border-blue-400 shadow-sm"
                    : "bg-white border-slate-200 hover:border-slate-300"
                }`}
              >
                <span
                  className={`text-xs font-bold ${
                    pdfMode === "original" ? "text-blue-700" : "text-slate-800"
                  }`}
                >
                  Gunakan Teks Asli dari PDF
                </span>
                <span className="text-[11px] text-slate-500 leading-relaxed">
                  Gemini mempertahankan teks asli dari dokumen PDF apa adanya
                  lalu membuat 4 kuadran soal.
                </span>
              </button>
            </div>
          </div>

          {/* Optional Topic & Focus Instructions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700">
                Judul / Topik Asesmen{" "}
                <span className="text-slate-400 font-normal">(opsional)</span>
              </label>
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="Otomatis dari isi PDF jika dikosongkan"
                className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-700">
                Fokus Halaman / Catatan{" "}
                <span className="text-slate-400 font-normal">(opsional)</span>
              </label>
              <input
                type="text"
                value={focusNote}
                onChange={(e) => setFocusNote(e.target.value)}
                placeholder="Contoh: Fokus halaman 2–3 bab Energi"
                className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerateDraft}
            disabled={generating || !pdfBase64 || disabled}
            className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-3.5 px-5 rounded-xl transition-colors font-bold text-sm shadow-sm"
          >
            {generating ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Sparkles size={18} />
            )}
            <span>
              {generating
                ? "Gemini sedang membaca PDF & menyusun 10 soal K1 + K2–K4..."
                : "Susun Pratinjau 4 Kuadran dengan Gemini"}
            </span>
          </button>
        </>
      ) : (
        /* CAMERA CAPTURE + GEMINI VISION EXTRACTION & TEACHER CHECK */
        <div className="flex flex-col gap-5">
          <CameraCapturePanel
            images={cameraImages}
            onAddImage={handleAddCameraImage}
            onRemoveImage={handleRemoveCameraImage}
            onSaveImageToDrive={handleSaveSingleImageToDrive}
            savingDriveId={savingCameraDriveId}
            disabled={extractingVision || generating || disabled}
          />

          {/* Step 1 Action: Read Text from Captured Image(s) via Gemini Vision */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              value={focusNote}
              onChange={(e) => setFocusNote(e.target.value)}
              placeholder="Catatan fokus untuk Gemini Vision (opsional, misal: abaikan kotak latihan)"
              className="flex-1 border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-xs font-medium outline-none transition-colors"
            />
            <button
              type="button"
              onClick={handleExtractVisionText}
              disabled={
                extractingVision || cameraImages.length === 0 || disabled
              }
              className="flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs sm:text-sm px-5 py-3 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0"
            >
              {extractingVision ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ScanText size={16} />
              )}
              <span>
                {extractingVision
                  ? "Gemini Vision sedang membaca gambar..."
                  : visionReady
                  ? "Baca Ulang dengan Gemini Vision"
                  : "Konversi Gambar ke Teks (Gemini Vision)"}
              </span>
            </button>
          </div>

          {/* Step 2: Teacher Verification & Edit Area Before Generating 4 Quadrants */}
          {visionReady && (
            <div className="rounded-3xl border border-indigo-200 bg-indigo-50/40 p-5 md:p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-indigo-100 pb-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-800 flex items-center gap-2">
                    <CheckCircle2 size={17} className="text-emerald-600" />
                    Hasil Konversi Gemini Vision — Cek & Perbaiki Teks
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Periksa kembali hasil pembacaan gambar kamera di bawah ini
                    dan sunting bila ada ejaan atau kalimat yang perlu
                    disempurnakan sebelum menyusun 4 kuadran.
                  </p>
                </div>
                <span className="text-xs font-bold text-indigo-700 tabular-nums">
                  {countWords(visionExtractedText)} kata
                </span>
              </div>

              {visionQualityNote && (
                <div className="text-xs text-slate-700 bg-white/90 border border-indigo-100 rounded-xl px-3.5 py-2.5">
                  <strong className="text-indigo-800">
                    Catatan Keterbacaan Vision:
                  </strong>{" "}
                  {visionQualityNote}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Judul / Topik Bacaan
                </label>
                <input
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="Judul bacaan..."
                  className="w-full border border-slate-200 bg-white focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Teks Bacaan Hasil Konversi (Dapat Diedit Guru)
                </label>
                <textarea
                  rows={8}
                  value={visionExtractedText}
                  onChange={(e) => setVisionExtractedText(e.target.value)}
                  className="w-full border border-slate-200 bg-white focus:border-indigo-500 rounded-2xl p-4 text-sm text-slate-800 leading-relaxed outline-none resize-y"
                />
              </div>

              {/* Choose whether to keep exact verified text or adapt for Grade 6 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPdfMode("original")}
                  className={`text-left p-3 rounded-xl border transition-all flex flex-col gap-0.5 ${
                    pdfMode === "original"
                      ? "bg-white border-indigo-400 shadow-sm"
                      : "bg-white/60 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <span
                    className={`text-xs font-bold ${
                      pdfMode === "original"
                        ? "text-indigo-700"
                        : "text-slate-800"
                    }`}
                  >
                    Gunakan Teks Hasil Cek Apa Adanya
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Pertahankan persis teks di atas lalu buat 10 soal K1 +
                    K2–K4.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPdfMode("adapt")}
                  className={`text-left p-3 rounded-xl border transition-all flex flex-col gap-0.5 ${
                    pdfMode === "adapt"
                      ? "bg-white border-indigo-400 shadow-sm"
                      : "bg-white/60 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <span
                    className={`text-xs font-bold ${
                      pdfMode === "adapt" ? "text-indigo-700" : "text-slate-800"
                    }`}
                  >
                    Adaptasi & Ringkas untuk SD (Fase C)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Gemini merangkum teks di atas menjadi 200–320 kata ramah SD.
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleGenerateDraft}
                disabled={
                  generating || !visionExtractedText.trim() || disabled
                }
                className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-3.5 px-5 rounded-xl transition-colors font-bold text-sm shadow-sm"
              >
                {generating ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Sparkles size={18} />
                )}
                <span>
                  {generating
                    ? "Gemini sedang menyusun 10 soal K1 + K2–K4 dari teks terverifikasi..."
                    : "Teks Sudah Benar — Susun 4 Kuadran dengan Gemini"}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
