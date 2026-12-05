import { getPool } from '../db.js';
import { gradeQuestions } from '../utils/grading.js';

/**
 * Record that a QR answer submission was attempted (audit).
 */
async function recordScan(conn, { qrId, teamId, token, result, ipAddress, userAgent }) {
  const now = Date.now();
  await conn.query(
    `INSERT INTO scan_activity (qr_id, team_id, token, scanned_at, result, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [qrId, teamId, token || null, now, result, ipAddress || null, userAgent || null, now]
  );
}

/**
 * Atomic answer submission & auto-grading (+9 pts max).
 * Mirrors the original Firestore runTransaction semantics using a MySQL transaction.
 */
export async function submitQrAnswers({ teamId, qrId, answers = [], timedOut = false, ipAddress, userAgent }) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    const [qrRows] = await conn.query('SELECT * FROM qr_codes WHERE qr_id = ? FOR UPDATE', [qrId]);
    const qr = qrRows[0];
    if (!qr) {
      await conn.rollback();
      return { ok: false, message: 'QR code not found.' };
    }

    const [teamRows] = await conn.query('SELECT * FROM teams WHERE team_id = ? FOR UPDATE', [teamId]);
    const team = teamRows[0];
    if (!team) {
      await conn.rollback();
      return { ok: false, message: 'Team not found.' };
    }

    // Load the QR's questions for grading (stored in a separate table).
    const [questionRows] = await conn.query(
      `SELECT difficulty, points, q_order, question_text, option_a, option_b, option_c, option_d, correct_answer
       FROM questions WHERE qr_id = ? ORDER BY q_order ASC`,
      [qrId]
    );
    const questions = questionRows.map((q) => ({
      difficulty: q.difficulty,
      points: q.points,
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_answer: q.correct_answer,
    }));

    const txNow = Date.now();

    // Already completed by this team -> idempotent re-submission returns prior result.
    if (qr.status === 'COMPLETED' && qr.claimed_by_team_id === teamId) {
      let priorResults = qr.submission_results;
      if (typeof priorResults === 'string') {
        try { priorResults = JSON.parse(priorResults); } catch { priorResults = []; }
      }
      await conn.commit();
      return {
        ok: true,
        alreadySubmitted: true,
        qr,
        questionPoints: qr.question_points_awarded || 0,
        results: priorResults || [],
      };
    }

    // Must be locked by this team to submit.
    if (qr.status !== 'LOCKED_IN_PROGRESS' || qr.locked_by_team_id !== teamId) {
      await conn.rollback();
      return { ok: false, message: 'This QR code is no longer locked by your team.' };
    }

    // Reject late manual attempts well past timer expiry (allow 5s network/auto-submit grace).
    const hardExpired = qr.lock_expires_at && txNow > qr.lock_expires_at + 5000;
    const { questionPoints, results } = hardExpired
      ? { questionPoints: 0, results: gradeQuestions(questions, []).results }
      : gradeQuestions(questions, answers);

    const totalPointsAwarded = 1 + questionPoints;
    const lastScoredAt = questionPoints > 0 ? txNow : team.last_scored_at ?? txNow;

    await conn.query(
      `UPDATE qr_codes SET status = 'COMPLETED', claimed_by_team_id = ?, claimed_by_team_name = ?,
             completed_at = ?, question_points_awarded = ?, total_points_awarded = ?,
             submission_results = ?, updated_at = ?
         WHERE qr_id = ?`,
      [
        teamId,
        team.team_name,
        txNow,
        questionPoints,
        totalPointsAwarded,
        JSON.stringify(results),
        txNow,
        qrId,
      ]
    );

    await conn.query(
      `UPDATE teams SET total_score = total_score + ?, claimed_qr_count = claimed_qr_count + 1,
             last_scored_at = ?, updated_at = ? WHERE team_id = ?`,
      [questionPoints, lastScoredAt, txNow, teamId]
    );

    const updatedQr = {
      ...qr,
      status: 'COMPLETED',
      claimed_by_team_id: teamId,
      claimed_by_team_name: team.team_name,
      completed_at: txNow,
      question_points_awarded: questionPoints,
      total_points_awarded: totalPointsAwarded,
      submission_results: results,
    };

    await conn.commit();

    return {
      ok: true,
      timedOut: timedOut || hardExpired,
      qr: updatedQr,
      questionPoints,
      results,
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
