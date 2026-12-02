export const TOTAL_QR_COUNT = 50;
export const LOCK_DURATION_MS = 120 * 1000; // 2 minutes (120 seconds)
export const MAX_SCORE = 500;
export const TOP_QUALIFIERS_COUNT = 20;

export function formatQrId(numOrStr) {
  const match = String(numOrStr ?? '').match(/(\d+)/);
  if (!match) return null;
  const n = parseInt(match[1], 10);
  if (Number.isNaN(n) || n < 1 || n > TOTAL_QR_COUNT) return null;
  return {
    qrNumber: n,
    qrId: `QR-${String(n).padStart(2, '0')}`,
  };
}

export function generateSecretToken(qrNumber) {
  const pad = String(qrNumber).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomPart = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      randomPart += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      randomPart += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `CH1-${pad}-${randomPart}`;
}

export function extractTokenFromScanInput(rawInput) {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) return '';

  // Check if input is a full URL or query string containing ?qr=TOKEN
  try {
    if (trimmed.includes('://') || trimmed.startsWith('?') || trimmed.includes('qr=')) {
      const urlStr = trimmed.startsWith('?')
        ? `https://placeholder.local/${trimmed}`
        : trimmed.includes('://')
        ? trimmed
        : `https://placeholder.local/?${trimmed}`;
      const url = new URL(urlStr);
      const qrParam = url.searchParams.get('qr');
      if (qrParam) return qrParam.trim();
    }
  } catch {
    // Fall back to regex extraction
  }

  const paramMatch = trimmed.match(/[?&]qr=([^&#\s]+)/i);
  if (paramMatch && paramMatch[1]) {
    return decodeURIComponent(paramMatch[1]).trim();
  }

  return trimmed;
}

export function buildQrUrl(token, origin = typeof window !== 'undefined' ? window.location.origin : '') {
  const basePath = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
    ? import.meta.env.BASE_URL
    : '/';
  const normalizedBasePath = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const base = origin ? `${origin}${normalizedBasePath}` : normalizedBasePath;
  return `${base}?qr=${encodeURIComponent(token)}`;
}

export function createInitialQrDocs() {
  const list = [];
  for (let i = 1; i <= TOTAL_QR_COUNT; i++) {
    const qrId = `QR-${String(i).padStart(2, '0')}`;
    list.push({
      qr_id: qrId,
      qr_number: i,
      token: generateSecretToken(i),
      status: 'AVAILABLE',
      locked_by_team_id: null,
      locked_by_team_name: null,
      locked_at: null,
      lock_expires_at: null,
      claimed_by_team_id: null,
      claimed_by_team_name: null,
      completed_at: null,
      question_points_awarded: 0,
      total_points_awarded: 0,
      submission_results: [],
      questions: buildDefaultQuestionsForQr(qrId, i),
    });
  }
  return list;
}

export function buildDefaultQuestionsForQr(qrId, qrNum) {
  return [
    {
      difficulty: 'Easy',
      points: 2,
      question_text: `[${qrId}] Placeholder Easy Question #${qrNum}: Upload Questions CSV in Organizer tab to replace.`,
      option_a: 'Alpha',
      option_b: 'Beta',
      option_c: 'Gamma',
      option_d: 'Delta',
      correct_answer: 'A',
    },
    {
      difficulty: 'Medium',
      points: 3,
      question_text: `[${qrId}] Placeholder Medium Question #${qrNum}: What is ${qrNum} × 2 + 10?`,
      option_a: String(qrNum * 2 + 8),
      option_b: String(qrNum * 2 + 10),
      option_c: String(qrNum * 2 + 12),
      option_d: String(qrNum * 2 + 14),
      correct_answer: 'B',
    },
    {
      difficulty: 'Hard',
      points: 4,
      question_text: `[${qrId}] Placeholder Hard Short-Text #${qrNum}: Type the QR code ID (e.g. ${qrId}).`,
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_answer: qrId,
    },
  ];
}
