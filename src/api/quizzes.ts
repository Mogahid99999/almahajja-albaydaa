/**
 * Quiz data access — الاختبارات (Feature 12, PRD §12).
 *
 * The student side never touches quiz content tables directly: questions and
 * options (answer key stripped) come exclusively through the SECURITY DEFINER
 * RPCs in migration 0017, and grading happens server-side on submit. Admin
 * CRUD is direct table access gated by is_admin() RLS (attachments pattern).
 * While `USE_MOCK` is true everything returns inert empty shapes (buddy
 * pattern). Components never call supabase directly (CLAUDE.md).
 */
import { USE_MOCK } from '@/config';
import { deriveAvailability } from '@/components/quiz/quizAvailability';
import { supabase } from '@/lib/supabase';
import type {
  AdminAttemptDetail,
  AdminPendingGrading,
  AdminQuizDetail,
  AdminQuizResultRow,
  AdminQuizRow,
  AdminQuizSummary,
  MyQuizStats,
  QuizAttemptData,
  QuizCard,
  QuizInput,
  QuizIntro,
  QuizQuestionInput,
  QuizResult,
  QuizStatus,
  QuizWrittenGrade,
} from './types';

export type {
  AdminAttemptDetail,
  AdminPendingGrading,
  AdminQuizDetail,
  AdminQuizResultRow,
  AdminQuizRow,
  AdminQuizSummary,
  MyQuizStats,
  QuizAttemptData,
  QuizCard,
  QuizInput,
  QuizIntro,
  QuizQuestionInput,
  QuizResult,
  QuizStatus,
  QuizWrittenGrade,
} from './types';

// ─── Student ─────────────────────────────────────────────────────────────────

/** Row shape of get_section_quizzes / get_quiz_intro, also embedded in the
 *  get_section_page RPC (V10) — the section-page mapper reuses mapCard below. */
export type RawStatusRow = {
  id: string;
  title: string;
  description: string | null;
  pass_score: number;
  time_limit_sec: number | null;
  max_attempts: number | null;
  sort_order: number;
  question_count: number;
  total_score: number;
  attempts_used: number;
  attempts_left: number | null;
  best_score: number | null;
  passed: boolean;
  in_progress_attempt_id: string | null;
  last_result_attempt_id: string | null;
  availability: import('./types').QuizAvailability;
  available_from: string | null;
  available_until: string | null;
  /** 0166 — absent from older servers. */
  pending_review?: boolean;
};

function deriveStatus(r: RawStatusRow): QuizStatus {
  if (r.in_progress_attempt_id) return 'in_progress';
  if (r.passed) return 'passed';
  // A submitted attempt awaiting a grader: no result yet, so neither failed
  // nor exhausted (0166).
  if (r.pending_review) return 'pending_review';
  if ((r.attempts_used ?? 0) === 0) return 'not_started';
  if (r.attempts_left === 0) return 'exhausted';
  return 'failed';
}

export function mapCard(r: RawStatusRow): QuizCard {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    questionCount: r.question_count ?? 0,
    totalScore: r.total_score ?? 0,
    passScore: r.pass_score,
    timeLimitSec: r.time_limit_sec,
    maxAttempts: r.max_attempts,
    attemptsUsed: r.attempts_used ?? 0,
    attemptsLeft: r.attempts_left,
    bestScore: r.best_score,
    status: deriveStatus(r),
    inProgressAttemptId: r.in_progress_attempt_id,
    lastResultAttemptId: r.last_result_attempt_id,
    order: r.sort_order ?? 0,
    availability: r.availability ?? 'open',
    availableFrom: r.available_from,
    availableUntil: r.available_until,
  };
}

/** Published quizzes of one section node, with the caller's personal status. */
export async function getSectionQuizzes(sectionId: string): Promise<QuizCard[]> {
  if (USE_MOCK) return [];
  const { data, error } = await supabase.rpc('get_section_quizzes', {
    p_section_id: sectionId,
  });
  if (error) throw error;
  return ((data ?? []) as RawStatusRow[]).map(mapCard);
}

