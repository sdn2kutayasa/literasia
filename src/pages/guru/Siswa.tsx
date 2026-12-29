import GuruLayout from "../../components/GuruLayout";
import React, { useState, useEffect } from "react";
import { collection, query, where, getDocs, addDoc, doc, setDoc, deleteDoc, limit } from "../../lib/sheetsDb";
import { db } from "../../firebase";
import { Link } from "react-router-dom";
import * as XLSX from "xlsx";
import { Upload, Plus, Download, Trash2, IdCard } from "lucide-react";

export default function GuruSiswa({ user }: { user: any }) {
  const [siswaList, setSiswaList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [siswaToDelete, setSiswaToDelete] = useState<{id: string, name: string} | null>(null);

  const teacherUid = user?.uid || "";

  const fetchSiswa = async () => {
    if (!teacherUid) return;
    setLoading(true);
    try {
      const q = query(
        collection(db, "students"),
        where("teacherId", "==", teacherUid),
        limit(300)
      );
      const querySnapshot = await getDocs(q);
      const data = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setSiswaList(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchSiswa();
  }, [teacherUid]);

  const handleDeleteSiswa = (id: string, name: string) => {
    setSiswaToDelete({ id, name });
  };

  const confirmDeleteSiswa = async () => {
    if (!siswaToDelete) return;
    try {
      await deleteDoc(doc(db, "students", siswaToDelete.id));
      fetchSiswa();
      setSiswaToDelete(null);
    } catch (error) {
      console.error("Error deleting student:", error);
      alert("Gagal menghapus data siswa.");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: "binary" });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];
      const data = XLSX.utils.sheet_to_json(ws);
      
      let successCount = 0;
      for (const row of data as any[]) {
        if (!row.NISN) continue;
        
        const username = String(row.NISN);
        const password = `pass${String(row.NISN).substring(0, 4)}`; // Simple password generation
        
        await setDoc(doc(db, "students", username), {
          teacherId: user.uid,
          nisn: row.NISN || "",
          nis: row.NIS || "",
          namaLengkap: row["Nama Lengkap"] || "",
          namaPanggilan: row["Nama Panggilan"] || "",
          tempatLahir: row["Tempat Lahir"] || "",
          tanggalLahir: row["Tanggal Lahir"] || "",
          alamat: row.Alamat || "",
          waOrtu: row["Nomor WhatsApp Orang Tua"] || "",
          jenisKelamin: row["Jenis Kelamin"] || "",
          kelas: row.Kelas || "6",
          fase: row.Fase || "C",
          semester: row.Semester || "1",
          tahunAjaran: row["Tahun Ajaran"] || "",
          fotoProfil: "",
          username,
          password
        }, { merge: true });
        successCount++;
      }
      alert(`Berhasil mengimpor ${successCount} data siswa.`);
      fetchSiswa();
    };
    reader.readAsBinaryString(file);
  };

  const handleDownloadTemplate = () => {
    const wsData = [
      {
        NISN: "1234567890",
        NIS: "1234",
        "Nama Lengkap": "Budi Santoso",
        "Nama Panggilan": "Budi",
        "Tempat Lahir": "Jakarta",
        "Tanggal Lahir": "2010-01-01",
        "Alamat": "Jl. Mawar No. 1",
        "Nomor WhatsApp Orang Tua": "081234567890",
        "Jenis Kelamin": "Laki-laki",
        "Kelas": "6",
        "Fase": "C",
        "Semester": "1",
        "Tahun Ajaran": "2023/2024"
      }
    ];
    
    const ws = XLSX.utils.json_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Data Siswa");
    XLSX.writeFile(wb, "template_data_siswa.xlsx");
  };

  return (
    <GuruLayout user={user}>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Data Siswa</h1>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/guru/kartu-login"
            className="flex items-center space-x-2 bg-slate-900 text-white px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <IdCard size={18} />
            <span className="font-medium text-sm">Cetak Kartu Login</span>
          </Link>
          <button
            onClick={handleDownloadTemplate}
            className="flex items-center space-x-2 bg-blue-50 text-blue-700 border border-blue-200 px-4 py-2 rounded-lg hover:bg-blue-100 transition-colors"
          >
            <Download size={18} />
            <span className="font-medium text-sm">Download Template</span>
          </button>
          <label className="cursor-pointer flex items-center space-x-2 bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors">
            <Upload size={18} />
            <span className="font-medium text-sm">Import XLSX</span>
            <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleFileUpload} />
          </label>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="p-4 font-medium text-gray-600">NISN</th>
                <th className="p-4 font-medium text-gray-600">Nama Lengkap</th>
                <th className="p-4 font-medium text-gray-600">Username</th>
                <th className="p-4 font-medium text-gray-600">Password</th>
                <th className="p-4 font-medium text-gray-600 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} className="p-4 text-center text-gray-500">Memuat...</td></tr>
              ) : siswaList.length === 0 ? (
                <tr><td colSpan={5} className="p-8 text-center text-gray-500">Belum ada data siswa. Silakan import dari Excel. Template kolom: NISN, NIS, Nama Lengkap, Nama Panggilan, Tempat Lahir, Tanggal Lahir, Alamat, Nomor WhatsApp Orang Tua, Jenis Kelamin, Kelas, Fase, Semester, Tahun Ajaran</td></tr>
              ) : (
                siswaList.map((siswa, i) => (
                  <tr key={siswa.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="p-4 text-gray-900">{siswa.nisn}</td>
                    <td className="p-4 text-gray-900 font-medium">{siswa.namaLengkap}</td>
                    <td className="p-4 text-gray-500 font-mono text-sm bg-gray-50">{siswa.username}</td>
                    <td className="p-4 text-gray-500 font-mono text-sm bg-gray-50">{siswa.password}</td>
                    <td className="p-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Link
                          to={`/guru/kartu-login?studentId=${encodeURIComponent(siswa.id)}`}
                          className="text-slate-700 hover:text-blue-700 p-2 rounded-lg hover:bg-blue-50 transition-colors"
                          title="Cetak / PDF Kartu Login"
                        >
                          <IdCard size={18} />
                        </Link>
                        <button
                          onClick={() => handleDeleteSiswa(siswa.id, siswa.namaLengkap)}
                          className="text-red-600 hover:text-red-800 p-2 rounded-lg hover:bg-red-50 transition-colors"
                          title="Hapus"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      {siswaToDelete && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Hapus Data Siswa?</h3>
            <p className="text-gray-600 mb-6">
              Apakah Anda yakin ingin menghapus data siswa <span className="font-semibold">{siswaToDelete.name}</span>? Data yang sudah dihapus tidak dapat dikembalikan.
            </p>
            <div className="flex justify-end space-x-3">
              <button
                onClick={() => setSiswaToDelete(null)}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                onClick={confirmDeleteSiswa}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </GuruLayout>
  );
}
