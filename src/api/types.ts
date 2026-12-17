/**
 * UI-facing data-transfer types returned by `src/api/*`.
 *
 * These decouple screens from the data source: identical shape whether served by
 * the mock dataset (now) or Supabase (later). Components/hooks import from here.
 */
import type { AppLectureStatus } from '@/config';
import type { AppRole } from './auth';

export type LectureProgressStatus = 'new' | 'in_progress' | 'completed';

// --- Attachments (Phase 2 · feature A) ---------------------------------------
/** PDF · كتاب · تفريغ · صورة · رابط. */
export type AttachmentType = 'pdf' | 'book' | 'transcript' | 'image' | 'link';

/** Identifies the owner of an attachment — a section node OR a lecture. */
export type AttachmentOwnerRef =
  | { kind: 'section'; id: string }
  | { kind: 'lecture'; id: string };

/** UI-facing attachment, source-agnostic (mock now / Supabase later). */
export type Attachment = {
  id: string;
  type: AttachmentType;
  title: string;
  description: string | null;
  /** Signed URL (storage) or external_url (link/book); null for transcript. */
  url: string | null;
  /** Transcript text — populated only by `getAttachment` for the in-app reader. */
  body: string | null;
  order: number;
};

/** Admin create payload (file already uploaded → storagePath, or external link). */
export type CreateAttachmentInput = {
  owner: AttachmentOwnerRef;
  type: AttachmentType;
  title: string;
  description?: string | null;
  /** external_url for link/book. */
  url?: string | null;
  /** transcript text (in-app reader). */
  body?: string | null;
  /** storage_path of a file already uploaded to the `attachments` bucket. */
  storagePath?: string | null;
};

// --- Journey · رحلتي العلمية (Phase 2 · feature C) ---------------------------
/** Weekly goal metric: lectures studied OR minutes listened. */
export type GoalMetric = 'lectures' | 'minutes';

/** The student's active weekly goal. */
export type WeeklyGoal = {
  metric: GoalMetric;
  target: number;
};

/** This week's progress toward the active goal (Sat→Fri week). */
export type WeekProgress = {
  metric: GoalMetric;
  target: number;
  /** Lectures studied this week, or whole minutes listened — per `metric`. */
  current: number;
};

/** مداومة — consecutive listening days. Longest is kept so it's never lost. */
export type Streak = {
  current: number;
  longest: number;
};

/**
 * Home StreakCard state (26.1). `todayCounted` = today reached the meaningful
 * bar (≥2 min or a completion). Recovery is open for 3 days after a break.
 */
export type StreakStatus = {
  current: number;
  todayCounted: boolean;
  recoveryAvailable: boolean;
  recoveryDaysLeft: number;
};

// --- Study buddy · رفيق الدراسة (26.2) ----------------------------------------
export type Gender = 'male' | 'female';

/** Section gender scope. 'all' (default) hides nothing; 'male'/'female' scope
 *  the section AND everything nested under it to that gender only. */
export type SectionVisibility = 'all' | 'male' | 'female';

/** «مستمر» / «منتهي» (0164) — set by the admin; null = no badge. */
export type SectionSeriesStatus = 'ongoing' | 'completed';

/** Anything else the server might send (a future value) reads as «not set». */
export function toSeriesStatus(v: unknown): SectionSeriesStatus | null {
  return v === 'ongoing' || v === 'completed' ? v : null;
}

/** The accepted buddy's card data — encouraging phrases only, never ranks. */
export type BuddyStatus = {
  buddyId: string;
  displayName: string;
  currentStreak: number;
  todayCounted: boolean;
  weekProgressPct: number;
  weeklyGoalMet: boolean;
};

/** A same-gender candidate row in the buddy search. */
export type BuddyCandidate = {
  id: string;
  displayName: string;
  currentStreak: number;
};

/** An incoming pending invitation. */
export type BuddyRequest = {
  id: string;
  fromDisplayName: string;
  createdAt: string;
};

