import express from "express";
import fs from "fs";
import path from "path";
import {
  ALLOWED_COLLECTIONS,
  AllowedCollection,
  SheetRecord,
  applyQueryToRecords,
  applyUpdatePatch,
  generateDocId,
  isAllowedCollection,
  isValidAppsScriptUrl,
  isValidDocId,
  normalizeFilters,
  normalizeOrders,
} from "../src/lib/sheetsQuery";

const CACHE_TTL_MS = 20_000; // 20s server cache cuts Apps Script latency dramatically
const REQUEST_TIMEOUT_MS = 25_000;

interface CacheBucket {
  records: SheetRecord[];
  expiresAt: number;
}

const collectionCache = new Map<AllowedCollection, CacheBucket>();
let runtimeWebhookUrl = "";

function getActiveWebhookUrl(): { url: string; source: "env" | "runtime" | "none" } {
  const envUrl = String(process.env.APPS_SCRIPT_WEBHOOK_URL || "").trim();
  if (envUrl && isValidAppsScriptUrl(envUrl)) {
    return { url: envUrl, source: "env" };
  }
  if (runtimeWebhookUrl && isValidAppsScriptUrl(runtimeWebhookUrl)) {
    return { url: runtimeWebhookUrl, source: "runtime" };
  }
  return { url: "", source: "none" };
}

function getSecret(): string {
  return String(process.env.APPS_SCRIPT_SECRET || "").trim();
}

function invalidateCollectionCache(col?: AllowedCollection) {
  if (col) {
    collectionCache.delete(col);
  } else {
    collectionCache.clear();
  }
}

async function callAppsScript(
  webhookUrl: string,
  payload: Record<string, any>
): Promise<any> {
  if (!isValidAppsScriptUrl(webhookUrl)) {
    throw new Error(
      "URL Web App Apps Script tidak valid. Pastikan diawali https://script.google.com/macros/s/ dan diakhiri /exec."
    );
  }

  const secret = getSecret();
  const bodyObj = secret ? { ...payload, secret } : payload;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(bodyObj),
      redirect: "follow",
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error(
        response.ok
          ? "Respons Apps Script bukan JSON yang valid. Pastikan deployment Web App diset ke 'Anyone' (Siapa saja)."
          : `Apps Script mengembalikan status HTTP ${response.status}.`
      );
    }

    if (!parsed?.ok) {
      throw new Error(parsed?.error || "Operasi Google Spreadsheet gagal.");
    }
    return parsed.data;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error(
        "Koneksi ke Google Apps Script melewati batas waktu (25 detik). Coba ulangi sesaat lagi."
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCollectionRecords(
  webhookUrl: string,
  col: AllowedCollection,
  forceRefresh = false
): Promise<SheetRecord[]> {
  const now = Date.now();
  const cached = collectionCache.get(col);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.records;
  }
  const data = await callAppsScript(webhookUrl, {
    action: "list",
    collection: col,
  });
  const records: SheetRecord[] = Array.isArray(data) ? data : [];
  collectionCache.set(col, {
    records,
    expiresAt: now + CACHE_TTL_MS,
  });
  return records;
}

async function verifyTeacherBearerToken(req: express.Request): Promise<{ uid: string; email?: string } | null> {
  const header = String(req.headers.authorization || "");
  if (!header.startsWith("Bearer ")) return null;
  const idToken = header.slice("Bearer ".length).trim();
  if (!idToken) return null;
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (!fs.existsSync(configPath)) return null;
    const fbCfg = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    const apiKey = String(fbCfg?.apiKey || "").trim();
    if (!apiKey) return null;
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) return null;
    const lookupData = (await lookupRes.json()) as any;
    const user = lookupData?.users?.[0];
    if (!user?.localId) return null;
    return { uid: String(user.localId), email: user.email ? String(user.email) : undefined };
  } catch {
    return null;
  }
}

