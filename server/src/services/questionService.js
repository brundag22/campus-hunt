import { getPool } from '../db.js';

/**
 * Import questions grouped by qr_id.
 * @param {Object} questionsByQr - { 'QR-01': [ {difficulty, points, question_text, option_a..d, correct_answer}, ...], ... }
 */
export async function importQuestions(questionsByQr) {
  const now = Date.now();
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    // Ensure all 50 QR codes exist as scaffolds (with AVAILABLE status) so FKs resolve.
    const [existingQrs] = await conn.query('SELECT qr_id FROM qr_codes');
    const existingQrIds = new Set(existingQrs.map((r) => r.qr_id));
    const missingQrs = [];
    for (const qrId of Object.keys(questionsByQr)) {
      if (!existingQrIds.has(qrId)) missingQrs.push(qrId);
    }
    if (missingQrs.length) {
      for (const qrId of missingQrs) {
        const match = String(qrId).match(/(\d+)/);
        const qrNumber = match ? parseInt(match[1], 10) : 0;
        await conn.query(
          `INSERT INTO qr_codes (qr_id, qr_number, token, status, locked_by_team_id, locked_by_team_name,
                 locked_at, lock_expires_at, claimed_by_team_id, claimed_by_team_name,
                 completed_at, question_points_awarded, total_points_awarded, submission_results, created_at, updated_at)
           VALUES (?, ?, ?, 'AVAILABLE', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, 0, NULL, ?, ?)
           ON DUPLICATE KEY UPDATE updated_at = VALUES(updated_at)`,
          [qrId, qrNumber, `PENDING-${qrId}`, now, now]
        );
      }
    }

    let updatedQrCount = 0;
    for (const [qrId, qList] of Object.entries(questionsByQr)) {
      // Sort by difficulty order: Easy, Medium, Hard; cap at 3.
      const difficultyOrder = { Easy: 1, Medium: 2, Hard: 3 };
      const sorted = [...qList].sort((a, b) => (difficultyOrder[a.difficulty] || 99) - (difficultyOrder[b.difficulty] || 99));
      const selected = sorted.slice(0, 3);

      // Re-number q_order 1..3
      selected.forEach((q, idx) => {
        q.q_order = idx + 1;
      });

      await conn.query('DELETE FROM questions WHERE qr_id = ?', [qrId]);
      for (const question of selected) {
        await conn.query(
          `INSERT INTO questions (qr_id, difficulty, points, q_order, question_text, option_a, option_b, option_c, option_d, correct_answer, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            qrId,
            question.difficulty,
            question.points,
            question.q_order,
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
      updatedQrCount += 1;
    }

    await conn.commit();
    return { updatedQrs: updatedQrCount };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
