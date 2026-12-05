import { Router } from 'express';
import * as qrService from '../services/qrService.js';
import * as finalizeService from '../services/finalizeService.js';
import { validate, initializeQrsSchema } from '../middleware/validation.js';
import { broadcast } from '../services/broadcastService.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const qrs = await qrService.getQrCodes();
    res.json({ ok: true, qrs });
  } catch (err) {
    next(err);
  }
});

router.get('/:qrId', async (req, res, next) => {
  try {
    const qr = await qrService.getQrCodeById(req.params.qrId);
    if (!qr) return res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'QR code not found.' });
    res.json({ ok: true, qr });
  } catch (err) {
    next(err);
  }
});

router.post('/initialize', validate(initializeQrsSchema), async (req, res, next) => {
  try {
    const { preserveQuestions } = req.validated.body;
    const result = await qrService.initializeQrCodes({ preserveQuestions });
    broadcast('qrs', { action: 'initialized', count: result.count });
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.post('/:qrId/finalize', async (req, res, next) => {
  try {
    const result = await finalizeService.finalizeExpiredQrLock(req.params.qrId);
    if (!result.ok) return res.status(409).json(result);
    broadcast('qrs', { action: 'finalized', qr: result.qr });
    broadcast('teams', { action: 'scored', teamId: result.qr.claimed_by_team_id });
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
