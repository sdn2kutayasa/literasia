export type LatihanActivityType = "reading_mandiri" | "writing_mandiri";

export interface LatihanTopicOption {
  id: string;
  judul: string;
  ringkasan: string;
  kategori: string;
}

export interface K1SingleChoiceQuestion {
  pertanyaan: string;
  opsi: string[]; // 5 options
  kunciIndex: number; // 0..4
}

export interface K1ComplexChoiceQuestion {
  pertanyaan: string;
  opsi: string[]; // 5 options
  kunciIndices: number[]; // 3 distinct indices 0..4
}

export interface K1TrueFalseStatement {
  teks: string;
  benar: boolean;
}

export interface K1TrueFalseQuestion {
  pertanyaan: string;
  pernyataan: K1TrueFalseStatement[]; // 3 statements
}

export interface K1MatchingQuestion {
  pertanyaan: string;
  kiri: string[]; // 4 prompts
  kanan: string[]; // 4 shuffled answers
  kunciPasangan: number[]; // length 4: kunciPasangan[leftIdx] = rightIdx
}

export interface LatihanReadingContent {
  judul: string;
  topik: string;
  bacaan: string;
  kuadran1: {
    pg: K1SingleChoiceQuestion[]; // 2 questions
    pgk: K1ComplexChoiceQuestion[]; // 2 questions
    bs: K1TrueFalseQuestion[]; // 2 questions
    jodohkan: K1MatchingQuestion[]; // 2 questions
  };
  kuadran2: {
    paragrafTambahan: string;
    pertanyaan1: string;
    pertanyaan2: string;
  };
  kuadran4: Array<{
    kalimat: string;
    kata: string;
  }>;
}

export interface LatihanReadingAnswers {
  kuadran1: {
    pg: Record<number, number>;
    pgk: Record<number, number[]>;
    bs: Record<number, Record<number, boolean>>;
    jodohkan: Record<number, Record<number, number>>;
  };
  kuadran2: {
    p1: string;
    p2: string;
  };
  kuadran3: {
    idePokok: string;
    detailPendukung: string;
    kesimpulan: string;
  };
  kuadran4: Record<number, string>;
}

export interface K1GradedItem {
  nomor: number;
  jenis: "pg" | "pgk" | "bs" | "jodohkan";
  jenisLabel: string;
  pertanyaan: string;
  skorSoal: number; // 0..1
  status: "BENAR" | "SEBAGIAN" | "SALAH" | "TIDAK DIJAWAB";
  ringkasanJawabanSiswa: string;
  ringkasanKunci: string;
}

export interface K1GradingSummary {
  totalSoal: number;
  poinDiperoleh: number;
  skorSkala10: number;
  benarPenuh: number;
  sebagianBenar: number;
  salahAtauKosong: number;
  items: K1GradedItem[];
}

export interface LatihanMandiriSubmission {
  id: string;
  studentId: string;
  teacherId: string;
  studentName: string;
  studentNisn?: string;
  studentClass?: string;
  activityType: LatihanActivityType;
  topic: string;
  title: string;
  content: any;
  answers: any;
  k1Summary?: K1GradingSummary;
  analysis?: any;
  score?: number | null;
  dateKey?: string;
  monthKey?: string;
  submittedAt: string;
}

export const ROPE_COLORS = [
  {
    stroke: "#0284c7",
    bg: "bg-sky-100",
    border: "border-sky-400",
    text: "text-sky-900",
    dot: "bg-sky-600",
    label: "Biru",
  },
  {
    stroke: "#059669",
    bg: "bg-emerald-100",
    border: "border-emerald-400",
    text: "text-emerald-900",
    dot: "bg-emerald-600",
    label: "Hijau",
  },
  {
    stroke: "#d97706",
    bg: "bg-amber-100",
    border: "border-amber-400",
    text: "text-amber-900",
    dot: "bg-amber-600",
    label: "Oranye",
  },
  {
    stroke: "#7c3aed",
    bg: "bg-violet-100",
    border: "border-violet-400",
    text: "text-violet-900",
    dot: "bg-violet-600",
    label: "Ungu",
  },
];

export const OPTION_LETTERS = ["A", "B", "C", "D", "E"];

