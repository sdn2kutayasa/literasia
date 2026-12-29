import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Calculator,
  Users,
  IdCard,
  LogOut,
  ChevronsLeft,
  ChevronsRight,
  LayoutGrid,
  BookOpen,
  TrendingUp,
} from "lucide-react";
import { auth } from "../firebase";
import LogoImage from "../assets/images/regenerated_image_1783954963873.png";

const STORAGE_KEY = "literasia_guru_sidebar_collapsed";

export default function GuruNumerasiLayout({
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
    {
      name: "Dashboard Numerasi",
      path: "/guru/numerasi/dashboard",
      icon: Calculator,
    },
    {
      name: "Progres Per Siswa",
      path: "/guru/numerasi/progres",
      icon: TrendingUp,
    },
  ];

  const identityItems = [
    { name: "Data Siswa", path: "/guru/siswa", icon: Users },
    { name: "Kartu Login Siswa", path: "/guru/kartu-login", icon: IdCard },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans text-slate-900 print:bg-white print:block print:min-h-0">
      <aside
        className={`relative w-full ${
          isCollapsed ? "md:w-[78px] md:px-3 md:py-5" : "md:w-64 md:p-6"
        } bg-white border-b md:border-b-0 md:border-r border-slate-200 p-4 flex flex-col gap-2 shrink-0 transition-[width,padding] duration-200 ease-out print:hidden`}
      >
        {/* Desktop Roll-Left / Expand Handle */}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-expanded={!isCollapsed}
          aria-label={
            isCollapsed
              ? "Buka menu sebelah kiri"
              : "Perkecil menu sebelah kiri"
          }
          title={
            isCollapsed
              ? "Perluas menu kiri"
              : "Roll left / Perkecil menu kiri"
          }
          className="hidden md:flex absolute -right-3.5 top-7 w-7 h-7 rounded-full bg-white border border-slate-200 shadow-sm items-center justify-center text-slate-500 hover:text-teal-600 hover:border-teal-300 transition-colors z-30 cursor-pointer"
        >
          {isCollapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
        </button>

        {/* Brand Header */}
        <div
          className={`mb-2 md:mb-4 flex justify-between items-center ${
            isCollapsed ? "md:justify-center" : ""
          }`}
        >
          <div
            className={`flex items-center gap-3 ${
              isCollapsed ? "md:justify-center" : ""
            }`}
          >
            <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 shadow-sm border border-teal-100">
              <img
                src={LogoImage}
                alt="Logo LITERASIA"
                className="w-full h-full object-cover bg-white"
              />
            </div>
            <div className={isCollapsed ? "md:hidden" : ""}>
              <h2 className="font-bold text-lg leading-tight text-slate-800 whitespace-nowrap">
                LITERASIA
              </h2>
              <p className="text-[10px] text-teal-700 font-bold tracking-wide uppercase whitespace-nowrap">
                Portal Numerasi · Guru
              </p>
            </div>
          </div>

          <div className="flex md:hidden items-center gap-2">
            <Link
              to="/guru/portal"
              title="Pilih Portal"
              className="p-2 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-xl transition-colors"
            >
              <LayoutGrid size={18} />
            </Link>
            <button
              type="button"
              onClick={() => auth.signOut()}
              title="Keluar"
              className="p-2 bg-[#ff2c2c] text-white hover:bg-red-600 rounded-xl transition-colors"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>

        {/* Portal Switcher Strip */}
        <div className="hidden md:flex gap-1.5 mb-2">
          <Link
            to="/guru/portal"
            title="Pilih Portal Awal (Literasi / Numerasi)"
            className={`group relative flex items-center justify-center gap-1.5 ${
              isCollapsed ? "w-full py-2" : "flex-1 py-2 px-2.5"
            } rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors whitespace-nowrap`}
          >
            <LayoutGrid size={14} className="shrink-0" />
            <span className={isCollapsed ? "md:hidden" : ""}>Portal</span>
          </Link>
          {!isCollapsed && (
            <Link
              to="/guru/dashboard"
              title="Pindah ke Portal Literasi"
              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors whitespace-nowrap"
            >
              <BookOpen size={14} className="shrink-0" />
              <span>Ke Literasi</span>
            </Link>
          )}
        </div>

        {!isCollapsed && (
          <div className="text-[11px] font-bold text-teal-600 uppercase tracking-widest mb-1 mt-1 hidden md:block whitespace-nowrap">
            Menu Numerasi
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
                  isCollapsed
                    ? "md:justify-center md:px-0 md:py-3 px-4 py-3"
                    : "gap-3 px-4 py-3"
                } text-sm rounded-xl transition-colors whitespace-nowrap shrink-0 border ${
                  isActive
                    ? "font-bold text-white bg-teal-600 border-teal-600 shadow-sm"
                    : "font-medium text-slate-600 hover:bg-teal-50/70 hover:text-teal-800 border-transparent"
                }`}
              >
                <Icon
                  size={18}
                  className={isActive ? "text-white shrink-0" : "text-slate-500 shrink-0"}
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

          {!isCollapsed && (
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-3 mb-0.5 hidden md:block whitespace-nowrap">
              Identitas Siswa Terpadu
            </div>
          )}

          {identityItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={item.path}
                title={isCollapsed ? item.name : undefined}
                aria-label={item.name}
                className={`group relative flex items-center ${
                  isCollapsed
                    ? "md:justify-center md:px-0 md:py-2.5 px-3.5 py-2.5"
                    : "gap-3 px-4 py-2.5"
                } text-xs rounded-xl transition-colors whitespace-nowrap shrink-0 font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800`}
              >
                <Icon size={16} className="text-slate-400 shrink-0" />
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

        {/* Footer Profile & Logout */}
        <div className="mt-auto pt-4 flex-col gap-3 hidden md:flex">
          {isCollapsed ? (
            <div className="flex flex-col items-center gap-2.5 bg-slate-900 rounded-2xl py-3 px-2 text-white">
              <Link
                to="/guru/dashboard"
                title="Pindah ke Portal Literasi"
                className="w-9 h-9 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl transition-colors flex items-center justify-center"
              >
                <BookOpen size={15} />
              </Link>
              <button
                type="button"
                onClick={() => auth.signOut()}
                title="Keluar"
                aria-label="Keluar"
                className="w-9 h-9 bg-[#ff2c2c] hover:bg-red-600 text-white rounded-xl transition-colors flex items-center justify-center cursor-pointer"
              >
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center p-4 bg-slate-900 rounded-2xl text-white">
              <div className="flex items-center gap-3 w-full mb-3">
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt="Profile"
                    className="w-8 h-8 rounded-full border-2 border-slate-700"
                  />
                ) : (
                  <div className="w-8 h-8 bg-teal-900 text-teal-200 rounded-full flex items-center justify-center font-bold text-xs border-2 border-slate-700">
                    {user?.email?.[0]?.toUpperCase() || "G"}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {user?.displayName || user?.name || "Guru"}
                  </p>
                  <p className="text-[10px] text-teal-300 uppercase tracking-tighter">
                    Guru · Numerasi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => auth.signOut()}
                className="w-full py-2 bg-[#ff2c2c] hover:bg-red-600 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut size={14} />
                Keluar
              </button>
            </div>
          )}
        </div>
      </aside>

      <main className="flex-1 flex flex-col md:h-screen md:overflow-hidden bg-slate-50 print:h-auto print:overflow-visible print:bg-white">
        <div className="flex-1 overflow-y-auto p-5 md:p-8 print:overflow-visible print:p-0">
          <div
            className={`${
              isCollapsed ? "max-w-full" : "max-w-6xl"
            } mx-auto flex flex-col gap-6 transition-[max-width] duration-200 print:max-w-none print:gap-0`}
          >
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
