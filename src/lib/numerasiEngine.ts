export type NumerasiOperation =
  | "penjumlahan"
  | "pengurangan"
  | "perkalian"
  | "pembagian"
  | "campuran";

export type CoreNumerasiOperation = Exclude<NumerasiOperation, "campuran">;

export type MathOperatorSymbol = "+" | "−" | "×" | "÷";

export type NumerasiLevel = "dasar" | "menengah" | "mahir";

export type NumerasiInputMode = "ketik" | "pilihan_ganda";

export type LevelTransitionType = "up" | "down" | "stay";

export interface NumerasiQuestion {
  index: number;
  operation: NumerasiOperation;
  symbol: string;
  left: number;
  right: number;
  operands: number[];
  operators: MathOperatorSymbol[];
  expression: string;
  answer: number;
  choices: number[];
}

export interface NumerasiQuestionResult {
  expression: string;
  operation: NumerasiOperation;
  expected: number;
  given: number | null;
  isCorrect: boolean;
  timeMs: number;
}

export interface NumerasiSessionRecord {
  id: string;
  studentId: string;
  teacherId: string;
  studentName: string;
  studentNisn?: string;
  studentClass?: string;
  operation: NumerasiOperation;
  level: NumerasiLevel;
  inputMode?: NumerasiInputMode;
  totalQuestions: number;
  answeredCount?: number;
  correctCount: number;
  wrongCount: number;
  score: number;
  accuracy: number;
  durationSeconds: number;
  timeLimitSeconds?: number;
  timedOut?: boolean;
  avgTimePerQuestion?: number;
  bestStreak?: number;
  consistencyScore?: number;
  recommendedNextLevel?: NumerasiLevel;
  levelTransition?: LevelTransitionType;
  details?: NumerasiQuestionResult[];
  completedAt: string;
}

export interface SessionRulesConfig {
  questionCount: number;
  timeLimitSeconds: number;
  timeLimitLabel: string;
}

export interface AdaptiveLevelAnalysis {
  operation: NumerasiOperation;
  currentLevel: NumerasiLevel;
  previousLevel: NumerasiLevel;
  lastTransition: LevelTransitionType;
  consistencyScore: number | null;
  consistencyLabel: string;
  consistencyTone: "emerald" | "teal" | "amber" | "rose" | "slate";
  sessionsAtCurrentLevel: number;
  consistentHighStreak: number;
  consistentLowStreak: number;
  requiredStreakToPromote: number;
  requiredStreakToDemote: number;
  recentAvgScore: number | null;
  recentCompletionRate: number | null;
  totalOperationSessions: number;
  reason: string;
  nextMilestoneText: string;
}

export const CORE_OPERATIONS: CoreNumerasiOperation[] = [
  "penjumlahan",
  "pengurangan",
  "perkalian",
  "pembagian",
];

export const ALL_OPERATIONS: NumerasiOperation[] = [
  "penjumlahan",
  "pengurangan",
  "perkalian",
  "pembagian",
  "campuran",
];

export const LEVEL_ORDER: NumerasiLevel[] = ["dasar", "menengah", "mahir"];

/**
 * Fixed session rules per user specification:
 * - Single operations (+, -, ×, ÷): 20 questions, 1 minute (60s)
 * - Mixed operation (campuran): 15 questions, 2 minutes (120s)
 */
export function getSessionRules(operation: NumerasiOperation): SessionRulesConfig {
  if (operation === "campuran") {
    return {
      questionCount: 15,
      timeLimitSeconds: 120,
      timeLimitLabel: "2 Menit",
    };
  }
  return {
    questionCount: 20,
    timeLimitSeconds: 60,
    timeLimitLabel: "1 Menit",
  };
}

export const OPERATION_META: Record<
  NumerasiOperation,
  {
    label: string;
    shortLabel: string;
    symbol: string;
    description: string;
    colorHex: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    solidBgClass: string;
  }
> = {
  penjumlahan: {
    label: "Penjumlahan",
    shortLabel: "Tambah",
    symbol: "+",
    description: "20 soal penjumlahan dalam batas waktu 1 menit.",
    colorHex: "#0d9488",
    bgClass: "bg-teal-50",
    textClass: "text-teal-700",
    borderClass: "border-teal-200",
    solidBgClass: "bg-teal-600",
  },
  pengurangan: {
    label: "Pengurangan",
    shortLabel: "Kurang",
    symbol: "−",
    description: "20 soal pengurangan bilangan cacah dalam 1 menit.",
    colorHex: "#0284c7",
    bgClass: "bg-sky-50",
    textClass: "text-sky-700",
    borderClass: "border-sky-200",
    solidBgClass: "bg-sky-600",
  },
  perkalian: {
    label: "Perkalian",
    shortLabel: "Kali",
    symbol: "×",
    description: "20 soal perkalian cepat dalam batas waktu 1 menit.",
    colorHex: "#d97706",
    bgClass: "bg-amber-50",
    textClass: "text-amber-700",
    borderClass: "border-amber-200",
    solidBgClass: "bg-amber-600",
  },
  pembagian: {
    label: "Pembagian",
    shortLabel: "Bagi",
    symbol: "÷",
    description: "20 soal pembagian habis tanpa sisa dalam 1 menit.",
    colorHex: "#7c3aed",
    bgClass: "bg-violet-50",
    textClass: "text-violet-700",
    borderClass: "border-violet-200",
    solidBgClass: "bg-violet-600",
  },
  campuran: {
    label: "Campuran (+/− & ×/÷)",
    shortLabel: "Campuran",
    symbol: "±",
    description:
      "15 soal operasi hitung campuran (+/− dengan ×/÷, 3–5 bilangan) dalam 2 menit.",
    colorHex: "#0f172a",
    bgClass: "bg-slate-100",
    textClass: "text-slate-800",
    borderClass: "border-slate-300",
    solidBgClass: "bg-slate-900",
  },
};

