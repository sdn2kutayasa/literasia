import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getCountFromServer, query, where } from "../../lib/sheetsDb";
import { auth, db } from "../../firebase";
import { fetchSheetsStatus } from "../../lib/sheetsDb";
import LogoImage from "../../assets/images/regenerated_image_1783954963873.png";
import {
  BookOpen,
  Calculator,
  ArrowRight,
  Users,
  IdCard,
  LogOut,
  Plus,
  Minus,
  X as MultiplyIcon,
  Divide,
  FileText,
  BarChart3,
  Database,
  AlertTriangle,
} from "lucide-react";

export default function GuruPortal({ user }: { user: any }) {
  const [counts, setCounts] = useState({
    students: 0,
    literasiAssessments: 0,
    numerasiSessions: 0,
  });
  const [loading, setLoading] = useState(true);
  const [sheetsConnected, setSheetsConnected] = useState<boolean | null>(null);
  const [sheetsName, setSheetsName] = useState<string>("");

  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;

    const loadSummary = async () => {
      setLoading(true);
      try {
        const status = await fetchSheetsStatus();
        if (cancelled) return;
        setSheetsConnected(status.connected);
        setSheetsName(status.spreadsheetName || "");
        if (!status.connected) {
          setLoading(false);
          return;
        }
        const [stuCount, asmCount, numCount] = await Promise.all([
          getCountFromServer(
            query(
              collection(db, "students"),
              where("teacherId", "==", user.uid)
            )
          ),
          getCountFromServer(
            query(
              collection(db, "assessments"),
              where("teacherId", "==", user.uid)
            )
          ),
          getCountFromServer(
            query(
              collection(db, "numerasi_sessions"),
              where("teacherId", "==", user.uid)
            )
          ),
        ]);
        if (cancelled) return;
        setCounts({
          students: stuCount.data().count,
          literasiAssessments: asmCount.data().count,
          numerasiSessions: numCount.data().count,
        });
      } catch (err) {
        console.error("Failed loading portal summary:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 md:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0">
              <img
                src={LogoImage}
                alt="Logo LITERASIA"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold text-slate-900 leading-tight">
                LITERASIA · Portal Guru
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Pilih ruang kerja Literasi atau Numerasi dengan 1 data siswa terpadu
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2.5 pr-2">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user?.displayName || "Guru"}
                  className="w-8 h-8 rounded-full border border-slate-200"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                  {user?.email?.[0]?.toUpperCase() || "G"}
                </div>
              )}
              <div className="text-right">
                <p className="text-xs font-bold text-slate-800 leading-tight">
                  {user?.displayName || user?.name || "Guru Pengampu"}
                </p>
                <p className="text-[11px] text-slate-500">{user?.email}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => auth.signOut()}
              className="inline-flex items-center gap-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut size={14} />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Selector Stage */}
      <main className="flex-1 px-4 md:px-8 py-8 md:py-12">
        <div className="max-w-5xl mx-auto flex flex-col gap-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-1.5">
                Portal Awal Guru
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
                Pilih Menu Ruang Kerja Anda
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
                Menu, data latihan, dan progres perkembangan <strong>Literasi</strong> dan{" "}
                <strong>Numerasi</strong> dipisahkan sepenuhnya agar analisis lebih fokus, dengan tetap
                menggunakan satu identitas unik peserta didik.
              </p>
            </div>
            <div className="text-left md:text-right shrink-0">
              <p className="text-xs font-semibold text-slate-500">
                Identitas Siswa Terdaftar
              </p>
              <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                {loading ? "—" : `${counts.students} Siswa`}
              </p>
            </div>
          </div>

          {sheetsConnected === false && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-bold text-sm text-amber-900">
                    Konektor Google Spreadsheet Belum Terhubung
                  </h3>
                  <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                    Database aplikasi telah berpindah ke Google Spreadsheet. Pasang skrip
                    Apps Script dan tempelkan URL Web App agar seluruh data dapat dibaca
                    dan disimpan.
                  </p>
                </div>
              </div>
              <Link
                to="/guru/database-sheets"
                className="inline-flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Database size={15} />
                <span>Hubungkan Sekarang</span>
              </Link>
            </div>
          )}

          {/* 2 Distinct Domain Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* LITERASI CARD */}
            <Link
              to="/guru/dashboard"
              className="group bg-white rounded-3xl border border-slate-200 hover:border-amber-400 p-7 flex flex-col justify-between gap-6 transition-all hover:shadow-lg"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#ffca13] text-slate-950 flex items-center justify-center shadow-xs">
                    <BookOpen size={28} />
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      Modul Bahasa & Bacaan
                    </span>
                    <span className="text-sm font-bold text-slate-800 tabular-nums">
                      {loading ? "Memuat..." : `${counts.literasiAssessments} Asesmen`}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-2xl font-extrabold text-slate-900 group-hover:text-amber-700 transition-colors">
                    Portal Literasi
                  </h3>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Kelola asesmen membaca 4 kuadran, unggah PDF atau foto bacaan kamera,
                    asesmen menulis bebas, serta cetak rapor perkembangan literasi anak.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs font-semibold text-slate-600">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-amber-600 shrink-0" />
                    <span>Asesmen Kognitif AI</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <BarChart3 size={14} className="text-amber-600 shrink-0" />
                    <span>Analitik 4 Kuadran</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between bg-slate-900 group-hover:bg-amber-500 group-hover:text-slate-950 text-white px-5 py-3.5 rounded-2xl font-bold text-sm transition-colors">
                <span>Masuk Menu Literasi</span>
                <ArrowRight
                  size={18}
                  className="transition-transform group-hover:translate-x-1"
                />
              </div>
            </Link>

            {/* NUMERASI CARD */}
            <Link
              to="/guru/numerasi/dashboard"
              className="group bg-white rounded-3xl border border-slate-200 hover:border-teal-500 p-7 flex flex-col justify-between gap-6 transition-all hover:shadow-lg"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-xs">
                    <Calculator size={28} />
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      Modul Berhitung
                    </span>
                    <span className="text-sm font-bold text-teal-700 tabular-nums">
                      {loading ? "Memuat..." : `${counts.numerasiSessions} Sesi Latihan`}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-2xl font-extrabold text-slate-900 group-hover:text-teal-700 transition-colors">
                    Portal Numerasi
                  </h3>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Pantau progres latihan berhitung peserta didik pada 4 operasi dasar
                    secara terpisah: akurasi, tren kecepatan, dan tinjauan soal per anak.
                  </p>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-xs font-bold">
                  <div className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-teal-50 text-teal-700">
                    <Plus size={13} />
                    <span>Tambah</span>
                  </div>
                  <div className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-sky-50 text-sky-700">
                    <Minus size={13} />
                    <span>Kurang</span>
                  </div>
                  <div className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-amber-50 text-amber-700">
                    <MultiplyIcon size={13} />
                    <span>Kali</span>
                  </div>
                  <div className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-violet-50 text-violet-700">
                    <Divide size={13} />
                    <span>Bagi</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between bg-teal-600 group-hover:bg-teal-700 text-white px-5 py-3.5 rounded-2xl font-bold text-sm transition-colors">
                <span>Masuk Menu Numerasi</span>
                <ArrowRight
                  size={18}
                  className="transition-transform group-hover:translate-x-1"
                />
              </div>
            </Link>
          </div>

          {/* Shared Single Student Identity Strip */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Manajemen Identitas Peserta Didik Terpadu
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Satu data siswa & kartu login dipakai bersama untuk Portal Literasi dan Portal Numerasi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                to="/guru/siswa"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors whitespace-nowrap"
              >
                <Users size={15} className="text-slate-600" />
                <span>Data Siswa</span>
              </Link>
              <Link
                to="/guru/kartu-login"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
              >
                <IdCard size={15} className="text-[#ffca13]" />
                <span>Cetak Kartu Login</span>
              </Link>
              <Link
                to="/guru/database-sheets"
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                  sheetsConnected
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                    : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                }`}
                title={sheetsName ? `Terhubung ke ${sheetsName}` : "Atur Google Spreadsheet"}
              >
                <Database size={15} />
                <span>Database Sheets</span>
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
