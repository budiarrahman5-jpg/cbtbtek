'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData, getWaliKelasInfo } from '@/lib/demo-filter';
import { formatBobot, roundBobot } from '@/lib/soal-helper';
import { downloadStyledXlsx, type StyledCell, type MergeRange } from '@/lib/styled-xlsx';
import {
  TrendingUp,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Copy,
  Check,
  Download,
  Search,
  Trophy,
  RefreshCw,
  FileSpreadsheet,
  Timer,
  BookOpen,
} from 'lucide-react';
import clsx from 'clsx';

type MainMode = 'per_paket' | 'lintas_paket';
type DetailTab = 'belum' | 'remedial' | 'ranking' | 'evaluasi';

export default function StatistikPage() {
  const [mainMode, setMainMode] = useState<MainMode>('per_paket');
  const [detailTab, setDetailTab] = useState<DetailTab>('belum');

  const [paketList, setPaketList] = useState<any[]>([]);
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [selectedKelas, setSelectedKelas] = useState('');
  const [selectedPaket, setSelectedPaket] = useState('');
  const [kkm, setKkm] = useState(75);
  const [isWaliScope, setIsWaliScope] = useState(false);

  const [isInitLoading, setIsInitLoading] = useState(true);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // Data Mode 1: Per Paket & Kelas
  const [siswaKelas, setSiswaKelas] = useState<any[]>([]);
  const [hasilPaketMap, setHasilPaketMap] = useState<Record<string, any>>({});

  // Data Mode 2: Lintas Paket (Semua Mapel dalam 1 Kelas)
  const [onlyPaketAktif, setOnlyPaketAktif] = useState(true);
  const [onlyTunggakan, setOnlyTunggakan] = useState(false);
  const [matrixSiswa, setMatrixSiswa] = useState<any[]>([]);
  const [matrixHasilMap, setMatrixHasilMap] = useState<Record<string, Record<string, any>>>({});

  // Filter internal sub-tab
  const [searchSiswa, setSearchSiswa] = useState('');
  const [remedialFilter, setRemedialFilter] = useState<'remedial' | 'tuntas' | 'semua'>('remedial');
  const [evaluasiFilter, setEvaluasiFilter] = useState<'catatan' | 'semua'>('catatan');
  const [copiedKey, setCopiedKey] = useState('');

  const reqCounterRef = useRef(0);

  useEffect(() => {
    fetchInit();
    const onWaliSynced = () => fetchInit();
    window.addEventListener('cbt_wali_synced', onWaliSynced);
    return () => window.removeEventListener('cbt_wali_synced', onWaliSynced);
  }, []);

  const fetchInit = async () => {
    setIsInitLoading(true);
    try {
      const { isWaliKelas } = getWaliKelasInfo();
      setIsWaliScope(isWaliKelas);

      const [{ data: pData }, { data: kData }, { data: pengData }] = await Promise.all([
        supabase.from('paket').select('*').order('created_at', { ascending: false }),
        supabase.from('kelas').select('*').order('nama_kelas', { ascending: true }),
        supabase.from('pengaturan').select('nilai').eq('kunci', 'nilai_kkm').maybeSingle(),
      ]);

      const cleanPaket = filterDemoData(pData, 'paket') || [];
      const cleanKelas = filterDemoData(kData, 'kelas') || [];

      setPaketList(cleanPaket);
      setKelasList(cleanKelas);

      setSelectedKelas((prev) => {
        if (isWaliKelas && cleanKelas.length === 1) return cleanKelas[0].id;
        if (prev && cleanKelas.some((k: any) => k.id === prev)) return prev;
        return '';
      });

      if (pengData?.nilai) {
        const parsedKkm = Number(pengData.nilai);
        if (!Number.isNaN(parsedKkm) && parsedKkm >= 0) {
          setKkm(parsedKkm);
        }
      }
    } catch (err) {
      console.error('Gagal memuat inisialisasi statistik:', err);
    } finally {
      setIsInitLoading(false);
    }
  };

  // Fetch otomatis saat filter berubah
  useEffect(() => {
    setSearchSiswa('');
    if (mainMode === 'per_paket') {
      if (selectedKelas && selectedPaket) {
        fetchStatistikPerPaket(selectedKelas, selectedPaket);
      } else {
        setSiswaKelas([]);
        setHasilPaketMap({});
      }
    } else {
      if (selectedKelas) {
        fetchMatriksLintasPaket(selectedKelas);
      } else {
        setMatrixSiswa([]);
        setMatrixHasilMap({});
      }
    }
  }, [mainMode, selectedKelas, selectedPaket]);

  const fetchStatistikPerPaket = async (kelasId: string, paketId: string) => {
    const reqId = ++reqCounterRef.current;
    setIsLoadingData(true);

    try {
      let { data: sData, error: sErr } = await supabase
        .from('users')
        .select('id, nama, username, kelas_id, status_login, status_ujian, sisa_waktu, paket_aktif_id, kelas(nama_kelas)')
        .eq('role', 'siswa')
        .eq('kelas_id', kelasId)
        .order('nama', { ascending: true });

      if (sErr) throw sErr;
      if (reqId !== reqCounterRef.current) return;

      sData = filterDemoData(sData, 'users') || [];
      const studentList = sData || [];
      setSiswaKelas(studentList);

      if (studentList.length === 0) {
        setHasilPaketMap({});
        return;
      }

      const studentIds = studentList.map((s: any) => s.id);
      const { data: hData, error: hErr } = await supabase
        .from('hasil')
        .select('id, user_id, paket_id, skor_akhir, waktu_sisa, cheat_count, status_koreksi, created_at')
        .eq('paket_id', paketId)
        .in('user_id', studentIds);

      if (hErr) throw hErr;
      if (reqId !== reqCounterRef.current) return;

      // Deduplikasi per user_id (jika ada lebih dari 1 record, ambil skor tertinggi / terbaru)
      const hMap: Record<string, any> = {};
      (hData || []).forEach((h: any) => {
        const existing = hMap[h.user_id];
        if (!existing || (h.skor_akhir ?? 0) > (existing.skor_akhir ?? 0)) {
          hMap[h.user_id] = h;
        }
      });

      setHasilPaketMap(hMap);
    } catch (err) {
      console.error('Gagal mengambil statistik paket & kelas:', err);
    } finally {
      if (reqId === reqCounterRef.current) {
        setIsLoadingData(false);
      }
    }
  };

  const fetchMatriksLintasPaket = async (kelasId: string) => {
    const reqId = ++reqCounterRef.current;
    setIsLoadingData(true);

    try {
      let { data: sData, error: sErr } = await supabase
        .from('users')
        .select('id, nama, username, kelas_id, status_login, status_ujian, paket_aktif_id, kelas(nama_kelas)')
        .eq('role', 'siswa')
        .eq('kelas_id', kelasId)
        .order('nama', { ascending: true });

      if (sErr) throw sErr;
      if (reqId !== reqCounterRef.current) return;

      sData = filterDemoData(sData, 'users') || [];
      const studentList = sData || [];
      setMatrixSiswa(studentList);

      if (studentList.length === 0) {
        setMatrixHasilMap({});
        return;
      }

      const studentIds = studentList.map((s: any) => s.id);
      const { data: hData, error: hErr } = await supabase
        .from('hasil')
        .select('id, user_id, paket_id, skor_akhir, status_koreksi')
        .in('user_id', studentIds);

      if (hErr) throw hErr;
      if (reqId !== reqCounterRef.current) return;

      // Map: user_id -> { [paket_id]: hasilObj }
      const mMap: Record<string, Record<string, any>> = {};
      (hData || []).forEach((h: any) => {
        if (!mMap[h.user_id]) mMap[h.user_id] = {};
        const prev = mMap[h.user_id][h.paket_id];
        if (!prev || (h.skor_akhir ?? 0) > (prev.skor_akhir ?? 0)) {
          mMap[h.user_id][h.paket_id] = h;
        }
      });

      setMatrixHasilMap(mMap);
    } catch (err) {
      console.error('Gagal mengambil matriks lintas paket:', err);
    } finally {
      if (reqId === reqCounterRef.current) {
        setIsLoadingData(false);
      }
    }
  };

  const handleRefresh = () => {
    if (mainMode === 'per_paket') {
      if (selectedKelas && selectedPaket) {
        fetchStatistikPerPaket(selectedKelas, selectedPaket);
      }
    } else if (selectedKelas) {
      fetchMatriksLintasPaket(selectedKelas);
    }
  };

  const copyToClipboard = async (text: string, key: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2200);
  };

  const formatDurasiMenitDetik = (totalDetik: number) => {
    const d = Math.max(0, Math.round(totalDetik));
    const mnt = Math.floor(d / 60);
    const dtk = d % 60;
    if (mnt === 0) return `${dtk} dtk`;
    if (dtk === 0) return `${mnt} mnt`;
    return `${mnt}m ${dtk}d`;
  };

  const currentKelasObj = useMemo(
    () => kelasList.find((k) => k.id === selectedKelas) || null,
    [kelasList, selectedKelas]
  );

  const currentPaketObj = useMemo(
    () => paketList.find((p) => p.id === selectedPaket) || null,
    [paketList, selectedPaket]
  );

  // Kalkulasi Data Mode 1 (Per Paket & Kelas)
  const mode1Stats = useMemo(() => {
    const durasiPaketDetik = ((currentPaketObj?.durasi_menit || 60) * 60);
    const batasCepatDetik = Math.max(60, Math.min(300, Math.floor(durasiPaketDetik * 0.15))); // Maks 5 menit atau 15% durasi

    const belumUjian: any[] = [];
    const sudahUjian: any[] = [];

    siswaKelas.forEach((s) => {
      const h = hasilPaketMap[s.id];
      if (!h) {
        let ketStatus = 'Belum Mulai';
        let ketTipe: 'belum' | 'sedang' | 'online' = 'belum';

        if (s.status_ujian === 'Mengerjakan Ujian' && s.paket_aktif_id === selectedPaket) {
          ketStatus = 'Sedang Mengerjakan (Belum Submit)';
          ketTipe = 'sedang';
        } else if (s.status_login === '1') {
          ketStatus = 'Online (Belum Mulai Paket Ini)';
          ketTipe = 'online';
        }

        belumUjian.push({
          ...s,
          ketStatus,
          ketTipe,
        });
      } else {
        const skor = roundBobot(h.skor_akhir ?? 0, 2);
        const rawWaktuSisaDb = Math.max(0, h.waktu_sisa ?? 0);
        const isExtraTime = rawWaktuSisaDb > durasiPaketDetik;
        const rawSisa = Math.min(durasiPaketDetik, rawWaktuSisaDb);
        const durasiPakaiDetik = Math.max(0, durasiPaketDetik - rawSisa);
        const cheatCount = h.cheat_count ?? 0;
        const isTuntas = skor >= kkm;
        const selisihKkm = roundBobot(skor - kkm, 2);

        // Deteksi selesai terlalu cepat tidak wajar (tanpa ekstra waktu, waktu pakai < batas cepat, & nilai < KKM)
        const isTerlaluCepat = !isExtraTime && rawWaktuSisaDb > 0 && durasiPakaiDetik < batasCepatDetik && !isTuntas;
        const isCepatTuntas = !isExtraTime && rawWaktuSisaDb > 0 && durasiPakaiDetik < batasCepatDetik && isTuntas;
        const hasCatatan = isTerlaluCepat || cheatCount > 0;

        sudahUjian.push({
          ...s,
          hasilId: h.id,
          skorAkhir: skor,
          waktuSisa: rawSisa,
          durasiPakaiDetik,
          isExtraTime,
          cheatCount,
          statusKoreksi: h.status_koreksi || 'Selesai',
          isTuntas,
          selisihKkm,
          isTerlaluCepat,
          isCepatTuntas,
          hasCatatan,
        });
      }
    });

    const tuntasList = sudahUjian.filter((s) => s.isTuntas);
    const remedialList = sudahUjian
      .filter((s) => !s.isTuntas)
      .sort((a, b) => a.skorAkhir - b.skorAkhir || a.nama.localeCompare(b.nama));

    const rankingList = [...sudahUjian].sort(
      (a, b) =>
        b.skorAkhir - a.skorAkhir ||
        a.durasiPakaiDetik - b.durasiPakaiDetik ||
        a.nama.localeCompare(b.nama)
    );

    const flaggedList = sudahUjian.filter((s) => s.hasCatatan);

    const totalSiswa = siswaKelas.length;
    const countSudah = sudahUjian.length;
    const countBelum = belumUjian.length;
    const persenHadir = totalSiswa > 0 ? roundBobot((countSudah / totalSiswa) * 100, 1) : 0;
    const persenTuntas = countSudah > 0 ? roundBobot((tuntasList.length / countSudah) * 100, 1) : 0;

    let avgSkor = 0;
    let maxSkor = 0;
    let minSkor = 0;
    let avgDurasiDetik = 0;

    if (countSudah > 0) {
      const sumSkor = sudahUjian.reduce((acc, s) => acc + s.skorAkhir, 0);
      avgSkor = roundBobot(sumSkor / countSudah, 2);
      maxSkor = roundBobot(Math.max(...sudahUjian.map((s) => s.skorAkhir)), 2);
      minSkor = roundBobot(Math.min(...sudahUjian.map((s) => s.skorAkhir)), 2);
      avgDurasiDetik = Math.round(
        sudahUjian.reduce((acc, s) => acc + s.durasiPakaiDetik, 0) / countSudah
      );
    }

    return {
      totalSiswa,
      countSudah,
      countBelum,
      persenHadir,
      persenTuntas,
      avgSkor,
      maxSkor,
      minSkor,
      avgDurasiDetik,
      batasCepatDetik,
      belumUjian,
      sudahUjian,
      tuntasList,
      remedialList,
      rankingList,
      flaggedList,
    };
  }, [siswaKelas, hasilPaketMap, currentPaketObj, selectedPaket, kkm]);

  // Kalkulasi Data Mode 2 (Matriks Lintas Paket 1 Kelas)
  const targetMatrixPakets = useMemo(() => {
    if (!onlyPaketAktif) return paketList;
    return paketList.filter((p) => p.status === 'Aktif');
  }, [paketList, onlyPaketAktif]);

  const matrixRows = useMemo(() => {
    return matrixSiswa.map((s) => {
      const userMap = matrixHasilMap[s.id] || {};
      let sudahCount = 0;
      let belumCount = 0;
      const belumPaketNames: string[] = [];

      const cells = targetMatrixPakets.map((p) => {
        const h = userMap[p.id];
        if (h) {
          sudahCount++;
          return { sudah: true, skor: roundBobot(h.skor_akhir ?? 0, 2) };
        } else {
          belumCount++;
          belumPaketNames.push(p.nama_paket);
          return { sudah: false, skor: null };
        }
      });

      return {
        ...s,
        cells,
        sudahCount,
        belumCount,
        belumPaketNames,
      };
    });
  }, [matrixSiswa, matrixHasilMap, targetMatrixPakets]);

  const siswaNunggakList = useMemo(
    () => matrixRows.filter((r) => r.belumCount > 0),
    [matrixRows]
  );

  // Handler Copy WhatsApp - Belum Ujian
  const handleCopyWaBelum = () => {
    const namaKelas = currentKelasObj?.nama_kelas || '-';
    const namaPaket = currentPaketObj?.nama_paket || '-';

    if (mode1Stats.belumUjian.length === 0) {
      const msgAllDone = `✅ *INFO KEHADIRAN UJIAN*\n📚 Paket: *${namaPaket}*\n🏫 Kelas: *${namaKelas}*\n\nSeluruh siswa (${mode1Stats.totalSiswa} siswa) di kelas *${namaKelas}* sudah menyelesaikan ujian dan memiliki nilai. Terima kasih!`;
      copyToClipboard(msgAllDone, 'wa-belum');
      return;
    }

    const lines = mode1Stats.belumUjian.map((s, idx) => {
      const note = s.ketTipe === 'sedang' ? ' _(Sedang mengerjakan, belum submit)_' : '';
      return `${idx + 1}. ${s.nama}${note}`;
    });

    const msg = [
      `📋 *DAFTAR SISWA BELUM UJIAN (SUSULAN)*`,
      `📚 Paket Ujian: *${namaPaket}*`,
      `🏫 Kelas: *${namaKelas}*`,
      `👥 Belum Ada Nilai: *${mode1Stats.countBelum} dari ${mode1Stats.totalSiswa} Siswa*`,
      ``,
      ...lines,
      ``,
      `_Mohon bagi nama-nama di atas segera mengikuti ujian susulan. Terima kasih._`,
    ].join('\n');

    copyToClipboard(msg, 'wa-belum');
  };

  // Handler Copy WhatsApp - Remedial
  const handleCopyWaRemedial = () => {
    const namaKelas = currentKelasObj?.nama_kelas || '-';
    const namaPaket = currentPaketObj?.nama_paket || '-';

    if (mode1Stats.remedialList.length === 0) {
      alert('Tidak ada siswa remedial di kelas ini (semua peserta ujian sudah tuntas KKM).');
      return;
    }

    const lines = mode1Stats.remedialList.map(
      (s, idx) => `${idx + 1}. ${s.nama} (Nilai: ${formatBobot(s.skorAkhir)})`
    );

    const msg = [
      `📝 *DAFTAR PESERTA REMEDIAL (KKM: ${kkm})*`,
      `📚 Paket Ujian: *${namaPaket}*`,
      `🏫 Kelas: *${namaKelas}*`,
      `👥 Jumlah Remedial: *${mode1Stats.remedialList.length} Siswa*`,
      ``,
      ...lines,
      ``,
      `_Silakan mempersiapkan diri untuk mengikuti perbaikan nilai (remedial)._`,
    ].join('\n');

    copyToClipboard(msg, 'wa-remedial');
  };

  // Handler Copy WhatsApp - Tunggakan Semua Mapel
  const handleCopyWaTunggakan = () => {
    const namaKelas = currentKelasObj?.nama_kelas || '-';
    if (siswaNunggakList.length === 0) {
      const msgClear = `✅ *REKAP UJIAN KELAS ${namaKelas}*\nSeluruh siswa (${matrixRows.length} siswa) sudah menuntaskan semua paket ujian (${targetMatrixPakets.length} mapel).`;
      copyToClipboard(msgClear, 'wa-matrix');
      return;
    }

    const lines = siswaNunggakList.map(
      (r, idx) => `${idx + 1}. *${r.nama}* — Belum: ${r.belumPaketNames.join(', ')}`
    );

    const msg = [
      `📋 *REKAP TUNGGAKAN UJIAN PER KELAS*`,
      `🏫 Kelas: *${namaKelas}*`,
      `📚 Cakupan: *${targetMatrixPakets.length} Paket Ujian*`,
      `⚠️ Siswa Belum Lengkap: *${siswaNunggakList.length} dari ${matrixRows.length} Siswa*`,
      ``,
      ...lines,
      ``,
      `_Mohon segera menuntaskan paket ujian yang belum dikerjakan._`,
    ].join('\n');

    copyToClipboard(msg, 'wa-matrix');
  };

  // Helper pembuat sel Excel rapi
  const thinBorder = {
    top: { style: 'thin' as const, color: { rgb: 'CBD5E1' } },
    bottom: { style: 'thin' as const, color: { rgb: 'CBD5E1' } },
    left: { style: 'thin' as const, color: { rgb: 'CBD5E1' } },
    right: { style: 'thin' as const, color: { rgb: 'CBD5E1' } },
  };

  const headerBorder = {
    top: { style: 'thin' as const, color: { rgb: '312E81' } },
    bottom: { style: 'thin' as const, color: { rgb: '312E81' } },
    left: { style: 'thin' as const, color: { rgb: '4338CA' } },
    right: { style: 'thin' as const, color: { rgb: '4338CA' } },
  };

  const cell = (
    v: string | number,
    opts: {
      t?: 's' | 'n';
      bold?: boolean;
      italic?: boolean;
      sz?: number;
      color?: string;
      bg?: string;
      align?: 'left' | 'center' | 'right';
      border?: any;
    } = {}
  ): StyledCell => ({
    v,
    t: opts.t ?? (typeof v === 'number' ? 'n' : 's'),
    s: {
      font: {
        name: 'Calibri',
        sz: opts.sz ?? 9,
        bold: Boolean(opts.bold),
        italic: Boolean(opts.italic),
        color: { rgb: opts.color || '1E293B' },
      },
      fill: opts.bg ? { fgColor: { rgb: opts.bg } } : undefined,
      alignment: {
        horizontal: opts.align || 'center',
        vertical: 'center',
      },
      border: opts.border,
    },
  });

  // Unduh Excel: Daftar Belum Ujian (Susulan)
  const handleDownloadExcelBelum = () => {
    if (mode1Stats.belumUjian.length === 0) {
      alert('Seluruh siswa di kelas ini sudah ujian (tidak ada daftar susulan).');
      return;
    }

    const namaKelas = currentKelasObj?.nama_kelas || 'Kelas';
    const namaPaket = currentPaketObj?.nama_paket || 'Paket';

    const aoa: StyledCell[][] = [
      [
        cell('DAFTAR SISWA BELUM UJIAN (SUSULAN)', { bold: true, sz: 11, color: '0F172A', align: 'center' }),
        cell(''), cell(''), cell(''), cell(''),
      ],
      [
        cell(`Paket: ${namaPaket}  |  Kelas: ${namaKelas}  |  Belum Ujian: ${mode1Stats.countBelum} dari ${mode1Stats.totalSiswa} Siswa`, {
          sz: 8.5, color: '475569', align: 'center',
        }),
        cell(''), cell(''), cell(''), cell(''),
      ],
      [
        cell('No', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Nama Siswa', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Username', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Kelas', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Keterangan Status', { bold: true, sz: 9, color: 'FFFFFF', bg: '881337', border: headerBorder }),
      ],
    ];

    const rows: Array<{ hpt: number }> = [{ hpt: 18 }, { hpt: 15 }, { hpt: 16 }];
    const merges: MergeRange[] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
    ];

    mode1Stats.belumUjian.forEach((s, idx) => {
      aoa.push([
        cell(idx + 1, { t: 'n', bold: true, bg: 'F8FAFC', border: thinBorder }),
        cell(s.nama || '-', { bold: true, align: 'left', border: thinBorder }),
        cell(s.username || '-', { color: '475569', border: thinBorder }),
        cell(namaKelas, { border: thinBorder }),
        cell(s.ketStatus, {
          bold: true,
          color: s.ketTipe === 'sedang' ? '92400E' : 'BE123C',
          bg: s.ketTipe === 'sedang' ? 'FEF3C7' : 'FFF1F2',
          border: thinBorder,
        }),
      ]);
      rows.push({ hpt: 14.5 });
    });

    const maxNama = mode1Stats.belumUjian.reduce((m, s) => Math.max(m, (s.nama || '').length), 12);
    const maxUser = mode1Stats.belumUjian.reduce((m, s) => Math.max(m, (s.username || '').length), 8);

    const cols = [
      { wch: 4.2 },
      { wch: Math.min(30, Math.max(16, Math.ceil(maxNama * 0.85) + 2)) },
      { wch: Math.min(18, Math.max(10, Math.ceil(maxUser * 0.85) + 2)) },
      { wch: Math.max(7, namaKelas.length + 2) },
      { wch: 28 },
    ];

    const safeFile = `Daftar_Belum_Ujian_${namaKelas}_${namaPaket}.xlsx`.replace(/[\\/:*?"<>|\s]+/g, '_');
    downloadStyledXlsx(safeFile, {
      sheetName: 'Belum Ujian',
      aoa,
      cols,
      rows,
      merges,
      landscape: false,
    });
  };

  // Unduh Excel: Lengkap Kelas & Paket (Ranking, Ketuntasan, Evaluasi, + Belum Ujian)
  const handleDownloadExcelLengkapPaket = () => {
    if (siswaKelas.length === 0) return;

    const namaKelas = currentKelasObj?.nama_kelas || 'Kelas';
    const namaPaket = currentPaketObj?.nama_paket || 'Paket';

    const aoa: StyledCell[][] = [
      [
        cell('LAPORAN STATISTIK UJIAN PER KELAS', { bold: true, sz: 11, color: '0F172A', align: 'center' }),
        cell(''), cell(''), cell(''), cell(''), cell(''), cell(''), cell(''),
      ],
      [
        cell(`Paket: ${namaPaket}  |  Kelas: ${namaKelas}  |  KKM: ${kkm}  |  Sudah Ujian: ${mode1Stats.countSudah}/${mode1Stats.totalSiswa} (${mode1Stats.persenHadir}%)  |  Belum: ${mode1Stats.countBelum}`, {
          sz: 8.5, color: '475569', align: 'center',
        }),
        cell(''), cell(''), cell(''), cell(''), cell(''), cell(''), cell(''),
      ],
      [
        cell('No', { bold: true, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Nama Siswa', { bold: true, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Kelas', { bold: true, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Kehadiran', { bold: true, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Nilai', { bold: true, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Ketuntasan', { bold: true, color: 'FFFFFF', bg: '064E3B', border: headerBorder }),
        cell('Durasi', { bold: true, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
        cell('Catatan', { bold: true, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      ],
    ];

    const rows: Array<{ hpt: number }> = [{ hpt: 18 }, { hpt: 15 }, { hpt: 16 }];
    const merges: MergeRange[] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
    ];

    // Gabungkan yang sudah ujian (sesuai ranking) diikuti yang belum ujian
    let rowNum = 1;
    mode1Stats.rankingList.forEach((s) => {
      const notes: string[] = [];
      if (s.isTerlaluCepat) notes.push('Terlalu Cepat');
      if (s.cheatCount > 0) notes.push(`${s.cheatCount}x Curang`);

      aoa.push([
        cell(rowNum++, { t: 'n', bold: true, bg: 'F8FAFC', border: thinBorder }),
        cell(s.nama || '-', { bold: true, align: 'left', border: thinBorder }),
        cell(namaKelas, { border: thinBorder }),
        cell('Sudah Ujian', { bold: true, color: '065F46', bg: 'ECFDF5', border: thinBorder }),
        cell(s.skorAkhir, { t: 'n', bold: true, color: '1E1B4B', bg: 'EEF2FF', border: thinBorder }),
        cell(s.isTuntas ? 'Tuntas' : 'Remedial', {
          bold: true,
          color: s.isTuntas ? '065F46' : '9F1239',
          bg: s.isTuntas ? 'DCFCE7' : 'FFE4E6',
          border: thinBorder,
        }),
        cell(s.isExtraTime && s.durasiPakaiDetik === 0 ? 'Ekstra Waktu' : formatDurasiMenitDetik(s.durasiPakaiDetik), { border: thinBorder }),
        cell(notes.length > 0 ? notes.join(', ') : '-', {
          color: notes.length > 0 ? '92400E' : '94A3B8',
          bg: notes.length > 0 ? 'FEF3C7' : 'FFFFFF',
          border: thinBorder,
        }),
      ]);
      rows.push({ hpt: 14.5 });
    });

    mode1Stats.belumUjian.forEach((s) => {
      aoa.push([
        cell(rowNum++, { t: 'n', bold: true, bg: 'F8FAFC', border: thinBorder }),
        cell(s.nama || '-', { color: '64748B', align: 'left', bg: 'F8FAFC', border: thinBorder }),
        cell(namaKelas, { color: '64748B', bg: 'F8FAFC', border: thinBorder }),
        cell('Belum Ujian', { bold: true, color: 'BE123C', bg: 'FFF1F2', border: thinBorder }),
        cell('-', { color: '94A3B8', bg: 'F8FAFC', border: thinBorder }),
        cell('Susulan', { bold: true, color: '92400E', bg: 'FEF3C7', border: thinBorder }),
        cell('-', { color: '94A3B8', bg: 'F8FAFC', border: thinBorder }),
        cell(s.ketStatus, { sz: 8, color: '64748B', bg: 'F8FAFC', border: thinBorder }),
      ]);
      rows.push({ hpt: 14.5 });
    });

    const maxNama = siswaKelas.reduce((m, s) => Math.max(m, (s.nama || '').length), 12);
    const cols = [
      { wch: 4.2 },
      { wch: Math.min(30, Math.max(16, Math.ceil(maxNama * 0.85) + 2)) },
      { wch: Math.max(7, namaKelas.length + 2) },
      { wch: 11.5 },
      { wch: 6.5 },
      { wch: 9.5 },
      { wch: 9 },
      { wch: 20 },
    ];

    const safeFile = `Statistik_Kelas_${namaKelas}_${namaPaket}.xlsx`.replace(/[\\/:*?"<>|\s]+/g, '_');
    downloadStyledXlsx(safeFile, {
      sheetName: 'Statistik Kelas',
      aoa,
      cols,
      rows,
      merges,
      landscape: false,
    });
  };

  // Unduh Excel: Matriks Lintas Paket (Semua Mapel 1 Kelas)
  const handleDownloadExcelMatriksMapel = () => {
    const sourceList = onlyTunggakan ? siswaNunggakList : matrixRows;
    if (sourceList.length === 0 || targetMatrixPakets.length === 0) {
      alert(
        onlyTunggakan && matrixRows.length > 0
          ? 'Seluruh siswa di kelas ini sudah lengkap (matikan centang "Hanya yang Belum Lengkap" untuk mengunduh semua siswa).'
          : 'Tidak ada data matriks untuk diunduh.'
      );
      return;
    }

    const namaKelas = currentKelasObj?.nama_kelas || 'Kelas';
    const pCount = targetMatrixPakets.length;
    const totalCols = 2 + pCount + 2; // No, Nama Siswa, [Paket 1..N], Sudah, Belum

    const aoa: StyledCell[][] = [];
    const rows: Array<{ hpt: number }> = [];
    const merges: MergeRange[] = [];

    // Judul
    aoa.push(
      Array.from({ length: totalCols }, (_, i) =>
        cell(i === 0 ? `REKAP KEHADIRAN & NILAI SEMUA PAKET UJIAN - KELAS ${namaKelas}` : '', {
          bold: true, sz: 11, color: '0F172A', align: 'center',
        })
      )
    );
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } });
    rows.push({ hpt: 18 });

    aoa.push(
      Array.from({ length: totalCols }, (_, i) =>
        cell(
          i === 0
            ? `Kelas: ${namaKelas}  |  Total Siswa: ${matrixRows.length}  |  Jumlah Paket: ${pCount}  |  Siswa Belum Lengkap: ${siswaNunggakList.length}`
            : '',
          { sz: 8.5, color: '475569', align: 'center' }
        )
      )
    );
    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: totalCols - 1 } });
    rows.push({ hpt: 15 });

    // Header
    const hdr: StyledCell[] = [
      cell('No', { bold: true, sz: 8.5, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      cell('Nama Siswa', { bold: true, sz: 8.5, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      ...targetMatrixPakets.map((p) =>
        cell(p.nama_paket, { bold: true, sz: 8, color: 'FFFFFF', bg: '312E81', border: headerBorder })
      ),
      cell('Sudah', { bold: true, sz: 8.5, color: 'ECFDF5', bg: '064E3B', border: headerBorder }),
      cell('Belum', { bold: true, sz: 8.5, color: 'FFF1F2', bg: '881337', border: headerBorder }),
    ];
    aoa.push(hdr);
    rows.push({ hpt: 16 });

    sourceList.forEach((r, idx) => {
      const rowCells: StyledCell[] = [
        cell(idx + 1, { t: 'n', bold: true, sz: 8.5, bg: 'F8FAFC', border: thinBorder }),
        cell(r.nama || '-', { bold: true, sz: 8.5, align: 'left', border: thinBorder }),
      ];

      r.cells.forEach((c: any) => {
        if (c.sudah) {
          rowCells.push(
            cell(c.skor, { t: 'n', bold: true, sz: 8.5, color: '065F46', bg: 'ECFDF5', border: thinBorder })
          );
        } else {
          rowCells.push(
            cell('BELUM', { bold: true, sz: 7.5, color: 'BE123C', bg: 'FFF1F2', border: thinBorder })
          );
        }
      });

      rowCells.push(
        cell(r.sudahCount, { t: 'n', bold: true, sz: 8.5, color: '065F46', bg: 'F0FDF4', border: thinBorder }),
        cell(r.belumCount, {
          t: 'n',
          bold: true,
          sz: 8.5,
          color: r.belumCount > 0 ? 'BE123C' : '94A3B8',
          bg: r.belumCount > 0 ? 'FFF1F2' : 'FFFFFF',
          border: thinBorder,
        })
      );

      aoa.push(rowCells);
      rows.push({ hpt: 14.5 });
    });

    const maxNama = sourceList.reduce((m, s) => Math.max(m, (s.nama || '').length), 12);
    const cols = [
      { wch: 4 },
      { wch: Math.min(28, Math.max(15, Math.ceil(maxNama * 0.82) + 2)) },
      ...targetMatrixPakets.map((p) => ({
        wch: Math.min(16, Math.max(7.5, Math.ceil((p.nama_paket || '').length * 0.8) + 1.5)),
      })),
      { wch: 6.2 },
      { wch: 6.2 },
    ];

    const safeFile = `Rekap_Tunggakan_Mapel_Kelas_${namaKelas}.xlsx`.replace(/[\\/:*?"<>|\s]+/g, '_');
    downloadStyledXlsx(safeFile, {
      sheetName: 'Rekap Semua Mapel',
      aoa,
      cols,
      rows,
      merges,
      landscape: true,
    });
  };

  // Filtered rows untuk pencarian di sub-tab
  const qSearch = searchSiswa.trim().toLowerCase();
  const filteredBelum = mode1Stats.belumUjian.filter(
    (s) => !qSearch || s.nama?.toLowerCase().includes(qSearch) || s.username?.toLowerCase().includes(qSearch)
  );

  const filteredRemedialSource =
    remedialFilter === 'remedial'
      ? mode1Stats.remedialList
      : remedialFilter === 'tuntas'
        ? mode1Stats.tuntasList
        : mode1Stats.rankingList;
  const filteredRemedial = filteredRemedialSource.filter(
    (s) => !qSearch || s.nama?.toLowerCase().includes(qSearch)
  );

  const filteredRanking = mode1Stats.rankingList.filter(
    (s) => !qSearch || s.nama?.toLowerCase().includes(qSearch)
  );

  const filteredEvaluasiSource =
    evaluasiFilter === 'catatan' ? mode1Stats.flaggedList : mode1Stats.rankingList;
  const filteredEvaluasi = filteredEvaluasiSource.filter(
    (s) => !qSearch || s.nama?.toLowerCase().includes(qSearch)
  );

  const filteredMatrixRows = (onlyTunggakan ? siswaNunggakList : matrixRows).filter(
    (r) => !qSearch || r.nama?.toLowerCase().includes(qSearch)
  );

  if (isInitLoading) {
    return (
      <div className="p-12 text-center font-bold text-slate-500 animate-pulse">
        Memuat modul statistik ujian...
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header & Mode Switcher */}
      <div className="bg-white p-6 rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-800 flex items-center gap-2.5">
              <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
                <TrendingUp size={22} />
              </div>
              <span>Statistik Kehadiran & Ketuntasan Ujian</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
              Cek daftar siswa yang belum ujian (belum ada nilai), peserta remedial, peringkat kelas, dan rekap lintas mapel per kelas.
            </p>
          </div>

          {/* Toggle Mode Utama */}
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setMainMode('per_paket')}
              className={clsx(
                'px-3.5 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                mainMode === 'per_paket'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <BookOpen size={15} />
              <span>Per Paket & Kelas</span>
            </button>
            <button
              type="button"
              onClick={() => setMainMode('lintas_paket')}
              className={clsx(
                'px-3.5 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                mainMode === 'lintas_paket'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <FileSpreadsheet size={15} />
              <span>Rekap Semua Mapel (1 Kelas)</span>
            </button>
          </div>
        </div>

        {/* Baris Filter Wajib Berdasarkan Kelas & Paket */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Pilih Kelas */}
          <div className={clsx(mainMode === 'per_paket' ? 'md:col-span-4' : 'md:col-span-5')}>
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
              1. Pilih Kelas <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedKelas}
              onChange={(e) => setSelectedKelas(e.target.value)}
              className="w-full border-2 border-slate-200 p-2.5 rounded-xl bg-white font-bold text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 cursor-pointer"
            >
              {(!isWaliScope || kelasList.length !== 1) && (
                <option value="">-- Pilih Kelas --</option>
              )}
              {kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama_kelas}
                </option>
              ))}
            </select>
          </div>

          {/* Pilih Paket (Mode 1) atau Filter Paket Aktif (Mode 2) */}
          {mainMode === 'per_paket' ? (
            <div className="md:col-span-6">
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                2. Pilih Paket Ujian <span className="text-rose-500">*</span>
              </label>
              <select
                value={selectedPaket}
                onChange={(e) => setSelectedPaket(e.target.value)}
                className="w-full border-2 border-slate-200 p-2.5 rounded-xl bg-white font-bold text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 cursor-pointer"
              >
                <option value="">-- Pilih Paket Ujian --</option>
                {paketList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama_paket} ({p.status})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="md:col-span-5 flex flex-wrap items-center gap-2 pt-2 md:pt-0">
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyPaketAktif}
                  onChange={(e) => setOnlyPaketAktif(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span>Hanya Paket Status Aktif</span>
              </label>
              <label className="flex items-center gap-2 bg-rose-50/70 border border-rose-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyTunggakan}
                  onChange={(e) => setOnlyTunggakan(e.target.checked)}
                  className="w-4 h-4 rounded text-rose-600 focus:ring-rose-500"
                />
                <span>Hanya yang Belum Lengkap</span>
              </label>
            </div>
          )}

          {/* Tombol Refresh */}
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={
                isLoadingData ||
                !selectedKelas ||
                (mainMode === 'per_paket' && !selectedPaket)
              }
              className="w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw size={16} className={clsx(isLoadingData && 'animate-spin')} />
              <span>Segarkan</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================= MODE 1: STATISTIK PER PAKET & KELAS ================= */}
      {mainMode === 'per_paket' && (
        <>
          {!selectedKelas || !selectedPaket ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-14 text-center">
              <div className="w-16 h-16 bg-indigo-50 text-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Users size={34} />
              </div>
              <h3 className="text-lg font-extrabold text-slate-800">
                Pilih Kelas dan Paket Ujian Terlebih Dahulu
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
                Data sengaja ditampilkan spesifik per kelas agar fokus dan tidak bercampur semua kelas. Silakan pilih <strong>Kelas</strong> dan <strong>Paket Ujian</strong> di atas.
              </p>
            </div>
          ) : isLoadingData ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-16 text-center">
              <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="font-bold text-slate-500 animate-pulse">
                Mencocokkan daftar siswa kelas dengan nilai ujian...
              </p>
            </div>
          ) : siswaKelas.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-14 text-center">
              <p className="font-bold text-slate-600">
                Belum ada siswa yang terdaftar pada kelas {currentKelasObj?.nama_kelas}.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Bar Persentase Kehadiran + 4 Kartu Statistik Kelas */}
              <div className="bg-white p-5 rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                      Partisipasi Ujian Kelas {currentKelasObj?.nama_kelas}
                    </span>
                    <h3 className="text-base font-black text-slate-800">
                      {currentPaketObj?.nama_paket}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black bg-indigo-50 text-indigo-800 border border-indigo-200 px-3 py-1.5 rounded-xl">
                      Kehadiran: {mode1Stats.countSudah} / {mode1Stats.totalSiswa} Siswa ({mode1Stats.persenHadir}%)
                    </span>
                    <button
                      type="button"
                      onClick={handleDownloadExcelLengkapPaket}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95"
                    >
                      <Download size={14} /> Unduh Rekap Kelas (.xlsx)
                    </button>
                  </div>
                </div>

                {/* Progress Bar Kehadiran */}
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className={clsx(
                      'h-full transition-all duration-500 rounded-full',
                      mode1Stats.persenHadir === 100
                        ? 'bg-emerald-500'
                        : mode1Stats.persenHadir >= 75
                          ? 'bg-indigo-600'
                          : 'bg-amber-500'
                    )}
                    style={{ width: `${Math.min(100, Math.max(0, mode1Stats.persenHadir))}%` }}
                  />
                </div>

                {/* 4 Kartu Ringkas */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-600 flex items-center gap-1">
                      <XCircle size={13} /> Belum Ujian (Belum Ada Nilai)
                    </p>
                    <p className="text-2xl font-black text-rose-800 mt-1">
                      {mode1Stats.countBelum}{' '}
                      <span className="text-xs font-bold text-rose-600">Siswa</span>
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 size={13} /> Sudah Ada Nilai
                    </p>
                    <p className="text-2xl font-black text-emerald-800 mt-1">
                      {mode1Stats.countSudah}{' '}
                      <span className="text-xs font-bold text-emerald-600">Siswa</span>
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 flex items-center gap-1">
                      <AlertTriangle size={13} /> Ketuntasan (KKM {kkm})
                    </p>
                    <p className="text-lg sm:text-xl font-black text-amber-900 mt-1">
                      {mode1Stats.tuntasList.length} Tuntas{' '}
                      <span className="text-xs font-bold text-rose-600">
                        / {mode1Stats.remedialList.length} Remedial
                      </span>
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1">
                      <Trophy size={13} /> Rata-Rata Kelas
                    </p>
                    <p className="text-2xl font-black text-indigo-900 mt-1">
                      {mode1Stats.countSudah > 0 ? formatBobot(mode1Stats.avgSkor) : '-'}
                      {mode1Stats.countSudah > 0 && (
                        <span className="text-[11px] font-bold text-indigo-600 ml-1.5">
                          (Max {formatBobot(mode1Stats.maxSkor)} | Min {formatBobot(mode1Stats.minSkor)})
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Kartu Rincian Tab */}
              <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 overflow-hidden">
                {/* Navigasi Sub-Tab + Pencarian */}
                <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailTab('belum')}
                      className={clsx(
                        'px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                        detailTab === 'belum'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      <XCircle size={14} />
                      <span>Belum Ujian ({mode1Stats.countBelum})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailTab('remedial')}
                      className={clsx(
                        'px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                        detailTab === 'remedial'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      <AlertTriangle size={14} />
                      <span>Remedial & KKM ({mode1Stats.remedialList.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailTab('ranking')}
                      className={clsx(
                        'px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                        detailTab === 'ranking'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      <Trophy size={14} />
                      <span>Peringkat Kelas ({mode1Stats.countSudah})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailTab('evaluasi')}
                      className={clsx(
                        'px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                        detailTab === 'evaluasi'
                          ? 'bg-slate-800 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      <Timer size={14} />
                      <span>Waktu & Kejujuran ({mode1Stats.flaggedList.length})</span>
                    </button>
                  </div>

                  <div className="relative w-full lg:w-64">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Cari nama siswa..."
                      value={searchSiswa}
                      onChange={(e) => setSearchSiswa(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* ISI SUB-TAB 1: BELUM UJIAN */}
                {detailTab === 'belum' && (
                  <div>
                    <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-rose-50/30">
                      <p className="text-xs font-semibold text-slate-600">
                        Menampilkan daftar siswa kelas <strong>{currentKelasObj?.nama_kelas}</strong> yang{' '}
                        <strong className="text-rose-700">belum memiliki nilai</strong> pada paket{' '}
                        <strong>{currentPaketObj?.nama_paket}</strong>.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCopyWaBelum}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95"
                        >
                          {copiedKey === 'wa-belum' ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedKey === 'wa-belum' ? 'Tersalin ke Clipboard!' : 'Salin Daftar ke WA'}</span>
                        </button>
                        {mode1Stats.countBelum > 0 && (
                          <button
                            type="button"
                            onClick={handleDownloadExcelBelum}
                            className="bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95"
                          >
                            <Download size={14} />
                            <span>Unduh Excel Susulan</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {mode1Stats.countBelum === 0 ? (
                      <div className="p-14 text-center">
                        <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3">
                          <CheckCircle2 size={30} />
                        </div>
                        <h4 className="font-extrabold text-base text-emerald-800">
                          Luar Biasa! Tidak Ada Siswa yang Tertinggal
                        </h4>
                        <p className="text-xs text-slate-500 mt-1">
                          Seluruh {mode1Stats.totalSiswa} siswa di kelas {currentKelasObj?.nama_kelas} sudah memiliki nilai pada paket ujian ini.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-extrabold tracking-wider">
                            <tr>
                              <th className="p-3.5 w-14 text-center">No</th>
                              <th className="p-3.5">Nama Siswa</th>
                              <th className="p-3.5">Username</th>
                              <th className="p-3.5">Kelas</th>
                              <th className="p-3.5 text-center">Status Saat Ini</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredBelum.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="p-8 text-center text-slate-400 font-semibold">
                                  Nama tidak ditemukan pada daftar belum ujian.
                                </td>
                              </tr>
                            ) : (
                              filteredBelum.map((s, idx) => (
                                <tr key={s.id} className="hover:bg-rose-50/30 transition-colors">
                                  <td className="p-3.5 text-center font-bold text-slate-500">{idx + 1}</td>
                                  <td className="p-3.5 font-extrabold text-slate-800">{s.nama}</td>
                                  <td className="p-3.5 font-mono text-xs text-slate-500">@{s.username}</td>
                                  <td className="p-3.5 font-bold text-indigo-700">
                                    {currentKelasObj?.nama_kelas || '-'}
                                  </td>
                                  <td className="p-3.5 text-center">
                                    {s.ketTipe === 'sedang' ? (
                                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                        <Clock size={12} /> {s.ketStatus}
                                      </span>
                                    ) : s.ketTipe === 'online' ? (
                                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200">
                                        {s.ketStatus}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                        <XCircle size={12} /> Belum Ujian
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* ISI SUB-TAB 2: REMEDIAL & KETUNTASAN KKM */}
                {detailTab === 'remedial' && (
                  <div>
                    <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/30">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRemedialFilter('remedial')}
                          className={clsx(
                            'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer',
                            remedialFilter === 'remedial'
                              ? 'bg-rose-600 text-white'
                              : 'bg-white text-slate-600 border border-slate-200'
                          )}
                        >
                          Perlu Remedial ({mode1Stats.remedialList.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemedialFilter('tuntas')}
                          className={clsx(
                            'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer',
                            remedialFilter === 'tuntas'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white text-slate-600 border border-slate-200'
                          )}
                        >
                          Sudah Tuntas ({mode1Stats.tuntasList.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemedialFilter('semua')}
                          className={clsx(
                            'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer',
                            remedialFilter === 'semua'
                              ? 'bg-slate-800 text-white'
                              : 'bg-white text-slate-600 border border-slate-200'
                          )}
                        >
                          Semua Sudah Ujian ({mode1Stats.countSudah})
                        </button>
                      </div>

                      {mode1Stats.remedialList.length > 0 && (
                        <button
                          type="button"
                          onClick={handleCopyWaRemedial}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95 self-start sm:self-auto"
                        >
                          {copiedKey === 'wa-remedial' ? <Check size={14} /> : <Copy size={14} />}
                          <span>
                            {copiedKey === 'wa-remedial' ? 'Daftar Remedial Tersalin!' : 'Salin Peserta Remedial ke WA'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-extrabold tracking-wider">
                          <tr>
                            <th className="p-3.5 w-14 text-center">No</th>
                            <th className="p-3.5">Nama Siswa</th>
                            <th className="p-3.5 text-center">Nilai Akhir</th>
                            <th className="p-3.5 text-center">KKM</th>
                            <th className="p-3.5 text-center">Selisih dari KKM</th>
                            <th className="p-3.5 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredRemedial.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="p-10 text-center text-slate-400 font-semibold">
                                Tidak ada data siswa pada kategori ini.
                              </td>
                            </tr>
                          ) : (
                            filteredRemedial.map((s, idx) => (
                              <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                                <td className="p-3.5 text-center font-bold text-slate-500">{idx + 1}</td>
                                <td className="p-3.5 font-extrabold text-slate-800">{s.nama}</td>
                                <td className="p-3.5 text-center font-black text-base text-slate-800">
                                  {formatBobot(s.skorAkhir)}
                                </td>
                                <td className="p-3.5 text-center font-semibold text-slate-500">{kkm}</td>
                                <td className="p-3.5 text-center font-bold">
                                  {s.selisihKkm >= 0 ? (
                                    <span className="text-emerald-600">+{formatBobot(s.selisihKkm)}</span>
                                  ) : (
                                    <span className="text-rose-600">{formatBobot(s.selisihKkm)}</span>
                                  )}
                                </td>
                                <td className="p-3.5 text-center">
                                  {s.isTuntas ? (
                                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                                      Tuntas
                                    </span>
                                  ) : (
                                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                      Perlu Remedial
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ISI SUB-TAB 3: PERINGKAT KELAS */}
                {detailTab === 'ranking' && (
                  <div>
                    {mode1Stats.rankingList.length > 0 && !qSearch && (
                      <div className="p-4 bg-gradient-to-r from-indigo-50/70 via-amber-50/40 to-indigo-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {mode1Stats.rankingList.slice(0, 3).map((top, i) => (
                          <div
                            key={top.id}
                            className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-3"
                          >
                            <div
                              className={clsx(
                                'w-10 h-10 rounded-xl flex items-center justify-center font-black text-base shrink-0',
                                i === 0
                                  ? 'bg-amber-100 text-amber-700 border border-amber-300'
                                  : i === 1
                                    ? 'bg-slate-200 text-slate-700 border border-slate-300'
                                    : 'bg-orange-100 text-orange-800 border border-orange-300'
                              )}
                            >
                              #{i + 1}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-extrabold text-sm text-slate-800 truncate">{top.nama}</p>
                              <p className="text-xs font-bold text-indigo-600">
                                Nilai: {formatBobot(top.skorAkhir)} • {formatDurasiMenitDetik(top.durasiPakaiDetik)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-extrabold tracking-wider">
                          <tr>
                            <th className="p-3.5 w-20 text-center">Peringkat</th>
                            <th className="p-3.5">Nama Siswa</th>
                            <th className="p-3.5 text-center">Nilai Akhir</th>
                            <th className="p-3.5 text-center">Durasi Kerja</th>
                            <th className="p-3.5 text-center">Status Koreksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredRanking.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="p-10 text-center text-slate-400 font-semibold">
                                Belum ada nilai siswa pada kelas dan paket ini.
                              </td>
                            </tr>
                          ) : (
                            filteredRanking.map((s) => {
                              const realRank = mode1Stats.rankingList.findIndex((x) => x.id === s.id) + 1;
                              return (
                                <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3.5 text-center font-black text-indigo-700">#{realRank}</td>
                                  <td className="p-3.5 font-extrabold text-slate-800">{s.nama}</td>
                                  <td className="p-3.5 text-center">
                                    <span
                                      className={clsx(
                                        'px-2.5 py-1 rounded-lg font-black',
                                        s.isTuntas
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-rose-100 text-rose-800'
                                      )}
                                    >
                                      {formatBobot(s.skorAkhir)}
                                    </span>
                                  </td>
                                  <td className="p-3.5 text-center font-semibold text-slate-600">
                                    {formatDurasiMenitDetik(s.durasiPakaiDetik)}
                                  </td>
                                  <td className="p-3.5 text-center">
                                    <span className="text-xs font-bold text-slate-600">{s.statusKoreksi}</span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ISI SUB-TAB 4: EVALUASI WAKTU & KEJUJURAN */}
                {detailTab === 'evaluasi' && (
                  <div>
                    <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEvaluasiFilter('catatan')}
                          className={clsx(
                            'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer',
                            evaluasiFilter === 'catatan'
                              ? 'bg-slate-800 text-white'
                              : 'bg-white text-slate-600 border border-slate-200'
                          )}
                        >
                          Perlu Perhatian ({mode1Stats.flaggedList.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setEvaluasiFilter('semua')}
                          className={clsx(
                            'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer',
                            evaluasiFilter === 'semua'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-slate-600 border border-slate-200'
                          )}
                        >
                          Semua Peserta ({mode1Stats.countSudah})
                        </button>
                      </div>
                      <div className="text-xs font-bold text-slate-600">
                        Rata-rata Durasi Kelas:{' '}
                        <span className="text-indigo-700">
                          {mode1Stats.countSudah > 0
                            ? formatDurasiMenitDetik(mode1Stats.avgDurasiDetik)
                            : '-'}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-extrabold tracking-wider">
                          <tr>
                            <th className="p-3.5 w-14 text-center">No</th>
                            <th className="p-3.5">Nama Siswa</th>
                            <th className="p-3.5 text-center">Durasi Pengerjaan</th>
                            <th className="p-3.5 text-center">Nilai</th>
                            <th className="p-3.5 text-center">Keluar Layar (Cheat)</th>
                            <th className="p-3.5 text-center">Evaluasi Kedisiplinan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredEvaluasi.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="p-10 text-center text-emerald-700 font-bold">
                                {evaluasiFilter === 'catatan'
                                  ? '✅ Tidak ditemukan indikasi pengerjaan terlalu cepat maupun pelanggaran layar di kelas ini.'
                                  : 'Belum ada peserta yang menyelesaikan ujian.'}
                              </td>
                            </tr>
                          ) : (
                            filteredEvaluasi.map((s, idx) => (
                              <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                                <td className="p-3.5 text-center font-bold text-slate-500">{idx + 1}</td>
                                <td className="p-3.5 font-extrabold text-slate-800">{s.nama}</td>
                                <td className="p-3.5 text-center font-bold text-slate-700">
                                  {formatDurasiMenitDetik(s.durasiPakaiDetik)}
                                </td>
                                <td className="p-3.5 text-center font-black">{formatBobot(s.skorAkhir)}</td>
                                <td className="p-3.5 text-center">
                                  {s.cheatCount > 0 ? (
                                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                      {s.cheatCount}x Pelanggaran
                                    </span>
                                  ) : (
                                    <span className="text-xs font-semibold text-emerald-600">0 (Bersih)</span>
                                  )}
                                </td>
                                <td className="p-3.5 text-center">
                                  <div className="flex flex-wrap items-center justify-center gap-1">
                                    {s.isTerlaluCepat && (
                                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                        Terlalu Cepat (&lt; KKM)
                                      </span>
                                    )}
                                    {s.cheatCount > 0 && (
                                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                        Indikasi Curang
                                      </span>
                                    )}
                                    {!s.hasCatatan && (
                                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        {s.isCepatTuntas ? 'Cepat & Tuntas' : 'Wajar & Tertib'}
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= MODE 2: REKAP TUNGGAKAN SEMUA MAPEL (1 KELAS) ================= */}
      {mainMode === 'lintas_paket' && (
        <>
          {!selectedKelas ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-14 text-center">
              <div className="w-16 h-16 bg-indigo-50 text-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <FileSpreadsheet size={34} />
              </div>
              <h3 className="text-lg font-extrabold text-slate-800">
                Pilih Kelas untuk Melihat Rekap Semua Mapel
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
                Fitur ini merangkum seluruh paket ujian untuk <strong>satu kelas</strong> sehingga Wali Kelas dapat langsung melihat siapa siswa yang belum lengkap ujiannya.
              </p>
            </div>
          ) : isLoadingData ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-16 text-center">
              <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="font-bold text-slate-500 animate-pulse">
                Menyusun matriks kehadiran seluruh paket ujian kelas...
              </p>
            </div>
          ) : targetMatrixPakets.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-14 text-center">
              <p className="font-bold text-slate-600">
                Tidak ada paket ujian {onlyPaketAktif ? 'berstatus Aktif' : ''}. Matikan centang &quot;Hanya Paket Status Aktif&quot; jika ingin melihat paket yang diarsipkan/nonaktif.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 overflow-hidden">
              {/* Toolbar Atas Matriks */}
              <div className="p-4 md:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-slate-700">
                    Kelas: <strong className="text-indigo-700">{currentKelasObj?.nama_kelas}</strong> ({matrixRows.length} Siswa)
                  </span>
                  <span className="bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl text-rose-800">
                    Belum Lengkap: <strong>{siswaNunggakList.length} Siswa</strong>
                  </span>
                  <span className="bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl text-emerald-800">
                    Sudah Lengkap Semua: <strong>{matrixRows.length - siswaNunggakList.length} Siswa</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-56">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Cari nama siswa..."
                      value={searchSiswa}
                      onChange={(e) => setSearchSiswa(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white outline-none focus:border-indigo-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyWaTunggakan}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95"
                  >
                    {copiedKey === 'wa-matrix' ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedKey === 'wa-matrix' ? 'Rekap Tersalin!' : 'Salin Tunggakan ke WA'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadExcelMatriksMapel}
                    className="bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95"
                  >
                    <Download size={14} />
                    <span>Unduh Excel</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-center border-collapse text-xs whitespace-nowrap">
                  <thead className="bg-indigo-900 text-white uppercase font-bold tracking-wider">
                    <tr>
                      <th className="p-3 border border-indigo-800 w-12">No</th>
                      <th className="p-3 border border-indigo-800 text-left min-w-[180px]">Nama Siswa</th>
                      {targetMatrixPakets.map((p) => (
                        <th key={p.id} className="p-3 border border-indigo-800 min-w-[110px]" title={p.nama_paket}>
                          <div className="max-w-[140px] truncate mx-auto">{p.nama_paket}</div>
                        </th>
                      ))}
                      <th className="p-3 border border-indigo-800 bg-emerald-900 text-emerald-100 w-20">Sudah</th>
                      <th className="p-3 border border-indigo-800 bg-rose-900 text-rose-100 w-20">Belum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredMatrixRows.length === 0 ? (
                      <tr>
                        <td colSpan={4 + targetMatrixPakets.length} className="p-10 text-center font-bold text-slate-400">
                          {onlyTunggakan
                            ? '🎉 Semua siswa di kelas ini sudah menuntaskan seluruh paket ujian!'
                            : 'Tidak ada siswa yang sesuai pencarian.'}
                        </td>
                      </tr>
                    ) : (
                      filteredMatrixRows.map((r, idx) => (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-2.5 border border-slate-200 font-bold text-slate-500 bg-slate-50">
                            {idx + 1}
                          </td>
                          <td className="p-2.5 border border-slate-200 text-left font-extrabold text-slate-800">
                            {r.nama}
                          </td>
                          {r.cells.map((c: any, cIdx: number) => (
                            <td
                              key={cIdx}
                              className={clsx(
                                'p-2 border border-slate-200 font-bold',
                                c.sudah ? 'bg-emerald-50/70 text-emerald-800' : 'bg-rose-50 text-rose-600'
                              )}
                            >
                              {c.sudah ? (
                                <span>✓ {formatBobot(c.skor)}</span>
                              ) : (
                                <span className="text-[11px] font-extrabold">✗ Belum</span>
                              )}
                            </td>
                          ))}
                          <td className="p-2.5 border border-slate-200 font-black text-emerald-700 bg-emerald-50/40">
                            {r.sudahCount}
                          </td>
                          <td
                            className={clsx(
                              'p-2.5 border border-slate-200 font-black',
                              r.belumCount > 0 ? 'bg-rose-100 text-rose-700' : 'text-slate-400'
                            )}
                          >
                            {r.belumCount}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
