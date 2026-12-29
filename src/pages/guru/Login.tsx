import { useState } from "react";
import { signInWithPopup, GoogleAuthProvider } from "firebase/auth";
import {
  auth,
  googleProvider,
  db,
  setDriveAccessToken,
  getAuthErrorMessage,
} from "../../firebase";
import { setDoc, doc } from "../../lib/sheetsDb";
import { Link, useNavigate } from "react-router-dom";
import { Home, AlertCircle, Info } from "lucide-react";

export default function GuruLogin() {
  const navigate = useNavigate();
  const [signingIn, setSigningIn] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  const handleLogin = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setFeedback(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;

      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setDriveAccessToken(credential.accessToken);
      }

      // Save teacher profile to Spreadsheet (non-blocking if connector URL is not set yet)
      try {
        await setDoc(
          doc(db, "teachers", user.uid),
          {
            name: user.displayName,
            email: user.email,
            photoURL: user.photoURL,
            lastLogin: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch (dbErr) {
        console.warn(
          "Profil guru belum tersimpan ke Spreadsheet (periksa pengaturan konektor):",
          dbErr
        );
      }

      navigate("/guru/portal");
    } catch (error) {
      const { message, isCancellation } = getAuthErrorMessage(error);
      if (isCancellation) {
        setFeedback({ type: "info", text: message });
      } else {
        console.warn("Login Google tidak berhasil:", error);
        setFeedback({ type: "error", text: message });
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 font-sans text-slate-900">
      <div className="max-w-sm w-full bg-white rounded-3xl shadow-sm border border-slate-200 p-8 text-center flex flex-col gap-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-800 mb-2">
            Login Guru
          </h1>
          <p className="text-sm text-slate-500 font-medium">
            Masuk menggunakan akun Google Anda untuk mengelola asesmen, database
            Google Spreadsheet, dan berkas PDF di Google Drive.
          </p>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 text-left ${
              feedback.type === "info"
                ? "bg-amber-50 border-amber-200 text-amber-800"
                : "bg-rose-50 border-rose-200 text-rose-700"
            }`}
          >
            {feedback.type === "info" ? (
              <Info size={15} className="shrink-0" />
            ) : (
              <AlertCircle size={15} className="shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleLogin}
          disabled={signingIn}
          className="w-full flex items-center justify-center gap-3 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-700 py-3.5 px-4 rounded-xl transition-all font-bold text-sm shadow-sm"
        >
          <img
            src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
            alt="Google"
            className="w-5 h-5"
          />
          <span>
            {signingIn ? "Menghubungkan..." : "Sign in with Google"}
          </span>
        </button>

        <Link
          to="/"
          className="flex items-center justify-center gap-2 text-slate-500 hover:text-slate-800 transition-colors text-sm font-medium mt-1"
        >
          <Home size={16} />
          <span>Kembali ke Beranda</span>
        </Link>
      </div>
    </div>
  );
}
