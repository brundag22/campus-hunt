import { getPool } from '../db.js';
import { createInitialQrDocs, buildDefaultQuestionsForQr } from '../utils/qrTokens.js';

/**
 * Parse JSON string fields that MySQL returns as text (submission_results).
 */
function normalizeQrRow(r) {
  if (!r) return r;
  let submissionResults = r.submission_results;
  if (typeof submissionResults === 'string') {
    try {
      submissionResults = JSON.parse(submissionResults);
    } catch {
      submissionResults = [];
    }
  }
  return { ...r, submission_results: submissionResults || [] };
}

/**
 * Fetch all QR codes with their questions, ordered by qr_number.
 */
export async function getQrCodes() {
  const [rows] = await getPool().query(
    `SELECT qr_id, qr_number, token, status, locked_by_team_id, locked_by_team_name,
            locked_at, lock_expires_at, claimed_by_team_id, claimed_by_team_name,
            completed_at, question_points_awarded, total_points_awarded,
            submission_results, created_at, updated_at
     FROM qr_codes
     ORDER BY qr_number ASC`
  );

  const [questionRows] = await getPool().query(
    `SELECT qr_id, difficulty, points, q_order, question_text, option_a, option_b,
            option_c, option_d, correct_answer
     FROM questions
     ORDER BY qr_id, q_order`
  );

  const questionsByQr = {};
  for (const q of questionRows) {
    if (!questionsByQr[q.qr_id]) questionsByQr[q.qr_id] = [];
    questionsByQr[q.qr_id].push({
      difficulty: q.difficulty,
      points: q.points,
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_answer: q.correct_answer,
    });
  }

  return rows.map((r) => ({
    ...normalizeQrRow(r),
    questions: questionsByQr[r.qr_id] || [],
  }));
}

/**
 * Fetch a single QR code by qr_id.
 */
export async function getQrCodeById(qrId) {
  const [rows] = await getPool().query(
    `SELECT qr_id, qr_number, token, status, locked_by_team_id, locked_by_team_name,
            locked_at, lock_expires_at, claimed_by_team_id, claimed_by_team_name,
            completed_at, question_points_awarded, total_points_awarded,
            submission_results, created_at, updated_at
     FROM qr_codes WHERE qr_id = ?`,
    [qrId]
  );
  return rows[0] ? normalizeQrRow(rows[0]) : null;
}

/**
 * Fetch a QR code by its secret token.
 */
export async function getQrCodeByToken(token) {
  const [rows] = await getPool().query(
    `SELECT qr_id, qr_number, token, status, locked_by_team_id, locked_by_team_name,
            locked_at, lock_expires_at, claimed_by_team_id, claimed_by_team_name,
            completed_at, question_points_awarded, total_points_awarded,
            submission_results, created_at, updated_at
     FROM qr_codes WHERE token = ?`,
    [token]
  );
  return rows[0] ? normalizeQrRow(rows[0]) : null;
}

/**
 * Initialize (or re-initialize) all 50 QR codes.
 * If preserveQuestions is true, existing questions are kept.
 */
export async function initializeQrCodes({ preserveQuestions = true } = {}) {
  const now = Date.now();
  const fresh = createInitialQrDocs();

  let existingQuestionsMap = new Map();
  if (preserveQuestions) {
    // Fetch all existing questions and group by qr_id in JS.
    const [questionRows] = await getPool().query('SELECT qr_id, difficulty, points, q_order, question_text, option_a, option_b, option_c, option_d, correct_answer FROM questions');
    for (const q of questionRows) {
      if (!existingQuestionsMap.has(q.qr_id)) existingQuestionsMap.set(q.qr_id, []);
      existingQuestionsMap.get(q.qr_id).push({
        difficulty: q.difficulty,
        points: q.points,
        question_text: q.question_text,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        correct_answer: q.correct_answer,
      });
    }
  }

  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    for (const q of fresh) {
      const questions = preserveQuestions && existingQuestionsMap.get(q.qr_id)
        ? existingQuestionsMap.get(q.qr_id)
        : q.questions;

      await conn.query(
        `INSERT INTO qr_codes (qr_id, qr_number, token, status, locked_by_team_id, locked_by_team_name,
               locked_at, lock_expires_at, claimed_by_team_id, claimed_by_team_name,
               completed_at, question_points_awarded, total_points_awarded, submission_results, created_at, updated_at)
         VALUES (?, ?, ?, 'AVAILABLE', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, 0, NULL, ?, ?)
         ON DUPLICATE KEY UPDATE
           token = VALUES(token),
           status = 'AVAILABLE',
           locked_by_team_id = NULL,
           locked_by_team_name = NULL,
           locked_at = NULL,
           lock_expires_at = NULL,
           claimed_by_team_id = NULL,
           claimed_by_team_name = NULL,
           completed_at = NULL,
           question_points_awarded = 0,
           total_points_awarded = 0,
           submission_results = NULL,
           updated_at = VALUES(updated_at)`,
        [q.qr_id, q.qr_number, q.token, now, now]
      );

      // Replace questions for this QR.
      await conn.query('DELETE FROM questions WHERE qr_id = ?', [q.qr_id]);
      for (const question of questions) {
        await conn.query(
          `INSERT INTO questions (qr_id, difficulty, points, q_order, question_text, option_a, option_b, option_c, option_d, correct_answer, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            q.qr_id,
            question.difficulty,
            question.points,
            question.q_order ?? 1,
            question.question_text,
            question.option_a || null,
            question.option_b || null,
            question.option_c || null,
            question.option_d || null,
            question.correct_answer,
            now,
          ]
        );
      }
    }

    await conn.commit();
    return { count: fresh.length };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
