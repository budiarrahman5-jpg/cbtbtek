'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData, getWaliKelasInfo } from '@/lib/demo-filter';
import { formatBobot, roundBobot } from '@/lib/soal-helper';
import {
  downloadStyledXlsx,
  colIndexToLetter,
  type StyledCell,
  type MergeRange,
  type ConditionalFormatRule,
} from '@/lib/styled-xlsx';
import {
  DEFAULT_JENIS_UJIAN,
  fetchPaketMetaAndJenis,
  isPaketVisibleForKelas,
  type PaketMetaMap,
} from '@/lib/paket-meta';
import {
  computeNilaiRemedialAkhir,
  fetchFiturRemedialAktif,
  fetchRemedialResultsMap,
  type RemedialStudentResult,
} from '@/lib/remedial';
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
  Sparkles,
  Info,
  X,
  ArrowUpDown,
} from 'lucide-react';
import clsx from 'clsx';

type MainMode = 'per_paket' | 'lintas_paket' | 'rekap_remedial';
type DetailTab = 'belum' | 'remedial' | 'ranking' | 'evaluasi';
type MatrixSortBy = 'nama' | 'rata_rata' | 'lolos_kkm';

interface AiAnalysisResult {
  ringkasan: string;
  prioritas_siswa: Array<{
    nama: string;
    tingkat: string;
    jumlah_belum: number;
    daftar_paket: string[];
    catatan: string;
  }>;
  rekomendasi: string[];
  pesan_wa: string;
}