export function isVariedK1Content(
  kuadran1: any
): kuadran1 is LatihanReadingContent["kuadran1"] {
  return Boolean(
    kuadran1 &&
      typeof kuadran1 === "object" &&
      !Array.isArray(kuadran1) &&
      Array.isArray(kuadran1.pg) &&
      Array.isArray(kuadran1.pgk) &&
      Array.isArray(kuadran1.bs) &&
      Array.isArray(kuadran1.jodohkan)
  );
}

export function isVariedK1Answers(
  k1Ans: any
): k1Ans is LatihanReadingAnswers["kuadran1"] {
  return Boolean(
    k1Ans &&
      typeof k1Ans === "object" &&
      !Array.isArray(k1Ans) &&
      ("pg" in k1Ans || "pgk" in k1Ans || "bs" in k1Ans || "jodohkan" in k1Ans)
  );
}

export function createEmptyLatihanReadingAnswers(): LatihanReadingAnswers {
  return {
    kuadran1: {
      pg: {},
      pgk: {},
      bs: {},
      jodohkan: {},
    },
    kuadran2: { p1: "", p2: "" },
    kuadran3: { idePokok: "", detailPendukung: "", kesimpulan: "" },
    kuadran4: {},
  };
}

export function getLocalDateKeys(date: Date = new Date()): {
  dateKey: string;
  monthKey: string;
} {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    monthKey: `${yyyy}-${mm}`,
  };
}

