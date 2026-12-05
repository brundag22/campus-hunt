import { Router } from 'express';
import * as answerService from '../services/answerService.js';
import { validate, answersSchema } from '../middleware/validation.js';
import { broadcast } from '../services/broadcastService.js';

const router = Router();

router.post('/', validate(answersSchema), async (req, res, next) => {
  try {
    const { teamId, qrId, answers, timedOut } = req.validated.body;
    const result = await answerService.submitQrAnswers({
      teamId,
      qrId,
      answers,
      timedOut,
      ipAddress: req.ip || req.socket.remoteAddress || null,
      userAgent: req.get('User-Agent') || null,
    });

    if (result.ok) {
      broadcast('qrs', { action: 'completed', qr: result.qr });
      broadcast('teams', { action: 'scored', teamId });
      broadcast('leaderboard', { teamId });
    }

    res.status(result.ok ? 200 : 409).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
