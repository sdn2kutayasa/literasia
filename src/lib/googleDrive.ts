export const LITERASIA_DRIVE_FOLDER = "LITERASIA - PDF Asesmen";

export interface DrivePdfFile {
  id: string;
  name: string;
  webViewLink: string;
  size?: string;
  modifiedTime?: string;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = "Sesi Google Drive telah berakhir. Silakan hubungkan kembali Google Drive.") {
    super(message);
    this.name = "DriveAuthExpiredError";
  }
}

const handleDriveResponse = async (res: Response, fallbackMessage: string) => {
  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    let details = fallbackMessage;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        details = `${fallbackMessage}: ${errBody.error.message}`;
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(details);
  }
  return res;
};

/**
 * Finds or creates the dedicated "LITERASIA - PDF Asesmen" folder in the teacher's Google Drive.
 */
export const ensureLiterasiaFolder = async (
  accessToken: string
): Promise<string> => {
  const q = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder' and name = '${LITERASIA_DRIVE_FOLDER}' and trashed = false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  await handleDriveResponse(searchRes, "Gagal memeriksa folder Google Drive");
  const searchData = await searchRes.json();

  if (Array.isArray(searchData.files) && searchData.files.length > 0) {
    return searchData.files[0].id as string;
  }

  const createRes = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: LITERASIA_DRIVE_FOLDER,
        mimeType: "application/vnd.google-apps.folder",
      }),
    }
  );
  await handleDriveResponse(createRes, "Gagal membuat folder di Google Drive");
  const created = await createRes.json();
  return created.id as string;
};

/**
 * Uploads a PDF File/Blob directly into the teacher's Google Drive inside "LITERASIA - PDF Asesmen".
 */
export const uploadPdfToGoogleDrive = async (
  accessToken: string,
  file: File,
  displayTitle?: string
): Promise<DrivePdfFile> => {
  const folderId = await ensureLiterasiaFolder(accessToken);

  const safeFileName = (() => {
    const base = (displayTitle || file.name || "Asesmen_PDF")
      .replace(/\.pdf$/i, "")
      .replace(/[\\/:*?"<>|]/g, "")
      .trim();
    return `${base || "Asesmen_PDF"}.pdf`;
  })();

  const metadata = {
    name: safeFileName,
    mimeType: "application/pdf",
    parents: [folderId],
    description: "Dokumen bacaan PDF asesmen literasi 4 kuadran LITERASIA",
  };

  const form = new FormData();
  form.append(
    "metadata",
    new Blob([JSON.stringify(metadata)], { type: "application/json" })
  );
  form.append("file", file, safeFileName);

  const uploadRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size,modifiedTime",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );
  await handleDriveResponse(uploadRes, "Gagal mengunggah file PDF ke Google Drive");
  const uploaded = await uploadRes.json();

  return {
    id: uploaded.id,
    name: uploaded.name || safeFileName,
    webViewLink:
      uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    size: uploaded.size,
    modifiedTime: uploaded.modifiedTime,
  };
};

/**
 * Uploads a camera-captured image (JPEG/PNG/WebP) directly into the teacher's Google Drive folder.
 */
export const uploadImageToGoogleDrive = async (
  accessToken: string,
  blob: Blob,
  displayTitle?: string
): Promise<DrivePdfFile> => {
  const folderId = await ensureLiterasiaFolder(accessToken);

  const mimeType =
    blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  const ext = mimeType.includes("png")
    ? "png"
    : mimeType.includes("webp")
    ? "webp"
    : "jpg";

  const safeFileName = (() => {
    const base = (displayTitle || `Foto_Bacaan_${Date.now()}`)
      .replace(/\.(jpg|jpeg|png|webp)$/i, "")
      .replace(/[\\/:*?"<>|]/g, "")
      .trim();
    return `${base || "Foto_Bacaan"}.${ext}`;
  })();

  const metadata = {
    name: safeFileName,
    mimeType,
    parents: [folderId],
    description: "Foto bacaan kamera untuk asesmen literasi 4 kuadran LITERASIA",
  };

  const form = new FormData();
  form.append(
    "metadata",
    new Blob([JSON.stringify(metadata)], { type: "application/json" })
  );
  form.append("file", blob, safeFileName);

  const uploadRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size,modifiedTime",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );
  await handleDriveResponse(
    uploadRes,
    "Gagal mengunggah gambar kamera ke Google Drive"
  );
  const uploaded = await uploadRes.json();

  return {
    id: uploaded.id,
    name: uploaded.name || safeFileName,
    webViewLink:
      uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    size: uploaded.size,
    modifiedTime: uploaded.modifiedTime,
  };
};

/**
 * Lists PDF files created/saved by LITERASIA in the teacher's Google Drive.
 */
export const listTeacherDrivePdfs = async (
  accessToken: string
): Promise<DrivePdfFile[]> => {
  const q = encodeURIComponent(
    "mimeType = 'application/pdf' and trashed = false"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=12&fields=files(id,name,webViewLink,size,modifiedTime)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  await handleDriveResponse(res, "Gagal memuat daftar PDF dari Google Drive");
  const data = await res.json();
  return Array.isArray(data.files) ? data.files : [];
};

/**
 * Downloads a PDF from Google Drive (created by this app) and converts it to Base64 for Gemini processing.
 */
export const downloadDrivePdfAsBase64 = async (
  accessToken: string,
  fileId: string
): Promise<{ base64: string; size: number }> => {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  await handleDriveResponse(res, "Gagal mengunduh PDF dari Google Drive");
  const blob = await res.blob();
  const base64 = await blobToBase64(blob);
  return { base64, size: blob.size };
};

export const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      if (!base64) {
        reject(new Error("Gagal membaca isi berkas PDF."));
      } else {
        resolve(base64);
      }
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas PDF."));
    reader.readAsDataURL(blob);
  });
