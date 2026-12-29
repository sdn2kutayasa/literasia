import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, Schema } from "@google/genai";
import dotenv from "dotenv";
import { createSheetsProxyRouter } from "./server/sheetsProxy";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));

const getAiClient = () =>
  new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

const PRIMARY_TEXT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_TEXT_MODEL = "gemini-helium";
let primaryModelCooldownUntil = 0;

function extractGeminiErrorInfo(error: any): {
  status: number;
  message: string;
  isRateLimit: boolean;
  isAuthError: boolean;
  isTimeout: boolean;
} {
  const status = Number(
    error?.statusCode ||
      error?.status ||
      error?.data$?.httpMeta?.response?.status ||
      error?.data$?.error?.code ||
      500
  );
  const rawMessage = String(
    error?.data$?.error?.message ||
      error?.error?.message ||
      error?.message ||
      "Unknown Gemini API error"
  );
  const upper = rawMessage.toUpperCase();
  const isRateLimit =
    status === 429 ||
    upper.includes("RATE LIMIT") ||
    upper.includes("RESOURCE_EXHAUSTED") ||
    upper.includes("QUOTA");
  const isAuthError =
    status === 401 ||
    status === 403 ||
    upper.includes("API_KEY_INVALID") ||
    upper.includes("PERMISSION_DENIED");
  const isTimeout =
    status === 408 ||
    status === 504 ||
    upper.includes("TIMED OUT") ||
    upper.includes("TIMEOUT") ||
    upper.includes("ABORTED");
  return {
    status: Number.isFinite(status) && status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
    isRateLimit,
    isAuthError,
    isTimeout,
  };
}

function formatGeminiClientError(
  error: any,
  fallbackMessage: string
): { status: number; error: string } {
  const info = extractGeminiErrorInfo(error);
  if (info.isRateLimit) {
    return {
      status: 429,
      error:
        "Batas kuota API Gemini sedang penuh. Mohon tunggu beberapa saat lalu coba lagi, atau pilih API key berbayar di panel Settings > Secrets.",
    };
  }
  if (info.isAuthError) {
    return {
      status: info.status === 401 || info.status === 403 ? info.status : 400,
      error:
        "API key Gemini tidak valid atau tidak memiliki izin. Silakan periksa API key di panel Settings > Secrets.",
    };
  }
  if (info.status === 503) {
    return {
      status: 503,
      error:
        "Server Gemini sedang sibuk sementara. Silakan tunggu beberapa detik lalu tekan tombol analisis lagi.",
    };
  }
  return {
    status: info.status,
    error: fallbackMessage,
  };
}

function parseModelJson(raw: string | undefined): any {
  const cleaned = (raw || "{}")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned || "{}");
}

