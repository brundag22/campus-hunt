import { Router } from 'express';
import * as questionService from '../services/questionService.js';
import { validate, importQuestionsSchema } from '../middleware/validation.js';
import { broadcast } from '../services/broadcastService.js';

const router = Router();

router.post('/import', validate(importQuestionsSchema), async (req, res, next) => {
  try {
    const { questionsByQr } = req.validated.body;
    const result = await questionService.importQuestions(questionsByQr);
    broadcast('qrs', { action: 'questionsImported', updatedQrs: result.updatedQrs });
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
