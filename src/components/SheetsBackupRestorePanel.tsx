import React, { useRef, useState } from "react";
import {
  ALLOWED_COLLECTIONS,
  AllowedCollection,
  COLLECTION_LABELS,
} from "../lib/sheetsQuery";
import {
  BackupCollectionsMap,
  MAX_BACKUP_BYTES,
  ParsedBackupResult,
  buildBackupPayload,
  formatBackupFilename,
  parseBackupJson,
} from "../lib/sheetsBackup";
import { batchUpsertRecords, getAllRecordsFresh } from "../lib/sheetsDb";
import {
  Download,
  Upload,
  FileJson,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";

interface CollectionProgress {
  collection: AllowedCollection;
  label: string;
  status: "pending" | "working" | "done" | "error";
  count: number;
  error?: string;
}

const FORMAT_LABELS: Record<ParsedBackupResult["format"], string> = {
  literasia_v1: "Backup Native LITERASIA (v1)",
  collections_map: "Peta Koleksi JSON",
  nested_data: "Objek JSON (data wrapper)",
  single_collection_array: "Daftar Tunggal (Array JSON)",
  unknown: "Format Tidak Dikenali",
};

export default function SheetsBackupRestorePanel({
  connected,
  onCompleted,
}: {
  connected: boolean;
  onCompleted?: () => Promise<void> | void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Backup state
  const [backingUp, setBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState<CollectionProgress[]>([]);

  // Restore state
  const [rawFileText, setRawFileText] = useState<string>("");
  const [selectedFileName, setSelectedFileName] = useState<string>("");
  const [targetCollection, setTargetCollection] =
    useState<AllowedCollection>("students");
  const [preview, setPreview] = useState<ParsedBackupResult | null>(null);
  const [selectedTabs, setSelectedTabs] = useState<Record<string, boolean>>({});
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<CollectionProgress[]>([]);

  // Feedback banner
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleDownloadBackup = async () => {
    if (!connected || backingUp) return;
    setBackingUp(true);
    setFeedback(null);

    const states: CollectionProgress[] = ALLOWED_COLLECTIONS.map((col) => ({
      collection: col,
      label: COLLECTION_LABELS[col],
      status: "pending",
      count: 0,
    }));
    setBackupProgress([...states]);

    const collectionsMap: BackupCollectionsMap = {};
    let totalDocs = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < states.length; i++) {
        const entry = states[i];
        entry.status = "working";
        setBackupProgress([...states]);

        try {
          const items = await getAllRecordsFresh(entry.collection);
          collectionsMap[entry.collection] = items;
          entry.count = items.length;
          entry.status = "done";
          totalDocs += items.length;
        } catch (err: any) {
          entry.status = "error";
          entry.error = err?.message || "Gagal membaca tab.";
          failedCount += 1;
        }
        setBackupProgress([...states]);
      }

      if (failedCount === ALLOWED_COLLECTIONS.length) {
        setFeedback({
          type: "error",
          text: "Gagal mengambil data dari Google Spreadsheet untuk dibackup.",
        });
        return;
      }

      const payload = buildBackupPayload(collectionsMap);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const filename = formatBackupFilename();
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);

      setFeedback({
        type: failedCount > 0 ? "error" : "success",
        text:
          failedCount > 0
            ? `Backup "${filename}" diunduh (${totalDocs} data), tetapi ${failedCount} tab gagal dibaca.`
            : `Backup berhasil diunduh sebagai "${filename}" (${totalDocs} total data dari 7 tab Spreadsheet).`,
      });
    } finally {
      setBackingUp(false);
    }
  };

  const applyParsedPreview = (text: string, fallback?: AllowedCollection) => {
    const parsed = parseBackupJson(text, fallback);
    setPreview(parsed);
    const initialChecked: Record<string, boolean> = {};
    Object.keys(parsed.collections).forEach((col) => {
      initialChecked[col] = (parsed.counts[col as AllowedCollection] || 0) > 0;
    });
    setSelectedTabs(initialChecked);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFeedback(null);
    setRestoreProgress([]);
    if (!file) return;

    if (file.size > MAX_BACKUP_BYTES) {
      setPreview({
        ok: false,
        format: "unknown",
        collections: {},
        counts: {},
        totalRecords: 0,
        skippedKeys: [],
        warnings: [],
        error: "Ukuran file JSON terlalu besar (maksimal 20 MB).",
      });
      setSelectedFileName(file.name);
      return;
    }

    try {
      const text = await file.text();
      setSelectedFileName(file.name);
      setRawFileText(text);
      applyParsedPreview(text);
    } catch {
      setFeedback({
        type: "error",
        text: "Gagal membaca isi file JSON yang dipilih.",
      });
    }
  };

  const handleTargetCollectionChange = (col: AllowedCollection) => {
    setTargetCollection(col);
    if (rawFileText) {
      applyParsedPreview(rawFileText, col);
    }
  };

  const handleResetRestore = () => {
    setRawFileText("");
    setSelectedFileName("");
    setPreview(null);
    setSelectedTabs({});
    setRestoreProgress([]);
    setFeedback(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRunRestore = async () => {
    if (!connected || !preview?.ok || restoring) return;

    const tabsToRestore = (
      Object.keys(preview.collections) as AllowedCollection[]
    ).filter(
      (col) => selectedTabs[col] && (preview.collections[col]?.length || 0) > 0
    );

    if (tabsToRestore.length === 0) {
      setFeedback({
        type: "error",
        text: "Pilih minimal satu tab berisi data untuk di-restore.",
      });
      return;
    }

    setRestoring(true);
    setFeedback(null);

    const states: CollectionProgress[] = tabsToRestore.map((col) => ({
      collection: col,
      label: COLLECTION_LABELS[col],
      status: "pending",
      count: preview.collections[col]?.length || 0,
    }));
    setRestoreProgress([...states]);

    let restoredTotal = 0;
    let failedTabs = 0;

    try {
      for (let i = 0; i < states.length; i++) {
        const entry = states[i];
        entry.status = "working";
        setRestoreProgress([...states]);

        try {
          const items = preview.collections[entry.collection] || [];
          await batchUpsertRecords(entry.collection, items);
          entry.status = "done";
          restoredTotal += items.length;
        } catch (err: any) {
          entry.status = "error";
          entry.error = err?.message || "Gagal menulis ke Spreadsheet.";
          failedTabs += 1;
        }
        setRestoreProgress([...states]);
      }

      await onCompleted?.();

      setFeedback({
        type: failedTabs > 0 ? "error" : "success",
        text:
          failedTabs > 0
            ? `Restore selesai dengan ${failedTabs} tab bermasalah (${restoredTotal} data berhasil masuk).`
            : `Restore berhasil! Sebanyak ${restoredTotal} data dari ${tabsToRestore.length} tab telah disimpan ke Google Spreadsheet.`,
      });
    } finally {
      setRestoring(false);
    }
  };

  const detectedCols = preview
    ? (Object.keys(preview.collections) as AllowedCollection[])
    : [];

  return (
    <section className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col gap-5">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-900">
          3. Backup &amp; Restore JSON (Spreadsheet ↔ File .json)
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Unduh cadangan seluruh data Spreadsheet ke satu file JSON, atau pulihkan
          (restore) file backup JSON Anda langsung ke tab Spreadsheet tanpa menghapus
          data lain yang berbeda ID.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-start gap-2.5 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Backup Card */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <Download size={20} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                Unduh Backup JSON
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Membaca data terbaru dari seluruh 7 tab Spreadsheet dan menyimpannya
                sebagai satu berkas <code>.json</code> di perangkat Anda.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadBackup()}
            disabled={!connected || backingUp || restoring}
            className="inline-flex items-center justify-center gap-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold text-sm px-4 py-3 rounded-xl transition-colors cursor-pointer"
          >
            {backingUp ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <FileJson size={16} />
            )}
            <span>
              {backingUp ? "Menyiapkan Backup..." : "Unduh Backup Lengkap (.json)"}
            </span>
          </button>

          {backupProgress.length > 0 && (
            <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-200/70 max-h-48 overflow-y-auto">
              {backupProgress.map((item) => (
                <div
                  key={item.collection}
                  className="flex items-center justify-between text-xs bg-white border border-slate-100 rounded-xl px-3 py-1.5"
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
                    {item.status === "working" && "Membaca..."}
                    {item.status === "done" && `${item.count} data`}
                    {item.status === "error" && "Gagal"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Restore Card */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Upload size={20} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                Restore dari File Backup JSON
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Mendukung format backup LITERASIA, peta koleksi Firestore/JSON, atau
                array tunggal. Data dengan ID sama akan diperbarui (<em>upsert</em>).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="json-restore-input"
              className={`flex-1 inline-flex items-center justify-center gap-2 bg-white hover:bg-amber-50 border border-dashed border-slate-300 hover:border-amber-400 text-slate-800 font-bold text-xs px-4 py-3 rounded-xl transition-colors cursor-pointer ${
                restoring ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <FileJson size={16} className="text-amber-700" />
              <span className="truncate">
                {selectedFileName || "Pilih File Backup (.json)"}
              </span>
            </label>
            <input
              ref={fileInputRef}
              id="json-restore-input"
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
              disabled={restoring}
            />
            {preview && (
              <button
                type="button"
                onClick={handleResetRestore}
                disabled={restoring}
                title="Hapus pilihan file"
                aria-label="Hapus pilihan file backup"
                className="p-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={16} />
              </button>
            )}
          </div>

          {/* Bare Array target tab selector */}
          {preview?.needsTargetCollection && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-col gap-2">
              <p className="text-xs font-semibold text-amber-900">
                Terdeteksi array tunggal berisi {preview.rawArrayLength} item. Pilih
                tab tujuan Spreadsheet:
              </p>
              <select
                value={targetCollection}
                onChange={(e) =>
                  handleTargetCollectionChange(e.target.value as AllowedCollection)
                }
                aria-label="Pilih tab tujuan Spreadsheet"
                className="px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs font-bold text-slate-800 outline-none"
              >
                {ALLOWED_COLLECTIONS.map((col) => (
                  <option key={col} value={col}>
                    {COLLECTION_LABELS[col]} ({col})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => applyParsedPreview(rawFileText, targetCollection)}
                className="self-start px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Gunakan Tab Ini
              </button>
            </div>
          )}

          {/* Error state when JSON invalid */}
          {preview && !preview.ok && !preview.needsTargetCollection && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs font-semibold text-rose-700">
              {preview.error}
            </div>
          )}

          {/* Preview of detected tabs */}
          {preview?.ok && (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">
                  {FORMAT_LABELS[preview.format]}
                </span>
                <span className="font-bold text-emerald-700 tabular-nums">
                  {preview.totalRecords} total data
                </span>
              </div>

              {preview.exportedAt && (
                <p className="text-[11px] text-slate-500 -mt-2">
                  Diekspor: {preview.exportedAt}
                </p>
              )}

              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                {detectedCols.map((col) => {
                  const count = preview.counts[col] || 0;
                  return (
                    <label
                      key={col}
                      className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-2.5 py-1.5 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedTabs[col])}
                          disabled={count === 0 || restoring}
                          onChange={(e) =>
                            setSelectedTabs((prev) => ({
                              ...prev,
                              [col]: e.target.checked,
                            }))
                          }
                          className="accent-emerald-600"
                        />
                        <span>{COLLECTION_LABELS[col]}</span>
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {count}
                      </span>
                    </label>
                  );
                })}
              </div>

              {preview.warnings.length > 0 && (
                <p className="text-[11px] text-amber-700 leading-relaxed">
                  Catatan: {preview.warnings[0]}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleRunRestore()}
                disabled={!connected || restoring}
                className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
              >
                {restoring ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Upload size={16} />
                )}
                <span>
                  {restoring
                    ? "Memulihkan ke Spreadsheet..."
                    : "Mulai Restore ke Spreadsheet"}
                </span>
              </button>
            </div>
          )}

          {restoreProgress.length > 0 && (
            <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-200/70 max-h-40 overflow-y-auto">
              {restoreProgress.map((item) => (
                <div
                  key={item.collection}
                  className="flex items-center justify-between text-xs bg-white border border-slate-100 rounded-xl px-3 py-1.5"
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
                    {item.status === "pending" && `Menunggu (${item.count})`}
                    {item.status === "working" && `Menyimpan (${item.count})...`}
                    {item.status === "done" && `Selesai (${item.count})`}
                    {item.status === "error" && (item.error || "Gagal")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
