import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildDateTabCandidates,
  colIndexToLetter,
  detectHeaderAndColumns,
  detectSheetDateKey,
  detectSheetDayTitle,
  extractPublicTabsFromHtml,
  extractSpreadsheetInfo,
  formatDmyDate,
  getIndonesiaDate,
  getIndonesiaDateKey,
  parseCsvGrid,
  parseSheetGrid,
  parseStockNumber,
  parseTabDateKey,
  searchStockItems,
  selectTargetSheet,
} from './spreadsheetParser';
import type { SheetTabMeta } from '../types/inventory';

test('extractSpreadsheetInfo extracts ID and optional gid from URLs or raw IDs', () => {
  const fullUrl =
    'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?gid=987654#gid=987654';
  assert.deepEqual(extractSpreadsheetInfo(fullUrl), {
    spreadsheetId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    gid: 987654,
  });

  const rawId = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  assert.deepEqual(extractSpreadsheetInfo(rawId), {
    spreadsheetId: rawId,
    gid: null,
  });

  assert.equal(extractSpreadsheetInfo('not a spreadsheet'), null);
});

test('colIndexToLetter converts column indexes accurately', () => {
  assert.equal(colIndexToLetter(0), 'A');
  assert.equal(colIndexToLetter(4), 'E');
  assert.equal(colIndexToLetter(25), 'Z');
  assert.equal(colIndexToLetter(26), 'AA');
});

test('selectTargetSheet picks today date/day tab automatically, handles DD/MM/YY tabs, and moves to newly added sheet', () => {
  assert.equal(parseTabDateKey('17/12/26'), 20261217);
  assert.equal(parseTabDateKey('01/12/26'), 20261201);
  assert.equal(parseTabDateKey('17 DES 26'), 20261217);

  // User's actual DD/MM/YY tab sequence
  const dailyTabs: SheetTabMeta[] = [
    { sheetId: 1, title: '26/11/26', index: 0 },
    { sheetId: 2, title: '01/12/26', index: 1 },
    { sheetId: 3, title: '15/12/26', index: 2 },
    { sheetId: 4, title: '16/12/26', index: 3 },
  ];
  const dec16 = new Date(2026, 11, 16);
  const dec17 = new Date(2026, 11, 17);

  assert.equal(selectTargetSheet(dailyTabs, 'auto', undefined, null, dec16)?.title, '16/12/26');
  // Before 17/12/26 sheet is created on Dec 17 morning, stays on newest 16/12/26
  assert.equal(selectTargetSheet(dailyTabs, 'auto', undefined, null, dec17)?.title, '16/12/26');

  // Once admin adds new sheet 17/12/26, automatically switches to 17/12/26
  const withNewSheet: SheetTabMeta[] = [
    ...dailyTabs,
    { sheetId: 5, title: '17/12/26', index: 4 },
  ];
  assert.equal(selectTargetSheet(withNewSheet, 'auto', undefined, null, dec17)?.title, '17/12/26');
  // Even if browser clock is still Dec 16, picks newly added 17/12/26 if exact today isn't preferred or Dec 16 matches today
  assert.equal(selectTargetSheet(withNewSheet, 'auto', undefined, null, dec16)?.title, '16/12/26');

  const tabs: SheetTabMeta[] = [
    { sheetId: 1, title: 'SENIN', index: 0 },
    { sheetId: 2, title: 'SELASA', index: 1 },
    { sheetId: 3, title: 'RABU', index: 2 },
    { sheetId: 4, title: 'TEMPLATE', index: 3, hidden: true },
  ];

  const tuesday = new Date(2026, 11, 15);
  assert.equal(selectTargetSheet(tabs, 'auto', undefined, null, tuesday)?.title, 'SELASA');

  const dateTabs: SheetTabMeta[] = [
    { sheetId: 10, title: '15 DES', index: 0 },
    { sheetId: 11, title: '16 DES', index: 1 },
    { sheetId: 12, title: 'SELASA', index: 2 },
  ];
  assert.equal(selectTargetSheet(dateTabs, 'auto', undefined, null, dec16)?.title, '16 DES');

  const genericTabs: SheetTabMeta[] = [
    { sheetId: 100, title: 'STOK_LAMA', index: 0 },
    { sheetId: 101, title: 'STOK_UPDATE', index: 1 },
    { sheetId: 102, title: 'ARSIP', index: 2, hidden: true },
  ];
  assert.equal(selectTargetSheet(genericTabs, 'auto', undefined, null, dec16)?.title, 'STOK_UPDATE');
  assert.equal(selectTargetSheet(genericTabs, 'first')?.title, 'STOK_LAMA');
  assert.equal(selectTargetSheet(genericTabs, 'gid', undefined, 100)?.title, 'STOK_LAMA');
});

