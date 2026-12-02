import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QrCode, Lock, CheckCircle2, Clock, Search } from 'lucide-react';
import { finalizeExpiredQrLock } from '../services/huntService.js';

export default function LiveTrackerGrid({ qrs }) {
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const finalizedRef = useRef(new Set());

  // Tick every second for live lock countdowns and expired-lock cleanup
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    qrs.forEach((qr) => {
      if (
        qr.status === 'LOCKED_IN_PROGRESS' &&
        qr.lock_expires_at &&
        nowMs >= qr.lock_expires_at &&
        !finalizedRef.current.has(`${qr.qr_id}:${qr.locked_at}`)
      ) {
        finalizedRef.current.add(`${qr.qr_id}:${qr.locked_at}`);
        finalizeExpiredQrLock(qr.qr_id).catch(() => {});
      }
    });
  }, [qrs, nowMs]);

  const counts = useMemo(() => {
    let available = 0;
    let locked = 0;
    let completed = 0;
    qrs.forEach((q) => {
      if (q.status === 'COMPLETED') completed += 1;
      else if (q.status === 'LOCKED_IN_PROGRESS') locked += 1;
      else available += 1;
    });
    return { available, locked, completed };
  }, [qrs]);

  const filteredQrs = useMemo(() => {
    const s = search.trim().toLowerCase();
    return qrs.filter((qr) => {
      if (filter !== 'ALL' && qr.status !== filter) return false;
      if (!s) return true;
      return (
        String(qr.qr_id || '').toLowerCase().includes(s) ||
        String(qr.locked_by_team_id || '').toLowerCase().includes(s) ||
        String(qr.locked_by_team_name || '').toLowerCase().includes(s) ||
        String(qr.claimed_by_team_id || '').toLowerCase().includes(s) ||
        String(qr.claimed_by_team_name || '').toLowerCase().includes(s)
      );
    });
  }, [qrs, filter, search]);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <QrCode className="h-5 w-5 text-emerald-400" />
            Live QR Code Tracker (01–50)
          </h2>
          <p className="text-xs text-slate-400">
            Real-time status of all 50 campus QR checkpoints
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-emerald-300">
            Available: {counts.available}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-amber-300">
            In Progress: {counts.locked}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 px-3 py-1 text-indigo-300">
            Completed: {counts.completed}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ALL', label: `All (${qrs.length})` },
            { id: 'AVAILABLE', label: `Available (${counts.available})` },
            { id: 'LOCKED_IN_PROGRESS', label: `In Progress (${counts.locked})` },
            { id: 'COMPLETED', label: `Completed (${counts.completed})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter QR or Team..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {qrs.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-800 rounded-xl">
          No QR codes initialized yet. Open the Organizer tab to initialize all 50 QR tokens.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5">
        {filteredQrs.map((qr) => {
          const isCompleted = qr.status === 'COMPLETED';
          const isLocked = qr.status === 'LOCKED_IN_PROGRESS';
          const secsLeft = isLocked && qr.lock_expires_at
            ? Math.max(0, Math.ceil((qr.lock_expires_at - nowMs) / 1000))
            : 0;

          return (
            <div
              key={qr.qr_id}
              className={`rounded-xl border p-2.5 flex flex-col justify-between min-h-[82px] transition ${
                isCompleted
                  ? 'border-indigo-500/40 bg-indigo-500/10'
                  : isLocked
                  ? 'border-amber-500/60 bg-amber-500/15'
                  : 'border-emerald-500/30 bg-emerald-500/5'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-extrabold text-white">{qr.qr_id}</span>
                {isCompleted ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                ) : isLocked ? (
                  <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                )}
              </div>

              {isCompleted ? (
                <div className="mt-1.5">
                  <div className="font-mono text-[11px] font-bold text-indigo-200 truncate">
                    {qr.claimed_by_team_id}
                  </div>
                  <div className="text-[10px] text-indigo-300/80 truncate">
                    {qr.claimed_by_team_name}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                    +{qr.total_points_awarded ?? 1}/10 pts
                  </div>
                </div>
              ) : isLocked ? (
                <div className="mt-1.5">
                  <div className="font-mono text-[11px] font-bold text-amber-200 truncate">
                    {qr.locked_by_team_id}
                  </div>
                  <div className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-300 mt-0.5">
                    <Clock className="h-3 w-3" /> {secsLeft}s
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-[11px] font-medium text-emerald-400/90">Available</div>
              )}
            </div>
          );
        })}
        </div>
      )}
    </div>
  );
}
