import { getPool } from '../db.js';

/**
 * Fetch all teams.
 */
export async function getTeams() {
  const [rows] = await getPool().query(
    `SELECT team_id, team_name, member_1, member_2, total_score, claimed_qr_count,
            last_scored_at, created_at, updated_at
     FROM teams
     ORDER BY team_id ASC`
  );
  return rows;
}

/**
 * Fetch a single team by team_id.
 */
export async function getTeamById(teamId) {
  const [rows] = await getPool().query(
    `SELECT team_id, team_name, member_1, member_2, total_score, claimed_qr_count,
            last_scored_at, created_at, updated_at
     FROM teams WHERE team_id = ?`,
    [teamId]
  );
  return rows[0] || null;
}

/**
 * Import teams (bulk upsert).
 * @param {Array} teams - array of { team_id, team_name, member_1, member_2 }
 * @param {boolean} replaceAll - if true, remove teams not in the incoming list
 * @param {boolean} preserveScores - if true, keep existing scores for matching teams
 */
export async function importTeams({ teams, replaceAll = true, preserveScores = true } = {}) {
  const now = Date.now();
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    const existingMap = new Map();
    if (preserveScores) {
      const [existing] = await conn.query('SELECT team_id, total_score, claimed_qr_count, last_scored_at FROM teams');
      for (const row of existing) {
        existingMap.set(row.team_id, row);
      }
    }

    if (replaceAll) {
      const incomingIds = new Set(teams.map((t) => t.team_id));
      const toDelete = [];
      for (const [teamId] of existingMap) {
        if (!incomingIds.has(teamId)) toDelete.push(teamId);
      }
      if (toDelete.length) {
        const placeholders = toDelete.map(() => '?').join(',');
        await conn.query(`DELETE FROM teams WHERE team_id IN (${placeholders})`, toDelete);
      }
    }

    for (const team of teams) {
      const prev = existingMap.get(team.team_id);
      const payload = preserveScores && prev
        ? {
            team_id: team.team_id,
            team_name: team.team_name || team.team_id,
            member_1: team.member_1 || null,
            member_2: team.member_2 || null,
            total_score: prev.total_score || 0,
            claimed_qr_count: prev.claimed_qr_count || 0,
            last_scored_at: prev.last_scored_at ?? null,
            updated_at: now,
          }
        : {
            team_id: team.team_id,
            team_name: team.team_name || team.team_id,
            member_1: team.member_1 || null,
            member_2: team.member_2 || null,
            total_score: 0,
            claimed_qr_count: 0,
            last_scored_at: null,
            updated_at: now,
          };

      if (!payload.created_at) payload.created_at = now;

      await conn.query(
        `INSERT INTO teams (team_id, team_name, member_1, member_2, total_score, claimed_qr_count,
               last_scored_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           team_name = VALUES(team_name),
           member_1 = VALUES(member_1),
           member_2 = VALUES(member_2),
           ${preserveScores ? 'total_score = VALUES(total_score), claimed_qr_count = VALUES(claimed_qr_count), last_scored_at = VALUES(last_scored_at),' : ''}
           updated_at = VALUES(updated_at)`,
        [
          payload.team_id,
          payload.team_name,
          payload.member_1,
          payload.member_2,
          payload.total_score,
          payload.claimed_qr_count,
          payload.last_scored_at,
          payload.created_at || now,
          payload.updated_at,
        ]
      );
    }

    await conn.commit();
    return { count: teams.length };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
