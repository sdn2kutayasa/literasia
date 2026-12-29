/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "./firebase";
import Home from "./pages/Home";
import GuruLogin from "./pages/guru/Login";
import GuruPortal from "./pages/guru/Portal";
import GuruDashboard from "./pages/guru/Dashboard";
import GuruSiswa from "./pages/guru/Siswa";
import GuruKartuLogin from "./pages/guru/KartuLogin";
import GuruAsesmen from "./pages/guru/Asesmen";
import GuruHasilAsesmen from "./pages/guru/HasilAsesmen";
import GuruDataLatihanMandiri from "./pages/guru/DataLatihanMandiri";
import GuruNumerasiDashboard from "./pages/guru/NumerasiDashboard";
import GuruNumerasiProgres from "./pages/guru/NumerasiProgres";
import GuruDatabaseSheets from "./pages/guru/DatabaseSheets";
import SiswaLogin from "./pages/siswa/Login";
import SiswaPortal from "./pages/siswa/Portal";
import SiswaBiodata from "./pages/siswa/Biodata";
import SiswaDashboardLiterasi from "./pages/siswa/DashboardLiterasi";
import SiswaAsesmen from "./pages/siswa/Asesmen";
import SiswaLatihanMandiri from "./pages/siswa/LatihanMandiri";
import HasilPenilaianSiswa from "./pages/siswa/HasilPenilaianSiswa";
import SiswaNumerasiLatihan from "./pages/siswa/NumerasiLatihan";
import SiswaNumerasiProgres from "./pages/siswa/NumerasiProgres";

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState<"guru" | "siswa" | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      // First check for student session
      const studentSession = localStorage.getItem("studentSession");
      if (studentSession && window.location.pathname.startsWith("/siswa")) {
        setUser(JSON.parse(studentSession));
        setRole("siswa");
        setLoading(false);
        return;
      }

      // Otherwise rely on Firebase Auth (Guru)
      const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
          setUser(currentUser);
          setRole("guru");
        } else {
          // If no Firebase user and not on a siswa path (handled above), or no session
          // we should reset state unless we are a student navigating around
          if (!localStorage.getItem("studentSession")) {
            setUser(null);
            setRole(null);
          } else if (localStorage.getItem("studentSession")) {
             setUser(JSON.parse(localStorage.getItem("studentSession")!));
             setRole("siswa");
          }
        }
        setLoading(false);
      });
      
      return () => unsubscribe();
    };
    
    checkAuth();
  }, []);

  if (loading) return <div className="flex h-screen items-center justify-center">Loading...</div>;

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        
        <Route path="/guru/login" element={user && role === "guru" ? <Navigate to="/guru/portal" /> : <GuruLogin />} />
        <Route path="/guru/portal" element={user && role === "guru" ? <GuruPortal user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/dashboard" element={user && role === "guru" ? <GuruDashboard user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/siswa" element={user && role === "guru" ? <GuruSiswa user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/kartu-login" element={user && role === "guru" ? <GuruKartuLogin user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/asesmen" element={user && role === "guru" ? <GuruAsesmen user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/hasil-asesmen" element={user && role === "guru" ? <GuruHasilAsesmen user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/latihan-mandiri" element={user && role === "guru" ? <GuruDataLatihanMandiri user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/numerasi/dashboard" element={user && role === "guru" ? <GuruNumerasiDashboard user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/numerasi/progres" element={user && role === "guru" ? <GuruNumerasiProgres user={user} /> : <Navigate to="/guru/login" />} />
        <Route path="/guru/database-sheets" element={user && role === "guru" ? <GuruDatabaseSheets user={user} /> : <Navigate to="/guru/login" />} />

        <Route path="/siswa/login" element={user && role === "siswa" ? <Navigate to="/siswa/portal" /> : <SiswaLogin />} />
        <Route path="/siswa/portal" element={user && role === "siswa" ? <SiswaPortal user={user} /> : <Navigate to="/siswa/login" />} />
        <Route path="/siswa/dashboard-literasi" element={user && role === "siswa" ? <SiswaDashboardLiterasi user={user} /> : <Navigate to="/siswa/login" />} />
        <Route path="/siswa/biodataku" element={user && role === "siswa" ? <SiswaBiodata user={user} /> : <Navigate to="/siswa/login" />} />
        <Route path="/siswa/asesmen" element={user && role === "siswa" ? <SiswaAsesmen user={user} /> : <Navigate to="/siswa/login" />} />
        <Route path="/siswa/latihan-mandiri" element={user && role === "siswa" ? <SiswaLatihanMandiri user={user} /> : <Navigate to="/siswa/login" />} />
        <Route path="/siswa/hasil-penilaian" element={user && role === "siswa" ? <HasilPenilaianSiswa user={user} /> : <Navigate to="/siswa/login" />} />
        <Route path="/siswa/numerasi" element={user && role === "siswa" ? <SiswaNumerasiLatihan user={user} /> : <Navigate to="/siswa/login" />} />
        <Route path="/siswa/numerasi/progres" element={user && role === "siswa" ? <SiswaNumerasiProgres user={user} /> : <Navigate to="/siswa/login" />} />
      </Routes>
    </BrowserRouter>
  );
}

