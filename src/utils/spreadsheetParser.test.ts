import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colIndexToLetter,
  detectHeaderAndColumns,
  extractSpreadsheetInfo,
  parseSheetGrid,
  parseStockNumber,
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

test('selectTargetSheet picks today date/day tab automatically and supports overrides', () => {
  const tabs: SheetTabMeta[] = [
    { sheetId: 1, title: 'SENIN', index: 0 },
    { sheetId: 2, title: 'SELASA', index: 1 },
    { sheetId: 3, title: 'RABU', index: 2 },
    { sheetId: 4, title: 'TEMPLATE', index: 3, hidden: true },
  ];

  // Tuesday 2026-12-15 is Tuesday (SELASA)
  const tuesday = new Date(2026, 11, 15);
  assert.equal(selectTargetSheet(tabs, 'auto', undefined, null, tuesday)?.title, 'SELASA');

  // Date match takes priority over day name
  const dateTabs: SheetTabMeta[] = [
    { sheetId: 10, title: '15 DES', index: 0 },
    { sheetId: 11, title: '16 DES', index: 1 },
    { sheetId: 12, title: 'SELASA', index: 2 },
  ];
  const dec16 = new Date(2026, 11, 16);
  assert.equal(selectTargetSheet(dateTabs, 'auto', undefined, null, dec16)?.title, '16 DES');

  // Fallback to last visible tab when no date/day matches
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
  // Day 1 layout: columns D, E, F, G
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

  // Day 2 layout: extra ISI & KEEP columns inserted -> STOK AKHIR GUDANG shifts to H, RUSAK shifts to I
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

  // Merged NAMA inherited from row above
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
