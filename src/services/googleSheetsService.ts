import { EMBEDDED_DATABASES } from '../data/embeddedSheets';
import type {
  DatabaseSlotConfig,
  DatabaseSyncStatus,
  SheetTabMeta,
  StockItem,
} from '../types/inventory';
import {
  detectSheetDayTitle,
  extractSpreadsheetInfo,
  parseCsvGrid,
  parseSheetGrid,
} from '../utils/spreadsheetParser';

function buildResultFromGrid(
  slot: DatabaseSlotConfig,
  rows: string[][],
  meta: {
    spreadsheetTitle: string;
    spreadsheetId: string;
    activeTabTitle: string;
    availableTabs: SheetTabMeta[];
    sourceType: 'embedded' | 'live';
  }
): {
  syncStatus: DatabaseSyncStatus;
  items: StockItem[];
} {
  const effectiveName = slot.label.trim() || meta.spreadsheetTitle;
  const { columnMap, items } = parseSheetGrid(rows, {
    databaseId: slot.id,
    databaseName: effectiveName,
    spreadsheetId: meta.spreadsheetId,
    sheetTitle: meta.activeTabTitle,
  });

  if (!columnMap) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: effectiveName,
        spreadsheetTitle: meta.spreadsheetTitle,
        spreadsheetId: meta.spreadsheetId,
        activeTabTitle: meta.activeTabTitle,
        availableTabs: meta.availableTabs,
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        totalStokLayak: 0,
        lastSyncedAt: new Date().toISOString(),
        sourceType: meta.sourceType,
        status: 'error',
        errorMessage: `Header kolom NAMA atau UKURAN tidak ditemukan pada tab "${meta.activeTabTitle}".`,
      },
      items: [],
    };
  }

  if (columnMap.stokAkhirCol === null) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: effectiveName,
        spreadsheetTitle: meta.spreadsheetTitle,
        spreadsheetId: meta.spreadsheetId,
        activeTabTitle: meta.activeTabTitle,
        availableTabs: meta.availableTabs,
        columnMap,
        itemCount: items.length,
        totalStokAkhir: 0,
        totalRusak: 0,
        totalStokLayak: 0,
        lastSyncedAt: new Date().toISOString(),
        sourceType: meta.sourceType,
        status: 'error',
        errorMessage: `Kolom "STOK AKHIR GUDANG" tidak ditemukan pada baris header #${columnMap.headerRowNumber} di tab "${meta.activeTabTitle}".`,
      },
      items,
    };
  }

  const totalStokAkhir = items.reduce((acc, item) => acc + item.stokAkhir, 0);
  const totalRusak = items.reduce((acc, item) => acc + item.rusak, 0);
  const totalStokLayak = items.reduce((acc, item) => acc + item.stokLayak, 0);

  return {
    syncStatus: {
      databaseId: slot.id,
      label: effectiveName,
      spreadsheetTitle: meta.spreadsheetTitle,
      spreadsheetId: meta.spreadsheetId,
      activeTabTitle: meta.activeTabTitle,
      availableTabs: meta.availableTabs,
      columnMap,
      itemCount: items.length,
      totalStokAkhir,
      totalRusak,
      totalStokLayak,
      lastSyncedAt: new Date().toISOString(),
      sourceType: meta.sourceType,
      status: 'success',
      errorMessage: null,
    },
    items,
  };
}

export function loadEmbeddedSlotSync(slot: DatabaseSlotConfig): {
  syncStatus: DatabaseSyncStatus;
  items: StockItem[];
} {
  const snapshot = EMBEDDED_DATABASES[slot.id];
  if (!snapshot) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle: null,
        spreadsheetId: null,
        activeTabTitle: null,
        availableTabs: [],
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        totalStokLayak: 0,
        lastSyncedAt: null,
        sourceType: 'embedded',
        status: 'unconfigured',
        errorMessage: null,
      },
      items: [],
    };
  }

  const rows = parseCsvGrid(snapshot.csvText);
  const detectedTitle = detectSheetDayTitle(rows, 'Data Bawaan');

  return buildResultFromGrid(slot, rows, {
    spreadsheetTitle: snapshot.sourceFileName,
    spreadsheetId: `embedded-${slot.id}`,
    activeTabTitle: detectedTitle,
    availableTabs: [{ sheetId: 0, title: detectedTitle, index: 0 }],
    sourceType: 'embedded',
  });
}

function looksLikeHtmlLoginPage(text: string, contentType: string): boolean {
  const lowerType = contentType.toLowerCase();
  if (lowerType.includes('text/html')) return true;
  const trimmed = text.trimStart().slice(0, 200).toLowerCase();
  return trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html');
}