export function gradeLatihanK1(
  kuadran1: LatihanReadingContent["kuadran1"] | undefined,
  answersK1: LatihanReadingAnswers["kuadran1"] | undefined
): K1GradingSummary {
  const items: K1GradedItem[] = [];
  let nomor = 1;

  const pgList = Array.isArray(kuadran1?.pg) ? kuadran1!.pg : [];
  pgList.forEach((q, idx) => {
    const selected = answersK1?.pg?.[idx];
    const hasAns = typeof selected === "number" && selected >= 0;
    const isCorrect = hasAns && selected === q.kunciIndex;
    const skorSoal = isCorrect ? 1 : 0;
    items.push({
      nomor: nomor++,
      jenis: "pg",
      jenisLabel: "Pilihan Ganda (5 Opsi)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status: !hasAns ? "TIDAK DIJAWAB" : isCorrect ? "BENAR" : "SALAH",
      ringkasanJawabanSiswa: hasAns
        ? `${OPTION_LETTERS[selected] || ""}. ${q.opsi?.[selected] || ""}`
        : "(Tidak dijawab)",
      ringkasanKunci: `${OPTION_LETTERS[q.kunciIndex] || ""}. ${
        q.opsi?.[q.kunciIndex] || ""
      }`,
    });
  });

  const pgkList = Array.isArray(kuadran1?.pgk) ? kuadran1!.pgk : [];
  pgkList.forEach((q, idx) => {
    const selectedArr = Array.isArray(answersK1?.pgk?.[idx])
      ? Array.from(new Set(answersK1!.pgk[idx])).sort((a, b) => a - b)
      : [];
    const keySet = new Set(Array.isArray(q.kunciIndices) ? q.kunciIndices : []);
    const hasAns = selectedArr.length > 0;
    let rightSelected = 0;
    let wrongSelected = 0;
    selectedArr.forEach((optIdx) => {
      if (keySet.has(optIdx)) rightSelected += 1;
      else wrongSelected += 1;
    });
    const keyCount = Math.max(1, keySet.size);
    const rawRatio = Math.max(0, (rightSelected - wrongSelected * 0.5) / keyCount);
    const skorSoal =
      rightSelected === keyCount && wrongSelected === 0
        ? 1
        : Number(Math.min(0.9, rawRatio).toFixed(2));
    const status: K1GradedItem["status"] = !hasAns
      ? "TIDAK DIJAWAB"
      : skorSoal === 1
      ? "BENAR"
      : skorSoal > 0
      ? "SEBAGIAN"
      : "SALAH";

    items.push({
      nomor: nomor++,
      jenis: "pgk",
      jenisLabel: "Pilihan Ganda Kompleks (3 dari 5)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status,
      ringkasanJawabanSiswa: hasAns
        ? selectedArr
            .map((i) => `${OPTION_LETTERS[i] || ""}. ${q.opsi?.[i] || ""}`)
            .join(" | ")
        : "(Tidak dijawab)",
      ringkasanKunci: Array.from(keySet)
        .sort((a, b) => a - b)
        .map((i) => `${OPTION_LETTERS[i] || ""}. ${q.opsi?.[i] || ""}`)
        .join(" | "),
    });
  });

  const bsList = Array.isArray(kuadran1?.bs) ? kuadran1!.bs : [];
  bsList.forEach((q, idx) => {
    const ansMap = answersK1?.bs?.[idx] || {};
    const stmts = Array.isArray(q.pernyataan) ? q.pernyataan : [];
    let answered = 0;
    let correct = 0;
    const studentParts: string[] = [];
    const keyParts: string[] = [];

    stmts.forEach((st, sIdx) => {
      const val = ansMap[sIdx];
      if (typeof val === "boolean") {
        answered += 1;
        if (val === Boolean(st.benar)) correct += 1;
        studentParts.push(`P${sIdx + 1}: ${val ? "Benar" : "Salah"}`);
      } else {
        studentParts.push(`P${sIdx + 1}: (Kosong)`);
      }
      keyParts.push(`P${sIdx + 1}: ${st.benar ? "Benar" : "Salah"}`);
    });

    const totalStmts = Math.max(1, stmts.length);
    const skorSoal = Number((correct / totalStmts).toFixed(2));
    const status: K1GradedItem["status"] =
      answered === 0
        ? "TIDAK DIJAWAB"
        : correct === totalStmts
        ? "BENAR"
        : correct > 0
        ? "SEBAGIAN"
        : "SALAH";

    items.push({
      nomor: nomor++,
      jenis: "bs",
      jenisLabel: "Benar / Salah (3 Pernyataan)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status,
      ringkasanJawabanSiswa: studentParts.join(", "),
      ringkasanKunci: keyParts.join(", "),
    });
  });

  const matchList = Array.isArray(kuadran1?.jodohkan) ? kuadran1!.jodohkan : [];
  matchList.forEach((q, idx) => {
    const ansMap = answersK1?.jodohkan?.[idx] || {};
    const lefts = Array.isArray(q.kiri) ? q.kiri : [];
    const rights = Array.isArray(q.kanan) ? q.kanan : [];
    const keys = Array.isArray(q.kunciPasangan) ? q.kunciPasangan : [];
    let answered = 0;
    let correct = 0;
    const studentParts: string[] = [];
    const keyParts: string[] = [];

    lefts.forEach((leftText, lIdx) => {
      const chosenRight = ansMap[lIdx];
      const correctRight = keys[lIdx];
      if (typeof chosenRight === "number" && chosenRight >= 0) {
        answered += 1;
        if (chosenRight === correctRight) correct += 1;
        studentParts.push(
          `${leftText} → ${rights[chosenRight] || "?"}`
        );
      } else {
        studentParts.push(`${leftText} → (Belum dihubungkan)`);
      }
      keyParts.push(`${leftText} → ${rights[correctRight] || "?"}`);
    });

    const totalPairs = Math.max(1, lefts.length);
    const skorSoal = Number((correct / totalPairs).toFixed(2));
    const status: K1GradedItem["status"] =
      answered === 0
        ? "TIDAK DIJAWAB"
        : correct === totalPairs
        ? "BENAR"
        : correct > 0
        ? "SEBAGIAN"
        : "SALAH";

    items.push({
      nomor: nomor++,
      jenis: "jodohkan",
      jenisLabel: "Menjodohkan (4 Pasangan)",
      pertanyaan: q.pertanyaan,
      skorSoal,
      status,
      ringkasanJawabanSiswa: studentParts.join(" | "),
      ringkasanKunci: keyParts.join(" | "),
    });
  });

  const totalSoal = Math.max(1, items.length);
  const poinDiperoleh = Number(
    items.reduce((acc, it) => acc + it.skorSoal, 0).toFixed(2)
  );
  const skorSkala10 = Math.max(
    1,
    Math.min(10, Math.round((poinDiperoleh / totalSoal) * 10))
  );

  return {
    totalSoal: items.length,
    poinDiperoleh,
    skorSkala10: items.length > 0 ? skorSkala10 : 0,
    benarPenuh: items.filter((i) => i.status === "BENAR").length,
    sebagianBenar: items.filter((i) => i.status === "SEBAGIAN").length,
    salahAtauKosong: items.filter(
      (i) => i.status === "SALAH" || i.status === "TIDAK DIJAWAB"
    ).length,
    items,
  };
}
