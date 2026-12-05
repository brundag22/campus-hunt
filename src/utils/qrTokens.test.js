import { describe, it, expect } from 'vitest';
import {
  gradeQuestions,
  extractTokenFromScanInput,
  generateSecretToken,
  buildQrUrl,
  createInitialQrDocs,
  formatQrId,
} from '../utils/qrTokens.js';
import { sortLeaderboard } from '../utils/csvHelpers.js';

describe('qrTokens - token generation & uniqueness', () => {
  it('generates 50 unique tokens following the CH1-XX-XXXXXX pattern', () => {
    const qrs = createInitialQrDocs();
    expect(qrs.length).toBe(50);

    const tokens = qrs.map((q) => q.token);
    expect(new Set(tokens).size).toBe(50); // all unique

    const pattern = /^CH1-\d{2}-[A-Z2-9]{6}$/;
    for (const token of tokens) {
      expect(pattern.test(token)).toBe(true);
    }

    // qr_id matches qr_number (QR-01 .. QR-50)
    for (let i = 0; i < 50; i++) {
      expect(qrs[i].qr_id).toBe(`QR-${String(i + 1).padStart(2, '0')}`);
      expect(qrs[i].qr_number).toBe(i + 1);
      expect(qrs[i].status).toBe('AVAILABLE');
      expect(qrs[i].questions.length).toBe(3);
    }
  });

  it('generateSecretToken produces unique tokens across calls', () => {
    const tokens = new Set();
    for (let i = 1; i <= 100; i++) {
      tokens.add(generateSecretToken(i));
    }
    expect(tokens.size).toBe(100);
  });

  it('formatQrId parses valid and rejects invalid QR numbers', () => {
    expect(formatQrId(1)).toEqual({ qrNumber: 1, qrId: 'QR-01' });
    expect(formatQrId('QR-07')).toEqual({ qrNumber: 7, qrId: 'QR-07' });
    expect(formatQrId(50)).toEqual({ qrNumber: 50, qrId: 'QR-50' });
    expect(formatQrId(0)).toBeNull();
    expect(formatQrId(51)).toBeNull();
    expect(formatQrId('abc')).toBeNull();
  });

  it('buildQrUrl appends ?qr=TOKEN', () => {
    const url = buildQrUrl('CH1-01-ABCDEF', 'https://example.com/app');
    expect(url).toBe('https://example.com/app/?qr=CH1-01-ABCDEF');
  });
});

describe('extractTokenFromScanInput', () => {
  it('extracts token from plain token', () => {
    expect(extractTokenFromScanInput('CH1-01-ABCDEF')).toBe('CH1-01-ABCDEF');
  });
  it('extracts token from ?qr=TOKEN', () => {
    expect(extractTokenFromScanInput('?qr=CH1-01-ABCDEF')).toBe('CH1-01-ABCDEF');
  });
  it('extracts token from full URL', () => {
    expect(extractTokenFromScanInput('https://example.com/?qr=CH1-01-ABCDEF')).toBe(
      'CH1-01-ABCDEF',
    );
  });
  it('returns empty for empty input', () => {
    expect(extractTokenFromScanInput('')).toBe('');
    expect(extractTokenFromScanInput(null)).toBe('');
  });
});

describe('gradeQuestions', () => {
  const questions = [
    { difficulty: 'Easy', points: 2, option_a: 'Alpha', option_b: 'Beta', correct_answer: 'A' },
    { difficulty: 'Medium', points: 3, option_a: '5', option_b: '10', correct_answer: 'B' },
    { difficulty: 'Hard', points: 4, correct_answer: 'QR-01' }, // short-text
  ];

  it('awards full points for all correct answers', () => {
    const { questionPoints, results } = gradeQuestions(questions, ['A', 'B', 'QR-01']);
    expect(questionPoints).toBe(9);
    expect(results.every((r) => r.isCorrect)).toBe(true);
  });

  it('awards 0 for all blank/wrong answers', () => {
    const { questionPoints } = gradeQuestions(questions, ['', '', '']);
    expect(questionPoints).toBe(0);
  });

  it('is case-insensitive and trims short-text answers', () => {
    const { questionPoints } = gradeQuestions(questions, ['a', 'b', '  qr-01  ']);
    expect(questionPoints).toBe(9);
  });

  it('accepts option text as well as letter for MCQ', () => {
    const { questionPoints } = gradeQuestions(questions, ['Alpha', '10', 'QR-01']);
    expect(questionPoints).toBe(9);
  });
});

describe('sortLeaderboard', () => {
  const teams = [
    { team_id: 'T02', team_name: 'B', total_score: 10, claimed_qr_count: 1, last_scored_at: 200 },
    { team_id: 'T01', team_name: 'A', total_score: 10, claimed_qr_count: 1, last_scored_at: 100 },
    { team_id: 'T03', team_name: 'C', total_score: 5, claimed_qr_count: 1, last_scored_at: 50 },
    { team_id: 'T04', team_name: 'D', total_score: 0, claimed_qr_count: 0, last_scored_at: null },
  ];

  it('sorts by score desc, tie-breaks by earliest last_scored_at', () => {
    const sorted = sortLeaderboard(teams);
    expect(sorted[0].team_id).toBe('T01'); // same score as T02, earlier timestamp
    expect(sorted[1].team_id).toBe('T02');
    expect(sorted[2].team_id).toBe('T03');
    expect(sorted[3].team_id).toBe('T04');
  });

  it('assigns ranks correctly', () => {
    const sorted = sortLeaderboard(teams).map((t, i) => ({ ...t, rank: i + 1 }));
    expect(sorted.filter((t) => t.rank <= 20).length).toBe(4);
  });
});
