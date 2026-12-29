import React, { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  collection,
  query,
  where,
  getDocs,
  limit,
} from "../../lib/sheetsDb";
import { db } from "../../firebase";
import { getCachedAssessment } from "../../lib/firestoreCache";
import SiswaLayout from "../../components/SiswaLayout";
import StudentReflectionReview from "../../components/StudentReflectionReview";
import MatchingRopeQuestion from "../../components/MatchingRopeQuestion";
import { getAssessmentTypeLabel } from "../../lib/assessmentTypes";
import {
  gradeLatihanK1,
  isVariedK1Content,
  LatihanReadingAnswers,
} from "../../lib/latihanMandiri";
import {
  BarChart3,
  CheckCircle,
  Clock,
  BookOpen,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

export default function HasilPenilaianSiswa({ user }: { user: any }) {
  const [searchParams] = useSearchParams();
  const initialResponseId = searchParams.get("responseId");
  const [responses, setResponses] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [selectedResponse, setSelectedResponse] = useState<any | null>(null);
  const [filterType, setFilterType] = useState<string>("all");
  const [showK1Review, setShowK1Review] = useState(false);

  const studentId = String(user?.id || user?.username || "").trim();

  useEffect(() => {
    if (studentId) {
      void fetchData();
    }
  }, [studentId]);

  const fetchData = async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const q = query(
        collection(db, "assessment_responses"),
        where("studentId", "==", studentId),
        where("status", "==", "submitted"),
        limit(100)
      );

      const snap = await getDocs(q);
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() } as any));

      // Fetch related assessments in parallel via shared in-memory cache
      const assessmentDict: Record<string, any> = {};
      const uniqueAssessmentIds = Array.from(
        new Set(data.map((r) => r.assessmentId).filter(Boolean))
      ) as string[];

      await Promise.all(
        uniqueAssessmentIds.map(async (aid) => {
          try {
            const aData = await getCachedAssessment(aid);
            if (aData) {
              assessmentDict[aid] = aData;
            }
          } catch {
            // Skip deleted or inaccessible assessment doc gracefully
          }
        })
      );

      setAssessments(assessmentDict);

      // Sort responses by submittedAt descending
      data.sort(
        (a, b) =>
          new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      );

      setResponses(data);
      if (data.length > 0) {
        const matched = initialResponseId
          ? data.find((item) => item.id === initialResponseId)
          : null;
        if (matched) {
          setSelectedResponse(matched);
        } else if (!selectedResponse) {
          setSelectedResponse(data[0]);
        }
      }
    } catch (error) {
      console.error("Error fetching data", error);
    } finally {
      setLoading(false);
    }
  };

  const filteredResponses = responses.filter((r) => {
    const assessment = assessments[r.assessmentId];
    if (!assessment) return false;

    if (filterType === "all") return true;
    return assessment.type === filterType;
  });

  const uniqueTypes = [
    ...new Set(Object.values(assessments).map((a: any) => a.type)),
  ].filter(Boolean) as string[];

  const formatType = (type: string) => getAssessmentTypeLabel(type);

  const selectedAssessment = selectedResponse
    ? assessments[selectedResponse.assessmentId]
    : null;

  return (
    <SiswaLayout user={user}>
      <header className="mb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">
            Hasil Penilaianmu
          </h1>
          <p className="text-sm text-slate-600 font-medium mt-0.5">
            Baca catatan perbaikan dan contoh jawaban yang benar supaya kamu
            makin mahir membaca dan menulis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Link
            to="/siswa/dashboard-literasi"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 transition-colors whitespace-nowrap"
          >
            <BarChart3 size={14} />
            <span>Dashboard Literasi</span>
          </Link>

          {/* Dynamic Dropdown Filter */}
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-4 py-2.5 rounded-xl text-sm font-bold bg-white text-slate-700 border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 cursor-pointer"
          >
            <option value="all">Semua Jenis Asesmen</option>
            {uniqueTypes.map((type) => (
              <option key={type} value={type}>
                {formatType(type)}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: List of assessments taken by the student */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col lg:max-h-[760px]">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <h2 className="font-display font-bold text-slate-900 text-sm">
              Riwayat Asesmenmu
            </h2>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {filteredResponses.length} tugas
            </span>
          </div>
          <div className="overflow-y-auto flex-1 p-3">
            {loading ? (
              <div className="p-6 text-center text-slate-500 text-sm">
                Memuat data penilaianmu...
              </div>
            ) : filteredResponses.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm">
                Kamu belum memiliki hasil asesmen untuk kategori ini.
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {filteredResponses.map((r) => {
                  const assessment = assessments[r.assessmentId];
                  const isSelected = selectedResponse?.id === r.id;
                  const score = r.analysis
                    ? assessment?.type === "freewriting"
                      ? r.analysis.nilai_akhir
                      : r.analysis.rata_rata
                    : null;

                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedResponse(r);
                        setShowK1Review(false);
                      }}
                      className={`text-left p-4 rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                        isSelected
                          ? "bg-sky-50/80 border-sky-400"
                          : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="font-bold text-slate-900 text-sm leading-snug">
                          {assessment?.title ||
                            assessment?.content?.judul ||
                            assessment?.topic ||
                            "Asesmen Literasi"}
                        </div>
                        {score !== null && score !== undefined ? (
                          <span className="font-mono text-sm font-extrabold text-emerald-700 tabular-nums shrink-0">
                            {score}/10
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-slate-400 inline-flex items-center gap-1 shrink-0">
                            <Clock size={11} /> Menunggu
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 font-medium">
                        <span>{getAssessmentTypeLabel(assessment?.type)}</span>
                        {assessment?.token && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px]">
                              Token {assessment.token}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                        <span>
                          {new Date(r.submittedAt).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}
                        </span>
                        {r.analysis && (
                          <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                            <CheckCircle size={11} /> Sudah Dinilai
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Detailed Child-Friendly Reflection & Examples */}
        <div className="lg:col-span-8 flex flex-col">
          {!selectedResponse ? (
            <div className="bg-slate-50 border border-slate-200 border-dashed rounded-2xl min-h-[420px] flex flex-col items-center justify-center text-slate-400 p-8 text-center">
              <BookOpen size={44} className="mb-3 opacity-50" />
              <p className="font-bold text-slate-600">
                Pilih salah satu asesmen di sebelah kiri
              </p>
              <p className="text-sm text-slate-500 mt-1">
                Kamu bisa membaca hasil penilaian beserta contoh perbaikan yang
                benar di sini.
              </p>
            </div>
          ) : (
            <div className="bg-slate-50/70 rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
              {/* Assessment Context Header */}
              <div className="p-5 sm:p-6 border-b border-slate-200 bg-white flex flex-col gap-1">
                <h2 className="font-display font-extrabold text-xl text-slate-900 leading-tight">
                  {selectedAssessment?.title ||
                    selectedAssessment?.content?.judul ||
                    selectedAssessment?.topic ||
                    "Asesmen Literasi"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 font-medium flex flex-wrap items-center gap-2">
                  <span>{getAssessmentTypeLabel(selectedAssessment?.type)}</span>
                  {selectedAssessment?.token && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        Token: {selectedAssessment.token}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock size={13} />
                    Kamu kumpulkan pada{" "}
                    {new Date(selectedResponse.submittedAt).toLocaleString(
                      "id-ID"
                    )}
                  </span>
                </p>
              </div>

              <div className="p-5 sm:p-6">
                {!selectedResponse.analysis ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-10 flex flex-col items-center justify-center text-slate-500 text-center gap-3">
                    <div className="bg-slate-100 p-4 rounded-full text-slate-400">
                      <Clock size={30} />
                    </div>
                    <p className="font-bold text-slate-700">
                      Jawabanmu sedang menunggu penilaian
                    </p>
                    <p className="text-sm max-w-md">
                      Bapak/Ibu Guru belum selesai memeriksa jawabanmu. Nanti
                      kamu bisa melihat catatan perbaikan dan contoh yang benar
                      di sini.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-5">
                    {selectedAssessment &&
                      isVariedK1Content(selectedAssessment.content?.kuadran1) &&
                      (() => {
                        const k1Summary =
                          selectedResponse.k1Summary?.items?.length > 0
                            ? selectedResponse.k1Summary
                            : gradeLatihanK1(
                                selectedAssessment.content.kuadran1,
                                selectedResponse.answers
                                  ?.kuadran1 as LatihanReadingAnswers["kuadran1"]
                              );
                        return (
                          <div className="rounded-2xl border border-sky-200 bg-white overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setShowK1Review((prev) => !prev)}
                              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-sky-50/50 transition-colors cursor-pointer"
                            >
                              <div>
                                <p className="text-xs font-bold text-sky-700">
                                  Kuadran 1 · 8 Soal Beragam
                                </p>
                                <p className="text-sm font-extrabold text-slate-900">
                                  Cek Kunci &amp; Jawabanmu ({k1Summary.benarPenuh} Benar Penuh,{" "}
                                  {k1Summary.sebagianBenar} Sebagian · Skor{" "}
                                  {k1Summary.skorSkala10}/10)
                                </p>
                              </div>
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 shrink-0">
                                {showK1Review ? (
                                  <>
                                    Tutup <ChevronUp size={15} />
                                  </>
                                ) : (
                                  <>
                                    Lihat Rincian <ChevronDown size={15} />
                                  </>
                                )}
                              </span>
                            </button>

                            {showK1Review && (
                              <div className="p-5 pt-2 border-t border-slate-100 flex flex-col gap-3">
                                {k1Summary.items
                                  .filter((it: any) => it.jenis !== "jodohkan")
                                  .map((it: any) => (
                                    <div
                                      key={it.nomor}
                                      className={`rounded-xl border p-3.5 text-xs flex flex-col gap-1.5 ${
                                        it.status === "BENAR"
                                          ? "bg-emerald-50/70 border-emerald-200"
                                          : it.status === "SEBAGIAN"
                                          ? "bg-amber-50/70 border-amber-200"
                                          : "bg-rose-50/70 border-rose-200"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-slate-700">
                                          Soal {it.nomor} · {it.jenisLabel}
                                        </span>
                                        <span
                                          className={`font-extrabold ${
                                            it.status === "BENAR"
                                              ? "text-emerald-700"
                                              : it.status === "SEBAGIAN"
                                              ? "text-amber-700"
                                              : "text-rose-700"
                                          }`}
                                        >
                                          {it.status}
                                        </span>
                                      </div>
                                      <p className="font-semibold text-slate-800">
                                        {it.pertanyaan}
                                      </p>
                                      <p className="text-slate-700">
                                        <strong className="text-slate-500">Jawabanmu:</strong>{" "}
                                        {it.ringkasanJawabanSiswa}
                                      </p>
                                      <p className="text-emerald-800">
                                        <strong>Jawaban Benar:</strong> {it.ringkasanKunci}
                                      </p>
                                    </div>
                                  ))}

                                {selectedAssessment.content.kuadran1.jodohkan.map(
                                  (q: any, idx: number) => (
                                    <React.Fragment key={`siswa-match-${idx}`}>
                                      <MatchingRopeQuestion
                                        questionNumber={7 + idx}
                                        question={q}
                                        value={
                                          selectedResponse.answers?.kuadran1
                                            ?.jodohkan?.[idx] || {}
                                        }
                                        onChange={() => {}}
                                        readOnly
                                        showKey
                                      />
                                    </React.Fragment>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    <StudentReflectionReview
                      analysis={selectedResponse.analysis}
                      assessment={selectedAssessment}
                      answers={selectedResponse.answers}
                      showStimulusToggle={true}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </SiswaLayout>
  );
}
