import { LogOut, RefreshCw } from 'lucide-react';

export type WorkspaceTab = 'search' | 'config' | 'columns';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onRefresh: () => void;
  isSyncing: boolean;
  userEmail?: string | null;
  onLogout?: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onRefresh,
  isSyncing,
  userEmail,
  onLogout,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand title, single-line wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('search')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 focus-visible:outline-offset-2 rounded"
        >
          CekStok Gudang
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav
          aria-label="Navigasi utama"
          className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => onSelectTab('search')}
            className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
              activeTab === 'search'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Pencarian Stok
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('config')}
            className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
              activeTab === 'config'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            3 Database
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('columns')}
            className={`hidden sm:inline-flex py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
              activeTab === 'columns'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Peta Kolom
          </button>
        </nav>

        {/* Zone 3: Refresh action + account logout */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isSyncing}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 focus-visible:outline-offset-2"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isSyncing ? 'Menyinkronkan...' : 'Perbarui Data'}</span>
          </button>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={userEmail ? `Keluar (${userEmail})` : 'Keluar'}
              aria-label={userEmail ? `Keluar dari ${userEmail}` : 'Keluar dari akun Google'}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Keluar</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