async function createJsonInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    systemInstruction?: string;
    input: string;
    schema: Record<string, any>;
    timeoutMs?: number;
  }
): Promise<any> {
  const modelsToTry =
    Date.now() < primaryModelCooldownUntil
      ? [FALLBACK_TEXT_MODEL]
      : [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];

  const requestTimeout = params.timeoutMs ?? 45_000;
  let lastError: unknown = null;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      const interaction = await ai.interactions.create(
        {
          model,
          ...(params.systemInstruction
            ? { system_instruction: params.systemInstruction }
            : {}),
          input: params.input,
          ...(model === "gemini-helium"
            ? { generation_config: { thinking_level: "low" as const } }
            : {}),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: params.schema,
          },
          store: false,
        },
        {
          timeout: requestTimeout,
          retries: { strategy: "none" },
        }
      );
      return parseModelJson(interaction.output_text);
    } catch (err) {
      lastError = err;
      const info = extractGeminiErrorInfo(err);
      const canFallback =
        model === PRIMARY_TEXT_MODEL &&
        i < modelsToTry.length - 1 &&
        (info.isRateLimit || info.isTimeout || info.status === 503 || info.status === 500);
      if (canFallback) {
        if (info.isRateLimit) {
          primaryModelCooldownUntil = Date.now() + 15 * 60 * 1000;
        }
        console.warn(
          `[Gemini] ${model} unavailable (${info.status}${info.isTimeout ? " timeout" : ""}), falling back to ${FALLBACK_TEXT_MODEL}.`
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

async function generateJsonContentWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: any;
    schema: Schema;
  }
): Promise<any> {
  const modelsToTry =
    Date.now() < primaryModelCooldownUntil
      ? [FALLBACK_TEXT_MODEL]
      : [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];

  let lastError: unknown = null;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.contents,
        config: {
          responseMimeType: "application/json",
          responseSchema: params.schema,
        },
      });
      return parseModelJson(response.text);
    } catch (err) {
      lastError = err;
      const info = extractGeminiErrorInfo(err);
      const canFallback =
        model === PRIMARY_TEXT_MODEL &&
        i < modelsToTry.length - 1 &&
        (info.isRateLimit || info.status === 503 || info.status === 500);
      if (canFallback) {
        if (info.isRateLimit) {
          primaryModelCooldownUntil = Date.now() + 15 * 60 * 1000;
        }
        console.warn(
          `[Gemini] ${model} unavailable (${info.status}), falling back to ${FALLBACK_TEXT_MODEL}.`
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

// API routes
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/sheets", createSheetsProxyRouter());

const OPTION_LETTERS_SERVER = ["A", "B", "C", "D", "E"];

function isMeaningfulText(val: unknown, minLen: number): boolean {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (trimmed.length < minLen) return false;
  if (/^(x+|n\/a|-+|\.+)$/i.test(trimmed)) return false;
  if (/wait—|let me clean/i.test(trimmed)) return false;
  return true;
}

function shuffleMatchingPairs(
  pairs: Array<{ kiri: string; kanan: string }>
): { kiri: string[]; kanan: string[]; kunciPasangan: number[] } {
  const cleanPairs = pairs
    .filter((p) => p && String(p.kiri || "").trim() && String(p.kanan || "").trim())
    .slice(0, 4);

  const kiri = cleanPairs.map((p) => String(p.kiri).trim());
  const originalKanan = cleanPairs.map((p) => String(p.kanan).trim());
  const n = kiri.length;
  const indices = Array.from({ length: n }, (_, i) => i);

  for (let attempt = 0; attempt < 6; attempt++) {
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    if (n <= 1 || indices.some((val, idx) => val !== idx)) break;
  }
  if (n > 1 && indices.every((val, idx) => val === idx)) {
    [indices[0], indices[1]] = [indices[1], indices[0]];
  }

  const kanan = indices.map((oldPos) => originalKanan[oldPos]);
  const kunciPasangan = kiri.map((_, leftIdx) => indices.indexOf(leftIdx));

  return { kiri, kanan, kunciPasangan };
}

function normalizeVariedReadingContent(raw: any, cleanTopic: string) {
  const pgNormalized = (Array.isArray(raw?.kuadran1?.pg) ? raw.kuadran1.pg : [])
    .slice(0, 2)
    .map((q: any) => {
      const opsi = (Array.isArray(q?.opsi) ? q.opsi : [])
        .map((o: any) => String(o || "").trim().replace(/^[A-E]\.\s*/i, ""))
        .filter(Boolean)
        .slice(0, 5);
      const kunciIndex =
        Number.isInteger(q?.kunciIndex) && q.kunciIndex >= 0 && q.kunciIndex < opsi.length
          ? q.kunciIndex
          : 0;
      return {
        pertanyaan: String(q?.pertanyaan || "").trim(),
        opsi,
        kunciIndex,
      };
    });

  const pgkNormalized = (Array.isArray(raw?.kuadran1?.pgk) ? raw.kuadran1.pgk : [])
    .slice(0, 2)
    .map((q: any) => {
      const opsi = (Array.isArray(q?.opsi) ? q.opsi : [])
        .map((o: any) => String(o || "").trim().replace(/^[A-E]\.\s*/i, ""))
        .filter(Boolean)
        .slice(0, 5);
      const validKeys = Array.from(
        new Set(
          (Array.isArray(q?.kunciIndices) ? q.kunciIndices : []).filter(
            (idx: any) => Number.isInteger(idx) && idx >= 0 && idx < opsi.length
          )
        )
      ) as number[];
      while (validKeys.length < Math.min(3, opsi.length)) {
        for (let i = 0; i < opsi.length; i++) {
          if (!validKeys.includes(i)) {
            validKeys.push(i);
            break;
          }
        }
      }
      return {
        pertanyaan: String(q?.pertanyaan || "").trim(),
        opsi,
        kunciIndices: validKeys.slice(0, 3).sort((a, b) => a - b),
      };
    });

  const bsNormalized = (Array.isArray(raw?.kuadran1?.bs) ? raw.kuadran1.bs : [])
    .slice(0, 2)
    .map((q: any) => ({
      pertanyaan: String(
        q?.pertanyaan || "Tentukan apakah pernyataan berikut Benar atau Salah sesuai bacaan!"
      ).trim(),
      pernyataan: (Array.isArray(q?.pernyataan) ? q.pernyataan : [])
        .slice(0, 3)
        .map((p: any) => ({
          teks: String(p?.teks || "").trim(),
          benar: Boolean(p?.benar),
        })),
    }));

  const jodohkanNormalized = (
    Array.isArray(raw?.kuadran1?.jodohkan) ? raw.kuadran1.jodohkan : []
  )
    .slice(0, 2)
    .map((q: any) => {
      const shuffled = shuffleMatchingPairs(
        Array.isArray(q?.pasangan) ? q.pasangan : []
      );
      return {
        pertanyaan: String(
          q?.pertanyaan || "Hubungkan setiap pernyataan di kiri dengan pasangan yang tepat di kanan!"
        ).trim(),
        ...shuffled,
      };
    });

  const kuadran4Normalized = (Array.isArray(raw?.kuadran4) ? raw.kuadran4 : [])
    .slice(0, 2)
    .map((item: any) => ({
      kalimat: String(item?.kalimat || "").trim(),
      kata: String(item?.kata || "").trim(),
    }));

  return {
    judul: String(raw?.judul || cleanTopic).trim(),
    topik: cleanTopic,
    bacaan: String(raw?.bacaan || "").trim(),
    kuadran1: {
      pg: pgNormalized,
      pgk: pgkNormalized,
      bs: bsNormalized,
      jodohkan: jodohkanNormalized,
    },
    kuadran2: {
      paragrafTambahan: String(raw?.kuadran2?.paragrafTambahan || "").trim(),
      pertanyaan1: String(raw?.kuadran2?.pertanyaan1 || "").trim(),
      pertanyaan2: String(raw?.kuadran2?.pertanyaan2 || "").trim(),
    },
    kuadran4: kuadran4Normalized,
  };
}

function validateVariedReadingContent(data: any): { valid: boolean; reason?: string } {
  if (!data || typeof data !== "object") {
    return { valid: false, reason: "Payload kosong." };
  }
  if (!isMeaningfulText(data.bacaan, 80)) {
    return { valid: false, reason: "Teks bacaan utama terlalu pendek atau kosong." };
  }
  const k1 = data.kuadran1;
  if (!k1 || typeof k1 !== "object") {
    return { valid: false, reason: "Kuadran 1 tidak tersedia." };
  }
  if (!Array.isArray(k1.pg) || k1.pg.length < 2) {
    return { valid: false, reason: "Kuadran 1 harus memuat 2 soal Pilihan Ganda (5 opsi)." };
  }
  for (let i = 0; i < 2; i++) {
    const q = k1.pg[i];
    if (!q || !isMeaningfulText(q.pertanyaan, 8) || !Array.isArray(q.opsi) || q.opsi.length < 5) {
      return { valid: false, reason: `Soal PG nomor ${i + 1} belum lengkap (wajib 5 opsi).` };
    }
  }
  if (!Array.isArray(k1.pgk) || k1.pgk.length < 2) {
    return { valid: false, reason: "Kuadran 1 harus memuat 2 soal Pilihan Ganda Kompleks." };
  }
  for (let i = 0; i < 2; i++) {
    const q = k1.pgk[i];
    if (
      !q ||
      !isMeaningfulText(q.pertanyaan, 8) ||
      !Array.isArray(q.opsi) ||
      q.opsi.length < 5 ||
      !Array.isArray(q.kunciIndices) ||
      q.kunciIndices.length !== 3
    ) {
      return { valid: false, reason: `Soal PGK nomor ${i + 1} belum lengkap (wajib 5 opsi & 3 kunci).` };
    }
  }
  if (!Array.isArray(k1.bs) || k1.bs.length < 2) {
    return { valid: false, reason: "Kuadran 1 harus memuat 2 soal Benar/Salah." };
  }
  for (let i = 0; i < 2; i++) {
    const q = k1.bs[i];
    if (
      !q ||
      !Array.isArray(q.pernyataan) ||
      q.pernyataan.length < 3 ||
      q.pernyataan.some((p: any) => !isMeaningfulText(p?.teks, 5))
    ) {
      return { valid: false, reason: `Soal Benar/Salah nomor ${i + 1} belum lengkap (wajib 3 pernyataan).` };
    }
  }
  if (!Array.isArray(k1.jodohkan) || k1.jodohkan.length < 2) {
    return { valid: false, reason: "Kuadran 1 harus memuat 2 soal Menjodohkan." };
  }
  for (let i = 0; i < 2; i++) {
    const q = k1.jodohkan[i];
    if (
      !q ||
      !Array.isArray(q.kiri) ||
      q.kiri.length < 4 ||
      !Array.isArray(q.kanan) ||
      q.kanan.length < 4 ||
      !Array.isArray(q.kunciPasangan) ||
      q.kunciPasangan.length < 4
    ) {
      return { valid: false, reason: `Soal Menjodohkan nomor ${i + 1} belum lengkap (wajib 4 pasangan).` };
    }
  }
  const k2 = data.kuadran2;
  if (
    !k2 ||
    !isMeaningfulText(k2.paragrafTambahan, 25) ||
    !isMeaningfulText(k2.pertanyaan1, 8) ||
    !isMeaningfulText(k2.pertanyaan2, 8)
  ) {
    return { valid: false, reason: "Konten Kuadran 2 tidak lengkap." };
  }
  if (!Array.isArray(data.kuadran4) || data.kuadran4.length < 2) {
    return { valid: false, reason: "Kuadran 4 harus memuat 2 soal kosakata." };
  }
  for (let i = 0; i < 2; i++) {
    const item = data.kuadran4[i];
    if (!item || !isMeaningfulText(item.kalimat, 10) || !isMeaningfulText(item.kata, 2)) {
      return { valid: false, reason: `Soal Kuadran 4 nomor ${i + 1} belum lengkap.` };
    }
  }
  return { valid: true };
}

async function generateVariedReadingAssessment(
  ai: GoogleGenAI,
  opts: { topic: string; kategori?: string }
) {
  const cleanTopic = String(opts.topic || "").trim() || "Hari Pertama Masuk Sekolah";
  const kategori = String(opts.kategori || "").trim();

  const systemInstruction = `
Anda adalah ahli penyusun asesmen literasi AKM SD Fase C (Kelas 5–6) yang sangat rapi dan teliti.
WAJIB mengembalikan JSON valid lengkap tanpa catatan pribadi, tanpa placeholder seperti "x", dan semua properti di dalam setiap objek wajib terisi utuh dalam bahasa Indonesia yang baik dan benar.
`;

  const prompt = `
Buatlah 1 teks bacaan edukatif yang menarik dan kaya informasi sesuai topik berikut:
Topik: "${cleanTopic}"${kategori ? ` (Kategori: ${kategori})` : ""}

ATURAN WAJIB BACAAN UTAMA ("bacaan"):
- Panjang 220–300 kata, terdiri dari 3–4 paragraf yang rapi (pisahkan paragraf dengan \\n\\n).
- Menggunakan bahasa Indonesia yang menarik, jelas, dan mudah dipahami anak SD, serta mengandung cukup fakta, tokoh/objek, manfaat, dan contoh untuk mendukung 8 soal Kuadran 1.

ATURAN WAJIB 4 KUADRAN LITERASI:

1. KUADRAN 1 — Memahami Isi Bacaan (WAJIB TEPAT 8 SOAL, TERDIRI DARI 4 JENIS):
   a) "pg" — TEPAT 2 soal Pilihan Ganda Biasa:
      - Setiap soal WAJIB memiliki TEPAT 5 pilihan jawaban di array "opsi" (teks saja tanpa awalan huruf A/B/C/D/E).
      - "kunciIndex" adalah integer 0 sampai 4 yang menunjuk TEPAT 1 jawaban benar yang pasti sesuai isi bacaan.
   b) "pgk" — TEPAT 2 soal Pilihan Ganda Kompleks:
      - Setiap soal WAJIB memiliki TEPAT 5 pernyataan di array "opsi" (teks saja tanpa awalan huruf).
      - "kunciIndices" adalah array berisi TEPAT 3 integer unik (antara 0 sampai 4) yang menunjuk 3 pernyataan BENAR sesuai bacaan (dan 2 pernyataan lainnya salah/tidak sesuai bacaan).
   c) "bs" — TEPAT 2 soal Benar / Salah:
      - Setiap soal memiliki instruksi singkat ("pertanyaan") dan array "pernyataan" berisi TEPAT 3 objek { "teks": string, "benar": boolean }.
      - Campurkan pernyataan yang benar (true) dan salah (false) di setiap soal (jangan semua true atau semua false).
   d) "jodohkan" — TEPAT 2 soal Menjodohkan:
      - Setiap soal memiliki instruksi singkat ("pertanyaan") dan array "pasangan" berisi TEPAT 4 objek { "kiri": string, "kanan": string }.
      - Setiap pasangan { kiri, kanan } HARUS merupakan pasangan yang BENAR dan saling cocok secara unik (1-ke-1) berdasarkan bacaan (misalnya: istilah -> artinya, bagian -> fungsinya, tokoh/tempat -> perannya, atau kegiatan -> manfaatnya).
      - Buat teks "kiri" dan "kanan" singkat dan padat (maksimal 8–10 kata) agar rapi saat dihubungkan tali.

2. KUADRAN 2 — Inferensi & Penalaran:
   - "paragrafTambahan": 1 paragraf tambahan (3–4 kalimat) yang masih satu tema dengan bacaan utama tetapi menyajikan situasi/cerita lanjutan.
   - "pertanyaan1" & "pertanyaan2": 2 pertanyaan terbuka yang MENGACU PADA paragraf tambahan tersebut dan meminta penalaran/alasan siswa.

3. KUADRAN 3 — Analisis Struktur Teks:
   - (Tabel Ide Pokok, Detail Pendukung, Kesimpulan disiapkan oleh aplikasi berdasarkan "bacaan").

4. KUADRAN 4 — Kosakata & Konteks:
   - Array berisi TEPAT 2 objek { "kalimat": string, "kata": string }.
   - Ambil 2 kalimat langsung dari "bacaan", masing-masing memiliki 1 kata menarik yang diapit tag <u>...</u> di dalam "kalimat", dan tuliskan kata aslinya (tanpa tag) di "kata".

Pastikan seluruh kunci jawaban 100% akurat sesuai teks bacaan. Kembalikan JSON valid sesuai skema.
`;

  const schema = {
    type: "object",
    properties: {
      judul: { type: "string" },
      bacaan: { type: "string" },
      kuadran1: {
        type: "object",
        properties: {
          pg: {
            type: "array",
            items: {
              type: "object",
              properties: {
                pertanyaan: { type: "string" },
                opsi: { type: "array", items: { type: "string" } },
                kunciIndex: { type: "integer" },
              },
              required: ["pertanyaan", "opsi", "kunciIndex"],
            },
          },
          pgk: {
            type: "array",
            items: {
              type: "object",
              properties: {
                pertanyaan: { type: "string" },
                opsi: { type: "array", items: { type: "string" } },
                kunciIndices: { type: "array", items: { type: "integer" } },
              },
              required: ["pertanyaan", "opsi", "kunciIndices"],
            },
          },
          bs: {
            type: "array",
            items: {
              type: "object",
              properties: {
                pertanyaan: { type: "string" },
                pernyataan: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      teks: { type: "string" },
                      benar: { type: "boolean" },
                    },
                    required: ["teks", "benar"],
                  },
                },
              },
              required: ["pertanyaan", "pernyataan"],
            },
          },
          jodohkan: {
            type: "array",
            items: {
              type: "object",
              properties: {
                pertanyaan: { type: "string" },
                pasangan: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      kiri: { type: "string" },
                      kanan: { type: "string" },
                    },
                    required: ["kiri", "kanan"],
                  },
                },
              },
              required: ["pertanyaan", "pasangan"],
            },
          },
        },
        required: ["pg", "pgk", "bs", "jodohkan"],
      },
      kuadran2: {
        type: "object",
        properties: {
          paragrafTambahan: { type: "string" },
          pertanyaan1: { type: "string" },
          pertanyaan2: { type: "string" },
        },
        required: ["paragrafTambahan", "pertanyaan1", "pertanyaan2"],
      },
      kuadran4: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kalimat: { type: "string" },
            kata: { type: "string" },
          },
          required: ["kalimat", "kata"],
        },
      },
    },
    required: ["judul", "bacaan", "kuadran1", "kuadran2", "kuadran4"],
  };

  let raw = await createJsonInteractionWithFallback(ai, {
    systemInstruction,
    input: prompt,
    schema,
  });
  let normalized = normalizeVariedReadingContent(raw, cleanTopic);
  let check = validateVariedReadingContent(normalized);

  if (!check.valid) {
    console.warn(
      `[Gemini] Varied reading generation incomplete (${check.reason}), retrying with ${FALLBACK_TEXT_MODEL}...`
    );
    const retryInteraction = await ai.interactions.create({
      model: FALLBACK_TEXT_MODEL,
      system_instruction: systemInstruction,
      input: prompt,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema,
      },
      store: false,
    });
    raw = parseModelJson(retryInteraction.output_text);
    normalized = normalizeVariedReadingContent(raw, cleanTopic);
    check = validateVariedReadingContent(normalized);
  }

  return { normalized, check };
}

