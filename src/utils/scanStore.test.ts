import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createScanRecord,
  filterScanRecords,
  isDuplicateScanWithinCooldown,
} from './scanStore';

test('createScanRecord builds classified record from raw QR text', () => {
  const fixedDate = new Date('2026-11-30T12:00:00.000Z');
  const rec = createScanRecord('https://inventory.example.com/box/9', 'camera', {
    notes: 'Dock 2',
    now: fixedDate,
    id: 'SL-TEST1',
  });

  assert.equal(rec.id, 'SL-TEST1');
  assert.equal(rec.category, 'URL');
  assert.equal(rec.label, 'inventory.example.com');
  assert.equal(rec.notes, 'Dock 2');
  assert.equal(rec.source, 'camera');
  assert.equal(rec.scannedAt, '2026-11-30T12:00:00.000Z');
});

test('isDuplicateScanWithinCooldown blocks rapid repeated camera reads', () => {
  const t0 = new Date('2026-11-30T12:00:00.000Z');
  const rec = createScanRecord('SKU-900', 'camera', { now: t0, id: 'SL-1' });

  assert.equal(
    isDuplicateScanWithinCooldown([rec], 'SKU-900', 3000, t0.getTime() + 1200),
    true
  );
  assert.equal(
    isDuplicateScanWithinCooldown([rec], 'SKU-900', 3000, t0.getTime() + 4000),
    false
  );
  assert.equal(
    isDuplicateScanWithinCooldown([rec], 'SKU-901', 3000, t0.getTime() + 500),
    false
  );
});

test('filterScanRecords filters by category and search query', () => {
  const r1 = createScanRecord('https://example.com', 'camera', {
    label: 'Vendor Link',
    id: 'SL-1',
  });
  const r2 = createScanRecord('SKU-771', 'manual', {
    notes: 'Top shelf',
    id: 'SL-2',
  });

  assert.equal(filterScanRecords([r1, r2], '', 'All').length, 2);
  assert.equal(filterScanRecords([r1, r2], '', 'URL').length, 1);
  assert.equal(filterScanRecords([r1, r2], 'shelf', 'All').length, 1);
  assert.equal(filterScanRecords([r1, r2], 'vendor', 'Inventory').length, 0);
});
