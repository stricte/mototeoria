import type {
  ExamFinishReason,
  ExamHistoryEntry,
  ExamQuestionAnswer,
  Question,
  QuestionSection,
} from "./types";

export const WORD_EXAM_CONFIG = {
  basicCount: 20,
  specialistCount: 12,
  totalQuestions: 32,
  basicBuckets: [
    { points: 3, count: 10 },
    { points: 2, count: 6 },
    { points: 1, count: 4 },
  ] as const,
  specialistBuckets: [
    { points: 3, count: 6 },
    { points: 2, count: 4 },
    { points: 1, count: 2 },
  ] as const,
  basicMaxScore: 46,
  specialistMaxScore: 28,
  maxScore: 74,
  passThreshold: 68,
  totalDurationMs: 25 * 60 * 1000, // 25 minutes
  basicReadMs: 20 * 1000, // 20 seconds to read question
  basicAnswerMs: 15 * 1000, // 15 seconds to answer after media
  specialistTotalMs: 50 * 1000, // 50 seconds total for specialist question
} as const;

export const MAX_EXAM_HISTORY_ITEMS = 200;

export type ExamQuestionPhase = "reading" | "playing" | "answering";

export interface ExamSessionState {
  id: string;
  status: "active" | "finished";
  questions: Question[];
  currentIndex: number;
  phase: ExamQuestionPhase;
  phaseRemainingMs: number;
  phaseTotalMs: number;
  globalRemainingMs: number;
  selectedChoice: string | null;
  isBuffering: boolean;
  answers: ExamQuestionAnswer[];
  startedAt: number;
  finishedAt: number | null;
  finishReason: ExamFinishReason | null;
  result: ExamHistoryEntry | null;
}

export type ExamAction =
  | { type: "START_MEDIA_EARLY" }
  | { type: "VIDEO_ENDED" }
  | { type: "SET_BUFFERING"; isBuffering: boolean }
  | { type: "SELECT_CHOICE"; choiceKey: string }
  | { type: "CONFIRM_NEXT"; now?: number }
  | { type: "TICK"; deltaMs: number; now?: number }
  | { type: "FINISH_EARLY"; now?: number };

export interface ExamWeightBreakdown {
  points: 3 | 2 | 1;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
}

export interface ExamDetailedStats {
  totalAnswered: number;
  totalUnanswered: number;
  totalTimedOut: number;
  totalCorrect: number;
  totalWrong: number;
  byWeight: ExamWeightBreakdown[];
  incorrectQuestionIds: string[];
}

export function isVideoQuestion(question: Question): boolean {
  return Boolean(question.media?.toLowerCase().endsWith(".mp4"));
}

export function isBasicYesNoQuestion(question: Question): boolean {
  return (
    question.section === "podstawowy" &&
    Object.prototype.hasOwnProperty.call(question.choices, "T") &&
    Object.prototype.hasOwnProperty.call(question.choices, "N")
  );
}

