'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData } from '@/lib/demo-filter';
import {
  normalizeBenarSalahKey,
  insertSoalRows,
  getDefaultBobotByTipe,
  sanitizeBobotInput,
  parseBobot,
  formatBobot,
} from '@/lib/soal-helper';
import { PlusCircle, Save, Image as ImageIcon, Link2, Trash2, Plus, Download, Upload, FileSpreadsheet, Sparkles, X, XCircle, Camera, FileText, BookOpen, AlertCircle, RefreshCw, CheckCircle2, Layers, Sliders, Check } from 'lucide-react';
import dynamic from 'next/dynamic';
import * as XLSX from 'xlsx';
import clsx from 'clsx';
import 'react-quill-new/dist/quill.snow.css';
import 'katex/dist/katex.min.css';
import katex from 'katex';

// Menyematkan katex ke window agar Quill bisa mendeteksinya untuk fitur Formula
if (typeof window !== 'undefined') {
  (window as any).katex = katex;
}

const ReactQuill = dynamic(async () => {
  const mod = await import('react-quill-new');
  const { default: RQ, Quill } = mod;
  
  if (typeof window !== 'undefined') {
    (window as any).Quill = Quill;
    try {
      // @ts-ignore
      const ImageResize = (await import('quill-image-resize-module-react')).default;
      Quill.register('modules/imageResize', ImageResize);
    } catch(e) {
      console.error("Failed to load ImageResize module", e);
    }
  }
  return RQ;
}, { ssr: false });

