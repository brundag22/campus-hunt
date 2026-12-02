import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, RefreshCw, Copy, Check } from 'lucide-react';
import { buildQrUrl } from '../utils/qrTokens.js';

export default function QrPrintSheet({ qrs, onRegenerateTokens, isBusy }) {
  const [copiedId, setCopiedId] = React.useState(null);

  const copyToken = async (qr) => {
    try {
      await navigator.clipboard.writeText(buildQrUrl(qr.token));
      setCopiedId(qr.qr_id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl space-y-4 print-only-sheet">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h3 className="text-base font-bold text-white">50-QR Code Generator &amp; Print Sheet</h3>
          <p className="text-xs text-slate-400">
            Each QR encodes a unique secret URL (<span className="font-mono">?qr=TOKEN</span>). Print and hide across campus.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onRegenerateTokens}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Initialize / Regenerate Tokens
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition"
          >
            <Printer className="h-3.5 w-3.5" /> Print 50 QR Sheet
          </button>
        </div>
      </div>

      {qrs.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-800 rounded-xl no-print">
          No QR codes found in database. Click <span className="font-semibold text-white">Initialize / Regenerate Tokens</span> above to generate QR-01 through QR-50.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 print:grid-cols-4 print:gap-3">
          {qrs.map((qr) => {
            const url = buildQrUrl(qr.token);
            return (
              <div
                key={qr.qr_id}
                className="qr-print-card rounded-xl border border-slate-800 bg-white text-slate-950 p-3 flex flex-col items-center text-center"
              >
                <div className="w-full flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  <span>Campus Hunt R1</span>
                  <span className="font-mono text-slate-900">{qr.qr_id}</span>
                </div>

                <div className="p-1.5 bg-white rounded-lg">
                  <QRCodeSVG value={url} size={116} level="M" includeMargin={false} />
                </div>

                <div className="mt-2 font-mono text-[11px] font-bold text-slate-800 break-all">
                  {qr.token}
                </div>

                <button
                  type="button"
                  onClick={() => copyToken(qr)}
                  className="no-print mt-2 inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-700 transition"
                >
                  {copiedId === qr.qr_id ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" /> Copied URL
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy Link
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
