import { Link } from "react-router-dom";
import { GraduationCap, BookOpen, Star, Trophy, Sparkles, BarChart2, TrendingUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { collection, fetchSheetsStatus, getDocs, limit, query, where } from "../lib/sheetsDb";
import { db } from "../firebase";
import { getCachedAssessment } from "../lib/firestoreCache";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import LogoImage from '../assets/images/regenerated_image_1783954963873.png';

const HOME_CHART_CACHE_KEY = "literasia_home_chart_cache_v1";
const HOME_CHART_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export default function Home() {
  const [chartData, setChartData] = useState<any[]>(() => {
    try {
      const raw = localStorage.getItem(HOME_CHART_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.data) && parsed.expiresAt > Date.now()) {
        return parsed.data;
      }
    } catch {
      // Ignore cache read error
    }
    return [];
  });
  const [shouldLoadAnalytics, setShouldLoadAnalytics] = useState(false);
  const analyticsRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedRef = useRef(false);

  // Only load public class chart if the visitor actually scrolls down to it
  useEffect(() => {
    const el = analyticsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoadAnalytics(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shouldLoadAnalytics || hasLoadedRef.current) return;
    hasLoadedRef.current = true;

    // Skip network read if localStorage cache is still fresh
    try {
      const raw = localStorage.getItem(HOME_CHART_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.data) && parsed.expiresAt > Date.now()) {
          setChartData(parsed.data);
          return;
        }
      }
    } catch {
      // Continue to fetch
    }

    let cancelled = false;

    const loadPublicSummary = async () => {
      try {
        const status = await fetchSheetsStatus();
        if (cancelled || !status.connected) {
          return;
        }
        const respQ = query(
          collection(db, "assessment_responses"),
          where("status", "==", "submitted"),
          limit(60)
        );
        const respSnap = await getDocs(respQ);
        if (cancelled) return;

        const completed = respSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as any))
          .filter((r) => r.analysis && r.analysis.rata_rata !== undefined);

        if (completed.length === 0) {
          setChartData([]);
          return;
        }

        completed.sort(
          (a, b) =>
            new Date(a.submittedAt || 0).getTime() -
            new Date(b.submittedAt || 0).getTime()
        );

        const uniqueIds = Array.from(
          new Set(completed.map((r) => r.assessmentId).filter(Boolean))
        ).slice(-10) as string[];

        const asmDict: Record<string, string> = {};
        await Promise.all(
          uniqueIds.map(async (aid) => {
            try {
              const docData = await getCachedAssessment(aid);
              if (docData) {
                asmDict[aid] =
                  docData.title ||
                  docData.content?.judul ||
                  docData.topic ||
                  "Asesmen";
              }
            } catch {
              // Ignore inaccessible assessment
            }
          })
        );
        if (cancelled) return;

        const byAssessment: Record<string, any> = {};
        completed.forEach((r) => {
          if (!r.assessmentId || !uniqueIds.includes(r.assessmentId)) return;
          if (!byAssessment[r.assessmentId]) {
            byAssessment[r.assessmentId] = {
              sum: 0,
              count: 0,
              k1: 0,
              k2: 0,
              k3: 0,
              k4: 0,
              title: asmDict[r.assessmentId] || "Asesmen",
            };
          }
          byAssessment[r.assessmentId].sum += r.analysis.rata_rata;
          byAssessment[r.assessmentId].k1 += r.analysis.skor_kuadran1 || 0;
          byAssessment[r.assessmentId].k2 += r.analysis.skor_kuadran2 || 0;
          byAssessment[r.assessmentId].k3 += r.analysis.skor_kuadran3 || 0;
          byAssessment[r.assessmentId].k4 += r.analysis.skor_kuadran4 || 0;
          byAssessment[r.assessmentId].count += 1;
        });

        const aggregated = Object.keys(byAssessment).map((key) => ({
          name: byAssessment[key].title,
          skor: Number((byAssessment[key].sum / byAssessment[key].count).toFixed(2)),
          k1: Number((byAssessment[key].k1 / byAssessment[key].count).toFixed(2)),
          k2: Number((byAssessment[key].k2 / byAssessment[key].count).toFixed(2)),
          k3: Number((byAssessment[key].k3 / byAssessment[key].count).toFixed(2)),
          k4: Number((byAssessment[key].k4 / byAssessment[key].count).toFixed(2)),
        }));

        setChartData(aggregated);
        try {
          localStorage.setItem(
            HOME_CHART_CACHE_KEY,
            JSON.stringify({
              data: aggregated,
              expiresAt: Date.now() + HOME_CHART_CACHE_TTL_MS,
            })
          );
        } catch {
          // Ignore storage quota error
        }
      } catch (err) {
        console.warn("Gagal memuat ringkasan papan prestasi:", err);
      }
    };

    void loadPublicSummary();
    return () => {
      cancelled = true;
    };
  }, [shouldLoadAnalytics]);

  return (
    <div className="min-h-screen bg-sky-50 flex flex-col font-sans text-slate-900 overflow-y-auto">
      <div className="container mx-auto px-4 py-8 md:py-12 flex flex-col items-center max-w-6xl">
        <div className="w-24 h-24 mb-6 shadow-lg shadow-blue-200/50 rounded-3xl overflow-hidden rotate-3 hover:rotate-6 transition-transform">
          <img 
            src={LogoImage}
            alt="Logo LITERASIA" 
            className="w-full h-full object-cover bg-white"
          />
        </div>
        <h1 className="text-3xl md:text-5xl font-extrabold text-slate-800 mb-4 text-center tracking-tight">
          Selamat Datang di <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">LITERASIA</span>! 🚀
        </h1>
        <p className="text-base md:text-lg text-slate-500 font-medium text-center max-w-2xl mb-12">
          Platform terpadu untuk melatih dan memantau perkembangan <strong>Literasi</strong> dan <strong>Numerasi</strong> peserta didik secara terpisah dengan satu identitas akun.
        </p>

        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100 p-8 flex flex-col gap-4 mb-12 relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10">
            <Sparkles size={100} />
          </div>
          <Link
            to="/siswa/login"
            className="relative w-full flex items-center justify-center gap-3 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white p-5 rounded-2xl transition-all hover:scale-[1.02] active:scale-95 font-bold text-lg shadow-lg shadow-emerald-200"
          >
            <BookOpen size={24} />
            <span>Mulai Belajar (Siswa)</span>
          </Link>
          
          <div className="relative flex items-center py-2">
            <div className="flex-grow border-t border-slate-200"></div>
            <span className="flex-shrink-0 mx-4 text-slate-400 text-sm font-medium">Atau</span>
            <div className="flex-grow border-t border-slate-200"></div>
          </div>

          <Link
            to="/guru/login"
            className="w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-50 text-blue-600 border-2 border-blue-100 p-5 rounded-2xl transition-colors font-bold text-lg"
          >
            <GraduationCap size={24} />
            <span>Masuk Portal Guru</span>
          </Link>
        </div>

        {/* Analytics Section for Kids */}
        <div ref={analyticsRef} className="w-full flex flex-col gap-8 mb-12">
          <div className="text-center mb-4">
            <h2 className="text-2xl md:text-3xl font-extrabold text-slate-800 flex items-center justify-center gap-3">
              <Trophy className="text-yellow-500" size={32} />
              Papan Prestasi Literasi Kita
              <Star className="text-yellow-500" size={32} />
            </h2>
            <p className="text-slate-500 mt-2 font-medium">Lihat rata-rata nilai kelas yang terus meningkat!</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100 p-6 md:p-8">
              <h3 className="text-lg font-bold text-slate-700 mb-6 flex items-center gap-2">
                <TrendingUp className="text-blue-500" /> Perjalanan Nilai Kita
              </h3>
              <div className="h-[300px] w-full">
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis 
                        dataKey="name" 
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748b', fontSize: 12, fontWeight: 'bold' }}
                        dy={10}
                      />
                      <YAxis 
                        domain={[0, 10]} 
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748b', fontSize: 12, fontWeight: 'bold' }}
                        dx={-10}
                      />
                      <Tooltip 
                        contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)' }}
                        labelStyle={{ fontWeight: '800', color: '#1e293b', marginBottom: '4px' }}
                      />
                      <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px', fontWeight: 'bold' }} />
                      <Line 
                        type="monotone" 
                        name="Rata-rata Kelas"
                        dataKey="skor" 
                        stroke="#3b82f6" 
                        strokeWidth={4}
                        activeDot={{ r: 8, fill: "#3b82f6", stroke: "#fff", strokeWidth: 3 }}
                        dot={{ r: 5, fill: "#3b82f6", strokeWidth: 0 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400">
                    <Star size={48} className="mb-4 opacity-20" />
                    <p className="font-bold text-sm text-slate-500">Kumpulkan bintang pertamamu!</p>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100 p-6 md:p-8">
              <h3 className="text-lg font-bold text-slate-700 mb-6 flex items-center gap-2">
                <BarChart2 size={24} className="text-purple-500" /> Kemampuan Super Kita
              </h3>
              <div className="h-[300px] w-full">
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis 
                        dataKey="name" 
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748b', fontSize: 12, fontWeight: 'bold' }}
                        dy={10}
                      />
                      <YAxis 
                        domain={[0, 10]} 
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748b', fontSize: 12, fontWeight: 'bold' }}
                        dx={-10}
                      />
                      <Tooltip 
                        contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)' }}
                        labelStyle={{ fontWeight: '800', color: '#1e293b', marginBottom: '4px' }}
                        cursor={{ fill: 'rgba(226, 232, 240, 0.4)', radius: [8, 8, 0, 0] }}
                      />
                      <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px', fontWeight: 'bold' }} />
                      <Bar name="Literal" dataKey="k1" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                      <Bar name="Inferensi" dataKey="k2" fill="#10b981" radius={[6, 6, 0, 0]} />
                      <Bar name="Struktur" dataKey="k3" fill="#f97316" radius={[6, 6, 0, 0]} />
                      <Bar name="Kosakata" dataKey="k4" fill="#a855f7" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400">
                    <Trophy size={48} className="mb-4 opacity-20" />
                    <p className="font-bold text-sm text-slate-500">Tunggu tantangan berikutnya!</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
