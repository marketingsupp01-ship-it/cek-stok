import db1Csv from './db1_spandek_kanal.csv?raw';
import db2Csv from './db2_hollow_siku.csv?raw';
import db3Csv from './db3_besi_paku.csv?raw';

export interface EmbeddedDatabaseSnapshot {
  id: string;
  defaultLabel: string;
  sourceFileName: string;
  csvText: string;
}

export const EMBEDDED_DATABASES: Record<string, EmbeddedDatabaseSnapshot> = {
  'db-1': {
    id: 'db-1',
    defaultLabel: 'Spandek, Kanal & Galvalum',
    sourceFileName: 'STOK III wam SPANDEK, KANAL, GALVALUM, TRIPLEK',
    csvText: db1Csv,
  },
  'db-2': {
    id: 'db-2',
    defaultLabel: 'Hollow Galvanis, Siku & Plat',
    sourceFileName: 'STOK wam HOLLOW GALVANIS, SIKU, PLAT',
    csvText: db2Csv,
  },
  'db-3': {
    id: 'db-3',
    defaultLabel: 'Besi, Paku, Drawing & Bendrat',
    sourceFileName: 'STOK wam BESI, PAKU, DRAWING, BENDRAT',
    csvText: db3Csv,
  },
};