/** Pre-quiz intro (§12.2), or null when unpublished/missing. */
export async function getQuizIntro(quizId: string): Promise<QuizIntro | null> {
  if (USE_MOCK) return null;
  const { data, error } = await supabase.rpc('get_quiz_intro', {
    p_quiz_id: quizId,
  });
  if (error) throw error;
  const r = (data as (RawStatusRow & { section_id: string; section_title: string })[])?.[0];
  if (!r) return null;
  return {
    ...mapCard(r),
    sectionId: r.section_id,
    sectionTitle: r.section_title,
  };
}

/** The statement to accept before this quiz, or null when it needs none (0175). */
export async function getQuizIntegrity(quizId: string): Promise<{ version: number; body: string } | null> {
  if (USE_MOCK) return null;
  const { data, error } = await supabase.rpc('get_quiz_integrity', { p_quiz_id: quizId });
  if (error) throw error;
  return (data ?? null) as { version: number; body: string } | null;
}

/** Start (or resume) an attempt — gates + max_attempts enforced server-side. */
export async function startAttempt(quizId: string, integrityVersion?: number): Promise<string> {
  if (USE_MOCK) return '';
  const { data, error } = await supabase.rpc('start_quiz_attempt', {
    p_quiz_id: quizId,
    ...(integrityVersion == null ? {} : { p_integrity_version: integrityVersion }),
  });
  if (error) throw error;
  return data as string;
}

/** Solver payload: questions + options WITHOUT the answer key, saved answers. */
export async function getAttemptQuestions(attemptId: string): Promise<QuizAttemptData> {
  if (USE_MOCK) {
    return {
      attemptId,
      quizId: '',
      quizTitle: '',
      timeLimitSec: null,
      remainingSec: null,
      submittedAt: null,
      questions: [],
    };
  }
  const { data, error } = await supabase.rpc('get_attempt_questions', {
    p_attempt_id: attemptId,
  });
  if (error) throw error;
  return data as unknown as QuizAttemptData;
}

/** Save one answer (upsert; server refuses saves after the deadline). */
export async function saveAnswer(
  attemptId: string,
  questionId: string,
  optionId: string,
): Promise<void> {
  if (USE_MOCK) return;
  const { error } = await supabase.rpc('save_quiz_answer', {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_option_id: optionId,
  });
  if (error) throw error;
}

/** Save one written answer (upsert; empty text clears it; 0166). */
export async function saveTextAnswer(
  attemptId: string,
  questionId: string,
  text: string,
): Promise<void> {
  if (USE_MOCK) return;
  const { error } = await supabase.rpc('save_quiz_text_answer', {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_text: text,
  });
  if (error) throw error;
}

/** Grade server-side and finalize (idempotent on double-submit). A quiz with
 *  written questions comes back `gradingStatus: 'pending'` instead (0166). */
export async function submitAttempt(attemptId: string): Promise<QuizResult> {
  if (USE_MOCK) return emptyResult(attemptId);
  const { data, error } = await supabase.rpc('submit_quiz_attempt', {
    p_attempt_id: attemptId,
  });
  if (error) throw error;
  return data as unknown as QuizResult;
}

/**
 * Send every answer and finish the attempt in one transaction (0174). Safe to
 * repeat: an attempt already submitted returns its result unchanged.
 */
export async function finalizeAttempt(
  attemptId: string,
  answers: { questionId: string; optionId?: string; text?: string }[],
  clientFinishedAt: string | null,
): Promise<QuizResult> {
  if (USE_MOCK) return emptyResult(attemptId);
  const { data, error } = await supabase.rpc('finalize_quiz_attempt', {
    p_attempt_id: attemptId,
    p_answers: answers,
    ...(clientFinishedAt ? { p_client_finished_at: clientFinishedAt } : {}),
  });
  if (error) throw error;
  return data as unknown as QuizResult;
}

/** The signed-in account, read from the device: works with no connection. */
export async function getSessionUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/** Re-open the result of an own, already-submitted attempt. */
export async function getAttemptResult(attemptId: string): Promise<QuizResult> {
  if (USE_MOCK) return emptyResult(attemptId);
  const { data, error } = await supabase.rpc('get_attempt_result', {
    p_attempt_id: attemptId,
  });
  if (error) throw error;
  return data as unknown as QuizResult;
}

