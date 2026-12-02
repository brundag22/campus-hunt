import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { getFirestoreInstance } from '../lib/firebase.js';
import {
  createInitialQrDocs,
  extractTokenFromScanInput,
  LOCK_DURATION_MS,
  TOTAL_QR_COUNT,
} from '../utils/qrTokens.js';

const LOCAL_TEAMS_KEY = 'campus_hunt_local_teams_v1';
const LOCAL_QRS_KEY = 'campus_hunt_local_qrs_v1';
const BROADCAST_CHANNEL_NAME = 'campus_hunt_round1_sync_v1';

// Shared grading helper (supports MCQ A/B/C/D or option text, plus trimmed case-insensitive short text)
export function gradeQuestions(questions, userAnswers = []) {
  let questionPoints = 0;
  const results = (questions || []).map((q, idx) => {
    const rawUser = String(userAnswers[idx] ?? '').trim();
    const normUser = rawUser.toLowerCase();
    const rawCorrect = String(q.correct_answer ?? '').trim();
    const normCorrect = rawCorrect.toLowerCase();

    const hasOptions = Boolean(q.option_a || q.option_b || q.option_c || q.option_d);
    let isCorrect = false;

    if (normUser) {
      if (hasOptions) {
        const optionMap = {
          a: String(q.option_a ?? '').trim().toLowerCase(),
          b: String(q.option_b ?? '').trim().toLowerCase(),
          c: String(q.option_c ?? '').trim().toLowerCase(),
          d: String(q.option_d ?? '').trim().toLowerCase(),
        };

        if (normUser === normCorrect) {
          isCorrect = true;
        } else if (['a', 'b', 'c', 'd'].includes(normCorrect) && optionMap[normCorrect]) {
          // User might pass option letter or option text
          isCorrect = normUser === optionMap[normCorrect];
        } else {
          // Correct_Answer might be full option text while user submitted letter A/B/C/D
          isCorrect = Boolean(optionMap[normUser] && optionMap[normUser] === normCorrect);
        }
      } else {
        isCorrect = normUser === normCorrect;
      }
    }

    const pts = Number(q.points) || (idx === 0 ? 2 : idx === 1 ? 3 : 4);
    const earned = isCorrect ? pts : 0;
    questionPoints += earned;

    return {
      index: idx,
      difficulty: q.difficulty,
      points: pts,
      userAnswer: rawUser,
      correctAnswer: rawCorrect,
      isCorrect,
      earned,
    };
  });

  return { questionPoints, results };
}

// ============================================================================
// LOCAL DEMO FALLBACK STORE (used automatically when Firebase .env isn't set)
// ============================================================================
const localListeners = new Set();
let broadcastChannel = null;

function getBroadcastChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    broadcastChannel.onmessage = () => {
      emitLocalState();
    };
  }
  return broadcastChannel;
}

