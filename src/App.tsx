import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { ColumnMapView } from './components/ColumnMapView';
import { GoogleSignInScreen } from './components/GoogleSignInScreen';
import { SpreadsheetConfigView } from './components/SpreadsheetConfigView';
import { StockSearchWorkspace } from './components/StockSearchWorkspace';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import {
  clearCachedAccessToken,
  formatAuthErrorMessage,
  getAccessToken,
  googleSignIn,
  googleSignInRedirect,
  initAuth,
  logout,
} from './services/firebaseAuth';
import { isPopupRelatedError } from './utils/authHelpers';
import {
  AuthExpiredError,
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
import {
  formatDmyDate,
  getIndonesiaDate,
  getIndonesiaDateKey,
} from './utils/spreadsheetParser';

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showRedirectOption, setShowRedirectOption] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);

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
  const [todayWibLabel, setTodayWibLabel] = useState<string>(() =>
    formatDmyDate(getIndonesiaDate())
  );

  const prevTabsRef = useRef<Record<string, string>>({});
  const lastSyncEpochRef = useRef<number>(0);
  const lastSyncDateRef = useRef<string>(getIndonesiaDateKey());
  const slotsRef = useRef<DatabaseSlotConfig[]>(slots);
  slotsRef.current = slots;

  const hasConfiguredLinks = useMemo(
    () => slots.some((s) => s.enabled && s.urlOrId.trim().length > 0),
    [slots]
  );

  const handleAuthExpired = useCallback((message?: string) => {
    clearCachedAccessToken();
    setToken(null);
    setUser(null);
    setStatuses([]);
    setItems([]);
    setLastSyncedAt(null);
    lastSyncEpochRef.current = 0;
    setNeedsAuth(true);
    setAuthNotice(
      message ?? 'Sesi akses Google Sheets berakhir. Silakan masuk ulang.'
    );
  }, []);

  const runSync = useCallback(
    async (targetSlots: DatabaseSlotConfig[], overrideToken?: string | null) => {
      const activeToken = overrideToken ?? (await getAccessToken());
      if (!activeToken) {
        handleAuthExpired();
        return;
      }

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
              switchedLabels.push(
                `${st.label}: ${prevTitle} → ${st.activeTabTitle}`
              );
            }
          }
        }
        prevTabsRef.current = nextTabsMap;
        if (switchedLabels.length > 0) {
          setTabSwitchNotice(
            `Tab harian otomatis diperbarui (${switchedLabels.join(', ')}).`
          );
        }

        lastSyncEpochRef.current = Date.now();
        lastSyncDateRef.current = getIndonesiaDateKey();
        setTodayWibLabel(formatDmyDate(getIndonesiaDate()));
        setStatuses(nextStatuses);
        setItems(results.flatMap((r) => r.items));
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleAuthExpired(err.message);
          return;
        }
        console.error('Sync failed:', err);
      } finally {
        setIsSyncing(false);
      }
    },
    [handleAuthExpired]
  );

  // Initialize Firebase Auth listener + check redirect return (token strictly in memory)
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        setShowRedirectOption(false);
        setAuthNotice(null);
        // Auto-sync right away after returning from a Google redirect sign-in
        if (lastSyncEpochRef.current === 0) {
          void runSync(slotsRef.current, accessToken);
        }
      },
      (redirectNotice) => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
        if (redirectNotice) {
          setAuthNotice(redirectNotice);
          setShowRedirectOption(true);
        }
      }
    );
    return unsubscribe;
  }, [runSync]);

  // Keep WIB date label fresh + auto-refresh + midnight rollover + focus re-sync when signed in
  useEffect(() => {
    const dateWatchTimer = window.setInterval(() => {
      const currentKey = getIndonesiaDateKey();
      if (currentKey !== lastSyncDateRef.current) {
        setTodayWibLabel(formatDmyDate(getIndonesiaDate()));
        if (!needsAuth && token && hasConfiguredLinks) {
          void runSync(slots, token);
        } else {
          lastSyncDateRef.current = currentKey;
        }
      }
    }, 30000);

    if (needsAuth || !token || !hasConfiguredLinks) {
      return () => {
        window.clearInterval(dateWatchTimer);
      };
    }

    const intervalTimer =
      settings.autoRefreshSeconds > 0
        ? window.setInterval(() => {
            void runSync(slots, token);
          }, settings.autoRefreshSeconds * 1000)
        : null;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const elapsed = Date.now() - lastSyncEpochRef.current;
      const dateChanged = getIndonesiaDateKey() !== lastSyncDateRef.current;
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
  }, [needsAuth, token, hasConfiguredLinks, settings.autoRefreshSeconds, slots, runSync]);

  const handleLogin = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setShowRedirectOption(false);
        setActiveTab('search');
        await runSync(slotsRef.current, result.accessToken);
      }
    } catch (err) {
      console.error('Login failed:', err);
      if (isPopupRelatedError(err)) {
        setShowRedirectOption(true);
      }
      setAuthNotice(formatAuthErrorMessage(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleRedirectLogin = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await googleSignInRedirect();
    } catch (err) {
      console.error('Redirect login failed:', err);
      setAuthNotice(formatAuthErrorMessage(err));
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      setUser(null);
      setToken(null);
      setStatuses([]);
      setItems([]);
      setLastSyncedAt(null);
      setTabSwitchNotice(null);
      setAuthNotice(null);
      prevTabsRef.current = {};
      setNeedsAuth(true);
    }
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Memeriksa sesi Google...</span>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <GoogleSignInScreen
        onSignIn={() => void handleLogin()}
        onRedirectSignIn={() => void handleRedirectLogin()}
        isSigningIn={isSigningIn}
        notice={authNotice}
        showRedirectOption={showRedirectOption}
        todayWibLabel={todayWibLabel}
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
        userEmail={user?.email}
        onLogout={() => void handleLogout()}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        {activeTab === 'search' && (
          <StockSearchWorkspace
            items={items}
            slots={slots}
            statuses={statuses}
            isSyncing={isSyncing}
            lowStockThreshold={settings.lowStockThreshold}
            lastSyncedAt={lastSyncedAt}
            todayWibLabel={todayWibLabel}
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
    </div>
  );
}