/** Quiet Journey line (§12.4): personal attempted/passed counts. */
export async function getMyQuizStats(): Promise<MyQuizStats> {
  if (USE_MOCK) return { attempted: 0, passed: 0 };
  const { data, error } = await supabase.rpc('get_my_quiz_stats');
  if (error) throw error;
  const r = data?.[0];
  return { attempted: r?.attempted ?? 0, passed: r?.passed ?? 0 };
}

function emptyResult(attemptId: string): QuizResult {
  return {
    attemptId,
    quizId: '',
    quizTitle: '',
    submittedAt: null,
    showResult: false,
    showCorrectAnswers: false,
    attemptsLeft: null,
    canRetry: false,
    questionCount: 0,
    score: null,
    passed: null,
    totalScore: null,
    passScore: null,
    correctCount: null,
    wrongCount: null,
    details: null,
    gradingStatus: null,
    hasWritten: false,
  };
}

// ─── Home card (0185) ────────────────────────────────────────────────────────

/** A quiz the admin pinned on Home (owner 2026-12-14), as the card shows it. */
export type HomeQuiz = {
  id: string;
  title: string;
  sectionTitle: string;
  questionCount: number;
  /** 'done' = I submitted it (a written answer may still await grading). */
  status: 'none' | 'done';
  /** My best score in %, null until there is one. */
  percent: number | null;
};

/** get_home_quizzes (0185): pinned + published + open quizzes I may see, newest pin first, ≤ 3. */
export async function getHomeQuizzes(): Promise<HomeQuiz[]> {
  if (USE_MOCK) return [];
  const { data, error } = await supabase.rpc('get_home_quizzes' as never);
  if (error) throw error;
  const rows = (data ?? []) as {
    quiz_id: string;
    title: string;
    section_title: string | null;
    question_count: number | null;
    my_status: string | null;
    my_percent: number | null;
  }[];
  return rows.map((r) => ({
    id: r.quiz_id,
    title: r.title,
    sectionTitle: r.section_title ?? '',
    questionCount: r.question_count ?? 0,
    status: r.my_status === 'done' ? 'done' : 'none',
    percent: typeof r.my_percent === 'number' ? r.my_percent : null,
  }));
}

/** Admin: put a quiz on Home (or take it off). Quiz managers only (server-checked). */
export async function setQuizHomePinned(quizId: string, pinned: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_set_quiz_home_pinned' as never, { p_quiz: quizId, p_pinned: pinned } as never);
  if (error) throw error;
}

// ─── Admin ───────────────────────────────────────────────────────────────────

/** All quizzes (drafts included) with question counts, newest first. */
export async function adminListQuizzes(): Promise<AdminQuizRow[]> {
  if (USE_MOCK) return [];
  const { data, error } = await supabase
    .from('quizzes')
    .select('id, title, status, pass_score, order, updated_at, section_id, availability_mode, available_from, available_until, home_pinned_at, sections(title), quiz_questions(count)')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const section = Array.isArray(r.sections) ? r.sections[0] : (r.sections as any);
    const counts = r.quiz_questions as unknown as { count: number }[] | null;
    const mode = ((r as any).availability_mode ?? 'open') as AdminQuizRow['availabilityMode'];
    const from = ((r as any).available_from ?? null) as string | null;
    const until = ((r as any).available_until ?? null) as string | null;
    return {
      id: r.id,
      title: r.title,
      sectionId: r.section_id,
      sectionTitle: section?.title ?? null,
      status: r.status as 'draft' | 'published',
      questionCount: counts?.[0]?.count ?? 0,
      passScore: r.pass_score,
      order: r.order,
      updatedAt: r.updated_at,
      availabilityMode: mode,
      availability: deriveAvailability(mode, from, until),
      availableFrom: from,
      availableUntil: until,
      homePinned: !!(r as any).home_pinned_at,
    };
  });
}

