import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyQrPayload, isSafeHttpUrl, parseSpreadsheetId } from './qrParser';

test('isSafeHttpUrl allows only http and https protocols', () => {
  assert.equal(isSafeHttpUrl('https://example.com/item/42'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000/test'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('not a url'), false);
});

test('classifyQrPayload identifies URL, Wi-Fi, vCard, Inventory, and Text payloads', () => {
  const url = classifyQrPayload('https://warehouse.example.com/bins/A-14');
  assert.equal(url.category, 'URL');
  assert.equal(url.suggestedLabel, 'warehouse.example.com');

  const wifi = classifyQrPayload('WIFI:T:WPA;S:LabGuest5G;P:correcthorse;;');
  assert.equal(wifi.category, 'Wi-Fi');
  assert.match(wifi.summary, /LabGuest5G/);

  const vcard = classifyQrPayload('BEGIN:VCARD\nVERSION:3.0\nFN:Elena Rostova\nEND:VCARD');
  assert.equal(vcard.category, 'Contact');
  assert.equal(vcard.summary, 'Elena Rostova');

  const jsonInv = classifyQrPayload('{"sku":"SKU-8842","aisle":"B4"}');
  assert.equal(jsonInv.category, 'Inventory');
  assert.equal(jsonInv.suggestedLabel, 'SKU-8842');

  const prefixInv = classifyQrPayload('SKU-4012 | Valve Assembly');
  assert.equal(prefixInv.category, 'Inventory');
  assert.equal(prefixInv.suggestedLabel, 'SKU-4012');

  const plain = classifyQrPayload('Calibration check passed');
  assert.equal(plain.category, 'Text');
});

test('parseSpreadsheetId extracts ID from URLs and accepts raw IDs', () => {
  assert.equal(
    parseSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    parseSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(parseSpreadsheetId('bad'), null);
});
