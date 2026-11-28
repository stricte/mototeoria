import type {
  FilterMode,
  ProgressExportV1,
  QuestionProgress,
  SessionState,
} from "./types";

export const VALID_FILTERS: ReadonlySet<FilterMode> = new Set([
  "all",
  "unanswered",
  "podstawowy",
  "specjalistyczny",
  "review",
  "explanation",
]);

export function createDefaultSession(now = Date.now()): SessionState {
  return {
    key: "session",
    activeFilter: "all",
    currentQuestionId: null,
    lastByFilter: {},
    searchQuery: "",
    searchQuestionId: null,
    updatedAt: now,
  };
}

export function normalizeStoredSession(
  stored: Partial<SessionState> | null | undefined,
  now = Date.now()
): SessionState {
  if (!stored) return createDefaultSession(now);

  const lastByFilter: Partial<Record<FilterMode, string>> = {};
  if (stored.lastByFilter && typeof stored.lastByFilter === "object") {
    for (const [k, v] of Object.entries(stored.lastByFilter as Record<string, unknown>)) {
      if (VALID_FILTERS.has(k as FilterMode) && typeof v === "string") {
        lastByFilter[k as FilterMode] = v;
      }
    }
  }

  return {
    key: "session",
    activeFilter: VALID_FILTERS.has(stored.activeFilter as FilterMode)
      ? (stored.activeFilter as FilterMode)
      : "all",
    currentQuestionId:
      typeof stored.currentQuestionId === "string" ? stored.currentQuestionId : null,
    lastByFilter,
    searchQuery: typeof stored.searchQuery === "string" ? stored.searchQuery : "",
    searchQuestionId:
      typeof stored.searchQuestionId === "string" ? stored.searchQuestionId : null,
    updatedAt: typeof stored.updatedAt === "number" ? stored.updatedAt : now,
  };
}

export function createEmptyProgress(questionId: string, now = Date.now()): QuestionProgress {
  return {
    questionId,
    lastAnswer: null,
    isCorrect: null,
    answeredAt: null,
    firstAnsweredAt: null,
    attempts: 0,
    wrongCount: 0,
    needsReview: false,
    needsExplanation: false,
    updatedAt: now,
  };
}

export function applyAnswerToProgress(
  existing: QuestionProgress | undefined,
  questionId: string,
  choiceKey: string,
  isCorrect: boolean,
  now = Date.now()
): QuestionProgress {
  const base = existing ?? createEmptyProgress(questionId, now);

  return {
    ...base,
    lastAnswer: choiceKey,
    isCorrect,
    answeredAt: now,
    firstAnsweredAt: base.firstAnsweredAt ?? now,
    attempts: base.attempts + 1,
    wrongCount: isCorrect ? base.wrongCount : base.wrongCount + 1,
    // Wrong answers go to review; answering correctly NEVER auto-clears needsReview
    needsReview: isCorrect ? base.needsReview : true,
    updatedAt: now,
  };
}

export function clearAnswerFromProgress(
  existing: QuestionProgress | undefined,
  questionId: string,
  now = Date.now()
): QuestionProgress {
  const base = existing ?? createEmptyProgress(questionId, now);

  return {
    ...base,
    lastAnswer: null,
    isCorrect: null,
    updatedAt: now,
  };
}

export function getMostRecentlyAnswered(
  progressMap: Map<string, QuestionProgress>
): QuestionProgress | null {
  let latest: QuestionProgress | null = null;
  for (const item of progressMap.values()) {
    if (item.answeredAt === null) continue;
    if (!latest || item.answeredAt > (latest.answeredAt ?? -1)) {
      latest = item;
    }
  }
  return latest;
}

export function buildExportPayload(
  session: SessionState,
  progressMap: Map<string, QuestionProgress>,
  catalogVersion: string,
  now = Date.now()
): ProgressExportV1 {
  const { key: _omitKey, ...sessionWithoutKey } = session;
  return {
    schemaVersion: 1,
    exportedAt: now,
    catalogVersion,
    session: sessionWithoutKey,
    progress: Array.from(progressMap.values()).sort((a, b) =>
      a.questionId.localeCompare(b.questionId, "en", { numeric: true })
    ),
  };
}