async function fetchPublicSpreadsheetCsv(
  spreadsheetId: string,
  options: { gid: number | null; manualTabTitle?: string }
): Promise<string> {
  const candidates: string[] = [];

  if (options.manualTabTitle) {
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
        spreadsheetId
      )}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(options.manualTabTitle)}`
    );
  } else if (options.gid !== null) {
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
        spreadsheetId
      )}/gviz/tq?tqx=out:csv&gid=${options.gid}`
    );
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
        spreadsheetId
      )}/export?format=csv&gid=${options.gid}`
    );
  } else {
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
        spreadsheetId
      )}/gviz/tq?tqx=out:csv`
    );
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
        spreadsheetId
      )}/export?format=csv`
    );
  }

  let sawAuthBlock = false;
  let lastError = 'Tidak dapat mengambil data dari link Google Spreadsheet.';

  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const text = await res.text();
      const contentType = res.headers.get('content-type') ?? '';

      if (res.status === 401 || res.status === 403) {
        sawAuthBlock = true;
        continue;
      }

      if (!res.ok) {
        lastError =
          res.status === 404
            ? 'Spreadsheet tidak ditemukan. Periksa kembali link yang dimasukkan.'
            : `Gagal membaca link spreadsheet (${res.status}).`;
        continue;
      }

      if (looksLikeHtmlLoginPage(text, contentType)) {
        sawAuthBlock = true;
        continue;
      }

      if (text.trim().length > 0) {
        return text;
      }
    } catch {
      lastError =
        'Koneksi ke Google Sheets gagal atau link belum dibuka untuk publik.';
    }
  }

  if (sawAuthBlock) {
    throw new Error(
      'Spreadsheet masih dikunci privat. Di Google Sheets klik Bagikan → ubah ke "Siapa saja yang memiliki link" (Pengakses lihat saja) agar bisa terbaca tanpa login.'
    );
  }

  throw new Error(lastError);
}

/**
 * Syncs a warehouse database slot completely without login:
 * - Uses the embedded snapshot when no public Google Sheets URL is set.
 * - Fetches public CSV directly via Google Sheets export/gviz when a URL/ID is set.
 */
export async function syncDatabaseSlot(
  slot: DatabaseSlotConfig
): Promise<{
  syncStatus: DatabaseSyncStatus;
  items: StockItem[];
}> {
  if (!slot.enabled) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle: null,
        spreadsheetId: null,
        activeTabTitle: null,
        availableTabs: [],
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        totalStokLayak: 0,
        lastSyncedAt: null,
        status: 'disabled',
        errorMessage: null,
      },
      items: [],
    };
  }

  if (!slot.urlOrId.trim()) {
    return loadEmbeddedSlotSync(slot);
  }

  const parsedInfo = extractSpreadsheetInfo(slot.urlOrId);
  if (!parsedInfo) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle: null,
        spreadsheetId: null,
        activeTabTitle: null,
        availableTabs: [],
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        totalStokLayak: 0,
        lastSyncedAt: null,
        sourceType: 'live',
        status: 'error',
        errorMessage:
          'Link atau ID Google Spreadsheet tidak valid. Tempel URL lengkap dari browser atau kosongkan untuk memakai data bawaan.',
      },
      items: [],
    };
  }

  try {
    const csvText = await fetchPublicSpreadsheetCsv(parsedInfo.spreadsheetId, {
      gid: slot.tabMode === 'gid' ? parsedInfo.gid : parsedInfo.gid,
      manualTabTitle:
        slot.tabMode === 'manual' && slot.manualTabTitle?.trim()
          ? slot.manualTabTitle.trim()
          : undefined,
    });
    const rows = parseCsvGrid(csvText);
    const activeTabTitle =
      slot.tabMode === 'manual' && slot.manualTabTitle?.trim()
        ? slot.manualTabTitle.trim()
        : detectSheetDayTitle(rows, 'Sheet Live');

    return buildResultFromGrid(slot, rows, {
      spreadsheetTitle: slot.label,
      spreadsheetId: parsedInfo.spreadsheetId,
      activeTabTitle,
      availableTabs: [{ sheetId: parsedInfo.gid ?? 0, title: activeTabTitle, index: 0 }],
      sourceType: 'live',
    });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Gagal membaca Google Spreadsheet publik.';
    const embeddedFallback = EMBEDDED_DATABASES[slot.id]
      ? loadEmbeddedSlotSync(slot)
      : null;

    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle: embeddedFallback?.syncStatus.spreadsheetTitle ?? null,
        spreadsheetId: parsedInfo.spreadsheetId,
        activeTabTitle: embeddedFallback?.syncStatus.activeTabTitle ?? null,
        availableTabs: embeddedFallback?.syncStatus.availableTabs ?? [],
        columnMap: embeddedFallback?.syncStatus.columnMap ?? null,
        itemCount: embeddedFallback?.items.length ?? 0,
        totalStokAkhir: embeddedFallback?.syncStatus.totalStokAkhir ?? 0,
        totalRusak: embeddedFallback?.syncStatus.totalRusak ?? 0,
        totalStokLayak: embeddedFallback?.syncStatus.totalStokLayak ?? 0,
        lastSyncedAt: new Date().toISOString(),
        sourceType: 'live',
        status: 'error',
        errorMessage: `${msg}${
          embeddedFallback
            ? ' Sementara menampilkan data bawaan tersimpan.'
            : ''
        }`,
      },
      items: embeddedFallback?.items ?? [],
    };
  }
}