function readLocalTeams() {
  try {
    const raw = localStorage.getItem(LOCAL_TEAMS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalTeams(teams) {
  localStorage.setItem(LOCAL_TEAMS_KEY, JSON.stringify(teams));
}

function readLocalQrs() {
  try {
    const raw = localStorage.getItem(LOCAL_QRS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === TOTAL_QR_COUNT) {
        return parsed;
      }
    }
  } catch {
    // Ignore parse error
  }
  const initial = createInitialQrDocs();
  localStorage.setItem(LOCAL_QRS_KEY, JSON.stringify(initial));
  return initial;
}

function writeLocalQrs(qrs) {
  localStorage.setItem(LOCAL_QRS_KEY, JSON.stringify(qrs));
}

function emitLocalState(notifyOthers = false) {
  const teams = readLocalTeams();
  const qrs = readLocalQrs();
  localListeners.forEach((cb) => cb({ teams, qrs }));
  if (notifyOthers) {
    getBroadcastChannel()?.postMessage({ type: 'SYNC', ts: Date.now() });
  }
}

// ============================================================================
// PUBLIC REAL-TIME SUBSCRIPTION
// ============================================================================
export function subscribeToHuntData({ onTeams, onQrs, onModeChange, onError }) {
  const db = getFirestoreInstance();

  if (!db) {
    onModeChange?.('local');
    const listener = ({ teams, qrs }) => {
      onTeams(teams);
      onQrs(qrs);
    };
    localListeners.add(listener);
    getBroadcastChannel();

    const handleStorage = (e) => {
      if (e.key === LOCAL_TEAMS_KEY || e.key === LOCAL_QRS_KEY) {
        emitLocalState(false);
      }
    };
    window.addEventListener('storage', handleStorage);

    // Initial emit
    onTeams(readLocalTeams());
    onQrs(readLocalQrs());

    return () => {
      localListeners.delete(listener);
      window.removeEventListener('storage', handleStorage);
    };
  }

  onModeChange?.('firestore');

  const unsubTeams = onSnapshot(
    collection(db, 'teams'),
    (snap) => {
      const teams = snap.docs.map((d) => ({ team_id: d.id, ...d.data() }));
      onTeams(teams);
    },
    (err) => {
      console.error('Firestore teams listener error:', err);
      onError?.(err.message || 'Failed to listen to teams collection.');
    }
  );

  const unsubQrs = onSnapshot(
    collection(db, 'qr_codes'),
    (snap) => {
      const qrs = snap.docs
        .map((d) => ({ qr_id: d.id, ...d.data() }))
        .sort((a, b) => (a.qr_number || 0) - (b.qr_number || 0));
      onQrs(qrs);
    },
    (err) => {
      console.error('Firestore qr_codes listener error:', err);
      onError?.(err.message || 'Failed to listen to qr_codes collection.');
    }
  );

  return () => {
    unsubTeams();
    unsubQrs();
  };
}

// ============================================================================
// ORGANIZER INITIALIZATION & CSV IMPORTS
// ============================================================================
export async function initialize50QrCodes({ preserveQuestions = true } = {}) {
  const db = getFirestoreInstance();
  const freshQrs = createInitialQrDocs();

  if (!db) {
    const existing = readLocalQrs();
    const byId = new Map(existing.map((q) => [q.qr_id, q]));
    const next = freshQrs.map((q) => {
      const prev = byId.get(q.qr_id);
      if (preserveQuestions && prev?.questions?.length === 3) {
        return { ...q, questions: prev.questions };
      }
      return q;
    });
    writeLocalQrs(next);
    emitLocalState(true);
    return { count: next.length };
  }

  let existingQuestionsMap = new Map();
  if (preserveQuestions) {
    const existingSnap = await getDocs(collection(db, 'qr_codes'));
    existingSnap.forEach((d) => {
      const data = d.data();
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        existingQuestionsMap.set(d.id, data.questions);
      }
    });
  }

  const batch = writeBatch(db);
  freshQrs.forEach((q) => {
    const questions = existingQuestionsMap.get(q.qr_id) || q.questions;
    batch.set(doc(db, 'qr_codes', q.qr_id), { ...q, questions });
  });
  await batch.commit();
  return { count: freshQrs.length };
}

export async function importTeamsToStore(teams, { replaceAll = true, preserveScores = true } = {}) {
  const db = getFirestoreInstance();

  if (!db) {
    const existing = new Map(readLocalTeams().map((t) => [t.team_id, t]));
    const nextList = teams.map((t) => {
      const prev = existing.get(t.team_id);
      if (preserveScores && prev) {
        return {
          ...t,
          total_score: prev.total_score || 0,
          claimed_qr_count: prev.claimed_qr_count || 0,
          last_scored_at: prev.last_scored_at ?? null,
        };
      }
      return t;
    });

    if (replaceAll) {
      writeLocalTeams(nextList);
    } else {
      nextList.forEach((t) => existing.set(t.team_id, t));
      writeLocalTeams(Array.from(existing.values()));
    }
    emitLocalState(true);
    return { count: teams.length };
  }

  const existingSnap = await getDocs(collection(db, 'teams'));
  const existingMap = new Map(existingSnap.docs.map((d) => [d.id, d.data()]));

  if (replaceAll) {
    const incomingIds = new Set(teams.map((t) => t.team_id));
    const toDelete = Array.from(existingMap.keys()).filter((id) => !incomingIds.has(id));
    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = writeBatch(db);
      toDelete.slice(i, i + 400).forEach((id) => batch.delete(doc(db, 'teams', id)));
      await batch.commit();
    }
  }

  for (let i = 0; i < teams.length; i += 400) {
    const batch = writeBatch(db);
    teams.slice(i, i + 400).forEach((team) => {
      const prev = existingMap.get(team.team_id);
      const payload =
        preserveScores && prev
          ? {
              ...team,
              total_score: prev.total_score || 0,
              claimed_qr_count: prev.claimed_qr_count || 0,
              last_scored_at: prev.last_scored_at ?? null,
            }
          : team;
      batch.set(doc(db, 'teams', team.team_id), payload);
    });
    await batch.commit();
  }

  return { count: teams.length };
}

