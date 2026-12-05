import { z } from 'zod';

// ---------------------------------------------------------------------------
// Shared schemas
// ---------------------------------------------------------------------------
const teamIdSchema = z.string().min(1).max(50);
const qrIdSchema = z.string().regex(/^QR-\d{2}$/).max(20);
const tokenSchema = z.string().min(1).max(100);
const nonNegativeInt = z.coerce.number().int().nonnegative();

// ---------------------------------------------------------------------------
// POST /api/scan
// ---------------------------------------------------------------------------
export const scanSchema = z.object({
  body: z.object({
    teamId: teamIdSchema,
    rawInput: z.string().min(1, 'QR token or input is required'),
  }),
});

// ---------------------------------------------------------------------------
// POST /api/answers
// ---------------------------------------------------------------------------
export const answersSchema = z.object({
  body: z.object({
    teamId: teamIdSchema,
    qrId: qrIdSchema,
    answers: z.array(z.string()).optional().default([]),
    timedOut: z.boolean().optional().default(false),
  }),
});

// ---------------------------------------------------------------------------
// POST /api/qrs/reset
// ---------------------------------------------------------------------------
export const resetSchema = z.object({
  body: z.object({
    regenerateTokens: z.boolean().optional().default(false),
  }).strict(),
});

// ---------------------------------------------------------------------------
// POST /api/teams/import
// ---------------------------------------------------------------------------
const teamRowSchema = z.object({
  team_id: z.string().min(1).max(50),
  team_name: z.string().min(1).max(255),
  member_1: z.string().max(255).optional().nullable(),
  member_2: z.string().max(255).optional().nullable(),
});

export const importTeamsSchema = z.object({
  body: z.object({
    teams: z.array(teamRowSchema).min(1, 'At least one team is required'),
    replaceAll: z.boolean().optional().default(true),
    preserveScores: z.boolean().optional().default(true),
  }),
});

// ---------------------------------------------------------------------------
// POST /api/questions/import
// ---------------------------------------------------------------------------
const questionRowSchema = z.object({
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  points: nonNegativeInt,
  question_text: z.string().min(1),
  option_a: z.string().max(255).optional().nullable(),
  option_b: z.string().max(255).optional().nullable(),
  option_c: z.string().max(255).optional().nullable(),
  option_d: z.string().max(255).optional().nullable(),
  correct_answer: z.string().min(1),
});

export const importQuestionsSchema = z.object({
  body: z.object({
    questionsByQr: z
      .record(z.array(questionRowSchema))
      .refine(
        (val) => Object.keys(val || {}).length > 0,
        'At least one QR with questions is required',
      ),
  }),
});

// ---------------------------------------------------------------------------
// POST /api/qrs/initialize
// ---------------------------------------------------------------------------
export const initializeQrsSchema = z.object({
  body: z.object({
    preserveQuestions: z.boolean().optional().default(true),
  }).strict(),
});

// ---------------------------------------------------------------------------
// Middleware: validate request against a zod schema
// ---------------------------------------------------------------------------
export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req);
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return res.status(400).json({ ok: false, code: 'VALIDATION_ERROR', message: 'Invalid request.', issues });
    }
    req.validated = result.data;
    next();
  };
}
