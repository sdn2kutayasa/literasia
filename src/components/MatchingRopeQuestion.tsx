import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  K1MatchingQuestion,
  ROPE_COLORS,
} from "../lib/latihanMandiri";
import { CheckCircle2, RotateCcw, Unlink, XCircle } from "lucide-react";

interface RopeSegment {
  leftIdx: number;
  rightIdx: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  isCorrect?: boolean;
}

interface MatchingRopeQuestionProps {
  questionNumber: number;
  question: K1MatchingQuestion;
  value: Record<number, number>;
  onChange?: (next: Record<number, number>) => void;
  readOnly?: boolean;
  showKey?: boolean;
}

const LEFT_LABELS = ["A", "B", "C", "D"];

export default function MatchingRopeQuestion({
  questionNumber,
  question,
  value,
  onChange,
  readOnly = false,
  showKey = false,
}: MatchingRopeQuestionProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leftAnchorRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const rightAnchorRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const [activeLeftIdx, setActiveLeftIdx] = useState<number | null>(null);
  const [ropes, setRopes] = useState<RopeSegment[]>([]);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });

  const leftItems = Array.isArray(question?.kiri) ? question.kiri : [];
  const rightItems = Array.isArray(question?.kanan) ? question.kanan : [];
  const keyMap = Array.isArray(question?.kunciPasangan)
    ? question.kunciPasangan
    : [];

  const recalcRopes = () => {
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    setSvgSize({ width: cRect.width, height: cRect.height });

    const nextRopes: RopeSegment[] = [];
    Object.entries(value || {}).forEach(([leftKey, rightIdx]) => {
      const leftIdx = Number(leftKey);
      if (
        !Number.isInteger(leftIdx) ||
        typeof rightIdx !== "number" ||
        rightIdx < 0
      ) {
        return;
      }
      const lEl = leftAnchorRefs.current[leftIdx];
      const rEl = rightAnchorRefs.current[rightIdx];
      if (!lEl || !rEl) return;

      const lRect = lEl.getBoundingClientRect();
      const rRect = rEl.getBoundingClientRect();
      const color = ROPE_COLORS[leftIdx % ROPE_COLORS.length].stroke;
      const isCorrect = showKey ? keyMap[leftIdx] === rightIdx : undefined;

      nextRopes.push({
        leftIdx,
        rightIdx,
        x1: lRect.left + lRect.width / 2 - cRect.left,
        y1: lRect.top + lRect.height / 2 - cRect.top,
        x2: rRect.left + rRect.width / 2 - cRect.left,
        y2: rRect.top + rRect.height / 2 - cRect.top,
        color,
        isCorrect,
      });
    });

    setRopes(nextRopes);
  };

  useLayoutEffect(() => {
    recalcRopes();
    // Run a second measurement after layout settles (fonts/animations)
    const raf = requestAnimationFrame(recalcRopes);
    return () => cancelAnimationFrame(raf);
  }, [value, question, showKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const ro = new ResizeObserver(() => {
      recalcRopes();
    });
    ro.observe(container);
    window.addEventListener("resize", recalcRopes);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", recalcRopes);
    };
  }, [value, question, showKey]);

  const handleSelectLeft = (leftIdx: number) => {
    if (readOnly) return;
    if (activeLeftIdx === leftIdx) {
      setActiveLeftIdx(null);
      return;
    }
    setActiveLeftIdx(leftIdx);
  };

  const handleSelectRight = (rightIdx: number) => {
    if (readOnly || !onChange) return;
    if (activeLeftIdx === null) {
      // If user clicks an already-paired right card when no left is selected, detach it
      const pairedLeftEntry = Object.entries(value || {}).find(
        ([, r]) => r === rightIdx
      );
      if (pairedLeftEntry) {
        const next = { ...(value || {}) };
        delete next[Number(pairedLeftEntry[0])];
        onChange(next);
      }
      return;
    }

    const next = { ...(value || {}) };
    // Ensure 1-to-1 matching: unlink any previous left item that pointed to this rightIdx
    Object.entries(next).forEach(([lKey, rVal]) => {
      if (rVal === rightIdx) {
        delete next[Number(lKey)];
      }
    });
    next[activeLeftIdx] = rightIdx;
    onChange(next);
    setActiveLeftIdx(null);
  };

  const handleDetachLeft = (leftIdx: number) => {
    if (readOnly || !onChange) return;
    const next = { ...(value || {}) };
    delete next[leftIdx];
    onChange(next);
    if (activeLeftIdx === leftIdx) setActiveLeftIdx(null);
  };

  const handleResetAll = () => {
    if (readOnly || !onChange) return;
    onChange({});
    setActiveLeftIdx(null);
  };

  // Find which leftIdx is connected to a given rightIdx
  const getPairedLeftForRight = (rightIdx: number): number | null => {
    const found = Object.entries(value || {}).find(([, r]) => r === rightIdx);
    return found ? Number(found[0]) : null;
  };

  const connectedCount = Object.keys(value || {}).length;

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-violet-700 mb-1">
            <span>Soal {questionNumber}</span>
            <span aria-hidden="true">·</span>
            <span>Menjodohkan (4 Pasangan)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-500">
              {connectedCount}/4 tali terhubung
            </span>
          </div>
          <p className="font-bold text-slate-900 text-sm leading-snug">
            {question.pertanyaan}
          </p>
          {!readOnly && (
            <p className="text-xs text-slate-500 font-medium mt-1">
              {activeLeftIdx !== null
                ? `Sekarang klik pasangan yang tepat di kolom kanan untuk kotak ${LEFT_LABELS[activeLeftIdx]}!`
                : "Klik satu kotak di sebelah kiri, lalu klik pasangannya di sebelah kanan untuk menarik tali berwarna."}
            </p>
          )}
        </div>

        {!readOnly && connectedCount > 0 && (
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw size={12} />
            <span>Reset Tali</span>
          </button>
        )}
      </div>

      {/* Interactive Two-Column Matching Board with Colored SVG Ropes */}
      <div
        ref={containerRef}
        className="relative grid grid-cols-2 gap-8 sm:gap-16 md:gap-24 py-2 select-none"
      >
        {/* Colored SVG Rope Layer */}
        {svgSize.width > 0 && svgSize.height > 0 && (
          <svg
            width={svgSize.width}
            height={svgSize.height}
            viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
            className="absolute inset-0 pointer-events-none z-10 overflow-visible"
            aria-hidden="true"
          >
            {ropes.map((rope) => {
              const dx = Math.max(40, Math.abs(rope.x2 - rope.x1) * 0.45);
              // Gentle organic rope curve between left anchor and right anchor
              const pathD = `M ${rope.x1} ${rope.y1} C ${rope.x1 + dx} ${
                rope.y1 + 6
              }, ${rope.x2 - dx} ${rope.y2 + 6}, ${rope.x2} ${rope.y2}`;
              const strokeColor =
                showKey && rope.isCorrect === false ? "#e11d48" : rope.color;

              return (
                <g key={`${rope.leftIdx}-${rope.rightIdx}`}>
                  {/* Subtle rope highlight/shadow */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={8}
                    strokeOpacity={0.18}
                    strokeLinecap="round"
                  />
                  {/* Main braided-look rope line */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeDasharray={
                      showKey && rope.isCorrect === false ? "7 5" : undefined
                    }
                  />
                  {/* Knot endpoints */}
                  <circle
                    cx={rope.x1}
                    cy={rope.y1}
                    r={5}
                    fill={strokeColor}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                  <circle
                    cx={rope.x2}
                    cy={rope.y2}
                    r={5}
                    fill={strokeColor}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                </g>
              );
            })}
          </svg>
        )}

        {/* Left Column (A-D) */}
        <div className="flex flex-col gap-3 relative z-20">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-1">
            Kolom Kiri
          </div>
          {leftItems.map((text, lIdx) => {
            const palette = ROPE_COLORS[lIdx % ROPE_COLORS.length];
            const isActive = activeLeftIdx === lIdx;
            const pairedRight = value?.[lIdx];
            const isPaired = typeof pairedRight === "number" && pairedRight >= 0;
            const isCorrectPair =
              showKey && isPaired ? keyMap[lIdx] === pairedRight : null;

            return (
              <div key={lIdx} className="relative flex items-center">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => handleSelectLeft(lIdx)}
                  className={`w-full text-left p-3 pr-5 rounded-xl border-2 transition-all flex items-start gap-2.5 ${
                    readOnly ? "cursor-default" : "cursor-pointer"
                  } ${
                    isActive
                      ? `${palette.bg} ${palette.border} shadow-sm scale-[1.01]`
                      : isPaired
                      ? `${palette.bg} ${palette.border}`
                      : "bg-slate-50 border-slate-200 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                      isPaired || isActive
                        ? `${palette.dot} text-white`
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {LEFT_LABELS[lIdx] || lIdx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug block">
                      {text}
                    </span>
                    {!readOnly && isPaired && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDetachLeft(lIdx);
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Unlink size={11} /> Lepas tali ke #{pairedRight + 1}
                      </span>
                    )}
                    {showKey && (
                      <span
                        className={`mt-1 inline-flex items-center gap-1 text-[11px] font-bold ${
                          isCorrectPair ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {isCorrectPair ? (
                          <>
                            <CheckCircle2 size={12} /> Tepat!
                          </>
                        ) : (
                          <>
                            <XCircle size={12} /> Kunci: #{(keyMap[lIdx] ?? 0) + 1}
                          </>
                        )}
                      </span>
                    )}
                  </div>
                </button>

                {/* Right-side Rope Anchor Knot on Left Card */}
                <span
                  ref={(el) => {
                    leftAnchorRefs.current[lIdx] = el;
                  }}
                  className={`w-4 h-4 rounded-full border-2 border-white shadow-xs shrink-0 -ml-2 z-30 transition-transform ${
                    isPaired || isActive
                      ? `${palette.dot} scale-110`
                      : "bg-slate-300"
                  }`}
                />
              </div>
            );
          })}
        </div>

        {/* Right Column (1-4) */}
        <div className="flex flex-col gap-3 relative z-20">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-1 text-right">
            Kolom Kanan (Pasangan)
          </div>
          {rightItems.map((text, rIdx) => {
            const pairedLeft = getPairedLeftForRight(rIdx);
            const isPaired = pairedLeft !== null;
            const palette = isPaired
              ? ROPE_COLORS[pairedLeft % ROPE_COLORS.length]
              : null;

            return (
              <div key={rIdx} className="relative flex items-center">
                {/* Left-side Rope Anchor Knot on Right Card */}
                <span
                  ref={(el) => {
                    rightAnchorRefs.current[rIdx] = el;
                  }}
                  className={`w-4 h-4 rounded-full border-2 border-white shadow-xs shrink-0 -mr-2 z-30 transition-transform ${
                    palette
                      ? `${palette.dot} scale-110`
                      : activeLeftIdx !== null
                      ? "bg-sky-400 scale-110"
                      : "bg-slate-300"
                  }`}
                />

                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => handleSelectRight(rIdx)}
                  className={`w-full text-left p-3 pl-5 rounded-xl border-2 transition-all flex items-start gap-2.5 ${
                    readOnly ? "cursor-default" : "cursor-pointer"
                  } ${
                    palette
                      ? `${palette.bg} ${palette.border}`
                      : activeLeftIdx !== null
                      ? "bg-white border-sky-300 hover:border-sky-500 hover:bg-sky-50/50"
                      : "bg-slate-50 border-slate-200 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                      palette
                        ? `${palette.dot} text-white`
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {rIdx + 1}
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug flex-1 min-w-0">
                    {text}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Answer Key Summary when reviewing */}
      {showKey && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
          <p className="font-bold text-slate-900 mb-1.5">
            Kunci Pasangan yang Benar:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {leftItems.map((leftText, lIdx) => {
              const correctRightIdx = keyMap[lIdx] ?? 0;
              return (
                <div key={lIdx} className="text-xs text-slate-700">
                  <strong className="font-mono text-slate-900">
                    {LEFT_LABELS[lIdx]}
                  </strong>{" "}
                  ({leftText}) →{" "}
                  <strong className="font-mono text-emerald-700">
                    #{correctRightIdx + 1}
                  </strong>{" "}
                  ({rightItems[correctRightIdx] || "-"})
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
