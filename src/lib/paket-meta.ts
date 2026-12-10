import { supabase } from '@/lib/supabase';

export const DEFAULT_JENIS_UJIAN = ['Ulangan Harian', 'ASTS', 'ASAS'];
export const PENGATURAN_KEY_JENIS_UJIAN = 'jenis_ujian_list';
export const PENGATURAN_KEY_PAKET_META = 'paket_meta_config';

export interface PaketMetaItem {
  jenis_ujian?: string;
  kelas_ids?: string[]; // Kosong / undefined = tampil untuk Semua Kelas
}

export type PaketMetaMap = Record<string, PaketMetaItem>;

export async function fetchPaketMetaAndJenis(): Promise<{
  jenisList: string[];
  metaMap: PaketMetaMap;
}> {
  try {
    const { data } = await supabase
      .from('pengaturan')
      .select('kunci, nilai')
      .in('kunci', [PENGATURAN_KEY_JENIS_UJIAN, PENGATURAN_KEY_PAKET_META]);

    let jenisList: string[] = [...DEFAULT_JENIS_UJIAN];
    let metaMap: PaketMetaMap = {};

    (data || []).forEach((row: any) => {
      if (row.kunci === PENGATURAN_KEY_JENIS_UJIAN && row.nilai) {
        try {
          const parsed = JSON.parse(row.nilai);
          if (Array.isArray(parsed) && parsed.length > 0) {
            jenisList = parsed
              .map((s: any) => String(s || '').trim())
              .filter(Boolean);
          }
        } catch {}
      } else if (row.kunci === PENGATURAN_KEY_PAKET_META && row.nilai) {
        try {
          const parsed = JSON.parse(row.nilai);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            metaMap = parsed;
          }
        } catch {}
      }
    });

    return { jenisList, metaMap };
  } catch (err) {
    console.warn('Gagal mengambil metadata paket & jenis ujian:', err);
    return { jenisList: [...DEFAULT_JENIS_UJIAN], metaMap: {} };
  }
}

export async function saveJenisUjianList(jenisList: string[]) {
  const clean = Array.from(
    new Set(jenisList.map((s) => String(s || '').trim()).filter(Boolean))
  );
  return supabase.from('pengaturan').upsert(
    {
      kunci: PENGATURAN_KEY_JENIS_UJIAN,
      nilai: JSON.stringify(clean.length > 0 ? clean : DEFAULT_JENIS_UJIAN),
    },
    { onConflict: 'kunci' }
  );
}

export async function savePaketMetaConfig(metaMap: PaketMetaMap) {
  return supabase.from('pengaturan').upsert(
    {
      kunci: PENGATURAN_KEY_PAKET_META,
      nilai: JSON.stringify(metaMap || {}),
    },
    { onConflict: 'kunci' }
  );
}

/**
 * Mengecek apakah sebuah paket ujian boleh tampil untuk siswa/kelas tertentu.
 * Jika kelas_ids kosong atau tidak diatur, paket dianggap berlaku untuk SEMUA KELAS.
 */
export function isPaketVisibleForKelas(
  metaMap: PaketMetaMap,
  paketId: string,
  kelasId?: string | null
): boolean {
  const meta = metaMap?.[paketId];
  if (!meta || !Array.isArray(meta.kelas_ids) || meta.kelas_ids.length === 0) {
    return true;
  }
  if (!kelasId) return false;
  return meta.kelas_ids.includes(kelasId);
}
