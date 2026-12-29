import GuruLayout from "../../components/GuruLayout";
import { useCallback, useEffect, useState } from "react";
import { collection, query, where, getDocs, limit } from "../../lib/sheetsDb";
import { db } from "../../firebase";
import { Users, FileText, CheckCircle, TrendingUp, BarChart2, RefreshCw } from "lucide-react";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export default function GuruDashboard({ user }: { user: any }) {
  const [stats, setStats] = useState({ siswa: 0, activeAsesmen: 0, completed: 0 });
  const [students, setStudents] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>("all");
  const [chartData, setChartData] = useState<any[]>([]);
  const [responsesData, setResponsesData] = useState<any[]>([]);
  const [assessmentsData, setAssessmentsData] = useState<any>({});
  const [refreshing, setRefreshing] = useState(false);

  const teacherUid = user?.uid || "";

  const loadDashboardData = useCallback(async () => {
    if (!teacherUid) return;
    setRefreshing(true);
    try {
      const [siswaSnap, asesmenSnap, respSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "students"),
            where("teacherId", "==", teacherUid),
            limit(300)
          )
        ),
        getDocs(
          query(
            collection(db, "assessments"),
            where("teacherId", "==", teacherUid),
            limit(100)
          )
        ),
        getDocs(
          query(
            collection(db, "assessment_responses"),
            where("status", "==", "submitted"),
            limit(400)
          )
        ),
      ]);

      const studs = siswaSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setStudents(studs);

      const activeCount = asesmenSnap.docs.filter(
        (d) => d.data().isActive === true
      ).length;
      const asmDict: Record<string, string> = {};
      const teacherAssessmentIds = new Set<string>();
      asesmenSnap.docs.forEach((d) => {
        const data = d.data() as any;
        teacherAssessmentIds.add(d.id);
        asmDict[d.id] =
          data.title || data.content?.judul || data.topic || "Asesmen";
      });
      setAssessmentsData(asmDict);

      const completed = respSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as any))
        .filter((r) => teacherAssessmentIds.has(r.assessmentId));
      setResponsesData(completed);

      setStats({
        siswa: studs.length,
        activeAsesmen: activeCount,
        completed: completed.length,
      });
    } catch (err) {
      console.error("Gagal memuat dashboard analitik guru:", err);
    } finally {
      setRefreshing(false);
    }
  }, [teacherUid]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  useEffect(() => {
    if (responsesData.length === 0 || Object.keys(assessmentsData).length === 0) {
      setChartData([]);
      return;
    }

    let filtered = responsesData.filter(r => r.analysis && r.analysis.rata_rata !== undefined);
    
    if (selectedStudentId !== "all") {
      filtered = filtered.filter(r => r.studentId === selectedStudentId);
    }

    // Sort by submittedAt
    filtered.sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());

    // Group by assessment if "all", or just show chronological for student
    if (selectedStudentId === "all") {
      // average per assessment
      const byAssessment: any = {};
      filtered.forEach(r => {
        if (!byAssessment[r.assessmentId]) {
          byAssessment[r.assessmentId] = { sum: 0, count: 0, k1: 0, k2: 0, k3: 0, k4: 0, title: assessmentsData[r.assessmentId] || "Asesmen" };
        }
        byAssessment[r.assessmentId].sum += r.analysis.rata_rata;
        byAssessment[r.assessmentId].k1 += r.analysis.skor_kuadran1 || 0;
        byAssessment[r.assessmentId].k2 += r.analysis.skor_kuadran2 || 0;
        byAssessment[r.assessmentId].k3 += r.analysis.skor_kuadran3 || 0;
        byAssessment[r.assessmentId].k4 += r.analysis.skor_kuadran4 || 0;
        byAssessment[r.assessmentId].count += 1;
      });

      const aggregated = Object.keys(byAssessment).map(key => ({
        name: byAssessment[key].title,
        skor: Number((byAssessment[key].sum / byAssessment[key].count).toFixed(2)),
        k1: Number((byAssessment[key].k1 / byAssessment[key].count).toFixed(2)),
        k2: Number((byAssessment[key].k2 / byAssessment[key].count).toFixed(2)),
        k3: Number((byAssessment[key].k3 / byAssessment[key].count).toFixed(2)),
        k4: Number((byAssessment[key].k4 / byAssessment[key].count).toFixed(2)),
      }));
      setChartData(aggregated);
    } else {
      // chronological for student
      const chronological = filtered.map(r => ({
        name: assessmentsData[r.assessmentId] || "Asesmen",
        skor: r.analysis.rata_rata,
        k1: r.analysis.skor_kuadran1 || 0,
        k2: r.analysis.skor_kuadran2 || 0,
        k3: r.analysis.skor_kuadran3 || 0,
        k4: r.analysis.skor_kuadran4 || 0,
        date: new Date(r.submittedAt).toLocaleDateString('id-ID')
      }));
      setChartData(chronological);
    }

  }, [selectedStudentId, responsesData, assessmentsData]);

  return (
    <GuruLayout user={user}>
      <header className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-slate-800">Dashboard Analitik</h1>
          <p className="text-sm text-slate-500 font-medium">Ringkasan aktivitas dan progres kelas Anda.</p>
        </div>
        <button
          type="button"
          onClick={loadDashboardData}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
          <span>{refreshing ? "Memuat..." : "Muat Ulang"}</span>
        </button>
      </header>
      
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex items-center gap-4">
          <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center">
            <Users size={24} />
          </div>
          <div>
            <p className="text-slate-500 text-xs font-bold uppercase tracking-wide">Total Siswa</p>
            <p className="text-3xl font-bold text-slate-800">{stats.siswa}</p>
          </div>
        </div>
        
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex items-center gap-4">
          <div className="w-14 h-14 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center">
            <FileText size={24} />
          </div>
          <div>
            <p className="text-slate-500 text-xs font-bold uppercase tracking-wide">Asesmen Aktif</p>
            <p className="text-3xl font-bold text-slate-800">{stats.activeAsesmen}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex items-center gap-4">
          <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center">
            <CheckCircle size={24} />
          </div>
          <div>
            <p className="text-slate-500 text-xs font-bold uppercase tracking-wide">Telah Mengerjakan</p>
            <p className="text-3xl font-bold text-slate-800">{stats.completed}</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 md:p-8 flex flex-col gap-6 mt-2">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center">
              <TrendingUp size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">Progres Nilai Asesmen</h2>
              <p className="text-xs text-slate-500 font-medium">Visualisasi perkembangan skor literasi</p>
            </div>
          </div>
          
          <select 
            className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-sm font-medium outline-none focus:border-indigo-500 transition-colors min-w-[200px]"
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
          >
            <option value="all">Rata-rata Seluruh Kelas</option>
            {students.map(s => (
              <option key={s.id} value={s.id}>{s.namaLengkap} ({s.nisn})</option>
            ))}
          </select>
        </div>

        <div className="h-[350px] w-full pt-4">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis 
                  dataKey="name" 
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  dy={10}
                />
                <YAxis 
                  domain={[0, 10]} 
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  dx={-10}
                />
                <Tooltip 
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)' }}
                  labelStyle={{ fontWeight: 'bold', color: '#1e293b', marginBottom: '4px' }}
                />
                <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
                <Line 
                  type="monotone" 
                  name={selectedStudentId === 'all' ? "Rata-rata Kelas" : "Skor Siswa"}
                  dataKey="skor" 
                  stroke="#4f46e5" 
                  strokeWidth={3}
                  activeDot={{ r: 6, fill: "#4f46e5", stroke: "#fff", strokeWidth: 2 }}
                  dot={{ r: 4, fill: "#4f46e5", strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400">
              <TrendingUp size={48} className="mb-4 opacity-20" />
              <p className="font-medium text-sm text-slate-500">Belum ada data nilai asesmen yang dianalisis.</p>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 md:p-8 flex flex-col gap-6 mt-6 mb-8">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center">
            <BarChart2 size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-800">Distribusi Skor per Kuadran</h2>
            <p className="text-xs text-slate-500 font-medium">Analisis kemampuan literasi spesifik</p>
          </div>
        </div>

        <div className="h-[350px] w-full pt-4">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis 
                  dataKey="name" 
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  dy={10}
                />
                <YAxis 
                  domain={[0, 10]} 
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  dx={-10}
                />
                <Tooltip 
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)' }}
                  labelStyle={{ fontWeight: 'bold', color: '#1e293b', marginBottom: '4px' }}
                  cursor={{ fill: 'rgba(226, 232, 240, 0.4)' }}
                />
                <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
                <Bar name="K1 (Literal)" dataKey="k1" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar name="K2 (Inferensi)" dataKey="k2" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar name="K3 (Struktur)" dataKey="k3" fill="#f97316" radius={[4, 4, 0, 0]} />
                <Bar name="K4 (Kosakata)" dataKey="k4" fill="#a855f7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400">
              <BarChart2 size={48} className="mb-4 opacity-20" />
              <p className="font-medium text-sm text-slate-500">Belum ada data nilai asesmen yang dianalisis.</p>
            </div>
          )}
        </div>
      </div>
    </GuruLayout>
  );
}