app.post("/api/generate-assessment", async (req, res) => {
  try {
    const { topic } = req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "Gemini API Key is not configured." });
    }

    const ai = getAiClient();
    const { normalized, check } = await generateVariedReadingAssessment(ai, {
      topic:
        typeof topic === "string" && topic.trim()
          ? topic.trim()
          : "Hari Pertama Masuk Sekolah",
    });

    if (!check.valid) {
      return res.status(502).json({
        error: `Soal asesmen yang dihasilkan belum lengkap (${check.reason}). Silakan klik Mulai Sesi Asesmen sekali lagi.`,
      });
    }

    res.json(normalized);
  } catch (error) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Gemini Generation Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal membuat konten asesmen dengan Gemini. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

app.post("/api/generate-assessment-from-pdf", async (req, res) => {
  try {
    const {
      pdfBase64,
      fileName,
      mode = "adapt",
      topic = "",
      focusNote = "",
    } = req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key belum dikonfigurasi pada server." });
    }

    if (typeof pdfBase64 !== "string" || !pdfBase64.trim()) {
      return res
        .status(400)
        .json({ error: "File PDF tidak ditemukan atau kosong." });
    }

    const cleanBase64 = pdfBase64.includes(",")
      ? pdfBase64.split(",")[1]
      : pdfBase64.trim();

    // Reject payloads above ~22MB base64 (~16MB raw PDF)
    if (cleanBase64.length > 23 * 1024 * 1024) {
      return res.status(413).json({
        error: "Ukuran file PDF terlalu besar. Maksimal 15 MB.",
      });
    }

    const ai = getAiClient();

    const modeInstruction =
      mode === "original"
        ? `MODE TEKS ASLI PDF:
- Ekstrak dan tampilkan teks bacaan ASLI dari dokumen PDF secara utuh, rapi, dan jelas sebagai "bacaan".
- Pertahankan kalimat dan paragraf asli dari PDF (Anda boleh membersihkan nomor halaman, header/footer cetakan, atau pemutusan baris yang terpotong agar enak dibaca siswa).
- Jika catatan fokus guru menyebutkan halaman/bagian tertentu, ambil teks asli dari bagian tersebut secara lengkap.`
        : `MODE ADAPTASI RAMAH SD (FASE C / KELAS 6):
- Baca dan pahami isi dokumen PDF secara menyeluruh.
- Susun ulang inti materi dari PDF menjadi teks bacaan yang menarik, runtut, edukatif, dan ramah untuk murid SD Fase C Kelas 6 sepanjang sekitar 200-320 kata dalam 3-4 paragraf sebagai "bacaan".
- Pastikan seluruh fakta utama tetap setia dan akurat terhadap isi PDF.`;

    const prompt = `
Anda adalah seorang ahli pembuat asesmen kognitif literasi untuk murid SD Fase C (Kelas 6).
Dokumen PDF terlampir (nama file: "${fileName || "dokumen.pdf"}") adalah bahan acuan utama untuk menyusun asesmen.
${topic ? `Judul/Topik yang diinginkan guru: "${topic}"` : "Usulkan judul asesmen yang singkat, jelas, dan menarik berdasarkan isi dokumen PDF."}
${focusNote ? `Catatan/Fokus Khusus dari Guru: "${focusNote}"` : ""}

${modeInstruction}

Berdasarkan teks "bacaan" tersebut dan dokumen PDF terlampir, susun soal lengkap dalam 4 kuadran Kognitif Literasi berikut:

1. Kuadran 1: Pemahaman Literal (WAJIB TEPAT 10 SOAL PILIHAN GANDA)
- Buat TEPAT 10 pertanyaan pilihan ganda yang bervariasi dan menyeluruh untuk mengukur kemampuan siswa menemukan informasi tersurat, memahami fakta, tokoh/objek, urutan kejadian, dan detail penting dari bacaan.
- Setiap soal WAJIB memiliki tepat 4 pilihan jawaban (diawali "A. ...", "B. ...", "C. ...", "D. ...").
- Sertakan kunci jawaban ("jawaban") yang sama persis dengan salah satu teks opsi di array "opsi".

2. Kuadran 2: Inferensi & Penalaran
- Buat 1 paragraf singkat tambahan (3-4 kalimat) yang berkaitan erat dengan tema/isi PDF namun menghadirkan sudut pandang atau situasi lanjutan.
- Buat 2 pertanyaan terbuka yang secara spesifik MENGACU PADA paragraf singkat tambahan tersebut (BUKAN pada teks bacaan utama) dan mendorong siswa memberi alasan atau penalaran logis.

3. Kuadran 3: Analisis Struktur Teks
- Siswa akan mengisi tabel "Ide Pokok", "Detail Pendukung", dan "Kesimpulan" berdasarkan "bacaan" utama (disiapkan otomatis oleh aplikasi, pastikan "bacaan" memiliki struktur ide pokok, detail pendukung, dan kesimpulan yang jelas).

4. Kuadran 4: Kosakata & Konteks
- Ambil 2 kalimat langsung dari "bacaan" utama, masing-masing memiliki 1 kata bermakna penting yang diapit tag <u>...</u> agar digarisbawahi (contoh: "Air hujan meresap ke dalam <u>pori-pori</u> tanah.").
- Tuliskan kata yang digarisbawahi tersebut pada properti "kata" (tanpa tag HTML).

Pastikan seluruh output menggunakan bahasa Indonesia yang baik, benar, dan sesuai usia siswa SD Kelas 6, lalu kembalikan dalam format JSON sesuai skema.
`;

    const schema: Schema = {
      type: Type.OBJECT,
      properties: {
        judul: {
          type: Type.STRING,
          description: "Judul singkat dan menarik untuk asesmen berdasarkan PDF",
        },
        bacaan: {
          type: Type.STRING,
          description: "Teks bacaan utama (hasil adaptasi atau teks asli PDF)",
        },
        kuadran1: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              pertanyaan: { type: Type.STRING },
              opsi: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "4 opsi pilihan ganda (A, B, C, D)",
              },
              jawaban: {
                type: Type.STRING,
                description: "Teks kunci jawaban yang persis sama dengan salah satu opsi",
              },
            },
            required: ["pertanyaan", "opsi", "jawaban"],
          },
          description: "Tepat 10 soal pilihan ganda pemahaman literal",
        },
        kuadran2: {
          type: Type.OBJECT,
          properties: {
            paragrafTambahan: { type: Type.STRING },
            pertanyaan1: { type: Type.STRING },
            pertanyaan2: { type: Type.STRING },
          },
          required: ["paragrafTambahan", "pertanyaan1", "pertanyaan2"],
        },
        kuadran4: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              kalimat: {
                type: Type.STRING,
                description:
                  "Kalimat dari bacaan dengan kata target diapit tag <u>...</u>",
              },
              kata: {
                type: Type.STRING,
                description: "Kata target yang digarisbawahi tanpa tag HTML",
              },
            },
            required: ["kalimat", "kata"],
          },
          description: "2 kalimat kosakata dan konteks",
        },
      },
      required: ["judul", "bacaan", "kuadran1", "kuadran2", "kuadran4"],
    };

    const data = await generateJsonContentWithFallback(ai, {
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      schema,
    });

    if (!data?.bacaan || !Array.isArray(data?.kuadran1)) {
      return res.status(502).json({
        error:
          "Respons Gemini tidak lengkap. Pastikan file PDF tidak terenkripsi dan berisi teks/gambar yang dapat dibaca.",
      });
    }

    res.json(data);
  } catch (error: any) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Gemini PDF Generation Error:", info.status, info.message);
    const fallbackMsg =
      info.status === 400
        ? "File PDF tidak dapat diproses oleh Gemini. Pastikan berkas berformat PDF yang valid dan tidak terkunci kata sandi."
        : "Gagal menyusun asesmen dari file PDF. Silakan coba lagi.";
    const formatted = formatGeminiClientError(error, fallbackMsg);
    res.status(formatted.status).json({ error: formatted.error });
  }
});