test('parseStockNumber handles Indonesian thousands, decimals, units, and dashes', () => {
  assert.equal(parseStockNumber('1.250'), 1250);
  assert.equal(parseStockNumber('1,250'), 1250);
  assert.equal(parseStockNumber('45 btg'), 45);
  assert.equal(parseStockNumber('-'), 0);
  assert.equal(parseStockNumber(''), 0);
  assert.equal(parseStockNumber(88), 88);
});

test('detectHeaderAndColumns tracks shifting STOK AKHIR GUDANG and RUSAK columns dynamically', () => {
  const day1Rows = [
    ['SENIN'],
    ['NAMA', 'TEBAL', 'PANJANG', 'KEEP 1', 'TOTAL KELUAR', 'STOK AKHIR GUDANG', 'RUSAK', 'SO'],
    ['KANAL C75 KENCANA', '0.75', '6M', '10', '10', '145', '3', '145'],
  ];

  const map1 = detectHeaderAndColumns(day1Rows);
  assert.ok(map1);
  assert.equal(map1.headerRowNumber, 2);
  assert.equal(map1.sheetBanner, 'SENIN');
  assert.equal(map1.stokAkhirColLetter, 'F');
  assert.equal(map1.rusakColLetter, 'G');

  const day2Rows = [
    ['SELASA'],
    ['NAMA', 'TEBAL', 'PANJANG', 'ISI PAGI', 'KEEP SIANG', 'KEEP SORE', 'TOTAL KELUAR', 'STOK AKHIR GUDANG', 'RUSAK', 'SO'],
    ['KANAL C75 KENCANA', '0.75', '6M', '50', '12', '8', '20', '175', '4', '175'],
  ];

  const map2 = detectHeaderAndColumns(day2Rows);
  assert.ok(map2);
  assert.equal(map2.stokAkhirColLetter, 'H');
  assert.equal(map2.rusakColLetter, 'I');
});

