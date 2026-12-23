import { AlertCircle, CheckCircle2, Columns3, RefreshCw } from 'lucide-react';
import type { DatabaseSyncStatus } from '../types/inventory';

interface ColumnMapViewProps {
  statuses: DatabaseSyncStatus[];
  onRefresh: () => void;
  isSyncing: boolean;
  onGoToConfig: () => void;
}

export function ColumnMapView({
  statuses,
  onRefresh,
  isSyncing,
  onGoToConfig,
}: ColumnMapViewProps) {
  const configured = statuses.filter(
    (s) => s.status !== 'unconfigured' && s.status !== 'disabled'
  );

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Peta Deteksi Kolom Dinamis
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Memeriksa letak kolom{' '}
            <strong className="font-semibold text-slate-800">
              STOK AKHIR GUDANG
            </strong>{' '}
            dan{' '}
            <strong className="font-semibold text-slate-800">RUSAK</strong> yang
            terdeteksi otomatis pada tab aktif hari ini di masing-masing
            spreadsheet.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing || configured.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Pindai Ulang Kolom</span>
        </button>
      </div>

      {configured.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Columns3
            className="w-8 h-8 text-slate-400 mx-auto mb-3"
            aria-hidden="true"
          />
          <h2 className="text-base font-semibold text-slate-900">
            Belum ada spreadsheet yang terhubung
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            Tambahkan minimal satu link Google Spreadsheet untuk melihat hasil
            pemetaan kolom NAMA, TEBAL, PANJANG, STOK AKHIR GUDANG, dan RUSAK.
          </p>
          <button
            type="button"
            onClick={onGoToConfig}
            className="mt-5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            Atur 3 Link Spreadsheet
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {statuses.map((st, idx) => (
            <div
              key={st.databaseId}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>Database {idx + 1}</span>
                    {st.spreadsheetTitle && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-xs">
                          {st.spreadsheetTitle}
                        </span>
                      </>
                    )}
                    {st.activeTabTitle && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-700">
                          Tab: {st.activeTabTitle}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-0.5 text-base font-bold text-slate-900">
                    {st.label}
                  </h2>
                </div>

                <div className="flex items-center gap-2 text-xs font-medium">
                  {st.status === 'success' ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {st.sourceType === 'live' ? 'Link Live' : 'Data Bawaan'} ·{' '}
                        {st.itemCount.toLocaleString('id-ID')} baris · Layak{' '}
                        {st.totalStokLayak.toLocaleString('id-ID')}
                      </span>
                    </span>
                  ) : st.status === 'error' ? (
                    <span className="inline-flex items-center gap-1.5 text-red-700">
                      <AlertCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Gagal Memetakan</span>
                    </span>
                  ) : st.status === 'disabled' ? (
                    <span className="text-slate-400">Dinonaktifkan</span>
                  ) : (
                    <span className="text-slate-400">Belum Diatur</span>
                  )}
                </div>
              </div>

              {st.errorMessage && (
                <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800">
                  {st.errorMessage}
                </div>
              )}

              {st.columnMap && (
                <div className="mt-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mb-3">
                    <span>
                      Baris Header:{' '}
                      <strong className="font-mono-tabular text-slate-900">
                        #{st.columnMap.headerRowNumber}
                      </strong>
                    </span>
                    {st.columnMap.sheetBanner && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Label Atas Sheet:{' '}
                          <strong className="text-slate-900">
                            {st.columnMap.sheetBanner}
                          </strong>
                        </span>
                      </>
                    )}
                    {st.availableTabs.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Total Tab:{' '}
                          <strong className="font-mono-tabular text-slate-900">
                            {st.availableTabs.length}
                          </strong>
                        </span>
                      </>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                    <ColumnCell
                      title={st.columnMap.namaHeaderLabel}
                      letter={st.columnMap.namaColLetter}
                      tone="neutral"
                    />
                    <ColumnCell
                      title={st.columnMap.tebalHeaderLabel ?? 'TEBAL / Ø'}
                      letter={st.columnMap.tebalColLetter}
                      tone="neutral"
                    />
                    <ColumnCell
                      title={st.columnMap.panjangHeaderLabel ?? 'PANJANG / MARK'}
                      letter={st.columnMap.panjangColLetter}
                      tone="neutral"
                    />
                    <ColumnCell
                      title="TOTAL KELUAR"
                      letter={st.columnMap.totalKeluarColLetter}
                      tone="optional"
                    />
                    <ColumnCell
                      title="STOK AKHIR GUDANG"
                      letter={st.columnMap.stokAkhirColLetter}
                      tone="amber"
                    />
                    <ColumnCell
                      title="RUSAK"
                      letter={st.columnMap.rusakColLetter}
                      tone="rose"
                    />
                    <ColumnCell
                      title="SO"
                      letter={st.columnMap.soColLetter}
                      tone="optional"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ColumnCell({
  title,
  letter,
  tone,
}: {
  title: string;
  letter: string | null;
  tone: 'neutral' | 'amber' | 'rose' | 'optional';
}) {
  const bgMap = {
    neutral: 'bg-slate-50 border-slate-200 text-slate-900',
    amber: 'bg-amber-50 border-amber-200 text-amber-950',
    rose: 'bg-rose-50 border-rose-200 text-rose-950',
    optional: 'bg-white border-slate-200 text-slate-700',
  };

  return (
    <div className={`rounded-lg border px-3 py-2.5 ${bgMap[tone]}`}>
      <div className="text-[11px] font-medium text-slate-500 truncate">
        {title}
      </div>
      <div className="mt-1 font-mono-tabular text-sm font-bold">
        {letter ? `Kolom ${letter}` : '—'}
      </div>
    </div>
  );
}
