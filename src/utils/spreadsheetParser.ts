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

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
  const gid = gidMatch ? Number.parseInt(gidMatch[1], 10) : null;

  if (urlMatch) {
    return {
      spreadsheetId: urlMatch[1],
      gid: Number.isNaN(gid) ? null : gid,
    };
  }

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
 * Parses an RFC-4180 CSV string into a 2D array of cell strings.
 * Correctly handles quoted commas (e.g. "0,25"), escaped quotes (e.g. "1 1/4"""),
 * CRLF/LF line endings, and UTF-8 BOM.
 */
export function parseCsvGrid(csvText: string): string[][] {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop trailing completely empty rows
  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell.trim() === '')
  ) {
    rows.pop();
  }

  return rows;
}

/**
 * Returns a Date whose local Y/M/D fields represent the current date in Indonesia (WIB / Asia/Jakarta).
 * Ensures date-tab matching works accurately (e.g. 23/12/2026) regardless of the device/browser timezone.
 */
export function getIndonesiaDate(baseDate: Date = new Date()): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(baseDate);
    const year = Number.parseInt(parts.find((p) => p.type === 'year')?.value ?? '', 10);
    const month = Number.parseInt(parts.find((p) => p.type === 'month')?.value ?? '', 10);
    const day = Number.parseInt(parts.find((p) => p.type === 'day')?.value ?? '', 10);
    if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
      return new Date(year, month - 1, day);
    }
  } catch {
    // Fallback to local date if Intl timeZone is unavailable
  }
  return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
}

/**
 * Formats a Date as Indonesian DD/MM/YYYY (e.g. "23/12/2026").
 */
