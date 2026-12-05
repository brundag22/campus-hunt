import { buildQrUrl } from '../utils/qrTokens.js';

// Backend API base URL (Node + Express + MySQL)
const API_BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:4000').replace(/\/$/, '');

// Frontend origin used to build absolute QR checkpoint links (?qr=TOKEN).
// QR codes must open the FRONTEND (React app), not the API backend.
// Defaults to window.location.origin when running in the browser.
const APP_ORIGIN =
  (import.meta.env.VITE_APP_ORIGIN ||
    (typeof window !== 'undefined' ? window.location.origin : ''))?.replace(/\/$/, '') || '';

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  const url = `${API_BASE}${path}`;
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url, opts);
  let data;
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    err.data = data;
    throw err;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------
export async function fetchTeams() {
  const { teams } = await request('/api/teams');
  return teams;
}

export async function importTeams({ teams, replaceAll = true, preserveScores = true }) {
  return request('/api/teams/import', {
    method: 'POST',
    body: { teams, replaceAll, preserveScores },
  });
}

// ---------------------------------------------------------------------------
// QR Codes
// ---------------------------------------------------------------------------
export async function fetchQrs() {
  const { qrs } = await request('/api/qrs');
  return qrs;
}

export async function initializeQrs({ preserveQuestions = true } = {}) {
  return request('/api/qrs/initialize', {
    method: 'POST',
    body: { preserveQuestions },
  });
}

export async function fetchQr(qrId) {
  const { qr } = await request(`/api/qrs/${qrId}`);
  return qr;
}

export async function finalizeQrLock(qrId) {
  return request(`/api/qrs/${qrId}/finalize`, { method: 'POST' });
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------
export async function importQuestions(questionsByQr) {
  return request('/api/questions/import', {
    method: 'POST',
    body: { questionsByQr },
  });
}

// ---------------------------------------------------------------------------
// Scan & answers
// ---------------------------------------------------------------------------
export async function scanAndLockQr({ teamId, rawInput }) {
  return request('/api/scan', {
    method: 'POST',
    body: { teamId, rawInput },
  });
}

export async function submitQrAnswers({ teamId, qrId, answers, timedOut }) {
  return request('/api/answers', {
    method: 'POST',
    body: { teamId, qrId, answers, timedOut },
  });
}

// ---------------------------------------------------------------------------
// Reset
// ---------------------------------------------------------------------------
export async function resetHuntProgress({ regenerateTokens = false } = {}) {
  return request('/api/qrs/reset', {
    method: 'POST',
    body: { regenerateTokens },
  });
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------
export async function fetchLeaderboard() {
  const { teams } = await request('/api/leaderboard');
  return teams;
}

// ---------------------------------------------------------------------------
// Scan activity (organizer audit)
// ---------------------------------------------------------------------------
export async function fetchScanActivity({ limit = 200 } = {}) {
  const { scanActivity } = await request(
    `/api/scan-activity?limit=${encodeURIComponent(limit)}`
  );
  return scanActivity;
}

// ---------------------------------------------------------------------------
// QR link helper — builds the unique, persistent checkpoint link ?qr=TOKEN.
// QR codes open the FRONTEND, so this uses APP_ORIGIN (window.location.origin
// by default), NOT the API backend.
// ---------------------------------------------------------------------------
export function buildQrLink(token) {
  return buildQrUrl(token, APP_ORIGIN || undefined);
}

export { API_BASE, APP_ORIGIN };

export default {
  fetchTeams,
  importTeams,
  fetchQrs,
  initializeQrs,
  fetchQr,
  finalizeQrLock,
  importQuestions,
  scanAndLockQr,
  submitQrAnswers,
  resetHuntProgress,
  fetchLeaderboard,
  fetchScanActivity,
  buildQrLink,
};
