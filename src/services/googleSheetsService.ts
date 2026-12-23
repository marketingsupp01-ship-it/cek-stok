import { EMBEDDED_DATABASES } from '../data/embeddedSheets';
import type {
  DatabaseSlotConfig,
  DatabaseSyncStatus,
  SheetTabMeta,
  StockItem,
} from '../types/inventory';
import {
  buildDateTabCandidates,
  detectSheetDateKey,
  detectSheetDayTitle,
  extractPublicTabsFromHtml,
  extractSpreadsheetInfo,
  getIndonesiaDate,
  parseCsvGrid,
  parseSheetGrid,
  parseTabDateKey,
  selectTargetSheet,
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

function csvFingerprint(csvText: string): string {
  return csvText.trim().slice(0, 600).replace(/\s+/g, ' ');
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { cache: 'no-store', signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function fetchPublicSheetTabs(
  spreadsheetId: string
): Promise<SheetTabMeta[]> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const urls = [
    `https://docs.google.com/spreadsheets/d/${encodedId}/htmlview`,
    `https://docs.google.com/spreadsheets/d/${encodedId}/pubhtml`,
  ];

  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(url, 8000);
      if (!res.ok) continue;
      const html = await res.text();
      const tabs = extractPublicTabsFromHtml(html);
      if (tabs.length > 0) return tabs;
    } catch {
      // Blocked by CORS or timeout — fall back to gviz probing
    }
  }
  return [];
}

async function fetchCsvByUrl(url: string): Promise<{
  text: string | null;
  authBlocked: boolean;
  status: number | null;
}> {
  try {
    const res = await fetchWithTimeout(url, 8000);
    const text = await res.text();
    const contentType = res.headers.get('content-type') ?? '';
    if (res.status === 401 || res.status === 403) {
      return { text: null, authBlocked: true, status: res.status };
    }
    if (!res.ok) {
      return { text: null, authBlocked: false, status: res.status };
    }
    if (looksLikeHtmlLoginPage(text, contentType)) {
      return { text: null, authBlocked: true, status: res.status };
    }
    if (text.trim().length > 0) {
      return { text, authBlocked: false, status: res.status };
    }
    return { text: null, authBlocked: false, status: res.status };
  } catch {
    return { text: null, authBlocked: false, status: null };
  }
}

