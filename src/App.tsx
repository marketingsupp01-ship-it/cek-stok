import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ColumnMapView } from './components/ColumnMapView';
import { SignedOutLanding } from './components/SignedOutLanding';
import { SpreadsheetConfigView } from './components/SpreadsheetConfigView';
import { StockSearchWorkspace } from './components/StockSearchWorkspace';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import {
  clearCachedToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  SheetsAuthExpiredError,
  syncDatabaseSlot,
} from './services/googleSheetsService';
import {
  loadAppSettings,
  loadDatabaseSlots,
  saveAppSettings,
  saveDatabaseSlots,
  type AppSettings,
} from './services/storageService';
import type {
  DatabaseSlotConfig,
  DatabaseSyncStatus,
  StockItem,
  TabSyncMode,
} from './types/inventory';

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('search');
  const [slots, setSlots] = useState<DatabaseSlotConfig[]>(() =>
    loadDatabaseSlots()
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    loadAppSettings()
  );
  const [statuses, setStatuses] = useState<DatabaseSyncStatus[]>([]);
  const [items, setItems] = useState<StockItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [tabSwitchNotice, setTabSwitchNotice] = useState<string | null>(null);

  const prevTabsRef = useRef<Record<string, string>>({});
  const lastSyncEpochRef = useRef<number>(0);
  const lastSyncDateRef = useRef<string>(new Date().toDateString());

  const hasConfiguredSheets = useMemo(
    () => slots.some((s) => s.enabled && s.urlOrId.trim().length > 0),
    [slots]
  );

  const runSync = useCallback(
    async (
      targetSlots: DatabaseSlotConfig[],
      activeToken: string | null
    ) => {
      if (!activeToken) return;
      setIsSyncing(true);
      try {
        const results = await Promise.all(
          targetSlots.map((slot) => syncDatabaseSlot(slot, activeToken))
        );
        const nextStatuses = results.map((r) => r.syncStatus);

        const switchedLabels: string[] = [];
        const nextTabsMap: Record<string, string> = {};
        for (const st of nextStatuses) {
          if (st.status === 'success' && st.activeTabTitle) {
            nextTabsMap[st.databaseId] = st.activeTabTitle;
            const prevTitle = prevTabsRef.current[st.databaseId];
            if (prevTitle && prevTitle !== st.activeTabTitle) {
              switchedLabels.push(`${st.label}: ${prevTitle} → ${st.activeTabTitle}`);
            }
          }
        }
        prevTabsRef.current = nextTabsMap;
        if (switchedLabels.length > 0) {
          setTabSwitchNotice(
            `Tab harian otomatis diperbarui ke sheet baru (${switchedLabels.join(', ')}).`
          );
        }

        lastSyncEpochRef.current = Date.now();
        lastSyncDateRef.current = new Date().toDateString();
        setStatuses(nextStatuses);
        setItems(results.flatMap((r) => r.items));
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        if (err instanceof SheetsAuthExpiredError) {
          clearCachedToken();
          setToken(null);
          setNeedsAuth(true);
          setAuthNotice(err.message);
        } else {
          console.error('Sync failed:', err);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Sync automatically once authenticated if slots are configured
  useEffect(() => {
    if (!needsAuth && token) {
      void runSync(slots, token);
    }
    // Intentionally run when auth token becomes available
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsAuth, token]);

  // Auto-refresh interval + midnight date-rollover + focus/visibility detection
  useEffect(() => {
    if (needsAuth || !token || !hasConfiguredSheets) return;

    const intervalTimer =
      settings.autoRefreshSeconds > 0
        ? window.setInterval(() => {
            void runSync(slots, token);
          }, settings.autoRefreshSeconds * 1000)
        : null;

    // Detect calendar day change every 30s so date rollover immediately checks new tab
    const dateWatchTimer = window.setInterval(() => {
      const currentDateStr = new Date().toDateString();
      if (currentDateStr !== lastSyncDateRef.current) {
        void runSync(slots, token);
      }
    }, 30000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const elapsed = Date.now() - lastSyncEpochRef.current;
      const dateChanged = new Date().toDateString() !== lastSyncDateRef.current;
      if (dateChanged || elapsed >= 15000) {
        void runSync(slots, token);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      if (intervalTimer !== null) window.clearInterval(intervalTimer);
      window.clearInterval(dateWatchTimer);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [
    needsAuth,
    token,
    settings.autoRefreshSeconds,
    hasConfiguredSheets,
    slots,
    runSync,
  ]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setToken(result.accessToken);
        setUser(result.user);
        setNeedsAuth(false);
      }
    } catch (err: unknown) {
      console.error('Login failed:', err);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/unauthorized-domain') {
        setAuthNotice(
          `Domain "${window.location.hostname}" belum terdaftar di Firebase Authorized Domains. Tambahkan domain ini di pengaturan Firebase Authentication atau buka aplikasi melalui link AI Studio.`
        );
      } else {
        setAuthNotice(
          'Proses masuk dibatalkan atau jendela pop-up diblokir. Izinkan pop-up browser lalu coba lagi.'
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setItems([]);
    setStatuses([]);
    setNeedsAuth(true);
  };

  const handleSaveAndSync = async (
    nextSlots: DatabaseSlotConfig[],
    nextSettings: AppSettings
  ) => {
    setSlots(nextSlots);
    setSettings(nextSettings);
    saveDatabaseSlots(nextSlots);
    saveAppSettings(nextSettings);
    await runSync(nextSlots, token);
  };

  const handleChangeSlotTab = async (
    databaseId: string,
    tabMode: TabSyncMode,
    manualTabTitle?: string
  ) => {
    const nextSlots = slots.map((slot) =>
      slot.id === databaseId
        ? {
            ...slot,
            tabMode,
            manualTabTitle: tabMode === 'manual' ? manualTabTitle : undefined,
          }
        : slot
    );
    setSlots(nextSlots);
    saveDatabaseSlots(nextSlots);
    await runSync(nextSlots, token);
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">
          Memeriksa sesi Google Sheets...
        </div>
      </div>
    );
  }

  if (needsAuth || !user || !token) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRefresh={() => void runSync(slots, token)}
        isSyncing={isSyncing}
        onSignOut={() => void handleSignOut()}
        hasConfiguredSheets={hasConfiguredSheets}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'search' && (
          <StockSearchWorkspace
            items={items}
            slots={slots}
            statuses={statuses}
            isSyncing={isSyncing}
            lowStockThreshold={settings.lowStockThreshold}
            lastSyncedAt={lastSyncedAt}
            tabSwitchNotice={tabSwitchNotice}
            onDismissTabNotice={() => setTabSwitchNotice(null)}
            onChangeSlotTab={(databaseId, tabMode, manualTabTitle) =>
              void handleChangeSlotTab(databaseId, tabMode, manualTabTitle)
            }
            onGoToConfig={() => setActiveTab('config')}
            onGoToColumns={() => setActiveTab('columns')}
          />
        )}

        {activeTab === 'config' && (
          <SpreadsheetConfigView
            slots={slots}
            settings={settings}
            statuses={statuses}
            isSyncing={isSyncing}
            onSaveAndSync={handleSaveAndSync}
            onGoToSearch={() => setActiveTab('search')}
          />
        )}

        {activeTab === 'columns' && (
          <ColumnMapView
            statuses={statuses}
            onRefresh={() => void runSync(slots, token)}
            isSyncing={isSyncing}
            onGoToConfig={() => setActiveTab('config')}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Terhubung sebagai {user.email || user.displayName || 'Pengguna Google'}
          </span>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="md:hidden text-slate-600 hover:text-slate-900 underline"
          >
            Keluar Akun
          </button>
        </div>
      </footer>
    </div>
  );
}
