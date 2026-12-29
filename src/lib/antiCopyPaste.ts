import React from "react";

export interface ReferenceTextSource {
  sourceLabel: string;
  text: string;
}

export interface AnswerFieldToCheck {
  fieldKey: string;
  fieldLabel: string;
  value: string;
  minChars?: number;
}

export interface VerbatimCopyMatch {
  fieldKey: string;
  fieldLabel: string;
  sourceLabel: string;
  matchedSnippet: string;
  similarityPercent: number;
  reason: string;
}

function normalizeWhitespaceOnly(text: string): string {
  return String(text || "")
    .replace(/<\/?u>/gi, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function hasPunctuation(text: string): boolean {
  return /[.,!?;:"'()\-–—]/.test(text);
}

interface TokenSpan {
  start: number;
  end: number;
}

function tokenizeWithOffsets(text: string): TokenSpan[] {
  const spans: TokenSpan[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return spans;
}

/**
 * Detects exact character-and-punctuation verbatim copying from reference texts
 * (e.g., reading passage, Kuadran 2 additional paragraph, Kuadran 4 sentences).
 * Preserves exact letters (case-sensitive) and punctuation marks while normalizing
 * only repeated whitespace/newlines.
 */
export function detectExactVerbatimCopies(
  fields: AnswerFieldToCheck[],
  references: ReferenceTextSource[]
): VerbatimCopyMatch[] {
  const cleanRefs = references
    .map((ref) => ({
      sourceLabel: ref.sourceLabel,
      text: normalizeWhitespaceOnly(ref.text),
    }))
    .filter((ref) => ref.text.length >= 20);

  if (cleanRefs.length === 0) return [];

  const matches: VerbatimCopyMatch[] = [];

  for (const field of fields) {
    const cleanAns = normalizeWhitespaceOnly(field.value);
    const minFullChars = field.minChars ?? 22;

    if (cleanAns.length < 18 || countWords(cleanAns) < 3) {
      continue;
    }

    let bestMatch: VerbatimCopyMatch | null = null;

    for (const ref of cleanRefs) {
      // 1. Entire answer matches exact characters & punctuation inside reference
      if (
        cleanAns.length >= minFullChars &&
        countWords(cleanAns) >= 4 &&
        ref.text.includes(cleanAns)
      ) {
        bestMatch = {
          fieldKey: field.fieldKey,
          fieldLabel: field.fieldLabel,
          sourceLabel: ref.sourceLabel,
          matchedSnippet:
            cleanAns.length > 160 ? `${cleanAns.slice(0, 157)}...` : cleanAns,
          similarityPercent: 100,
          reason:
            "Seluruh jawaban sama persis (huruf dan tanda bacanya) dengan teks pada bacaan.",
        };
        break;
      }

      // 2. Scan for verbatim copied clauses/sentences inside a longer answer
      const tokens = tokenizeWithOffsets(cleanAns);
      if (tokens.length < 4) continue;

      const matchedRanges: Array<{ start: number; end: number }> = [];
      let longestSnippet = "";

      let i = 0;
      while (i <= tokens.length - 4) {
        // Test 4-word seed first
        const seedStart = tokens[i].start;
        const seedEnd = tokens[i + 3].end;
        const seedSlice = cleanAns.slice(seedStart, seedEnd);

        if (ref.text.includes(seedSlice)) {
          // Expand greedily word-by-word while still an exact verbatim match in reference
          let j = i + 3;
          while (j + 1 < tokens.length) {
            const candidate = cleanAns.slice(seedStart, tokens[j + 1].end);
            if (ref.text.includes(candidate)) {
              j += 1;
            } else {
              break;
            }
          }

          const matchedText = cleanAns.slice(seedStart, tokens[j].end);
          const wordCount = j - i + 1;
          const qualifies =
            (matchedText.length >= 28 && wordCount >= 5) ||
            (matchedText.length >= 22 &&
              wordCount >= 4 &&
              hasPunctuation(matchedText));

          if (qualifies) {
            matchedRanges.push({ start: seedStart, end: tokens[j].end });
            if (matchedText.length > longestSnippet.length) {
              longestSnippet = matchedText;
            }
            i = j + 1;
            continue;
          }
        }
        i += 1;
      }

      if (matchedRanges.length > 0) {
        // Merge overlapping ranges (defensive) and compute copied character ratio
        const totalMatchedChars = matchedRanges.reduce(
          (sum, r) => sum + (r.end - r.start),
          0
        );
        const ratio = Math.min(
          100,
          Math.round((totalMatchedChars / cleanAns.length) * 100)
        );

        const isStrongVerbatimCopy =
          longestSnippet.length >= 32 ||
          (longestSnippet.length >= 24 && hasPunctuation(longestSnippet)) ||
          ratio >= 50;

        if (isStrongVerbatimCopy) {
          const candidateMatch: VerbatimCopyMatch = {
            fieldKey: field.fieldKey,
            fieldLabel: field.fieldLabel,
            sourceLabel: ref.sourceLabel,
            matchedSnippet:
              longestSnippet.length > 160
                ? `${longestSnippet.slice(0, 157)}...`
                : longestSnippet,
            similarityPercent: ratio,
            reason:
              ratio >= 85
                ? "Hampir seluruh jawaban sama persis (huruf dan tanda bacanya) dengan teks bacaan."
                : "Ada potongan kalimat yang sama persis (huruf dan tanda bacanya) disalin langsung dari bacaan.",
          };

          if (
            !bestMatch ||
            candidateMatch.similarityPercent > bestMatch.similarityPercent ||
            candidateMatch.matchedSnippet.length >
              bestMatch.matchedSnippet.length
          ) {
            bestMatch = candidateMatch;
          }
        }
      }
    }

    if (bestMatch) {
      matches.push(bestMatch);
    }
  }

  return matches;
}

/**
 * Helper to collect all reading reference texts from an assessment or Latihan Mandiri content object.
 */
export function buildReadingReferenceSources(
  content: any
): ReferenceTextSource[] {
  const refs: ReferenceTextSource[] = [];
  if (typeof content?.bacaan === "string" && content.bacaan.trim()) {
    refs.push({ sourceLabel: "Bacaan Utama", text: content.bacaan });
  }
  if (
    typeof content?.kuadran2?.paragrafTambahan === "string" &&
    content.kuadran2.paragrafTambahan.trim()
  ) {
    refs.push({
      sourceLabel: "Paragraf Tambahan Kuadran 2",
      text: content.kuadran2.paragrafTambahan,
    });
  }
  if (Array.isArray(content?.kuadran4)) {
    content.kuadran4.forEach((item: any, idx: number) => {
      if (typeof item?.kalimat === "string" && item.kalimat.trim()) {
        refs.push({
          sourceLabel: `Kalimat Stimulus Kuadran 4 (No. ${idx + 1})`,
          text: item.kalimat,
        });
      }
    });
  }
  return refs;
}

/**
 * Helper to build the list of open-ended reading answer fields to check before submit.
 */
export function buildReadingAnswerFields(
  answers: any,
  kuadran4Items: any[] = []
): AnswerFieldToCheck[] {
  const fields: AnswerFieldToCheck[] = [
    {
      fieldKey: "k2_p1",
      fieldLabel: "Kuadran 2 · Pertanyaan 1",
      value: String(answers?.kuadran2?.p1 || ""),
    },
    {
      fieldKey: "k2_p2",
      fieldLabel: "Kuadran 2 · Pertanyaan 2",
      value: String(answers?.kuadran2?.p2 || ""),
    },
    {
      fieldKey: "k3_idePokok",
      fieldLabel: "Kuadran 3 · Ide Pokok",
      value: String(answers?.kuadran3?.idePokok || ""),
    },
    {
      fieldKey: "k3_detailPendukung",
      fieldLabel: "Kuadran 3 · Detail Pendukung",
      value: String(answers?.kuadran3?.detailPendukung || ""),
    },
    {
      fieldKey: "k3_kesimpulan",
      fieldLabel: "Kuadran 3 · Kesimpulan",
      value: String(answers?.kuadran3?.kesimpulan || ""),
    },
  ];

  const k4Count = Math.max(
    Array.isArray(kuadran4Items) ? kuadran4Items.length : 0,
    answers?.kuadran4 && typeof answers.kuadran4 === "object"
      ? Object.keys(answers.kuadran4).length
      : 0
  );

  for (let i = 0; i < k4Count; i++) {
    const word = kuadran4Items?.[i]?.kata;
    fields.push({
      fieldKey: `k4_${i}`,
      fieldLabel: word
        ? `Kuadran 4 · Makna Kata "${word}"`
        : `Kuadran 4 · Soal ${i + 1}`,
      value: String(answers?.kuadran4?.[i] || ""),
      minChars: 24,
    });
  }

  return fields;
}

export type BlockedInputAction = "paste" | "drop" | "shortcut";

/**
 * Returns comprehensive anti-paste / anti-drop / anti-contextmenu props for any
 * student answer <input> or <textarea> (works on desktop keyboard, right-click,
 * drag-and-drop, and mobile OS beforeinput paste bars).
 */
export function getProtectedInputProps(
  fieldLabel: string,
  onBlocked: (
    fieldLabel: string,
    action: BlockedInputAction,
    attemptedText: string
  ) => void
) {
  return {
    onPaste: (
      e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      e.preventDefault();
      const text = e.clipboardData?.getData("text") || "";
      onBlocked(fieldLabel, "paste", text);
    },
    onDrop: (e: React.DragEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      e.preventDefault();
      const text = e.dataTransfer?.getData("text") || "";
      onBlocked(fieldLabel, "drop", text);
    },
    onDragOver: (
      e: React.DragEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      e.preventDefault();
    },
    onBeforeInput: (
      e: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      const native = e.nativeEvent as InputEvent | undefined;
      const inputType = native?.inputType || "";
      if (
        inputType === "insertFromPaste" ||
        inputType === "insertFromPasteAsQuotation" ||
        inputType === "insertFromDrop"
      ) {
        e.preventDefault();
        onBlocked(
          fieldLabel,
          inputType === "insertFromDrop" ? "drop" : "paste",
          native?.data || ""
        );
      }
    },
    onKeyDown: (
      e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "v") {
        e.preventDefault();
        onBlocked(fieldLabel, "shortcut", "");
      } else if (e.shiftKey && e.key === "Insert") {
        e.preventDefault();
        onBlocked(fieldLabel, "shortcut", "");
      }
    },
    onContextMenu: (
      e: React.MouseEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      e.preventDefault();
    },
    autoComplete: "off" as const,
    autoCorrect: "off" as const,
    spellCheck: false,
  };
}

/**
 * Returns protection props for reading passages and stimulus boxes to block
 * copy, cut, right-click, and text dragging into answer inputs.
 */
export function getProtectedPassageProps(onCopyAttempt?: () => void) {
  return {
    onCopy: (e: React.ClipboardEvent) => {
      e.preventDefault();
      onCopyAttempt?.();
    },
    onCut: (e: React.ClipboardEvent) => {
      e.preventDefault();
      onCopyAttempt?.();
    },
    onDragStart: (e: React.DragEvent) => {
      e.preventDefault();
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
    },
  };
}