export function sanitizeProgressItem(raw: unknown): QuestionProgress {
  if (!raw || typeof raw !== "object") {
    throw new Error("Nieprawidłowy wpis postępu w pliku.");
  }
  const r = raw as Record<string, unknown>;
  if (typeof r.questionId !== "string" || r.questionId.trim() === "") {
    throw new Error("Brak identyfikatora pytania w pliku importu.");
  }
  return {
    questionId: r.questionId,
    lastAnswer: typeof r.lastAnswer === "string" ? r.lastAnswer : null,
    isCorrect: typeof r.isCorrect === "boolean" ? r.isCorrect : null,
    answeredAt: typeof r.answeredAt === "number" ? r.answeredAt : null,
    firstAnsweredAt: typeof r.firstAnsweredAt === "number" ? r.firstAnsweredAt : null,
    attempts: typeof r.attempts === "number" && r.attempts >= 0 ? r.attempts : 0,
    wrongCount: typeof r.wrongCount === "number" && r.wrongCount >= 0 ? r.wrongCount : 0,
    needsReview: Boolean(r.needsReview),
    needsExplanation: Boolean(r.needsExplanation),
    updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : Date.now(),
  };
}

export function parseAndValidateExport(jsonText: string): ProgressExportV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Wybrany plik nie jest poprawnym dokumentem JSON.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Nieprawidłowa struktura pliku eksportu.");
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    throw new Error("Nieobsługiwana wersja pliku eksportu.");
  }

  if (!Array.isArray(obj.progress)) {
    throw new Error("Brak listy postępu w pliku importu.");
  }

  const rawSession = (obj.session && typeof obj.session === "object"
    ? obj.session
    : {}) as Partial<SessionState>;

  const normalizedSession = normalizeStoredSession(rawSession);
  const { key: _omitKey, ...sessionWithoutKey } = normalizedSession;

  return {
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === "number" ? obj.exportedAt : Date.now(),
    catalogVersion: typeof obj.catalogVersion === "string" ? obj.catalogVersion : "unknown",
    session: sessionWithoutKey,
    progress: obj.progress.map(sanitizeProgressItem),
  };
}

export function mergeProgressItems(
  local: QuestionProgress,
  incoming: QuestionProgress
): QuestionProgress {
  const localTime = local.answeredAt ?? -1;
  const incomingTime = incoming.answeredAt ?? -1;
  const pickIncomingAnswer = incomingTime >= localTime && incoming.lastAnswer !== null;

  const minFirstAnswered =
    local.firstAnsweredAt !== null && incoming.firstAnsweredAt !== null
      ? Math.min(local.firstAnsweredAt, incoming.firstAnsweredAt)
      : (local.firstAnsweredAt ?? incoming.firstAnsweredAt);

  return {
    questionId: local.questionId,
    lastAnswer: pickIncomingAnswer ? incoming.lastAnswer : local.lastAnswer,
    isCorrect: pickIncomingAnswer ? incoming.isCorrect : local.isCorrect,
    answeredAt:
      local.answeredAt !== null && incoming.answeredAt !== null
        ? Math.max(local.answeredAt, incoming.answeredAt)
        : (local.answeredAt ?? incoming.answeredAt),
    firstAnsweredAt: minFirstAnswered,
    attempts: Math.max(local.attempts, incoming.attempts),
    wrongCount: Math.max(local.wrongCount, incoming.wrongCount),
    needsReview: local.needsReview || incoming.needsReview,
    needsExplanation: local.needsExplanation || incoming.needsExplanation,
    updatedAt: Math.max(local.updatedAt, incoming.updatedAt),
  };
}

export function mergeSessionStates(
  existing: SessionState,
  incoming: Omit<SessionState, "key">
): SessionState {
  return incoming.updatedAt >= existing.updatedAt
    ? {
        key: "session",
        ...incoming,
        lastByFilter: {
          ...existing.lastByFilter,
          ...incoming.lastByFilter,
        },
      }
    : existing;
}
