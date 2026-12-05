import { getPool } from '../db.js';

/**
 * Finalize an expired LOCKED_IN_PROGRESS lock as COMPLETED for the locking team.
 * Used by the live tracker to keep statuses accurate when the locking tab is closed.
 */
export async function finalizeExpiredQrLock(qrId) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    const [qrRows] = await conn.query('SELECT * FROM qr_codes WHERE qr_id = ? FOR UPDATE', [qrId]);
    const qr = qrRows[0];
    if (!qr) {
      await conn.rollback();
      return { ok: false, message: 'QR code not found.' };
    }

    const now = Date.now();
    if (qr.status !== 'LOCKED_IN_PROGRESS' || !qr.lock_expires_at || now < qr.lock_expires_at) {
      await conn.rollback();
      return { ok: false, message: 'Lock is not expired or not in progress.' };
    }

    const lockerId = qr.locked_by_team_id;
    await conn.query(
      `UPDATE qr_codes SET status = 'COMPLETED', claimed_by_team_id = ?, claimed_by_team_name = ?,
             completed_at = ?, question_points_awarded = 0, total_points_awarded = 1,
             updated_at = ? WHERE qr_id = ?`,
      [lockerId, qr.locked_by_team_name, qr.lock_expires_at, now, qrId]
    );

    if (lockerId) {
      await conn.query(
        `UPDATE teams SET claimed_qr_count = claimed_qr_count + 1, updated_at = ? WHERE team_id = ?`,
        [now, lockerId]
      );
    }

    await conn.commit();

    return {
      ok: true,
      qr: {
        ...qr,
        status: 'COMPLETED',
        claimed_by_team_id: lockerId,
        claimed_by_team_name: qr.locked_by_team_name,
        completed_at: qr.lock_expires_at,
        question_points_awarded: 0,
        total_points_awarded: 1,
      },
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
