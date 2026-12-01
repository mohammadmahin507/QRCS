import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCenterCropRect, computeTargetDimensions } from './qrDecoder';

test('computeTargetDimensions scales down large frames and upscales tiny QR images', () => {
  assert.deepEqual(computeTargetDimensions(2400, 1800, 1200, 240), {
    width: 1200,
    height: 900,
  });
  assert.deepEqual(computeTargetDimensions(100, 100, 1200, 240), {
    width: 240,
    height: 240,
  });
  assert.deepEqual(computeTargetDimensions(640, 480, 1200, 240), {
    width: 640,
    height: 480,
  });
});

test('computeCenterCropRect returns a centered square region', () => {
  const rect = computeCenterCropRect(1280, 720, 0.5);
  assert.equal(rect.sw, 360);
  assert.equal(rect.sh, 360);
  assert.equal(rect.sx, 460);
  assert.equal(rect.sy, 180);
});