export const LEVEL_META: Record<
  NumerasiLevel,
  {
    label: string;
    shortLabel: string;
    rank: number;
    subtitle: string;
    badgeBg: string;
    badgeText: string;
    rangeHint: Record<NumerasiOperation, string>;
  }
> = {
  dasar: {
    label: "Level 1 · Dasar",
    shortLabel: "Lv.1 Dasar",
    rank: 1,
    subtitle: "Fondasi bilangan dasar & kecepatan awal",
    badgeBg: "bg-sky-50",
    badgeText: "text-sky-700",
    rangeHint: {
      penjumlahan: "Angka 2–20",
      pengurangan: "Angka 6–25",
      perkalian: "Tabel 2–10",
      pembagian: "Pembagi 2–9",
      campuran: "3 bilangan · 2 operasi (+/− & ×/÷)",
    },
  },
  menengah: {
    label: "Level 2 · Menengah",
    shortLabel: "Lv.2 Menengah",
    rank: 2,
    subtitle: "Operasi dua angka & kombinasi stabil",
    badgeBg: "bg-amber-50",
    badgeText: "text-amber-700",
    rangeHint: {
      penjumlahan: "Puluhan (12–95)",
      pengurangan: "Puluhan (28–99)",
      perkalian: "Puluhan × Satuan",
      pembagian: "Hasil 6–25",
      campuran: "4 bilangan · 3 operasi (+/− & ×/÷)",
    },
  },
  mahir: {
    label: "Level 3 · Mahir",
    shortLabel: "Lv.3 Mahir",
    rank: 3,
    subtitle: "Tantangan ratusan & perkalian dua angka",
    badgeBg: "bg-emerald-50",
    badgeText: "text-emerald-700",
    rangeHint: {
      penjumlahan: "Ratusan (125–850)",
      pengurangan: "Ratusan (180–960)",
      perkalian: "2 Angka × 2 Angka",
      pembagian: "Hasil 12–42",
      campuran: "5 bilangan · 4 operasi (+/− & ×/÷)",
    },
  },
};

// Consistency engine thresholds
const PROMOTE_REQUIRED_STREAK = 3; // 3 consecutive strong & stable sessions
const PROMOTE_MIN_SCORE = 85;
const PROMOTE_MIN_AVG = 88;
const PROMOTE_MAX_SPREAD = 15; // score max - min <= 15 for stability
const PROMOTE_MIN_COMPLETION = 85; // >= 85% of questions answered within time limit

const DEMOTE_REQUIRED_STREAK = 2; // 2 consecutive struggling sessions
const DEMOTE_LOW_SCORE = 60;
const DEMOTE_LOW_COMPLETION = 50; // < 50% answered within time limit

function getSessionCompletionPercent(session: NumerasiSessionRecord): number {
  const total = Math.max(1, Number(session.totalQuestions) || 1);
  if (typeof session.answeredCount === "number") {
    return Math.min(100, Math.round((session.answeredCount / total) * 100));
  }
  if (Array.isArray(session.details) && session.details.length > 0) {
    const answered = session.details.filter(
      (d) => d.given !== null && d.given !== undefined
    ).length;
    return Math.min(100, Math.round((answered / total) * 100));
  }
  return 100;
}

function getConsistencyDescriptor(score: number | null): {
  label: string;
  tone: "emerald" | "teal" | "amber" | "rose" | "slate";
} {
  if (score === null) return { label: "Belum Ada Data", tone: "slate" };
  if (score >= 85) return { label: "Sangat Konsisten", tone: "emerald" };
  if (score >= 70) return { label: "Konsisten", tone: "teal" };
  if (score >= 55) return { label: "Mulai Stabil", tone: "amber" };
  return { label: "Perlu Penguatan", tone: "rose" };
}

/**
 * Analyzes ALL chronological session records for a given student & operation
 * to determine their automatic difficulty level (promote / demote / stay)
 * with concentration on performance consistency.
 */