export function formatDmyDate(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Returns a stable YYYY-MM-DD key representing the current date in Indonesia (WIB / Asia/Jakarta).
 */
export function getIndonesiaDateKey(baseDate: Date = new Date()): string {
  const d = getIndonesiaDate(baseDate);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Generates common Indonesian Google Sheet tab names for a given date
 * (e.g. 23/12/26, 23/12/2026, 23-12-26, 23.12.26, 23/12, 23 DES 26, 23 DES).
 */
export function buildDateTabCandidates(date: Date): string[] {
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const yearFull = String(date.getFullYear());
  const yearShort = yearFull.slice(-2);
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  const monthShort = INDONESIAN_MONTHS[month - 1]?.[0] ?? '';
  const monthFull = INDONESIAN_MONTHS[month - 1]?.[1] ?? monthShort;

  const list = [
    `${dd}/${mm}/${yearShort}`,
    `${dd}/${mm}/${yearFull}`,
    `${dd}-${mm}-${yearShort}`,
    `${dd}-${mm}-${yearFull}`,
    `${dd}.${mm}.${yearShort}`,
    `${dd}.${mm}.${yearFull}`,
    `${dd}/${mm}`,
    `${dd}-${mm}`,
  ];

  if (day < 10 || month < 10) {
    list.push(`${day}/${month}/${yearShort}`, `${day}/${month}/${yearFull}`);
  }

  if (monthShort) {
    list.push(
      `${dd} ${monthShort} ${yearShort}`,
      `${dd} ${monthShort} ${yearFull}`,
      `${dd} ${monthShort}`
    );
  }
  if (monthFull && monthFull !== monthShort) {
    list.push(`${dd} ${monthFull} ${yearFull}`, `${dd} ${monthFull}`);
  }

  return Array.from(new Set(list));
}

function decodeHtmlJsString(raw: string): string {
  return raw
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/**
 * Extracts sheet tab metadata (name + gid) from Google Sheets public htmlview/pubhtml markup.
 */
export function extractPublicTabsFromHtml(html: string): SheetTabMeta[] {
  const seen = new Set<number>();
  const tabs: SheetTabMeta[] = [];

  const pushTab = (rawGid: string, rawTitle: string) => {
    const sheetId = Number.parseInt(rawGid, 10);
    const title = decodeHtmlJsString(rawTitle);
    if (!Number.isFinite(sheetId) || !title || seen.has(sheetId)) return;
    seen.add(sheetId);
    tabs.push({
      sheetId,
      title,
      index: tabs.length,
    });
  };

  // Format 1: items.push({name: "23/12/26", pageUrl: "...", gid: "123456", ...})
  const pushRe =
    /items\.push\(\{[^}]*?name\s*:\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')[^}]*?gid\s*:\s*(?:"(\d+)"|'(\d+)'|(\d+))/g;
  let match: RegExpExecArray | null;
  while ((match = pushRe.exec(html)) !== null) {
    const title = match[1] ?? match[2] ?? '';
    const gid = match[3] ?? match[4] ?? match[5] ?? '';
    pushTab(gid, title);
  }

  // Format 2: <li id="sheet-button-123456"...><a ...>23/12/26</a></li>
  if (tabs.length === 0) {
    const liRe =
      /id=["']sheet-button-(\d+)["'][^>]*>[\s\S]*?<a[^>]*>([^<]+)<\/a>/gi;
    while ((match = liRe.exec(html)) !== null) {
      pushTab(match[1], match[2]);
    }
  }

  return tabs;
}

/**
 * Finds an explicit date key (YYYYMMDD) in the top banner rows above the table header.
 */
export function detectSheetDateKey(
  rows: string[][],
  fallbackYear: number = getIndonesiaDate().getFullYear()
): number | null {
  const scanRows = Math.min(rows.length, 5);
  for (let r = 0; r < scanRows; r++) {
    const cells = (rows[r] ?? []).map(normalizeText).filter(Boolean);
    if (cells.some((c) => isPrimaryItemHeader(c.toUpperCase()))) break;
    for (const cell of cells) {
      const dateKey = parseTabDateKey(cell, fallbackYear);
      if (dateKey !== null) return dateKey;
    }
  }
  return null;
}

/**
 * Detects a readable Indonesian date or day label from top banner rows above the table header.
 * Prefers explicit dates (e.g. "23/12/2026", "23/12/26") over weekday names (e.g. "RABU").
 */
export function detectSheetDayTitle(rows: string[][], fallback = 'Sheet Utama'): string {
  const scanRows = Math.min(rows.length, 5);
  let fallbackDay: string | null = null;
  for (let r = 0; r < scanRows; r++) {
    const cells = (rows[r] ?? []).map(normalizeText).filter(Boolean);
    if (cells.some((c) => isPrimaryItemHeader(c.toUpperCase()))) break;
    for (const cell of cells) {
      if (parseTabDateKey(cell) !== null) return cell;
      const upper = cell.toUpperCase();
      if (!fallbackDay && INDONESIAN_DAYS.includes(upper)) {
        fallbackDay = upper;
      }
    }
  }
  return fallbackDay ?? fallback;
}

/**
 * Parses a date key (YYYYMMDD integer) from common spreadsheet tab names:
 * - "17/12/26", "17-12-26", "17.12.26"
 * - "17/12/2026", "2026-12-17"
 * - "17/12", "17 DES", "17 DES 26", "17 DESEMBER 2026"
 */
export function parseTabDateKey(
  title: string,
  fallbackYear: number = new Date().getFullYear()
): number | null {
  const upper = normalizeHeader(title);
  if (!upper) return null;

  const isValidYmd = (y: number, m: number, d: number) =>
    m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2099;

  // 1) YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = upper.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (isoMatch) {
    const y = Number.parseInt(isoMatch[1], 10);
    const m = Number.parseInt(isoMatch[2], 10);
    const d = Number.parseInt(isoMatch[3], 10);
    if (isValidYmd(y, m, d)) return y * 10000 + m * 100 + d;
  }

  // 2) DD/MM/YYYY or DD/MM/YY (including -, ., and optional spaces around separators)
  const dmyFull = upper.match(
    /\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{2,4})\b/
  );
  if (dmyFull) {
    const d = Number.parseInt(dmyFull[1], 10);
    const m = Number.parseInt(dmyFull[2], 10);
    let y = Number.parseInt(dmyFull[3], 10);
    if (y < 100) y += 2000;
    if (isValidYmd(y, m, d)) return y * 10000 + m * 100 + d;
  }

  // 3) DD MMM [YY|YYYY] (e.g. "17 DES", "17 DES 26")
  for (let idx = 0; idx < INDONESIAN_MONTHS.length; idx++) {
    for (const monthName of INDONESIAN_MONTHS[idx]) {
      const re = new RegExp(
        `\\b(\\d{1,2})\\s*[-/ ]?\\s*${monthName}(?:\\s*[-/ ]?\\s*(\\d{2,4}))?\\b`,
        'i'
      );
      const match = upper.match(re);
      if (match) {
        const d = Number.parseInt(match[1], 10);
        const m = idx + 1;
        let y = match[2] ? Number.parseInt(match[2], 10) : fallbackYear;
        if (y < 100) y += 2000;
        if (isValidYmd(y, m, d)) return y * 10000 + m * 100 + d;
      }
    }
  }

  // 4) DD/MM or DD-MM without year (ignore inch/fraction pipe sizes like "1 1/4\"" or "1/2\"")
  const dmOnly = upper.match(
    /(?<!\d\s)\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\b(?!\s*["”″']|\s*(?:IN|INCH|INCI|MM|CM|M)\b)/
  );
  if (dmOnly) {
    const d = Number.parseInt(dmOnly[1], 10);
    const m = Number.parseInt(dmOnly[2], 10);
    if (isValidYmd(fallbackYear, m, d)) {
      return fallbackYear * 10000 + m * 100 + d;
    }
  }

  // 5) Compact 6-digit DDMMYY (e.g. "171226")
  const compactDmy = upper.match(/\b(\d{2})(\d{2})(\d{2})\b/);
  if (compactDmy) {
    const d = Number.parseInt(compactDmy[1], 10);
    const m = Number.parseInt(compactDmy[2], 10);
    const y = 2000 + Number.parseInt(compactDmy[3], 10);
    if (isValidYmd(y, m, d)) return y * 10000 + m * 100 + d;
  }

  return null;
}

function dateKeyToEpochDays(dateKey: number): number {
  const y = Math.floor(dateKey / 10000);
  const m = Math.floor((dateKey % 10000) / 100) - 1;
  const d = dateKey % 100;
  return Math.floor(Date.UTC(y, m, d) / 86400000);
}

/**
 * Selects the target sheet tab inside a spreadsheet based on sync mode and today's date/day.
 */
export function selectTargetSheet(
  sheets: SheetTabMeta[],
  mode: TabSyncMode,
  manualTitle?: string,
  urlGid?: number | null,
  referenceDate: Date = getIndonesiaDate()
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

  const dayNum = referenceDate.getDate();
  const monthIdx = referenceDate.getMonth();
  const yearNum = referenceDate.getFullYear();
  const todayKey = yearNum * 10000 + (monthIdx + 1) * 100 + dayNum;
  const todayEpochDays = dateKeyToEpochDays(todayKey);
  const todayDayName = INDONESIAN_DAYS[referenceDate.getDay()];

  const datedTabs = pool
    .map((tab, poolIdx) => ({
      tab,
      poolIdx,
      dateKey: parseTabDateKey(tab.title, yearNum),
    }))
    .filter(
      (
        entry
      ): entry is { tab: SheetTabMeta; poolIdx: number; dateKey: number } =>
        entry.dateKey !== null
    );

  // 1) Exact match for today's date (if duplicates exist, pick the rightmost)
  const exactToday = datedTabs.filter((entry) => entry.dateKey === todayKey);
  if (exactToday.length > 0) {
    return exactToday[exactToday.length - 1].tab;
  }

  // 2) Check for a recent dated tab (within the past 45 days or up to 2 days ahead)
  if (datedTabs.length > 0) {
    let newest = datedTabs[0];
    for (const entry of datedTabs) {
      if (entry.dateKey >= newest.dateKey) {
        newest = entry;
      }
    }
    const ageDays = todayEpochDays - dateKeyToEpochDays(newest.dateKey);
    const hasNewerTabsToRight = newest.poolIdx < pool.length - 1;

    // Only trust an old dated tab if it's recent (<= 45 days) OR there are no newer tabs to its right
    if (ageDays <= 45 || !hasNewerTabsToRight) {
      return newest.tab;
    }
  }

  // 3) Match Indonesian day name (e.g. "SELASA", "KAMIS")
  const dayMatch = pool.find((s) => {
    const upper = normalizeHeader(s.title).replace(/['’]/g, '');
    const re = new RegExp(`\\b${todayDayName}\\b`, 'i');
    return re.test(upper);
  });
  if (dayMatch) return dayMatch;

  // 4) Fallback to rightmost visible tab (newly created daily sheets)
  return pool[pool.length - 1];
}

/**
 * Parses Indonesian and international stock numbers cleanly.
 * Supports negative values like "-29", "- 29", "– 29", and "(29)".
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

  // Normalize Unicode minus/en-dash/em-dash to ASCII '-'
  let working = str.replace(/[−–—]/g, '-');

  working = working
    .replace(/\b(btg|batang|pcs|lbr|lembar|roll|dus|zak|unit|mtr|meter)\b/gi, '')
    .trim();

  // Handle accounting negative format "(29)" or "(1.250)"
  let isAccountingNegative = false;
  const parenMatch = working.match(/^\(\s*(.+?)\s*\)$/);
  if (parenMatch) {
    isAccountingNegative = true;
    working = parenMatch[1];
  }

  const cleaned = working.replace(/\s+/g, '');

  const numericMatch = cleaned.match(/^-?[\d.,]+/);
  if (!numericMatch) return 0;
  const token = numericMatch[0];

  let value = 0;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(token)) {
    value = Number.parseInt(token.replace(/\./g, ''), 10) || 0;
  } else if (/^-?\d{1,3}(,\d{3})+$/.test(token)) {
    value = Number.parseInt(token.replace(/,/g, ''), 10) || 0;
  } else if (/^-?\d+,\d+$/.test(token)) {
    const parsed = Number.parseFloat(token.replace(',', '.'));
    value = Number.isFinite(parsed) ? parsed : 0;
  } else {
    const parsed = Number.parseFloat(token.replace(/,/g, ''));
    value = Number.isFinite(parsed) ? parsed : 0;
  }

  return isAccountingNegative && value > 0 ? -value : value;
}

/**
 * Supports primary item column headers across all 3 spreadsheet formats:
 * - NAMA / NAMA BARANG / NAMA PRODUK
 * - UKURAN / SIZE
 */
function isPrimaryItemHeader(h: string): boolean {
  return (
    h === 'NAMA' ||
    h === 'NAMA BARANG' ||
    h === 'NAMA PRODUK' ||
    h === 'NAMA ITEM' ||
    h === 'JENIS BARANG' ||
    h.startsWith('NAMA ') ||
    h === 'UKURAN' ||
    h.startsWith('UKURAN ') ||
    h === 'SIZE'
  );
}

/**
 * Supports first spec column across formats:
 * - TEBAL / KETEBALAN
 * - Ø / ∅ / DIAMETER / 0 (rotated Ø in spreadsheets)
 */
function isSpec1Header(h: string): boolean {
  return (
    h === 'TEBAL' ||
    h === 'KETEBALAN' ||
    h.includes('TEBAL') ||
    h === 'Ø' ||
    h === '∅' ||
    h === 'DIAMETER' ||
    h === 'DIA' ||
    h === '0'
  );
}

/**
 * Supports second spec column across formats:
 * - PANJANG / PJG
 * - MARK / MERK / MEREK / BRAND
 */
function isSpec2Header(h: string): boolean {
  return (
    h === 'PANJANG' ||
    h === 'PJG' ||
    h.includes('PANJANG') ||
    h === 'MARK' ||
    h === 'MERK' ||
    h === 'MEREK' ||
    h === 'BRAND'
  );
}

function isStokAkhirHeader(h: string): boolean {
  if (
    !h ||
    h.includes('AWAL') ||
    h.includes('KEMARIN') ||
    h.includes('LALU') ||
    h.includes('SEBELUM')
  ) {
    return false;
  }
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
  for (let r = startRow; r < rows.length; r++) {
    const val = normalizeText(rows[r]?.[colIndex]);
    if (val !== '') return true;
  }
  return false;
}

function getMergedHeaders(
  normalizedRow: string[],
  normalizedNext: string[]
): string[] {
  const maxCols = Math.max(normalizedRow.length, normalizedNext.length);
  const mergedHeaders: string[] = [];
  for (let c = 0; c < maxCols; c++) {
    const top = normalizedRow[c] ?? '';
    const sub = normalizedNext[c] ?? '';
    mergedHeaders.push(top && sub && top !== sub ? `${top} ${sub}` : top || sub);
  }
  return mergedHeaders;
}

function checkNextRowIsSubheader(
  normalizedNext: string[],
  mergedHeaders: string[],
  namaCol: number
): boolean {
  const nextRowHasEmptyItemCell = (normalizedNext[namaCol] ?? '') === '';
  return (
    normalizedNext.some(isStokAkhirHeader) ||
    normalizedNext.some(isRusakHeader) ||
    normalizedNext.some(isTotalKeluarHeader) ||
    (nextRowHasEmptyItemCell && mergedHeaders.some(isStokAkhirHeader))
  );
}

/**
 * Dynamically locates the header row and column positions across any of the 3
 * spreadsheet header formats (NAMA/TEBAL/PANJANG, UKURAN/TEBAL, UKURAN/Ø/MARK)
 * plus shifting STOK AKHIR GUDANG and RUSAK columns.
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

    const namaCol = normalizedRow.findIndex(isPrimaryItemHeader);
    if (namaCol === -1) continue;

    // Look for spec columns to the right of namaCol first (or anywhere on header row)
    const findColPreferRight = (predicate: (h: string) => boolean): number => {
      for (let c = namaCol + 1; c < normalizedRow.length; c++) {
        if (predicate(normalizedRow[c])) return c;
      }
      return normalizedRow.findIndex((h, idx) => idx !== namaCol && predicate(h));
    };

    const tebalCol = findColPreferRight(isSpec1Header);
    const panjangCol = findColPreferRight(isSpec2Header);
    const maxCols = Math.max(normalizedRow.length, normalizedNext.length);
    const mergedHeaders = getMergedHeaders(normalizedRow, normalizedNext);

    const nextRowIsSubheader = checkNextRowIsSubheader(
      normalizedNext,
      mergedHeaders,
      namaCol
    );

    const hasStockSignal =
      normalizedRow.some(isStokAkhirHeader) ||
      normalizedNext.some(isStokAkhirHeader) ||
      (nextRowIsSubheader && mergedHeaders.some(isStokAkhirHeader));

    if (tebalCol === -1 && panjangCol === -1 && !hasStockSignal) {
      continue;
    }

    const combinedHeaders: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const top = normalizedRow[c] ?? '';
      const sub = normalizedNext[c] ?? '';
      const merged = mergedHeaders[c] ?? '';
      if (nextRowIsSubheader) {
        if (
          sub &&
          (isStokAkhirHeader(sub) ||
            isRusakHeader(sub) ||
            isTotalKeluarHeader(sub) ||
            isSoHeader(sub))
        ) {
          combinedHeaders.push(sub);
        } else if (
          merged &&
          (isStokAkhirHeader(merged) ||
            isRusakHeader(merged) ||
            isTotalKeluarHeader(merged) ||
            isSoHeader(merged))
        ) {
          combinedHeaders.push(merged);
        } else {
          combinedHeaders.push(top || sub);
        }
      } else {
        combinedHeaders.push(top || sub);
      }
    }

    const dataStartRow = nextRowIsSubheader ? r + 2 : r + 1;
    const headerScan = nextRowIsSubheader ? combinedHeaders : normalizedRow;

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

    const pickRightmostActive = (candidates: number[]): number | null => {
      if (candidates.length === 0) return null;
      for (let i = candidates.length - 1; i >= 0; i--) {
        if (hasColumnDataBelow(rows, dataStartRow, candidates[i])) {
          return candidates[i];
        }
      }
      return candidates[candidates.length - 1];
    };

    // Prioritize "STOK AKHIR GUDANG" > any "*AKHIR*" > general "STOK GUDANG"
    const akhirGudangSpecific = stokCandidates.filter(
      (c) => headerScan[c].includes('AKHIR') && headerScan[c].includes('GUDANG')
    );
    const akhirSpecific = stokCandidates.filter((c) =>
      headerScan[c].includes('AKHIR')
    );
    const stokAkhirCol =
      pickRightmostActive(akhirGudangSpecific) ??
      pickRightmostActive(akhirSpecific) ??
      pickRightmostActive(stokCandidates);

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

    const bannerParts: string[] = [];
    for (let br = 0; br < r; br++) {
      const line = (rows[br] ?? [])
        .map(normalizeText)
        .filter((cell) => cell.length > 0)
        .join(' · ');
      if (line) bannerParts.push(line);
    }

    const namaHeaderLabel = normalizeText(row[namaCol]).toUpperCase() || 'NAMA';
    const rawTebalLabel =
      tebalCol !== -1 ? normalizeText(row[tebalCol]).toUpperCase() : null;
    const tebalHeaderLabel =
      rawTebalLabel === '0' ? 'Ø' : rawTebalLabel;
    const panjangHeaderLabel =
      panjangCol !== -1 ? normalizeText(row[panjangCol]).toUpperCase() : null;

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
      namaHeaderLabel,
      tebalHeaderLabel,
      panjangHeaderLabel,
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
  let lastTebal = '';

  const headerRow = (rows[columnMap.headerRowNumber - 1] ?? []).map(normalizeHeader);
  const nextRow = (rows[columnMap.headerRowNumber] ?? []).map(normalizeHeader);
  const nextRowIsSubheader = checkNextRowIsSubheader(
    nextRow,
    getMergedHeaders(headerRow, nextRow),
    columnMap.namaCol
  );
  const startIndex = nextRowIsSubheader
    ? columnMap.headerRowNumber + 1
    : columnMap.headerRowNumber;

  for (let r = startIndex; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const rawNama = normalizeText(row[columnMap.namaCol]);
    const rawTebal =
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

    if (!rawNama && !rawTebal && !panjang && !stokAkhirRaw && !rusakRaw) {
      continue;
    }

    if (isPrimaryItemHeader(rawNama.toUpperCase())) {
      continue;
    }

    if (/^(TOTAL|JUMLAH|SUBTOTAL|GRAND\s*TOTAL)\b/i.test(rawNama)) {
      lastNama = '';
      lastTebal = '';
      continue;
    }

    let effectiveNama = rawNama;
    if (rawNama) {
      lastNama = rawNama;
      lastTebal = rawTebal;
    } else if (lastNama && (rawTebal !== '' || panjang !== '')) {
      effectiveNama = lastNama;
      if (rawTebal !== '') {
        lastTebal = rawTebal;
      }
    } else {
      continue;
    }

    const tebal =
      rawTebal !== ''
        ? rawTebal
        : rawNama === '' && panjang !== ''
        ? lastTebal
        : '';

    const stokAkhir = parseStockNumber(stokAkhirRaw);
    const rusak = parseStockNumber(rusakRaw);
    const stokLayak = stokAkhir - rusak;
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
      namaLabel: columnMap.namaHeaderLabel,
      tebalLabel: columnMap.tebalHeaderLabel,
      panjangLabel: columnMap.panjangHeaderLabel,
      stokAkhir,
      stokAkhirRaw: stokAkhirRaw || '0',
      rusak,
      rusakRaw: rusakRaw || '0',
      stokLayak,
      totalKeluar,
      so,
    });
  }

  return { columnMap, items };
}

function normalizeForMatch(str: string): string {
  return str
    .toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactAlnum(str: string): string {
  return normalizeForMatch(str).replace(/[^a-z0-9]/g, '');
}

function normalizeNumericToken(token: string): string {
  if (/^\d+\.\d+$/.test(token)) {
    const num = Number.parseFloat(token);
    if (Number.isFinite(num)) return String(num);
  }
  return token;
}

/**
 * Searches and filters stock items across all configured databases.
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

  const scored: Array<{ item: StockItem; score: number; index: number }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (dbFilter !== 'all' && item.databaseId !== dbFilter) {
      continue;
    }

    if (statusFilter === 'available' && item.stokLayak <= 0) continue;
    if (
      statusFilter === 'low' &&
      (item.stokLayak <= 0 || item.stokLayak > lowThreshold)
    ) {
      continue;
    }
    if (statusFilter === 'empty' && item.stokLayak > 0) continue;
    if (statusFilter === 'damaged' && item.rusak <= 0) continue;

    if (tokens.length === 0) {
      scored.push({ item, score: 0, index: i });
      continue;
    }

    const haystack = normalizeForMatch(
      `${item.nama} ${item.tebal} ${item.panjang} ${item.databaseName}`
    );
    const haystackWords = haystack
      .split(' ')
      .filter(Boolean)
      .map(normalizeNumericToken);
    const compactHaystack = compactAlnum(
      `${item.nama}${item.tebal}${item.panjang}`
    );

    let exactTokenBonus = 0;
    const allTokensMatch = tokens.every((token) => {
      const normToken = normalizeNumericToken(token);
      if (haystackWords.includes(normToken)) {
        exactTokenBonus += 10;
        return true;
      }
      if (haystack.includes(token) || haystack.includes(normToken)) return true;
      const compactToken = compactAlnum(normToken);
      return compactToken.length > 0 && compactHaystack.includes(compactToken);
    });

    if (!allTokensMatch) continue;

    let score = 1 + exactTokenBonus;
    const normNama = normalizeForMatch(item.nama);
    if (normNama === trimmedQuery) score += 100;
    else if (normNama.startsWith(trimmedQuery)) score += 50;
    else if (normNama.includes(trimmedQuery)) score += 25;
    if (compactQuery && compactHaystack.includes(compactQuery)) score += 15;

    scored.push({ item, score, index: i });
  }

  if (tokens.length > 0) {
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });
  }

  const results = scored.map((s) => s.item);

  const byDbMap = new Map<
    string,
    {
      databaseId: string;
      databaseName: string;
      itemCount: number;
      stokAkhir: number;
      rusak: number;
      stokLayak: number;
    }
  >();

  let totalStokAkhir = 0;
  let totalRusak = 0;
  let totalStokLayak = 0;

  for (const item of results) {
    totalStokAkhir += item.stokAkhir;
    totalRusak += item.rusak;
    totalStokLayak += item.stokLayak;
    const existing = byDbMap.get(item.databaseId);
    if (existing) {
      existing.itemCount += 1;
      existing.stokAkhir += item.stokAkhir;
      existing.rusak += item.rusak;
      existing.stokLayak += item.stokLayak;
    } else {
      byDbMap.set(item.databaseId, {
        databaseId: item.databaseId,
        databaseName: item.databaseName,
        itemCount: 1,
        stokAkhir: item.stokAkhir,
        rusak: item.rusak,
        stokLayak: item.stokLayak,
      });
    }
  }

  return {
    results,
    summary: {
      totalItems: results.length,
      totalStokAkhir,
      totalRusak,
      totalStokLayak,
      byDatabase: Array.from(byDbMap.values()),
    },
  };
}