export function isSpecialistAbcQuestion(question: Question): boolean {
  return (
    question.section === "specjalistyczny" &&
    Object.prototype.hasOwnProperty.call(question.choices, "A") &&
    Object.prototype.hasOwnProperty.call(question.choices, "B") &&
    Object.prototype.hasOwnProperty.call(question.choices, "C")
  );
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

function drawBucket(
  primaryPool: Question[],
  fallbackPool: Question[],
  points: number,
  count: number,
  usedIds: Set<string>,
  rng: () => number,
  label: string
): Question[] {
  const primary = primaryPool.filter((q) => q.points === points && !usedIds.has(q.id));
  const candidates = [...primary];

  if (candidates.length < count) {
    const fallback = fallbackPool.filter(
      (q) =>
        q.points === points &&
        !usedIds.has(q.id) &&
        !candidates.some((existing) => existing.id === q.id)
    );
    candidates.push(...fallback);
  }

  if (candidates.length < count) {
    throw new Error(
      `Za mało pytań w katalogu do wylosowania egzaminu (${label}, ${points} pkt: wymagane ${count}, dostępne ${candidates.length}).`
    );
  }

  shuffleInPlace(candidates, rng);
  const picked = candidates.slice(0, count);
  for (const q of picked) {
    usedIds.add(q.id);
  }
  return picked;
}

/**
 * Draws a 32-question Polish WORD state theory exam sheet:
 * - 20 basic (podstawowy, TAK/NIE): 10×3 pkt, 6×2 pkt, 4×1 pkt (shuffled)
 * - 12 specialist (specjalistyczny, A/B/C): 6×3 pkt, 4×2 pkt, 2×1 pkt (shuffled)
 * Total: 32 unique questions, max 74 points, pass threshold 68 points.
 */
export function generateExamQuestions(
  catalogQuestions: Question[],
  rng: () => number = Math.random
): Question[] {
  const usedIds = new Set<string>();

  const basicPrimary = catalogQuestions.filter(isBasicYesNoQuestion);
  const basicFallback = catalogQuestions.filter((q) => q.section === "podstawowy");

  const specialistPrimary = catalogQuestions.filter(isSpecialistAbcQuestion);
  const specialistFallback = catalogQuestions.filter((q) => q.section === "specjalistyczny");

  const basicDrawn: Question[] = [];
  for (const bucket of WORD_EXAM_CONFIG.basicBuckets) {
    basicDrawn.push(
      ...drawBucket(
        basicPrimary,
        basicFallback,
        bucket.points,
        bucket.count,
        usedIds,
        rng,
        "część podstawowa"
      )
    );
  }

  const specialistDrawn: Question[] = [];
  for (const bucket of WORD_EXAM_CONFIG.specialistBuckets) {
    specialistDrawn.push(
      ...drawBucket(
        specialistPrimary,
        specialistFallback,
        bucket.points,
        bucket.count,
        usedIds,
        rng,
        "część specjalistyczna"
      )
    );
  }

  shuffleInPlace(basicDrawn, rng);
  shuffleInPlace(specialistDrawn, rng);

  return [...basicDrawn, ...specialistDrawn];
}

export function getInitialPhaseState(question: Question): {
  phase: ExamQuestionPhase;
  phaseRemainingMs: number;
  phaseTotalMs: number;
} {
  if (question.section === "podstawowy") {
    return {
      phase: "reading",
      phaseRemainingMs: WORD_EXAM_CONFIG.basicReadMs,
      phaseTotalMs: WORD_EXAM_CONFIG.basicReadMs,
    };
  }
  return {
    phase: "answering",
    phaseRemainingMs: WORD_EXAM_CONFIG.specialistTotalMs,
    phaseTotalMs: WORD_EXAM_CONFIG.specialistTotalMs,
  };
}

export function createExamId(now = Date.now(), rng: () => number = Math.random): string {
  const suffix = Math.floor(rng() * 1_000_000)
    .toString(36)
    .padStart(4, "0");
  return `exam_${now.toString(36)}_${suffix}`;
}

export function createExamSession(
  questions: Question[],
  now = Date.now(),
  rng: () => number = Math.random
): ExamSessionState {
  if (questions.length === 0) {
    throw new Error("Nie można rozpocząć egzaminu bez pytań.");
  }

  const initial = getInitialPhaseState(questions[0]);
  return {
    id: createExamId(now, rng),
    status: "active",
    questions,
    currentIndex: 0,
    phase: initial.phase,
    phaseRemainingMs: initial.phaseRemainingMs,
    phaseTotalMs: initial.phaseTotalMs,
    globalRemainingMs: WORD_EXAM_CONFIG.totalDurationMs,
    selectedChoice: null,
    isBuffering: false,
    answers: [],
    startedAt: now,
    finishedAt: null,
    finishReason: null,
    result: null,
  };
}

function buildQuestionAnswer(
  question: Question,
  selectedChoice: string | null,
  timedOut: boolean
): ExamQuestionAnswer {
  const isCorrect = selectedChoice !== null && selectedChoice === question.answer;
  return {
    questionId: question.id,
    section: question.section,
    points: question.points,
    selectedChoice,
    correctAnswer: question.answer,
    isCorrect,
    earnedPoints: isCorrect ? question.points : 0,
    timedOut,
  };
}

export function evaluateExamAnswers(
  id: string,
  answers: ExamQuestionAnswer[],
  startedAt: number,
  finishedAt: number,
  finishReason: ExamFinishReason,
  durationMsOverride?: number
): ExamHistoryEntry {
  let score = 0;
  let maxScore = 0;
  let basicScore = 0;
  let basicMaxScore = 0;
  let basicCorrect = 0;
  let basicTotal = 0;
  let specialistScore = 0;
  let specialistMaxScore = 0;
  let specialistCorrect = 0;
  let specialistTotal = 0;

  for (const item of answers) {
    maxScore += item.points;
    score += item.earnedPoints;
    if (item.section === "podstawowy") {
      basicTotal++;
      basicMaxScore += item.points;
      basicScore += item.earnedPoints;
      if (item.isCorrect) basicCorrect++;
    } else {
      specialistTotal++;
      specialistMaxScore += item.points;
      specialistScore += item.earnedPoints;
      if (item.isCorrect) specialistCorrect++;
    }
  }

  const passThreshold = WORD_EXAM_CONFIG.passThreshold;
  const rawDuration =
    durationMsOverride !== undefined ? durationMsOverride : Math.max(0, finishedAt - startedAt);
  const durationMs = Math.min(WORD_EXAM_CONFIG.totalDurationMs, Math.max(0, Math.round(rawDuration)));

  return {
    id,
    startedAt,
    finishedAt,
    durationMs,
    score,
    maxScore,
    passThreshold,
    passed: score >= passThreshold,
    finishReason,
    basicScore,
    basicMaxScore,
    basicCorrect,
    basicTotal,
    specialistScore,
    specialistMaxScore,
    specialistCorrect,
    specialistTotal,
    answers,
  };
}

function finalizeExam(
  state: ExamSessionState,
  finishReason: ExamFinishReason,
  now: number,
  markRemainingTimedOut: boolean
): ExamSessionState {
  const finalizedAnswers = [...state.answers];

  for (let i = state.currentIndex; i < state.questions.length; i++) {
    const q = state.questions[i];
    const choice = i === state.currentIndex ? state.selectedChoice : null;
    const timedOut =
      markRemainingTimedOut && (i > state.currentIndex || choice === null);
    finalizedAnswers.push(buildQuestionAnswer(q, choice, timedOut));
  }

  const elapsedMs = WORD_EXAM_CONFIG.totalDurationMs - state.globalRemainingMs;
  const result = evaluateExamAnswers(
    state.id,
    finalizedAnswers,
    state.startedAt,
    now,
    finishReason,
    elapsedMs
  );

  return {
    ...state,
    status: "finished",
    isBuffering: false,
    phaseRemainingMs: 0,
    answers: finalizedAnswers,
    finishedAt: now,
    finishReason,
    result,
  };
}

function lockCurrentAndAdvance(
  state: ExamSessionState,
  timedOut: boolean,
  now: number
): ExamSessionState {
  const currentQuestion = state.questions[state.currentIndex];
  const recorded = buildQuestionAnswer(
    currentQuestion,
    state.selectedChoice,
    timedOut && state.selectedChoice === null
  );
  const nextAnswers = [...state.answers, recorded];
  const nextIndex = state.currentIndex + 1;

  if (nextIndex >= state.questions.length) {
    const elapsedMs = WORD_EXAM_CONFIG.totalDurationMs - state.globalRemainingMs;
    const result = evaluateExamAnswers(
      state.id,
      nextAnswers,
      state.startedAt,
      now,
      "completed",
      elapsedMs
    );
    return {
      ...state,
      status: "finished",
      isBuffering: false,
      phaseRemainingMs: 0,
      selectedChoice: null,
      answers: nextAnswers,
      finishedAt: now,
      finishReason: "completed",
      result,
    };
  }

  const nextQuestion = state.questions[nextIndex];
  const nextPhase = getInitialPhaseState(nextQuestion);
  return {
    ...state,
    currentIndex: nextIndex,
    phase: nextPhase.phase,
    phaseRemainingMs: nextPhase.phaseRemainingMs,
    phaseTotalMs: nextPhase.phaseTotalMs,
    selectedChoice: null,
    isBuffering: false,
    answers: nextAnswers,
  };
}

function transitionFromReading(state: ExamSessionState): ExamSessionState {
  const currentQuestion = state.questions[state.currentIndex];
  if (isVideoQuestion(currentQuestion)) {
    return {
      ...state,
      phase: "playing",
      phaseRemainingMs: 0,
      phaseTotalMs: 0,
      isBuffering: true,
    };
  }
  return {
    ...state,
    phase: "answering",
    phaseRemainingMs: WORD_EXAM_CONFIG.basicAnswerMs,
    phaseTotalMs: WORD_EXAM_CONFIG.basicAnswerMs,
    isBuffering: false,
  };
}

export function examReducer(state: ExamSessionState, action: ExamAction): ExamSessionState {
  if (state.status !== "active") {
    return state;
  }

  switch (action.type) {
    case "START_MEDIA_EARLY": {
      if (state.phase !== "reading") return state;
      return transitionFromReading(state);
    }

    case "VIDEO_ENDED": {
      if (state.phase !== "playing") return state;
      return {
        ...state,
        phase: "answering",
        phaseRemainingMs: WORD_EXAM_CONFIG.basicAnswerMs,
        phaseTotalMs: WORD_EXAM_CONFIG.basicAnswerMs,
        isBuffering: false,
      };
    }

    case "SET_BUFFERING": {
      if (state.isBuffering === action.isBuffering) return state;
      return {
        ...state,
        isBuffering: action.isBuffering,
      };
    }

    case "SELECT_CHOICE": {
      // Cannot select answer while still in reading phase (before clicking START / 20s)
      if (state.phase === "reading") return state;
      const currentQuestion = state.questions[state.currentIndex];
      if (!Object.prototype.hasOwnProperty.call(currentQuestion.choices, action.choiceKey)) {
        return state;
      }
      return {
        ...state,
        selectedChoice: action.choiceKey,
      };
    }

    case "CONFIRM_NEXT": {
      if (state.phase === "reading") return state;
      // During video playback, require a selected choice before allowing manual skip
      if (state.phase === "playing" && state.selectedChoice === null) return state;
      return lockCurrentAndAdvance(state, false, action.now ?? Date.now());
    }

    case "FINISH_EARLY": {
      return finalizeExam(state, "ended_early", action.now ?? Date.now(), false);
    }

    case "TICK": {
      const delta = Math.max(0, action.deltaMs);
      if (delta === 0) return state;
      // Pause exam clocks while media is actively buffering over the network
      if (state.isBuffering) return state;

      const now = action.now ?? Date.now();
      const nextGlobal = Math.max(0, state.globalRemainingMs - delta);

      if (nextGlobal <= 0) {
        return finalizeExam(
          { ...state, globalRemainingMs: 0 },
          "time_expired",
          now,
          true
        );
      }

      if (state.phase === "playing") {
        // During video playback, only global exam timer ticks; 15s answer timer starts after video ends
        return {
          ...state,
          globalRemainingMs: nextGlobal,
        };
      }

      const nextPhaseRemaining = Math.max(0, state.phaseRemainingMs - delta);

      if (state.phase === "reading" && nextPhaseRemaining <= 0) {
        return transitionFromReading({
          ...state,
          globalRemainingMs: nextGlobal,
          phaseRemainingMs: 0,
        });
      }

      if (state.phase === "answering" && nextPhaseRemaining <= 0) {
        return lockCurrentAndAdvance(
          {
            ...state,
            globalRemainingMs: nextGlobal,
            phaseRemainingMs: 0,
          },
          true,
          now
        );
      }

      return {
        ...state,
        globalRemainingMs: nextGlobal,
        phaseRemainingMs: nextPhaseRemaining,
      };
    }
  }
}

export function computeExamDetailedStats(entry: ExamHistoryEntry): ExamDetailedStats {
  const weightMap: Record<3 | 2 | 1, ExamWeightBreakdown> = {
    3: { points: 3, total: 0, correct: 0, wrong: 0, unanswered: 0 },
    2: { points: 2, total: 0, correct: 0, wrong: 0, unanswered: 0 },
    1: { points: 1, total: 0, correct: 0, wrong: 0, unanswered: 0 },
  };

  let totalAnswered = 0;
  let totalUnanswered = 0;
  let totalTimedOut = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  const incorrectQuestionIds: string[] = [];

  for (const ans of entry.answers) {
    const bucketKey = (ans.points === 3 || ans.points === 2 ? ans.points : 1) as 3 | 2 | 1;
    const bucket = weightMap[bucketKey];
    bucket.total++;

    if (ans.timedOut) totalTimedOut++;

    if (ans.selectedChoice === null) {
      totalUnanswered++;
      bucket.unanswered++;
      incorrectQuestionIds.push(ans.questionId);
    } else {
      totalAnswered++;
      if (ans.isCorrect) {
        totalCorrect++;
        bucket.correct++;
      } else {
        totalWrong++;
        bucket.wrong++;
        incorrectQuestionIds.push(ans.questionId);
      }
    }
  }

  return {
    totalAnswered,
    totalUnanswered,
    totalTimedOut,
    totalCorrect,
    totalWrong,
    byWeight: [weightMap[3], weightMap[2], weightMap[1]],
    incorrectQuestionIds,
  };
}

/**
 * Returns question IDs that should be automatically added to "Do powtórki" when an exam finishes:
 * - every question answered incorrectly,
 * - every question that timed out,
 * - every skipped question on a fully completed exam.
 * Unreached questions left unanswered when ending an exam early ("Zakończ") are excluded.
 */
export function getExamAutoReviewQuestionIds(entry: ExamHistoryEntry): string[] {
  const ids: string[] = [];
  for (const ans of entry.answers) {
    if (ans.isCorrect) continue;
    const isWrongAnswer = ans.selectedChoice !== null;
    const isSkippedOnCompleted = entry.finishReason === "completed" && ans.selectedChoice === null;
    if (isWrongAnswer || ans.timedOut || isSkippedOnCompleted) {
      ids.push(ans.questionId);
    }
  }
  return ids;
}

export function formatExamClockMmSs(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatExamSeconds(ms: number): number {
  return Math.max(0, Math.ceil(ms / 1000));
}

export function getExamSectionProgress(
  questions: Question[],
  currentIndex: number
): {
  section: QuestionSection;
  positionInSection: number;
  totalInSection: number;
} {
  const current = questions[currentIndex];
  const section: QuestionSection = current?.section ?? "podstawowy";
  let positionInSection = 0;
  let totalInSection = 0;

  for (let i = 0; i < questions.length; i++) {
    if (questions[i].section === section) {
      totalInSection++;
      if (i <= currentIndex) {
        positionInSection++;
      }
    }
  }

  return { section, positionInSection, totalInSection };
}

// --- Sanitization & merging for persistence and JSON backup ---

const SAFE_EXAM_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_QUESTION_ID_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;
const MAX_VALID_TS = 4_102_444_800_000;
const VALID_FINISH_REASONS: ReadonlySet<ExamFinishReason> = new Set([
  "completed",
  "time_expired",
  "ended_early",
]);

function sanitizeTs(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const t = Math.trunc(raw);
  return t >= 0 && t <= MAX_VALID_TS ? t : null;
}

function sanitizeChoice(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 32 ? trimmed : null;
}

export function sanitizeExamAnswer(raw: unknown): ExamQuestionAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const questionId =
    typeof r.questionId === "string" && SAFE_QUESTION_ID_PATTERN.test(r.questionId.trim())
      ? r.questionId.trim()
      : null;
  if (!questionId) return null;

  const section: QuestionSection =
    r.section === "specjalistyczny" ? "specjalistyczny" : "podstawowy";
  const points = r.points === 3 || r.points === 2 || r.points === 1 ? r.points : 1;
  const correctAnswer = sanitizeChoice(r.correctAnswer);
  if (!correctAnswer) return null;

  const selectedChoice = sanitizeChoice(r.selectedChoice);
  const isCorrect = selectedChoice !== null && selectedChoice === correctAnswer;
  const earnedPoints = isCorrect ? points : 0;

  return {
    questionId,
    section,
    points,
    selectedChoice,
    correctAnswer,
    isCorrect,
    earnedPoints,
    timedOut: Boolean(r.timedOut),
  };
}

export function sanitizeExamHistoryEntry(raw: unknown): ExamHistoryEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  const id =
    typeof r.id === "string" && SAFE_EXAM_ID_PATTERN.test(r.id.trim())
      ? r.id.trim()
      : null;
  if (!id) return null;

  const finishedAt = sanitizeTs(r.finishedAt);
  const startedAt = sanitizeTs(r.startedAt) ?? finishedAt;
  if (finishedAt === null || startedAt === null) return null;

  if (!Array.isArray(r.answers) || r.answers.length === 0 || r.answers.length > 64) {
    return null;
  }

  const sanitizedAnswers: ExamQuestionAnswer[] = [];
  for (const item of r.answers) {
    const clean = sanitizeExamAnswer(item);
    if (!clean) return null;
    sanitizedAnswers.push(clean);
  }

  const finishReason: ExamFinishReason = VALID_FINISH_REASONS.has(
    r.finishReason as ExamFinishReason
  )
    ? (r.finishReason as ExamFinishReason)
    : "completed";

  const durationMs =
    typeof r.durationMs === "number" && Number.isFinite(r.durationMs) && r.durationMs >= 0
      ? Math.min(WORD_EXAM_CONFIG.totalDurationMs, Math.round(r.durationMs))
      : undefined;

  return evaluateExamAnswers(id, sanitizedAnswers, startedAt, finishedAt, finishReason, durationMs);
}

export function sanitizeExamHistoryList(raw: unknown): ExamHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, ExamHistoryEntry>();
  for (const item of raw) {
    if (byId.size >= MAX_EXAM_HISTORY_ITEMS) break;
    const clean = sanitizeExamHistoryEntry(item);
    if (clean) {
      byId.set(clean.id, clean);
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.finishedAt - a.finishedAt);
}

export function mergeExamHistory(
  local: ExamHistoryEntry[],
  incoming: ExamHistoryEntry[]
): ExamHistoryEntry[] {
  const byId = new Map<string, ExamHistoryEntry>();
  for (const entry of local) {
    byId.set(entry.id, entry);
  }
  for (const entry of incoming) {
    const existing = byId.get(entry.id);
    if (!existing || entry.finishedAt >= existing.finishedAt) {
      byId.set(entry.id, entry);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .slice(0, MAX_EXAM_HISTORY_ITEMS);
}