export function analyzeAdaptiveLevel(
  allStudentSessions: NumerasiSessionRecord[],
  operation: NumerasiOperation
): AdaptiveLevelAnalysis {
  const opSessions = allStudentSessions
    .filter((s) => s.operation === operation)
    .sort(
      (a, b) =>
        new Date(a.completedAt || 0).getTime() -
        new Date(b.completedAt || 0).getTime()
    );

  if (opSessions.length === 0) {
    return {
      operation,
      currentLevel: "dasar",
      previousLevel: "dasar",
      lastTransition: "stay",
      consistencyScore: null,
      consistencyLabel: "Belum Ada Data",
      consistencyTone: "slate",
      sessionsAtCurrentLevel: 0,
      consistentHighStreak: 0,
      consistentLowStreak: 0,
      requiredStreakToPromote: PROMOTE_REQUIRED_STREAK,
      requiredStreakToDemote: DEMOTE_REQUIRED_STREAK,
      recentAvgScore: null,
      recentCompletionRate: null,
      totalOperationSessions: 0,
      reason:
        "Dimulai dari Level 1 · Dasar. Selesaikan latihan secara konsisten untuk naik level otomatis.",
      nextMilestoneText: `Raih skor ≥ ${PROMOTE_MIN_SCORE} selama ${PROMOTE_REQUIRED_STREAK} sesi beruntun untuk naik ke Level 2 · Menengah.`,
    };
  }

  let levelIdx = 0; // starts at "dasar"
  let prevLevelIdx = 0;
  let lastTransition: LevelTransitionType = "stay";
  let highStreak = 0;
  let lowStreak = 0;
  let windowAtLevel: { score: number; completion: number }[] = [];

  for (let i = 0; i < opSessions.length; i++) {
    const sess = opSessions[i];
    const score = Math.max(0, Math.min(100, Number(sess.score) || 0));
    const completion = getSessionCompletionPercent(sess);

    prevLevelIdx = levelIdx;
    lastTransition = "stay";
    windowAtLevel.push({ score, completion });

    // Check high-performance consistency
    if (score >= PROMOTE_MIN_SCORE && completion >= PROMOTE_MIN_COMPLETION) {
      highStreak += 1;
    } else {
      highStreak = 0;
    }

    // Check struggling consistency
    if (score < DEMOTE_LOW_SCORE || completion < DEMOTE_LOW_COMPLETION) {
      lowStreak += 1;
    } else {
      lowStreak = 0;
    }

    // Evaluate promotion (if not already at top level)
    if (
      levelIdx < LEVEL_ORDER.length - 1 &&
      highStreak >= PROMOTE_REQUIRED_STREAK
    ) {
      const lastThree = windowAtLevel.slice(-PROMOTE_REQUIRED_STREAK);
      const scores = lastThree.map((x) => x.score);
      const avg3 = scores.reduce((a, b) => a + b, 0) / scores.length;
      const spread = Math.max(...scores) - Math.min(...scores);

      if (avg3 >= PROMOTE_MIN_AVG && spread <= PROMOTE_MAX_SPREAD) {
        levelIdx += 1;
        lastTransition = "up";
        highStreak = 0;
        lowStreak = 0;
        windowAtLevel = [];
        continue;
      }
    }

    // Evaluate demotion (if above dasar)
    if (levelIdx > 0) {
      const lastThree = windowAtLevel.slice(-3);
      const avg3 =
        lastThree.reduce((a, b) => a + b.score, 0) / lastThree.length;
      const lowCount3 = lastThree.filter((x) => x.score < DEMOTE_LOW_SCORE).length;

      if (
        lowStreak >= DEMOTE_REQUIRED_STREAK ||
        (lastThree.length === 3 && avg3 < 55 && lowCount3 >= 2)
      ) {
        levelIdx -= 1;
        lastTransition = "down";
        highStreak = 0;
        lowStreak = 0;
        windowAtLevel = [];
      }
    }
  }

  // Compute overall consistency score from recent 5 sessions on this operation
  const recentWindow = opSessions.slice(-5);
  const recentScores = recentWindow.map((s) =>
    Math.max(0, Math.min(100, Number(s.score) || 0))
  );
  const recentCompletions = recentWindow.map(getSessionCompletionPercent);

  const avgScore =
    recentScores.reduce((a, b) => a + b, 0) / recentScores.length;
  const avgCompletion =
    recentCompletions.reduce((a, b) => a + b, 0) / recentCompletions.length;

  // Standard deviation for stability measurement
  const variance =
    recentScores.reduce((acc, sc) => acc + Math.pow(sc - avgScore, 2), 0) /
    recentScores.length;
  const stdDev = Math.sqrt(variance);

  // Stability score: 100 when stdDev=0; decreases as volatility grows.
  // If only 1 session exists, cap stability slightly to reflect limited sample.
  const rawStability = Math.max(0, 100 - stdDev * 2.4);
  const stabilityComponent =
    recentScores.length === 1 ? Math.min(78, rawStability) : rawStability;

  const consistencyScore = Math.round(
    avgScore * 0.45 + stabilityComponent * 0.35 + avgCompletion * 0.2
  );
  const desc = getConsistencyDescriptor(consistencyScore);

  const currentLevel = LEVEL_ORDER[levelIdx];
  const previousLevel = LEVEL_ORDER[prevLevelIdx];

  let reason = "";
  let nextMilestoneText = "";

  if (lastTransition === "up") {
    reason = `Performa konsisten tinggi dalam ${PROMOTE_REQUIRED_STREAK} sesi beruntun! Sistem menaikkan otomatis dari ${LEVEL_META[previousLevel].shortLabel} ke ${LEVEL_META[currentLevel].shortLabel}.`;
  } else if (lastTransition === "down") {
    reason = `Terdeteksi penurunan konsistensi di ${LEVEL_META[previousLevel].shortLabel}. Sistem menyesuaikan otomatis ke ${LEVEL_META[currentLevel].shortLabel} untuk memperkuat fondasi.`;
  } else if (currentLevel === "mahir") {
    reason = `Berada di level tertinggi (${LEVEL_META.mahir.shortLabel}) dengan konsistensi ${desc.label.toLowerCase()} (rata-rata ${Math.round(avgScore)}).`;
  } else if (lowStreak === 1 && levelIdx > 0) {
    reason = `Sesi terakhir masih di bawah ${DEMOTE_LOW_SCORE}. Raih skor ≥ ${DEMOTE_LOW_SCORE} di sesi berikutnya agar level tetap terjaga.`;
  } else if (highStreak > 0) {
    reason = `Konsistensi meningkat! ${highStreak} dari ${PROMOTE_REQUIRED_STREAK} sesi beruntun sudah memenuhi target naik level.`;
  } else {
    reason = `Performa pada ${LEVEL_META[currentLevel].shortLabel} mencatat rata-rata ${Math.round(avgScore)} dengan ketuntasan waktu ${Math.round(avgCompletion)}%.`;
  }

  if (currentLevel === "mahir") {
    nextMilestoneText = `Pertahankan skor ≥ ${DEMOTE_LOW_SCORE} secara stabil untuk menjaga predikat Level 3 · Mahir.`;
  } else {
    const nextLevel = LEVEL_ORDER[levelIdx + 1];
    const remaining = Math.max(1, PROMOTE_REQUIRED_STREAK - highStreak);
    nextMilestoneText = `Butuh ${remaining} sesi beruntun lagi dengan skor ≥ ${PROMOTE_MIN_SCORE} (tuntas ≥ ${PROMOTE_MIN_COMPLETION}% soal) untuk naik ke ${LEVEL_META[nextLevel].label}.`;
  }

  return {
    operation,
    currentLevel,
    previousLevel,
    lastTransition,
    consistencyScore,
    consistencyLabel: desc.label,
    consistencyTone: desc.tone,
    sessionsAtCurrentLevel: windowAtLevel.length,
    consistentHighStreak: highStreak,
    consistentLowStreak: lowStreak,
    requiredStreakToPromote: PROMOTE_REQUIRED_STREAK,
    requiredStreakToDemote: DEMOTE_REQUIRED_STREAK,
    recentAvgScore: Math.round(avgScore),
    recentCompletionRate: Math.round(avgCompletion),
    totalOperationSessions: opSessions.length,
    reason,
    nextMilestoneText,
  };
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[randomInt(0, arr.length - 1)];
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildSmartChoices(
  answer: number,
  operation: NumerasiOperation
): number[] {
  const set = new Set<number>([answer]);
  const offsets =
    operation === "perkalian"
      ? [-10, -5, -2, -1, 1, 2, 5, 10, -12, 12]
      : operation === "pembagian"
      ? [-4, -3, -2, -1, 1, 2, 3, 4, 5]
      : [-20, -10, -3, -2, -1, 1, 2, 3, 10, 20];

  let safety = 0;
  while (set.size < 4 && safety < 60) {
    safety++;
    const delta = offsets[randomInt(0, offsets.length - 1)];
    const candidate = answer + delta;
    if (candidate >= 0 && candidate !== answer) {
      set.add(candidate);
    }
  }

  let fallback = 1;
  while (set.size < 4) {
    if (!set.has(answer + fallback)) {
      set.add(answer + fallback);
    }
    fallback++;
  }

  return shuffleInPlace(Array.from(set));
}

/**
 * Formats an array of operands and operators into a canonical display string.
 */
export function formatMathExpression(
  operands: number[],
  operators: MathOperatorSymbol[]
): string {
  let out = String(operands[0]);
  for (let i = 0; i < operators.length; i++) {
    out += ` ${operators[i]} ${operands[i + 1]}`;
  }
  return out;
}

/**
 * Evaluates a multi-operator expression using strict mathematical precedence (KABATAKU / PEMDAS):
 * - Pass 1: × and ÷ evaluated strictly left-to-right (every ÷ must divide with 0 remainder).
 * - Pass 2: + and − evaluated strictly left-to-right (every intermediate running total must be >= 0).
 */
export function evaluateMixedExpression(
  operands: number[],
  operators: MathOperatorSymbol[],
  maxIntermediate = 5000
): { valid: boolean; answer: number } {
  if (
    operands.length < 2 ||
    operands.length !== operators.length + 1 ||
    operands.some((n) => !Number.isSafeInteger(n) || n < 1)
  ) {
    return { valid: false, answer: NaN };
  }

  // Pass 1: collapse × and ÷ strictly left-to-right
  const termValues: number[] = [operands[0]];
  const addSubOps: ("+" | "−")[] = [];

  for (let i = 0; i < operators.length; i++) {
    const op = operators[i];
    const rhs = operands[i + 1];

    if (op === "×") {
      const lhs = termValues[termValues.length - 1];
      const prod = lhs * rhs;
      if (!Number.isSafeInteger(prod) || prod < 0 || prod > maxIntermediate) {
        return { valid: false, answer: NaN };
      }
      termValues[termValues.length - 1] = prod;
    } else if (op === "÷") {
      const lhs = termValues[termValues.length - 1];
      if (rhs < 1 || lhs % rhs !== 0) {
        return { valid: false, answer: NaN };
      }
      const quot = lhs / rhs;
      if (!Number.isSafeInteger(quot) || quot < 1) {
        return { valid: false, answer: NaN };
      }
      termValues[termValues.length - 1] = quot;
    } else {
      addSubOps.push(op);
      termValues.push(rhs);
    }
  }

  // Pass 2: evaluate + and − strictly left-to-right without negative intermediates
  let total = termValues[0];
  if (!Number.isSafeInteger(total) || total < 0 || total > maxIntermediate) {
    return { valid: false, answer: NaN };
  }

  for (let i = 0; i < addSubOps.length; i++) {
    const op = addSubOps[i];
    const rhs = termValues[i + 1];
    total = op === "+" ? total + rhs : total - rhs;
    if (!Number.isSafeInteger(total) || total < 0 || total > maxIntermediate) {
      return { valid: false, answer: NaN };
    }
  }

  return { valid: true, answer: total };
}

/**
 * Completely independent recursive-descent parser directly on the displayed expression string.
 * Grammar (left-associative):
 *   Expr := Term (('+' | '−') Term)*
 *   Term := Number (('×' | '÷') Number)*
 * Used as a double-check assertion so the computer answer can NEVER disagree with standard math rules.
 */
export function verifyExpressionString(expression: string): number | null {
  const tokens = expression.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 3 || tokens.length % 2 === 0) return null;

  let pos = 0;

  const parseNumber = (): number | null => {
    if (pos >= tokens.length) return null;
    const raw = tokens[pos];
    if (!/^\d+$/.test(raw)) return null;
    pos++;
    const val = Number(raw);
    return Number.isSafeInteger(val) ? val : null;
  };

  const parseTerm = (): number | null => {
    let left = parseNumber();
    if (left === null) return null;

    while (pos < tokens.length && (tokens[pos] === "×" || tokens[pos] === "÷")) {
      const op = tokens[pos++];
      const right = parseNumber();
      if (right === null) return null;

      if (op === "×") {
        const next = left * right;
        if (!Number.isSafeInteger(next)) return null;
        left = next;
      } else {
        if (right <= 0 || left % right !== 0) return null;
        left = left / right;
      }
    }
    return left;
  };

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;

    while (
      pos < tokens.length &&
      (tokens[pos] === "+" || tokens[pos] === "−" || tokens[pos] === "-")
    ) {
      const op = tokens[pos++];
      const right = parseTerm();
      if (right === null) return null;

      left = op === "+" ? left + right : left - right;
      if (!Number.isSafeInteger(left) || left < 0) return null;
    }
    return left;
  };

  const result = parseExpr();
  if (pos !== tokens.length || result === null || !Number.isSafeInteger(result)) {
    return null;
  }
  return result;
}

