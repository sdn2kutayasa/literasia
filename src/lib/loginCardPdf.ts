import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import LogoImage from "../assets/images/regenerated_image_1783954963873.png";

export interface LoginCardStudent {
  id: string;
  nisn?: string;
  nis?: string;
  namaLengkap?: string;
  namaPanggilan?: string;
  kelas?: string;
  fase?: string;
  semester?: string;
  tahunAjaran?: string;
  username?: string;
  password?: string;
}

export interface LoginCardOptions {
  schoolName: string;
  cardTitle: string;
  academicYearOverride?: string;
  includeQr: boolean;
  includePassword: boolean;
  showCutLines: boolean;
}

export function getStudentUsername(student: LoginCardStudent): string {
  const raw =
    student.username ||
    student.nisn ||
    student.nis ||
    student.id ||
    "";
  return String(raw).trim();
}

export function getStudentPassword(student: LoginCardStudent): string {
  if (student.password && String(student.password).trim()) {
    return String(student.password).trim();
  }
  const nisn = String(student.nisn || "").trim();
  if (nisn) {
    return `pass${nisn.substring(0, 4)}`;
  }
  return "-";
}

export function getStudentQrPayload(student: LoginCardStudent): string {
  const username = getStudentUsername(student);
  if (!username) return "";
  if (/^[a-zA-Z0-9]+$/.test(username)) {
    return username;
  }
  return JSON.stringify({
    username,
    nisn: student.nisn ? String(student.nisn).trim() : undefined,
  });
}

export async function generateStudentQrDataUrl(
  student: LoginCardStudent
): Promise<string | null> {
  const payload = getStudentQrPayload(student);
  if (!payload) return null;
  try {
    return await QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    });
  } catch (err) {
    console.error("Failed to generate QR data URL:", err);
    return null;
  }
}

let cachedLogoDataUrl: string | null = null;

async function getLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (typeof window === "undefined") return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 128;
        canvas.height = img.naturalHeight || 128;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        cachedLogoDataUrl = canvas.toDataURL("image/png");
        resolve(cachedLogoDataUrl);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = LogoImage;
  });
}

function sanitizeFileSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "dokumen"
  );
}

function drawCardOnPdf(
  doc: jsPDF,
  x: number,
  y: number,
  student: LoginCardStudent,
  options: LoginCardOptions,
  qrDataUrl: string | null,
  logoDataUrl: string | null
) {
  const w = 88;
  const h = 58;

  // Optional dashed cut lines around card
  if (options.showCutLines) {
    doc.saveGraphicsState();
    doc.setDrawColor(148, 163, 184); // slate-400
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([1.6, 1.4], 0);
    doc.rect(x - 1.5, y - 1.5, w + 3, h + 3);
    doc.restoreGraphicsState();
  }

  // Card background & crisp border
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225); // slate-300
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, "FD");

  // Header band (deep slate #0F172A)
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(x, y, w, 12.5, 2.5, 2.5, "F");
  // Square off bottom corners of header band
  doc.rect(x, y + 9.5, w, 3, "F");

  // Gold accent bar (#FFCA13)
  doc.setFillColor(255, 202, 19);
  doc.rect(x, y + 12.2, w, 1, "F");

  // Logo badge
  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x + 3, y + 2, 8.5, 8.5, 1.5, 1.5, "F");
    doc.addImage(logoDataUrl, "PNG", x + 3.4, y + 2.4, 7.7, 7.7);
  }

  const headerTextX = logoDataUrl ? x + 13.5 : x + 3.5;
  const schoolText = (options.schoolName || "LITERASIA").trim();
  const titleText = (options.cardTitle || "KARTU LOGIN PESERTA DIDIK").trim();

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  const clippedSchool = doc.splitTextToSize(schoolText, 48)[0] || schoolText;
  doc.text(clippedSchool, headerTextX, y + 5.6);

  doc.setTextColor(255, 202, 19);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  const clippedTitle = doc.splitTextToSize(titleText, 50)[0] || titleText;
  doc.text(clippedTitle.toUpperCase(), headerTextX, y + 9.6);

  // Class label on top right
  const kelasLabel = `KELAS ${String(student.kelas || "6").trim()}`;
  doc.setTextColor(226, 232, 240);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.text(kelasLabel.toUpperCase(), x + w - 3.2, y + 7.5, { align: "right" });

  // Student identity & credentials area
  const hasQr = options.includeQr && Boolean(qrDataUrl);
  const leftWidth = hasQr ? 56 : 81;
  const contentX = x + 3.5;

  // Student Full Name
  const fullName = String(
    student.namaLengkap || student.namaPanggilan || "Peserta Didik"
  ).trim();
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(fullName.length > 26 ? 8.2 : 9.2);
  const nameLines = doc.splitTextToSize(fullName, leftWidth).slice(0, 2);
  doc.text(nameLines, contentX, y + 18);

  const nameBottomY = y + 18 + (nameLines.length - 1) * 3.8;

  // NISN / Fase subtitle
  const nisnText = String(student.nisn || student.nis || "-").trim();
  const faseText = String(student.fase || "C").trim();
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.text(`NISN: ${nisnText}  •  Fase ${faseText}`, contentX, nameBottomY + 4);

  // Credentials Box
  const credY = Math.max(y + 27.5, nameBottomY + 6.2);
  const credH = 21.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(contentX, credY, leftWidth, credH, 1.5, 1.5, "FD");

  const usernameVal = getStudentUsername(student) || "-";
  const passwordVal = options.includePassword
    ? getStudentPassword(student)
    : "••••••••";

  // Username Row
  doc.setTextColor(100, 116, 139);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  doc.text("USERNAME", contentX + 2.4, credY + 4.3);

  doc.setTextColor(15, 23, 42);
  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  const clippedUser = doc.splitTextToSize(usernameVal, leftWidth - 5)[0] || usernameVal;
  doc.text(clippedUser, contentX + 2.4, credY + 8.6);

  // Divider inside credential box
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(contentX + 2, credY + 10.7, contentX + leftWidth - 2, credY + 10.7);

  // Password Row
  doc.setTextColor(100, 116, 139);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  doc.text("PASSWORD", contentX + 2.4, credY + 14.5);

  doc.setTextColor(options.includePassword ? 5 : 100, options.includePassword ? 150 : 116, options.includePassword ? 105 : 139);
  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  const clippedPass = doc.splitTextToSize(passwordVal, leftWidth - 5)[0] || passwordVal;
  doc.text(clippedPass, contentX + 2.4, credY + 18.8);

  // QR Zone
  if (hasQr && qrDataUrl) {
    const qrBoxSize = 23.5;
    const qrX = x + w - qrBoxSize - 3.5;
    const qrY = y + 16.8;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(qrX, qrY, qrBoxSize, qrBoxSize, 1.5, 1.5, "FD");
    doc.addImage(
      qrDataUrl,
      "PNG",
      qrX + 1.2,
      qrY + 1.2,
      qrBoxSize - 2.4,
      qrBoxSize - 2.4
    );

    doc.setTextColor(71, 85, 105);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.2);
    doc.text("SCAN QR LOGIN", qrX + qrBoxSize / 2, qrY + qrBoxSize + 3.4, {
      align: "center",
    });
  }

  // Card Bottom Footer Strip
  doc.setFillColor(241, 245, 249);
  doc.rect(x + 0.3, y + h - 5.8, w - 0.6, 5.2, "F");
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(x + 0.3, y + h - 5.8, x + w - 0.3, y + h - 5.8);

  const yearLabel =
    options.academicYearOverride?.trim() ||
    String(student.tahunAjaran || "").trim();
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.4);
  doc.text("Portal Siswa LITERASIA • Simpan kartu dengan baik", x + 3.2, y + h - 2.3);
  if (yearLabel) {
    doc.setFont("helvetica", "bold");
    doc.text(`TA ${yearLabel}`, x + w - 3.2, y + h - 2.3, { align: "right" });
  }
}