/** Full quiz incl. questions/options + answer key, for the editor. */
export async function adminGetQuiz(quizId: string): Promise<AdminQuizDetail> {
  if (USE_MOCK) throw new Error('غير متاح');
  const [{ data: quiz, error: qErr }, { data: questions, error: quErr }] = await Promise.all([
    supabase
      .from('quizzes')
      .select('id, section_id, title, description, pass_score, time_limit_sec, max_attempts, show_result, show_correct_answers, status, order, availability_mode, available_from, available_until')
      .eq('id', quizId)
      .single(),
    supabase
      .from('quiz_questions')
      .select('id, text, points, order, kind, model_answer, quiz_options(id, text, is_correct, order)')
      .eq('quiz_id', quizId)
      .order('order'),
  ]);
  if (qErr || !quiz) throw qErr ?? new Error('quiz not found');
  if (quErr) throw quErr;
  return {
    id: quiz.id,
    sectionId: quiz.section_id,
    title: quiz.title,
    description: quiz.description,
    passScore: quiz.pass_score,
    timeLimitSec: quiz.time_limit_sec,
    maxAttempts: quiz.max_attempts,
    showResult: quiz.show_result,
    showCorrectAnswers: quiz.show_correct_answers,
    status: quiz.status as 'draft' | 'published',
    order: quiz.order,
    availabilityMode: ((quiz as any).availability_mode ?? 'open') as QuizInput['availabilityMode'],
    availableFrom: ((quiz as any).available_from ?? null) as string | null,
    availableUntil: ((quiz as any).available_until ?? null) as string | null,
    questions: (questions ?? []).map((q) => ({
      id: q.id,
      text: q.text,
      points: q.points,
      order: q.order,
      kind: (((q as any).kind ?? 'mcq') as QuizQuestionInput['kind']),
      modelAnswer: ((q as any).model_answer ?? null) as string | null,
      options: (q.quiz_options ?? [])
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((o) => ({
          id: o.id,
          text: o.text,
          isCorrect: o.is_correct,
          order: o.order,
        })),
    })),
  };
}

/**
 * Diff-upsert questions/options instead of delete-and-recreate: rows that keep
 * their id survive, so existing student attempt answers (FK cascade) aren't
 * wiped by an unrelated edit.
 *
 * Batched (2026-11-17): the old loop sent one request per question and per
 * option — a 20-question quiz took ~100 requests and ~55 s on the admin web.
 * Now it is at most 7 requests whatever the quiz size: read once, delete the
 * removed rows, then upsert existing rows and insert new ones in bulk.
 */
async function writeQuestions(quizId: string, questions: QuizQuestionInput[]): Promise<void> {
  const { data: existing, error: exErr } = await supabase
    .from('quiz_questions')
    .select('id, quiz_options(id)')
    .eq('quiz_id', quizId);
  if (exErr) throw exErr;
  const rows = (existing ?? []) as { id: string; quiz_options: { id: string }[] | null }[];

  const keepQ = new Set(questions.filter((q) => q.id).map((q) => q.id!));
  const removedQ = rows.map((r) => r.id).filter((id) => !keepQ.has(id));
  // Options of the questions that stay, minus the ones still in the editor.
  const keepO = new Set(questions.flatMap((q) => q.options.filter((o) => o.id).map((o) => o.id!)));
  const removedO = rows
    .filter((r) => keepQ.has(r.id))
    .flatMap((r) => (r.quiz_options ?? []).map((o) => o.id))
    .filter((id) => !keepO.has(id));

  if (removedQ.length > 0) {
    const { error } = await supabase.from('quiz_questions').delete().in('id', removedQ);
    if (error) throw error;
  }
  if (removedO.length > 0) {
    const { error } = await supabase.from('quiz_options').delete().in('id', removedO);
    if (error) throw error;
  }

  const questionRow = (q: QuizQuestionInput) => ({
    quiz_id: quizId,
    text: q.text,
    points: q.points,
    order: q.order,
    kind: q.kind,
    model_answer: q.modelAnswer,
  });
  const kept = questions.filter((q) => q.id);
  const added = questions.filter((q) => !q.id);

  if (kept.length > 0) {
    const { error } = await supabase
      .from('quiz_questions')
      .upsert(kept.map((q) => ({ id: q.id!, ...questionRow(q) })), { onConflict: 'id' });
    if (error) throw error;
  }

  // New questions get their ids back keyed by `order`, which is unique within
  // one save (the editor sends 0..n-1), so the result order doesn't matter.
  const idByOrder = new Map<number, string>();
  if (added.length > 0) {
    const { data, error } = await supabase
      .from('quiz_questions')
      .insert(added.map(questionRow))
      .select('id, order');
    if (error || !data) throw error ?? new Error('insert questions failed');
    for (const r of data as { id: string; order: number }[]) idByOrder.set(r.order, r.id);
  }

  const keptOptions: { id: string; question_id: string; text: string; is_correct: boolean; order: number }[] = [];
  const newOptions: { question_id: string; text: string; is_correct: boolean; order: number }[] = [];
  for (const q of questions) {
    const questionId = q.id ?? idByOrder.get(q.order);
    if (!questionId) throw new Error('insert questions failed');
    for (const o of q.options) {
      const row = { question_id: questionId, text: o.text, is_correct: o.isCorrect, order: o.order };
      if (o.id) keptOptions.push({ id: o.id, ...row });
      else newOptions.push(row);
    }
  }
  if (keptOptions.length > 0) {
    const { error } = await supabase.from('quiz_options').upsert(keptOptions, { onConflict: 'id' });
    if (error) throw error;
  }
  if (newOptions.length > 0) {
    const { error } = await supabase.from('quiz_options').insert(newOptions);
    if (error) throw error;
  }
}