/** A lecture row in the search screen's results. */
export type SearchLectureResult = {
  id: string;
  title: string;
  durationSec: number;
  sheikhName: string | null;
  sectionTitle: string | null;
};

/** A section row in the search screen's results. */
export type SearchSectionResult = {
  id: string;
  title: string;
  coverLetter: string | null;
};

/** A sheikh row in the search screen's results. */
export type SearchSheikhResult = {
  id: string;
  name: string;
};

/** An attachment row in the search screen's results. */
export type SearchAttachmentResult = {
  id: string;
  type: string;
  title: string;
  sectionId: string | null;
  lectureId: string | null;
  sectionTitle: string | null;
  lectureTitle: string | null;
};

/** A فائدة (lecture benefit) row in the search screen's results. */
export type SearchBenefitResult = {
  id: string;
  lectureId: string;
  lectureTitle: string;
  snippet: string;
};

/** A question row in the search screen's results. */
export type SearchQuestionResult = {
  id: string;
  scope: 'general' | 'lecture';
  lectureId: string | null;
  lectureTitle: string | null;
  bodySnippet: string;
  answerSnippet: string;
};

/** Combined search_content() response. */
export type SearchResults = {
  lectures: SearchLectureResult[];
  sections: SearchSectionResult[];
  sheikhs: SearchSheikhResult[];
  attachments: SearchAttachmentResult[];
  benefits: SearchBenefitResult[];
  questions: SearchQuestionResult[];
};

/** Everything the رحلتي العلمية page header needs, in one round-trip. */
export type JourneySummary = {
  completedLectures: number;
  totalSeconds: number;
  streak: Streak;
  /** Distinct days with any listening. */
  activeDays: number;
  week: WeekProgress;
};

/** Legacy 2-kind model (pre-V20). Retained for any old references. */
export type BadgeKind = 'completed' | 'streak';

/** Tiered badge system (V20 · §9). */
export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'diamond' | 'exceptional';

/** Tab groupings on the badges page. */
export type BadgeCategory = 'learning' | 'streak' | 'mastery' | 'notes' | 'buddy' | 'quran';

/** Worked out on the phone from the memorization record (src/hifz/model/journey.ts). */
export type QuranMetric =
  | 'quran_first'
  | 'quran_juz'
  | 'quran_cycle'
  | 'quran_week'
  | 'quran_month'
  | 'quran_exam'
  | 'quran_similar'
  | 'quran_shared';

/** Which metric a badge's threshold compares against (see src/constants/badges.ts). */
export type BadgeMetric =
  | 'lessons'
  | 'hours'
  | 'streak'
  | 'active_days'
  | 'series'
  | 'quizzes'
  | 'mastery'
  | 'benefits'
  | 'benefit_days'
  | 'buddy_start'
  | 'buddy_goals_done'
  | QuranMetric;

/** A badge catalog entry merged with this user's earned state + live progress. */
export type Badge = {
  key: string;
  titleAr: string;
  descAr: string;
  threshold: number;
  metric: BadgeMetric;
  category: BadgeCategory;
  tier: BadgeTier | null;
  earned: boolean;
  earnedAt: string | null;
  /** The user's current value for this badge's metric (for the locked progress hint). */
  progress: number;
};

/** The extra per-user metrics badge evaluation needs (get_badge_metrics, 0106). */
export type BadgeMetrics = {
  completedSeries: number;
  quizzesPassed: number;
  hasMastery: boolean;
  benefitsCount: number;
  benefitDays: number;
};

// --- Achievement celebrations · الاحتفال بالإنجازات (V20 · §15) ----------------
/**
 * Visual weight of a celebration (source §15):
 *  - 'simple' → a small card atop the screen (lesson done, today's streak, benefit,
 *    finishing your share of a buddy goal).
 *  - 'medium' → a quiet centered modal (weekly goal, a badge/tier, a quiz, 7/30 days).
 *  - 'large'  → a distinct-but-still-calm modal (series completion, 100/500 lessons,
 *    100 days, a whole section).
 */
