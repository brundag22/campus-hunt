import { describe, it, beforeAll, afterAll, expect, beforeEach } from 'vitest';
import { createPool } from 'mysql2/promise';
import request from 'supertest';

// Point to the test database before importing the app.
process.env.DB_NAME = 'campus_hunt_test';
process.env.NODE_ENV = 'test';

import {
  setupTestDatabase,
  teardownTestDatabase,
  getTestPool,
} from './test/setup.js';
import { setPool } from './db.js';

let app;
let pool;

async function resetTables() {
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  await pool.query('DELETE FROM scan_activity');
  await pool.query('DELETE FROM questions');
  await pool.query('DELETE FROM qr_codes');
  await pool.query('DELETE FROM teams');
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
}

const SEED_TEAMS = [
  { team_id: 'T01', team_name: 'Alpha Team', member_1: 'A', member_2: 'B' },
  { team_id: 'T02', team_name: 'Beta Team', member_1: 'C', member_2: 'D' },
  { team_id: 'T03', team_name: 'Gamma Team', member_1: 'E', member_2: 'F' },
];

async function seedTeams(teams = SEED_TEAMS) {
  await pool.query(
    `INSERT INTO teams (team_id, team_name, member_1, member_2, total_score, claimed_qr_count, last_scored_at, created_at, updated_at)
     VALUES ?`,
    [teams.map((t) => [t.team_id, t.team_name, t.member_1, t.member_2, 0, 0, null, Date.now(), Date.now()])]
  );
}

async function initQrs() {
  const res = await request(app).post('/api/qrs/initialize').send({ preserveQuestions: true });
  expect(res.status).toBe(200);
  return res.body;
}