export default function StatistikPage() {
  const [mainMode, setMainMode] = useState<MainMode>('per_paket');
  const [detailTab, setDetailTab] = useState<DetailTab>('belum');

  const [paketList, setPaketList] = useState<any[]>([]);
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [selectedKelas, setSelectedKelas] = useState('');
  const [selectedPaket, setSelectedPaket] = useState('');
  const [kkm, setKkm] = useState(75);
  const [isWaliScope, setIsWaliScope] = useState(false);
  const [isRemedialEnabled, setIsRemedialEnabled] = useState(false);
  const [remedialResultsMap, setRemedialResultsMap] = useState<Record<string, RemedialStudentResult>>({});

  const [isInitLoading, setIsInitLoading] = useState(true);
  const [isLoadingKelasData, setIsLoadingKelasData] = useState(false);

  // Data Terpusat untuk 1 Kelas Terpilih (Siswa & Seluruh Hasil Ujian Kelas Ini)
  const [siswaKelas, setSiswaKelas] = useState<any[]>([]);
  const [kelasHasilMap, setKelasHasilMap] = useState<Record<string, Record<string, any>>>({});

  // Filter Mode 2: Lintas Paket (Semua Mapel dalam 1 Kelas)
  const [jenisUjianList, setJenisUjianList] = useState<string[]>([...DEFAULT_JENIS_UJIAN]);
  const [paketMetaMap, setPaketMetaMap] = useState<PaketMetaMap>({});
  const [selectedJenisUjian, setSelectedJenisUjian] = useState<string>('ALL');
  const [checkedMatrixPaketIds, setCheckedMatrixPaketIds] = useState<string[]>([]);
  const [matrixSortBy, setMatrixSortBy] = useState<MatrixSortBy>('nama');
  const [excludeArchived, setExcludeArchived] = useState(true);
  const [hideBelumTerlaksana, setHideBelumTerlaksana] = useState(true);
  const [onlyTunggakan, setOnlyTunggakan] = useState(false);

  // Filter internal sub-tab
  const [searchSiswa, setSearchSiswa] = useState('');
  const [remedialFilter, setRemedialFilter] = useState<'remedial' | 'tuntas' | 'semua'>('remedial');
  const [evaluasiFilter, setEvaluasiFilter] = useState<'catatan' | 'semua'>('catatan');
  const [copiedKey, setCopiedKey] = useState('');

  // State Modal & Hasil AI Analisis Siswa Belum Selesai
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiScope, setAiScope] = useState<'semua_terlaksana' | 'paket_aktif'>('semua_terlaksana');
  const [aiEngine, setAiEngine] = useState<'auto' | 'groq' | 'gemini'>('auto');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiProviderUsed, setAiProviderUsed] = useState('');
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);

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

      const [{ data: pData }, { data: kData }, { data: pengData }, metaRes, remAktif] = await Promise.all([
        supabase.from('paket').select('*').order('created_at', { ascending: false }),
        supabase.from('kelas').select('*').order('nama_kelas', { ascending: true }),
        supabase.from('pengaturan').select('nilai').eq('kunci', 'nilai_kkm').maybeSingle(),
        fetchPaketMetaAndJenis(),
        fetchFiturRemedialAktif(),
      ]);

      const cleanPaket = filterDemoData(pData, 'paket') || [];
      const cleanKelas = filterDemoData(kData, 'kelas') || [];

      setPaketList(cleanPaket);
      setKelasList(cleanKelas);
      setJenisUjianList(metaRes.jenisList);
      setPaketMetaMap(metaRes.metaMap);
      setIsRemedialEnabled(remAktif);
      if (remAktif) {
        fetchRemedialResultsMap()
          .then((remMap) => setRemedialResultsMap(remMap))
          .catch((e) => console.warn('Gagal memuat hasil remedial di /admin/statistik:', e));
      } else {
        setRemedialResultsMap({});
        setMainMode((prev) => (prev === 'rekap_remedial' ? 'per_paket' : prev));
      }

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

  // Ambil data siswa & hasil untuk 1 kelas spesifik saat kelas dipilih
  useEffect(() => {
    setSearchSiswa('');
    setAiResult(null);
    setAiError('');

    if (selectedKelas) {
      fetchDataKelas(selectedKelas);
    } else {
      setSiswaKelas([]);
      setKelasHasilMap({});
    }
  }, [selectedKelas]);

  useEffect(() => {
    setSearchSiswa('');
  }, [selectedPaket, mainMode]);

  const fetchDataKelas = async (kelasId: string) => {
    const reqId = ++reqCounterRef.current;
    setIsLoadingKelasData(true);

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
        setKelasHasilMap({});
        return;
      }

      const studentIds = studentList.map((s: any) => s.id);
      const { data: hData, error: hErr } = await supabase
        .from('hasil')
        .select('id, user_id, paket_id, skor_akhir, waktu_sisa, cheat_count, status_koreksi, created_at')
        .in('user_id', studentIds)
        .limit(5000);

      if (hErr) throw hErr;
      if (reqId !== reqCounterRef.current) return;

      // Map: user_id -> { [paket_id]: hasilTerbaik }
      const mMap: Record<string, Record<string, any>> = {};
      (hData || []).forEach((h: any) => {
        if (!mMap[h.user_id]) mMap[h.user_id] = {};
        const prev = mMap[h.user_id][h.paket_id];
        if (!prev || (h.skor_akhir ?? 0) > (prev.skor_akhir ?? 0)) {
          mMap[h.user_id][h.paket_id] = h;
        }
      });

      setKelasHasilMap(mMap);
    } catch (err) {
      console.error('Gagal mengambil data statistik kelas:', err);
    } finally {
      if (reqId === reqCounterRef.current) {
        setIsLoadingKelasData(false);
      }
    }
  };

  const handleRefresh = async () => {
    if (selectedKelas) {
      fetchDataKelas(selectedKelas);
    }
    if (isRemedialEnabled) {
      const remMap = await fetchRemedialResultsMap();
      setRemedialResultsMap(remMap);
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

  // Hitung status keterlaksanaan setiap paket pada kelas terpilih:
  // ATURAN UTAMA: Jika satu kelas masih silang semua (0 siswa punya nilai), maka paket tersebut BELUM DILAKSANAKAN (tidak dihitung tunggakan!)
  const paketExecutionSummary = useMemo(() => {
    const byPaketId: Record<string, { sudahCount: number; sedangCount: number; isTerlaksana: boolean }> = {};
    paketList.forEach((p) => {
      let sudahCount = 0;
      let sedangCount = 0;
      siswaKelas.forEach((s) => {
        if (kelasHasilMap[s.id]?.[p.id]) {
          sudahCount++;
        } else if (s.status_ujian === 'Mengerjakan Ujian' && s.paket_aktif_id === p.id) {
          sedangCount++;
        }
      });
      byPaketId[p.id] = {
        sudahCount,
        sedangCount,
        isTerlaksana: sudahCount > 0,
      };
    });
    return byPaketId;
  }, [paketList, siswaKelas, kelasHasilMap]);

  // Kalkulasi Data Mode 1 (Per Paket & Kelas)
  const mode1Stats = useMemo(() => {
    const durasiPaketDetik = (currentPaketObj?.durasi_menit || 60) * 60;
    const batasCepatDetik = Math.max(60, Math.min(300, Math.floor(durasiPaketDetik * 0.15)));

    const belumUjian: any[] = [];
    const sudahUjian: any[] = [];
    let sedangMengerjakanCount = 0;

    siswaKelas.forEach((s) => {
      const h = selectedPaket ? kelasHasilMap[s.id]?.[selectedPaket] : null;
      if (!h) {
        let ketStatus = 'Belum Mulai';
        let ketTipe: 'belum' | 'sedang' | 'online' = 'belum';

        if (s.status_ujian === 'Mengerjakan Ujian' && s.paket_aktif_id === selectedPaket) {
          ketStatus = 'Sedang Mengerjakan (Belum Submit)';
          ketTipe = 'sedang';
          sedangMengerjakanCount++;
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
    const isPaketTerlaksana = countSudah > 0;
    // Jika paket masih silang semua (0 siswa punya nilai), jangan dihitung sebagai tunggakan ujian susulan!
    const countBelum = isPaketTerlaksana ? belumUjian.length : 0;
    const rawBelumCount = belumUjian.length;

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
      rawBelumCount,
      sedangMengerjakanCount,
      isPaketTerlaksana,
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
  }, [siswaKelas, kelasHasilMap, currentPaketObj, selectedPaket, kkm]);

  // Paket yang berlaku untuk kelas terpilih (berdasarkan Target Kelas di Kelola Paket, atau sudah punya nilai siswa kelas ini)
  const classApplicablePakets = useMemo(() => {
    if (!selectedKelas) return paketList;
    return paketList.filter(
      (p) =>
        isPaketVisibleForKelas(paketMetaMap, p.id, selectedKelas) ||
        Boolean(paketExecutionSummary[p.id]?.isTerlaksana)
    );
  }, [paketList, paketMetaMap, selectedKelas, paketExecutionSummary]);

  const hasUnsetJenisPaket = useMemo(
    () => classApplicablePakets.some((p) => !(paketMetaMap[p.id]?.jenis_ujian || '').trim()),
    [classApplicablePakets, paketMetaMap]
  );

  // Jika ganti kelas dan paket terpilih di Mode 1 tidak berlaku untuk kelas baru, reset selectedPaket
  useEffect(() => {
    if (selectedKelas && selectedPaket && !isLoadingKelasData) {
      const stillValid = classApplicablePakets.some((p) => p.id === selectedPaket);
      if (!stillValid) {
        setSelectedPaket('');
      }
    }
  }, [selectedKelas, selectedPaket, classApplicablePakets, isLoadingKelasData]);

  // Kalkulasi Data Mode 2 (Matriks Lintas Paket 1 Kelas)
  const candidateMatrixPakets = useMemo(() => {
    return classApplicablePakets.filter((p) => {
      if (excludeArchived && p.status === 'Diarsipkan') return false;
      const jenis = (paketMetaMap[p.id]?.jenis_ujian || '').trim();
      if (selectedJenisUjian === 'ALL') return true;
      if (selectedJenisUjian === '__UNSET__') return !jenis;
      return jenis === selectedJenisUjian;
    });
  }, [classApplicablePakets, excludeArchived, selectedJenisUjian, paketMetaMap]);

  const executedPaketsInScope = useMemo(
    () => candidateMatrixPakets.filter((p) => paketExecutionSummary[p.id]?.isTerlaksana),
    [candidateMatrixPakets, paketExecutionSummary]
  );

  const unexecutedPaketsInScope = useMemo(
    () => candidateMatrixPakets.filter((p) => !paketExecutionSummary[p.id]?.isTerlaksana),
    [candidateMatrixPakets, paketExecutionSummary]
  );

  // Paket yang tersedia untuk diceklis di Mode 2
  const displayedMatrixPakets = useMemo(() => {
    if (hideBelumTerlaksana) return executedPaketsInScope;
    return candidateMatrixPakets;
  }, [hideBelumTerlaksana, executedPaketsInScope, candidateMatrixPakets]);

  const displayedMatrixIdsKey = useMemo(
    () => displayedMatrixPakets.map((p) => p.id).join('|'),
    [displayedMatrixPakets]
  );

  // Otomatis ceklis semua mapel yang tersedia saat kelas / kategori / filter berubah
  useEffect(() => {
    setCheckedMatrixPaketIds(displayedMatrixPakets.map((p) => p.id));
  }, [displayedMatrixIdsKey]);

  const activeSelectedMatrixPakets = useMemo(
    () => displayedMatrixPakets.filter((p) => checkedMatrixPaketIds.includes(p.id)),
    [displayedMatrixPakets, checkedMatrixPaketIds]
  );

  const activeExecutedSelectedPakets = useMemo(
    () => activeSelectedMatrixPakets.filter((p) => paketExecutionSummary[p.id]?.isTerlaksana),
    [activeSelectedMatrixPakets, paketExecutionSummary]
  );

  const toggleMatrixPaket = (paketId: string) => {
    setCheckedMatrixPaketIds((prev) =>
      prev.includes(paketId) ? prev.filter((id) => id !== paketId) : [...prev, paketId]
    );
  };

  const selectAllMatrixPakets = () => {
    setCheckedMatrixPaketIds(displayedMatrixPakets.map((p) => p.id));
  };

  const selectExecutedMatrixPakets = () => {
    setCheckedMatrixPaketIds(
      displayedMatrixPakets
        .filter((p) => paketExecutionSummary[p.id]?.isTerlaksana)
        .map((p) => p.id)
    );
  };

  const clearMatrixPakets = () => {
    setCheckedMatrixPaketIds([]);
  };

  const matrixRows = useMemo(() => {
    return siswaKelas.map((s) => {
      const userMap = kelasHasilMap[s.id] || {};
      let sudahCount = 0;
      let belumCount = 0;
      let sumSkor = 0;
      let lolosKkmCount = 0;
      const lolosKkmPaketNames: string[] = [];
      const remedialPaketNames: string[] = [];
      const belumPaketNames: string[] = [];
      const belumPaketDetail: Array<{ nama_paket: string; status_sesi: string }> = [];

      const cells = activeSelectedMatrixPakets.map((p) => {
        const isTerlaksana = Boolean(paketExecutionSummary[p.id]?.isTerlaksana);
        const h = userMap[p.id];
        if (h) {
          const skor = roundBobot(h.skor_akhir ?? 0, 2);
          const isTuntas = skor >= kkm;
          sudahCount++;
          sumSkor += skor;
          if (isTuntas) {
            lolosKkmCount++;
            lolosKkmPaketNames.push(p.nama_paket);
          } else {
            remedialPaketNames.push(p.nama_paket);
          }
          return {
            paketId: p.id,
            namaPaket: p.nama_paket,
            sudah: true,
            isTerlaksana: true,
            skor,
            isTuntas,
          };
        }
        if (isTerlaksana) {
          belumCount++;
          belumPaketNames.push(p.nama_paket);
          let sesi = 'Belum Mulai';
          if (s.status_ujian === 'Mengerjakan Ujian' && s.paket_aktif_id === p.id) {
            sesi = 'Sedang Mengerjakan (Belum Submit)';
          } else if (s.status_login === '1') {
            sesi = 'Online';
          }
          belumPaketDetail.push({ nama_paket: p.nama_paket, status_sesi: sesi });
        }
        return {
          paketId: p.id,
          namaPaket: p.nama_paket,
          sudah: false,
          isTerlaksana,
          skor: null as number | null,
          isTuntas: false,
        };
      });

      // Rata-rata dihitung HANYA dari mapel terpilih yang sudah dikerjakan siswa
      const rataRata = sudahCount > 0 ? roundBobot(sumSkor / sudahCount, 2) : null;
      const rataRataTuntas = rataRata !== null && rataRata >= kkm;
      const namaSiswa = (s.nama || 'Siswa').trim();

      let kkmSummaryText = 'Belum mengikuti ujian';
      if (sudahCount > 0) {
        if (lolosKkmCount === sudahCount) {
          kkmSummaryText = `${namaSiswa} lolos KKM di semua ujian (${lolosKkmCount}/${sudahCount})`;
        } else if (lolosKkmCount > 0) {
          kkmSummaryText = `${namaSiswa} lolos KKM di: ${lolosKkmPaketNames.join(', ')}`;
        } else {
          kkmSummaryText = `${namaSiswa} belum lolos KKM (0/${sudahCount})`;
        }
      }

      return {
        ...s,
        cells,
        sudahCount,
        belumCount,
        rataRata,
        rataRataTuntas,
        lolosKkmCount,
        lolosKkmPaketNames,
        remedialPaketNames,
        kkmSummaryText,
        belumPaketNames,
        belumPaketDetail,
      };
    });
  }, [siswaKelas, kelasHasilMap, activeSelectedMatrixPakets, paketExecutionSummary, kkm]);

  const siswaNunggakList = useMemo(
    () => matrixRows.filter((r) => r.belumCount > 0),
    [matrixRows]
  );

  // Ringkasan rata-rata kelas per kolom mapel & keseluruhan pada Mode 2
  const matrixClassSummary = useMemo(() => {
    const perPaket = activeSelectedMatrixPakets.map((p, idx) => {
      let sum = 0;
      let count = 0;
      let tuntas = 0;
      matrixRows.forEach((r) => {
        const c = r.cells[idx];
        if (c && c.sudah && c.skor !== null) {
          sum += c.skor;
          count++;
          if (c.isTuntas) tuntas++;
        }
      });
      const avg = count > 0 ? roundBobot(sum / count, 2) : null;
      return {
        paketId: p.id,
        avg,
        isTuntas: avg !== null && avg >= kkm,
        count,
        tuntas,
      };
    });

    const validAvgs = matrixRows
      .map((r) => r.rataRata)
      .filter((v): v is number => v !== null);
    const overallAvg =
      validAvgs.length > 0
        ? roundBobot(validAvgs.reduce((acc, v) => acc + v, 0) / validAvgs.length, 2)
        : null;
    const totalSiswaAvgTuntas = matrixRows.filter((r) => r.rataRataTuntas).length;
    const totalSiswaSudahMinimal1 = validAvgs.length;

    return {
      perPaket,
      overallAvg,
      overallAvgTuntas: overallAvg !== null && overallAvg >= kkm,
      totalSiswaAvgTuntas,
      totalSiswaSudahMinimal1,
    };
  }, [activeSelectedMatrixPakets, matrixRows, kkm]);

  // Buka Modal AI Analisis & langsung jalankan analisis otomatis
  const handleOpenAiModal = () => {
    if (!selectedKelas) {
      alert('Pilih Kelas terlebih dahulu untuk menjalankan Analisis AI!');
      return;
    }
    const defaultScope: 'semua_terlaksana' | 'paket_aktif' =
      mainMode === 'per_paket' && selectedPaket && mode1Stats.isPaketTerlaksana
        ? 'paket_aktif'
        : 'semua_terlaksana';

    setAiScope(defaultScope);
    setAiError('');
    setAiResult(null);
    setIsAiModalOpen(true);
    handleRunAiAnalysis(defaultScope, aiEngine);
  };

  // Jalankan AI Analisis Siswa Belum Selesai
  const handleRunAiAnalysis = async (
    overrideScope?: 'semua_terlaksana' | 'paket_aktif',
    overrideEngine?: 'auto' | 'groq' | 'gemini'
  ) => {
    if (!selectedKelas || !currentKelasObj) return;
    const activeScope = overrideScope || aiScope;
    const activeEngine = overrideEngine || aiEngine;

    setAiError('');
    setAiResult(null);

    const namaKelas = currentKelasObj.nama_kelas;
    const totalSiswaKelas = siswaKelas.length;

    if (totalSiswaKelas === 0) {
      setAiError('Belum ada siswa terdaftar di kelas ini.');
      return;
    }

    // Tentukan cakupan paket berdasarkan pilihan activeScope
    let targetTerlaksana: Array<{ nama_paket: string; sudah_selesai: number; belum_selesai: number }> = [];
    let targetDiabaikan: string[] = [];
    let targetSiswaBelum: Array<{
      nama: string;
      jumlah_belum: number;
      paket_belum: string[];
      status_sesi: string;
    }> = [];
    let fokusPaketNama = '';

    if (activeScope === 'paket_aktif' && selectedPaket && currentPaketObj) {
      fokusPaketNama = currentPaketObj.nama_paket;
      if (!mode1Stats.isPaketTerlaksana) {
        setAiError(
          `Paket "${currentPaketObj.nama_paket}" masih silang semua (0 peserta bernilai) di kelas ${namaKelas}, artinya ujian ini belum dilaksanakan dan tidak dihitung sebagai tunggakan siswa.`
        );
        return;
      }
      targetTerlaksana = [
        {
          nama_paket: currentPaketObj.nama_paket,
          sudah_selesai: mode1Stats.countSudah,
          belum_selesai: mode1Stats.countBelum,
        },
      ];
      targetDiabaikan = unexecutedPaketsInScope.map((p) => p.nama_paket);
      targetSiswaBelum = mode1Stats.belumUjian.map((s) => ({
        nama: s.nama,
        jumlah_belum: 1,
        paket_belum: [currentPaketObj.nama_paket],
        status_sesi: s.ketStatus,
      }));
    } else {
      // Semua paket aktif/non-arsip yang sudah terlaksana di kelas ini (paket yang masih silang semua otomatis diabaikan!)
      const allExecuted = executedPaketsInScope;
      const allIgnored = unexecutedPaketsInScope;

      if (allExecuted.length === 0) {
        setAiError(
          `Di kelas ${namaKelas}, seluruh paket ujian masih silang semua (0 peserta bernilai). Artinya belum ada ujian yang dilaksanakan di kelas ini, sehingga 0 siswa dihitung menunggak.`
        );
        return;
      }

      targetTerlaksana = allExecuted.map((p) => {
        const sudah = paketExecutionSummary[p.id]?.sudahCount || 0;
        return {
          nama_paket: p.nama_paket,
          sudah_selesai: sudah,
          belum_selesai: Math.max(0, totalSiswaKelas - sudah),
        };
      });
      targetDiabaikan = allIgnored.map((p) => p.nama_paket);

      siswaKelas.forEach((s) => {
        const uMap = kelasHasilMap[s.id] || {};
        const missingNames: string[] = [];
        let sedangPaketName = '';

        allExecuted.forEach((p) => {
          if (!uMap[p.id]) {
            missingNames.push(p.nama_paket);
            if (s.status_ujian === 'Mengerjakan Ujian' && s.paket_aktif_id === p.id) {
              sedangPaketName = p.nama_paket;
            }
          }
        });

        if (missingNames.length > 0) {
          let sesiInfo = 'Belum Mulai / Offline';
          if (sedangPaketName) {
            sesiInfo = `Sedang Mengerjakan paket "${sedangPaketName}" (Belum Submit)`;
          } else if (s.status_login === '1') {
            sesiInfo = 'Online di aplikasi (Belum mulai paket tertinggal)';
          }
          targetSiswaBelum.push({
            nama: s.nama,
            jumlah_belum: missingNames.length,
            paket_belum: missingNames,
            status_sesi: sesiInfo,
          });
        }
      });

      targetSiswaBelum.sort((a, b) => b.jumlah_belum - a.jumlah_belum || a.nama.localeCompare(b.nama));
    }

    if (targetSiswaBelum.length === 0) {
      setAiProviderUsed('Sistem Otomatis');
      setAiResult({
        ringkasan: `Luar biasa! Seluruh ${totalSiswaKelas} siswa di kelas ${namaKelas} telah menyelesaikan 100% paket ujian yang sudah dilaksanakan (${targetTerlaksana.length} paket). Paket lain yang belum memiliki peserta (${targetDiabaikan.length} paket) tidak dihitung karena belum dilaksanakan.`,
        prioritas_siswa: [],
        rekomendasi: [
          'Tidak diperlukan sesi ujian susulan untuk paket yang telah terlaksana.',
          'Wali kelas dan panitia dapat melanjutkan ke tahap evaluasi ketuntasan nilai (KKM) pada tab Remedial.',
        ],
        pesan_wa: `✅ *APRESIASI KEHADIRAN UJIAN KELAS ${namaKelas}*\n\nTerima kasih, seluruh siswa kelas *${namaKelas}* (${totalSiswaKelas} siswa) telah 100% menuntaskan paket ujian yang sudah dilaksanakan (${targetTerlaksana.map((t) => t.nama_paket).join(', ')}). Pertahankan kedisiplinannya!`,
      });
      return;
    }

    setIsAiLoading(true);
    try {
      const res = await fetch('/api/gemini/analisis-statistik', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          namaKelas,
          totalSiswaKelas,
          paketTerlaksana: targetTerlaksana,
          paketDiabaikan: targetDiabaikan,
          siswaBelumSelesai: targetSiswaBelum,
          fokusPaketNama,
          provider: activeEngine,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.error === 'API_KEY_MISSING') {
          setAiError(
            'API Key AI (Groq AI / Google Gemini) belum diisi! Silakan isi terlebih dahulu pada menu Pengaturan Admin.'
          );
        } else {
          setAiError(data.error || 'Gagal menjalankan analisis AI.');
        }
      } else {
        setAiProviderUsed(data.provider || 'AI');
        setAiResult(data.analysis);
      }
    } catch (err: any) {
      console.error(err);
      setAiError('Terjadi kendala koneksi saat menghubungi server AI.');
    } finally {
      setIsAiLoading(false);
    }
  };

  // Handler Copy WhatsApp - Belum Ujian (Mode 1)
  const handleCopyWaBelum = () => {
    const namaKelas = currentKelasObj?.nama_kelas || '-';
    const namaPaket = currentPaketObj?.nama_paket || '-';

    if (!mode1Stats.isPaketTerlaksana) {
      alert('Paket ujian ini masih silang semua (belum dilaksanakan di kelas ini), sehingga belum dihitung sebagai daftar susulan.');
      return;
    }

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

  // Handler Copy WhatsApp - Tunggakan Semua Mapel (HANYA Paket Terpilih yang Sudah Dilaksanakan!)
  const handleCopyWaTunggakan = () => {
    const namaKelas = currentKelasObj?.nama_kelas || '-';
    if (activeExecutedSelectedPakets.length === 0) {
      alert('Belum ada paket ujian terpilih yang sudah dilaksanakan di kelas ini (atau ceklis minimal 1 mapel terlaksana).');
      return;
    }

    if (siswaNunggakList.length === 0) {
      const msgClear = `✅ *REKAP UJIAN KELAS ${namaKelas}*\nSeluruh siswa (${matrixRows.length} siswa) sudah menuntaskan semua paket ujian terpilih yang telah dilaksanakan (${activeExecutedSelectedPakets.length} mapel).`;
      copyToClipboard(msgClear, 'wa-matrix');
      return;
    }

    const lines = siswaNunggakList.map(
      (r, idx) => `${idx + 1}. *${r.nama}* — Belum: ${r.belumPaketNames.join(', ')}`
    );

    const msg = [
      `📋 *REKAP TUNGGAKAN UJIAN PER KELAS*`,
      `🏫 Kelas: *${namaKelas}*`,
      `📚 Mapel Terlaksana: *${activeExecutedSelectedPakets.length} Paket Ujian*`,
      `⚠️ Siswa Belum Lengkap: *${siswaNunggakList.length} dari ${matrixRows.length} Siswa*`,
      ``,
      ...lines,
      ``,
      `_(Catatan: Paket soal yang belum diujikan tidak dihitung)_`,
      `_Mohon segera menuntaskan paket ujian yang tertinggal._`,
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
      f?: string;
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
    ...(opts.f ? { f: opts.f } : {}),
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
    if (!mode1Stats.isPaketTerlaksana) {
      alert('Paket ujian ini belum dilaksanakan di kelas ini (masih silang semua), sehingga belum dihitung susulan.');
      return;
    }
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

  // Unduh Excel: Lengkap Kelas & Paket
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
        cell(
          mode1Stats.isPaketTerlaksana
            ? `Paket: ${namaPaket}  |  Kelas: ${namaKelas}  |  KKM: ${kkm}  |  Sudah Ujian: ${mode1Stats.countSudah}/${mode1Stats.totalSiswa} (${mode1Stats.persenHadir}%)  |  Belum: ${mode1Stats.countBelum}`
            : `Paket: ${namaPaket}  |  Kelas: ${namaKelas}  |  Status: UJIAN BELUM DILAKSANAKAN (0 Peserta)`,
          { sz: 8.5, color: '475569', align: 'center' }
        ),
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
        cell(s.skorAkhir, {
          t: 'n',
          bold: true,
          color: s.isTuntas ? '065F46' : '9F1239',
          bg: s.isTuntas ? 'DCFCE7' : 'FFE4E6',
          border: thinBorder,
        }),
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
        cell(
          mode1Stats.isPaketTerlaksana ? 'Belum Ujian' : 'Belum Dijadwalkan',
          {
            bold: true,
            color: mode1Stats.isPaketTerlaksana ? 'BE123C' : '64748B',
            bg: mode1Stats.isPaketTerlaksana ? 'FFF1F2' : 'F1F5F9',
            border: thinBorder,
          }
        ),
        cell('-', { color: '94A3B8', bg: 'F8FAFC', border: thinBorder }),
        cell(mode1Stats.isPaketTerlaksana ? 'Susulan' : '-', {
          bold: mode1Stats.isPaketTerlaksana,
          color: mode1Stats.isPaketTerlaksana ? '92400E' : '94A3B8',
          bg: mode1Stats.isPaketTerlaksana ? 'FEF3C7' : 'F8FAFC',
          border: thinBorder,
        }),
        cell('-', { color: '94A3B8', bg: 'F8FAFC', border: thinBorder }),
        cell(mode1Stats.isPaketTerlaksana ? s.ketStatus : 'Ujian Belum Dilaksanakan', {
          sz: 8,
          color: '64748B',
          bg: 'F8FAFC',
          border: thinBorder,
        }),
      ]);
      rows.push({ hpt: 14.5 });
    });

    const maxNama = siswaKelas.reduce((m, s) => Math.max(m, (s.nama || '').length), 12);
    const cols = [
      { wch: 4.2 },
      { wch: Math.min(30, Math.max(16, Math.ceil(maxNama * 0.85) + 2)) },
      { wch: Math.max(7, namaKelas.length + 2) },
      { wch: 14 },
      { wch: 6.5 },
      { wch: 9.5 },
      { wch: 9.5 },
      { wch: 22 },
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

  // Helper daftar baris Mode 2 yang sudah difilter & diurutkan
  const sortedFilteredMatrixRows = useMemo(() => {
    const q = searchSiswa.trim().toLowerCase();
    const base = (onlyTunggakan ? siswaNunggakList : matrixRows).filter(
      (r) => !q || r.nama?.toLowerCase().includes(q)
    );
    return [...base].sort((a, b) => {
      if (matrixSortBy === 'rata_rata') {
        return (b.rataRata ?? -1) - (a.rataRata ?? -1) || (a.nama || '').localeCompare(b.nama || '');
      }
      if (matrixSortBy === 'lolos_kkm') {
        return (
          b.lolosKkmCount - a.lolosKkmCount ||
          (b.rataRata ?? -1) - (a.rataRata ?? -1) ||
          (a.nama || '').localeCompare(b.nama || '')
        );
      }
      return (a.nama || '').localeCompare(b.nama || '');
    });
  }, [onlyTunggakan, siswaNunggakList, matrixRows, searchSiswa, matrixSortBy]);

  // Unduh Excel: Matriks Nilai, Rata-Rata & Statistik Lolos KKM (Lintas Mapel 1 Kelas)
  const handleDownloadExcelMatriksMapel = () => {
    const sourceList = sortedFilteredMatrixRows;
    if (activeSelectedMatrixPakets.length === 0) {
      alert('Pilih minimal 1 mapel/paket ujian (ceklis mapel) terlebih dahulu untuk mengunduh Excel.');
      return;
    }
    if (sourceList.length === 0) {
      alert(
        onlyTunggakan && matrixRows.length > 0
          ? 'Seluruh siswa di kelas ini sudah lengkap pada mapel terpilih (matikan centang "Hanya yang Belum Lengkap" untuk mengunduh semua siswa).'
          : 'Tidak ada data siswa untuk diunduh.'
      );
      return;
    }

    const namaKelas = currentKelasObj?.nama_kelas || 'Kelas';
    const labelJenis =
      selectedJenisUjian === 'ALL'
        ? 'Semua Jenis Ujian'
        : selectedJenisUjian === '__UNSET__'
          ? 'Tanpa Kategori'
          : selectedJenisUjian;
    const pCount = activeSelectedMatrixPakets.length;
    const avgColIdx = 2 + pCount;
    const lolosColIdx = 3 + pCount;
    const statColIdx = 4 + pCount;
    const totalCols = 5 + pCount; // No, Nama, [Mapel...], Rata-Rata, Lolos KKM, Statistik KKM

    const firstPCol = colIndexToLetter(2);
    const lastPCol = colIndexToLetter(2 + pCount - 1);
    const avgCol = colIndexToLetter(avgColIdx);
    const lolosCol = colIndexToLetter(lolosColIdx);
    // Sel KKM editable diletakkan pada baris 2 (index 1) kolom Lolos KKM
    const kkmCellRef = `$${lolosCol}$2`;

    const aoa: StyledCell[][] = [];
    const rows: Array<{ hpt: number }> = [];
    const merges: MergeRange[] = [];
    const conditionalFormats: ConditionalFormatRule[] = [];

    aoa.push(
      Array.from({ length: totalCols }, (_, i) =>
        cell(i === 0 ? `REKAP NILAI & STATISTIK KETUNTASAN KKM - KELAS ${namaKelas}` : '', {
          bold: true, sz: 11, color: '0F172A', align: 'center',
        })
      )
    );
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } });
    rows.push({ hpt: 18 });

    aoa.push(
      Array.from({ length: totalCols }, (_, i) => {
        if (i === 0) {
          return cell(
            `Kelas: ${namaKelas}  |  Kategori: ${labelJenis}  |  Mapel Terpilih: ${pCount}  |  Hijau = Nilai ≥ KKM`,
            { sz: 8.5, color: '475569', align: 'left' }
          );
        }
        if (i === avgColIdx) {
          return cell('KKM:', {
            bold: true, sz: 8.5, color: '312E81', bg: 'EEF2FF', align: 'right', border: thinBorder,
          });
        }
        if (i === lolosColIdx) {
          return cell(kkm, {
            t: 'n', bold: true, sz: 9, color: '92400E', bg: 'FEF3C7', align: 'center', border: thinBorder,
          });
        }
        if (i === statColIdx) {
          return cell('(Edit nilai atau angka KKM untuk hitung ulang otomatis)', {
            italic: true, sz: 7.5, color: '64748B', align: 'left',
          });
        }
        return cell('', { sz: 8.5, color: '475569', align: 'left' });
      })
    );
    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: avgColIdx - 1 } });
    rows.push({ hpt: 15.5 });

    const hdr: StyledCell[] = [
      cell('No', { bold: true, sz: 8.5, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      cell('Nama Siswa', { bold: true, sz: 8.5, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      ...activeSelectedMatrixPakets.map((p) => {
        const terlaksana = Boolean(paketExecutionSummary[p.id]?.isTerlaksana);
        return cell(
          terlaksana ? p.nama_paket : `${p.nama_paket} (Blm Ujian)`,
          {
            bold: true,
            sz: 8,
            color: 'FFFFFF',
            bg: terlaksana ? '312E81' : '64748B',
            border: headerBorder,
          }
        );
      }),
      cell('Rata-Rata', { bold: true, sz: 8.5, color: 'FFFFFF', bg: '0F766E', border: headerBorder }),
      cell('Lolos KKM', { bold: true, sz: 8.5, color: 'ECFDF5', bg: '064E3B', border: headerBorder }),
      cell('Statistik Lolos KKM', { bold: true, sz: 8.5, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
    ];
    aoa.push(hdr);
    rows.push({ hpt: 17 });

    const firstStudentRow = aoa.length + 1;
    sourceList.forEach((r, idx) => {
      const excelRow = firstStudentRow + idx;
      const rowScoreRange = `${firstPCol}${excelRow}:${lastPCol}${excelRow}`;
      const rowCells: StyledCell[] = [
        cell(idx + 1, { t: 'n', bold: true, sz: 8.5, bg: 'F8FAFC', border: thinBorder }),
        cell(r.nama || '-', { bold: true, sz: 8.5, align: 'left', border: thinBorder }),
      ];

      r.cells.forEach((c: any) => {
        if (c.sudah && c.skor !== null) {
          if (c.isTuntas) {
            rowCells.push(
              cell(c.skor, { t: 'n', bold: true, sz: 8.5, color: '065F46', bg: 'DCFCE7', border: thinBorder })
            );
          } else {
            rowCells.push(
              cell(c.skor, { t: 'n', bold: true, sz: 8.5, color: '9F1239', bg: 'FFE4E6', border: thinBorder })
            );
          }
        } else if (!c.isTerlaksana) {
          rowCells.push(
            cell('-', { sz: 8, color: '94A3B8', bg: 'F8FAFC', border: thinBorder })
          );
        } else {
          rowCells.push(
            cell('BELUM', { bold: true, sz: 7.5, color: 'B45309', bg: 'FEF3C7', border: thinBorder })
          );
        }
      });

      // Kolom Rata-Rata (Rumus AVERAGE otomatis dari mapel yang sudah dikerjakan, hijau jika >= KKM)
      const avgFormula = `IF(COUNT(${rowScoreRange})=0,"-",ROUND(AVERAGE(${rowScoreRange}),2))`;
      if (r.rataRata !== null) {
        rowCells.push(
          cell(r.rataRata, {
            t: 'n',
            f: avgFormula,
            bold: true,
            sz: 8.5,
            color: r.rataRataTuntas ? '064E3B' : '9F1239',
            bg: r.rataRataTuntas ? 'BBF7D0' : 'FFE4E6',
            border: thinBorder,
          })
        );
      } else {
        rowCells.push(cell('-', { t: 's', f: avgFormula, sz: 8, color: '94A3B8', bg: 'F8FAFC', border: thinBorder }));
      }

      // Kolom Lolos KKM (X/Y) otomatis mengikuti nilai & KKM
      const lolosRatio = r.sudahCount > 0 ? `${r.lolosKkmCount}/${r.sudahCount}` : '-';
      const lolosFormula = `IF(COUNT(${rowScoreRange})=0,"-",COUNTIF(${rowScoreRange},">="&${kkmCellRef})&"/"&COUNT(${rowScoreRange}))`;
      const lolosAll = r.sudahCount > 0 && r.lolosKkmCount === r.sudahCount;
      const lolosPartial = r.lolosKkmCount > 0 && r.lolosKkmCount < r.sudahCount;
      rowCells.push(
        cell(lolosRatio, {
          t: 's',
          f: lolosFormula,
          bold: true,
          sz: 8.5,
          color: lolosAll ? '065F46' : lolosPartial ? '92400E' : r.sudahCount > 0 ? '9F1239' : '94A3B8',
          bg: lolosAll ? 'DCFCE7' : lolosPartial ? 'FEF3C7' : r.sudahCount > 0 ? 'FFE4E6' : 'F8FAFC',
          border: thinBorder,
        })
      );

      // Kolom Keterangan Statistik Lolos KKM
      rowCells.push(
        cell(r.kkmSummaryText, {
          sz: 8,
          align: 'left',
          color: lolosAll ? '065F46' : r.lolosKkmCount > 0 ? '1E293B' : '64748B',
          bg: lolosAll ? 'F0FDF4' : 'FFFFFF',
          border: thinBorder,
        })
      );

      aoa.push(rowCells);
      rows.push({ hpt: 15 });
    });

    const lastStudentRow = firstStudentRow + sourceList.length - 1;
    const summaryExcelRow = lastStudentRow + 1;
    const avgColRange = `${avgCol}${firstStudentRow}:${avgCol}${lastStudentRow}`;

    // Baris Ringkasan Rata-Rata Kelas di bagian bawah (Rumus AVERAGE otomatis)
    const summaryCells: StyledCell[] = [
      cell('', { bold: true, sz: 8.5, bg: 'E2E8F0', border: thinBorder }),
      cell('RATA-RATA KELAS', { bold: true, sz: 8.5, align: 'left', color: '0F172A', bg: 'E2E8F0', border: thinBorder }),
      ...matrixClassSummary.perPaket.map((s, pIdx) => {
        const pCol = colIndexToLetter(2 + pIdx);
        const pRange = `${pCol}${firstStudentRow}:${pCol}${lastStudentRow}`;
        const pAvgFormula = `IF(COUNT(${pRange})=0,"-",ROUND(AVERAGE(${pRange}),2))`;
        return s.avg !== null
          ? cell(s.avg, {
              t: 'n',
              f: pAvgFormula,
              bold: true,
              sz: 8.5,
              color: s.isTuntas ? '064E3B' : '9F1239',
              bg: s.isTuntas ? 'BBF7D0' : 'FECDD3',
              border: thinBorder,
            })
          : cell('-', { t: 's', f: pAvgFormula, sz: 8, color: '64748B', bg: 'E2E8F0', border: thinBorder });
      }),
      matrixClassSummary.overallAvg !== null
        ? cell(matrixClassSummary.overallAvg, {
            t: 'n',
            f: `IF(COUNT(${avgColRange})=0,"-",ROUND(AVERAGE(${avgColRange}),2))`,
            bold: true,
            sz: 8.5,
            color: matrixClassSummary.overallAvgTuntas ? '064E3B' : '9F1239',
            bg: matrixClassSummary.overallAvgTuntas ? '86EFAC' : 'FECDD3',
            border: thinBorder,
          })
        : cell('-', {
            t: 's',
            f: `IF(COUNT(${avgColRange})=0,"-",ROUND(AVERAGE(${avgColRange}),2))`,
            sz: 8,
            color: '64748B',
            bg: 'E2E8F0',
            border: thinBorder,
          }),
      cell(
        `${matrixClassSummary.totalSiswaAvgTuntas}/${matrixClassSummary.totalSiswaSudahMinimal1}`,
        {
          t: 's',
          f: `COUNTIF(${avgColRange},">="&${kkmCellRef})&"/"&COUNT(${avgColRange})`,
          bold: true,
          sz: 8.5,
          color: '0F172A',
          bg: 'E2E8F0',
          border: thinBorder,
        }
      ),
      cell(
        `${matrixClassSummary.totalSiswaAvgTuntas} dari ${matrixClassSummary.totalSiswaSudahMinimal1} siswa punya rata-rata ≥ KKM (${kkm})`,
        {
          t: 's',
          f: `COUNTIF(${avgColRange},">="&${kkmCellRef})&" dari "&COUNT(${avgColRange})&" siswa punya rata-rata ≥ KKM ("&${kkmCellRef}&")"`,
          bold: true,
          sz: 8,
          align: 'left',
          color: '0F172A',
          bg: 'E2E8F0',
          border: thinBorder,
        }
      ),
    ];
    aoa.push(summaryCells);
    rows.push({ hpt: 16 });

    // Conditional Formatting otomatis: warna hijau/merah ikut berubah saat nilai atau KKM diedit di Excel
    conditionalFormats.push(
      {
        sqref: `${firstPCol}${firstStudentRow}:${lastPCol}${lastStudentRow}`,
        formula: `AND(ISNUMBER(${firstPCol}${firstStudentRow}),${firstPCol}${firstStudentRow}>=${kkmCellRef})`,
        bg: 'DCFCE7',
        color: '065F46',
        bold: true,
      },
      {
        sqref: `${firstPCol}${firstStudentRow}:${lastPCol}${lastStudentRow}`,
        formula: `AND(ISNUMBER(${firstPCol}${firstStudentRow}),${firstPCol}${firstStudentRow}<${kkmCellRef})`,
        bg: 'FFE4E6',
        color: '9F1239',
        bold: true,
      },
      {
        sqref: `${avgCol}${firstStudentRow}:${avgCol}${summaryExcelRow}`,
        formula: `AND(ISNUMBER(${avgCol}${firstStudentRow}),${avgCol}${firstStudentRow}>=${kkmCellRef})`,
        bg: 'BBF7D0',
        color: '064E3B',
        bold: true,
      },
      {
        sqref: `${avgCol}${firstStudentRow}:${avgCol}${summaryExcelRow}`,
        formula: `AND(ISNUMBER(${avgCol}${firstStudentRow}),${avgCol}${firstStudentRow}<${kkmCellRef})`,
        bg: 'FFE4E6',
        color: '9F1239',
        bold: true,
      },
      {
        sqref: `${firstPCol}${summaryExcelRow}:${lastPCol}${summaryExcelRow}`,
        formula: `AND(ISNUMBER(${firstPCol}${summaryExcelRow}),${firstPCol}${summaryExcelRow}>=${kkmCellRef})`,
        bg: 'BBF7D0',
        color: '064E3B',
        bold: true,
      },
      {
        sqref: `${firstPCol}${summaryExcelRow}:${lastPCol}${summaryExcelRow}`,
        formula: `AND(ISNUMBER(${firstPCol}${summaryExcelRow}),${firstPCol}${summaryExcelRow}<${kkmCellRef})`,
        bg: 'FECDD3',
        color: '9F1239',
        bold: true,
      }
    );

    const maxNama = sourceList.reduce((m, s) => Math.max(m, (s.nama || '').length), 14);
    const maxStat = sourceList.reduce((m, s) => Math.max(m, (s.kkmSummaryText || '').length), 24);
    const cols = [
      { wch: 4 },
      { wch: Math.min(28, Math.max(15, Math.ceil(maxNama * 0.84) + 2)) },
      ...activeSelectedMatrixPakets.map((p) => ({
        wch: Math.min(18, Math.max(8, Math.ceil((p.nama_paket || '').length * 0.8) + 2)),
      })),
      { wch: 9.5 },
      { wch: 9.5 },
      { wch: Math.min(48, Math.max(26, Math.ceil(maxStat * 0.78) + 2)) },
    ];

    const safeFile = `Rekap_Nilai_KKM_Kelas_${namaKelas}_${labelJenis}.xlsx`.replace(/[\\/:*?"<>|\s]+/g, '_');
    downloadStyledXlsx(safeFile, {
      sheetName: 'Rekap Nilai KKM',
      aoa,
      cols,
      rows,
      merges,
      conditionalFormats,
      landscape: true,
    });
  };

  // Data Mode 3: Rekap Remedial (No, Nama, Kelas, Nilai Ujian Utama, Nilai Remedial)
  const rekapRemedialRows = useMemo(() => {
    if (!selectedKelas || !selectedPaket) return [];
    const namaKelas = currentKelasObj?.nama_kelas || '-';
    return siswaKelas.map((s) => {
      const h = kelasHasilMap[s.id]?.[selectedPaket] || null;
      const nilaiUtama = h ? roundBobot(h.skor_akhir ?? 0, 2) : null;
      const remRec = remedialResultsMap[`${selectedPaket}::${s.id}`] || null;

      let nilaiRemedial: number | null = null;
      let statusLabel = 'Belum Ujian';
      let statusType: 'belum' | 'tuntas_utama' | 'tuntas_remedial' | 'masih_kurang' | 'perlu_remedial' = 'belum';

      if (nilaiUtama !== null) {
        if (nilaiUtama >= kkm) {
          statusLabel = remRec ? 'Tuntas Utama (+ Perbaikan)' : 'Tuntas (Ujian Utama)';
          statusType = 'tuntas_utama';
        } else if (remRec) {
          const bestSource = Math.max(remRec.skor_remedial_mentah ?? 0, remRec.nilai_remedial_akhir ?? 0);
          nilaiRemedial = computeNilaiRemedialAkhir(nilaiUtama, bestSource, kkm);
          if (nilaiRemedial >= kkm) {
            statusLabel = 'Tuntas via Remedial';
            statusType = 'tuntas_remedial';
          } else {
            statusLabel = 'Sudah Remedial (< KKM)';
            statusType = 'masih_kurang';
          }
        } else {
          statusLabel = 'Perlu Remedial';
          statusType = 'perlu_remedial';
        }
      }

      return {
        id: s.id,
        nama: s.nama || '-',
        kelasNama: namaKelas,
        nilaiUtama,
        nilaiRemedial,
        skorMentahRemedial: remRec ? remRec.skor_remedial_mentah : null,
        statusLabel,
        statusType,
      };
    });
  }, [siswaKelas, kelasHasilMap, selectedKelas, selectedPaket, currentKelasObj, remedialResultsMap, kkm]);

  const handleDownloadExcelRekapRemedial = () => {
    if (!selectedKelas || !selectedPaket || rekapRemedialRows.length === 0) {
      alert('Pilih Kelas dan Paket Ujian yang memiliki data siswa terlebih dahulu.');
      return;
    }

    const namaKelas = currentKelasObj?.nama_kelas || 'Kelas';
    const namaPaket = currentPaketObj?.nama_paket || 'Paket';
    const totalCols = 6; // No, Nama, Kelas, Nilai Ujian Utama, Nilai Remedial, Status
    const kkmCellRef = '$E$2';

    const aoa: StyledCell[][] = [];
    const rows: Array<{ hpt: number }> = [];
    const merges: MergeRange[] = [];
    const conditionalFormats: ConditionalFormatRule[] = [];

    aoa.push([
      cell(`REKAP NILAI UJIAN UTAMA & NILAI REMEDIAL - KELAS ${namaKelas}`, {
        bold: true, sz: 11, color: '0F172A', align: 'center',
      }),
      cell(''), cell(''), cell(''), cell(''), cell(''),
    ]);
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } });
    rows.push({ hpt: 18 });

    aoa.push([
      cell(`Paket: ${namaPaket}  |  Kelas: ${namaKelas}  |  Nilai Remedial naik maksimal sampai KKM`, {
        sz: 8.5, color: '475569', align: 'left',
      }),
      cell(''), cell(''),
      cell('KKM:', { bold: true, sz: 8.5, color: '312E81', bg: 'EEF2FF', align: 'right', border: thinBorder }),
      cell(kkm, { t: 'n', bold: true, sz: 9, color: '92400E', bg: 'FEF3C7', align: 'center', border: thinBorder }),
      cell('(Edit KKM)', { italic: true, sz: 7.5, color: '64748B', align: 'left' }),
    ]);
    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 2 } });
    rows.push({ hpt: 15.5 });

    aoa.push([
      cell('No', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      cell('Nama Siswa', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      cell('Kelas', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
      cell('Nilai Ujian Utama', { bold: true, sz: 9, color: 'FFFFFF', bg: '312E81', border: headerBorder }),
      cell('Nilai Remedial', { bold: true, sz: 9, color: 'ECFDF5', bg: '064E3B', border: headerBorder }),
      cell('Status', { bold: true, sz: 9, color: 'FFFFFF', bg: '1E1B4B', border: headerBorder }),
    ]);
    rows.push({ hpt: 17 });

    const firstRow = aoa.length + 1;
    rekapRemedialRows.forEach((r, idx) => {
      aoa.push([
        cell(idx + 1, { t: 'n', bold: true, bg: 'F8FAFC', border: thinBorder }),
        cell(r.nama, { bold: true, align: 'left', border: thinBorder }),
        cell(r.kelasNama, { border: thinBorder }),
        r.nilaiUtama !== null
          ? cell(r.nilaiUtama, {
              t: 'n',
              bold: true,
              color: r.nilaiUtama >= kkm ? '065F46' : '9F1239',
              bg: r.nilaiUtama >= kkm ? 'DCFCE7' : 'FFE4E6',
              border: thinBorder,
            })
          : cell('-', { color: '94A3B8', bg: 'F8FAFC', border: thinBorder }),
        r.nilaiRemedial !== null
          ? cell(r.nilaiRemedial, {
              t: 'n',
              bold: true,
              color: r.nilaiRemedial >= kkm ? '065F46' : '92400E',
              bg: r.nilaiRemedial >= kkm ? 'BBF7D0' : 'FEF3C7',
              border: thinBorder,
            })
          : cell('-', { color: '94A3B8', bg: 'F8FAFC', border: thinBorder }),
        cell(r.statusLabel, {
          bold: true,
          sz: 8.5,
          color:
            r.statusType === 'tuntas_utama' || r.statusType === 'tuntas_remedial'
              ? '065F46'
              : r.statusType === 'perlu_remedial' || r.statusType === 'masih_kurang'
                ? '9F1239'
                : '64748B',
          bg:
            r.statusType === 'tuntas_utama' || r.statusType === 'tuntas_remedial'
              ? 'ECFDF5'
              : r.statusType === 'perlu_remedial' || r.statusType === 'masih_kurang'
                ? 'FFF1F2'
                : 'F8FAFC',
          border: thinBorder,
        }),
      ]);
      rows.push({ hpt: 15 });
    });

    const lastRow = firstRow + rekapRemedialRows.length - 1;
    const validUtama = rekapRemedialRows.map((r) => r.nilaiUtama).filter((v): v is number => v !== null);
    const validRem = rekapRemedialRows.map((r) => r.nilaiRemedial).filter((v): v is number => v !== null);
    const avgUtama = validUtama.length > 0 ? roundBobot(validUtama.reduce((a, b) => a + b, 0) / validUtama.length, 2) : '-';
    const avgRem = validRem.length > 0 ? roundBobot(validRem.reduce((a, b) => a + b, 0) / validRem.length, 2) : '-';

    aoa.push([
      cell('', { bg: 'E2E8F0', border: thinBorder }),
      cell('RATA-RATA KELAS', { bold: true, align: 'left', color: '0F172A', bg: 'E2E8F0', border: thinBorder }),
      cell('', { bg: 'E2E8F0', border: thinBorder }),
      cell(avgUtama, {
        t: typeof avgUtama === 'number' ? 'n' : 's',
        f: `IF(COUNT(D${firstRow}:D${lastRow})=0,"-",ROUND(AVERAGE(D${firstRow}:D${lastRow}),2))`,
        bold: true,
        color: '0F172A',
        bg: 'E2E8F0',
        border: thinBorder,
      }),
      cell(avgRem, {
        t: typeof avgRem === 'number' ? 'n' : 's',
        f: `IF(COUNT(E${firstRow}:E${lastRow})=0,"-",ROUND(AVERAGE(E${firstRow}:E${lastRow}),2))`,
        bold: true,
        color: '064E3B',
        bg: 'E2E8F0',
        border: thinBorder,
      }),
      cell(`${validRem.length} siswa sudah remedial`, {
        bold: true, sz: 8.5, color: '0F172A', bg: 'E2E8F0', border: thinBorder,
      }),
    ]);
    rows.push({ hpt: 16 });

    conditionalFormats.push(
      {
        sqref: `D${firstRow}:E${lastRow}`,
        formula: `AND(ISNUMBER(D${firstRow}),D${firstRow}>=${kkmCellRef})`,
        bg: 'DCFCE7',
        color: '065F46',
        bold: true,
      },
      {
        sqref: `D${firstRow}:E${lastRow}`,
        formula: `AND(ISNUMBER(D${firstRow}),D${firstRow}<${kkmCellRef})`,
        bg: 'FFE4E6',
        color: '9F1239',
        bold: true,
      }
    );

    const maxNama = rekapRemedialRows.reduce((m, r) => Math.max(m, r.nama.length), 14);
    const cols = [
      { wch: 4.2 },
      { wch: Math.min(30, Math.max(16, Math.ceil(maxNama * 0.85) + 2)) },
      { wch: Math.max(8, namaKelas.length + 2) },
      { wch: 15 },
      { wch: 14 },
      { wch: 24 },
    ];

    const safeFile = `Rekap_Remedial_${namaKelas}_${namaPaket}.xlsx`.replace(/[\\/:*?"<>|\s]+/g, '_');
    downloadStyledXlsx(safeFile, {
      sheetName: 'Rekap Remedial',
      aoa,
      cols,
      rows,
      merges,
      conditionalFormats,
      landscape: false,
    });
  };

  // Filtered rows untuk pencarian di sub-tab
  const qSearch = searchSiswa.trim().toLowerCase();
  const filteredRekapRemedialRows = rekapRemedialRows.filter(
    (r) => !qSearch || r.nama.toLowerCase().includes(qSearch)
  );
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

  const filteredMatrixRows = sortedFilteredMatrixRows;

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
              Cek siswa belum selesai per kelas, analisis cerdas AI, peserta remedial, dan rekap lintas mapel (paket silang semua otomatis tidak dihitung).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Tombol AI Analisis Siswa Belum Selesai */}
            <button
              type="button"
              onClick={handleOpenAiModal}
              disabled={!selectedKelas || isLoadingKelasData}
              className="bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:via-indigo-700 hover:to-blue-700 text-white px-4 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-2 shadow-md shadow-indigo-600/25 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              title={!selectedKelas ? 'Pilih Kelas terlebih dahulu' : 'Analisis AI Siswa Belum Selesai di Kelas Ini'}
            >
              <Sparkles size={15} className="animate-pulse" />
              <span>Analisis AI Siswa Belum Selesai</span>
            </button>

            {/* Toggle Mode Utama */}
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setMainMode('per_paket')}
                className={clsx(
                  'px-3 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                  mainMode === 'per_paket'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <BookOpen size={14} />
                <span>Per Paket & Kelas</span>
              </button>
              <button
                type="button"
                onClick={() => setMainMode('lintas_paket')}
                className={clsx(
                  'px-3 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                  mainMode === 'lintas_paket'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <FileSpreadsheet size={14} />
                <span>Rekap Semua Mapel (1 Kelas)</span>
              </button>
              {isRemedialEnabled && (
                <button
                  type="button"
                  onClick={() => setMainMode('rekap_remedial')}
                  className={clsx(
                    'px-3 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer',
                    mainMode === 'rekap_remedial'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-emerald-700 hover:text-emerald-900'
                  )}
                >
                  <Sparkles size={14} />
                  <span>Rekap Remedial</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Baris Filter Wajib Berdasarkan Kelas & Paket */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Pilih Kelas */}
          <div className={clsx(mainMode !== 'lintas_paket' ? 'md:col-span-4' : 'md:col-span-3')}>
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

          {/* Pilih Paket (Mode 1 & Mode 3 Rekap Remedial) atau Filter Matriks (Mode 2) */}
          {mainMode !== 'lintas_paket' ? (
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
                {classApplicablePakets.map((p) => {
                  const sum = selectedKelas ? paketExecutionSummary[p.id] : null;
                  const jenisTag = (paketMetaMap[p.id]?.jenis_ujian || '').trim();
                  const prefix = jenisTag ? `[${jenisTag}] ` : '';
                  const statusInfo =
                    selectedKelas && siswaKelas.length > 0 && sum
                      ? sum.isTerlaksana
                        ? ` — ✓ ${sum.sudahCount}/${siswaKelas.length} Selesai`
                        : ' — ⏳ Belum Dilaksanakan'
                      : ` (${p.status})`;
                  return (
                    <option key={p.id} value={p.id}>
                      {prefix}
                      {p.nama_paket}
                      {statusInfo}
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            <div className="md:col-span-7 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    2. Kategori / Jenis Ujian
                  </label>
                  <select
                    value={selectedJenisUjian}
                    onChange={(e) => setSelectedJenisUjian(e.target.value)}
                    className="w-full border-2 border-slate-200 p-2.5 rounded-xl bg-white font-bold text-xs sm:text-sm text-slate-800 outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="ALL">Semua Kategori Ujian</option>
                    {jenisUjianList.map((j) => (
                      <option key={j} value={j}>
                        {j}
                      </option>
                    ))}
                    {hasUnsetJenisPaket && <option value="__UNSET__">Tanpa Kategori</option>}
                  </select>
                </div>

                <div className="sm:col-span-7 flex flex-wrap items-center gap-1.5">
                  <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-2 rounded-xl text-[11px] font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={excludeArchived}
                      onChange={(e) => setExcludeArchived(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Tanpa Arsip</span>
                  </label>
                  <label
                    className="flex items-center gap-1.5 bg-indigo-50/70 border border-indigo-200 px-2.5 py-2 rounded-xl text-[11px] font-bold text-indigo-900 cursor-pointer select-none"
                    title="Sembunyikan kolom paket soal yang masih silang semua (0 peserta bernilai / belum dilaksanakan di kelas ini)"
                  >
                    <input
                      type="checkbox"
                      checked={hideBelumTerlaksana}
                      onChange={(e) => setHideBelumTerlaksana(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Hanya Terlaksana ({executedPaketsInScope.length})</span>
                  </label>
                  <label className="flex items-center gap-1.5 bg-rose-50/70 border border-rose-200 px-2.5 py-2 rounded-xl text-[11px] font-bold text-rose-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyTunggakan}
                      onChange={(e) => setOnlyTunggakan(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-rose-600 focus:ring-rose-500"
                    />
                    <span>Belum Lengkap</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Tombol Refresh */}
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoadingKelasData || !selectedKelas}
              className="w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw size={16} className={clsx(isLoadingKelasData && 'animate-spin')} />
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
                Data ditampilkan spesifik per kelas agar fokus dan tidak bercampur semua kelas. Jika Kelas sudah dipilih, Anda juga bisa langsung menekan tombol <strong>Analisis AI Siswa Belum Selesai</strong> di kanan atas.
              </p>
            </div>
          ) : isLoadingKelasData ? (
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
              {/* Banner Informasi Jika Paket Ini Masih Silang Semua (0 Nilai) -> Belum Dilaksanakan */}
              {!mode1Stats.isPaketTerlaksana && (
                <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex items-start gap-3.5 text-amber-950 shadow-2xs">
                  <div className="p-2.5 bg-amber-500 text-white rounded-xl shrink-0">
                    <Info size={20} />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-extrabold text-sm sm:text-base">
                      Paket Ujian Ini Belum Dilaksanakan di Kelas {currentKelasObj?.nama_kelas}
                    </h4>
                    <p className="text-xs text-amber-900/90 leading-relaxed font-medium">
                      Seluruh siswa ({mode1Stats.totalSiswa} siswa) masih belum memiliki nilai pada paket{' '}
                      <strong>{currentPaketObj?.nama_paket}</strong> (masih silang/kosong semua). Sesuai aturan sistem, paket yang belum dilaksanakan <strong>tidak dihitung sebagai tunggakan ujian susulan</strong>.
                      {mode1Stats.sedangMengerjakanCount > 0 && (
                        <span className="block mt-1 font-bold text-indigo-800">
                          ⚡ Catatan Live: Terdeteksi {mode1Stats.sedangMengerjakanCount} siswa sedang mengerjakan paket ini namun belum menekan selesai.
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              )}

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
                      {mode1Stats.isPaketTerlaksana
                        ? `Kehadiran: ${mode1Stats.countSudah} / ${mode1Stats.totalSiswa} Siswa (${mode1Stats.persenHadir}%)`
                        : 'Status: Belum Dilaksanakan (0 Peserta)'}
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
                  <div
                    className={clsx(
                      'p-4 rounded-xl border',
                      mode1Stats.isPaketTerlaksana
                        ? 'bg-rose-50/70 border-rose-200'
                        : 'bg-slate-50 border-slate-200'
                    )}
                  >
                    <p
                      className={clsx(
                        'text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1',
                        mode1Stats.isPaketTerlaksana ? 'text-rose-600' : 'text-slate-500'
                      )}
                    >
                      {mode1Stats.isPaketTerlaksana ? <XCircle size={13} /> : <Clock size={13} />}
                      <span>
                        {mode1Stats.isPaketTerlaksana
                          ? 'Belum Selesai (Tunggakan)'
                          : 'Tunggakan (Blm Terlaksana)'}
                      </span>
                    </p>
                    <p
                      className={clsx(
                        'text-2xl font-black mt-1',
                        mode1Stats.isPaketTerlaksana ? 'text-rose-800' : 'text-slate-600'
                      )}
                    >
                      {mode1Stats.countBelum}{' '}
                      <span className="text-xs font-bold">
                        {mode1Stats.isPaketTerlaksana ? 'Siswa' : '(Tidak Dihitung)'}
                      </span>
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
                      <span>
                        Belum Ujian ({mode1Stats.isPaketTerlaksana ? mode1Stats.countBelum : 'Belum Terlaksana'})
                      </span>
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
                    {!mode1Stats.isPaketTerlaksana ? (
                      <div className="p-12 text-center space-y-2">
                        <div className="w-14 h-14 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center mx-auto mb-2">
                          <Clock size={28} />
                        </div>
                        <h4 className="font-extrabold text-base text-slate-800">
                          Ujian Belum Dilaksanakan di Kelas {currentKelasObj?.nama_kelas}
                        </h4>
                        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                          Karena seluruh siswa di kelas ini masih belum memiliki nilai (silang semua), paket ini otomatis <strong>tidak dihitung</strong> sebagai daftar tunggakan ujian susulan. Daftar susulan baru aktif setelah minimal ada peserta kelas ini yang menyelesaikan ujian.
                        </p>
                      </div>
                    ) : (
                      <>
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
                      </>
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
                Fitur ini merangkum seluruh paket ujian yang sudah dilaksanakan pada <strong>satu kelas</strong>. Paket soal yang masih silang semua otomatis tidak dihitung sebagai tunggakan.
              </p>
            </div>
          ) : isLoadingKelasData ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-16 text-center">
              <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="font-bold text-slate-500 animate-pulse">
                Menyusun matriks kehadiran seluruh paket ujian kelas...
              </p>
            </div>
          ) : candidateMatrixPakets.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-14 text-center space-y-3">
              <p className="font-bold text-slate-600">
                Tidak ada paket ujian yang sesuai dengan kelas &amp; kategori ujian terpilih.
              </p>
              {selectedJenisUjian !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedJenisUjian('ALL')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                >
                  Tampilkan Semua Kategori Ujian
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 overflow-hidden">
              {/* Toolbar Atas Matriks */}
              <div className="p-4 md:p-5 border-b border-slate-200 bg-slate-50/70 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-slate-700">
                      Kelas: <strong className="text-indigo-700">{currentKelasObj?.nama_kelas}</strong> ({matrixRows.length} Siswa)
                    </span>
                    <span className="bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl text-emerald-800">
                      KKM: <strong>{kkm}</strong> (Hijau = Nilai ≥ {kkm})
                    </span>
                    <span className="bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl text-indigo-800">
                      Mapel Diceklis: <strong>{activeSelectedMatrixPakets.length}</strong>/{displayedMatrixPakets.length}
                    </span>
                    {matrixClassSummary.overallAvg !== null && (
                      <span className="bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-xl text-teal-800">
                        Rata-Rata Kelas: <strong>{formatBobot(matrixClassSummary.overallAvg)}</strong>
                      </span>
                    )}
                    <span className="bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl text-rose-800">
                      Belum Lengkap: <strong>{siswaNunggakList.length} Siswa</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-full sm:w-48">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Cari nama siswa..."
                        value={searchSiswa}
                        onChange={(e) => setSearchSiswa(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
                      <ArrowUpDown size={13} className="text-slate-400 shrink-0" />
                      <select
                        value={matrixSortBy}
                        onChange={(e) => setMatrixSortBy(e.target.value as MatrixSortBy)}
                        className="text-xs font-bold text-slate-700 bg-transparent outline-none cursor-pointer"
                        title="Urutkan daftar siswa"
                      >
                        <option value="nama">Urut: Nama (A-Z)</option>
                        <option value="rata_rata">Urut: Rata-Rata Tertinggi</option>
                        <option value="lolos_kkm">Urut: Lolos KKM Terbanyak</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyWaTunggakan}
                      disabled={activeExecutedSelectedPakets.length === 0}
                      className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                    >
                      {copiedKey === 'wa-matrix' ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedKey === 'wa-matrix' ? 'Tersalin!' : 'Salin Tunggakan WA'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadExcelMatriksMapel}
                      disabled={activeSelectedMatrixPakets.length === 0}
                      className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                    >
                      <Download size={14} />
                      <span>Unduh Excel (.xlsx)</span>
                    </button>
                  </div>
                </div>

                {/* Panel Ceklis Mapel / Paket Ujian yang Ditampilkan & Diekspor */}
                {displayedMatrixPakets.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                        Pilih / Ceklis Mapel Ujian yang Dihitung ({activeSelectedMatrixPakets.length} dari {displayedMatrixPakets.length} dipilih):
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={selectAllMatrixPakets}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition cursor-pointer"
                        >
                          Ceklis Semua
                        </button>
                        {!hideBelumTerlaksana && executedPaketsInScope.length > 0 && (
                          <button
                            type="button"
                            onClick={selectExecutedMatrixPakets}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
                          >
                            Hanya Terlaksana
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={clearMatrixPakets}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200 transition cursor-pointer"
                        >
                          Bersihkan
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {displayedMatrixPakets.map((p) => {
                        const checked = checkedMatrixPaketIds.includes(p.id);
                        const terlaksana = Boolean(paketExecutionSummary[p.id]?.isTerlaksana);
                        const jenisTag = (paketMetaMap[p.id]?.jenis_ujian || '').trim();
                        return (
                          <label
                            key={p.id}
                            className={clsx(
                              'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer select-none',
                              checked
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-300'
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMatrixPaket(p.id)}
                              className="w-3.5 h-3.5 rounded accent-white cursor-pointer"
                            />
                            <span className="max-w-[180px] truncate">{p.nama_paket}</span>
                            {jenisTag && (
                              <span
                                className={clsx(
                                  'text-[10px] px-1.5 py-0.5 rounded font-bold',
                                  checked ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'
                                )}
                              >
                                {jenisTag}
                              </span>
                            )}
                            {!terlaksana && (
                              <span
                                className={clsx(
                                  'text-[10px] font-semibold',
                                  checked ? 'text-amber-200' : 'text-amber-600'
                                )}
                              >
                                (Blm Ujian)
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {displayedMatrixPakets.length === 0 ? (
                <div className="p-14 text-center space-y-3">
                  <div className="w-14 h-14 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center mx-auto">
                    <Clock size={28} />
                  </div>
                  <h4 className="font-extrabold text-base text-slate-800">
                    Belum Ada Paket Ujian yang Dilaksanakan di Kelas {currentKelasObj?.nama_kelas}
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    Terdapat <strong>{unexecutedPaketsInScope.length} paket soal</strong> pada filter ini, namun seluruhnya masih silang semua (0 peserta bernilai) di kelas ini sehingga otomatis diabaikan dan tidak dihitung sebagai tunggakan siswa.
                  </p>
                  <button
                    type="button"
                    onClick={() => setHideBelumTerlaksana(false)}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                  >
                    Tampilkan kolom paket yang belum dilaksanakan
                  </button>
                </div>
              ) : activeSelectedMatrixPakets.length === 0 ? (
                <div className="p-14 text-center space-y-3">
                  <div className="w-14 h-14 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center mx-auto">
                    <BookOpen size={28} />
                  </div>
                  <h4 className="font-extrabold text-base text-slate-800">
                    Belum Ada Mapel yang Diceklis
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Ceklis minimal satu mapel/paket ujian di panel atas untuk menampilkan nilai, rata-rata, dan statistik lolos KKM.
                  </p>
                  <button
                    type="button"
                    onClick={selectAllMatrixPakets}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    Ceklis Semua Mapel
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-center border-collapse text-xs whitespace-nowrap">
                    <thead className="bg-indigo-900 text-white uppercase font-bold tracking-wider">
                      <tr>
                        <th className="p-3 border border-indigo-800 w-11">No</th>
                        <th className="p-3 border border-indigo-800 text-left min-w-[180px]">Nama Siswa</th>
                        {activeSelectedMatrixPakets.map((p) => {
                          const terlaksana = Boolean(paketExecutionSummary[p.id]?.isTerlaksana);
                          const jenisTag = (paketMetaMap[p.id]?.jenis_ujian || '').trim();
                          return (
                            <th
                              key={p.id}
                              className={clsx(
                                'p-3 border min-w-[115px]',
                                terlaksana ? 'border-indigo-800 bg-indigo-900' : 'border-slate-600 bg-slate-600 text-slate-200'
                              )}
                              title={
                                terlaksana
                                  ? `${p.nama_paket}${jenisTag ? ` (${jenisTag})` : ''}`
                                  : `${p.nama_paket} — Belum dilaksanakan (tidak dihitung tunggakan)`
                              }
                            >
                              <div className="max-w-[155px] truncate mx-auto">{p.nama_paket}</div>
                              {jenisTag && (
                                <div className="text-[9px] font-semibold text-indigo-200 normal-case mt-0.5">
                                  {jenisTag}
                                </div>
                              )}
                              {!terlaksana && (
                                <div className="text-[9px] font-semibold text-amber-200 normal-case mt-0.5">
                                  ⏳ Belum Dilaksanakan
                                </div>
                              )}
                            </th>
                          );
                        })}
                        <th
                          className="p-3 border border-indigo-800 bg-teal-900 text-teal-50 min-w-[90px]"
                          title="Rata-rata dihitung dari mapel terpilih yang sudah dikerjakan siswa"
                        >
                          Rata-Rata
                        </th>
                        <th className="p-3 border border-indigo-800 bg-emerald-900 text-emerald-50 text-left min-w-[240px]">
                          Statistik Lolos KKM (≥ {kkm})
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredMatrixRows.length === 0 ? (
                        <tr>
                          <td colSpan={4 + activeSelectedMatrixPakets.length} className="p-10 text-center font-bold text-slate-400">
                            {onlyTunggakan
                              ? '🎉 Semua siswa di kelas ini sudah menuntaskan seluruh paket ujian terpilih!'
                              : 'Tidak ada siswa yang sesuai pencarian.'}
                          </td>
                        </tr>
                      ) : (
                        filteredMatrixRows.map((r, idx) => (
                          <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-2.5 border border-slate-200 font-bold text-slate-500 bg-slate-50">
                              {idx + 1}
                            </td>
                            <td className="p-2.5 border border-slate-200 text-left font-extrabold text-slate-800">
                              <div>{r.nama}</div>
                              {r.belumCount > 0 && (
                                <div className="text-[10px] font-bold text-rose-600 mt-0.5">
                                  Belum: {r.belumCount} mapel
                                </div>
                              )}
                            </td>
                            {r.cells.map((c: any, cIdx: number) => (
                              <td
                                key={cIdx}
                                className={clsx(
                                  'p-2.5 border border-slate-200',
                                  c.sudah
                                    ? c.isTuntas
                                      ? 'bg-emerald-100 text-emerald-900 font-black'
                                      : 'bg-rose-50 text-rose-700 font-bold'
                                    : !c.isTerlaksana
                                      ? 'bg-slate-50 text-slate-400'
                                      : 'bg-amber-50/60 text-amber-700 font-bold'
                                )}
                                title={
                                  c.sudah
                                    ? c.isTuntas
                                      ? `Lolos KKM (≥ ${kkm})`
                                      : `Di bawah KKM (< ${kkm})`
                                    : !c.isTerlaksana
                                      ? 'Ujian belum dilaksanakan'
                                      : 'Siswa belum mengerjakan'
                                }
                              >
                                {c.sudah ? (
                                  <span>{formatBobot(c.skor)}</span>
                                ) : !c.isTerlaksana ? (
                                  <span className="text-[10px] font-semibold italic text-slate-400">
                                    ⏳ Blm Ujian
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-extrabold">✗ Belum</span>
                                )}
                              </td>
                            ))}
                            <td
                              className={clsx(
                                'p-2.5 border border-slate-200 font-black text-sm',
                                r.rataRata === null
                                  ? 'bg-slate-50 text-slate-400'
                                  : r.rataRataTuntas
                                    ? 'bg-emerald-200/80 text-emerald-950'
                                    : 'bg-rose-100/80 text-rose-800'
                              )}
                              title={
                                r.rataRata !== null
                                  ? `Rata-rata dari ${r.sudahCount} mapel yang sudah dikerjakan`
                                  : 'Belum ada nilai'
                              }
                            >
                              {r.rataRata !== null ? formatBobot(r.rataRata) : '-'}
                            </td>
                            <td className="p-2.5 border border-slate-200 text-left whitespace-normal min-w-[240px] max-w-[360px]">
                              <div className="flex items-start gap-2">
                                <span
                                  className={clsx(
                                    'px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 mt-0.5',
                                    r.sudahCount === 0
                                      ? 'bg-slate-100 text-slate-500'
                                      : r.lolosKkmCount === r.sudahCount
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : r.lolosKkmCount > 0
                                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                          : 'bg-rose-100 text-rose-700 border border-rose-300'
                                  )}
                                >
                                  {r.sudahCount > 0 ? `${r.lolosKkmCount}/${r.sudahCount} KKM` : '0/0'}
                                </span>
                                <span
                                  className={clsx(
                                    'text-[11px] leading-snug',
                                    r.sudahCount > 0 && r.lolosKkmCount === r.sudahCount
                                      ? 'font-bold text-emerald-800'
                                      : r.lolosKkmCount > 0
                                        ? 'font-semibold text-slate-700'
                                        : 'font-medium text-slate-500'
                                  )}
                                >
                                  {r.kkmSummaryText}
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredMatrixRows.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-100 font-black text-slate-800 border-t-2 border-slate-300">
                          <td className="p-2.5 border border-slate-300"></td>
                          <td className="p-2.5 border border-slate-300 text-left uppercase text-[11px] tracking-wider">
                            Rata-Rata Kelas
                          </td>
                          {matrixClassSummary.perPaket.map((s) => (
                            <td
                              key={s.paketId}
                              className={clsx(
                                'p-2.5 border border-slate-300 font-black',
                                s.avg === null
                                  ? 'text-slate-400'
                                  : s.isTuntas
                                    ? 'bg-emerald-200/80 text-emerald-950'
                                    : 'bg-rose-100 text-rose-800'
                              )}
                              title={s.count > 0 ? `${s.tuntas}/${s.count} siswa lolos KKM` : 'Belum ada nilai'}
                            >
                              {s.avg !== null ? formatBobot(s.avg) : '-'}
                            </td>
                          ))}
                          <td
                            className={clsx(
                              'p-2.5 border border-slate-300 font-black text-sm',
                              matrixClassSummary.overallAvg === null
                                ? 'text-slate-400'
                                : matrixClassSummary.overallAvgTuntas
                                  ? 'bg-emerald-300/80 text-emerald-950'
                                  : 'bg-rose-200 text-rose-900'
                            )}
                          >
                            {matrixClassSummary.overallAvg !== null
                              ? formatBobot(matrixClassSummary.overallAvg)
                              : '-'}
                          </td>
                          <td className="p-2.5 border border-slate-300 text-left text-[11px] font-bold text-slate-700 whitespace-normal">
                            {matrixClassSummary.totalSiswaAvgTuntas} dari {matrixClassSummary.totalSiswaSudahMinimal1} siswa punya rata-rata ≥ KKM ({kkm})
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ================= MODE 3: REKAP REMEDIAL (HANYA AKTIF JIKA CEKLIS PENGATURAN ON) ================= */}
      {isRemedialEnabled && mainMode === 'rekap_remedial' && (
        <>
          {!selectedKelas || !selectedPaket ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-14 text-center">
              <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Sparkles size={34} />
              </div>
              <h3 className="text-lg font-extrabold text-slate-800">
                Pilih Kelas dan Paket Ujian untuk Rekap Remedial
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
                Menampilkan tabel lengkap perbandingan <strong>Nilai Ujian Utama</strong> dan <strong>Nilai Remedial (mentok maksimal KKM {kkm})</strong> untuk seluruh siswa di kelas terpilih.
              </p>
            </div>
          ) : isLoadingKelasData ? (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 p-16 text-center">
              <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="font-bold text-slate-500 animate-pulse">
                Menyusun rekap nilai ujian utama &amp; nilai remedial...
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 overflow-hidden">
              <div className="p-4 md:p-5 border-b border-slate-200 bg-emerald-50/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-slate-700">
                    Kelas: <strong className="text-indigo-700">{currentKelasObj?.nama_kelas}</strong> ({rekapRemedialRows.length} Siswa)
                  </span>
                  <span className="bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-xl text-emerald-800">
                    Tuntas Utama: <strong>{rekapRemedialRows.filter((r) => r.statusType === 'tuntas_utama').length}</strong>
                  </span>
                  <span className="bg-teal-100 border border-teal-200 px-3 py-1.5 rounded-xl text-teal-900">
                    Tuntas via Remedial: <strong>{rekapRemedialRows.filter((r) => r.statusType === 'tuntas_remedial').length}</strong>
                  </span>
                  <span className="bg-rose-100 border border-rose-200 px-3 py-1.5 rounded-xl text-rose-800">
                    Belum Tuntas: <strong>{rekapRemedialRows.filter((r) => r.statusType === 'perlu_remedial' || r.statusType === 'masih_kurang').length}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-52">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Cari nama siswa..."
                      value={searchSiswa}
                      onChange={(e) => setSearchSiswa(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadExcelRekapRemedial}
                    disabled={rekapRemedialRows.length === 0}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Unduh Excel Remedial (.xlsx)</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead className="bg-indigo-900 text-white uppercase text-[11px] font-extrabold tracking-wider">
                    <tr>
                      <th className="p-3.5 w-12 text-center">No</th>
                      <th className="p-3.5">Nama Siswa</th>
                      <th className="p-3.5 text-center">Kelas</th>
                      <th className="p-3.5 text-center">Nilai Ujian Utama</th>
                      <th className="p-3.5 text-center bg-emerald-900">Nilai Remedial (Max KKM {kkm})</th>
                      <th className="p-3.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRekapRemedialRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-10 text-center text-slate-400 font-semibold">
                          Tidak ada data siswa yang sesuai pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredRekapRemedialRows.map((r, idx) => (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3.5 text-center font-bold text-slate-500">{idx + 1}</td>
                          <td className="p-3.5 font-extrabold text-slate-800">{r.nama}</td>
                          <td className="p-3.5 text-center font-bold text-indigo-700">{r.kelasNama}</td>
                          <td className="p-3.5 text-center">
                            {r.nilaiUtama !== null ? (
                              <span
                                className={clsx(
                                  'px-2.5 py-1 rounded-lg font-black',
                                  r.nilaiUtama >= kkm
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                                )}
                              >
                                {formatBobot(r.nilaiUtama)}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-semibold">-</span>
                            )}
                          </td>
                          <td className="p-3.5 text-center bg-emerald-50/30">
                            {r.nilaiRemedial !== null ? (
                              <span
                                className={clsx(
                                  'px-2.5 py-1 rounded-lg font-black',
                                  r.nilaiRemedial >= kkm
                                    ? 'bg-emerald-200 text-emerald-950 border border-emerald-300'
                                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                                )}
                                title={
                                  r.skorMentahRemedial !== null
                                    ? `Skor mentah remedial: ${formatBobot(r.skorMentahRemedial)} (dibatasi maksimal KKM ${kkm})`
                                    : undefined
                                }
                              >
                                {formatBobot(r.nilaiRemedial)}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-semibold">-</span>
                            )}
                          </td>
                          <td className="p-3.5 text-center">
                            <span
                              className={clsx(
                                'px-2.5 py-1 rounded-full text-[11px] font-bold border',
                                r.statusType === 'tuntas_utama'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : r.statusType === 'tuntas_remedial'
                                    ? 'bg-teal-100 text-teal-800 border-teal-300'
                                    : r.statusType === 'perlu_remedial' || r.statusType === 'masih_kurang'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-slate-100 text-slate-500 border-slate-200'
                              )}
                            >
                              {r.statusLabel}
                            </span>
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

      {/* ================= MODAL FITUR AI ANALISIS SISWA BELUM SELESAI ================= */}
      {isAiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header Modal AI */}
            <div className="px-5 py-4 bg-gradient-to-r from-purple-700 via-indigo-700 to-blue-700 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/15 rounded-xl">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg leading-tight">
                    AI Analisis Siswa Belum Selesai — Kelas {currentKelasObj?.nama_kelas}
                  </h3>
                  <p className="text-[11px] text-indigo-100 font-medium">
                    Paket soal yang masih silang semua otomatis diabaikan karena ujian belum dilaksanakan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAiModalOpen(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body Modal AI */}
            <div className="p-5 overflow-y-auto space-y-4 custom-scrollbar flex-1">
              {/* Pengaturan Cakupan & Mesin AI */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                      Cakupan Analisis Kelas {currentKelasObj?.nama_kelas}
                    </label>
                    <select
                      value={aiScope}
                      onChange={(e) => {
                        setAiScope(e.target.value as 'semua_terlaksana' | 'paket_aktif');
                        setAiResult(null);
                        setAiError('');
                      }}
                      disabled={isAiLoading}
                      className="w-full border border-slate-300 bg-white p-2.5 rounded-lg text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                    >
                      <option value="semua_terlaksana">
                        Seluruh Paket yang Sudah Dilaksanakan ({executedPaketsInScope.length} Paket)
                      </option>
                      {selectedPaket && currentPaketObj && (
                        <option value="paket_aktif">
                          Khusus Paket Terpilih: {currentPaketObj.nama_paket}
                        </option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                      Mesin Kecerdasan Buatan (AI)
                    </label>
                    <select
                      value={aiEngine}
                      onChange={(e) => setAiEngine(e.target.value as 'auto' | 'groq' | 'gemini')}
                      disabled={isAiLoading}
                      className="w-full border border-slate-300 bg-white p-2.5 rounded-lg text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                    >
                      <option value="auto">⚡ Otomatis (Groq Kilat + Cadangan Gemini)</option>
                      <option value="groq">🚀 Groq AI</option>
                      <option value="gemini">🌟 Google Gemini</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg">
                      ✓ Paket Dihitung:{' '}
                      {aiScope === 'paket_aktif' && selectedPaket
                        ? mode1Stats.isPaketTerlaksana
                          ? '1 Paket'
                          : '0 Paket'
                        : `${executedPaketsInScope.length} Paket`}
                    </span>
                    <span className="bg-slate-200/70 text-slate-600 px-2.5 py-1 rounded-lg">
                      ⏳ Diabaikan (Silang Semua): {unexecutedPaketsInScope.length} Paket
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRunAiAnalysis()}
                    disabled={isAiLoading}
                    className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-4 py-2 rounded-xl font-extrabold text-xs flex items-center gap-2 shadow-sm transition active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles size={14} className={clsx(isAiLoading && 'animate-spin')} />
                    <span>{isAiLoading ? 'AI Sedang Menganalisis...' : aiResult ? 'Analisis Ulang AI' : 'Mulai Analisis AI'}</span>
                  </button>
                </div>
              </div>

              {/* Pesan Error / Info Paket Belum Dilaksanakan */}
              {aiError && (
                <div className="bg-amber-50 border border-amber-300 text-amber-900 p-4 rounded-xl text-xs font-bold flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              )}

              {/* Loading Skeleton */}
              {isAiLoading && (
                <div className="p-10 text-center space-y-3">
                  <div className="w-10 h-10 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p className="text-xs font-bold text-purple-800 animate-pulse">
                    AI sedang menyaring paket terlaksana & memetakan siswa kelas {currentKelasObj?.nama_kelas} yang belum selesai...
                  </p>
                </div>
              )}

              {/* Hasil Analisis AI */}
              {!isAiLoading && aiResult && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  {/* Ringkasan Kondisi Kelas */}
                  <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-800">
                        📊 Ringkasan Analisis Kelas
                      </span>
                      {aiProviderUsed && (
                        <span className="text-[10px] font-bold bg-white text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full">
                          Diproses oleh: {aiProviderUsed}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 font-medium leading-relaxed">
                      {aiResult.ringkasan}
                    </p>
                  </div>

                  {/* Daftar Prioritas Siswa Belum Selesai */}
                  {aiResult.prioritas_siswa && aiResult.prioritas_siswa.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-extrabold text-slate-800">
                        🎯 Pemetaan Siswa Belum Selesai ({aiResult.prioritas_siswa.length} Siswa)
                      </div>
                      <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto custom-scrollbar">
                        {aiResult.prioritas_siswa.map((item, idx) => {
                          const tLower = (item.tingkat || '').toLowerCase();
                          const isHigh = tLower.includes('tinggi') || (item.jumlah_belum ?? 0) >= 2;
                          const isTech = tLower.includes('teknis') || tLower.includes('cek');
                          return (
                            <div key={idx} className="p-3.5 bg-white hover:bg-slate-50/70 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-extrabold text-xs sm:text-sm text-slate-800">
                                  {idx + 1}. {item.nama}
                                </span>
                                <span
                                  className={clsx(
                                    'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border',
                                    isHigh
                                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                                      : isTech
                                        ? 'bg-sky-100 text-sky-800 border-sky-200'
                                        : 'bg-amber-100 text-amber-800 border-amber-200'
                                  )}
                                >
                                  {item.tingkat || 'Perlu Susulan'} • {item.jumlah_belum || item.daftar_paket?.length || 1} Mapel
                                </span>
                              </div>
                              {Array.isArray(item.daftar_paket) && item.daftar_paket.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {item.daftar_paket.map((pk, pIdx) => (
                                    <span
                                      key={pIdx}
                                      className="text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded"
                                    >
                                      ✗ {pk}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {item.catatan && (
                                <p className="text-xs text-slate-600 font-medium pt-0.5">{item.catatan}</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Rekomendasi Tindak Lanjut */}
                  {aiResult.rekomendasi && aiResult.rekomendasi.length > 0 && (
                    <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                        💡 Rekomendasi Tindak Lanjut Wali Kelas / Panitia
                      </h4>
                      <ul className="list-disc ml-4 space-y-1 text-xs text-slate-700 font-medium">
                        {aiResult.rekomendasi.map((rek, rIdx) => (
                          <li key={rIdx}>{rek}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Draft Pesan WhatsApp Buatan AI */}
                  {aiResult.pesan_wa && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                          📲 Pesan Pengumuman WhatsApp Siap Kirim
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(aiResult.pesan_wa, 'wa-ai')}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 shadow-2xs transition active:scale-95 cursor-pointer"
                        >
                          {copiedKey === 'wa-ai' ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedKey === 'wa-ai' ? 'Pesan WA Tersalin!' : 'Salin Pesan WA'}</span>
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 bg-white p-3 rounded-lg border border-slate-200 leading-relaxed">
                        {aiResult.pesan_wa}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer Modal AI */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsAiModalOpen(false)}
                className="bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs px-5 py-2 rounded-xl transition cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
