'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData, getWaliKelasInfo } from '@/lib/demo-filter';
import { normalizeSoalList, isBenarSalahJawabBenar, getSoalBobot, roundBobot, formatBobot } from '@/lib/soal-helper';
import { MonitorPlay, Search, RefreshCw, PowerOff, CheckCircle2, Clock, XCircle, Trash2, MessageSquare, Megaphone, Send, X, AlertTriangle, StopCircle, Plus, Minus, Timer, ShieldCheck } from 'lucide-react';
import clsx from 'clsx';

// Koleksi Stiker & Animasi Teguran Pengawas
const DAFTAR_STIKER = [
  { id: 'jangan_ribut', emoji: '🤫', label: 'Jangan Ribut', sublabel: 'Harap tenang & hening', defaultMsg: 'Harap tenang dan jangan berisik atau berbicara di dalam ruang ujian!', badgeColor: 'bg-amber-100 text-amber-900 border-amber-300' },
  { id: 'fokus_layar', emoji: '👀', label: 'Fokus Layar', sublabel: 'Jangan menoleh kanan-kiri', defaultMsg: 'Harap fokus ke layar laptop masing-masing dan jangan menoleh ke samping!', badgeColor: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
  { id: 'dilarang_nyontek', emoji: '🚫', label: 'Dilarang Nyontek', sublabel: 'Kerjakan mandiri & jujur', defaultMsg: 'Dilarang bekerja sama, menyontek, atau memberi kode jawaban ke teman!', badgeColor: 'bg-rose-100 text-rose-900 border-rose-300' },
  { id: 'buka_tab', emoji: '⚠️', label: 'Dilarang Buka Tab', sublabel: 'Hanya layar ujian', defaultMsg: 'Dilarang membuka tab browser lain atau aplikasi tambahan selama ujian!', badgeColor: 'bg-red-100 text-red-900 border-red-300' },
  { id: 'duduk_tegak', emoji: '🪑', label: 'Duduk Tegak', sublabel: 'Posisi rapi & tertib', defaultMsg: 'Harap duduk tegak, tertib, dan pastikan wajah Anda tampak jelas di layar!', badgeColor: 'bg-sky-100 text-sky-900 border-sky-300' },
  { id: 'waktu_habis', emoji: '⏳', label: 'Waktu Mau Habis', sublabel: 'Periksa sisa jawaban', defaultMsg: 'Waktu pengerjaan ujian segera berakhir, harap periksa kembali seluruh jawaban Anda!', badgeColor: 'bg-yellow-100 text-yellow-900 border-yellow-300' },
  { id: 'semangat', emoji: '💪', label: 'Tetap Semangat', sublabel: 'Teliti & percaya diri', defaultMsg: 'Tetap tenang dan teliti dalam membaca soal, kalian pasti bisa mengerjakan dengan baik!', badgeColor: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  { id: 'pengumuman', emoji: '📢', label: 'Pengumuman', sublabel: 'Informasi pengawas', defaultMsg: 'Perhatian untuk seluruh peserta ujian, harap dengarkan arahan pengawas!', badgeColor: 'bg-purple-100 text-purple-900 border-purple-300' },
];

export default function PantauSiswaPage() {
  const [siswa, setSiswa] = useState<any[]>([]);
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [selectedKelas, setSelectedKelas] = useState('ALL');
  const [isWaliScope, setIsWaliScope] = useState(false);
  const [paketList, setPaketList] = useState<any[]>([]);
  const [soalPerPaket, setSoalPerPaket] = useState<Record<string, Set<string>>>({});
  const [hasilUserIds, setHasilUserIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  
  // State Kirim Pesan Teguran / Broadcast dengan Animasi Stiker
  const [modalPesan, setModalPesan] = useState<{
    isOpen: boolean;
    targetSiswa: any | null;
    pesan: string;
    stiker?: string;
  }>({
    isOpen: false,
    targetSiswa: null,
    pesan: '',
    stiker: 'jangan_ribut'
  });
  const [isSendingPesan, setIsSendingPesan] = useState(false);

  // State Henti Paksa Ujian Siswa
  const [modalHentiPaksa, setModalHentiPaksa] = useState<{
    isOpen: boolean;
    siswa: any | null;
    paketId: string;
    isProcessing: boolean;
  }>({
    isOpen: false,
    siswa: null,
    paketId: '',
    isProcessing: false
  });

  // State Atur Waktu Siswa Individual (+ / -)
  const [modalAturWaktu, setModalAturWaktu] = useState<{
    isOpen: boolean;
    siswa: any | null;
    tipeAksi: 'tambah' | 'kurang';
    menit: number;
    alasan: string;
    isProcessing: boolean;
  }>({
    isOpen: false,
    siswa: null,
    tipeAksi: 'tambah',
    menit: 10,
    alasan: 'Kompensasi kendala laptop / lowbatt',
    isProcessing: false
  });

  // State Atur Waktu Massal Seluruh Siswa (+ / -)
  const [modalWaktuMassal, setModalWaktuMassal] = useState<{
    isOpen: boolean;
    paketId: string;
    tipeAksi: 'tambah' | 'kurang';
    menit: number;
    alasan: string;
    isProcessing: boolean;
  }>({
    isOpen: false,
    paketId: 'SEMUA',
    tipeAksi: 'tambah',
    menit: 10,
    alasan: 'Kompensasi gangguan teknis / jaringan bersama',
    isProcessing: false
  });

  // State Modal Reset Ujian (Spesifik Paket / Semua Paket)
  const [modalResetUjian, setModalResetUjian] = useState<{
    isOpen: boolean;
    siswa: any | null;
    paketId: string;
    mode: 'single' | 'all';
    riwayatPaket: any[];
    isLoadingRiwayat: boolean;
    isProcessing: boolean;
  }>({
    isOpen: false,
    siswa: null,
    paketId: '',
    mode: 'single',
    riwayatPaket: [],
    isLoadingRiwayat: false,
    isProcessing: false
  });

  useEffect(() => {
    fetchData(true, true);
  }, []);

  const fetchData = async (showLoading = true, includeStatic = true) => {
    if (showLoading) setIsLoading(true);
    setIsRefreshing(true);
    
    try {
      const { isWaliKelas, allowedKelasIds } = getWaliKelasInfo();
      setIsWaliScope(isWaliKelas);

      let userQuery = supabase
        .from('users')
        .select('id, username, nama, kelas_id, status_login, status_ujian, sisa_waktu, jawaban_sementara, paket_aktif_id, kelas(nama_kelas), paket:paket_aktif_id(id, nama_paket, durasi_menit)')
        .eq('role', 'siswa')
        .order('status_login', { ascending: false }) // Yang online di atas
        .order('nama');

      if (isWaliKelas && allowedKelasIds.length > 0) {
        userQuery = userQuery.in('kelas_id', allowedKelasIds);
      }

      let { data } = await userQuery;
        
      data = filterDemoData(data, 'users');
      if (data) setSiswa(data);

      if (includeStatic) {
        let { data: kData } = await supabase
          .from('kelas')
          .select('id, nama_kelas')
          .order('nama_kelas', { ascending: true });
        kData = filterDemoData(kData, 'kelas');
        if (kData) {
          setKelasList(kData);
          if (isWaliKelas && kData.length === 1) {
            setSelectedKelas(kData[0].id);
          }
        }

        const { data: pData } = await supabase
          .from('paket')
          .select('id, nama_paket, durasi_menit, status')
          .order('created_at', { ascending: false });
        if (pData) setPaketList(pData);

        const { data: psData } = await supabase
          .from('paket_soal')
          .select('paket_id, soal_id');
        if (psData) {
          const pMap: Record<string, Set<string>> = {};
          psData.forEach((ps: any) => {
            if (!pMap[ps.paket_id]) {
              pMap[ps.paket_id] = new Set();
            }
            pMap[ps.paket_id].add(ps.soal_id);
          });
          setSoalPerPaket(pMap);
        }
      }

      const { data: hData } = await supabase
        .from('hasil')
        .select('user_id');
      if (hData) {
        setHasilUserIds(new Set(hData.map((h: any) => h.user_id)));
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoading(false);
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const handleResetMassalSiswaTanpaHasil = async () => {
    const scopedList = selectedKelas === 'ALL' ? siswa : siswa.filter(s => s.kelas_id === selectedKelas);
    const targetSiswa = scopedList.filter(s => s.status_ujian === 'Selesai' && !hasilUserIds.has(s.id));
    if (targetSiswa.length === 0) return;

    if (!confirm(`Terdapat ${targetSiswa.length} siswa berstatus 'Selesai' tetapi hasil ujiannya tidak ada di database. Yakin ingin mereset status ujian mereka ke 'Belum Ujian' agar siswa dapat mengikuti ujian kembali?`)) {
      return;
    }

    try {
      const ids = targetSiswa.map(s => s.id);
      const { error } = await supabase
        .from('users')
        .update({ status_ujian: 'Belum Ujian', status_login: '0', jawaban_sementara: {} })
        .in('id', ids);

      if (error) throw error;
      alert(`Berhasil mereset ${ids.length} siswa! Status mereka kini kembali menjadi 'Belum Ujian' dan dapat mengikuti ujian lagi.`);
      fetchData(false);
    } catch (err: any) {
      alert('Gagal mereset siswa: ' + err.message);
    }
  };

  const handleOpenHentiPaksa = (s: any) => {
    const defaultPaketId = s.paket_aktif_id || s.paket?.id || (paketList.find(p => p.status === 'Aktif')?.id) || (paketList[0]?.id) || '';
    setModalHentiPaksa({
      isOpen: true,
      siswa: s,
      paketId: defaultPaketId,
      isProcessing: false
    });
  };

  const handleExecuteHentiPaksa = async () => {
    const s = modalHentiPaksa.siswa;
    const paketId = modalHentiPaksa.paketId;
    if (!s || !paketId) {
      alert('Pilih paket ujian terlebih dahulu!');
      return;
    }

    setModalHentiPaksa(prev => ({ ...prev, isProcessing: true }));

    try {
      // 0. PENGAMAN ANTI-TIMPA: Cek terlebih dahulu apakah siswa SUDAH menyelesaikan ujian & punya hasil di database!
      const { data: existingHasil } = await supabase
        .from('hasil')
        .select('id, skor_akhir, detail_jawaban')
        .eq('user_id', s.id)
        .eq('paket_id', paketId)
        .maybeSingle();

      if (existingHasil) {
        await supabase
          .from('users')
          .update({
            status_ujian: 'Selesai',
            status_login: '0',
            jawaban_sementara: {},
            sisa_waktu: null,
            paket_aktif_id: null
          })
          .eq('id', s.id);

        setModalHentiPaksa({ isOpen: false, siswa: null, paketId: '', isProcessing: false });
        await fetchData(false);
        alert(
          `ℹ️ Peserta "${s.nama}" ternyata SUDAH menyelesaikan ujian sebelumnya!\n\n• Skor Akhir Asli: ${existingHasil.skor_akhir}\n• Nilai asli siswa tetap dipertahankan (TIDAK ditimpa) dan statusnya telah disinkronkan menjadi Selesai.`
        );
        return;
      }

      // 1. Ambil jawaban_sementara & sisa_waktu TERBARU langsung dari database (jangan hanya mengandalkan state lama di layar)
      const { data: freshUserRow } = await supabase
        .from('users')
        .select('jawaban_sementara, sisa_waktu')
        .eq('id', s.id)
        .maybeSingle();

      const freshJawaban =
        freshUserRow?.jawaban_sementara && Object.keys(freshUserRow.jawaban_sementara).length > 0
          ? freshUserRow.jawaban_sementara
          : (s.jawaban_sementara || {});
      const freshSisaWaktu = freshUserRow?.sisa_waktu ?? s.sisa_waktu ?? 0;

      // 2. Ambil butir-butir soal dari paket ujian
      const { data: pSoalData, error: errSoal } = await supabase
        .from('paket_soal')
        .select('soal(*)')
        .eq('paket_id', paketId);

      if (errSoal) throw errSoal;

      const soalList = normalizeSoalList((pSoalData || []).map((r: any) => r.soal));
      const jawaban = freshJawaban;

      // 2. Kalkulasi Skor Siswa secara presisi
      let totalSkorBenar = 0;
      let totalSkorMaks = 0;
      let hasEssayOrIsian = false;

      soalList.forEach((soal: any) => {
        const bobot = getSoalBobot(soal);
        totalSkorMaks += bobot;

        if (soal.tipe === 'Essay' || soal.tipe === 'Isian') {
          hasEssayOrIsian = true;
        }

        const jwbSiswa = jawaban[soal.id];
        if (jwbSiswa === undefined || jwbSiswa === null || jwbSiswa === '') return;

        if (soal.tipe === 'Benar/Salah') {
          if (isBenarSalahJawabBenar(soal, jwbSiswa)) {
            totalSkorBenar += bobot;
          }
        } else if (soal.tipe === 'PG') {
          if (typeof jwbSiswa === 'string' && jwbSiswa.trim().toUpperCase() === (soal.kunci || '').trim().toUpperCase()) {
            totalSkorBenar += bobot;
          }
        } else if (soal.tipe === 'PG Kompleks') {
          const kunciArr = (soal.kunci || '').split(',').map((k: string) => k.trim().toUpperCase());
          let benarCount = 0;
          if (Array.isArray(jwbSiswa)) {
            jwbSiswa.forEach((j: string) => {
              if (kunciArr.includes(String(j).toUpperCase())) benarCount++;
            });
            if (kunciArr.length > 0) {
              totalSkorBenar += (benarCount / kunciArr.length) * bobot;
            }
          }
        } else if (soal.tipe === 'Menjodohkan') {
          try {
            const kunciAsli = JSON.parse(soal.kunci || '[]');
            let benarCount = 0;
            if (Array.isArray(jwbSiswa)) {
              jwbSiswa.forEach((j: any) => {
                if (kunciAsli.find((k: any) => k.premisId === j.premisId && k.responsId === j.responsId)) {
                  benarCount++;
                }
              });
            }
            if (kunciAsli.length > 0) {
              totalSkorBenar += (benarCount / kunciAsli.length) * bobot;
            }
          } catch (e) {}
        } else if (soal.tipe === 'Isian') {
          if (soal.kunci && String(jwbSiswa).toLowerCase().trim() === soal.kunci.toLowerCase().trim()) {
            totalSkorBenar += bobot;
          }
        }
      });

      const skorAkhir = totalSkorMaks > 0 ? roundBobot((totalSkorBenar / totalSkorMaks) * 100, 2) : 0;
      const statusKoreksi = hasEssayOrIsian ? 'Menunggu Koreksi' : 'Selesai';

      // 3. Simpan Hasil ke tabel 'hasil' (sudah dipastikan belum ada hasil sebelumnya)
      const { error: errInsertHasil } = await supabase
        .from('hasil')
        .insert({
          user_id: s.id,
          paket_id: paketId,
          waktu_sisa: freshSisaWaktu,
          detail_jawaban: jawaban,
          skor_akhir: skorAkhir,
          status_koreksi: statusKoreksi,
          cheat_count: 0
        });
      if (errInsertHasil) throw errInsertHasil;

      // 4. Ubah status siswa menjadi Selesai & logout
      const { error: errUser } = await supabase
        .from('users')
        .update({
          status_ujian: 'Selesai',
          status_login: '0',
          jawaban_sementara: {}
        })
        .eq('id', s.id);
      if (errUser) throw errUser;

      // 5. Catat log aktivitas
      await supabase.from('log').insert({
        user_id: s.id,
        aktivitas: `HENTI_PAKSA:::Ujian dihentikan paksa oleh Proktor. Skor Akhir: ${skorAkhir}. Jawaban tersimpan ke Hasil Ujian.`
      });

      setModalHentiPaksa({ isOpen: false, siswa: null, paketId: '', isProcessing: false });
      await fetchData(false);
      alert(`Ujian peserta "${s.nama}" BERHASIL DIHENTIKAN PAKSA!\n\n• Skor Akhir: ${skorAkhir}\n• Jumlah Jawaban: ${Object.keys(jawaban).length} butir tersimpan\n• Status: Selesai (tersimpan di menu Hasil Ujian)`);
    } catch (err: any) {
      console.error('Error henti paksa:', err);
      alert('Gagal menghentikan paksa ujian: ' + (err.message || 'Terjadi kesalahan sistem'));
      setModalHentiPaksa(prev => ({ ...prev, isProcessing: false }));
    }
  };

  const handleResetLogin = async (id: string, nama: string) => {
    if (!confirm(`Paksa logout / Reset sesi ujian untuk ${nama}?`)) return;
    
    try {
      await supabase.from('users').update({ status_login: '0' }).eq('id', id);
      fetchData(false);
      alert('Status login berhasil direset.');
    } catch (error) {
      alert('Gagal mereset status login.');
    }
  };

  const handleOpenResetUjian = async (s: any) => {
    const defaultPaketId = s.paket_aktif_id || (paketList.find(p => p.status === 'Aktif')?.id) || (paketList[0]?.id) || '';
    
    setModalResetUjian({
      isOpen: true,
      siswa: s,
      paketId: defaultPaketId,
      mode: 'single',
      riwayatPaket: [],
      isLoadingRiwayat: true,
      isProcessing: false
    });

    try {
      const { data: userHasil } = await supabase
        .from('hasil')
        .select('id, paket_id, skor_akhir, created_at, paket(id, nama_paket)')
        .eq('user_id', s.id);

      const riwayat = userHasil || [];
      let targetPaket = defaultPaketId;
      if (!s.paket_aktif_id && riwayat.length > 0) {
        targetPaket = riwayat[riwayat.length - 1].paket_id;
      }

      setModalResetUjian(prev => ({
        ...prev,
        riwayatPaket: riwayat,
        paketId: prev.paketId || targetPaket,
        isLoadingRiwayat: false
      }));
    } catch (e) {
      console.error('Gagal mengambil riwayat hasil siswa:', e);
      setModalResetUjian(prev => ({ ...prev, isLoadingRiwayat: false }));
    }
  };

  const handleExecuteResetUjian = async () => {
    const s = modalResetUjian.siswa;
    if (!s) return;

    if (modalResetUjian.mode === 'single' && !modalResetUjian.paketId) {
      alert('Silakan pilih paket ujian yang ingin direset!');
      return;
    }

    setModalResetUjian(prev => ({ ...prev, isProcessing: true }));

    try {
      if (modalResetUjian.mode === 'single') {
        const targetPaketId = modalResetUjian.paketId;
        const targetPaketObj = paketList.find(p => p.id === targetPaketId);
        const namaPaket = targetPaketObj?.nama_paket || 'Paket Ujian';

        // 1. Hapus HANYA hasil ujian untuk paket ini (PAKET LAIN TETAP AMAN)
        const { error: errDel } = await supabase
          .from('hasil')
          .delete()
          .eq('user_id', s.id)
          .eq('paket_id', targetPaketId);

        if (errDel) throw errDel;

        // 2. Bersihkan sesi ujian siswa di tabel users
        await supabase
          .from('users')
          .update({
            status_ujian: 'Belum Ujian',
            status_login: '0',
            paket_aktif_id: null,
            jawaban_sementara: {},
            sisa_waktu: null
          })
          .eq('id', s.id);

        alert(`✅ Ujian paket "${namaPaket}" untuk siswa ${s.nama} berhasil direset!\n\nSiswa sekarang dapat mengikuti ujian paket ini dari awal. Nilai ujian untuk paket lainnya tetap tersimpan aman.`);
      } else {
        // Mode 'all': Reset semua paket
        const { error: errDel } = await supabase
          .from('hasil')
          .delete()
          .eq('user_id', s.id);

        if (errDel) throw errDel;

        await supabase
          .from('users')
          .update({
            status_ujian: 'Belum Ujian',
            status_login: '0',
            paket_aktif_id: null,
            jawaban_sementara: {},
            sisa_waktu: null
          })
          .eq('id', s.id);

        alert(`✅ Seluruh hasil ujian untuk siswa ${s.nama} telah direset.`);
      }

      setModalResetUjian(prev => ({ ...prev, isOpen: false }));
      fetchData(false);
    } catch (error: any) {
      console.error(error);
      alert('Gagal mereset ujian: ' + (error?.message || 'Terjadi kesalahan'));
      setModalResetUjian(prev => ({ ...prev, isProcessing: false }));
    }
  };

  const handleKirimPesan = async () => {
    if (!modalPesan.pesan.trim()) return alert('Pesan teguran tidak boleh kosong!');
    setIsSendingPesan(true);
    try {
      const payload = JSON.stringify({
        pesan: modalPesan.pesan.trim(),
        stiker: modalPesan.stiker || 'jangan_ribut'
      });

      if (modalPesan.targetSiswa) {
        // Kirim teguran & stiker ke siswa tertentu via log aktivitas
        const { error } = await supabase.from('log').insert({
          user_id: modalPesan.targetSiswa.id,
          aktivitas: `PESAN_PENGAWAS:::${payload}`
        });
        if (error) throw error;
        alert(`Teguran & animasi stiker berhasil dikirim ke layar ${modalPesan.targetSiswa.nama}!`);
      } else if (isWaliScope) {
        // Akun Wali Kelas / Guru: kirim pengumuman hanya ke murid di kelasnya yang sedang aktif ujian
        const targetKelasSiswa = siswa.filter(s => s.status_login === '1' || s.status_ujian === 'Mengerjakan Ujian');
        if (targetKelasSiswa.length === 0) {
          alert('Belum ada siswa kelas Anda yang sedang aktif ujian saat ini.');
          setIsSendingPesan(false);
          return;
        }
        const logPayloads = targetKelasSiswa.map(s => ({
          user_id: s.id,
          aktivitas: `PESAN_PENGAWAS:::${payload}`
        }));
        const { error } = await supabase.from('log').insert(logPayloads);
        if (error) throw error;
        alert(`Pengumuman berhasil disiarkan ke ${targetKelasSiswa.length} peserta ujian di kelas Anda!`);
      } else {
        // Kirim broadcast pengumuman & stiker ke seluruh peserta via pengaturan
        const { error } = await supabase.from('pengaturan').upsert({
          kunci: 'pesan_broadcast',
          nilai: JSON.stringify({
            id: Date.now(),
            pesan: modalPesan.pesan.trim(),
            stiker: modalPesan.stiker || 'pengumuman',
            waktu: new Date().toISOString(),
            pengirim: 'Pengawas Ujian'
          })
        }, { onConflict: 'kunci' });
        if (error) throw error;
        alert('Pengumuman dengan animasi stiker berhasil disiarkan ke SEMUA peserta ujian!');
      }
      setModalPesan({ isOpen: false, targetSiswa: null, pesan: '', stiker: 'jangan_ribut' });
    } catch (err: any) {
      console.error(err);
      alert('Gagal mengirim pesan: ' + (err.message || 'Koneksi bermasalah'));
    }
    setIsSendingPesan(false);
  };

  const handleExecuteAturWaktu = async () => {
    if (!modalAturWaktu.siswa) return;
    const s = modalAturWaktu.siswa;
    const menit = Math.max(1, modalAturWaktu.menit || 1);
    const deltaDetik = modalAturWaktu.tipeAksi === 'tambah' ? menit * 60 : -(menit * 60);
    const durasiAwal = s.sisa_waktu > 0 ? s.sisa_waktu : (s.paket?.durasi_menit || 60) * 60;
    const waktuBaru = Math.max(10, durasiAwal + deltaDetik);

    setModalAturWaktu(prev => ({ ...prev, isProcessing: true }));

    try {
      // 1. Update sisa_waktu siswa di tabel users
      const { error: errUpdate } = await supabase
        .from('users')
        .update({ sisa_waktu: waktuBaru })
        .eq('id', s.id);
      if (errUpdate) throw errUpdate;

      // 2. Catat ke tabel log untuk realtime trigger ke browser siswa
      const { error: errLog } = await supabase
        .from('log')
        .insert({
          user_id: s.id,
          aktivitas: `UBAH_WAKTU:::${deltaDetik}:::${modalAturWaktu.alasan.trim() || 'Penyesuaian oleh Proktor'}`
        });
      if (errLog) throw errLog;

      // Update state lokal
      setSiswa(prev => prev.map(item => item.id === s.id ? { ...item, sisa_waktu: waktuBaru } : item));
      setModalAturWaktu({ isOpen: false, siswa: null, tipeAksi: 'tambah', menit: 10, alasan: '', isProcessing: false });
      alert(`Waktu ujian untuk "${s.nama}" berhasil ${modalAturWaktu.tipeAksi === 'tambah' ? 'DITAMBAH' : 'DIKURANGI'} ${menit} menit!\n\nSisa waktu baru: ~${Math.floor(waktuBaru / 60)} menit.`);
    } catch (err: any) {
      console.error('Error atur waktu siswa:', err);
      alert('Gagal mengatur waktu: ' + (err.message || 'Terjadi kesalahan sistem'));
      setModalAturWaktu(prev => ({ ...prev, isProcessing: false }));
    }
  };

  const handleExecuteWaktuMassal = async () => {
    const menit = Math.max(1, modalWaktuMassal.menit || 1);
    const deltaDetik = modalWaktuMassal.tipeAksi === 'tambah' ? menit * 60 : -(menit * 60);

    setModalWaktuMassal(prev => ({ ...prev, isProcessing: true }));

    try {
      // 1. Tentukan target siswa yang sedang ujian
      const siswaTarget = siswa.filter(s => {
        if (s.status_ujian === 'Selesai') return false;
        if (modalWaktuMassal.paketId === 'SEMUA') return true;
        const pId = s.paket_aktif_id || s.paket?.id;
        return pId === modalWaktuMassal.paketId;
      });

      if (siswaTarget.length === 0) {
        alert('Tidak ditemukan siswa yang sedang aktif/mengerjakan pada target paket yang dipilih.');
        setModalWaktuMassal(prev => ({ ...prev, isProcessing: false }));
        return;
      }

      // 2. Update sisa_waktu seluruh siswa target di tabel users & log
      for (const s of siswaTarget) {
        const durasiAwal = s.sisa_waktu > 0 ? s.sisa_waktu : (s.paket?.durasi_menit || 60) * 60;
        const waktuBaru = Math.max(10, durasiAwal + deltaDetik);
        await supabase.from('users').update({ sisa_waktu: waktuBaru }).eq('id', s.id);
        await supabase.from('log').insert({
          user_id: s.id,
          aktivitas: `UBAH_WAKTU:::${deltaDetik}:::${modalWaktuMassal.alasan.trim() || 'Penyesuaian Massal Proktor'}`
        });
      }

      // 3. Upsert ke tabel pengaturan untuk sinkronisasi massal real-time (khusus Admin Utama agar tidak mengenai kelas lain)
      if (!isWaliScope) {
        await supabase.from('pengaturan').upsert({
          kunci: 'tambah_waktu_massal',
          nilai: JSON.stringify({
            id: Date.now(),
            paket_id: modalWaktuMassal.paketId,
            delta_detik: deltaDetik,
            alasan: modalWaktuMassal.alasan.trim() || 'Penyesuaian Massal Proktor',
            waktu: new Date().toISOString()
          })
        }, { onConflict: 'kunci' });
      }

      setModalWaktuMassal({ isOpen: false, paketId: 'SEMUA', tipeAksi: 'tambah', menit: 10, alasan: '', isProcessing: false });
      await fetchData(false);
      alert(`Waktu ujian massal BERHASIL ${modalWaktuMassal.tipeAksi === 'tambah' ? 'DITAMBAHKAN' : 'DIKURANGI'} ${menit} menit ke ${siswaTarget.length} siswa!`);
    } catch (err: any) {
      console.error('Error waktu massal:', err);
      alert('Gagal mengatur waktu massal: ' + (err.message || 'Terjadi kesalahan sistem'));
      setModalWaktuMassal(prev => ({ ...prev, isProcessing: false }));
    }
  };

  const kelasScopedSiswa = selectedKelas === 'ALL'
    ? siswa
    : siswa.filter(s => s.kelas_id === selectedKelas);

  const filteredSiswa = kelasScopedSiswa.filter(s => 
    s.nama?.toLowerCase().includes(search.toLowerCase()) || 
    s.username?.toLowerCase().includes(search.toLowerCase()) ||
    s.kelas?.nama_kelas?.toLowerCase().includes(search.toLowerCase())
  );

  const stats = {
    total: kelasScopedSiswa.length,
    online: kelasScopedSiswa.filter(s => s.status_login === '1').length,
    selesai: kelasScopedSiswa.filter(s => s.status_ujian === 'Selesai').length,
    belumMulai: kelasScopedSiswa.filter(s => s.status_ujian !== 'Selesai' && s.status_login !== '1').length,
  };

  const siswaTanpaHasil = kelasScopedSiswa.filter(s => s.status_ujian === 'Selesai' && !hasilUserIds.has(s.id));

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      
      {/* Header & Stats */}
      <div className="flex flex-col xl:flex-row gap-6">
        <div className="flex-1 bg-white p-6 rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 flex flex-col justify-center">
          <div className="flex justify-between items-start mb-2">
            <h2 className="text-xl font-extrabold text-slate-800 flex items-center gap-3">
              <div className="p-2 bg-indigo-50 rounded-lg text-indigo-600"><MonitorPlay size={24} /></div> 
              Live Monitoring Ujian
            </h2>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setModalWaktuMassal({
                  isOpen: true,
                  paketId: 'SEMUA',
                  tipeAksi: 'tambah',
                  menit: 10,
                  alasan: 'Kompensasi gangguan teknis / kendala bersama',
                  isProcessing: false
                })}
                className="flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2 rounded-lg font-bold text-xs md:text-sm transition-all shadow-md shadow-amber-500/20 active:scale-95"
                title="Tambah atau kurangi waktu ujian secara serentak untuk seluruh peserta"
              >
                <Timer size={16} />
                <span className="hidden sm:inline">⏱️ Waktu Massal</span>
              </button>
              <button 
                onClick={() => setModalPesan({ isOpen: true, targetSiswa: null, pesan: 'Perhatian untuk seluruh peserta ujian, harap dengarkan arahan pengawas!', stiker: 'pengumuman' })}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg font-bold text-xs md:text-sm transition-all shadow-md shadow-indigo-600/20 active:scale-95"
                title="Kirim pengumuman/pesan ke semua siswa yang sedang ujian"
              >
                <Megaphone size={16} />
                <span className="hidden sm:inline">Broadcast Pesan</span>
              </button>
              <button 
                onClick={() => fetchData(true)}
                disabled={isRefreshing}
                className="flex items-center gap-2 bg-slate-50 hover:bg-indigo-50 text-slate-500 hover:text-indigo-600 px-3.5 py-2 rounded-lg font-bold text-xs md:text-sm transition-all disabled:opacity-50 active:scale-95 border border-slate-200"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
                <span className="hidden sm:inline">{isRefreshing ? 'Menyinkronkan...' : 'Segarkan Data'}</span>
              </button>
            </div>
          </div>
          <p className="text-sm text-slate-500 font-medium ml-12">
            Pantau status pengerjaan ujian siswa. Klik tombol Segarkan Data untuk memperbarui data terbaru.
          </p>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-2 xl:pb-0 custom-scrollbar">
          <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-xl min-w-[140px] flex flex-col justify-center shadow-sm">
            <p className="text-emerald-600/80 text-xs font-bold uppercase tracking-wider mb-1 flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> Sedang Ujian</p>
            <h3 className="text-3xl font-black text-emerald-700">{stats.online}</h3>
          </div>
          <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl min-w-[140px] flex flex-col justify-center shadow-sm">
            <p className="text-blue-600/80 text-xs font-bold uppercase tracking-wider mb-1 flex items-center gap-1"><CheckCircle2 size={12}/> Sudah Selesai</p>
            <h3 className="text-3xl font-black text-blue-700">{stats.selesai}</h3>
          </div>
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl min-w-[140px] flex flex-col justify-center shadow-sm">
            <p className="text-slate-500/80 text-xs font-bold uppercase tracking-wider mb-1 flex items-center gap-1"><Clock size={12}/> Belum Mulai</p>
            <h3 className="text-3xl font-black text-slate-700">{stats.belumMulai}</h3>
          </div>
        </div>
      </div>

      {/* Banner Peringatan Siswa Selesai Tanpa Hasil */}
      {siswaTanpaHasil.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-amber-900 shadow-sm animate-in fade-in duration-300">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500 text-white rounded-xl shrink-0 shadow-md shadow-amber-500/20">
              <AlertTriangle size={22} />
            </div>
            <div>
              <div className="font-extrabold text-sm md:text-base text-amber-950">
                Perhatian: Ditemukan {siswaTanpaHasil.length} Siswa Berstatus Selesai Namun Hasil Belum Masuk Rekap
              </div>
              <div className="text-xs text-amber-800 font-medium mt-0.5">
                Siswa-siswa ini menyelesaikan ujian saat terjadi kendala penyimpanan database. Anda dapat mereset sesi mereka agar dapat mengikuti ujian kembali.
              </div>
            </div>
          </div>
          <button
            onClick={handleResetMassalSiswaTanpaHasil}
            className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs shadow-md shadow-amber-600/20 transition active:scale-95 shrink-0 flex items-center gap-2"
          >
            <RefreshCw size={15} /> Reset Status ke 'Belum Ujian' ({siswaTanpaHasil.length} Siswa)
          </button>
        </div>
      )}

      {/* Tabel Pemantauan */}
      <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 overflow-hidden flex flex-col min-h-[500px]">
        <div className="p-5 md:p-6 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50/50">
          <h3 className="text-lg font-bold text-slate-800">Status Peserta Ujian</h3>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
            <select
              value={selectedKelas}
              onChange={(e) => setSelectedKelas(e.target.value)}
              className="px-3.5 py-3 border-2 border-slate-200 rounded-xl bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 outline-none font-bold text-sm text-slate-700 cursor-pointer"
            >
              {(!isWaliScope || kelasList.length > 1) && (
                <option value="ALL">{isWaliScope ? '-- Semua Kelas Saya --' : '-- Semua Kelas --'}</option>
              )}
              {kelasList.map(k => (
                <option key={k.id} value={k.id}>{k.nama_kelas}</option>
              ))}
            </select>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
              <input 
                type="text" 
                placeholder="Cari nama siswa..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-11 pr-4 py-3 w-full border-2 border-slate-200 rounded-xl focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 outline-none font-medium text-sm transition-all bg-white"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto flex-1 custom-scrollbar">
          <table className="w-full text-left border-collapse text-sm whitespace-nowrap">
            <thead className="bg-white text-slate-500 sticky top-0 z-10 shadow-sm uppercase text-xs tracking-wider font-bold">
              <tr>
                <th className="p-4 border-b border-slate-100 w-16 text-center">No</th>
                <th className="p-4 border-b border-slate-100">Informasi Siswa</th>
                <th className="p-4 border-b border-slate-100">Sesi Login</th>
                <th className="p-4 border-b border-slate-100">Progres Ujian</th>
                <th className="p-4 border-b border-slate-100 text-center">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={5} className="p-12 text-center text-indigo-500 font-bold animate-pulse">Memuat data live monitoring...</td></tr>
              ) : filteredSiswa.length === 0 ? (
                <tr><td colSpan={5} className="p-12 text-center text-slate-400 font-medium">Tidak ada data peserta.</td></tr>
              ) : (
                filteredSiswa.map((s, idx) => {
                  const isOnline = s.status_login === '1';
                  const isSelesai = s.status_ujian === 'Selesai';
                  
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/50 transition-colors border-b border-slate-50 last:border-0 group">
                      <td className="p-4 text-center font-bold text-slate-400">{idx + 1}</td>
                      <td className="p-4">
                        <div className="font-black text-slate-800 text-base">{s.nama}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="font-mono text-xs font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">{s.username}</span>
                          <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100">{s.kelas?.nama_kelas || '-'}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        {isOnline ? (
                          <span className="bg-emerald-100 text-emerald-700 px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> Aktif
                          </span>
                        ) : (
                          <span className="bg-slate-100 text-slate-500 px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 border border-slate-200">
                            <XCircle size={14} /> Terputus / Belum Login
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        {isSelesai ? (
                          hasilUserIds.has(s.id) ? (
                            <div className="flex flex-col">
                              <span className="font-black text-blue-600 flex items-center gap-1"><CheckCircle2 size={16}/> Selesai</span>
                              <span className="text-xs font-medium text-slate-400 mt-0.5">Sudah submit hasil</span>
                            </div>
                          ) : (
                            <div className="flex flex-col">
                              <span className="font-bold text-amber-600 flex items-center gap-1"><AlertTriangle size={15}/> Selesai (Tanpa Rekap)</span>
                              <span className="text-[11px] font-medium text-amber-600 mt-0.5">Hasil belum tersimpan</span>
                            </div>
                          )
                        ) : isOnline || s.status_ujian === 'Mengerjakan Ujian' ? (
                          (() => {
                            const activePaketId = s.paket_aktif_id || s.paket?.id;
                            const soalSet = activePaketId ? soalPerPaket[activePaketId] : null;
                            const totalSoal = soalSet ? soalSet.size : 0;
                            const rawJwb = s.jawaban_sementara || {};
                            
                            // Hitung hanya kunci jawaban yang valid milik paket aktif siswa saat ini
                            const terjawabCount = soalSet && totalSoal > 0
                              ? Object.keys(rawJwb).filter(id => soalSet.has(id)).length
                              : Object.keys(rawJwb).length;
                              
                            const persen = totalSoal > 0 ? Math.round((terjawabCount / totalSoal) * 100) : 0;

                            return (
                              <div className="flex flex-col gap-1.5 min-w-[200px] max-w-[240px]">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-bold text-emerald-600 flex items-center gap-1.5 text-xs">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                                    Sedang Mengerjakan
                                  </span>
                                  {totalSoal > 0 && (
                                    <span className={clsx(
                                      "text-[10px] font-black px-1.5 py-0.5 rounded-full border shadow-2xs",
                                      persen === 100 
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                                        : persen >= 50 
                                          ? "bg-indigo-50 text-indigo-700 border-indigo-200" 
                                          : "bg-amber-50 text-amber-700 border-amber-200"
                                    )}>
                                      {persen}%
                                    </span>
                                  )}
                                </div>

                                {s.paket?.nama_paket && (
                                  <span className="text-[11px] font-bold text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded truncate" title={s.paket?.nama_paket}>
                                    📦 {s.paket?.nama_paket}
                                  </span>
                                )}

                                {/* Progress Bar Visual */}
                                {totalSoal > 0 && (
                                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200/60 shadow-inner">
                                    <div 
                                      className={clsx(
                                        "h-full rounded-full transition-all duration-500",
                                        persen === 100 
                                          ? "bg-emerald-500" 
                                          : persen >= 50 
                                            ? "bg-gradient-to-r from-blue-500 to-indigo-600" 
                                            : "bg-amber-500"
                                      )}
                                      style={{ width: `${Math.min(100, Math.max(0, persen))}%` }}
                                    />
                                  </div>
                                )}

                                <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
                                  <span className="font-bold text-slate-700">
                                    📝 {totalSoal > 0 ? `${terjawabCount} / ${totalSoal} Soal` : `${terjawabCount} Soal`}
                                  </span>
                                  {s.sisa_waktu > 0 ? (
                                    <span className="text-[10px] text-slate-500 font-semibold">⏱️ {Math.floor(s.sisa_waktu / 60)}m</span>
                                  ) : (
                                    <span className="text-[10px] text-rose-500 font-bold">⏱️ Habis</span>
                                  )}
                                </div>
                              </div>
                            );
                          })()
                        ) : (
                          <div className="flex flex-col gap-0.5">
                            <span className="text-slate-400 font-medium text-xs">Belum Mulai</span>
                            {s.paket?.nama_paket && (
                              <span className="text-[11px] text-slate-400 truncate max-w-xs">{s.paket?.nama_paket}</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button 
                            onClick={() => setModalPesan({ isOpen: true, targetSiswa: s, pesan: 'Harap tenang dan jangan berisik atau berbicara di dalam ruang ujian!', stiker: 'jangan_ribut' })}
                            className="text-xs bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white px-2.5 py-2 rounded-lg font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 active:scale-95"
                            title="Kirim Teguran / Pesan Langsung ke Layar Siswa"
                          >
                            <MessageSquare size={14} /> Teguran
                          </button>
                          {!isSelesai && (
                            <button 
                              onClick={() => setModalAturWaktu({
                                isOpen: true,
                                siswa: s,
                                tipeAksi: 'tambah',
                                menit: 10,
                                alasan: 'Kompensasi kendala laptop / lowbatt',
                                isProcessing: false
                              })}
                              className="text-xs bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white px-2.5 py-2 rounded-lg font-bold transition-all shadow-sm flex items-center justify-center gap-1 border border-amber-200 active:scale-95"
                              title="Tambah atau kurangi waktu ujian untuk siswa ini"
                            >
                              <Clock size={14} /> Waktu
                            </button>
                          )}
                          {!isSelesai && (
                            <button 
                              onClick={() => handleOpenHentiPaksa(s)}
                              className="text-xs bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white px-2.5 py-2 rounded-lg font-bold transition-all shadow-sm flex items-center justify-center gap-1 border border-rose-200 active:scale-95"
                              title="Hentikan paksa ujian siswa ini dan simpan jawaban saat ini langsung ke Hasil Ujian"
                            >
                              <StopCircle size={14} /> Henti Paksa
                            </button>
                          )}
                          {isOnline && (
                            <button 
                              onClick={() => handleResetLogin(s.id, s.nama)}
                              className="text-xs bg-amber-100 text-amber-700 hover:bg-amber-500 hover:text-white px-2.5 py-2 rounded-lg font-bold transition-all shadow-sm flex items-center justify-center gap-1 active:scale-95"
                              title="Jika siswa mengalami error/keluar mendadak dan tidak bisa login"
                            >
                              <PowerOff size={14} /> Reset Sesi
                            </button>
                          )}
                          <button 
                            onClick={() => handleOpenResetUjian(s)}
                            className="text-xs bg-red-100 text-red-700 hover:bg-red-500 hover:text-white px-2.5 py-2 rounded-lg font-bold transition-all shadow-sm flex items-center justify-center gap-1 active:scale-95"
                            title="Reset ujian siswa untuk paket tertentu (nilai paket lain tetap aman)"
                          >
                            <Trash2 size={14} /> Reset Ujian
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
      </div>

      {/* Modal Kirim Teguran / Broadcast */}
      {/* Modal Kirim Teguran / Broadcast dengan Animasi Stiker */}
      {modalPesan.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 z-50 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[88vh] overflow-hidden flex flex-col border border-slate-200">
            {/* Header Modal (Always Visible) */}
            <div className="px-4 py-3 border-b border-slate-100 flex justify-between items-center bg-slate-50 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`p-2 rounded-xl text-white ${modalPesan.targetSiswa ? 'bg-amber-500 shadow-amber-500/20' : 'bg-indigo-600 shadow-indigo-600/20'} shadow-md shrink-0`}>
                  {modalPesan.targetSiswa ? <AlertTriangle size={18} /> : <Megaphone size={18} />}
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm text-slate-800 truncate">
                    {modalPesan.targetSiswa ? `Kirim Teguran: ${modalPesan.targetSiswa.nama}` : 'Kirim Pengumuman Broadcast'}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium truncate">
                    {modalPesan.targetSiswa 
                      ? 'Pesan & stiker animasi akan langsung muncul di layar siswa ini.' 
                      : 'Pesan & stiker animasi akan muncul di layar semua siswa yang sedang ujian.'}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setModalPesan({ isOpen: false, targetSiswa: null, pesan: '', stiker: 'jangan_ribut' })}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 transition shrink-0 ml-2"
                title="Tutup (ESC)"
              >
                <X size={18} />
              </button>
            </div>

            {/* Konten Modal (Scrollable) */}
            <div className="p-4 space-y-3.5 overflow-y-auto flex-1 custom-scrollbar text-xs">
              {/* Pilihan Stiker & Animasi */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <span>🎨 Pilih Stiker & Animasi Layar:</span>
                  <span className="text-[10px] text-indigo-600 font-semibold normal-case">(Klik untuk pilih)</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {DAFTAR_STIKER.map((item) => {
                    const isSelected = modalPesan.stiker === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setModalPesan(prev => ({
                            ...prev,
                            stiker: item.id,
                            pesan: prev.pesan.trim() === '' || DAFTAR_STIKER.some(d => d.defaultMsg === prev.pesan)
                              ? item.defaultMsg
                              : prev.pesan
                          }));
                        }}
                        className={clsx(
                          "p-2 rounded-xl border-2 text-left transition-all flex flex-col items-center justify-center text-center gap-1 relative active:scale-95",
                          isSelected
                            ? "border-indigo-600 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-500/20"
                            : "border-slate-200 bg-slate-50 hover:bg-white hover:border-slate-300"
                        )}
                      >
                        {isSelected && (
                          <span className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-indigo-600"></span>
                        )}
                        <span className="text-2xl select-none">{item.emoji}</span>
                        <span className="font-extrabold text-[11px] text-slate-800 leading-tight block">{item.label}</span>
                        <span className="text-[9px] text-slate-500 leading-tight block">{item.sublabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Preview Stiker Terpilih */}
              {(() => {
                const curStiker = DAFTAR_STIKER.find(d => d.id === modalPesan.stiker) || DAFTAR_STIKER[0];
                return (
                  <div className={clsx("p-2.5 rounded-xl border flex items-center justify-between gap-2", curStiker.badgeColor)}>
                    <div className="flex items-center gap-2">
                      <span className="text-xl">{curStiker.emoji}</span>
                      <div>
                        <span className="font-bold text-xs block">Stiker Aktif: {curStiker.label}</span>
                        <span className="text-[10px] opacity-80 block">Animasi stiker ini akan tampil di layar siswa</span>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold bg-white/70 px-2 py-0.5 rounded-md border shadow-2xs">Terpilih</span>
                  </div>
                );
              })()}

              {/* Textarea Pesan */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Isi Pesan Teguran / Peringatan:
                </label>
                <textarea
                  rows={2}
                  value={modalPesan.pesan}
                  onChange={e => setModalPesan(prev => ({ ...prev, pesan: e.target.value }))}
                  placeholder="Ketik pesan teguran untuk siswa..."
                  className="w-full border-2 border-slate-200 rounded-xl p-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition"
                />
              </div>
            </div>

            {/* Footer Modal (Always Visible) */}
            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalPesan({ isOpen: false, targetSiswa: null, pesan: '', stiker: 'jangan_ribut' })}
                className="px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleKirimPesan}
                disabled={isSendingPesan || !modalPesan.pesan.trim()}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-1.5 text-xs font-bold rounded-xl transition shadow-md flex items-center gap-1.5 disabled:opacity-50 active:scale-95 cursor-pointer"
              >
                <Send size={14} /> {isSendingPesan ? 'Mengirim...' : 'Kirim Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Henti Paksa */}
      {modalHentiPaksa.isOpen && modalHentiPaksa.siswa && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col border border-rose-100">
            {/* Header Modal */}
            <div className="p-5 border-b border-rose-100 flex justify-between items-center bg-rose-50/70">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl text-white bg-rose-600 shadow-rose-600/20 shadow-md">
                  <StopCircle size={22} />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    Henti Paksa Ujian Peserta
                  </h3>
                  <p className="text-xs text-rose-700 font-medium">
                    Simpan langsung jawaban peserta ke tabel Hasil Ujian
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setModalHentiPaksa({ isOpen: false, siswa: null, paketId: '', isProcessing: false })}
                disabled={modalHentiPaksa.isProcessing}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-rose-100 transition disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>

            {/* Isi Detail Peserta & Konfirmasi */}
            <div className="p-5 space-y-4 text-sm">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-500 uppercase">Nama Peserta:</span>
                  <span className="font-black text-slate-800 text-sm">{modalHentiPaksa.siswa.nama}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-500 uppercase">Username / ID:</span>
                  <span className="font-mono text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">{modalHentiPaksa.siswa.username}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-500 uppercase">Kelas:</span>
                  <span className="font-bold text-slate-700">{modalHentiPaksa.siswa.kelas?.nama_kelas || '-'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-500 uppercase">Jawaban Tersimpan:</span>
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 text-xs">
                    {Object.keys(modalHentiPaksa.siswa.jawaban_sementara || {}).length} Butir Soal Terisi
                  </span>
                </div>
              </div>

              {/* Pemilihan Paket Ujian */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Paket Ujian yang Diselesaikan:
                </label>
                <select
                  value={modalHentiPaksa.paketId}
                  onChange={(e) => setModalHentiPaksa(prev => ({ ...prev, paketId: e.target.value }))}
                  className="w-full border-2 border-slate-200 rounded-xl p-3 text-sm font-semibold text-slate-800 outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10 transition bg-white"
                >
                  <option value="" disabled>-- Pilih Paket Ujian --</option>
                  {paketList.map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.nama_paket} ({p.durasi_menit} Menit) {p.status === 'Aktif' ? '• Aktif' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Peringatan Konfirmasi */}
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Konfirmasi Pengawas:</span> Sesi ujian peserta ini akan segera dihentikan. Seluruh jawaban yang telah diisi akan dikalkulasi nilainya secara otomatis dan dimasukkan ke <strong>Hasil Ujian</strong>. Peserta tidak dapat mengerjakan ulang kecuali direset.
                </div>
              </div>
            </div>

            {/* Tombol Aksi */}
            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setModalHentiPaksa({ isOpen: false, siswa: null, paketId: '', isProcessing: false })}
                disabled={modalHentiPaksa.isProcessing}
                className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteHentiPaksa}
                disabled={modalHentiPaksa.isProcessing || !modalHentiPaksa.paketId}
                className="bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 text-sm font-bold rounded-xl transition shadow-md shadow-rose-600/30 flex items-center gap-2 disabled:opacity-50 active:scale-95"
              >
                {modalHentiPaksa.isProcessing ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>Memproses & Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <StopCircle size={16} />
                    <span>Hentikan Paksa & Simpan Jawaban</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Atur Waktu Siswa Individual */}
      {modalAturWaktu.isOpen && modalAturWaktu.siswa && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 z-50 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden border border-amber-200">
            {/* Header Modal (Always Visible) */}
            <div className="px-4 py-3 border-b border-amber-100 flex justify-between items-center bg-amber-50/80 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg text-white bg-amber-500 shadow-sm shrink-0">
                  <Clock size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm text-slate-900 truncate">
                    Atur Waktu: {modalAturWaktu.siswa.nama}
                  </h3>
                  <p className="text-[11px] text-amber-800 font-medium truncate">
                    Kompensasi kendala teknis / baterai lowbatt
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setModalAturWaktu({ isOpen: false, siswa: null, tipeAksi: 'tambah', menit: 10, alasan: '', isProcessing: false })}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-amber-100 transition shrink-0 ml-2"
                title="Tutup (ESC)"
              >
                <X size={18} />
              </button>
            </div>

            {/* Konten Modal (Scrollable if screen small) */}
            <div className="p-4 space-y-3 text-xs overflow-y-auto flex-1 custom-scrollbar">
              {/* Ringkasan Sisa Waktu Saat Ini vs Baru */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Saat Ini:</span>
                  <span className="text-sm font-black text-slate-800">
                    {modalAturWaktu.siswa.sisa_waktu > 0
                      ? `${Math.floor(modalAturWaktu.siswa.sisa_waktu / 60)}m ${modalAturWaktu.siswa.sisa_waktu % 60}s`
                      : `${modalAturWaktu.siswa.paket?.durasi_menit || 60}m (Penuh)`}
                  </span>
                </div>
                <div className="text-slate-400 font-bold text-sm">➔</div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Hasil Baru:</span>
                  <span className={clsx(
                    "text-sm font-black",
                    modalAturWaktu.tipeAksi === 'tambah' ? "text-emerald-600" : "text-rose-600"
                  )}>
                    {(() => {
                      const cur = modalAturWaktu.siswa.sisa_waktu > 0 ? modalAturWaktu.siswa.sisa_waktu : (modalAturWaktu.siswa.paket?.durasi_menit || 60) * 60;
                      const delta = modalAturWaktu.tipeAksi === 'tambah' ? (modalAturWaktu.menit || 0) * 60 : -((modalAturWaktu.menit || 0) * 60);
                      const res = Math.max(10, cur + delta);
                      return `~${Math.floor(res / 60)} Menit`;
                    })()}
                  </span>
                </div>
              </div>

              {/* Segmented Mode: Tambah vs Kurang */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">Tindakan:</label>
                <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setModalAturWaktu(prev => ({ ...prev, tipeAksi: 'tambah' }))}
                    className={clsx(
                      "py-1.5 px-3 rounded-lg font-black text-xs flex items-center justify-center gap-1.5 transition",
                      modalAturWaktu.tipeAksi === 'tambah'
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Plus size={14} /> Tambah (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalAturWaktu(prev => ({ ...prev, tipeAksi: 'kurang' }))}
                    className={clsx(
                      "py-1.5 px-3 rounded-lg font-black text-xs flex items-center justify-center gap-1.5 transition",
                      modalAturWaktu.tipeAksi === 'kurang'
                        ? "bg-rose-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Minus size={14} /> Kurang (-)
                  </button>
                </div>
              </div>

              {/* Pilihan Menit Cepat */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">Durasi Cepat:</label>
                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 15, 20, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setModalAturWaktu(prev => ({ ...prev, menit: m }))}
                      className={clsx(
                        "px-2.5 py-1 rounded-lg font-bold text-xs border transition",
                        modalAturWaktu.menit === m
                          ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50"
                      )}
                    >
                      {modalAturWaktu.tipeAksi === 'tambah' ? `+${m}m` : `-${m}m`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Input Kustom Menit */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">Menit Kustom:</label>
                <div className="relative">
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={modalAturWaktu.menit || ''}
                    onChange={(e) => setModalAturWaktu(prev => ({ ...prev, menit: Math.max(1, parseInt(e.target.value) || 0) }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-800 outline-none focus:border-amber-500 transition"
                    placeholder="Contoh: 10"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">Menit</span>
                </div>
              </div>

              {/* Alasan Penyesuaian */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">Alasan (Tampil ke Siswa):</label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {[
                    "Laptop lowbatt / mati",
                    "Pindah PC lab",
                    "Koneksi WiFi terputus",
                    "Kendala teknis"
                  ].map((temp, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setModalAturWaktu(prev => ({ ...prev, alasan: temp }))}
                      className="text-[10px] bg-slate-100 hover:bg-amber-50 hover:text-amber-800 text-slate-600 font-semibold px-2 py-0.5 rounded border border-slate-200 transition"
                    >
                      {temp}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={modalAturWaktu.alasan}
                  onChange={(e) => setModalAturWaktu(prev => ({ ...prev, alasan: e.target.value }))}
                  placeholder="Ketik keterangan alasan..."
                  className="w-full border-2 border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500 transition"
                />
              </div>
            </div>

            {/* Footer Modal (Always Visible) */}
            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalAturWaktu({ isOpen: false, siswa: null, tipeAksi: 'tambah', menit: 10, alasan: '', isProcessing: false })}
                disabled={modalAturWaktu.isProcessing}
                className="px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition disabled:opacity-50"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleExecuteAturWaktu}
                disabled={modalAturWaktu.isProcessing || !modalAturWaktu.menit}
                className={clsx(
                  "px-4 py-1.5 text-xs font-bold text-white rounded-xl transition shadow-sm flex items-center gap-1.5 disabled:opacity-50 active:scale-95",
                  modalAturWaktu.tipeAksi === 'tambah'
                    ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20"
                    : "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20"
                )}
              >
                {modalAturWaktu.isProcessing ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    {modalAturWaktu.tipeAksi === 'tambah' ? <Plus size={13} /> : <Minus size={13} />}
                    <span>{modalAturWaktu.tipeAksi === 'tambah' ? `Tambah ${modalAturWaktu.menit} Menit` : `Kurang ${modalAturWaktu.menit} Menit`}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Kurangi Waktu Massal Seluruh Siswa */}
      {modalWaktuMassal.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 z-50 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden border border-amber-200">
            {/* Header Modal (Always Visible) */}
            <div className="px-4 py-3 border-b border-amber-100 flex justify-between items-center bg-amber-50/80 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg text-white bg-amber-500 shadow-sm shrink-0">
                  <Timer size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm text-slate-900 truncate">
                    Waktu Ujian Massal (Serentak)
                  </h3>
                  <p className="text-[11px] text-amber-800 font-medium truncate">
                    Terapkan durasi ke seluruh siswa sekaligus
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setModalWaktuMassal({ isOpen: false, paketId: 'SEMUA', tipeAksi: 'tambah', menit: 10, alasan: '', isProcessing: false })}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-amber-100 transition shrink-0 ml-2"
                title="Tutup (ESC)"
              >
                <X size={18} />
              </button>
            </div>

            {/* Konten Modal (Scrollable if screen small) */}
            <div className="p-4 space-y-3 text-xs overflow-y-auto flex-1 custom-scrollbar">
              {/* Target Paket */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Target Peserta Ujian:
                </label>
                <select
                  value={modalWaktuMassal.paketId}
                  onChange={(e) => setModalWaktuMassal(prev => ({ ...prev, paketId: e.target.value }))}
                  className="w-full border-2 border-slate-200 rounded-xl p-2 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500 transition bg-white"
                >
                  <option value="SEMUA">🌐 Semua Siswa yang Sedang Ujian ({siswa.filter(s => s.status_ujian !== 'Selesai').length} Siswa)</option>
                  {paketList.map((p: any) => {
                    const count = siswa.filter(s => s.status_ujian !== 'Selesai' && (s.paket_aktif_id === p.id || s.paket?.id === p.id)).length;
                    return (
                      <option key={p.id} value={p.id}>
                        📦 Paket: {p.nama_paket} ({count} Siswa Aktif)
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Segmented Mode: Tambah vs Kurang */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">Jenis Tindakan:</label>
                <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setModalWaktuMassal(prev => ({ ...prev, tipeAksi: 'tambah' }))}
                    className={clsx(
                      "py-1.5 px-3 rounded-lg font-black text-xs flex items-center justify-center gap-1.5 transition",
                      modalWaktuMassal.tipeAksi === 'tambah'
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Plus size={14} /> Tambah (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalWaktuMassal(prev => ({ ...prev, tipeAksi: 'kurang' }))}
                    className={clsx(
                      "py-1.5 px-3 rounded-lg font-black text-xs flex items-center justify-center gap-1.5 transition",
                      modalWaktuMassal.tipeAksi === 'kurang'
                        ? "bg-rose-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Minus size={14} /> Kurang (-)
                  </button>
                </div>
              </div>

              {/* Pilihan Menit Cepat */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">Durasi Cepat:</label>
                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 15, 20, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setModalWaktuMassal(prev => ({ ...prev, menit: m }))}
                      className={clsx(
                        "px-2.5 py-1 rounded-lg font-bold text-xs border transition",
                        modalWaktuMassal.menit === m
                          ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50"
                      )}
                    >
                      {modalWaktuMassal.tipeAksi === 'tambah' ? `+${m}m` : `-${m}m`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Input Kustom Menit */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">Menit Kustom:</label>
                <div className="relative">
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={modalWaktuMassal.menit || ''}
                    onChange={(e) => setModalWaktuMassal(prev => ({ ...prev, menit: Math.max(1, parseInt(e.target.value) || 0) }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-800 outline-none focus:border-amber-500 transition"
                    placeholder="Contoh: 15"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">Menit</span>
                </div>
              </div>

              {/* Alasan / Pengumuman ke Siswa */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">Alasan / Pengumuman:</label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {[
                    "Gangguan WiFi / server lab",
                    "Mati listrik / kendala bersama",
                    "Kendala teknis bersama",
                    "Penyesuaian proktor"
                  ].map((temp, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setModalWaktuMassal(prev => ({ ...prev, alasan: temp }))}
                      className="text-[10px] bg-slate-100 hover:bg-amber-50 hover:text-amber-800 text-slate-600 font-semibold px-2 py-0.5 rounded border border-slate-200 transition"
                    >
                      {temp}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={modalWaktuMassal.alasan}
                  onChange={(e) => setModalWaktuMassal(prev => ({ ...prev, alasan: e.target.value }))}
                  placeholder="Ketik keterangan pengumuman..."
                  className="w-full border-2 border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500 transition"
                />
              </div>
            </div>

            {/* Footer Modal (Always Visible) */}
            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalWaktuMassal({ isOpen: false, paketId: 'SEMUA', tipeAksi: 'tambah', menit: 10, alasan: '', isProcessing: false })}
                disabled={modalWaktuMassal.isProcessing}
                className="px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition disabled:opacity-50"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleExecuteWaktuMassal}
                disabled={modalWaktuMassal.isProcessing || !modalWaktuMassal.menit}
                className={clsx(
                  "px-4 py-1.5 text-xs font-bold text-white rounded-xl transition shadow-sm flex items-center gap-1.5 disabled:opacity-50 active:scale-95",
                  modalWaktuMassal.tipeAksi === 'tambah'
                    ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20"
                    : "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20"
                )}
              >
                {modalWaktuMassal.isProcessing ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Menerapkan...</span>
                  </>
                ) : (
                  <>
                    {modalWaktuMassal.tipeAksi === 'tambah' ? <Plus size={13} /> : <Minus size={13} />}
                    <span>{modalWaktuMassal.tipeAksi === 'tambah' ? `Terapkan Tambah ${modalWaktuMassal.menit} Menit` : `Terapkan Kurang ${modalWaktuMassal.menit} Menit`}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Reset Ujian Peserta (Spesifik Paket / Semua Paket) */}
      {modalResetUjian.isOpen && modalResetUjian.siswa && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col border border-rose-100">
            {/* Header Modal */}
            <div className="p-5 border-b border-rose-100 flex justify-between items-center bg-rose-50/80">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl text-white bg-rose-600 shadow-rose-600/20 shadow-md">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    Reset Ujian Siswa
                  </h3>
                  <p className="text-xs text-rose-700 font-medium">
                    Atur ulang pengerjaan ujian siswa secara aman per-paket
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setModalResetUjian(prev => ({ ...prev, isOpen: false, siswa: null }))}
                disabled={modalResetUjian.isProcessing}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-rose-100 transition disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>

            {/* Isi Detail & Pilihan Paket */}
            <div className="p-5 space-y-4 text-sm max-h-[75vh] overflow-y-auto custom-scrollbar">
              {/* Ringkasan Siswa */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-slate-500 uppercase">Nama Peserta:</span>
                  <span className="font-black text-slate-800 text-sm">{modalResetUjian.siswa.nama}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-slate-500 uppercase">Kelas / Username:</span>
                  <span className="font-medium text-slate-700">{modalResetUjian.siswa.kelas?.nama_kelas || '-'} • <span className="font-mono text-indigo-600 font-bold">{modalResetUjian.siswa.username}</span></span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-slate-500 uppercase">Status Saat Ini:</span>
                  <span className="font-bold text-slate-800">{modalResetUjian.siswa.status_ujian || 'Belum Ujian'}</span>
                </div>
              </div>

              {/* Mode Pilihan Reset: Spesifik Paket vs Semua Paket */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Pilih Lingkup Reset:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setModalResetUjian(prev => ({ ...prev, mode: 'single' }))}
                    className={clsx(
                      "p-3 rounded-xl border-2 text-left transition flex flex-col justify-between",
                      modalResetUjian.mode === 'single'
                        ? "border-indigo-600 bg-indigo-50/60 shadow-sm"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <ShieldCheck size={16} className={modalResetUjian.mode === 'single' ? "text-indigo-600" : "text-slate-400"} />
                      <span className="font-black text-xs text-slate-800">1 Paket Tertentu</span>
                    </div>
                    <span className="text-[11px] text-slate-500 leading-tight">
                      Hanya paket yang dipilih yang direset. Paket lain tetap <strong>AMAN</strong>.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalResetUjian(prev => ({ ...prev, mode: 'all' }))}
                    className={clsx(
                      "p-3 rounded-xl border-2 text-left transition flex flex-col justify-between",
                      modalResetUjian.mode === 'all'
                        ? "border-rose-600 bg-rose-50/60 shadow-sm"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <AlertTriangle size={16} className={modalResetUjian.mode === 'all' ? "text-rose-600" : "text-slate-400"} />
                      <span className="font-black text-xs text-rose-700">Semua Paket</span>
                    </div>
                    <span className="text-[11px] text-rose-600/80 leading-tight">
                      Hapus seluruh nilai siswa di semua paket yang pernah ia kerjakan.
                    </span>
                  </button>
                </div>
              </div>

              {/* Jika Mode Single: Dropdown Paket yang Ingin Direset */}
              {modalResetUjian.mode === 'single' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Pilih Paket Ujian yang Ingin Direset:
                    </label>
                    <select
                      value={modalResetUjian.paketId}
                      onChange={(e) => setModalResetUjian(prev => ({ ...prev, paketId: e.target.value }))}
                      className="w-full border-2 border-slate-200 rounded-xl p-3 text-xs md:text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition bg-white"
                    >
                      <option value="" disabled>-- Pilih Paket Ujian --</option>
                      {paketList.map((p: any) => {
                        const hasHasil = modalResetUjian.riwayatPaket.find((h: any) => h.paket_id === p.id);
                        return (
                          <option key={p.id} value={p.id}>
                            {p.nama_paket} {hasHasil ? `(Sudah ada nilai: ${hasHasil.skor_akhir})` : ''} {p.status === 'Aktif' ? '• Aktif' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Ringkasan Status Nilai Paket Lain yang Tersimpan Aman */}
                  {modalResetUjian.riwayatPaket.length > 0 && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                      <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                        <ShieldCheck size={14} className="text-emerald-600" />
                        Status Nilai Paket Siswa Ini:
                      </p>
                      <div className="space-y-1.5 max-h-32 overflow-y-auto custom-scrollbar">
                        {modalResetUjian.riwayatPaket.map((h: any) => {
                          const isTarget = h.paket_id === modalResetUjian.paketId;
                          const namaP = h.paket?.nama_paket || paketList.find(p => p.id === h.paket_id)?.nama_paket || 'Paket';
                          return (
                            <div 
                              key={h.id} 
                              className={clsx(
                                "flex justify-between items-center text-xs px-2.5 py-1.5 rounded-lg border",
                                isTarget 
                                  ? "bg-rose-50 border-rose-200 text-rose-800 font-bold" 
                                  : "bg-emerald-50/60 border-emerald-100 text-slate-700"
                              )}
                            >
                              <span className="truncate pr-2">
                                {isTarget ? '⚠️ (Akan Direset) ' : '🔒 '} {namaP}
                              </span>
                              <span className={clsx("font-black shrink-0 px-2 py-0.5 rounded text-[11px]", isTarget ? "bg-rose-200 text-rose-900" : "bg-emerald-100 text-emerald-800")}>
                                Skor: {h.skor_akhir} {isTarget ? '→ Dihapus' : '→ Tetap Aman'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2 leading-relaxed">
                    <ShieldCheck size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Perlindungan Nilai:</strong> Hanya riwayat ujian paket yang dipilih di atas yang akan dihapus. Nilai ujian untuk paket mata pelajaran lain tidak akan disentuh dan tetap tersimpan utuh di sistem.
                    </div>
                  </div>
                </div>
              )}

              {/* Jika Mode All: Peringatan Bahaya */}
              {modalResetUjian.mode === 'all' && (
                <div className="p-4 bg-rose-50 border-2 border-rose-300 rounded-xl text-xs text-rose-900 space-y-2">
                  <div className="flex items-center gap-2 font-black text-sm text-rose-700">
                    <AlertTriangle size={18} /> Peringatan Tindakan Berisiko Tinggi!
                  </div>
                  <p className="leading-relaxed">
                    Tindakan ini akan <strong>menghapus SELURUH riwayat nilai ujian</strong> ({modalResetUjian.riwayatPaket.length} paket yang tercatat) untuk siswa <strong>{modalResetUjian.siswa.nama}</strong>. Data yang dihapus tidak dapat dipulihkan.
                  </p>
                  <p className="font-semibold text-rose-800">
                    Gunakan opsi ini hanya jika siswa ingin mengulang seluruh ujian dari awal secara menyeluruh.
                  </p>
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalResetUjian(prev => ({ ...prev, isOpen: false, siswa: null }))}
                disabled={modalResetUjian.isProcessing}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteResetUjian}
                disabled={modalResetUjian.isProcessing || (modalResetUjian.mode === 'single' && !modalResetUjian.paketId)}
                className={clsx(
                  "px-5 py-2 text-xs font-black text-white rounded-xl transition shadow-md flex items-center gap-2 disabled:opacity-50 active:scale-95 cursor-pointer",
                  modalResetUjian.mode === 'single'
                    ? "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20"
                    : "bg-red-700 hover:bg-red-800 shadow-red-700/30 ring-2 ring-red-400"
                )}
              >
                {modalResetUjian.isProcessing ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Memproses Reset...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    <span>{modalResetUjian.mode === 'single' ? 'Reset Paket Ini Sekarang' : 'Reset Seluruh Paket'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