test('parseSheetGrid supports all 3 header formats: NAMA/TEBAL/PANJANG, UKURAN/TEBAL, and UKURAN/0/MARK', () => {
  // Format 1: UKURAN | TEBAL
  const sheet1 = parseSheetGrid(
    [
      ['UKURAN', 'TEBAL', 'KEEP', 'STOK AKHIR GUDANG', 'RUSAK'],
      ['HOLLOW 4X4', '1.2', '5', '90', '2'],
    ],
    {
      databaseId: 'db-1',
      databaseName: 'Sheet Hollow',
      spreadsheetId: 's1',
      sheetTitle: 'SELASA',
    }
  );
  assert.equal(sheet1.columnMap?.namaHeaderLabel, 'UKURAN');
  assert.equal(sheet1.columnMap?.tebalHeaderLabel, 'TEBAL');
  assert.equal(sheet1.columnMap?.panjangHeaderLabel, null);
  assert.equal(sheet1.items.length, 1);
  assert.equal(sheet1.items[0].nama, 'HOLLOW 4X4');
  assert.equal(sheet1.items[0].tebal, '1.2');
  assert.equal(sheet1.items[0].stokAkhir, 90);
  assert.equal(sheet1.items[0].rusak, 2);

  // Format 2: UKURAN | 0 (or Ø) | MARK
  const sheet2 = parseSheetGrid(
    [
      ['UKURAN', '0', 'MARK', 'TOTAL KELUAR', 'STOK AKHIR GUDANG', 'RUSAK'],
      ['P-8', '5.7', 'HLI', '12', '240', '4'],
    ],
    {
      databaseId: 'db-2',
      databaseName: 'Sheet Besi',
      spreadsheetId: 's2',
      sheetTitle: 'SELASA',
    }
  );
  assert.equal(sheet2.columnMap?.namaHeaderLabel, 'UKURAN');
  assert.equal(sheet2.columnMap?.tebalHeaderLabel, 'Ø');
  assert.equal(sheet2.columnMap?.panjangHeaderLabel, 'MARK');
  assert.equal(sheet2.items.length, 1);
  assert.equal(sheet2.items[0].nama, 'P-8');
  assert.equal(sheet2.items[0].tebal, '5.7');
  assert.equal(sheet2.items[0].panjang, 'HLI');
  assert.equal(sheet2.items[0].stokAkhir, 240);
  assert.equal(sheet2.items[0].rusak, 4);

  // Format 3: NAMA | TEBAL | PANJANG
  const sheet3 = parseSheetGrid(
    [
      ['NAMA', 'TEBAL', 'PANJANG', 'STOK AKHIR GUDANG', 'RUSAK'],
      ['KANAL C75 KENCANA', '0.75', '6M', '150', '1'],
    ],
    {
      databaseId: 'db-3',
      databaseName: 'Sheet Baja Ringan',
      spreadsheetId: 's3',
      sheetTitle: 'SELASA',
    }
  );
  assert.equal(sheet3.columnMap?.namaHeaderLabel, 'NAMA');
  assert.equal(sheet3.columnMap?.tebalHeaderLabel, 'TEBAL');
  assert.equal(sheet3.columnMap?.panjangHeaderLabel, 'PANJANG');

  // Searching across all 3 heterogeneous sheets
  const combined = [...sheet1.items, ...sheet2.items, ...sheet3.items];
  assert.equal(searchStockItems(combined, 'p-8 hli').results.length, 1);
  assert.equal(searchStockItems(combined, 'hollow 1.2').results.length, 1);
  assert.equal(searchStockItems(combined, 'kanal c75 kencana').results.length, 1);
});

test('parseSheetGrid picks rightmost active daily block, carries forward merged NAMA, and skips TOTAL rows', () => {
  const rows = [
    ['SELASA'],
    [
      'NAMA',
      'TEBAL',
      'PANJANG',
      'STOK AKHIR GUDANG',
      'RUSAK',
      'ISI',
      'KEEP',
      'TOTAL KELUAR',
      'STOK AKHIR GUDANG',
      'RUSAK',
      'SO',
    ],
    ['KANAL C75 KENCANA', '0.75', '6M', '120', '2', '30', '10', '10', '140', '2', '140'],
    ['', '0.65', '6M', '80', '0', '20', '5', '5', '95', '1', '95'],
    ['RENG 30.45 KENCANA', '0.45', '6M', '200', '5', '0', '15', '15', '185', '5', '185'],
    ['TOTAL', '', '', '400', '7', '', '', '30', '420', '8', '420'],
  ];

  const parsed = parseSheetGrid(rows, {
    databaseId: 'db-1',
    databaseName: 'Gudang Utama',
    spreadsheetId: 'sheet-1',
    sheetTitle: 'SELASA',
  });

  assert.equal(parsed.columnMap?.stokAkhirColLetter, 'I');
  assert.equal(parsed.columnMap?.rusakColLetter, 'J');
  assert.equal(parsed.items.length, 3);

  assert.equal(parsed.items[0].nama, 'KANAL C75 KENCANA');
  assert.equal(parsed.items[0].stokAkhir, 140);
  assert.equal(parsed.items[0].rusak, 2);

  assert.equal(parsed.items[1].nama, 'KANAL C75 KENCANA');
  assert.equal(parsed.items[1].tebal, '0.65');
  assert.equal(parsed.items[1].stokAkhir, 95);
  assert.equal(parsed.items[1].rusak, 1);
});

