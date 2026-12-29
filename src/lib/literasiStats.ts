import { getAssessmentTypeLabel } from "./assessmentTypes";
import { adaptLegacyTextForStudent, cleanText, stripEmphasisMarkers } from "./literasiReview";

export type LiteracyFilterType = "all" | "reading" | "reading_pdf" | "freewriting";

export interface EnrichedLiteracyRecord {
  id: string;
  assessmentId: string;
  assessmentType: "reading" | "reading_pdf" | "freewriting";
  typeLabel: string;
  title: string;
  token: string;
  submittedAt: string;
  dateShort: string;
  dateLong: string;
  score: number | null;
  hasAnalysis: boolean;
  analysis: any | null;
  response: any;
  assessment: any;
  summaryTip: string;
}

export interface SkillStat {
  key: string;
  shortLabel: string;
  kidLabel: string;
  description: string;
  avgOutOf10: number | null;
  avgRaw: number | null;
  maxRaw: number;
  count: number;
  bestRecordId: string | null;
  bestRecordTitle: string | null;
  bestScoreOutOf10: number | null;
  focusRecordId: string | null;
  focusRecordTitle: string | null;
  focusScoreOutOf10: number | null;
  tips: [string, string];
}

export interface StudentMilestoneLevel {
  levelIndex: number;
  title: string;
  subtitle: string;
  nextTitle: string | null;
  progressPercent: number;
  nextRequirementText: string;
}

export interface LiteracyBadge {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
  accent: "amber" | "emerald" | "sky" | "violet" | "rose" | "teal";
}

export function getKidScoreBand(score: number | null): {
  label: string;
  shortLabel: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  barClass: string;
} {
  if (score === null) {
    return {
      label: "Menunggu Nilai",
      shortLabel: "Belum Dinilai",
      textClass: "text-slate-600",
      bgClass: "bg-slate-100",
      borderClass: "border-slate-200",
      barClass: "bg-slate-300",
    };
  }
  if (score >= 8.5) {
    return {
      label: "Sangat Hebat",
      shortLabel: "Sangat Hebat",
      textClass: "text-emerald-800",
      bgClass: "bg-emerald-50",
      borderClass: "border-emerald-200",
      barClass: "bg-emerald-500",
    };
  }
  if (score >= 7.0) {
    return {
      label: "Sudah Bagus",
      shortLabel: "Bagus",
      textClass: "text-sky-800",
      bgClass: "bg-sky-50",
      borderClass: "border-sky-200",
      barClass: "bg-sky-500",
    };
  }
  if (score >= 5.0) {
    return {
      label: "Terus Berlatih",
      shortLabel: "Cukup",
      textClass: "text-amber-800",
      bgClass: "bg-amber-50",
      borderClass: "border-amber-200",
      barClass: "bg-amber-500",
    };
  }
  return {
    label: "Ayo Belajar Lagi",
    shortLabel: "Perlu Latihan",
    textClass: "text-rose-800",
    bgClass: "bg-rose-50",
    borderClass: "border-rose-200",
    barClass: "bg-rose-500",
  };
}

function toFiniteNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function normalizeAssessmentType(
  raw: unknown
): "reading" | "reading_pdf" | "freewriting" {
  if (raw === "freewriting") return "freewriting";
  if (raw === "reading_pdf") return "reading_pdf";
  return "reading";
}

