import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScanHistoryCsv, escapeCsvField, generateExportFilename } from './csvExport';
import type { ScanRecord } from '../types/scan';

test('escapeCsvField quotes commas, quotes, newlines and neutralizes formulas', () => {
  assert.equal(escapeCsvField('plain'), 'plain');
  assert.equal(escapeCsvField('hello, world'), '"hello, world"');
  assert.equal(escapeCsvField('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvField('line1\nline2'), '"line1\nline2"');
  assert.equal(escapeCsvField('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvField('+15551234'), "'+15551234");
  assert.equal(escapeCsvField('@cmd'), "'@cmd");
});

test('buildScanHistoryCsv emits BOM, headers, and escaped rows', () => {
  const sample: ScanRecord[] = [
    {
      id: 'scan-1',
      rawValue: 'https://example.com/a?x=1,2',
      category: 'URL',
      summary: 'example.com/a',
      label: 'Warehouse Portal',
      notes: 'Checked "ok"',
      source: 'camera',
      scannedAt: '2026-11-30T10:15:00.000Z',
    },
  ];

  const csv = buildScanHistoryCsv(sample);
  assert.equal(csv.startsWith('\uFEFFID,Scanned At (UTC),Category'), true);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /"https:\/\/example\.com\/a\?x=1,2"/);
  assert.match(lines[1], /"Checked ""ok"""/);
});

test('generateExportFilename formats UTC timestamp safely', () => {
  const dt = new Date('2026-11-30T08:05:09.000Z');
  assert.equal(generateExportFilename('qrcs', dt), 'qrcs-2026-11-30-080509.csv');
});
