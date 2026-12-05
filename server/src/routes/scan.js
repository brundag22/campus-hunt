import { Router } from 'express';
import * as scanService from '../services/scanService.js';
import { validate, scanSchema } from '../middleware/validation.js';
import { broadcast } from '../services/broadcastService.js';

const router = Router();

router.post('/', validate(scanSchema), async (req, res, next) => {
  try {
    const { teamId, rawInput } = req.validated.body;
    const result = await scanService.scanAndLockQr({
      teamId,
      rawInput,
      ipAddress: req.ip || req.socket.remoteAddress || null,
      userAgent: req.get('User-Agent') || null,
    });

    if (result.ok) {
      broadcast('qrs', { action: 'locked', qr: result.qr });
      if (!result.resumed) {
        broadcast('teams', { action: 'scored', teamId });
      }
    }

    res.status(result.ok ? 200 : 409).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
