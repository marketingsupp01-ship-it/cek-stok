import type {
  DatabaseSlotConfig,
  DatabaseSyncStatus,
  SheetTabMeta,
  StockItem,
} from '../types/inventory';
import {
  extractSpreadsheetInfo,
  parseSheetGrid,
  selectTargetSheet,
} from '../utils/spreadsheetParser';

export class SheetsAuthExpiredError extends Error {
  constructor(message = 'Sesi akses Google Sheets berakhir. Silakan masuk ulang.') {
    super(message);
    this.name = 'SheetsAuthExpiredError';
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
  error?: { code?: number; message?: string };
}

interface SheetsApiValuesResponse {
  values?: string[][];
  error?: { code?: number; message?: string };
}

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
        lastSyncedAt: null,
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
        lastSyncedAt: null,
        status: 'error',
        errorMessage:
          'Link atau ID Google Spreadsheet tidak valid. Tempel URL lengkap dari browser.',
      },
      items: [],
    };
  }

  const { spreadsheetId, gid } = parsedInfo;

  // 1. Fetch spreadsheet metadata & tab list
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (metaRes.status === 401) {
    throw new SheetsAuthExpiredError();
  }

  const metaData = (await metaRes.json()) as SheetsApiMetaResponse;

  if (!metaRes.ok) {
    const msg =
      metaRes.status === 403
        ? 'Akun Google Anda tidak memiliki izin akses baca pada spreadsheet ini.'
        : metaRes.status === 404
        ? 'Spreadsheet tidak ditemukan. Periksa kembali link yang dimasukkan.'
        : metaData.error?.message || `Gagal membaca spreadsheet (${metaRes.status}).`;

    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle: null,
        spreadsheetId,
        activeTabTitle: null,
        availableTabs: [],
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        lastSyncedAt: null,
        status: 'error',
        errorMessage: msg,
      },
      items: [],
    };
  }

  const spreadsheetTitle = metaData.properties?.title || slot.label;
  const availableTabs: SheetTabMeta[] = (metaData.sheets ?? []).map((s, idx) => ({
    sheetId: s.properties?.sheetId ?? idx,
    title: s.properties?.title ?? `Sheet${idx + 1}`,
    index: s.properties?.index ?? idx,
    hidden: Boolean(s.properties?.hidden),
  }));

  const targetTab = selectTargetSheet(
    availableTabs,
    slot.tabMode,
    slot.manualTabTitle,
    gid
  );

  if (!targetTab) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle,
        spreadsheetId,
        activeTabTitle: null,
        availableTabs,
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        lastSyncedAt: null,
        status: 'error',
        errorMessage: 'Spreadsheet tidak memiliki tab sheet yang dapat dibaca.',
      },
      items: [],
    };
  }

  // 2. Fetch full grid values of the active daily tab
  const escapedTab = targetTab.title.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTab}'`);
  const valuesRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}?valueRenderOption=FORMATTED_VALUE`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (valuesRes.status === 401) {
    throw new SheetsAuthExpiredError();
  }

  const valuesData = (await valuesRes.json()) as SheetsApiValuesResponse;
  if (!valuesRes.ok) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: slot.label,
        spreadsheetTitle,
        spreadsheetId,
        activeTabTitle: targetTab.title,
        availableTabs,
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        lastSyncedAt: null,
        status: 'error',
        errorMessage:
          valuesData.error?.message ||
          `Gagal mengambil isi tab "${targetTab.title}".`,
      },
      items: [],
    };
  }

  const rows = valuesData.values ?? [];
  const effectiveName = slot.label.trim() || spreadsheetTitle;
  const { columnMap, items } = parseSheetGrid(rows, {
    databaseId: slot.id,
    databaseName: effectiveName,
    spreadsheetId,
    sheetTitle: targetTab.title,
  });

  if (!columnMap) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: effectiveName,
        spreadsheetTitle,
        spreadsheetId,
        activeTabTitle: targetTab.title,
        availableTabs,
        columnMap: null,
        itemCount: 0,
        totalStokAkhir: 0,
        totalRusak: 0,
        lastSyncedAt: new Date().toISOString(),
        status: 'error',
        errorMessage: `Header kolom NAMA atau UKURAN tidak ditemukan pada tab "${targetTab.title}".`,
      },
      items: [],
    };
  }

  if (columnMap.stokAkhirCol === null) {
    return {
      syncStatus: {
        databaseId: slot.id,
        label: effectiveName,
        spreadsheetTitle,
        spreadsheetId,
        activeTabTitle: targetTab.title,
        availableTabs,
        columnMap,
        itemCount: items.length,
        totalStokAkhir: 0,
        totalRusak: 0,
        lastSyncedAt: new Date().toISOString(),
        status: 'error',
        errorMessage: `Kolom "STOK AKHIR GUDANG" tidak ditemukan pada baris header #${columnMap.headerRowNumber} di tab "${targetTab.title}".`,
      },
      items,
    };
  }

  const totalStokAkhir = items.reduce((acc, item) => acc + item.stokAkhir, 0);
  const totalRusak = items.reduce((acc, item) => acc + item.rusak, 0);

  return {
    syncStatus: {
      databaseId: slot.id,
      label: effectiveName,
      spreadsheetTitle,
      spreadsheetId,
      activeTabTitle: targetTab.title,
      availableTabs,
      columnMap,
      itemCount: items.length,
      totalStokAkhir,
      totalRusak,
      lastSyncedAt: new Date().toISOString(),
      status: 'success',
      errorMessage: null,
    },
    items,
  };
}
