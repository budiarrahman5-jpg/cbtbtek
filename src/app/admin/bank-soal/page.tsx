'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData } from '@/lib/demo-filter';
import { normalizeSoalList, normalizeBenarSalahKey, formatBobot, formatSoalHtml, getSoalBobot } from '@/lib/soal-helper';
import { Archive, Edit, Trash2, Eye, X, XCircle, CheckCircle2, Package, Download } from 'lucide-react';
import ExportSoalPdfModal from '@/components/ExportSoalPdfModal';

export default function BankSoalPage() {
  const [paket, setPaket] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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
    fetchBankSoal();
  }, []);

  const fetchBankSoal = async () => {
    setIsLoading(true);
    let { data } = await supabase.from('paket').select('*').order('created_at', { ascending: false });
    data = filterDemoData(data, 'paket');
    if (data) setPaket(data);
    setIsLoading(false);
  };

  const updateStatus = async (id: string, newStatus: string) => {
    await supabase.from('paket').update({ status: newStatus }).eq('id', id);
    fetchBankSoal();
  };

  const hapusPermanen = async (id: string) => {
    if (!confirm('Yakin ingin menghapus paket ini PERMANEN beserta strukturnya? (Soal akan tetap ada di Kelola Soal)')) return;
    await supabase.from('paket').delete().eq('id', id);
    fetchBankSoal();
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
      <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Archive className="text-blue-600" /> Bank Soal (Arsip Paket Ujian)
        </h2>
        <p className="text-gray-500 text-sm mt-1">Daftar seluruh paket ujian yang pernah dibuat beserta status pengarsipannya.</p>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="bg-gray-50 text-gray-700 border-b">
            <tr>
              <th className="p-4 font-semibold">ID Paket (UUID)</th>
              <th className="p-4 font-semibold">Nama Paket</th>
              <th className="p-4 font-semibold">Durasi</th>
              <th className="p-4 font-semibold text-center">Status / Aksi</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={4} className="p-8 text-center text-gray-500 font-bold">Memuat bank soal...</td></tr>
            ) : paket.length === 0 ? (
              <tr><td colSpan={4} className="p-8 text-center text-gray-500">Belum ada paket soal.</td></tr>
            ) : (
              paket.map(p => (
                <tr key={p.id} className="border-b hover:bg-gray-50">
                  <td className="p-4 text-xs font-mono text-gray-400">{p.id}</td>
                  <td className="p-4">
                    <p className="font-bold text-gray-800 text-base">{p.nama_paket}</p>
                    <p className="text-gray-500">{p.deskripsi}</p>
                  </td>
                  <td className="p-4 font-medium">{p.durasi_menit} Menit</td>
                  <td className="p-4 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <select 
                        value={p.status}
                        onChange={(e) => updateStatus(p.id, e.target.value)}
                        className={`border rounded p-2 text-sm font-bold outline-none cursor-pointer ${
                          p.status === 'Aktif' ? 'bg-green-100 text-green-800 border-green-300' : 
                          p.status === 'Nonaktif' ? 'bg-red-100 text-red-800 border-red-300' : 
                          'bg-gray-200 text-gray-800 border-gray-400'
                        }`}
                      >
                        <option value="Aktif">Aktif</option>
                        <option value="Nonaktif">Nonaktif</option>
                        <option value="Diarsipkan">Jadikan Arsip (Diarsipkan)</option>
                      </select>
                      <button onClick={() => openPratinjau(p)} className="text-indigo-500 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 p-2 rounded transition-colors" title="Pratinjau Soal di Paket ini">
                        <Eye size={18} />
                      </button>
                      <button onClick={() => openPdfExportForPaket(p)} className="text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 p-2 rounded transition-colors" title="Download PDF Naskah Soal">
                        <Download size={18} />
                      </button>
                      <button onClick={() => hapusPermanen(p.id)} className="text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 p-2 rounded transition-colors" title="Hapus Permanen">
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
                          const key = `opsi_${opt}` as keyof typeof soal;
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
                              let pData = Array.isArray(JSON.parse(soal.opsi_a || '[]')) ? JSON.parse(soal.opsi_a) : [];
                              let rData = Array.isArray(JSON.parse(soal.opsi_b || '[]')) ? JSON.parse(soal.opsi_b) : [];
                              let kData = Array.isArray(JSON.parse(soal.kunci || '[]')) ? JSON.parse(soal.kunci) : [];
                              
                              if (pData.length === 0) throw new Error("Fallback legacy");

                              return kData.map((k: any, idx: number) => {
                                const p = pData.find((x:any) => x.id === k.premisId);
                                const r = rData.find((x:any) => x.id === k.responsId);
                                return (
                                  <div key={idx} className="flex flex-col md:flex-row md:items-center gap-2 bg-white p-2.5 rounded-lg shadow-xs border border-blue-200 text-sm">
                                    <div className="flex-1 cbt-soal-content text-left p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-950 font-bold [&_*]:text-slate-950" dangerouslySetInnerHTML={{__html: formatSoalHtml(p?.text || '?')}} />
                                    <span className="hidden md:inline font-black text-blue-600">{'->'}</span>
                                    <div className="flex-1 cbt-soal-content text-left p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-950 font-bold [&_*]:text-slate-950" dangerouslySetInnerHTML={{__html: formatSoalHtml(r?.text || '?')}} />
                                  </div>
                                );
                              });
                            } catch (e) {
                              let pData = String(soal.opsi_a || '').split('|');
                              let rData = String(soal.opsi_b || '').split('|');
                              return pData.map((p, idx) => (
                                <div key={idx} className="flex flex-col md:flex-row md:items-center gap-2 bg-white p-2.5 rounded-lg shadow-xs border border-blue-200 text-sm">
                                  <div className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-950 font-bold">{p.trim()}</div>
                                  <span className="hidden md:inline font-black text-blue-600">{'->'}</span>
                                  <div className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-950 font-bold">{rData[idx]?.trim() || '?'}</div>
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