async function fetchPublicSpreadsheetCsv(
  spreadsheetId: string,
  options: { gid: number | null; manualTabTitle?: string }
): Promise<string> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const bust = `_t=${Date.now()}`;
  const candidates: string[] = [];

  if (options.manualTabTitle) {
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodedId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(
        options.manualTabTitle
      )}&${bust}`
    );
  } else if (options.gid !== null) {
    // Prefer export?format=csv because it preserves exact raw headers (STOK AKHIR GUDANG, RUSAK)
    // and returns Access-Control-Allow-Origin: *
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodedId}/export?format=csv&gid=${options.gid}&${bust}`
    );
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodedId}/gviz/tq?tqx=out:csv&gid=${options.gid}&${bust}`
    );
  } else {
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodedId}/export?format=csv&${bust}`
    );
    candidates.push(
      `https://docs.google.com/spreadsheets/d/${encodedId}/gviz/tq?tqx=out:csv&${bust}`
    );
  }

  let sawAuthBlock = false;
  let lastError = 'Tidak dapat mengambil data dari link Google Spreadsheet.';

  for (const url of candidates) {
    const result = await fetchCsvByUrl(url);
    if (result.authBlocked) {
      sawAuthBlock = true;
      continue;
    }
    if (result.text !== null) {
      return result.text;
    }
    if (result.status === 404) {
      lastError =
        'Spreadsheet tidak ditemukan. Periksa kembali link yang dimasukkan.';
    } else if (result.status !== null) {
      lastError = `Gagal membaca link spreadsheet (${result.status}).`;
    } else {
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
 * When tab list HTML is unavailable (CORS), probes candidate date tab names via gviz/tq
 * starting from today (WIB) and stepping back up to 3 days. Fingerprints against the default
 * tab so silent gviz fallbacks to tab 1 are rejected.
 */
async function probeLatestDateTabCsv(
  spreadsheetId: string,
  defaultCsv: string,
  referenceDate: Date
): Promise<{ csvText: string; tabTitle: string } | null> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const defaultFp = csvFingerprint(defaultCsv);
  const defaultDateKey = detectSheetDateKey(
    parseCsvGrid(defaultCsv),
    referenceDate.getFullYear()
  );

  // Check today (offset 0) first, then up to 3 previous days
  for (let offsetDays = 0; offsetDays <= 3; offsetDays++) {
    const targetDate = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - offsetDays
    );
    const targetKey =
      targetDate.getFullYear() * 10000 +
      (targetDate.getMonth() + 1) * 100 +
      targetDate.getDate();

    // Stop stepping back if default tab already has a newer or equal date
    if (defaultDateKey !== null && defaultDateKey > targetKey) {
      break;
    }

    const candidates = buildDateTabCandidates(targetDate);
    // Probe most common formats in parallel for speed
    const settled = await Promise.all(
      candidates.slice(0, 8).map(async (tabTitle) => {
        const url = `https://docs.google.com/spreadsheets/d/${encodedId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(
          tabTitle
        )}&_t=${Date.now()}`;
        const res = await fetchCsvByUrl(url);
        if (!res.text) return null;
        const fp = csvFingerprint(res.text);
        if (fp === defaultFp) {
          // gviz silently falls back to tab 1 when tab name doesn't exist;
          // only accept if the CSV banner itself explicitly confirms targetKey
          const bannerDateKey = detectSheetDateKey(
            parseCsvGrid(res.text),
            targetDate.getFullYear()
          );
          if (bannerDateKey !== targetKey) return null;
        }
        return { csvText: res.text, tabTitle };
      })
    );

    const matched = settled.find((item) => item !== null);
    if (matched) return matched;
  }

  return null;
}