export async function importQuestionsToStore(questionsByQr) {
  const db = getFirestoreInstance();

  if (!db) {
    const qrs = readLocalQrs();
    const updated = qrs.map((q) => {
      if (questionsByQr[q.qr_id]) {
        return { ...q, questions: questionsByQr[q.qr_id].slice(0, 3) };
      }
      return q;
    });
    writeLocalQrs(updated);
    emitLocalState(true);
    return { updatedQrs: Object.keys(questionsByQr).length };
  }

  const existingSnap = await getDocs(collection(db, 'qr_codes'));
  const existingMap = new Map(existingSnap.docs.map((d) => [d.id, d.data()]));
  const defaults = createInitialQrDocs();

  const batch = writeBatch(db);
  defaults.forEach((def) => {
    const current = existingMap.get(def.qr_id) || def;
    const rawQuestions = questionsByQr[def.qr_id] || current.questions || def.questions;
    const nextQuestions = rawQuestions.slice(0, 3);
    batch.set(doc(db, 'qr_codes', def.qr_id), {
      ...def,
      ...current,
      questions: nextQuestions,
    });
  });

  await batch.commit();
  return { updatedQrs: Object.keys(questionsByQr).length };
}

export async function resetHuntProgress({ regenerateTokens = false } = {}) {
  const db = getFirestoreInstance();
  const fresh = createInitialQrDocs();

  if (!db) {
    const qrs = readLocalQrs();
    const byId = new Map(fresh.map((q) => [q.qr_id, q]));
    const resetQrs = qrs.map((q) => {
      const f = byId.get(q.qr_id) || q;
      return {
        ...f,
        token: regenerateTokens ? f.token : q.token,
        questions: q.questions || f.questions,
      };
    });
    const resetTeams = readLocalTeams().map((t) => ({
      ...t,
      total_score: 0,
      claimed_qr_count: 0,
      last_scored_at: null,
    }));
    writeLocalQrs(resetQrs);
    writeLocalTeams(resetTeams);
    emitLocalState(true);
    return;
  }

  const [qrSnap, teamSnap] = await Promise.all([
    getDocs(collection(db, 'qr_codes')),
    getDocs(collection(db, 'teams')),
  ]);

  const byId = new Map(fresh.map((q) => [q.qr_id, q]));
  const batch = writeBatch(db);

  if (qrSnap.empty) {
    fresh.forEach((q) => batch.set(doc(db, 'qr_codes', q.qr_id), q));
  } else {
    qrSnap.docs.forEach((d) => {
      const prev = d.data();
      const f = byId.get(d.id);
      if (!f) return;
      batch.set(doc(db, 'qr_codes', d.id), {
        ...f,
        token: regenerateTokens ? f.token : prev.token || f.token,
        questions: prev.questions || f.questions,
      });
    });
  }

  teamSnap.docs.forEach((d) => {
    batch.update(doc(db, 'teams', d.id), {
      total_score: 0,
      claimed_qr_count: 0,
      last_scored_at: null,
    });
  });

  await batch.commit();
}

