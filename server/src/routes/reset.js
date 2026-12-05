import { Router } from 'express';
import * as resetService from '../services/resetService.js';
import { validate, resetSchema } from '../middleware/validation.js';
import { broadcast } from '../services/broadcastService.js';

const router = Router();

router.post('/', validate(resetSchema), async (req, res, next) => {
  try {
    const { regenerateTokens } = req.validated.body;
    await resetService.resetHuntProgress({ regenerateTokens });
    broadcast('teams', { action: 'reset' });
    broadcast('qrs', { action: 'reset' });
    broadcast('leaderboard', { action: 'reset' });
    res.json({ ok: true, message: 'All QR statuses and team scores have been reset to 0.' });
  } catch (err) {
    next(err);
  }
});

export default router;
