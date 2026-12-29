import React from "react";
import { ShieldAlert, ArrowDownCircle, X, PenLine } from "lucide-react";
import { VerbatimCopyMatch } from "../lib/antiCopyPaste";

interface AntiCopyWarningModalProps {
  isOpen: boolean;
  matches: VerbatimCopyMatch[];
  onClose: () => void;
  onJumpToField: (fieldKey: string) => void;
}

export default function AntiCopyWarningModal({
  isOpen,
  matches,
  onClose,
  onJumpToField,
}: AntiCopyWarningModalProps) {
  if (!isOpen || matches.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="anti-copy-modal-title"
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
    >
      <div className="bg-white rounded-3xl border border-rose-200 max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="bg-rose-50 border-b border-rose-200 px-6 py-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <ShieldAlert size={22} />
            </div>
            <div>
              <p className="text-xs font-extrabold text-rose-700">
                Peringatan Sebelum Mengirim · {matches.length} Jawaban Terdeteksi
              </p>
              <h3
                id="anti-copy-modal-title"
                className="font-display text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 leading-snug"
              >
                Perbaiki Dulu Jawaban yang Sama Persis dengan Bacaan
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peringatan"
            className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex flex-col gap-4">
          <p className="text-sm text-slate-700 font-medium leading-relaxed">
            Sistem mendeteksi jawaban di bawah ini memiliki susunan huruf dan
            tanda baca yang <strong className="text-rose-700">sama persis</strong>{" "}
            dengan teks bacaan. Ayo ubah dan tulis ulang memakai kalimatmu sendiri
            supaya pemahamanmu benar-benar terlatih ya!
          </p>

          <div className="flex flex-col gap-3">
            {matches.map((item) => (
              <div
                key={item.fieldKey}
                className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">
                      {item.fieldLabel}
                    </p>
                    <p className="text-xs font-semibold text-amber-800">
                      Sama persis dengan {item.sourceLabel} · Kemiripan{" "}
                      <span className="font-mono tabular-nums">
                        {item.similarityPercent}%
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToField(item.fieldKey)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PenLine size={13} />
                    <span>Perbaiki Bagian Ini</span>
                  </button>
                </div>

                <div className="rounded-xl bg-white border border-amber-200/80 px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
                  <span className="font-bold text-rose-700 block mb-0.5">
                    Potongan teks yang terdeteksi sama persis:
                  </span>
                  <span className="italic font-medium text-slate-800">
                    &ldquo;{item.matchedSnippet}&rdquo;
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-sky-50 border border-sky-200 px-4 py-3 text-xs text-sky-900 font-medium leading-relaxed">
            <strong>Tips mudah:</strong> Baca kembali maksud kalimatnya, lalu
            ceritakan ulang dengan kata-katamu sendiri tanpa menyalin persis kata
            demi kata atau tanda baca dari bacaan.
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onJumpToField(matches[0].fieldKey)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowDownCircle size={16} />
            <span>Perbaiki Jawaban Pertama</span>
          </button>
        </div>
      </div>
    </div>
  );
}
