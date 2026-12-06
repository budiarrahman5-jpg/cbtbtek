import { supabase } from '@/lib/supabase';

export const BENAR_SALAH_MARKER = '__BENAR_SALAH__';

/**
 * Mengembalikan bobot default berdasarkan tipe soal:
 * - Pilihan Ganda (PG, PG Kompleks, Benar/Salah, dll): 1
 * - Isian: 2
 * - Essay: 4
 */
export function getDefaultBobotByTipe(tipe?: string | null): number {
  const t = String(tipe || 'PG').trim();
  if (t === 'Essay') return 4;
  if (t === 'Isian') return 2;
  return 1;
}

/**
 * Membulatkan angka desimal hingga maksimal 3 digit di belakang koma
 * untuk mencegah artefak floating-point (misal 2.5000000000000004 -> 2.5).
 */
export function roundBobot(val: number, decimals: number = 3): number {
  if (!Number.isFinite(val)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Menyanitasi input teks bobot/skor agar mendukung penulisan desimal dengan koma (,)
 * seperti "2,5" maupun titik "." (otomatis dinormalisasi ke tampilan koma).
 */
export function sanitizeBobotInput(raw: string): string {
  if (raw === undefined || raw === null) return '';
  const normalized = String(raw).replace(/\./g, ',').replace(/[^0-9,]/g, '');
  const commaIdx = normalized.indexOf(',');
  if (commaIdx === -1) return normalized;
  const before = normalized.slice(0, commaIdx) || '0';
  const after = normalized.slice(commaIdx + 1).replace(/,/g, '');
  return `${before},${after}`;
}

/**
 * Mem-parse nilai bobot soal (baik angka maupun teks berformat koma "2,5" / titik "2.5").
 * Mengembalikan `fallback` jika kosong, tidak valid, atau <= 0.
 */
export function parseBobot(raw: any, fallback: number = 1): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? roundBobot(raw) : fallback;
  }
  if (raw === undefined || raw === null) return fallback;
  const str = String(raw).trim();
  if (!str) return fallback;
  const cleaned = str.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  if (!cleaned) return fallback;
  const dotIdx = cleaned.indexOf('.');
  const singleDot =
    dotIdx === -1
      ? cleaned
      : `${cleaned.slice(0, dotIdx)}.${cleaned.slice(dotIdx + 1).replace(/\./g, '')}`;
  const num = parseFloat(singleDot);
  return Number.isFinite(num) && num > 0 ? roundBobot(num) : fallback;
}

/**
 * Mem-parse skor perolehan (mengizinkan angka 0 maupun desimal dengan koma, misal "0", "2,5").
 */
export function parseSkorValue(raw: any, fallback: number = 0): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? roundBobot(raw) : fallback;
  }
  if (raw === undefined || raw === null) return fallback;
  const str = String(raw).trim();
  if (!str) return fallback;
  const cleaned = str.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  if (!cleaned) return fallback;
  const dotIdx = cleaned.indexOf('.');
  const singleDot =
    dotIdx === -1
      ? cleaned
      : `${cleaned.slice(0, dotIdx)}.${cleaned.slice(dotIdx + 1).replace(/\./g, '')}`;
  const num = parseFloat(singleDot);
  return Number.isFinite(num) && num >= 0 ? roundBobot(num) : fallback;
}

/**
 * Mengambil bobot efektif dari objek soal (dengan fallback sesuai tipe soal).
 */
export function getSoalBobot(soal: any): number {
  if (!soal || typeof soal !== 'object') return 1;
  const markerBobot = extractBobotMarker(soal.gambar_url);
  if (markerBobot !== null) return markerBobot;
  return parseBobot(soal.skor_maks, getDefaultBobotByTipe(soal.tipe));
}

/**
 * Memformat angka bobot/skor ke tampilan Indonesia menggunakan koma (,) untuk desimal
 * (misal: 2.5 -> "2,5", 1 -> "1", 97.5 -> "97,5").
 */
export function formatBobot(val: any): string {
  if (val === undefined || val === null || val === '') return '0';
  const num = typeof val === 'number' ? val : parseSkorValue(val, 0);
  if (!Number.isFinite(num)) return '0';
  return String(roundBobot(num, 3)).replace('.', ',');
}

/**
 * Menormalisasi HTML konten soal & opsi jawaban agar:
 * 1. Selalu rata kiri (menghapus class ql-align-justify, align="justify", & text-align: justify).
 * 2. Mengubah non-breaking space (&nbsp; / \u00A0) antar kata menjadi spasi normal agar kata utuh
 *    (misal "kecepatan") pindah ke baris bawah secara utuh dan tidak pernah terpotong di tengah kata.
 * 3. Menghapus soft-hyphen (&shy; / \u00AD) bawaan copy-paste PDF/Word tanpa menyentuh atribut <img src="..."> atau rumus KaTeX.
 */
