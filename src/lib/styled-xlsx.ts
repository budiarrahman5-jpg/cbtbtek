export interface StyledCell {
  v: string | number;
  t?: 's' | 'n';
  /** Formula Excel dalam bahasa Inggris tanpa awalan '=' (misal: SUM(D6:AG6)) */
  f?: string;
  s?: {
    font?: {
      name?: string;
      sz?: number;
      bold?: boolean;
      italic?: boolean;
      color?: { rgb: string };
    };
    fill?: {
      patternType?: string;
      fgColor?: { rgb: string };
    };
    alignment?: {
      horizontal?: 'left' | 'center' | 'right';
      vertical?: 'top' | 'center' | 'bottom';
      wrapText?: boolean;
    };
    border?: {
      top?: { style: 'thin' | 'medium'; color: { rgb: string } };
      bottom?: { style: 'thin' | 'medium'; color: { rgb: string } };
      left?: { style: 'thin' | 'medium'; color: { rgb: string } };
      right?: { style: 'thin' | 'medium'; color: { rgb: string } };
    };
  };
}

export interface ConditionalFormatRule {
  /** Rentang sel Excel, misal: "D6:AG35" atau "AJ6:AJ35" */
  sqref: string;
  /** Rumus kondisi tanpa awalan '=', relatif terhadap sel kiri-atas sqref */
  formula: string;
  bg?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
}

export interface MergeRange {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

export interface StyledSheetOptions {
  sheetName: string;
  aoa: StyledCell[][];
  cols: Array<{ wch: number }>;
  rows: Array<{ hpt: number }>;
  merges?: MergeRange[];
  conditionalFormats?: ConditionalFormatRule[];
  landscape?: boolean;
}

export function colIndexToLetter(colIdx: number): string {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const mod = (n - 1) % 26;
    s = String.fromCharCode(65 + mod) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toArgb(rgb?: string, fallback = 'FF1E293B'): string {
  if (!rgb) return fallback;
  const clean = rgb.replace(/^#/, '').toUpperCase();
  if (clean.length === 8) return clean;
  if (clean.length === 6) return 'FF' + clean;
  return fallback;
}

// CRC32 Table (IEEE 802.3)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function buildZipStore(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = file.data;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + name)
    const localHdr = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHdr.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true);         // version needed (2.0)
    lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
    lv.setUint16(8, 0, true);          // compression: 0 (STORE)
    lv.setUint16(10, 0, true);         // mod time
    lv.setUint16(12, 0x5421, true);    // mod date
    lv.setUint32(14, crc, true);       // crc32
    lv.setUint32(18, size, true);      // compressed size
    lv.setUint32(22, size, true);      // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);         // extra length
    localHdr.set(nameBytes, 30);

    localParts.push(localHdr, dataBytes);

    // Central directory header (46 bytes + name)
    const centralHdr = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHdr.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true);         // version made by
    cv.setUint16(6, 20, true);         // version needed
    cv.setUint16(8, 0x0800, true);     // UTF-8 flag
    cv.setUint16(10, 0, true);         // compression: 0 (STORE)
    cv.setUint16(12, 0, true);         // mod time
    cv.setUint16(14, 0x5421, true);    // mod date
    cv.setUint32(16, crc, true);       // crc32
    cv.setUint32(20, size, true);      // compressed size
    cv.setUint32(24, size, true);      // uncompressed size
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);         // extra len
    cv.setUint16(32, 0, true);         // comment len
    cv.setUint16(34, 0, true);         // disk start
    cv.setUint16(36, 0, true);         // internal attr
    cv.setUint32(38, 0, true);         // external attr
    cv.setUint32(42, offset, true);    // relative offset
    centralHdr.set(nameBytes, 46);

    centralParts.push(centralHdr);
    offset += localHdr.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + 22;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

