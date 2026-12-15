'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Settings, Save, ShieldAlert, ShieldCheck, Smartphone, Users, Info, Search, X, UserPlus, Edit3, Trash2, Check, Eye, EyeOff, Sparkles } from 'lucide-react';
import clsx from 'clsx';

const PENGATURAN_OWNED_KEYS = [
  'nama_aplikasi',
  'logo_aplikasi',
  'tampil_nilai',
  'mode_review',
  'acak_soal',
  'acak_opsi',
  'nilai_kkm',
  'proteksi_layar',
  'kode_buka_blokir',
  'proteksi_siswa_list',
  'exambro_keywords',
  'groq_api_key',
  'gemini_api_key',
  'ai_provider',
  'fitur_remedial_aktif',
] as const;

export default function PengaturanPage() {
  const [settings, setSettings] = useState<Record<string, string>>({
    nama_aplikasi: '',
    logo_aplikasi: '/logo.png',
    tampil_nilai: 'ON',
    mode_review: 'OFF',
    acak_soal: 'ON',
    acak_opsi: 'ON',
    nilai_kkm: '75',
    proteksi_layar: 'ON',
    kode_buka_blokir: 'BUKA123',
    proteksi_siswa_list: '[]',
    exambro_keywords: 'exambro, exam, seb, safeexambrowser, flyexam, kiosk, cbt',
    groq_api_key: '',
    gemini_api_key: '',
    ai_provider: 'auto',
    fitur_remedial_aktif: 'false',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isDemo, setIsDemo] = useState(false);
  const [showPanduanModal, setShowPanduanModal] = useState(false);
  const [showRemedialInfoModal, setShowRemedialInfoModal] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isSavingRemedialToggle, setIsSavingRemedialToggle] = useState(false);
  const [remedialToggleStatus, setRemedialToggleStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  // Data Siswa & Kelas untuk Proteksi Layar Khusus
  const [siswaList, setSiswaList] = useState<any[]>([]);
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [searchSiswa, setSearchSiswa] = useState('');
  const [filterKelas, setFilterKelas] = useState('');

  // State Pembuatan & Kelola Akun Wali Kelas / Guru Pemantau Kelas
  const [waliAccounts, setWaliAccounts] = useState<any[]>([]);
  const [waliMap, setWaliMap] = useState<Record<string, string[]>>({});
  const [editingWaliId, setEditingWaliId] = useState<string | null>(null);
  const [waliNama, setWaliNama] = useState('');
  const [waliUsername, setWaliUsername] = useState('');
  const [waliPassword, setWaliPassword] = useState('');
  const [waliSelectedKelasIds, setWaliSelectedKelasIds] = useState<string[]>([]);
  const [isSavingWali, setIsSavingWali] = useState(false);
  const [visiblePassIds, setVisiblePassIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const initAll = async () => {
      const checkAdmin = async () => {
        const savedUser = localStorage.getItem('cbt_user');
        if (savedUser) {
          const u = JSON.parse(savedUser);
          setIsDemo(u?.username?.startsWith('demo_'));
          setAdminUser(u);
          
          // Fetch current password from DB
          const { data } = await supabase.from('users').select('username, password').eq('id', u.id).single();
          if (data) {
            setNewUsername(data.username);
            setNewPassword(data.password);
          }
        }
      };

      fetchSettings();
      await checkAdmin();
      fetchSiswaDanKelas();
    };
    initAll();
  }, []);

  const fetchSiswaDanKelas = async () => {
    try {
      const { data: kData } = await supabase.from('kelas').select('*').order('nama_kelas');
      if (kData) {
        setKelasList(kData.filter((k: any) => !k.nama_kelas?.startsWith('Kelas Demo')));
      }

      const { data: sData } = await supabase
        .from('users')
        .select('id, nama, username, kelas_id, kelas(nama_kelas)')
        .eq('role', 'siswa')
        .order('nama');
      if (sData) {
        setSiswaList(sData.filter((s: any) => !s.username?.startsWith('demo_')));
      }

      await fetchWaliAccounts();
    } catch (err) {
      console.error('Gagal mengambil data siswa/kelas:', err);
    }
  };

  const fetchWaliAccounts = async () => {
    try {
      const savedUser = localStorage.getItem('cbt_user');
      const currentAdmin = savedUser ? JSON.parse(savedUser) : null;

      const [{ data: adminRows }, { data: pengWali }] = await Promise.all([
        supabase
          .from('users')
          .select('id, nama, username, password, kelas_id, created_at')
          .eq('role', 'admin')
          .order('nama', { ascending: true }),
        supabase
          .from('pengaturan')
          .select('nilai')
          .eq('kunci', 'akun_wali_kelas')
          .maybeSingle()
      ]);

      let parsedMap: Record<string, string[]> = {};
      if (pengWali?.nilai) {
        try {
          parsedMap = JSON.parse(pengWali.nilai) || {};
        } catch {}
      }
      setWaliMap(parsedMap);

      if (adminRows) {
        const filteredWali = adminRows.filter((u: any) => {
          if (u.username?.startsWith('demo_admin_')) return false;
          if (currentAdmin?.id && u.id === currentAdmin.id) return false;
          return Boolean(u.kelas_id) || (Array.isArray(parsedMap[u.id]) && parsedMap[u.id].length > 0);
        });
        setWaliAccounts(filteredWali);
      }
    } catch (err) {
      console.error('Gagal mengambil akun wali kelas:', err);
    }
  };

  const resetWaliForm = () => {
    setEditingWaliId(null);
    setWaliNama('');
    setWaliUsername('');
    setWaliPassword('');
    setWaliSelectedKelasIds([]);
  };

  const toggleWaliKelasChoice = (kelasId: string) => {
    setWaliSelectedKelasIds(prev =>
      prev.includes(kelasId) ? prev.filter(id => id !== kelasId) : [...prev, kelasId]
    );
  };

  const handleEditWali = (acc: any) => {
    const kIds = Array.isArray(waliMap[acc.id]) && waliMap[acc.id].length > 0
      ? waliMap[acc.id]
      : acc.kelas_id ? [acc.kelas_id] : [];
    setEditingWaliId(acc.id);
    setWaliNama(acc.nama || '');
    setWaliUsername(acc.username || '');
    setWaliPassword(acc.password || '');
    setWaliSelectedKelasIds(kIds);
  };

  const handleSaveWaliAccount = async () => {
    if (isDemo) {
      alert('Fitur pembuatan akun khusus kelas dinonaktifkan untuk Akun Demo!');
      return;
    }

    const cleanNama = waliNama.trim();
    const cleanUsername = waliUsername.trim();
    const cleanPassword = waliPassword.trim();

    if (!cleanNama || !cleanUsername || !cleanPassword) {
      alert('Nama Guru/Wali, Username, dan Password wajib diisi!');
      return;
    }
    if (cleanUsername.toLowerCase().startsWith('demo_')) {
      alert('Username tidak boleh diawali dengan "demo_".');
      return;
    }
    if (waliSelectedKelasIds.length === 0) {
      alert('Pilih minimal 1 kelas yang boleh dipantau oleh akun ini!');
      return;
    }

    setIsSavingWali(true);
    try {
      // Cek duplikasi username
      const { data: existingUser } = await supabase
        .from('users')
        .select('id, username')
        .ilike('username', cleanUsername)
        .maybeSingle();

      if (existingUser && existingUser.id !== editingWaliId) {
        alert(`Username "${cleanUsername}" sudah digunakan! Silakan pilih username lain.`);
        setIsSavingWali(false);
        return;
      }

      let targetUserId = editingWaliId;

      if (editingWaliId) {
        const { error: updateErr } = await supabase
          .from('users')
          .update({
            nama: cleanNama,
            username: cleanUsername,
            password: cleanPassword,
            kelas_id: waliSelectedKelasIds[0]
          })
          .eq('id', editingWaliId);

        if (updateErr) throw updateErr;
      } else {
        const { data: insertedUser, error: insertErr } = await supabase
          .from('users')
          .insert({
            nama: cleanNama,
            username: cleanUsername,
            password: cleanPassword,
            role: 'admin',
            kelas_id: waliSelectedKelasIds[0]
          })
          .select('id')
          .single();

        if (insertErr) throw insertErr;
        targetUserId = insertedUser.id;
      }

      if (targetUserId) {
        const nextMap = { ...waliMap, [targetUserId]: waliSelectedKelasIds };
        const jsonVal = JSON.stringify(nextMap);

        const { error: pengErr } = await supabase
          .from('pengaturan')
          .upsert({ kunci: 'akun_wali_kelas', nilai: jsonVal }, { onConflict: 'kunci' });

        if (pengErr) throw pengErr;

        setWaliMap(nextMap);
        setSettings(prev => ({ ...prev, akun_wali_kelas: jsonVal }));
      }

      alert(editingWaliId ? 'Akun khusus kelas berhasil diperbarui!' : 'Akun khusus kelas berhasil dibuat!');
      resetWaliForm();
      await fetchWaliAccounts();
    } catch (err: any) {
      console.error('Error simpan akun wali:', err);
      alert('Gagal menyimpan akun: ' + (err?.message || 'Terjadi kesalahan database'));
    } finally {
      setIsSavingWali(false);
    }
  };

  const handleDeleteWaliAccount = async (acc: any) => {
    if (isDemo) return;
    if (!confirm(`Yakin ingin menghapus akun "${acc.nama}" (@${acc.username})?`)) return;

    try {
      const { error: delErr } = await supabase.from('users').delete().eq('id', acc.id);
      if (delErr) throw delErr;

      const nextMap = { ...waliMap };
      delete nextMap[acc.id];
      const jsonVal = JSON.stringify(nextMap);

      await supabase
        .from('pengaturan')
        .upsert({ kunci: 'akun_wali_kelas', nilai: jsonVal }, { onConflict: 'kunci' });

      setWaliMap(nextMap);
      setSettings(prev => ({ ...prev, akun_wali_kelas: jsonVal }));
      if (editingWaliId === acc.id) resetWaliForm();
      await fetchWaliAccounts();
    } catch (err: any) {
      alert('Gagal menghapus akun: ' + (err?.message || 'Terjadi kesalahan'));
    }
  };

  const fetchSettings = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('pengaturan')
        .select('kunci, nilai')
        .in('kunci', [...PENGATURAN_OWNED_KEYS]);
      if (error) throw error;
      if (data) {
        const parsed: Record<string, string> = {};
        data.forEach(item => {
          if (item?.kunci) parsed[item.kunci] = String(item.nilai ?? '');
        });
        setSettings(prev => ({ ...prev, ...parsed }));
        const remVal = parsed.fitur_remedial_aktif === 'true' ? 'true' : 'false';
        localStorage.setItem('cbt_fitur_remedial_aktif', remVal);
      }
    } catch (err) {
      console.error('Gagal memuat pengaturan:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const simpanAkunAdmin = async () => {
    if (isDemo) {
      alert('Fitur Ubah Username & Password dinonaktifkan untuk Akun Demo!');
      return;
    }
    if (!newUsername || !newPassword) {
      alert('Username dan Password tidak boleh kosong!');
      return;
    }
    if (!adminUser) return;

    if (!confirm('Apakah Anda yakin ingin mengubah kredensial Admin?')) return;

    const { error } = await supabase
      .from('users')
      .update({ username: newUsername, password: newPassword })
      .eq('id', adminUser.id);

    if (error) {
      alert('Gagal mengubah data akun admin!');
    } else {
      alert('Berhasil mengubah Username & Password Admin! Silakan login kembali dengan data baru saat sesi berakhir.');
      const updatedUser = { ...adminUser, username: newUsername };
      localStorage.setItem('cbt_user', JSON.stringify(updatedUser));
      setAdminUser(updatedUser);
    }
  };

  const handleToggleFiturRemedial = async (checked: boolean) => {
    const prevVal = settings.fitur_remedial_aktif === 'true' ? 'true' : 'false';
    const nextVal = checked ? 'true' : 'false';
    setSettings(prev => ({ ...prev, fitur_remedial_aktif: nextVal }));
    setIsSavingRemedialToggle(true);
    setRemedialToggleStatus('idle');
    try {
      const { error } = await supabase
        .from('pengaturan')
        .upsert({ kunci: 'fitur_remedial_aktif', nilai: nextVal }, { onConflict: 'kunci' });
      if (error) throw error;

      localStorage.setItem('cbt_fitur_remedial_aktif', nextVal);
      window.dispatchEvent(new Event('cbt_remedial_toggle'));
      setRemedialToggleStatus('saved');
    } catch (err: any) {
      setSettings(prev => ({ ...prev, fitur_remedial_aktif: prevVal }));
      setRemedialToggleStatus('error');
      alert('Gagal menyimpan status fitur remedial: ' + (err?.message || 'Periksa koneksi database.'));
    } finally {
      setIsSavingRemedialToggle(false);
    }
  };

  const simpanPengaturan = async () => {
    setIsSavingSettings(true);
    try {
      const upsertData = PENGATURAN_OWNED_KEYS.map((kunci) => ({
        kunci,
        nilai: String(settings[kunci] ?? ''),
      }));

      const { error } = await supabase.from('pengaturan').upsert(upsertData, { onConflict: 'kunci' });
      if (error) throw error;

      const appName = settings.nama_aplikasi?.trim() || 'CBT B-TEK';
      const appLogo = settings.logo_aplikasi?.trim() || '/logo.png';
      localStorage.setItem('cbt_app_name', appName);
      localStorage.setItem('cbt_app_logo', appLogo);
      localStorage.setItem('cbt_fitur_remedial_aktif', settings.fitur_remedial_aktif === 'true' ? 'true' : 'false');

      // Update favicon browser secara dinamis
      if (typeof document !== 'undefined') {
        let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.href = appLogo;
      }

      window.dispatchEvent(new Event('cbt_settings_updated'));
      window.dispatchEvent(new Event('cbt_remedial_toggle'));
      alert('Pengaturan berhasil disimpan!');
    } catch (err: any) {
      alert('Gagal menyimpan pengaturan: ' + (err?.message || 'Periksa koneksi database.'));
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleChange = (key: string, value: string) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  // Helper untuk Memilih Siswa pada Proteksi Layar Khusus
  const selectedStudentIds: string[] = useMemo(() => {
    try {
      return JSON.parse(settings.proteksi_siswa_list || '[]');
    } catch (e) {
      return [];
    }
  }, [settings.proteksi_siswa_list]);

  const filteredSiswa = useMemo(() => {
    return siswaList.filter(s => {
      const matchSearch = s.nama?.toLowerCase().includes(searchSiswa.toLowerCase()) || 
                          s.username?.toLowerCase().includes(searchSiswa.toLowerCase());
      const matchKelas = !filterKelas || s.kelas_id === filterKelas;
      return matchSearch && matchKelas;
    });
  }, [siswaList, searchSiswa, filterKelas]);

  const toggleStudent = (id: string) => {
    const set = new Set(selectedStudentIds);
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
    handleChange('proteksi_siswa_list', JSON.stringify(Array.from(set)));
  };

  const selectAllFiltered = () => {
    const set = new Set(selectedStudentIds);
    filteredSiswa.forEach(s => set.add(s.id));
    handleChange('proteksi_siswa_list', JSON.stringify(Array.from(set)));
  };

  const unselectAllFiltered = () => {
    const set = new Set(selectedStudentIds);
    filteredSiswa.forEach(s => set.delete(s.id));
    handleChange('proteksi_siswa_list', JSON.stringify(Array.from(set)));
  };

  if (isLoading) return <div className="p-8 text-center font-bold text-gray-500">Memuat pengaturan...</div>;

  return (
    <div className="bg-white p-6 md:p-8 rounded-lg shadow-sm border-t-4 border-gray-600 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-2 border-b pb-4">
        <Settings className="text-gray-600 w-8 h-8" />
        <h2 className="text-2xl font-bold text-gray-800">
          Pengaturan {settings.nama_aplikasi?.trim() || 'CBT B-TEK'}
        </h2>
      </div>

      {/* Pengaturan Akun Admin */}
      <div className="bg-slate-50 p-5 rounded-xl border border-slate-200">
        <h3 className="font-bold text-slate-700 mb-4 flex items-center gap-2">
          <Settings size={18} /> Pengaturan Akun Admin
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Username Admin</label>
            <input 
              type="text" 
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              disabled={isDemo}
              className="w-full border-2 border-slate-200 p-3 rounded-md focus:border-indigo-500 outline-none font-bold text-slate-700 disabled:bg-slate-100 transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Password Admin</label>
            <input 
              type="text" 
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={isDemo}
              className="w-full border-2 border-slate-200 p-3 rounded-md focus:border-indigo-500 outline-none font-bold text-slate-700 disabled:bg-slate-100 transition-all"
            />
          </div>
        </div>
        <button 
          onClick={simpanAkunAdmin}
          disabled={isDemo}
          className="mt-4 bg-slate-800 hover:bg-slate-900 text-white disabled:opacity-50 px-4 py-2.5 rounded-lg font-bold text-sm flex items-center gap-2 transition-all shadow-sm"
        >
          <Save size={16} /> Update Kredensial
        </button>
        {isDemo && (
          <p className="text-rose-500 text-xs font-bold mt-2">*Fitur ini dinonaktifkan untuk Akun Demo.</p>
        )}
      </div>

      {/* Pembuatan & Pengelolaan Akun Wali Kelas / Guru Pemantau Kelas */}
      <div className="bg-indigo-50/50 p-5 rounded-xl border border-indigo-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-indigo-950 flex items-center gap-2">
              <UserPlus size={18} className="text-indigo-600" /> Pembuatan Akun Wali Kelas / Guru Kelas
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Akun ini hanya dapat melihat &amp; mengelola murid di kelasnya saja pada menu <strong>Dashboard</strong>, <strong>Pantau Ujian</strong>, <strong>Reset Sesi</strong>, <strong>Kelola Siswa</strong>, <strong>Hasil Ujian</strong>, <strong>Analisis Butir Soal</strong>, dan <strong>Statistik</strong>.
            </p>
          </div>
          <span className="self-start sm:self-auto bg-indigo-100 text-indigo-800 text-[11px] font-bold px-3 py-1 rounded-full border border-indigo-200">
            {waliAccounts.length} Akun Terdaftar
          </span>
        </div>

        {/* Form Input / Edit Akun Kelas */}
        <div className="bg-white p-4 rounded-xl border border-indigo-100 shadow-2xs space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Nama Guru / Wali Kelas</label>
              <input
                type="text"
                placeholder="Contoh: Ibu Siti (Wali VII A)"
                value={waliNama}
                onChange={(e) => setWaliNama(e.target.value)}
                disabled={isDemo || isSavingWali}
                className="w-full border-2 border-slate-200 p-2.5 rounded-lg focus:border-indigo-500 outline-none text-xs font-bold text-slate-800 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Username Login</label>
              <input
                type="text"
                placeholder="Contoh: wali7a"
                value={waliUsername}
                onChange={(e) => setWaliUsername(e.target.value)}
                disabled={isDemo || isSavingWali}
                className="w-full border-2 border-slate-200 p-2.5 rounded-lg focus:border-indigo-500 outline-none text-xs font-bold text-slate-800 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Password Login</label>
              <input
                type="text"
                placeholder="Masukkan password..."
                value={waliPassword}
                onChange={(e) => setWaliPassword(e.target.value)}
                disabled={isDemo || isSavingWali}
                className="w-full border-2 border-slate-200 p-2.5 rounded-lg focus:border-indigo-500 outline-none text-xs font-bold text-slate-800 disabled:bg-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
              Pilih Kelas yang Dapat Dilihat & Dipantau <span className="text-rose-500">*</span>
            </label>
            {kelasList.length === 0 ? (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 p-2.5 rounded-lg font-medium">
                Belum ada kelas yang dibuat. Silakan tambahkan kelas terlebih dahulu di menu <strong>Kelola Siswa & Kelas</strong>.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {kelasList.map((k) => {
                  const isChecked = waliSelectedKelasIds.includes(k.id);
                  return (
                    <button
                      key={k.id}
                      type="button"
                      disabled={isDemo || isSavingWali}
                      onClick={() => toggleWaliKelasChoice(k.id)}
                      className={clsx(
                        "px-3 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer",
                        isChecked
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/60"
                      )}
                    >
                      {isChecked && <Check size={13} />}
                      <span>{k.nama_kelas}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-slate-500 mt-1.5">
              Klik satu kelas untuk Wali Kelas, atau klik beberapa kelas jika guru mengampu lebih dari satu kelas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSaveWaliAccount}
              disabled={isDemo || isSavingWali || kelasList.length === 0}
              className="bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 px-4 py-2.5 rounded-lg font-bold text-xs flex items-center gap-2 transition-all shadow-sm active:scale-95"
            >
              <UserPlus size={15} />
              <span>{isSavingWali ? 'Menyimpan...' : editingWaliId ? 'Simpan Perubahan Akun' : 'Buat Akun Kelas'}</span>
            </button>
            {editingWaliId && (
              <button
                type="button"
                onClick={resetWaliForm}
                disabled={isSavingWali}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 rounded-lg font-bold text-xs transition-all"
              >
                Batal Edit
              </button>
            )}
          </div>
        </div>

        {/* Daftar Akun Kelas yang Sudah Dibuat */}
        {waliAccounts.length > 0 && (
          <div className="bg-white rounded-xl border border-indigo-100 overflow-hidden">
            <div className="px-4 py-2.5 bg-indigo-50/70 border-b border-indigo-100 text-xs font-bold text-indigo-950">
              Daftar Akun Wali Kelas / Guru Aktif
            </div>
            <div className="divide-y divide-slate-100">
              {waliAccounts.map((acc) => {
                const kIds = Array.isArray(waliMap[acc.id]) && waliMap[acc.id].length > 0
                  ? waliMap[acc.id]
                  : acc.kelas_id ? [acc.kelas_id] : [];
                const namaKelasList = kIds
                  .map((id: string) => kelasList.find(k => k.id === id)?.nama_kelas)
                  .filter(Boolean);
                const showPass = Boolean(visiblePassIds[acc.id]);

                return (
                  <div key={acc.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-800">{acc.nama}</span>
                        <span className="font-mono text-xs font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-slate-200">
                          @{acc.username}
                        </span>
                        <button
                          type="button"
                          onClick={() => setVisiblePassIds(prev => ({ ...prev, [acc.id]: !prev[acc.id] }))}
                          className="inline-flex items-center gap-1 font-mono text-xs bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded hover:bg-amber-100 transition"
                          title="Klik untuk melihat/menyembunyikan password"
                        >
                          <span>{showPass ? acc.password : '••••••'}</span>
                          {showPass ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-500">Akses Kelas:</span>
                        {namaKelasList.length > 0 ? (
                          namaKelasList.map((nk: string) => (
                            <span key={nk} className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full text-[10px] font-bold">
                              {nk}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-rose-500 font-semibold">Kelas belum diatur</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleEditWali(acc)}
                        disabled={isDemo}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white transition flex items-center gap-1"
                      >
                        <Edit3 size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteWaliAccount(acc)}
                        disabled={isDemo}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white transition flex items-center gap-1"
                      >
                        <Trash2 size={13} /> Hapus
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-5 pt-2">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-sm mb-1 text-gray-700">Nama Aplikasi Ujian</label>
            <input 
              type="text" 
              value={settings.nama_aplikasi} 
              onChange={e=>handleChange('nama_aplikasi', e.target.value)}
              placeholder="Contoh: CBT B-TEK"
              className="w-full border-2 p-3 rounded-md focus:ring-blue-500 focus:border-blue-500 outline-none font-semibold text-gray-800" 
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-bold text-sm text-gray-700">Logo Aplikasi (Persegi & Favicon)</label>
              <button 
                type="button" 
                onClick={() => handleChange('logo_aplikasi', '/logo.png')}
                className="text-[11px] font-bold text-indigo-600 hover:underline"
              >
                Gunakan Logo Default
              </button>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl border-2 border-slate-200 bg-slate-50 p-1 flex-shrink-0 flex items-center justify-center overflow-hidden shadow-inner">
                <img 
                  src={settings.logo_aplikasi || '/logo.png'} 
                  alt="Logo Preview" 
                  className="w-full h-full object-contain aspect-square"
                  onError={(e) => { (e.target as any).src = '/logo.png'; }}
                />
              </div>
              <input 
                type="text" 
                value={settings.logo_aplikasi || ''} 
                onChange={e=>handleChange('logo_aplikasi', e.target.value)}
                placeholder="/logo.png atau URL Gambar"
                className="flex-1 border-2 p-3 rounded-md focus:ring-blue-500 focus:border-blue-500 outline-none font-medium text-xs text-gray-800" 
              />
            </div>
            <p className="text-[11px] text-gray-500 mt-1">Logo berbentuk persegi. Otomatis mengubah tampilan di halaman login, ujian, sidebar, kartu peserta, dan favicon browser.</p>
          </div>
        </div>
        
        <div>
          <label className="block font-bold text-sm mb-1 text-gray-700">Tampilkan Nilai ke Peserta (Setelah Ujian)</label>
          <select 
            value={settings.tampil_nilai} onChange={e=>handleChange('tampil_nilai', e.target.value)}
            className="w-full border-2 p-3 rounded-md bg-gray-50 focus:ring-blue-500 outline-none font-bold"
          >
            <option value="ON">ON (Peserta dapat melihat nilai)</option>
            <option value="OFF">OFF (Sembunyikan nilai akhir)</option>
          </select>
          <p className="text-xs text-gray-500 mt-1">Gunakan OFF jika ada soal Essay/Isian yang butuh koreksi manual.</p>
        </div>

        <div>
          <label className="block font-bold text-sm mb-1 text-gray-700">Mode Review / Pembahasan Soal (Untuk Siswa)</label>
          <select 
            value={settings.mode_review || 'OFF'} onChange={e=>handleChange('mode_review', e.target.value)}
            className="w-full border-2 p-3 rounded-md bg-gray-50 focus:ring-blue-500 outline-none font-bold"
          >
            <option value="OFF">OFF (Kunci Jawaban & Pembahasan Disembunyikan)</option>
            <option value="ON">ON (Izinkan Siswa Meninjau Nomor Benar/Salah & Pembahasan)</option>
          </select>
          <p className="text-xs text-gray-500 mt-1">Aktifkan setelah periode ujian berakhir agar siswa dapat melihat nomor mana saja yang salah dan belajar dari pembahasannya.</p>
        </div>

        <div className="pt-4 border-t border-gray-200">
          <label className="block font-bold text-sm mb-1 text-gray-700">Nilai KKM (Kriteria Ketuntasan Minimal)</label>
          <input 
            type="number" 
            value={settings.nilai_kkm} onChange={e=>handleChange('nilai_kkm', e.target.value)}
            className="w-full border-2 p-3 rounded-md focus:ring-blue-500 focus:border-blue-500 outline-none font-black text-blue-800 bg-blue-50" 
            min="0" max="100" 
          />
          <p className="text-xs text-gray-500 mt-1">Digunakan untuk menghitung rentang batas nilai pada grafik & Filter Remedial.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-gray-200">
          <div>
            <label className="block font-bold text-sm mb-1 text-gray-700">Acak Urutan Soal</label>
            <select 
              value={settings.acak_soal} onChange={e=>handleChange('acak_soal', e.target.value)}
              className="w-full border-2 p-3 rounded-md bg-blue-50 focus:ring-blue-500 outline-none font-bold text-blue-800"
            >
              <option value="ON">ON (Diacak per Peserta)</option>
              <option value="OFF">OFF (Berurutan)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-sm mb-1 text-gray-700">Acak Pilihan Jawaban (PG)</label>
            <select 
              value={settings.acak_opsi} onChange={e=>handleChange('acak_opsi', e.target.value)}
              className="w-full border-2 p-3 rounded-md bg-blue-50 focus:ring-blue-500 outline-none font-bold text-blue-800"
            >
              <option value="ON">ON (Opsi A,B,C,D diacak)</option>
              <option value="OFF">OFF (Berurutan)</option>
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-gray-200 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <label className="block font-bold text-sm text-gray-700">Proteksi Layar / Fullscreen</label>
                <button 
                  type="button" 
                  onClick={() => setShowPanduanModal(true)}
                  className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white transition-colors border border-indigo-200 text-xs font-bold shadow-sm cursor-pointer"
                  title="Klik untuk melihat Panduan & Penjelasan Mode Proteksi"
                >
                  <Info size={13} />
                </button>
              </div>
              <select 
                value={settings.proteksi_layar || 'ON'} 
                onChange={e => handleChange('proteksi_layar', e.target.value)}
                className="w-full border-2 p-3 rounded-md bg-red-50 focus:ring-red-500 outline-none font-bold text-red-800 border-red-200"
              >
                <option value="ON">ON (Wajib Semua Siswa)</option>
                <option value="NON_EXAMBRO">ON Khusus Siswa Non-Exambro (Deteksi Otomatis)</option>
                <option value="KHUSUS">ON Khusus Siswa Tertentu (Pilih Siswa Manual)</option>
                <option value="OFF">OFF (Tidak Aktif / Bebas)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-sm mb-1 text-gray-700">Kode Buka Blokir Peserta</label>
              <input 
                type="text" 
                value={settings.kode_buka_blokir} 
                onChange={e => handleChange('kode_buka_blokir', e.target.value)}
                placeholder="BUKA123"
                className="w-full border-2 p-3 rounded-md focus:ring-red-500 focus:border-red-500 outline-none font-bold text-red-800 bg-red-50" 
              />
              <p className="text-[11px] text-gray-500 mt-1">Kode rahasia pengawas untuk membuka layar siswa yang terkunci karena melanggar aturan.</p>
            </div>
          </div>

          {/* Opsi Tambahan Jika Mode NON_EXAMBRO Dipilih */}
          {settings.proteksi_layar === 'NON_EXAMBRO' && (
            <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2 animate-in fade-in duration-200">
              <label className="block font-bold text-xs uppercase tracking-wider text-amber-900">
                Kata Kunci Deteksi Exambro (User-Agent Filter)
              </label>
              <input 
                type="text" 
                value={settings.exambro_keywords || 'exambro, exam, seb, safeexambrowser, flyexam, kiosk, cbt'}
                onChange={e => handleChange('exambro_keywords', e.target.value)}
                className="w-full border-2 border-amber-200 p-2.5 rounded-lg bg-white text-xs font-mono font-bold text-amber-950 focus:border-amber-500 outline-none"
                placeholder="exambro, exam, seb, safeexambrowser, flyexam, kiosk, cbt"
              />
              <p className="text-[11px] text-amber-700">
                *Pisahkan dengan koma. Jika browser siswa <strong>tidak</strong> mengandung salah satu kata kunci di atas, siswa otomatis dianggap menggunakan browser biasa dan langsung dikenakan proteksi fullscreen & blokir layar.
              </p>
            </div>
          )}

          {/* Panel Pemilihan Siswa Jika Mode KHUSUS Dipilih */}
          {settings.proteksi_layar === 'KHUSUS' && (
            <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-3 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm text-indigo-950 flex items-center gap-1.5">
                    <Users size={16} className="text-indigo-600" />
                    Pilih Siswa yang Dikenakan Proteksi Layar
                  </h4>
                  <p className="text-xs text-indigo-700">
                    Centang siswa yang wajib diproteksi layarnya (Total: <strong>{selectedStudentIds.length}</strong> siswa dipilih)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllFiltered}
                    className="text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg transition shadow-sm"
                  >
                    Pilih Semua Filter ({filteredSiswa.length})
                  </button>
                  <button
                    type="button"
                    onClick={unselectAllFiltered}
                    className="text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-3 py-1.5 rounded-lg transition"
                  >
                    Batal Pilih Filter
                  </button>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Cari nama atau username siswa..."
                    value={searchSiswa}
                    onChange={e => setSearchSiswa(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs border border-indigo-200 rounded-lg outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                  />
                </div>
                <select
                  value={filterKelas}
                  onChange={e => setFilterKelas(e.target.value)}
                  className="w-full py-2 px-3 text-xs border border-indigo-200 rounded-lg outline-none focus:ring-1 focus:ring-indigo-500 bg-white font-medium"
                >
                  <option value="">-- Semua Kelas ({siswaList.length} Siswa) --</option>
                  {kelasList.map(k => (
                    <option key={k.id} value={k.id}>{k.nama_kelas}</option>
                  ))}
                </select>
              </div>

              {/* Student List Box */}
              <div className="max-h-60 overflow-y-auto border border-indigo-200 rounded-lg bg-white p-2 divide-y divide-slate-100 custom-scrollbar">
                {filteredSiswa.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">Tidak ada siswa yang cocok dengan pencarian</div>
                ) : (
                  filteredSiswa.map(s => {
                    const isSelected = selectedStudentIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={clsx(
                          "flex items-center justify-between p-2 rounded-md hover:bg-slate-50 cursor-pointer transition text-xs",
                          isSelected && "bg-indigo-50/70"
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleStudent(s.id)}
                            className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                          />
                          <div>
                            <span className="font-bold text-slate-800">{s.nama}</span>
                            <span className="text-slate-400 ml-2">(@{s.username})</span>
                          </div>
                        </div>
                        <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded text-[10px] font-bold">
                          {s.kelas?.nama_kelas || 'Tanpa Kelas'}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* MULTI-PROVIDER AI CONFIGURATION (GROQ + GOOGLE GEMINI) */}
        <div className="pt-4 border-t border-gray-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-base text-purple-900 flex items-center gap-2">
                ✨ Konfigurasi Kecerdasan Buatan (Groq AI & Google Gemini)
              </h3>
              <p className="text-xs text-slate-500">
                Gabungkan dua mesin AI sekaligus untuk kecepatan maksimal, kuota ganda, dan pencadangan otomatis (anti-macet).
              </p>
            </div>
            <span className="self-start sm:self-auto bg-gradient-to-r from-purple-100 to-indigo-100 text-purple-800 text-[11px] font-bold px-3 py-1 rounded-full border border-purple-200">
              Multi-Provider Ready
            </span>
          </div>

          <div>
            <label className="block font-bold text-xs uppercase tracking-wider text-slate-700 mb-1.5">
              Mode Penyedia AI (AI Engine Priority)
            </label>
            <select
              value={settings.ai_provider || 'auto'}
              onChange={e => handleChange('ai_provider', e.target.value)}
              className="w-full border-2 border-purple-200 p-3 rounded-lg bg-purple-50/60 focus:border-purple-600 outline-none font-bold text-sm text-purple-950"
            >
              <option value="auto">⚡ Otomatis (Rekomendasi: Groq Kilat + Cadangan Google Gemini)</option>
              <option value="groq">🚀 Prioritaskan Groq AI</option>
              <option value="gemini">🌟 Prioritaskan Google Gemini</option>
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Dalam mode <strong>Otomatis</strong>, sistem akan menggunakan Groq karena super cepat (~1-2 detik). Jika Groq sibuk atau kuota habis, sistem otomatis beralih ke Gemini tanpa error.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {/* Groq API Key */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <span>🚀 Groq API Key</span>
                </label>
                {settings.groq_api_key ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300">
                    Tersimpan
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-300">
                    Belum Diisi
                  </span>
                )}
              </div>
              <input 
                type="password" 
                placeholder="gsk_xxxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={settings.groq_api_key || ''} 
                onChange={e => handleChange('groq_api_key', e.target.value)}
                className="w-full border-2 p-2.5 rounded-lg focus:border-purple-500 outline-none font-mono text-xs bg-white border-slate-200 placeholder:text-slate-300" 
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Super cepat untuk buat soal massal. Dapatkan gratis di <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="text-purple-600 font-bold underline">Groq Console</a>.
              </p>
            </div>

            {/* Google Gemini API Key */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <span>🌟 Google Gemini API Key</span>
                </label>
                {settings.gemini_api_key ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300">
                    Tersimpan
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-300">
                    Belum Diisi
                  </span>
                )}
              </div>
              <input 
                type="password" 
                placeholder="AIzaSyxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={settings.gemini_api_key || ''} 
                onChange={e => handleChange('gemini_api_key', e.target.value)}
                className="w-full border-2 p-2.5 rounded-lg focus:border-indigo-500 outline-none font-mono text-xs bg-white border-slate-200 placeholder:text-slate-300" 
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Didukung Google AI (Gemini Flash). Dapatkan gratis di <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-indigo-600 font-bold underline">Google AI Studio</a>.
              </p>
            </div>
          </div>
        </div>

        {/* Pengaturan Aktivasi Fitur & Menu Remedial */}
        <div className="bg-emerald-50/60 p-5 rounded-xl border-2 border-emerald-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <input
                id="toggle-fitur-remedial"
                type="checkbox"
                checked={settings.fitur_remedial_aktif === 'true'}
                disabled={isLoading || isSavingRemedialToggle}
                onChange={(e) => handleToggleFiturRemedial(e.target.checked)}
                className="mt-1 w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0 disabled:opacity-50"
              />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <label
                    htmlFor="toggle-fitur-remedial"
                    className="font-extrabold text-sm sm:text-base text-emerald-950 cursor-pointer select-none flex items-center gap-1.5"
                  >
                    <Sparkles size={16} className="text-emerald-600" />
                    <span>Aktifkan Fitur &amp; Menu Remedial</span>
                  </label>
                  {isSavingRemedialToggle && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                      Menyimpan...
                    </span>
                  )}
                  {!isSavingRemedialToggle && remedialToggleStatus === 'saved' && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                      Tersimpan Otomatis
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowRemedialInfoModal(true)}
                    className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300 transition cursor-pointer"
                    title="Lihat penjelasan lengkap fitur Remedial"
                    aria-label="Penjelasan fitur Remedial"
                  >
                    <Info size={14} />
                  </button>
                </div>
                <p className="text-xs text-emerald-900/80 mt-1 leading-relaxed">
                  Jika dicentang &amp; disimpan: membuka halaman siswa <strong>/remedial</strong>, panel guru <strong>/adminremedial</strong>, kolom <strong>Nilai Remedial (mentok KKM)</strong> di menu Hasil Ujian, serta tab <strong>Rekap Remedial</strong> di menu Statistik.
                </p>
              </div>
            </div>

            {settings.fitur_remedial_aktif === 'true' && (
              <Link
                href="/adminremedial"
                className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95"
              >
                <Sparkles size={14} />
                <span>Buka /adminremedial</span>
              </Link>
            )}
          </div>
        </div>

        <button 
          type="button"
          onClick={simpanPengaturan}
          disabled={isSavingSettings || isLoading}
          className="w-full bg-gray-800 hover:bg-gray-900 disabled:opacity-60 text-white font-bold py-4 rounded-lg shadow-lg text-lg flex justify-center items-center gap-2 mt-6 transition-transform active:scale-95 cursor-pointer"
        >
          <Save size={24} /> {isSavingSettings ? 'MENYIMPAN PENGATURAN...' : 'SIMPAN PENGATURAN'}
        </button>
      </div>

      {/* Pop-up Modal Penjelasan Fitur Remedial (Tombol Info i) */}
      {showRemedialInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
            <div className="p-4 md:p-5 border-b border-emerald-100 flex items-center justify-between bg-gradient-to-r from-emerald-50 to-teal-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                  <Sparkles size={18} />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-emerald-950">Panduan Fitur Remedial Interaktif</h3>
                  <p className="text-xs text-emerald-700 font-medium">Penjelasan alur siswa, kontrol guru, AI pembuat soal, dan integrasi nilai</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRemedialInfoModal(false)}
                className="text-slate-400 hover:text-slate-700 hover:bg-white/70 p-1.5 rounded-lg transition cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 md:p-6 overflow-y-auto space-y-3 custom-scrollbar text-xs text-slate-700 leading-relaxed">
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <p className="font-extrabold text-indigo-900 text-sm mb-1">1. Halaman Kontrol Guru (/adminremedial)</p>
                <ul className="list-disc ml-4 space-y-1">
                  <li>Atur cara login siswa di <strong>/remedial</strong>: <strong>Dropdown Kelas → Nama</strong> atau <strong>Username &amp; Password</strong>, serta pilih kelas mana saja yang diizinkan masuk.</li>
                  <li>Tulis pengumuman ruang tunggu, pilih paket ujian yang dibuka, lalu klik <strong>START BUKA NILAI</strong> untuk memicu hitungan mundur <strong>10 detik serentak</strong> di layar seluruh siswa.</li>
                  <li>Pilih mode soal remedial: <strong>Ulangi Soal Salah Asli</strong> atau <strong>Soal Baru Mirip Ujian Utama (Dibantu AI)</strong> dengan pilihan nomor soal dan tingkat kesulitan (<strong>Mudah, Sedang, HOTS, atau Campur</strong>).</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <p className="font-extrabold text-amber-900 text-sm mb-1">2. Halaman Siswa (/remedial)</p>
                <ul className="list-disc ml-4 space-y-1">
                  <li>Siswa login → melihat pengumuman → begitu guru klik Start, tampil <strong>hitungan mundur 10 detik + animasi konfeti</strong> pembukaan nilai ujian.</li>
                  <li>Siswa yang <strong>remedial (&lt; KKM)</strong> mengerjakan paket remedial sesuai pengaturan guru. Siswa yang <strong>sudah tuntas (≥ KKM)</strong> tetap mengerjakan soal yang jawabannya salah di ujian sebelumnya sebagai perbaikan konsep (nilai aslinya tetap aman &amp; tidak turun).</li>
                  <li>Setelah semua soal dijawab, siswa langsung mendapat <strong>Review Soal Ujian Sebelumnya</strong> dan <strong>Review Remedial</strong> lengkap beserta kunci &amp; pembahasan.</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <p className="font-extrabold text-emerald-900 text-sm mb-1">3. Integrasi ke Hasil Ujian &amp; Statistik (Nilai Mentok KKM)</p>
                <ul className="list-disc ml-4 space-y-1">
                  <li>Nilai hasil remedial siswa yang sebelumnya di bawah KKM otomatis <strong>dinaikkan maksimal sampai batas KKM saja</strong> (tidak pernah melebihi KKM dan tidak pernah menurunkan nilai awal).</li>
                  <li>Di menu <strong>Hasil Ujian</strong>, kolom <strong>Nilai Remedial</strong> otomatis muncul di samping Nilai Akhir (termasuk saat ekspor Excel &amp; Cetak PDF).</li>
                  <li>Di menu <strong>Statistik</strong>, muncul tab tambahan <strong>Rekap Remedial</strong> berisi kolom <em>No, Nama, Kelas, Nilai Ujian Utama, Nilai Remedial</em>, dan unduh Excel.</li>
                  <li>Jika ceklis ini <strong>dimatikan</strong>, seluruh menu dan kolom remedial kembali disembunyikan sehingga tampilan tetap standar.</li>
                </ul>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setShowRemedialInfoModal(false)}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs px-5 py-2 rounded-lg transition cursor-pointer"
              >
                Mengerti &amp; Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Modal Panduan & Penjelasan Mode Proteksi Layar */}
      {showPanduanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-4 md:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <Info size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-800">Panduan Mode Proteksi Layar</h3>
                  <p className="text-xs text-slate-500">Penjelasan lengkap dan rekomendasi penggunaan setiap mode</p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setShowPanduanModal(false)}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 p-1.5 rounded-lg transition"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 md:p-6 overflow-y-auto space-y-3 custom-scrollbar text-xs">
              <div className={clsx("p-3.5 rounded-xl border transition-all", (settings.proteksi_layar === 'ON' || !settings.proteksi_layar) ? "bg-red-50 border-red-300 text-red-950 font-medium ring-2 ring-red-400/40" : "bg-slate-50 border-slate-200 text-slate-700")}>
                <div className="flex items-center gap-2 font-bold mb-1.5 text-slate-800">
                  <ShieldAlert size={16} className="text-red-600" />
                  <span className="text-red-700 text-sm">1. Mode ON (Semua Siswa)</span>
                </div>
                <p className="leading-relaxed">Wajib untuk <strong>seluruh peserta</strong> tanpa kecuali. Semua gawai peserta dipaksa masuk mode fullscreen. Jika peserta meminimalkan browser, berpindah aplikasi, membuka tab lain, atau keluar fullscreen, layar ujian <strong>langsung terkunci otomatis</strong> dan wajib dibuka oleh pengawas menggunakan Kode Buka Blokir.</p>
              </div>

              <div className={clsx("p-3.5 rounded-xl border transition-all", settings.proteksi_layar === 'NON_EXAMBRO' ? "bg-amber-50 border-amber-300 text-amber-950 font-medium ring-2 ring-amber-400/40" : "bg-slate-50 border-slate-200 text-slate-700")}>
                <div className="flex items-center gap-2 font-bold mb-1.5 text-slate-800">
                  <Smartphone size={16} className="text-amber-600" />
                  <span className="text-amber-800 text-sm">2. Mode ON Khusus Non-Exambro (Deteksi Otomatis) ⭐ Sangat Disarankan</span>
                </div>
                <p className="leading-relaxed">Solusi terbaik jika sebagian siswa memiliki kendala gawai (tidak bisa instal Exambro karena HP iPhone/iOS, Android versi lama, atau laptop/Chromebook tertentu). Sistem membaca identitas peramban (User-Agent):</p>
                <ul className="list-disc ml-5 mt-2 space-y-1">
                  <li><strong>Siswa yang menggunakan Exambro resmi:</strong> Ujian berjalan normal tanpa blokir web ganda karena aplikasi Exambro sudah mengunci HP secara fisik.</li>
                  <li><strong>Siswa yang menggunakan Browser Biasa (Chrome, Safari, Edge, dll.):</strong> Sistem CBT web <strong>secara otomatis mengaktifkan Fullscreen paksa & Blokir Layar</strong> jika keluar aplikasi, sehingga mereka tetap terproteksi penuh dari membuka contekan/Google.</li>
                </ul>
              </div>

              <div className={clsx("p-3.5 rounded-xl border transition-all", settings.proteksi_layar === 'KHUSUS' ? "bg-indigo-50 border-indigo-300 text-indigo-950 font-medium ring-2 ring-indigo-400/40" : "bg-slate-50 border-slate-200 text-slate-700")}>
                <div className="flex items-center gap-2 font-bold mb-1.5 text-slate-800">
                  <Users size={16} className="text-indigo-600" />
                  <span className="text-indigo-700 text-sm">3. Mode ON Khusus Siswa Tertentu (Pilih Siswa Manual)</span>
                </div>
                <p className="leading-relaxed">Proteksi Fullscreen & Blokir Layar hanya diberlakukan untuk <strong>daftar siswa yang Anda centang</strong> di panel pemilih di halaman pengaturan. Siswa yang tidak dicentang tidak akan terkunci layarnya saat ujian.</p>
              </div>

              <div className={clsx("p-3.5 rounded-xl border transition-all", settings.proteksi_layar === 'OFF' ? "bg-emerald-50 border-emerald-300 text-emerald-950 font-medium ring-2 ring-emerald-400/40" : "bg-slate-50 border-slate-200 text-slate-700")}>
                <div className="flex items-center gap-2 font-bold mb-1.5 text-slate-800">
                  <ShieldCheck size={16} className="text-emerald-600" />
                  <span className="text-emerald-700 text-sm">4. Mode OFF (Tidak Aktif / Bebas)</span>
                </div>
                <p className="leading-relaxed">Fitur Fullscreen paksa dan Blokir Layar dinonaktifkan sepenuhnya untuk semua peserta. Siswa bebas keluar-masuk layar tanpa terkunci.</p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button 
                type="button" 
                onClick={() => setShowPanduanModal(false)}
                className="bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs px-5 py-2 rounded-lg transition"
              >
                Tutup Panduan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
