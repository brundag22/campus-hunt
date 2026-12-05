import { Router } from 'express';
import * as scanActivityService from '../services/scanActivityService.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 200;
    const rows = await scanActivityService.getScanActivity({ limit });
    res.json({ ok: true, scanActivity: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
