import { Router } from 'express';
import * as leaderboardService from '../services/leaderboardService.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const teams = await leaderboardService.getLeaderboard();
    // Attach rank client-side-compatible with the original sortLeaderboard.
    const ranked = teams.map((t, idx) => ({ ...t, rank: idx + 1 }));
    res.json({ ok: true, teams: ranked });
  } catch (err) {
    next(err);
  }
});

export default router;
