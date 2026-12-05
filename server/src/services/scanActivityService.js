import { getPool } from '../db.js';

/**
 * Fetch recent scan activity (audit log), newest first.
 */
export async function getScanActivity({ limit = 200 } = {}) {
  const [rows] = await getPool().query(
    `SELECT sa.id, sa.qr_id, sa.team_id, t.team_name, sa.token, sa.scanned_at,
            sa.result, sa.ip_address, sa.created_at
     FROM scan_activity sa
     LEFT JOIN teams t ON t.team_id = sa.team_id
     ORDER BY sa.scanned_at DESC, sa.id DESC
     LIMIT ?`,
    [Number(limit)]
  );
  return rows;
}