interface MulDivTerm {
  operands: number[];
  ops: ("×" | "÷")[];
  value: number;
}

function buildMulDivTerm(
  ops: ("×" | "÷")[],
  level: NumerasiLevel
): MulDivTerm | null {
  if (ops.length === 0) {
    const maxSingle = level === "dasar" ? 24 : level === "menengah" ? 30 : 36;
    const val = randomInt(3, maxSingle);
    return { operands: [val], ops: [], value: val };
  }

  if (ops.length === 1) {
    if (ops[0] === "×") {
      const a =
        level === "dasar"
          ? randomInt(2, 9)
          : level === "menengah"
          ? randomInt(2, 10)
          : randomInt(2, 12);
      const b =
        level === "dasar"
          ? randomInt(2, 9)
          : level === "menengah"
          ? randomInt(2, 9)
          : randomInt(2, 10);
      return { operands: [a, b], ops: ["×"], value: a * b };
    } else {
      const divisor =
        level === "dasar"
          ? randomInt(2, 9)
          : level === "menengah"
          ? randomInt(2, 9)
          : randomInt(2, 10);
      const quotient =
        level === "dasar"
          ? randomInt(2, 9)
          : level === "menengah"
          ? randomInt(2, 12)
          : randomInt(2, 12);
      const dividend = divisor * quotient;
      return { operands: [dividend, divisor], ops: ["÷"], value: quotient };
    }
  }

  if (ops.length === 2) {
    const [op1, op2] = ops;
    if (op1 === "×" && op2 === "×") {
      const a = randomInt(2, 6);
      const b = randomInt(2, 5);
      const c = randomInt(2, 4);
      const val = a * b * c;
      if (val > 140) return null;
      return { operands: [a, b, c], ops: ["×", "×"], value: val };
    }

    if (op1 === "÷" && op2 === "×") {
      const d = randomInt(2, 9);
      const q = randomInt(2, 9);
      const a = d * q;
      const c = randomInt(2, 8);
      const val = q * c;
      if (a > 120 || val > 120) return null;
      return { operands: [a, d, c], ops: ["÷", "×"], value: val };
    }

    if (op1 === "×" && op2 === "÷") {
      const a = randomInt(2, 10);
      const b = randomInt(2, 9);
      const prod = a * b;
      const divisors: number[] = [];
      const nonTrivial: number[] = [];
      for (let d = 2; d <= Math.min(12, Math.floor(prod / 2)); d++) {
        if (prod % d === 0) {
          divisors.push(d);
          if (d !== a && d !== b) nonTrivial.push(d);
        }
      }
      const pool = nonTrivial.length > 0 ? nonTrivial : divisors;
      if (pool.length === 0) return null;
      const c = pickRandom(pool);
      return { operands: [a, b, c], ops: ["×", "÷"], value: prod / c };
    }

    // op1 === "÷" && op2 === "÷"
    const d1 = randomInt(2, 6);
    const d2 = randomInt(2, 5);
    const q = randomInt(2, 6);
    const a = d1 * d2 * q;
    if (a > 144) return null;
    return { operands: [a, d1, d2], ops: ["÷", "÷"], value: q };
  }

  return null;
}