export function buildEnrichedLiteracyRecords(
  responses: any[],
  assessmentsMap: Record<string, any>
): EnrichedLiteracyRecord[] {
  const list: EnrichedLiteracyRecord[] = [];

  for (const r of responses) {
    const asm = assessmentsMap[r.assessmentId] || null;
    const assessmentType = normalizeAssessmentType(asm?.type);
    const analysis = r.analysis || null;
    const rawScore = analysis
      ? assessmentType === "freewriting"
        ? toFiniteNumber(analysis.nilai_akhir)
        : toFiniteNumber(analysis.rata_rata)
      : null;

    const score =
      rawScore !== null
        ? Math.max(0, Math.min(10, Number(rawScore.toFixed(1))))
        : null;

    const submittedMs = new Date(r.submittedAt || 0).getTime();
    const validDate = Number.isFinite(submittedMs) && submittedMs > 0;
    const dateObj = validDate ? new Date(submittedMs) : new Date();

    const title =
      cleanText(asm?.title) ||
      cleanText(asm?.content?.judul) ||
      cleanText(asm?.topic) ||
      "Asesmen Literasi";

    let summaryTip = "";
    if (analysis?.refleksi_siswa?.pesan_penutup) {
      summaryTip = stripEmphasisMarkers(
        cleanText(analysis.refleksi_siswa.pesan_penutup)
      );
    } else if (assessmentType === "freewriting" && analysis?.umpan_balik) {
      summaryTip = adaptLegacyTextForStudent(analysis.umpan_balik);
    } else if (analysis?.kesimpulan) {
      summaryTip = adaptLegacyTextForStudent(analysis.kesimpulan);
    }

    list.push({
      id: r.id,
      assessmentId: r.assessmentId || "",
      assessmentType,
      typeLabel: getAssessmentTypeLabel(assessmentType),
      title,
      token: cleanText(asm?.token),
      submittedAt: r.submittedAt || "",
      dateShort: validDate
        ? dateObj.toLocaleDateString("id-ID", {
            day: "numeric",
            month: "short",
          })
        : "-",
      dateLong: validDate
        ? dateObj.toLocaleDateString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "-",
      score,
      hasAnalysis: Boolean(analysis && score !== null),
      analysis,
      response: r,
      assessment: asm,
      summaryTip,
    });
  }

  // Descending by submission date (latest first)
  list.sort(
    (a, b) =>
      new Date(b.submittedAt || 0).getTime() -
      new Date(a.submittedAt || 0).getTime()
  );

  return list;
}

const READING_SKILL_DEFS: Array<{
  key: string;
  field: string;
  shortLabel: string;
  kidLabel: string;
  description: string;
  tips: [string, string];
}> = [
  {
    key: "k1",
    field: "skor_kuadran1",
    shortLabel: "Isi Bacaan",
    kidLabel: "Memahami Isi Bacaan",
    description:
      "Kemampuan menemukan jawaban yang sudah tertulis jelas di dalam bacaan.",
    tips: [
      "Baca pertanyaan dulu, lalu cari kata kunci yang sama di dalam bacaan.",
      "Periksa kembali pilihan jawaban sebelum menekan lanjut agar tidak terlewat detail penting.",
    ],
  },
  {
    key: "k2",
    field: "skor_kuadran2",
    shortLabel: "Menalar Alasan",
    kidLabel: "Menalar & Menjawab Alasan",
    description:
      "Kemampuan menjawab pertanyaan 'mengapa' dan 'bagaimana' dari paragraf tambahan.",
    tips: [
      "Baca paragraf tambahan dengan teliti, jangan hanya menebak dari bacaan utama.",
      "Tulis alasan lengkap memakai kata 'karena...' supaya jawabanmu makin jelas.",
    ],
  },
  {
    key: "k3",
    field: "skor_kuadran3",
    shortLabel: "Ide Pokok",
    kidLabel: "Ide Pokok & Kesimpulan",
    description:
      "Kemampuan menemukan inti cerita, fakta pendukung, dan rangkuman akhir bacaan.",
    tips: [
      "Ide pokok biasanya ada di awal atau akhir paragraf dan menceritakan topik utamanya.",
      "Kesimpulan cukup 1–2 kalimat yang merangkum pesan utama dari seluruh bacaan.",
    ],
  },
  {
    key: "k4",
    field: "skor_kuadran4",
    shortLabel: "Arti Kata",
    kidLabel: "Mengerti Arti Kata Baru",
    description:
      "Kemampuan menebak arti kata bergaris bawah dengan melihat kalimat di sekitarnya.",
    tips: [
      "Baca satu kalimat utuh sebelum dan sesudah kata bergaris bawah untuk mencari petunjuk.",
      "Coba ganti kata tersebut dengan arti menurutmu—kalau kalimatnya tetap masuk akal, berarti tepat!",
    ],
  },
];

