import {
  fetchTeams,
  importTeams as apiImportTeams,
  fetchQrs,
  initializeQrs as apiInitializeQrs,
  importQuestions as apiImportQuestions,
  scanAndLockQr as apiScanAndLockQr,
  submitQrAnswers as apiSubmitQrAnswers,
  resetHuntProgress as apiResetHuntProgress,
  fetchLeaderboard,
  fetchScanActivity,
  finalizeQrLock as apiFinalizeQrLock,
  buildQrLink,
  API_BASE,
} from '../lib/api.js';

import {
  gradeQuestions,
  extractTokenFromScanInput,
  LOCK_DURATION_MS,
  TOTAL_QR_COUNT,
  MAX_SCORE,
  TOP_QUALIFIERS_COUNT,
  createInitialQrDocs,
} from '../utils/qrTokens.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
export { API_BASE, LOCK_DURATION_MS, TOTAL_QR_COUNT, MAX_SCORE, TOP_QUALIFIERS_COUNT };

const DEMO_MODE = (import.meta.env.VITE_DEMO_MODE || '').toLowerCase() === 'true';

const SESSION_TEAM_KEY = 'campus_hunt_selected_team_id_v1';
const LOCAL_TEAMS_KEY = 'campus_hunt_local_teams_v1';
const LOCAL_QRS_KEY = 'campus_hunt_local_qrs_v1';
const BROADCAST_CHANNEL_NAME = 'campus_hunt_round1_demo_sync_v1';

// ---------------------------------------------------------------------------
// Shared grading helper (supports MCQ A/B/C/D or option text, plus short text)
// ---------------------------------------------------------------------------
export function gradeQuestionsExport(questions, userAnswers = []) {
  return gradeQuestions(questions, userAnswers);
}
export { gradeQuestions };
export { extractTokenFromScanInput, buildQrLink };

// ---------------------------------------------------------------------------
// Demo mode (explicitly separated, opt-in via VITE_DEMO_MODE=true).
// Uses localStorage + BroadcastChannel so a single browser can test the full
// flow without a running MySQL server. Never touches the real database.
// ---------------------------------------------------------------------------
let demoListeners = new Set();
let demoBroadcastChannel = null;

function getDemoBroadcastChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!demoBroadcastChannel) {
    demoBroadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    demoBroadcastChannel.onmessage = () => emitDemoState();
  }
  return demoBroadcastChannel;
}