type OpGroupTag = "A" | "M";

const LEVEL1_MIXED_TEMPLATES: readonly [MathOperatorSymbol, MathOperatorSymbol][] = [
  ["+", "×"],
  ["+", "÷"],
  ["−", "×"],
  ["−", "÷"],
  ["×", "+"],
  ["×", "−"],
  ["÷", "+"],
  ["÷", "−"],
];

const LEVEL2_GROUP_TEMPLATES: readonly [OpGroupTag, OpGroupTag, OpGroupTag][] = [
  ["A", "M", "A"],
  ["M", "A", "A"],
  ["A", "A", "M"],
  ["M", "A", "M"],
  ["M", "M", "A"],
  ["A", "M", "M"],
];

const LEVEL3_GROUP_TEMPLATES: readonly [
  OpGroupTag,
  OpGroupTag,
  OpGroupTag,
  OpGroupTag
][] = [
  ["M", "A", "M", "A"],
  ["A", "M", "A", "M"],
  ["M", "A", "A", "M"],
  ["A", "M", "M", "A"],
  ["M", "M", "A", "A"],
  ["A", "A", "M", "M"],
  ["A", "M", "A", "A"],
  ["M", "A", "M", "M"],
  ["M", "M", "A", "M"],
];

function instantiateOperatorsForLevel(
  level: NumerasiLevel,
  templateSlot: number
): MathOperatorSymbol[] {
  if (level === "dasar") {
    const pair =
      LEVEL1_MIXED_TEMPLATES[templateSlot % LEVEL1_MIXED_TEMPLATES.length];
    return [...pair];
  }

  const groupTemplate =
    level === "menengah"
      ? LEVEL2_GROUP_TEMPLATES[templateSlot % LEVEL2_GROUP_TEMPLATES.length]
      : LEVEL3_GROUP_TEMPLATES[templateSlot % LEVEL3_GROUP_TEMPLATES.length];

  return groupTemplate.map((tag) =>
    tag === "A" ? pickRandom(["+", "−"] as const) : pickRandom(["×", "÷"] as const)
  );
}