// ============================================================================
// ATOMIC QR SCAN & EXCLUSIVE LOCK (+1 SCAN POINT)
// ============================================================================
export async function scanAndLockQr({ teamId, rawInput, knownQrs = [] }) {
  const token = extractTokenFromScanInput(rawInput);
  if (!token) {
    return { ok: false, code: 'EMPTY_INPUT', message: 'Please scan a QR code or enter its token.' };
  }

  const matchedQr = knownQrs.find(
    (q) => String(q.token || '').trim().toUpperCase() === token.toUpperCase()
  );

  if (!matchedQr) {
    return {
      ok: false,
      code: 'INVALID_QR',
      message: 'Unrecognized QR token. Please scan an official Campus Hunt QR code.',
    };
  }

  const db = getFirestoreInstance();
  const now = Date.now();

  if (!db) {
    const qrs = readLocalQrs();
    const teams = readLocalTeams();
    const qrIndex = qrs.findIndex((q) => q.qr_id === matchedQr.qr_id);
    const teamIndex = teams.findIndex((t) => t.team_id === teamId);

    if (qrIndex === -1 || teamIndex === -1) {
      return { ok: false, code: 'NOT_FOUND', message: 'Selected team or QR code was not found.' };
    }

    const qr = { ...qrs[qrIndex] };
    const team = { ...teams[teamIndex] };

    if (qr.status === 'COMPLETED') {
      return {
        ok: false,
        code: 'ALREADY_CLAIMED',
        message: `Already claimed by ${qr.claimed_by_team_name || qr.claimed_by_team_id}.`,
        qr,
      };
    }

    if (qr.status === 'LOCKED_IN_PROGRESS') {
      if (qr.lock_expires_at && now >= qr.lock_expires_at) {
        // Timer expired -> finalize lock for original locking team
        const lockerIdx = teams.findIndex((t) => t.team_id === qr.locked_by_team_id);
        const completedQr = {
          ...qr,
          status: 'COMPLETED',
          claimed_by_team_id: qr.locked_by_team_id,
          claimed_by_team_name: qr.locked_by_team_name,
          completed_at: qr.lock_expires_at,
          question_points_awarded: 0,
          total_points_awarded: 1,
        };
        qrs[qrIndex] = completedQr;
        if (lockerIdx !== -1) {
          teams[lockerIdx] = {
            ...teams[lockerIdx],
            claimed_qr_count: (teams[lockerIdx].claimed_qr_count || 0) + 1,
          };
        }
        writeLocalQrs(qrs);
        writeLocalTeams(teams);
        emitLocalState(true);
        return {
          ok: false,
          code: 'ALREADY_CLAIMED',
          message: `Already claimed by ${completedQr.claimed_by_team_name || completedQr.claimed_by_team_id}.`,
          qr: completedQr,
        };
      }

      if (qr.locked_by_team_id === teamId) {
        return { ok: true, resumed: true, qr };
      }

      return {
        ok: false,
        code: 'LOCKED_BY_OTHER',
        message: 'Currently being attempted by another team.',
        qr,
      };
    }

    // AVAILABLE -> Atomic Lock & +1 Scan Point
    const lockedQr = {
      ...qr,
      status: 'LOCKED_IN_PROGRESS',
      locked_by_team_id: teamId,
      locked_by_team_name: team.team_name,
      locked_at: now,
      lock_expires_at: now + LOCK_DURATION_MS,
      total_points_awarded: 1,
    };
    const updatedTeam = {
      ...team,
      total_score: (team.total_score || 0) + 1,
      last_scored_at: now,
    };

    qrs[qrIndex] = lockedQr;
    teams[teamIndex] = updatedTeam;
    writeLocalQrs(qrs);
    writeLocalTeams(teams);
    emitLocalState(true);

    return { ok: true, resumed: false, qr: lockedQr };
  }

  // FIRESTORE ATOMIC TRANSACTION
  const qrRef = doc(db, 'qr_codes', matchedQr.qr_id);
  const teamRef = doc(db, 'teams', teamId);

  return runTransaction(db, async (tx) => {
    const [qrSnap, teamSnap] = await Promise.all([tx.get(qrRef), tx.get(teamRef)]);
    if (!qrSnap.exists()) {
      return { ok: false, code: 'NOT_FOUND', message: 'QR code record missing in Firestore.' };
    }
    if (!teamSnap.exists()) {
      return { ok: false, code: 'NOT_FOUND', message: 'Selected team record missing in Firestore.' };
    }

    const qr = { qr_id: qrSnap.id, ...qrSnap.data() };
    const team = { team_id: teamSnap.id, ...teamSnap.data() };
    const txNow = Date.now();

    if (qr.status === 'COMPLETED') {
      return {
        ok: false,
        code: 'ALREADY_CLAIMED',
        message: `Already claimed by ${qr.claimed_by_team_name || qr.claimed_by_team_id}.`,
        qr,
      };
    }

    if (qr.status === 'LOCKED_IN_PROGRESS') {
      if (qr.lock_expires_at && txNow >= qr.lock_expires_at) {
        // Lock timer expired -> finalize as COMPLETED for the locking team
        const lockerId = qr.locked_by_team_id;
        const lockerRef = lockerId === teamId ? teamRef : doc(db, 'teams', lockerId);
        const lockerSnap = lockerId === teamId ? teamSnap : await tx.get(lockerRef);

        const completedData = {
          status: 'COMPLETED',
          claimed_by_team_id: lockerId,
          claimed_by_team_name: qr.locked_by_team_name,
          completed_at: qr.lock_expires_at,
          question_points_awarded: 0,
          total_points_awarded: 1,
        };
        tx.update(qrRef, completedData);
        if (lockerSnap.exists()) {
          tx.update(lockerRef, {
            claimed_qr_count: (lockerSnap.data().claimed_qr_count || 0) + 1,
          });
        }
        return {
          ok: false,
          code: 'ALREADY_CLAIMED',
          message: `Already claimed by ${qr.locked_by_team_name || lockerId}.`,
          qr: { ...qr, ...completedData },
        };
      }

      if (qr.locked_by_team_id === teamId) {
        return { ok: true, resumed: true, qr };
      }

      return {
        ok: false,
        code: 'LOCKED_BY_OTHER',
        message: 'Currently being attempted by another team.',
        qr,
      };
    }

    // AVAILABLE -> Exclusive lock + immediate +1 Scan Point
    const lockUpdate = {
      status: 'LOCKED_IN_PROGRESS',
      locked_by_team_id: teamId,
      locked_by_team_name: team.team_name,
      locked_at: txNow,
      lock_expires_at: txNow + LOCK_DURATION_MS,
      total_points_awarded: 1,
    };

    tx.update(qrRef, lockUpdate);
    tx.update(teamRef, {
      total_score: (team.total_score || 0) + 1,
      last_scored_at: txNow,
    });

    return { ok: true, resumed: false, qr: { ...qr, ...lockUpdate } };
  });
}

