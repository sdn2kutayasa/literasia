import React, { useState, useEffect } from "react";
import { collection, query, where, getDocs, limit } from "../../lib/sheetsDb";
import { db } from "../../firebase";
import { formatFirestoreErrorForUser } from "../../lib/firestoreCache";
import { useNavigate, Link } from "react-router-dom";
import { LogIn, Home, QrCode, Upload, Camera, AlertCircle, X, RefreshCw, Check, User } from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";

// Helper to extract 10-digit or digits-based NISN from scanned QR code text
function extractNISN(text: string): string | null {
  if (!text) return null;
  
  // 1. Try JSON parsing
  try {
    const data = JSON.parse(text);
    if (data.nisn) return String(data.nisn).trim();
    if (data.username) return String(data.username).trim();
    if (data.nis) return String(data.nis).trim();
  } catch (e) {
    // Not JSON, continue
  }

  // 2. Look for explicit labels: "nisn", "username", "nis" followed by numbers
  const labelRegex = /(?:nisn|username|nis|id)\s*[:=]\s*(\d+)/i;
  const labelMatch = text.match(labelRegex);
  if (labelMatch && labelMatch[1]) {
    return labelMatch[1];
  }

  // 3. Look for a 10-digit number sequence (standard NISN length in Indonesia)
  const nisnRegex = /\b\d{10}\b/;
  const nisnMatch = text.match(nisnRegex);
  if (nisnMatch) {
    return nisnMatch[0];
  }

  // 4. Look for any sequence of 5-15 digits (fallback for shorter NIS or NISN)
  const anyDigitsRegex = /\b\d{5,15}\b/;
  const anyDigitsMatch = text.match(anyDigitsRegex);
  if (anyDigitsMatch) {
    return anyDigitsMatch[0];
  }

  // 5. Fallback: return the trimmed raw text if it is alphanumeric/numeric
  const trimmed = text.trim();
  if (/^[a-zA-Z0-9]+$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export default function SiswaLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  
  // QR Code states
  const [showQrModal, setShowQrModal] = useState(false);
  const [scannerType, setScannerType] = useState<"camera" | "file">("camera");
  const [qrError, setQrError] = useState("");
  const [qrSuccessMsg, setQrSuccessMsg] = useState("");
  const [qrScanning, setQrScanning] = useState(false);

  // QR Code Confirmation states
  const [scannedStudent, setScannedStudent] = useState<any | null>(null);
  const [scannedExtractedId, setScannedExtractedId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<"scanning" | "detected_confirm" | "not_found" | null>(null);

  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    
    try {
      const q = query(
        collection(db, "students"),
        where("username", "==", username),
        where("password", "==", password),
        limit(1)
      );
      const snap = await getDocs(q);
      
      if (snap.empty) {
        setError("Username atau password salah.");
      } else {
        const student = snap.docs[0].data();
        localStorage.setItem("studentSession", JSON.stringify({ id: snap.docs[0].id, ...student }));
        window.location.href = "/siswa/portal";
      }
    } catch (e) {
      setError(
        formatFirestoreErrorForUser(e, "Terjadi kesalahan saat masuk ke akun.")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleQrDetected = async (decodedText: string) => {
    setQrError("");
    setQrSuccessMsg("");
    setLoading(true);

    const extracted = extractNISN(decodedText);
    if (!extracted) {
      setQrError(`Tidak dapat menemukan informasi NISN pada QR Code ini. Hasil scan: "${decodedText.substring(0, 40)}..."`);
      setLoading(false);
      return;
    }

    setQrSuccessMsg(`Mendeteksi NISN/Username: ${extracted}. Mencari data siswa...`);

    try {
      // 1. Query by username
      let q = query(collection(db, "students"), where("username", "==", extracted), limit(1));
      let snap = await getDocs(q);
      
      // 2. Query by nisn field if username query is empty
      if (snap.empty) {
        q = query(collection(db, "students"), where("nisn", "==", extracted), limit(1));
        snap = await getDocs(q);
      }

      // 3. Query by nis field if still empty
      if (snap.empty) {
        q = query(collection(db, "students"), where("nis", "==", extracted), limit(1));
        snap = await getDocs(q);
      }

      if (snap.empty) {
        setScannedExtractedId(extracted);
        setConfirmState("not_found");
        setQrSuccessMsg("");
      } else {
        const student = snap.docs[0].data();
        setScannedStudent({ id: snap.docs[0].id, ...student });
        setConfirmState("detected_confirm");
        setQrSuccessMsg("");
      }
    } catch (err) {
      console.error("Firebase error on QR login:", err);
      setQrError(
        formatFirestoreErrorForUser(
          err,
          "Terjadi kesalahan koneksi saat memverifikasi data."
        )
      );
      setQrSuccessMsg("");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmLogin = () => {
    if (!scannedStudent) return;
    setLoading(true);
    setQrSuccessMsg(`Selamat datang, ${scannedStudent.namaLengkap || scannedStudent.namaPanggilan}. Sedang masuk...`);
    
    setTimeout(() => {
      localStorage.setItem("studentSession", JSON.stringify(scannedStudent));
      window.location.href = "/siswa/portal";
    }, 1000);
  };

  const handleResetScan = () => {
    setScannedStudent(null);
    setScannedExtractedId(null);
    setQrError("");
    setQrSuccessMsg("");
    setConfirmState("scanning");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setQrError("");
    setQrSuccessMsg("Membaca file gambar...");
    
    // Create an instance for scanning file
    const html5QrCode = new Html5Qrcode("qr-reader-hidden-container");
    try {
      const decodedText = await html5QrCode.scanFile(file, false);
      handleQrDetected(decodedText);
    } catch (err) {
      console.error("QR Code file scan failed:", err);
      setQrError("Gagal membaca QR Code dari file gambar. Pastikan gambar QR Code jelas dan tidak buram.");
      setQrSuccessMsg("");
    }
  };

  // Setup camera scanner inside useEffect
  useEffect(() => {
    let html5QrCode: Html5Qrcode | null = null;

    if (showQrModal && confirmState === "scanning" && scannerType === "camera") {
      setQrError("");
      setQrSuccessMsg("");
      setQrScanning(true);
      
      const timer = setTimeout(() => {
        try {
          html5QrCode = new Html5Qrcode("qr-reader-container");
          html5QrCode.start(
            { facingMode: "environment" },
            {
              fps: 10,
              qrbox: (width, height) => {
                const min = Math.min(width, height);
                return {
                  width: Math.floor(min * 0.7),
                  height: Math.floor(min * 0.7)
                };
              }
            },
            (decodedText) => {
              handleQrDetected(decodedText);
              if (html5QrCode) {
                html5QrCode.stop().catch(err => console.error("Error stopping camera", err));
              }
            },
            () => {
              // Ignore scanning errors (keep scanning)
            }
          ).catch(err => {
            console.error("Failed to start camera scanner:", err);
            setQrError("Gagal membuka kamera. Pastikan izin kamera telah diberikan atau coba gunakan opsi Unggah Gambar QR.");
            setQrScanning(false);
          });
        } catch (e) {
          console.error("Scanner init error:", e);
          setQrError("Gagal menginisialisasi kamera.");
          setQrScanning(false);
        }
      }, 300);

      return () => {
        clearTimeout(timer);
        if (html5QrCode && html5QrCode.isScanning) {
          html5QrCode.stop().catch(err => console.error("Error stopping camera in cleanup", err));
        }
      };
    }
  }, [showQrModal, confirmState, scannerType]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 font-sans text-slate-900">
      <div className="max-w-sm w-full bg-white rounded-3xl shadow-sm border border-slate-200 p-8 flex flex-col gap-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-800 mb-2">Login Siswa</h1>
          <p className="text-sm text-slate-500 font-medium">Masukkan username dan password dari gurumu.</p>
        </div>
        
        <form onSubmit={handleLogin} className="flex flex-col gap-4">
          {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg text-xs font-bold">{error}</div>}
          
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wide">Username (NISN)</label>
            <input 
              type="text" 
              required
              className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 text-sm font-medium outline-none focus:border-emerald-500 focus:bg-white transition-all"
              value={username}
              onChange={e => setUsername(e.target.value)}
            />
          </div>
          
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wide">Password</label>
            <input 
              type="password" 
              required
              className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 text-sm font-medium outline-none focus:border-emerald-500 focus:bg-white transition-all"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 mt-2 bg-emerald-600 hover:bg-emerald-500 text-white p-4 rounded-xl transition-colors font-bold text-sm"
          >
            <LogIn size={18} />
            <span>{loading ? "Masuk..." : "Masuk"}</span>
          </button>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200"></div>
            <span className="flex-shrink mx-4 text-slate-400 text-[10px] font-bold uppercase tracking-wider">Atau</span>
            <div className="flex-grow border-t border-slate-200"></div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowQrModal(true);
              setScannerType("camera");
              setQrError("");
              setQrSuccessMsg("");
              setScannedStudent(null);
              setScannedExtractedId(null);
              setConfirmState("scanning");
            }}
            className="w-full flex items-center justify-center gap-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 p-4 rounded-xl transition-all font-bold text-sm"
          >
            <QrCode size={18} />
            <span>Login Cepat via QR Code</span>
          </button>
        </form>

        <Link
          to="/"
          className="flex items-center justify-center gap-2 text-slate-500 hover:text-slate-800 transition-colors text-sm font-medium mt-2"
        >
          <Home size={16} />
          <span>Kembali ke Beranda</span>
        </Link>
      </div>

      {/* QR Code Scanner & Confirmation Modal */}
      {showQrModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-xl border border-slate-100 flex flex-col gap-5 relative">
            <button
              onClick={() => setShowQrModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all"
            >
              <X size={20} />
            </button>

            {/* SCANNING STATE */}
            {confirmState === "scanning" && (
              <>
                <div className="text-center">
                  <h3 className="text-lg font-bold text-slate-800 flex items-center justify-center gap-2">
                    <QrCode className="text-emerald-600" size={24} />
                    <span>Login dengan QR Code</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Gunakan kartu siswa berisi QR Code untuk masuk secara otomatis
                  </p>
                </div>

                {/* Tab Switched Scanner */}
                <div className="flex bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setScannerType("camera")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${
                      scannerType === "camera"
                        ? "bg-white text-emerald-700 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Camera size={14} />
                    <span>Kamera Webcam</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannerType("file")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${
                      scannerType === "file"
                        ? "bg-white text-emerald-700 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Upload size={14} />
                    <span>Unggah Gambar</span>
                  </button>
                </div>

                {/* Scanning Stage */}
                <div className="bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden relative flex flex-col items-center justify-center min-h-[250px] p-4">
                  {scannerType === "camera" ? (
                    <div className="w-full flex flex-col items-center gap-3">
                      <div id="qr-reader-container" className="w-full max-w-[240px] aspect-square overflow-hidden rounded-xl border border-slate-300 bg-black"></div>
                      {qrScanning && (
                        <div className="flex items-center gap-2 text-xs text-emerald-600 font-bold animate-pulse">
                          <RefreshCw size={12} className="animate-spin" />
                          <span>Kamera Aktif... Arahkan QR Code</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="w-full flex flex-col items-center justify-center p-6 text-center gap-4">
                      <div className="bg-emerald-50 p-4 rounded-full border border-emerald-100 text-emerald-600">
                        <Upload size={32} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <p className="text-sm font-bold text-slate-700">Pilih file QR Code</p>
                        <p className="text-xs text-slate-400">Dukung gambar format PNG, JPG, atau JPEG</p>
                      </div>
                      <label className="cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs py-2 px-4 rounded-xl transition-all shadow-sm">
                        Pilih Gambar
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleFileUpload}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Feedback & Status Message */}
                {qrError && (
                  <div className="bg-red-50 text-red-600 border border-red-100 p-3.5 rounded-xl text-xs font-medium flex items-start gap-2 leading-relaxed">
                    <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-500" />
                    <span>{qrError}</span>
                  </div>
                )}

                {qrSuccessMsg && (
                  <div className="bg-emerald-50 text-emerald-700 border border-emerald-100 p-3.5 rounded-xl text-xs font-medium flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping mr-1"></div>
                    <span className="font-bold">{qrSuccessMsg}</span>
                  </div>
                )}

                {/* Hidden container required for file decoding */}
                <div id="qr-reader-hidden-container" className="hidden"></div>

                <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowQrModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all"
                  >
                    Tutup
                  </button>
                </div>
              </>
            )}

            {/* DETECTED CONFIRM STATE */}
            {confirmState === "detected_confirm" && scannedStudent && (
              <div className="flex flex-col gap-4">
                <div className="text-center flex flex-col items-center gap-2">
                  <div className="bg-emerald-100 text-emerald-600 p-4 rounded-full border border-emerald-200 flex items-center justify-center w-16 h-16 shadow-sm">
                    <Check size={32} className="stroke-[3]" />
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-800 mt-2">Siswa Terdeteksi!</h3>
                  <p className="text-xs text-slate-500">Apakah data di bawah ini benar-benar kamu?</p>
                </div>

                <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 flex flex-col gap-3">
                  <div className="flex flex-col gap-1 border-b border-slate-200/60 pb-2.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Nama Lengkap</span>
                    <span className="text-sm font-bold text-slate-800">{scannedStudent.namaLengkap || "-"}</span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">NISN / Username</span>
                      <span className="text-sm font-bold text-slate-800">{scannedStudent.username || scannedStudent.nisn || "-"}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Kelas</span>
                      <span className="text-sm font-bold text-slate-800">{scannedStudent.kelas || "-"}</span>
                    </div>
                  </div>
                </div>

                {qrSuccessMsg && (
                  <div className="bg-emerald-50 text-emerald-700 border border-emerald-100 p-3 rounded-xl text-xs font-bold flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping mr-1"></div>
                    <span>{qrSuccessMsg}</span>
                  </div>
                )}

                <div className="flex flex-col gap-2 mt-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleConfirmLogin}
                    className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white p-4 rounded-xl transition-colors font-extrabold text-sm shadow-sm"
                  >
                    <Check size={18} />
                    <span>Ya, Masuk Sekarang</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetScan}
                    className="w-full flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 p-4 rounded-xl transition-all font-bold text-sm"
                  >
                    <X size={16} />
                    <span>Bukan Saya (Scan Lagi)</span>
                  </button>
                </div>
              </div>
            )}

            {/* NOT FOUND STATE */}
            {confirmState === "not_found" && (
              <div className="flex flex-col gap-4">
                <div className="text-center flex flex-col items-center gap-2">
                  <div className="bg-red-50 text-red-500 p-4 rounded-full border border-red-100 flex items-center justify-center w-16 h-16 shadow-sm">
                    <AlertCircle size={32} />
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-800 mt-2">Data Tidak Ditemukan</h3>
                  <p className="text-xs text-slate-500">Hasil scan QR Code tidak sesuai</p>
                </div>

                <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 flex flex-col items-center gap-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Kode yang Dibaca</span>
                  <span className="text-base font-mono font-bold text-red-600 bg-red-50 border border-red-100 px-3 py-1 rounded-xl">
                    {scannedExtractedId || "Tidak valid"}
                  </span>
                  <p className="text-xs text-slate-500 text-center leading-relaxed mt-1">
                    Siswa dengan NISN atau Username di atas tidak ditemukan di dalam database sekolah. Pastikan kamu memindai kartu QR Code yang benar.
                  </p>
                </div>

                <div className="flex flex-col gap-2 mt-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={handleResetScan}
                    className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white p-4 rounded-xl transition-colors font-extrabold text-sm shadow-sm"
                  >
                    <RefreshCw size={16} />
                    <span>Coba Scan Lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQrModal(false)}
                    className="w-full flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 p-4 rounded-xl transition-all font-bold text-sm"
                  >
                    <span>Gunakan Login Manual</span>
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
}
