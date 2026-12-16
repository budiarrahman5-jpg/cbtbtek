import { supabase } from '@/lib/supabase';
import {
  getSoalBobot,
  isBenarSalahJawabBenar,
  parseSkorValue,
  roundBobot,
} from '@/lib/soal-helper';

export const PENGATURAN_KEY_FITUR_REMEDIAL = 'fitur_remedial_aktif';
export const PENGATURAN_KEY_REMEDIAL_CONFIG = 'remedial_config';
export const REMEDIAL_AI_PREFIX = 'remedial_ai_soal_';
export const REMEDIAL_RES_PREFIX = 'remedial_res_';
export const REMEDIAL_PRES_PREFIX = 'remedial_pres_';

export type RemedialLoginMode = 'dropdown' | 'credentials';
export type RemedialPaketMode = 'salah_asli' | 'ai_mirip';
export type RemedialAiScope = 'all_selected' | 'wrong_only';
export type RemedialDifficulty = 'mudah' | 'sedang' | 'hots' | 'campur';
export type RemedialAiQuestionType = 'auto' | 'pg' | 'essay' | 'campur_pg_essay';

export interface RemedialPaketSetting {
  mode: RemedialPaketMode;
  ai_scope: RemedialAiScope;
  ai_difficulty: RemedialDifficulty;
  ai_question_type: RemedialAiQuestionType;
  selected_numbers: number[]; // Nomor urut soal (1-based) yang dipilih guru
}

export interface RemedialConfig {
  login_mode: RemedialLoginMode;
  allowed_kelas_ids: string[]; // Kosong = Semua Kelas
  active_paket_ids: string[];
  kkm: number;
  /** Batas maksimal kesempatan remedial: 1 = 1x saja, 2 = 2x, 3 = 3x, 0 = tanpa batas sampai mencapai KKM */
  max_attempts: number;
  announcement_title: string;
  announcement_body: string;
  event_status: 'waiting' | 'started';
  countdown_seconds: number;
  countdown_start_at: number | null;
  paket_settings: Record<string, RemedialPaketSetting>;
}

export interface RemedialAiSoalItem {
  id: string;
  source_soal_id: string;
  source_no: number;
  kesulitan: 'Mudah' | 'Sedang' | 'HOTS';
  tipe: string;
  pertanyaan: string;
  opsi_a?: string;
  opsi_b?: string;
  opsi_c?: string;
  opsi_d?: string;
  opsi_e?: string;
  kunci: string;
  bobot: number;
  pembahasan?: string;
}

export interface RemedialAttemptEntry {
  attempt: number;
  jumlah_soal: number;
  jumlah_benar: number;
  skor_mentah: number;
  nilai_akhir: number;
  completed_at: string;
}

export interface RemedialEssayGradeItem {
  skor: number;
  bobot: number;
  is_benar: boolean;
  feedback: string;
}

export interface RemedialStudentResult {
  user_id: string;
  nama: string;
  kelas_id: string;
  kelas_nama: string;
  paket_id: string;
  nilai_utama: number;
  kkm: number;
  is_remedial_required: boolean;
  mode_dikerjakan: 'salah_asli' | 'ai_mirip' | 'pengayaan_salah' | 'sempurna';
  soal_dikerjakan: RemedialAiSoalItem[];
  jawaban_remedial: Record<string, any>;
  essay_grades?: Record<string, RemedialEssayGradeItem>;
  /** Daftar seluruh soal remedial dari percobaan 1 agar halaman Review selalu lengkap */
  all_remedial_items?: RemedialAiSoalItem[];
  /** Gabungan jawaban terbaik/terbaru dari semua percobaan remedial */
  all_jawaban_remedial?: Record<string, any>;
  /** Gabungan penilaian essay AI dari semua percobaan remedial */
  all_essay_grades?: Record<string, RemedialEssayGradeItem>;
  /** Skor per source_soal_id ujian utama (dimulai dari hasil ujian utama + perbaikan remedial) */
  cumulative_source_scores?: Record<string, number>;
  /** ID soal remedial yang masih salah pada percobaan terakhir (menjadi soal untuk remedial berikutnya) */
  remaining_wrong_ids?: string[];
  /** Skor kumulatif (utama + perbaikan remedial) terhadap total bobot ujian utama sebelum dipotong KKM */
  skor_kumulatif_terakhir?: number;
  jumlah_soal_remedial: number;
  jumlah_benar_remedial: number;
  skor_remedial_mentah: number;
  nilai_remedial_akhir: number;
  attempt_count?: number;
  attempt_history?: RemedialAttemptEntry[];
  completed_at: string;
}