export async function exportLoginCardsPdf({
  students,
  options,
  mode,
  classLabel,
}: {
  students: LoginCardStudent[];
  options: LoginCardOptions;
  mode: "single" | "bulk";
  classLabel?: string;
}): Promise<string> {
  if (students.length === 0) {
    throw new Error("Tidak ada peserta didik yang dipilih untuk diekspor.");
  }

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const [logoDataUrl, qrList] = await Promise.all([
    getLogoDataUrl(),
    options.includeQr
      ? Promise.all(students.map((s) => generateStudentQrDataUrl(s)))
      : Promise.resolve(students.map(() => null)),
  ]);

  const cardsPerPage = 8; // 2 cols x 4 rows on A4 portrait
  const totalPages = Math.ceil(students.length / cardsPerPage);
  const cardW = 88;
  const cardH = 58;
  const colGap = 10;
  const rowGap = 7;
  const startX = (210 - (cardW * 2 + colGap)) / 2; // 12mm
  const startY = 20;

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    if (pageIdx > 0) {
      doc.addPage();
    }

    // Top A4 Page Header
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    const headerTitle =
      mode === "single"
        ? `Kartu Login Peserta Didik — ${students[0].namaLengkap || "Siswa"}`
        : `Kartu Login Peserta Didik — ${classLabel || "Semua Kelas"}`;
    doc.text(headerTitle, 12, 11.5);

    doc.setTextColor(100, 116, 139);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(
      `${options.schoolName || "LITERASIA"}  •  ${students.length} Kartu  •  Hal ${
        pageIdx + 1
      }/${totalPages}`,
      198,
      11.5,
      { align: "right" }
    );

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(12, 14, 198, 14);

    // Draw cards on this page
    const sliceStart = pageIdx * cardsPerPage;
    const sliceEnd = Math.min(sliceStart + cardsPerPage, students.length);

    for (let i = sliceStart; i < sliceEnd; i++) {
      const localIdx = i - sliceStart;
      const col = localIdx % 2;
      const row = Math.floor(localIdx / 2);
      const x = startX + col * (cardW + colGap);
      const y = startY + row * (cardH + rowGap);

      drawCardOnPdf(doc, x, y, students[i], options, qrList[i], logoDataUrl);
    }

    // Bottom Page Footer
    doc.setTextColor(148, 163, 184);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(
      "Petunjuk: Gunting mengikuti garis putus-putus. Siswa dapat masuk menggunakan QR Code atau Username & Password pada halaman Login Siswa.",
      105,
      288,
      { align: "center" }
    );
  }

  let fileName: string;
  if (mode === "single") {
    const s = students[0];
    fileName = `Kartu_Login_${sanitizeFileSlug(
      s.namaLengkap || s.namaPanggilan || "Siswa"
    )}_${sanitizeFileSlug(getStudentUsername(s))}.pdf`;
  } else {
    fileName = `Kartu_Login_${sanitizeFileSlug(classLabel || "Per_Kelas")}.pdf`;
  }

  doc.save(fileName);
  return fileName;
}