export type CelebrationLevel = 'simple' | 'medium' | 'large';

/**
 * One achievement worth celebrating, queued for the unified celebration modal.
 *
 * `key` is the SERVER-side idempotency key (`try_claim_celebration`): a given key
 * is celebrated at most once per user, ever, across devices (migration 0104). So
 * it must be stable and unique per achievement instance — e.g. `badge:completed_25`,
 * `week:2026-W29`, `series:<id>`, `streak:30`. `iconBadgeKey`, when set, lets the
 * modal render the matching brass seal + a secondary «عرض الوسام» action.
 */
export type CelebrationEvent = {
  key: string;
  level: CelebrationLevel;
  /** Headline, e.g. «طالب العلم الفضي». */
  titleAr: string;
  /** One calm line under it, e.g. «أتممت خمسين درساً». */
  bodyAr: string;
  /** A badge key to show its seal + offer «عرض الوسام»; null for non-badge events. */
  iconBadgeKey?: string | null;
  /**
   * Optional deep-link the modal offers as a secondary action, e.g. the series
   * completion event routes to «ملخص إتمام السلسلة». `{ label, path }`; tapping
   * dismisses the modal then navigates. Non-badge events use this instead of the
   * «عرض الوسام» action.
   */
  action?: { label: string; path: string } | null;
};

// --- Notifications (Phase 2 · feature B) -------------------------------------
/**
 * درس جديد · مرفق جديد · اختبار جديد · تذكير بالمتابعة · متابعة السلسلة · تشجيع
 * بعد الإكمال · تذكير يومي.
 *
 * `new_quiz` ships even though quizzes are deferred, so the pref + payload light
 * up later with no migration. The last three are LOCAL-only (scheduled/presented
 * on-device, never stored as inbox rows): `resume_series` continues a started
 * series, `completion_praise` is the calm word after finishing a lesson, and
 * `daily_reminder` is a calm once-a-day remembrance (default ON, defers to
 * resume nudges).
 *
 * `buddy_request` is a server push+inbox type (migration 0019/0020): a student
 * is told when they're invited to be a study buddy, or when their invite is
 * accepted.
 *
 * `question_received` / `question_answered` are the V6 Q&A types (0027): the
 * sheikh is told a new question awaits; the asker is told their question was
 * answered. Both are server push+inbox, inserted inside the Q&A DEFINER RPCs.
 *
 * `streak_reminder` (V7, 0033/0035) is the server-cron المداومة keep-alive;
 * `resume_reminder` / `noncompletion_gentle` are ALSO server-cron now (0035) —
 * the device ladder was unreliable on Samsung. `beneficial_reminder` (V7,
 * 0033/0034) is the admin التذكيرات النافعة broadcast, deep-linking to its
 * detail page via `data.route`.
 */
export type NotificationType =
  | 'new_lecture'
  | 'new_attachment'
  | 'new_quiz'
  | 'beneficial_reminder'
  | 'resume_reminder'
  | 'noncompletion_gentle'
  | 'resume_series'
  | 'completion_praise'
  | 'daily_reminder'
  | 'streak_reminder'
  | 'weekly_goal'
  | 'buddy_activity'
  | 'buddy_request'
  | 'question_received'
  | 'question_answered'
  | 'content_reported'
  | 'feedback_received'
  // «البث المباشر» (V23 P5, migration 0142): a session went live (own pref),
  // a «ذكّرني» reminder (no toggle — the student asked for it), a buddy's invite
  // (gated by the buddy_activity pref).
  | 'live_start'
  | 'live_reminder'
  | 'live_invite'
  // 0166: a grader approved the written answers of a quiz attempt — a personal
  // inbox row (kept, never pruned) whose route opens that attempt's result.
  | 'quiz_graded'
  // 0170: the student's certificate was issued; opens it.
  | 'certificate_issued'
  // 0189: between two Quran companions (memorization module).
  | 'quran_companion_request'
  | 'quran_companion_activity'
  | 'quran_pair_request';

