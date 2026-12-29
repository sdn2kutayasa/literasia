import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BarChart3,
  User,
  PenTool,
  LogOut,
  FileText,
  ChevronsLeft,
  ChevronsRight,
  LayoutGrid,
  Calculator,
  Sparkles,
} from "lucide-react";
import LogoImage from "../assets/images/regenerated_image_1783954963873.png";

const STORAGE_KEY = "literasia_siswa_sidebar_collapsed";

export default function SiswaLayout({
  children,
  user,
}: {
  children: React.ReactNode;
  user: any;
}) {
  const location = useLocation();
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  const navItems = [
    { name: "Dashboard Literasi", path: "/siswa/dashboard-literasi", icon: BarChart3 },
    { name: "Asesmen Literasi", path: "/siswa/asesmen", icon: PenTool },
    { name: "Latihan Mandiri", path: "/siswa/latihan-mandiri", icon: Sparkles },
    { name: "Hasil Penilaian", path: "/siswa/hasil-penilaian", icon: FileText },
    { name: "Biodataku", path: "/siswa/biodataku", icon: User },
  ];

  const handleLogout = () => {
    localStorage.removeItem("studentSession");
    window.location.href = "/siswa/login";
  };

  const studentLabel = user?.namaPanggilan || user?.namaLengkap || "Siswa";

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans text-slate-900">
      <aside
        className={`relative w-full ${
          isCollapsed ? "md:w-[78px] md:px-3 md:py-5" : "md:w-64 md:p-6"
        } bg-white border-b md:border-b-0 md:border-r border-slate-200 flex flex-col p-4 gap-2 shrink-0 transition-[width,padding] duration-200 ease-out print:hidden`}
      >
        {/* Desktop Roll-Left / Expand Handle */}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? "Buka menu sebelah kiri" : "Perkecil menu sebelah kiri"}
          title={isCollapsed ? "Perluas menu kiri" : "Roll left / Perkecil menu kiri"}
          className="hidden md:flex absolute -right-3.5 top-7 w-7 h-7 rounded-full bg-white border border-slate-200 shadow-sm items-center justify-center text-slate-500 hover:text-blue-600 hover:border-blue-300 transition-colors z-30 cursor-pointer"
        >
          {isCollapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
        </button>

        {/* Brand Header */}
        <div
          className={`mb-3 md:mb-5 flex justify-between items-center ${
            isCollapsed ? "md:justify-center" : ""
          }`}
        >
          <div
            className={`flex items-center gap-3 ${
              isCollapsed ? "md:justify-center" : ""
            }`}
          >
            <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 shadow-sm border border-slate-100">
              <img
                src={LogoImage}
                alt="Logo LITERASIA"
                className="w-full h-full object-cover bg-white"
              />
            </div>
            <div className={isCollapsed ? "md:hidden" : "min-w-0"}>
              <h2 className="font-bold text-lg leading-tight text-slate-800 whitespace-nowrap">
                LITERASIA
              </h2>
              <p className="text-[10px] text-amber-700 font-bold tracking-wide uppercase truncate max-w-[140px]">
                Literasi · {studentLabel}
              </p>
            </div>
          </div>

          {/* Mobile Portal & Logout */}
          <div className="flex md:hidden items-center gap-2">
            <Link
              to="/siswa/portal"
              title="Pilih Portal"
              className="p-2 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-xl transition-colors"
            >
              <LayoutGrid size={18} />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Keluar"
              className="p-2 bg-[#ff2c2c] text-white hover:bg-red-600 rounded-xl transition-colors"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>

        {/* Desktop Portal Switcher */}
        <div className="hidden md:flex gap-1.5 mb-2">
          <Link
            to="/siswa/portal"
            title="Pilih Portal Awal (Literasi / Numerasi)"
            className={`flex items-center justify-center gap-1.5 ${
              isCollapsed ? "w-full py-2" : "flex-1 py-2 px-2.5"
            } rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors whitespace-nowrap`}
          >
            <LayoutGrid size={14} className="shrink-0" />
            <span className={isCollapsed ? "md:hidden" : ""}>Portal</span>
          </Link>
          {!isCollapsed && (
            <Link
              to="/siswa/numerasi"
              title="Pindah ke Menu Numerasi"
              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-[11px] font-bold bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 transition-colors whitespace-nowrap"
            >
              <Calculator size={14} className="shrink-0" />
              <span>Ke Numerasi</span>
            </Link>
          )}
        </div>

        {!isCollapsed && (
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1 mt-0 md:mt-1 hidden md:block whitespace-nowrap">
            Menu Literasi
          </div>
        )}

        <nav className="flex md:flex-col gap-2 overflow-x-auto md:overflow-visible scrollbar-hide pb-2 md:pb-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                title={isCollapsed ? item.name : undefined}
                aria-label={item.name}
                className={`group relative flex items-center ${
                  isCollapsed ? "md:justify-center md:px-0 md:py-3 px-4 py-3" : "gap-3 px-4 py-3"
                } text-sm rounded-xl transition-colors whitespace-nowrap shrink-0 border ${
                  isActive
                    ? "font-bold text-black bg-[#ffca13] border-white shadow-sm"
                    : "font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800 border-transparent"
                }`}
              >
                <Icon
                  size={18}
                  className={isActive ? "text-black shrink-0" : "text-slate-500 shrink-0"}
                />
                <span className={isCollapsed ? "md:hidden" : ""}>{item.name}</span>

                {isCollapsed && (
                  <span
                    role="tooltip"
                    className="hidden md:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold whitespace-nowrap shadow-md z-40"
                  >
                    {item.name}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto hidden md:flex flex-col pt-4">
          {isCollapsed ? (
            <button
              type="button"
              onClick={handleLogout}
              title={`Keluar (${studentLabel})`}
              aria-label="Keluar"
              className="flex items-center justify-center w-11 h-11 mx-auto bg-[#ff2c2c] hover:bg-red-600 text-white rounded-xl transition-colors cursor-pointer"
            >
              <LogOut size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center justify-center gap-2 w-full py-3 bg-[#ff2c2c] hover:bg-red-600 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              <LogOut size={16} />
              <span>Keluar</span>
            </button>
          )}
        </div>
      </aside>

      <main className="flex-1 flex flex-col md:h-screen md:overflow-hidden bg-slate-50">
        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          <div
            className={`${
              isCollapsed ? "max-w-full" : "max-w-5xl"
            } mx-auto flex flex-col gap-6 transition-[max-width] duration-200`}
          >
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