/**
 * Syncs a warehouse database slot completely without login:
 * - Uses the embedded snapshot when no public Google Sheets URL is set.
 * - Fetches public CSV directly via Google Sheets export/gviz when a URL/ID is set.
 * - In 'auto' mode, always selects today's / the newest date tab (WIB / Asia/Jakarta).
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

  const todayWib = getIndonesiaDate();

  try {
    // 1) Manual tab selection
    if (slot.tabMode === 'manual' && slot.manualTabTitle?.trim()) {
      const manualTitle = slot.manualTabTitle.trim();
      const csvText = await fetchPublicSpreadsheetCsv(parsedInfo.spreadsheetId, {
        gid: null,
        manualTabTitle: manualTitle,
      });
      const rows = parseCsvGrid(csvText);
      const discoveredTabs = await fetchPublicSheetTabs(parsedInfo.spreadsheetId);
      const availableTabs =
        discoveredTabs.length > 0
          ? discoveredTabs
          : [{ sheetId: parsedInfo.gid ?? 0, title: manualTitle, index: 0 }];

      return buildResultFromGrid(slot, rows, {
        spreadsheetTitle: slot.label,
        spreadsheetId: parsedInfo.spreadsheetId,
        activeTabTitle: manualTitle,
        availableTabs,
        sourceType: 'live',
      });
    }

    // 2) Fixed GID mode (explicitly pinned to the URL's gid)
    if (slot.tabMode === 'gid' && parsedInfo.gid !== null) {
      const csvText = await fetchPublicSpreadsheetCsv(parsedInfo.spreadsheetId, {
        gid: parsedInfo.gid,
      });
      const rows = parseCsvGrid(csvText);
      const discoveredTabs = await fetchPublicSheetTabs(parsedInfo.spreadsheetId);
      const matchedTab = discoveredTabs.find((t) => t.sheetId === parsedInfo.gid);
      const activeTabTitle =
        matchedTab?.title ?? detectSheetDayTitle(rows, 'Sheet Live');
      const availableTabs =
        discoveredTabs.length > 0
          ? discoveredTabs
          : [{ sheetId: parsedInfo.gid, title: activeTabTitle, index: 0 }];

      return buildResultFromGrid(slot, rows, {
        spreadsheetTitle: slot.label,
        spreadsheetId: parsedInfo.spreadsheetId,
        activeTabTitle,
        availableTabs,
        sourceType: 'live',
      });
    }

    // 3) First tab mode
    if (slot.tabMode === 'first') {
      const csvText = await fetchPublicSpreadsheetCsv(parsedInfo.spreadsheetId, {
        gid: null,
      });
      const rows = parseCsvGrid(csvText);
      const activeTabTitle = detectSheetDayTitle(rows, 'Tab Pertama');
      return buildResultFromGrid(slot, rows, {
        spreadsheetTitle: slot.label,
        spreadsheetId: parsedInfo.spreadsheetId,
        activeTabTitle,
        availableTabs: [{ sheetId: 0, title: activeTabTitle, index: 0 }],
        sourceType: 'live',
      });
    }

    // 4) Auto / Latest mode: ALWAYS resolve to today's / newest date tab (WIB)
    const discoveredTabs = await fetchPublicSheetTabs(parsedInfo.spreadsheetId);
    if (discoveredTabs.length > 0) {
      const targetTab = selectTargetSheet(
        discoveredTabs,
        slot.tabMode,
        slot.manualTabTitle,
        parsedInfo.gid,
        todayWib
      );
      if (targetTab) {
        const csvText = await fetchPublicSpreadsheetCsv(
          parsedInfo.spreadsheetId,
          { gid: targetTab.sheetId }
        );
        const rows = parseCsvGrid(csvText);
        return buildResultFromGrid(slot, rows, {
          spreadsheetTitle: slot.label,
          spreadsheetId: parsedInfo.spreadsheetId,
          activeTabTitle: targetTab.title,
          availableTabs: discoveredTabs,
          sourceType: 'live',
        });
      }
    }

    // Fallback when htmlview is blocked by CORS: fetch default CSV + probe date tab names
    const defaultCsv = await fetchPublicSpreadsheetCsv(parsedInfo.spreadsheetId, {
      gid: null,
    });
    const probed = await probeLatestDateTabCsv(
      parsedInfo.spreadsheetId,
      defaultCsv,
      todayWib
    );

    let chosenCsv = probed?.csvText ?? defaultCsv;
    let chosenTitle =
      probed?.tabTitle ??
      detectSheetDayTitle(parseCsvGrid(defaultCsv), 'Sheet Live');
    let chosenDateKey =
      (probed ? parseTabDateKey(probed.tabTitle, todayWib.getFullYear()) : null) ??
      detectSheetDateKey(parseCsvGrid(chosenCsv), todayWib.getFullYear());

    // Also compare URL's gid tab if present and no exact newer date tab beat it
    if (parsedInfo.gid !== null && !probed) {
      try {
        const gidCsv = await fetchPublicSpreadsheetCsv(parsedInfo.spreadsheetId, {
          gid: parsedInfo.gid,
        });
        const gidRows = parseCsvGrid(gidCsv);
        const gidDateKey = detectSheetDateKey(gidRows, todayWib.getFullYear());
        if (
          gidDateKey !== null &&
          (chosenDateKey === null || gidDateKey >= chosenDateKey)
        ) {
          chosenCsv = gidCsv;
          chosenTitle = detectSheetDayTitle(gidRows, chosenTitle);
          chosenDateKey = gidDateKey;
        }
      } catch {
        // Keep defaultCsv if gid fetch fails
      }
    }

    const rows = parseCsvGrid(chosenCsv);
    return buildResultFromGrid(slot, rows, {
      spreadsheetTitle: slot.label,
      spreadsheetId: parsedInfo.spreadsheetId,
      activeTabTitle: chosenTitle,
      availableTabs: [
        { sheetId: parsedInfo.gid ?? 0, title: chosenTitle, index: 0 },
      ],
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
        sourceType: embeddedFallback ? 'embedded' : 'live',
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