/** 0181: the column is written only when the publish confirmation chose. */
function notifyColumn(input: QuizInput): { notify_on_publish?: boolean } {
  return input.notifyOnPublish === undefined ? {} : { notify_on_publish: input.notifyOnPublish };
}

/** Admin: create a quiz with its questions. Returns the new quiz id. */
export async function createQuiz(input: QuizInput, questions: QuizQuestionInput[]): Promise<string> {
  if (USE_MOCK) return '';
  const { data, error } = await supabase
    .from('quizzes')
    .insert({
      section_id: input.sectionId,
      title: input.title,
      description: input.description,
      pass_score: input.passScore,
      time_limit_sec: input.timeLimitSec,
      max_attempts: input.maxAttempts,
      show_result: input.showResult,
      show_correct_answers: input.showCorrectAnswers,
      status: input.status,
      order: input.order,
      availability_mode: input.availabilityMode,
      available_from: input.availabilityMode === 'scheduled' ? input.availableFrom : null,
      available_until: input.availabilityMode === 'scheduled' ? input.availableUntil : null,
      ...notifyColumn(input),
    })
    .select('id')
    .single();
  if (error || !data) throw error ?? new Error('create quiz failed');
  await writeQuestions(data.id, questions);
  return data.id;
}

/** Admin: update a quiz + diff-upsert its questions. */
export async function updateQuiz(
  quizId: string,
  input: QuizInput,
  questions: QuizQuestionInput[],
): Promise<void> {
  if (USE_MOCK) return;
  const { error } = await supabase
    .from('quizzes')
    .update({
      section_id: input.sectionId,
      title: input.title,
      description: input.description,
      pass_score: input.passScore,
      time_limit_sec: input.timeLimitSec,
      max_attempts: input.maxAttempts,
      show_result: input.showResult,
      show_correct_answers: input.showCorrectAnswers,
      status: input.status,
      order: input.order,
      availability_mode: input.availabilityMode,
      available_from: input.availabilityMode === 'scheduled' ? input.availableFrom : null,
      available_until: input.availabilityMode === 'scheduled' ? input.availableUntil : null,
      ...notifyColumn(input),
    })
    .eq('id', quizId);
  if (error) throw error;
  await writeQuestions(quizId, questions);
}

/**
 * Admin/sheikh/publisher quick availability change from the list — open or
 * close a quiz in one tap without opening the editor. Scheduling a window is
 * done in the editor (needs the date pickers), so this only flips open/closed.
 */
export async function setQuizAvailability(
  quizId: string,
  mode: 'open' | 'closed',
): Promise<void> {
  if (USE_MOCK) return;
  const { error } = await supabase
    .from('quizzes')
    .update({ availability_mode: mode, available_from: null, available_until: null })
    .eq('id', quizId);
  if (error) throw error;
}