export default function TambahSoalPage() {
  const [paketList, setPaketList] = useState<any[]>([]);
  const [selectedPaket, setSelectedPaket] = useState('');
  const [tipe, setTipe] = useState('PG');
  const [pertanyaan, setPertanyaan] = useState('');
  const [kunci, setKunci] = useState('');
  const [skorInput, setSkorInput] = useState('1');
  
  // Opsi untuk PG (Rich Text)
  const [opsi, setOpsi] = useState({ A: '', B: '', C: '', D: '', E: '' });

  const [jodohkanPairs, setJodohkanPairs] = useState<{id: string, premis: string, respons: string}[]>([
    { id: Math.random().toString(36).substring(7), premis: '', respons: '' }
  ]);
  const [jodohkanPengecoh, setJodohkanPengecoh] = useState<{id: string, text: string}[]>([]);

  // AI Modal & Bulk States
  const [showAIModal, setShowAIModal] = useState(false);
  const [aiActiveTab, setAiActiveTab] = useState<'prompt' | 'scan' | 'modul'>('prompt');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiJumlah, setAiJumlah] = useState<number>(1);
  const [aiProvider, setAiProvider] = useState<'auto' | 'groq' | 'gemini'>('auto');
  const [isAILoading, setIsAILoading] = useState(false);
  const [editorKey, setEditorKey] = useState(0);

  // States untuk Scan Foto Soal (Gemini Vision)
  const [scanImageBase64, setScanImageBase64] = useState<string>('');
  const [scanImageFileName, setScanImageFileName] = useState<string>('');
  const [scanTargetTipe, setScanTargetTipe] = useState<'auto' | 'PG' | 'Benar/Salah' | 'Essay' | 'Isian'>('auto');
  const [isScanningSoal, setIsScanningSoal] = useState(false);
  const [scanError, setScanError] = useState('');

  // States untuk Generate dari Modul / PDF / RPP
  const [modulFileBase64, setModulFileBase64] = useState<string>('');
  const [modulFileName, setModulFileName] = useState<string>('');
  const [modulFileMimeType, setModulFileMimeType] = useState<string>('');
  const [modulText, setModulText] = useState<string>('');
  const [modulJumlah, setModulJumlah] = useState<number>(5);
  const [modulTipe, setModulTipe] = useState<string>('PG');
  const [modulTingkat, setModulTingkat] = useState<string>('proporsional');
  const [modulInstruksi, setModulInstruksi] = useState<string>('');
  const [modulProvider, setModulProvider] = useState<'auto' | 'gemini' | 'groq'>('auto');
  const [isGeneratingModul, setIsGeneratingModul] = useState(false);
  const [modulError, setModulError] = useState('');

  // Bulk Preview Modal States
  const [showBulkPreviewModal, setShowBulkPreviewModal] = useState(false);
  const [bulkQuestions, setBulkQuestions] = useState<any[]>([]);
  const [bulkTargetPaket, setBulkTargetPaket] = useState('');
  const [bulkSourceLabel, setBulkSourceLabel] = useState<'Impor Excel' | 'AI Massal' | 'Scan Foto' | 'Modul / RPP'>('AI Massal');
  const [isSavingBulk, setIsSavingBulk] = useState(false);
  const [lastSavedInfo, setLastSavedInfo] = useState<{ count: number; paketId: string; namaPaket: string } | null>(null);

  useEffect(() => {
    fetchPaket();
  }, []);

  const fetchPaket = async () => {
    let { data } = await supabase.from('paket').select('*').neq('status', 'Diarsipkan');
    data = filterDemoData(data, 'paket');
    if (data) setPaketList(data);
  };

  // --- FITUR EXCEL (DOWNLOAD FORMAT & IMPOR LENGKAP) ---
  const downloadTemplateExcel = () => {
    const templateRows = [
      {
        No: 1,
        Tipe: 'PG',
        Pertanyaan: 'Apa ibu kota negara Indonesia?',
        Opsi_A: 'Jakarta',
        Opsi_B: 'Bandung',
        Opsi_C: 'Surabaya',
        Opsi_D: 'Medan',
        Opsi_E: 'Makassar',
        Kunci: 'A',
        Skor: 1
      },
      {
        No: 2,
        Tipe: 'PG',
        Pertanyaan: 'Hasil dari 15 + 25 × 2 adalah...',
        Opsi_A: '80',
        Opsi_B: '65',
        Opsi_C: '55',
        Opsi_D: '70',
        Opsi_E: '',
        Kunci: 'B',
        Skor: '2,5'
      },
      {
        No: 3,
        Tipe: 'PG Kompleks',
        Pertanyaan: 'Pilihlah lebih dari satu hewan mamalia yang hidup di air!',
        Opsi_A: 'Paus',
        Opsi_B: 'Hiu',
        Opsi_C: 'Lumba-lumba',
        Opsi_D: 'Kuda Laut',
        Opsi_E: 'Pesut',
        Kunci: 'A, C, E',
        Skor: 1
      },
      {
        No: 4,
        Tipe: 'Benar/Salah',
        Pertanyaan: 'Matahari terbit dari sebelah timur dan tenggelam di sebelah barat.',
        Opsi_A: 'Benar',
        Opsi_B: 'Salah',
        Opsi_C: '',
        Opsi_D: '',
        Opsi_E: '',
        Kunci: 'Benar',
        Skor: 1
      },
      {
        No: 5,
        Tipe: 'Isian',
        Pertanyaan: 'Siapakah presiden pertama Republik Indonesia?',
        Opsi_A: '',
        Opsi_B: '',
        Opsi_C: '',
        Opsi_D: '',
        Opsi_E: '',
        Kunci: 'Soekarno',
        Skor: 2
      },
      {
        No: 6,
        Tipe: 'Essay',
        Pertanyaan: 'Jelaskan secara singkat proses terjadinya fotosintesis pada tumbuhan hijau!',
        Opsi_A: '',
        Opsi_B: '',
        Opsi_C: '',
        Opsi_D: '',
        Opsi_E: '',
        Kunci: 'Tumbuhan hijau mengubah air dan karbon dioksida menjadi glukosa dan oksigen dengan bantuan cahaya matahari.',
        Skor: 4
      },
      {
        No: 7,
        Tipe: 'Menjodohkan',
        Pertanyaan: 'Pasangkan nama negara berikut dengan ibu kotanya yang tepat!',
        Opsi_A: 'Indonesia = Jakarta',
        Opsi_B: 'Jepang = Tokyo',
        Opsi_C: 'Malaysia = Kuala Lumpur',
        Opsi_D: 'Bangkok',
        Opsi_E: '',
        Kunci: 'Otomatis',
        Skor: 1
      }
    ];

    const petunjukRows = [
      { Kolom: 'No', Keterangan: 'Nomor urut soal (opsional, untuk memudahkan penomoran di Excel).' },
      { Kolom: 'Tipe', Keterangan: 'Isi salah satu: PG, PG Kompleks, Benar/Salah, Isian, Essay (atau Uraian), atau Menjodohkan.' },
      { Kolom: 'Pertanyaan', Keterangan: 'Wajib diisi teks pokok soal / pernyataan lengkap.' },
      { Kolom: 'Opsi_A s.d. Opsi_E', Keterangan: 'Wajib diisi minimal Opsi_A dan Opsi_B untuk tipe PG dan PG Kompleks (Opsi_E opsional jika hanya 4 pilihan). Untuk Benar/Salah, boleh dikosongkan (otomatis Benar & Salah) atau diisi Benar pada Opsi_A dan Salah pada Opsi_B. Untuk Menjodohkan, tulis pasangan dengan tanda "=" (contoh: Indonesia = Jakarta), dan tulis teks tanpa "=" jika ingin dijadikan pengecoh.' },
      { Kolom: 'Kunci', Keterangan: 'PG: satu huruf (A/B/C/D/E). PG Kompleks: huruf dipisahkan koma (contoh: A, C). Benar/Salah: tulis Benar atau Salah (atau B / S). Isian: teks/angka jawaban tepat. Essay: panduan jawaban atau tanda "-". Menjodohkan: otomatis dari pasangan "=".' },
      { Kolom: 'Skor', Keterangan: 'Bobot nilai maksimal per butir soal. Bisa angka bulat atau desimal memakai koma, misal 2,5 (default otomatis jika dikosongkan: Pilihan Ganda = 1, Isian = 2, Essay = 4).' },
      { Kolom: 'Catatan Penting', Keterangan: 'Hapus baris contoh pada sheet Template_Soal sebelum mengisi soal Anda, lalu klik tombol Upload Excel di halaman Tambah Soal untuk memeriksa preview sebelum disimpan.' }
    ];

    const wsSoal = XLSX.utils.json_to_sheet(templateRows, {
      header: ['No', 'Tipe', 'Pertanyaan', 'Opsi_A', 'Opsi_B', 'Opsi_C', 'Opsi_D', 'Opsi_E', 'Kunci', 'Skor']
    });
    wsSoal['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 48 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
      { wch: 22 },
      { wch: 10 }
    ];

    const wsPetunjuk = XLSX.utils.json_to_sheet(petunjukRows);
    wsPetunjuk['!cols'] = [{ wch: 22 }, { wch: 95 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsSoal, 'Template_Soal');
    XLSX.utils.book_append_sheet(wb, wsPetunjuk, 'Petunjuk_Pengisian');

    try {
      const wbBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Template_Soal_CBT.xlsx';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      XLSX.writeFile(wb, 'Template_Soal_CBT.xlsx');
    }
  };

  const parseExcelWorkbook = (wb: XLSX.WorkBook) => {
    const cellToStr = (val: any): string => {
      if (val === undefined || val === null) return '';
      if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
      return String(val).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    };

    const normHeader = (s: string) =>
      s.toLowerCase().replace(/[\s_\-\.\/\(\)\[\]:'"*]+/g, '').trim();

    const stripHtmlAndTrim = (s: string) =>
      s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

    const looksLikeTipe = (s: string) =>
      /^(pg|pilihan\s*ganda|pg\s*kompleks|pilihan\s*ganda\s*kompleks|pgk|mcma|benar\s*[\/\-]?\s*salah|b\/s|bs|true\s*[\/\-]?\s*false|t\/f|tf|isian|isian\s*singkat|essay|esai|uraian|menjodohkan|jodohkan)$/i.test(
        s.trim()
      );

    // Pilih sheet soal (lewati sheet petunjuk jika ada lebih dari 1 sheet)
    const candidateSheets = wb.SheetNames.filter(
      name => wb.SheetNames.length === 1 || !/petunjuk|panduan|instruksi|guide|readme/i.test(name)
    );
    const sheetsToScan = candidateSheets.length > 0 ? candidateSheets : wb.SheetNames;

    const parsedQuestions: any[] = [];

    for (const sheetName of sheetsToScan) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;

      // Ambil matriks 2D; raw:false menjaga angka 0, pecahan, persen tetap terbaca utuh sebagai teks tampilan Excel
      let matrix: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
      if (!matrix || matrix.length === 0) continue;

      // Antisipasi file CSV Indonesia yang tersimpan dalam 1 kolom dipisahkan titik koma (;) atau tab (\t)
      const nonEmptyCheck = matrix.filter(r => Array.isArray(r) && r.some(c => cellToStr(c) !== ''));
      if (
        nonEmptyCheck.length > 0 &&
        nonEmptyCheck.every(r => r.filter(c => cellToStr(c) !== '').length === 1)
      ) {
        const firstLine = cellToStr(nonEmptyCheck[0][0]);
        const semiCount = (firstLine.match(/;/g) || []).length;
        const tabCount = (firstLine.match(/\t/g) || []).length;
        if (semiCount >= 2 || tabCount >= 2) {
          const delim = tabCount > semiCount ? '\t' : ';';
          matrix = matrix.map(r => cellToStr(r[0]).split(delim));
        }
      }

      type ColKey = 'no' | 'tipe' | 'pertanyaan' | 'opsi_a' | 'opsi_b' | 'opsi_c' | 'opsi_d' | 'opsi_e' | 'kunci' | 'skor';
      let colMap: Partial<Record<ColKey, number>> = {};
      let dataStartRow = -1;

      const headerLimit = Math.min(matrix.length, 25);
      for (let r = 0; r < headerLimit; r++) {
        const row = matrix[r];
        if (!Array.isArray(row)) continue;

        const candidateMap: Partial<Record<ColKey, number>> = {};
        row.forEach((cell, cIdx) => {
          const raw = cellToStr(cell);
          if (!raw) return;
          const h = normHeader(raw);

          if (['no', 'nomor', 'nomorsoal', 'nosoal', 'urut', 'nourut'].includes(h) && candidateMap.no === undefined) {
            candidateMap.no = cIdx;
          } else if (
            ['tipe', 'tipesoal', 'jenis', 'jenissoal', 'bentuk', 'bentuksoal', 'kategori', 'type', 'modelsoal'].includes(h) &&
            candidateMap.tipe === undefined
          ) {
            candidateMap.tipe = cIdx;
          } else if (
            [
              'pertanyaan', 'soal', 'butirsoal', 'tekssoal', 'pertanyaansoal',
              'pokoksoal', 'uraiansoal', 'narasisoal', 'narasi', 'question', 'stem', 'deskripsipertanyaan'
            ].includes(h) &&
            candidateMap.pertanyaan === undefined
          ) {
            candidateMap.pertanyaan = cIdx;
          } else if (['opsia', 'pilihana', 'jawabana', 'optiona', 'choicea', 'a'].includes(h) && candidateMap.opsi_a === undefined) {
            candidateMap.opsi_a = cIdx;
          } else if (['opsib', 'pilihanb', 'jawabanb', 'optionb', 'choiceb', 'b'].includes(h) && candidateMap.opsi_b === undefined) {
            candidateMap.opsi_b = cIdx;
          } else if (['opsic', 'pilihanc', 'jawabanc', 'optionc', 'choicec', 'c'].includes(h) && candidateMap.opsi_c === undefined) {
            candidateMap.opsi_c = cIdx;
          } else if (['opsid', 'pilihand', 'jawaband', 'optiond', 'choiced', 'd'].includes(h) && candidateMap.opsi_d === undefined) {
            candidateMap.opsi_d = cIdx;
          } else if (['opsie', 'pilihane', 'jawabane', 'optione', 'choicee', 'e'].includes(h) && candidateMap.opsi_e === undefined) {
            candidateMap.opsi_e = cIdx;
          } else if (
            [
              'kunci', 'kuncijawaban', 'jawaban', 'jawabanbenar',
              'indikatorjawaban', 'kuncidanpembahasan', 'key', 'answer', 'correctanswer'
            ].includes(h) &&
            candidateMap.kunci === undefined
          ) {
            candidateMap.kunci = cIdx;
          } else if (
            ['skor', 'skormaks', 'skormaksimal', 'bobot', 'bobotskor', 'bobotnilai', 'nilai', 'poin', 'point', 'score'].includes(h) &&
            candidateMap.skor === undefined
          ) {
            candidateMap.skor = cIdx;
          }
        });

        const hasCoreMatch =
          (candidateMap.pertanyaan !== undefined &&
            (candidateMap.kunci !== undefined ||
              candidateMap.opsi_a !== undefined ||
              candidateMap.tipe !== undefined ||
              candidateMap.skor !== undefined)) ||
          (candidateMap.opsi_a !== undefined &&
            candidateMap.opsi_b !== undefined &&
            candidateMap.kunci !== undefined);

        if (hasCoreMatch) {
          // Jika opsi_a & kunci terdeteksi namun kolom pertanyaan memakai nama lain, cari kolom teks sebelum opsi_a
          if (candidateMap.pertanyaan === undefined && candidateMap.opsi_a !== undefined) {
            const usedCols = new Set(Object.values(candidateMap));
            for (let c = 0; c < candidateMap.opsi_a; c++) {
              if (!usedCols.has(c) && cellToStr(row[c]) !== '') {
                candidateMap.pertanyaan = c;
                break;
              }
            }
          }
          colMap = candidateMap;
          dataStartRow = r + 1;
          break;
        }
      }

      // Fallback posisional jika guru menghapus baris header dan langsung mengisi soal di baris pertama
      if (dataStartRow === -1) {
        const firstIdx = matrix.findIndex(r => Array.isArray(r) && r.some(c => cellToStr(c) !== ''));
        if (firstIdx === -1) continue;
        const firstRow = matrix[firstIdx];
        const c0 = cellToStr(firstRow[0]);
        const c1 = cellToStr(firstRow[1]);

        if (/^\d+[\.\)]?$/.test(c0) && looksLikeTipe(c1)) {
          colMap = { no: 0, tipe: 1, pertanyaan: 2, opsi_a: 3, opsi_b: 4, opsi_c: 5, opsi_d: 6, opsi_e: 7, kunci: 8, skor: 9 };
          dataStartRow = firstIdx;
        } else if (looksLikeTipe(c0)) {
          colMap = { tipe: 0, pertanyaan: 1, opsi_a: 2, opsi_b: 3, opsi_c: 4, opsi_d: 5, opsi_e: 6, kunci: 7, skor: 8 };
          dataStartRow = firstIdx;
        } else if (/^\d+[\.\)]?$/.test(c0) && c1.length > 2) {
          colMap = { no: 0, pertanyaan: 1, opsi_a: 2, opsi_b: 3, opsi_c: 4, opsi_d: 5, opsi_e: 6, kunci: 7, skor: 8 };
          dataStartRow = firstIdx;
        } else if (c0.length > 2 && firstRow.length >= 6) {
          colMap = { pertanyaan: 0, opsi_a: 1, opsi_b: 2, opsi_c: 3, opsi_d: 4, opsi_e: 5, kunci: 6, skor: 7 };
          dataStartRow = firstIdx;
        } else {
          continue;
        }
      }

      const getCol = (row: any[], key: ColKey) => {
        const idx = colMap[key];
        return idx !== undefined && idx < row.length ? cellToStr(row[idx]) : '';
      };

      const stripOptPrefix = (val: string, letter: string) => {
        if (!val) return '';
        const cleaned = val
          .replace(new RegExp(`^\\s*(?:\\(${letter}\\)|${letter}[\\.\\)])\\s+`, 'i'), '')
          .trim();
        return cleaned !== '' ? cleaned : val.trim();
      };

      for (let r = dataStartRow; r < matrix.length; r++) {
        const row = matrix[r];
        if (!Array.isArray(row)) continue;

        const rawTipe = getCol(row, 'tipe');
        let rawPertanyaan = getCol(row, 'pertanyaan');
        let rawA = getCol(row, 'opsi_a');
        let rawB = getCol(row, 'opsi_b');
        let rawC = getCol(row, 'opsi_c');
        let rawD = getCol(row, 'opsi_d');
        let rawE = getCol(row, 'opsi_e');
        let rawKunci = getCol(row, 'kunci');
        const rawSkor = getCol(row, 'skor');

        // Lewati baris yang benar-benar kosong (misal hanya nomor urut di kolom No)
        if (!rawPertanyaan && !rawA && !rawB && !rawC && !rawD && !rawE && !rawKunci) {
          continue;
        }

        // Lewati jika baris merupakan pengulangan header tabel
        if (
          normHeader(rawPertanyaan) === 'pertanyaan' &&
          (normHeader(rawKunci).startsWith('kunci') || normHeader(rawA) === 'opsia')
        ) {
          continue;
        }

        // Jika kunci jawaban tertulis menyatu di akhir teks pertanyaan (misal: "Kunci: B" atau "Jawaban: C")
        if (!rawKunci && rawPertanyaan) {
          const keyInText = rawPertanyaan.match(/(?:^|\n)\s*(?:kunci(?:\s*jawaban)?|jawaban(?:\s*benar)?)\s*[:=]\s*([^\n]+)\s*$/i);
          if (keyInText) {
            rawKunci = keyInText[1].trim();
            rawPertanyaan = rawPertanyaan.slice(0, keyInText.index).trim();
          }
        }

        // Jika opsi A-E di kolom terpisah kosong tetapi tertempel di dalam sel Pertanyaan ("A. ... B. ... C. ... D. ...")
        if (!rawA && !rawB && rawPertanyaan) {
          const mA = rawPertanyaan.match(/(?:^|\n)\s*(?:\(A\)|A[\.\)])\s*([^\n]+)/i);
          const mB = rawPertanyaan.match(/(?:^|\n)\s*(?:\(B\)|B[\.\)])\s*([^\n]+)/i);
          const mC = rawPertanyaan.match(/(?:^|\n)\s*(?:\(C\)|C[\.\)])\s*([^\n]+)/i);
          const mD = rawPertanyaan.match(/(?:^|\n)\s*(?:\(D\)|D[\.\)])\s*([^\n]+)/i);
          const mE = rawPertanyaan.match(/(?:^|\n)\s*(?:\(E\)|E[\.\)])\s*([^\n]+)/i);
          if (mA && mB) {
            rawA = mA[1].trim();
            rawB = mB[1].trim();
            rawC = mC ? mC[1].trim() : '';
            rawD = mD ? mD[1].trim() : '';
            rawE = mE ? mE[1].trim() : '';
            const splitPos = rawPertanyaan.search(/(?:^|\n)\s*(?:\(A\)|A[\.\)])\s*/i);
            if (splitPos > 0) {
              rawPertanyaan = rawPertanyaan.substring(0, splitPos).trim();
            }
          }
        }

        // Normalisasi Tipe Soal
        const tLower = rawTipe.toLowerCase().trim();
        let finalTipe: 'PG' | 'PG Kompleks' | 'Benar/Salah' | 'Isian' | 'Essay' | 'Menjodohkan' = 'PG';

        if (
          (tLower.includes('benar') && tLower.includes('salah')) ||
          tLower === 'b/s' ||
          tLower === 'bs' ||
          (tLower.includes('true') && tLower.includes('false')) ||
          tLower === 't/f' ||
          tLower === 'tf'
        ) {
          finalTipe = 'Benar/Salah';
        } else if (tLower.includes('kompleks') || tLower === 'pgk' || tLower === 'mcma' || tLower.includes('banyak')) {
          finalTipe = 'PG Kompleks';
        } else if (tLower.includes('jodoh') || tLower.includes('match') || tLower.includes('pasangan') || tLower.includes('tarik')) {
          finalTipe = 'Menjodohkan';
        } else if (tLower.includes('isian') || tLower.includes('singkat') || tLower === 'short') {
          finalTipe = 'Isian';
        } else if (tLower.includes('essay') || tLower.includes('esai') || tLower.includes('uraian')) {
          finalTipe = 'Essay';
        } else if (tLower.includes('pg') || tLower.includes('pilihan ganda') || tLower === 'multiple choice') {
          finalTipe = 'PG';
        } else {
          // Inferensi otomatis jika sel Tipe dikosongkan
          const hasAnyOption = !!(rawA || rawB || rawC || rawD || rawE);
          const isBSOptions =
            /^(benar|true)$/i.test(rawA.trim()) &&
            /^(salah|false)$/i.test(rawB.trim()) &&
            !rawC &&
            !rawD &&
            !rawE;
          if (isBSOptions && /^(benar|salah|b|s|true|false|t|f)$/i.test(rawKunci.trim())) {
            finalTipe = 'Benar/Salah';
          } else if (!hasAnyOption && /^(benar|salah|true|false)$/i.test(rawKunci.trim())) {
            finalTipe = 'Benar/Salah';
          } else if (hasAnyOption) {
            const pairLikeCount = [rawA, rawB, rawC, rawD, rawE].filter(x => /(=|->|=>|➔|\|)/.test(x)).length;
            if (pairLikeCount >= 2 && (!rawKunci || /otomatis/i.test(rawKunci))) {
              finalTipe = 'Menjodohkan';
            } else if (/^[A-E](\s*[,;&]\s*[A-E])+$/i.test(rawKunci.trim())) {
              finalTipe = 'PG Kompleks';
            } else {
              finalTipe = 'PG';
            }
          } else if (!rawKunci || rawKunci === '-' || rawKunci.length > 50) {
            finalTipe = 'Essay';
          } else {
            finalTipe = 'Isian';
          }
        }

        // Parsing Skor Maksimal (mendukung desimal koma misal 2,5 dan default per tipe soal)
        const finalSkor = parseBobot(rawSkor, getDefaultBobotByTipe(finalTipe));
        const finalSkorInput = formatBobot(finalSkor);

        // Bangun objek soal khusus Benar / Salah
        if (finalTipe === 'Benar/Salah') {
          let bsKey = normalizeBenarSalahKey(rawKunci);
          // Jika guru menulis huruf 'A' pada saat Opsi_A = Benar
          if (!bsKey && /^a[\.\)]?$/i.test(rawKunci.trim()) && (!rawA || /benar|true/i.test(rawA))) {
            bsKey = 'BENAR';
          }
          parsedQuestions.push({
            tempId: Math.random().toString(36).substring(2, 9),
            tipe: 'Benar/Salah',
            pertanyaan: rawPertanyaan,
            opsi_a: 'Benar',
            opsi_b: 'Salah',
            opsi_c: '',
            opsi_d: '',
            opsi_e: '',
            kunci: bsKey,
            skor_maks: finalSkor,
            skor_input: finalSkorInput
          });
          continue;
        }

        // Bangun objek soal per tipe
        if (finalTipe === 'Menjodohkan') {
          let pasangan: { id: string; premis: string; respons: string }[] = [];
          let pengecoh: { id: string; text: string }[] = [];

          // 1. Cek jika opsi_a sudah berupa JSON array
          let parsedJson = false;
          if (rawA.startsWith('[')) {
            try {
              const pList = JSON.parse(rawA);
              const rList = JSON.parse(rawB || '[]');
              const kList = JSON.parse(rawKunci || '[]');
              if (Array.isArray(pList) && pList.length > 0) {
                pasangan = pList.map((p: any) => {
                  const k = Array.isArray(kList) ? kList.find((x: any) => x.premisId === p.id) : null;
                  const rItem = Array.isArray(rList) ? rList.find((x: any) => x.id === (k?.responsId ?? p.id)) : null;
                  return {
                    id: p.id || Math.random().toString(36).substring(2, 9),
                    premis: stripHtmlAndTrim(p.text || '') ? String(p.text || '').replace(/^<p>|<\/p>$/gi, '') : '',
                    respons: stripHtmlAndTrim(rItem?.text || '') ? String(rItem?.text || '').replace(/^<p>|<\/p>$/gi, '') : ''
                  };
                });
                if (Array.isArray(rList) && Array.isArray(kList)) {
                  pengecoh = rList
                    .filter((ri: any) => !kList.some((k: any) => k.responsId === ri.id))
                    .map((ri: any) => ({
                      id: ri.id || Math.random().toString(36).substring(2, 9),
                      text: String(ri.text || '').replace(/^<p>|<\/p>$/gi, '')
                    }));
                }
                parsedJson = true;
              }
            } catch {
              parsedJson = false;
            }
          }

          // 2. Format pasangan di Opsi_A..Opsi_E menggunakan '=', '->', '=>', '➔', atau '|'
          if (!parsedJson) {
            const rawOpts = [rawA, rawB, rawC, rawD, rawE].filter(Boolean);
            const hasPairSeparator = rawOpts.some(o => /(=|->|=>|➔|\|)/.test(o));

            if (hasPairSeparator) {
              rawOpts.forEach(optStr => {
                const sepMatch = optStr.match(/^(.*?)\s*(?:->|=>|➔|=|\|)\s*(.+)$/);
                if (sepMatch) {
                  pasangan.push({
                    id: Math.random().toString(36).substring(2, 9),
                    premis: sepMatch[1].trim(),
                    respons: sepMatch[2].trim()
                  });
                } else if (optStr.trim()) {
                  pengecoh.push({
                    id: Math.random().toString(36).substring(2, 9),
                    text: optStr.trim()
                  });
                }
              });
            } else if (rawA && rawB) {
              // 3. Fallback: Opsi_A berisi daftar Premis (; atau baris baru), Opsi_B berisi daftar Respons
              const pParts = rawA.split(/\n|;/).map(s => s.trim()).filter(Boolean);
              const rParts = rawB.split(/\n|;/).map(s => s.trim()).filter(Boolean);
              const maxLen = Math.max(pParts.length, rParts.length);
              for (let i = 0; i < maxLen; i++) {
                if (pParts[i] || rParts[i]) {
                  pasangan.push({
                    id: Math.random().toString(36).substring(2, 9),
                    premis: pParts[i] || '',
                    respons: rParts[i] || ''
                  });
                }
              }
              if (rawC) {
                rawC.split(/\n|;/).map(s => s.trim()).filter(Boolean).forEach(txt => {
                  pengecoh.push({ id: Math.random().toString(36).substring(2, 9), text: txt });
                });
              }
            }
          }

          if (pasangan.length === 0) {
            pasangan = [{ id: Math.random().toString(36).substring(2, 9), premis: '', respons: '' }];
          }

          parsedQuestions.push({
            tempId: Math.random().toString(36).substring(2, 9),
            tipe: 'Menjodohkan',
            pertanyaan: rawPertanyaan,
            opsi_a: '',
            opsi_b: '',
            opsi_c: '',
            opsi_d: '',
            opsi_e: '',
            pasangan,
            pengecoh,
            kunci: 'OTOMATIS',
            skor_maks: finalSkor,
            skor_input: finalSkorInput
          });
          continue;
        }

        // Bersihkan duplikasi huruf di depan opsi PG / PG Kompleks
        const optA = (finalTipe === 'PG' || finalTipe === 'PG Kompleks') ? stripOptPrefix(rawA, 'A') : '';
        const optB = (finalTipe === 'PG' || finalTipe === 'PG Kompleks') ? stripOptPrefix(rawB, 'B') : '';
        const optC = (finalTipe === 'PG' || finalTipe === 'PG Kompleks') ? stripOptPrefix(rawC, 'C') : '';
        const optD = (finalTipe === 'PG' || finalTipe === 'PG Kompleks') ? stripOptPrefix(rawD, 'D') : '';
        const optE = (finalTipe === 'PG' || finalTipe === 'PG Kompleks') ? stripOptPrefix(rawE, 'E') : '';

        const optionMap: Record<string, string> = { A: optA, B: optB, C: optC, D: optD, E: optE };

        // Normalisasi Kunci Jawaban
        let finalKunci = rawKunci.trim();

        if (finalTipe === 'PG') {
          let k = finalKunci.replace(/^(?:kunci(?:\s*jawaban)?|jawaban(?:\s*benar)?|opsi|pilihan)\s*[:=\-]?\s*/i, '').trim();
          const singleLetterMatch = k.match(/^(?:\(([A-Ea-e])\)|([A-Ea-e])[\.\)]?)$/);
          if (singleLetterMatch) {
            finalKunci = (singleLetterMatch[1] || singleLetterMatch[2]).toUpperCase();
          } else {
            // Cek apakah guru menulis teks jawaban langsung di kolom Kunci (misal "Jakarta" yang cocok dengan Opsi_A)
            const normalizedKeyText = stripHtmlAndTrim(k);
            const matchedEntry = Object.entries(optionMap).find(
              ([, optVal]) => optVal && stripHtmlAndTrim(optVal) === normalizedKeyText
            );
            if (matchedEntry) {
              finalKunci = matchedEntry[0];
            } else {
              // Cek pola "C. Jakarta" atau "(C) Jakarta"
              const prefixedMatch = k.match(/^\(?([A-Ea-e])\)?[\.\)\s:\-]+(.+)$/);
              if (prefixedMatch) {
                finalKunci = prefixedMatch[1].toUpperCase();
              } else {
                finalKunci = k.toUpperCase();
              }
            }
          }
        } else if (finalTipe === 'PG Kompleks') {
          const k = finalKunci.replace(/^(?:kunci(?:\s*jawaban)?|jawaban(?:\s*benar)?|opsi|pilihan)\s*[:=\-]?\s*/i, '').trim();
          const rawTokens = k.split(/\s*(?:,|;|&|\bdan\b|\/)\s*/i).map(t => t.trim()).filter(Boolean);
          const lettersSet = new Set<string>();

          rawTokens.forEach(tok => {
            const single = tok.match(/^(?:\(([A-Ea-e])\)|([A-Ea-e])[\.\)]?)$/);
            if (single) {
              lettersSet.add((single[1] || single[2]).toUpperCase());
              return;
            }
            const normTok = stripHtmlAndTrim(tok);
            const matchedOpt = Object.entries(optionMap).find(
              ([, optVal]) => optVal && stripHtmlAndTrim(optVal) === normTok
            );
            if (matchedOpt) {
              lettersSet.add(matchedOpt[0]);
              return;
            }
            const pref = tok.match(/^\(?([A-Ea-e])\)?[\.\)\s:\-]+/);
            if (pref) {
              lettersSet.add(pref[1].toUpperCase());
              return;
            }
            if (/^[A-Ea-e]{2,5}$/.test(tok)) {
              tok.toUpperCase().split('').forEach(ch => lettersSet.add(ch));
            }
          });

          const sorted = Array.from(lettersSet).filter(ch => ['A', 'B', 'C', 'D', 'E'].includes(ch)).sort();
          finalKunci = sorted.length > 0 ? sorted.join(', ') : k.toUpperCase();
        } else if (finalTipe === 'Essay') {
          finalKunci = finalKunci || '-';
        }

        parsedQuestions.push({
          tempId: Math.random().toString(36).substring(2, 9),
          tipe: finalTipe,
          pertanyaan: rawPertanyaan,
          opsi_a: optA,
          opsi_b: optB,
          opsi_c: optC,
          opsi_d: optD,
          opsi_e: optE,
          kunci: finalKunci,
          skor_maks: finalSkor,
          skor_input: finalSkorInput
        });
      }

      // Jika sudah menemukan soal valid di sheet utama, hentikan scan sheet lain
      if (parsedQuestions.length > 0) break;
    }

    return parsedQuestions;
  };

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const wb = XLSX.read(arrayBuffer, { type: 'array' });
      const extractedQuestions = parseExcelWorkbook(wb);

      if (extractedQuestions.length === 0) {
        alert(
          'Tidak ditemukan butir soal yang valid di dalam file Excel tersebut.\n\nPastikan terdapat kolom Pertanyaan, Opsi_A s.d. Opsi_D (untuk PG), dan Kunci sesuai Template Excel.'
        );
        e.target.value = '';
        return;
      }

      // Tampilkan langsung seluruh soal, opsi jawaban, dan kunci di Modal Preview & Edit Massal
      setBulkQuestions(extractedQuestions);
      setBulkTargetPaket(selectedPaket || (paketList.length === 1 ? paketList[0].id : ''));
      setBulkSourceLabel('Impor Excel');
      setShowBulkPreviewModal(true);
    } catch (err: any) {
      console.error('Excel Import Error:', err);
      alert('Gagal membaca file Excel: ' + (err?.message || 'Format file tidak dikenali.'));
    } finally {
      e.target.value = '';
    }
  };
  // -------------------------

  // Image Handler kustom untuk kompresi WebP Base64
  const imageHandler = function(this: any) {
    const input = document.createElement('input');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', 'image/*');
    input.click();

    input.onchange = async () => {
      const file = input.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            const MAX_WIDTH = 800;
            let width = img.width;
            let height = img.height;
            
            if (width > MAX_WIDTH) {
              height = Math.round((height * MAX_WIDTH) / width);
              width = MAX_WIDTH;
            }
            
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, width, height);
              const webpDataUrl = canvas.toDataURL('image/webp', 0.8);
              
              const range = this.quill.getSelection(true);
              this.quill.insertEmbed(range.index, 'image', webpDataUrl);
              this.quill.setSelection(range.index + 1);
            }
          };
          img.src = e.target?.result as string;
        };
        reader.readAsDataURL(file);
      }
    };
  };

  const modules = useMemo(() => ({
    toolbar: {
      container: [
        [{ 'header': [1, 2, false] }],
        ['bold', 'italic', 'underline', 'strike', 'blockquote'],
        [{'list': 'ordered'}, {'list': 'bullet'}, {'indent': '-1'}, {'indent': '+1'}],
        ['link', 'image', 'video', 'formula'],
        ['clean']
      ],
      handlers: {
        image: imageHandler
      }
    },
    imageResize: {
      modules: ['Resize', 'DisplaySize']
    }
  }), []);

  const formats = [
    'header',
    'bold', 'italic', 'underline', 'strike', 'blockquote',
    'list', 'bullet', 'indent',
    'link', 'image', 'video', 'formula'
  ];

  const simpanSoal = async () => {
    if (!selectedPaket || !pertanyaan) {
      alert('Isi Paket Soal dan Pertanyaan terlebih dahulu!');
      return;
    }

    if (tipe !== 'Menjodohkan' && !kunci) {
      alert('Isi Kunci Jawaban!');
      return;
    }

    const parsedSkor = parseBobot(skorInput, NaN);
    if (!skorInput || !Number.isFinite(parsedSkor) || parsedSkor <= 0) {
      alert('Masukkan Skor Maksimal (Bobot) yang valid, contoh: 1 atau 2,5!');
      return;
    }

    const payload: any = {
      tipe: tipe,
      pertanyaan: pertanyaan,
      skor_maks: parsedSkor,
    };

    if (tipe === 'PG' || tipe === 'PG Kompleks') {
      payload.opsi_a = opsi.A;
      payload.opsi_b = opsi.B;
      payload.opsi_c = opsi.C;
      payload.opsi_d = opsi.D;
      payload.opsi_e = opsi.E;
      payload.kunci = kunci;
    } else if (tipe === 'Benar/Salah') {
      const bsKey = normalizeBenarSalahKey(kunci);
      if (!bsKey) {
        alert('Pilih Kunci Jawaban Benar atau Salah terlebih dahulu!');
        return;
      }
      payload.opsi_a = '<p>Benar</p>';
      payload.opsi_b = '<p>Salah</p>';
      payload.kunci = bsKey;
    } else if (tipe === 'Isian' || tipe === 'Essay') {
      payload.kunci = kunci;
    } else if (tipe === 'Menjodohkan') {
      // Validasi
      if (jodohkanPairs.some(p => !p.premis || !p.respons)) {
        alert('Pastikan semua Premis dan Respons terisi!');
        return;
      }
      
      const premisList = jodohkanPairs.map(p => ({ id: p.id, text: p.premis }));
      const responsList = jodohkanPairs.map(p => ({ id: p.id, text: p.respons }))
        .concat(jodohkanPengecoh.map(p => ({ id: p.id, text: p.text })));
      
      // Kunci adalah array mapping dari premisId ke responsId (yang mana id-nya sama)
      const kunciMap = jodohkanPairs.map(p => ({ premisId: p.id, responsId: p.id }));

      payload.opsi_a = JSON.stringify(premisList);
      payload.opsi_b = JSON.stringify(responsList);
      payload.kunci = JSON.stringify(kunciMap);
    }

    const { data: insertedRows, error } = await insertSoalRows([payload]);
    const insertedSoal = insertedRows?.[0];
    
    if (error) {
      alert('Gagal menyimpan soal: ' + error.message);
    } else if (insertedSoal) {
      const { error: relError } = await supabase.from('paket_soal').insert({
        paket_id: selectedPaket,
        soal_id: insertedSoal.id
      });
      
      if (relError) {
        alert('Soal tersimpan di bank soal, tapi gagal dihubungkan ke paket: ' + relError.message);
      } else {
        alert('Soal berhasil disimpan!');
        // Reset form
        setPertanyaan('');
        setKunci(tipe === 'Benar/Salah' ? 'BENAR' : '');
        setOpsi({ A: '', B: '', C: '', D: '', E: '' });
        setJodohkanPairs([{ id: Math.random().toString(36).substring(7), premis: '', respons: '' }]);
        setJodohkanPengecoh([]);
      }
    }
  };

  const handleGenerateAI = async () => {
    if (!aiPrompt) return alert('Masukkan instruksi untuk AI terlebih dahulu!');
    
    // Cek API Key dari database (melalui API internal)
    setIsAILoading(true);
    try {
      const res = await fetch('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt, tipe: tipe, jumlah: aiJumlah, provider: aiProvider })
      });
      
      const data = await res.json();
      
      if (!res.ok) {
        if (data.error === 'API_KEY_MISSING') {
          alert('API Key AI (Groq AI atau Google Gemini) belum diatur! Silakan atur di menu Pengaturan terlebih dahulu.');
          setShowAIModal(false);
        } else {
          alert('Gagal generate soal: ' + data.error);
        }
        setIsAILoading(false);
        return;
      }

      // Mode Massal / Bulk (Banyak Soal Sekaligus)
      if (data.is_bulk && Array.isArray(data.result) && data.result.length > 0) {
        setBulkQuestions(data.result);
        setBulkTargetPaket(selectedPaket);
        setBulkSourceLabel('AI Massal');
        setShowAIModal(false);
        setShowBulkPreviewModal(true);
        setAiPrompt('');
        setIsAILoading(false);
        return;
      }
      
      const targetTipe = data.tipe || tipe;
      setTipe(targetTipe);
      setSkorInput(formatBobot(parseBobot(data.result?.skor_maks, getDefaultBobotByTipe(targetTipe))));

      const wrapHTML = (txt: string) => {
        if (!txt) return '';
        if (txt.trim().startsWith('<')) return txt;
        return `<p>${txt}</p>`;
      };

      // Auto fill form based on type
      setPertanyaan(wrapHTML(data.result.pertanyaan || ''));
      setKunci(
        targetTipe === 'Benar/Salah'
          ? (normalizeBenarSalahKey(data.result.kunci) || 'BENAR')
          : (data.result.kunci || '')
      );
      
      if (targetTipe === 'PG' || targetTipe === 'PG Kompleks') {
        setOpsi({
          A: wrapHTML(data.result.opsi_a || ''),
          B: wrapHTML(data.result.opsi_b || ''),
          C: wrapHTML(data.result.opsi_c || ''),
          D: wrapHTML(data.result.opsi_d || ''),
          E: wrapHTML(data.result.opsi_e || '')
        });
      } else if (targetTipe === 'Menjodohkan' && Array.isArray(data.result.pasangan) && data.result.pasangan.length > 0) {
        setJodohkanPairs(data.result.pasangan.map((p: any) => ({
          id: Math.random().toString(36).substring(7),
          premis: wrapHTML(p.premis || ''),
          respons: wrapHTML(p.respons || '')
        })));
        if (Array.isArray(data.result.pengecoh) && data.result.pengecoh.length > 0) {
          setJodohkanPengecoh(data.result.pengecoh.map((text: string) => ({
            id: Math.random().toString(36).substring(7),
            text: wrapHTML(text)
          })));
        }
      }

      // Force ReactQuill editors to re-render fresh with the new content
      setEditorKey(k => k + 1);
      
      setShowAIModal(false);
      setAiPrompt('');
      alert(`Soal ${targetTipe} berhasil dibuat oleh ${data.provider || 'AI'} beserta pilihan jawaban dan kunci!`);
    } catch (err) {
      console.error(err);
      alert('Terjadi kesalahan koneksi saat memanggil AI.');
    }
    setIsAILoading(false);
  };

  // --- HANDLER SCAN FOTO SOAL (GEMINI VISION) ---
  const handleScanImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Harap pilih file gambar (JPG, PNG, atau WEBP).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert('Ukuran gambar maksimal 10MB.');
      return;
    }

    setScanImageFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setScanImageBase64(ev.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleExecuteScanSoal = async () => {
    if (!scanImageBase64) {
      alert('Harap unggah atau ambil foto lembar soal terlebih dahulu!');
      return;
    }

    setIsScanningSoal(true);
    setScanError('');

    try {
      const res = await fetch('/api/gemini/ocr-soal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: scanImageBase64,
          targetTipe: scanTargetTipe
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memindai soal dengan Gemini Vision.');
      }

      if (!data.result || data.result.length === 0) {
        throw new Error('Tidak ada butir soal yang berhasil diekstrak dari gambar.');
      }

      setBulkQuestions(data.result);
      setBulkTargetPaket(selectedPaket);
      setBulkSourceLabel('Scan Foto');
      setShowAIModal(false);
      setShowBulkPreviewModal(true);
      setScanImageBase64('');
      setScanImageFileName('');
    } catch (err: any) {
      setScanError(err.message || 'Terjadi kesalahan saat memindai foto soal.');
    } finally {
      setIsScanningSoal(false);
    }
  };

  // --- HANDLER GENERATE DARI MODUL / PDF / RPP ---
  const handleModulFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setModulFileName(file.name);
    setModulFileMimeType(file.type || 'application/pdf');

    if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
      const textReader = new FileReader();
      textReader.onload = (ev) => {
        setModulText(ev.target?.result as string);
      };
      textReader.readAsText(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      setModulFileBase64(ev.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleExecuteGenerateModul = async () => {
    if (!modulFileBase64 && (!modulText || modulText.trim().length < 10)) {
      alert('Harap unggah file PDF modul / RPP atau tempelkan teks materi pelajaran terlebih dahulu!');
      return;
    }

    setIsGeneratingModul(true);
    setModulError('');

    try {
      const res = await fetch('/api/gemini/generate-modul', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64: modulFileBase64,
          fileMimeType: modulFileMimeType,
          textContent: modulText,
          jumlah: modulJumlah,
          tipe: modulTipe,
          tingkat: modulTingkat,
          instruksiTambahan: modulInstruksi,
          provider: modulProvider
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal membuat soal dari modul.');
      }

      if (!data.result || data.result.length === 0) {
        throw new Error('AI tidak mengembalikan butir soal yang valid.');
      }

      setBulkQuestions(data.result);
      setBulkTargetPaket(selectedPaket);
      setBulkSourceLabel('Modul / RPP');
      setShowAIModal(false);
      setShowBulkPreviewModal(true);
      setModulFileBase64('');
      setModulFileName('');
      setModulText('');
    } catch (err: any) {
      setModulError(err.message || 'Terjadi kesalahan saat membuat soal dari modul.');
    } finally {
      setIsGeneratingModul(false);
    }
  };

  const handleUpdateBulkQuestion = (index: number, field: string, value: any) => {
    setBulkQuestions(prev => {
      const updated = [...prev];
      const prevItem = updated[index];
      const nextItem = { ...prevItem, [field]: value };
      if (field === 'tipe') {
        const oldDefault = getDefaultBobotByTipe(prevItem?.tipe);
        const currBobot = parseBobot(prevItem?.skor_input ?? prevItem?.skor_maks, oldDefault);
        if (currBobot === oldDefault) {
          const newDefault = getDefaultBobotByTipe(value);
          nextItem.skor_maks = newDefault;
          nextItem.skor_input = formatBobot(newDefault);
        }
        if (value === 'Menjodohkan' && (!Array.isArray(nextItem.pasangan) || nextItem.pasangan.length === 0)) {
          nextItem.pasangan = [{ id: Math.random().toString(36).substring(2, 9), premis: '', respons: '' }];
          nextItem.pengecoh = nextItem.pengecoh || [];
          nextItem.kunci = 'OTOMATIS';
        } else if (value === 'Benar/Salah') {
          nextItem.opsi_a = 'Benar';
          nextItem.opsi_b = 'Salah';
          nextItem.kunci = normalizeBenarSalahKey(nextItem.kunci) || 'BENAR';
        }
      } else if (field === 'skor_input') {
        const cleanStr = sanitizeBobotInput(String(value ?? ''));
        nextItem.skor_input = cleanStr;
        nextItem.skor_maks = parseBobot(cleanStr, getDefaultBobotByTipe(nextItem.tipe));
      }
      updated[index] = nextItem;
      return updated;
    });
  };

  const handleToggleBulkOptionKey = (index: number, letter: string) => {
    setBulkQuestions(prev => {
      const updated = [...prev];
      const q = { ...updated[index] };
      if (q.tipe === 'PG Kompleks') {
        const currentKeys = String(q.kunci || '')
          .split(',')
          .map(s => s.trim().toUpperCase())
          .filter(s => ['A', 'B', 'C', 'D', 'E'].includes(s));
        const nextSet = new Set(currentKeys);
        if (nextSet.has(letter)) {
          if (nextSet.size > 1) nextSet.delete(letter);
        } else {
          nextSet.add(letter);
        }
        q.kunci = Array.from(nextSet).sort().join(', ');
      } else {
        q.kunci = letter;
      }
      updated[index] = q;
      return updated;
    });
  };

  const handleDeleteBulkQuestion = (index: number) => {
    if (bulkQuestions.length <= 1) {
      alert('Minimal harus ada 1 butir soal dalam daftar!');
      return;
    }
    if (!confirm(`Hapus soal No. ${index + 1}?`)) return;
    setBulkQuestions(prev => prev.filter((_, i) => i !== index));
  };

  const handleAddBlankBulkQuestion = () => {
    const defaultTipe = tipe || 'PG';
    const defaultBobot = getDefaultBobotByTipe(defaultTipe);
    setBulkQuestions(prev => [
      ...prev,
      {
        tempId: Math.random().toString(36).substring(7),
        tipe: defaultTipe,
        pertanyaan: '',
        opsi_a: defaultTipe === 'Benar/Salah' ? 'Benar' : '',
        opsi_b: defaultTipe === 'Benar/Salah' ? 'Salah' : '',
        opsi_c: '',
        opsi_d: '',
        opsi_e: '',
        pasangan: defaultTipe === 'Menjodohkan' ? [{ id: Math.random().toString(36).substring(2, 9), premis: '', respons: '' }] : [],
        pengecoh: [],
        kunci: defaultTipe === 'Menjodohkan' ? 'OTOMATIS' : defaultTipe === 'Benar/Salah' ? 'BENAR' : defaultTipe === 'Essay' ? '-' : 'A',
        skor_maks: defaultBobot,
        skor_input: formatBobot(defaultBobot)
      }
    ]);
  };

  const handleSaveBulkQuestions = async () => {
    if (!bulkTargetPaket) {
      alert('Silakan pilih Paket Soal tujuan terlebih dahulu di bagian atas modal!');
      return;
    }

    if (bulkQuestions.length === 0) {
      alert('Tidak ada soal untuk disimpan.');
      return;
    }

    // Validasi kelengkapan tiap butir soal (Soal, Opsi Jawaban, dan Kunci Jawaban)
    for (let i = 0; i < bulkQuestions.length; i++) {
      const q = bulkQuestions[i];
      const qTipe = q.tipe || 'PG';
      const pertanyaanTxt = String(q.pertanyaan ?? '').trim();

      if (!pertanyaanTxt) {
        alert(`Soal No. ${i + 1} belum memiliki teks pertanyaan!`);
        return;
      }

      if (q.skor_input !== undefined && !Number.isFinite(parseBobot(q.skor_input, NaN))) {
        alert(`Soal No. ${i + 1} memiliki Bobot Skor yang belum diisi atau tidak valid (contoh: 1 atau 2,5)!`);
        return;
      }

      if (qTipe === 'PG' || qTipe === 'PG Kompleks') {
        const optMap: Record<string, string> = {
          A: String(q.opsi_a ?? '').trim(),
          B: String(q.opsi_b ?? '').trim(),
          C: String(q.opsi_c ?? '').trim(),
          D: String(q.opsi_d ?? '').trim(),
          E: String(q.opsi_e ?? '').trim()
        };
        const filledOpts = Object.values(optMap).filter(Boolean);
        if (filledOpts.length < 2) {
          alert(`Soal No. ${i + 1} (${qTipe}) wajib memiliki minimal 2 opsi jawaban terisi (misal Opsi A dan Opsi B)!`);
          return;
        }

        const rawKey = String(q.kunci ?? '').trim().toUpperCase();
        if (!rawKey) {
          alert(`Soal No. ${i + 1} (${qTipe}) belum memiliki kunci jawaban!`);
          return;
        }

        if (qTipe === 'PG') {
          if (!['A', 'B', 'C', 'D', 'E'].includes(rawKey)) {
            alert(`Soal No. ${i + 1} (PG): Kunci jawaban harus berupa salah satu huruf A, B, C, D, atau E!`);
            return;
          }
          if (!optMap[rawKey]) {
            alert(`Soal No. ${i + 1} (PG): Kunci jawaban diset ke Opsi ${rawKey}, tetapi teks Opsi ${rawKey} masih kosong!`);
            return;
          }
        } else {
          const keys = rawKey.split(',').map(k => k.trim()).filter(Boolean);
          if (keys.length === 0 || keys.some(k => !['A', 'B', 'C', 'D', 'E'].includes(k))) {
            alert(`Soal No. ${i + 1} (PG Kompleks): Kunci jawaban harus berupa huruf A–E yang dipisahkan koma (contoh: A, C)!`);
            return;
          }
          const emptyKeyOpt = keys.find(k => !optMap[k]);
          if (emptyKeyOpt) {
            alert(`Soal No. ${i + 1} (PG Kompleks): Kunci mencantumkan Opsi ${emptyKeyOpt}, tetapi teks Opsi ${emptyKeyOpt} kosong!`);
            return;
          }
        }
      } else if (qTipe === 'Benar/Salah') {
        if (!normalizeBenarSalahKey(q.kunci)) {
          alert(`Soal No. ${i + 1} (Benar/Salah): Pilih kunci jawaban BENAR atau SALAH terlebih dahulu!`);
          return;
        }
      } else if (qTipe === 'Isian') {
        if (!String(q.kunci ?? '').trim()) {
          alert(`Soal No. ${i + 1} (Isian Singkat) belum memiliki kunci jawaban!`);
          return;
        }
      } else if (qTipe === 'Menjodohkan') {
        const pairs = Array.isArray(q.pasangan) ? q.pasangan : [];
        const validPairs = pairs.filter((p: any) => String(p?.premis ?? '').trim() && String(p?.respons ?? '').trim());
        if (validPairs.length === 0) {
          alert(`Soal No. ${i + 1} (Menjodohkan) wajib memiliki minimal 1 pasangan Premis dan Respons yang terisi lengkap!`);
          return;
        }
      }
    }

    setIsSavingBulk(true);
    try {
      const wrapHTML = (txt: any) => {
        if (txt === undefined || txt === null) return '';
        const str = String(txt).trim();
        if (!str) return '';
        if (/^<(p|div|ul|ol|h[1-6]|table|blockquote|img)(?=[\s>/])/i.test(str)) {
          return str;
        }
        const safe = str
          .replace(/&(?!(?:amp|lt|gt|quot|#39|nbsp);)/g, '&amp;')
          .replace(/<(?!(?:\/?(?:p|div|span|b|strong|i|em|u|s|sub|sup|br|ul|ol|li|h[1-6]|blockquote|code|pre|img)(?=[\s>/])))/gi, '&lt;')
          .replace(/\n/g, '<br/>');
        return `<p>${safe}</p>`;
      };

      const payloads = bulkQuestions.map(q => {
        const qTipe = q.tipe || 'PG';
        const qBobot = parseBobot(q.skor_input ?? q.skor_maks, getDefaultBobotByTipe(qTipe));

        if (qTipe === 'Menjodohkan') {
          const rawPairs = (Array.isArray(q.pasangan) ? q.pasangan : []).filter(
            (p: any) => String(p?.premis ?? '').trim() && String(p?.respons ?? '').trim()
          );
          const pairsWithIds = rawPairs.map((p: any) => ({
            id: p.id || Math.random().toString(36).substring(2, 9),
            premis: wrapHTML(p.premis),
            respons: wrapHTML(p.respons)
          }));
          const rawDistractors = Array.isArray(q.pengecoh) ? q.pengecoh : [];
          const distractorsWithIds = rawDistractors
            .map((d: any) => (typeof d === 'string' ? { id: Math.random().toString(36).substring(2, 9), text: d } : d))
            .filter((d: any) => String(d?.text ?? '').trim())
            .map((d: any) => ({
              id: d.id || Math.random().toString(36).substring(2, 9),
              text: wrapHTML(d.text)
            }));

          const premisList = pairsWithIds.map((p: any) => ({ id: p.id, text: p.premis }));
          const responsList = pairsWithIds
            .map((p: any) => ({ id: p.id, text: p.respons }))
            .concat(distractorsWithIds);
          const kunciMap = pairsWithIds.map((p: any) => ({ premisId: p.id, responsId: p.id }));

          return {
            tipe: 'Menjodohkan',
            pertanyaan: wrapHTML(q.pertanyaan),
            opsi_a: JSON.stringify(premisList),
            opsi_b: JSON.stringify(responsList),
            opsi_c: null,
            opsi_d: null,
            opsi_e: null,
            kunci: JSON.stringify(kunciMap),
            skor_maks: qBobot
          };
        }

        if (qTipe === 'Benar/Salah') {
          return {
            tipe: 'Benar/Salah',
            pertanyaan: wrapHTML(q.pertanyaan),
            opsi_a: '<p>Benar</p>',
            opsi_b: '<p>Salah</p>',
            opsi_c: null,
            opsi_d: null,
            opsi_e: null,
            kunci: normalizeBenarSalahKey(q.kunci) || 'BENAR',
            skor_maks: qBobot
          };
        }

        const isChoice = qTipe === 'PG' || qTipe === 'PG Kompleks';
        let finalKey = String(q.kunci ?? '').trim();
        if (qTipe === 'PG') {
          finalKey = finalKey.toUpperCase();
        } else if (qTipe === 'PG Kompleks') {
          finalKey = Array.from(
            new Set(
              finalKey
                .split(',')
                .map(k => k.trim().toUpperCase())
                .filter(k => ['A', 'B', 'C', 'D', 'E'].includes(k))
            )
          )
            .sort()
            .join(', ');
        } else if (qTipe === 'Essay' && !finalKey) {
          finalKey = '-';
        }

        return {
          tipe: qTipe,
          pertanyaan: wrapHTML(q.pertanyaan),
          opsi_a: isChoice && String(q.opsi_a ?? '').trim() ? wrapHTML(q.opsi_a) : null,
          opsi_b: isChoice && String(q.opsi_b ?? '').trim() ? wrapHTML(q.opsi_b) : null,
          opsi_c: isChoice && String(q.opsi_c ?? '').trim() ? wrapHTML(q.opsi_c) : null,
          opsi_d: isChoice && String(q.opsi_d ?? '').trim() ? wrapHTML(q.opsi_d) : null,
          opsi_e: isChoice && String(q.opsi_e ?? '').trim() ? wrapHTML(q.opsi_e) : null,
          kunci: finalKey,
          skor_maks: qBobot
        };
      });

      // Insert ke tabel soal (dengan dukungan fallback otomatis Benar/Salah)
      const { data: insertedSoal, error: errInsert } = await insertSoalRows(payloads);

      if (errInsert || !insertedSoal) throw errInsert;

      // Hubungkan ke paket_soal
      const relPayloads = insertedSoal.map(s => ({
        paket_id: bulkTargetPaket,
        soal_id: s.id
      }));

      const { error: errRel } = await supabase.from('paket_soal').upsert(relPayloads, { onConflict: 'paket_id,soal_id' });
      if (errRel) throw errRel;

      const namaPaket = paketList.find(p => p.id === bulkTargetPaket)?.nama_paket || 'Paket Ujian';
      setLastSavedInfo({ count: insertedSoal.length, paketId: bulkTargetPaket, namaPaket });
      alert(`🎉 Berhasil! Sebanyak ${insertedSoal.length} soal lengkap dengan opsi dan kunci jawaban berhasil disimpan ke "${namaPaket}"!`);

      setShowBulkPreviewModal(false);
      setBulkQuestions([]);
      setSelectedPaket(bulkTargetPaket);
    } catch (err: any) {
      console.error(err);
      alert('Gagal menyimpan soal massal: ' + (err.message || 'Terjadi kesalahan database.'));
    }
    setIsSavingBulk(false);
  };

  return (
    <div className="bg-white p-6 md:p-8 rounded-lg shadow-sm border-t-4 border-indigo-600 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-2">
          <PlusCircle className="text-indigo-600 w-8 h-8" />
          <h2 className="text-2xl font-bold text-slate-800">Tambah Soal Canggih</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button 
            type="button"
            onClick={() => { setAiActiveTab('prompt'); setShowAIModal(true); }}
            className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs md:text-sm font-bold shadow-md shadow-indigo-500/25 transition-all hover:scale-105 active:scale-95"
            title="Buat Soal Otomatis Berdasarkan Topik"
          >
            <Sparkles size={16} className="text-amber-300" /> Buat Soal AI
          </button>

          <button 
            type="button"
            onClick={() => { setAiActiveTab('scan'); setShowAIModal(true); }}
            className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white rounded-lg text-xs md:text-sm font-bold shadow-md shadow-blue-500/25 transition-all hover:scale-105 active:scale-95"
            title="Scan Foto Halaman Buku / Naskah Kertas Soal (Gemini Vision)"
          >
            <Camera size={16} /> Scan Foto Soal
          </button>

          <button 
            type="button"
            onClick={() => { setAiActiveTab('modul'); setShowAIModal(true); }}
            className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-lg text-xs md:text-sm font-bold shadow-md shadow-emerald-500/25 transition-all hover:scale-105 active:scale-95"
            title="Generate Soal dari Modul / PDF / RPP"
          >
            <FileText size={16} /> Dari Modul / RPP
          </button>
          
          <button 
            type="button"
            onClick={downloadTemplateExcel}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs md:text-sm font-bold transition-colors"
            title="Unduh Format Template Excel Lengkap (PG, PG Kompleks, Isian, Essay, Menjodohkan)"
          >
            <Download size={15} /> Template Excel
          </button>
          
          <label
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-xs md:text-sm font-bold transition-colors cursor-pointer"
            title="Impor Soal dari File Excel (.xlsx, .xls, .csv) ke Preview"
          >
            <FileSpreadsheet size={15} /> Upload Excel
            <input 
              type="file" 
              accept=".xlsx, .xls, .csv" 
              className="hidden" 
              onChange={handleUploadExcel} 
            />
          </label>
        </div>
      </div>

      {lastSavedInfo && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="text-emerald-600 shrink-0" size={22} />
            <div className="text-sm text-emerald-900">
              <span className="font-extrabold">{lastSavedInfo.count} butir soal</span> berhasil disimpan ke paket{' '}
              <span className="font-extrabold">&ldquo;{lastSavedInfo.namaPaket}&rdquo;</span> lengkap dengan opsi dan kunci jawaban.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`/admin/soal?paket=${encodeURIComponent(lastSavedInfo.paketId)}`}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors"
            >
              Lihat di Kelola Soal →
            </a>
            <button
              type="button"
              onClick={() => setLastSavedInfo(null)}
              className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors"
              title="Tutup info"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label className="block font-bold text-sm mb-2 text-slate-700">Pilih Paket Soal <span className="text-rose-500">*</span></label>
          <select 
            value={selectedPaket} onChange={e=>setSelectedPaket(e.target.value)} 
            className="w-full border-2 p-3 rounded-lg bg-amber-50 focus:ring-indigo-500 focus:border-indigo-500 font-bold outline-none border-amber-200"
          >
            <option value="">- Wajib Pilih Paket -</option>
            {paketList.map(p => <option key={p.id} value={p.id}>{p.nama_paket}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-bold text-sm mb-2 text-slate-700">Tipe Soal <span className="text-rose-500">*</span></label>
          <select 
            value={tipe}
            onChange={e => {
              const nextTipe = e.target.value;
              setTipe(nextTipe);
              setSkorInput(formatBobot(getDefaultBobotByTipe(nextTipe)));
              if (nextTipe === 'Benar/Salah' && !normalizeBenarSalahKey(kunci)) {
                setKunci('BENAR');
              }
            }}
            className="w-full border-2 p-3 rounded-lg bg-slate-50 focus:ring-indigo-500 focus:border-indigo-500 font-bold outline-none"
          >
            <option value="PG">Pilihan Ganda (PG)</option>
            <option value="PG Kompleks">PG Kompleks (Banyak Jawaban)</option>
            <option value="Benar/Salah">Benar / Salah</option>
            <option value="Menjodohkan">Menjodohkan (Tarik Garis)</option>
            <option value="Isian">Isian Singkat</option>
            <option value="Essay">Essay / Uraian</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block font-bold text-sm mb-2 text-slate-700">
          Pertanyaan <span className="text-rose-500">*</span> 
          <span className="text-xs font-normal text-slate-400 ml-2">(Bisa insert rumus KaTeX & Gambar WebP)</span>
        </label>
        <div className="bg-white rounded-lg border-2 overflow-hidden border-slate-200 focus-within:border-indigo-500 transition-colors">
          <ReactQuill 
            key={`pertanyaan-${editorKey}`}
            theme="snow" 
            value={pertanyaan} 
            onChange={setPertanyaan} 
            modules={modules}
            formats={formats}
            className="min-h-[150px]"
          />
        </div>
      </div>

      {/* Editor Khusus Pilihan Ganda */}
      {(tipe === 'PG' || tipe === 'PG Kompleks') && (
        <div className="bg-indigo-50/50 p-5 rounded-xl border border-indigo-100 space-y-6">
          <p className="text-sm text-indigo-800 font-black flex items-center gap-2"><PlusCircle size={16}/> PILIHAN JAWABAN</p>
          {['A', 'B', 'C', 'D'].map(opt => (
            <div key={opt} className="flex flex-col gap-2">
              <b className="text-lg w-full text-indigo-700">Opsi {opt}.</b>
              <div className="bg-white rounded-lg border border-slate-200">
                <ReactQuill 
                  key={`opsi-${opt}-${editorKey}`}
                  theme="snow" 
                  value={(opsi as any)[opt]} 
                  onChange={(val) => setOpsi(prev => ({ ...prev, [opt]: val }))} 
                  modules={modules}
                  formats={formats}
                />
              </div>
            </div>
          ))}
          <div className="flex flex-col gap-2 pt-4 border-t border-indigo-200">
            <b className="text-lg w-full text-slate-500">Opsi E. <span className="text-sm font-normal">(Opsional)</span></b>
            <div className="bg-white rounded-lg border border-slate-200">
              <ReactQuill 
                key={`opsi-E-${editorKey}`}
                theme="snow" 
                value={opsi.E} 
                onChange={(val) => setOpsi(prev => ({ ...prev, E: val }))} 
                modules={modules}
                formats={formats}
              />
            </div>
          </div>
        </div>
      )}

      {/* Pilihan Kunci Khusus Benar / Salah */}
      {tipe === 'Benar/Salah' && (
        <div className="bg-teal-50/60 p-5 rounded-xl border border-teal-200 space-y-4">
          <p className="text-sm text-teal-900 font-black flex items-center gap-2">
            <CheckCircle2 size={18} className="text-teal-600" /> PILIH KUNCI JAWABAN (BENAR / SALAH)
          </p>
          <p className="text-xs text-slate-600">
            Siswa akan disajikan pilihan <b>Benar</b> dan <b>Salah</b> untuk pernyataan di atas. Klik jawaban yang tepat sebagai kunci:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setKunci('BENAR')}
              className={`p-4 rounded-xl border-2 font-black text-base flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                normalizeBenarSalahKey(kunci) === 'BENAR'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-600/25 scale-[1.01]'
                  : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
              }`}
            >
              <CheckCircle2 size={22} /> BENAR
            </button>
            <button
              type="button"
              onClick={() => setKunci('SALAH')}
              className={`p-4 rounded-xl border-2 font-black text-base flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                normalizeBenarSalahKey(kunci) === 'SALAH'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-lg shadow-rose-600/25 scale-[1.01]'
                  : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
              }`}
            >
              <XCircle size={22} /> SALAH
            </button>
          </div>
        </div>
      )}

      {/* Editor Khusus Menjodohkan */}
      {tipe === 'Menjodohkan' && (
        <div className="bg-amber-50 p-5 rounded-xl border border-amber-200 space-y-6">
          <p className="text-sm text-amber-800 font-black flex items-center gap-2"><Link2 size={16}/> PASANGAN MENJODOHKAN</p>
          
          <div className="space-y-4">
            {jodohkanPairs.map((pair, idx) => (
              <div key={pair.id} className="flex flex-col md:flex-row gap-4 items-start bg-white p-4 rounded-lg shadow-sm border border-amber-100">
                <div className="flex-1 w-full space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Premis (Kiri)</label>
                  <ReactQuill theme="snow" value={pair.premis} onChange={(v) => {
                    const newPairs = [...jodohkanPairs];
                    newPairs[idx].premis = v;
                    setJodohkanPairs(newPairs);
                  }} modules={modules} formats={formats} />
                </div>
                <div className="flex items-center self-stretch justify-center md:pt-8 text-amber-300">
                  <Link2 size={24} />
                </div>
                <div className="flex-1 w-full space-y-2">
                  <label className="text-xs font-bold text-emerald-600 uppercase tracking-wider">Respons Benar (Kanan)</label>
                  <ReactQuill theme="snow" value={pair.respons} onChange={(v) => {
                    const newPairs = [...jodohkanPairs];
                    newPairs[idx].respons = v;
                    setJodohkanPairs(newPairs);
                  }} modules={modules} formats={formats} />
                </div>
                {jodohkanPairs.length > 1 && (
                  <button 
                    onClick={() => setJodohkanPairs(jodohkanPairs.filter(p => p.id !== pair.id))}
                    className="mt-8 text-rose-400 hover:text-rose-600 p-2 bg-rose-50 rounded-lg transition-colors"
                    title="Hapus Pasangan"
                  >
                    <Trash2 size={20} />
                  </button>
                )}
              </div>
            ))}
          </div>
          
          <button 
            onClick={() => setJodohkanPairs([...jodohkanPairs, { id: Math.random().toString(36).substring(7), premis: '', respons: '' }])}
            className="flex items-center gap-2 text-sm font-bold text-amber-700 bg-amber-100 hover:bg-amber-200 px-4 py-2 rounded-lg transition-colors"
          >
            <Plus size={16} /> Tambah Pasangan
          </button>

          {/* Pengecoh */}
          <div className="pt-6 border-t border-amber-200">
            <p className="text-sm text-slate-700 font-bold mb-4">Jawaban Pengecoh (Hanya tampil di Kanan, tidak punya pasangan Kiri)</p>
            <div className="space-y-4">
              {jodohkanPengecoh.map((p, idx) => (
                <div key={p.id} className="flex flex-col md:flex-row gap-4 items-start bg-slate-50 p-4 rounded-lg border border-slate-200">
                  <div className="flex-1 w-full space-y-2">
                    <ReactQuill theme="snow" value={p.text} onChange={(v) => {
                      const newPengecoh = [...jodohkanPengecoh];
                      newPengecoh[idx].text = v;
                      setJodohkanPengecoh(newPengecoh);
                    }} modules={modules} formats={formats} />
                  </div>
                  <button 
                    onClick={() => setJodohkanPengecoh(jodohkanPengecoh.filter(item => item.id !== p.id))}
                    className="text-rose-400 hover:text-rose-600 p-2 bg-rose-50 rounded-lg transition-colors"
                  >
                    <Trash2 size={20} />
                  </button>
                </div>
              ))}
            </div>
            <button 
              onClick={() => setJodohkanPengecoh([...jodohkanPengecoh, { id: Math.random().toString(36).substring(7), text: '' }])}
              className="mt-4 flex items-center gap-2 text-sm font-bold text-slate-600 bg-slate-200 hover:bg-slate-300 px-4 py-2 rounded-lg transition-colors"
            >
              <Plus size={16} /> Tambah Pengecoh
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t">
        <div>
          {tipe !== 'Menjodohkan' && tipe !== 'Benar/Salah' && (
            <>
              <label className="block font-bold text-sm mb-2 text-slate-700">Kunci Jawaban <span className="text-rose-500">*</span></label>
              <input 
                type="text" 
                value={kunci} onChange={e=>setKunci(e.target.value)}
                className="w-full border-2 p-3 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 outline-none uppercase font-bold text-lg" 
                placeholder="Contoh: A, B, atau Teks Isian" 
              />
            </>
          )}
          {tipe === 'Benar/Salah' && (
            <div className={`p-4 rounded-lg border text-sm font-extrabold flex items-center gap-2 ${
              normalizeBenarSalahKey(kunci) === 'SALAH'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}>
              {normalizeBenarSalahKey(kunci) === 'SALAH' ? <XCircle size={18} /> : <CheckCircle2 size={18} />}
              Kunci Jawaban Terpilih: {normalizeBenarSalahKey(kunci) || 'BENAR'}
            </div>
          )}
          {tipe === 'Menjodohkan' && (
             <div className="bg-emerald-50 text-emerald-700 p-4 rounded-lg border border-emerald-200 text-sm font-bold">
               Kunci jawaban otomatis dibuat berdasarkan pasangan Kiri & Kanan di atas.
             </div>
          )}
        </div>
        <div>
          <label className="block font-bold text-sm mb-2 text-slate-700">
            Skor Maksimal (Bobot) <span className="text-xs font-normal text-slate-400">(Bisa desimal pakai koma, misal 2,5)</span>
          </label>
          <input 
            type="text"
            inputMode="decimal"
            value={skorInput}
            onChange={e => setSkorInput(sanitizeBobotInput(e.target.value))}
            placeholder="Contoh: 1 atau 2,5"
            className="w-full border-2 p-3 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 outline-none font-black text-indigo-800 text-lg" 
          />
        </div>
      </div>

      <button 
        onClick={simpanSoal}
        className="w-full bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white font-black py-4 rounded-xl shadow-xl shadow-indigo-600/30 text-lg flex justify-center items-center gap-2 transition-transform active:scale-95"
      >
        <Save size={24} /> SIMPAN SOAL
      </button>
      
      {/* AI Modal (Multi-Tab: Prompt, Scan Foto Soal, Modul/RPP) */}
      {showAIModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 md:p-6 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl p-5 md:p-7 border-t-4 border-indigo-600 my-auto">
            {/* Modal Header */}
            <div className="flex justify-between items-center mb-5 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/25">
                  <Sparkles size={20} className="text-amber-300" />
                </div>
                <div>
                  <h3 className="text-lg md:text-xl font-black text-slate-800">
                    Asisten AI Pembuat Soal
                  </h3>
                  <p className="text-xs text-slate-400">
                    Pilih metode pembuatan soal otomatis yang Anda inginkan
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setShowAIModal(false)} 
                className="text-slate-400 hover:text-red-500 p-2 hover:bg-slate-100 rounded-xl transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Navigasi Tab */}
            <div className="grid grid-cols-3 gap-2 p-1.5 bg-slate-100/80 rounded-xl mb-5 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setAiActiveTab('prompt')}
                className={clsx(
                  "py-2.5 px-2 rounded-lg transition-all flex items-center justify-center gap-1.5 text-center",
                  aiActiveTab === 'prompt'
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                )}
              >
                <Sparkles size={14} className={aiActiveTab === 'prompt' ? "text-amber-500" : ""} />
                <span>Tulis Topik</span>
              </button>

              <button
                type="button"
                onClick={() => setAiActiveTab('scan')}
                className={clsx(
                  "py-2.5 px-2 rounded-lg transition-all flex items-center justify-center gap-1.5 text-center",
                  aiActiveTab === 'scan'
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                )}
              >
                <Camera size={14} className={aiActiveTab === 'scan' ? "text-indigo-600" : ""} />
                <span>📷 Scan Foto Buku</span>
              </button>

              <button
                type="button"
                onClick={() => setAiActiveTab('modul')}
                className={clsx(
                  "py-2.5 px-2 rounded-lg transition-all flex items-center justify-center gap-1.5 text-center",
                  aiActiveTab === 'modul'
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                )}
              >
                <FileText size={14} className={aiActiveTab === 'modul' ? "text-emerald-600" : ""} />
                <span>📄 Modul / PDF / RPP</span>
              </button>
            </div>

            {/* TAB 1: TULIS TOPIK / PROMPT */}
            {aiActiveTab === 'prompt' && (
              <div className="space-y-4">
                {/* Pilihan Mesin AI */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                    <span>Pilih Mesin AI:</span>
                    <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100/70 px-2 py-0.5 rounded-full border border-indigo-200">
                      {aiProvider === 'auto' ? '⚡ Groq + Gemini' : aiProvider === 'groq' ? '🚀 Groq AI' : '🌟 Google Gemini'}
                    </span>
                  </label>
                  <select
                    value={aiProvider}
                    onChange={(e) => setAiProvider(e.target.value as any)}
                    disabled={isAILoading}
                    className="w-full border-2 border-indigo-200 rounded-xl p-2.5 font-bold text-xs bg-indigo-50/70 text-indigo-950 focus:border-indigo-500 outline-none transition-all"
                  >
                    <option value="auto">⚡ Otomatis (Rekomendasi: Groq Kilat + Cadangan Gemini)</option>
                    <option value="groq">🚀 Groq AI (Super Cepat ~1-2 Detik)</option>
                    <option value="gemini">🌟 Google Gemini (Akurat & Luas)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      Tipe Soal:
                    </label>
                    <select
                      value={tipe}
                      onChange={(e) => {
                        const nextTipe = e.target.value;
                        setTipe(nextTipe);
                        setSkorInput(formatBobot(getDefaultBobotByTipe(nextTipe)));
                      }}
                      disabled={isAILoading}
                      className="w-full border-2 border-slate-200 rounded-xl p-2.5 font-bold text-xs bg-white text-slate-800 focus:border-indigo-500 outline-none transition-all"
                    >
                      <option value="PG">Pilihan Ganda (PG)</option>
                      <option value="PG Kompleks">PG Kompleks</option>
                      <option value="Benar/Salah">Benar / Salah</option>
                      <option value="Isian">Isian Singkat</option>
                      <option value="Essay">Essay / Uraian</option>
                      <option value="Menjodohkan">Menjodohkan</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      Jumlah Soal:
                    </label>
                    <select
                      value={aiJumlah}
                      onChange={(e) => setAiJumlah(Number(e.target.value))}
                      disabled={isAILoading}
                      className="w-full border-2 border-slate-200 rounded-xl p-2.5 font-bold text-xs bg-white text-slate-800 focus:border-indigo-500 outline-none transition-all"
                    >
                      <option value={1}>1 Soal (Langsung ke Form)</option>
                      <option value={5}>5 Soal (Mode Massal + Preview)</option>
                      <option value={10}>10 Soal (Mode Massal + Preview)</option>
                      <option value={15}>15 Soal (Mode Massal + Preview)</option>
                      <option value={20}>20 Soal (Mode Massal + Preview)</option>
                    </select>
                  </div>
                </div>

                {aiJumlah > 1 ? (
                  <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs text-indigo-800 leading-relaxed">
                    <span className="font-bold">✨ Mode Massal Aktif:</span> AI akan membuat <strong>{aiJumlah} butir soal</strong> sekaligus. Anda dapat meninjau, mengedit pertanyaan & pilihan jawaban, menambah atau menghapus nomor sebelum disimpan ke Paket Soal.
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    {tipe === 'PG' || tipe === 'PG Kompleks' 
                      ? '✨ AI akan otomatis mengisi teks pertanyaan, opsi jawaban A, B, C, D, dan kunci jawaban.'
                      : tipe === 'Benar/Salah'
                      ? '✨ AI akan menyusun pernyataan soal dan menentukan kunci jawaban Benar atau Salah.'
                      : tipe === 'Essay' || tipe === 'Isian'
                      ? '✨ AI akan mengisi teks pertanyaan dan kunci/panduan indikator jawaban.'
                      : '✨ AI akan mengisi premis, respons yang benar, dan pengecoh.'
                    }
                  </p>
                )}

                <textarea
                  className="w-full border-2 border-slate-200 rounded-xl p-3.5 focus:border-indigo-500 outline-none resize-none font-medium text-xs md:text-sm"
                  rows={4}
                  placeholder={
                    aiJumlah > 1 
                      ? `Contoh: Buatkan ${aiJumlah} soal pilihan ganda tentang Hukum Newton untuk kelas 10 SMA, tingkat kesulitan sedang hingga HOTS.` 
                      : "Contoh: Buatkan 1 soal HOTS tentang fotosintesis untuk anak SMA, lengkap dengan pengecoh yang mengecoh."
                  }
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  disabled={isAILoading}
                />

                <div className="flex justify-end gap-2.5 pt-2">
                  <button 
                    type="button"
                    onClick={() => setShowAIModal(false)}
                    className="px-4 py-2.5 font-bold text-xs text-slate-500 hover:bg-slate-100 rounded-xl transition-colors"
                    disabled={isAILoading}
                  >
                    Batal
                  </button>
                  <button 
                    type="button"
                    onClick={handleGenerateAI}
                    disabled={isAILoading || !aiPrompt}
                    className="px-6 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50 transition-all active:scale-95"
                  >
                    {isAILoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                        <span>Menenun Soal AI...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} className="text-amber-300" />
                        <span>{aiJumlah > 1 ? `Generate ${aiJumlah} Soal` : 'Generate Sekarang'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: SCAN FOTO SOAL DARI BUKU / LEMBAR KERTAS (GEMINI VISION) */}
            {aiActiveTab === 'scan' && (
              <div className="space-y-4">
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/80 p-3.5 rounded-xl text-xs text-blue-900 leading-relaxed">
                  <span className="font-extrabold flex items-center gap-1.5 text-blue-800 text-sm mb-1">
                    <Camera size={16} className="text-blue-600" />
                    Pindai Naskah Soal Fisik dengan Google Gemini Vision
                  </span>
                  Foto halaman buku paket, naskah cetak, atau lembar ujian Anda. AI Gemini akan membaca teks pertanyaan, opsi A–E, rumus matematika, dan mendeteksi kunci jawaban yang tertera di naskah.
                </div>

                {/* Upload / Kamera */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Foto Halaman Buku / Naskah Kertas Soal
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    id="scan-soal-file-input"
                    onChange={handleScanImageUpload}
                    className="hidden"
                  />

                  {!scanImageBase64 ? (
                    <label
                      htmlFor="scan-soal-file-input"
                      className="border-2 border-dashed border-indigo-200 hover:border-indigo-500 bg-indigo-50/20 hover:bg-indigo-50/50 rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 group"
                    >
                      <div className="w-12 h-12 rounded-xl bg-indigo-100 group-hover:scale-110 text-indigo-600 flex items-center justify-center transition-all shadow-sm">
                        <Camera size={24} />
                      </div>
                      <span className="font-extrabold text-xs md:text-sm text-indigo-700 block">
                        Klik untuk Buka Kamera atau Pilih Foto Naskah Soal
                      </span>
                      <span className="text-[11px] text-slate-400 block">
                        Mendukung foto JPG, PNG, WEBP dari kamera HP / scan dokumen (maks. 10MB)
                      </span>
                    </label>
                  ) : (
                    <div className="border border-indigo-100 bg-slate-50 rounded-xl p-3 flex items-center gap-3">
                      <div className="w-20 h-16 bg-slate-200 rounded-lg overflow-hidden shrink-0 shadow-sm">
                        <img src={scanImageBase64} alt="Preview Soal" className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 text-emerald-600 font-bold text-xs">
                          <CheckCircle2 size={14} /> Foto Siap Dipindai
                        </div>
                        <p className="text-xs text-slate-600 font-medium truncate mt-0.5">
                          {scanImageFileName || 'Foto Soal Buku'}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <label
                          htmlFor="scan-soal-file-input"
                          className="cursor-pointer text-xs bg-white border border-slate-200 hover:bg-slate-100 font-bold px-2.5 py-1.5 rounded-lg text-slate-700 transition-all flex items-center gap-1"
                        >
                          <RefreshCw size={12} /> Ganti
                        </label>
                        <button
                          type="button"
                          onClick={() => { setScanImageBase64(''); setScanImageFileName(''); }}
                          className="text-xs bg-red-50 hover:bg-red-100 text-red-600 font-bold px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      Target Paket Soal:
                    </label>
                    <select
                      value={selectedPaket}
                      onChange={(e) => setSelectedPaket(e.target.value)}
                      className="w-full border-2 border-slate-200 rounded-xl p-2.5 font-bold text-xs bg-white text-slate-700 focus:border-indigo-500 outline-none"
                    >
                      <option value="">- Wajib Pilih Paket -</option>
                      {paketList.map(p => (
                        <option key={p.id} value={p.id}>{p.nama_paket}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      Tipe Soal di Kertas:
                    </label>
                    <select
                      value={scanTargetTipe}
                      onChange={(e) => setScanTargetTipe(e.target.value as any)}
                      className="w-full border-2 border-slate-200 rounded-xl p-2.5 font-bold text-xs bg-white text-slate-700 focus:border-indigo-500 outline-none"
                    >
                      <option value="auto">Otomatis Deteksi dari Gambar</option>
                      <option value="PG">Pilihan Ganda (PG)</option>
                      <option value="Benar/Salah">Benar / Salah</option>
                      <option value="Essay">Essay / Uraian</option>
                      <option value="Isian">Isian Singkat</option>
                    </select>
                  </div>
                </div>

                {scanError && (
                  <div className="bg-red-50 border-l-4 border-red-500 p-3 rounded-r-xl flex items-start gap-2.5 text-red-700 text-xs">
                    <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Gagal Memindai Soal:</span> {scanError}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAIModal(false)}
                    className="px-4 py-2.5 font-bold text-xs text-slate-500 hover:bg-slate-100 rounded-xl transition-colors"
                    disabled={isScanningSoal}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteScanSoal}
                    disabled={isScanningSoal || !scanImageBase64}
                    className="px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50 transition-all active:scale-95"
                  >
                    {isScanningSoal ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                        <span>Gemini Vision Membaca Soal...</span>
                      </>
                    ) : (
                      <>
                        <Camera size={16} />
                        <span>Pindai & Ekstrak ke Preview</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: GENERATE DARI MODUL / PDF / RPP */}
            {aiActiveTab === 'modul' && (
              <div className="space-y-4">
                <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200/80 p-3.5 rounded-xl text-xs text-emerald-900 leading-relaxed">
                  <span className="font-extrabold flex items-center gap-1.5 text-emerald-800 text-sm mb-1">
                    <FileText size={16} className="text-emerald-600" />
                    Generate Soal dari Modul Ajar / PDF / Dokumen RPP
                  </span>
                  Unggah file modul pelajaran (PDF/TXT) atau tempelkan teks materi ajar. AI akan menganalisis capaian pembelajaran dan merumuskan butir-butir soal yang berkualitas dan relevan.
                </div>

                {/* Input File & Teks Materi */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                      Upload Dokumen Modul (PDF / TXT / Gambar)
                    </label>
                    {modulFileName && (
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md">
                        {modulFileName}
                      </span>
                    )}
                  </div>

                  <input
                    type="file"
                    accept=".pdf,.txt,image/*"
                    id="modul-file-input"
                    onChange={handleModulFileUpload}
                    className="hidden"
                  />

                  <div className="flex gap-2">
                    <label
                      htmlFor="modul-file-input"
                      className="cursor-pointer border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/30 hover:bg-emerald-50/60 rounded-xl px-4 py-3 flex-1 flex items-center justify-center gap-2 text-xs font-bold text-emerald-800 transition-all"
                    >
                      <Upload size={16} />
                      {modulFileName ? `Ganti File (${modulFileName})` : 'Pilih File PDF Modul / RPP'}
                    </label>
                    {modulFileName && (
                      <button
                        type="button"
                        onClick={() => { setModulFileBase64(''); setModulFileName(''); }}
                        className="p-3 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-all"
                        title="Hapus File"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    Atau Tempelkan Teks RPP / Modul Ajar di Sini:
                  </label>
                  <textarea
                    rows={3}
                    value={modulText}
                    onChange={(e) => setModulText(e.target.value)}
                    placeholder="Contoh: Salin teks ringkasan materi, capaian pembelajaran (CP), atau butir bahasan dari Word / Google Docs ke sini..."
                    className="w-full border-2 border-slate-200 rounded-xl p-3 text-xs font-medium focus:border-indigo-500 outline-none resize-none bg-slate-50/50"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Jumlah Soal:
                    </label>
                    <select
                      value={modulJumlah}
                      onChange={(e) => setModulJumlah(Number(e.target.value))}
                      className="w-full border-2 border-slate-200 rounded-lg p-2 font-bold text-xs bg-white text-slate-700 outline-none focus:border-indigo-500"
                    >
                      <option value={3}>3 Soal</option>
                      <option value={5}>5 Soal</option>
                      <option value={10}>10 Soal</option>
                      <option value={15}>15 Soal</option>
                      <option value={20}>20 Soal</option>
                      <option value={30}>30 Soal</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Format Soal:
                    </label>
                    <select
                      value={modulTipe}
                      onChange={(e) => setModulTipe(e.target.value)}
                      className="w-full border-2 border-slate-200 rounded-lg p-2 font-bold text-xs bg-white text-slate-700 outline-none focus:border-indigo-500"
                    >
                      <option value="PG">Pilihan Ganda (PG)</option>
                      <option value="Benar/Salah">Benar / Salah</option>
                      <option value="HOTS">Analisis / HOTS</option>
                      <option value="Campuran">Campuran (PG + Esai)</option>
                      <option value="Essay">Essay / Uraian</option>
                      <option value="Isian">Isian Singkat</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Tingkat Kesukaran:
                    </label>
                    <select
                      value={modulTingkat}
                      onChange={(e) => setModulTingkat(e.target.value)}
                      className="w-full border-2 border-slate-200 rounded-lg p-2 font-bold text-xs bg-white text-slate-700 outline-none focus:border-indigo-500"
                    >
                      <option value="proporsional">Proporsional</option>
                      <option value="standar">Standar Ujian</option>
                      <option value="hots">Khusus HOTS</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      Mesin AI:
                    </label>
                    <select
                      value={modulProvider}
                      onChange={(e) => setModulProvider(e.target.value as any)}
                      className="w-full border-2 border-slate-200 rounded-lg p-2 font-bold text-xs bg-white text-slate-700 outline-none focus:border-indigo-500"
                    >
                      <option value="auto">⚡ Otomatis</option>
                      <option value="gemini">🌟 Google Gemini (PDF)</option>
                      <option value="groq">🚀 Groq Llama 3.3</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                    Catatan Khusus Guru (Opsional):
                  </label>
                  <input
                    type="text"
                    value={modulInstruksi}
                    onChange={(e) => setModulInstruksi(e.target.value)}
                    placeholder="Misal: Berikan stimulus kasus nyata dan fokus pada Bab 2..."
                    className="w-full border-2 border-slate-200 rounded-xl p-2.5 text-xs font-medium focus:border-indigo-500 outline-none bg-white"
                  />
                </div>

                {modulError && (
                  <div className="bg-red-50 border-l-4 border-red-500 p-3 rounded-r-xl flex items-start gap-2.5 text-red-700 text-xs">
                    <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Gagal Generate Modul:</span> {modulError}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAIModal(false)}
                    className="px-4 py-2.5 font-bold text-xs text-slate-500 hover:bg-slate-100 rounded-xl transition-colors"
                    disabled={isGeneratingModul}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteGenerateModul}
                    disabled={isGeneratingModul || (!modulFileBase64 && !modulText)}
                    className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50 transition-all active:scale-95"
                  >
                    {isGeneratingModul ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                        <span>AI Merumuskan Soal dari Modul...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} className="text-amber-300" />
                        <span>Generate {modulJumlah} Soal dari Modul</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BULK PREVIEW & EDIT MODAL */}
      {showBulkPreviewModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md z-50 flex items-center justify-center p-3 md:p-6 overflow-hidden">
          <div className="bg-white w-full max-w-5xl h-[92vh] rounded-2xl shadow-2xl flex flex-col border border-slate-200 overflow-hidden">
            {/* Header */}
            <div className="p-4 md:px-6 md:py-4 bg-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className={clsx(
                  "w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 border",
                  bulkSourceLabel === 'Impor Excel'
                    ? "bg-emerald-600/85 border-emerald-400/40"
                    : "bg-indigo-600/80 border-indigo-400/30"
                )}>
                  {bulkSourceLabel === 'Impor Excel' ? (
                    <FileSpreadsheet size={20} className="text-emerald-100" />
                  ) : (
                    <Sparkles size={20} className="text-amber-300" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg md:text-xl font-black text-white">
                      {bulkSourceLabel === 'Impor Excel'
                        ? 'Preview & Edit Impor Soal Excel'
                        : `Preview & Edit Soal (${bulkSourceLabel})`}
                    </h3>
                    <span className="bg-indigo-500/30 text-indigo-200 text-xs px-2.5 py-0.5 rounded-full font-bold border border-indigo-400/30">
                      {bulkQuestions.length} Butir Soal
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Periksa kelengkapan teks soal, opsi jawaban, dan kunci jawaban sebelum disimpan ke Paket Ujian.
                  </p>
                </div>
              </div>

              {/* Paket Selector & Close */}
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 bg-slate-800/90 px-3 py-1.5 rounded-xl border border-slate-700">
                  <span className="text-xs text-slate-300 font-bold whitespace-nowrap">Paket Tujuan:</span>
                  <select
                    value={bulkTargetPaket}
                    onChange={(e) => setBulkTargetPaket(e.target.value)}
                    className="bg-slate-900 text-white text-xs font-bold rounded-lg px-2 py-1 border border-slate-600 outline-none max-w-[180px] truncate"
                  >
                    <option value="">- Wajib Pilih Paket -</option>
                    {paketList.map(p => (
                      <option key={p.id} value={p.id}>{p.nama_paket}</option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={() => {
                    if (confirm('Tutup preview? Perubahan soal yang belum disimpan akan hilang.')) {
                      setShowBulkPreviewModal(false);
                    }
                  }}
                  className="text-slate-400 hover:text-white p-2 hover:bg-slate-800 rounded-lg transition-colors"
                  title="Tutup"
                >
                  <X size={22} />
                </button>
              </div>
            </div>

            {/* Scrollable Questions List */}
            <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-slate-50/50 space-y-6">
              {bulkQuestions.map((q, idx) => {
                const qTipe = q.tipe || 'PG';
                const isChoiceTipe = qTipe === 'PG' || qTipe === 'PG Kompleks';
                const keyLetters = isChoiceTipe
                  ? String(q.kunci || '')
                      .split(',')
                      .map(k => k.trim().toUpperCase())
                      .filter(Boolean)
                  : [];

                // Cek status kelengkapan per butir soal
                let warningMsg = '';
                if (!String(q.pertanyaan ?? '').trim()) {
                  warningMsg = 'Pertanyaan kosong';
                } else if (isChoiceTipe) {
                  const optMap: Record<string, string> = {
                    A: String(q.opsi_a ?? '').trim(),
                    B: String(q.opsi_b ?? '').trim(),
                    C: String(q.opsi_c ?? '').trim(),
                    D: String(q.opsi_d ?? '').trim(),
                    E: String(q.opsi_e ?? '').trim()
                  };
                  const filledCount = Object.values(optMap).filter(Boolean).length;
                  if (filledCount < 2) {
                    warningMsg = 'Minimal 2 opsi jawaban harus diisi';
                  } else if (keyLetters.length === 0 || keyLetters.some(k => !['A', 'B', 'C', 'D', 'E'].includes(k))) {
                    warningMsg = 'Kunci jawaban belum valid (pilih A–E)';
                  } else if (keyLetters.some(k => !optMap[k])) {
                    warningMsg = `Teks opsi kunci (${keyLetters.find(k => !optMap[k])}) kosong`;
                  }
                } else if (qTipe === 'Benar/Salah') {
                  if (!normalizeBenarSalahKey(q.kunci)) {
                    warningMsg = 'Pilih kunci BENAR atau SALAH';
                  }
                } else if (qTipe === 'Isian' && !String(q.kunci ?? '').trim()) {
                  warningMsg = 'Kunci isian kosong';
                } else if (qTipe === 'Menjodohkan') {
                  const pairs = Array.isArray(q.pasangan) ? q.pasangan : [];
                  const validPairs = pairs.filter((p: any) => String(p?.premis ?? '').trim() && String(p?.respons ?? '').trim());
                  if (validPairs.length === 0) warningMsg = 'Pasangan menjodohkan belum lengkap';
                }

                return (
                  <div
                    key={q.tempId || idx}
                    className={clsx(
                      "bg-white rounded-xl border-2 p-5 shadow-sm transition-colors",
                      warningMsg ? "border-amber-300" : "border-slate-200 hover:border-indigo-300"
                    )}
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-black flex items-center justify-center text-sm shadow-sm">
                          {idx + 1}
                        </span>
                        <select
                          value={qTipe}
                          onChange={(e) => handleUpdateBulkQuestion(idx, 'tipe', e.target.value)}
                          className="text-xs font-extrabold uppercase px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 outline-none cursor-pointer focus:border-indigo-500"
                        >
                          <option value="PG">PG (Pilihan Ganda)</option>
                          <option value="PG Kompleks">PG Kompleks</option>
                          <option value="Benar/Salah">Benar / Salah</option>
                          <option value="Isian">Isian Singkat</option>
                          <option value="Essay">Essay / Uraian</option>
                          <option value="Menjodohkan">Menjodohkan</option>
                        </select>

                        {warningMsg ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            <AlertCircle size={13} className="text-amber-600" /> {warningMsg}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 size={13} className="text-emerald-600" /> Lengkap
                          </span>
                        )}
                      </div>

                      <button
                        onClick={() => handleDeleteBulkQuestion(idx)}
                        className="flex items-center gap-1 text-xs font-bold text-rose-500 hover:text-rose-700 hover:bg-rose-50 px-2 py-1 rounded-lg transition-colors"
                        title="Hapus soal ini"
                      >
                        <Trash2 size={16} /> Hapus
                      </button>
                    </div>

                    {/* Pertanyaan */}
                    <div className="mb-4">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        Pertanyaan Soal:
                      </label>
                      <textarea
                        rows={3}
                        value={q.pertanyaan ?? ''}
                        onChange={(e) => handleUpdateBulkQuestion(idx, 'pertanyaan', e.target.value)}
                        placeholder="Ketik atau edit pertanyaan..."
                        className="w-full border-2 border-slate-200 rounded-xl p-3 text-sm font-medium text-slate-800 focus:border-indigo-500 outline-none transition-colors"
                      />
                    </div>

                    {/* Options (for PG or PG Kompleks) */}
                    {isChoiceTipe && (
                      <div className="mb-4">
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                          Pilihan Jawaban (A - E){qTipe === 'PG Kompleks' ? ' — Klik beberapa huruf untuk kunci ganda' : ''}:
                        </label>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                            const optKey = `opsi_${opt}`;
                            const letter = opt.toUpperCase();
                            const isCorrect = keyLetters.includes(letter);
                            return (
                              <div
                                key={opt}
                                className={`flex items-start gap-2 p-2 rounded-xl border transition-all ${
                                  isCorrect
                                    ? 'bg-emerald-50/70 border-emerald-300 ring-1 ring-emerald-400'
                                    : 'bg-slate-50 border-slate-200'
                                } ${opt === 'e' ? 'md:col-span-2' : ''}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleToggleBulkOptionKey(idx, letter)}
                                  className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 mt-1 transition-all ${
                                    isCorrect
                                      ? 'bg-emerald-600 text-white shadow-sm'
                                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                  }`}
                                  title={
                                    qTipe === 'PG Kompleks'
                                      ? `Tambah/lepas ${letter} dari Kunci Jawaban`
                                      : `Jadikan ${letter} sebagai Kunci Jawaban`
                                  }
                                >
                                  {letter}
                                </button>
                                <textarea
                                  rows={2}
                                  value={q[optKey] ?? ''}
                                  onChange={(e) => handleUpdateBulkQuestion(idx, optKey, e.target.value)}
                                  placeholder={`Opsi ${letter}${opt === 'e' ? ' (Opsional)' : ''}`}
                                  className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs font-medium text-slate-800 focus:border-indigo-500 outline-none resize-none"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Pilihan Kunci Benar / Salah di Modal Preview */}
                    {qTipe === 'Benar/Salah' && (
                      <div className="mb-4 p-3.5 rounded-xl bg-teal-50/60 border border-teal-200 space-y-2">
                        <label className="block text-xs font-extrabold text-teal-900 uppercase tracking-wider">
                          Pilih Kunci Jawaban (Benar / Salah):
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => handleUpdateBulkQuestion(idx, 'kunci', 'BENAR')}
                            className={`py-2.5 px-4 rounded-xl border-2 font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                              normalizeBenarSalahKey(q.kunci) === 'BENAR'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                            }`}
                          >
                            <CheckCircle2 size={16} /> BENAR
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateBulkQuestion(idx, 'kunci', 'SALAH')}
                            className={`py-2.5 px-4 rounded-xl border-2 font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                              normalizeBenarSalahKey(q.kunci) === 'SALAH'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                            }`}
                          >
                            <XCircle size={16} /> SALAH
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Pasangan Menjodohkan */}
                    {qTipe === 'Menjodohkan' && (
                      <div className="mb-4 p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-extrabold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                            <Link2 size={14} /> Pasangan Premis (Kiri) & Respons Benar (Kanan)
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const nextPairs = [
                                ...(Array.isArray(q.pasangan) ? q.pasangan : []),
                                { id: Math.random().toString(36).substring(2, 9), premis: '', respons: '' }
                              ];
                              handleUpdateBulkQuestion(idx, 'pasangan', nextPairs);
                            }}
                            className="text-xs font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1"
                          >
                            <Plus size={13} /> Tambah Pasangan
                          </button>
                        </div>

                        <div className="space-y-2">
                          {(Array.isArray(q.pasangan) ? q.pasangan : []).map((pair: any, pIdx: number) => (
                            <div key={pair.id || pIdx} className="flex flex-col sm:flex-row items-center gap-2 bg-white p-2.5 rounded-lg border border-amber-200">
                              <input
                                type="text"
                                value={pair.premis ?? ''}
                                onChange={(e) => {
                                  const nextPairs = [...q.pasangan];
                                  nextPairs[pIdx] = { ...nextPairs[pIdx], premis: e.target.value };
                                  handleUpdateBulkQuestion(idx, 'pasangan', nextPairs);
                                }}
                                placeholder={`Premis ${pIdx + 1} (Kiri)`}
                                className="w-full flex-1 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 outline-none"
                              />
                              <span className="text-amber-600 font-black text-xs">=</span>
                              <input
                                type="text"
                                value={pair.respons ?? ''}
                                onChange={(e) => {
                                  const nextPairs = [...q.pasangan];
                                  nextPairs[pIdx] = { ...nextPairs[pIdx], respons: e.target.value };
                                  handleUpdateBulkQuestion(idx, 'pasangan', nextPairs);
                                }}
                                placeholder={`Respons Benar ${pIdx + 1} (Kanan)`}
                                className="w-full flex-1 border border-emerald-200 bg-emerald-50/40 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-500 outline-none"
                              />
                              {q.pasangan.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextPairs = q.pasangan.filter((_: any, i: number) => i !== pIdx);
                                    handleUpdateBulkQuestion(idx, 'pasangan', nextPairs);
                                  }}
                                  className="text-rose-500 hover:bg-rose-50 p-1.5 rounded-lg transition-colors"
                                  title="Hapus pasangan"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Pengecoh Menjodohkan */}
                        <div className="pt-2 border-t border-amber-200/70">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-bold text-slate-600">Jawaban Pengecoh Kanan (Opsional):</span>
                            <button
                              type="button"
                              onClick={() => {
                                const nextDistractors = [
                                  ...(Array.isArray(q.pengecoh) ? q.pengecoh : []),
                                  { id: Math.random().toString(36).substring(2, 9), text: '' }
                                ];
                                handleUpdateBulkQuestion(idx, 'pengecoh', nextDistractors);
                              }}
                              className="text-[11px] font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 px-2 py-0.5 rounded-md transition-colors flex items-center gap-1"
                            >
                              <Plus size={12} /> Pengecoh
                            </button>
                          </div>
                          {Array.isArray(q.pengecoh) && q.pengecoh.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {q.pengecoh.map((dist: any, dIdx: number) => {
                                const distText = typeof dist === 'string' ? dist : (dist?.text ?? '');
                                return (
                                  <div key={dist?.id || dIdx} className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                                    <input
                                      type="text"
                                      value={distText}
                                      onChange={(e) => {
                                        const nextD = [...q.pengecoh];
                                        nextD[dIdx] = typeof dist === 'string' ? e.target.value : { ...dist, text: e.target.value };
                                        handleUpdateBulkQuestion(idx, 'pengecoh', nextD);
                                      }}
                                      placeholder="Teks pengecoh..."
                                      className="text-xs font-medium text-slate-700 outline-none w-36"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextD = q.pengecoh.filter((_: any, i: number) => i !== dIdx);
                                        handleUpdateBulkQuestion(idx, 'pengecoh', nextD);
                                      }}
                                      className="text-rose-400 hover:text-rose-600"
                                    >
                                      <X size={13} />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Bottom Row: Kunci & Skor */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          Kunci Jawaban:
                        </label>
                        {qTipe === 'Menjodohkan' ? (
                          <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                            Otomatis sesuai pasangan Premis & Respons di atas
                          </div>
                        ) : qTipe === 'Benar/Salah' ? (
                          <div className={`px-3 py-2 rounded-lg border text-xs font-extrabold flex items-center gap-1.5 ${
                            normalizeBenarSalahKey(q.kunci) === 'SALAH'
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : normalizeBenarSalahKey(q.kunci) === 'BENAR'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}>
                            {normalizeBenarSalahKey(q.kunci) === 'SALAH' ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
                            Kunci: {normalizeBenarSalahKey(q.kunci) || 'Belum dipilih'}
                          </div>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={q.kunci ?? ''}
                              onChange={(e) =>
                                handleUpdateBulkQuestion(
                                  idx,
                                  'kunci',
                                  isChoiceTipe ? e.target.value.toUpperCase() : e.target.value
                                )
                              }
                              placeholder={
                                qTipe === 'PG'
                                  ? 'Contoh: A'
                                  : qTipe === 'PG Kompleks'
                                    ? 'Contoh: A, C'
                                    : qTipe === 'Isian'
                                      ? 'Ketik jawaban singkat yang tepat'
                                      : 'Panduan jawaban essay atau tanda -'
                              }
                              className={clsx(
                                "w-full border-2 border-slate-200 rounded-lg px-3 py-1.5 text-sm font-bold focus:border-indigo-500 outline-none",
                                isChoiceTipe && "uppercase"
                              )}
                            />
                            {isChoiceTipe && (
                              <span className="text-[11px] text-slate-400">
                                {qTipe === 'PG Kompleks'
                                  ? 'Klik beberapa huruf A–E di atas atau pisahkan dengan koma (contoh: A, C).'
                                  : 'Klik tombol huruf A/B/C/D/E di atas untuk memilih kunci instan.'}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          Bobot Skor <span className="font-normal text-slate-400">(bisa koma, misal 2,5)</span>:
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="Contoh: 1 atau 2,5"
                          value={
                            q.skor_input !== undefined
                              ? q.skor_input
                              : formatBobot(parseBobot(q.skor_maks, getDefaultBobotByTipe(qTipe)))
                          }
                          onChange={(e) => handleUpdateBulkQuestion(idx, 'skor_input', e.target.value)}
                          className="w-full border-2 border-slate-200 rounded-lg px-3 py-1.5 text-sm font-bold text-indigo-700 focus:border-indigo-500 outline-none"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Sticky Footer */}
            <div className="p-4 md:px-6 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <button
                onClick={handleAddBlankBulkQuestion}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-indigo-200 bg-indigo-50 text-indigo-700 font-bold text-sm hover:bg-indigo-100 transition-colors"
              >
                <Plus size={18} /> Tambah Soal Manual
              </button>

              <div className="w-full sm:w-auto flex items-center gap-3">
                <button
                  onClick={() => {
                    if (confirm('Batalkan dan tutup preview?')) {
                      setShowBulkPreviewModal(false);
                    }
                  }}
                  disabled={isSavingBulk}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-600 hover:bg-slate-100 transition-colors text-sm"
                >
                  Batal
                </button>
                <button
                  onClick={handleSaveBulkQuestions}
                  disabled={isSavingBulk || bulkQuestions.length === 0}
                  className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-black shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 disabled:opacity-50 text-sm transition-all"
                >
                  {isSavingBulk ? (
                    'Menyimpan Soal...'
                  ) : (
                    <>
                      <Save size={18} /> Simpan {bulkQuestions.length} Soal ke Paket
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KaTeX CSS Global untuk render */}
      <style dangerouslySetInnerHTML={{__html: `
        .ql-editor { font-size: 16px; font-family: inherit; text-align: left; word-break: normal; overflow-wrap: break-word; hyphens: none; }
        .ql-editor p, .ql-editor li { text-align: left; word-break: normal; hyphens: none; }
        .ql-editor img { max-width: 100%; height: auto; border-radius: 8px; }
      `}} />
    </div>
  );
}