// ============================================================================
// ATOMIC ANSWER SUBMISSION & AUTO-GRADING (+9 PTS MAX)
// ============================================================================
export async function submitQrAnswers({ teamId, qrId, answers = [], timedOut = false }) {
  const db = getFirestoreInstance();
  const now = Date.now();

  if (!db) {
    const qrs = readLocalQrs();
    const teams = readLocalTeams();
    const qrIndex = qrs.findIndex((q) => q.qr_id === qrId);
    const teamIndex = teams.findIndex((t) => t.team_id === teamId);

    if (qrIndex === -1 || teamIndex === -1) {
      return { ok: false, message: 'QR code or team not found.' };
    }

    const qr = { ...qrs[qrIndex] };
    const team = { ...teams[teamIndex] };

    if (qr.status === 'COMPLETED' && qr.claimed_by_team_id === teamId) {
      return {
        ok: true,
        alreadySubmitted: true,
        qr,
        questionPoints: qr.question_points_awarded || 0,
        results: qr.submission_results || [],
      };
    }

    if (qr.status !== 'LOCKED_IN_PROGRESS' || qr.locked_by_team_id !== teamId) {
      return { ok: false, message: 'This QR code is no longer locked by your team.' };
    }

    // Reject late manual attempts well past timer expiry (allow 5s network/auto-submit grace)
    const hardExpired = qr.lock_expires_at && now > qr.lock_expires_at + 5000;
    const { questionPoints, results } = hardExpired
      ? { questionPoints: 0, results: gradeQuestions(qr.questions, []).results }
      : gradeQuestions(qr.questions, answers);

    const updatedQr = {
      ...qr,
      status: 'COMPLETED',
      claimed_by_team_id: teamId,
      claimed_by_team_name: team.team_name,
      completed_at: now,
      question_points_awarded: questionPoints,
      total_points_awarded: 1 + questionPoints,
      submission_results: results,
    };

    const updatedTeam = {
      ...team,
      total_score: (team.total_score || 0) + questionPoints,
      claimed_qr_count: (team.claimed_qr_count || 0) + 1,
      last_scored_at: questionPoints > 0 ? now : team.last_scored_at ?? now,
    };

    qrs[qrIndex] = updatedQr;
    teams[teamIndex] = updatedTeam;
    writeLocalQrs(qrs);
    writeLocalTeams(teams);
    emitLocalState(true);

    return {
      ok: true,
      timedOut: timedOut || hardExpired,
      qr: updatedQr,
      questionPoints,
      results,
    };
  }

  const qrRef = doc(db, 'qr_codes', qrId);
  const teamRef = doc(db, 'teams', teamId);

  return runTransaction(db, async (tx) => {
    const [qrSnap, teamSnap] = await Promise.all([tx.get(qrRef), tx.get(teamRef)]);
    if (!qrSnap.exists() || !teamSnap.exists()) {
      return { ok: false, message: 'QR code or team not found in Firestore.' };
    }

    const qr = { qr_id: qrSnap.id, ...qrSnap.data() };
    const team = { team_id: teamSnap.id, ...teamSnap.data() };
    const txNow = Date.now();

    if (qr.status === 'COMPLETED' && qr.claimed_by_team_id === teamId) {
      return {
        ok: true,
        alreadySubmitted: true,
        qr,
        questionPoints: qr.question_points_awarded || 0,
        results: qr.submission_results || [],
      };
    }

    if (qr.status !== 'LOCKED_IN_PROGRESS' || qr.locked_by_team_id !== teamId) {
      return { ok: false, message: 'This QR code is no longer locked by your team.' };
    }

    const hardExpired = qr.lock_expires_at && txNow > qr.lock_expires_at + 5000;
    const { questionPoints, results } = hardExpired
      ? { questionPoints: 0, results: gradeQuestions(qr.questions, []).results }
      : gradeQuestions(qr.questions, answers);

    const qrUpdate = {
      status: 'COMPLETED',
      claimed_by_team_id: teamId,
      claimed_by_team_name: team.team_name,
      completed_at: txNow,
      question_points_awarded: questionPoints,
      total_points_awarded: 1 + questionPoints,
      submission_results: results,
    };

    tx.update(qrRef, qrUpdate);
    tx.update(teamRef, {
      total_score: (team.total_score || 0) + questionPoints,
      claimed_qr_count: (team.claimed_qr_count || 0) + 1,
      last_scored_at: questionPoints > 0 ? txNow : team.last_scored_at ?? txNow,
    });

    return {
      ok: true,
      timedOut: timedOut || hardExpired,
      qr: { ...qr, ...qrUpdate },
      questionPoints,
      results,
    };
  });
}

