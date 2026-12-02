import React, { useMemo, useState } from 'react';
import { Users, Search, CheckCircle2, RefreshCw, Trophy, QrCode, AlertCircle } from 'lucide-react';

export default function TeamSelector({
  teams,
  selectedTeam,
  onSelectTeam,
  onClearTeam,
  onGoToOrganizer,
  hideOrganizerButton = false,
  disableSwitch = false,
  promptText = 'Choose your registered Team ID from the CSV list to start scanning QR codes.',
}) {
  const [query, setQuery] = useState('');

  const filteredTeams = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...teams].sort((a, b) =>
      String(a.team_id || '').localeCompare(String(b.team_id || ''), undefined, { numeric: true })
    );
    if (!q) return sorted;
    return sorted.filter(
      (t) =>
        String(t.team_id || '').toLowerCase().includes(q) ||
        String(t.team_name || '').toLowerCase().includes(q) ||
        String(t.member_1 || '').toLowerCase().includes(q) ||
        String(t.member_2 || '').toLowerCase().includes(q)
    );
  }, [teams, query]);

  if (selectedTeam) {
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-4 shadow-lg shadow-emerald-950/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 font-mono font-bold text-sm border border-emerald-500/30">
              {selectedTeam.team_id}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-white text-base leading-tight">
                  {selectedTeam.team_name}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> Active Team
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {[selectedTeam.member_1, selectedTeam.member_2].filter(Boolean).join(' • ') ||
                  '2-Member Team'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-3 rounded-xl bg-slate-950/70 px-3 py-2 border border-slate-800">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1 justify-end">
                  <Trophy className="h-3 w-3 text-amber-400" /> Score
                </div>
                <div className="font-mono font-bold text-emerald-400 text-sm">
                  {selectedTeam.total_score || 0}{' '}
                  <span className="text-slate-500 font-normal text-xs">/ 500</span>
                </div>
              </div>
              <div className="h-6 w-px bg-slate-800" />
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1 justify-end">
                  <QrCode className="h-3 w-3 text-sky-400" /> QRs
                </div>
                <div className="font-mono font-bold text-sky-300 text-sm">
                  {selectedTeam.claimed_qr_count || 0}{' '}
                  <span className="text-slate-500 font-normal text-xs">/ 50</span>
                </div>
              </div>
            </div>

            {!disableSwitch && (
              <button
                type="button"
                onClick={onClearTeam}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
                title="Switch Team"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Switch
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Select Your Team (No Login Required)</h2>
            <p className="text-xs text-slate-400">
              {promptText}
            </p>
          </div>
        </div>
      </div>

      {teams.length === 0 ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">No teams loaded yet</p>
              <p className="text-xs text-amber-200/80 mt-0.5">
                {hideOrganizerButton
                  ? 'Please wait for the event coordinator to upload the registered teams list.'
                  : 'Ask an organizer to upload the Candidates CSV in the Organizer tab.'}
              </p>
            </div>
          </div>
          {!hideOrganizerButton && (
            <button
              type="button"
              onClick={onGoToOrganizer}
              className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition"
            >
              Open Organizer Setup
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by Team ID, Team Name, or Member name..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
            {filteredTeams.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No teams match "{query}".
              </p>
            ) : (
              filteredTeams.map((team) => (
                <button
                  key={team.team_id}
                  type="button"
                  onClick={() => onSelectTeam(team.team_id)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-left hover:border-emerald-500/50 hover:bg-slate-800/70 transition group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-xs font-bold text-emerald-400 group-hover:bg-emerald-500/20">
                      {team.team_id}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-white truncate">
                        {team.team_name}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {[team.member_1, team.member_2].filter(Boolean).join(' • ') ||
                          '2 Members'}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-xs font-semibold text-slate-300">
                      {team.total_score || 0} pts
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {team.claimed_qr_count || 0} QRs
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