/**
 * Every notification type, in a stable order. Single source of truth for the
 * api/mock prefs resolvers (kept exhaustive — a missing DB row resolves to its
 * default) so the two never drift.
 */
export const NOTIFICATION_TYPES: NotificationType[] = [
  'new_lecture',
  'new_attachment',
  'new_quiz',
  'beneficial_reminder',
  'resume_reminder',
  'noncompletion_gentle',
  'resume_series',
  'completion_praise',
  'daily_reminder',
  'streak_reminder',
  'weekly_goal',
  'buddy_activity',
  'buddy_request',
  'question_received',
  'question_answered',
  'content_reported',
  'feedback_received',
  'live_start',
  'live_reminder',
  'live_invite',
  'quiz_graded',
  'certificate_issued',
  'quran_companion_request',
  'quran_companion_activity',
  'quran_pair_request',
];

/**
 * Default on/off when no stored pref row exists. Every type defaults ON (a
 * missing row = enabled) — including `daily_reminder`, whose calm once-a-day
 * remembrance defers to resume nudges anyway (see `_layout.tsx` re-arm). Used by
 * both the live and mock prefs resolvers.
 */
export function defaultNotificationEnabled(_type: NotificationType): boolean {
  return true;
}

/** Deep-link payload carried on a notification (exactly one target is set). */
export type NotificationData = {
  lectureId?: string;
  sectionId?: string;
  attachmentId?: string;
  /** new_quiz pushes carry the quiz id; navigation happens via `route`. */
  quizId?: string;
  /** Resume notifications carry the paused second → player opens there (§8). */
  positionSec?: number;
  /** An explicit route to push (e.g. weekly-goal → '/(student)/journey'). */
  route?: string;
  /** live_* notifications (0142): the session; navigation happens via `route` ('/live/{id}'). */
  liveSessionId?: string;
};

/** One row in the الإشعارات inbox. `read` derives from the DB's `read_at`. */
export type NotificationItem = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: NotificationData;
  read: boolean;
  createdAt: string;
};

/**
 * Per-type on/off, keyed by every {@link NotificationType}. Absence of a DB row
 * means ON, so the api layer always resolves this to a complete map.
 */
export type NotificationPrefs = Record<NotificationType, boolean>;

/** Whether the current user follows a given section. */
export type FollowState = {
  sectionId: string;
  followed: boolean;
};

/** Section card on Home grid + subsection scrollers. */
export type SectionCard = {
  id: string;
  title: string;
  coverLetter: string;
  lectureCount: number;
  progressPct: number;
  seriesStatus: SectionSeriesStatus | null;
};

/** Home rail card (مختارات + downloads). */
export type LectureCard = {
  id: string;
  title: string;
  sheikhName: string | null;
  durationSec: number;
  coverLetter: string;
  /** Parent section title — used to pick the card's subject-icon badge. */
  sectionTitle: string | null;
};

/** One curated pick in the admin «المختارات» list (drafts/unclassified visible). */
export type AdminFeaturedRow = {
  lectureId: string;
  title: string;
  status: AppLectureStatus;
  sectionTitle: string | null;
  sheikhName: string | null;
  durationSec: number;
  order: number;
};

/** "Continue listening" feature card. */
export type ResumeLecture = {
  id: string;
  title: string;
  sheikhName: string | null;
  eyebrow: string;
  positionSec: number;
  durationSec: number;
};

export type HomeData = {
  continueListening: ResumeLecture | null;
  /** «أُضيف حديثاً» — auto-sorted newest published lectures. */
  newlyAdded: LectureCard[];
  /** «مختارات» — staff-curated picks (ordered). */
  featured: LectureCard[];
  sections: SectionCard[];
};