function readDemoTeams() {
  try {
    const raw = localStorage.getItem(LOCAL_TEAMS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
function writeDemoTeams(teams) {
  try { localStorage.setItem(LOCAL_TEAMS_KEY, JSON.stringify(teams)); } catch { /* ignore */ }
}
function readDemoQrs() {
  try {
    const raw = localStorage.getItem(LOCAL_QRS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === TOTAL_QR_COUNT) return parsed;
    }
  } catch { /* ignore */ }
  const initial = createInitialQrDocs();
  writeDemoQrs(initial);
  return initial;
}
function writeDemoQrs(qrs) {
  try { localStorage.setItem(LOCAL_QRS_KEY, JSON.stringify(qrs)); } catch { /* ignore */ }
}
function emitDemoState() {
  const teams = readDemoTeams();
  const qrs = readDemoQrs();
  demoListeners.forEach((cb) => cb({ teams, qrs }));
  getDemoBroadcastChannel()?.postMessage({ type: 'SYNC', ts: Date.now() });
}

// Demo implementations mirroring the original Firestore semantics.
export async function demoScanAndLockQr({ teamId, rawInput }) {
  const token = extractTokenFromScanInput(rawInput);
  if (!token) return { ok: false, code: 'EMPTY_INPUT', message: 'Please scan a QR code or enter its token.' };

  const qrs = readDemoQrs();
  const teams = readDemoTeams();
  const matchedQr = qrs.find((q) => String(q.token || '').trim().toUpperCase() === token.toUpperCase());
  if (!matchedQr) {
    return { ok: false, code: 'INVALID_QR', message: 'Unrecognized QR token.' };
  }
  const team = teams.find((t) => t.team_id === teamId);
  if (!team) return { ok: false, code: 'NOT_FOUND', message: 'Selected team record not found.' };

  const qrIndex = qrs.findIndex((q) => q.qr_id === matchedQr.qr_id);
  const teamIndex = teams.findIndex((t) => t.team_id === teamId);
  const now = Date.now();
  const qr = { ...qrs[qrIndex] };

  if (qr.status === 'COMPLETED') {
    return { ok: false, code: 'ALREADY_CLAIMED', message: `Already claimed by ${qr.claimed_by_team_name || qr.claimed_by_team_id}.`, qr };
  }

  if (qr.status === 'LOCKED_IN_PROGRESS') {
    if (qr.lock_expires_at && now >= qr.lock_expires_at) {
      const completedQr = {
        ...qr, status: 'COMPLETED', claimed_by_team_id: qr.locked_by_team_id,
        claimed_by_team_name: qr.locked_by_team_name, completed_at: qr.lock_expires_at,
        question_points_awarded: 0, total_points_awarded: 1,
      };
      qrs[qrIndex] = completedQr;
      if (teamIndex !== -1) {
        teams[teamIndex] = { ...teams[teamIndex], claimed_qr_count: (teams[teamIndex].claimed_qr_count || 0) + 1 };
      }
      writeDemoQrs(qrs); writeDemoTeams(teams); emitDemoState(true);
      return { ok: false, code: 'ALREADY_CLAIMED', message: `Already claimed by ${completedQr.claimed_by_team_name || completedQr.claimed_by_team_id}.`, qr: completedQr };
    }
    if (qr.locked_by_team_id === teamId) return { ok: true, resumed: true, qr };
    return { ok: false, code: 'LOCKED_BY_OTHER', message: 'Currently being attempted by another team.', qr };
  }

  const lockedQr = {
    ...qr, status: 'LOCKED_IN_PROGRESS', locked_by_team_id: teamId, locked_by_team_name: team.team_name,
    locked_at: now, lock_expires_at: now + LOCK_DURATION_MS, total_points_awarded: 1,
  };
  const updatedTeam = { ...team, total_score: (team.total_score || 0) + 1, last_scored_at: now };
  qrs[qrIndex] = lockedQr; teams[teamIndex] = updatedTeam;
  writeDemoQrs(qrs); writeDemoTeams(teams); emitDemoState(true);
  return { ok: true, resumed: false, qr: lockedQr };
}

export async function demoSubmitQrAnswers({ teamId, qrId, answers = [], timedOut = false }) {
  const qrs = readDemoQrs();
  const teams = readDemoTeams();
  const qrIndex = qrs.findIndex((q) => q.qr_id === qrId);
  const teamIndex = teams.findIndex((t) => t.team_id === teamId);
  if (qrIndex === -1 || teamIndex === -1) return { ok: false, message: 'QR code or team not found.' };

  const qr = { ...qrs[qrIndex] };
  const team = { ...teams[teamIndex] };
  const now = Date.now();

  if (qr.status === 'COMPLETED' && qr.claimed_by_team_id === teamId) {
    return { ok: true, alreadySubmitted: true, qr, questionPoints: qr.question_points_awarded || 0, results: qr.submission_results || [] };
  }
  if (qr.status !== 'LOCKED_IN_PROGRESS' || qr.locked_by_team_id !== teamId) {
    return { ok: false, message: 'This QR code is no longer locked by your team.' };
  }

  const hardExpired = qr.lock_expires_at && now > qr.lock_expires_at + 5000;
  const questions = qr.questions || [];
  const { questionPoints, results } = hardExpired
    ? { questionPoints: 0, results: gradeQuestions(questions, []).results }
    : gradeQuestions(questions, answers);

  const updatedQr = {
    ...qr, status: 'COMPLETED', claimed_by_team_id: teamId, claimed_by_team_name: team.team_name,
    completed_at: now, question_points_awarded: questionPoints, total_points_awarded: 1 + questionPoints,
    submission_results: results,
  };
  const updatedTeam = {
    ...team, total_score: (team.total_score || 0) + questionPoints,
    claimed_qr_count: (team.claimed_qr_count || 0) + 1,
    last_scored_at: questionPoints > 0 ? now : team.last_scored_at ?? now,
  };
  qrs[qrIndex] = updatedQr; teams[teamIndex] = updatedTeam;
  writeDemoQrs(qrs); writeDemoTeams(teams); emitDemoState(true);

  return { ok: true, timedOut: timedOut || hardExpired, qr: updatedQr, questionPoints, results };
}

export async function demoInitializeQrs({ preserveQuestions = true } = {}) {
  const existing = readDemoQrs();
  const byId = new Map(existing.map((q) => [q.qr_id, q]));
  const fresh = createInitialQrDocs();
  const next = fresh.map((q) => {
    const prev = byId.get(q.qr_id);
    if (preserveQuestions && prev?.questions?.length === 3) return { ...q, questions: prev.questions };
    return q;
  });
  writeDemoQrs(next);
  emitDemoState(true);
  return { count: next.length };
}

export async function demoImportTeams(teams, { replaceAll = true, preserveScores = true } = {}) {
  const existing = new Map(readDemoTeams().map((t) => [t.team_id, t]));
  const nextList = teams.map((t) => {
    const prev = existing.get(t.team_id);
    if (preserveScores && prev) {
      return { ...t, total_score: prev.total_score || 0, claimed_qr_count: prev.claimed_qr_count || 0, last_scored_at: prev.last_scored_at ?? null };
    }
    return t;
  });
  if (replaceAll) writeDemoTeams(nextList);
  else { nextList.forEach((t) => existing.set(t.team_id, t)); writeDemoTeams(Array.from(existing.values())); }
  emitDemoState(true);
  return { count: teams.length };
}

export async function demoImportQuestions(questionsByQr) {
  const qrs = readDemoQrs();
  const updated = qrs.map((q) => {
    if (questionsByQr[q.qr_id]) return { ...q, questions: questionsByQr[q.qr_id].slice(0, 3) };
    return q;
  });
  writeDemoQrs(updated);
  emitDemoState(true);
  return { updatedQrs: Object.keys(questionsByQr).length };
}

export async function demoResetHuntProgress({ regenerateTokens = false } = {}) {
  const qrs = readDemoQrs();
  const freshMap = new Map(createInitialQrDocs().map((q) => [q.qr_id, q]));
  const resetQrs = qrs.map((q) => {
    const f = freshMap.get(q.qr_id) || q;
    return { ...f, token: regenerateTokens ? f.token : q.token, questions: q.questions || f.questions };
  });
  const resetTeams = readDemoTeams().map((t) => ({ ...t, total_score: 0, claimed_qr_count: 0, last_scored_at: null }));
  writeDemoQrs(resetQrs); writeDemoTeams(resetTeams); emitDemoState(true);
  return;
}

export async function demoFetchTeams() { return readDemoTeams(); }
export async function demoFetchQrs() { return readDemoQrs(); }
export async function demoFetchLeaderboard() {
  const teams = readDemoTeams();
  return [...teams].sort((a, b) => {
    const sd = (b.total_score || 0) - (a.total_score || 0); if (sd) return sd;
    const at = typeof a.last_scored_at === 'number' ? a.last_scored_at : Number.POSITIVE_INFINITY;
    const bt = typeof b.last_scored_at === 'number' ? b.last_scored_at : Number.POSITIVE_INFINITY;
    if (at !== bt) return at - bt;
    return (b.claimed_qr_count || 0) - (a.claimed_qr_count || 0) || String(a.team_id || '').localeCompare(String(b.team_id || ''));
  });
}
export async function demoFetchScanActivity() { return []; } // demo has no persistent audit log
export async function demoFinalizeQrLock(qrId) {
  const qrs = readDemoQrs();
  const teams = readDemoTeams();
  const now = Date.now();
  const qrIndex = qrs.findIndex((q) => q.qr_id === qrId);
  if (qrIndex === -1) return { ok: false, message: 'QR code not found.' };
  const qr = qrs[qrIndex];
  if (qr.status !== 'LOCKED_IN_PROGRESS' || !qr.lock_expires_at || now < qr.lock_expires_at) {
    return { ok: false, message: 'Lock is not expired or not in progress.' };
  }
  const lockerId = qr.locked_by_team_id;
  const completedQr = {
    ...qr, status: 'COMPLETED', claimed_by_team_id: lockerId, claimed_by_team_name: qr.locked_by_team_name,
    completed_at: qr.lock_expires_at, question_points_awarded: 0, total_points_awarded: 1,
  };
  qrs[qrIndex] = completedQr;
  const lockerIdx = teams.findIndex((t) => t.team_id === lockerId);
  if (lockerIdx !== -1) {
    teams[lockerIdx] = { ...teams[lockerIdx], claimed_qr_count: (teams[lockerIdx].claimed_qr_count || 0) + 1 };
  }
  writeDemoQrs(qrs); writeDemoTeams(teams); emitDemoState(true);
  return { ok: true, qr: completedQr };
}

// ---------------------------------------------------------------------------
// Real-time subscription via Server-Sent Events (/api/events) or demo localStorage
// ---------------------------------------------------------------------------
export function subscribeToHuntData({ onTeams, onQrs, onModeChange, onError }) {
  if (DEMO_MODE) {
    onModeChange?.('demo');
    const listener = ({ teams, qrs }) => { onTeams(teams); onQrs(qrs); };
    demoListeners.add(listener);
    getDemoBroadcastChannel();
    const handleStorage = (e) => {
      if (e.key === LOCAL_TEAMS_KEY || e.key === LOCAL_QRS_KEY) emitDemoState(false);
    };
    window.addEventListener('storage', handleStorage);
    onTeams(readDemoTeams());
    onQrs(readDemoQrs());
    return () => {
      demoListeners.delete(listener);
      window.removeEventListener('storage', handleStorage);
    };
  }

  onModeChange?.('api');
  let eventSource = null;

  function connect() {
    try {
      eventSource = new EventSource(`${API_BASE}/api/events`);
    } catch (err) {
      onError?.(err?.message || 'Unable to open real-time event stream.');
      return;
    }

    eventSource.onopen = () => { /* connected */ };

    const handlers = {
      teams: (data) => {
        fetchTeams().then(onTeams).catch((err) => onError?.(err.message));
      },
      qrs: (data) => {
        fetchQrs().then(onQrs).catch((err) => onError?.(err.message));
      },
      scan: (data) => {
        // A QR scan/claim changed; refresh both teams and qrs.
        Promise.all([fetchTeams(), fetchQrs()])
          .then(([teams, qrs]) => { onTeams(teams); onQrs(qrs); })
          .catch((err) => onError?.(err.message));
      },
      leaderboard: (data) => {
        fetchTeams().then(onTeams).catch((err) => onError?.(err.message));
      },
    };

    eventSource.addEventListener('teams', (e) => { try { handlers.teams(JSON.parse(e.data)); } catch { /* ignore */ } });
    eventSource.addEventListener('qrs', (e) => { try { handlers.qrs(JSON.parse(e.data)); } catch { /* ignore */ } });
    eventSource.addEventListener('scan', (e) => { try { handlers.scan(JSON.parse(e.data)); } catch { /* ignore */ } });
    eventSource.addEventListener('leaderboard', (e) => { try { handlers.leaderboard(JSON.parse(e.data)); } catch { /* ignore */ } });

    eventSource.onerror = (err) => {
      // Reconnect after a short delay on transient errors.
      setTimeout(() => {
        if (eventSource && eventSource.readyState === EventSource.CONNECTING) return;
        connect();
      }, 3000);
    };
  }

  connect();

  // Initial load
  Promise.all([fetchTeams(), fetchQrs()])
    .then(([teams, qrs]) => { onTeams(teams); onQrs(qrs); })
    .catch((err) => onError?.(err.message || 'Failed to load initial data.'));

  return () => {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}

// ---------------------------------------------------------------------------
// API-backed public operations
// ---------------------------------------------------------------------------
export async function scanAndLockQr({ teamId, rawInput, knownQrs = [] }) {
  // `knownQrs` is accepted for signature compatibility with the original Firebase
  // implementation; token validity is now enforced server-side.
  if (DEMO_MODE) return demoScanAndLockQr({ teamId, rawInput });
  return apiScanAndLockQr({ teamId, rawInput });
}

export async function submitQrAnswers({ teamId, qrId, answers, timedOut }) {
  if (DEMO_MODE) return demoSubmitQrAnswers({ teamId, qrId, answers, timedOut });
  return apiSubmitQrAnswers({ teamId, qrId, answers, timedOut });
}

export async function initialize50QrCodes({ preserveQuestions = true } = {}) {
  if (DEMO_MODE) return demoInitializeQrs({ preserveQuestions });
  return apiInitializeQrs({ preserveQuestions });
}

export async function importTeamsToStore(teams, { replaceAll = true, preserveScores = true } = {}) {
  if (DEMO_MODE) return demoImportTeams(teams, { replaceAll, preserveScores });
  return apiImportTeams({ teams, replaceAll, preserveScores });
}

export async function importQuestionsToStore(questionsByQr) {
  if (DEMO_MODE) return demoImportQuestions(questionsByQr);
  return apiImportQuestions(questionsByQr);
}

export async function resetHuntProgress({ regenerateTokens = false } = {}) {
  if (DEMO_MODE) return demoResetHuntProgress({ regenerateTokens });
  return apiResetHuntProgress({ regenerateTokens });
}

export async function finalizeExpiredQrLock(qrId) {
  if (DEMO_MODE) return demoFinalizeQrLock(qrId);
  return apiFinalizeQrLock(qrId);
}

// Re-export convenience collection getters for the organizer/leaderboard.
export { fetchTeams, fetchQrs, fetchLeaderboard, fetchScanActivity };
