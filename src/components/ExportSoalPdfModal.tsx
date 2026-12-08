'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { printSoalToPdf, type KunciPdfMode } from '@/lib/soal-pdf';
import { Download, Printer, X, CheckCircle2, FileText } from 'lucide-react';
import clsx from 'clsx';
import 'katex/dist/katex.min.css';

interface ExportSoalPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  namaPaket: string;
  deskripsiPaket?: string;
  durasiMenit?: number;
  soalList: any[];
  isLoadingSoal?: boolean;
}

export default function ExportSoalPdfModal({
  isOpen,
  onClose,
  namaPaket,
  deskripsiPaket,
  durasiMenit,
  soalList,
  isLoadingSoal = false,
}: ExportSoalPdfModalProps) {
  const [kunciMode, setKunciMode] = useState<KunciPdfMode>('tanpa_kunci');
  const [tampilkanKop, setTampilkanKop] = useState(true);
  const [tampilkanTipeBobot, setTampilkanTipeBobot] = useState(false);
  const [ukuranKertas, setUkuranKertas] = useState<'A4' | 'F4'>('A4');
  const [isExporting, setIsExporting] = useState(false);
  const [appName, setAppName] = useState('CBT B-TEK');
  const [appLogo, setAppLogo] = useState('/logo.png');

  useEffect(() => {
    if (!isOpen) return;
    const cachedName = localStorage.getItem('cbt_app_name');
    const cachedLogo = localStorage.getItem('cbt_app_logo');
    if (cachedName) setAppName(cachedName);
    if (cachedLogo) setAppLogo(cachedLogo);

    supabase
      .from('pengaturan')
      .select('kunci, nilai')
      .in('kunci', ['nama_aplikasi', 'logo_aplikasi'])
      .then(({ data }) => {
        if (!data) return;
        const nameItem = data.find((d: any) => d.kunci === 'nama_aplikasi');
        const logoItem = data.find((d: any) => d.kunci === 'logo_aplikasi');
        if (nameItem?.nilai) setAppName(nameItem.nilai);
        if (logoItem?.nilai) setAppLogo(logoItem.nilai);
      });
  }, [isOpen]);

  if (!isOpen) return null;

  const handleExport = async () => {
    if (soalList.length === 0) {
      alert('Belum ada soal yang tersedia untuk diunduh ke PDF.');
      return;
    }
    setIsExporting(true);
    try {
      await printSoalToPdf({
        namaPaket,
        deskripsiPaket,
        durasiMenit,
        soalList,
        kunciMode,
        tampilkanKop,
        tampilkanTipeBobot,
        ukuranKertas,
        namaAplikasi: appName,
        logoUrl: appLogo,
      });
    } catch (err: any) {
      console.error('Gagal export PDF soal:', err);
      alert('Gagal membuat PDF soal: ' + (err?.message || 'Silakan coba lagi.'));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-rose-600 via-red-600 to-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-white/15 rounded-xl shrink-0">
              <FileText size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-base leading-tight truncate">
                Download PDF Naskah Soal
              </h3>
              <p className="text-[11px] text-rose-100 font-medium truncate">
                {namaPaket} ({isLoadingSoal ? 'Memuat...' : `${soalList.length} Soal`})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {isLoadingSoal ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-xs font-bold text-slate-500 animate-pulse">
                Mengambil seluruh soal &amp; gambar dari paket...
              </p>
            </div>
          ) : (
            <>
              {/* Pilihan Kunci Jawaban */}
              <div className="space-y-2.5">
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Opsi Kunci Jawaban
                </label>

                <button
                  type="button"
                  onClick={() => setKunciMode('tanpa_kunci')}
                  className={clsx(
                    'w-full text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer',
                    kunciMode === 'tanpa_kunci'
                      ? 'border-indigo-600 bg-indigo-50/70 shadow-2xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  )}
                >
                  <div
                    className={clsx(
                      'w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5',
                      kunciMode === 'tanpa_kunci'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300'
                    )}
                  >
                    {kunciMode === 'tanpa_kunci' && <CheckCircle2 size={13} />}
                  </div>
                  <div>
                    <div className="font-extrabold text-sm text-slate-800">
                      Tanpa Kunci Jawaban (Naskah Siswa)
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Soal dan pilihan jawaban polos rapi, dilengkapi kolom Nama &amp; Kelas untuk dibagikan ke siswa.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setKunciMode('dengan_kunci')}
                  className={clsx(
                    'w-full text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer',
                    kunciMode === 'dengan_kunci'
                      ? 'border-emerald-600 bg-emerald-50/70 shadow-2xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  )}
                >
                  <div
                    className={clsx(
                      'w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5',
                      kunciMode === 'dengan_kunci'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300'
                    )}
                  >
                    {kunciMode === 'dengan_kunci' && <CheckCircle2 size={13} />}
                  </div>
                  <div>
                    <div className="font-extrabold text-sm text-slate-800">
                      Sertakan Kunci Jawaban di Setiap Soal
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Opsi benar ditandai hijau &amp; badge <strong>KUNCI</strong> langsung di tiap butir soal (PG, Benar/Salah, Menjodohkan, Essay/Isian).
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setKunciMode('lampiran_akhir')}
                  className={clsx(
                    'w-full text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer',
                    kunciMode === 'lampiran_akhir'
                      ? 'border-purple-600 bg-purple-50/70 shadow-2xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  )}
                >
                  <div
                    className={clsx(
                      'w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5',
                      kunciMode === 'lampiran_akhir'
                        ? 'border-purple-600 bg-purple-600 text-white'
                        : 'border-slate-300'
                    )}
                  >
                    {kunciMode === 'lampiran_akhir' && <CheckCircle2 size={13} />}
                  </div>
                  <div>
                    <div className="font-extrabold text-sm text-slate-800">
                      Kunci Jawaban di Halaman Terpisah (Lampiran Akhir)
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Naskah soal bersih di depan, lalu halaman terakhir khusus berisi tabel ringkas Kunci Jawaban &amp; Bobot untuk guru.
                    </p>
                  </div>
                </button>
              </div>

              {/* Pengaturan Tambahan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                <div className="space-y-2 pt-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={tampilkanKop}
                      onChange={(e) => setTampilkanKop(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Tampilkan Kop Naskah Ujian</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={tampilkanTipeBobot}
                      onChange={(e) => setTampilkanTipeBobot(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Tampilkan Tipe &amp; Bobot Soal</span>
                  </label>
                </div>

                <div className="pt-2">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Ukuran Kertas
                  </label>
                  <select
                    value={ukuranKertas}
                    onChange={(e) => setUkuranKertas(e.target.value as 'A4' | 'F4')}
                    className="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 bg-slate-50 outline-none focus:border-indigo-500"
                  >
                    <option value="A4">A4 (210 × 297 mm)</option>
                    <option value="F4">F4 / Folio (215 × 330 mm)</option>
                  </select>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600 leading-relaxed">
                💡 <strong>Tips Simpan PDF:</strong> Seluruh gambar di dalam soal &amp; opsi otomatis dimuat penuh sebelum jendela cetak terbuka. Pada jendela cetak browser, pilih tujuan <strong>&quot;Simpan sebagai PDF / Save as PDF&quot;</strong>.
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/70 transition"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting || isLoadingSoal || soalList.length === 0}
            className="bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-2 shadow-md shadow-rose-600/20 transition active:scale-95 cursor-pointer"
          >
            {isExporting ? (
              <>
                <Printer size={15} className="animate-pulse" />
                <span>Menyiapkan Gambar &amp; PDF...</span>
              </>
            ) : (
              <>
                <Download size={15} />
                <span>Download / Cetak PDF</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
