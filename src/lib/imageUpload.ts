/**
 * Client-side image validation and canvas compression utility so teacher-uploaded
 * reading illustrations stay crisp when zoomed on mobile/tablet while fitting
 * safely inside Firestore document size limits.
 */

export interface CompressedUploadImage {
  dataUrl: string;
  width: number;
  height: number;
  sizeKb: number;
}

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_RAW_FILE_BYTES = 12 * 1024 * 1024; // 12 MB raw upload limit
const TARGET_MAX_DATA_URL_CHARS = 180_000; // ~135 KB binary, crisp for zoom while cutting Firestore 4 KiB read units by >55%
const HARD_MAX_DATA_URL_CHARS = 320_000; // Matches firestore.rules assessment_media.imageUrl limit (350k chars)

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("File gambar tidak dapat dibaca. Pastikan file gambar tidak rusak."));
    };
    img.src = objectUrl;
  });
}

function renderCompressed(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): { dataUrl: string; width: number; height: number } {
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser tidak mendukung pemrosesan gambar.");
  }

  // Fill white background before drawing so transparent PNGs stay readable on zoom
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Prefer WebP for smaller size with sharp detail, fall back to JPEG
  let dataUrl = canvas.toDataURL("image/webp", quality);
  if (!dataUrl.startsWith("data:image/webp")) {
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  return { dataUrl, width: targetW, height: targetH };
}

export async function compressImageFileToDataUrl(
  file: File
): Promise<CompressedUploadImage> {
  if (!file) {
    throw new Error("Pilih file gambar terlebih dahulu.");
  }

  const mime = (file.type || "").toLowerCase();
  if (!ALLOWED_TYPES.has(mime)) {
    throw new Error(
      "Format gambar belum didukung. Gunakan file JPG, PNG, atau WEBP."
    );
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Ukuran file gambar terlalu besar (maksimal 12 MB).");
  }

  const img = await loadImageFromFile(file);

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1080, quality: 0.78 },
    { maxDim: 960, quality: 0.7 },
    { maxDim: 860, quality: 0.62 },
    { maxDim: 760, quality: 0.56 },
    { maxDim: 680, quality: 0.5 },
  ];

  let result = renderCompressed(img, attempts[0].maxDim, attempts[0].quality);
  for (let i = 1; i < attempts.length; i++) {
    if (result.dataUrl.length <= TARGET_MAX_DATA_URL_CHARS) break;
    result = renderCompressed(img, attempts[i].maxDim, attempts[i].quality);
  }

  if (result.dataUrl.length > HARD_MAX_DATA_URL_CHARS) {
    throw new Error(
      "Gambar masih terlalu besar setelah dikompresi. Coba pilih gambar dengan ukuran atau detail lebih ringan."
    );
  }

  return {
    dataUrl: result.dataUrl,
    width: result.width,
    height: result.height,
    sizeKb: Math.max(1, Math.round((result.dataUrl.length * 3) / 4 / 1024)),
  };
}
