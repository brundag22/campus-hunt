import React, { useState } from 'react';
import { RotateCcw, Download, Database, AlertTriangle, CheckCircle2, Settings2 } from 'lucide-react';
import CsvImporterView from './CsvImporterView.jsx';
import QrPrintSheet from './QrPrintSheet.jsx';
import { exportLeaderboardCsv } from '../utils/csvHelpers.js';
import { initialize50QrCodes, resetHuntProgress } from '../services/huntService.js';

export default function OrganizerPanel({ teams, qrs, syncMode }) {
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const isApi = syncMode === 'api';

  const handleReset = async () => {
    setBusy(true);
    try {
      await resetHuntProgress({ regenerateTokens: false });
      setConfirmReset(false);
      setStatusMsg('All 50 QR statuses and team scores have been reset to 0.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateTokens = async () => {
    setBusy(true);
    try {
      await initialize50QrCodes({ preserveQuestions: true });
      setStatusMsg('Initialized / regenerated 50 unique QR tokens while keeping your uploaded questions.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mode & Export Controls */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                isApi
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
              }`}>
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Organizer Console ({isApi ? 'API (MySQL) Live' : 'Browser Demo Mode'})
              </h2>
              <p className="text-xs text-slate-400">
                {isApi
                  ? 'Connected to the Campus Hunt API (Node + Express + MySQL). All devices sync in real time via Server-Sent Events.'
                  : 'Running in local demo mode (localStorage). Start the API server and set VITE_API_BASE for multi-device sync.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={teams.length === 0}
              onClick={() => exportLeaderboardCsv(teams, { topOnly: true })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40 transition">
              <Download className="h-3.5 w-3.5" /> Export Top 20 CSV
            </button>

            <button
              type="button"
              disabled={teams.length === 0}
              onClick={() => exportLeaderboardCsv(teams, { topOnly: false })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40 transition">
              <Download className="h-3.5 w-3.5" /> Full Standings CSV
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition">
                <RotateCcw className="h-3.5 w-3.5" /> Reset QR &amp; Scores
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-1.5">
                <span className="text-xs font-semibold text-rose-200">Reset all progress?</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReset}
                  className="rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-400">
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700">
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {/* CSV Importers */}
      <div className="no-print">
        <CsvImporterView teamsCount={teams.length} qrs={qrs} />
      </div>

      {/* 50-QR Generator & Print Sheet */}
      <QrPrintSheet
        qrs={qrs}
        onRegenerateTokens={handleRegenerateTokens}
        isBusy={busy}
      />
    </div>
  );
}
