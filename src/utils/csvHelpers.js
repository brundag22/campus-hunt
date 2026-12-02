import Papa from 'papaparse';
import { formatQrId, TOTAL_QR_COUNT, TOP_QUALIFIERS_COUNT } from './qrTokens.js';

const DIFFICULTY_META = {
  easy: { label: 'Easy', points: 2, order: 1 },
  medium: { label: 'Medium', points: 3, order: 2 },
  hard: { label: 'Hard', points: 4, order: 3 },
};

function normalizeHeader(header) {
  return String(header ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function parseCsvText(csvText) {
  return new Promise((resolve, reject) => {
    Papa.parse(csvText, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: normalizeHeader,
      complete: (results) => resolve(results),
      error: (err) => reject(err),
    });
  });
}

export async function parseCandidatesCsv(fileOrText) {
  const text = typeof fileOrText === 'string' ? fileOrText : await fileOrText.text();
  const parsed = await parseCsvText(text);

  const warnings = [];
  const errors = [];
  const teamsMap = new Map();

  if (parsed.errors?.length) {
    parsed.errors.forEach((e) => warnings.push(`Row ${e.row ?? '?'}: ${e.message}`));
  }

  const fields = parsed.meta?.fields || [];
  if (!fields.includes('team_id') || !fields.includes('team_name')) {
    errors.push('CSV must include Team_ID and Team_Name columns.');
    return { teams: [], warnings, errors };
  }

  parsed.data.forEach((row, idx) => {
    const rowNum = idx + 2;
    const teamId = String(row.team_id ?? '').trim();
    const teamName = String(row.team_name ?? '').trim();
    const member1 = String(row.member_1 ?? '').trim();
    const member2 = String(row.member_2 ?? '').trim();

    if (!teamId && !teamName) return;

    if (!teamId) {
      warnings.push(`Row ${rowNum}: Skipped because Team_ID is empty.`);
      return;
    }
    if (!teamName) {
      warnings.push(`Row ${rowNum} (${teamId}): Missing Team_Name, using Team_ID as fallback.`);
    }
    if (teamsMap.has(teamId)) {
      warnings.push(`Row ${rowNum}: Duplicate Team_ID "${teamId}" overwrote earlier entry.`);
    }

    teamsMap.set(teamId, {
      team_id: teamId,
      team_name: teamName || teamId,
      member_1: member1,
      member_2: member2,
      total_score: 0,
      claimed_qr_count: 0,
      last_scored_at: null,
    });
  });

  if (teamsMap.size === 0 && errors.length === 0) {
    errors.push('No valid team rows found in the uploaded CSV.');
  }

  return {
    teams: Array.from(teamsMap.values()),
    warnings,
    errors,
  };
}

export async function parseQuestionsCsv(fileOrText) {
  const text = typeof fileOrText === 'string' ? fileOrText : await fileOrText.text();
  const parsed = await parseCsvText(text);

  const warnings = [];
  const errors = [];
  const byQr = new Map();

  if (parsed.errors?.length) {
    parsed.errors.forEach((e) => warnings.push(`Row ${e.row ?? '?'}: ${e.message}`));
  }

  const fields = parsed.meta?.fields || [];
  const required = ['qr_number', 'difficulty', 'question_text', 'correct_answer'];
  const missing = required.filter((col) => !fields.includes(col));
  if (missing.length > 0) {
    errors.push(`CSV missing required columns: ${missing.join(', ')}`);
    return { questionsByQr: {}, warnings, errors, totalQuestions: 0 };
  }

  let totalQuestions = 0;

  parsed.data.forEach((row, idx) => {
    const rowNum = idx + 2;
    const qrInfo = formatQrId(row.qr_number);
    if (!qrInfo) {
      if (String(row.qr_number ?? '').trim()) {
        warnings.push(`Row ${rowNum}: Invalid QR_Number "${row.qr_number}" (must be 1–50).`);
      }
      return;
    }

    const diffRaw = String(row.difficulty ?? '').trim().toLowerCase();
    const diffMeta = DIFFICULTY_META[diffRaw];
    if (!diffMeta) {
      warnings.push(`Row ${rowNum} (${qrInfo.qrId}): Unknown Difficulty "${row.difficulty}". Expected Easy, Medium, or Hard.`);
      return;
    }

    const questionText = String(row.question_text ?? '').trim();
    const correctAnswer = String(row.correct_answer ?? '').trim();
    if (!questionText || !correctAnswer) {
      warnings.push(`Row ${rowNum} (${qrInfo.qrId}): Missing Question_Text or Correct_Answer.`);
      return;
    }

    const questionObj = {
      difficulty: diffMeta.label,
      points: diffMeta.points,
      order: diffMeta.order,
      question_text: questionText,
      option_a: String(row.option_a ?? '').trim(),
      option_b: String(row.option_b ?? '').trim(),
      option_c: String(row.option_c ?? '').trim(),
      option_d: String(row.option_d ?? '').trim(),
      correct_answer: correctAnswer,
    };

    if (!byQr.has(qrInfo.qrId)) {
      byQr.set(qrInfo.qrId, []);
    }
    byQr.get(qrInfo.qrId).push(questionObj);
    totalQuestions += 1;
  });

  const questionsByQr = {};
  for (const [qrId, qList] of byQr.entries()) {
    const sorted = [...qList].sort((a, b) => a.order - b.order);
    let selected = sorted;
    if (sorted.length > 3) {
      // Enforce strictly 3 questions per QR: prefer 1 Easy, 1 Medium, 1 Hard
      const picked = [];
      for (const diff of ['Easy', 'Medium', 'Hard']) {
        const match = sorted.find((q) => q.difficulty === diff && !picked.includes(q));
        if (match) picked.push(match);
      }
      for (const q of sorted) {
        if (picked.length >= 3) break;
        if (!picked.includes(q)) picked.push(q);
      }
      selected = picked.sort((a, b) => a.order - b.order);
      warnings.push(`${qrId}: Had ${sorted.length} rows; capped at 3 questions total.`);
    } else if (sorted.length < 3) {
      warnings.push(`${qrId}: Has ${sorted.length} question(s) instead of 3.`);
    }
    questionsByQr[qrId] = selected.map(({ order, ...rest }) => rest);
  }

  if (totalQuestions === 0 && errors.length === 0) {
    errors.push('No valid questions found in the uploaded CSV.');
  }

  return { questionsByQr, warnings, errors, totalQuestions };
}

export function sortLeaderboard(teams) {
  return [...teams].sort((a, b) => {
    const scoreDiff = (b.total_score || 0) - (a.total_score || 0);
    if (scoreDiff !== 0) return scoreDiff;

    const aTime = typeof a.last_scored_at === 'number' ? a.last_scored_at : Number.POSITIVE_INFINITY;
    const bTime = typeof b.last_scored_at === 'number' ? b.last_scored_at : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) return aTime - bTime;

    const qrDiff = (b.claimed_qr_count || 0) - (a.claimed_qr_count || 0);
    if (qrDiff !== 0) return qrDiff;

    return String(a.team_id || '').localeCompare(String(b.team_id || ''));
  });
}