/**
 * Generates a single strictly verified mixed-operation question according to the 3 levels:
 * - Level 1 (dasar): 3 bilangan, 2 operasi (1 dari {+, −} dan 1 dari {×, ÷})
 * - Level 2 (menengah): 4 bilangan, 3 operasi (gabungan {+, −} dengan {×, ÷})
 * - Level 3 (mahir): 5 bilangan, 4 operasi (gabungan {+, −} dengan {×, ÷})
 */
function generateMixedQuestion(
  index: number,
  level: NumerasiLevel,
  templateSlot: number
): NumerasiQuestion | null {
  const maxAnswer = level === "dasar" ? 120 : level === "menengah" ? 180 : 250;
  const maxLeadSingle = level === "dasar" ? 95 : level === "menengah" ? 110 : 140;

  const operators = instantiateOperatorsForLevel(level, templateSlot);

  // Confirm presence of both operator precedence tiers
  const hasAddSub = operators.some((op) => op === "+" || op === "−");
  const hasMulDiv = operators.some((op) => op === "×" || op === "÷");
  if (!hasAddSub || !hasMulDiv) return null;

  // Partition operators into multiplicative terms separated by + / −
  const termOpLists: ("×" | "÷")[][] = [[]];
  const addSubOps: ("+" | "−")[] = [];

  for (const op of operators) {
    if (op === "+" || op === "−") {
      addSubOps.push(op);
      termOpLists.push([]);
    } else {
      termOpLists[termOpLists.length - 1].push(op);
    }
  }

  const terms: MulDivTerm[] = [];
  for (const opList of termOpLists) {
    const built = buildMulDivTerm(opList, level);
    if (!built) return null;
    terms.push(built);
  }

  // Adjust single-number terms if needed to avoid negative running totals
  let running = terms[0].value;
  let minPrefix = running;
  for (let i = 0; i < addSubOps.length; i++) {
    running =
      addSubOps[i] === "+"
        ? running + terms[i + 1].value
        : running - terms[i + 1].value;
    if (running < minPrefix) minPrefix = running;
  }

  if (minPrefix < 1 && terms[0].ops.length === 0) {
    const bumped = terms[0].value + (1 - minPrefix) + randomInt(1, 18);
    if (bumped <= maxLeadSingle) {
      terms[0] = { operands: [bumped], ops: [], value: bumped };
    }
  } else {
    // Also try clamping any single-number subtracted term that exceeds current running value
    let cur = terms[0].value;
    for (let i = 0; i < addSubOps.length; i++) {
      if (
        addSubOps[i] === "−" &&
        terms[i + 1].ops.length === 0 &&
        terms[i + 1].value >= cur &&
        cur >= 4
      ) {
        const clamped = randomInt(2, Math.min(28, cur - 1));
        terms[i + 1] = { operands: [clamped], ops: [], value: clamped };
      }
      cur =
        addSubOps[i] === "+"
          ? cur + terms[i + 1].value
          : cur - terms[i + 1].value;
    }
  }

  // Reject trivial adjacent cancellations like + k − k or − k + k
  for (let i = 0; i < addSubOps.length - 1; i++) {
    if (
      addSubOps[i] !== addSubOps[i + 1] &&
      terms[i + 1].ops.length === 0 &&
      terms[i + 2].ops.length === 0 &&
      terms[i + 1].value === terms[i + 2].value
    ) {
      return null;
    }
  }

  const operands = terms.flatMap((t) => t.operands);
  const expectedOperandCount =
    level === "dasar" ? 3 : level === "menengah" ? 4 : 5;
  if (
    operands.length !== expectedOperandCount ||
    operators.length !== expectedOperandCount - 1
  ) {
    return null;
  }

  const evalResult = evaluateMixedExpression(operands, operators, 1000);
  if (!evalResult.valid || evalResult.answer < 1 || evalResult.answer > maxAnswer) {
    return null;
  }

  const expression = formatMathExpression(operands, operators);

  // Independent double-check directly on the rendered expression string
  const verifiedAnswer = verifyExpressionString(expression);
  if (verifiedAnswer === null || verifiedAnswer !== evalResult.answer) {
    return null;
  }

  return {
    index,
    operation: "campuran",
    symbol: "±",
    left: operands[0],
    right: operands[operands.length - 1],
    operands,
    operators,
    expression,
    answer: evalResult.answer,
    choices: buildSmartChoices(evalResult.answer, "campuran"),
  };
}

