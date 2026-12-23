import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ColumnMapView } from './components/ColumnMapView';
import { SpreadsheetConfigView } from './components/SpreadsheetConfigView';
import { StockSearchWorkspace } from './components/StockSearchWorkspace';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import {
  loadEmbeddedSlotSync,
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

function getInitialSnapshot(initialSlots: DatabaseSlotConfig[]) {
  const results = initialSlots.map((slot) =>
    slot.enabled
      ? loadEmbeddedSlotSync(slot)
      : {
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
            status: 'disabled' as const,
            errorMessage: null,
          },
          items: [] as StockItem[],
        }
  );
  return {
    statuses: results.map((r) => r.syncStatus),
    items: results.flatMap((r) => r.items),
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('search');
  const [slots, setSlots] = useState<DatabaseSlotConfig[]>(() =>
    loadDatabaseSlots()
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    loadAppSettings()
  );

  const initialData = useMemo(() => getInitialSnapshot(slots), []);
  const [statuses, setStatuses] = useState<DatabaseSyncStatus[]>(
    initialData.statuses
  );
  const [items, setItems] = useState<StockItem[]>(initialData.items);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() =>
    new Date().toISOString()
  );
  const [tabSwitchNotice, setTabSwitchNotice] = useState<string | null>(null);
  const [todayWibLabel, setTodayWibLabel] = useState<string>(() =>
    formatDmyDate(getIndonesiaDate())
  );

  const prevTabsRef = useRef<Record<string, string>>(
    Object.fromEntries(
      initialData.statuses
        .filter((s) => s.status === 'success' && s.activeTabTitle)
        .map((s) => [s.databaseId, s.activeTabTitle as string])
    )
  );
  const lastSyncEpochRef = useRef<number>(Date.now());
  const lastSyncDateRef = useRef<string>(getIndonesiaDateKey());

  const hasLiveLinks = useMemo(
    () => slots.some((s) => s.enabled && s.urlOrId.trim().length > 0),
    [slots]
  );

  const runSync = useCallback(async (targetSlots: DatabaseSlotConfig[]) => {
    setIsSyncing(true);
    try {
      const results = await Promise.all(
        targetSlots.map((slot) => syncDatabaseSlot(slot))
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
      console.error('Sync failed:', err);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Fetch live public links immediately on mount if any are configured
  useEffect(() => {
    if (hasLiveLinks) {
      void runSync(slots);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep WIB date label fresh + auto-refresh interval + midnight WIB rollover + focus detection
  useEffect(() => {
    const dateWatchTimer = window.setInterval(() => {
      const currentKey = getIndonesiaDateKey();
      if (currentKey !== lastSyncDateRef.current) {
        setTodayWibLabel(formatDmyDate(getIndonesiaDate()));
        if (hasLiveLinks) {
          void runSync(slots);
        } else {
          lastSyncDateRef.current = currentKey;
        }
      }
    }, 30000);

    if (!hasLiveLinks) {
      return () => {
        window.clearInterval(dateWatchTimer);
      };
    }

    const intervalTimer =
      settings.autoRefreshSeconds > 0
        ? window.setInterval(() => {
            void runSync(slots);
          }, settings.autoRefreshSeconds * 1000)
        : null;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const elapsed = Date.now() - lastSyncEpochRef.current;
      const dateChanged = getIndonesiaDateKey() !== lastSyncDateRef.current;
      if (dateChanged || elapsed >= 15000) {
        void runSync(slots);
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
  }, [hasLiveLinks, settings.autoRefreshSeconds, slots, runSync]);

  const handleSaveAndSync = async (
    nextSlots: DatabaseSlotConfig[],
    nextSettings: AppSettings
  ) => {
    setSlots(nextSlots);
    setSettings(nextSettings);
    saveDatabaseSlots(nextSlots);
    saveAppSettings(nextSettings);
    await runSync(nextSlots);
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
    await runSync(nextSlots);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRefresh={() => void runSync(slots)}
        isSyncing={isSyncing}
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
            onRefresh={() => void runSync(slots)}
            isSyncing={isSyncing}
            onGoToConfig={() => setActiveTab('config')}
          />
        )}
      </main>
    </div>
  );
}
