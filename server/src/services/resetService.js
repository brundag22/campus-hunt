import { getPool } from '../db.js';
import { generateSecretToken } from '../utils/qrTokens.js';

/**
 * Reset all hunt progress (QR statuses + team scores).
 * @param {boolean} regenerateTokens - if true, generate new tokens for all QRs
 */
export async function resetHuntProgress({ regenerateTokens = false } = {}) {
  const now = Date.now();
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    // Disable FK checks temporarily so we can reset child/parent tables freely.
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    // Reset all QR codes to AVAILABLE.
    await conn.query(
      `UPDATE qr_codes SET status = 'AVAILABLE', locked_by_team_id = NULL, locked_by_team_name = NULL,
             locked_at = NULL, lock_expires_at = NULL, claimed_by_team_id = NULL,
             claimed_by_team_name = NULL, completed_at = NULL, question_points_awarded = 0,
             total_points_awarded = 0, submission_results = NULL, updated_at = ?`,
      [now]
    );

    if (regenerateTokens) {
      const [qrRows] = await conn.query('SELECT qr_id, qr_number FROM qr_codes');
      for (const qr of qrRows) {
        const token = generateSecretToken(qr.qr_number);
        await conn.query('UPDATE qr_codes SET token = ?, updated_at = ? WHERE qr_id = ?', [token, now, qr.qr_id]);
      }
    }

    // Reset all teams.
    await conn.query(
      `UPDATE teams SET total_score = 0, claimed_qr_count = 0, last_scored_at = NULL, updated_at = ?`,
      [now]
    );

    // Clear scan activity history (optional: keeps audit lean for a fresh event).
    await conn.query('DELETE FROM scan_activity');

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    await conn.commit();
    return { ok: true };
  } catch (err) {
    try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch { /* ignore */ }
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