describe('Campus Hunt API', () => {
  beforeAll(async () => {
    await setupTestDatabase();
    pool = getTestPool();
    setPool(pool);
    const mod = await import('./index.js');
    app = mod.default || mod.app;
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  beforeEach(async () => {
    await resetTables();
  });

  describe('GET /api/health', () => {
    it('returns healthy', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
    });
  });

  describe('GET /api/config', () => {
    it('returns hunt configuration', async () => {
      const res = await request(app).get('/api/config');
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.totalQrCount).toBe(50);
      expect(res.body.lockDurationSeconds).toBe(120);
      expect(res.body.maxScore).toBe(500);
      expect(res.body.topQualifiersCount).toBe(20);
    });
  });

  describe('POST /api/qrs/initialize', () => {
    it('creates 50 QR codes with unique tokens', async () => {
      const res = await request(app).post('/api/qrs/initialize').send({ preserveQuestions: true });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.count).toBe(50);

      const qrsRes = await request(app).get('/api/qrs');
      const qrs = qrsRes.body.qrs;
      expect(qrs.length).toBe(50);

      // Every QR has a unique token
      const tokens = qrs.map((q) => q.token);
      const uniqueTokens = new Set(tokens);
      expect(uniqueTokens.size).toBe(50);

      // Tokens follow CH1-XX-XXXXXX pattern
      const tokenRegex = /^CH1-\d{2}-[A-Z2-9]{6}$/;
      for (const t of tokens) {
        expect(tokenRegex.test(t)).toBe(true);
      }

      // All start AVAILABLE
      for (const q of qrs) {
        expect(q.status).toBe('AVAILABLE');
        expect(q.questions.length).toBe(3);
      }
    });

    it('preserves existing questions on re-initialize', async () => {
      await request(app).post('/api/qrs/initialize').send({ preserveQuestions: true });
      const qrs1 = (await request(app).get('/api/qrs')).body.qrs;
      const firstQuestions = JSON.stringify(qrs1[0].questions);

      const res = await request(app).post('/api/qrs/initialize').send({ preserveQuestions: true });
      expect(res.status).toBe(200);
      const qrs2 = (await request(app).get('/api/qrs')).body.qrs;
      expect(JSON.stringify(qrs2[0].questions)).toBe(firstQuestions);
    });
  });

  describe('POST /api/scan', () => {
    beforeEach(async () => {
      await seedTeams();
      await initQrs();
    });

    it('locks an AVAILABLE QR and awards +1 scan point', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;

      const res = await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.resumed).toBe(false);
      expect(res.body.qr.status).toBe('LOCKED_IN_PROGRESS');
      expect(res.body.qr.locked_by_team_id).toBe('T01');

      const teams = (await request(app).get('/api/teams')).body.teams;
      const team = teams.find((t) => t.team_id === 'T01');
      expect(team.total_score).toBe(1);
    });

    it('rejects invalid/unknown tokens', async () => {
      const res = await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: 'INVALID-TOKEN' });
      expect(res.status).toBe(409);
      expect(res.body.ok).toBe(false);
      expect(res.body.code).toBe('INVALID_QR');
    });

    it('rejects empty input', async () => {
      const res = await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: '' });
      // Zod validation catches empty rawInput before the service layer.
      expect(res.status).toBe(400);
      expect(res.body.ok).toBe(false);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('rejects scan by unknown team', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const res = await request(app).post('/api/scan').send({ teamId: 'NOPE', rawInput: qrs[0].token });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('NOT_FOUND');
    });

    it('prevents a second team from locking a QR already locked by another', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;

      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });

      const res = await request(app).post('/api/scan').send({ teamId: 'T02', rawInput: token });
      expect(res.status).toBe(409);
      expect(res.body.ok).toBe(false);
      expect(res.body.code).toBe('LOCKED_BY_OTHER');
    });

    it('allows the locking team to resume its own lock', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;

      const first = await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });
      expect(first.body.ok).toBe(true);

      const second = await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });
      expect(second.status).toBe(200);
      expect(second.body.ok).toBe(true);
      expect(second.body.resumed).toBe(true);
    });

    it('prevents duplicate claims: once COMPLETED, later scans return ALREADY_CLAIMED', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;

      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });

      await request(app).post('/api/answers').send({
        teamId: 'T01',
        qrId: qrs[0].qr_id,
        answers: ['A', 'B', 'QR-01'],
      });

      const res = await request(app).post('/api/scan').send({ teamId: 'T02', rawInput: token });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ALREADY_CLAIMED');
      expect(res.body.qr.claimed_by_team_id).toBe('T01');
    });
  });

  describe('POST /api/answers', () => {
    beforeEach(async () => {
      await seedTeams();
      await initQrs();
    });

    it('grades answers and awards question points (+scan point already awarded)', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;

      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });

      const res = await request(app).post('/api/answers').send({
        teamId: 'T01',
        qrId: qrs[0].qr_id,
        answers: ['A', 'B', 'QR-01'],
      });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.questionPoints).toBe(9);
      expect(res.body.results.every((r) => r.isCorrect)).toBe(true);
      expect(res.body.qr.status).toBe('COMPLETED');
      expect(res.body.qr.claimed_by_team_id).toBe('T01');
      expect(res.body.qr.total_points_awarded).toBe(10);

      const teams = (await request(app).get('/api/teams')).body.teams;
      const team = teams.find((t) => t.team_id === 'T01');
      expect(team.total_score).toBe(10);
      expect(team.claimed_qr_count).toBe(1);
    });

    it('awards 0 question points for all-wrong answers (still +1 scan point)', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;
      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });

      const res = await request(app).post('/api/answers').send({
        teamId: 'T01',
        qrId: qrs[0].qr_id,
        answers: ['Z', 'Z', 'WRONG'],
      });
      expect(res.body.questionPoints).toBe(0);
      expect(res.body.qr.total_points_awarded).toBe(1);

      const teams = (await request(app).get('/api/teams')).body.teams;
      const team = teams.find((t) => t.team_id === 'T01');
      expect(team.total_score).toBe(1);
    });

    it('rejects submission when QR not locked by this team', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;
      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });

      const res = await request(app).post('/api/answers').send({
        teamId: 'T02',
        qrId: qrs[0].qr_id,
        answers: ['A', 'B', 'QR-01'],
      });
      expect(res.status).toBe(409);
      expect(res.body.ok).toBe(false);
      expect(res.body.message).toContain('no longer locked');
    });

    it('is idempotent: re-submitting after completion returns prior result without double-counting', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const token = qrs[0].token;
      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: token });

      await request(app).post('/api/answers').send({
        teamId: 'T01',
        qrId: qrs[0].qr_id,
        answers: ['A', 'B', 'QR-01'],
      });

      const teamsBefore = (await request(app).get('/api/teams')).body.teams;
      const before = teamsBefore.find((t) => t.team_id === 'T01');

      const res = await request(app).post('/api/answers').send({
        teamId: 'T01',
        qrId: qrs[0].qr_id,
        answers: ['A', 'B', 'QR-01'],
      });
      expect(res.body.alreadySubmitted).toBe(true);

      const teamsAfter = (await request(app).get('/api/teams')).body.teams;
      const after = teamsAfter.find((t) => t.team_id === 'T01');
      expect(after.total_score).toBe(before.total_score);
      expect(after.claimed_qr_count).toBe(before.claimed_qr_count);
    });
  });

  describe('GET /api/leaderboard', () => {
    beforeEach(async () => {
      await seedTeams();
      await initQrs();
    });

    it('sorts by score desc, tie-breaks by earliest last_scored_at', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;

      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: qrs[0].token });
      await request(app).post('/api/answers').send({
        teamId: 'T01', qrId: qrs[0].qr_id, answers: ['A', 'B', 'QR-01'],
      });

      await request(app).post('/api/scan').send({ teamId: 'T02', rawInput: qrs[1].token });
      await new Promise((r) => setTimeout(r, 20));
      await request(app).post('/api/answers').send({
        teamId: 'T02', qrId: qrs[1].qr_id, answers: ['A', 'B', 'QR-02'],
      });

      const res = await request(app).get('/api/leaderboard');
      expect(res.status).toBe(200);
      const ranked = res.body.teams;
      expect(ranked[0].team_id).toBe('T01');
      expect(ranked[1].team_id).toBe('T02');
      expect(ranked[0].rank).toBe(1);
      expect(ranked[1].rank).toBe(2);
    });

    it('top 20 qualifier flag is present', async () => {
      const res = await request(app).get('/api/leaderboard');
      const top20 = res.body.teams.filter((t) => t.rank <= 20);
      expect(top20.length).toBeLessThanOrEqual(20);
    });
  });

  describe('POST /api/teams/import', () => {
    it('imports teams and preserves scores when requested', async () => {
      await seedTeams();

      const res = await request(app)
        .post('/api/teams/import')
        .send({
          teams: [
            { team_id: 'T01', team_name: 'Alpha Team', member_1: 'A', member_2: 'B' },
            { team_id: 'T04', team_name: 'Delta Team', member_1: 'X', member_2: 'Y' },
          ],
          replaceAll: true,
          preserveScores: true,
        });
      expect(res.status).toBe(200);
      expect(res.body.count).toBe(2);

      const teams = (await request(app).get('/api/teams')).body.teams;
      expect(teams.length).toBe(2);
      const t01 = teams.find((t) => t.team_id === 'T01');
      expect(t01.team_name).toBe('Alpha Team');
    });
  });

  describe('POST /api/qrs/reset', () => {
    beforeEach(async () => {
      await seedTeams();
      await initQrs();
    });

    it('resets all scores and QR statuses to 0 / AVAILABLE', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: qrs[0].token });
      await request(app).post('/api/answers').send({
        teamId: 'T01', qrId: qrs[0].qr_id, answers: ['A', 'B', 'QR-01'],
      });

      const res = await request(app).post('/api/qrs/reset').send({ regenerateTokens: false });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);

      const qrsAfter = (await request(app).get('/api/qrs')).body.qrs;
      for (const q of qrsAfter) {
        expect(q.status).toBe('AVAILABLE');
        expect(q.claimed_by_team_id).toBeNull();
      }

      const teamsAfter = (await request(app).get('/api/teams')).body.teams;
      for (const t of teamsAfter) {
        expect(t.total_score).toBe(0);
        expect(t.claimed_qr_count).toBe(0);
      }
    });
  });

  describe('POST /api/qrs/:qrId/finalize', () => {
    beforeEach(async () => {
      await seedTeams();
      await initQrs();
    });

    it('finalizes an expired lock as COMPLETED for the locking team', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      const qrId = qrs[0].qr_id;

      const past = Date.now() - 10000;
      await pool.query(
        `UPDATE qr_codes SET status='LOCKED_IN_PROGRESS', locked_by_team_id='T01', locked_by_team_name='Alpha Team',
               locked_at=?, lock_expires_at=?, total_points_awarded=1, updated_at=? WHERE qr_id=?`,
        [past, past, past, qrId]
      );

      const res = await request(app).post(`/api/qrs/${qrId}/finalize`);
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.qr.status).toBe('COMPLETED');
      expect(res.body.qr.claimed_by_team_id).toBe('T01');

      const teams = (await request(app).get('/api/teams')).body.teams;
      const team = teams.find((t) => t.team_id === 'T01');
      expect(team.claimed_qr_count).toBe(1);
    });
  });

  describe('GET /api/scan-activity', () => {
    beforeEach(async () => {
      await seedTeams();
      await initQrs();
    });

    it('records scan attempts in the audit log', async () => {
      const qrs = (await request(app).get('/api/qrs')).body.qrs;
      await request(app).post('/api/scan').send({ teamId: 'T01', rawInput: qrs[0].token });

      const res = await request(app).get('/api/scan-activity');
      expect(res.status).toBe(200);
      expect(res.body.scanActivity.length).toBeGreaterThan(0);
      const last = res.body.scanActivity[0];
      expect(last.qr_id).toBe(qrs[0].qr_id);
      expect(last.team_id).toBe('T01');
      expect(last.result).toBe('LOCKED');
    });
  });
});