test('searchStockItems matches multi-token queries across 3 databases and aggregates totals', () => {
  const db1 = parseSheetGrid(
    [
      ['NAMA', 'TEBAL', 'PANJANG', 'STOK AKHIR GUDANG', 'RUSAK'],
      ['KANAL C75 KENCANA', '0.75', '6M', '120', '3'],
      ['RENG KENCANA', '0.45', '6M', '80', '0'],
    ],
    {
      databaseId: 'db-1',
      databaseName: 'Gudang Pusat',
      spreadsheetId: 's1',
      sheetTitle: 'SELASA',
    }
  ).items;

  const db2 = parseSheetGrid(
    [
      ['NAMA', 'TEBAL', 'PANJANG', 'KEEP', 'STOK AKHIR GUDANG', 'RUSAK'],
      ['KANAL C75 KENCANA', '0.75', '6M', '10', '45', '1'],
      ['KANAL C75 TASO', '0.75', '6M', '5', '60', '0'],
    ],
    {
      databaseId: 'db-2',
      databaseName: 'Gudang Timur',
      spreadsheetId: 's2',
      sheetTitle: 'SELASA',
    }
  ).items;

  const { results, summary } = searchStockItems([...db1, ...db2], 'kanal c75 kencana');
  assert.equal(results.length, 2);
  assert.equal(summary.totalItems, 2);
  assert.equal(summary.totalStokAkhir, 165);
  assert.equal(summary.totalRusak, 4);
  assert.equal(summary.byDatabase.length, 2);
});

test('parseStockNumber handles accounting parentheses, unicode dashes, and spaced negatives', () => {
  assert.equal(parseStockNumber('-29'), -29);
  assert.equal(parseStockNumber('- 29'), -29);
  assert.equal(parseStockNumber('– 29'), -29);
  assert.equal(parseStockNumber('− 29'), -29);
  assert.equal(parseStockNumber('(29)'), -29);
  assert.equal(parseStockNumber('(29) btg'), -29);
  assert.equal(parseStockNumber('(1.250)'), -1250);
});

test('selectTargetSheet ignores stale >45-day dated tabs like 17/12/24 when newer tabs exist to the right', () => {
  const dec17_2026 = new Date(2026, 11, 17);
  const mixedTabs: SheetTabMeta[] = [
    { sheetId: 1, title: '17/12/24', index: 0 },
    { sheetId: 2, title: 'KAMIS', index: 1 },
  ];
  assert.equal(
    selectTargetSheet(mixedTabs, 'auto', undefined, null, dec17_2026)?.title,
    'KAMIS'
  );

  const archiveFollowedByLatest: SheetTabMeta[] = [
    { sheetId: 1, title: '17/12/24', index: 0 },
    { sheetId: 2, title: 'UPDATE STOK', index: 1 },
  ];
  assert.equal(
    selectTargetSheet(archiveFollowedByLatest, 'auto', undefined, null, dec17_2026)?.title,
    'UPDATE STOK'
  );
});