/** A lecture row inside a section page's lecture list. */
export type LectureRow = {
  id: string;
  title: string;
  durationSec: number;
  sheikhName: string | null;
  status: LectureProgressStatus;
  positionSec: number;
  order: number;
  /** Audio file size in bytes, shown next to the download button. Null when unknown (older rows). */
  fileSizeBytes: number | null;
};

export type SectionHeaderData = {
  id: string;
  title: string;
  description: string | null;
  coverLetter: string;
  coverImage: string | null;
  showHeader: boolean;
  seriesStatus: SectionSeriesStatus | null;
};

export type SectionPageData = {
  section: SectionHeaderData;
  /** Nav-bar context label (the parent's title), null at the root. */
  parentTitle: string | null;
  sheikhNames: string[];
  rollup: { total: number; completed: number; progressPct: number };
  subsections: SectionCard[];
  lectures: LectureRow[];
  /** Attachments owned by this section node (PRD §13). */
  attachments: Attachment[];
  /** Published quizzes attached to this section node (PRD §12). */
  quizzes: QuizCard[];
};

/** Everything the player needs for one lecture. */
export type LecturePlayback = {
  id: string;
  title: string;
  sheikhName: string | null;
  eyebrow: string;
  sectionTitle: string | null;
  /** Section + order drive "next lecture" (manual button + auto-advance). */
  sectionId: string | null;
  order: number;
  durationSec: number;
  audioUrl: string;
  positionSec: number;
  /** Attachments owned by this lecture (PRD §13). */
  attachments: Attachment[];
};

// --- Quizzes · الاختبارات (Feature 12) ----------------------------------------
/**
 * Personal quiz status, derived from the DEFINER RPC status fields — best
 * score drives it and a pass is sticky (never un-passed by a later attempt).
 */
export type QuizStatus =
  | 'not_started'
  | 'in_progress'
  | 'passed'
  | 'failed'
  | 'exhausted'
  // 0166: a submitted attempt's written answers await a grader.
  | 'pending_review';

/** 0166: «اختيار من متعدد» (every pre-0166 question) or «إجابة نصية». */
export type QuizQuestionKind = 'mcq' | 'text';

/**
 * Admin-set availability mode (independent of draft/published content status).
 * 'open' = always available · 'closed' = manually shut · 'scheduled' = window.
 */
export type QuizAvailabilityMode = 'open' | 'closed' | 'scheduled';

/**
 * Derived effective availability from (mode, window, now) — the state the UI
 * shows and the server gates new attempts on. 'scheduled' = not started yet.
 */
export type QuizAvailability = 'open' | 'closed' | 'scheduled' | 'expired';

/** One quiz on the section page card (content-free — no questions/answers). */
export type QuizCard = {
  id: string;
  title: string;
  description: string | null;
  questionCount: number;
  totalScore: number;
  passScore: number;
  timeLimitSec: number | null;
  /** null = unlimited attempts. */
  maxAttempts: number | null;
  attemptsUsed: number;
  /** null when maxAttempts is null (unlimited). */
  attemptsLeft: number | null;
  bestScore: number | null;
  status: QuizStatus;
  inProgressAttemptId: string | null;
  /** Latest submitted attempt — for re-opening its result. */
  lastResultAttemptId: string | null;
  order: number;
  /** Effective availability (server-derived); gates starting a NEW attempt. */
  availability: QuizAvailability;
  /** Scheduled window bounds (ISO), null when unset. */
  availableFrom: string | null;
  availableUntil: string | null;
};

/** Pre-quiz intro screen data (§12.2). */
export type QuizIntro = QuizCard & {
  sectionId: string;
  sectionTitle: string;
};

/** A solver option — `isCorrect` never exists on the student side. */
export type QuizOptionView = {
  id: string;
  text: string;
  order: number;
};