app.post("/api/extract-text-from-images", async (req, res) => {
  try {
    const { images, focusNote = "" } = req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key belum dikonfigurasi pada server." });
    }

    if (!Array.isArray(images) || images.length === 0) {
      return res
        .status(400)
        .json({ error: "Belum ada gambar jepretan kamera yang dikirim." });
    }

    if (images.length > 6) {
      return res.status(400).json({
        error: "Maksimal 6 gambar halaman sekaligus agar hasil pembacaan tetap akurat.",
      });
    }

    const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
    let totalBase64Len = 0;

    for (const img of images) {
      const raw = typeof img?.base64 === "string" ? img.base64.trim() : "";
      if (!raw) continue;
      const clean = raw.includes(",") ? raw.split(",")[1] : raw;
      totalBase64Len += clean.length;
      const mimeType =
        typeof img?.mimeType === "string" && img.mimeType.startsWith("image/")
          ? img.mimeType
          : "image/jpeg";
      imageParts.push({
        inlineData: {
          mimeType,
          data: clean,
        },
      });
    }

    if (imageParts.length === 0) {
      return res
        .status(400)
        .json({ error: "Data gambar tidak valid atau kosong." });
    }

    if (totalBase64Len > 23 * 1024 * 1024) {
      return res.status(413).json({
        error: "Total ukuran gambar terlalu besar. Kurangi jumlah foto atau gunakan resolusi standar.",
      });
    }

    const ai = getAiClient();

    const prompt = `
Anda adalah asisten OCR dan literasi pendidikan SD yang sangat teliti menggunakan kemampuan penglihatan (Vision).
Baca seluruh teks bacaan yang terdapat pada ${imageParts.length} gambar hasil foto kamera terlampir secara berurutan (dari gambar pertama hingga terakhir).
${focusNote ? `Catatan fokus dari guru: "${focusNote}"` : ""}

ATURAN KONVERSI TEKS:
1. Transkripsikan teks bacaan secara akurat dan lengkap dalam bahasa Indonesia yang rapi.
2. Gabungkan kalimat yang terpotong karena pergantian baris cetakan buku agar menjadi paragraf yang utuh dan nyaman dibaca, tanpa mengarang informasi baru yang tidak ada di gambar.
3. Abaikan nomor halaman, header/footer cetakan buku, atau noise di luar teks bacaan utama.
4. Usulkan "judul" bacaan yang sesuai (ambil judul asli di gambar jika ada, atau buat judul singkat jika tidak tercantum).
5. Berikan "catatanKualitas" singkat (1 kalimat) mengenai keterbacaan gambar (misalnya: "Seluruh teks terbaca dengan jelas." atau beri tahu jika ada bagian yang agak buram/terpotong agar guru bisa mengeceknya).

Kembalikan hasil dalam format JSON sesuai skema.
`;

    const schema: Schema = {
      type: Type.OBJECT,
      properties: {
        judul: {
          type: Type.STRING,
          description: "Judul bacaan yang terdeteksi dari gambar",
        },
        teksHasilBaca: {
          type: Type.STRING,
          description: "Teks bacaan lengkap hasil pembacaan Gemini Vision",
        },
        catatanKualitas: {
          type: Type.STRING,
          description: "Catatan singkat keterbacaan foto untuk pengecekan guru",
        },
      },
      required: ["judul", "teksHasilBaca", "catatanKualitas"],
    };

    const data = await generateJsonContentWithFallback(ai, {
      contents: {
        parts: [...imageParts, { text: prompt }],
      },
      schema,
    });

    if (!data?.teksHasilBaca || !String(data.teksHasilBaca).trim()) {
      return res.status(422).json({
        error:
          "Teks pada gambar tidak terbaca. Pastikan foto fokus, terang, dan tulisan terlihat jelas lalu coba lagi.",
      });
    }

    res.json(data);
  } catch (error: any) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Gemini Vision OCR Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal membaca teks dari gambar kamera. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

app.post("/api/generate-assessment-from-text", async (req, res) => {
  try {
    const {
      extractedText,
      mode = "original",
      topic = "",
      focusNote = "",
    } = req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key belum dikonfigurasi pada server." });
    }

    if (typeof extractedText !== "string" || !extractedText.trim()) {
      return res
        .status(400)
        .json({ error: "Teks bacaan hasil konversi tidak boleh kosong." });
    }

    const ai = getAiClient();

    const modeInstruction =
      mode === "original"
        ? `MODE TEKS ASLI TERVERIFIKASI GURU:
- Gunakan teks bacaan yang sudah diperiksa guru di bawah ini APA ADANYA secara utuh sebagai "bacaan" (jangan meringkas atau mengubah makna kalimatnya).`
        : `MODE ADAPTASI RAMAH SD (FASE C / KELAS 6):
- Susun ulang teks bacaan yang sudah diperiksa guru menjadi bacaan yang menarik, runtut, edukatif, dan ramah untuk murid SD Fase C Kelas 6 sepanjang sekitar 200-320 kata dalam 3-4 paragraf sebagai "bacaan".
- Pastikan seluruh fakta utama tetap akurat sesuai teks acuan guru.`;

    const prompt = `
Anda adalah seorang ahli pembuat asesmen kognitif literasi untuk murid SD Fase C (Kelas 6).
Berikut adalah teks bacaan acuan yang telah dikonversi dari foto kamera dan diperiksa langsung oleh guru:

"""
${extractedText.trim()}
"""

${topic ? `Judul/Topik yang diinginkan guru: "${topic}"` : "Usulkan judul asesmen yang singkat, jelas, dan menarik berdasarkan teks bacaan."}
${focusNote ? `Catatan/Fokus Khusus dari Guru: "${focusNote}"` : ""}

${modeInstruction}

Berdasarkan teks "bacaan" tersebut, susun soal lengkap dalam 4 kuadran Kognitif Literasi berikut:

1. Kuadran 1: Pemahaman Literal (WAJIB TEPAT 10 SOAL PILIHAN GANDA)
- Buat TEPAT 10 pertanyaan pilihan ganda yang bervariasi dan menyeluruh untuk mengukur kemampuan siswa menemukan informasi tersurat, memahami fakta, tokoh/objek, urutan kejadian, dan detail penting dari bacaan.
- Setiap soal WAJIB memiliki tepat 4 pilihan jawaban (diawali "A. ...", "B. ...", "C. ...", "D. ...").
- Sertakan kunci jawaban ("jawaban") yang sama persis dengan salah satu teks opsi di array "opsi".

2. Kuadran 2: Inferensi & Penalaran
- Buat 1 paragraf singkat tambahan (3-4 kalimat) yang berkaitan erat dengan tema teks bacaan namun menghadirkan sudut pandang atau situasi lanjutan.
- Buat 2 pertanyaan terbuka yang secara spesifik MENGACU PADA paragraf singkat tambahan tersebut (BUKAN pada teks bacaan utama) dan mendorong siswa memberi alasan atau penalaran logis.

3. Kuadran 3: Analisis Struktur Teks
- Siswa akan mengisi tabel "Ide Pokok", "Detail Pendukung", dan "Kesimpulan" berdasarkan "bacaan" utama.

4. Kuadran 4: Kosakata & Konteks
- Ambil 2 kalimat langsung dari "bacaan" utama, masing-masing memiliki 1 kata bermakna penting yang diapit tag <u>...</u> agar digarisbawahi.
- Tuliskan kata yang digarisbawahi tersebut pada properti "kata" (tanpa tag HTML).

Pastikan seluruh output menggunakan bahasa Indonesia yang baik, benar, dan sesuai usia siswa SD Kelas 6, lalu kembalikan dalam format JSON sesuai skema.
`;

    const schema: Schema = {
      type: Type.OBJECT,
      properties: {
        judul: {
          type: Type.STRING,
          description: "Judul singkat dan menarik untuk asesmen",
        },
        bacaan: {
          type: Type.STRING,
          description: "Teks bacaan utama (sesuai mode pilihan guru)",
        },
        kuadran1: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              pertanyaan: { type: Type.STRING },
              opsi: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "4 opsi pilihan ganda (A, B, C, D)",
              },
              jawaban: {
                type: Type.STRING,
                description: "Teks kunci jawaban yang persis sama dengan salah satu opsi",
              },
            },
            required: ["pertanyaan", "opsi", "jawaban"],
          },
          description: "Tepat 10 soal pilihan ganda pemahaman literal",
        },
        kuadran2: {
          type: Type.OBJECT,
          properties: {
            paragrafTambahan: { type: Type.STRING },
            pertanyaan1: { type: Type.STRING },
            pertanyaan2: { type: Type.STRING },
          },
          required: ["paragrafTambahan", "pertanyaan1", "pertanyaan2"],
        },
        kuadran4: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              kalimat: {
                type: Type.STRING,
                description:
                  "Kalimat dari bacaan dengan kata target diapit tag <u>...</u>",
              },
              kata: {
                type: Type.STRING,
                description: "Kata target yang digarisbawahi tanpa tag HTML",
              },
            },
            required: ["kalimat", "kata"],
          },
          description: "2 kalimat kosakata dan konteks",
        },
      },
      required: ["judul", "bacaan", "kuadran1", "kuadran2", "kuadran4"],
    };

    const data = await generateJsonContentWithFallback(ai, {
      contents: prompt,
      schema,
    });

    if (!data?.bacaan || !Array.isArray(data?.kuadran1)) {
      return res.status(502).json({
        error: "Respons Gemini tidak lengkap. Silakan coba susun ulang.",
      });
    }

    // If teacher chose original verified text, guarantee exact verified text is preserved
    if (mode === "original") {
      data.bacaan = extractedText.trim();
    }

    res.json(data);
  } catch (error: any) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Gemini Text-to-Assessment Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal menyusun asesmen 4 kuadran dari teks bacaan. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

const STRICT_OBJECTIVE_RUBRIC_RULE = `
PRINSIP PENILAIAN OBJEKTIF & KETAT ("APA ADANYA" TANPA BELAS KASIHAN PADA SKOR, NAMUN SOPAN & MEMBANGUN DALAM UMPAN BALIK):
1. KETEGASAN SKOR (SANGAT OBJEKTIF & KETAT):
   - JANGAN PERNAH memberikan "nilai kasihan" atau mengatrol skor hanya karena siswa masih anak SD atau sudah mencoba mengetik. Nilai WAJIB murni mencerminkan kebenaran dan kelengkapan jawaban dibanding fakta bacaan!
   - Gunakan patokan skor 1–10 ini secara TEGAS untuk Kuadran 2, Kuadran 3, dan Kuadran 4:
     * Skor 1–2: Kosong, tidak dijawab, jawaban ngawur/asal ketik (misal "ya", "tidak tahu", "asdf", 1–2 kata tanpa makna), atau menyimpang total dari bacaan.
     * Skor 3–4: Jawaban sangat singkat/dangkal, salah konsep, menebak tanpa fakta bacaan, atau hanya menjawab sebagian kecil (misal di K2 hanya menjawab 1 pertanyaan tanpa alasan, di K3 hanya mengisi 1 kolom dan isinya keliru, di K4 salah mengartikan kedua kata).
     * Skor 5–6: Jawaban menyentuh sedikit fakta bacaan tetapi tidak lengkap, tidak disertai alasan/bukti teks, atau hanya setengah bagian yang tepat (misal 1 dari 2 soal K2/K4 benar).
     * Skor 7–8: Jawaban sebagian besar benar dan sesuai isi bacaan, hanya ada kekurangan kecil pada rincian, alasan, atau ketepatan kalimat.
     * Skor 9–10: HANYA diberikan jika SEMUA bagian pada kuadran tersebut terjawab lengkap, tepat, jelas, dan terbukti langsung merujuk fakta bacaan/kalimat stimulus.
   - Jika 1 dari 2 pertanyaan/item kosong atau ngawur, skor MAKSIMAL kuadran tersebut adalah 5. Jika semua kosong/ngawur, WAJIB beri skor 1!
2. GAYA BAHASA UMPAN BALIK (TETAP SOPAN, HORMAT, & MEMBANGUN):
   - Meskipun skor diberikan secara sangat ketat dan apa adanya, DILARANG merendahkan, mengejek, atau memakai kata kasar/menyudutkan siswa.
   - Sampaikan kekurangan secara jujur, jelas, sopan, dan langsung disertai contoh jawaban acuan yang benar agar siswa tahu persis bagaimana memperbaikinya.
`;

const BANNED_SD_JARGON_RULE = `
LARANGAN KOSAKATA BERAT UNTUK BAGIAN REFLEKSI SISWA (refleksi_siswa):
- DILARANG KERAS menggunakan kata-kata abstrak atau akademik yang sulit dipahami anak SD, seperti: "implementasi", "kontekstual", "koherensi", "kohesi", "elaborasi", "komprehensif", "signifikan", "integrasi", "sintaksis", "argumentatif", "inkonsistensi", "substansi", "perspektif", "korelasi", "eksplisit", "implisit", "relevan", "optimal", "efektif", "objektif", "metodologi", "diksi", "konstruktif", "sistematis".
- Gantilah dengan bahasa anak SD kelas 4–6 yang sederhana, sopan, hangat, dan akrab, seperti: "isi bacaan", "cerita", "kalimat", "kata kunci", "alasan", "nyambung", "runtut", "jelas", "lengkap", "tepat", "huruf besar", "tanda titik", "tanda koma".
`;

