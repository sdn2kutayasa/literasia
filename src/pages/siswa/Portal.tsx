import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getCountFromServer, query, where } from "../../lib/sheetsDb";
import { db } from "../../firebase";
import LogoImage from "../../assets/images/regenerated_image_1783954963873.png";
import {
  BookOpen,
  Calculator,
  ArrowRight,
  LogOut,
  Plus,
  Minus,
  X as MultiplyIcon,
  Divide,
  User,
  TrendingUp,
} from "lucide-react";

export default function SiswaPortal({ user }: { user: any }) {
  const [counts, setCounts] = useState({
    literasiCount: 0,
    numerasiCount: 0,
  });

  const studentId = user?.id || user?.username || "";
  const studentName = user?.namaLengkap || user?.namaPanggilan || "Peserta Didik";
  const studentNick = user?.namaPanggilan || studentName.split(" ")[0];

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;

    const loadStats = async () => {
      try {
        const [litCount, numCount] = await Promise.all([
          getCountFromServer(
            query(
              collection(db, "assessment_responses"),
              where("studentId", "==", studentId),
              where("status", "==", "submitted")
            )
          ),
          getCountFromServer(
            query(
              collection(db, "numerasi_sessions"),
              where("studentId", "==", studentId)
            )
          ),
        ]);
        if (cancelled) return;
        setCounts({
          literasiCount: litCount.data().count,
          numerasiCount: numCount.data().count,
        });
      } catch (err) {
        console.error("Gagal memuat ringkasan siswa:", err);
      }
    };

    loadStats();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const handleLogout = () => {
    localStorage.removeItem("studentSession");
    window.location.href = "/siswa/login";
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 md:px-8 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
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
                LITERASIA · Portal Siswa
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Kelas {user?.kelas || "6"} · Fase {user?.fase || "C"} · NISN{" "}
                <span className="font-mono tabular-nums">{user?.nisn || studentId}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut size={14} />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      {/* Main Selector */}
      <main className="flex-1 px-4 md:px-8 py-8 md:py-12">
        <div className="max-w-5xl mx-auto flex flex-col gap-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-teal-700 mb-1">
                Halo, {studentNick}!
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
                Mau Belajar Apa Hari Ini?
              </h2>
              <p className="text-sm text-slate-600 mt-1.5">
                Pilih ruang belajarmu: <strong>Literasi</strong> untuk membaca & menulis, atau{" "}
                <strong>Numerasi</strong> untuk melatih kecepatan berhitungmu.
              </p>
            </div>

            <Link
              to="/siswa/biodataku"
              className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs font-bold text-slate-700 transition-colors"
            >
              <User size={14} />
              <span>Profil: {studentName}</span>
            </Link>
          </div>

          {/* 2 Big Choice Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* LITERASI */}
            <Link
              to="/siswa/asesmen"
              className="group bg-white rounded-3xl border-2 border-slate-200 hover:border-amber-400 p-7 flex flex-col justify-between gap-6 transition-all hover:shadow-lg"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#ffca13] text-slate-950 flex items-center justify-center shadow-xs">
                    <BookOpen size={28} />
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      Progres Literasi
                    </span>
                    <span className="text-sm font-extrabold text-slate-800 tabular-nums">
                      {counts.literasiCount} Asesmen Selesai
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-2xl font-extrabold text-slate-900 group-hover:text-amber-700 transition-colors">
                    Menu Literasi
                  </h3>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Kerjakan asesmen membaca, menulis paragraf bebas, pantau
                    dashboard perkembangan literasimu, dan baca contoh perbaikan.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between bg-slate-900 group-hover:bg-amber-500 group-hover:text-slate-950 text-white px-5 py-3.5 rounded-2xl font-bold text-sm transition-colors">
                <span>Masuk ke Literasi</span>
                <ArrowRight
                  size={18}
                  className="transition-transform group-hover:translate-x-1"
                />
              </div>
            </Link>

            {/* NUMERASI */}
            <Link
              to="/siswa/numerasi"
              className="group bg-white rounded-3xl border-2 border-slate-200 hover:border-teal-500 p-7 flex flex-col justify-between gap-6 transition-all hover:shadow-lg"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-xs">
                    <Calculator size={28} />
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      Progres Numerasi
                    </span>
                    <span className="text-sm font-extrabold text-teal-700 tabular-nums">
                      {counts.numerasiCount} Sesi Berhitung
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-2xl font-extrabold text-slate-900 group-hover:text-teal-700 transition-colors">
                    Menu Numerasi
                  </h3>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Asah kemampuan berhitung cepat mulai dari penjumlahan, pengurangan,
                    perkalian, hingga pembagian dan pantau kenaikan skormu!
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
                <span>Masuk ke Numerasi</span>
                <ArrowRight
                  size={18}
                  className="transition-transform group-hover:translate-x-1"
                />
              </div>
            </Link>
          </div>

          {/* Quick Link to Progress */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 px-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-2 font-medium">
              <TrendingUp size={15} className="text-teal-600 shrink-0" />
              <span>
                Catatan progres <strong>Literasi</strong> dan <strong>Numerasi</strong>{" "}
                disimpan terpisah secara otomatis di akunmu.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/siswa/latihan-mandiri"
                className="font-bold text-slate-900 hover:bg-amber-400 px-3 py-1.5 rounded-lg bg-[#ffca13] transition-colors"
              >
                Latihan Mandiri
              </Link>
              <Link
                to="/siswa/dashboard-literasi"
                className="font-bold text-amber-800 hover:text-amber-950 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 transition-colors"
              >
                Dashboard Literasi
              </Link>
              <Link
                to="/siswa/numerasi/progres"
                className="font-bold text-teal-700 hover:text-teal-900 px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 transition-colors"
              >
                Progres Numerasi
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
