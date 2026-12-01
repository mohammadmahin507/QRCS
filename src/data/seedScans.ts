import type { ScanRecord } from '../types/scan';

export const SEED_SCANS: ScanRecord[] = [
  {
    id: 'SL-1048',
    rawValue: 'SKU-8842 | Hydraulic Pressure Sensor',
    category: 'Inventory',
    summary: 'SKU-8842 | Hydraulic Pressure Sensor',
    label: 'SKU-8842',
    notes: 'Aisle 3, Bin B12',
    source: 'camera',
    scannedAt: '2026-11-30T16:42:18.000Z',
  },
  {
    id: 'SL-1047',
    rawValue: 'https://docs.example.org/equipment/calibration-guide',
    category: 'URL',
    summary: 'docs.example.org/equipment/calibration-guide',
    label: 'docs.example.org',
    notes: 'Q4 maintenance manual',
    source: 'image',
    scannedAt: '2026-11-30T15:18:04.000Z',
  },
  {
    id: 'SL-1046',
    rawValue: 'BEGIN:VCARD\nVERSION:3.0\nFN:Marcus Vance\nORG:Northside Logistics\nTEL:+1-555-0148\nEND:VCARD',
    category: 'Contact',
    summary: 'Marcus Vance',
    label: 'Marcus Vance',
    notes: 'Receiving dock supervisor',
    source: 'camera',
    scannedAt: '2026-11-30T13:05:49.000Z',
  },
  {
    id: 'SL-1045',
    rawValue: 'WIFI:T:WPA;S:Floor2_ScannerNet;P:Warehouse#2026;;',
    category: 'Wi-Fi',
    summary: 'Network "Floor2_ScannerNet" (WPA)',
    label: 'Wi-Fi: Floor2_ScannerNet',
    notes: 'Handheld terminal SSID',
    source: 'manual',
    scannedAt: '2026-11-30T11:30:00.000Z',
  },
];
