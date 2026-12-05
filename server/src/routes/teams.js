import { Router } from 'express';
import * as teamService from '../services/teamService.js';
import { validate, importTeamsSchema } from '../middleware/validation.js';
import { broadcast } from '../services/broadcastService.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const teams = await teamService.getTeams();
    res.json({ ok: true, teams });
  } catch (err) {
    next(err);
  }
});

router.post('/import', validate(importTeamsSchema), async (req, res, next) => {
  try {
    const { teams, replaceAll, preserveScores } = req.validated.body;
    const result = await teamService.importTeams({ teams, replaceAll, preserveScores });
    // Notify clients of team changes.
    broadcast('teams', { action: 'imported', count: result.count });
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