export function createSheetsProxyRouter() {
  const router = express.Router();

  // Serves the exact Apps Script connector file for copy/download
  router.get("/script", (_req, res) => {
    try {
      const scriptPath = path.resolve(process.cwd(), "apps-script", "Code.gs");
      if (!fs.existsSync(scriptPath)) {
        return res.status(404).json({ error: "Berkas Code.gs tidak ditemukan." });
      }
      const content = fs.readFileSync(scriptPath, "utf-8");
      res.json({ code: content, filename: "Code.gs" });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Gagal memuat Code.gs." });
    }
  });

  // Returns connection status & row counts across all 7 collections
  router.get("/status", async (_req, res) => {
    const { url, source } = getActiveWebhookUrl();
    const hasSecret = Boolean(getSecret());

    if (!url) {
      return res.json({
        configured: false,
        connected: false,
        source: "none",
        hasSecret,
        webhookUrlMasked: "",
        counts: null,
        error: "URL Web App Apps Script belum dikonfigurasi.",
      });
    }

    const masked = url.length > 52 ? `${url.slice(0, 44)}...${url.slice(-10)}` : url;
    try {
      const info = await callAppsScript(url, { action: "ping" });
      return res.json({
        configured: true,
        connected: true,
        source,
        hasSecret,
        webhookUrlMasked: masked,
        spreadsheetName: info?.spreadsheetName || "Google Spreadsheet",
        spreadsheetUrl: info?.spreadsheetUrl || "",
        counts: info?.counts || {},
      });
    } catch (err: any) {
      return res.json({
        configured: true,
        connected: false,
        source,
        hasSecret,
        webhookUrlMasked: masked,
        counts: null,
        error: err?.message || "Tidak dapat terhubung ke Apps Script.",
      });
    }
  });

  // Allows authenticated teacher to set & test the validated Apps Script Web App URL in runtime memory
  router.post("/config", async (req, res) => {
    const teacher = await verifyTeacherBearerToken(req);
    if (!teacher) {
      return res.status(401).json({
        error: "Sesi guru belum terverifikasi. Silakan masuk ulang menggunakan akun Google Guru.",
      });
    }

    const rawUrl = String(req.body?.webhookUrl || "").trim();
    if (!isValidAppsScriptUrl(rawUrl)) {
      return res.status(400).json({
        error:
          "URL tidak valid. Gunakan URL deployment Web App Google Apps Script berformat https://script.google.com/macros/s/.../exec",
      });
    }

    try {
      const info = await callAppsScript(rawUrl, { action: "ping" });
      runtimeWebhookUrl = rawUrl;
      invalidateCollectionCache();
      return res.json({
        ok: true,
        connected: true,
        spreadsheetName: info?.spreadsheetName || "Google Spreadsheet",
        spreadsheetUrl: info?.spreadsheetUrl || "",
        counts: info?.counts || {},
      });
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || "Gagal menguji koneksi ke URL Apps Script.",
      });
    }
  });

  router.post("/cache/clear", async (req, res) => {
    const teacher = await verifyTeacherBearerToken(req);
    if (!teacher) {
      return res.status(401).json({
        error: "Sesi guru belum terverifikasi. Silakan masuk ulang.",
      });
    }
    invalidateCollectionCache();
    res.json({ ok: true });
  });

  // Unified database operation endpoint consumed by src/lib/sheetsDb.ts
  router.post("/op", async (req, res) => {
    const { url } = getActiveWebhookUrl();
    if (!url) {
      return res.status(503).json({
        error:
          "Database Google Spreadsheet belum dihubungkan. Buka menu Database Spreadsheet di Portal Guru untuk menempelkan URL Apps Script.",
        code: "sheets-not-configured",
      });
    }

    const { action, collection, id, data, merge, filters, orders, limitCount, items } =
      req.body || {};

    if (!isAllowedCollection(collection)) {
      return res.status(400).json({
        error: `Koleksi tidak diizinkan: ${String(collection)}`,
      });
    }

    try {
      switch (action) {
        case "get": {
          if (!isValidDocId(id)) {
            return res.status(400).json({ error: "ID dokumen tidak valid." });
          }
          // Try serving from fresh cache first before hitting Apps Script
          const cached = collectionCache.get(collection);
          if (cached && cached.expiresAt > Date.now()) {
            const hit = cached.records.find((r) => r.id === id) || null;
            return res.json({ ok: true, data: hit });
          }
          const doc = await callAppsScript(url, { action: "get", collection, id });
          return res.json({ ok: true, data: doc ?? null });
        }

        case "list": {
          const forceRefresh = Boolean(req.body?.forceRefresh);
          const records = await fetchCollectionRecords(url, collection, forceRefresh);
          const filtered = applyQueryToRecords(records, {
            filters: normalizeFilters(filters),
            orders: normalizeOrders(orders),
            limitCount:
              typeof limitCount === "number" && Number.isFinite(limitCount)
                ? limitCount
                : undefined,
          });
          return res.json({ ok: true, data: filtered });
        }

        case "count": {
          const records = await fetchCollectionRecords(url, collection);
          const filtered = applyQueryToRecords(records, {
            filters: normalizeFilters(filters),
          });
          return res.json({ ok: true, data: { count: filtered.length } });
        }

        case "create": {
          const newId = id && isValidDocId(id) ? id : generateDocId(collection);
          const payload = data && typeof data === "object" ? data : {};
          const created = await callAppsScript(url, {
            action: "create",
            collection,
            id: newId,
            data: payload,
          });
          const cached = collectionCache.get(collection);
          if (cached && cached.expiresAt > Date.now()) {
            cached.records.push(created);
          } else {
            invalidateCollectionCache(collection);
          }
          return res.json({ ok: true, data: created });
        }

        case "set": {
          if (!isValidDocId(id)) {
            return res.status(400).json({ error: "ID dokumen tidak valid." });
          }
          const payload = data && typeof data === "object" ? data : {};
          const saved = await callAppsScript(url, {
            action: "set",
            collection,
            id,
            data: payload,
            merge: Boolean(merge),
          });
          const cached = collectionCache.get(collection);
          if (cached && cached.expiresAt > Date.now()) {
            const idx = cached.records.findIndex((r) => r.id === id);
            if (idx >= 0) cached.records[idx] = saved;
            else cached.records.push(saved);
          } else {
            invalidateCollectionCache(collection);
          }
          return res.json({ ok: true, data: saved });
        }

        case "update": {
          if (!isValidDocId(id)) {
            return res.status(400).json({ error: "ID dokumen tidak valid." });
          }
          const patch = data && typeof data === "object" ? data : {};
          const updated = await callAppsScript(url, {
            action: "update",
            collection,
            id,
            data: patch,
          });
          const cached = collectionCache.get(collection);
          if (cached && cached.expiresAt > Date.now()) {
            const idx = cached.records.findIndex((r) => r.id === id);
            if (idx >= 0) {
              cached.records[idx] =
                updated || applyUpdatePatch(cached.records[idx], patch);
            }
          } else {
            invalidateCollectionCache(collection);
          }
          return res.json({ ok: true, data: updated });
        }

        case "delete": {
          if (!isValidDocId(id)) {
            return res.status(400).json({ error: "ID dokumen tidak valid." });
          }
          const deleted = await callAppsScript(url, {
            action: "delete",
            collection,
            id,
          });
          const cached = collectionCache.get(collection);
          if (cached && cached.expiresAt > Date.now()) {
            cached.records = cached.records.filter((r) => r.id !== id);
          } else {
            invalidateCollectionCache(collection);
          }
          return res.json({ ok: true, data: deleted });
        }

        case "batch_upsert": {
          if (!Array.isArray(items)) {
            return res.status(400).json({ error: "Daftar items harus berupa array." });
          }
          const safeItems = items
            .filter(
              (entry: any) =>
                entry &&
                isValidDocId(entry.id) &&
                entry.data &&
                typeof entry.data === "object"
            )
            .slice(0, 100);
          const result = await callAppsScript(url, {
            action: "batch_upsert",
            collection,
            items: safeItems,
          });
          invalidateCollectionCache(collection);
          return res.json({ ok: true, data: result });
        }

        default:
          return res.status(400).json({ error: `Aksi tidak valid: ${String(action)}` });
      }
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || "Gagal memproses operasi Google Spreadsheet.",
      });
    }
  });

  // Ensure ALLOWED_COLLECTIONS stays referenced for sanity checks
  router.get("/collections", (_req, res) => {
    res.json({ collections: ALLOWED_COLLECTIONS });
  });

  return router;
}