const reflectionItemJsonSchema = {
  type: "object",
  properties: {
    yang_sudah_bagus: {
      type: "string",
      description:
        "Apresiasi sopan dan jujur memakai sapaan 'kamu' atas bagian yang benar/usaha yang terlihat (jika semua masih kosong/salah, tetap hargai usahamu mencoba lalu arahkan dengan sopan). Boleh menandai 1-2 kata penting dengan **...**.",
    },
    letak_kekurangan: {
      type: "string",
      description:
        "Penjelasan jujur, spesifik, dan sopan memakai sapaan 'kamu' tentang letak kesalahan atau bagian yang belum lengkap dengan bahasa anak SD. Boleh menandai 1-2 hal penting dengan **...**.",
    },
    contoh_perbaikan: {
      type: "string",
      description:
        "Contoh jawaban atau kalimat perbaikan yang BENAR dan konkret, langsung berkaitan dengan bacaan/paragraf/kosakata/topik pada asesmen ini agar siswa bisa langsung membacanya. Boleh menandai kata kunci penting dengan **...**.",
    },
    poin_penting: {
      type: "string",
      description:
        "1 kalimat pendek bahan refleksi utama yang perlu diingat 'kamu' untuk latihan berikutnya (bahasa sederhana anak SD).",
    },
  },
  required: [
    "yang_sudah_bagus",
    "letak_kekurangan",
    "contoh_perbaikan",
    "poin_penting",
  ],
};

function isVariedK1ContentServer(kuadran1: any): boolean {
  return Boolean(
    kuadran1 &&
      typeof kuadran1 === "object" &&
      !Array.isArray(kuadran1) &&
      Array.isArray(kuadran1.pg) &&
      Array.isArray(kuadran1.pgk) &&
      Array.isArray(kuadran1.bs) &&
      Array.isArray(kuadran1.jodohkan)
  );
}

function gradeVariedK1Server(kuadran1: any, answersK1: any) {
  const items: any[] = [];
  let nomor = 1;

  const pgList = Array.isArray(kuadran1?.pg) ? kuadran1.pg : [];
  pgList.forEach((q: any, idx: number) => {
    const selected = answersK1?.pg?.[idx];
    const hasAns = typeof selected === "number" && selected >= 0;
    const isCorrect = hasAns && selected === q.kunciIndex;
    const skorSoal = isCorrect ? 1 : 0;
    items.push({
      nomor: nomor++,
      jenis: "pg",
      jenisLabel: "Pilihan Ganda (5 Opsi)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status: !hasAns ? "TIDAK DIJAWAB" : isCorrect ? "BENAR" : "SALAH",
      ringkasanJawabanSiswa: hasAns
        ? `${OPTION_LETTERS_SERVER[selected] || ""}. ${q.opsi?.[selected] || ""}`
        : "(Tidak dijawab)",
      ringkasanKunci: `${OPTION_LETTERS_SERVER[q.kunciIndex] || ""}. ${
        q.opsi?.[q.kunciIndex] || ""
      }`,
    });
  });

  const pgkList = Array.isArray(kuadran1?.pgk) ? kuadran1.pgk : [];
  pgkList.forEach((q: any, idx: number) => {
    const selectedArr: number[] = Array.isArray(answersK1?.pgk?.[idx])
      ? (Array.from(new Set(answersK1.pgk[idx])) as number[]).sort((a, b) => a - b)
      : [];
    const keySet = new Set<number>(
      Array.isArray(q.kunciIndices) ? q.kunciIndices : []
    );
    const hasAns = selectedArr.length > 0;
    let rightSelected = 0;
    let wrongSelected = 0;
    selectedArr.forEach((optIdx) => {
      if (keySet.has(optIdx)) rightSelected += 1;
      else wrongSelected += 1;
    });
    const keyCount = Math.max(1, keySet.size);
    const rawRatio = Math.max(0, (rightSelected - wrongSelected * 0.5) / keyCount);
    const skorSoal =
      rightSelected === keyCount && wrongSelected === 0
        ? 1
        : Number(Math.min(0.9, rawRatio).toFixed(2));
    const status = !hasAns
      ? "TIDAK DIJAWAB"
      : skorSoal === 1
      ? "BENAR"
      : skorSoal > 0
      ? "SEBAGIAN"
      : "SALAH";

    items.push({
      nomor: nomor++,
      jenis: "pgk",
      jenisLabel: "Pilihan Ganda Kompleks (3 dari 5)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status,
      ringkasanJawabanSiswa: hasAns
        ? selectedArr
            .map((i) => `${OPTION_LETTERS_SERVER[i] || ""}. ${q.opsi?.[i] || ""}`)
            .join(" | ")
        : "(Tidak dijawab)",
      ringkasanKunci: Array.from(keySet)
        .sort((a, b) => a - b)
        .map((i) => `${OPTION_LETTERS_SERVER[i] || ""}. ${q.opsi?.[i] || ""}`)
        .join(" | "),
    });
  });

  const bsList = Array.isArray(kuadran1?.bs) ? kuadran1.bs : [];
  bsList.forEach((q: any, idx: number) => {
    const ansMap = answersK1?.bs?.[idx] || {};
    const stmts = Array.isArray(q.pernyataan) ? q.pernyataan : [];
    let answered = 0;
    let correct = 0;
    const studentParts: string[] = [];
    const keyParts: string[] = [];

    stmts.forEach((st: any, sIdx: number) => {
      const val = ansMap[sIdx];
      if (typeof val === "boolean") {
        answered += 1;
        if (val === Boolean(st.benar)) correct += 1;
        studentParts.push(`P${sIdx + 1}: ${val ? "Benar" : "Salah"}`);
      } else {
        studentParts.push(`P${sIdx + 1}: (Kosong)`);
      }
      keyParts.push(`P${sIdx + 1}: ${st.benar ? "Benar" : "Salah"}`);
    });

    const totalStmts = Math.max(1, stmts.length);
    const skorSoal = Number((correct / totalStmts).toFixed(2));
    const status =
      answered === 0
        ? "TIDAK DIJAWAB"
        : correct === totalStmts
        ? "BENAR"
        : correct > 0
        ? "SEBAGIAN"
        : "SALAH";

    items.push({
      nomor: nomor++,
      jenis: "bs",
      jenisLabel: "Benar / Salah (3 Pernyataan)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status,
      ringkasanJawabanSiswa: studentParts.join(", "),
      ringkasanKunci: keyParts.join(", "),
    });
  });

  const matchList = Array.isArray(kuadran1?.jodohkan) ? kuadran1.jodohkan : [];
  matchList.forEach((q: any, idx: number) => {
    const ansMap = answersK1?.jodohkan?.[idx] || {};
    const lefts = Array.isArray(q.kiri) ? q.kiri : [];
    const rights = Array.isArray(q.kanan) ? q.kanan : [];
    const keys = Array.isArray(q.kunciPasangan) ? q.kunciPasangan : [];
    let answered = 0;
    let correct = 0;
    const studentParts: string[] = [];
    const keyParts: string[] = [];

    lefts.forEach((leftText: string, lIdx: number) => {
      const chosenRight = ansMap[lIdx];
      const correctRight = keys[lIdx];
      if (typeof chosenRight === "number" && chosenRight >= 0) {
        answered += 1;
        if (chosenRight === correctRight) correct += 1;
        studentParts.push(`${leftText} → ${rights[chosenRight] || "?"}`);
      } else {
        studentParts.push(`${leftText} → (Belum dihubungkan)`);
      }
      keyParts.push(`${leftText} → ${rights[correctRight] || "?"}`);
    });

    const totalPairs = Math.max(1, lefts.length);
    const skorSoal = Number((correct / totalPairs).toFixed(2));
    const status =
      answered === 0
        ? "TIDAK DIJAWAB"
        : correct === totalPairs
        ? "BENAR"
        : correct > 0
        ? "SEBAGIAN"
        : "SALAH";

    items.push({
      nomor: nomor++,
      jenis: "jodohkan",
      jenisLabel: "Menjodohkan (4 Pasangan)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status,
      ringkasanJawabanSiswa: studentParts.join(" | "),
      ringkasanKunci: keyParts.join(" | "),
    });
  });

  const totalSoal = Math.max(1, items.length);
  const poinDiperoleh = Number(
    items.reduce((acc, it) => acc + it.skorSoal, 0).toFixed(2)
  );
  const skorSkala10 = Math.max(
    1,
    Math.min(10, Math.round((poinDiperoleh / totalSoal) * 10))
  );

  return {
    totalSoal: items.length,
    poinDiperoleh,
    skorSkala10: items.length > 0 ? skorSkala10 : 1,
    benarPenuh: items.filter((i) => i.status === "BENAR").length,
    sebagianBenar: items.filter((i) => i.status === "SEBAGIAN").length,
    salahAtauKosong: items.filter(
      (i) => i.status === "SALAH" || i.status === "TIDAK DIJAWAB"
    ).length,
    items,
  };
}

