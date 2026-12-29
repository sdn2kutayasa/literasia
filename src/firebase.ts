import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from "firebase/auth";
import { sheetsDb } from "./lib/sheetsDb";
import firebaseConfig from "../firebase-applet-config.json";

export const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.file"];

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => googleProvider.addScope(scope));

/**
 * Database aktif aplikasi telah dimigrasi penuh ke Google Spreadsheet
 * melalui konektor Google Apps Script (/api/sheets/op).
 */
export const db = sheetsDb;

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Legacy Firestore startup connection check disabled after migrating database to Google Spreadsheet.

// Secondary app for creating student accounts without logging out the teacher
const secondaryApp = initializeApp(firebaseConfig, "Secondary");
export const secondaryAuth = getAuth(secondaryApp);

// In-memory Google Drive OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

const notifyTokenListeners = () => {
  tokenListeners.forEach((cb) => cb(cachedDriveAccessToken));
};

export const setDriveAccessToken = (token: string | null) => {
  cachedDriveAccessToken = token;
  notifyTokenListeners();
};

export const getDriveAccessToken = (): string | null => cachedDriveAccessToken;

export const clearDriveAccessToken = () => {
  cachedDriveAccessToken = null;
  notifyTokenListeners();
};

export const subscribeDriveAccessToken = (
  listener: (token: string | null) => void
) => {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
};

// Automatically clear in-memory access token when Firebase user signs out
onAuthStateChanged(auth, (currentUser) => {
  if (!currentUser && cachedDriveAccessToken) {
    clearDriveAccessToken();
  }
});

export const isPopupDismissedError = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request"
  );
};

export const getAuthErrorMessage = (
  error: unknown
): { message: string; isCancellation: boolean } => {
  const code = (error as { code?: string } | null)?.code;
  if (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request"
  ) {
    return {
      isCancellation: true,
      message:
        "Jendela masuk Google ditutup sebelum selesai. Klik tombol di bawah jika ingin mencoba lagi.",
    };
  }
  if (code === "auth/popup-blocked") {
    return {
      isCancellation: false,
      message:
        "Pop-up masuk Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.",
    };
  }
  if (code === "auth/network-request-failed") {
    return {
      isCancellation: false,
      message:
        "Koneksi internet terganggu saat menghubungi Google. Periksa jaringan Anda lalu coba lagi.",
    };
  }
  if (code === "auth/unauthorized-domain") {
    return {
      isCancellation: false,
      message:
        "Domain aplikasi belum terdaftar di Firebase Authentication. Hubungi pengelola aplikasi.",
    };
  }
  return {
    isCancellation: false,
    message:
      "Gagal masuk dengan Google. Pastikan pop-up diizinkan lalu coba lagi.",
  };
};

// Must be triggered from a user click interaction (e.g., button onClick)
export const connectGoogleDrive = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  const driveProvider = new GoogleAuthProvider();
  DRIVE_SCOPES.forEach((scope) => driveProvider.addScope(scope));
  if (auth.currentUser?.email) {
    driveProvider.setCustomParameters({
      login_hint: auth.currentUser.email,
    });
  }

  const result = await signInWithPopup(auth, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      "Gagal mendapatkan izin akses Google Drive. Silakan coba masuk kembali."
    );
  }
  setDriveAccessToken(credential.accessToken);
  return { user: result.user, accessToken: credential.accessToken };
};