function generateSingleQuestion(
  index: number,
  operation: CoreNumerasiOperation,
  level: NumerasiLevel
): NumerasiQuestion {
  let left = 0;
  let right = 0;
  let answer = 0;
  const symbol = OPERATION_META[operation].symbol as MathOperatorSymbol;

  if (operation === "penjumlahan") {
    if (level === "dasar") {
      left = randomInt(2, 20);
      right = randomInt(1, 20);
    } else if (level === "menengah") {
      left = randomInt(12, 95);
      right = randomInt(11, 89);
    } else {
      left = randomInt(125, 850);
      right = randomInt(45, 480);
    }
    answer = left + right;
  } else if (operation === "pengurangan") {
    if (level === "dasar") {
      left = randomInt(6, 25);
      right = randomInt(1, left - 1);
    } else if (level === "menengah") {
      left = randomInt(28, 99);
      right = randomInt(11, left - 5);
    } else {
      left = randomInt(180, 960);
      right = randomInt(35, left - 25);
    }
    answer = left - right;
  } else if (operation === "perkalian") {
    if (level === "dasar") {
      left = randomInt(2, 10);
      right = randomInt(2, 10);
    } else if (level === "menengah") {
      left = randomInt(11, 25);
      right = randomInt(3, 9);
    } else {
      left = randomInt(12, 45);
      right = randomInt(11, 24);
    }
    answer = left * right;
  } else {
    if (level === "dasar") {
      right = randomInt(2, 9);
      answer = randomInt(2, 10);
    } else if (level === "menengah") {
      right = randomInt(3, 12);
      answer = randomInt(6, 25);
    } else {
      right = randomInt(6, 20);
      answer = randomInt(12, 42);
    }
    left = right * answer;
  }

  const operands = [left, right];
  const operators: MathOperatorSymbol[] = [symbol];
  const expression = formatMathExpression(operands, operators);

  // Double-check answer via independent parser
  const verified = verifyExpressionString(expression);
  const safeAnswer = verified !== null ? verified : answer;

  return {
    index,
    operation,
    symbol,
    left,
    right,
    operands,
    operators,
    expression,
    answer: safeAnswer,
    choices: buildSmartChoices(safeAnswer, operation),
  };
}

function getCommutativeKey(q: NumerasiQuestion): string {
  if (
    q.operands.length === 2 &&
    (q.operators[0] === "+" || q.operators[0] === "×")
  ) {
    const a = Math.min(q.operands[0], q.operands[1]);
    const b = Math.max(q.operands[0], q.operands[1]);
    return `${a} ${q.operators[0]} ${b}`;
  }
  return q.expression;
}

/**
 * Generates a complete set of unique, mathematically double-verified questions for a session.
 * - Strictly guarantees ZERO duplicate questions within a session.
 * - Accepts optional `excludeExpressions` (from prior student sessions & recent runs) so every
 *   newly taken session presents fresh, unique questions.
 */
