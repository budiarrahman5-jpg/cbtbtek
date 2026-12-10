'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData, getWaliKelasInfo } from '@/lib/demo-filter';
import {
  PowerOff,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  Users,
  ShieldCheck,
} from 'lucide-react';
import clsx from 'clsx';

export default function ResetSesiPage() {
  const [siswaList, setSiswaList] = useState<any[]>([]);
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [selectedKelas, setSelectedKelas] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'online' | 'semua'>('online');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isWaliScope, setIsWaliScope] = useState(false);

  useEffect(() => {
    fetchData(true);
    const onWaliSynced = () => fetchData(false);
    window.addEventListener('cbt_wali_synced', onWaliSynced);
    return () => window.removeEventListener('cbt_wali_synced', onWaliSynced);
  }, []);

  const fetchData = async (showLoading = true) => {
    if (showLoading) setIsLoading(true);
    setIsRefreshing(true);

    try {
      const { isWaliKelas, allowedKelasIds } = getWaliKelasInfo();
      setIsWaliScope(isWaliKelas);

      let kelasQuery = supabase
        .from('kelas')
        .select('id, nama_kelas')
        .order('nama_kelas', { ascending: true });

      if (isWaliKelas && allowedKelasIds.length > 0) {
        kelasQuery = kelasQuery.in('id', allowedKelasIds);
      }

      let siswaQuery = supabase
        .from('users')
        .select('id, username, nama, kelas_id, status_login, status_ujian, kelas(nama_kelas), paket:paket_aktif_id(nama_paket)')
        .eq('role', 'siswa')
        .order('status_login', { ascending: false })
        .order('nama', { ascending: true });

      if (isWaliKelas && allowedKelasIds.length > 0) {
        siswaQuery = siswaQuery.in('kelas_id', allowedKelasIds);
      }

      const [{ data: kData }, { data: sData }] = await Promise.all([kelasQuery, siswaQuery]);

      const cleanKelas = filterDemoData(kData, 'kelas') || [];
      const cleanSiswa = filterDemoData(sData, 'users') || [];

      setKelasList(cleanKelas);
      setSiswaList(cleanSiswa);

      if (isWaliKelas && cleanKelas.length === 1) {
        setSelectedKelas(cleanKelas[0].id);
      }

      // Bersihkan ID terpilih yang mungkin sudah tidak ada di daftar terbaru
      const validSet = new Set(cleanSiswa.map((s: any) => s.id));
      setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
    } catch (err) {
      console.error('Gagal memuat data reset sesi:', err);
    } finally {
      setIsLoading(false);
      setTimeout(() => setIsRefreshing(false), 350);
    }
  };

  const kelasScopedSiswa = useMemo(() => {
    if (selectedKelas === 'ALL') return siswaList;
    return siswaList.filter((s) => s.kelas_id === selectedKelas);
  }, [siswaList, selectedKelas]);

  const filteredSiswa = useMemo(() => {
    const q = search.trim().toLowerCase();
    return kelasScopedSiswa.filter((s) => {
      const matchStatus = statusFilter === 'semua' ? true : s.status_login === '1';
      const matchSearch =
        !q ||
        s.nama?.toLowerCase().includes(q) ||
        s.username?.toLowerCase().includes(q) ||
        s.kelas?.nama_kelas?.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [kelasScopedSiswa, statusFilter, search]);

  const totalOnline = useMemo(
    () => kelasScopedSiswa.filter((s) => s.status_login === '1').length,
    [kelasScopedSiswa]
  );

  const visibleIds = useMemo(() => filteredSiswa.map((s) => s.id), [filteredSiswa]);
  const allVisibleChecked =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleChecked) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      const merged = new Set([...selectedIds, ...visibleIds]);
      setSelectedIds(Array.from(merged));
    }
  };

  const handleResetSingle = async (s: any) => {
    if (!confirm(`Reset sesi login untuk "${s.nama}"?\n\nSiswa dapat login kembali di perangkatnya tanpa kehilangan jawaban yang sudah tersimpan.`)) {
      return;
    }
    setIsProcessing(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({ status_login: '0' })
        .eq('id', s.id);
      if (error) throw error;

      setSiswaList((prev) =>
        prev.map((item) => (item.id === s.id ? { ...item, status_login: '0' } : item))
      );
      setSelectedIds((prev) => prev.filter((id) => id !== s.id));
      alert(`✅ Sesi login "${s.nama}" berhasil direset! Siswa kini dapat login kembali.`);
    } catch (err: any) {
      alert('Gagal mereset sesi: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleResetBulk = async () => {
    const targetIds = selectedIds.filter((id) => visibleIds.includes(id));
    if (targetIds.length === 0) {
      alert('Pilih minimal 1 siswa yang ingin direset sesinya terlebih dahulu!');
      return;
    }

    if (
      !confirm(
        `Yakin ingin mereset sesi login untuk ${targetIds.length} siswa terpilih sekaligus?\n\n• Siswa dapat langsung login ulang.\n• Jawaban sementara dan nilai ujian TIDAK akan terhapus.`
      )
    ) {
      return;
    }

    setIsProcessing(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({ status_login: '0' })
        .in('id', targetIds);
      if (error) throw error;

      const targetSet = new Set(targetIds);
      setSiswaList((prev) =>
        prev.map((item) => (targetSet.has(item.id) ? { ...item, status_login: '0' } : item))
      );
      setSelectedIds((prev) => prev.filter((id) => !targetSet.has(id)));
      alert(`✅ Berhasil mereset sesi login untuk ${targetIds.length} siswa sekaligus!`);
    } catch (err: any) {
      alert('Gagal mereset sesi massal: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsProcessing(false);
    }
  };

  const selectedVisibleCount = selectedIds.filter((id) => visibleIds.includes(id)).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header & Ringkasan */}
      <div className="bg-white p-6 rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-800 flex items-center gap-2.5">
            <div className="p-2 bg-amber-50 rounded-xl text-amber-600">
              <PowerOff size={22} />
            </div>
            <span>Reset Sesi Login Peserta</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
            Buka kunci sesi login peserta yang terputus/terkunci secara satuan maupun massal sekaligus tanpa menghapus jawaban atau nilai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Sesi Aktif: {totalOnline} Siswa</span>
          </div>
          <div className="bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Users size={14} className="text-indigo-600" />
            <span>Total Siswa: {kelasScopedSiswa.length}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchData(false)}
            disabled={isRefreshing}
            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50"
          >
            <RefreshCw size={14} className={clsx(isRefreshing && 'animate-spin')} />
            <span>{isRefreshing ? 'Menyegarkan...' : 'Segarkan'}</span>
          </button>
        </div>
      </div>

      {/* Panel Kontrol Filter & Aksi Massal */}
      <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 overflow-hidden">
        <div className="p-4 md:p-5 border-b border-slate-100 bg-slate-50/70 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Filter Status + Kelas + Cari */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex bg-white p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setStatusFilter('online')}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer',
                    statusFilter === 'online'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Sesi Aktif ({totalOnline})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('semua')}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer',
                    statusFilter === 'semua'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Semua Siswa ({kelasScopedSiswa.length})
                </button>
              </div>

              <select
                value={selectedKelas}
                onChange={(e) => setSelectedKelas(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl bg-white font-bold text-xs text-slate-700 outline-none focus:border-indigo-500 cursor-pointer"
              >
                {(!isWaliScope || kelasList.length > 1) && (
                  <option value="ALL">
                    {isWaliScope ? '-- Semua Kelas Saya --' : '-- Semua Kelas --'}
                  </option>
                )}
                {kelasList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama_kelas}
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-60">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari nama atau username..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Tombol Ceklis Semua & Reset Massal */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                disabled={visibleIds.length === 0}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs transition disabled:opacity-50 cursor-pointer"
              >
                {allVisibleChecked
                  ? 'Batal Ceklis Semua'
                  : `Ceklis Semua (${visibleIds.length})`}
              </button>

              <button
                type="button"
                onClick={handleResetBulk}
                disabled={isProcessing || selectedVisibleCount === 0}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <PowerOff size={14} />
                <span>
                  {isProcessing
                    ? 'Mereset...'
                    : `Reset Sesi Terpilih (${selectedVisibleCount})`}
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
            <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
            <span>
              Reset sesi hanya membuka kunci login perangkat (<code>status_login = 0</code>). Jawaban sementara dan nilai ujian siswa tetap aman.
            </span>
          </div>
        </div>

        {/* Tabel Peserta */}
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse text-xs sm:text-sm whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-extrabold tracking-wider">
              <tr>
                <th className="p-3.5 w-12 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleChecked}
                    onChange={toggleSelectAllVisible}
                    disabled={visibleIds.length === 0}
                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                    title="Ceklis Semua"
                  />
                </th>
                <th className="p-3.5 w-12 text-center">No</th>
                <th className="p-3.5">Nama Peserta</th>
                <th className="p-3.5">Kelas</th>
                <th className="p-3.5 text-center">Status Sesi Login</th>
                <th className="p-3.5 text-center">Status Ujian</th>
                <th className="p-3.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-12 text-center font-bold text-indigo-500 animate-pulse">
                    Memuat daftar sesi peserta...
                  </td>
                </tr>
              ) : filteredSiswa.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-slate-400 font-semibold">
                    {statusFilter === 'online'
                      ? 'Tidak ada siswa dengan sesi login aktif saat ini.'
                      : 'Tidak ada siswa yang sesuai pencarian.'}
                  </td>
                </tr>
              ) : (
                filteredSiswa.map((s, idx) => {
                  const isChecked = selectedIds.includes(s.id);
                  const isOnline = s.status_login === '1';

                  return (
                    <tr
                      key={s.id}
                      onClick={() => toggleOne(s.id)}
                      className={clsx(
                        'transition-colors cursor-pointer',
                        isChecked ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                      )}
                    >
                      <td className="p-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleOne(s.id)}
                          className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                        />
                      </td>
                      <td className="p-3.5 text-center font-bold text-slate-400">{idx + 1}</td>
                      <td className="p-3.5">
                        <div className="font-extrabold text-slate-800">{s.nama}</div>
                        <div className="text-[11px] font-mono text-slate-500">@{s.username}</div>
                      </td>
                      <td className="p-3.5">
                        <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-0.5 rounded-full text-xs font-bold">
                          {s.kelas?.nama_kelas || '-'}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        {isOnline ? (
                          <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                            Aktif / Login
                          </span>
                        ) : (
                          <span className="bg-slate-100 text-slate-500 border border-slate-200 px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1">
                            <XCircle size={13} /> Offline
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        {s.status_ujian === 'Selesai' ? (
                          <span className="text-blue-600 font-bold text-xs inline-flex items-center gap-1">
                            <CheckCircle2 size={14} /> Selesai
                          </span>
                        ) : s.status_ujian === 'Mengerjakan Ujian' ? (
                          <div className="flex flex-col items-center">
                            <span className="text-amber-700 font-bold text-xs">Sedang Mengerjakan</span>
                            {s.paket?.nama_paket && (
                              <span className="text-[10px] text-slate-400 max-w-[160px] truncate">
                                {s.paket.nama_paket}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium text-xs">Belum Ujian</span>
                        )}
                      </td>
                      <td className="p-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleResetSingle(s)}
                          disabled={isProcessing || !isOnline}
                          className={clsx(
                            'px-3 py-1.5 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 transition',
                            isOnline
                              ? 'bg-amber-50 text-amber-700 hover:bg-amber-500 hover:text-white border border-amber-200 shadow-2xs cursor-pointer'
                              : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                          )}
                          title={isOnline ? 'Reset sesi login siswa ini' : 'Siswa sudah offline'}
                        >
                          <PowerOff size={13} />
                          <span>Reset Sesi</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