const WRITING_SKILL_DEFS: Array<{
  key: string;
  field: string;
  shortLabel: string;
  kidLabel: string;
  description: string;
  tips: [string, string];
}> = [
  {
    key: "topik",
    field: "kesesuaian_topik",
    shortLabel: "Sesuai Topik",
    kidLabel: "Sesuai Topik Cerita",
    description:
      "Semua kalimat di paragrafmu nyambung dengan tema tugas dan kerangka yang kamu buat.",
    tips: [
      "Selalu tengok judul topik sebelum mulai menulis supaya ceritamu tidak melenceng.",
      "Pastikan isi paragrafmu benar-benar mengikuti kerangka yang sudah kamu susun.",
    ],
  },
  {
    key: "kosakata",
    field: "penggunaan_kosakata",
    shortLabel: "Kosa Kata",
    kidLabel: "Memakai Kosa Kata Pilihan",
    description:
      "Kemampuan memasukkan kata-kata pilihan ke dalam kalimat yang wajar dan tepat.",
    tips: [
      "Centang atau cek ulang satu per satu kosa kata yang kamu pilih agar tidak ada yang lupa dipakai.",
      "Gunakan kata pilihan di tempat yang pas supaya kalimatmu terdengar alami saat dibaca.",
    ],
  },
  {
    key: "kerangka",
    field: "ide_pokok_detail",
    shortLabel: "Ide & Detail",
    kidLabel: "Ide Pokok & Penjelasan",
    description:
      "Kerangka pikiranmu jelas, lalu dikembangkan menjadi cerita yang rinci di paragraf.",
    tips: [
      "Isi Ide Pokok dan Detail Pendukung dengan kalimat singkat yang jelas, bukan cuma satu kata.",
      "Kembangkan setiap detail pendukung menjadi minimal satu kalimat lengkap di paragrafmu.",
    ],
  },
  {
    key: "keruntutan",
    field: "keruntutan",
    shortLabel: "Runtut",
    kidLabel: "Urutan Kalimat Nyambung",
    description:
      "Kalimat satu ke kalimat berikutnya mengalir rapi sehingga enak dibaca.",
    tips: [
      "Gunakan kata penghubung sederhana seperti 'lalu', 'kemudian', 'karena itu', atau 'selain itu'.",
      "Baca ulang paragrafmu pelan-pelan dari awal sampai akhir untuk mengecek apakah ceritanya lompat-lompat.",
    ],
  },
  {
    key: "ejaan",
    field: "ejaan_kesimpulan",
    shortLabel: "Ejaan & Penutup",
    kidLabel: "Huruf Besar, Tanda Baca & Penutup",
    description:
      "Ketepatan huruf kapital, tanda titik/koma, serta kalimat penutup di akhir paragraf.",
    tips: [
      "Awali setiap kalimat dan nama orang/tempat dengan huruf besar, lalu akhiri dengan tanda titik.",
      "Tutup paragrafmu dengan 1 kalimat kesimpulan atau ajakan yang sesuai dengan isi tulisanmu.",
    ],
  },
];

export function computeReadingSkills(
  records: EnrichedLiteracyRecord[]
): SkillStat[] {
  const readingGraded = records.filter(
    (r) =>
      (r.assessmentType === "reading" || r.assessmentType === "reading_pdf") &&
      r.hasAnalysis &&
      r.analysis
  );

  return READING_SKILL_DEFS.map((def) => {
    let sum = 0;
    let count = 0;
    let bestRec: EnrichedLiteracyRecord | null = null;
    let bestVal = -1;
    let focusRec: EnrichedLiteracyRecord | null = null;
    let focusVal = 11;

    for (const r of readingGraded) {
      const val = toFiniteNumber(r.analysis?.[def.field]);
      if (val === null) continue;
      const clamped = Math.max(0, Math.min(10, val));
      sum += clamped;
      count += 1;
      if (clamped > bestVal) {
        bestVal = clamped;
        bestRec = r;
      }
      if (clamped < focusVal) {
        focusVal = clamped;
        focusRec = r;
      }
    }

    const avg = count > 0 ? Number((sum / count).toFixed(1)) : null;
    return {
      key: def.key,
      shortLabel: def.shortLabel,
      kidLabel: def.kidLabel,
      description: def.description,
      avgOutOf10: avg,
      avgRaw: avg,
      maxRaw: 10,
      count,
      bestRecordId: bestRec?.id || null,
      bestRecordTitle: bestRec?.title || null,
      bestScoreOutOf10: bestRec ? Number(bestVal.toFixed(1)) : null,
      focusRecordId: focusRec?.id || null,
      focusRecordTitle: focusRec?.title || null,
      focusScoreOutOf10: focusRec ? Number(focusVal.toFixed(1)) : null,
      tips: def.tips,
    };
  });
}

