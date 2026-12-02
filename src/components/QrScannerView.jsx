import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, QrCode, AlertTriangle, Lock, Send, Sparkles } from 'lucide-react';

const SCANNER_ELEMENT_ID = 'campus-hunt-qr-reader';

export default function QrScannerView({
  selectedTeam,
  pendingUrlToken,
  onClearPendingUrlToken,
  onScanSubmit,
  scanStatus,
  isProcessing,
}) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const scannerRef = useRef(null);
  const isStoppingRef = useRef(false);
  const lastDecodedRef = useRef({ text: '', ts: 0 });

  const stopCamera = async () => {
    const instance = scannerRef.current;
    if (!instance || isStoppingRef.current) return;
    isStoppingRef.current = true;
    try {
      const state = instance.getState?.();
      // 2 = SCANNING, 3 = PAUSED
      if (state === 2 || state === 3) {
        await instance.stop();
      }
      await instance.clear();
    } catch {
      // Ignore cleanup errors if already stopped
    } finally {
      scannerRef.current = null;
      isStoppingRef.current = false;
      setCameraActive(false);
    }
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    setCameraError('');
    if (!selectedTeam) {
      setCameraError('Select your team above before starting the QR scanner.');
      return;
    }

    try {
      await stopCamera();
      const html5Qr = new Html5Qrcode(SCANNER_ELEMENT_ID, { verbose: false });
      scannerRef.current = html5Qr;

      await html5Qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 240, height: 240 },
          aspectRatio: 1.0,
        },
        async (decodedText) => {
          const now = Date.now();
          if (
            lastDecodedRef.current.text === decodedText &&
            now - lastDecodedRef.current.ts < 2500
          ) {
            return;
          }
          lastDecodedRef.current = { text: decodedText, ts: now };
          await stopCamera();
          onScanSubmit(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );

      setCameraActive(true);
    } catch (err) {
      console.error('Camera start failed:', err);
      scannerRef.current = null;
      setCameraActive(false);
      setCameraError(
        err?.message ||
          'Unable to access camera. Check browser camera permissions or enter the QR token below.'
      );
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualInput.trim() || !selectedTeam || isProcessing) return;
    onScanSubmit(manualInput.trim());
    setManualInput('');
  };

  return (
    <div className="space-y-4">
      {pendingUrlToken && (
        <div className="rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-sky-200">
                QR Link Detected: <span className="font-mono">{pendingUrlToken}</span>
              </p>
              <p className="text-xs text-sky-300/80">
                {selectedTeam
                  ? 'Tap "Claim & Open QR" to lock this checkpoint and start your 2-minute timer.'
                  : 'Select your Team ID above to automatically claim and open this QR code.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {selectedTeam && (
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => onScanSubmit(pendingUrlToken)}
                className="rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition"
              >
                {isProcessing ? 'Claiming...' : 'Claim & Open QR'}
              </button>
            )}
            <button
              type="button"
              onClick={onClearPendingUrlToken}
              className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 transition"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {scanStatus && (
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            scanStatus.code === 'LOCKED_BY_OTHER'
              ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
              : scanStatus.code === 'ALREADY_CLAIMED'
              ? 'border-rose-500/50 bg-rose-500/10 text-rose-200'
              : 'border-red-500/50 bg-red-500/10 text-red-200'
          }`}
        >
          {scanStatus.code === 'LOCKED_BY_OTHER' ? (
            <Lock className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-bold text-sm">{scanStatus.message}</p>
            {scanStatus.qr?.qr_id && (
              <p className="text-xs opacity-80 mt-0.5">
                Checkpoint: <span className="font-mono font-semibold">{scanStatus.qr.qr_id}</span>
              </p>
            )}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">QR Checkpoint Scanner</h2>
              <p className="text-xs text-slate-400">
                Scan any available QR code for +1 Scan Point &amp; 3 questions (+9 pts max)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!selectedTeam || isProcessing}
            onClick={cameraActive ? stopCamera : startCamera}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed ${
              cameraActive
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-lg shadow-emerald-500/20'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="h-4 w-4" /> Stop Camera
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" /> Start Camera Scan
              </>
            )}
          </button>
        </div>

        <div
          className={`overflow-hidden rounded-xl border bg-slate-950 transition-all ${
            cameraActive ? 'border-emerald-500/50 p-2' : 'border-slate-800/80'
          }`}
        >
          <div id={SCANNER_ELEMENT_ID} className="w-full max-w-sm mx-auto" />
          {!cameraActive && (
            <div className="py-10 px-4 text-center">
              <Camera className="h-10 w-10 text-slate-600 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-300">
                {selectedTeam
                  ? 'Tap "Start Camera Scan" to scan a hidden campus QR code'
                  : 'Select your Team ID above to enable scanning'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Or open any QR link (<span className="font-mono">?qr=TOKEN</span>) directly with your phone camera.
              </p>
            </div>
          )}
        </div>

        {cameraError && (
          <p className="mt-3 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
            {cameraError}
          </p>
        )}

        <form onSubmit={handleManualSubmit} className="mt-4 pt-4 border-t border-slate-800/80">
          <label className="block text-xs font-medium text-slate-400 mb-1.5">
            Manual QR Token or URL Entry (Fallback / Organizer Test)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              disabled={!selectedTeam || isProcessing}
              placeholder="Paste ?qr=TOKEN or CH1-01-XXXXXX..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!selectedTeam || !manualInput.trim() || isProcessing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 border border-slate-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40 transition"
            >
              <Send className="h-3.5 w-3.5" />
              {isProcessing ? 'Checking...' : 'Claim'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
