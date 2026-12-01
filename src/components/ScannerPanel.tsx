import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  CameraOff,
  FileUp,
  Keyboard,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import type { ScanSource } from '../types/scan';
import {
  decodeQrFromImageElement,
  decodeQrFromVideoFrame,
} from '../utils/qrDecoder';

interface ScannerPanelProps {
  onScanDetected: (
    rawValue: string,
    source: ScanSource,
    meta?: { label?: string; notes?: string }
  ) => { accepted: boolean; reason?: string };
  lastScannedValue: string | null;
}

type CaptureTab = 'camera' | 'upload' | 'manual';

const SAMPLE_PAYLOADS = [
  {
    raw: 'SKU-9041 | Optical Alignment Sensor Rev.B',
    label: 'SKU-9041',
    notes: 'Sample calibration crate scan',
  },
  {
    raw: 'https://operations.example.com/manifests/batch-2026-11',
    label: 'Batch Manifest',
    notes: 'Sample shipping manifest URL',
  },
  {
    raw: 'WIFI:T:WPA;S:Dock_Tablet_5G;P:ScanPass2026;;',
    label: 'Dock Wi-Fi',
    notes: 'Sample network provisioning QR',
  },
];

export function ScannerPanel({
  onScanDetected,
  lastScannedValue,
}: ScannerPanelProps) {
  const [activeTab, setActiveTab] = useState<CaptureTab>('camera');
  const [cameraState, setCameraState] = useState<
    'idle' | 'starting' | 'active' | 'error'
  >('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [continuousScan, setContinuousScan] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);

  // Manual entry fields
  const [manualPayload, setManualPayload] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  // Sample QR preview
  const [samplePreviewUrl, setSamplePreviewUrl] = useState<string | null>(null);
  const [sampleIndex, setSampleIndex] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const roiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const isDecodingFrameRef = useRef<boolean>(false);
  const continuousScanRef = useRef<boolean>(continuousScan);
  continuousScanRef.current = continuousScan;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onScanDetectedRef = useRef(onScanDetected);
  onScanDetectedRef.current = onScanDetected;

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    isDecodingFrameRef.current = false;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState('idle');
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const scanVideoFrame = useCallback(
    (timestamp: number) => {
      if (!streamRef.current || !videoRef.current || !canvasRef.current) {
        return;
      }

      if (
        !isDecodingFrameRef.current &&
        timestamp - lastFrameTimeRef.current >= 90
      ) {
        lastFrameTimeRef.current = timestamp;
        const video = videoRef.current;
        const workCanvas = canvasRef.current;
        if (!roiCanvasRef.current) {
          roiCanvasRef.current = document.createElement('canvas');
        }
        const roiCanvas = roiCanvasRef.current;

        if (
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth > 0
        ) {
          isDecodingFrameRef.current = true;
          void decodeQrFromVideoFrame(video, workCanvas, roiCanvas)
            .then((decodedValue) => {
              if (!decodedValue || !streamRef.current) return;
              const result = onScanDetectedRef.current(decodedValue, 'camera');
              if (result.accepted) {
                setFeedback({
                  tone: 'success',
                  message: `Captured QR code: ${decodedValue.slice(0, 48)}${
                    decodedValue.length > 48 ? '...' : ''
                  }`,
                });
                if (!continuousScanRef.current) {
                  stopCamera();
                }
              }
            })
            .finally(() => {
              isDecodingFrameRef.current = false;
            });
        }
      }

      if (streamRef.current) {
        rafRef.current = requestAnimationFrame(scanVideoFrame);
      }
    },
    [stopCamera]
  );

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      setCameraError(null);
      setFeedback(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Camera access is not supported in this browser context. Use Image Upload or Manual Entry below.'
        );
        return;
      }

      stopCamera();
      setCameraState('starting');

      try {
        const targetId = deviceIdOverride ?? selectedDeviceId;
        const videoConstraint: MediaTrackConstraints = targetId
          ? {
              deviceId: { exact: targetId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: videoConstraint,
        });
        streamRef.current = stream;

        if (navigator.mediaDevices.enumerateDevices) {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
          setDevices(videoInputs);
          if (!targetId && videoInputs[0]?.deviceId) {
            const activeTrack = stream.getVideoTracks()[0];
            const settingsId = activeTrack?.getSettings()?.deviceId;
            setSelectedDeviceId(settingsId || videoInputs[0].deviceId);
          }
        }

        if (videoRef.current) {
          const video = videoRef.current;
          video.srcObject = stream;
          await video.play();
        }

        setCameraState('active');
        rafRef.current = requestAnimationFrame(scanVideoFrame);
      } catch (err) {
        stopCamera();
        setCameraState('error');
        const message =
          err instanceof Error ? err.message : 'Unable to access camera.';
        setCameraError(
          message.includes('Permission') || message.includes('NotAllowed')
            ? 'Camera permission was denied. Allow camera access or upload a QR image instead.'
            : `Camera unavailable (${message}). You can upload a QR image or run a sample QR test.`
        );
      }
    },
    [scanVideoFrame, selectedDeviceId, stopCamera]
  );

  const decodeDataUrl = useCallback(
    (
      dataUrl: string,
      source: ScanSource,
      meta?: { label?: string; notes?: string }
    ) => {
      const img = new Image();
      img.onload = () => {
        void decodeQrFromImageElement(img).then((decodedValue) => {
          if (!decodedValue) {
            setFeedback({
              tone: 'error',
              message:
                'No readable QR code was found in that image. Try cropping closer or ensuring good contrast.',
            });
            return;
          }

          const result = onScanDetectedRef.current(decodedValue, source, meta);
          if (result.accepted) {
            setFeedback({
              tone: 'success',
              message: `Decoded QR code: ${decodedValue.slice(0, 52)}${
                decodedValue.length > 52 ? '...' : ''
              }`,
            });
          } else {
            setFeedback({
              tone: 'info',
              message: result.reason || 'Scan recorded.',
            });
          }
        });
      };
      img.onerror = () => {
        setFeedback({
          tone: 'error',
          message: 'Could not load the selected image file.',
        });
      };
      img.src = dataUrl;
    },
    []
  );

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSamplePreviewUrl(reader.result);
        decodeDataUrl(reader.result, 'image');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateAndScanSample = async () => {
    setFeedback(null);
    const sample = SAMPLE_PAYLOADS[sampleIndex % SAMPLE_PAYLOADS.length];
    setSampleIndex((prev) => prev + 1);

    try {
      const dataUrl = await QRCode.toDataURL(sample.raw, {
        width: 320,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      setSamplePreviewUrl(dataUrl);
      decodeDataUrl(dataUrl, 'sample', {
        label: sample.label,
        notes: sample.notes,
      });
    } catch {
      setFeedback({
        tone: 'error',
        message: 'Failed to generate sample QR image.',
      });
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const trimmed = manualPayload.trim();
    if (!trimmed) {
      setManualError('Enter a QR payload, URL, SKU, or text value before saving.');
      return;
    }

    const result = onScanDetected(trimmed, 'manual', {
      label: manualLabel,
      notes: manualNotes,
    });
    if (result.accepted) {
      setManualPayload('');
      setManualLabel('');
      setManualNotes('');
      setFeedback({
        tone: 'success',
        message: 'Manual QR entry added to scan history.',
      });
    } else if (result.reason) {
      setManualError(result.reason);
    }
  };

  const switchTab = (tab: CaptureTab) => {
    if (tab !== 'camera' && cameraState === 'active') {
      stopCamera();
    }
    setActiveTab(tab);
    setFeedback(null);
  };

  return (
    <section
      id="scanner-station"
      aria-labelledby="scanner-heading"
      className="rounded-xl border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            id="scanner-heading"
            className="text-lg font-bold tracking-tight text-slate-900"
          >
            QR Capture Station
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Scan with camera, decode an image, or log a payload.
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="QR capture method"
        className="mt-4 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'camera'}
          onClick={() => switchTab('camera')}
          className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'camera'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Camera</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'upload'}
          onClick={() => switchTab('upload')}
          className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'upload'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Image File</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'manual'}
          onClick={() => switchTab('manual')}
          className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'manual'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Manual</span>
        </button>
      </div>

      {/* Camera Tab */}
      {activeTab === 'camera' && (
        <div className="mt-4 space-y-3">
          <div
            data-testid="camera-viewfinder"
            className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-900"
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${
                cameraState === 'active'
                  ? 'opacity-100'
                  : 'pointer-events-none opacity-0'
              }`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Corner viewfinder reticles when active */}
            {cameraState === 'active' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
                <div className="relative h-44 w-44">
                  <span className="absolute top-0 left-0 h-5 w-5 border-t-2 border-l-2 border-teal-400" />
                  <span className="absolute top-0 right-0 h-5 w-5 border-t-2 border-r-2 border-teal-400" />
                  <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-teal-400" />
                  <span className="absolute right-0 bottom-0 h-5 w-5 border-r-2 border-b-2 border-teal-400" />
                </div>
              </div>
            )}

            {cameraState !== 'active' && (
              <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 text-center text-slate-200">
                <QrCode
                  className="h-10 w-10 text-slate-400"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-white">
                  {cameraState === 'starting'
                    ? 'Starting camera stream...'
                    : cameraState === 'error'
                      ? 'Camera unavailable'
                      : 'Camera is standing by'}
                </p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
                  {cameraError ||
                    'Start your device camera to scan QR codes continuously into the ledger.'}
                </p>
                <button
                  type="button"
                  onClick={() => startCamera()}
                  disabled={cameraState === 'starting'}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-400 disabled:opacity-50 whitespace-nowrap"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {cameraState === 'error' ? 'Retry Camera' : 'Start Camera'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Camera controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={continuousScan}
                onChange={(e) => setContinuousScan(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>Continuous batch mode</span>
            </label>

            {cameraState === 'active' && (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop Camera</span>
              </button>
            )}
          </div>

          {devices.length > 1 && (
            <div>
              <label
                htmlFor="camera-device-select"
                className="block text-xs font-medium text-slate-700"
              >
                Camera source
              </label>
              <select
                id="camera-device-select"
                value={selectedDeviceId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedDeviceId(nextId);
                  if (cameraState === 'active') {
                    void startCamera(nextId);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                {devices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Camera ${index + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <span className="text-xs text-slate-500">
              No QR code in front of you?
            </span>
            <button
              type="button"
              onClick={handleGenerateAndScanSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Scan Sample QR</span>
            </button>
          </div>
        </div>
      )}

      {/* Image Upload Tab */}
      {activeTab === 'upload' && (
        <div className="mt-4 space-y-3">
          <label
            htmlFor="qr-image-upload"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleImageFile(e.dataTransfer.files?.[0]);
            }}
            className="flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center transition-colors hover:border-teal-600 hover:bg-teal-50/40"
          >
            {samplePreviewUrl ? (
              <img
                src={samplePreviewUrl}
                alt="Uploaded QR code preview"
                referrerPolicy="no-referrer"
                className="max-h-40 rounded border border-slate-200 bg-white p-1.5 object-contain"
              />
            ) : (
              <FileUp
                className="h-8 w-8 text-slate-400"
                aria-hidden="true"
              />
            )}
            <span className="mt-3 text-sm font-semibold text-slate-800">
              Choose or drop a QR image
            </span>
            <span className="mt-1 text-xs text-slate-500">
              Supports PNG, JPG, WebP, or screenshots
            </span>
            <input
              ref={fileInputRef}
              id="qr-image-upload"
              type="file"
              accept="image/*"
              onChange={(e) => {
                handleImageFile(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Select Image File
            </button>
            <button
              type="button"
              onClick={handleGenerateAndScanSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Test Sample QR</span>
            </button>
          </div>
        </div>
      )}

      {/* Manual Entry Tab */}
      {activeTab === 'manual' && (
        <form onSubmit={handleManualSubmit} className="mt-4 space-y-3" noValidate>
          <div>
            <label
              htmlFor="manual-qr-payload"
              className="block text-xs font-semibold text-slate-700"
            >
              QR Payload or URL <span className="text-red-600">*</span>
            </label>
            <textarea
              id="manual-qr-payload"
              rows={3}
              value={manualPayload}
              onChange={(e) => {
                setManualPayload(e.target.value);
                if (manualError) setManualError(null);
              }}
              placeholder="https://example.com/asset/104 or SKU-8842"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
            />
            {manualError && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {manualError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="manual-qr-label"
                className="block text-xs font-semibold text-slate-700"
              >
                Label (optional)
              </label>
              <input
                id="manual-qr-label"
                type="text"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                placeholder="Auto-detected if blank"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="manual-qr-notes"
                className="block text-xs font-semibold text-slate-700"
              >
                Notes (optional)
              </label>
              <input
                id="manual-qr-notes"
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Bin, rack, or context"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Add to Scan History
          </button>
        </form>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`mt-4 rounded-lg border px-3 py-2.5 text-xs font-medium ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : feedback.tone === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Latest Capture Readout */}
      {lastScannedValue && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <div className="text-xs font-medium text-slate-500">Latest payload</div>
          <p className="mt-1 truncate font-mono text-xs text-slate-800">
            {lastScannedValue}
          </p>
        </div>
      )}
    </section>
  );
}
