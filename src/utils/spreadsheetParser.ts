import type {
  DetectedColumnMap,
  SearchSummary,
  SheetTabMeta,
  StockItem,
  StockStatusFilter,
  TabSyncMode,
} from '../types/inventory';

const INDONESIAN_DAYS = [
  'MINGGU',
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
];

const INDONESIAN_MONTHS = [
  ['JAN', 'JANUARI'],
  ['FEB', 'FEBRUARI'],
  ['MAR', 'MARET'],
  ['APR', 'APRIL'],
  ['MEI', 'MAY'],
  ['JUN', 'JUNI'],
  ['JUL', 'JULI'],
  ['AGU', 'AGT', 'AGUSTUS', 'AUG'],
  ['SEP', 'SEPT', 'SEPTEMBER'],
  ['OKT', 'OKTOBER', 'OCT'],
  ['NOV', 'NOVEMBER'],
  ['DES', 'DESEMBER', 'DEC'],
];

/**
 * Extracts Google Spreadsheet ID and optional gid from a URL or raw ID string.
 */
export function extractSpreadsheetInfo(
  input: string
): { spreadsheetId: string; gid: number | null } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match /spreadsheets/d/<ID>
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
  const gid = gidMatch ? Number.parseInt(gidMatch[1], 10) : null;

  if (urlMatch) {
    return {
      spreadsheetId: urlMatch[1],
      gid: Number.isNaN(gid) ? null : gid,
    };
  }

  // Allow raw spreadsheet ID if it has no spaces or slashes and is >= 15 chars
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return {
      spreadsheetId: trimmed,
      gid: null,
    };
  }

  return null;
}

/**
 * Converts a 0-based column index to an Excel/Sheets column letter (0 -> A, 26 -> AA).
 */