export function computeWritingSkills(
  records: EnrichedLiteracyRecord[]
): SkillStat[] {
  const writingGraded = records.filter(
    (r) => r.assessmentType === "freewriting" && r.hasAnalysis && r.analysis?.rincian
  );

  return WRITING_SKILL_DEFS.map((def) => {
    let sumRaw = 0;
    let count = 0;
    let bestRec: EnrichedLiteracyRecord | null = null;
    let bestOutOf10 = -1;
    let focusRec: EnrichedLiteracyRecord | null = null;
    let focusOutOf10 = 11;

    for (const r of writingGraded) {
      const val = toFiniteNumber(r.analysis?.rincian?.[def.field]);
      if (val === null) continue;
      const clampedRaw = Math.max(0, Math.min(2, val));
      const outOf10 = clampedRaw * 5;
      sumRaw += clampedRaw;
      count += 1;
      if (outOf10 > bestOutOf10) {
        bestOutOf10 = outOf10;
        bestRec = r;
      }
      if (outOf10 < focusOutOf10) {
        focusOutOf10 = outOf10;
        focusRec = r;
      }
    }

    const avgRaw = count > 0 ? Number((sumRaw / count).toFixed(1)) : null;
    const avgOutOf10 =
      count > 0 ? Number(((sumRaw / count) * 5).toFixed(1)) : null;

    return {
      key: def.key,
      shortLabel: def.shortLabel,
      kidLabel: def.kidLabel,
      description: def.description,
      avgOutOf10,
      avgRaw,
      maxRaw: 2,
      count,
      bestRecordId: bestRec?.id || null,
      bestRecordTitle: bestRec?.title || null,
      bestScoreOutOf10: bestRec ? Number(bestOutOf10.toFixed(1)) : null,
      focusRecordId: focusRec?.id || null,
      focusRecordTitle: focusRec?.title || null,
      focusScoreOutOf10: focusRec ? Number(focusOutOf10.toFixed(1)) : null,
      tips: def.tips,
    };
  });
}

export function computeLiteracyLevel(
  totalSubmitted: number,
  avgScore: number | null
): StudentMilestoneLevel {
  const safeAvg = avgScore ?? 0;

  if (totalSubmitted === 0) {
    return {
      levelIndex: 1,
      title: "Penjelajah Baru",
      subtitle: "Yuk mulai petualangan membaca dan menulis pertamamu!",
      nextTitle: "Sahabat Cerita",
      progressPercent: 10,
      nextRequirementText: "Selesaikan 1 asesmen literasi untuk naik tingkat.",
    };
  }

  if (totalSubmitted < 2) {
    return {
      levelIndex: 2,
      title: "Sahabat Cerita",
      subtitle: "Langkah pertamamu sudah hebat! Terus tambah bacaan dan tulisanmu.",
      nextTitle: "Penjelajah Kata",
      progressPercent: 50,
      nextRequirementText: `Selesaikan ${2 - totalSubmitted} asesmen lagi untuk menjadi Penjelajah Kata.`,
    };
  }

  if (totalSubmitted < 5 || safeAvg < 7.0) {
    const taskPart = Math.min(1, totalSubmitted / 5) * 60;
    const scorePart = Math.min(1, safeAvg / 7.0) * 40;
    return {
      levelIndex: 3,
      title: "Penjelajah Kata",
      subtitle: "Kamu makin terbiasa memahami bacaan dan merangkai kalimat sendiri.",
      nextTitle: "Jagoan Literasi",
      progressPercent: Math.max(20, Math.min(95, Math.round(taskPart + scorePart))),
      nextRequirementText:
        totalSubmitted < 5
          ? `Selesaikan ${5 - totalSubmitted} asesmen lagi (dan jaga rata-rata minimal 7.0/10).`
          : "Tingkatkan rata-rata nilaimu sampai 7.0/10 untuk menjadi Jagoan Literasi.",
    };
  }

  if (totalSubmitted < 8 || safeAvg < 8.5) {
    const taskPart = Math.min(1, totalSubmitted / 8) * 50;
    const scorePart = Math.min(1, safeAvg / 8.5) * 50;
    return {
      levelIndex: 4,
      title: "Jagoan Literasi",
      subtitle: "Hebat sekali! Kemampuan membaca dan menulismu terus berkembang mantap.",
      nextTitle: "Bintang Literasi",
      progressPercent: Math.max(30, Math.min(95, Math.round(taskPart + scorePart))),
      nextRequirementText:
        totalSubmitted < 8
          ? `Selesaikan ${8 - totalSubmitted} asesmen lagi (dan raih rata-rata 8.5/10).`
          : "Raih rata-rata 8.5/10 untuk mencapai tingkat tertinggi Bintang Literasi!",
    };
  }

  return {
    levelIndex: 5,
    title: "Bintang Literasi",
    subtitle: "Luar biasa! Kamu sudah mencapai tingkat literasi tertinggi dengan hasil konsisten.",
    nextTitle: null,
    progressPercent: 100,
    nextRequirementText: "Pertahankan kebiasaan membaca dan menulis hebatmu setiap minggu!",
  };
}

