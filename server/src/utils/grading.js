// Shared grading helper (supports MCQ A/B/C/D or option text, plus trimmed case-insensitive short text)
export function gradeQuestions(questions, userAnswers = []) {
  let questionPoints = 0;
  const results = (questions || []).map((q, idx) => {
    const rawUser = String(userAnswers[idx] ?? '').trim();
    const normUser = rawUser.toLowerCase();
    const rawCorrect = String(q.correct_answer ?? '').trim();
    const normCorrect = rawCorrect.toLowerCase();

    const hasOptions = Boolean(q.option_a || q.option_b || q.option_c || q.option_d);
    let isCorrect = false;

    if (normUser) {
      if (hasOptions) {
        const optionMap = {
          a: String(q.option_a ?? '').trim().toLowerCase(),
          b: String(q.option_b ?? '').trim().toLowerCase(),
          c: String(q.option_c ?? '').trim().toLowerCase(),
          d: String(q.option_d ?? '').trim().toLowerCase(),
        };

        if (normUser === normCorrect) {
          isCorrect = true;
        } else if (['a', 'b', 'c', 'd'].includes(normCorrect) && optionMap[normCorrect]) {
          // User might pass option letter or option text
          isCorrect = normUser === optionMap[normCorrect];
        } else {
          // Correct_Answer might be full option text while user submitted letter A/B/C/D
          isCorrect = Boolean(optionMap[normUser] && optionMap[normUser] === normCorrect);
        }
      } else {
        isCorrect = normUser === normCorrect;
      }
    }

    const pts = Number(q.points) || (idx === 0 ? 2 : idx === 1 ? 3 : 4);
    const earned = isCorrect ? pts : 0;
    questionPoints += earned;

    return {
      index: idx,
      difficulty: q.difficulty,
      points: pts,
      userAnswer: rawUser,
      correctAnswer: rawCorrect,
      isCorrect,
      earned,
    };
  });

  return { questionPoints, results };
}
