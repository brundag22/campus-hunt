import React, { useState } from 'react';
import { Upload, Download, Users, FileSpreadsheet, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  downloadCandidatesTemplate,
  downloadQuestionsTemplate,
  parseCandidatesCsv,
  parseQuestionsCsv,
} from '../utils/csvHelpers.js';
import { importQuestionsToStore, importTeamsToStore } from '../services/huntService.js';

export default function CsvImporterView({ teamsCount, qrs }) {
  const [teamPreview, setTeamPreview] = useState(null);
  const [questionPreview, setQuestionPreview] = useState(null);
  const [busyTeams, setBusyTeams] = useState(false);
  const [busyQuestions, setBusyQuestions] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleCandidatesFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    const parsed = await parseCandidatesCsv(file);
    setTeamPreview({ ...parsed, fileName: file.name });
    e.target.value = '';
  };

  const handleQuestionsFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    const parsed = await parseQuestionsCsv(file);
    setQuestionPreview({ ...parsed, fileName: file.name });
    e.target.value = '';
  };

  const commitTeams = async () => {
    if (!teamPreview?.teams?.length) return;
    setBusyTeams(true);
    try {
      const res = await importTeamsToStore(teamPreview.teams, { replaceAll: true });
      setFeedback({
        type: 'success',
        message: `Imported ${res.count} registered teams from ${teamPreview.fileName}.`,
      });
      setTeamPreview(null);
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to import teams.' });
    } finally {
      setBusyTeams(false);
    }
  };

  const commitQuestions = async () => {
    if (!questionPreview?.questionsByQr) return;
    setBusyQuestions(true);
    try {
      const res = await importQuestionsToStore(questionPreview.questionsByQr);
      setFeedback({
        type: 'success',
        message: `Imported questions for ${res.updatedQrs} QR codes from ${questionPreview.fileName}.`,
      });
      setQuestionPreview(null);
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to import questions.' });
    } finally {
      setBusyQuestions(false);
    }
  };

  const loadedQuestionQrs = qrs.filter((q) => (q.questions || []).length === 3).length;

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-sm flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Candidates CSV Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-white text-sm">1. Candidates / Teams CSV</h3>
                <p className="text-xs text-slate-400">
                  Columns: <span className="font-mono">Team_ID, Team_Name, Member_1, Member_2</span>
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-mono text-slate-300">
              {teamsCount} loaded
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 transition">
              <Upload className="h-3.5 w-3.5" />
              Upload Candidates CSV
              <input type="file" accept=".csv,text/csv" onChange={handleCandidatesFile} className="hidden" />
            </label>

            <button
              type="button"
              onClick={downloadCandidatesTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <Download className="h-3.5 w-3.5" /> Sample CSV (25 Teams)
            </button>
          </div>

          {teamPreview && (
            <div className="rounded-xl border border-slate-700 bg-slate-950/80 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between font-semibold text-white">
                <span>Preview: {teamPreview.fileName}</span>
                <span className="text-sky-400">{teamPreview.teams.length} valid teams</span>
              </div>

              {teamPreview.errors.map((err, i) => (
                <p key={i} className="text-rose-300">
                  Error: {err}
                </p>
              ))}
              {teamPreview.warnings.slice(0, 4).map((w, i) => (
                <p key={i} className="text-amber-300">
                  Warning: {w}
                </p>
              ))}

              {teamPreview.teams.length > 0 && teamPreview.errors.length === 0 && (
                <button
                  type="button"
                  disabled={busyTeams}
                  onClick={commitTeams}
                  className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition"
                >
                  {busyTeams
                    ? 'Syncing Teams to Database...'
                    : `Confirm & Load ${teamPreview.teams.length} Teams`}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Questions CSV Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-white text-sm">2. Questions CSV (3 per QR)</h3>
                <p className="text-xs text-slate-400">
                  Columns: <span className="font-mono">QR_Number, Difficulty, Question_Text, Option_A..D, Correct_Answer</span>
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-mono text-slate-300">
              {loadedQuestionQrs}/50 ready
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition">
              <Upload className="h-3.5 w-3.5" />
              Upload Questions CSV
              <input type="file" accept=".csv,text/csv" onChange={handleQuestionsFile} className="hidden" />
            </label>

            <button
              type="button"
              onClick={downloadQuestionsTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <Download className="h-3.5 w-3.5" /> Sample CSV (50 QRs × 3)
            </button>
          </div>

          {questionPreview && (
            <div className="rounded-xl border border-slate-700 bg-slate-950/80 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between font-semibold text-white">
                <span>Preview: {questionPreview.fileName}</span>
                <span className="text-amber-400">
                  {questionPreview.totalQuestions} questions ({Object.keys(questionPreview.questionsByQr).length} QRs)
                </span>
              </div>

              {questionPreview.errors.map((err, i) => (
                <p key={i} className="text-rose-300">
                  Error: {err}
                </p>
              ))}
              {questionPreview.warnings.slice(0, 4).map((w, i) => (
                <p key={i} className="text-amber-300">
                  Warning: {w}
                </p>
              ))}

              {questionPreview.totalQuestions > 0 && questionPreview.errors.length === 0 && (
                <button
                  type="button"
                  disabled={busyQuestions}
                  onClick={commitQuestions}
                  className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition"
                >
                  {busyQuestions
                    ? 'Syncing Questions to Database...'
                    : `Confirm & Import ${questionPreview.totalQuestions} Questions`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