async function analyzeReadingWithStrictRubric(
  ai: GoogleGenAI,
  params: {
    modeLabel: string;
    token?: string;
    topic?: string;
    title?: string;
    content: any;
    answers: any;
    k1Summary?: any;
  }
) {
  const { modeLabel, token, topic, title, content, answers } = params;
  const isVariedK1 = isVariedK1ContentServer(content?.kuadran1);

  let deterministicK1Score = 1;
  let k1PromptBlock = "";

  if (isVariedK1) {
    const computedK1 =
      params.k1Summary && Array.isArray(params.k1Summary.items) && params.k1Summary.items.length > 0
        ? params.k1Summary
        : gradeVariedK1Server(content.kuadran1, answers?.kuadran1);
    deterministicK1Score = Math.max(
      1,
      Math.min(10, Math.round(Number(computedK1.skorSkala10) || 1))
    );
    k1PromptBlock = `KUADRAN 1 — Pemahaman Isi Bacaan (8 Soal: 2 PG 5 opsi, 2 PGK 3 dari 5, 2 Benar/Salah, 2 Menjodohkan 4 pasangan):
Skor Kuadran 1 sudah dihitung eksak oleh sistem: ${deterministicK1Score}/10 (${computedK1.poinDiperoleh ?? 0} dari ${computedK1.totalSoal ?? 8} poin).
WAJIB gunakan skor_kuadran1 = ${deterministicK1Score}.
Rincian Hasil Per Soal K1:
${JSON.stringify(computedK1.items || [], null, 2)}`;
  } else {
    const k1Questions = Array.isArray(content?.kuadran1) ? content.kuadran1 : [];
    const k1Answers = answers?.kuadran1 || {};
    let correctCount = 0;
    const k1Comparison = k1Questions.map((q: any, idx: number) => {
      const studentAns =
        k1Answers[idx] !== undefined ? String(k1Answers[idx]) : "";
      const correctKey = String(q?.kunciJawaban || q?.jawaban || "");
      const normStudent = studentAns.trim().toLowerCase();
      const normKey = correctKey.trim().toLowerCase();
      const isCorrect =
        normKey.length > 0 &&
        (normStudent === normKey ||
          normStudent.replace(/^[a-e]\.\s*/i, "") === normKey.replace(/^[a-e]\.\s*/i, ""));
      if (isCorrect) correctCount += 1;
      return {
        nomor: idx + 1,
        pertanyaan: q?.pertanyaan || "",
        pilihan: q?.opsi || q?.pilihan || [],
        kunciJawaban: correctKey,
        jawabanSiswa: studentAns || "(Tidak dijawab)",
        status: !studentAns ? "TIDAK DIJAWAB" : isCorrect ? "BENAR" : "SALAH",
      };
    });
    deterministicK1Score =
      k1Questions.length > 0
        ? Math.max(1, Math.min(10, Math.round((correctCount / k1Questions.length) * 10)))
        : 1;
    k1PromptBlock = `KUADRAN 1 — Pemahaman Literal (Pilihan Ganda):
Skor Kuadran 1 sudah dihitung eksak oleh sistem: ${deterministicK1Score}/10 (${correctCount} benar dari ${k1Questions.length} soal).
WAJIB gunakan skor_kuadran1 = ${deterministicK1Score}.
Rincian Hasil Per Soal K1:
${JSON.stringify(k1Comparison, null, 2)}`;
  }

  const k2Content = content?.kuadran2 || {};
  const k2Answers = answers?.kuadran2 || {};
  const k3Answers = answers?.kuadran3 || {};
  const k4Questions = Array.isArray(content?.kuadran4) ? content.kuadran4 : [];
  const k4Answers = answers?.kuadran4 || {};

  const k4Comparison = k4Questions.map((item: any, idx: number) => ({
    nomor: idx + 1,
    kalimat: item?.kalimat || "",
    kataTarget: item?.kata || "",
    jawabanSiswa:
      k4Answers[idx] !== undefined && String(k4Answers[idx]).trim()
        ? String(k4Answers[idx])
        : "(Tidak dijawab)",
  }));

  const systemInstruction = `
Anda adalah guru spesialis literasi SD Fase C (kelas 4–6) yang SANGAT OBJEKTIF, JUJUR, dan KETAT dalam memberi nilai, namun selalu berbicara dengan SOPAN, HANGAT, dan MEMBANGUN dalam membimbing siswa.
${STRICT_OBJECTIVE_RUBRIC_RULE}
Anda WAJIB menghasilkan DUA gaya bahasa berbeda secara jelas dalam satu JSON:
1. BAGIAN LAPORAN CETAK RESMI & ANALISIS GURU (field: deskripsi_kuadran1..4, contoh_perbaikan_kuadran1..4, kesimpulan):
   - WAJIB menggunakan kata "siswa" (DILARANG memakai "kamu" atau "Ananda").
   - WAJIB menggunakan bahasa Indonesia yang BAKU, OBJEKTIF, SOPAN, dan lugas.
   - Jelaskan capaian dan kekurangan secara apa adanya sesuai data jawaban siswa, dan pada contoh_perbaikan_kuadran1..4 WAJIB berikan contoh perbaikan jawaban yang benar merujuk langsung pada bacaan utama, paragraf tambahan K2, dan kalimat bergaris bawah K4.
2. BAGIAN REFLEKSI HALAMAN SISWA (field: refleksi_siswa, TERMASUK refleksi_siswa.contoh_acuan_kuadran):
   - WAJIB menggunakan kata sapaan "kamu" ("Kamu sudah...", "Jawabanmu...", "Coba kamu lihat...", "Di cerita tadi..."). DILARANG KERAS memakai kata "siswa" atau "peserta didik" di seluruh bagian refleksi_siswa.
   - Gunakan bahasa anak SD yang sopan, ramah, jujur, dan sangat mudah dimengerti.
   - WAJIB menyertakan contoh perbaikan acuan yang LANGSUNG mengacu pada isi cerita, paragraf tambahan, dan kalimat kosakata pada bacaan ini agar anak bisa membandingkan jawabannya sendiri secara nyata (khususnya untuk Kuadran 2, Kuadran 3, dan Kuadran 4).
   - WAJIB menandai kata kunci, bagian penting, atau fakta bacaan yang perlu diperhatikan dengan tanda **...** (minimal 1–3 penekanan per bagian) agar tampil berwarna-warni sebagai penekanan refleksi anak!
${BANNED_SD_JARGON_RULE}
`;

  const prompt = `
Evaluasi hasil ${modeLabel} berikut secara SANGAT OBJEKTIF, KETAT pada skor (apa adanya tanpa nilai kasihan), namun SOPAN dan MEMBANGUN pada umpan balik serta saran jawabannya.

INFORMASI KEGIATAN:
- Jenis Kegiatan: ${modeLabel}
- Token: ${token || "Latihan Mandiri (Tanpa Token)"}
- Topik: ${topic || "-"}
- Judul: ${title || content?.judul || "-"}

BACAAN UTAMA:
${content?.bacaan || "(Bacaan tidak tersedia)"}

${k1PromptBlock}

KUADRAN 2 (Inferensi & Penalaran — WAJIB mengacu pada Paragraf Tambahan):
Paragraf Tambahan: ${k2Content?.paragrafTambahan || "-"}
Pertanyaan 1: ${k2Content?.pertanyaan1 || "-"}
Jawaban Siswa 1: ${k2Answers?.p1 || "(Tidak dijawab)"}
Pertanyaan 2: ${k2Content?.pertanyaan2 || "-"}
Jawaban Siswa 2: ${k2Answers?.p2 || "(Tidak dijawab)"}

KUADRAN 3 (Analisis Struktur Teks — WAJIB mengacu pada Bacaan Utama):
Ide Pokok: ${k3Answers?.idePokok || "(Tidak dijawab)"}
Detail Pendukung: ${k3Answers?.detailPendukung || "(Tidak dijawab)"}
Kesimpulan: ${k3Answers?.kesimpulan || "(Tidak dijawab)"}

KUADRAN 4 (Kosakata & Makna Kata — WAJIB mengacu pada Kalimat Bacaan):
${JSON.stringify(k4Comparison, null, 2)}

PETUNJUK KHUSUS PENILAIAN & CONTOH PERBAIKAN ACUAN (WAJIB DIPATUHI):
1. WAJIB gunakan skor_kuadran1 = ${deterministicK1Score}.
2. Untuk skor_kuadran2, skor_kuadran3, dan skor_kuadran4: nilai secara KETAT dan APA ADANYA mengikuti rubrik 1–10 (kosong/asal/ngawur = 1–2; sangat kurang/salah = 3–4; setengah tepat/tanpa alasan = 5–6; baik dengan sedikit celah = 7–8; lengkap tepat dengan bukti bacaan = 9–10).
3. Pada refleksi_siswa.contoh_acuan_kuadran (SEMUA pakai sapaan "kamu", bahasa sopan & ramah anak SD, dan tanda **...** untuk menandai hal penting):
   - kuadran2: WAJIB berisi TEPAT 2 item berurutan ("Pertanyaan 1" dan "Pertanyaan 2"). Masing-masing berisi:
     * contoh_jawaban_acuan: contoh jawaban lengkap dan tepat berdasarkan Paragraf Tambahan (pakai **...** untuk kata kunci jawaban).
     * bukti_dari_bacaan: petunjuk nyata dari Paragraf Tambahan yang menjadi alasan/dasar jawaban (pakai **...**).
     * tips_kamu: 1 kalimat sopan & membangun menyapa "kamu" yang membandingkan jawabanmu dengan contoh acuan tersebut.
   - kuadran3: WAJIB berisi TEPAT 3 item berurutan ("Ide Pokok", "Detail Pendukung", "Kesimpulan"). Masing-masing berisi:
     * contoh_jawaban_acuan: contoh isian acuan yang benar untuk Bacaan Utama di atas (untuk Detail Pendukung sebutkan 2–3 rincian konkret dari cerita, pakai **...**).
     * bukti_dari_bacaan: petunjuk bagian cerita dari Bacaan Utama tempat informasi itu ditemukan (pakai **...**).
     * tips_kamu: 1 kalimat sopan & membangun menyapa "kamu" agar bisa memperbaiki atau melengkapi jawabanmu.
   - kuadran4: WAJIB berisi ${k4Comparison.length || 2} item sesuai urutan kata target di Kuadran 4. Masing-masing berisi:
     * kata: kata target yang digarisbawahi.
     * arti_acuan: arti kata yang benar dan mudah dimengerti anak SD sesuai kalimat pada bacaan (pakai **...** pada inti maknanya).
     * contoh_kalimat_serupa: 1 kalimat baru yang dekat dengan keseharian anak SD menggunakan kata tersebut (tandai kata target dengan **...**).
     * tips_kamu: 1 kalimat sopan & membangun menyapa "kamu" untuk mencocokkan arti jawabanmu dengan makna di kalimat cerita.
4. Pada contoh perbaikan K1, sebutkan secara spesifik soal yang masih salah/sebagian/kosong beserta jawaban benarnya sesuai isi bacaan.
5. Kembalikan JSON valid sesuai skema.
`;

  const schema = {
    type: "object",
    properties: {
      skor_kuadran1: { type: "integer" },
      deskripsi_kuadran1: { type: "string" },
      contoh_perbaikan_kuadran1: { type: "string" },
      skor_kuadran2: { type: "integer" },
      deskripsi_kuadran2: { type: "string" },
      contoh_perbaikan_kuadran2: { type: "string" },
      skor_kuadran3: { type: "integer" },
      deskripsi_kuadran3: { type: "string" },
      contoh_perbaikan_kuadran3: { type: "string" },
      skor_kuadran4: { type: "integer" },
      deskripsi_kuadran4: { type: "string" },
      contoh_perbaikan_kuadran4: { type: "string" },
      rata_rata: { type: "number" },
      kesimpulan: { type: "string" },
      refleksi_siswa: {
        type: "object",
        properties: {
          kuadran1: reflectionItemJsonSchema,
          kuadran2: reflectionItemJsonSchema,
          kuadran3: reflectionItemJsonSchema,
          kuadran4: reflectionItemJsonSchema,
          contoh_acuan_kuadran: {
            type: "object",
            properties: {
              kuadran2: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    contoh_jawaban_acuan: { type: "string" },
                    bukti_dari_bacaan: { type: "string" },
                    tips_kamu: { type: "string" },
                  },
                  required: [
                    "label",
                    "contoh_jawaban_acuan",
                    "bukti_dari_bacaan",
                    "tips_kamu",
                  ],
                },
              },
              kuadran3: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    bagian: { type: "string" },
                    contoh_jawaban_acuan: { type: "string" },
                    bukti_dari_bacaan: { type: "string" },
                    tips_kamu: { type: "string" },
                  },
                  required: [
                    "bagian",
                    "contoh_jawaban_acuan",
                    "bukti_dari_bacaan",
                    "tips_kamu",
                  ],
                },
              },
              kuadran4: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    kata: { type: "string" },
                    arti_acuan: { type: "string" },
                    contoh_kalimat_serupa: { type: "string" },
                    tips_kamu: { type: "string" },
                  },
                  required: [
                    "kata",
                    "arti_acuan",
                    "contoh_kalimat_serupa",
                    "tips_kamu",
                  ],
                },
              },
            },
            required: ["kuadran2", "kuadran3", "kuadran4"],
          },
          pesan_penutup: { type: "string" },
          hal_utama_diingat: { type: "array", items: { type: "string" } },
        },
        required: [
          "kuadran1",
          "kuadran2",
          "kuadran3",
          "kuadran4",
          "contoh_acuan_kuadran",
          "pesan_penutup",
          "hal_utama_diingat",
        ],
      },
    },
    required: [
      "skor_kuadran1",
      "deskripsi_kuadran1",
      "contoh_perbaikan_kuadran1",
      "skor_kuadran2",
      "deskripsi_kuadran2",
      "contoh_perbaikan_kuadran2",
      "skor_kuadran3",
      "deskripsi_kuadran3",
      "contoh_perbaikan_kuadran3",
      "skor_kuadran4",
      "deskripsi_kuadran4",
      "contoh_perbaikan_kuadran4",
      "rata_rata",
      "kesimpulan",
      "refleksi_siswa",
    ],
  };

  const data = await createJsonInteractionWithFallback(ai, {
    systemInstruction,
    input: prompt,
    schema,
  });

  // Enforce exact deterministic K1 score and exact average
  data.skor_kuadran1 = deterministicK1Score;
  const s2 = Math.max(1, Math.min(10, Number(data.skor_kuadran2) || 1));
  const s3 = Math.max(1, Math.min(10, Number(data.skor_kuadran3) || 1));
  const s4 = Math.max(1, Math.min(10, Number(data.skor_kuadran4) || 1));
  data.skor_kuadran2 = Math.round(s2);
  data.skor_kuadran3 = Math.round(s3);
  data.skor_kuadran4 = Math.round(s4);
  data.rata_rata = Number(
    (
      (deterministicK1Score +
        data.skor_kuadran2 +
        data.skor_kuadran3 +
        data.skor_kuadran4) /
      4
    ).toFixed(1)
  );

  return data;
}

