import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import type {
  DatabaseSlotConfig,
  DatabaseSyncStatus,
  StockItem,
  StockStatusFilter,
  TabSyncMode,
} from '../types/inventory';
import { searchStockItems } from '../utils/spreadsheetParser';

interface StockSearchWorkspaceProps {
  items: StockItem[];
  slots: DatabaseSlotConfig[];
  statuses: DatabaseSyncStatus[];
  isSyncing: boolean;
  lowStockThreshold: number;
  lastSyncedAt: string | null;
  todayWibLabel: string;
  tabSwitchNotice: string | null;
  onDismissTabNotice: () => void;
  onChangeSlotTab: (
    databaseId: string,
    tabMode: TabSyncMode,
    manualTabTitle?: string
  ) => void;
  onGoToConfig: () => void;
  onGoToColumns: () => void;
}

export function StockSearchWorkspace({
  items,
  slots,
  statuses,
  isSyncing,
  lowStockThreshold,
  lastSyncedAt,
  todayWibLabel,
  tabSwitchNotice,
  onDismissTabNotice,
  onChangeSlotTab,
  onGoToConfig,
  onGoToColumns,
}: StockSearchWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [selectedDb, setSelectedDb] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>('all');

  const activeDbStatuses = useMemo(
    () =>
      statuses.filter(
        (s) => s.status !== 'unconfigured' && s.status !== 'disabled'
      ),
    [statuses]
  );

  const errorStatuses = useMemo(
    () => activeDbStatuses.filter((s) => s.status === 'error'),
    [activeDbStatuses]
  );

  const syncedSuccessCount = activeDbStatuses.filter(
    (s) => s.status === 'success'
  ).length;

  const { results, summary } = useMemo(
    () =>
      searchStockItems(items, query, {
        databaseId: selectedDb,
        status: statusFilter,
        lowStockThreshold,
      }),
    [items, query, selectedDb, statusFilter, lowStockThreshold]
  );

  const formattedLastSync = useMemo(() => {
    if (!lastSyncedAt) return 'Belum disinkronkan';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(lastSyncedAt));
    } catch {
      return 'Baru saja';
    }
  }, [lastSyncedAt]);

  const hasAnyColumnKeluar = useMemo(
    () => results.some((r) => r.totalKeluar !== null || r.so !== null),
    [results]
  );

  const { col1Label, col2Label, col3Label } = useMemo(() => {
    const selectedStatus =
      selectedDb !== 'all'
        ? activeDbStatuses.find((s) => s.databaseId === selectedDb)
        : null;
    return {
      col1Label: selectedStatus?.columnMap?.namaHeaderLabel ?? 'Nama / Ukuran',
      col2Label: selectedStatus?.columnMap?.tebalHeaderLabel ?? 'Tebal / Ø',
      col3Label:
        selectedStatus?.columnMap?.panjangHeaderLabel ?? 'Panjang / Mark',
    };
  }, [selectedDb, activeDbStatuses]);

  const statusByDbId = useMemo(() => {
    const map = new Map<string, DatabaseSyncStatus>();
    for (const st of activeDbStatuses) {
      map.set(st.databaseId, st);
    }
    return map;
  }, [activeDbStatuses]);

  const slotByDbId = useMemo(() => {
    const map = new Map<string, DatabaseSlotConfig>();
    for (const sl of slots) {
      map.set(sl.id, sl);
    }
    return map;
  }, [slots]);

  const duplicateSheetGroups = useMemo(() => {
    const byId = new Map<string, string[]>();
    for (const st of activeDbStatuses) {
      if (!st.spreadsheetId) continue;
      const list = byId.get(st.spreadsheetId) ?? [];
      list.push(st.label);
      byId.set(st.spreadsheetId, list);
    }
    return Array.from(byId.values()).filter((names) => names.length > 1);
  }, [activeDbStatuses]);

  return (
    <section className="space-y-5">
      {/* Search & Filter Focal Anchor */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col gap-3.5">
          <div className="w-full">
            <label
              htmlFor="stock-search-input"
              className="block text-xs font-semibold text-slate-700 mb-2"
            >
              Cari Barang di Semua Database (Nama/Ukuran, Tebal/Ø, atau Panjang/Mark)
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="stock-search-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ketik nama, tebal, atau panjang... contoh: spandek kencana 0.25 4m, kanal C75, P 6 SNI"
                autoFocus
                className="w-full pl-10 pr-10 py-2.5 text-sm sm:text-base bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Bersihkan kata kunci pencarian"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Database Segmented Filter */}
            <div
              role="group"
              aria-label="Filter database spreadsheet"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
            >
              <button
                type="button"
                onClick={() => setSelectedDb('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedDb === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua ({activeDbStatuses.length})
              </button>
              {activeDbStatuses.map((db) => (
                <button
                  key={db.databaseId}
                  type="button"
                  onClick={() => setSelectedDb(db.databaseId)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedDb === db.databaseId
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {db.label}
                </button>
              ))}
            </div>

            {/* Condition Filter */}
            <select
              aria-label="Filter kondisi stok"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as StockStatusFilter)
              }
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-blue-700 shrink-0 self-start sm:self-auto"
            >
              <option value="all">Semua Kondisi</option>
              <option value="available">Stok Tersedia (&gt; 0)</option>
              <option value="low">Stok Menipis (1–{lowStockThreshold})</option>
              <option value="empty">Stok Habis (0)</option>
              <option value="damaged">Ada Barang Rusak (&gt; 0)</option>
            </select>
          </div>
        </div>

        {/* Summary Metric Strip (4 clean tabular cells, separated by hairline borders) */}
        <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {query.trim() ? 'Cocok Pencarian' : 'Total Baris Terindeks'}
            </div>
            <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
              {summary.totalItems.toLocaleString('id-ID')}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">
              Stok Akhir Layak Pakai (Real)
            </div>
            <div
              className={`mt-1 font-mono-tabular text-2xl font-bold ${
                summary.totalStokLayak < 0
                  ? 'text-red-700'
                  : 'text-emerald-700'
              }`}
            >
              {summary.totalStokLayak.toLocaleString('id-ID')}
            </div>
            {summary.totalRusak > 0 && (
              <div className="mt-1 text-[11px] text-slate-500 font-mono-tabular">
                Asal {summary.totalStokAkhir.toLocaleString('id-ID')} −{' '}
                {summary.totalRusak.toLocaleString('id-ID')} rusak
              </div>
            )}
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">
              Total Barang Rusak
            </div>
            <div
              className={`mt-1 font-mono-tabular text-2xl font-bold ${
                summary.totalRusak > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {summary.totalRusak.toLocaleString('id-ID')}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">
              Database Tersinkron
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono-tabular text-2xl font-bold text-slate-900">
                {syncedSuccessCount}/{activeDbStatuses.length}
              </span>
              <button
                type="button"
                onClick={onGoToColumns}
                className="text-xs text-blue-700 hover:underline whitespace-nowrap"
              >
                Pukul {formattedLastSync}
              </button>
            </div>
            {syncedSuccessCount > 0 && (
              <div className="mt-1 text-[11px] text-slate-500 truncate">
                Target tgl:{' '}
                <span className="font-mono-tabular font-semibold text-slate-700">
                  {todayWibLabel}
                </span>{' '}
                (WIB)
              </div>
            )}
          </div>
        </div>

        {/* Inline Active Tab Switcher & Detected Column Audit Strip */}
        {activeDbStatuses.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3">
            {activeDbStatuses.map((db) => {
              const slot = slotByDbId.get(db.databaseId);
              const visibleTabs = db.availableTabs.filter((t) => !t.hidden);
              const selectValue =
                slot?.tabMode === 'manual' && slot.manualTabTitle
                  ? slot.manualTabTitle
                  : '__auto__';

              return (
                <div
                  key={db.databaseId}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {db.label}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap">
                      {db.columnMap?.stokAkhirColLetter
                        ? `Stok: Kol ${db.columnMap.stokAkhirColLetter}`
                        : 'Kolom ?'}
                      {db.columnMap?.rusakColLetter
                        ? ` · Rusak: ${db.columnMap.rusakColLetter}`
                        : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      {db.sourceType === 'live' ? 'Link Live' : 'Data Bawaan'}
                      {db.activeTabTitle ? ` · ${db.activeTabTitle}` : ''}
                    </span>
                    <span className="font-mono-tabular text-slate-700 font-medium">
                      {db.itemCount.toLocaleString('id-ID')} item
                    </span>
                  </div>

                  {db.sourceType === 'live' && visibleTabs.length > 1 && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <label
                        htmlFor={`tab-select-${db.databaseId}`}
                        className="text-[11px] text-slate-500 shrink-0"
                      >
                        Tab:
                      </label>
                      <select
                        id={`tab-select-${db.databaseId}`}
                        aria-label={`Pilih tab sheet untuk ${db.label}`}
                        value={selectValue}
                        disabled={isSyncing}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__auto__') {
                            onChangeSlotTab(db.databaseId, 'auto');
                          } else {
                            onChangeSlotTab(db.databaseId, 'manual', val);
                          }
                        }}
                        className="flex-1 min-w-0 px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded text-slate-800 focus:outline-none focus:border-blue-700 disabled:opacity-60"
                      >
                        <option value="__auto__">
                          {db.activeTabTitle
                            ? `Otomatis (${db.activeTabTitle})`
                            : 'Otomatis (Tab Terbaru)'}
                        </option>
                        {visibleTabs
                          .slice(-30)
                          .reverse()
                          .map((tab) => (
                            <option key={tab.sheetId} value={tab.title}>
                              {tab.title}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Duplicate Spreadsheet URL hint if two slots point to the same file */}
        {duplicateSheetGroups.length > 0 && (
          <div className="mt-3 text-xs text-amber-800 flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <span>
              Catatan: {duplicateSheetGroups.map((g) => g.join(' & ')).join('; ')}{' '}
              memakai link spreadsheet yang sama sehingga datanya muncul ganda.
            </span>
            <button
              type="button"
              onClick={onGoToConfig}
              className="font-semibold underline whitespace-nowrap shrink-0"
            >
              Ubah Link
            </button>
          </div>
        )}

        {/* Per-database breakdown when actively searching */}
        {query.trim() && summary.byDatabase.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              Rincian per Gudang:
            </span>
            {summary.byDatabase.map((db) => (
              <span key={db.databaseId} className="inline-flex items-center gap-1.5">
                <span className="font-medium text-slate-900">
                  {db.databaseName}:
                </span>
                <span className="font-mono-tabular text-emerald-700 font-semibold">
                  Layak {db.stokLayak.toLocaleString('id-ID')}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    db.rusak > 0 ? 'text-rose-700' : 'text-slate-500'
                  }`}
                >
                  Rusak {db.rusak.toLocaleString('id-ID')}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Automatic daily tab switch notification */}
      {tabSwitchNotice && (
        <div
          role="status"
          className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-blue-900"
        >
          <span>{tabSwitchNotice}</span>
          <button
            type="button"
            onClick={onDismissTabNotice}
            aria-label="Tutup pemberitahuan pembaruan tab"
            className="text-blue-700 hover:text-blue-900 p-1 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Sync errors if any spreadsheet had issues */}
      {errorStatuses.length > 0 && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-red-900">
            <AlertTriangle
              className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              {errorStatuses.map((err) => (
                <p key={err.databaseId}>
                  <strong className="font-semibold">{err.label}:</strong>{' '}
                  {err.errorMessage}
                </p>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToConfig}
            className="px-3 py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-300 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Periksa Link
          </button>
        </div>
      )}

      {/* Main High-Density Data Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {activeDbStatuses.length === 0 && !isSyncing ? (
          <div className="p-8 sm:p-12 text-center">
            <Database
              className="w-9 h-9 text-blue-700 mx-auto mb-3"
              aria-hidden="true"
            />
            <h2 className="text-lg font-bold text-slate-900">
              Hubungkan 3 Link Google Spreadsheet Gudang
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
              Kolom pencarian di atas siap digunakan setelah Anda menempelkan
              minimal satu link spreadsheet (mendukung format NAMA/TEBAL/PANJANG,
              UKURAN/TEBAL, maupun UKURAN/Ø/MARK).
            </p>
            <button
              type="button"
              onClick={onGoToConfig}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <Settings2 className="w-4 h-4" aria-hidden="true" />
              <span>Atur 3 Link Spreadsheet</span>
            </button>
          </div>
        ) : isSyncing && items.length === 0 ? (
          <div className="p-6 space-y-3" aria-busy="true" aria-label="Memuat data stok">
            {[1, 2, 3, 4, 5, 6].map((row) => (
              <div
                key={row}
                className="h-10 bg-slate-100 rounded animate-pulse"
              />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              {query.trim()
                ? `Tidak ada barang yang cocok dengan "${query.trim()}"`
                : 'Tidak ada data stok untuk filter ini'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Periksa ejaan nama barang, ukuran, tebal, atau panjang, atau ubah
              filter database di atas.
            </p>
            {(query.trim() || selectedDb !== 'all' || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedDb('all');
                  setStatusFilter('all');
                }}
                className="mt-4 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                Reset Pencarian & Filter
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">
                        {col1Label} &amp; Sumber Sheet
                      </th>
                      <th className="py-3 px-4 whitespace-nowrap">
                        {col2Label}
                      </th>
                      <th className="py-3 px-4 whitespace-nowrap">
                        {col3Label}
                      </th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        Stok Layak Pakai
                      </th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        Rusak
                      </th>
                      {hasAnyColumnKeluar && (
                        <th className="py-3 px-4 text-right whitespace-nowrap hidden md:table-cell">
                          Keluar / SO
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {results.map((item) => {
                      const stockCondition =
                        item.stokLayak <= 0
                          ? { label: 'Habis', cls: 'text-red-700' }
                          : item.stokLayak <= lowStockThreshold
                          ? { label: 'Menipis', cls: 'text-amber-700' }
                          : { label: 'Layak Pakai', cls: 'text-emerald-700' };

                      const dbColLetter =
                        statusByDbId.get(item.databaseId)?.columnMap
                          ?.stokAkhirColLetter ?? null;

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-2.5 px-4 min-w-[220px]">
                            <div className="font-semibold text-slate-900">
                              {item.nama}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                              <span>{item.databaseName}</span>
                              <span aria-hidden="true">·</span>
                              <span>Tab {item.sheetTitle}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">
                                Baris {item.rowNumber}
                                {dbColLetter ? ` · Kol ${dbColLetter}` : ''}
                              </span>
                            </div>
                          </td>

                          <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                            {item.tebal ? (
                              <span>{item.tebal}</span>
                            ) : (
                              '—'
                            )}
                          </td>

                          <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                            {item.panjang ? (
                              <span>{item.panjang}</span>
                            ) : (
                              '—'
                            )}
                          </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div
                          className={`font-mono-tabular text-base font-bold ${
                            item.stokLayak < 0
                              ? 'text-red-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {item.stokLayak.toLocaleString('id-ID')}
                        </div>
                        <div
                          className={`text-[11px] font-semibold ${stockCondition.cls}`}
                        >
                          {item.rusak > 0
                            ? `${stockCondition.label} (${item.stokAkhir.toLocaleString('id-ID')} − ${item.rusak.toLocaleString('id-ID')})`
                            : stockCondition.label}
                        </div>
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div
                          className={`font-mono-tabular text-base font-bold ${
                            item.rusak > 0 ? 'text-rose-700' : 'text-slate-500'
                          }`}
                        >
                          {item.rusak.toLocaleString('id-ID')}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.rusak > 0 ? 'Ada Rusak' : 'Aman'}
                        </div>
                      </td>

                      {hasAnyColumnKeluar && (
                        <td className="py-2.5 px-4 text-right font-mono-tabular text-xs text-slate-600 whitespace-nowrap hidden md:table-cell">
                          {item.totalKeluar !== null && (
                            <div>
                              Keluar: {item.totalKeluar.toLocaleString('id-ID')}
                            </div>
                          )}
                          {item.so !== null && (
                            <div>SO: {item.so.toLocaleString('id-ID')}</div>
                          )}
                          {item.totalKeluar === null && item.so === null && '—'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
