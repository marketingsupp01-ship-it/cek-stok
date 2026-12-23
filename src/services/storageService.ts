import { EMBEDDED_DATABASES } from '../data/embeddedSheets';
import type { DatabaseSlotConfig } from '../types/inventory';

const SLOTS_STORAGE_KEY = 'cekstok_gudang_slots_v2';
const SETTINGS_STORAGE_KEY = 'cekstok_gudang_settings_v1';

export interface AppSettings {
  autoRefreshSeconds: number; // 0 = off, 60, 300, 900
  lowStockThreshold: number;
}

export const DEFAULT_SLOTS: DatabaseSlotConfig[] = [
  {
    id: 'db-1',
    label: EMBEDDED_DATABASES['db-1'].defaultLabel,
    urlOrId: '',
    enabled: true,
    tabMode: 'auto',
  },
  {
    id: 'db-2',
    label: EMBEDDED_DATABASES['db-2'].defaultLabel,
    urlOrId: '',
    enabled: true,
    tabMode: 'auto',
  },
  {
    id: 'db-3',
    label: EMBEDDED_DATABASES['db-3'].defaultLabel,
    urlOrId: '',
    enabled: true,
    tabMode: 'auto',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  autoRefreshSeconds: 60,
  lowStockThreshold: 10,
};

export function loadDatabaseSlots(): DatabaseSlotConfig[] {
  try {
    const raw = localStorage.getItem(SLOTS_STORAGE_KEY);
    if (!raw) return DEFAULT_SLOTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 3) return DEFAULT_SLOTS;
    return parsed.map((slot, idx) => ({
      ...DEFAULT_SLOTS[idx],
      ...slot,
      id: DEFAULT_SLOTS[idx].id,
      label:
        typeof slot?.label === 'string' && slot.label.trim()
          ? slot.label
          : DEFAULT_SLOTS[idx].label,
    }));
  } catch {
    return DEFAULT_SLOTS;
  }
}

export function saveDatabaseSlots(slots: DatabaseSlotConfig[]): void {
  try {
    localStorage.setItem(SLOTS_STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      autoRefreshSeconds:
        typeof parsed.autoRefreshSeconds === 'number'
          ? parsed.autoRefreshSeconds
          : DEFAULT_SETTINGS.autoRefreshSeconds,
      lowStockThreshold:
        typeof parsed.lowStockThreshold === 'number'
          ? parsed.lowStockThreshold
          : DEFAULT_SETTINGS.lowStockThreshold,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}