app.post("/api/analyze-response", async (req, res) => {
  try {
    const { assessment, response: studentResponse, k1Summary } = req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key is not configured." });
    }

    const ai = getAiClient();
    const assessmentTitle =
      assessment?.title ||
      assessment?.content?.judul ||
      assessment?.topic ||
      "Asesmen Membaca";
    const modeLabel =
      assessment?.type === "reading_pdf"
        ? "Asesmen Kognitif Membaca & Menjawab (PDF / Teks Bacaan)"
        : "Asesmen Kognitif Membaca & Menjawab";

    const data = await analyzeReadingWithStrictRubric(ai, {
      modeLabel,
      token: assessment?.token,
      topic: assessment?.topic || assessmentTitle,
      title: assessmentTitle,
      content: assessment?.content || {},
      answers: studentResponse?.answers || {},
      k1Summary: k1Summary || studentResponse?.k1Summary,
    });

    res.json(data);
  } catch (error) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Gemini Analysis Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal menganalisis jawaban siswa dengan Gemini. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

app.post("/api/generate-vocabulary", async (req, res) => {
  try {
    const { topic } = req.body;

    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key is not configured." });
    }

    const ai = getAiClient();

    const prompt = `
Anda adalah seorang ahli bahasa dan pendidik untuk anak SD kelas 6.
Buatlah 15 kosa kata acak namun saling berkorelasi yang berkaitan dengan topik: "${topic || "Lingkungan"}".
Kosa kata tersebut bisa berupa kata benda, kata kerja, atau kata sifat yang akan digunakan murid untuk menyusun paragraf.

Kembalikan hasil dalam bentuk JSON yang sesuai dengan skema yang diberikan, yaitu sebuah array berisi 15 string kosa kata.
`;

    const schema: Schema = {
      type: Type.OBJECT,
      properties: {
        kosaKata: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "15 kosa kata yang berkaitan dengan topik",
        },
      },
      required: ["kosaKata"],
    };

    const data = await generateJsonContentWithFallback(ai, {
      contents: prompt,
      schema,
    });
    res.json(data);
  } catch (error) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Gemini Vocabulary Generation Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal membuat daftar kosa kata dengan Gemini. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

app.post("/api/analyze-freewriting", async (req, res) => {
  try {
    const { assessment, response: studentResponse } = req.body;

    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key is not configured." });
    }

    const ai = getAiClient();

    const topicText =
      assessment?.topic || assessment?.title || "Menulis Bebas";
    const vocabBank = Array.isArray(assessment?.content?.kosaKata)
      ? assessment.content.kosaKata.join(", ")
      : "-";
    const selectedWords = Array.isArray(
      studentResponse?.answers?.freewriting?.selectedWords
    )
      ? studentResponse.answers.freewriting.selectedWords.join(", ")
      : "(Tidak memilih kosa kata)";
    const idePokok = studentResponse?.answers?.kuadran2?.idePokok || "";
    const detailPendukung = Array.isArray(
      studentResponse?.answers?.kuadran2?.detailPendukung
    )
      ? studentResponse.answers.kuadran2.detailPendukung
          .filter(Boolean)
          .join(", ")
      : studentResponse?.answers?.kuadran2?.detailPendukung || "";
    const kesimpulanKerangka =
      studentResponse?.answers?.kuadran2?.kesimpulan || "";
    const paragrafSiswa = studentResponse?.answers?.kuadran3?.paragraf || "";
    const activityLogs =
      Array.isArray(studentResponse?.answers?.freewriting?.activityLogs) &&
      studentResponse.answers.freewriting.activityLogs.length > 0
        ? studentResponse.answers.freewriting.activityLogs.join("\n")
        : "Tidak ada aktivitas mencurigakan.";

    const systemInstruction = `
Anda adalah guru spesialis literasi SD yang SANGAT OBJEKTIF, JUJUR, dan KETAT (tanpa nilai kasihan) saat menilai tugas menulis bebas berbasis kosa kata, namun selalu menyampaikan umpan balik secara SOPAN, HANGAT, dan MEMBANGUN.
PRINSIP PENILAIAN MENULIS BEBAS:
- Skor tiap aspek WAJIB mencerminkan kenyataan tulisan siswa apa adanya (jika kosong, ngawur, tidak sesuai topik, atau kosa kata kurang dari 70%, WAJIB beri 0 tanpa toleransi).
- Meskipun skor sangat tegas, gaya bahasa saran dan koreksi tetap sopan, menghargai usaha siswa, dan memberikan contoh perbaikan yang jelas.
Anda WAJIB menghasilkan DUA gaya bahasa berbeda secara jelas dalam satu JSON:
1. BAGIAN LAPORAN CETAK RESMI & ANALISIS GURU (field: rincian.analisis_*, rincian.contoh_perbaikan_*, kelebihan, perlu_perbaikan, umpan_balik, deteksi_ai):
   - WAJIB menggunakan kata "siswa" (DILARANG memakai "kamu" atau "Ananda").
   - WAJIB menggunakan bahasa Indonesia yang BAKU, OBJEKTIF, SOPAN, dan lugas.
   - Setiap contoh perbaikan baku WAJIB memberikan contoh kalimat/kerangka yang benar berdasarkan topik, kosa kata pilihan, dan tulisan siswa pada token ini.
2. BAGIAN REFLEKSI HALAMAN SISWA (field: refleksi_siswa):
   - WAJIB menggunakan kata sapaan "kamu" (contoh: "Tulisanmu...", "Kamu sudah...", "Coba kamu lengkapi..."). DILARANG memakai kata "siswa" atau "peserta didik" di bagian refleksi_siswa.
   - Gunakan bahasa anak SD kelas 4–6 yang sopan, sederhana, hangat, dan mudah dipahami.
   - Selain menjelaskan letak kekurangan secara jujur dan sopan, WAJIB memberikan contoh perbaikan kalimat/kerangka yang benar yang langsung memakai topik dan kosa kata pada token ini agar siswa bisa langsung membaca dan menirunya.
   - Tandai 1–2 frasa paling penting menggunakan **...** agar tampil berwarna sebagai penekanan bahan refleksi siswa.
${BANNED_SD_JARGON_RULE}
`;

    const prompt = `
Evaluasi hasil tugas menulis bebas berikut secara kritis, jujur, dan membangun.

INFORMASI TOKEN ASESMEN:
- Token: ${assessment?.token || "-"}
- Topik: ${topicText}
- Bank 15 Kosa Kata Stimulus: ${vocabBank}
- Kosa Kata yang Dipilih Siswa: ${selectedWords}

KERANGKA & TULISAN SISWA:
- Ide Pokok: ${idePokok || "(Kosong)"}
- Detail Pendukung: ${detailPendukung || "(Kosong)"}
- Kesimpulan Kerangka: ${kesimpulanKerangka || "(Kosong)"}
- Paragraf Buatan Siswa: ${paragrafSiswa || "(Kosong)"}

LOG AKTIVITAS MENCURIGAKAN (COPY-PASTE):
${activityLogs}

ATURAN PENILAIAN KETAT (WAJIB DIIKUTI):
1. PERIKSA KEMATANGAN KERANGKA BERPIKIR: Baca "Ide Pokok", "Detail Pendukung", dan "Kesimpulan Kerangka". Jika isinya hanya kata asalan (seperti "ok", "ya", dll), tidak bermakna, atau kosong, WAJIB berikan skor 0 pada "kesesuaian_topik" dan "ide_pokok_detail".
2. SINKRONISASI: Bandingkan langsung antara "Paragraf Buatan Siswa" dengan kerangka. Paragraf harus dikembangkan DARI kerangka.
3. DETEKSI AI: Analisis gaya bahasa, kosa kata, struktur kalimat, log copy-paste, serta jarak kualitas antara kerangka dan paragraf untuk menilai kemungkinan teks hasil generate AI (sertakan persentase dan alasan logis baku di deteksi_ai).
4. Jika paragraf TIDAK SINKRON, BERBEDA TOPIK, atau kerangka asal-asalan, WAJIB berikan skor 0 pada "kesesuaian_topik" dan "ide_pokok_detail".

RUBRIK PENILAIAN (Skor maksimal 10, kelipatan 0.5):
1. Kesesuaian dengan Topik (0–2 poin):
   - 2: Seluruh isi paragraf sesuai topik DAN sinkron dengan kerangka yang matang.
   - 1: Sebagian besar sesuai tetapi ada bagian kurang nyambung dengan topik/kerangka.
   - 0: Kerangka asal-asalan, tidak sesuai topik, atau tidak sinkron dengan kerangka.
2. Penggunaan Kosa Kata (0–2 poin):
   - 2: Semua kosa kata pilihan digunakan dengan benar dalam paragraf.
   - 1: Sebagian besar digunakan (minimal 70%).
   - 0: Kurang dari 70% digunakan.
3. Ide Pokok dan Detail Pendukung (0–2 poin):
   - 2: Kerangka jelas dan paragraf dikembangkan utuh dari Ide Pokok & Detail Pendukung.
   - 1: Kerangka ada namun kurang rinci atau pengembangan di paragraf belum penuh.
   - 0: Kerangka kosong/asal-asalan atau paragraf tidak dikembangkan dari kerangka.
4. Keruntutan Paragraf (0–2 poin):
   - 2: Kalimat saling menyambung runtut dan mudah dipahami.
   - 1: Cukup runtut tetapi masih ada lompatan cerita/ide.
   - 0: Kalimat tidak runtut.
5. Ejaan, Tanda Baca, dan Kesimpulan (0–2 poin):
   - 2: Huruf kapital, ejaan, tanda titik/koma tepat, dan ada kalimat kesimpulan yang selaras dengan kerangka.
   - 1: Ada beberapa kesalahan ejaan/tanda baca kecil atau kesimpulan kurang selaras.
   - 0: Banyak kesalahan ejaan/tanda baca dan tidak ada kesimpulan.

Interpretasi nilai_akhir: 9–10 (Sangat Baik), 7–8.5 (Baik), 5–6.5 (Cukup), 3–4.5 (Perlu Bimbingan), 0–2.5 (Perlu Pendampingan Intensif).

PENTING UNTUK CONTOH PERBAIKAN:
- Contoh perbaikan pada setiap aspek WAJIB langsung berkaitan dengan topik "${topicText}", kosa kata pilihan (${selectedWords}), serta kalimat nyata dari paragraf/kerangka siswa di atas (misalnya menunjukkan contoh kalimat perbaikan ejaan dari kalimat siswa, contoh kalimat yang memasukkan kosa kata yang belum dipakai, atau contoh kalimat kesimpulan yang cocok).
- Kembalikan JSON valid sesuai skema.
`;

    const schema = {
      type: "object",
      properties: {
        nilai_akhir: { type: "number" },
        kategori: { type: "string" },
        rincian: {
          type: "object",
          properties: {
            kesesuaian_topik: { type: "number" },
            analisis_kesesuaian_topik: {
              type: "string",
              description:
                "Evaluasi baku dan objektif memakai kata 'siswa' untuk laporan cetak.",
            },
            contoh_perbaikan_kesesuaian_topik: {
              type: "string",
              description:
                "Contoh perbaikan kalimat/ide yang sesuai topik dan kerangka dalam bahasa baku merujuk topik token ini.",
            },
            penggunaan_kosakata: { type: "number" },
            analisis_penggunaan_kosakata: {
              type: "string",
              description:
                "Evaluasi baku dan objektif memakai kata 'siswa' untuk laporan cetak.",
            },
            contoh_perbaikan_penggunaan_kosakata: {
              type: "string",
              description:
                "Contoh kalimat perbaikan yang menggunakan kosa kata pilihan siswa secara tepat dalam bahasa baku.",
            },
            ide_pokok_detail: { type: "number" },
            analisis_ide_pokok_detail: {
              type: "string",
              description:
                "Evaluasi baku dan objektif memakai kata 'siswa' untuk laporan cetak.",
            },
            contoh_perbaikan_ide_pokok_detail: {
              type: "string",
              description:
                "Contoh Ide Pokok dan Detail Pendukung yang tepat sesuai topik token ini dalam bahasa baku.",
            },
            keruntutan: { type: "number" },
            analisis_keruntutan: {
              type: "string",
              description:
                "Evaluasi baku dan objektif memakai kata 'siswa' untuk laporan cetak.",
            },
            contoh_perbaikan_keruntutan: {
              type: "string",
              description:
                "Contoh perbaikan urutan/sambungan kalimat dari paragraf siswa dalam bahasa baku.",
            },
            ejaan_kesimpulan: { type: "number" },
            analisis_ejaan_kesimpulan: {
              type: "string",
              description:
                "Evaluasi baku dan objektif memakai kata 'siswa' untuk laporan cetak.",
            },
            contoh_perbaikan_ejaan_kesimpulan: {
              type: "string",
              description:
                "Contoh perbaikan ejaan/tanda baca dan kalimat kesimpulan yang tepat dari tulisan siswa dalam bahasa baku.",
            },
          },
          required: [
            "kesesuaian_topik",
            "analisis_kesesuaian_topik",
            "contoh_perbaikan_kesesuaian_topik",
            "penggunaan_kosakata",
            "analisis_penggunaan_kosakata",
            "contoh_perbaikan_penggunaan_kosakata",
            "ide_pokok_detail",
            "analisis_ide_pokok_detail",
            "contoh_perbaikan_ide_pokok_detail",
            "keruntutan",
            "analisis_keruntutan",
            "contoh_perbaikan_keruntutan",
            "ejaan_kesimpulan",
            "analisis_ejaan_kesimpulan",
            "contoh_perbaikan_ejaan_kesimpulan",
          ],
        },
        kosakata_digunakan: { type: "array", items: { type: "string" } },
        kosakata_belum_digunakan: { type: "array", items: { type: "string" } },
        kelebihan: {
          type: "array",
          items: { type: "string" },
          description:
            "Daftar poin kekuatan tulisan siswa dalam bahasa baku dan objektif memakai kata 'siswa'.",
        },
        perlu_perbaikan: {
          type: "array",
          items: { type: "string" },
          description:
            "Daftar poin aspek yang perlu ditingkatkan siswa dalam bahasa baku dan objektif memakai kata 'siswa'.",
        },
        umpan_balik: {
          type: "string",
          description:
            "Kesimpulan dan rekomendasi umpan balik baku dan objektif memakai kata 'siswa' untuk laporan cetak.",
        },
        deteksi_ai: {
          type: "object",
          properties: {
            terindikasi_ai: { type: "boolean" },
            persentase_kemungkinan: { type: "number" },
            alasan_deteksi: { type: "string" },
          },
          required: [
            "terindikasi_ai",
            "persentase_kemungkinan",
            "alasan_deteksi",
          ],
        },
        refleksi_siswa: {
          type: "object",
          properties: {
            kesesuaian_topik: reflectionItemJsonSchema,
            penggunaan_kosakata: reflectionItemJsonSchema,
            ide_pokok_detail: reflectionItemJsonSchema,
            keruntutan: reflectionItemJsonSchema,
            ejaan_kesimpulan: reflectionItemJsonSchema,
            pesan_penutup: {
              type: "string",
              description:
                "Pesan penutup hangat untuk 'kamu' memakai bahasa sederhana anak SD. Boleh menandai 1-2 hal penting dengan **...**.",
            },
            hal_utama_diingat: {
              type: "array",
              items: { type: "string" },
              description:
                "2 sampai 3 poin singkat paling penting untuk diingat 'kamu' saat menulis paragraf berikutnya.",
            },
          },
          required: [
            "kesesuaian_topik",
            "penggunaan_kosakata",
            "ide_pokok_detail",
            "keruntutan",
            "ejaan_kesimpulan",
            "pesan_penutup",
            "hal_utama_diingat",
          ],
        },
      },
      required: [
        "nilai_akhir",
        "kategori",
        "rincian",
        "kosakata_digunakan",
        "kosakata_belum_digunakan",
        "kelebihan",
        "perlu_perbaikan",
        "umpan_balik",
        "deteksi_ai",
        "refleksi_siswa",
      ],
    };

    const data = await createJsonInteractionWithFallback(ai, {
      systemInstruction,
      input: prompt,
      schema,
    });
    res.json(data);
  } catch (error) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Gemini Free Writing Analysis Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal menganalisis tulisan bebas siswa dengan Gemini. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

// ==================== LATIHAN MANDIRI ENDPOINTS ====================

app.post("/api/latihan-mandiri/topics", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key belum dikonfigurasi pada server." });
    }

    const { mode = "reading", excludeTitles = [] } = req.body || {};
    const ai = getAiClient();

    const avoidList =
      Array.isArray(excludeTitles) && excludeTitles.length > 0
        ? `Hindari mengulang topik yang sama dengan daftar ini: ${excludeTitles
            .slice(-12)
            .join(", ")}.`
        : "";

    const modeHint =
      mode === "writing"
        ? "untuk latihan MENULIS PARAGRAF BEBAS berbasis kosa kata anak SD kelas 4–6"
        : "untuk latihan MEMBACA & MENJAWAB 4 kuadran literasi anak SD kelas 4–6";

    const prompt = `
Anda adalah guru SD yang kreatif dan menyenangkan.
Berikan TEPAT 3 pilihan tema/topik menarik yang BERBEDA KATEGORI (misalnya: Sains & Alam, Budaya & Kehidupan Sehari-hari, Petualangan / Teknologi Ramah Anak / Lingkungan / Kesehatan) ${modeHint}.
${avoidList}

Syarat:
- Gunakan bahasa Indonesia yang ceria, jelas, dan mudah dipahami anak SD.
- Setiap topik punya: id (string unik singkat), judul (maksimal 8 kata), ringkasan (1 kalimat pendek penasaran untuk anak SD), dan kategori (1–2 kata, misal "Sains Seru", "Lingkungan", "Budaya Nusantara").
- Kembalikan JSON valid sesuai skema.
`;

    const schema = {
      type: "object",
      properties: {
        topics: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              judul: { type: "string" },
              ringkasan: { type: "string" },
              kategori: { type: "string" },
            },
            required: ["id", "judul", "ringkasan", "kategori"],
          },
        },
      },
      required: ["topics"],
    };

    const data = await createJsonInteractionWithFallback(ai, {
      input: prompt,
      schema,
    });

    const topics = Array.isArray(data?.topics) ? data.topics.slice(0, 3) : [];
    if (topics.length < 3) {
      return res.status(502).json({
        error: "Pilihan topik dari Gemini belum lengkap. Silakan coba lagi.",
      });
    }

    res.json({ topics });
  } catch (error) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Latihan Mandiri Topics Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal memuat 3 pilihan topik latihan dari Gemini. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

