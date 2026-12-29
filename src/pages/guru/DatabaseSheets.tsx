import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import GuruLayout from "../../components/GuruLayout";
import SheetsBackupRestorePanel from "../../components/SheetsBackupRestorePanel";
import { auth } from "../../firebase";
import { fetchSheetsStatus } from "../../lib/sheetsDb";
import {
  ALLOWED_COLLECTIONS,
  COLLECTION_LABELS,
  isValidAppsScriptUrl,
} from "../../lib/sheetsQuery";
import {
  MigrationProgress,
  migrateAllFromFirestoreToSheets,
} from "../../lib/migrateFirestoreToSheets";
import {
  CheckCircle2,
  AlertTriangle,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Database,
  ArrowRightLeft,
  ShieldCheck,
  Loader2,
  Table2,
  Trash2,
} from "lucide-react";

export default function GuruDatabaseSheets({ user }: { user: any }) {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof fetchSheetsStatus>> | null>(
    null
  );
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [savingUrl, setSavingUrl] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [scriptCode, setScriptCode] = useState("");
  const [loadingScript, setLoadingScript] = useState(false);
  const [copied, setCopied] = useState(false);

  const [migrating, setMigrating] = useState(false);
  const [migrationStates, setMigrationStates] = useState<MigrationProgress[]>([]);
  const [clearingCache, setClearingCache] = useState(false);

  const loadStatus = async () => {
    setLoadingStatus(true);
    try {
      const data = await fetchSheetsStatus();
      setStatus(data);
    } catch (err: any) {
      setStatus({
        configured: false,
        connected: false,
        source: "none",
        hasSecret: false,
        webhookUrlMasked: "",
        counts: null,
        error: err?.message || "Gagal memuat status koneksi.",
      });
    } finally {
      setLoadingStatus(false);
    }
  };

  const loadScript = async () => {
    setLoadingScript(true);
    try {
      const res = await fetch("/api/sheets/script");
      const data = await res.json();
      if (data?.code) setScriptCode(data.code);
    } catch {
      setScriptCode("");
    } finally {
      setLoadingScript(false);
    }
  };

  useEffect(() => {
    void loadStatus();
    void loadScript();
  }, []);

  const getTeacherIdToken = async (): Promise<string> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error("Sesi login guru tidak ditemukan. Silakan masuk ulang.");
    }
    return current.getIdToken();
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionMessage(null);

    const trimmed = webhookUrl.trim();
    if (!isValidAppsScriptUrl(trimmed)) {
      setActionMessage({
        type: "error",
        text: "URL tidak valid. Pastikan memakai URL Web App Google Apps Script berformat https://script.google.com/macros/s/.../exec",
      });
      return;
    }

    setSavingUrl(true);
    try {
      const token = await getTeacherIdToken();
      const res = await fetch("/api/sheets/config", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ webhookUrl: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Gagal menghubungkan ke Apps Script.");
      }
      setActionMessage({
        type: "success",
        text: `Berhasil terhubung ke Spreadsheet "${data.spreadsheetName || "Google Spreadsheet"}"! Seluruh 7 tab database siap dipakai.`,
      });
      setWebhookUrl("");
      await loadStatus();
    } catch (err: any) {
      setActionMessage({
        type: "error",
        text: err?.message || "Gagal menguji koneksi ke Apps Script.",
      });
    } finally {
      setSavingUrl(false);
    }
  };

  const handleCopyScript = async () => {
    if (!scriptCode) return;
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setActionMessage({
        type: "error",
        text: "Tidak dapat menyalin otomatis. Silakan gunakan tombol Unduh Code.gs.",
      });
    }
  };

  const handleDownloadScript = () => {
    if (!scriptCode) return;
    const blob = new Blob([scriptCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Code.gs";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    setActionMessage(null);
    try {
      const token = await getTeacherIdToken();
      const res = await fetch("/api/sheets/cache/clear", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Gagal menghapus cache.");
      }
      await loadStatus();
      setActionMessage({
        type: "success",
        text: "Cache server berhasil dibersihkan. Aplikasi kini membaca data terbaru dari Spreadsheet.",
      });
    } catch (err: any) {
      setActionMessage({
        type: "error",
        text: err?.message || "Gagal membersihkan cache.",
      });
    } finally {
      setClearingCache(false);
    }
  };

  const handleMigrate = async () => {
    if (!status?.connected || migrating) return;
    setMigrating(true);
    setActionMessage(null);
    try {
      const result = await migrateAllFromFirestoreToSheets((progress) => {
        setMigrationStates(progress);
      });
      const failed = result.filter((r) => r.status === "error");
      const totalDocs = result.reduce((sum, r) => sum + (r.status === "done" ? r.count : 0), 0);
      await loadStatus();
      if (failed.length === 0) {
        setActionMessage({
          type: "success",
          text: `Migrasi selesai! Total ${totalDocs} data berhasil disalin dari Firebase ke Google Spreadsheet.`,
        });
      } else {
        setActionMessage({
          type: "error",
          text: `Migrasi selesai dengan ${failed.length} tab bermasalah. Silakan periksa detail per koleksi di bawah.`,
        });
      }
    } finally {
      setMigrating(false);
    }
  };

  return (
    <GuruLayout user={user}>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 mb-1">
              Konektor Google Apps Script
            </p>
            <h1 className="font-display text-2xl md:text-3xl font-extrabold text-slate-900">
              Database Google Spreadsheet
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Seluruh data guru, siswa, asesmen, media, jawaban, numerasi, dan latihan
              mandiri disimpan langsung di Google Spreadsheet sekolah Anda melalui konektor
              Apps Script.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleClearCache()}
              disabled={clearingCache}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Trash2 size={14} />
              <span>{clearingCache ? "Menyegarkan..." : "Segarkan Cache"}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loadingStatus}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={14} className={loadingStatus ? "animate-spin" : ""} />
              <span>Cek Status</span>
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {actionMessage && (
          <div
            className={`rounded-2xl border px-4 py-3.5 text-sm font-semibold flex items-start gap-2.5 ${
              actionMessage.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {actionMessage.type === "success" ? (
              <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={18} className="shrink-0 mt-0.5" />
            )}
            <span>{actionMessage.text}</span>
          </div>
        )}

        {/* Status Card */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col gap-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  status?.connected
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-700"
                }`}
              >
                <Database size={24} />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {loadingStatus
                    ? "Memeriksa koneksi Spreadsheet..."
                    : status?.connected
                    ? `Terhubung: ${status.spreadsheetName || "Google Spreadsheet"}`
                    : "Belum Terhubung ke Spreadsheet"}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {status?.connected
                    ? `Sumber URL: ${
                        status.source === "env"
                          ? "Rahasia Server (APPS_SCRIPT_WEBHOOK_URL)"
                          : "Pengaturan Sesi Aktif"
                      } · ${status.webhookUrlMasked}`
                    : status?.error ||
                      "Ikuti 5 langkah di bawah untuk membuat konektor Apps Script lalu tempelkan URL Web App."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {status?.hasSecret && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                  <ShieldCheck size={14} />
                  <span>Secret Aktif</span>
                </span>
              )}
              {status?.spreadsheetUrl && (
                <a
                  href={status.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                >
                  <span>Buka Spreadsheet</span>
                  <ExternalLink size={14} />
                </a>
              )}
            </div>
          </div>

          {/* 7 Collection Counts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-2 border-t border-slate-100">
            {ALLOWED_COLLECTIONS.map((col) => {
              const count = status?.counts?.[col];
              return (
                <div
                  key={col}
                  className="bg-slate-50 rounded-2xl border border-slate-100 p-3 flex flex-col gap-1"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 truncate">
                    <Table2 size={12} className="shrink-0" />
                    <span className="truncate">{COLLECTION_LABELS[col]}</span>
                  </div>
                  <p className="font-display text-xl font-extrabold text-slate-900 tabular-nums">
                    {status?.connected && typeof count === "number" ? count : "—"}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Connect Form + Migration Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Webhook URL Form */}
          <section className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                1. Hubungkan URL Web App Apps Script
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Tempelkan URL hasil deployment Apps Script (diakhiri <code>/exec</code>).
                Agar tersimpan permanen saat server restart, tambahkan juga ke panel
                Secrets dengan nama <strong>APPS_SCRIPT_WEBHOOK_URL</strong>.
              </p>
            </div>

            <form onSubmit={handleSaveConfig} className="flex flex-col gap-3">
              <div>
                <label
                  htmlFor="apps-script-url"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  URL Web App Google Apps Script
                </label>
                <input
                  id="apps-script-url"
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none text-sm font-medium"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={savingUrl}
                className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm px-5 py-3 rounded-xl transition-colors cursor-pointer"
              >
                {savingUrl ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={16} />
                )}
                <span>{savingUrl ? "Menguji Koneksi..." : "Tes Koneksi & Simpan"}</span>
              </button>
            </form>
          </section>

          {/* One-Click Migration Tool */}
          <section className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                2. Migrasi Data dari Firebase (Opsional)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Jika sebelumnya sudah ada data siswa atau asesmen di Firebase, klik tombol
                di bawah untuk menyalin seluruh 7 koleksi ke Google Spreadsheet tanpa
                menghapus data lama.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleMigrate()}
              disabled={!status?.connected || migrating}
              className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm px-5 py-3 rounded-xl transition-colors cursor-pointer"
            >
              {migrating ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ArrowRightLeft size={16} />
              )}
              <span>
                {migrating
                  ? "Memindahkan Data..."
                  : "Salin Data Firebase ke Spreadsheet"}
              </span>
            </button>

            {migrationStates.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100 max-h-52 overflow-y-auto">
                {migrationStates.map((item) => (
                  <div
                    key={item.collection}
                    className="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2"
                  >
                    <span className="font-semibold text-slate-700">{item.label}</span>
                    <span
                      className={`font-bold ${
                        item.status === "done"
                          ? "text-emerald-700"
                          : item.status === "error"
                          ? "text-rose-600"
                          : "text-amber-700"
                      }`}
                    >
                      {item.status === "pending" && "Menunggu"}
                      {item.status === "reading" && "Membaca..."}
                      {item.status === "writing" && `Menyimpan (${item.count})...`}
                      {item.status === "done" && `Selesai (${item.count} data)`}
                      {item.status === "error" && (item.error || "Gagal")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* JSON Backup & Restore Section */}
        <SheetsBackupRestorePanel
          connected={Boolean(status?.connected)}
          onCompleted={loadStatus}
        />

        {/* Setup Guide & Code.gs */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Panduan Pemasangan Konektor Apps Script (`Code.gs`)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cukup pasang sekali pada Google Spreadsheet sekolah Anda.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                disabled={!scriptCode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Copy size={14} />
                <span>{copied ? "Tersalin!" : "Salin Kode"}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadScript}
                disabled={!scriptCode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Download size={14} />
                <span>Unduh Code.gs</span>
              </button>
            </div>
          </div>

          <ol className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs text-slate-700">
            {[
              "Buat Google Spreadsheet baru di Google Drive sekolah Anda.",
              "Klik menu Ekstensi -> Apps Script, hapus kode bawaan, lalu tempel kode di bawah.",
              "(Disarankan) Tambahkan Script Property API_SECRET yang sama dengan APPS_SCRIPT_SECRET di Secrets.",
              "Klik Terapkan (Deploy) -> Deployment baru -> Aplikasi web (Execute as: Me, Who has access: Anyone).",
              "Salin URL Web App berakhiran /exec lalu tempel pada formulir di atas.",
            ].map((step, idx) => (
              <li
                key={idx}
                className="bg-slate-50 border border-slate-100 rounded-2xl p-3.5 flex flex-col gap-1.5"
              >
                <span className="w-6 h-6 rounded-lg bg-slate-900 text-white font-bold flex items-center justify-center text-[11px]">
                  {idx + 1}
                </span>
                <p className="leading-relaxed font-medium">{step}</p>
              </li>
            ))}
          </ol>

          <div className="rounded-2xl border border-slate-200 bg-slate-950 text-slate-100 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>apps-script/Code.gs</span>
              <span>Otomatis memecah data besar &amp; mengunci penulisan serentak</span>
            </div>
            <pre className="p-4 text-[11px] leading-relaxed overflow-auto max-h-80 font-mono">
              {loadingScript ? "Memuat kode Apps Script..." : scriptCode}
            </pre>
          </div>
        </section>

        <div className="flex justify-end">
          <Link
            to="/guru/portal"
            className="text-xs font-bold text-slate-600 hover:text-slate-900 underline"
          >
            Kembali ke Portal Guru
          </Link>
        </div>
      </div>
    </GuruLayout>
  );
}
