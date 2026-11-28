import { supabase } from '@/lib/supabase';

export const BENAR_SALAH_MARKER = '__BENAR_SALAH__';

/**
 * Menormalisasi berbagai penulisan kunci/jawaban Benar/Salah
 * (Benar/Salah, B/S, True/False, T/F, Ya/Tidak, 1/0) menjadi 'BENAR' atau 'SALAH'.
 */
export function normalizeBenarSalahKey(raw: any): 'BENAR' | 'SALAH' | '' {
  if (raw === undefined || raw === null) return '';
  const clean = String(raw)
    .replace(/<[^>]*>/g, '')
    .replace(/^(?:kunci(?:\s*jawaban)?|jawaban(?:\s*benar)?|opsi|pilihan)\s*[:=\-]?\s*/i, '')
    .trim()
    .toUpperCase();

  if (!clean) return '';
  if (['BENAR', 'B', 'TRUE', 'T', 'YA', 'Y', '1', 'BETUL'].includes(clean)) return 'BENAR';
  if (['SALAH', 'S', 'FALSE', 'F', 'TIDAK', '0', 'KELIRU'].includes(clean)) return 'SALAH';
  if (clean.startsWith('BENAR') || clean.startsWith('TRUE')) return 'BENAR';
  if (clean.startsWith('SALAH') || clean.startsWith('FALSE')) return 'SALAH';
  return '';
}

export function isBenarSalahSoal(soal: any): boolean {
  if (!soal || typeof soal !== 'object') return false;
  if (soal.tipe === 'Benar/Salah') return true;
  if (soal.gambar_url === BENAR_SALAH_MARKER) return true;
  return false;
}

export function normalizeSoalItem<T extends Record<string, any>>(soal: T): T {
  if (!soal || typeof soal !== 'object') return soal;
  if (isBenarSalahSoal(soal)) {
    const normKey = normalizeBenarSalahKey(soal.kunci) || 'BENAR';
    return {
      ...soal,
      tipe: 'Benar/Salah',
      opsi_a: soal.opsi_a || '<p>Benar</p>',
      opsi_b: soal.opsi_b || '<p>Salah</p>',
      kunci: normKey,
    };
  }
  return soal;
}

export function normalizeSoalList<T extends Record<string, any>>(list: T[] | null | undefined): T[] {
  if (!Array.isArray(list)) return [];
  return list.filter(Boolean).map(item => normalizeSoalItem(item));
}

export function isBenarSalahJawabBenar(soal: any, jawabanSiswa: any): boolean {
  if (!soal || jawabanSiswa === undefined || jawabanSiswa === null || jawabanSiswa === '') return false;
  const k = normalizeBenarSalahKey(soal.kunci);
  const j = normalizeBenarSalahKey(jawabanSiswa);
  return !!k && k === j;
}

/**
 * Insert satu atau banyak baris ke tabel `soal` dengan dukungan penuh tipe 'Benar/Salah'.
 * Jika database belum menjalankan migrasi constraint `soal_tipe_check`, otomatis
 * melakukan fallback (`tipe: 'PG'` + `gambar_url: '__BENAR_SALAH__'`) agar tidak pernah gagal.
 */
export async function insertSoalRows(rows: Record<string, any>[]) {
  const prepared = rows.map(r => {
    if (r.tipe === 'Benar/Salah') {
      const k = normalizeBenarSalahKey(r.kunci) || 'BENAR';
      return {
        ...r,
        tipe: 'Benar/Salah',
        opsi_a: r.opsi_a || '<p>Benar</p>',
        opsi_b: r.opsi_b || '<p>Salah</p>',
        opsi_c: null,
        opsi_d: null,
        opsi_e: null,
        kunci: k,
        gambar_url: BENAR_SALAH_MARKER,
      };
    }
    return r;
  });

  const firstTry = await supabase.from('soal').insert(prepared).select();
  if (
    firstTry.error &&
    prepared.some(r => r.tipe === 'Benar/Salah') &&
    (firstTry.error.code === '23514' || /soal_tipe_check|check constraint/i.test(firstTry.error.message || ''))
  ) {
    const fallbackRows = prepared.map(r =>
      r.tipe === 'Benar/Salah' ? { ...r, tipe: 'PG', gambar_url: BENAR_SALAH_MARKER } : r
    );
    return await supabase.from('soal').insert(fallbackRows).select();
  }
  return firstTry;
}

/**
 * Update satu baris pada tabel `soal` dengan dukungan penuh tipe 'Benar/Salah' & fallback constraint.
 */
export async function updateSoalRow(id: string, payload: Record<string, any>) {
  let prepared: Record<string, any> = { ...payload };
  if (prepared.tipe === 'Benar/Salah') {
    const k = normalizeBenarSalahKey(prepared.kunci) || 'BENAR';
    prepared = {
      ...prepared,
      tipe: 'Benar/Salah',
      opsi_a: prepared.opsi_a || '<p>Benar</p>',
      opsi_b: prepared.opsi_b || '<p>Salah</p>',
      opsi_c: null,
      opsi_d: null,
      opsi_e: null,
      kunci: k,
      gambar_url: BENAR_SALAH_MARKER,
    };
  } else if (prepared.gambar_url === undefined) {
    prepared.gambar_url = null;
  }

  const firstTry = await supabase.from('soal').update(prepared).eq('id', id);
  if (
    firstTry.error &&
    prepared.tipe === 'Benar/Salah' &&
    (firstTry.error.code === '23514' || /soal_tipe_check|check constraint/i.test(firstTry.error.message || ''))
  ) {
    const fallbackPayload = { ...prepared, tipe: 'PG', gambar_url: BENAR_SALAH_MARKER };
    return await supabase.from('soal').update(fallbackPayload).eq('id', id);
  }
  return firstTry;
}
