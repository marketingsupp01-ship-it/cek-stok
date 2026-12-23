export type TabSyncMode = 'auto' | 'latest' | 'first' | 'gid' | 'manual';

export interface DatabaseSlotConfig {
  id: string; // 'db-1' | 'db-2' | 'db-3'
  label: string; // Custom label or spreadsheet title
  urlOrId: string;
  enabled: boolean;
  tabMode: TabSyncMode;
  manualTabTitle?: string;
}

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  index: number;
  hidden?: boolean;
}

export interface DetectedColumnMap {
  headerRowNumber: number; // 1-indexed for display
  sheetBanner: string | null;
  namaCol: number;
  tebalCol: number | null;
  panjangCol: number | null;
  stokAkhirCol: number | null;
  rusakCol: number | null;
  totalKeluarCol: number | null;
  soCol: number | null;
  namaHeaderLabel: string;
  tebalHeaderLabel: string | null;
  panjangHeaderLabel: string | null;
  namaColLetter: string;
  tebalColLetter: string | null;
  panjangColLetter: string | null;
  stokAkhirColLetter: string | null;
  rusakColLetter: string | null;
  totalKeluarColLetter: string | null;
  soColLetter: string | null;
}

export interface StockItem {
  id: string;
  databaseId: string;
  databaseName: string;
  spreadsheetId: string;
  sheetTitle: string;
  rowNumber: number; // 1-indexed
  nama: string;
  tebal: string;
  panjang: string;
  namaLabel: string;
  tebalLabel: string | null;
  panjangLabel: string | null;
  stokAkhir: number; // Original STOK AKHIR GUDANG from sheet
  stokAkhirRaw: string;
  rusak: number;
  rusakRaw: string;
  stokLayak: number; // Real usable stock: stokAkhir - rusak
  totalKeluar: number | null;
  so: number | null;
}

export interface DatabaseSyncStatus {
  databaseId: string;
  label: string;
  spreadsheetTitle: string | null;
  spreadsheetId: string | null;
  activeTabTitle: string | null;
  availableTabs: SheetTabMeta[];
  columnMap: DetectedColumnMap | null;
  itemCount: number;
  totalStokAkhir: number;
  totalRusak: number;
  totalStokLayak: number;
  lastSyncedAt: string | null;
  sourceType?: 'embedded' | 'live';
  status: 'idle' | 'loading' | 'success' | 'error' | 'unconfigured' | 'disabled';
  errorMessage: string | null;
}

export type StockStatusFilter = 'all' | 'available' | 'low' | 'empty' | 'damaged';

export interface SearchSummary {
  totalItems: number;
  totalStokAkhir: number;
  totalRusak: number;
  totalStokLayak: number;
  byDatabase: Array<{
    databaseId: string;
    databaseName: string;
    itemCount: number;
    stokAkhir: number;
    rusak: number;
    stokLayak: number;
  }>;
}