/** A solver question with any already-saved answer (resume). */
export type QuizQuestionView = {
  id: string;
  text: string;
  points: number;
  order: number;
  /** Absent from pre-0166 servers → 'mcq'. Text questions have no options. */
  kind?: QuizQuestionKind;
  selectedOptionId: string | null;
  /** The saved written answer (text questions). */
  textAnswer?: string | null;
  options: QuizOptionView[];
};

/** The whole solver payload for one attempt (answer key stripped server-side). */
export type QuizAttemptData = {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  timeLimitSec: number | null;
  /** Server-clock remaining seconds; null = no limit. */
  remainingSec: number | null;
  submittedAt: string | null;
  questions: QuizQuestionView[];
};

/** Per-question correction row — present only when the admin enabled it. */
export type QuizResultDetail = {
  questionId: string;
  text: string;
  points: number;
  selectedOptionId: string | null;
  selectedOptionText: string | null;
  correctOptionId: string | null;
  correctOptionText: string | null;
  isCorrect: boolean;
  /** 0166 — written rows: the student's answer, the grade (null when the quiz
   *  hides results), the grader's note, and the model answer (only with
   *  «إظهار الإجابات الصحيحة»). */
  kind?: QuizQuestionKind;
  textAnswer?: string | null;
  awardedPoints?: number | null;
  graderNote?: string | null;
  modelAnswer?: string | null;
};

/**
 * A graded attempt as the student may see it: score fields are null when the
 * admin disabled show_result; `details` is null unless show_correct_answers.
 */
export type QuizResult = {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  submittedAt: string | null;
  showResult: boolean;
  showCorrectAnswers: boolean;
  attemptsLeft: number | null;
  canRetry: boolean;
  questionCount: number;
  score: number | null;
  passed: boolean | null;
  totalScore: number | null;
  passScore: number | null;
  correctCount: number | null;
  wrongCount: number | null;
  details: QuizResultDetail[] | null;
  /** 0166: null = auto-graded (MCQ only); 'pending' = written answers await a
   *  grader (no score / pass / details yet); 'graded' = approved. */
  gradingStatus?: 'pending' | 'graded' | null;
  /** The quiz has written questions → the summary is the score, not counts. */
  hasWritten?: boolean;
};

/** Quiet Journey line (§12.4): personal counts only, never compared. */
export type MyQuizStats = {
  attempted: number;
  passed: number;
};

/** Admin editor payloads — ids present on rows that already exist (diff-upsert). */
export type QuizOptionInput = {
  id?: string;
  text: string;
  isCorrect: boolean;
  order: number;
};

export type QuizQuestionInput = {
  id?: string;
  text: string;
  points: number;
  order: number;
  kind: QuizQuestionKind;
  /** Written questions: the grader's reference (optional). */
  modelAnswer: string | null;
  /** Empty for written questions. */
  options: QuizOptionInput[];
};

export type QuizInput = {
  sectionId: string;
  title: string;
  description: string | null;
  passScore: number;
  timeLimitSec: number | null;
  maxAttempts: number | null;
  showResult: boolean;
  showCorrectAnswers: boolean;
  status: 'draft' | 'published';
  order: number;
  /** Availability control (independent of draft/published). */
  availabilityMode: QuizAvailabilityMode;
  /** ISO datetimes; only meaningful in 'scheduled' mode. */
  availableFrom: string | null;
  availableUntil: string | null;
  /**
   * 0181: sent only from the publish confirmation — true «نشر وإرسال إشعار»,
   * false «نشر بدون إشعار». Left undefined, a save keeps the stored choice.
   */
  notifyOnPublish?: boolean;
};

/** Admin quizzes list row (drafts visible; grouped by section client-side). */
export type AdminQuizRow = {
  id: string;
  title: string;
  sectionId: string;
  sectionTitle: string | null;
  status: 'draft' | 'published';
  questionCount: number;
  passScore: number;
  order: number;
  updatedAt: string;
  /** Admin-set mode + server-derived effective state for the list pill. */
  availabilityMode: QuizAvailabilityMode;
  availability: QuizAvailability;
  availableFrom: string | null;
  availableUntil: string | null;
  /** 0185: pinned on Home as a card. */
  homePinned: boolean;
};

