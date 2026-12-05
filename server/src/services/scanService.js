import { getPool } from '../db.js';
import { extractTokenFromScanInput, LOCK_DURATION_MS } from '../utils/qrTokens.js';

/**
 * Record a scan attempt in the audit log.
 */
async function recordScan(conn, { qrId, teamId, token, result, ipAddress, userAgent }) {
  const now = Date.now();
  await conn.query(
    `INSERT INTO scan_activity (qr_id, team_id, token, scanned_at, result, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [qrId, teamId, token, now, result, ipAddress || null, userAgent || null, now]
  );
}

/**
 * Atomic QR scan & exclusive lock (+1 scan point).
 * Mirrors the original Firestore runTransaction semantics using a MySQL transaction.
 */
export async function scanAndLockQr({ teamId, rawInput, ipAddress, userAgent }) {
  const token = extractTokenFromScanInput(rawInput);
  if (!token) {
    await logAnonymousScan({ token: '', result: 'EMPTY_INPUT', ipAddress, userAgent });
    return { ok: false, code: 'EMPTY_INPUT', message: 'Please scan a QR code or enter its token.' };
  }

  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    const [qrRows] = await conn.query('SELECT * FROM qr_codes WHERE token = ? FOR UPDATE', [token]);
    const qr = qrRows[0];
    if (!qr) {
      await recordScan(conn, { qrId: null, teamId, token, result: 'INVALID_QR', ipAddress, userAgent });
      await conn.commit();
      return {
        ok: false,
        code: 'INVALID_QR',
        message: 'Unrecognized QR token. Please scan an official Campus Hunt QR code.',
      };
    }

    const [teamRows] = await conn.query('SELECT * FROM teams WHERE team_id = ? FOR UPDATE', [teamId]);
    const team = teamRows[0];
    if (!team) {
      await recordScan(conn, { qrId: qr.qr_id, teamId, token, result: 'NOT_FOUND', ipAddress, userAgent });
      await conn.commit();
      return { ok: false, code: 'NOT_FOUND', message: 'Selected team record not found.' };
    }

    const now = Date.now();

    if (qr.status === 'COMPLETED') {
      await recordScan(conn, { qrId: qr.qr_id, teamId, token, result: 'ALREADY_CLAIMED', ipAddress, userAgent });
      await conn.commit();
      return {
        ok: false,
        code: 'ALREADY_CLAIMED',
        message: `Already claimed by ${qr.claimed_by_team_name || qr.claimed_by_team_id}.`,
        qr,
      };
    }

    if (qr.status === 'LOCKED_IN_PROGRESS') {
      // Lock timer expired -> finalize as COMPLETED for the locking team.
      if (qr.lock_expires_at && now >= qr.lock_expires_at) {
        const lockerId = qr.locked_by_team_id;
        await conn.query(
          `UPDATE qr_codes SET status = 'COMPLETED', claimed_by_team_id = ?, claimed_by_team_name = ?,
                 completed_at = ?, question_points_awarded = 0, total_points_awarded = 1,
                 updated_at = ? WHERE qr_id = ?`,
          [lockerId, qr.locked_by_team_name, qr.lock_expires_at, now, qr.qr_id]
        );
        if (lockerId) {
          await conn.query(
            `UPDATE teams SET claimed_qr_count = claimed_qr_count + 1, updated_at = ? WHERE team_id = ?`,
            [now, lockerId]
          );
        }
        const finalizedQr = { ...qr, status: 'COMPLETED', claimed_by_team_id: lockerId, claimed_by_team_name: qr.locked_by_team_name, completed_at: qr.lock_expires_at, question_points_awarded: 0, total_points_awarded: 1 };
        await recordScan(conn, { qrId: qr.qr_id, teamId, token, result: 'ALREADY_CLAIMED', ipAddress, userAgent });
        await conn.commit();
        return {
          ok: false,
          code: 'ALREADY_CLAIMED',
          message: `Already claimed by ${qr.locked_by_team_name || lockerId}.`,
          qr: finalizedQr,
        };
      }

      if (qr.locked_by_team_id === teamId) {
        await recordScan(conn, { qrId: qr.qr_id, teamId, token, result: 'RESUMED', ipAddress, userAgent });
        await conn.commit();
        return { ok: true, resumed: true, qr };
      }

      await recordScan(conn, { qrId: qr.qr_id, teamId, token, result: 'LOCKED_BY_OTHER', ipAddress, userAgent });
      await conn.commit();
      return {
        ok: false,
        code: 'LOCKED_BY_OTHER',
        message: 'Currently being attempted by another team.',
        qr,
      };
    }

    // AVAILABLE -> Exclusive lock + immediate +1 Scan Point
    const lockExpiresAt = now + LOCK_DURATION_MS;
    await conn.query(
      `UPDATE qr_codes SET status = 'LOCKED_IN_PROGRESS', locked_by_team_id = ?, locked_by_team_name = ?,
             locked_at = ?, lock_expires_at = ?, total_points_awarded = 1, updated_at = ?
         WHERE qr_id = ?`,
      [teamId, team.team_name, now, lockExpiresAt, now, qr.qr_id]
    );
    await conn.query(
      `UPDATE teams SET total_score = total_score + 1, last_scored_at = ?, updated_at = ? WHERE team_id = ?`,
      [now, now, teamId]
    );

    const lockedQr = {
      ...qr,
      status: 'LOCKED_IN_PROGRESS',
      locked_by_team_id: teamId,
      locked_by_team_name: team.team_name,
      locked_at: now,
      lock_expires_at: lockExpiresAt,
      total_points_awarded: 1,
    };
    await recordScan(conn, { qrId: qr.qr_id, teamId, token, result: 'LOCKED', ipAddress, userAgent });
    await conn.commit();

    return { ok: true, resumed: false, qr: lockedQr };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Log a scan attempt when we don't have a valid QR/team (outside a tx).
 */
async function logAnonymousScan({ token, result, ipAddress, userAgent }) {
  const conn = await getPool().getConnection();
  try {
    await recordScan(conn, { qrId: null, teamId: null, token, result, ipAddress, userAgent });
  } finally {
    conn.release();
  }
}
