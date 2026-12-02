import React, { useEffect, useRef, useState } from 'react';
import { Clock, CheckCircle2, XCircle, Sparkles, Send, ArrowRight, ShieldCheck } from 'lucide-react';

function formatCountdown(ms) {
  const clamped = Math.max(0, Math.ceil(ms / 1000));
  const mins = String(Math.floor(clamped / 60)).padStart(2, '0');
  const secs = String(clamped % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function ActiveQuestionView({
  qr,
  team,
  submissionOutcome,
  isSubmitting,
  onSubmitAnswers,
  onBackToScanner,
  qrPlayerOnly = false,
}) {
  const [answers, setAnswers] = useState(['', '', '']);
  const [remainingMs, setRemainingMs] = useState(() =>
    qr?.lock_expires_at ? Math.max(0, qr.lock_expires_at - Date.now()) : 120000
  );

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const autoSubmittedRef = useRef(false);

  // Reset answers when switching to a different QR lock
  useEffect(() => {
    setAnswers(['', '', '']);
    autoSubmittedRef.current = false;
  }, [qr?.qr_id, qr?.locked_at]);

  // Live 02:00 countdown synchronized to lock_expires_at
  useEffect(() => {
    if (!qr || submissionOutcome || qr.status !== 'LOCKED_IN_PROGRESS') return;

    const tick = () => {
      const left = Math.max(0, (qr.lock_expires_at || 0) - Date.now());
      setRemainingMs(left);
      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        onSubmitAnswers(answersRef.current, true);
      }
    };

    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [qr?.qr_id, qr?.status, qr?.lock_expires_at, submissionOutcome, onSubmitAnswers]);

  if (!qr) return null;

  // Post-submission breakdown screen
  if (submissionOutcome) {
    const totalEarned = 1 + (submissionOutcome.questionPoints || 0);
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/95 p-5 shadow-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300 border border-emerald-500/30 mb-2">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {submissionOutcome.timedOut ? 'Time Expired — Auto-Submitted' : 'Checkpoint Completed'}
            </div>
            <h2 className="text-xl font-extrabold text-white">
              {qr.qr_id} Claimed by {team?.team_name}
            </h2>
          </div>

          <div className="rounded-2xl bg-slate-950 border border-emerald-500/30 px-4 py-2.5 text-center">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Earned Here</div>
            <div className="font-mono text-2xl font-black text-emerald-400">
              +{totalEarned} <span className="text-xs font-normal text-slate-500">/ 10 pts</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-xs text-slate-400">Scan Bonus</div>
            <div className="font-mono font-bold text-emerald-400 text-lg mt-0.5">+1 pt</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-xs text-slate-400">Questions Score</div>
            <div className="font-mono font-bold text-sky-400 text-lg mt-0.5">
              +{submissionOutcome.questionPoints || 0} / 9 pts
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {(submissionOutcome.results || []).map((res, idx) => (
            <div
              key={idx}
              className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                res.isCorrect
                  ? 'border-emerald-500/30 bg-emerald-500/5'
                  : 'border-rose-500/30 bg-rose-500/5'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {res.isCorrect ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-300">
                    Question {idx + 1} ({res.difficulty})
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    Your answer:{' '}
                    <span className="font-mono text-slate-200">
                      {res.userAnswer || '(blank)'}
                    </span>
                    {!res.isCorrect && (
                      <>
                        {' '}
                        • Correct:{' '}
                        <span className="font-mono text-emerald-300">{res.correctAnswer}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <span
                className={`font-mono text-xs font-bold shrink-0 px-2.5 py-1 rounded-lg ${
                  res.isCorrect
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                +{res.earned} pts
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          {qrPlayerOnly && (
            <p className="text-center text-xs text-slate-400">
              Answers recorded! Scan the next physical campus QR code with your phone camera, or tap below.
            </p>
          )}
          <button
            type="button"
            onClick={onBackToScanner}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 px-4 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition"
          >
            Scan Next QR Code <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const questions = (qr.questions || []).slice(0, 3);
  const isUrgent = remainingMs <= 20000;

  const setAnswerAt = (index, value) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    onSubmitAnswers(answers, false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-amber-500/40 bg-slate-900/95 p-5 shadow-xl space-y-5"
    >
      {/* Active Lock Header + Live 02:00 Timer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" /> +1 Scan Point Awarded
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Locked Exclusively
            </span>
          </div>
          <h2 className="text-xl font-extrabold text-white tracking-tight">
            {qr.qr_id} — Answer 3 Questions
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Max +9 question points (2 + 3 + 4). Submitting early locks in faster tie-breaker time!
          </p>
        </div>

        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 ${
            isUrgent
              ? 'border-rose-500 bg-rose-500/15 text-rose-300 animate-pulse'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
        >
          <Clock className="h-5 w-5" />
          <div>
            <div className="text-[10px] uppercase tracking-wider opacity-80">Time Left</div>
            <div className="font-mono text-2xl font-black leading-none">
              {formatCountdown(remainingMs)}
            </div>
          </div>
        </div>
      </div>

      {/* 3 Questions */}
      <div className="space-y-4">
        {questions.map((q, idx) => {
          const hasOptions = Boolean(q.option_a || q.option_b || q.option_c || q.option_d);
          const options = [
            { key: 'A', text: q.option_a },
            { key: 'B', text: q.option_b },
            { key: 'C', text: q.option_c },
            { key: 'D', text: q.option_d },
          ].filter((o) => Boolean(o.text));

          const badgeColor =
            idx === 0
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              : idx === 1
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              : 'bg-rose-500/15 text-rose-300 border-rose-500/30';

          return (
            <div
              key={idx}
              className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Question {idx + 1} of {questions.length}
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${badgeColor}`}>
                  {q.difficulty} • +{q.points} pts
                </span>
              </div>

              <p className="text-sm sm:text-base font-medium text-white leading-snug">
                {q.question_text}
              </p>

              {hasOptions ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {options.map((opt) => {
                    const selected = answers[idx] === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setAnswerAt(idx, opt.key)}
                        className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                          selected
                            ? 'border-emerald-500 bg-emerald-500/15 text-white ring-1 ring-emerald-500'
                            : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                            selected
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {opt.key}
                        </span>
                        <span className="leading-snug">{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  value={answers[idx]}
                  onChange={(e) => setAnswerAt(idx, e.target.value)}
                  placeholder="Type your answer (case-insensitive, trimmed)..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              )}
            </div>
          );
        })}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 px-5 text-sm font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 shadow-lg shadow-emerald-500/20 transition"
      >
        <Send className="h-4 w-4" />
        {isSubmitting ? 'Submitting & Grading...' : 'Submit Answers'}
      </button>
    </form>
  );
}