export interface RemedialPresenceItem {
  user_id: string;
  nama: string;
  kelas_id: string;
  kelas_nama: string;
  stage: 'waiting' | 'countdown' | 'revealed' | 'working' | 'done';
  paket_id?: string;
  updated_at: number;
}

export const DEFAULT_PAKET_SETTING: RemedialPaketSetting = {
  mode: 'salah_asli',
  ai_scope: 'wrong_only',
  ai_difficulty: 'sedang',
  ai_question_type: 'auto',
  selected_numbers: [],
};

export const DEFAULT_REMEDIAL_CONFIG: RemedialConfig = {
  login_mode: 'dropdown',
  allowed_kelas_ids: [],
  active_paket_ids: [],
  kkm: 75,
  max_attempts: 1,
  announcement_title: 'Pengumuman Hasil Ujian & Sesi Remedial',
  announcement_body:
    'Selamat datang! Tetap tenang di tempat duduk masing-masing dan tunggu aba-aba dari Guru/Pengawas. Setelah tombol Start ditekan, nilai ujian akan terbuka secara serentak setelah hitungan mundur 10 detik!',
  event_status: 'waiting',
  countdown_seconds: 10,
  countdown_start_at: null,
  paket_settings: {},
};

export function getRemedialPaketSetting(
  config: RemedialConfig,
  paketId: string
): RemedialPaketSetting {
  const existing = config.paket_settings?.[paketId];
  return {
    ...DEFAULT_PAKET_SETTING,
    ...(existing || {}),
    selected_numbers: Array.isArray(existing?.selected_numbers) ? existing.selected_numbers : [],
  };
}

export async function fetchFiturRemedialAktif(): Promise<boolean> {
  try {
    const { data } = await supabase
      .from('pengaturan')
      .select('nilai')
      .eq('kunci', PENGATURAN_KEY_FITUR_REMEDIAL)
      .maybeSingle();
    return data?.nilai === 'true';
  } catch {
    return false;
  }
}

export async function fetchRemedialConfig(): Promise<RemedialConfig> {
  try {
    const { data } = await supabase
      .from('pengaturan')
      .select('kunci, nilai')
      .in('kunci', [PENGATURAN_KEY_REMEDIAL_CONFIG, 'nilai_kkm']);

    let defaultKkm = 75;
    let parsedCfg: Partial<RemedialConfig> = {};

    (data || []).forEach((row: any) => {
      if (row.kunci === 'nilai_kkm' && row.nilai) {
        const n = Number(row.nilai);
        if (!Number.isNaN(n) && n >= 0) defaultKkm = n;
      } else if (row.kunci === PENGATURAN_KEY_REMEDIAL_CONFIG && row.nilai) {
        try {
          const obj = JSON.parse(row.nilai);
          if (obj && typeof obj === 'object') parsedCfg = obj;
        } catch {}
      }
    });

    return {
      ...DEFAULT_REMEDIAL_CONFIG,
      kkm: defaultKkm,
      ...parsedCfg,
      max_attempts:
        typeof parsedCfg.max_attempts === 'number' && parsedCfg.max_attempts >= 0
          ? Math.floor(parsedCfg.max_attempts)
          : 1,
      allowed_kelas_ids: Array.isArray(parsedCfg.allowed_kelas_ids)
        ? parsedCfg.allowed_kelas_ids
        : [],
      active_paket_ids: Array.isArray(parsedCfg.active_paket_ids)
        ? parsedCfg.active_paket_ids
        : [],
      paket_settings:
        parsedCfg.paket_settings && typeof parsedCfg.paket_settings === 'object'
          ? parsedCfg.paket_settings
          : {},
    };
  } catch (err) {
    console.warn('Gagal memuat remedial_config:', err);
    return { ...DEFAULT_REMEDIAL_CONFIG };
  }
}

