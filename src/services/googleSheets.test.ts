import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSheetRows } from './googleSheets';
import type { ScanRecord } from '../types/scan';

const SAMPLE: ScanRecord[] = [
  {
    id: 'scan-101',
    rawValue: 'SKU-2045 | Titanium Fastener Kit',
    category: 'Inventory',
    summary: 'SKU-2045 | Titanium Fastener Kit',
    label: 'SKU-2045',
    notes: 'Bay 4 shelf C',
    source: 'camera',
    scannedAt: '2026-11-30T14:22:10.000Z',
  },
];

test('buildSheetRows includes headers when requested and preserves exact row columns', () => {
  const withHeaders = buildSheetRows(SAMPLE, true);
  assert.equal(withHeaders.length, 2);
  assert.deepEqual(withHeaders[0], [
    'ID',
    'Scanned At (UTC)',
    'Category',
    'Label',
    'Payload',
    'Summary',
    'Notes',
    'Source',
  ]);
  assert.equal(withHeaders[1][0], 'scan-101');
  assert.equal(withHeaders[1][2], 'Inventory');
  assert.equal(withHeaders[1][4], 'SKU-2045 | Titanium Fastener Kit');

  const withoutHeaders = buildSheetRows(SAMPLE, false);
  assert.equal(withoutHeaders.length, 1);
  assert.equal(withoutHeaders[0][0], 'scan-101');
});