test('parseSheetGrid prioritizes STOK AKHIR GUDANG over STOK GUDANG / KEMARIN, supports 2-row merged headers, and scans >40 rows', () => {
  // 1. STOK GUDANG (102) vs STOK AKHIR KEMARIN vs STOK AKHIR GUDANG (-29)
  const rows1 = [
    ['UKURAN', 'TEBAL', 'STOK GUDANG', 'STOK AKHIR KEMARIN', 'KELUAR', 'STOK AKHIR GUDANG', 'RUSAK'],
    ['4 X 4 B', '1 MM', '102', '80', '109', '(29)', '0'],
  ];
  const parsed1 = parseSheetGrid(rows1, {
    databaseId: 'db-2',
    databaseName: 'Database Gudang 2',
    spreadsheetId: 's2',
    sheetTitle: '17/12/26',
  });
  assert.equal(parsed1.columnMap?.stokAkhirColLetter, 'F');
  assert.equal(parsed1.items[0].stokAkhir, -29);

  // 2. 2-row merged subheader ("STOK" + "AKHIR") + deep row > 45 with data
  const deepRows: string[][] = [
    ['UKURAN', 'TEBAL', 'STOK GUDANG', 'KELUAR', 'STOK', 'RUSAK'],
    ['', '', '', '', 'AKHIR', ''],
  ];
  for (let i = 0; i < 45; i++) {
    deepRows.push([`ITEM ${i}`, '1 MM', '10', '0', '', '0']);
  }
  deepRows.push(['4 X 4 B', '1 MM', '102', '131', '– 29', '0']);

  const parsed2 = parseSheetGrid(deepRows, {
    databaseId: 'db-3',
    databaseName: 'Database Gudang 3',
    spreadsheetId: 's3',
    sheetTitle: '17/12/26',
  });
  assert.equal(parsed2.columnMap?.stokAkhirColLetter, 'E');
  const target = parsed2.items.find((it) => it.nama === '4 X 4 B');
  assert.ok(target);
  assert.equal(target.stokAkhir, -29);
});

test('parseSheetGrid carries forward merged TEBAL within merged NAMA blocks and searchStockItems matches 0.25/0.3/4m cleanly', () => {
  const rows = [
    ['NAMA', 'TEBAL', 'PANJANG', 'STOK AKHIR GUDANG', 'RUSAK'],
    ['SPANDEK KENCANA', '0,25', '4 M', '22', '0'],
    ['', '', '5 M', '72', '0'],
    ['', '', '6 M', '67', '0'],
    ['', '0,3', '4 M', '15', '1'],
    ['', '', '5 M', '30', '0'],
    ['', '', '6 M', '40', '0'],
    ['BONDEK', '', '4 M', '12', '0'],
  ];

  const parsed = parseSheetGrid(rows, {
    databaseId: 'db-1',
    databaseName: 'Database Gudang 1',
    spreadsheetId: 's1',
    sheetTitle: '17/12/26',
  });

  assert.equal(parsed.items.length, 7);

  // 0,25 merged across 4M, 5M, 6M
  assert.equal(parsed.items[0].tebal, '0,25');
  assert.equal(parsed.items[0].panjang, '4 M');
  assert.equal(parsed.items[1].nama, 'SPANDEK KENCANA');
  assert.equal(parsed.items[1].tebal, '0,25');
  assert.equal(parsed.items[1].panjang, '5 M');
  assert.equal(parsed.items[2].nama, 'SPANDEK KENCANA');
  assert.equal(parsed.items[2].tebal, '0,25');
  assert.equal(parsed.items[2].panjang, '6 M');

  // 0,3 merged across 4M, 5M, 6M
  assert.equal(parsed.items[3].tebal, '0,3');
  assert.equal(parsed.items[4].tebal, '0,3');
  assert.equal(parsed.items[5].tebal, '0,3');

  // New item BONDEK does not inherit 0,3 from SPANDEK KENCANA
  assert.equal(parsed.items[6].nama, 'BONDEK');
  assert.equal(parsed.items[6].tebal, '');

  // Search with dot decimal ("0.25") finds all 3 rows in ascending 4M -> 5M -> 6M order
  const res025 = searchStockItems(parsed.items, 'spandek kencana 0.25').results;
  assert.equal(res025.length, 3);
  assert.deepEqual(
    res025.map((r) => `${r.tebal}|${r.panjang}|${r.stokAkhir}`),
    ['0,25|4 M|22', '0,25|5 M|72', '0,25|6 M|67']
  );

  // Search "0.30 4m" matches "0,3 | 4 M"
  const res034m = searchStockItems(parsed.items, 'spandek 0.30 4m').results;
  assert.equal(res034m.length, 1);
  assert.equal(res034m[0].stokAkhir, 15);
  assert.equal(res034m[0].rusak, 1);
  assert.equal(res034m[0].stokLayak, 14);
});