export function computeLiteracyBadges(
  records: EnrichedLiteracyRecord[]
): LiteracyBadge[] {
  const totalSubmitted = records.length;
  const readingCount = records.filter(
    (r) => r.assessmentType === "reading" || r.assessmentType === "reading_pdf"
  ).length;
  const writingCount = records.filter(
    (r) => r.assessmentType === "freewriting"
  ).length;
  const graded = records.filter((r) => r.hasAnalysis && r.score !== null);
  const highestScore = graded.reduce(
    (max, r) => Math.max(max, r.score ?? 0),
    0
  );

  // Check improvement between latest graded and previous graded
  const improved =
    graded.length >= 2 && (graded[0].score ?? 0) > (graded[1].score ?? 0);

  // Total chosen vocabulary successfully used in freewriting
  const usedVocabCount = records.reduce((sum, r) => {
    if (
      r.assessmentType === "freewriting" &&
      Array.isArray(r.analysis?.kosakata_digunakan)
    ) {
      return sum + r.analysis.kosakata_digunakan.length;
    }
    return sum;
  }, 0);

  return [
    {
      id: "first-step",
      title: "Langkah Pertama",
      description: "Berhasil menyelesaikan asesmen literasi pertamamu.",
      unlocked: totalSubmitted >= 1,
      progressText:
        totalSubmitted >= 1 ? "Tercapai" : "0 / 1 tugas selesai",
      accent: "amber",
    },
    {
      id: "avid-reader",
      title: "Pembaca Tekun",
      description: "Menyelesaikan minimal 3 asesmen membaca & menjawab.",
      unlocked: readingCount >= 3,
      progressText:
        readingCount >= 3
          ? `${readingCount} bacaan selesai`
          : `${readingCount} / 3 bacaan`,
      accent: "sky",
    },
    {
      id: "creative-writer",
      title: "Penulis Kreatif",
      description: "Menyelesaikan minimal 2 tugas menulis paragraf bebas.",
      unlocked: writingCount >= 2,
      progressText:
        writingCount >= 2
          ? `${writingCount} tulisan selesai`
          : `${writingCount} / 2 tulisan`,
      accent: "violet",
    },
    {
      id: "star-score",
      title: "Peraih Nilai Bintang",
      description: "Meraih nilai 8.5 atau lebih pada salah satu asesmen.",
      unlocked: highestScore >= 8.5,
      progressText:
        highestScore >= 8.5
          ? `Tertinggi ${highestScore.toFixed(1)}/10`
          : graded.length > 0
          ? `Tertinggi ${highestScore.toFixed(1)} / 8.5`
          : "Belum ada nilai",
      accent: "emerald",
    },
    {
      id: "level-up",
      title: "Makin Meningkat",
      description: "Nilai tugas terbarumu lebih tinggi dari tugas sebelumnya.",
      unlocked: improved,
      progressText: improved
        ? `Naik ke ${graded[0].score?.toFixed(1)}/10`
        : graded.length < 2
        ? "Butuh 2 nilai"
        : "Ayo naikkan nilai berikutnya",
      accent: "teal",
    },
    {
      id: "vocab-collector",
      title: "Kolektor Kosa Kata",
      description: "Berhasil memakai minimal 10 kosa kata pilihan dalam tulisanmu.",
      unlocked: usedVocabCount >= 10,
      progressText:
        usedVocabCount >= 10
          ? `${usedVocabCount} kata terpakai`
          : `${usedVocabCount} / 10 kata`,
      accent: "rose",
    },
  ];
}
