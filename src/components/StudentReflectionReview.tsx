import React, { useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Award,
  PenTool,
  BrainCircuit,
  LayoutTemplate,
  MessageSquare,
  FileCheck2,
  Sparkles,
  BookMarked,
  Compass,
  Quote,
} from "lucide-react";
import {
  ContohAcuanKuadran2Item,
  ContohAcuanKuadran3Item,
  ContohAcuanKuadran4Item,
  StudentReflectionItem,
  adaptLegacyTextForStudent,
  cleanText,
  normalizeReflectionItem,
  renderHighlightedText,
} from "../lib/literasiReview";

interface StudentReflectionReviewProps {
  analysis: any;
  assessment: any;
  answers?: any;
  showStimulusToggle?: boolean;
}

function toSafeList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => cleanText(v)).filter(Boolean);
  }
  return [];
}

function renderSentenceWithUnderline(sentence: string) {
  const parts = cleanText(sentence).split(/(<u>.*?<\/u>)/gi);
  return parts.map((part, index) => {
    const match = part.match(/^<u>(.*?)<\/u>$/i);
    if (match) {
      return (
        <span
          key={index}
          className="underline decoration-2 decoration-violet-500 font-bold text-violet-900"
        >
          {match[1]}
        </span>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

interface AspectCardProps {
  title: string;
  subtitle: string;
  score: number | string | undefined;
  maxScore: number;
  icon: React.ReactNode;
  reflection: StudentReflectionItem | null;
  legacyText?: string;
  legacyExample?: string;
  extraContent?: React.ReactNode;
}

function ReflectionAspectCard({
  title,
  subtitle,
  score,
  maxScore,
  icon,
  reflection,
  legacyText,
  legacyExample,
  extraContent,
}: AspectCardProps) {
  const numericScore = Number(score);
  const ratio = Number.isFinite(numericScore) ? numericScore / maxScore : 0;
  const scoreColorClass =
    ratio >= 0.8
      ? "text-emerald-700"
      : ratio >= 0.6
      ? "text-sky-700"
      : ratio >= 0.4
      ? "text-amber-700"
      : "text-rose-700";

  const barColorClass =
    ratio >= 0.8
      ? "bg-emerald-500"
      : ratio >= 0.6
      ? "bg-sky-500"
      : ratio >= 0.4
      ? "bg-amber-500"
      : "bg-rose-500";

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4">
      {/* Header + Score Progress */}
      <div className="flex flex-col gap-2.5 pb-3 border-b border-slate-100">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
              {icon}
            </div>
            <div>
              <h4 className="font-display text-base font-extrabold text-slate-900 leading-snug">
                {title}
              </h4>
              <p className="text-xs text-slate-500 font-medium">{subtitle}</p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span
              className={`font-mono text-xl font-extrabold tabular-nums ${scoreColorClass}`}
            >
              {score ?? "-"}
            </span>
            <span className="font-mono text-xs font-bold text-slate-400">
              /{maxScore}
            </span>
          </div>
        </div>
        <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full ${barColorClass}`}
            style={{
              width: `${Math.max(4, Math.min(100, Math.round(ratio * 100)))}%`,
            }}
          />
        </div>
      </div>

      {/* Structured 4-Color Reflection Blocks */}
      {reflection ? (
        <div className="flex flex-col gap-3">
          {reflection.yang_sudah_bagus && (
            <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3.5 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>Yang Sudah Bagus dari Jawabanmu</span>
              </div>
              <p className="text-sm text-emerald-950 leading-relaxed">
                {renderHighlightedText(reflection.yang_sudah_bagus, "emerald")}
              </p>
            </div>
          )}

          {reflection.letak_kekurangan && (
            <div className="rounded-xl bg-amber-50/85 border border-amber-200 p-3.5 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                <span>Bagian yang Perlu Kamu Perbaiki</span>
              </div>
              <p className="text-sm text-amber-950 leading-relaxed">
                {renderHighlightedText(reflection.letak_kekurangan, "amber")}
              </p>
            </div>
          )}

          {reflection.contoh_perbaikan && (
            <div className="rounded-xl bg-sky-50/90 border border-sky-200 p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-sky-900">
                <Lightbulb size={15} className="text-sky-600 shrink-0" />
                <span>Contoh Perbaikan yang Benar (Sesuai Bacaan)</span>
              </div>
              <p className="text-sm text-sky-950 leading-relaxed font-medium">
                {renderHighlightedText(reflection.contoh_perbaikan, "sky")}
              </p>
            </div>
          )}

          {reflection.poin_penting && (
            <div className="rounded-xl bg-violet-50/85 border border-violet-200 px-3.5 py-2.5 flex items-start gap-2">
              <BookmarkCheck
                size={15}
                className="text-violet-600 shrink-0 mt-0.5"
              />
              <p className="text-xs sm:text-[13px] text-violet-950 leading-relaxed">
                <span className="font-extrabold text-violet-900">
                  Ingat ini ya:{" "}
                </span>
                {renderHighlightedText(reflection.poin_penting, "violet")}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {legacyText && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-sm text-slate-700 leading-relaxed">
                {adaptLegacyTextForStudent(legacyText)}
              </p>
            </div>
          )}
          {legacyExample && (
            <div className="rounded-xl bg-sky-50/90 border border-sky-200 p-3.5 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-sky-900">
                <Lightbulb size={15} className="text-sky-600 shrink-0" />
                <span>Contoh Perbaikan yang Benar</span>
              </div>
              <p className="text-sm text-sky-950 leading-relaxed font-medium">
                {adaptLegacyTextForStudent(legacyExample)}
              </p>
            </div>
          )}
        </div>
      )}

      {extraContent}
    </section>
  );
}

export default function StudentReflectionReview({
  analysis,
  assessment,
  answers,
  showStimulusToggle = true,
}: StudentReflectionReviewProps) {
  const [showStimulus, setShowStimulus] = useState(false);

  if (!analysis) return null;

  const isFreewriting = assessment?.type === "freewriting";
  const refleksi = analysis.refleksi_siswa || null;

  const mainScore = isFreewriting ? analysis.nilai_akhir : analysis.rata_rata;
  const pesanPenutup =
    cleanText(refleksi?.pesan_penutup) ||
    adaptLegacyTextForStudent(
      isFreewriting
        ? analysis.umpan_balik
        : analysis.kesimpulan || analysis.deskripsi
    );

  const halUtamaDiingat = toSafeList(refleksi?.hal_utama_diingat);
  const usedVocab = toSafeList(analysis.kosakata_digunakan);
  const unusedVocab = toSafeList(analysis.kosakata_belum_digunakan);

  const readingPassage = cleanText(assessment?.content?.bacaan);
  const k2ExtraParagraph = cleanText(
    assessment?.content?.kuadran2?.paragrafTambahan
  );
  const k4Items = Array.isArray(assessment?.content?.kuadran4)
    ? assessment.content.kuadran4
    : [];
  const allVocabBank = toSafeList(assessment?.content?.kosaKata);
  const selectedWords = toSafeList(answers?.freewriting?.selectedWords);
  const isLatihanMandiri = Boolean(assessment?.content?.kuadran1?.pg);

  const acuanKuadran = refleksi?.contoh_acuan_kuadran || null;
  const acuanK2: ContohAcuanKuadran2Item[] = Array.isArray(acuanKuadran?.kuadran2)
    ? acuanKuadran.kuadran2
    : [];
  const acuanK3: ContohAcuanKuadran3Item[] = Array.isArray(acuanKuadran?.kuadran3)
    ? acuanKuadran.kuadran3
    : [];
  const acuanK4: ContohAcuanKuadran4Item[] = Array.isArray(acuanKuadran?.kuadran4)
    ? acuanKuadran.kuadran4
    : [];

  const hasStimulus = isFreewriting
    ? Boolean(assessment?.topic || allVocabBank.length > 0)
    : Boolean(readingPassage || k2ExtraParagraph || k4Items.length > 0);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Score & Main Reflection Callout */}
      <div className="rounded-2xl bg-slate-900 text-white p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/15">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <Award size={20} />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-300">
                Hasil Penilaian & Catatan Refleksimu
              </p>
              <h3 className="font-display text-lg font-extrabold text-white">
                {isFreewriting
                  ? `Predikat: ${cleanText(analysis.kategori, "Dinilai")}`
                  : "Rangkuman Pemahaman Bacaanmu"}
              </h3>
            </div>
          </div>

          <div className="text-right">
            <span className="text-[11px] font-semibold text-slate-300 block">
              {isFreewriting ? "Nilai Akhir" : "Rata-Rata Skor"}
            </span>
            <p className="font-mono text-3xl font-extrabold text-emerald-300 tabular-nums leading-none mt-0.5">
              {mainScore ?? "-"}
              <span className="text-sm font-bold text-slate-400">/10</span>
            </p>
          </div>
        </div>

        {pesanPenutup && (
          <div className="text-sm text-slate-100 leading-relaxed">
            {renderHighlightedText(pesanPenutup, "amber")}
          </div>
        )}

        {halUtamaDiingat.length > 0 && (
          <div className="rounded-xl bg-white/10 border border-white/15 p-4 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300">
              <Sparkles size={14} />
              <span>Hal Penting yang Perlu Kamu Ingat:</span>
            </div>
            <ul className="space-y-1.5 text-sm text-white/95">
              {halUtamaDiingat.map((point, idx) => (
                <li key={idx} className="flex items-start gap-2 leading-relaxed">
                  <span className="font-mono text-xs font-extrabold text-emerald-300 mt-0.5">
                    {idx + 1}.
                  </span>
                  <span>{renderHighlightedText(point, "emerald")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Color Legend for Easy Child Scanning */}
      <div className="rounded-xl bg-white border border-slate-200 px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
        <span className="font-extrabold text-slate-800">Panduan Warna Refleksimu:</span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 size={14} className="text-emerald-600" />
          <span className="text-emerald-800 font-bold">Sudah Bagus</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle size={14} className="text-amber-600" />
          <span className="text-amber-800 font-bold">Perlu Diperbaiki</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Lightbulb size={14} className="text-sky-600" />
          <span className="text-sky-800 font-bold">Contoh Acuan Benar</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <BookMarked size={14} className="text-teal-600" />
          <span className="text-teal-800 font-bold">Bukti dari Bacaan</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <BookmarkCheck size={14} className="text-violet-600" />
          <span className="text-violet-800 font-bold">Poin Penting</span>
        </span>
      </div>

      {/* Collapsible Stimulus / Reading Reference */}
      {showStimulusToggle && hasStimulus && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setShowStimulus((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <BookOpen size={16} className="text-sky-600 shrink-0" />
              <span>
                {isFreewriting
                  ? "Lihat Topik & Kosa Kata Latihan Ini"
                  : isLatihanMandiri && !assessment?.token
                  ? "Lihat Bacaan & Stimulus Latihan Ini (Untuk Membandingkan Jawabanmu)"
                  : "Lihat Bacaan & Stimulus Token Ini (Untuk Membandingkan Jawabanmu)"}
              </span>
            </div>
            {showStimulus ? (
              <ChevronUp size={16} className="text-slate-500 shrink-0" />
            ) : (
              <ChevronDown size={16} className="text-slate-500 shrink-0" />
            )}
          </button>

          {showStimulus && (
            <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex flex-col gap-3 text-sm text-slate-700 bg-slate-50/60">
              {!isFreewriting ? (
                <>
                  {readingPassage && (
                    <div className="space-y-2 leading-relaxed">
                      <p className="text-xs font-extrabold text-sky-900">
                        Bacaan Utama
                      </p>
                      {readingPassage
                        .split("\n")
                        .map((p, i) =>
                          p.trim() ? <p key={i}>{p.trim()}</p> : null
                        )}
                    </div>
                  )}
                  {k2ExtraParagraph && (
                    <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1">
                      <p className="text-xs font-extrabold text-emerald-900">
                        Paragraf Tambahan (Kuadran 2)
                      </p>
                      <p className="text-sm italic text-slate-700 leading-relaxed">
                        &ldquo;{k2ExtraParagraph}&rdquo;
                      </p>
                    </div>
                  )}
                  {k4Items.length > 0 && (
                    <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1">
                      <p className="text-xs font-extrabold text-violet-900">
                        Kalimat Kosakata (Kuadran 4)
                      </p>
                      {k4Items.map((item: any, idx: number) => (
                        <p key={idx} className="text-xs leading-relaxed">
                          <strong>{idx + 1}. </strong>
                          {renderSentenceWithUnderline(item?.kalimat || "")}
                        </p>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-600">
                    Topik:{" "}
                    <span className="text-slate-900">
                      {cleanText(assessment?.topic || assessment?.title, "-")}
                    </span>
                  </p>
                  {selectedWords.length > 0 && (
                    <p className="text-xs text-slate-700">
                      <strong className="text-emerald-800">
                        Kosa kata pilihanmu:{" "}
                      </strong>
                      {selectedWords.join(", ")}
                    </p>
                  )}
                  {allVocabBank.length > 0 && (
                    <p className="text-xs text-slate-500">
                      <strong>Daftar kosa kata token: </strong>
                      {allVocabBank.join(", ")}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Per-Aspect Detailed Reflection Cards */}
      {isFreewriting ? (
        <div className="flex flex-col gap-4">
          <ReflectionAspectCard
            title="1. Kesesuaian dengan Topik"
            subtitle="Apakah ceritamu nyambung dengan topik dan kerangka"
            score={analysis.rincian?.kesesuaian_topik}
            maxScore={2}
            icon={<BookOpen size={17} />}
            reflection={normalizeReflectionItem(refleksi?.kesesuaian_topik)}
            legacyText={analysis.rincian?.analisis_kesesuaian_topik}
            legacyExample={analysis.rincian?.contoh_perbaikan_kesesuaian_topik}
          />

          <ReflectionAspectCard
            title="2. Penggunaan Kosa Kata"
            subtitle="Pemakaian kata-kata pilihan di dalam paragrafmu"
            score={analysis.rincian?.penggunaan_kosakata}
            maxScore={2}
            icon={<MessageSquare size={17} />}
            reflection={normalizeReflectionItem(refleksi?.penggunaan_kosakata)}
            legacyText={analysis.rincian?.analisis_penggunaan_kosakata}
            legacyExample={
              analysis.rincian?.contoh_perbaikan_penggunaan_kosakata
            }
            extraContent={
              (usedVocab.length > 0 || unusedVocab.length > 0) && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs flex flex-col gap-1.5">
                  {usedVocab.length > 0 && (
                    <p className="text-slate-700 leading-relaxed">
                      <strong className="text-emerald-700">
                        Kata yang sudah kamu pakai:{" "}
                      </strong>
                      {usedVocab.join(", ")}
                    </p>
                  )}
                  {unusedVocab.length > 0 && (
                    <p className="text-slate-700 leading-relaxed">
                      <strong className="text-rose-700">
                        Kata yang belum kamu pakai:{" "}
                      </strong>
                      {unusedVocab.join(", ")}
                    </p>
                  )}
                </div>
              )
            }
          />

          <ReflectionAspectCard
            title="3. Ide Pokok & Detail Pendukung"
            subtitle="Kejelasan pokok cerita dan kalimat penjelasnya"
            score={analysis.rincian?.ide_pokok_detail}
            maxScore={2}
            icon={<LayoutTemplate size={17} />}
            reflection={normalizeReflectionItem(refleksi?.ide_pokok_detail)}
            legacyText={analysis.rincian?.analisis_ide_pokok_detail}
            legacyExample={analysis.rincian?.contoh_perbaikan_ide_pokok_detail}
          />

          <ReflectionAspectCard
            title="4. Keruntutan Paragraf"
            subtitle="Urutan kalimat agar enak dan mudah dibaca"
            score={analysis.rincian?.keruntutan}
            maxScore={2}
            icon={<PenTool size={17} />}
            reflection={normalizeReflectionItem(refleksi?.keruntutan)}
            legacyText={analysis.rincian?.analisis_keruntutan}
            legacyExample={analysis.rincian?.contoh_perbaikan_keruntutan}
          />

          <ReflectionAspectCard
            title="5. Ejaan, Tanda Baca, & Kesimpulan"
            subtitle="Huruf besar, tanda titik/koma, dan kalimat penutup"
            score={analysis.rincian?.ejaan_kesimpulan}
            maxScore={2}
            icon={<FileCheck2 size={17} />}
            reflection={normalizeReflectionItem(refleksi?.ejaan_kesimpulan)}
            legacyText={analysis.rincian?.analisis_ejaan_kesimpulan}
            legacyExample={analysis.rincian?.contoh_perbaikan_ejaan_kesimpulan}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ReflectionAspectCard
            title="Kuadran 1 · Memahami Isi Bacaan"
            subtitle={
              isLatihanMandiri
                ? "Ketepatan menjawab 8 soal pemahaman (PG, PG Kompleks, Benar/Salah, Menjodohkan)"
                : "Ketepatan menjawab pertanyaan pilihan ganda dari cerita"
            }
            score={analysis.skor_kuadran1}
            maxScore={10}
            icon={<PenTool size={17} />}
            reflection={normalizeReflectionItem(refleksi?.kuadran1)}
            legacyText={analysis.deskripsi_kuadran1}
            legacyExample={analysis.contoh_perbaikan_kuadran1}
          />

          <ReflectionAspectCard
            title="Kuadran 2 · Menalar & Memberi Alasan"
            subtitle="Menjawab pertanyaan berdasarkan paragraf tambahan"
            score={analysis.skor_kuadran2}
            maxScore={10}
            icon={<BrainCircuit size={17} />}
            reflection={normalizeReflectionItem(refleksi?.kuadran2)}
            legacyText={analysis.deskripsi_kuadran2}
            legacyExample={analysis.contoh_perbaikan_kuadran2}
            extraContent={
              acuanK2.length > 0 && (
                <div className="rounded-2xl bg-sky-50/50 border border-sky-200 p-4 flex flex-col gap-3.5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                      <Compass size={15} />
                    </div>
                    <div>
                      <h5 className="font-display text-sm font-extrabold text-sky-950">
                        Bandingkan Jawabanmu dengan Contoh Acuan (Sesuai Paragraf Tambahan)
                      </h5>
                      <p className="text-[11px] font-medium text-sky-800">
                        Yuk lihat bukti dari paragraf tambahan agar kamu makin jago memberi alasan!
                      </p>
                    </div>
                  </div>

                  {k2ExtraParagraph && (
                    <div className="rounded-xl bg-white border border-teal-200 px-3.5 py-2.5 flex items-start gap-2">
                      <Quote size={14} className="text-teal-600 shrink-0 mt-0.5" />
                      <p className="text-xs italic text-slate-700 leading-relaxed">
                        <span className="not-italic font-extrabold text-teal-800">
                          Paragraf Tambahan:{" "}
                        </span>
                        &ldquo;{k2ExtraParagraph}&rdquo;
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3">
                    {acuanK2.map((item, idx) => {
                      const qText =
                        idx === 0
                          ? cleanText(assessment?.content?.kuadran2?.pertanyaan1)
                          : cleanText(assessment?.content?.kuadran2?.pertanyaan2);
                      const studentAns =
                        idx === 0
                          ? cleanText(answers?.kuadran2?.p1)
                          : cleanText(answers?.kuadran2?.p2);

                      return (
                        <div
                          key={idx}
                          className="rounded-xl bg-white border border-slate-200 p-3.5 flex flex-col gap-2.5"
                        >
                          <div>
                            <p className="text-xs font-extrabold text-sky-700">
                              {cleanText(item.label, `Pertanyaan ${idx + 1}`)}
                            </p>
                            {qText && (
                              <p className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                                {qText}
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg bg-rose-50/70 border border-rose-200 px-3 py-2 text-xs">
                            <span className="font-extrabold text-rose-800 block mb-0.5">
                              Jawabanmu Tadi:
                            </span>
                            <p className="text-slate-800 leading-relaxed">
                              {studentAns || "Kamu belum mengisi jawaban untuk pertanyaan ini."}
                            </p>
                          </div>

                          <div className="rounded-lg bg-sky-50/90 border border-sky-200 px-3 py-2.5 text-xs sm:text-[13px]">
                            <span className="font-extrabold text-sky-900 inline-flex items-center gap-1 mb-0.5">
                              <Lightbulb size={13} className="text-sky-600" />
                              Contoh Jawaban Acuan yang Benar:
                            </span>
                            <p className="text-sky-950 leading-relaxed font-medium">
                              {renderHighlightedText(item.contoh_jawaban_acuan, "sky")}
                            </p>
                          </div>

                          {item.bukti_dari_bacaan && (
                            <div className="rounded-lg bg-teal-50/85 border border-teal-200 px-3 py-2 text-xs">
                              <span className="font-extrabold text-teal-900 inline-flex items-center gap-1 mb-0.5">
                                <BookMarked size={13} className="text-teal-600" />
                                Bukti di Paragraf Tambahan:
                              </span>
                              <p className="text-teal-950 leading-relaxed">
                                {renderHighlightedText(item.bukti_dari_bacaan, "teal")}
                              </p>
                            </div>
                          )}

                          {item.tips_kamu && (
                            <div className="rounded-lg bg-violet-50/80 border border-violet-200 px-3 py-2 text-xs text-violet-950 leading-relaxed">
                              <span className="font-extrabold text-violet-900">
                                Catatan untuk Kamu:{" "}
                              </span>
                              {renderHighlightedText(item.tips_kamu, "violet")}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            }
          />

          <ReflectionAspectCard
            title="Kuadran 3 · Ide Pokok, Detail, & Kesimpulan"
            subtitle="Menemukan inti cerita dan bagian pentingnya"
            score={analysis.skor_kuadran3}
            maxScore={10}
            icon={<LayoutTemplate size={17} />}
            reflection={normalizeReflectionItem(refleksi?.kuadran3)}
            legacyText={analysis.deskripsi_kuadran3}
            legacyExample={analysis.contoh_perbaikan_kuadran3}
            extraContent={
              acuanK3.length > 0 && (
                <div className="rounded-2xl bg-indigo-50/50 border border-indigo-200 p-4 flex flex-col gap-3.5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <LayoutTemplate size={15} />
                    </div>
                    <div>
                      <h5 className="font-display text-sm font-extrabold text-indigo-950">
                        Contoh Acuan Struktur Bacaan (Sesuai Cerita Utama)
                      </h5>
                      <p className="text-[11px] font-medium text-indigo-800">
                        Cocokkan Ide Pokok, Detail Pendukung, dan Kesimpulan buatanmu dengan acuan cerita ini ya!
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {acuanK3.map((item, idx) => {
                      const partName = cleanText(
                        item.bagian,
                        idx === 0
                          ? "Ide Pokok"
                          : idx === 1
                          ? "Detail Pendukung"
                          : "Kesimpulan"
                      );
                      const lowerPart = partName.toLowerCase();
                      const studentAns = lowerPart.includes("ide")
                        ? cleanText(answers?.kuadran3?.idePokok)
                        : lowerPart.includes("detail")
                        ? cleanText(answers?.kuadran3?.detailPendukung)
                        : lowerPart.includes("kesimpulan")
                        ? cleanText(answers?.kuadran3?.kesimpulan)
                        : idx === 0
                        ? cleanText(answers?.kuadran3?.idePokok)
                        : idx === 1
                        ? cleanText(answers?.kuadran3?.detailPendukung)
                        : cleanText(answers?.kuadran3?.kesimpulan);

                      const accentTitleClass =
                        idx === 0
                          ? "text-indigo-700"
                          : idx === 1
                          ? "text-teal-700"
                          : "text-amber-700";

                      return (
                        <div
                          key={idx}
                          className="rounded-xl bg-white border border-slate-200 p-3.5 flex flex-col gap-2.5"
                        >
                          <p className={`text-xs sm:text-sm font-extrabold ${accentTitleClass}`}>
                            {idx + 1}. {partName}
                          </p>

                          <div className="rounded-lg bg-rose-50/70 border border-rose-200 px-3 py-2 text-xs">
                            <span className="font-extrabold text-rose-800 block mb-0.5">
                              Jawabanmu Tadi:
                            </span>
                            <p className="text-slate-800 leading-relaxed">
                              {studentAns || `Kamu belum mengisi bagian ${partName}.`}
                            </p>
                          </div>

                          <div className="rounded-lg bg-sky-50/90 border border-sky-200 px-3 py-2.5 text-xs sm:text-[13px]">
                            <span className="font-extrabold text-sky-900 inline-flex items-center gap-1 mb-0.5">
                              <Lightbulb size={13} className="text-sky-600" />
                              Contoh Acuan {partName}:
                            </span>
                            <p className="text-sky-950 leading-relaxed font-medium">
                              {renderHighlightedText(item.contoh_jawaban_acuan, "sky")}
                            </p>
                          </div>

                          {item.bukti_dari_bacaan && (
                            <div className="rounded-lg bg-teal-50/85 border border-teal-200 px-3 py-2 text-xs">
                              <span className="font-extrabold text-teal-900 inline-flex items-center gap-1 mb-0.5">
                                <BookMarked size={13} className="text-teal-600" />
                                Letaknya di Dalam Cerita:
                              </span>
                              <p className="text-teal-950 leading-relaxed">
                                {renderHighlightedText(item.bukti_dari_bacaan, "teal")}
                              </p>
                            </div>
                          )}

                          {item.tips_kamu && (
                            <div className="rounded-lg bg-violet-50/80 border border-violet-200 px-3 py-2 text-xs text-violet-950 leading-relaxed">
                              <span className="font-extrabold text-violet-900">
                                Catatan untuk Kamu:{" "}
                              </span>
                              {renderHighlightedText(item.tips_kamu, "violet")}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            }
          />

          <ReflectionAspectCard
            title="Kuadran 4 · Memahami Arti Kata"
            subtitle="Menjelaskan arti kata yang digarisbawahi sesuai kalimat"
            score={analysis.skor_kuadran4}
            maxScore={10}
            icon={<MessageSquare size={17} />}
            reflection={normalizeReflectionItem(refleksi?.kuadran4)}
            legacyText={analysis.deskripsi_kuadran4}
            legacyExample={analysis.contoh_perbaikan_kuadran4}
            extraContent={
              acuanK4.length > 0 && (
                <div className="rounded-2xl bg-violet-50/50 border border-violet-200 p-4 flex flex-col gap-3.5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                      <MessageSquare size={15} />
                    </div>
                    <div>
                      <h5 className="font-display text-sm font-extrabold text-violet-950">
                        Kamus Mini &amp; Contoh Acuan Arti Kata (Sesuai Kalimat Cerita)
                      </h5>
                      <p className="text-[11px] font-medium text-violet-800">
                        Perhatikan kalimatnya supaya kamu paham arti kata yang sebenarnya!
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {acuanK4.map((item, idx) => {
                      const originalQ = k4Items[idx];
                      const targetWord = cleanText(
                        item.kata,
                        cleanText(originalQ?.kata, `Kata ${idx + 1}`)
                      );
                      const studentAns = cleanText(answers?.kuadran4?.[idx]);

                      return (
                        <div
                          key={idx}
                          className="rounded-xl bg-white border border-slate-200 p-3.5 flex flex-col gap-2.5"
                        >
                          <div>
                            <p className="text-xs font-extrabold text-violet-700">
                              Kata {idx + 1}: &ldquo;{targetWord}&rdquo;
                            </p>
                            {originalQ?.kalimat && (
                              <p className="text-xs sm:text-sm text-slate-800 mt-1 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                                {renderSentenceWithUnderline(originalQ.kalimat)}
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg bg-rose-50/70 border border-rose-200 px-3 py-2 text-xs">
                            <span className="font-extrabold text-rose-800 block mb-0.5">
                              Jawabanmu Tadi:
                            </span>
                            <p className="text-slate-800 leading-relaxed">
                              {studentAns || `Kamu belum menuliskan arti kata "${targetWord}".`}
                            </p>
                          </div>

                          <div className="rounded-lg bg-sky-50/90 border border-sky-200 px-3 py-2.5 text-xs sm:text-[13px]">
                            <span className="font-extrabold text-sky-900 inline-flex items-center gap-1 mb-0.5">
                              <Lightbulb size={13} className="text-sky-600" />
                              Arti Kata Acuan (Sesuai Kalimat Bacaan):
                            </span>
                            <p className="text-sky-950 leading-relaxed font-medium">
                              {renderHighlightedText(item.arti_acuan, "sky")}
                            </p>
                          </div>

                          {item.contoh_kalimat_serupa && (
                            <div className="rounded-lg bg-emerald-50/85 border border-emerald-200 px-3 py-2 text-xs">
                              <span className="font-extrabold text-emerald-900 inline-flex items-center gap-1 mb-0.5">
                                <Sparkles size={13} className="text-emerald-600" />
                                Contoh Kalimat Sehari-hari:
                              </span>
                              <p className="text-emerald-950 leading-relaxed">
                                {renderHighlightedText(item.contoh_kalimat_serupa, "emerald")}
                              </p>
                            </div>
                          )}

                          {item.tips_kamu && (
                            <div className="rounded-lg bg-amber-50/85 border border-amber-200 px-3 py-2 text-xs text-amber-950 leading-relaxed">
                              <span className="font-extrabold text-amber-900">
                                Catatan untuk Kamu:{" "}
                              </span>
                              {renderHighlightedText(item.tips_kamu, "amber")}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            }
          />
        </div>
      )}
    </div>
  );
}
