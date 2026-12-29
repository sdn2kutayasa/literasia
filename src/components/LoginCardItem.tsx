import React from "react";
import LogoImage from "../assets/images/regenerated_image_1783954963873.png";
import {
  LoginCardStudent,
  LoginCardOptions,
  getStudentUsername,
  getStudentPassword,
} from "../lib/loginCardPdf";

interface LoginCardItemProps {
  student: LoginCardStudent;
  options: LoginCardOptions;
  qrDataUrl?: string | null;
  variant?: "preview" | "print";
}

export default function LoginCardItem({
  student,
  options,
  qrDataUrl,
  variant = "preview",
}: LoginCardItemProps) {
  const fullName = String(
    student.namaLengkap || student.namaPanggilan || "Peserta Didik"
  ).trim();
  const nisn = String(student.nisn || student.nis || "-").trim();
  const kelas = String(student.kelas || "6").trim();
  const fase = String(student.fase || "C").trim();
  const username = getStudentUsername(student) || "-";
  const password = options.includePassword
    ? getStudentPassword(student)
    : "••••••••";
  const yearLabel =
    options.academicYearOverride?.trim() ||
    String(student.tahunAjaran || "").trim();

  const isPrint = variant === "print";

  return (
    <div
      className={`print-avoid-break relative ${
        options.showCutLines
          ? "p-[1.5mm] border border-dashed border-slate-400 print:border-slate-400"
          : "p-[1.5mm] border border-transparent"
      }`}
    >
      <div
        className={`bg-white border border-slate-300 rounded-[10px] overflow-hidden flex flex-col justify-between shadow-xs print:shadow-none ${
          isPrint
            ? "w-[88mm] h-[58mm]"
            : "w-full aspect-[88/58] min-h-[196px]"
        }`}
      >
        {/* Header Band */}
        <div className="bg-slate-900 text-white px-3 py-2 border-b-[3px] border-[#ffca13] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-md bg-white p-0.5 shrink-0 overflow-hidden">
              <img
                src={LogoImage}
                alt="Logo LITERASIA"
                className="w-full h-full object-cover rounded-[3px]"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="text-[10px] font-bold text-white truncate">
                {options.schoolName || "LITERASIA"}
              </p>
              <p className="text-[8px] font-bold tracking-wide text-[#ffca13] uppercase truncate">
                {options.cardTitle || "KARTU LOGIN PESERTA DIDIK"}
              </p>
            </div>
          </div>
          <span className="text-[9px] font-extrabold text-slate-200 uppercase tracking-wide whitespace-nowrap shrink-0">
            KELAS {kelas}
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 px-3 py-2 flex items-stretch justify-between gap-2.5 min-h-0">
          {/* Student Details & Credentials */}
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
            <div className="min-w-0">
              <h4 className="font-display text-[12px] font-extrabold text-slate-900 leading-snug line-clamp-2">
                {fullName}
              </h4>
              <p className="text-[9px] font-medium text-slate-600 tabular-nums mt-0.5 truncate">
                NISN: {nisn} · Fase {fase}
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 flex flex-col gap-1">
              <div className="flex flex-col leading-tight">
                <span className="text-[7px] font-bold uppercase tracking-wider text-slate-500">
                  Username
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-900 tabular-nums truncate">
                  {username}
                </span>
              </div>
              <div className="border-t border-slate-200 pt-1 flex flex-col leading-tight">
                <span className="text-[7px] font-bold uppercase tracking-wider text-slate-500">
                  Password
                </span>
                <span
                  className={`font-mono text-[11px] font-bold tabular-nums truncate ${
                    options.includePassword ? "text-emerald-700" : "text-slate-500"
                  }`}
                >
                  {password}
                </span>
              </div>
            </div>
          </div>

          {/* QR Code Box */}
          {options.includeQr && (
            <div className="w-[74px] shrink-0 flex flex-col items-center justify-center gap-1">
              <div className="w-[72px] h-[72px] bg-white border border-slate-300 rounded-md p-1 flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Login ${fullName}`}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-[8px] text-slate-400 font-semibold text-center">
                    QR
                  </div>
                )}
              </div>
              <span className="text-[7px] font-bold text-slate-600 tracking-wide uppercase">
                Scan QR Login
              </span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-200 px-3 py-1 flex items-center justify-between text-[7.5px] text-slate-600 shrink-0">
          <span className="truncate">
            Portal Siswa LITERASIA · Simpan kartu dengan baik
          </span>
          {yearLabel && (
            <span className="font-bold text-slate-700 tabular-nums whitespace-nowrap ml-2">
              TA {yearLabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