/** Admin: delete a quiz (questions/options/attempts cascade). */
export async function deleteQuiz(quizId: string): Promise<void> {
  if (USE_MOCK) return;
  const { error } = await supabase.from('quizzes').delete().eq('id', quizId);
  if (error) throw error;
}

/**
 * Admin: flip draft/published. `notifyOnPublish` (0181) comes from the publish
 * confirmation; undefined keeps the stored choice.
 */
export async function setQuizStatus(
  quizId: string,
  status: 'draft' | 'published',
  notifyOnPublish?: boolean,
): Promise<void> {
  if (USE_MOCK) return;
  const patch = notifyOnPublish === undefined ? { status } : { status, notify_on_publish: notifyOnPublish };
  const { error } = await supabase.from('quizzes').update(patch).eq('id', quizId);
  if (error) throw error;
}

/** §12.5 summary tiles (server-side rollup incl. not-taken followers). */
export async function getQuizResultsSummary(quizId: string): Promise<AdminQuizSummary> {
  if (USE_MOCK) {
    return {
      entered: 0,
      passedCount: 0,
      failedCount: 0,
      incompleteCount: 0,
      notTaken: 0,
      avgScore: null,
      maxScore: null,
      minScore: null,
      pendingCount: 0,
    };
  }
  const { data, error } = await supabase.rpc('get_quiz_results_summary', {
    p_quiz_id: quizId,
  });
  if (error) throw error;
  const r = data?.[0];
  return {
    entered: r?.entered ?? 0,
    passedCount: r?.passed_count ?? 0,
    failedCount: r?.failed_count ?? 0,
    incompleteCount: r?.incomplete_count ?? 0,
    notTaken: r?.not_taken ?? 0,
    avgScore: r?.avg_score != null ? Number(r.avg_score) : null,
    maxScore: r?.max_score ?? null,
    minScore: r?.min_score ?? null,
    pendingCount: (r as any)?.pending_count ?? 0,
  };
}

/** §12.5 per-student rows. */
export async function listQuizResultRows(quizId: string): Promise<AdminQuizResultRow[]> {
  if (USE_MOCK) return [];
  const { data, error } = await supabase.rpc('list_quiz_result_rows', {
    p_quiz_id: quizId,
  });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    status: r.status as AdminQuizResultRow['status'],
    bestScore: r.best_score,
    attemptsUsed: r.attempts_used,
    lastAttemptAt: r.last_attempt_at,
    lastAttemptId: r.last_attempt_id,
  }));
}

/** §12.5 drill-down: one attempt with per-question right/wrong. */
export async function getAttemptDetail(attemptId: string): Promise<AdminAttemptDetail> {
  if (USE_MOCK) throw new Error('غير متاح');
  const { data, error } = await supabase.rpc('get_attempt_detail', {
    p_attempt_id: attemptId,
  });
  if (error) throw error;
  return data as unknown as AdminAttemptDetail;
}

/** 0166 «بانتظار التصحيح»: every attempt whose written answers await a grader. */
export async function listPendingGradings(): Promise<AdminPendingGrading[]> {
  if (USE_MOCK) return [];
  const { data, error } = await supabase.rpc('list_pending_gradings');
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => ({
    attemptId: r.attempt_id,
    quizId: r.quiz_id,
    quizTitle: r.quiz_title,
    sectionTitle: r.section_title ?? null,
    displayName: r.display_name,
    attemptNo: r.attempt_no,
    submittedAt: r.submitted_at,
    writtenCount: r.written_count ?? 0,
  }));
}

/**
 * 0166 «اعتماد التصحيح وإرسال النتيجة». The server re-checks everything (role,
 * every written question graded, 0 ≤ points ≤ max), finalizes the score and
 * notifies the student.
 */
export async function gradeAttempt(
  attemptId: string,
  grades: QuizWrittenGrade[],
): Promise<{ score: number; totalScore: number; passScore: number; passed: boolean }> {
  if (USE_MOCK) return { score: 0, totalScore: 0, passScore: 0, passed: false };
  const { data, error } = await supabase.rpc('grade_quiz_attempt', {
    p_attempt_id: attemptId,
    p_grades: grades,
  });
  if (error) throw error;
  return data as unknown as { score: number; totalScore: number; passScore: number; passed: boolean };
}