export function colIndexToLetter(index: number): string {
  if (index < 0) return '';
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(value: unknown): string {
  return normalizeText(value).toUpperCase();
}

/**
 * Selects the target sheet tab inside a spreadsheet based on sync mode and today's date/day.
 */
export function selectTargetSheet(
  sheets: SheetTabMeta[],
  mode: TabSyncMode,
  manualTitle?: string,
  urlGid?: number | null,
  referenceDate: Date = new Date()
): SheetTabMeta | null {
  if (!sheets || sheets.length === 0) return null;

  const visible = sheets.filter((s) => !s.hidden);
  const pool = visible.length > 0 ? visible : sheets;

  if (mode === 'manual' && manualTitle) {
    const exact = pool.find(
      (s) => normalizeHeader(s.title) === normalizeHeader(manualTitle)
    );
    if (exact) return exact;
  }

  if (mode === 'gid' && urlGid !== null && urlGid !== undefined) {
    const byGid = sheets.find((s) => s.sheetId === urlGid);
    if (byGid) return byGid;
  }

  if (mode === 'first') {
    return pool[0];
  }

  if (mode === 'latest') {
    return pool[pool.length - 1];
  }

  // 'auto': Match today's date first, then today's Indonesian day name, else newest/last visible tab
  const dayNum = referenceDate.getDate();
  const monthIdx = referenceDate.getMonth();
  const yearNum = referenceDate.getFullYear();
  const dayStr = String(dayNum);
  const dayPadded = dayStr.padStart(2, '0');
  const monthPadded = String(monthIdx + 1).padStart(2, '0');
  const monthNames = INDONESIAN_MONTHS[monthIdx] ?? [];
  const todayDayName = INDONESIAN_DAYS[referenceDate.getDay()];

  // 1) Exact or partial date match in tab title (e.g. "16 DES", "16/12", "2026-12-16", "16-12-2026")
  const dateMatch = pool.find((s) => {
    const upper = normalizeHeader(s.title);
    if (
      upper.includes(`${dayPadded}/${monthPadded}`) ||
      upper.includes(`${dayStr}/${monthIdx + 1}`) ||
      upper.includes(`${dayPadded}-${monthPadded}`) ||
      upper.includes(`${dayStr}-${monthIdx + 1}`) ||
      upper.includes(`${dayPadded}.${monthPadded}`) ||
      upper.includes(`${yearNum}-${monthPadded}-${dayPadded}`)
    ) {
      return true;
    }
    return monthNames.some((m) => {
      const re = new RegExp(`\\b0?${dayNum}\\s*[-/ ]?\\s*${m}\\b`, 'i');
      return re.test(upper);
    });
  });
  if (dateMatch) return dateMatch;

  // 2) Match Indonesian day name (e.g. "SELASA", "STOK SELASA", "JUM'AT")
  const dayMatch = pool.find((s) => {
    const upper = normalizeHeader(s.title).replace(/['’]/g, '');
    const re = new RegExp(`\\b${todayDayName}\\b`, 'i');
    return re.test(upper);
  });
  if (dayMatch) return dayMatch;

  // 3) Fallback to last visible tab (warehouse sheets commonly append daily tabs to the right)
  return pool[pool.length - 1];
}

/**
 * Parses Indonesian and international stock numbers cleanly.
 * Examples: "120" -> 120, "1.250" -> 1250, "1,250" -> 1250, "-" -> 0, "45 btg" -> 45
 */
export function parseStockNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const str = normalizeText(raw);
  if (!str) return 0;
  if (/^[-–—]+$/.test(str) || /^(kosong|nihil|habis|n\/a)$/i.test(str)) {
    return 0;
  }

  // Strip common Indonesian unit labels at the end (btg, pcs, lbr, roll, dus, zak, m)
  let cleaned = str
    .replace(/\b(btg|batang|pcs|lbr|lembar|roll|dus|zak|unit|mtr|meter)\b/gi, '')
    .trim();

  // Remove spaces inside numbers
  cleaned = cleaned.replace(/\s+/g, '');

  // Keep only sign, digits, dot, comma
  const numericMatch = cleaned.match(/^-?[\d.,]+/);
  if (!numericMatch) return 0;
  const token = numericMatch[0];

  // Indonesian thousands separator: e.g. 1.250 or 12.500.000
  if (/^-?\d{1,3}(\.\d{3})+$/.test(token)) {
    return Number.parseInt(token.replace(/\./g, ''), 10) || 0;
  }
  // US thousands separator: e.g. 1,250 or 12,500,000
  if (/^-?\d{1,3}(,\d{3})+$/.test(token)) {
    return Number.parseInt(token.replace(/,/g, ''), 10) || 0;
  }
  // Single comma decimal: e.g. 12,5
  if (/^-?\d+,\d+$/.test(token)) {
    const parsed = Number.parseFloat(token.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  const parsed = Number.parseFloat(token.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function isNamaHeader(h: string): boolean {
  return (
    h === 'NAMA' ||
    h === 'NAMA BARANG' ||
    h === 'NAMA PRODUK' ||
    h === 'NAMA ITEM' ||
    h === 'JENIS BARANG' ||
    h.startsWith('NAMA ')
  );
}

function isTebalHeader(h: string): boolean {
  return h === 'TEBAL' || h === 'KETEBALAN' || h.includes('TEBAL');
}

function isPanjangHeader(h: string): boolean {
  return h === 'PANJANG' || h === 'PJG' || h.includes('PANJANG');
}

function isStokAkhirHeader(h: string): boolean {
  if (!h || h.includes('AWAL')) return false;
  if (
    h === 'STOK AKHIR GUDANG' ||
    h === 'STOCK AKHIR GUDANG' ||
    h === 'STOK AKHIR' ||
    h === 'STOCK AKHIR' ||
    h === 'AKHIR GUDANG' ||
    h === 'STOK GUDANG' ||
    h === 'SISA STOK' ||
    h === 'STOK TERSEDIA'
  ) {
    return true;
  }
  const hasStok = h.includes('STOK') || h.includes('STOCK');
  const hasAkhirOrGudang = h.includes('AKHIR') || h.includes('GUDANG');
  return hasStok && hasAkhirOrGudang;
}

function isRusakHeader(h: string): boolean {
  if (!h) return false;
  return (
    h === 'RUSAK' ||
    h === 'STOK RUSAK' ||
    h === 'STOCK RUSAK' ||
    h === 'BARANG RUSAK' ||
    h === 'BS' ||
    h === 'REJECT' ||
    h.includes('RUSAK')
  );
}

function isTotalKeluarHeader(h: string): boolean {
  return (
    h === 'TOTAL KELUAR' ||
    h === 'TOT KELUAR' ||
    h === 'JML KELUAR' ||
    (h.includes('TOTAL') && h.includes('KELUAR'))
  );
}

function isSoHeader(h: string): boolean {
  return (
    h === 'SO' ||
    h === 'S.O' ||
    h === 'STOK OPNAME' ||
    h === 'STOCK OPNAME'
  );
}

function hasColumnDataBelow(
  rows: string[][],
  startRow: number,
  colIndex: number
): boolean {
  const limit = Math.min(rows.length, startRow + 40);
  for (let r = startRow; r < limit; r++) {
    const val = normalizeText(rows[r]?.[colIndex]);
    if (val !== '') return true;
  }
  return false;
}

/**
 * Dynamically locates the header row and column positions—including shifting
 * STOK AKHIR GUDANG and RUSAK columns that move horizontally every day.
 */
export function detectHeaderAndColumns(
  rows: string[][]
): DetectedColumnMap | null {
  const scanLimit = Math.min(rows.length, 30);

  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r] ?? [];
    const nextRow = rows[r + 1] ?? [];
    const normalizedRow = row.map(normalizeHeader);
    const normalizedNext = nextRow.map(normalizeHeader);

    const namaCol = normalizedRow.findIndex(isNamaHeader);
    if (namaCol === -1) continue;

    // Confirm this is truly the table header row by checking TEBAL / PANJANG / STOK AKHIR
    const tebalCol = normalizedRow.findIndex(isTebalHeader);
    const panjangCol = normalizedRow.findIndex(isPanjangHeader);
    const hasStockSignal =
      normalizedRow.some(isStokAkhirHeader) ||
      normalizedNext.some(isStokAkhirHeader);

    if (tebalCol === -1 && panjangCol === -1 && !hasStockSignal) {
      continue;
    }

    // Also inspect sub-header row if merged headers split across 2 rows
    const maxCols = Math.max(normalizedRow.length, normalizedNext.length);
    const combinedHeaders: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const top = normalizedRow[c] ?? '';
      const sub = normalizedNext[c] ?? '';
      // Prefer explicit cell text on current row, or check subheader if current row is empty/group header
      combinedHeaders.push(top || sub);
    }

    // Check if nextRow actually holds subheaders (e.g. doesn't look like data with numbers in tebal/stok)
    const nextRowIsSubheader =
      normalizedRow.some(isStokAkhirHeader) === false &&
      normalizedNext.some(isStokAkhirHeader);
    const dataStartRow = nextRowIsSubheader ? r + 2 : r + 1;
    const headerScan = nextRowIsSubheader ? combinedHeaders : normalizedRow;

    // Collect all candidate indices for shifting columns
    const stokCandidates: number[] = [];
    const rusakCandidates: number[] = [];
    const keluarCandidates: number[] = [];
    const soCandidates: number[] = [];

    for (let c = 0; c < headerScan.length; c++) {
      const h = headerScan[c];
      if (isStokAkhirHeader(h)) stokCandidates.push(c);
      if (isRusakHeader(h)) rusakCandidates.push(c);
      if (isTotalKeluarHeader(h)) keluarCandidates.push(c);
      if (isSoHeader(h)) soCandidates.push(c);
    }

    // Pick the rightmost active column (handles daily appended blocks AND shifted single columns)
    const pickRightmostActive = (candidates: number[]): number | null => {
      if (candidates.length === 0) return null;
      for (let i = candidates.length - 1; i >= 0; i--) {
        if (hasColumnDataBelow(rows, dataStartRow, candidates[i])) {
          return candidates[i];
        }
      }
      return candidates[candidates.length - 1];
    };

    const stokAkhirCol = pickRightmostActive(stokCandidates);

    // For RUSAK: prefer the rightmost active column, or if multiple exist, the one closest to the active stokAkhirCol
    let rusakCol: number | null = pickRightmostActive(rusakCandidates);
    if (stokAkhirCol !== null && rusakCandidates.length > 1) {
      const nearby = rusakCandidates.find(
        (c) => c > stokAkhirCol && c <= stokAkhirCol + 3
      );
      if (nearby !== undefined) {
        rusakCol = nearby;
      }
    }

    const totalKeluarCol = pickRightmostActive(keluarCandidates);
    const soCol = pickRightmostActive(soCandidates);

    // Extract any banner text above the header row (like "SELASA" or date)
    const bannerParts: string[] = [];
    for (let br = 0; br < r; br++) {
      const line = (rows[br] ?? [])
        .map(normalizeText)
        .filter((cell) => cell.length > 0)
        .join(' · ');
      if (line) bannerParts.push(line);
    }

    return {
      headerRowNumber: r + 1,
      sheetBanner: bannerParts.length > 0 ? bannerParts.join(' / ') : null,
      namaCol,
      tebalCol: tebalCol !== -1 ? tebalCol : null,
      panjangCol: panjangCol !== -1 ? panjangCol : null,
      stokAkhirCol,
      rusakCol,
      totalKeluarCol,
      soCol,
      namaColLetter: colIndexToLetter(namaCol),
      tebalColLetter: tebalCol !== -1 ? colIndexToLetter(tebalCol) : null,
      panjangColLetter: panjangCol !== -1 ? colIndexToLetter(panjangCol) : null,
      stokAkhirColLetter:
        stokAkhirCol !== null ? colIndexToLetter(stokAkhirCol) : null,
      rusakColLetter: rusakCol !== null ? colIndexToLetter(rusakCol) : null,
      totalKeluarColLetter:
        totalKeluarCol !== null ? colIndexToLetter(totalKeluarCol) : null,
      soColLetter: soCol !== null ? colIndexToLetter(soCol) : null,
    };
  }

  return null;
}

/**
 * Parses a raw 2D grid from Google Sheets API into normalized StockItem rows.
 */
export function parseSheetGrid(
  rows: string[][],
  meta: {
    databaseId: string;
    databaseName: string;
    spreadsheetId: string;
    sheetTitle: string;
  }
): {
  columnMap: DetectedColumnMap | null;
  items: StockItem[];
} {
  const columnMap = detectHeaderAndColumns(rows);
  if (!columnMap) {
    return { columnMap: null, items: [] };
  }

  const items: StockItem[] = [];
  let lastNama = '';

  // Check if row right after header is a subheader row
  const nextRow = (rows[columnMap.headerRowNumber] ?? []).map(normalizeHeader);
  const startIndex = nextRow.some(isStokAkhirHeader)
    ? columnMap.headerRowNumber + 1
    : columnMap.headerRowNumber;

  for (let r = startIndex; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const rawNama = normalizeText(row[columnMap.namaCol]);
    const tebal =
      columnMap.tebalCol !== null ? normalizeText(row[columnMap.tebalCol]) : '';
    const panjang =
      columnMap.panjangCol !== null
        ? normalizeText(row[columnMap.panjangCol])
        : '';

    const stokAkhirRaw =
      columnMap.stokAkhirCol !== null
        ? normalizeText(row[columnMap.stokAkhirCol])
        : '';
    const rusakRaw =
      columnMap.rusakCol !== null
        ? normalizeText(row[columnMap.rusakCol])
        : '';
    const totalKeluarRaw =
      columnMap.totalKeluarCol !== null
        ? normalizeText(row[columnMap.totalKeluarCol])
        : '';
    const soRaw =
      columnMap.soCol !== null ? normalizeText(row[columnMap.soCol]) : '';

    // Skip completely empty rows
    if (!rawNama && !tebal && !panjang && !stokAkhirRaw && !rusakRaw) {
      continue;
    }

    // Skip repeated header row mid-sheet
    if (isNamaHeader(rawNama.toUpperCase())) {
      continue;
    }

    // Skip summary/total rows
    if (/^(TOTAL|JUMLAH|SUBTOTAL|GRAND\s*TOTAL)\b/i.test(rawNama)) {
      lastNama = '';
      continue;
    }

    // Support merged NAMA cells where variant rows below only fill TEBAL/PANJANG
    let effectiveNama = rawNama;
    if (rawNama) {
      lastNama = rawNama;
    } else if (lastNama && (tebal !== '' || panjang !== '')) {
      effectiveNama = lastNama;
    } else {
      continue;
    }

    const stokAkhir = parseStockNumber(stokAkhirRaw);
    const rusak = parseStockNumber(rusakRaw);
    const totalKeluar =
      columnMap.totalKeluarCol !== null && totalKeluarRaw !== ''
        ? parseStockNumber(totalKeluarRaw)
        : null;
    const so =
      columnMap.soCol !== null && soRaw !== '' ? parseStockNumber(soRaw) : null;

    items.push({
      id: `${meta.databaseId}::${meta.sheetTitle}::${r + 1}`,
      databaseId: meta.databaseId,
      databaseName: meta.databaseName,
      spreadsheetId: meta.spreadsheetId,
      sheetTitle: meta.sheetTitle,
      rowNumber: r + 1,
      nama: effectiveNama,
      tebal,
      panjang,
      stokAkhir,
      stokAkhirRaw: stokAkhirRaw || '0',
      rusak,
      rusakRaw: rusakRaw || '0',
      totalKeluar,
      so,
    });
  }

  return { columnMap, items };
}

function normalizeForMatch(str: string): string {
  return str.toLowerCase().replace(/\s+/g, ' ').trim();
}

function compactAlnum(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Searches and filters stock items across all configured databases.
 * Multi-token search matches across NAMA + TEBAL + PANJANG (e.g. "kanal C75 kencana").
 */
export function searchStockItems(
  items: StockItem[],
  query: string,
  filters?: {
    databaseId?: string;
    status?: StockStatusFilter;
    lowStockThreshold?: number;
  }
): {
  results: StockItem[];
  summary: SearchSummary;
} {
  const dbFilter = filters?.databaseId ?? 'all';
  const statusFilter = filters?.status ?? 'all';
  const lowThreshold = filters?.lowStockThreshold ?? 10;

  const trimmedQuery = normalizeForMatch(query);
  const tokens = trimmedQuery ? trimmedQuery.split(' ').filter(Boolean) : [];
  const compactQuery = compactAlnum(trimmedQuery);

  const scored: Array<{ item: StockItem; score: number }> = [];

  for (const item of items) {
    if (dbFilter !== 'all' && item.databaseId !== dbFilter) {
      continue;
    }

    if (statusFilter === 'available' && item.stokAkhir <= 0) continue;
    if (
      statusFilter === 'low' &&
      (item.stokAkhir <= 0 || item.stokAkhir > lowThreshold)
    ) {
      continue;
    }
    if (statusFilter === 'empty' && item.stokAkhir > 0) continue;
    if (statusFilter === 'damaged' && item.rusak <= 0) continue;

    if (tokens.length === 0) {
      scored.push({ item, score: 0 });
      continue;
    }

    const haystack = normalizeForMatch(
      `${item.nama} ${item.tebal} ${item.panjang} ${item.databaseName}`
    );
    const compactHaystack = compactAlnum(
      `${item.nama}${item.tebal}${item.panjang}`
    );

    const allTokensMatch = tokens.every((token) => {
      if (haystack.includes(token)) return true;
      const compactToken = compactAlnum(token);
      return compactToken.length > 0 && compactHaystack.includes(compactToken);
    });

    if (!allTokensMatch) continue;

    // Score exact phrase or prefix matches higher
    let score = 1;
    const normNama = normalizeForMatch(item.nama);
    if (normNama === trimmedQuery) score += 100;
    else if (normNama.startsWith(trimmedQuery)) score += 50;
    else if (normNama.includes(trimmedQuery)) score += 25;
    if (compactQuery && compactHaystack.includes(compactQuery)) score += 15;

    scored.push({ item, score });
  }

  if (tokens.length > 0) {
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.item.stokAkhir - a.item.stokAkhir;
    });
  }

  const results = scored.map((s) => s.item);

  // Aggregate summary
  const byDbMap = new Map<
    string,
    {
      databaseId: string;
      databaseName: string;
      itemCount: number;
      stokAkhir: number;
      rusak: number;
    }
  >();

  let totalStokAkhir = 0;
  let totalRusak = 0;

  for (const item of results) {
    totalStokAkhir += item.stokAkhir;
    totalRusak += item.rusak;
    const existing = byDbMap.get(item.databaseId);
    if (existing) {
      existing.itemCount += 1;
      existing.stokAkhir += item.stokAkhir;
      existing.rusak += item.rusak;
    } else {
      byDbMap.set(item.databaseId, {
        databaseId: item.databaseId,
        databaseName: item.databaseName,
        itemCount: 1,
        stokAkhir: item.stokAkhir,
        rusak: item.rusak,
      });
    }
  }

  return {
    results,
    summary: {
      totalItems: results.length,
      totalStokAkhir,
      totalRusak,
      byDatabase: Array.from(byDbMap.values()),
    },
  };
}
