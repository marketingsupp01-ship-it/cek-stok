import type {
  DatabaseSlotConfig,
  DatabaseSyncStatus,
  SheetTabMeta,
  StockItem,
} from '../types/inventory';
import {
  extractSpreadsheetInfo,
  getIndonesiaDate,
  parseSheetGrid,
  selectTargetSheet,
} from '../utils/spreadsheetParser';

export class AuthExpiredError extends Error {
  constructor(message = 'Sesi akses Google Sheets berakhir. Silakan masuk ulang.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

interface SheetsApiMetaResponse {
  properties?: { title?: string };
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
      index?: number;
      hidden?: boolean;
    };
  }>;
}

interface SheetsApiValuesResponse {
  values?: unknown[][];
}

function buildResultFromGrid(
  slot: DatabaseSlotConfig,
  rows: string[][],
  meta: {
    spreadsheetTitle: string;
    spreadsheetId: string;
    activeTabTitle: string;
    availableTabs: SheetTabMeta[];
    sourceType: 'live';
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

function quoteSheetTitleForRange(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

async function fetchSheetsJson<T>(url: string, accessToken: string): Promise<T> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
    if (res.status === 401) {
      throw new AuthExpiredError();
    }
    if (res.status === 403) {
      throw new Error(
        'Akun Google ini belum memiliki akses ke spreadsheet tersebut. Pastikan Anda login dengan akun yang bisa membuka file.'
      );
    }
    if (res.status === 404) {
      throw new Error(
        'Spreadsheet tidak ditemukan. Periksa kembali link yang dimasukkan.'
      );
    }
    if (!res.ok) {
      let detail = '';
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        detail = body?.error?.message ? `: ${body.error.message}` : '';
      } catch {
        // ignore JSON parse errors
      }
      throw new Error(`Gagal membaca Google Sheets (${res.status})${detail}`);
    }
    return (await res.json()) as T;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Syncs a warehouse database slot directly via Google Sheets API v4 using the signed-in
 * user's read-only OAuth access token. Always picks today's / newest date tab (WIB) in 'auto' mode.
 */
export async function syncDatabaseSlot(
  slot: DatabaseSlotConfig,
  accessToken: string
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
        status: 'unconfigured',
        errorMessage: null,
      },
      items: [],
    };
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
          'Link atau ID Google Spreadsheet tidak valid. Tempel URL lengkap dari browser.',
      },
      items: [],
    };
  }

  const encodedId = encodeURIComponent(parsedInfo.spreadsheetId);
  const todayWib = getIndonesiaDate();

  try {
    const meta = await fetchSheetsJson<SheetsApiMetaResponse>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}?fields=properties.title,sheets(properties(sheetId,title,index,hidden))`,
      accessToken
    );

    const availableTabs: SheetTabMeta[] = (meta.sheets ?? [])
      .map((s, idx) => ({
        sheetId: s.properties?.sheetId ?? idx,
        title: s.properties?.title ?? `Sheet ${idx + 1}`,
        index: s.properties?.index ?? idx,
        hidden: Boolean(s.properties?.hidden),
      }))
      .sort((a, b) => a.index - b.index);

    const spreadsheetTitle = meta.properties?.title?.trim() || slot.label;

    const targetTab = selectTargetSheet(
      availableTabs,
      slot.tabMode,
      slot.manualTabTitle,
      parsedInfo.gid,
      todayWib
    );

    if (!targetTab) {
      throw new Error('Tidak ada tab sheet yang ditemukan di spreadsheet ini.');
    }

    const range = quoteSheetTitleForRange(targetTab.title);
    const valuesRes = await fetchSheetsJson<SheetsApiValuesResponse>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}/values/${encodeURIComponent(
        range
      )}?valueRenderOption=FORMATTED_VALUE`,
      accessToken
    );

    const rows: string[][] = (valuesRes.values ?? []).map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []
    );

    return buildResultFromGrid(slot, rows, {
      spreadsheetTitle,
      spreadsheetId: parsedInfo.spreadsheetId,
      activeTabTitle: targetTab.title,
      availableTabs,
      sourceType: 'live',
    });
  } catch (err) {
    if (err instanceof AuthExpiredError) {
      throw err;
    }
    const msg =
      err instanceof Error
        ? err.message
        : 'Gagal membaca Google Spreadsheet.';

    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle: null,
        spreadsheetId: parsedInfo.spreadsheetId,
        activeTabTitle: null,
        availableTabs: [],
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        totalStokLayak: 0,
        lastSyncedAt: new Date().toISOString(),
        sourceType: 'live',
        status: 'error',
        errorMessage: msg,
      },
      items: [],
    };
  }
}