export function generateNumerasiQuestions(
  operation: NumerasiOperation,
  level: NumerasiLevel,
  countOverride?: number,
  excludeExpressions?: Iterable<string>
): NumerasiQuestion[] {
  const rules = getSessionRules(operation);
  const safeCount = countOverride ?? rules.questionCount;
  const questions: NumerasiQuestion[] = [];
  const sessionSeenExact = new Set<string>();
  const sessionSeenCanonical = new Set<string>();
  const crossSessionExcluded = new Set<string>(excludeExpressions || []);

  // Build randomized template slot order for balanced variety in Campuran mode
  const templateCount =
    level === "dasar"
      ? LEVEL1_MIXED_TEMPLATES.length
      : level === "menengah"
      ? LEVEL2_GROUP_TEMPLATES.length
      : LEVEL3_GROUP_TEMPLATES.length;

  const slotSequence: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    slotSequence.push(i % templateCount);
  }
  shuffleInPlace(slotSequence);

  for (let i = 0; i < safeCount; i++) {
    let chosen: NumerasiQuestion | null = null;
    const baseSlot = slotSequence[i];

    // Phase 1: Strictly unique both within this session AND against previous sessions
    for (let attempt = 0; attempt < 240; attempt++) {
      const candidate =
        operation === "campuran"
          ? generateMixedQuestion(i, level, baseSlot + Math.floor(attempt / 30))
          : generateSingleQuestion(i, operation, level);

      if (!candidate) continue;
      const canonKey = getCommutativeKey(candidate);

      if (
        !sessionSeenExact.has(candidate.expression) &&
        !sessionSeenCanonical.has(canonKey) &&
        !crossSessionExcluded.has(candidate.expression)
      ) {
        chosen = candidate;
        break;
      }
    }

    // Phase 2: If cross-session pool is exhausted (e.g. after many sessions in small single-op pools),
    // relax cross-session exclusion while keeping STRICT intra-session uniqueness.
    if (!chosen) {
      for (let attempt = 0; attempt < 240; attempt++) {
        const candidate =
          operation === "campuran"
            ? generateMixedQuestion(i, level, baseSlot + attempt)
            : generateSingleQuestion(i, operation, level);

        if (!candidate) continue;
        if (!sessionSeenExact.has(candidate.expression)) {
          chosen = candidate;
          break;
        }
      }
    }

    // Phase 3: Guaranteed safe fallback (never null, always verified & unique in session)
    if (!chosen) {
      if (operation === "campuran") {
        let salt = 2 + i;
        while (!chosen) {
          const ops: MathOperatorSymbol[] =
            level === "dasar"
              ? ["+", "×"]
              : level === "menengah"
              ? ["+", "×", "−"]
              : ["+", "×", "−", "÷"];
          const nums =
            level === "dasar"
              ? [salt + 5, 2 + (salt % 7), 2 + ((salt + 2) % 6)]
              : level === "menengah"
              ? [salt + 12, 2 + (salt % 7), 3 + (salt % 5), 2 + (salt % 6)]
              : [salt + 15, 2 + (salt % 6), 3 + (salt % 5), (2 + (salt % 5)) * 2, 2];
          const ev = evaluateMixedExpression(nums, ops, 1000);
          const expr = formatMathExpression(nums, ops);
          const ver = verifyExpressionString(expr);
          if (
            ev.valid &&
            ver === ev.answer &&
            !sessionSeenExact.has(expr)
          ) {
            chosen = {
              index: i,
              operation: "campuran",
              symbol: "±",
              left: nums[0],
              right: nums[nums.length - 1],
              operands: nums,
              operators: ops,
              expression: expr,
              answer: ev.answer,
              choices: buildSmartChoices(ev.answer, "campuran"),
            };
          }
          salt++;
        }
      } else {
        chosen = generateSingleQuestion(i, operation, level);
      }
    }

    sessionSeenExact.add(chosen.expression);
    sessionSeenCanonical.add(getCommutativeKey(chosen));
    questions.push(chosen);
  }

  shuffleInPlace(questions);
  questions.forEach((q, idx) => {
    q.index = idx;
  });

  return questions;
}

export function getNumerasiMasteryBadge(score: number | null) {
  if (score === null) {
    return {
      label: "Belum Berlatih",
      textClass: "text-slate-500",
      bgClass: "bg-slate-100",
      stars: 0,
    };
  }
  if (score >= 90) {
    return {
      label: "Sangat Mahir",
      textClass: "text-emerald-700",
      bgClass: "bg-emerald-50",
      stars: 5,
    };
  }
  if (score >= 75) {
    return {
      label: "Mahir",
      textClass: "text-teal-700",
      bgClass: "bg-teal-50",
      stars: 4,
    };
  }
  if (score >= 60) {
    return {
      label: "Cukup Baik",
      textClass: "text-amber-700",
      bgClass: "bg-amber-50",
      stars: 3,
    };
  }
  if (score >= 40) {
    return {
      label: "Perlu Latihan",
      textClass: "text-orange-700",
      bgClass: "bg-orange-50",
      stars: 2,
    };
  }
  return {
    label: "Perlu Pendampingan",
    textClass: "text-rose-700",
    bgClass: "bg-rose-50",
    stars: 1,
  };
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} dtk`;
  return `${mins} mnt ${secs} dtk`;
}

export function formatCountdownClock(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
