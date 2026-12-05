import { Router } from 'express';
import { TOTAL_QR_COUNT, LOCK_DURATION_MS, MAX_SCORE, TOP_QUALIFIERS_COUNT } from '../utils/qrTokens.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'campus-hunt-server', time: Date.now() });
});

router.get('/config', (_req, res) => {
  res.json({
    ok: true,
    totalQrCount: TOTAL_QR_COUNT,
    lockDurationMs: LOCK_DURATION_MS,
    lockDurationSeconds: LOCK_DURATION_MS / 1000,
    maxScore: MAX_SCORE,
    topQualifiersCount: TOP_QUALIFIERS_COUNT,
  });
});

export default router;