/** Full quiz as loaded into the admin editor (includes the answer key). */
export type AdminQuizDetail = QuizInput & {
  id: string;
  questions: (QuizQuestionInput & { id: string; options: (QuizOptionInput & { id: string })[] })[];
};

/** §12.5 summary tiles. avg/max/min are over each student's best score. */
export type AdminQuizSummary = {
  entered: number;
  passedCount: number;
  failedCount: number;
  incompleteCount: number;
  notTaken: number;
  avgScore: number | null;
  maxScore: number | null;
  minScore: number | null;
  /** 0166: students whose written answers await a grader (not passed yet). */
  pendingCount: number;
};

export type AdminResultStatus = 'passed' | 'failed' | 'incomplete' | 'exhausted' | 'pending';

/** One student row in the admin results table. */
export type AdminQuizResultRow = {
  userId: string;
  displayName: string;
  status: AdminResultStatus;
  bestScore: number | null;
  attemptsUsed: number;
  lastAttemptAt: string;
  lastAttemptId: string;
};

export type AdminAttemptAnswer = {
  questionId: string;
  text: string;
  points: number;
  selectedOptionText: string | null;
  correctOptionText: string | null;
  isCorrect: boolean;
  /** 0166 */
  kind?: QuizQuestionKind;
  textAnswer?: string | null;
  modelAnswer?: string | null;
  /** MCQ: the system's points (all or nothing); written: the grader's (null = not yet). */
  awardedPoints?: number | null;
  graderNote?: string | null;
};

/** §12.5 drill-down: one attempt with per-question right/wrong. */
export type AdminAttemptDetail = {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  displayName: string;
  attemptNo: number;
  startedAt: string;
  submittedAt: string | null;
  durationSec: number | null;
  score: number | null;
  passed: boolean | null;
  totalScore: number;
  passScore: number;
  /** 0166: the auto-graded MCQ points the written scores are added to. */
  mcqScore?: number;
  gradingStatus?: 'pending' | 'graded' | null;
  gradedAt?: string | null;
  gradedByName?: string | null;
  answers: AdminAttemptAnswer[];
  otherAttempts: {
    attemptId: string;
    attemptNo: number;
    score: number | null;
    passed: boolean | null;
    submittedAt: string | null;
    gradingStatus?: 'pending' | 'graded' | null;
  }[];
};

/** 0166 «بانتظار التصحيح» queue row. */
export type AdminPendingGrading = {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  sectionTitle: string | null;
  displayName: string;
  attemptNo: number;
  submittedAt: string;
  writtenCount: number;
};

/** 0166 one written question's grade, sent on «اعتماد التصحيح». */
export type QuizWrittenGrade = { questionId: string; points: number; note?: string | null };

// --- Admin -------------------------------------------------------------------
export type FlatSectionNode = {
  id: string;
  title: string;
  parentId: string | null;
  depth: number;
  /** Ancestor titles including self, e.g. ["العقيدة","التوحيد","الأصول الثلاثة"]. */
  path: string[];
  /** رقم الترتيب among siblings — the tree arrives sorted by it (migration 0059). */
  order: number;
};

/** Editable fields of a section node — used to pre-fill the admin editor. */
export type SectionEditData = {
  id: string;
  title: string;
  description: string | null;
  parentId: string | null;
  order: number;
  showHeader: boolean;
  visibility: SectionVisibility;
  seriesStatus: SectionSeriesStatus | null;
};

export type UnclassifiedItem = {
  id: string;
  title: string;
  sheikhName: string | null;
  durationSec: number;
  createdAt: string;
};

