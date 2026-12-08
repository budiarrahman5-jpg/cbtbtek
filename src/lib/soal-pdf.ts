import {
  formatBobot,
  formatSoalHtml,
  getSoalBobot,
  normalizeBenarSalahKey,
  normalizeSoalList,
} from '@/lib/soal-helper';

export type KunciPdfMode = 'tanpa_kunci' | 'dengan_kunci' | 'lampiran_akhir';

export interface ExportSoalPdfOptions {
  namaPaket: string;
  deskripsiPaket?: string;
  durasiMenit?: number;
  soalList: any[];
  kunciMode: KunciPdfMode;
  tampilkanKop: boolean;
  tampilkanTipeBobot: boolean;
  ukuranKertas: 'A4' | 'F4';
  namaAplikasi?: string;
  logoUrl?: string;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveAbsoluteUrl(url?: string): string {
  if (!url) return '';
  const clean = url.trim();
  if (!clean) return '';
  if (/^(?:data:|https?:|blob:)/i.test(clean)) return clean;
  if (typeof window !== 'undefined') {
    try {
      return new URL(clean, window.location.origin).href;
    } catch {
      return clean;
    }
  }
  return clean;
}

/**
 * Mengekstrak URL gambar asli dari kolom `gambar_url` (mengabaikan marker internal __BENAR_SALAH__ / __BOBOT__).
 */
function extractRealImageUrl(rawGambarUrl?: any): string {
  if (typeof rawGambarUrl !== 'string' || !rawGambarUrl.trim()) return '';
  const stripped = rawGambarUrl
    .replace(/__BENAR_SALAH__/g, '')
    .replace(/__BOBOT:[0-9.]+__/g, '')
    .replace(/^\|+|\|+$/g, '')
    .replace(/\|{2,}/g, '|')
    .trim();
  if (!stripped) return '';
  const firstPart = stripped.split('|')[0].trim();
  if (/^(?:https?:\/\/|\/|data:image\/)/i.test(firstPart)) {
    return resolveAbsoluteUrl(firstPart);
  }
  return '';
}

/**
 * Memastikan seluruh src gambar relatif di dalam HTML soal berubah menjadi URL absolut
 * agar tampil 100% sempurna di dalam iframe cetak PDF.
 */
function normalizeHtmlImagesForPrint(rawHtml: any): string {
  const cleaned = formatSoalHtml(rawHtml);
  if (!cleaned) return '';
  return cleaned.replace(
    /(<img\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'][^>]*>)/gi,
    (_match, prefix, srcVal, suffix) => {
      const absSrc = resolveAbsoluteUrl(srcVal);
      return `${prefix}${absSrc}${suffix}`;
    }
  );
}

function isEmptyOptionHtml(val: any): boolean {
  if (val === undefined || val === null) return true;
  const s = String(val).trim();
  if (!s) return true;
  if (s === '<p><br></p>' || s === '<p></p>' || s === '<br>') return true;
  return false;
}

interface ParsedMenjodohkan {
  premis: Array<{ id: string; text: string }>;
  respons: Array<{ id: string; text: string }>;
  kunciPairs: Array<{ premisId: string; responsId: string }>;
}

function parseMenjodohkanData(soal: any): ParsedMenjodohkan {
  try {
    const rawP = typeof soal.opsi_a === 'string' ? JSON.parse(soal.opsi_a || '[]') : soal.opsi_a;
    const rawR = typeof soal.opsi_b === 'string' ? JSON.parse(soal.opsi_b || '[]') : soal.opsi_b;
    const rawK = typeof soal.kunci === 'string' ? JSON.parse(soal.kunci || '[]') : soal.kunci;

    if (Array.isArray(rawP) && rawP.length > 0) {
      const premis = rawP
        .filter((p: any) => p && typeof p.id !== 'undefined')
        .map((p: any) => ({ id: String(p.id), text: String(p.text || '') }));
      const respons = (Array.isArray(rawR) ? rawR : [])
        .filter((r: any) => r && typeof r.id !== 'undefined')
        .map((r: any) => ({ id: String(r.id), text: String(r.text || '') }));
      const kunciPairs = (Array.isArray(rawK) ? rawK : [])
        .filter((k: any) => k && k.premisId && k.responsId)
        .map((k: any) => ({ premisId: String(k.premisId), responsId: String(k.responsId) }));
      return { premis, respons, kunciPairs };
    }
  } catch {
    // fallback legacy pipe-separated format
  }

  const legacyP = String(soal.opsi_a || '')
    .split('|')
    .map((t, i) => ({ id: `lp-${i}`, text: t.trim() }))
    .filter((p) => p.text);
  const legacyR = String(soal.opsi_b || '')
    .split('|')
    .map((t, i) => ({ id: `lr-${i}`, text: t.trim() }))
    .filter((r) => r.text);
  const legacyPairs = legacyP.map((p, i) => ({
    premisId: p.id,
    responsId: legacyR[i]?.id || '',
  })).filter((x) => x.responsId);

  return { premis: legacyP, respons: legacyR, kunciPairs: legacyPairs };
}

function stripTagsToPlain(html: string): string {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSoalPdfHtml(opts: ExportSoalPdfOptions): string {
  const soalList = normalizeSoalList(opts.soalList || []);
  const showInlineKey = opts.kunciMode === 'dengan_kunci';
  const showAppendixKey = opts.kunciMode === 'lampiran_akhir';
  const pageSizeCss = opts.ukuranKertas === 'F4' ? '215mm 330mm' : '210mm 297mm';

  const appName = opts.namaAplikasi?.trim() || 'CBT B-TEK';
  const logoAbs = resolveAbsoluteUrl(opts.logoUrl || '/logo.png');
  const totalBobot = soalList.reduce((acc, s) => acc + getSoalBobot(s), 0);

  const labelMode =
    opts.kunciMode === 'dengan_kunci'
      ? 'Naskah Soal + Kunci Jawaban'
      : opts.kunciMode === 'lampiran_akhir'
        ? 'Naskah Soal + Lampiran Kunci'
        : 'Naskah Soal Ujian';

  // Kop Header HTML
  const kopHtml = opts.tampilkanKop
    ? `
      <div class="kop-box">
        <div class="kop-top">
          ${logoAbs ? `<img src="${escapeHtml(logoAbs)}" alt="Logo" class="kop-logo" onerror="this.style.display='none'" />` : ''}
          <div class="kop-center">
            <div class="kop-app">${escapeHtml(appName)}</div>
            <div class="kop-title">${escapeHtml(opts.namaPaket || 'Naskah Soal Ujian')}</div>
            ${opts.deskripsiPaket ? `<div class="kop-desc">${escapeHtml(opts.deskripsiPaket)}</div>` : ''}
          </div>
          ${logoAbs ? `<div class="kop-spacer"></div>` : ''}
        </div>
        <div class="kop-meta">
          <div><strong>Jumlah Soal:</strong> ${soalList.length} Butir</div>
          ${opts.durasiMenit ? `<div><strong>Alokasi Waktu:</strong> ${opts.durasiMenit} Menit</div>` : ''}
          <div><strong>Format:</strong> ${escapeHtml(labelMode)}</div>
        </div>
        ${
          !showInlineKey
            ? `
          <div class="identitas-grid">
            <div class="identitas-item"><span>Nama Peserta</span><span class="identitas-line">: ..................................................</span></div>
            <div class="identitas-item"><span>Kelas / No. Absen</span><span class="identitas-line">: .............................. / .........</span></div>
          </div>
        `
            : ''
        }
      </div>
    `
    : `
      <div class="simple-header">
        <div class="simple-title">${escapeHtml(opts.namaPaket || 'Naskah Soal Ujian')}</div>
        <div class="simple-sub">Total ${soalList.length} Soal${opts.durasiMenit ? ` • Durasi ${opts.durasiMenit} Menit` : ''} • ${escapeHtml(labelMode)}</div>
      </div>
    `;

  // Render setiap butir soal
  const soalBlocksHtml = soalList
    .map((soal, idx) => {
      const no = idx + 1;
      const tipe = soal.tipe || 'PG';
      const bobotStr = formatBobot(getSoalBobot(soal));
      const pertanyaanHtml = normalizeHtmlImagesForPrint(soal.pertanyaan);
      const extraImg = extractRealImageUrl(soal.gambar_url);

      let bodyHtml = '';

      if (tipe === 'PG' || tipe === 'PG Kompleks') {
        const keys =
          tipe === 'PG Kompleks'
            ? String(soal.kunci || '')
                .split(',')
                .map((k) => k.trim().toUpperCase())
                .filter(Boolean)
            : [String(soal.kunci || '').trim().toUpperCase()].filter(Boolean);

        const optionsHtml = ['a', 'b', 'c', 'd', 'e']
          .map((opt) => {
            const rawOpt = soal[`opsi_${opt}`];
            if (isEmptyOptionHtml(rawOpt)) return '';
            const optUpper = opt.toUpperCase();
            const isKey = showInlineKey && keys.includes(optUpper);
            const optHtml = normalizeHtmlImagesForPrint(rawOpt);

            return `
              <div class="opsi-row ${isKey ? 'opsi-key' : ''}">
                <div class="opsi-letter ${isKey ? 'opsi-letter-key' : ''}">${optUpper}</div>
                <div class="opsi-content cbt-print-text">${optHtml}</div>
                ${isKey ? `<div class="key-pill">✓ KUNCI</div>` : ''}
              </div>
            `;
          })
          .filter(Boolean)
          .join('');

        bodyHtml = `
          ${
            tipe === 'PG Kompleks' && !showInlineKey
              ? `<div class="soal-hint">*Pilih lebih dari satu jawaban yang benar.</div>`
              : ''
          }
          <div class="opsi-list">${optionsHtml}</div>
        `;
      } else if (tipe === 'Benar/Salah') {
        const keyNorm = normalizeBenarSalahKey(soal.kunci);
        bodyHtml = `
          <div class="bs-grid">
            ${(['BENAR', 'SALAH'] as const)
              .map((val) => {
                const isKey = showInlineKey && keyNorm === val;
                const label = val === 'BENAR' ? 'Benar' : 'Salah';
                return `
                  <div class="bs-box ${isKey ? 'bs-box-key' : ''}">
                    <span class="bs-check">${isKey ? '☑' : '☐'}</span>
                    <span class="bs-label">${label}</span>
                    ${isKey ? `<span class="key-pill">✓ KUNCI</span>` : ''}
                  </div>
                `;
              })
              .join('')}
          </div>
        `;
      } else if (tipe === 'Menjodohkan') {
        const parsed = parseMenjodohkanData(soal);
        if (showInlineKey) {
          const pairRows = parsed.kunciPairs
            .map((pair, pIdx) => {
              const p = parsed.premis.find((x) => x.id === pair.premisId);
              const r = parsed.respons.find((x) => x.id === pair.responsId);
              return `
                <tr>
                  <td class="jdh-no">${pIdx + 1}</td>
                  <td class="cbt-print-text">${normalizeHtmlImagesForPrint(p?.text || '-')}</td>
                  <td class="jdh-arrow">→</td>
                  <td class="cbt-print-text">${normalizeHtmlImagesForPrint(r?.text || '-')}</td>
                </tr>
              `;
            })
            .join('');

          bodyHtml = `
            <div class="kunci-box">
              <div class="kunci-box-title">Pasangan Kunci Jawaban Benar:</div>
              <table class="jdh-table">
                <thead>
                  <tr>
                    <th style="width:28px;">No</th>
                    <th>Premis (Kiri)</th>
                    <th style="width:26px;"></th>
                    <th>Respons (Kanan)</th>
                  </tr>
                </thead>
                <tbody>${pairRows || '<tr><td colspan="4">-</td></tr>'}</tbody>
              </table>
            </div>
          `;
        } else {
          const maxLen = Math.max(parsed.premis.length, parsed.respons.length);
          const rowsHtml = Array.from({ length: maxLen }, (_, rIdx) => {
            const p = parsed.premis[rIdx];
            const r = parsed.respons[rIdx];
            return `
              <tr>
                <td class="jdh-no">${p ? rIdx + 1 : ''}</td>
                <td class="cbt-print-text">${p ? normalizeHtmlImagesForPrint(p.text) : ''}</td>
                <td class="jdh-no">${r ? String.fromCharCode(65 + rIdx) : ''}</td>
                <td class="cbt-print-text">${r ? normalizeHtmlImagesForPrint(r.text) : ''}</td>
              </tr>
            `;
          }).join('');

          bodyHtml = `
            <div class="soal-hint">*Pasangkan pernyataan di Kolom A dengan jawaban yang tepat di Kolom B.</div>
            <table class="jdh-table">
              <thead>
                <tr>
                  <th style="width:28px;">No</th>
                  <th>Kolom A (Premis)</th>
                  <th style="width:28px;">Huruf</th>
                  <th>Kolom B (Respons)</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          `;
        }
      } else {
        // Isian atau Essay
        if (showInlineKey) {
          bodyHtml = `
            <div class="kunci-box">
              <div class="kunci-box-title">Kunci Jawaban / Pedoman Penilaian (${escapeHtml(tipe)}):</div>
              <div class="cbt-print-text">${normalizeHtmlImagesForPrint(soal.kunci || '-')}</div>
            </div>
          `;
        } else {
          const lineCount = tipe === 'Essay' ? 4 : 1;
          const lines = Array.from({ length: lineCount }, () => `<div class="answer-line"></div>`).join('');
          bodyHtml = `
            <div class="answer-space">
              <div class="answer-label">Jawaban:</div>
              ${lines}
            </div>
          `;
        }
      }

      return `
        <div class="soal-card">
          <div class="soal-grid">
            <div class="soal-num">${no}.</div>
            <div class="soal-body">
              ${
                opts.tampilkanTipeBobot
                  ? `<div class="soal-meta-row"><span class="meta-badge">${escapeHtml(tipe)}</span><span class="meta-bobot">Bobot: ${escapeHtml(bobotStr)}</span></div>`
                  : ''
              }
              <div class="soal-question cbt-print-text">${pertanyaanHtml}</div>
              ${
                extraImg
                  ? `<div class="soal-extra-img"><img src="${escapeHtml(extraImg)}" alt="Gambar Soal ${no}" /></div>`
                  : ''
              }
              ${bodyHtml}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  // Halaman Lampiran Kunci Jawaban Terpisah (jika dipilih 'lampiran_akhir')
  let appendixHtml = '';
  if (showAppendixKey) {
    const appendixRows = soalList
      .map((soal, idx) => {
        const no = idx + 1;
        const tipe = soal.tipe || 'PG';
        const bobotStr = formatBobot(getSoalBobot(soal));
        let keyDisplay = '-';

        if (tipe === 'PG' || tipe === 'PG Kompleks') {
          keyDisplay = escapeHtml(String(soal.kunci || '-').toUpperCase());
        } else if (tipe === 'Benar/Salah') {
          const norm = normalizeBenarSalahKey(soal.kunci);
          keyDisplay = norm === 'BENAR' ? 'Benar' : norm === 'SALAH' ? 'Salah' : '-';
        } else if (tipe === 'Menjodohkan') {
          const parsed = parseMenjodohkanData(soal);
          const pairText = parsed.kunciPairs
            .map((pair) => {
              const pIdx = parsed.premis.findIndex((p) => p.id === pair.premisId);
              const rIdx = parsed.respons.findIndex((r) => r.id === pair.responsId);
              if (pIdx !== -1 && rIdx !== -1) {
                return `${pIdx + 1} → ${String.fromCharCode(65 + rIdx)}`;
              }
              return '';
            })
            .filter(Boolean)
            .join(', ');
          keyDisplay = escapeHtml(pairText || '-');
        } else {
          const plain = stripTagsToPlain(String(soal.kunci || ''));
          keyDisplay = escapeHtml(plain || '-');
        }

        return `
          <tr>
            <td style="text-align:center;font-weight:700;">${no}</td>
            <td style="text-align:center;">${escapeHtml(tipe)}</td>
            <td style="text-align:center;">${escapeHtml(bobotStr)}</td>
            <td class="cbt-print-text" style="font-weight:700;">${keyDisplay}</td>
          </tr>
        `;
      })
      .join('');

    appendixHtml = `
      <div class="appendix-page">
        <div class="appendix-title">LAMPIRAN KUNCI JAWABAN &amp; PEDOMAN SKOR</div>
        <div class="appendix-sub">
          Paket: ${escapeHtml(opts.namaPaket || '-')} • Total Soal: ${soalList.length} • Total Bobot: ${escapeHtml(formatBobot(totalBobot))}
        </div>
        <table class="appendix-table">
          <thead>
            <tr>
              <th style="width:42px;">No</th>
              <th style="width:105px;">Tipe Soal</th>
              <th style="width:65px;">Bobot</th>
              <th>Kunci Jawaban</th>
            </tr>
          </thead>
          <tbody>${appendixRows}</tbody>
        </table>
      </div>
    `;
  }

  return `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(opts.namaPaket || 'Naskah Soal')} - ${escapeHtml(labelMode)}</title>
        <style>
          @page {
            size: ${pageSizeCss};
            margin: 13mm 14mm 15mm 14mm;
          }
          *, *::before, *::after {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html, body {
            margin: 0;
            padding: 0;
            background: #ffffff;
            color: #0f172a;
            font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
            font-size: 10.5pt;
            line-height: 1.48;
          }
          .kop-box {
            border-bottom: 3px double #0f172a;
            padding-bottom: 10px;
            margin-bottom: 16px;
          }
          .kop-top {
            display: flex;
            align-items: center;
            gap: 14px;
            margin-bottom: 8px;
          }
          .kop-logo {
            width: 56px;
            height: 56px;
            object-fit: contain;
            flex-shrink: 0;
          }
          .kop-spacer {
            width: 56px;
            flex-shrink: 0;
          }
          .kop-center {
            flex: 1;
            text-align: center;
          }
          .kop-app {
            font-size: 10pt;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.6px;
            color: #334155;
          }
          .kop-title {
            font-size: 14pt;
            font-weight: 900;
            text-transform: uppercase;
            color: #0f172a;
            margin-top: 2px;
          }
          .kop-desc {
            font-size: 9pt;
            color: #475569;
            margin-top: 2px;
          }
          .kop-meta {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            gap: 14px;
            font-size: 9pt;
            color: #334155;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 5px 10px;
          }
          .identitas-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            margin-top: 10px;
            font-size: 9.5pt;
            font-weight: 600;
          }
          .identitas-item {
            display: flex;
            align-items: baseline;
            gap: 6px;
          }
          .identitas-line {
            font-weight: 400;
            color: #475569;
          }
          .simple-header {
            border-bottom: 2px solid #1e293b;
            padding-bottom: 8px;
            margin-bottom: 14px;
          }
          .simple-title {
            font-size: 13pt;
            font-weight: 900;
            color: #0f172a;
          }
          .simple-sub {
            font-size: 9pt;
            color: #475569;
            margin-top: 2px;
          }
          .soal-card {
            margin-bottom: 14px;
            padding-bottom: 12px;
            border-bottom: 1px solid #e2e8f0;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .soal-card:last-child {
            border-bottom: none;
          }
          .soal-grid {
            display: flex;
            align-items: flex-start;
            gap: 8px;
          }
          .soal-num {
            width: 26px;
            flex-shrink: 0;
            font-weight: 800;
            color: #0f172a;
            text-align: right;
            padding-top: 1px;
          }
          .soal-body {
            flex: 1;
            min-width: 0;
          }
          .soal-meta-row {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 4px;
          }
          .meta-badge {
            font-size: 7.5pt;
            font-weight: 700;
            text-transform: uppercase;
            background: #f1f5f9;
            color: #334155;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            padding: 1px 6px;
          }
          .meta-bobot {
            font-size: 8pt;
            font-weight: 700;
            color: #4f46e5;
          }
          .soal-question {
            margin-bottom: 8px;
            color: #0f172a;
          }
          .soal-extra-img {
            margin: 6px 0 8px 0;
          }
          .cbt-print-text,
          .cbt-print-text p,
          .cbt-print-text li,
          .cbt-print-text div:not(.katex):not(.katex *) {
            text-align: left !important;
            word-break: normal !important;
            overflow-wrap: break-word;
            hyphens: none !important;
          }
          .cbt-print-text p {
            margin: 0 0 6px 0;
          }
          .cbt-print-text p:last-child {
            margin-bottom: 0;
          }
          .cbt-print-text img,
          .soal-extra-img img {
            max-width: 100% !important;
            max-height: 115mm !important;
            width: auto;
            height: auto !important;
            object-fit: contain;
            border-radius: 4px;
            margin: 4px 0;
            display: block;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .cbt-print-text table {
            border-collapse: collapse;
            max-width: 100%;
            margin: 6px 0;
            font-size: 9.5pt;
          }
          .cbt-print-text table th,
          .cbt-print-text table td {
            border: 1px solid #94a3b8;
            padding: 4px 6px;
          }
          .soal-hint {
            font-size: 8.5pt;
            font-style: italic;
            color: #475569;
            margin-bottom: 6px;
          }
          .opsi-list {
            display: flex;
            flex-direction: column;
            gap: 5px;
          }
          .opsi-row {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            padding: 4px 7px;
            border-radius: 6px;
            border: 1px solid transparent;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .opsi-key {
            background: #ecfdf5;
            border-color: #10b981;
          }
          .opsi-letter {
            width: 20px;
            height: 20px;
            border-radius: 4px;
            border: 1px solid #94a3b8;
            background: #f8fafc;
            color: #1e293b;
            font-weight: 800;
            font-size: 9pt;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            margin-top: 1px;
          }
          .opsi-letter-key {
            background: #059669;
            border-color: #059669;
            color: #ffffff;
          }
          .opsi-content {
            flex: 1;
            min-width: 0;
          }
          .opsi-content img {
            max-height: 65mm !important;
          }
          .key-pill {
            font-size: 7.5pt;
            font-weight: 800;
            background: #059669;
            color: #ffffff;
            padding: 1px 6px;
            border-radius: 999px;
            flex-shrink: 0;
            margin-top: 2px;
          }
          .bs-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            max-width: 340px;
          }
          .bs-box {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 6px 10px;
            border: 1px solid #94a3b8;
            border-radius: 6px;
            font-weight: 700;
            font-size: 9.5pt;
          }
          .bs-box-key {
            background: #ecfdf5;
            border-color: #059669;
            color: #065f46;
          }
          .bs-check {
            font-size: 12pt;
            line-height: 1;
          }
          .jdh-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 9.5pt;
            margin-top: 4px;
          }
          .jdh-table th,
          .jdh-table td {
            border: 1px solid #94a3b8;
            padding: 5px 7px;
            vertical-align: top;
          }
          .jdh-table th {
            background: #f1f5f9;
            font-weight: 800;
            text-align: left;
          }
          .jdh-no {
            text-align: center;
            font-weight: 800;
            background: #f8fafc;
          }
          .jdh-arrow {
            text-align: center;
            font-weight: 900;
            color: #4f46e5;
          }
          .kunci-box {
            margin-top: 6px;
            padding: 7px 10px;
            background: #ecfdf5;
            border: 1px solid #10b981;
            border-radius: 6px;
            font-size: 9.5pt;
          }
          .kunci-box-title {
            font-size: 8pt;
            font-weight: 800;
            text-transform: uppercase;
            color: #047857;
            margin-bottom: 4px;
          }
          .answer-space {
            margin-top: 8px;
          }
          .answer-label {
            font-size: 8.5pt;
            font-weight: 700;
            color: #475569;
            margin-bottom: 4px;
          }
          .answer-line {
            border-bottom: 1px dotted #64748b;
            height: 22px;
          }
          .appendix-page {
            page-break-before: always;
            break-before: page;
            padding-top: 4px;
          }
          .appendix-title {
            text-align: center;
            font-size: 13pt;
            font-weight: 900;
            text-transform: uppercase;
            color: #0f172a;
          }
          .appendix-sub {
            text-align: center;
            font-size: 9pt;
            color: #475569;
            margin: 3px 0 14px 0;
          }
          .appendix-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 9.5pt;
          }
          .appendix-table th,
          .appendix-table td {
            border: 1px solid #64748b;
            padding: 5px 8px;
            vertical-align: top;
          }
          .appendix-table th {
            background: #1e1b4b;
            color: #ffffff;
            font-weight: 800;
            text-align: center;
          }
        </style>
      </head>
      <body>
        ${kopHtml}
        <div class="soal-wrapper">
          ${soalBlocksHtml}
        </div>
        ${appendixHtml}
      </body>
    </html>
  `;
}

/**
 * Membuka dokumen naskah soal pada iframe cetak terisolasi, menyalin CSS KaTeX aktif,
 * menunggu seluruh gambar (base64 & URL) selesai dimuat 100%, lalu memanggil dialog Simpan PDF / Cetak.
 */
export async function printSoalToPdf(opts: ExportSoalPdfOptions): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!opts.soalList || opts.soalList.length === 0) {
    alert('Tidak ada soal pada paket ini untuk diunduh ke PDF.');
    return;
  }

  const oldIframe = document.getElementById('cbt-soal-pdf-frame');
  if (oldIframe) oldIframe.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'cbt-soal-pdf-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    throw new Error('Gagal menyiapkan jendela cetak PDF.');
  }

  const html = buildSoalPdfHtml(opts);
  doc.open();
  doc.write(html);
  doc.close();

  // Salin stylesheet (termasuk KaTeX CSS & font rumus) dari halaman induk ke iframe
  try {
    const parentLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
    parentLinks.forEach((lnk) => {
      const href = lnk.getAttribute('href');
      if (href) {
        const clone = doc.createElement('link');
        clone.rel = 'stylesheet';
        clone.href = resolveAbsoluteUrl(href);
        doc.head.appendChild(clone);
      }
    });

    const parentStyles = Array.from(document.querySelectorAll('style'));
    parentStyles.forEach((st) => {
      if (st.textContent && st.textContent.includes('katex')) {
        const clone = doc.createElement('style');
        clone.textContent = st.textContent;
        doc.head.appendChild(clone);
      }
    });
  } catch (e) {
    console.warn('Gagal menyalin stylesheet KaTeX:', e);
  }

  // Tunggu seluruh gambar di dalam soal & opsi selesai dimuat penuh (maks 8 detik agar tidak hang)
  await new Promise<void>((resolve) => {
    const imgs = Array.from(doc.querySelectorAll('img'));
    if (imgs.length === 0) {
      setTimeout(resolve, 250);
      return;
    }

    let settled = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setTimeout(resolve, 250);
    };

    const timer = setTimeout(finish, 8000);

    const onOneDone = () => {
      settled++;
      if (settled >= imgs.length) {
        clearTimeout(timer);
        finish();
      }
    };

    imgs.forEach((img) => {
      if (img.complete && img.naturalWidth > 0) {
        onOneDone();
      } else if (img.complete) {
        // Selesai tapi gagal/kosong
        onOneDone();
      } else {
        img.addEventListener('load', onOneDone, { once: true });
        img.addEventListener('error', onOneDone, { once: true });
      }
    });
  });

  // Trigger Print / Save as PDF
  const win = iframe.contentWindow;
  if (win) {
    win.focus();
    win.print();
  }

  // Bersihkan iframe setelah proses cetak selesai
  setTimeout(() => {
    const el = document.getElementById('cbt-soal-pdf-frame');
    if (el) el.remove();
  }, 60000);
}
