import React, { useState, useRef, useEffect } from "react";
import {
  Camera,
  SwitchCamera,
  X,
  Download,
  HardDrive,
  Trash2,
  ImagePlus,
  ExternalLink,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { DrivePdfFile, blobToBase64 } from "../lib/googleDrive";

export interface CapturedCameraImage {
  id: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
  size: number;
  blob: Blob;
  driveFile?: DrivePdfFile;
}

interface CameraCapturePanelProps {
  images: CapturedCameraImage[];
  onAddImage: (img: CapturedCameraImage) => void;
  onRemoveImage: (id: string) => void;
  onSaveImageToDrive: (img: CapturedCameraImage) => Promise<void>;
  savingDriveId: string | null;
  disabled?: boolean;
}

const MAX_IMAGES = 6;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function CameraCapturePanel({
  images,
  onAddImage,
  onRemoveImage,
  onSaveImageToDrive,
  savingDriveId,
  disabled = false,
}: CameraCapturePanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [shutterFlash, setShutterFlash] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [zoomPreview, setZoomPreview] = useState<CapturedCameraImage | null>(
    null
  );

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const startCamera = async (mode: "environment" | "user" = facingMode) => {
    setCameraError(null);
    setStartingCamera(true);

    // Stop any previous stream first
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "Browser ini tidak mendukung akses kamera langsung. Gunakan tombol 'Pilih Foto dari Galeri' di bawah."
      );
      setStartingCamera(false);
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        // Fallback for webcams that reject facingMode/resolution constraints
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      setCameraOpen(true);

      // Attach stream once video element mounts
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err: any) {
      console.error("Camera open error:", err);
      setCameraError(
        err?.name === "NotAllowedError"
          ? "Izin kamera ditolak. Izinkan akses kamera pada browser atau pilih foto dari galeri."
          : "Kamera tidak ditemukan atau sedang dipakai aplikasi lain. Anda juga dapat mengunggah foto dari galeri."
      );
      setCameraOpen(false);
    } finally {
      setStartingCamera(false);
    }
  };

  const handleToggleFacing = () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    if (cameraOpen) {
      startCamera(next);
    }
  };

  const handleCaptureFrame = async () => {
    if (!videoRef.current) return;
    if (images.length >= MAX_IMAGES) {
      setCameraError(
        `Maksimal ${MAX_IMAGES} foto halaman sekaligus agar pembacaan Gemini Vision tetap cepat dan akurat.`
      );
      return;
    }

    const video = videoRef.current;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);

    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 160);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9)
    );
    if (!blob) return;

    const base64 = await blobToBase64(blob);
    const dataUrl = `data:image/jpeg;base64,${base64}`;
    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-")
      .slice(0, 19);
    const pageNum = images.length + 1;

    onAddImage({
      id: `cam_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl,
      base64,
      mimeType: "image/jpeg",
      fileName: `Bacaan_Kamera_Hal${pageNum}_${timestamp}.jpg`,
      size: blob.size,
      blob,
    });
  };

  const handleGalleryUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setCameraError(null);
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      setCameraError(`Maksimal ${MAX_IMAGES} gambar halaman sekaligus.`);
      return;
    }

    for (const file of files.slice(0, remaining)) {
      if (!file.type.startsWith("image/")) {
        setCameraError("Hanya file gambar (JPG, PNG, WebP) yang didukung.");
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setCameraError(
          `Ukuran gambar "${file.name}" melebihi 10 MB. Pilih gambar yang lebih ringkas.`
        );
        continue;
      }
      try {
        const base64 = await blobToBase64(file);
        const mimeType = file.type || "image/jpeg";
        onAddImage({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          dataUrl: `data:${mimeType};base64,${base64}`,
          base64,
          mimeType,
          fileName: file.name,
          size: file.size,
          blob: file,
        });
      } catch {
        setCameraError(`Gagal membaca gambar "${file.name}".`);
      }
    }
  };

  const handleDownloadLocal = (img: CapturedCameraImage) => {
    const link = document.createElement("a");
    link.href = img.dataUrl;
    link.download = img.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleGalleryUpload}
        className="hidden"
      />

      {cameraError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{cameraError}</span>
          </div>
          <button
            type="button"
            onClick={() => setCameraError(null)}
            className="p-0.5 hover:bg-black/5 rounded"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Live Camera Viewfinder OR Open Camera Controls */}
      {cameraOpen ? (
        <div className="rounded-2xl overflow-hidden border border-slate-300 bg-slate-950 flex flex-col">
          <div className="relative aspect-video w-full bg-black overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-contain"
            />
            {shutterFlash && (
              <div className="absolute inset-0 bg-white/80 pointer-events-none transition-opacity duration-150" />
            )}
            {/* Subtle framing guide for textbook/reading page */}
            <div className="pointer-events-none absolute inset-4 border border-dashed border-white/40 rounded-xl" />
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 text-center">
              <span className="inline-block bg-slate-900/75 text-white text-[11px] font-medium px-3 py-1 rounded-lg">
                Arahkan ke halaman teks bacaan · Pastikan tulisan fokus dan
                terang
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleToggleFacing}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <SwitchCamera size={15} />
              <span>
                {facingMode === "environment"
                  ? "Kamera Belakang"
                  : "Kamera Depan"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCaptureFrame}
              disabled={images.length >= MAX_IMAGES || disabled}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold transition-colors shadow-sm whitespace-nowrap shrink-0"
            >
              <Camera size={17} />
              <span>
                Jepret Foto ({images.length}/{MAX_IMAGES})
              </span>
            </button>

            <button
              type="button"
              onClick={stopCamera}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <X size={15} />
              <span>Tutup Kamera</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-blue-600 shadow-sm">
            <Camera size={22} />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">
              Foto Halaman Bacaan dengan Kamera
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
              Ambil hingga {MAX_IMAGES} foto halaman buku paket, cerita, atau
              LKS. Gambar dapat disimpan ke perangkat atau Google Drive lalu
              dibaca otomatis oleh Gemini Vision.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              disabled={startingCamera || images.length >= MAX_IMAGES || disabled}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0"
            >
              {startingCamera ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Camera size={15} />
              )}
              <span>
                {startingCamera
                  ? "Membuka Kamera..."
                  : images.length > 0
                  ? "Buka Kamera (Tambah Foto)"
                  : "Buka Kamera"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={images.length >= MAX_IMAGES || disabled}
              className="flex items-center gap-2 bg-white hover:bg-slate-100 disabled:opacity-50 border border-slate-300 text-slate-700 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <ImagePlus size={15} className="text-slate-500" />
              <span>Pilih Foto dari Galeri</span>
            </button>
          </div>
        </div>
      )}

      {/* Captured Photos Strip */}
      {images.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700">
              Foto Bacaan Tersimpan ({images.length}/{MAX_IMAGES})
            </span>
            <span className="text-slate-400 font-medium">
              Klik foto untuk memperbesar
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {images.map((img, idx) => (
              <div
                key={img.id}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setZoomPreview(img)}
                  className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden group cursor-zoom-in"
                >
                  <img
                    src={img.dataUrl}
                    alt={`Halaman bacaan ${idx + 1}`}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                  <span className="absolute top-2 left-2 bg-slate-900/75 text-white text-[11px] font-bold px-2 py-0.5 rounded-md tabular-nums">
                    Halaman {idx + 1}
                  </span>
                </button>

                <div className="p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700 truncate">
                      {img.fileName}
                    </span>
                    <span className="tabular-nums shrink-0">
                      {formatBytes(img.size)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleDownloadLocal(img)}
                      title="Simpan gambar ke perangkat"
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors whitespace-nowrap"
                    >
                      <Download size={12} />
                      <span>Simpan</span>
                    </button>

                    {img.driveFile ? (
                      <a
                        href={img.driveFile.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 size={12} />
                        <span>Di Drive</span>
                        <ExternalLink size={10} />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSaveImageToDrive(img)}
                        disabled={savingDriveId === img.id || disabled}
                        title="Simpan gambar ini ke Google Drive Anda"
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-blue-700 text-[11px] font-bold transition-colors whitespace-nowrap"
                      >
                        {savingDriveId === img.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <HardDrive size={12} />
                        )}
                        <span>Ke Drive</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveImage(img.id)}
                      disabled={disabled}
                      title="Hapus foto"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Zoom Modal for Checking Captured Photo */}
      {zoomPreview && (
        <div
          className="fixed inset-0 bg-slate-950/80 z-50 flex items-center justify-center p-4"
          onClick={() => setZoomPreview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-800 truncate">
                {zoomPreview.fileName}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadLocal(zoomPreview)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                >
                  <Download size={13} />
                  <span>Unduh Gambar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPreview(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="p-3 bg-slate-900 overflow-auto flex items-center justify-center">
              <img
                src={zoomPreview.dataUrl}
                alt={zoomPreview.fileName}
                className="max-h-[75vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