export function generateStyledXlsxBytes(opts: StyledSheetOptions): Uint8Array {
  const fonts: string[] = [
    `<font><sz val="9"/><color rgb="FF1E293B"/><name val="Calibri"/></font>`,
  ];
  const fontIndex = new Map<string, number>([['Calibri|9|0|0|FF1E293B', 0]]);

  // Excel requires fill 0 = none, fill 1 = gray125
  const fills: string[] = [
    `<fill><patternFill patternType="none"/></fill>`,
    `<fill><patternFill patternType="gray125"/></fill>`,
  ];
  const fillIndex = new Map<string, number>([['NONE', 0]]);

  const borders: string[] = [
    `<border><left/><right/><top/><bottom/><diagonal/></border>`,
  ];
  const borderIndex = new Map<string, number>([['NONE', 0]]);

  const cellXfs: string[] = [
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`,
  ];
  const xfIndex = new Map<string, number>();

  const getStyleIdx = (cell: StyledCell): number => {
    const s = cell.s;
    if (!s) return 0;

    // 1. Font
    const fName = s.font?.name || 'Calibri';
    const fSz = s.font?.sz ?? 9;
    const fBold = s.font?.bold ? 1 : 0;
    const fItalic = s.font?.italic ? 1 : 0;
    const fColor = toArgb(s.font?.color?.rgb, 'FF1E293B');
    const fKey = `${fName}|${fSz}|${fBold}|${fItalic}|${fColor}`;
    let fId = fontIndex.get(fKey);
    if (fId === undefined) {
      fId = fonts.length;
      fontIndex.set(fKey, fId);
      fonts.push(
        `<font>${fBold ? '<b/>' : ''}${fItalic ? '<i/>' : ''}<sz val="${fSz}"/><color rgb="${fColor}"/><name val="${escapeXml(fName)}"/></font>`
      );
    }

    // 2. Fill
    const fgRgb = s.fill?.fgColor?.rgb ? toArgb(s.fill.fgColor.rgb) : '';
    const flKey = fgRgb || 'NONE';
    let flId = fillIndex.get(flKey);
    if (flId === undefined) {
      flId = fills.length;
      fillIndex.set(flKey, flId);
      fills.push(
        `<fill><patternFill patternType="solid"><fgColor rgb="${fgRgb}"/><bgColor indexed="64"/></patternFill></fill>`
      );
    }

    // 3. Border (OOXML order: left, right, top, bottom, diagonal)
    const b = s.border;
    const sideXml = (tag: string, side?: { style: 'thin' | 'medium'; color: { rgb: string } }) => {
      if (!side) return `<${tag}/>`;
      return `<${tag} style="${side.style}"><color rgb="${toArgb(side.color.rgb, 'FFCBD5E1')}"/></${tag}>`;
    };
    const bKey = b
      ? `${b.left?.style || ''}:${b.left?.color?.rgb || ''}|${b.right?.style || ''}:${b.right?.color?.rgb || ''}|${b.top?.style || ''}:${b.top?.color?.rgb || ''}|${b.bottom?.style || ''}:${b.bottom?.color?.rgb || ''}`
      : 'NONE';
    let bId = borderIndex.get(bKey);
    if (bId === undefined) {
      bId = borders.length;
      borderIndex.set(bKey, bId);
      borders.push(
        `<border>${sideXml('left', b?.left)}${sideXml('right', b?.right)}${sideXml('top', b?.top)}${sideXml('bottom', b?.bottom)}<diagonal/></border>`
      );
    }

    // 4. Alignment & CellXf
    const hAlign = s.alignment?.horizontal || 'center';
    const vAlign = s.alignment?.vertical || 'center';
    const wrap = s.alignment?.wrapText ? 1 : 0;
    const xfKey = `${fId}|${flId}|${bId}|${hAlign}|${vAlign}|${wrap}`;
    let xId = xfIndex.get(xfKey);
    if (xId === undefined) {
      xId = cellXfs.length;
      xfIndex.set(xfKey, xId);
      cellXfs.push(
        `<xf numFmtId="0" fontId="${fId}" fillId="${flId}" borderId="${bId}" xfId="0" applyFont="1" applyFill="${flId > 0 ? 1 : 0}" applyBorder="${bId > 0 ? 1 : 0}" applyAlignment="1"><alignment horizontal="${hAlign}" vertical="${vAlign}" wrapText="${wrap}"/></xf>`
      );
    }

    return xId;
  };

  // Build worksheet rows XML
  const rowXmlList: string[] = [];
  for (let r = 0; r < opts.aoa.length; r++) {
    const rowCells = opts.aoa[r] || [];
    const ht = opts.rows[r]?.hpt ?? 14.5;
    const cellXmlList: string[] = [];

    for (let c = 0; c < rowCells.length; c++) {
      const cell = rowCells[c];
      if (!cell) continue;
      const ref = `${colIndexToLetter(c)}${r + 1}`;
      const sIdx = getStyleIdx(cell);
      const isNum = (cell.t === 'n' || typeof cell.v === 'number') && typeof cell.v === 'number' && Number.isFinite(cell.v);
      const rawFormula = cell.f ? cell.f.replace(/^=/, '').trim() : '';

      if (rawFormula) {
        const fXml = `<f>${escapeXml(rawFormula)}</f>`;
        if (isNum) {
          cellXmlList.push(`<c r="${ref}" s="${sIdx}">${fXml}<v>${cell.v}</v></c>`);
        } else {
          const strVal = String(cell.v ?? '');
          cellXmlList.push(
            `<c r="${ref}" s="${sIdx}" t="str">${fXml}<v>${escapeXml(strVal)}</v></c>`
          );
        }
      } else if (isNum) {
        cellXmlList.push(`<c r="${ref}" s="${sIdx}"><v>${cell.v}</v></c>`);
      } else {
        const strVal = String(cell.v ?? '');
        cellXmlList.push(
          `<c r="${ref}" s="${sIdx}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(strVal)}</t></is></c>`
        );
      }
    }

    rowXmlList.push(
      `<row r="${r + 1}" ht="${ht}" customHeight="1">${cellXmlList.join('')}</row>`
    );
  }

  // Columns XML
  const colsXml = opts.cols.length > 0
    ? `<cols>${opts.cols
        .map((col, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${col.wch}" customWidth="1"/>`)
        .join('')}</cols>`
    : '';

  // Merges XML
  const merges = opts.merges || [];
  const mergesXml = merges.length > 0
    ? `<mergeCells count="${merges.length}">${merges
        .map((m) => `<mergeCell ref="${colIndexToLetter(m.s.c)}${m.s.r + 1}:${colIndexToLetter(m.e.c)}${m.e.r + 1}"/>`)
        .join('')}</mergeCells>`
    : '';

  // Conditional Formatting & Differential Formats (dxfs)
  const cfRules = opts.conditionalFormats || [];
  const dxfs: string[] = [];
  const dxfIndex = new Map<string, number>();
  const cfGrouped = new Map<string, Array<{ formula: string; dxfId: number; priority: number }>>();
  let cfPriority = 1;

  for (const rule of cfRules) {
    const cleanFormula = (rule.formula || '').replace(/^=/, '').trim();
    if (!rule.sqref || !cleanFormula) continue;

    const bgArgb = rule.bg ? toArgb(rule.bg) : '';
    const colorArgb = rule.color ? toArgb(rule.color) : '';
    const boldFlag = rule.bold ? 1 : 0;
    const italicFlag = rule.italic ? 1 : 0;
    const dxfKey = `${bgArgb}|${colorArgb}|${boldFlag}|${italicFlag}`;

    let dxfId = dxfIndex.get(dxfKey);
    if (dxfId === undefined) {
      dxfId = dxfs.length;
      dxfIndex.set(dxfKey, dxfId);
      const fontParts: string[] = [];
      if (boldFlag) fontParts.push('<b/>');
      if (italicFlag) fontParts.push('<i/>');
      if (colorArgb) fontParts.push(`<color rgb="${colorArgb}"/>`);
      const fontXml = fontParts.length > 0 ? `<font>${fontParts.join('')}</font>` : '';
      const fillXml = bgArgb
        ? `<fill><patternFill patternType="solid"><fgColor rgb="${bgArgb}"/><bgColor rgb="${bgArgb}"/></patternFill></fill>`
        : '';
      dxfs.push(`<dxf>${fontXml}${fillXml}</dxf>`);
    }

    const list = cfGrouped.get(rule.sqref) || [];
    list.push({ formula: cleanFormula, dxfId, priority: cfPriority++ });
    cfGrouped.set(rule.sqref, list);
  }

  const conditionalFormattingXml = Array.from(cfGrouped.entries())
    .map(([sqref, rules]) => {
      const rulesXml = rules
        .map(
          (r) =>
            `<cfRule type="expression" dxfId="${r.dxfId}" priority="${r.priority}"><formula>${escapeXml(r.formula)}</formula></cfRule>`
        )
        .join('');
      return `<conditionalFormatting sqref="${escapeXml(sqref)}">${rulesXml}</conditionalFormatting>`;
    })
    .join('');

  const orientation = opts.landscape !== false ? 'landscape' : 'portrait';

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="14.5"/>` +
    colsXml +
    `<sheetData>${rowXmlList.join('')}</sheetData>` +
    mergesXml +
    conditionalFormattingXml +
    `<pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.2" footer="0.2"/>` +
    `<pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="0"/>` +
    `</worksheet>`;

  const dxfsXml = `<dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="${fonts.length}">${fonts.join('')}</fonts>` +
    `<fills count="${fills.length}">${fills.join('')}</fills>` +
    `<borders count="${borders.length}">${borders.join('')}</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${cellXfs.length}">${cellXfs.join('')}</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
    dxfsXml +
    `</styleSheet>`;

  const safeSheetName = escapeXml((opts.sheetName || 'Analisis Matriks').slice(0, 31));

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/></sheets>` +
    `<calcPr calcId="191029" fullCalcOnLoad="1"/>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const enc = new TextEncoder();
  return buildZipStore([
    { name: '[Content_Types].xml', data: enc.encode(contentTypesXml) },
    { name: '_rels/.rels', data: enc.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: enc.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', data: enc.encode(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheetXml) },
  ]);
}

export function downloadStyledXlsx(fileName: string, opts: StyledSheetOptions): void {
  const bytes = generateStyledXlsxBytes(opts);
  const blob = new Blob([bytes as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