app.post("/api/latihan-mandiri/generate-reading", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key belum dikonfigurasi pada server." });
    }

    const { topic, kategori = "" } = req.body || {};
    const cleanTopic = String(topic || "").trim();
    if (!cleanTopic) {
      return res
        .status(400)
        .json({ error: "Topik bacaan harus dipilih terlebih dahulu." });
    }

    const ai = getAiClient();
    const { normalized, check } = await generateVariedReadingAssessment(ai, {
      topic: cleanTopic,
      kategori,
    });

    if (!check.valid) {
      return res.status(502).json({
        error: `Soal latihan yang dibuat Gemini belum lengkap (${check.reason}). Silakan coba buat ulang.`,
      });
    }

    res.json(normalized);
  } catch (error) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Latihan Mandiri Reading Generation Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal menyusun bacaan dan 4 kuadran latihan mandiri. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

app.post("/api/latihan-mandiri/analyze-reading", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res
        .status(500)
        .json({ error: "Gemini API Key belum dikonfigurasi pada server." });
    }

    const { content, answers, k1Summary, topic, title } = req.body || {};
    const ai = getAiClient();

    const data = await analyzeReadingWithStrictRubric(ai, {
      modeLabel: "Latihan Mandiri (Membaca & Menjawab)",
      topic: topic || title || content?.judul || "-",
      title: title || content?.judul || "-",
      content: content || {},
      answers: answers || {},
      k1Summary,
    });

    res.json(data);
  } catch (error) {
    const info = extractGeminiErrorInfo(error);
    console.warn("Latihan Mandiri Reading Analysis Error:", info.status, info.message);
    const formatted = formatGeminiClientError(
      error,
      "Gagal menganalisis hasil latihan mandiri dengan Gemini. Silakan coba lagi."
    );
    res.status(formatted.status).json({ error: formatted.error });
  }
});

// Vite middleware for development
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