export function formatSoalHtml(rawHtml: any): string {
  if (rawHtml === undefined || rawHtml === null) return '';
  const str = String(rawHtml);
  if (!str) return '';

  // Pertahankan paragraf kosong sengaja (<p>&nbsp;</p>) menjadi <p><br></p>
  const withBlankParagraphs = str.replace(
    /<p>(\s*(?:&nbsp;|&#160;|&#xa0;|\u00A0)\s*)<\/p>/gi,
    '<p><br></p>'
  );

  // Pisahkan tag HTML (<...>) dan teks murni di luar tag agar <img src="data:..."> 100% aman
  const parts = withBlankParagraphs.split(/(<[^>]+>)/g);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;

    if (i % 2 === 1) {
      // Bagian Tag HTML (<...>) — lewati tag <img ...> atau penutup </...> tanpa proses
      if (/^<(?:\/|img\b)/i.test(part)) continue;

      parts[i] = part
        .replace(/\bql-align-justify\b/g, '')
        .replace(/\bql-align-right\b/g, '')
        .replace(/\s+align\s*=\s*["'](?:justify|right)["']/gi, '')
        .replace(/text-align\s*:\s*justify/gi, 'text-align: left')
        .replace(/word-break\s*:\s*break-all/gi, 'word-break: normal');
    } else {
      // Bagian Teks Murni di luar tag HTML
      parts[i] = part
        .replace(/(?:&nbsp;|&#160;|&#xa0;|\u00A0)/gi, ' ')
        .replace(/(?:&shy;|&#173;|\u00AD)/gi, '');
    }
  }

  return parts.join('');
}

export function extractBobotMarker(gambarUrl: any): number | null {
  if (typeof gambarUrl !== 'string' || !gambarUrl) return null;
  const m = gambarUrl.match(/__BOBOT:([0-9]+(?:\.[0-9]+)?)__/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return Number.isFinite(n) && n > 0 ? roundBobot(n) : null;
}

export function buildSoalGambarUrl(
  isBS: boolean,
  bobot: number,
  existingGambarUrl?: any
): string | null {
  const tokens: string[] = [];
  if (typeof existingGambarUrl === 'string' && existingGambarUrl.trim()) {
    const stripped = existingGambarUrl
      .replace(/__BENAR_SALAH__/g, '')
      .replace(/__BOBOT:[0-9.]+__/g, '')
      .replace(/^\|+|\|+$/g, '')
      .replace(/\|{2,}/g, '|')
      .trim();
    if (stripped) tokens.push(stripped);
  }
  if (isBS) tokens.push(BENAR_SALAH_MARKER);
  if (Number.isFinite(bobot) && !Number.isInteger(bobot)) {
    tokens.push(`__BOBOT:${roundBobot(bobot)}__`);
  }
  return tokens.length > 0 ? tokens.join('|') : null;
}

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
  if (typeof soal.gambar_url === 'string' && soal.gambar_url.includes(BENAR_SALAH_MARKER)) return true;
  return false;
}

export function normalizeSoalItem<T extends Record<string, any>>(soal: T): T {
  if (!soal || typeof soal !== 'object') return soal;
  const isBS = isBenarSalahSoal(soal);
  const effectiveTipe = isBS ? 'Benar/Salah' : soal.tipe;
  const markerBobot = extractBobotMarker(soal.gambar_url);
  const resolvedBobot =
    markerBobot !== null
      ? markerBobot
      : parseBobot(soal.skor_maks, getDefaultBobotByTipe(effectiveTipe));

  if (isBS) {
    const normKey = normalizeBenarSalahKey(soal.kunci) || 'BENAR';
    return {
      ...soal,
      tipe: 'Benar/Salah',
      opsi_a: soal.opsi_a || '<p>Benar</p>',
      opsi_b: soal.opsi_b || '<p>Salah</p>',
      kunci: normKey,
      skor_maks: resolvedBobot,
    };
  }
  if (soal.skor_maks !== resolvedBobot) {
    return {
      ...soal,
      skor_maks: resolvedBobot,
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

function isTipeConstraintError(err: any): boolean {
  if (!err) return false;
  return err.code === '23514' || /soal_tipe_check|check constraint/i.test(err.message || '');
}

function isIntegerSyntaxError(err: any): boolean {
  if (!err) return false;
  return err.code === '22P02' || /type integer/i.test(err.message || '');
}

/**
 * Insert satu atau banyak baris ke tabel `soal` dengan dukungan penuh:
 * - Tipe 'Benar/Salah' (fallback otomatis jika constraint lama)
 * - Skor desimal seperti 2,5 (fallback otomatis via marker gambar_url jika kolom DB masih INTEGER)
 */
export async function insertSoalRows(rows: Record<string, any>[]) {
  const prepared: Record<string, any>[] = rows.map(r => {
    const isBS = r.tipe === 'Benar/Salah';
    const bobot = parseBobot(r.skor_maks, getDefaultBobotByTipe(r.tipe));
    const gambarUrl = buildSoalGambarUrl(isBS, bobot, r.gambar_url);

    if (isBS) {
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
        skor_maks: bobot,
        gambar_url: gambarUrl,
      };
    }
    return {
      ...r,
      skor_maks: bobot,
      gambar_url: gambarUrl,
    };
  });

  let currentRows = prepared;
  let res = await supabase.from('soal').insert(currentRows).select();

  if (res.error && isIntegerSyntaxError(res.error)) {
    currentRows = currentRows.map(r => ({
      ...r,
      skor_maks: Math.max(1, Math.round(Number(r.skor_maks) || 1)),
    }));
    res = await supabase.from('soal').insert(currentRows).select();
  }

  if (res.error && currentRows.some(r => r.tipe === 'Benar/Salah') && isTipeConstraintError(res.error)) {
    currentRows = currentRows.map(r =>
      r.tipe === 'Benar/Salah' ? { ...r, tipe: 'PG' } : r
    );
    res = await supabase.from('soal').insert(currentRows).select();

    if (res.error && isIntegerSyntaxError(res.error)) {
      currentRows = currentRows.map(r => ({
        ...r,
        skor_maks: Math.max(1, Math.round(Number(r.skor_maks) || 1)),
      }));
      res = await supabase.from('soal').insert(currentRows).select();
    }
  }

  if (res.data) {
    return { ...res, data: normalizeSoalList(res.data) };
  }
  return res;
}

/**
 * Update satu baris pada tabel `soal` dengan dukungan penuh 'Benar/Salah' & skor desimal.
 */
export async function updateSoalRow(id: string, payload: Record<string, any>) {
  const isBS = payload.tipe === 'Benar/Salah';
  const bobot = parseBobot(payload.skor_maks, getDefaultBobotByTipe(payload.tipe));
  const gambarUrl = buildSoalGambarUrl(isBS, bobot, payload.gambar_url);

  let prepared: Record<string, any> = {
    ...payload,
    skor_maks: bobot,
    gambar_url: gambarUrl,
  };

  if (isBS) {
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
    };
  }

  let currentPayload = prepared;
  let res = await supabase.from('soal').update(currentPayload).eq('id', id);

  if (res.error && isIntegerSyntaxError(res.error)) {
    currentPayload = {
      ...currentPayload,
      skor_maks: Math.max(1, Math.round(bobot)),
    };
    res = await supabase.from('soal').update(currentPayload).eq('id', id);
  }

  if (res.error && currentPayload.tipe === 'Benar/Salah' && isTipeConstraintError(res.error)) {
    currentPayload = { ...currentPayload, tipe: 'PG' };
    res = await supabase.from('soal').update(currentPayload).eq('id', id);

    if (res.error && isIntegerSyntaxError(res.error)) {
      currentPayload = {
        ...currentPayload,
        skor_maks: Math.max(1, Math.round(bobot)),
      };
      res = await supabase.from('soal').update(currentPayload).eq('id', id);
    }
  }

  return res;
}

/**
 * Update skor maksimal secara massal untuk banyak soal sekaligus,
 * mendukung skor desimal (misal 2,5) bahkan pada database yang kolom skor_maks-nya masih INTEGER,
 * serta tetap menjaga penanda tipe Benar/Salah.
 */
export async function updateSoalSkorMassal(
  ids: string[],
  rawBobot: any,
  existingSoalList: any[] = []
) {
  const bobot = parseBobot(rawBobot, NaN);
  if (!Number.isFinite(bobot) || bobot <= 0) {
    return { error: { message: 'Nilai bobot skor tidak valid.' } };
  }

  const soalMap = new Map<string, any>();
  existingSoalList.forEach(s => {
    if (s?.id) soalMap.set(s.id, s);
  });

  // Kelompokkan ID berdasarkan nilai gambar_url yang dihasilkan (biasanya maksimal 2 grup: BS & non-BS)
  const groups = new Map<string, { gambar_url: string | null; ids: string[] }>();
  ids.forEach(id => {
    const item = soalMap.get(id);
    const isBS = item ? isBenarSalahSoal(item) : false;
    const gUrl = buildSoalGambarUrl(isBS, bobot, item?.gambar_url);
    const key = gUrl ?? '__NULL__';
    if (!groups.has(key)) {
      groups.set(key, { gambar_url: gUrl, ids: [] });
    }
    groups.get(key)!.ids.push(id);
  });

  for (const group of groups.values()) {
    let res = await supabase
      .from('soal')
      .update({ skor_maks: bobot, gambar_url: group.gambar_url })
      .in('id', group.ids);

    if (res.error && isIntegerSyntaxError(res.error)) {
      res = await supabase
        .from('soal')
        .update({
          skor_maks: Math.max(1, Math.round(bobot)),
          gambar_url: group.gambar_url,
        })
        .in('id', group.ids);
    }

    if (res.error) return res;
  }

  return { error: null };
}
