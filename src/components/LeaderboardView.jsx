import React, { useMemo, useState } from 'react';
import { Trophy, Download, Search, Award, Clock } from 'lucide-react';
import {
  exportLeaderboardCsv,
  formatTimestamp,
  sortLeaderboard,
} from '../utils/csvHelpers.js';
import { MAX_SCORE, TOP_QUALIFIERS_COUNT } from '../utils/qrTokens.js';

export default function LeaderboardView({ teams, selectedTeamId }) {
  const [search, setSearch] = useState('');

  const rankedTeams = useMemo(() => {
    const sorted = sortLeaderboard(teams);
    return sorted.map((team, idx) => ({
      ...team,
      rank: idx + 1,
    }));
  }, [teams]);

  const filteredTeams = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return rankedTeams;
    return rankedTeams.filter(
      (t) =>
        String(t.team_id || '').toLowerCase().includes(s) ||
        String(t.team_name || '').toLowerCase().includes(s) ||
        String(t.member_1 || '').toLowerCase().includes(s) ||
        String(t.member_2 || '').toLowerCase().includes(s)
    );
  }, [rankedTeams, search]);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            Live Leaderboard — Round 1
          </h2>
          <p className="text-xs text-slate-400">
            Top {TOP_QUALIFIERS_COUNT} qualify for Round 2 (Spin the Wheel Challenge) • Tie-breaker: earliest last points timestamp
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team..."
              className="w-44 sm:w-52 rounded-xl border border-slate-700 bg-slate-950 py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={teams.length === 0}
            onClick={() => exportLeaderboardCsv(teams, { topOnly: true })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40 transition"
          >
            <Download className="h-3.5 w-3.5" /> Export Top 20 CSV
          </button>
        </div>
      </div>

      {teams.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-800 rounded-xl">
          No teams imported yet. Upload the Candidates CSV in the Organizer tab.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3">Rank</th>
                <th className="py-2.5 px-3">Team</th>
                <th className="py-2.5 px-3 hidden sm:table-cell">Members</th>
                <th className="py-2.5 px-3 text-center">QRs</th>
                <th className="py-2.5 px-3 text-right">Last Points</th>
                <th className="py-2.5 px-3 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {filteredTeams.map((team) => {
                const isTop20 = team.rank <= TOP_QUALIFIERS_COUNT;
                const isCurrent = team.team_id === selectedTeamId;
                const showCutoffRow = !search.trim() && team.rank === TOP_QUALIFIERS_COUNT + 1;

                return (
                  <React.Fragment key={team.team_id}>
                    {showCutoffRow && (
                      <tr>
                        <td colSpan={6} className="py-1.5 px-3 bg-emerald-500/10 border-y border-emerald-500/30">
                          <div className="flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                            <Award className="h-3.5 w-3.5" />
                            Round 2 Qualification Cutoff (Top {TOP_QUALIFIERS_COUNT} Above)
                          </div>
                        </td>
                      </tr>
                    )}
                    <tr
                      className={`transition ${
                        isCurrent
                          ? 'bg-sky-500/10'
                          : isTop20
                          ? 'bg-emerald-500/[0.03] hover:bg-emerald-500/[0.07]'
                          : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-extrabold ${
                              team.rank === 1
                                ? 'bg-amber-400 text-slate-950'
                                : team.rank === 2
                                ? 'bg-slate-300 text-slate-950'
                                : team.rank === 3
                                ? 'bg-amber-700 text-white'
                                : isTop20
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {team.rank}
                          </span>
                          {isTop20 && (
                            <span className="hidden md:inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              Q
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded">
                            {team.team_id}
                          </span>
                          <span className="font-semibold text-white">{team.team_name}</span>
                          {isCurrent && (
                            <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 sm:hidden mt-0.5">
                          {[team.member_1, team.member_2].filter(Boolean).join(' • ')}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-xs text-slate-400 hidden sm:table-cell">
                        {[team.member_1, team.member_2].filter(Boolean).join(' • ') || '—'}
                      </td>

                      <td className="py-2.5 px-3 text-center font-mono text-xs text-slate-300">
                        {team.claimed_qr_count || 0}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-400 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-500" />
                          {formatTimestamp(team.last_scored_at)}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className="font-mono text-base font-extrabold text-emerald-400">
                          {team.total_score || 0}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono"> /{MAX_SCORE}</span>
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