test('parseCsvGrid, detectSheetDayTitle, and real 3 uploaded CSV files compute real usable stock (stokAkhir - rusak)', () => {
  // RFC-4180 quotes and escaped double quotes
  const sampleGrid = parseCsvGrid(
    'f,SELASA\r\n,PIPA,,"1 1/4""",10,1\r\n,SPANDEK,"0,25",4 M,73,1\r\n'
  );
  assert.equal(detectSheetDayTitle(sampleGrid), 'SELASA');
  assert.equal(sampleGrid[1][3], '1 1/4"');
  assert.equal(sampleGrid[2][2], '0,25');

  const db1Csv = fs.readFileSync('src/data/db1_spandek_kanal.csv', 'utf8');
  const db2Csv = fs.readFileSync('src/data/db2_hollow_siku.csv', 'utf8');
  const db3Csv = fs.readFileSync('src/data/db3_besi_paku.csv', 'utf8');

  const rows1 = parseCsvGrid(db1Csv);
  const rows2 = parseCsvGrid(db2Csv);
  const rows3 = parseCsvGrid(db3Csv);

  assert.equal(detectSheetDayTitle(rows1), 'SELASA');
  assert.equal(detectSheetDayTitle(rows2), 'KAMIS');
  assert.equal(detectSheetDayTitle(rows3), 'JUMAT');

  const p1 = parseSheetGrid(rows1, {
    databaseId: 'db-1',
    databaseName: 'Spandek, Kanal & Galvalum',
    spreadsheetId: 'embedded-db-1',
    sheetTitle: 'SELASA',
  });
  const p2 = parseSheetGrid(rows2, {
    databaseId: 'db-2',
    databaseName: 'Hollow Galvanis, Siku & Plat',
    spreadsheetId: 'embedded-db-2',
    sheetTitle: 'KAMIS',
  });
  const p3 = parseSheetGrid(rows3, {
    databaseId: 'db-3',
    databaseName: 'Besi, Paku, Drawing & Bendrat',
    spreadsheetId: 'embedded-db-3',
    sheetTitle: 'JUMAT',
  });

  assert.ok(p1.items.length > 50);
  assert.ok(p2.items.length >= 18);
  assert.ok(p3.items.length >= 18);

  // Verify Spandek Kencana 0,25 4M: Stok Akhir 73, Rusak 1 -> Stok Layak 72
  const spandek0254m = p1.items.find(
    (i) => i.nama === 'SPANDEK KENCANA' && i.tebal === '0,25' && i.panjang === '4 M'
  );
  assert.ok(spandek0254m);
  assert.equal(spandek0254m.stokAkhir, 73);
  assert.equal(spandek0254m.rusak, 1);
  assert.equal(spandek0254m.stokLayak, 72);

  // Verify merged TEBAL carried forward on 5M (89 - 1 = 88) and 6M (303 - 1 = 302)
  const spandek0255m = p1.items.find(
    (i) => i.nama === 'SPANDEK KENCANA' && i.tebal === '0,25' && i.panjang === '5 M'
  );
  assert.ok(spandek0255m);
  assert.equal(spandek0255m.stokLayak, 88);

  // Verify Pipa C Potta 2" preserves negative stok (-2 - 0 = -2)
  const pipaNeg = p1.items.find(
    (i) => i.nama === 'PIPA C POTTA' && i.panjang === '2"'
  );
  assert.ok(pipaNeg);
  assert.equal(pipaNeg.stokAkhir, -2);
  assert.equal(pipaNeg.stokLayak, -2);

  // Verify Hollow 4 X 4 B 1 MM (no RUSAK col -> rusak 0, stokLayak 33)
  const hollow44 = p2.items.find(
    (i) => i.nama === '4 X 4 B' && i.tebal === '1 MM'
  );
  assert.ok(hollow44);
  assert.equal(hollow44.stokLayak, 33);
  assert.equal(hollow44.rusak, 0);

  // Verify Besi P 6 Ø 5,7 SNI (merged UKURAN -> stokLayak 1142)
  assert.equal(p3.columnMap?.tebalHeaderLabel, 'Ø');
  const p6Sni = p3.items.find(
    (i) => i.nama === 'P 6' && i.tebal === '5,7' && i.panjang === 'SNI'
  );
  assert.ok(p6Sni);
  assert.equal(p6Sni.stokLayak, 1142);

  // Verify summary aggregates stokLayak = stokAkhir - rusak
  const allItems = [...p1.items, ...p2.items, ...p3.items];
  const { summary } = searchStockItems(allItems, 'spandek kencana 0.25');
  assert.equal(summary.totalStokAkhir, 73 + 89 + 303);
  assert.equal(summary.totalRusak, 3);
  assert.equal(summary.totalStokLayak, 72 + 88 + 302);
});

