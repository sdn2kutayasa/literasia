import SiswaLayout from "../../components/SiswaLayout";
import { useState, useEffect } from "react";
import { doc, getDoc, updateDoc } from "../../lib/sheetsDb";
import { db } from "../../firebase";

export default function SiswaBiodata({ user }: { user: any }) {
  const [biodata, setBiodata] = useState({
    hobi: "", citaCita: "", pelajaran: "", warna: "", lagu: "", olahraga: "", makanan: "", hewan: "", tempat: "",
    deskripsi1: "", deskripsi2: "", deskripsi3: "", deskripsi4: "", gayaBelajar: ""
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchBiodata = async () => {
      const docRef = doc(db, "students", user.id || user.username);
      const snap = await getDoc(docRef);
      if (snap.exists() && snap.data().biodata) {
        setBiodata({ ...biodata, ...snap.data().biodata });
      }
    };
    fetchBiodata();
  }, [user]);

  const handleChange = (k: string, v: string) => setBiodata(p => ({ ...p, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, "students", user.id || user.username), { biodata });
      alert("Biodata berhasil disimpan!");
    } catch (e) {
      alert("Gagal menyimpan biodata.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SiswaLayout user={user}>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Biodataku</h1>
      
      <div className="bg-white rounded-2xl shadow-sm border border-green-100 p-6 md:p-8 mb-6">
        <h2 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">Identitas Dasar</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-gray-700">
          <p><span className="font-medium">NISN:</span> {user.nisn}</p>
          <p><span className="font-medium">Nama Lengkap:</span> {user.namaLengkap}</p>
          <p><span className="font-medium">Kelas / Fase:</span> {user.kelas} / {user.fase}</p>
          <p><span className="font-medium">TTL:</span> {user.tempatLahir}, {user.tanggalLahir}</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-green-100 p-6 md:p-8 mb-6">
        <h2 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">Kesukaanku</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries({ hobi: "Hobi", citaCita: "Cita-cita", pelajaran: "Pelajaran Favorit", warna: "Warna Favorit", lagu: "Lagu Favorit", olahraga: "Olahraga Favorit", makanan: "Makanan Favorit", hewan: "Hewan Favorit", tempat: "Tempat Favorit" }).map(([k, label]) => (
            <div key={k}>
              <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
              <input type="text" className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-green-500" value={(biodata as any)[k]} onChange={e => handleChange(k, e.target.value)} />
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-green-100 p-6 md:p-8 mb-6">
        <h2 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">Tentang Aku</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Aku orang yang...</label>
            <input type="text" className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-green-500" value={biodata.deskripsi1} onChange={e => handleChange("deskripsi1", e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Aku bangga dengan...</label>
            <input type="text" className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-green-500" value={biodata.deskripsi2} onChange={e => handleChange("deskripsi2", e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Aku ingin menjadi lebih baik dalam...</label>
            <input type="text" className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-green-500" value={biodata.deskripsi3} onChange={e => handleChange("deskripsi3", e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Harapan saya tahun ini adalah...</label>
            <input type="text" className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:ring-2 focus:ring-green-500" value={biodata.deskripsi4} onChange={e => handleChange("deskripsi4", e.target.value)} />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-green-100 p-6 md:p-8 mb-6">
        <h2 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">Gaya Belajarku</h2>
        <div className="flex flex-col md:flex-row gap-4">
          {[
            { id: "visual", label: "Melihat", icon: "👁️" },
            { id: "auditori", label: "Mendengar", icon: "👂" },
            { id: "kinestetik", label: "Melakukan", icon: "✋" }
          ].map(opt => (
            <label key={opt.id} className={`flex-1 flex flex-col items-center justify-center p-4 border-2 rounded-xl cursor-pointer transition-colors ${biodata.gayaBelajar === opt.id ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:bg-gray-50'}`}>
              <input type="radio" name="gayaBelajar" className="hidden" checked={biodata.gayaBelajar === opt.id} onChange={() => handleChange("gayaBelajar", opt.id)} />
              <span className="text-4xl mb-2">{opt.icon}</span>
              <span className="font-medium text-gray-700">{opt.label}</span>
            </label>
          ))}
        </div>
      </div>

      <button onClick={save} disabled={saving} className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-4 rounded-xl transition-colors">
        {saving ? "Menyimpan..." : "Simpan Biodataku"}
      </button>
    </SiswaLayout>
  );
}
