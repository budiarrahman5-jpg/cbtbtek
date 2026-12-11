'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData, getWaliKelasInfo } from '@/lib/demo-filter';
import {
  normalizeSoalList,
  isBenarSalahJawabBenar,
  getSoalBobot,
  formatBobot,
  roundBobot,
  parseSkorValue,
} from '@/lib/soal-helper';
import { PieChart, Search, Printer, FileSpreadsheet, Check, X, Download, ArrowUpDown, Users, CheckCircle2, Clock } from 'lucide-react';
import clsx from 'clsx';
import { downloadStyledXlsx, colIndexToLetter, type ConditionalFormatRule } from '@/lib/styled-xlsx';

export default function AnalisisSoalPage() {
  const [paketList, setPaketList] = useState<any[]>([]);
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [selectedPaket, setSelectedPaket] = useState('');
  const [selectedKelas, setSelectedKelas] = useState('ALL');
  const [isWaliScope, setIsWaliScope] = useState(false);
  const [kkm, setKkm] = useState(75);
  const [isLoading, setIsLoading] = useState(false);
  const [soalList, setSoalList] = useState<any[]>([]);
  const [processedData, setProcessedData] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [itemStats, setItemStats] = useState<any[]>([]);
  const [printScale, setPrintScale] = useState('auto');
  const [sortBy, setSortBy] = useState<'nama' | 'nilai'>('nama');

  const getEffectiveZoom = () => {
    if (printScale !== 'auto') return printScale;
    if (soalList.length > 45) return '55%';
    if (soalList.length > 35) return '65%';
    if (soalList.length > 25) return '75%';
    if (soalList.length > 15) return '85%';
    return '100%';
  };

  useEffect(() => {
    fetchInit();
  }, []);

  const fetchInit = async () => {
    const { isWaliKelas } = getWaliKelasInfo();
    setIsWaliScope(isWaliKelas);

    let { data: pData } = await supabase.from('paket').select('*').order('nama_paket');
    pData = filterDemoData(pData, 'paket');
    if (pData) setPaketList(pData);

    let { data: kData } = await supabase.from('kelas').select('*').order('nama_kelas');
    kData = filterDemoData(kData, 'kelas');
    if (kData) {
      setKelasList(kData);
      if (isWaliKelas && kData.length === 1) {
        setSelectedKelas(kData[0].id);
      }
    }

    const { data: pengData } = await supabase.from('pengaturan').select('nilai').eq('kunci', 'nilai_kkm').maybeSingle();
    if (pengData?.nilai) {
      setKkm(Number(pengData.nilai) || 75);
    }
  };

  const hitungSkorSoal = (soal: any, jwb: any, detailJawaban: any) => {
    const bobot = getSoalBobot(soal);
    if (detailJawaban && detailJawaban[`koreksi_${soal.id}`] !== undefined && detailJawaban[`koreksi_${soal.id}`] !== '') {
      return parseSkorValue(detailJawaban[`koreksi_${soal.id}`], 0);
    }

    if (!jwb) return 0;

    if (soal.tipe === 'Benar/Salah') {
      return isBenarSalahJawabBenar(soal, jwb) ? bobot : 0;
    }

    if (soal.tipe === 'PG') {
      return (typeof jwb === 'string' && jwb.trim().toUpperCase() === (soal.kunci || '').trim().toUpperCase()) ? bobot : 0;
    }

    if (soal.tipe === 'PG Kompleks') {
      const kunciArr = (soal.kunci || '').split(',').map((k: string) => k.trim().toUpperCase());
      let benarCount = 0;
      if (Array.isArray(jwb)) {
        jwb.forEach((x: string) => { if (kunciArr.includes(x)) benarCount++; });
        return kunciArr.length > 0 ? roundBobot((benarCount / kunciArr.length) * bobot, 2) : 0;
      }
      return 0;
    }

    if (soal.tipe === 'Menjodohkan') {
      try {
        const kunciAsli = JSON.parse(soal.kunci || '[]');
        let benarCount = 0;
        if (Array.isArray(jwb)) {
          jwb.forEach((c: any) => {
            if (kunciAsli.find((k: any) => k.premisId === c.premisId && k.responsId === c.responsId)) benarCount++;
          });
        }
        return kunciAsli.length > 0 ? roundBobot((benarCount / kunciAsli.length) * bobot, 2) : 0;
      } catch (e) {
        return 0;
      }
    }

    if (soal.tipe === 'Isian') {
      return (soal.kunci && String(jwb).toLowerCase().trim() === soal.kunci.toLowerCase().trim()) ? bobot : 0;
    }

    return 0;
  };

  const prosesAnalisis = async () => {
    if (!selectedPaket) {
      alert('Pilih paket ujian terlebih dahulu!');
      return;
    }

    setIsLoading(true);

    // 1. Ambil soal untuk paket ini
    let { data: relData } = await supabase
      .from('paket_soal')
      .select('soal(*)')
      .eq('paket_id', selectedPaket);

    let rawSoal = relData ? normalizeSoalList(relData.map((r: any) => r.soal)) : [];
    rawSoal = filterDemoData(rawSoal, 'soal') || [];
    setSoalList(rawSoal);

    const totalBobotMaks = rawSoal.reduce((sum: number, s: any) => sum + getSoalBobot(s), 0) || 100;

    const { isWaliKelas, allowedKelasIds } = getWaliKelasInfo();

    // 2. Ambil data seluruh siswa yang terdaftar di kelas yang dipilih
    let userQuery = supabase
      .from('users')
      .select('id, nama, username, kelas_id, kelas(nama_kelas)')
      .eq('role', 'siswa')
      .order('nama', { ascending: true });

    if (selectedKelas !== 'ALL') {
      userQuery = userQuery.eq('kelas_id', selectedKelas);
    } else if (isWaliKelas && allowedKelasIds.length > 0) {
      userQuery = userQuery.in('kelas_id', allowedKelasIds);
    }

    let { data: allSiswa } = await userQuery;
    allSiswa = filterDemoData(allSiswa, 'users') || [];

    // 3. Ambil data hasil ujian untuk paket ini
    let { data: hasilData } = await supabase
      .from('hasil')
      .select('*, users(id, nama, username, kelas_id, kelas(nama_kelas))')
      .eq('paket_id', selectedPaket);

    hasilData = filterDemoData(hasilData, 'hasil') || [];

    // Jika pilih Semua Kelas, pastikan siswa dari hasil yang mungkin belum ada di allSiswa tetap terangkut
    if (selectedKelas === 'ALL' && hasilData) {
      const existingUserIds = new Set(allSiswa.map((s: any) => s.id));
      hasilData.forEach((h: any) => {
        if (!existingUserIds.has(h.user_id) && h.users) {
          allSiswa.push({
            id: h.user_id,
            nama: h.users?.nama || 'Siswa',
            username: h.users?.username || '-',
            kelas_id: h.users?.kelas_id || null,
            kelas: h.users?.kelas || { nama_kelas: '-' }
          });
        }
      });
    }

    if (!allSiswa || allSiswa.length === 0) {
      setProcessedData([]);
      setStats(null);
      setItemStats([]);
      setIsLoading(false);
      alert('Tidak ada siswa yang terdaftar di kelas yang dipilih.');
      return;
    }

    // 4. Proses skor per butir untuk setiap siswa di kelas
    const siswaList = allSiswa.map((siswa: any) => {
      // Cari hasil ujian untuk siswa ini (jika ada lebih dari satu, ambil skor tertinggi/terakhir)
      const studentResults = hasilData ? hasilData.filter((h: any) => h.user_id === siswa.id) : [];
      const h = studentResults.sort((a: any, b: any) => (b.skor_akhir || 0) - (a.skor_akhir || 0))[0];

      if (h) {
        const detailJawaban = h.detail_jawaban || {};
        const scores = rawSoal.map((soal: any) => {
          const jwb = detailJawaban[soal.id];
          return hitungSkorSoal(soal, jwb, detailJawaban);
        });

        const totalSkor = roundBobot(scores.reduce((sum: number, sc: number) => sum + sc, 0), 2);
        const nilaiAkhir = roundBobot((totalSkor / totalBobotMaks) * 100, 2);
        const isTuntas = nilaiAkhir >= kkm;

        return {
          id: siswa.id,
          nama: siswa.nama || '-',
          kelas: siswa.kelas?.nama_kelas || '-',
          scores,
          totalSkor,
          nilaiAkhir,
          isTuntas,
          statusUjian: 'Selesai'
        };
      } else {
        // Siswa terdaftar di kelas tapi belum mengerjakan ujian ini
        const scores = rawSoal.map(() => 0);
        return {
          id: siswa.id,
          nama: siswa.nama || '-',
          kelas: siswa.kelas?.nama_kelas || '-',
          scores,
          totalSkor: 0,
          nilaiAkhir: 0,
          isTuntas: false,
          statusUjian: 'Belum Ujian'
        };
      }
    });

    // Urutkan siswa
    if (sortBy === 'nama') {
      siswaList.sort((a: any, b: any) => a.nama.localeCompare(b.nama));
    } else {
      siswaList.sort((a: any, b: any) => {
        if (a.statusUjian === 'Belum Ujian' && b.statusUjian !== 'Belum Ujian') return 1;
        if (a.statusUjian !== 'Belum Ujian' && b.statusUjian === 'Belum Ujian') return -1;
        return b.nilaiAkhir - a.nilaiAkhir || a.nama.localeCompare(b.nama);
      });
    }

    setProcessedData(siswaList);

    // 5. Hitung Statistik Ringkasan Bawah (berdasarkan peserta yang mengikuti ujian)
    const totalSiswa = siswaList.length;
    const pesertaUjian = siswaList.filter((s: any) => s.statusUjian === 'Selesai');
    const countPeserta = pesertaUjian.length;
    const countBelum = totalSiswa - countPeserta;

    if (countPeserta > 0) {
      const sumJumlah = roundBobot(pesertaUjian.reduce((acc: number, s: any) => acc + s.totalSkor, 0), 2);
      const sumNilai = roundBobot(pesertaUjian.reduce((acc: number, s: any) => acc + s.nilaiAkhir, 0), 2);
      const minNilai = roundBobot(Math.min(...pesertaUjian.map((s: any) => s.nilaiAkhir)), 2);
      const maxNilai = roundBobot(Math.max(...pesertaUjian.map((s: any) => s.nilaiAkhir)), 2);
      const minJumlah = roundBobot(Math.min(...pesertaUjian.map((s: any) => s.totalSkor)), 2);
      const maxJumlah = roundBobot(Math.max(...pesertaUjian.map((s: any) => s.totalSkor)), 2);
      const avgNilai = parseFloat((sumNilai / countPeserta).toFixed(2));
      const avgJumlah = parseFloat((sumJumlah / countPeserta).toFixed(2));
      const countTuntas = pesertaUjian.filter((s: any) => s.isTuntas).length;
      const countTidakTuntas = countPeserta - countTuntas;

      setStats({
        totalSiswa,
        countPeserta,
        countBelum,
        sumJumlah,
        sumNilai,
        minNilai,
        maxNilai,
        minJumlah,
        maxJumlah,
        avgNilai,
        avgJumlah,
        countTuntas,
        countTidakTuntas
      });

      // 6. Analisis Statistik Butir Soal (P & D) dari peserta yang mengerjakan
      const midIndex = Math.ceil(countPeserta / 2);
      const sortedPeserta = [...pesertaUjian].sort((a: any, b: any) => b.nilaiAkhir - a.nilaiAkhir);
      const kelompokAtas = sortedPeserta.slice(0, midIndex);
      const kelompokBawah = sortedPeserta.slice(midIndex);

      const items = rawSoal.map((soal: any, sIdx: number) => {
        const bobot = getSoalBobot(soal);
        const sumItemScore = pesertaUjian.reduce((acc: number, s: any) => acc + s.scores[sIdx], 0);
        const avgItemScore = sumItemScore / countPeserta;
        
        // Indeks Kesukaran P = Rata-rata Skor / Bobot Maksimal
        const p = avgItemScore / bobot;
        let kesukaranLabel = 'Sedang';
        let kesukaranColor = 'text-amber-700 bg-amber-50';
        if (p >= 0.70) {
          kesukaranLabel = 'Mudah';
          kesukaranColor = 'text-emerald-700 bg-emerald-50';
        } else if (p < 0.30) {
          kesukaranLabel = 'Sukar';
          kesukaranColor = 'text-rose-700 bg-rose-50';
        }

        // Daya Beda D = (Rata-rata KA - Rata-rata KB) / Bobot Maksimal
        let d = 0;
        let dayaBedaLabel = '-';
        let dayaBedaColor = 'text-slate-600 bg-slate-50';

        if (countPeserta >= 2 && kelompokAtas.length > 0 && kelompokBawah.length > 0) {
          const avgKA = kelompokAtas.reduce((acc: number, s: any) => acc + s.scores[sIdx], 0) / kelompokAtas.length;
          const avgKB = kelompokBawah.reduce((acc: number, s: any) => acc + s.scores[sIdx], 0) / kelompokBawah.length;
          d = (avgKA - avgKB) / bobot;

          if (d >= 0.40) {
            dayaBedaLabel = 'Sangat Baik';
            dayaBedaColor = 'text-emerald-700 bg-emerald-50';
          } else if (d >= 0.30) {
            dayaBedaLabel = 'Baik';
            dayaBedaColor = 'text-blue-700 bg-blue-50';
          } else if (d >= 0.20) {
            dayaBedaLabel = 'Cukup';
            dayaBedaColor = 'text-amber-700 bg-amber-50';
          } else {
            dayaBedaLabel = 'Jelek';
            dayaBedaColor = 'text-rose-700 bg-rose-50';
          }
        }

        return {
          no: sIdx + 1,
          avgItemScore: parseFloat(avgItemScore.toFixed(1)),
          p: parseFloat(p.toFixed(2)),
          kesukaranLabel,
          kesukaranColor,
          d: parseFloat(d.toFixed(2)),
          dayaBedaLabel,
          dayaBedaColor
        };
      });

      setItemStats(items);
    } else {
      // Belum ada siswa di kelas ini yang mengerjakan ujian
      setStats({
        totalSiswa,
        countPeserta: 0,
        countBelum: totalSiswa,
        sumJumlah: 0,
        sumNilai: 0,
        minNilai: 0,
        maxNilai: 0,
        minJumlah: 0,
        maxJumlah: 0,
        avgNilai: 0,
        avgJumlah: 0,
        countTuntas: 0,
        countTidakTuntas: 0
      });

      setItemStats(rawSoal.map((_, i) => ({
        no: i + 1,
        avgItemScore: 0,
        p: 0,
        kesukaranLabel: '-',
        kesukaranColor: 'text-slate-400 bg-slate-50',
        d: 0,
        dayaBedaLabel: '-',
        dayaBedaColor: 'text-slate-400 bg-slate-50'
      })));
    }

    setIsLoading(false);
  };

  const handleSortToggle = (type: 'nama' | 'nilai') => {
    setSortBy(type);
    const sorted = [...processedData];
    if (type === 'nama') {
      sorted.sort((a: any, b: any) => a.nama.localeCompare(b.nama));
    } else {
      sorted.sort((a: any, b: any) => {
        if (a.statusUjian === 'Belum Ujian' && b.statusUjian !== 'Belum Ujian') return 1;
        if (a.statusUjian !== 'Belum Ujian' && b.statusUjian === 'Belum Ujian') return -1;
        return b.nilaiAkhir - a.nilaiAkhir || a.nama.localeCompare(b.nama);
      });
    }
    setProcessedData(sorted);
  };

  const handleDownloadExcel = () => {
    if (processedData.length === 0) return alert('Tidak ada data analisis untuk diunduh.');

    const qCount = soalList.length;
    const totalCols = 3 + qCount + 4; // No, Nama Siswa, Kelas, [1..qCount], Jml, Nilai, Tuntas, Tidak

    const namaKelasLabel = selectedKelas !== 'ALL'
      ? kelasList.find(k => k.id === selectedKelas)?.nama_kelas || 'Semua Kelas'
      : (isWaliScope ? 'Semua Kelas Saya' : 'Semua Kelas');
    const namaPaketLabel = selectedPaket
      ? paketList.find(p => p.id === selectedPaket)?.nama_paket || 'Paket Ujian'
      : 'Paket Ujian';

    const thinBorder = {
      top: { style: 'thin', color: { rgb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
      left: { style: 'thin', color: { rgb: 'CBD5E1' } },
      right: { style: 'thin', color: { rgb: 'CBD5E1' } },
    };

    const headerBorder = {
      top: { style: 'thin', color: { rgb: '312E81' } },
      bottom: { style: 'thin', color: { rgb: '312E81' } },
      left: { style: 'thin', color: { rgb: '4338CA' } },
      right: { style: 'thin', color: { rgb: '4338CA' } },
    };

    const summaryBorder = {
      top: { style: 'thin', color: { rgb: '94A3B8' } },
      bottom: { style: 'thin', color: { rgb: '94A3B8' } },
      left: { style: 'thin', color: { rgb: '94A3B8' } },
      right: { style: 'thin', color: { rgb: '94A3B8' } },
    };

    const makeCell = (
      v: any,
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
        numFmt?: string;
      } = {}
    ) => {
      const isNum = opts.t === 'n' || (typeof v === 'number' && !Number.isNaN(v));
      const cell: any = {
        v: v ?? '',
        t: isNum ? 'n' : 's',
        s: {
          font: {
            name: 'Calibri',
            sz: opts.sz ?? 9,
            bold: Boolean(opts.bold),
            italic: Boolean(opts.italic),
            color: { rgb: opts.color || '1E293B' },
          },
          alignment: {
            horizontal: opts.align || 'center',
            vertical: 'center',
            wrapText: false,
          },
        },
      };
      if (opts.f) {
        cell.f = opts.f;
      }
      if (opts.bg) {
        cell.s.fill = { patternType: 'solid', fgColor: { rgb: opts.bg } };
      }
      if (opts.border) {
        cell.s.border = opts.border;
      }
      if (opts.numFmt) {
        cell.z = opts.numFmt;
      }
      return cell;
    };

    const aoa: any[][] = [];
    const merges: any[] = [];
    const rowHeights: any[] = [];
    const conditionalFormats: ConditionalFormatRule[] = [];

    // Referensi huruf kolom Excel
    const firstQCol = colIndexToLetter(3);
    const lastQCol = colIndexToLetter(3 + Math.max(0, qCount - 1));
    const jmlColIdx = 3 + qCount;
    const nilaiColIdx = 4 + qCount;
    const tuntasColIdx = 5 + qCount;
    const tidakColIdx = 6 + qCount;

    const jmlCol = colIndexToLetter(jmlColIdx);
    const nilaiCol = colIndexToLetter(nilaiColIdx);
    const tuntasCol = colIndexToLetter(tuntasColIdx);
    const tidakCol = colIndexToLetter(tidakColIdx);

    // Sel KKM editable diletakkan pada Baris 2 (index 1) kolom Tuntas agar bisa diubah langsung di Excel
    const kkmCellRef = `$${tuntasCol}$2`;
    // Baris Bobot Maksimal diletakkan pada Baris 5 (index 4), Total Bobot pada kolom Jml baris 5
    const bobotExcelRow = 5;
    const totalBobotRef = `$${jmlCol}$${bobotExcelRow}`;

    // Baris 0 (Excel 1): Judul Utama
    const titleRow = Array.from({ length: totalCols }, (_, idx) =>
      makeCell(idx === 0 ? 'LAPORAN ANALISIS BUTIR SOAL (MATRIKS)' : '', {
        bold: true,
        sz: 11,
        color: '0F172A',
        align: 'center',
      })
    );
    aoa.push(titleRow);
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } });
    rowHeights.push({ hpt: 18 });

    // Baris 1 (Excel 2): Subjudul Informasi Paket & Sel KKM (Editable)
    const subInfo = `Paket: ${namaPaketLabel}  |  Kelas: ${namaKelasLabel}  |  Peserta: ${stats?.countPeserta || 0}/${stats?.totalSiswa || processedData.length} Siswa  |  Total Soal: ${qCount}`;
    const subRow: any[] = Array.from({ length: totalCols }, (_, idx) => {
      if (idx === 0) {
        return makeCell(subInfo, {
          sz: 8.5,
          color: '475569',
          align: 'left',
        });
      }
      if (idx === nilaiColIdx) {
        return makeCell('KKM:', {
          bold: true,
          sz: 8.5,
          color: '312E81',
          bg: 'EEF2FF',
          align: 'right',
          border: thinBorder,
        });
      }
      if (idx === tuntasColIdx) {
        return makeCell(kkm, {
          t: 'n',
          bold: true,
          sz: 9,
          color: '92400E',
          bg: 'FEF3C7',
          align: 'center',
          border: thinBorder,
        });
      }
      if (idx === tidakColIdx) {
        return makeCell('(Edit)', {
          italic: true,
          sz: 7.5,
          color: '64748B',
          align: 'left',
        });
      }
      return makeCell('', { sz: 8.5, color: '475569', align: 'left' });
    });
    aoa.push(subRow);
    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: nilaiColIdx - 1 } });
    rowHeights.push({ hpt: 15.5 });

    // Baris 2 & 3 (Excel 3 & 4): Header Tabel 2 Tingkat
    const hdrTop: any[] = [];
    const hdrBot: any[] = [];

    const pushMergedVerticalHeader = (colIdx: number, label: string, bg = '1E1B4B', color = 'FFFFFF') => {
      hdrTop[colIdx] = makeCell(label, { bold: true, sz: 8.5, color, bg, align: 'center', border: headerBorder });
      hdrBot[colIdx] = makeCell('', { bold: true, sz: 8.5, color, bg, align: 'center', border: headerBorder });
      merges.push({ s: { r: 2, c: colIdx }, e: { r: 3, c: colIdx } });
    };

    pushMergedVerticalHeader(0, 'No');
    pushMergedVerticalHeader(1, 'Nama Siswa');
    pushMergedVerticalHeader(2, 'Kelas');

    if (qCount > 0) {
      for (let i = 0; i < qCount; i++) {
        hdrTop[3 + i] = makeCell(i === 0 ? 'NOMOR SOAL' : '', {
          bold: true,
          sz: 8,
          color: 'FFFFFF',
          bg: '312E81',
          align: 'center',
          border: headerBorder,
        });
        hdrBot[3 + i] = makeCell(i + 1, {
          t: 'n',
          bold: true,
          sz: 8.5,
          color: 'FFFFFF',
          bg: '1E1B4B',
          align: 'center',
          border: headerBorder,
        });
      }
      if (qCount > 1) {
        merges.push({ s: { r: 2, c: 3 }, e: { r: 2, c: 3 + qCount - 1 } });
      }
    }

    pushMergedVerticalHeader(jmlColIdx, 'Jml', '1E1B4B');
    pushMergedVerticalHeader(nilaiColIdx, 'Nilai', '1E1B4B');
    pushMergedVerticalHeader(tuntasColIdx, 'Tuntas', '064E3B', 'ECFDF5');
    pushMergedVerticalHeader(tidakColIdx, 'Tidak', '881337', 'FFF1F2');

    aoa.push(hdrTop, hdrBot);
    rowHeights.push({ hpt: 14.5 }, { hpt: 14.5 });

    // Baris 4 (Excel 5): Bobot Maksimal per Soal (Editable - Acuan Rumus Nilai & Kesukaran)
    const bobotValues = soalList.map((soal) => getSoalBobot(soal));
    const totalBobotMaks = roundBobot(
      bobotValues.reduce((acc, b) => acc + b, 0),
      2
    );
    const bobotRow: any[] = [
      makeCell('BOBOT MAKSIMAL SOAL', {
        bold: true,
        sz: 8,
        color: '312E81',
        bg: 'E0E7FF',
        align: 'right',
        border: summaryBorder,
      }),
      makeCell('', { bg: 'E0E7FF', border: summaryBorder }),
      makeCell('', { bg: 'E0E7FF', border: summaryBorder }),
    ];
    merges.push({ s: { r: 4, c: 0 }, e: { r: 4, c: 2 } });

    for (let qIdx = 0; qIdx < qCount; qIdx++) {
      bobotRow.push(
        makeCell(bobotValues[qIdx], {
          t: 'n',
          bold: true,
          sz: 8,
          color: '312E81',
          bg: 'EEF2FF',
          align: 'center',
          border: summaryBorder,
        })
      );
    }

    bobotRow.push(
      makeCell(totalBobotMaks, {
        t: 'n',
        f: qCount > 0 ? `SUM(${firstQCol}${bobotExcelRow}:${lastQCol}${bobotExcelRow})` : undefined,
        bold: true,
        sz: 8.5,
        color: '78350F',
        bg: 'FEF3C7',
        align: 'center',
        border: summaryBorder,
      }),
      makeCell(100, {
        t: 'n',
        bold: true,
        sz: 8,
        color: '312E81',
        bg: 'E0E7FF',
        align: 'center',
        border: summaryBorder,
      }),
      makeCell('Acuan', {
        italic: true,
        sz: 7.5,
        color: '475569',
        bg: 'F1F5F9',
        align: 'center',
        border: summaryBorder,
      }),
      makeCell('', {
        bg: 'F1F5F9',
        border: summaryBorder,
      })
    );
    merges.push({ s: { r: 4, c: tuntasColIdx }, e: { r: 4, c: tidakColIdx } });
    aoa.push(bobotRow);
    rowHeights.push({ hpt: 14 });

    // Baris Data Siswa (Mulai dari Excel baris 6 / index 5)
    const firstStudentRow = aoa.length + 1;
    processedData.forEach((s, idx) => {
      const excelRow = firstStudentRow + idx;
      const belum = s.statusUjian === 'Belum Ujian';
      const row: any[] = [];

      row.push(
        makeCell(idx + 1, {
          t: 'n',
          bold: true,
          sz: 8.5,
          color: '475569',
          bg: 'F8FAFC',
          align: 'center',
          border: thinBorder,
        })
      );

      row.push(
        makeCell(s.nama || '-', {
          bold: !belum,
          sz: 8.5,
          color: belum ? '94A3B8' : '0F172A',
          bg: belum ? 'F8FAFC' : 'FFFFFF',
          align: 'left',
          border: thinBorder,
        })
      );

      row.push(
        makeCell(s.kelas || '-', {
          sz: 8.5,
          color: belum ? '94A3B8' : '334155',
          bg: belum ? 'F8FAFC' : 'FFFFFF',
          align: 'center',
          border: thinBorder,
        })
      );

      for (let qIdx = 0; qIdx < qCount; qIdx++) {
        const sc = s.scores[qIdx] ?? 0;
        if (belum) {
          row.push(
            makeCell('-', {
              sz: 8,
              color: 'CBD5E1',
              bg: 'F8FAFC',
              align: 'center',
              border: thinBorder,
            })
          );
        } else {
          const isHigh = sc > 0;
          row.push(
            makeCell(sc, {
              t: 'n',
              bold: isHigh,
              sz: 8.5,
              color: isHigh ? '3730A3' : '94A3B8',
              bg: isHigh ? 'EEF2FF' : 'FFFFFF',
              align: 'center',
              border: thinBorder,
            })
          );
        }
      }

      // Jumlah Skor (Rumus SUM otomatis)
      const jmlFormula =
        qCount > 0
          ? `IF(COUNT(${firstQCol}${excelRow}:${lastQCol}${excelRow})=0,"-",ROUND(SUM(${firstQCol}${excelRow}:${lastQCol}${excelRow}),2))`
          : undefined;
      row.push(
        belum
          ? makeCell('-', {
              t: 's',
              f: jmlFormula,
              bold: true,
              sz: 8.5,
              color: '94A3B8',
              bg: 'F8FAFC',
              align: 'center',
              border: thinBorder,
            })
          : makeCell(s.totalSkor, {
              t: 'n',
              f: jmlFormula,
              bold: true,
              sz: 8.5,
              color: '78350F',
              bg: 'FEF3C7',
              align: 'center',
              border: thinBorder,
            })
      );

      // Nilai Akhir (Rumus = Jml / TotalBobot * 100)
      const nilaiFormula = `IF(AND(ISNUMBER(${jmlCol}${excelRow}),${totalBobotRef}>0),ROUND(${jmlCol}${excelRow}/${totalBobotRef}*100,2),"Belum")`;
      row.push(
        belum
          ? makeCell('Belum', {
              t: 's',
              f: nilaiFormula,
              sz: 8,
              italic: true,
              color: '94A3B8',
              bg: 'F8FAFC',
              align: 'center',
              border: thinBorder,
            })
          : makeCell(s.nilaiAkhir, {
              t: 'n',
              f: nilaiFormula,
              bold: true,
              sz: 9,
              color: s.isTuntas ? '065F46' : '9F1239',
              bg: s.isTuntas ? 'DCFCE7' : 'FFE4E6',
              align: 'center',
              border: thinBorder,
            })
      );

      // Tuntas (Rumus >= KKM)
      const tuntasFormula = `IF(ISNUMBER(${nilaiCol}${excelRow}),IF(${nilaiCol}${excelRow}>=${kkmCellRef},"✓","-"),"-")`;
      row.push(
        belum
          ? makeCell('-', {
              t: 's',
              f: tuntasFormula,
              sz: 8.5,
              color: 'CBD5E1',
              bg: 'F8FAFC',
              align: 'center',
              border: thinBorder,
            })
          : makeCell(s.isTuntas ? '✓' : '-', {
              t: 's',
              f: tuntasFormula,
              bold: s.isTuntas,
              sz: 9,
              color: s.isTuntas ? '047857' : 'CBD5E1',
              bg: s.isTuntas ? 'ECFDF5' : 'FFFFFF',
              align: 'center',
              border: thinBorder,
            })
      );

      // Tidak Tuntas (Rumus < KKM)
      const tidakFormula = `IF(ISNUMBER(${nilaiCol}${excelRow}),IF(${nilaiCol}${excelRow}<${kkmCellRef},"✗","-"),"-")`;
      row.push(
        belum
          ? makeCell('-', {
              t: 's',
              f: tidakFormula,
              sz: 8.5,
              color: 'CBD5E1',
              bg: 'F8FAFC',
              align: 'center',
              border: thinBorder,
            })
          : makeCell(!s.isTuntas ? '✗' : '-', {
              t: 's',
              f: tidakFormula,
              bold: !s.isTuntas,
              sz: 9,
              color: !s.isTuntas ? 'BE123C' : 'CBD5E1',
              bg: !s.isTuntas ? 'FFF1F2' : 'FFFFFF',
              align: 'center',
              border: thinBorder,
            })
      );

      aoa.push(row);
      rowHeights.push({ hpt: 14 });
    });

    const lastStudentRow = firstStudentRow + processedData.length - 1;
    const jmlRange = `${jmlCol}${firstStudentRow}:${jmlCol}${lastStudentRow}`;
    const nilaiRange = `${nilaiCol}${firstStudentRow}:${nilaiCol}${lastStudentRow}`;
    const tuntasRange = `${tuntasCol}${firstStudentRow}:${tuntasCol}${lastStudentRow}`;
    const tidakRange = `${tidakCol}${firstStudentRow}:${tidakCol}${lastStudentRow}`;

    // Conditional Formatting otomatis untuk baris siswa (warna ikut berubah saat skor/KKM diedit)
    if (processedData.length > 0) {
      if (qCount > 0) {
        conditionalFormats.push(
          {
            sqref: `${firstQCol}${firstStudentRow}:${lastQCol}${lastStudentRow}`,
            formula: `AND(ISNUMBER(${firstQCol}${firstStudentRow}),${firstQCol}${firstStudentRow}>0)`,
            bg: 'EEF2FF',
            color: '3730A3',
            bold: true,
          },
          {
            sqref: `${firstQCol}${firstStudentRow}:${lastQCol}${lastStudentRow}`,
            formula: `AND(ISNUMBER(${firstQCol}${firstStudentRow}),${firstQCol}${firstStudentRow}=0)`,
            bg: 'FFFFFF',
            color: '94A3B8',
            bold: false,
          }
        );
      }

      conditionalFormats.push(
        {
          sqref: jmlRange,
          formula: `ISNUMBER(${jmlCol}${firstStudentRow})`,
          bg: 'FEF3C7',
          color: '78350F',
          bold: true,
        },
        {
          sqref: nilaiRange,
          formula: `AND(ISNUMBER(${nilaiCol}${firstStudentRow}),${nilaiCol}${firstStudentRow}>=${kkmCellRef})`,
          bg: 'DCFCE7',
          color: '065F46',
          bold: true,
        },
        {
          sqref: nilaiRange,
          formula: `AND(ISNUMBER(${nilaiCol}${firstStudentRow}),${nilaiCol}${firstStudentRow}<${kkmCellRef})`,
          bg: 'FFE4E6',
          color: '9F1239',
          bold: true,
        },
        {
          sqref: tuntasRange,
          formula: `${tuntasCol}${firstStudentRow}="✓"`,
          bg: 'ECFDF5',
          color: '047857',
          bold: true,
        },
        {
          sqref: tuntasRange,
          formula: `${tuntasCol}${firstStudentRow}="-"`,
          bg: 'FFFFFF',
          color: 'CBD5E1',
          bold: false,
        },
        {
          sqref: tidakRange,
          formula: `${tidakCol}${firstStudentRow}="✗"`,
          bg: 'FFF1F2',
          color: 'BE123C',
          bold: true,
        },
        {
          sqref: tidakRange,
          formula: `${tidakCol}${firstStudentRow}="-"`,
          bg: 'FFFFFF',
          color: 'CBD5E1',
          bold: false,
        }
      );
    }

    // Baris Ringkasan Statistik Bawah (Menggunakan Rumus Excel Dinamis)
    if (stats) {
      const addSummaryRow = (
        label: string,
        valJml: { v: any; f?: string },
        valNilai: { v: any; f?: string },
        valTuntas: { v: any; f?: string },
        valTidak: { v: any; f?: string },
        bg = 'F1F5F9',
        textColor = '1E293B'
      ) => {
        const rIdx = aoa.length;
        const r: any[] = [];
        const spanEnd = 2 + qCount;
        for (let c = 0; c <= spanEnd; c++) {
          r.push(
            makeCell(c === 0 ? label : '', {
              bold: true,
              sz: 8.5,
              color: textColor,
              bg,
              align: 'right',
              border: summaryBorder,
            })
          );
        }
        merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: spanEnd } });

        r.push(
          makeCell(valJml.v, {
            t: typeof valJml.v === 'number' ? 'n' : 's',
            f: valJml.f,
            bold: true,
            sz: 8.5,
            color: textColor,
            bg,
            align: 'center',
            border: summaryBorder,
          })
        );
        r.push(
          makeCell(valNilai.v, {
            t: typeof valNilai.v === 'number' ? 'n' : 's',
            f: valNilai.f,
            bold: true,
            sz: 8.5,
            color: textColor,
            bg,
            align: 'center',
            border: summaryBorder,
          })
        );
        r.push(
          makeCell(valTuntas.v, {
            t: typeof valTuntas.v === 'number' ? 'n' : 's',
            f: valTuntas.f,
            bold: true,
            sz: 8.5,
            color: typeof valTuntas.v === 'number' ? '047857' : textColor,
            bg,
            align: 'center',
            border: summaryBorder,
          })
        );
        r.push(
          makeCell(valTidak.v, {
            t: typeof valTidak.v === 'number' ? 'n' : 's',
            f: valTidak.f,
            bold: true,
            sz: 8.5,
            color: typeof valTidak.v === 'number' ? 'BE123C' : textColor,
            bg,
            align: 'center',
            border: summaryBorder,
          })
        );

        aoa.push(r);
        rowHeights.push({ hpt: 14.5 });
      };

      const hasP = stats.countPeserta > 0;
      addSummaryRow(
        `JUMLAH NILAI${hasP ? ` (${stats.countPeserta} PESERTA)` : ''}`,
        { v: hasP ? stats.sumJumlah : '-', f: `IF(COUNT(${jmlRange})=0,"-",ROUND(SUM(${jmlRange}),2))` },
        { v: hasP ? stats.sumNilai : '-', f: `IF(COUNT(${nilaiRange})=0,"-",ROUND(SUM(${nilaiRange}),2))` },
        { v: hasP ? stats.countTuntas : 0, f: `COUNTIF(${tuntasRange},"✓")` },
        { v: hasP ? stats.countTidakTuntas : 0, f: `COUNTIF(${tidakRange},"✗")` }
      );
      addSummaryRow(
        'NILAI TERENDAH',
        { v: hasP ? stats.minJumlah : '-', f: `IF(COUNT(${jmlRange})=0,"-",MIN(${jmlRange}))` },
        { v: hasP ? stats.minNilai : '-', f: `IF(COUNT(${nilaiRange})=0,"-",MIN(${nilaiRange}))` },
        { v: '-' },
        { v: '-' }
      );
      addSummaryRow(
        'NILAI TERTINGGI',
        { v: hasP ? stats.maxJumlah : '-', f: `IF(COUNT(${jmlRange})=0,"-",MAX(${jmlRange}))` },
        { v: hasP ? stats.maxNilai : '-', f: `IF(COUNT(${nilaiRange})=0,"-",MAX(${nilaiRange}))` },
        { v: '-' },
        { v: '-' }
      );
      addSummaryRow(
        'RATA-RATA KELAS',
        { v: hasP ? stats.avgJumlah : '-', f: `IF(COUNT(${jmlRange})=0,"-",ROUND(AVERAGE(${jmlRange}),2))` },
        { v: hasP ? stats.avgNilai : '-', f: `IF(COUNT(${nilaiRange})=0,"-",ROUND(AVERAGE(${nilaiRange}),2))` },
        { v: '-' },
        { v: '-' },
        'EEF2FF',
        '1E1B4B'
      );

      // Baris Analisis Butir Soal (Rata-rata Skor, Kesukaran, Daya Pembeda — Semua dengan Rumus Dinamis)
      if (itemStats.length > 0 && qCount > 0) {
        const shortKesukaran = (lbl: string) => {
          if (lbl === 'Mudah') return { code: 'Mdh', bg: 'DCFCE7', color: '065F46' };
          if (lbl === 'Sedang') return { code: 'Sdg', bg: 'FEF3C7', color: '92400E' };
          if (lbl === 'Sukar') return { code: 'Skr', bg: 'FFE4E6', color: '9F1239' };
          return { code: '-', bg: 'F8FAFC', color: '94A3B8' };
        };

        const shortDayaBeda = (lbl: string) => {
          if (lbl === 'Sangat Baik') return { code: 'SB', bg: 'DCFCE7', color: '065F46' };
          if (lbl === 'Baik') return { code: 'B', bg: 'DBEAFE', color: '1E40AF' };
          if (lbl === 'Cukup') return { code: 'C', bg: 'FEF3C7', color: '92400E' };
          if (lbl === 'Jelek') return { code: 'J', bg: 'FFE4E6', color: '9F1239' };
          return { code: '-', bg: 'F8FAFC', color: '94A3B8' };
        };

        // 1. Rata-rata Skor Soal
        const rAvgIdx = aoa.length;
        const avgExcelRow = rAvgIdx + 1;
        const rAvg: any[] = [
          makeCell('RATA-RATA SKOR SOAL', { bold: true, sz: 8, color: '1E293B', bg: 'E2E8F0', align: 'left', border: summaryBorder }),
          makeCell('', { bg: 'E2E8F0', border: summaryBorder }),
          makeCell('', { bg: 'E2E8F0', border: summaryBorder }),
        ];
        merges.push({ s: { r: rAvgIdx, c: 0 }, e: { r: rAvgIdx, c: 2 } });
        itemStats.forEach((it, qIdx) => {
          const qCol = colIndexToLetter(3 + qIdx);
          const qRange = `${qCol}${firstStudentRow}:${qCol}${lastStudentRow}`;
          rAvg.push(
            makeCell(hasP ? it.avgItemScore : '-', {
              t: hasP ? 'n' : 's',
              f: `IF(COUNT(${qRange})=0,"-",ROUND(AVERAGE(${qRange}),1))`,
              bold: true,
              sz: 8,
              color: '1E293B',
              bg: 'E2E8F0',
              align: 'center',
              border: summaryBorder,
            })
          );
        });
        for (let k = 0; k < 4; k++) {
          rAvg.push(makeCell(k === 0 ? '-' : '', { sz: 8, color: '94A3B8', bg: 'F1F5F9', align: 'center', border: summaryBorder }));
        }
        merges.push({ s: { r: rAvgIdx, c: jmlColIdx }, e: { r: rAvgIdx, c: totalCols - 1 } });
        aoa.push(rAvg);
        rowHeights.push({ hpt: 14 });

        // 2. Tingkat Kesukaran (P) — Otomatis dari Rata-Rata Skor Soal / Bobot Soal
        const rPIdx = aoa.length;
        const pExcelRow = rPIdx + 1;
        const rP: any[] = [
          makeCell('TINGKAT KESUKARAN (P)', { bold: true, sz: 8, color: '4C1D95', bg: 'F3E8FF', align: 'left', border: summaryBorder }),
          makeCell('', { bg: 'F3E8FF', border: summaryBorder }),
          makeCell('', { bg: 'F3E8FF', border: summaryBorder }),
        ];
        merges.push({ s: { r: rPIdx, c: 0 }, e: { r: rPIdx, c: 2 } });
        itemStats.forEach((it, qIdx) => {
          const st = shortKesukaran(it.kesukaranLabel);
          const qCol = colIndexToLetter(3 + qIdx);
          const pFormula = `IF(AND(ISNUMBER(${qCol}${avgExcelRow}),${qCol}$${bobotExcelRow}>0),IF(${qCol}${avgExcelRow}/${qCol}$${bobotExcelRow}>=0.7,"Mdh",IF(${qCol}${avgExcelRow}/${qCol}$${bobotExcelRow}<0.3,"Skr","Sdg")),"-")`;
          rP.push(
            makeCell(st.code, {
              t: 's',
              f: pFormula,
              bold: true,
              sz: 7.5,
              color: st.color,
              bg: st.bg,
              align: 'center',
              border: summaryBorder,
            })
          );
        });
        for (let k = 0; k < 4; k++) {
          rP.push(makeCell(k === 0 ? '-' : '', { sz: 8, color: '94A3B8', bg: 'F1F5F9', align: 'center', border: summaryBorder }));
        }
        merges.push({ s: { r: rPIdx, c: jmlColIdx }, e: { r: rPIdx, c: totalCols - 1 } });
        aoa.push(rP);
        rowHeights.push({ hpt: 14 });

        // 3. Daya Pembeda (D) — Rumus Dinamis AVERAGEIFS Kelompok Atas vs Bawah (Median)
        const rDIdx = aoa.length;
        const dExcelRow = rDIdx + 1;
        const rD: any[] = [
          makeCell('DAYA PEMBEDA (D)', { bold: true, sz: 8, color: '134E4A', bg: 'CCFBF1', align: 'left', border: summaryBorder }),
          makeCell('', { bg: 'CCFBF1', border: summaryBorder }),
          makeCell('', { bg: 'CCFBF1', border: summaryBorder }),
        ];
        merges.push({ s: { r: rDIdx, c: 0 }, e: { r: rDIdx, c: 2 } });
        const nAbsRange = `$${nilaiCol}$${firstStudentRow}:$${nilaiCol}$${lastStudentRow}`;
        itemStats.forEach((it, qIdx) => {
          const st = shortDayaBeda(it.dayaBedaLabel);
          const qCol = colIndexToLetter(3 + qIdx);
          const qAbsRange = `${qCol}$${firstStudentRow}:${qCol}$${lastStudentRow}`;
          const dExpr = `((AVERAGEIFS(${qAbsRange},${nAbsRange},">="&MEDIAN(${nAbsRange}))-IFERROR(AVERAGEIFS(${qAbsRange},${nAbsRange},"<"&MEDIAN(${nAbsRange})),AVERAGEIFS(${qAbsRange},${nAbsRange},"<="&MEDIAN(${nAbsRange}))))/${qCol}$${bobotExcelRow})`;
          const dFormula = `IF(OR(COUNT(${nAbsRange})<2,${qCol}$${bobotExcelRow}<=0),"-",IFERROR(IF(${dExpr}>=0.4,"SB",IF(${dExpr}>=0.3,"B",IF(${dExpr}>=0.2,"C","J"))),"-"))`;
          rD.push(
            makeCell(st.code, {
              t: 's',
              f: dFormula,
              bold: true,
              sz: 7.5,
              color: st.color,
              bg: st.bg,
              align: 'center',
              border: summaryBorder,
            })
          );
        });
        for (let k = 0; k < 4; k++) {
          rD.push(makeCell(k === 0 ? '-' : '', { sz: 8, color: '94A3B8', bg: 'F1F5F9', align: 'center', border: summaryBorder }));
        }
        merges.push({ s: { r: rDIdx, c: jmlColIdx }, e: { r: rDIdx, c: totalCols - 1 } });
        aoa.push(rD);
        rowHeights.push({ hpt: 14 });

        // Conditional Formatting untuk Kesukaran (P) & Daya Pembeda (D)
        const pSqref = `${firstQCol}${pExcelRow}:${lastQCol}${pExcelRow}`;
        const dSqref = `${firstQCol}${dExcelRow}:${lastQCol}${dExcelRow}`;
        conditionalFormats.push(
          { sqref: pSqref, formula: `${firstQCol}${pExcelRow}="Mdh"`, bg: 'DCFCE7', color: '065F46', bold: true },
          { sqref: pSqref, formula: `${firstQCol}${pExcelRow}="Sdg"`, bg: 'FEF3C7', color: '92400E', bold: true },
          { sqref: pSqref, formula: `${firstQCol}${pExcelRow}="Skr"`, bg: 'FFE4E6', color: '9F1239', bold: true },
          { sqref: dSqref, formula: `${firstQCol}${dExcelRow}="SB"`, bg: 'DCFCE7', color: '065F46', bold: true },
          { sqref: dSqref, formula: `${firstQCol}${dExcelRow}="B"`, bg: 'DBEAFE', color: '1E40AF', bold: true },
          { sqref: dSqref, formula: `${firstQCol}${dExcelRow}="C"`, bg: 'FEF3C7', color: '92400E', bold: true },
          { sqref: dSqref, formula: `${firstQCol}${dExcelRow}="J"`, bg: 'FFE4E6', color: '9F1239', bold: true }
        );

        // Baris Keterangan Singkatan & Panduan Edit Rumus
        const rKetIdx = aoa.length;
        const ketText = 'Keterangan: Kesukaran (Mdh = Mudah, Sdg = Sedang, Skr = Sukar)  |  Daya Pembeda (SB = Sangat Baik, B = Baik, C = Cukup, J = Jelek)  |  File dilengkapi rumus otomatis: edit skor soal, bobot, atau angka KKM di atas untuk menghitung ulang.';
        const rKet = Array.from({ length: totalCols }, (_, idx) =>
          makeCell(idx === 0 ? ketText : '', {
            italic: true,
            sz: 8,
            color: '64748B',
            align: 'left',
          })
        );
        aoa.push(rKet);
        merges.push({ s: { r: rKetIdx, c: 0 }, e: { r: rKetIdx, c: totalCols - 1 } });
        rowHeights.push({ hpt: 14 });
      }
    }

    // Hitung Lebar Kolom Kecil & Presisi Menyesuaikan Angka / Huruf (Font 8.5pt - 9pt)
    const maxNoDigits = String(processedData.length).length;
    const maxNamaChars = processedData.reduce((m, s) => Math.max(m, (s.nama || '').length), 10);
    const maxKelasChars = processedData.reduce((m, s) => Math.max(m, (s.kelas || '').length), 5);
    const maxJmlChars = processedData.reduce(
      (m, s) => Math.max(m, formatBobot(s.totalSkor).length),
      stats ? formatBobot(stats.sumJumlah).length : 3
    );
    const maxNilaiChars = processedData.reduce(
      (m, s) => Math.max(m, s.statusUjian === 'Belum Ujian' ? 5 : formatBobot(s.nilaiAkhir).length),
      stats ? formatBobot(stats.sumNilai).length : 5
    );

    const cols: Array<{ wch: number }> = [
      { wch: Number(Math.max(3.4, maxNoDigits + 1.4).toFixed(2)) }, // No (kecil mengikuti digit angka)
      { wch: Number(Math.min(28, Math.max(14, Math.ceil(maxNamaChars * 0.78) + 2)).toFixed(2)) }, // Nama Siswa (pas mengikuti huruf)
      { wch: Number(Math.min(12, Math.max(5.5, Math.ceil(maxKelasChars * 0.82) + 1.5)).toFixed(2)) }, // Kelas
    ];

    for (let qIdx = 0; qIdx < qCount; qIdx++) {
      let maxQ = Math.max(String(qIdx + 1).length, 3);
      processedData.forEach((s) => {
        if (s.statusUjian !== 'Belum Ujian') {
          const len = formatBobot(s.scores[qIdx] ?? 0).length;
          if (len > maxQ) maxQ = len;
        }
      });
      if (itemStats[qIdx]) {
        const avgLen = formatBobot(itemStats[qIdx].avgItemScore).length;
        if (avgLen > maxQ) maxQ = avgLen;
      }
      cols.push({ wch: Number(Math.max(3.6, maxQ * 0.85 + 1.2).toFixed(2)) }); // Kolom soal ekstra kecil mengikuti angka
    }

    cols.push(
      { wch: Number(Math.max(5.0, maxJmlChars * 0.85 + 1.5).toFixed(2)) },   // Jml
      { wch: Number(Math.max(5.2, maxNilaiChars * 0.85 + 1.5).toFixed(2)) }, // Nilai
      { wch: 5.5 },                                                          // Tuntas
      { wch: 6.0 }                                                           // Tidak
    );

    const namaKelas = selectedKelas !== 'ALL' ? kelasList.find(k => k.id === selectedKelas)?.nama_kelas || 'Semua_Kelas' : 'Semua_Kelas';
    const namaPaket = selectedPaket ? paketList.find(p => p.id === selectedPaket)?.nama_paket || 'Paket' : 'Paket';
    const fileName = `Analisis_Soal_${namaKelas}_${namaPaket}.xlsx`.replace(/\s+/g, '_');

    downloadStyledXlsx(fileName, {
      sheetName: 'Analisis Matriks',
      aoa,
      cols,
      rows: rowHeights,
      merges,
      conditionalFormats,
      landscape: true,
    });
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <style dangerouslySetInnerHTML={{__html: `
        @page { 
          size: landscape; 
          margin: 4mm; 
        }
        @media print {
          html, body {
            background: white !important;
            width: 100% !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          header, aside, nav, .no-print { 
            display: none !important; 
          }
          .print-area { 
            overflow: visible !important; 
            width: 100% !important; 
            max-width: 100% !important;
            margin: 0 !important; 
            padding: 0 !important; 
            box-shadow: none !important; 
            border: none !important; 
          }
          .print-scale-wrapper {
            zoom: ${getEffectiveZoom()};
            width: 100% !important;
          }
          .matriks-table {
            width: 100% !important;
            font-size: 6.5pt !important;
            border-collapse: collapse !important;
            table-layout: auto !important;
          }
          .matriks-table th, .matriks-table td {
            padding: 1.5px 1px !important;
            font-size: 6.5pt !important;
            min-width: unset !important;
          }
          .matriks-table .col-nama {
            min-width: 85px !important;
            max-width: 120px !important;
            white-space: normal !important;
            word-break: break-word !important;
            font-size: 6.5pt !important;
          }
          .matriks-table .col-soal {
            padding: 1px 0px !important;
            min-width: 14px !important;
            font-size: 6pt !important;
          }
        }
      `}} />

      {/* Kontrol Filter & Aksi */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-white p-6 rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 gap-4 no-print">
        <div>
          <h2 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
            <div className="p-2 bg-indigo-50 rounded-lg text-indigo-600"><FileSpreadsheet size={20} /></div> 
            Analisis Butir Soal (Matriks)
          </h2>
          <p className="text-sm text-slate-500 font-medium mt-1">
            Matriks skor, ketuntasan belajar (KKM: {kkm}), tingkat kesukaran, dan daya beda soal.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <select 
            value={selectedPaket} onChange={e=>setSelectedPaket(e.target.value)}
            className="flex-1 sm:flex-none border-2 border-slate-200 p-2.5 rounded-xl bg-white font-bold text-slate-700 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all cursor-pointer"
          >
            <option value="">-- Pilih Paket Ujian --</option>
            {paketList.map(p => <option key={p.id} value={p.id}>{p.nama_paket}</option>)}
          </select>

          <select 
            value={selectedKelas} onChange={e=>setSelectedKelas(e.target.value)}
            className="flex-1 sm:flex-none border-2 border-slate-200 p-2.5 rounded-xl bg-white font-bold text-slate-700 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all cursor-pointer"
          >
            {(!isWaliScope || kelasList.length > 1) && (
              <option value="ALL">{isWaliScope ? '-- Semua Kelas Saya --' : '-- Semua Kelas --'}</option>
            )}
            {kelasList.map(k => <option key={k.id} value={k.id}>{k.nama_kelas}</option>)}
          </select>

          <button 
            onClick={prosesAnalisis}
            disabled={isLoading}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 shadow-md shadow-indigo-600/30 transition-all active:scale-95 disabled:opacity-50"
          >
            <Search size={18} /> {isLoading ? 'Memproses...' : 'Proses Analisis'}
          </button>

          {processedData.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {/* Toggle Sortir */}
              <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
                <span className="text-slate-500 px-2 flex items-center gap-1"><ArrowUpDown size={13} /> Urut:</span>
                <button
                  onClick={() => handleSortToggle('nama')}
                  className={clsx("px-2.5 py-1 rounded-lg transition-all", sortBy === 'nama' ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900")}
                  title="Urutkan berdasarkan Nama Siswa (Sesuai Absen Kelas)"
                >
                  Nama (A-Z)
                </button>
                <button
                  onClick={() => handleSortToggle('nilai')}
                  className={clsx("px-2.5 py-1 rounded-lg transition-all", sortBy === 'nilai' ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900")}
                  title="Urutkan berdasarkan Nilai Tertinggi"
                >
                  Nilai
                </button>
              </div>

              {/* Unduh Excel */}
              <button 
                onClick={handleDownloadExcel}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 shadow-md transition-all active:scale-95 text-xs"
                title="Unduh Rekap Matriks Analisis ke Excel (.xlsx)"
              >
                <Download size={15} /> Unduh Excel
              </button>

              <select
                value={printScale}
                onChange={e => setPrintScale(e.target.value)}
                className="border-2 border-slate-200 p-2 rounded-xl bg-slate-50 text-xs font-bold text-slate-700 outline-none"
                title="Pilih Skala Cetak Matriks"
              >
                <option value="auto">Skala: Auto ({getEffectiveZoom()})</option>
                <option value="100%">Skala: 100%</option>
                <option value="85%">Skala: 85%</option>
                <option value="70%">Skala: 70%</option>
                <option value="60%">Skala: 60%</option>
                <option value="50%">Skala: 50%</option>
              </select>

              <button 
                onClick={handlePrint}
                className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-md transition-all active:scale-95"
                title="Cetak Matriks atau Simpan ke PDF"
              >
                <Printer size={18} /> Cetak Matriks
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tabel Matriks & Analisis */}
      <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-100 overflow-hidden min-h-[400px] flex flex-col print-area">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center flex-1 p-20 gap-4 no-print">
            <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="font-bold text-slate-500 animate-pulse">Menghitung Analisis Butir Soal...</p>
          </div>
        ) : processedData.length === 0 ? (
          <div className="flex flex-col items-center justify-center flex-1 p-20 text-center no-print">
            <div className="bg-slate-50 p-6 rounded-full mb-4">
              <PieChart size={48} className="text-slate-300" />
            </div>
            <h3 className="font-extrabold text-xl text-slate-700">Analisis Matriks Belum Dimuat</h3>
            <p className="mt-2 text-sm text-slate-500 max-w-sm leading-relaxed">
              Silakan pilih paket ujian dan kelas di atas, lalu klik <b>Proses Analisis</b> untuk melihat matriks skor lengkap.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar flex-1 print-scale-wrapper">
            {/* Header Cetak untuk Print Mode */}
            <div className="hidden print:block p-3 border-b text-center">
              <h2 className="text-lg font-black uppercase">LAPORAN ANALISIS BUTIR SOAL (MATRIKS)</h2>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                Paket: {paketList.find(p => p.id === selectedPaket)?.nama_paket} | Kelas: {selectedKelas !== 'ALL' ? kelasList.find(k => k.id === selectedKelas)?.nama_kelas : 'Semua Kelas'} | KKM: {kkm} | Total Siswa: {stats?.totalSiswa || processedData.length} (Mengikuti: {stats?.countPeserta || 0}, Belum: {stats?.countBelum || 0}) | Total Soal: {soalList.length}
              </p>
            </div>

            {/* Info Kehadiran Siswa di Layar (No Print) */}
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print text-xs font-bold text-slate-600">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="flex items-center gap-1.5 bg-white px-3 py-1 rounded-lg border border-slate-200 shadow-sm">
                  <Users size={14} className="text-indigo-600" /> Total Siswa Kelas: <b className="text-slate-800">{stats?.totalSiswa || processedData.length}</b>
                </span>
                <span className="flex items-center gap-1.5 bg-emerald-50 text-emerald-800 px-3 py-1 rounded-lg border border-emerald-200 shadow-sm">
                  <CheckCircle2 size={14} className="text-emerald-600" /> Mengikuti Ujian: <b className="text-emerald-900">{stats?.countPeserta || 0}</b>
                </span>
                {(stats?.countBelum > 0) && (
                  <span className="flex items-center gap-1.5 bg-amber-50 text-amber-800 px-3 py-1 rounded-lg border border-amber-200 shadow-sm">
                    <Clock size={14} className="text-amber-600" /> Belum Ujian: <b className="text-amber-900">{stats?.countBelum || 0}</b>
                  </span>
                )}
              </div>
              <div className="text-slate-400 font-normal italic">
                * Menampilkan seluruh siswa di kelas. Siswa yang belum ujian ditandai status khusus.
              </div>
            </div>

            <table className="w-full text-center border-collapse text-xs whitespace-nowrap matriks-table" border={1}>
              <thead className="bg-indigo-900 text-white sticky top-0 z-10 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-2.5 border border-indigo-800 w-10">No</th>
                  <th className="p-2.5 border border-indigo-800 text-left min-w-[160px] col-nama">Nama Siswa</th>
                  <th className="p-2.5 border border-indigo-800 min-w-[70px]">Kelas</th>
                  {soalList.map((soal, i) => (
                    <th key={soal.id} className="p-2 border border-indigo-800 w-9 min-w-[28px] col-soal" title={`Soal ${i + 1} (${soal.tipe})`}>
                      {i + 1}
                    </th>
                  ))}
                  <th className="p-2.5 border border-indigo-800 min-w-[55px] bg-indigo-950">Jumlah</th>
                  <th className="p-2.5 border border-indigo-800 min-w-[55px] bg-indigo-950">Nilai</th>
                  <th className="p-2.5 border border-indigo-800 min-w-[50px] bg-emerald-900 text-emerald-100">Tuntas</th>
                  <th className="p-2.5 border border-indigo-800 min-w-[50px] bg-rose-900 text-rose-100">Tidak</th>
                </tr>
              </thead>
              <tbody className="text-slate-700 divide-y divide-slate-200">
                {processedData.map((s, idx) => (
                  <tr key={s.id} className={clsx("transition-colors", s.statusUjian === 'Belum Ujian' ? "bg-slate-50/50 hover:bg-slate-100/70" : "hover:bg-slate-50")}>
                    <td className="p-2 border border-slate-200 font-bold bg-slate-50 text-slate-600">{idx + 1}</td>
                    <td className="p-2 border border-slate-200 text-left font-bold text-slate-800 truncate max-w-[200px] col-nama" title={s.nama}>
                      {s.nama}
                    </td>
                    <td className="p-2 border border-slate-200 text-slate-600 font-medium">{s.kelas}</td>
                    
                    {s.scores.map((sc: number, scIdx: number) => {
                      const isHigh = sc > 0;
                      return (
                        <td 
                          key={scIdx} 
                          className={clsx(
                            "p-1.5 border border-slate-200 font-bold col-soal",
                            s.statusUjian === 'Belum Ujian'
                              ? "bg-slate-50/50 text-slate-300"
                              : isHigh ? "bg-indigo-50 text-indigo-700 font-black" : "bg-white text-slate-400"
                          )}
                        >
                          {s.statusUjian === 'Belum Ujian' ? '-' : formatBobot(sc)}
                        </td>
                      );
                    })}

                    <td className="p-2 border border-slate-200 font-black bg-amber-50 text-amber-900">
                      {s.statusUjian === 'Belum Ujian' ? '-' : formatBobot(s.totalSkor)}
                    </td>
                    <td className="p-2 border border-slate-200 font-black bg-indigo-50 text-indigo-900 text-sm">
                      {s.statusUjian === 'Belum Ujian' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-400 border border-slate-200 inline-block">Belum Ujian</span>
                      ) : (
                        formatBobot(s.nilaiAkhir)
                      )}
                    </td>
                    <td className="p-2 border border-slate-200 text-center font-bold text-emerald-600">
                      {s.statusUjian === 'Belum Ujian' ? '-' : (s.isTuntas ? <Check className="mx-auto" size={16} /> : '-')}
                    </td>
                    <td className="p-2 border border-slate-200 text-center font-bold text-rose-500">
                      {s.statusUjian === 'Belum Ujian' ? '-' : (!s.isTuntas ? <X className="mx-auto" size={16} /> : '-')}
                    </td>
                  </tr>
                ))}

                {/* Baris Ringkasan Nilai Siswa */}
                {stats && (
                  <>
                    <tr className="font-extrabold bg-slate-100 text-slate-800 border-t-2 border-slate-400">
                      <td colSpan={3 + soalList.length} className="p-2.5 border border-slate-300 text-right uppercase tracking-wider">
                        JUMLAH NILAI {stats.countPeserta > 0 ? `(${stats.countPeserta} PESERTA)` : ''}
                      </td>
                      <td className="p-2.5 border border-slate-300 font-black">{stats.countPeserta > 0 ? formatBobot(stats.sumJumlah) : '-'}</td>
                      <td className="p-2.5 border border-slate-300 font-black">{stats.countPeserta > 0 ? formatBobot(stats.sumNilai) : '-'}</td>
                      <td className="p-2.5 border border-slate-300 text-emerald-700 font-black">{stats.countPeserta > 0 ? stats.countTuntas : '-'}</td>
                      <td className="p-2.5 border border-slate-300 text-rose-700 font-black">{stats.countPeserta > 0 ? stats.countTidakTuntas : '-'}</td>
                    </tr>
                    <tr className="font-extrabold bg-slate-100 text-slate-800">
                      <td colSpan={3 + soalList.length} className="p-2.5 border border-slate-300 text-right uppercase tracking-wider">
                        NILAI TERENDAH
                      </td>
                      <td className="p-2.5 border border-slate-300 font-black">{stats.countPeserta > 0 ? formatBobot(stats.minJumlah) : '-'}</td>
                      <td className="p-2.5 border border-slate-300 font-black">{stats.countPeserta > 0 ? formatBobot(stats.minNilai) : '-'}</td>
                      <td className="p-2.5 border border-slate-300">-</td>
                      <td className="p-2.5 border border-slate-300">-</td>
                    </tr>
                    <tr className="font-extrabold bg-slate-100 text-slate-800">
                      <td colSpan={3 + soalList.length} className="p-2.5 border border-slate-300 text-right uppercase tracking-wider">
                        NILAI TERTINGGI
                      </td>
                      <td className="p-2.5 border border-slate-300 font-black">{stats.countPeserta > 0 ? formatBobot(stats.maxJumlah) : '-'}</td>
                      <td className="p-2.5 border border-slate-300 font-black">{stats.countPeserta > 0 ? formatBobot(stats.maxNilai) : '-'}</td>
                      <td className="p-2.5 border border-slate-300">-</td>
                      <td className="p-2.5 border border-slate-300">-</td>
                    </tr>
                    <tr className="font-extrabold bg-indigo-50 text-indigo-900 border-b-2 border-slate-400">
                      <td colSpan={3 + soalList.length} className="p-2.5 border border-slate-300 text-right uppercase tracking-wider">
                        RATA-RATA KELAS
                      </td>
                      <td className="p-2.5 border border-slate-300 font-black">{stats.countPeserta > 0 ? formatBobot(stats.avgJumlah) : '-'}</td>
                      <td className="p-2.5 border border-slate-300 font-black text-sm">{stats.countPeserta > 0 ? formatBobot(stats.avgNilai) : '-'}</td>
                      <td className="p-2.5 border border-slate-300">-</td>
                      <td className="p-2.5 border border-slate-300">-</td>
                    </tr>

                    {/* Analisis Statistik Butir Soal */}
                    <tr className="bg-slate-200 text-slate-800 font-black">
                      <td colSpan={3} className="p-2 border border-slate-300 text-left uppercase tracking-wider">
                        RATA-RATA SKOR SOAL
                      </td>
                      {itemStats.map((item) => (
                        <td key={item.no} className="p-1.5 border border-slate-300 font-bold">
                          {formatBobot(item.avgItemScore)}
                        </td>
                      ))}
                      <td colSpan={4} className="p-1.5 border border-slate-300 bg-slate-100">-</td>
                    </tr>

                    <tr className="bg-purple-50 text-purple-900 font-black">
                      <td colSpan={3} className="p-2 border border-slate-300 text-left uppercase tracking-wider">
                        TINGKAT KESUKARAN (P)
                      </td>
                      {itemStats.map((item) => (
                        <td key={item.no} className={clsx("p-1.5 border border-slate-300 text-[10px] font-black", item.kesukaranColor)} title={`Indeks: ${item.p}`}>
                          {item.kesukaranLabel}
                        </td>
                      ))}
                      <td colSpan={4} className="p-1.5 border border-slate-300 bg-slate-100">-</td>
                    </tr>

                    <tr className="bg-teal-50 text-teal-900 font-black">
                      <td colSpan={3} className="p-2 border border-slate-300 text-left uppercase tracking-wider">
                        DAYA PEMBEDA (D)
                      </td>
                      {itemStats.map((item) => (
                        <td key={item.no} className={clsx("p-1.5 border border-slate-300 text-[10px] font-black", item.dayaBedaColor)} title={`Indeks: ${item.d}`}>
                          {item.dayaBedaLabel}
                        </td>
                      ))}
                      <td colSpan={4} className="p-1.5 border border-slate-300 bg-slate-100">-</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