export function formatTimestamp(epochMs) {
  if (!epochMs || typeof epochMs !== 'number') return '—';
  const d = new Date(epochMs);
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function triggerCsvDownload(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadCandidatesTemplate() {
  const sampleNames = [
    ['T01', 'Byte Bandits', 'Aarav Sharma', 'Diya Nair'],
    ['T02', 'Quantum Sparks', 'Rohan Verma', 'Meera Iyer'],
    ['T03', 'Circuit Breakers', 'Kabir Patel', 'Ananya Rao'],
    ['T04', 'Null Pointers', 'Vikram Joshi', 'Sanya Gupta'],
    ['T05', 'Pixel Pioneers', 'Aditya Menon', 'Kavya Reddy'],
    ['T06', 'Logic Loopers', 'Siddharth Roy', 'Neha Kulkarni'],
    ['T07', 'Cloud Chasers', 'Arjun Das', 'Priya Singh'],
    ['T08', 'Binary Blazers', 'Devansh Kapoor', 'Tanvi Deshmukh'],
    ['T09', 'Syntax Ninjas', 'Karan Malhotra', 'Riya Banerjee'],
    ['T10', 'Kernel Kings', 'Pranav Hegde', 'Ishita Bose'],
    ['T11', 'Cache Crusaders', 'Nikhil Bhat', 'Shreya Jain'],
    ['T12', 'Data Drifters', 'Harsh Agarwal', 'Pooja Pillai'],
    ['T13', 'Stack Overflowers', 'Yashwant Kulkarni', 'Aditi Chawla'],
    ['T14', 'Algo Aces', 'Manav Saxena', 'Nandini Krishnan'],
    ['T15', 'Cipher Squad', 'Varun Shetty', 'Sneha Mishra'],
    ['T16', 'Hash Hackers', 'Rishi Tiwari', 'Aishwarya Menon'],
    ['T17', 'Vector Voyagers', 'Gaurav Choudhary', 'Simran Kaur'],
    ['T18', 'Packet Phantoms', 'Omkar Deshpande', 'Divya Srinivasan'],
    ['T19', 'Shell Shockers', 'Tushar Khanna', 'Kritika Sen'],
    ['T20', 'Debug Dynamos', 'Saurabh Gokhale', 'Bhavna Joshi'],
    ['T21', 'Thread Runners', 'Vivek Nambiar', 'Anjali Dubey'],
    ['T22', 'Compiler Crew', 'Kunal Bansal', 'Mansi Gokhale'],
    ['T23', 'Bitwise Builders', 'Tejas Pawar', 'Roshni Menon'],
    ['T24', 'Graph Geeks', 'Akash Tripathi', 'Zoya Khan'],
    ['T25', 'Node Navigators', 'Parth Kulkarni', 'Ira Deshmukh'],
  ];

  const rows = sampleNames.map(([Team_ID, Team_Name, Member_1, Member_2]) => ({
    Team_ID,
    Team_Name,
    Member_1,
    Member_2,
  }));

  const csv = Papa.unparse(rows);
  triggerCsvDownload('candidates_template.csv', csv);
}

export function downloadQuestionsTemplate() {
  const rows = [];
  for (let i = 1; i <= TOTAL_QR_COUNT; i++) {
    const qrLabel = `QR-${String(i).padStart(2, '0')}`;
    rows.push({
      QR_Number: qrLabel,
      Difficulty: 'Easy',
      Question_Text: `Checkpoint ${i} (Easy): Which protocol secures web traffic with encryption?`,
      Option_A: 'HTTP',
      Option_B: 'HTTPS',
      Option_C: 'FTP',
      Option_D: 'Telnet',
      Correct_Answer: 'B',
    });
    rows.push({
      QR_Number: qrLabel,
      Difficulty: 'Medium',
      Question_Text: `Checkpoint ${i} (Medium): What is (${i} * 3) + 7?`,
      Option_A: String(i * 3 + 5),
      Option_B: String(i * 3 + 7),
      Option_C: String(i * 3 + 9),
      Option_D: String(i * 3 + 11),
      Correct_Answer: 'B',
    });
    rows.push({
      QR_Number: qrLabel,
      Difficulty: 'Hard',
      Question_Text: `Checkpoint ${i} (Hard Short-Text): Type the checkpoint code "${qrLabel}" to verify.`,
      Option_A: '',
      Option_B: '',
      Option_C: '',
      Option_D: '',
      Correct_Answer: qrLabel,
    });
  }

  const csv = Papa.unparse(rows);
  triggerCsvDownload('questions_template_50qr.csv', csv);
}

export function exportLeaderboardCsv(teams, { topOnly = false } = {}) {
  const sorted = sortLeaderboard(teams);
  const slice = topOnly ? sorted.slice(0, TOP_QUALIFIERS_COUNT) : sorted;

  const rows = slice.map((t, index) => {
    const rank = index + 1;
    const qualified = rank <= TOP_QUALIFIERS_COUNT && (t.total_score || 0) > 0;
    return {
      Rank: rank,
      Team_ID: t.team_id,
      Team_Name: t.team_name,
      Member_1: t.member_1 || '',
      Member_2: t.member_2 || '',
      Claimed_QR_Count: t.claimed_qr_count || 0,
      Total_Score: t.total_score || 0,
      Last_Scored_At: t.last_scored_at ? new Date(t.last_scored_at).toISOString() : '',
      Qualification_Status: rank <= TOP_QUALIFIERS_COUNT ? (qualified ? 'QUALIFIED_ROUND_2' : 'TOP_20_PENDING_SCORE') : 'NOT_QUALIFIED',
    };
  });

  const csv = Papa.unparse(rows);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  triggerCsvDownload(topOnly ? `campus_hunt_top20_${stamp}.csv` : `campus_hunt_standings_${stamp}.csv`, csv);
}