export type AdminLectureRow = {
  id: string;
  title: string;
  sectionTitle: string | null;
  /** Raw FKs so the admin editor can pre-fill section/sheikh pickers. */
  sectionId: string | null;
  sheikhId: string | null;
  sheikhName: string | null;
  status: AppLectureStatus;
  durationSec: number;
  order: number;
};

export type SheikhOption = { id: string; name: string };

// --- Admin V5: dashboard / analytics / users / config -------------------------
/** Feature 2 — calm dashboard overview (admin only). */
export type AdminTopSection = { title: string; hours: number };
export type AdminTopQuiz = { title: string; attempts: number };
export type AdminDashboardStats = {
  totalUsers: number;
  registeredUsers: number;
  newUsersMonth: number;
  newUsersWeek: number;
  activeToday: number;
  sectionsCount: number;
  lecturesPublished: number;
  publishedQuizzes: number;
  listenHoursTotal: number;
  listenHoursMonth: number;
  topSections: AdminTopSection[];
  topQuizzes: AdminTopQuiz[];
};

/** Feature 3 — تحليلات التقدم العلمي (admin only, never student-vs-student). */
export type AdminSectionProgress = {
  title: string;
  totalLectures: number;
  studentsStarted: number;
  /** 0..100 average completion of the subtree across students who started. */
  avgCompletion: number;
};
/** A single student in one of the two admin-private lists. */
export type AdminStudentBrief = {
  userId: string;
  displayName: string | null;
  /** completed lectures (good-progress list) or in-progress count (stopped list). */
  count: number;
  lastOpenedAt: string | null;
};
export type AdminProgressAnalytics = {
  completedFirst: number;
  completed5: number;
  completed10: number;
  completedSection: number;
  sections: AdminSectionProgress[];
  goodProgress: AdminStudentBrief[];
  startedStopped: AdminStudentBrief[];
};

/** Feature 4 — إدارة المستخدمين. */
export type AdminUserStatus = 'active' | 'inactive' | 'banned';
export type AdminUserRow = {
  id: string;
  displayName: string | null;
  email: string | null;
  phone: string | null;
  gender: string | null;
  role: AppRole;
  createdAt: string;
  lastOpenedAt: string | null;
  lastSignInAt: string | null;
  bannedUntil: string | null;
  status: AdminUserStatus;
  /** True for an anonymous/guest session; false = registered (by phone or email). */
  isAnonymous: boolean;
  completedLectures: number;
  passedQuizzes: number;
  currentStreak: number;
  weeklyGoalTarget: number | null;
  weeklyGoalMetric: string | null;
};
export type AdminUserProfile = {
  id: string;
  displayName: string | null;
  email: string | null;
  phone: string | null;
  gender: string | null;
  role: AppRole;
  createdAt: string;
  lastOpenedAt: string | null;
  lastSignInAt: string | null;
  bannedUntil: string | null;
  status: AdminUserStatus;
  currentStreak: number;
  weeklyGoalTarget: number | null;
  weeklyGoalMetric: string | null;
};
export type AdminUserProgressRow = {
  lectureId: string;
  lectureTitle: string;
  sectionTitle: string | null;
  completed: boolean;
  positionSec: number;
  durationSec: number | null;
  updatedAt: string;
};
export type AdminUserQuizResult = {
  quizTitle: string;
  score: number | null;
  passed: boolean | null;
  attemptNo: number;
  submittedAt: string | null;
};
export type AdminUserDetail = {
  profile: AdminUserProfile;
  totals: { completedLectures: number; inProgressLectures: number; passedQuizzes: number };
  progress: AdminUserProgressRow[];
  quizResults: AdminUserQuizResult[];
};

/** Feature 6 — editable «عن المنصة» + Telegram live link. */
export type AboutContent = {
  intro: string;
  dua: string;
  thanks: string;
  closing: string;
  telegramIntro: string;
  telegramUrl: string;
  telegramLabel: string;
};