export async function saveRemedialConfig(config: RemedialConfig) {
  return supabase.from('pengaturan').upsert(
    {
      kunci: PENGATURAN_KEY_REMEDIAL_CONFIG,
      nilai: JSON.stringify(config),
    },
    { onConflict: 'kunci' }
  );
}

export async function fetchRemedialAiSoal(paketId: string): Promise<RemedialAiSoalItem[]> {
  if (!paketId) return [];
  try {
    const { data } = await supabase
      .from('pengaturan')
      .select('nilai')
      .eq('kunci', `${REMEDIAL_AI_PREFIX}${paketId}`)
      .maybeSingle();
    if (!data?.nilai) return [];
    const parsed = JSON.parse(data.nilai);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveRemedialAiSoal(paketId: string, items: RemedialAiSoalItem[]) {
  return supabase.from('pengaturan').upsert(
    {
      kunci: `${REMEDIAL_AI_PREFIX}${paketId}`,
      nilai: JSON.stringify(items || []),
    },
    { onConflict: 'kunci' }
  );
}

export async function saveRemedialStudentResult(result: RemedialStudentResult) {
  const key = `${REMEDIAL_RES_PREFIX}${result.paket_id}_${result.user_id}`;
  return supabase.from('pengaturan').upsert(
    {
      kunci: key,
      nilai: JSON.stringify(result),
    },
    { onConflict: 'kunci' }
  );
}

export async function deleteRemedialStudentResult(paketId: string, userId: string) {
  const key = `${REMEDIAL_RES_PREFIX}${paketId}_${userId}`;
  return supabase.from('pengaturan').delete().eq('kunci', key);
}

function parseRemedialResultsRows(rows: any[] | null | undefined): Record<string, RemedialStudentResult> {
  const map: Record<string, RemedialStudentResult> = {};
  (rows || []).forEach((row: any) => {
    if (!row?.nilai) return;
    try {
      const parsed: RemedialStudentResult = JSON.parse(row.nilai);
      if (parsed && parsed.paket_id && parsed.user_id) {
        map[`${parsed.paket_id}::${parsed.user_id}`] = parsed;
      }
    } catch {}
  });
  return map;
}

/**
 * Menghitung jumlah baris `remedial_res_*` secara sangat ringan (hanya kolom `kunci`, ~5 KB)
 * agar badge tab di `/adminremedial` tampil akurat tanpa membaca isi JSON hasil remedial.
 */
export async function fetchRemedialResultKeysCount(paketId?: string): Promise<number> {
  try {
    const pattern = paketId
      ? `${REMEDIAL_RES_PREFIX}${paketId}_%`
      : `${REMEDIAL_RES_PREFIX}%`;
    const { data, error } = await supabase
      .from('pengaturan')
      .select('kunci')
      .like('kunci', pattern)
      .limit(5000);
    if (error) throw error;
    return Array.isArray(data) ? data.length : 0;
  } catch {
    return 0;
  }
}

/**
 * Mengambil hasil remedial untuk satu paket atau semua paket sekaligus.
 * Mengambil daftar `kunci` terlebih dahulu lalu membaca `nilai` per batch kecil
 * agar tahan terhadap baris besar (gambar base64) tanpa terkena statement timeout (57014).
 */
export async function fetchRemedialResultsMap(
  paketId?: string
): Promise<Record<string, RemedialStudentResult>> {
  try {
    const pattern = paketId
      ? `${REMEDIAL_RES_PREFIX}${paketId}_%`
      : `${REMEDIAL_RES_PREFIX}%`;
    const { data: keyRows, error: keyErr } = await supabase
      .from('pengaturan')
      .select('kunci')
      .like('kunci', pattern)
      .limit(5000);

    if (keyErr) throw keyErr;

    const keys = (keyRows || []).map((r: any) => r?.kunci).filter(Boolean) as string[];
    if (keys.length === 0) return {};

    const CHUNK_SIZE = 4;
    const CONCURRENCY = 3;
    const chunks: string[][] = [];
    for (let i = 0; i < keys.length; i += CHUNK_SIZE) {
      chunks.push(keys.slice(i, i + CHUNK_SIZE));
    }

    const combined: Record<string, RemedialStudentResult> = {};

    const fetchChunk = async (chunkKeys: string[]) => {
      const { data, error } = await supabase
        .from('pengaturan')
        .select('kunci, nilai')
        .in('kunci', chunkKeys);

      if (!error && data) {
        Object.assign(combined, parseRemedialResultsRows(data));
        return;
      }

      // Fallback satu per satu jika batch mengandung baris besar yang memicu timeout
      for (const k of chunkKeys) {
        try {
          const { data: oneData } = await supabase
            .from('pengaturan')
            .select('kunci, nilai')
            .eq('kunci', k)
            .maybeSingle();
          if (oneData) {
            Object.assign(combined, parseRemedialResultsRows([oneData]));
          }
        } catch {}
      }
    };

    for (let i = 0; i < chunks.length; i += CONCURRENCY) {
      await Promise.all(chunks.slice(i, i + CONCURRENCY).map(fetchChunk));
    }

    return combined;
  } catch (err) {
    console.warn('Gagal memuat hasil remedial:', err);
    return {};
  }
}

/**
 * Mengambil hasil remedial khusus untuk 1 siswa pada daftar paket tertentu
 * (lookup langsung berdasarkan primary key `kunci`, anti-limit 1000 baris).
 */
export async function fetchRemedialResultsForStudent(
  userId: string,
  paketIds: string[]
): Promise<Record<string, RemedialStudentResult>> {
  if (!userId || !Array.isArray(paketIds) || paketIds.length === 0) return {};
  try {
    const keys = paketIds.map((pid) => `${REMEDIAL_RES_PREFIX}${pid}_${userId}`);
    const { data, error } = await supabase
      .from('pengaturan')
      .select('kunci, nilai')
      .in('kunci', keys);

    if (error) throw error;
    return parseRemedialResultsRows(data);
  } catch (err) {
    console.warn('Gagal memuat hasil remedial siswa:', err);
    return {};
  }
}

export async function updateRemedialPresence(item: RemedialPresenceItem) {
  const key = `${REMEDIAL_PRES_PREFIX}${item.user_id}`;
  return supabase.from('pengaturan').upsert(
    {
      kunci: key,
      nilai: JSON.stringify(item),
    },
    { onConflict: 'kunci' }
  );
}

export async function fetchRemedialPresenceList(): Promise<RemedialPresenceItem[]> {
  try {
    const { data } = await supabase
      .from('pengaturan')
      .select('kunci, nilai')
      .like('kunci', `${REMEDIAL_PRES_PREFIX}%`);
    const list: RemedialPresenceItem[] = [];
    const now = Date.now();
    (data || []).forEach((row: any) => {
      if (!row?.nilai) return;
      try {
        const parsed: RemedialPresenceItem = JSON.parse(row.nilai);
        // Hanya tampilkan kehadiran dalam 6 jam terakhir agar bersih
        if (parsed && parsed.user_id && now - (parsed.updated_at || 0) < 6 * 3600 * 1000) {
          list.push(parsed);
        }
      } catch {}
    });
    return list.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
  } catch {
    return [];
  }
}

export async function clearRemedialPresenceAll() {
  return supabase.from('pengaturan').delete().like('kunci', `${REMEDIAL_PRES_PREFIX}%`);
}

/**
 * Menghitung skor 1 soal berdasarkan jawaban siswa (seragam dengan halaman ujian & analisis).
 */
export function hitungSkorSatuSoal(
  soal: any,
  jwbSiswa: any,
  detailJawaban?: Record<string, any>
): number {
  const bobot = typeof soal?.bobot === 'number' && soal.bobot > 0 ? soal.bobot : getSoalBobot(soal);

  if (detailJawaban && soal?.id) {
    const kManual = detailJawaban[`koreksi_${soal.id}`];
    if (kManual !== undefined && kManual !== null && kManual !== '') {
      return roundBobot(parseSkorValue(kManual, 0), 2);
    }
  }

  if (jwbSiswa === undefined || jwbSiswa === null || jwbSiswa === '') return 0;

  if (soal.tipe === 'Benar/Salah') {
    return isBenarSalahJawabBenar(soal, jwbSiswa) ? bobot : 0;
  }

  if (soal.tipe === 'PG') {
    return String(jwbSiswa).trim().toUpperCase() === String(soal.kunci || '').trim().toUpperCase()
      ? bobot
      : 0;
  }

  if (soal.tipe === 'PG Kompleks') {
    const kunciArr = String(soal.kunci || '')
      .split(',')
      .map((k: string) => k.trim().toUpperCase())
      .filter(Boolean);
    if (kunciArr.length === 0) return 0;
    const jwbArr = Array.isArray(jwbSiswa)
      ? jwbSiswa.map((x: any) => String(x).trim().toUpperCase())
      : String(jwbSiswa)
          .split(',')
          .map((x: string) => x.trim().toUpperCase())
          .filter(Boolean);
    let benarCount = 0;
    jwbArr.forEach((j: string) => {
      if (kunciArr.includes(j)) benarCount++;
    });
    // Penalti ringan jika memilih lebih banyak opsi salah di luar kunci agar adil
    const salahPilih = jwbArr.filter((j: string) => !kunciArr.includes(j)).length;
    const netBenar = Math.max(0, benarCount - salahPilih * 0.5);
    return roundBobot((netBenar / kunciArr.length) * bobot, 2);
  }

  if (soal.tipe === 'Menjodohkan') {
    try {
      const kunciAsli = typeof soal.kunci === 'string' ? JSON.parse(soal.kunci || '[]') : soal.kunci || [];
      if (!Array.isArray(kunciAsli) || kunciAsli.length === 0) return 0;
      let benarCount = 0;
      if (Array.isArray(jwbSiswa)) {
        jwbSiswa.forEach((j: any) => {
          if (kunciAsli.find((k: any) => k.premisId === j.premisId && k.responsId === j.responsId)) {
            benarCount++;
          }
        });
      }
      return roundBobot((benarCount / kunciAsli.length) * bobot, 2);
    } catch {
      return 0;
    }
  }

  if (soal.tipe === 'Isian') {
    if (
      soal.kunci &&
      String(jwbSiswa).toLowerCase().trim() === String(soal.kunci).toLowerCase().trim()
    ) {
      return bobot;
    }
    return 0;
  }

  return 0;
}

export function isSoalJawabanSempurna(
  soal: any,
  jwbSiswa: any,
  detailJawaban?: Record<string, any>
): boolean {
  const bobot = typeof soal?.bobot === 'number' && soal.bobot > 0 ? soal.bobot : getSoalBobot(soal);
  const skor = hitungSkorSatuSoal(soal, jwbSiswa, detailJawaban);
  return skor >= bobot - 0.001;
}

/**
 * Nilai Remedial Akhir:
 * - Jika siswa sudah Tuntas (nilaiUtama >= kkm): nilai tetap nilaiUtama (tidak turun).
 * - Jika siswa Remedial (nilaiUtama < kkm): naik paling tinggi sampai batas KKM saja,
 *   dan tidak pernah lebih rendah dari nilai ujian utamanya.
 */
export function computeNilaiRemedialAkhir(
  nilaiUtama: number,
  skorRemedialMentah: number,
  kkm: number
): number {
  const utama = Number.isFinite(nilaiUtama) ? nilaiUtama : 0;
  const mentah = Number.isFinite(skorRemedialMentah) ? skorRemedialMentah : 0;
  const batasKkm = Number.isFinite(kkm) ? kkm : 75;
  if (utama >= batasKkm) return roundBobot(utama, 2);
  return roundBobot(Math.min(batasKkm, Math.max(utama, mentah)), 2);
}

/**
 * Konversi soal asli ujian utama menjadi struktur RemedialAiSoalItem agar seragam di runner & review.
 */
export function convertMainSoalToRemedialItem(soal: any, noUrut: number): RemedialAiSoalItem {
  return {
    id: `orig_${soal.id}`,
    source_soal_id: soal.id,
    source_no: noUrut,
    kesulitan: 'Sedang',
    tipe: soal.tipe || 'PG',
    pertanyaan: soal.pertanyaan || '',
    opsi_a: soal.opsi_a || '',
    opsi_b: soal.opsi_b || '',
    opsi_c: soal.opsi_c || '',
    opsi_d: soal.opsi_d || '',
    opsi_e: soal.opsi_e || '',
    kunci: soal.kunci || '',
    bobot: getSoalBobot(soal),
    pembahasan: '',
  };
}

/**
 * Membuang HTML soal/gambar base64 berukuran besar sebelum menyimpan hasil remedial siswa
 * ke tabel `pengaturan`. Soal asli (`orig_*`) akan otomatis di-hydrate dari tabel `soal`.
 */
export function compactRemedialItemsForStorage(items: RemedialAiSoalItem[]): RemedialAiSoalItem[] {
  if (!Array.isArray(items)) return [];
  const stripInlineDataImages = (html?: string) =>
    html ? html.replace(/src\s*=\s*["']data:image\/[^"']+["']/gi, 'src=""') : html;

  return items.map((item) => {
    if (String(item.id || '').startsWith('orig_') && item.source_soal_id) {
      return {
        id: item.id,
        source_soal_id: item.source_soal_id,
        source_no: item.source_no,
        kesulitan: item.kesulitan,
        tipe: item.tipe,
        pertanyaan: '',
        kunci: item.kunci,
        bobot: item.bobot,
        pembahasan: item.pembahasan || '',
      };
    }
    return {
      ...item,
      pertanyaan: stripInlineDataImages(item.pertanyaan) || '',
      opsi_a: stripInlineDataImages(item.opsi_a),
      opsi_b: stripInlineDataImages(item.opsi_b),
      opsi_c: stripInlineDataImages(item.opsi_c),
      opsi_d: stripInlineDataImages(item.opsi_d),
      opsi_e: stripInlineDataImages(item.opsi_e),
    };
  });
}

/**
 * Melengkapi kembali isi `pertanyaan` & `opsi_*` dari bank soal utama / bank AI jika
 * item hasil remedial tersimpan dalam bentuk ringkas (compact).
 */
export function hydrateRemedialItem(
  item: RemedialAiSoalItem,
  mainSoal: any[],
  aiBank: RemedialAiSoalItem[] = []
): RemedialAiSoalItem {
  if (!item) return item;
  const hasStrippedImg = [
    item.pertanyaan,
    item.opsi_a,
    item.opsi_b,
    item.opsi_c,
    item.opsi_d,
    item.opsi_e,
  ].some((v) => typeof v === 'string' && v.includes('src=""'));
  const needsHydration =
    !item.pertanyaan ||
    item.pertanyaan.trim().length === 0 ||
    hasStrippedImg;
  if (!needsHydration) return item;

  const isOrig = String(item.id || '').startsWith('orig_');

  const tryHydrateFromAi = (): RemedialAiSoalItem | null => {
    const aiMatch =
      aiBank.find((a) => a.id === item.id) ||
      (item.source_soal_id ? aiBank.find((a) => a.source_soal_id === item.source_soal_id) : undefined) ||
      (item.source_no ? aiBank.find((a) => a.source_no === item.source_no) : undefined);
    if (!aiMatch) return null;
    return {
      ...aiMatch,
      ...item,
      pertanyaan: aiMatch.pertanyaan || '',
      opsi_a: aiMatch.opsi_a || '',
      opsi_b: aiMatch.opsi_b || '',
      opsi_c: aiMatch.opsi_c || '',
      opsi_d: aiMatch.opsi_d || '',
      opsi_e: aiMatch.opsi_e || '',
    };
  };

  const tryHydrateFromMain = (): RemedialAiSoalItem | null => {
    const mainMatch = item.source_soal_id
      ? mainSoal.find((s) => s.id === item.source_soal_id)
      : undefined;
    if (!mainMatch) return null;
    return {
      ...convertMainSoalToRemedialItem(mainMatch, item.source_no),
      ...item,
      pertanyaan: mainMatch.pertanyaan || '',
      opsi_a: mainMatch.opsi_a || '',
      opsi_b: mainMatch.opsi_b || '',
      opsi_c: mainMatch.opsi_c || '',
      opsi_d: mainMatch.opsi_d || '',
      opsi_e: mainMatch.opsi_e || '',
      kunci: item.kunci || mainMatch.kunci || '',
      bobot: item.bobot || getSoalBobot(mainMatch),
    };
  };

  if (isOrig) {
    return tryHydrateFromMain() || tryHydrateFromAi() || item;
  }
  return tryHydrateFromAi() || tryHydrateFromMain() || item;
}
