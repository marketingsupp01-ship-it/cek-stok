import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Save,
  Trash2,
} from 'lucide-react';
import type { AppSettings } from '../services/storageService';
import type {
  DatabaseSlotConfig,
  DatabaseSyncStatus,
  TabSyncMode,
} from '../types/inventory';
import {
  extractSpreadsheetInfo,
  formatDmyDate,
  getIndonesiaDate,
} from '../utils/spreadsheetParser';

interface SpreadsheetConfigViewProps {
  slots: DatabaseSlotConfig[];
  settings: AppSettings;
  statuses: DatabaseSyncStatus[];
  isSyncing: boolean;
  onSaveAndSync: (
    nextSlots: DatabaseSlotConfig[],
    nextSettings: AppSettings
  ) => Promise<void>;
  onGoToSearch: () => void;
}

export function SpreadsheetConfigView({
  slots,
  settings,
  statuses,
  isSyncing,
  onSaveAndSync,
  onGoToSearch,
}: SpreadsheetConfigViewProps) {
  const [draftSlots, setDraftSlots] = useState<DatabaseSlotConfig[]>(slots);
  const [draftSettings, setDraftSettings] = useState<AppSettings>(settings);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const todayWibLabel = formatDmyDate(getIndonesiaDate());

  const updateSlot = (index: number, patch: Partial<DatabaseSlotConfig>) => {
    setSavedNotice(null);
    setDraftSlots((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, ...patch } : slot))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    await onSaveAndSync(draftSlots, draftSettings);
    setSavedNotice('Konfigurasi tersimpan dan data spreadsheet telah diperbarui.');
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            3 Database Gudang (Tanpa Login)
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Ke-3 database stok sudah tertanam permanen dan langsung bisa dicari
            tanpa login. Tempel link Google Spreadsheet publik (<em>Siapa saja
            yang memiliki link dapat melihat</em>) agar tab harian selalu
            otomatis pindah ke tanggal terbaru (mis.{' '}
            <strong className="font-mono-tabular text-slate-800">
              {todayWibLabel}
            </strong>
            ).
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToSearch}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Kembali ke Pencarian
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-4">
          {draftSlots.map((slot, idx) => {
            const status = statuses.find((s) => s.databaseId === slot.id);
            const parsedUrl = slot.urlOrId.trim()
              ? extractSpreadsheetInfo(slot.urlOrId)
              : null;
            const hasUrlSyntaxError =
              slot.enabled && slot.urlOrId.trim() !== '' && !parsedUrl;

            return (
              <div
                key={slot.id}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular text-xs font-bold text-slate-500">
                      0{idx + 1}.
                    </span>
                    <h2 className="text-base font-bold text-slate-900">
                      {slot.label.trim() || `Database Gudang ${idx + 1}`}
                    </h2>
                    {status?.spreadsheetTitle && (
                      <span className="text-xs text-slate-500 hidden sm:inline">
                        · {status.spreadsheetTitle}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) =>
                          updateSlot(idx, { enabled: e.target.checked })
                        }
                        className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                      />
                      <span>Aktif</span>
                    </label>

                    {slot.urlOrId.trim() && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSlot(idx, {
                            urlOrId: '',
                            manualTabTitle: undefined,
                          })
                        }
                        aria-label={`Hapus link Database ${idx + 1}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-700 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pakai Data Bawaan</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-3">
                    <label
                      htmlFor={`slot-label-${slot.id}`}
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Nama / Label Gudang
                    </label>
                    <input
                      id={`slot-label-${slot.id}`}
                      type="text"
                      value={slot.label}
                      onChange={(e) =>
                        updateSlot(idx, { label: e.target.value })
                      }
                      placeholder={`Database Gudang ${idx + 1}`}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
                    />
                  </div>

                  <div className="md:col-span-6">
                    <label
                      htmlFor={`slot-url-${slot.id}`}
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Link Google Spreadsheet Publik (Opsional)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`slot-url-${slot.id}`}
                        type="text"
                        value={slot.urlOrId}
                        onChange={(e) =>
                          updateSlot(idx, { urlOrId: e.target.value })
                        }
                        placeholder="Kosong = pakai data bawaan permanen"
                        className={`w-full px-3 py-2 text-sm bg-white border rounded-lg text-slate-900 font-mono-tabular focus:outline-none focus:ring-1 ${
                          hasUrlSyntaxError
                            ? 'border-red-400 focus:border-red-600 focus:ring-red-600'
                            : 'border-slate-300 focus:border-blue-700 focus:ring-blue-700'
                        }`}
                      />
                      {parsedUrl && (
                        <a
                          href={`https://docs.google.com/spreadsheets/d/${parsedUrl.spreadsheetId}/edit`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Buka Google Spreadsheet ${slot.label} di tab baru`}
                          className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg shrink-0"
                        >
                          <ExternalLink className="w-4 h-4" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    {hasUrlSyntaxError && (
                      <p className="mt-1 text-xs text-red-700">
                        Format link tidak dikenali. Tempel URL Google Sheets yang
                        mengandung /spreadsheets/d/...
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-3">
                    <label
                      htmlFor={`slot-mode-${slot.id}`}
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Penyesuaian Tab Harian
                    </label>
                    <select
                      id={`slot-mode-${slot.id}`}
                      value={slot.tabMode}
                      onChange={(e) =>
                        updateSlot(idx, {
                          tabMode: e.target.value as TabSyncMode,
                        })
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
                    >
                      <option value="auto">
                        Otomatis ({todayWibLabel})
                      </option>
                      <option value="latest">Selalu Tab Paling Akhir</option>
                      <option value="first">Selalu Tab Pertama</option>
                      <option value="gid">Sesuai GID di Link</option>
                      <option value="manual">Pilih Tab Manual</option>
                    </select>
                  </div>
                </div>

                {slot.tabMode === 'manual' && (
                  <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-4 md:col-start-10">
                      <label
                        htmlFor={`slot-manual-tab-${slot.id}`}
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Nama Tab Manual
                      </label>
                      {status && status.availableTabs.length > 0 ? (
                        <select
                          id={`slot-manual-tab-${slot.id}`}
                          value={slot.manualTabTitle ?? ''}
                          onChange={(e) =>
                            updateSlot(idx, { manualTabTitle: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                        >
                          <option value="">-- Pilih Tab --</option>
                          {status.availableTabs
                            .slice(-30)
                            .reverse()
                            .map((t) => (
                              <option key={t.sheetId} value={t.title}>
                                {t.title}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <input
                          id={`slot-manual-tab-${slot.id}`}
                          type="text"
                          value={slot.manualTabTitle ?? ''}
                          onChange={(e) =>
                            updateSlot(idx, { manualTabTitle: e.target.value })
                          }
                          placeholder="Contoh: SELASA"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Live status line for this slot */}
                {status &&
                  status.status !== 'unconfigured' &&
                  status.status !== 'disabled' && (
                    <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                      {status.status === 'success' && status.columnMap ? (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <CheckCircle2
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                            <span>
                              {status.sourceType === 'live'
                                ? 'Live Google Sheets'
                                : 'Data Bawaan Aktif'}
                            </span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Tab Aktif:{' '}
                            <strong className="text-slate-900">
                              {status.activeTabTitle}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            Stok Akhir: Kol {status.columnMap.stokAkhirColLetter ?? '?'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            Rusak: Kol {status.columnMap.rusakColLetter ?? '—'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {status.itemCount.toLocaleString('id-ID')} item
                          </span>
                        </div>
                      ) : status.status === 'error' ? (
                        <div className="inline-flex items-center gap-1.5 text-red-700">
                          <AlertCircle
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{status.errorMessage}</span>
                        </div>
                      ) : (
                        <span className="text-slate-500">
                          Menunggu sinkronisasi...
                        </span>
                      )}
                    </div>
                  )}
              </div>
            );
          })}
        </div>

        {/* Auto-sync & threshold settings */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="text-sm font-bold text-slate-900">
            Pengaturan Pembaruan Otomatis
          </h2>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="auto-refresh-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Interval Sinkronisasi Otomatis
              </label>
              <select
                id="auto-refresh-select"
                value={draftSettings.autoRefreshSeconds}
                onChange={(e) =>
                  setDraftSettings((prev) => ({
                    ...prev,
                    autoRefreshSeconds: Number(e.target.value),
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
              >
                <option value={0}>Manual saja (Nonaktif)</option>
                <option value={60}>Setiap 1 Menit</option>
                <option value={300}>Setiap 5 Menit</option>
                <option value={900}>Setiap 15 Menit</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="low-stock-threshold"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Ambang Batas Peringatan Stok Menipis
              </label>
              <input
                id="low-stock-threshold"
                type="number"
                min={1}
                max={10000}
                value={draftSettings.lowStockThreshold}
                onChange={(e) =>
                  setDraftSettings((prev) => ({
                    ...prev,
                    lowStockThreshold: Math.max(
                      1,
                      Number.parseInt(e.target.value || '10', 10)
                    ),
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono-tabular focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>
        </div>

        {savedNotice && (
          <div
            role="status"
            className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between gap-4"
          >
            <span>{savedNotice}</span>
            <button
              type="button"
              onClick={onGoToSearch}
              className="text-xs font-semibold underline hover:no-underline whitespace-nowrap shrink-0"
            >
              Cari Stok Sekarang
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={isSyncing}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>
              {isSyncing
                ? 'Menyimpan & Menyinkronkan...'
                : 'Simpan & Sinkronkan Semua'}
            </span>
          </button>
        </div>
      </form>
    </section>
  );
}
