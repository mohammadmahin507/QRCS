import jsQR from 'jsqr';

export interface Dimensions {
  width: number;
  height: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

interface BarcodeDetectionResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (
    source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
  ) => Promise<BarcodeDetectionResult[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

let cachedDetector: BarcodeDetectorInstance | null | undefined;

export async function getQrBarcodeDetector(): Promise<BarcodeDetectorInstance | null> {
  if (cachedDetector !== undefined) {
    return cachedDetector;
  }
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
    cachedDetector = null;
    return null;
  }
  try {
    const Ctor = (
      window as unknown as { BarcodeDetector: BarcodeDetectorConstructor }
    ).BarcodeDetector;
    if (Ctor.getSupportedFormats) {
      const formats = await Ctor.getSupportedFormats();
      if (!formats.includes('qr_code')) {
        cachedDetector = null;
        return null;
      }
    }
    cachedDetector = new Ctor({ formats: ['qr_code'] });
    return cachedDetector;
  } catch {
    cachedDetector = null;
    return null;
  }
}

export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension = 1200,
  minDimension = 240
): Dimensions {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  const largest = Math.max(width, height);
  if (largest > maxDimension) {
    const scale = maxDimension / largest;
    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    };
  }
  if (largest < minDimension) {
    const scale = Math.min(3, minDimension / largest);
    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    };
  }
  return { width: Math.round(width), height: Math.round(height) };
}

export function computeCenterCropRect(
  width: number,
  height: number,
  fraction = 0.68
): CropRect {
  const minSide = Math.min(width, height);
  const side = Math.max(1, Math.round(minSide * fraction));
  return {
    sx: Math.max(0, Math.round((width - side) / 2)),
    sy: Math.max(0, Math.round((height - side) / 2)),
    sw: Math.min(width, side),
    sh: Math.min(height, side),
  };
}

function runJsQrOnCanvas(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return result?.data ? result.data : null;
}

/**
 * Decodes an uploaded or generated QR image element using white-canvas compositing
 * (fixes transparent PNG QR codes), quiet-zone padding, downscaling/upscaling, and BarcodeDetector.
 */
export async function decodeQrFromImageElement(
  img: HTMLImageElement
): Promise<string | null> {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW <= 0 || naturalH <= 0) return null;

  const { width, height } = computeTargetDimensions(naturalW, naturalH, 1200, 260);
  const quietZone = 28;

  const canvas = document.createElement('canvas');
  canvas.width = width + quietZone * 2;
  canvas.height = height + quietZone * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Fill solid white background so transparent PNG QR codes never turn all-black
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (Math.max(naturalW, naturalH) < 260) {
    ctx.imageSmoothingEnabled = false;
  }
  ctx.drawImage(img, quietZone, quietZone, width, height);

  // Pass 1: jsQR on white-backed padded image
  const paddedHit = runJsQrOnCanvas(canvas);
  if (paddedHit) return paddedHit;

  // Pass 2: Native BarcodeDetector on the clean white-backed canvas
  const detector = await getQrBarcodeDetector();
  if (detector) {
    try {
      const found = await detector.detect(canvas);
      const val = found.find((item) => item.rawValue)?.rawValue;
      if (val) return val;
    } catch {
      // Fall through to crop pass
    }
  }

  // Pass 3: Center square crop (helps when QR sits in the middle of a busy photo/screenshot)
  const crop = computeCenterCropRect(naturalW, naturalH, 0.72);
  const cropTarget = computeTargetDimensions(crop.sw, crop.sh, 900, 260);
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = cropTarget.width + quietZone * 2;
  cropCanvas.height = cropTarget.height + quietZone * 2;
  const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (cropCtx) {
    cropCtx.fillStyle = '#FFFFFF';
    cropCtx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
    cropCtx.drawImage(
      img,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      quietZone,
      quietZone,
      cropTarget.width,
      cropTarget.height
    );
    const cropHit = runJsQrOnCanvas(cropCanvas);
    if (cropHit) return cropHit;
  }

  return null;
}

/**
 * Decodes a QR code from a live video stream frame.
 */
export async function decodeQrFromVideoFrame(
  video: HTMLVideoElement,
  workCanvas: HTMLCanvasElement,
  roiCanvas: HTMLCanvasElement
): Promise<string | null> {
  if (
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    return null;
  }

  // Fast path: hardware-accelerated BarcodeDetector if browser supports it
  const detector = await getQrBarcodeDetector();
  if (detector) {
    try {
      const detected = await detector.detect(video);
      const val = detected.find((item) => item.rawValue)?.rawValue;
      if (val) return val;
    } catch {
      // Fall through to jsQR canvas passes
    }
  }

  const { width, height } = computeTargetDimensions(
    video.videoWidth,
    video.videoHeight,
    960,
    1
  );
  if (workCanvas.width !== width || workCanvas.height !== height) {
    workCanvas.width = width;
    workCanvas.height = height;
  }

  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);

  // Pass 1: Full downscaled video frame
  const fullHit = runJsQrOnCanvas(workCanvas);
  if (fullHit) return fullHit;

  // Pass 2: Focused center reticle region at full native video resolution
  const crop = computeCenterCropRect(video.videoWidth, video.videoHeight, 0.65);
  const roiTarget = computeTargetDimensions(crop.sw, crop.sh, 720, 1);
  if (roiCanvas.width !== roiTarget.width || roiCanvas.height !== roiTarget.height) {
    roiCanvas.width = roiTarget.width;
    roiCanvas.height = roiTarget.height;
  }
  const roiCtx = roiCanvas.getContext('2d', { willReadFrequently: true });
  if (roiCtx) {
    roiCtx.drawImage(
      video,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      roiTarget.width,
      roiTarget.height
    );
    const roiHit = runJsQrOnCanvas(roiCanvas);
    if (roiHit) return roiHit;
  }

  return null;
}
