import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { collection, getDocs, query, where } from "../../lib/sheetsDb";
import { db } from "../../firebase";
import GuruLayout from "../../components/GuruLayout";
import LoginCardItem from "../../components/LoginCardItem";
import {
  LoginCardOptions,
  LoginCardStudent,
  exportLoginCardsPdf,
  generateStudentQrDataUrl,
  getStudentPassword,
  getStudentUsername,
} from "../../lib/loginCardPdf";
import {
  Printer,
  FileDown,
  Search,
  Users,
  CheckSquare,
  Square,
  SlidersHorizontal,
  QrCode,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  UserCheck,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

const SCHOOL_NAME_STORAGE_KEY = "literasia_school_name";
const CARD_TITLE_STORAGE_KEY = "literasia_card_title";

export default function GuruKartuLogin({ user }: { user: any }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStudentId = searchParams.get("studentId") || "";

  const [students, setStudents] = useState<LoginCardStudent[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter & selection states
  const [selectedClass, setSelectedClass] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewMode, setPreviewMode] = useState<"bulk" | "single">("bulk");
  const [focusedStudentId, setFocusedStudentId] = useState<string>("");

  // Print target override (allows clicking "Cetak Satuan" on any row directly)
  const [printTargetStudents, setPrintTargetStudents] = useState<
    LoginCardStudent[] | null
  >(null);

  // Card customization options
  const [showSettings, setShowSettings] = useState(false);
  const [options, setOptions] = useState<LoginCardOptions>(() => {
    let savedSchool = "LITERASIA · SEKOLAH DASAR";
    let savedTitle = "KARTU LOGIN PESERTA DIDIK";
    try {
      savedSchool =
        localStorage.getItem(SCHOOL_NAME_STORAGE_KEY) || savedSchool;
      savedTitle = localStorage.getItem(CARD_TITLE_STORAGE_KEY) || savedTitle;
    } catch {
      // ignore storage errors
    }
    return {
      schoolName: savedSchool,
      cardTitle: savedTitle,
      academicYearOverride: "",
      includeQr: true,
      includePassword: true,
      showCutLines: true,
    };
  });

  // QR Cache mapped by student ID
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  // Action feedback states
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  // Persist school/title labels
  const updateOption = <K extends keyof LoginCardOptions>(
    key: K,
    value: LoginCardOptions[K]
  ) => {
    setOptions((prev) => {
      const next = { ...prev, [key]: value };
      try {
        if (key === "schoolName") {
          localStorage.setItem(SCHOOL_NAME_STORAGE_KEY, String(value));
        }
        if (key === "cardTitle") {
          localStorage.setItem(CARD_TITLE_STORAGE_KEY, String(value));
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Fetch teacher's students from Firestore
  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;

    const loadStudents = async () => {
      setLoading(true);
      try {
        const q = query(
          collection(db, "students"),
          where("teacherId", "==", user.uid)
        );
        const snap = await getDocs(q);
        if (cancelled) return;

        const list: LoginCardStudent[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LoginCardStudent, "id">),
        }));

        list.sort((a, b) => {
          const classCompare = String(a.kelas || "").localeCompare(
            String(b.kelas || ""),
            "id",
            { numeric: true, sensitivity: "base" }
          );
          if (classCompare !== 0) return classCompare;
          return String(a.namaLengkap || "").localeCompare(
            String(b.namaLengkap || ""),
            "id",
            { sensitivity: "base" }
          );
        });

        setStudents(list);

        if (list.length > 0) {
          if (initialStudentId) {
            const found = list.find((s) => s.id === initialStudentId);
            if (found) {
              setFocusedStudentId(found.id);
              setSelectedIds(new Set([found.id]));
              setPreviewMode("single");
              if (found.kelas) {
                setSelectedClass(String(found.kelas).trim());
              }
              return;
            }
          }
          setSelectedIds(new Set(list.map((s) => s.id)));
          setFocusedStudentId(list[0].id);
        }
      } catch (err) {
        console.error("Gagal memuat data siswa:", err);
        showNotice("error", "Gagal memuat daftar peserta didik dari database.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadStudents();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, initialStudentId]);

  // Pre-generate QR data URLs for live preview & Chrome printing
  useEffect(() => {
    if (!options.includeQr || students.length === 0) return;
    let cancelled = false;

    const generateAllQrs = async () => {
      const entries = await Promise.all(
        students.map(async (s) => {
          const url = await generateStudentQrDataUrl(s);
          return [s.id, url] as const;
        })
      );
      if (cancelled) return;
      const nextMap: Record<string, string> = {};
      entries.forEach(([id, url]) => {
        if (url) nextMap[id] = url;
      });
      setQrMap(nextMap);
    };

    generateAllQrs();
    return () => {
      cancelled = true;
    };
  }, [students, options.includeQr]);

  // Distinct classes with student counts
  const classOptions = useMemo(() => {
    const counts = new Map<string, number>();
    students.forEach((s) => {
      const k = String(s.kelas || "Tanpa Kelas").trim() || "Tanpa Kelas";
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    return Array.from(counts.entries()).sort(([a], [b]) =>
      a.localeCompare(b, "id", { numeric: true, sensitivity: "base" })
    );
  }, [students]);

  // Filtered students based on selected class & search query
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const k = String(s.kelas || "Tanpa Kelas").trim() || "Tanpa Kelas";
      if (selectedClass !== "all" && k !== selectedClass) return false;
      if (!q) return true;
      const haystack = [
        s.namaLengkap,
        s.namaPanggilan,
        s.nisn,
        s.nis,
        getStudentUsername(s),
        k,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [students, selectedClass, searchQuery]);

  // Bulk selected students within current filter (or fallback to all filtered if selected)
  const selectedStudentsInView = useMemo(() => {
    return filteredStudents.filter((s) => selectedIds.has(s.id));
  }, [filteredStudents, selectedIds]);

  const focusedStudent = useMemo(() => {
    return (
      students.find((s) => s.id === focusedStudentId) ||
      selectedStudentsInView[0] ||
      filteredStudents[0] ||
      null
    );
  }, [students, focusedStudentId, selectedStudentsInView, filteredStudents]);

  // Cards currently displayed in Live Preview
  const activePreviewStudents = useMemo(() => {
    if (previewMode === "single") {
      return focusedStudent ? [focusedStudent] : [];
    }
    return selectedStudentsInView;
  }, [previewMode, focusedStudent, selectedStudentsInView]);

  // Cards sent to Chrome Print Sheet
  const effectivePrintStudents = useMemo(() => {
    if (printTargetStudents && printTargetStudents.length > 0) {
      return printTargetStudents;
    }
    return activePreviewStudents;
  }, [printTargetStudents, activePreviewStudents]);

  // Chunk printable students into A4 pages (8 cards per page)
  const printPages = useMemo(() => {
    const pages: LoginCardStudent[][] = [];
    for (let i = 0; i < effectivePrintStudents.length; i += 8) {
      pages.push(effectivePrintStudents.slice(i, i + 8));
    }
    return pages;
  }, [effectivePrintStudents]);

  // Clear temporary print override after Chrome print dialog completes
  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintTargetStudents(null);
    };
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);

  const handleClassChange = (nextClass: string) => {
    setSelectedClass(nextClass);
    setPreviewMode("bulk");
    // Auto-select all students in the newly chosen class so bulk export/print works in 1 click
    const inClass = students.filter((s) => {
      const k = String(s.kelas || "Tanpa Kelas").trim() || "Tanpa Kelas";
      return nextClass === "all" || k === nextClass;
    });
    setSelectedIds(new Set(inClass.map((s) => s.id)));
    if (inClass.length > 0) {
      setFocusedStudentId(inClass[0].id);
    }
  };

  const toggleStudentSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredStudents.forEach((s) => next.add(s.id));
      return next;
    });
  };

  const clearAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredStudents.forEach((s) => next.delete(s.id));
      return next;
    });
  };

  const handleFocusStudent = (student: LoginCardStudent) => {
    setFocusedStudentId(student.id);
    setPreviewMode("single");
    if (searchParams.get("studentId")) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleExportSinglePdf = async (student: LoginCardStudent) => {
    setExportingKey(`single-${student.id}`);
    try {
      const fileName = await exportLoginCardsPdf({
        students: [student],
        options,
        mode: "single",
      });
      showNotice("success", `Berhasil mengunduh PDF satuan: ${fileName}`);
    } catch (err) {
      console.error(err);
      showNotice("error", "Gagal mengekspor kartu login PDF satuan.");
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportBulkPdf = async () => {
    const targets = selectedStudentsInView;
    if (targets.length === 0) {
      showNotice(
        "error",
        "Pilih minimal satu peserta didik untuk diekspor ke PDF."
      );
      return;
    }

    const label =
      selectedClass === "all" ? "Semua Kelas" : `Kelas ${selectedClass}`;
    setExportingKey("bulk");
    try {
      const fileName = await exportLoginCardsPdf({
        students: targets,
        options,
        mode: "bulk",
        classLabel: label,
      });
      showNotice(
        "success",
        `Berhasil mengunduh PDF masal (${targets.length} kartu): ${fileName}`
      );
    } catch (err) {
      console.error(err);
      showNotice("error", "Gagal mengekspor kartu login PDF masal.");
    } finally {
      setExportingKey(null);
    }
  };

  const triggerChromePrint = (targets: LoginCardStudent[]) => {
    if (targets.length === 0) {
      showNotice("error", "Tidak ada kartu yang dipilih untuk dicetak.");
      return;
    }
    setPrintTargetStudents(targets);
    // Wait for React to commit the print sheet DOM before invoking Chrome print
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
      }, 60);
    });
  };

  const allFilteredSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((s) => selectedIds.has(s.id));

  const activeClassLabel =
    selectedClass === "all" ? "Semua Kelas" : `Kelas ${selectedClass}`;

  return (
    <GuruLayout user={user}>
      {/* Top Action Header (hidden when printing) */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Cetak Kartu Login Peserta Didik
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-0.5">
            Ekspor kartu login ke PDF satuan atau masal per kelas, maupun cetak
            langsung via Chrome.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              triggerChromePrint(
                previewMode === "single" && focusedStudent
                  ? [focusedStudent]
                  : selectedStudentsInView
              )
            }
            disabled={loading || activePreviewStudents.length === 0}
            className="flex items-center gap-2 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 border border-slate-300 font-bold text-sm px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer size={16} className="text-slate-700" />
            <span>
              Cetak via Chrome (
              {previewMode === "single"
                ? "Satuan"
                : `${selectedStudentsInView.length} Kartu`}
              )
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportBulkPdf}
            disabled={
              loading ||
              selectedStudentsInView.length === 0 ||
              exportingKey !== null
            }
            className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm px-4 py-2.5 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportingKey === "bulk" ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <FileDown size={16} className="text-[#ffca13]" />
            )}
            <span>
              Export PDF Masal ({activeClassLabel} ·{" "}
              {selectedStudentsInView.length})
            </span>
          </button>
        </div>
      </header>

      {/* Status Notice Banner */}
      {notice && (
        <div
          className={`print:hidden rounded-xl border px-4 py-3 text-sm font-semibold flex items-center justify-between gap-3 ${
            notice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {notice.type === "success" ? (
              <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle size={18} className="shrink-0 text-rose-600" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Main Content Workspace (hidden on print) */}
      <div className="print:hidden flex flex-col gap-5">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 flex flex-col gap-3">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-11 bg-slate-100 rounded-xl w-full"
              />
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
              <Users size={24} />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Belum Ada Data Peserta Didik
            </h2>
            <p className="text-sm text-slate-500 max-w-md">
              Impor data peserta didik terlebih dahulu di menu Data Siswa agar
              kartu login dapat dibuat dan dicetak.
            </p>
            <Link
              to="/guru/siswa"
              className="mt-2 inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold px-4 py-2.5 rounded-xl transition-colors"
            >
              <span>Buka Data Siswa</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left Column: Class Filter, Card Settings, Student List */}
            <div className="xl:col-span-7 flex flex-col gap-4">
              {/* Filter & Class Bar */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3.5">
                <div className="flex flex-col sm:flex-row gap-3">
                  {/* Class Dropdown */}
                  <div className="sm:w-52 shrink-0">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Pilih Kelas (Masal)
                    </label>
                    <select
                      value={selectedClass}
                      onChange={(e) => handleClassChange(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-slate-900 transition-colors"
                    >
                      <option value="all">
                        Semua Kelas ({students.length})
                      </option>
                      {classOptions.map(([kelasName, count]) => (
                        <option key={kelasName} value={kelasName}>
                          Kelas {kelasName} ({count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Search Input */}
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Cari Peserta Didik
                    </label>
                    <div className="relative">
                      <Search
                        size={16}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama, NISN, atau username..."
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-slate-900 focus:bg-white transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Class Buttons + Customization Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={
                        allFilteredSelected ? clearAllFiltered : selectAllFiltered
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      {allFilteredSelected ? (
                        <CheckSquare size={14} className="text-emerald-600" />
                      ) : (
                        <Square size={14} />
                      )}
                      <span>
                        {allFilteredSelected
                          ? "Batalkan Pilihan"
                          : `Pilih Semua (${filteredStudents.length})`}
                      </span>
                    </button>

                    <span className="text-xs font-semibold text-slate-500 tabular-nums">
                      {selectedStudentsInView.length} dari{" "}
                      {filteredStudents.length} siswa dipilih
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSettings((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal size={14} />
                    <span>Pengaturan Kartu</span>
                    {showSettings ? (
                      <ChevronUp size={14} />
                    ) : (
                      <ChevronDown size={14} />
                    )}
                  </button>
                </div>

                {/* Expandable Customization Panel */}
                {showSettings && (
                  <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/70 rounded-xl p-3.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Nama Sekolah / Instansi
                      </label>
                      <input
                        type="text"
                        value={options.schoolName}
                        onChange={(e) =>
                          updateOption("schoolName", e.target.value)
                        }
                        placeholder="Contoh: SDN 01 Merdeka"
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Judul Kartu
                      </label>
                      <input
                        type="text"
                        value={options.cardTitle}
                        onChange={(e) =>
                          updateOption("cardTitle", e.target.value)
                        }
                        placeholder="KARTU LOGIN PESERTA DIDIK"
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Tahun Ajaran (Opsional, menimpa data siswa)
                      </label>
                      <input
                        type="text"
                        value={options.academicYearOverride || ""}
                        onChange={(e) =>
                          updateOption("academicYearOverride", e.target.value)
                        }
                        placeholder="Contoh: 2025/2026"
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-slate-900"
                      />
                    </div>
                    <div className="flex flex-col justify-center gap-2 pt-1">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={options.includeQr}
                          onChange={(e) =>
                            updateOption("includeQr", e.target.checked)
                          }
                          className="w-4 h-4 rounded border-slate-300 text-slate-900"
                        />
                        <span>Sertakan QR Code Login Cepat</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={options.includePassword}
                          onChange={(e) =>
                            updateOption("includePassword", e.target.checked)
                          }
                          className="w-4 h-4 rounded border-slate-300 text-slate-900"
                        />
                        <span>Tampilkan Password pada Kartu</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={options.showCutLines}
                          onChange={(e) =>
                            updateOption("showCutLines", e.target.checked)
                          }
                          className="w-4 h-4 rounded border-slate-300 text-slate-900"
                        />
                        <span>Tampilkan Garis Potong Putus-Putus</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Student Table with Single-Card PDF & Chrome Print Actions */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 pl-4 pr-2 w-10">
                          <button
                            type="button"
                            onClick={
                              allFilteredSelected
                                ? clearAllFiltered
                                : selectAllFiltered
                            }
                            aria-label="Pilih semua siswa"
                            className="text-slate-600 hover:text-slate-900 cursor-pointer flex items-center"
                          >
                            {allFilteredSelected ? (
                              <CheckSquare
                                size={16}
                                className="text-emerald-600"
                              />
                            ) : (
                              <Square size={16} />
                            )}
                          </button>
                        </th>
                        <th className="py-3 px-3">Peserta Didik</th>
                        <th className="py-3 px-3">Kelas</th>
                        <th className="py-3 px-3">Username / Pass</th>
                        <th className="py-3 pl-3 pr-4 text-right">
                          Cetak / PDF Satuan
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredStudents.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-10 px-4 text-center text-sm text-slate-500"
                          >
                            Tidak ada peserta didik yang cocok dengan filter
                            pencarian.
                          </td>
                        </tr>
                      ) : (
                        filteredStudents.map((student) => {
                          const isChecked = selectedIds.has(student.id);
                          const isFocused =
                            previewMode === "single" &&
                            focusedStudent?.id === student.id;
                          const uname = getStudentUsername(student) || "-";
                          const pwd = getStudentPassword(student);
                          const isExportingRow =
                            exportingKey === `single-${student.id}`;

                          return (
                            <tr
                              key={student.id}
                              className={`transition-colors ${
                                isFocused
                                  ? "bg-amber-50/60"
                                  : isChecked
                                  ? "bg-white hover:bg-slate-50"
                                  : "bg-slate-50/40 text-slate-400 hover:bg-slate-50"
                              }`}
                            >
                              <td className="py-2.5 pl-4 pr-2 align-middle">
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleStudentSelection(student.id)
                                  }
                                  aria-label={`Pilih ${student.namaLengkap}`}
                                  className="text-slate-500 hover:text-slate-900 cursor-pointer flex items-center"
                                >
                                  {isChecked ? (
                                    <CheckSquare
                                      size={16}
                                      className="text-emerald-600"
                                    />
                                  ) : (
                                    <Square size={16} />
                                  )}
                                </button>
                              </td>

                              <td className="py-2.5 px-3 align-middle">
                                <button
                                  type="button"
                                  onClick={() => handleFocusStudent(student)}
                                  className="text-left group cursor-pointer"
                                >
                                  <p className="font-bold text-slate-900 group-hover:text-blue-700 transition-colors leading-snug">
                                    {student.namaLengkap ||
                                      student.namaPanggilan ||
                                      "Siswa"}
                                  </p>
                                  <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                                    NISN: {student.nisn || "-"}
                                  </p>
                                </button>
                              </td>

                              <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                                <span className="text-xs font-bold text-slate-700">
                                  {student.kelas || "-"}
                                </span>
                              </td>

                              <td className="py-2.5 px-3 align-middle">
                                <div className="font-mono text-xs tabular-nums leading-tight">
                                  <p className="font-bold text-slate-800">
                                    {uname}
                                  </p>
                                  <p className="text-[11px] text-emerald-700 font-semibold">
                                    {options.includePassword ? pwd : "••••••"}
                                  </p>
                                </div>
                              </td>

                              <td className="py-2.5 pl-3 pr-4 align-middle text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleFocusStudent(student)}
                                    title="Pratinjau kartu satuan"
                                    className={`p-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                                      isFocused
                                        ? "bg-amber-100 border-amber-300 text-amber-900"
                                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
                                    }`}
                                  >
                                    <Eye size={14} />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleExportSinglePdf(student)
                                    }
                                    disabled={exportingKey !== null}
                                    title="Export PDF Satuan"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                                  >
                                    {isExportingRow ? (
                                      <Loader2
                                        size={13}
                                        className="animate-spin"
                                      />
                                    ) : (
                                      <FileDown size={13} />
                                    )}
                                    <span>PDF</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFocusedStudentId(student.id);
                                      setPreviewMode("single");
                                      triggerChromePrint([student]);
                                    }}
                                    title="Cetak Satuan via Chrome"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-600 hover:text-white hover:border-blue-600 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                                  >
                                    <Printer size={13} />
                                    <span>Cetak</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Right Column: Live Card Preview */}
            <div className="xl:col-span-5 flex flex-col gap-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <QrCode size={18} className="text-slate-700" />
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Pratinjau Kartu Login
                      </h2>
                      <p className="text-[11px] text-slate-500 font-medium tabular-nums">
                        {activePreviewStudents.length} kartu ·{" "}
                        {Math.max(
                          1,
                          Math.ceil(activePreviewStudents.length / 8)
                        )}{" "}
                        lembar A4 (8 kartu/lembar)
                      </p>
                    </div>
                  </div>

                  {/* Mode Switcher: Bulk vs Single */}
                  <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setPreviewMode("bulk")}
                      className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        previewMode === "bulk"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Masal ({selectedStudentsInView.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode("single")}
                      className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        previewMode === "single"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Satuan
                    </button>
                  </div>
                </div>

                {/* Single Mode Student Selector & Direct Actions */}
                {previewMode === "single" && focusedStudent && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck size={16} className="text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {focusedStudent.namaLengkap}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Kelas {focusedStudent.kelas || "-"} · NISN{" "}
                          {focusedStudent.nisn || "-"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleExportSinglePdf(focusedStudent)}
                        disabled={exportingKey !== null}
                        className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                      >
                        <FileDown size={13} />
                        <span>PDF Satuan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerChromePrint([focusedStudent])}
                        className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                      >
                        <Printer size={13} />
                        <span>Cetak</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Preview Canvas */}
                {activePreviewStudents.length === 0 ? (
                  <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50 text-sm text-slate-500">
                    Pilih minimal satu peserta didik dari tabel di sebelah kiri
                    untuk melihat pratinjau kartu login.
                  </div>
                ) : (
                  <div className="bg-slate-100/80 border border-slate-200 rounded-xl p-3 max-h-[620px] overflow-y-auto custom-scrollbar">
                    <div
                      className={`grid gap-2.5 ${
                        previewMode === "single"
                          ? "grid-cols-1 max-w-[360px] mx-auto"
                          : "grid-cols-1 sm:grid-cols-2"
                      }`}
                    >
                      {activePreviewStudents.map((student) => (
                        <div key={student.id}>
                          <LoginCardItem
                            student={student}
                            options={options}
                            qrDataUrl={qrMap[student.id]}
                            variant="preview"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Tips: QR Code pada kartu dapat dipindai langsung oleh siswa di
                  halaman <strong>Login Siswa</strong> untuk masuk otomatis
                  tanpa mengetik username dan password.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dedicated A4 Printable Sheets (Only visible when Chrome Print / Ctrl+P runs) */}
      <div className="hidden print:block bg-white text-slate-900">
        {printPages.map((pageCards, pageIdx) => (
          <section
            key={pageIdx}
            className={`w-full ${
              pageIdx < printPages.length - 1 ? "print-page-break" : ""
            }`}
          >
            {/* A4 Sheet Header */}
            <div className="flex items-center justify-between border-b border-slate-300 pb-2 mb-3">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  {effectivePrintStudents.length === 1
                    ? `Kartu Login Peserta Didik — ${
                        effectivePrintStudents[0].namaLengkap || "Siswa"
                      }`
                    : `Kartu Login Peserta Didik — ${activeClassLabel}`}
                </h2>
                <p className="text-[10px] text-slate-500">
                  {options.schoolName || "LITERASIA"}
                </p>
              </div>
              <p className="text-[10px] font-semibold text-slate-600 tabular-nums">
                {effectivePrintStudents.length} Kartu · Halaman {pageIdx + 1}/
                {printPages.length}
              </p>
            </div>

            {/* 2 Columns x 4 Rows Exact Millimeter A4 Card Grid */}
            <div className="grid grid-cols-2 gap-x-[8mm] gap-y-[5mm] justify-items-center">
              {pageCards.map((student) => (
                <div key={student.id}>
                  <LoginCardItem
                    student={student}
                    options={options}
                    qrDataUrl={qrMap[student.id]}
                    variant="print"
                  />
                </div>
              ))}
            </div>

            {/* A4 Sheet Footer */}
            <p className="text-center text-[9px] text-slate-400 mt-4">
              Petunjuk: Gunting mengikuti garis putus-putus. Siswa dapat masuk
              menggunakan QR Code atau Username & Password pada halaman Login
              Siswa.
            </p>
          </section>
        ))}
      </div>
    </GuruLayout>
  );
}