test('WIB date helpers, public tab extraction, and auto selection always pick latest date (e.g. 23/12/2026)', () => {
  // 2026-12-22 19:22 PST === 2026-12-23 03:22 UTC === 2026-12-23 10:22 WIB
  const pstEvening = new Date('2026-12-23T03:22:40Z');
  const wibDate = getIndonesiaDate(pstEvening);
  assert.equal(formatDmyDate(wibDate), '23/12/2026');
  assert.equal(getIndonesiaDateKey(pstEvening), '2026-12-23');

  // Date tab candidates include common Indonesian formats for 23/12/2026
  const candidates = buildDateTabCandidates(wibDate);
  assert.ok(candidates.includes('23/12/26'));
  assert.ok(candidates.includes('23/12/2026'));
  assert.ok(candidates.includes('23-12-26'));
  assert.ok(candidates.includes('23-12-2026'));
  assert.ok(candidates.includes('23.12.26'));
  assert.ok(candidates.includes('23/12'));
  assert.ok(candidates.includes('23 DES 26'));
  assert.ok(candidates.includes('23 DES'));

  // Extract tabs from Google Sheets htmlview JS snippet
  const htmlSample = `
    <script>
      items.push({name: "17\\/12\\/26", pageUrl: "https://x", gid: "101", initialSheet: true});
      items.push({name: "22\\/12\\/2026", pageUrl: "https://x", gid: "202", initialSheet: false});
      items.push({name: "23\\/12\\/2026", pageUrl: "https://x", gid: "303", initialSheet: false});
    </script>
  `;
  const extracted = extractPublicTabsFromHtml(htmlSample);
  assert.equal(extracted.length, 3);
  assert.deepEqual(
    extracted.map((t) => `${t.sheetId}:${t.title}`),
    ['101:17/12/26', '202:22/12/2026', '303:23/12/2026']
  );

  // Extract fallback <li id="sheet-button-..."> markup
  const liHtml = `
    <ul>
      <li id="sheet-button-11"><a href="#">22-12-26</a></li>
      <li id="sheet-button-22"><a href="#">23/12/2026</a></li>
    </ul>
  `;
  assert.deepEqual(
    extractPublicTabsFromHtml(liHtml).map((t) => `${t.sheetId}:${t.title}`),
    ['11:22-12-26', '22:23/12/2026']
  );

  // Auto select picks 23/12/2026 over older tabs; before 23/12/2026 exists, picks newest 22/12/2026
  assert.equal(
    selectTargetSheet(extracted, 'auto', undefined, 101, wibDate)?.title,
    '23/12/2026'
  );
  assert.equal(
    selectTargetSheet(extracted.slice(0, 2), 'auto', undefined, 101, wibDate)?.title,
    '22/12/2026'
  );

  // Banner detection prefers explicit date (23/12/2026) over weekday name (RABU)
  const bannerRows = [['RABU', '23/12/2026'], ['NAMA', 'TEBAL']];
  assert.equal(detectSheetDayTitle(bannerRows), '23/12/2026');
  assert.equal(detectSheetDateKey(bannerRows, 2026), 20261223);
});