// ============================================================================
// EXPIRED LOCK FINALIZER (keeps Live Tracker accurate even if locking tab closed)
// ============================================================================
export async function finalizeExpiredQrLock(qrId) {
  const db = getFirestoreInstance();
  const now = Date.now();

  if (!db) {
    const qrs = readLocalQrs();
    const teams = readLocalTeams();
    const qrIndex = qrs.findIndex((q) => q.qr_id === qrId);
    if (qrIndex === -1) return;
    const qr = qrs[qrIndex];
    if (qr.status !== 'LOCKED_IN_PROGRESS' || !qr.lock_expires_at || now < qr.lock_expires_at) {
      return;
    }
    const lockerIdx = teams.findIndex((t) => t.team_id === qr.locked_by_team_id);
    qrs[qrIndex] = {
      ...qr,
      status: 'COMPLETED',
      claimed_by_team_id: qr.locked_by_team_id,
      claimed_by_team_name: qr.locked_by_team_name,
      completed_at: qr.lock_expires_at,
      question_points_awarded: 0,
      total_points_awarded: 1,
    };
    if (lockerIdx !== -1) {
      teams[lockerIdx] = {
        ...teams[lockerIdx],
        claimed_qr_count: (teams[lockerIdx].claimed_qr_count || 0) + 1,
      };
    }
    writeLocalQrs(qrs);
    writeLocalTeams(teams);
    emitLocalState(true);
    return;
  }

  const qrRef = doc(db, 'qr_codes', qrId);
  await runTransaction(db, async (tx) => {
    const qrSnap = await tx.get(qrRef);
    if (!qrSnap.exists()) return;
    const qr = qrSnap.data();
    const txNow = Date.now();
    if (qr.status !== 'LOCKED_IN_PROGRESS' || !qr.lock_expires_at || txNow < qr.lock_expires_at) {
      return;
    }
    const lockerId = qr.locked_by_team_id;
    const teamRef = doc(db, 'teams', lockerId);
    const teamSnap = await tx.get(teamRef);

    tx.update(qrRef, {
      status: 'COMPLETED',
      claimed_by_team_id: lockerId,
      claimed_by_team_name: qr.locked_by_team_name,
      completed_at: qr.lock_expires_at,
      question_points_awarded: 0,
      total_points_awarded: 1,
    });
    if (teamSnap.exists()) {
      tx.update(teamRef, {
        claimed_qr_count: (teamSnap.data().claimed_qr_count || 0) + 1,
      });
    }
  });
}
