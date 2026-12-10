'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData } from '@/lib/demo-filter';
import { normalizeSoalList, normalizeBenarSalahKey, formatBobot, formatSoalHtml, getSoalBobot } from '@/lib/soal-helper';
import {
  DEFAULT_JENIS_UJIAN,
  fetchPaketMetaAndJenis,
  saveJenisUjianList,
  savePaketMetaConfig,
  type PaketMetaMap,
} from '@/lib/paket-meta';
import { Package, Plus, Save, Trash2, Eye, X, XCircle, CheckCircle2, Edit2, Download, Check, Users } from 'lucide-react';
import ExportSoalPdfModal from '@/components/ExportSoalPdfModal';

export default function KelolaPaketPage() {
  const [paket, setPaket] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  // Form states
  const [showForm, setShowForm] = useState(false);
  const [namaPaket, setNamaPaket] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [durasi, setDurasi] = useState(60);
  const [token, setToken] = useState('');
  const [jenisUjianBaru, setJenisUjianBaru] = useState('');
  const [kelasTargetBaru, setKelasTargetBaru] = useState<string[]>([]);

  // Kelola Jenis Ujian & Target Kelas Metadata
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [jenisUjianList, setJenisUjianList] = useState<string[]>([...DEFAULT_JENIS_UJIAN]);
  const [paketMetaMap, setPaketMetaMap] = useState<PaketMetaMap>({});
  const [showJenisPanel, setShowJenisPanel] = useState(false);
  const [inputJenisBaru, setInputJenisBaru] = useState('');
  const [filterJenis, setFilterJenis] = useState('ALL');

  // Edit states
  const [editPaketData, setEditPaketData] = useState<any>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Pratinjau states
  const [previewPaket, setPreviewPaket] = useState<any>(null);
  const [previewSoal, setPreviewSoal] = useState<any[]>([]);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Download PDF states
  const [pdfModal, setPdfModal] = useState<{
    isOpen: boolean;
    paket: any | null;
    soalList: any[];
    isLoading: boolean;
  }>({
    isOpen: false,
    paket: null,
    soalList: [],
    isLoading: false,
  });

  const openPdfExportForPaket = async (p: any, preloadedSoal?: any[]) => {
    if (Array.isArray(preloadedSoal)) {
      setPdfModal({
        isOpen: true,
        paket: p,
        soalList: preloadedSoal,
        isLoading: false,
      });
      return;
    }

    setPdfModal({ isOpen: true, paket: p, soalList: [], isLoading: true });
    try {
      const { data } = await supabase
        .from('paket_soal')
        .select('soal(*)')
        .eq('paket_id', p.id);

      const loaded = data
        ? normalizeSoalList(data.map((d: any) => d.soal).filter(Boolean))
        : [];
      setPdfModal((prev) => ({ ...prev, soalList: loaded, isLoading: false }));
    } catch (err) {
      console.error('Gagal mengambil soal untuk PDF:', err);
      setPdfModal((prev) => ({ ...prev, isLoading: false }));
    }
  };

  useEffect(() => {
    fetchPaket();
    const savedUser = localStorage.getItem('cbt_user');
    if (savedUser) {
      const user = JSON.parse(savedUser);
      setIsDemo(user?.username?.startsWith('demo_admin_'));
    }
  }, []);

  const fetchPaket = async () => {
    setIsLoading(true);
    const [{ data: rawPaket }, { data: rawKelas }, { jenisList, metaMap }] = await Promise.all([
      supabase.from('paket').select('*').neq('status', 'Diarsipkan').order('created_at', { ascending: false }),
      supabase.from('kelas').select('id, nama_kelas').order('nama_kelas', { ascending: true }),
      fetchPaketMetaAndJenis(),
    ]);

    const cleanPaket = filterDemoData(rawPaket, 'paket');
    const cleanKelas = filterDemoData(rawKelas, 'kelas');
    if (cleanPaket) setPaket(cleanPaket);
    if (cleanKelas) setKelasList(cleanKelas);
    setJenisUjianList(jenisList);
    setPaketMetaMap(metaMap);
    setIsLoading(false);
  };

  const tambahJenisUjian = async () => {
    if (isDemo) {
      alert('Fitur ini dinonaktifkan untuk Akun Demo.');
      return;
    }
    const clean = inputJenisBaru.trim();
    if (!clean) return;
    if (jenisUjianList.some((j) => j.toLowerCase() === clean.toLowerCase())) {
      alert(`Jenis ujian "${clean}" sudah ada!`);
      return;
    }
    const next = [...jenisUjianList, clean];
    const { error } = await saveJenisUjianList(next);
    if (error) {
      alert('Gagal menambahkan jenis ujian: ' + error.message);
    } else {
      setJenisUjianList(next);
      setInputJenisBaru('');
    }
  };

  const hapusJenisUjian = async (target: string) => {
    if (isDemo) return;
    if (!confirm(`Hapus jenis ujian "${target}" dari daftar?`)) return;
    const next = jenisUjianList.filter((j) => j !== target);
    const { error } = await saveJenisUjianList(next);
    if (error) {
      alert('Gagal menghapus jenis ujian.');
    } else {
      setJenisUjianList(next.length > 0 ? next : [...DEFAULT_JENIS_UJIAN]);
      if (filterJenis === target) setFilterJenis('ALL');
    }
  };

  const toggleKelasTargetBaru = (kelasId: string) => {
    setKelasTargetBaru((prev) =>
      prev.includes(kelasId) ? prev.filter((id) => id !== kelasId) : [...prev, kelasId]
    );
  };

  const toggleEditKelasTarget = (kelasId: string) => {
    if (!editPaketData) return;
    const current: string[] = Array.isArray(editPaketData.kelas_ids) ? editPaketData.kelas_ids : [];
    const next = current.includes(kelasId)
      ? current.filter((id) => id !== kelasId)
      : [...current, kelasId];
    setEditPaketData({ ...editPaketData, kelas_ids: next });
  };

  const simpanPaketBaru = async () => {
    if (isDemo) {
      alert('Fitur ini dinonaktifkan untuk Akun Demo.');
      return;
    }
    if (!namaPaket || !token) {
      alert('Nama Paket dan Token wajib diisi!');
      return;
    }
    const { data: inserted, error } = await supabase
      .from('paket')
      .insert({
        nama_paket: namaPaket,
        deskripsi,
        durasi_menit: durasi,
        token: token.toUpperCase(),
        status: 'Aktif'
      })
      .select('id')
      .single();
    
    if (error) {
      alert('Gagal: ' + error.message);
      console.error(error);
    } else {
      if (inserted?.id) {
        const nextMeta: PaketMetaMap = {
          ...paketMetaMap,
          [inserted.id]: {
            jenis_ujian: jenisUjianBaru || '',
            kelas_ids: kelasTargetBaru,
          },
        };
        await savePaketMetaConfig(nextMeta);
        setPaketMetaMap(nextMeta);
      }
      setShowForm(false);
      setNamaPaket(''); setDeskripsi(''); setDurasi(60); setToken('');
      setJenisUjianBaru(''); setKelasTargetBaru([]);
      fetchPaket();
    }
  };

  const updateStatus = async (id: string, newStatus: string) => {
    await supabase.from('paket').update({ status: newStatus }).eq('id', id);
    fetchPaket();
  };

  const updateToken = async (id: string, newToken: string) => {
    if (isDemo) {
      alert('Akun Demo tidak bisa mengubah token ujian.');
      return;
    }
    await supabase.from('paket').update({ token: newToken.toUpperCase() }).eq('id', id);
    fetchPaket();
  };

  const hapusPaket = async (id: string) => {
    if (isDemo) {
      alert('Akun Demo tidak bisa mengarsipkan paket ujian.');
      return;
    }
    if (!confirm('Yakin ingin memindahkan paket ini ke menu Bank Soal (Arsip)?')) return;
    await supabase.from('paket').update({ status: 'Diarsipkan' }).eq('id', id);
    fetchPaket();
  };

  const simpanEditPaket = async () => {
    if (isDemo) {
      alert('Akun Demo tidak bisa mengubah paket.');
      return;
    }
    if (!editPaketData?.nama_paket?.trim()) {
      alert('Nama Paket tidak boleh kosong!');
      return;
    }
    setIsSavingEdit(true);
    const { error } = await supabase.from('paket').update({
      nama_paket: editPaketData.nama_paket.trim(),
      deskripsi: editPaketData.deskripsi || '',
      durasi_menit: Number(editPaketData.durasi_menit) || 60,
      token: (editPaketData.token || '').toUpperCase()
    }).eq('id', editPaketData.id);

    if (!error) {
      const nextMeta: PaketMetaMap = {
        ...paketMetaMap,
        [editPaketData.id]: {
          jenis_ujian: editPaketData.jenis_ujian || '',
          kelas_ids: Array.isArray(editPaketData.kelas_ids) ? editPaketData.kelas_ids : [],
        },
      };
      await savePaketMetaConfig(nextMeta);
      setPaketMetaMap(nextMeta);
    }

    setIsSavingEdit(false);
    if (error) {
      alert('Gagal mengedit paket: ' + error.message);
    } else {
      alert('Nama paket dan detail berhasil diperbarui!');
      setEditPaketData(null);
      fetchPaket();
    }
  };

  const openPratinjau = async (p: any) => {
    setPreviewPaket(p);
    setIsPreviewLoading(true);
    const { data } = await supabase.from('paket_soal').select('soal(*)').eq('paket_id', p.id).order('created_at', { ascending: true });
    setPreviewSoal(data ? normalizeSoalList(data.map((r: any) => r.soal)) : []);
    setIsPreviewLoading(false);
  };

  return (
    <div className="space-y-6">
      {isDemo && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-r-lg shadow-sm mb-6 flex items-start gap-3">
          <div className="bg-red-100 p-2 rounded-full mt-0.5 text-red-600">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
          </div>
          <div>
            <h3 className="text-red-800 font-bold text-sm">Mode Akun Demo</h3>
            <p className="text-red-600 text-xs mt-1">Akun Anda adalah akun demo. Anda tidak diizinkan untuk menambah atau mengedit paket ujian. Fitur aksi disembunyikan.</p>
          </div>
        </div>
      )}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 bg-white p-4 rounded-lg shadow-sm border border-gray-200">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Package className="text-blue-600" /> Daftar Paket Soal
        </h2>
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <select
            value={filterJenis}
            onChange={(e) => setFilterJenis(e.target.value)}
            className="border border-gray-300 rounded-md px-3 py-2 text-xs font-bold text-gray-700 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Semua Jenis Ujian</option>
            {jenisUjianList.map((j) => (
              <option key={j} value={j}>{j}</option>
            ))}
            <option value="UNSET">Belum Diatur Jenisnya</option>
          </select>

          {!isDemo && (
            <>
              <button
                type="button"
                onClick={() => setShowJenisPanel(!showJenisPanel)}
                className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3.5 py-2 rounded-md font-bold text-xs flex items-center gap-1.5 transition"
              >
                Kelola Jenis Ujian
              </button>
              <button 
                onClick={() => setShowForm(!showForm)}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-md font-bold text-sm flex items-center gap-2 transition"
              >
                <Plus size={18} /> Buat Paket Baru
              </button>
            </>
          )}
        </div>
      </div>

      {/* PANEL KELOLA JENIS UJIAN */}
      {showJenisPanel && !isDemo && (
        <div className="bg-indigo-50/70 p-5 rounded-xl border border-indigo-200 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-extrabold text-sm text-indigo-950">Kelola Jenis / Kategori Ujian</h3>
              <p className="text-xs text-slate-600">Tambahkan kategori seperti Ulangan Harian, ASTS, ASAS, Tryout, Remedial, dll. untuk memudahkan penyortiran di Kelola Paket &amp; Statistik.</p>
            </div>
            <button onClick={() => setShowJenisPanel(false)} className="p-1 text-slate-400 hover:text-slate-700">
              <X size={18} />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={inputJenisBaru}
              onChange={(e) => setInputJenisBaru(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') tambahJenisUjian(); }}
              placeholder="Ketik jenis ujian baru (misal: Tryout / US / Remedial)..."
              className="flex-1 border-2 border-indigo-200 bg-white px-3 py-2 rounded-lg text-xs font-bold outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={tambahJenisUjian}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus size={15} /> Tambah Jenis
            </button>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {jenisUjianList.map((j) => (
              <span key={j} className="inline-flex items-center gap-1.5 bg-white border border-indigo-200 text-indigo-800 px-3 py-1 rounded-full text-xs font-bold shadow-2xs">
                <span>{j}</span>
                <button
                  type="button"
                  onClick={() => hapusJenisUjian(j)}
                  className="text-slate-400 hover:text-rose-600 transition"
                  title={`Hapus "${j}"`}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {showForm && (
        <div className="bg-white p-6 rounded-lg shadow-sm border-t-4 border-green-500 space-y-4">
          <h3 className="font-bold">Form Paket Baru</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Nama Paket</label>
              <input type="text" value={namaPaket} onChange={e=>setNamaPaket(e.target.value)} className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Contoh: Matematika Kelas VII" />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Token Ujian</label>
              <input type="text" value={token} onChange={e=>setToken(e.target.value.toUpperCase())} className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none uppercase font-bold text-blue-800" placeholder="TOKEN" />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Jenis / Kategori Ujian</label>
              <select
                value={jenisUjianBaru}
                onChange={(e) => setJenisUjianBaru(e.target.value)}
                className="w-full border p-2 rounded bg-white font-semibold text-gray-700 focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="">-- Pilih Jenis Ujian (Opsional) --</option>
                {jenisUjianList.map((j) => (
                  <option key={j} value={j}>{j}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Durasi (Menit)</label>
              <input type="number" value={durasi} onChange={e=>setDurasi(Number(e.target.value))} className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" min="10" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-bold text-gray-700 mb-1">Deskripsi (Opsional)</label>
              <input type="text" value={deskripsi} onChange={e=>setDeskripsi(e.target.value)} className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Deskripsi Singkat" />
            </div>
          </div>

          {/* Pilihan Target Kelas Paket */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Users size={14} className="text-indigo-600" /> Target Kelas yang Dapat Melihat Paket Ini
              </label>
              <button
                type="button"
                onClick={() => setKelasTargetBaru([])}
                className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition ${
                  kelasTargetBaru.length === 0
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Semua Kelas {kelasTargetBaru.length === 0 ? '✓' : ''}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {kelasList.map((k) => {
                const active = kelasTargetBaru.includes(k.id);
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => toggleKelasTargetBaru(k.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1 cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    {active && <Check size={12} />}
                    <span>{k.nama_kelas}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              {kelasTargetBaru.length === 0
                ? 'Saat ini diatur untuk SEMUA KELAS. Klik satu atau beberapa kelas di atas jika paket hanya untuk kelas tertentu.'
                : `Paket hanya akan muncul di halaman token siswa kelas terpilih (${kelasTargetBaru.length} kelas).`}
            </p>
          </div>

          <button onClick={simpanPaketBaru} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2 rounded flex items-center gap-2">
            <Save size={18} /> Simpan Paket
          </button>
        </div>
      )}

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead className="bg-gray-50 text-gray-700 border-b">
            <tr>
              <th className="p-4 font-semibold">Nama Paket</th>
              <th className="p-4 font-semibold">Durasi</th>
              <th className="p-4 font-semibold">Token</th>
              <th className="p-4 font-semibold text-center">Status</th>
              <th className="p-4 font-semibold text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="p-8 text-center text-gray-500 font-bold">Memuat data...</td></tr>
            ) : paket.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-gray-500">Belum ada paket soal.</td></tr>
            ) : (
              paket
                .filter((p) => {
                  const jenis = paketMetaMap[p.id]?.jenis_ujian || '';
                  if (filterJenis === 'ALL') return true;
                  if (filterJenis === 'UNSET') return !jenis;
                  return jenis === filterJenis;
                })
                .map(p => {
                  const meta = paketMetaMap[p.id] || {};
                  const jenisLabel = meta.jenis_ujian || '';
                  const targetIds = Array.isArray(meta.kelas_ids) ? meta.kelas_ids : [];
                  const targetNames = targetIds
                    .map((id) => kelasList.find((k) => k.id === id)?.nama_kelas)
                    .filter(Boolean);

                  return (
                <tr key={p.id} className="border-b hover:bg-blue-50">
                  <td className="p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-bold text-gray-800">{p.nama_paket}</p>
                      {jenisLabel && (
                        <span className="bg-purple-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase">
                          {jenisLabel}
                        </span>
                      )}
                    </div>
                    {p.deskripsi && <p className="text-xs text-gray-500 mt-0.5">{p.deskripsi}</p>}
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {targetNames.length === 0 ? (
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[10px] font-bold">
                          Semua Kelas
                        </span>
                      ) : (
                        targetNames.map((nm) => (
                          <span key={nm} className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded text-[10px] font-bold">
                            {nm}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="p-4 font-medium">{p.durasi_menit} Menit</td>
                  <td className="p-4">
                    <input 
                      type="text" 
                      defaultValue={p.token} 
                      readOnly={isDemo}
                      onBlur={(e) => updateToken(p.id, e.target.value)}
                      className="border rounded p-1 w-24 text-center font-bold uppercase focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-100 disabled:text-gray-500"
                      title={isDemo ? "Akun demo tidak bisa mengubah token" : "Ubah Token"}
                    />
                  </td>
                  <td className="p-4 text-center">
                    <select 
                      value={p.status}
                      onChange={(e) => updateStatus(p.id, e.target.value)}
                      className={`border rounded p-1 text-sm font-bold outline-none ${
                        p.status === 'Aktif' ? 'bg-green-100 text-green-800 border-green-300' : 
                        p.status === 'Nonaktif' ? 'bg-red-100 text-red-800 border-red-300' : 
                        'bg-gray-100 text-gray-800 border-gray-300'
                      }`}
                    >
                      <option value="Aktif">Aktif</option>
                      <option value="Nonaktif">Nonaktif</option>
                      <option value="Diarsipkan">Diarsipkan</option>
                    </select>
                  </td>
                  <td className="p-4 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <button
                        onClick={() =>
                          setEditPaketData({
                            ...p,
                            jenis_ujian: meta.jenis_ujian || '',
                            kelas_ids: targetIds,
                          })
                        }
                        className="text-amber-600 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 p-2 rounded transition-colors"
                        title="Ubah Nama Paket, Jenis Ujian & Target Kelas"
                      >
                        <Edit2 size={18} />
                      </button>
                      <button onClick={() => openPratinjau(p)} className="text-indigo-500 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 p-2 rounded transition-colors" title="Pratinjau Soal">
                        <Eye size={18} />
                      </button>
                      <button onClick={() => openPdfExportForPaket(p)} className="text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 p-2 rounded transition-colors" title="Download PDF Naskah Soal">
                        <Download size={18} />
                      </button>
                      <button onClick={() => hapusPaket(p.id)} className="text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 p-2 rounded transition-colors" title="Pindahkan ke Bank Soal (Arsip)">
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
                  );
                })
            )}
          </tbody>
        </table>
      </div>

      {/* MODAL PRATINJAU SOAL */}
      {previewPaket && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-50 w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
            {/* Header Modal */}
            <div className="bg-white border-b border-slate-200 p-5 flex justify-between items-center sticky top-0 z-10">
              <div>
                <h2 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
                  <Eye className="text-indigo-600" /> Pratinjau Soal: {previewPaket.nama_paket}
                </h2>
                <p className="text-sm font-medium text-slate-500 mt-1">
                  Total Soal: {previewSoal.length} | Token: <span className="uppercase font-bold text-indigo-600">{previewPaket.token}</span>
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                {!isPreviewLoading && previewSoal.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openPdfExportForPaket(previewPaket, previewSoal)}
                    className="bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                    title="Download PDF Naskah Soal (dengan / tanpa kunci jawaban)"
                  >
                    <Download size={15} />
                    <span>Download PDF</span>
                  </button>
                )}
                <button 
                  onClick={() => { setPreviewPaket(null); setPreviewSoal([]); }}
                  className="p-2 bg-slate-100 hover:bg-red-100 text-slate-500 hover:text-red-600 rounded-full transition-colors"
                >
                  <X size={24} />
                </button>
              </div>
            </div>

            {/* Konten Soal */}
            <div className="flex-1 overflow-y-auto p-6 space-y-8 custom-scrollbar">
              {isPreviewLoading ? (
                <div className="flex flex-col items-center justify-center h-40">
                  <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                  <p className="mt-4 font-bold text-slate-500 animate-pulse">Memuat Soal...</p>
                </div>
              ) : previewSoal.length === 0 ? (
                <div className="text-center py-10 bg-white rounded-xl border border-dashed border-slate-300">
                  <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">Belum ada soal untuk paket ini.</p>
                </div>
              ) : (
                previewSoal.map((soal, index) => (
                  <div key={soal.id} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm relative">
                    <div className="absolute -top-3 -left-3 w-8 h-8 bg-indigo-600 text-white font-black rounded-lg flex items-center justify-center shadow-lg shadow-indigo-600/30">
                      {index + 1}
                    </div>
                    
                    <div className="flex justify-between items-start mb-4 ml-6">
                      <span className="bg-slate-100 text-slate-600 text-xs px-2.5 py-1 rounded font-bold border border-slate-200">
                        {soal.tipe}
                      </span>
                      <span className="text-xs font-bold text-slate-400">
                        Bobot: <span className="text-indigo-600">{formatBobot(getSoalBobot(soal))}</span>
                      </span>
                    </div>

                    <div 
                      className="cbt-soal-content text-left prose prose-slate max-w-none mb-6 font-medium text-slate-800"
                      dangerouslySetInnerHTML={{ __html: formatSoalHtml(soal.pertanyaan) }}
                    />

                    {/* Render Opsi untuk PG & PG Kompleks */}
                    {(soal.tipe === 'PG' || soal.tipe === 'PG Kompleks') && (
                      <div className="space-y-3 mt-4 ml-2">
                        {['a', 'b', 'c', 'd', 'e'].map(opt => {
                          const key = `opsi_${opt}`;
                          const text = soal[key];
                          if (!text || text === '<p><br></p>') return null;
                          
                          // Cek apakah opsi ini adalah kunci jawaban
                          let isKey = false;
                          if (soal.tipe === 'PG Kompleks') {
                            const keys = (soal.kunci || '').split(',').map((k: string) => k.trim().toUpperCase());
                            isKey = keys.includes(opt.toUpperCase());
                          } else {
                            isKey = (soal.kunci || '').trim().toUpperCase() === opt.toUpperCase();
                          }

                          return (
                            <div key={opt} className={`flex items-start gap-3 p-3 rounded-lg border-2 transition-colors ${isKey ? 'bg-emerald-50 border-emerald-500' : 'bg-slate-50 border-slate-100'}`}>
                              <div className={`mt-0.5 w-6 h-6 rounded flex items-center justify-center font-bold text-xs shrink-0 ${isKey ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                                {opt.toUpperCase()}
                              </div>
                              <div className="flex-1 min-w-0 overflow-hidden">
                                <div dangerouslySetInnerHTML={{ __html: formatSoalHtml(text) }} className={`cbt-soal-content text-left prose prose-sm max-w-none ${isKey ? 'text-emerald-900 font-medium' : 'text-slate-700'}`} />
                              </div>
                              {isKey && <CheckCircle2 className="text-emerald-500 shrink-0" size={20} />}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Render Opsi untuk Benar / Salah */}
                    {soal.tipe === 'Benar/Salah' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 ml-2">
                        {(['BENAR', 'SALAH'] as const).map(val => {
                          const isKey = normalizeBenarSalahKey(soal.kunci) === val;
                          return (
                            <div
                              key={val}
                              className={`flex items-center justify-between p-3.5 rounded-xl border-2 font-bold ${
                                isKey
                                  ? val === 'BENAR'
                                    ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                                    : 'bg-rose-50 border-rose-500 text-rose-900'
                                  : 'bg-slate-50 border-slate-100 text-slate-600'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                {val === 'BENAR' ? <CheckCircle2 size={18} className={isKey ? 'text-emerald-600' : 'text-slate-400'} /> : <XCircle size={18} className={isKey ? 'text-rose-600' : 'text-slate-400'} />}
                                {val === 'BENAR' ? 'Benar' : 'Salah'}
                              </span>
                              {isKey && <CheckCircle2 className="text-emerald-500 shrink-0" size={20} />}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Tampilkan Kunci untuk Essay & Isian Singkat */}
                    {(soal.tipe === 'Essay' || soal.tipe === 'Isian') && (
                      <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-lg">
                        <p className="text-xs font-bold text-amber-700 uppercase mb-1">Kunci Jawaban:</p>
                        <p className="font-medium text-amber-900">{soal.kunci || '-'}</p>
                      </div>
                    )}

                    {/* Tampilkan Kunci untuk Menjodohkan */}
                    {soal.tipe === 'Menjodohkan' && (
                      <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                        <p className="text-xs font-bold text-blue-700 uppercase mb-2">Pasangan Benar:</p>
                        <div className="space-y-2">
                          {(() => {
                            try {
                              // Coba mode JSON
                              let pData = Array.isArray(JSON.parse(soal.opsi_a || '[]')) ? JSON.parse(soal.opsi_a) : [];
                              let rData = Array.isArray(JSON.parse(soal.opsi_b || '[]')) ? JSON.parse(soal.opsi_b) : [];
                              let kData = Array.isArray(JSON.parse(soal.kunci || '[]')) ? JSON.parse(soal.kunci) : [];
                              
                              if (pData.length === 0) throw new Error("Fallback legacy");

                              return kData.map((k: any, idx: number) => {
                                const p = pData.find((x:any) => x.id === k.premisId);
                                const r = rData.find((x:any) => x.id === k.responsId);
                                return (
                                  <div key={idx} className="flex flex-col md:flex-row md:items-center gap-2 bg-white p-2 rounded shadow-sm border border-blue-100 text-sm">
                                    <div className="flex-1 cbt-soal-content text-left p-2 bg-slate-50 rounded" dangerouslySetInnerHTML={{__html: formatSoalHtml(p?.text || '?')}} />
                                    <span className="hidden md:inline font-bold text-blue-400">{'->'}</span>
                                    <div className="flex-1 cbt-soal-content text-left p-2 bg-slate-50 rounded" dangerouslySetInnerHTML={{__html: formatSoalHtml(r?.text || '?')}} />
                                  </div>
                                );
                              });
                            } catch (e) {
                              // Legacy string mode
                              let pData = String(soal.opsi_a || '').split('|');
                              let rData = String(soal.opsi_b || '').split('|');
                              return pData.map((p, idx) => (
                                <div key={idx} className="flex flex-col md:flex-row md:items-center gap-2 bg-white p-2 rounded shadow-sm border border-blue-100 text-sm">
                                  <div className="flex-1 p-2 bg-slate-50 rounded">{p.trim()}</div>
                                  <span className="hidden md:inline font-bold text-blue-400">{'->'}</span>
                                  <div className="flex-1 p-2 bg-slate-50 rounded">{rData[idx]?.trim() || '?'}</div>
                                </div>
                              ));
                            }
                          })()}
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDIT DETAIL / NAMA PAKET */}
      {editPaketData && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-200">
            <div className="bg-slate-50 border-b border-slate-200 p-5 flex justify-between items-center">
              <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                <Edit2 size={20} className="text-amber-600" /> Edit Detail Paket Ujian
              </h3>
              <button 
                onClick={() => setEditPaketData(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Nama Paket Ujian <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  value={editPaketData.nama_paket} 
                  onChange={e => setEditPaketData({ ...editPaketData, nama_paket: e.target.value })}
                  className="w-full border-2 border-slate-200 p-3 rounded-xl focus:border-indigo-500 outline-none font-bold text-slate-800 text-sm"
                  placeholder="Contoh: Penilaian Akhir Semester (PAS)"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Jenis / Kategori Ujian
                </label>
                <select
                  value={editPaketData.jenis_ujian || ''}
                  onChange={(e) => setEditPaketData({ ...editPaketData, jenis_ujian: e.target.value })}
                  className="w-full border-2 border-slate-200 p-2.5 rounded-xl bg-white focus:border-indigo-500 outline-none font-bold text-slate-800 text-sm"
                >
                  <option value="">-- Belum Diatur / Umum --</option>
                  {jenisUjianList.map((j) => (
                    <option key={j} value={j}>{j}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                    Token Ujian
                  </label>
                  <input 
                    type="text" 
                    value={editPaketData.token} 
                    onChange={e => setEditPaketData({ ...editPaketData, token: e.target.value.toUpperCase() })}
                    className="w-full border-2 border-slate-200 p-3 rounded-xl focus:border-indigo-500 outline-none font-bold text-indigo-700 uppercase text-sm"
                    placeholder="TOKEN"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                    Durasi (Menit)
                  </label>
                  <input 
                    type="number" 
                    value={editPaketData.durasi_menit} 
                    onChange={e => setEditPaketData({ ...editPaketData, durasi_menit: e.target.value })}
                    min="1"
                    className="w-full border-2 border-slate-200 p-3 rounded-xl focus:border-indigo-500 outline-none font-bold text-slate-800 text-sm"
                  />
                </div>
              </div>

              {/* Pilihan Target Kelas pada Edit Paket */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                    Muncul Untuk Kelas
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditPaketData({ ...editPaketData, kelas_ids: [] })}
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border transition ${
                      !editPaketData.kelas_ids || editPaketData.kelas_ids.length === 0
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    Semua Kelas {!editPaketData.kelas_ids || editPaketData.kelas_ids.length === 0 ? '✓' : ''}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {kelasList.map((k) => {
                    const active = Array.isArray(editPaketData.kelas_ids) && editPaketData.kelas_ids.includes(k.id);
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => toggleEditKelasTarget(k.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition flex items-center gap-1 cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        {active && <Check size={12} />}
                        <span>{k.nama_kelas}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Deskripsi / Catatan (Opsional)
                </label>
                <textarea 
                  value={editPaketData.deskripsi || ''} 
                  onChange={e => setEditPaketData({ ...editPaketData, deskripsi: e.target.value })}
                  rows={2}
                  className="w-full border-2 border-slate-200 p-3 rounded-xl focus:border-indigo-500 outline-none text-slate-700 text-xs resize-none"
                  placeholder="Deskripsi singkat paket ujian..."
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button 
                type="button"
                onClick={() => setEditPaketData(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-xs text-slate-600 hover:bg-slate-100 transition"
              >
                Batal
              </button>
              <button 
                type="button"
                onClick={simpanEditPaket}
                disabled={isSavingEdit}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 font-bold text-xs text-white shadow-md flex items-center gap-2 transition active:scale-95 disabled:opacity-50"
              >
                <Save size={16} /> {isSavingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DOWNLOAD PDF SOAL */}
      <ExportSoalPdfModal
        isOpen={pdfModal.isOpen}
        onClose={() => setPdfModal((prev) => ({ ...prev, isOpen: false }))}
        namaPaket={pdfModal.paket?.nama_paket || 'Naskah Soal'}
        deskripsiPaket={pdfModal.paket?.deskripsi || ''}
        durasiMenit={pdfModal.paket?.durasi_menit}
        soalList={pdfModal.soalList}
        isLoadingSoal={pdfModal.isLoading}
      />
    </div>
  );
}
