'use client';

import { useState, useEffect } from 'react';
import { Users, UserCircle, ChevronRight, ChevronDown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';

export default function TesLoginPage() {
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [siswaList, setSiswaList] = useState<any[]>([]);
  const [selectedKelas, setSelectedKelas] = useState('');
  const [selectedSiswaId, setSelectedSiswaId] = useState('');
  const [isLoadingKelas, setIsLoadingKelas] = useState(true);
  const [isLoadingSiswa, setIsLoadingSiswa] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [appName, setAppName] = useState('CBT B-TEK');
  const [appLogo, setAppLogo] = useState('/logo.png');
  const router = useRouter();

  const updateFavicon = (url: string) => {
    if (typeof document === 'undefined') return;
    let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = url || '/logo.png';
  };

  useEffect(() => {
    const cached = localStorage.getItem('cbt_app_name');
    if (cached) {
      setAppName(cached);
      document.title = `${cached} - Login Peserta`;
    }
    const cachedLogo = localStorage.getItem('cbt_app_logo');
    if (cachedLogo) {
      setAppLogo(cachedLogo);
      updateFavicon(cachedLogo);
    }

    const fetchInit = async () => {
      try {
        const [{ data: pengData }, { data: kData, error: kErr }] = await Promise.all([
          supabase.from('pengaturan').select('kunci, nilai').in('kunci', ['nama_aplikasi', 'logo_aplikasi']),
          supabase.from('kelas').select('id, nama_kelas').order('nama_kelas', { ascending: true })
        ]);

        if (pengData) {
          const nameItem = pengData.find((d: any) => d.kunci === 'nama_aplikasi');
          if (nameItem?.nilai) {
            setAppName(nameItem.nilai);
            localStorage.setItem('cbt_app_name', nameItem.nilai);
            document.title = `${nameItem.nilai} - Login Peserta`;
          }
          const logoItem = pengData.find((d: any) => d.kunci === 'logo_aplikasi');
          if (logoItem?.nilai) {
            setAppLogo(logoItem.nilai);
            localStorage.setItem('cbt_app_logo', logoItem.nilai);
            updateFavicon(logoItem.nilai);
          }
        }

        if (kErr) {
          setErrorMsg('Gagal memuat daftar kelas. Periksa koneksi internet Anda.');
        } else if (kData) {
          const cleanKelas = kData.filter((k: any) => !k.nama_kelas?.startsWith('Kelas Demo'));
          setKelasList(cleanKelas);
        }
      } catch (err) {
        console.error('Error memuat data awal /tes:', err);
      } finally {
        setIsLoadingKelas(false);
      }
    };

    fetchInit();
  }, []);

  const handleKelasChange = async (kelasId: string) => {
    setSelectedKelas(kelasId);
    setSelectedSiswaId('');
    setSiswaList([]);
    setErrorMsg('');

    if (!kelasId) return;

    setIsLoadingSiswa(true);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, nama, username, status_login')
        .eq('role', 'siswa')
        .eq('kelas_id', kelasId)
        .order('nama', { ascending: true });

      if (error) {
        setErrorMsg('Gagal memuat daftar nama siswa.');
      } else if (data) {
        const cleanSiswa = data.filter((s: any) => !s.username?.startsWith('demo_'));
        setSiswaList(cleanSiswa);
      }
    } catch (err) {
      console.error('Error memuat siswa:', err);
      setErrorMsg('Terjadi kesalahan saat mengambil daftar siswa.');
    } finally {
      setIsLoadingSiswa(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedKelas) {
      setErrorMsg('Silakan pilih Kelas terlebih dahulu!');
      return;
    }
    if (!selectedSiswaId) {
      setErrorMsg('Silakan pilih Nama Peserta terlebih dahulu!');
      return;
    }

    setIsSubmitting(true);

    try {
      const { data, error } = await supabase
        .from('users')
        .select('*, kelas(nama_kelas)')
        .eq('id', selectedSiswaId)
        .eq('role', 'siswa')
        .maybeSingle();

      if (error) {
        setErrorMsg(`Gagal terhubung ke database: ${error.message || 'Periksa koneksi internet'}`);
        setIsSubmitting(false);
        return;
      }

      if (!data) {
        setErrorMsg('Data peserta tidak ditemukan. Silakan muat ulang halaman.');
        setIsSubmitting(false);
        return;
      }

      if (data.status_login === '1') {
        setErrorMsg('Akun atas nama ini sedang aktif di perangkat lain! Hubungi pengawas jika Anda ingin mereset sesi login.');
        setIsSubmitting(false);
        return;
      }

      try {
        await supabase.from('users').update({ status_login: '1' }).eq('id', data.id);
        await supabase.from('log').insert({ user_id: data.id, aktivitas: 'Login Aplikasi (Mode Pilih Nama /tes)' });
      } catch (e) {
        console.warn('Gagal mencatat status_login/log:', e);
      }

      const loggedInUser = { ...data, status_login: '1' };
      localStorage.setItem('cbt_user', JSON.stringify(loggedInUser));
      localStorage.setItem('cbt_login_source', '/tes');

      router.push('/token');
    } catch (err: any) {
      console.error(err);
      setErrorMsg(`Terjadi kesalahan sistem: ${err?.message || 'Gagal memproses login'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col font-sans relative overflow-hidden bg-slate-50 text-slate-800 selection:bg-blue-100 selection:text-blue-900">
      {/* Dynamic Soft Ambient Dots / Lighting */}
      <div className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] bg-blue-400/10 rounded-full filter blur-[100px] pointer-events-none"></div>
      <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] bg-red-400/10 rounded-full filter blur-[100px] pointer-events-none"></div>

      {/* Header Bagian Atas */}
      <header className="relative z-10 bg-gradient-to-r from-blue-700 via-indigo-700 to-red-600 text-white p-4 shadow-md flex justify-between items-center border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden bg-white p-1 flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
            <img
              src={appLogo}
              alt="Logo"
              className="w-full h-full object-contain aspect-square"
              onError={(e) => { (e.target as any).src = '/logo.png'; }}
            />
          </div>
          <div>
            <h1 className="text-base md:text-lg font-bold tracking-wide text-white leading-tight">{appName}</h1>
            <p className="text-xs text-blue-100/90 font-medium">Platform Ujian Berbasis Komputer</p>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center p-4 relative z-10 my-4 sm:my-8">
        <div className="w-full max-w-md">
          <div className="bg-white border border-slate-200/90 p-8 sm:p-10 rounded-3xl shadow-[0_20px_50px_rgba(30,58,138,0.09)] relative overflow-hidden">
            {/* Top Border Accent Biru-Merah */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-red-600"></div>

            {/* Logo Utama Terpusat di Card */}
            <div className="text-center mb-6 pt-2">
              <div className="w-20 h-20 mx-auto mb-3 bg-white rounded-2xl p-2 shadow-md border border-slate-200 flex items-center justify-center transition-transform hover:scale-105 duration-200">
                <img
                  src={appLogo}
                  alt="Logo"
                  className="w-full h-full object-contain aspect-square"
                  onError={(e) => { (e.target as any).src = '/logo.png'; }}
                />
              </div>
              <h2 className="text-2xl font-black text-slate-800 mb-1 tracking-tight">Login Peserta Ujian</h2>
              <p className="text-slate-500 text-xs font-medium">Pilih kelas dan nama Anda untuk memulai ujian</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              {/* Dropdown Kelas */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Pilih Kelas</label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-400 group-focus-within:text-blue-600 transition-colors">
                    <Users className="w-5 h-5" />
                  </div>
                  <select
                    value={selectedKelas}
                    onChange={(e) => handleKelasChange(e.target.value)}
                    disabled={isLoadingKelas || isSubmitting}
                    className="w-full pl-10 pr-10 py-3 bg-slate-50 border-2 border-slate-200 rounded-xl focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/10 outline-none text-slate-800 text-sm font-semibold transition-all appearance-none cursor-pointer disabled:opacity-60"
                  >
                    <option value="">
                      {isLoadingKelas ? 'Memuat daftar kelas...' : '-- Pilih Kelas --'}
                    </option>
                    {kelasList.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama_kelas}
                      </option>
                    ))}
                  </select>
                  <div className="absolute inset-y-0 right-0 flex items-center pr-3.5 pointer-events-none text-slate-400">
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              </div>

              {/* Dropdown Nama Siswa */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Pilih Nama Peserta</label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-400 group-focus-within:text-blue-600 transition-colors">
                    <UserCircle className="w-5 h-5" />
                  </div>
                  <select
                    value={selectedSiswaId}
                    onChange={(e) => {
                      setSelectedSiswaId(e.target.value);
                      setErrorMsg('');
                    }}
                    disabled={!selectedKelas || isLoadingSiswa || isSubmitting}
                    className="w-full pl-10 pr-10 py-3 bg-slate-50 border-2 border-slate-200 rounded-xl focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/10 outline-none text-slate-800 text-sm font-semibold transition-all appearance-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {!selectedKelas
                        ? '-- Pilih Kelas Terlebih Dahulu --'
                        : isLoadingSiswa
                          ? 'Memuat daftar nama...'
                          : siswaList.length === 0
                            ? '-- Belum Ada Siswa di Kelas Ini --'
                            : '-- Pilih Nama Anda --'}
                    </option>
                    {siswaList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama}
                      </option>
                    ))}
                  </select>
                  <div className="absolute inset-y-0 right-0 flex items-center pr-3.5 pointer-events-none text-slate-400">
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 rounded-xl text-xs font-semibold animate-pulse">
                  {errorMsg}
                </div>
              )}

              {/* Tombol Login */}
              <button
                type="submit"
                disabled={isSubmitting || !selectedKelas || !selectedSiswaId}
                className="w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-red-600 hover:from-blue-700 hover:via-indigo-700 hover:to-red-700 text-white py-3.5 rounded-xl font-black text-sm shadow-lg shadow-blue-600/25 hover:shadow-blue-600/40 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 group mt-5 uppercase tracking-wider"
              >
                {isSubmitting ? 'Memproses...' : (
                  <>
                    <span>LOGIN</span>
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="text-center mt-6">
            <p className="text-xs text-slate-400 font-semibold tracking-wide">
              &copy; {new Date().getFullYear()} {appName} by @budhii12
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
