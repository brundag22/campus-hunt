import { getPool } from '../db.js';

/**
 * Fetch the leaderboard sorted by:
 * 1. total_score DESC
 * 2. last_scored_at ASC (earliest timestamp wins the tie)
 * 3. claimed_qr_count DESC
 * 4. team_id ASC
 */
export async function getLeaderboard() {
  const [rows] = await getPool().query(
    `SELECT team_id, team_name, member_1, member_2, total_score, claimed_qr_count, last_scored_at
     FROM teams
     ORDER BY total_score DESC,
              CASE WHEN last_scored_at IS NULL THEN 1 ELSE 0 END,
              last_scored_at ASC,
              claimed_qr_count DESC,
              team_id ASC`
  );
  return rows;
}
