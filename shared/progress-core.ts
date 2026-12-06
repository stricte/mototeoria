import type {
  ExamHistoryEntry,
  FilterMode,
  ProgressExportV1,
  QuestionProgress,
  SessionState,
} from "./types";
import { sanitizeExamHistoryList } from "./exam-core";

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_PROGRESS_ITEMS = 5_000;
export const MAX_SEARCH_QUERY_LENGTH = 120;
const MAX_VALID_TIMESTAMP = 4_102_444_800_000; // 2100-01-01T00:00:00Z
const MAX_COUNTER_VALUE = 1_000_000;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;

function sanitizeTimestamp(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const rounded = Math.trunc(raw);
  if (rounded < 0 || rounded > MAX_VALID_TIMESTAMP) return null;
  return rounded;
}

function sanitizeCounter(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(Math.floor(raw), MAX_COUNTER_VALUE);
}

function sanitizeIdentifier(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return SAFE_ID_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeAnswerChoice(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 32) return null;
  return trimmed;
}

function sanitizeSearchQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.slice(0, MAX_SEARCH_QUERY_LENGTH);
}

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
      const safeId = sanitizeIdentifier(v);
      if (VALID_FILTERS.has(k as FilterMode) && safeId) {
        lastByFilter[k as FilterMode] = safeId;
      }
    }
  }

  return {
    key: "session",
    activeFilter: VALID_FILTERS.has(stored.activeFilter as FilterMode)
      ? (stored.activeFilter as FilterMode)
      : "all",
    currentQuestionId: sanitizeIdentifier(stored.currentQuestionId),
    lastByFilter,
    searchQuery: sanitizeSearchQuery(stored.searchQuery),
    searchQuestionId: sanitizeIdentifier(stored.searchQuestionId),
    updatedAt: sanitizeTimestamp(stored.updatedAt) ?? now,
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
  now = Date.now(),
  examHistory: ExamHistoryEntry[] = []
): ProgressExportV1 {
  const { key: _omitKey, ...sessionWithoutKey } = session;
  const payload: ProgressExportV1 = {
    schemaVersion: 1,
    exportedAt: now,
    catalogVersion,
    session: sessionWithoutKey,
    progress: Array.from(progressMap.values()).sort((a, b) =>
      a.questionId.localeCompare(b.questionId, "en", { numeric: true })
    ),
  };
  if (examHistory.length > 0) {
    payload.examHistory = sanitizeExamHistoryList(examHistory);
  }
  return payload;
}

export function sanitizeProgressItem(raw: unknown): QuestionProgress {
  if (!raw || typeof raw !== "object") {
    throw new Error("Nieprawidłowy wpis postępu w pliku.");
  }
  const r = raw as Record<string, unknown>;
  const questionId = sanitizeIdentifier(r.questionId);
  if (!questionId) {
    throw new Error("Nieprawidłowy lub brakujący identyfikator pytania w pliku importu.");
  }
  return {
    questionId,
    lastAnswer: sanitizeAnswerChoice(r.lastAnswer),
    isCorrect: typeof r.isCorrect === "boolean" ? r.isCorrect : null,
    answeredAt: sanitizeTimestamp(r.answeredAt),
    firstAnsweredAt: sanitizeTimestamp(r.firstAnsweredAt),
    attempts: sanitizeCounter(r.attempts),
    wrongCount: sanitizeCounter(r.wrongCount),
    needsReview: Boolean(r.needsReview),
    needsExplanation: Boolean(r.needsExplanation),
    updatedAt: sanitizeTimestamp(r.updatedAt) ?? Date.now(),
  };
}

export function parseAndValidateExport(jsonText: string): ProgressExportV1 {
  if (typeof jsonText !== "string" || jsonText.length > MAX_IMPORT_FILE_BYTES) {
    throw new Error("Plik importu jest zbyt duży (maksymalnie 2 MB).");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Wybrany plik nie jest poprawnym dokumentem JSON.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Nieprawidłowa struktura pliku eksportu.");
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    throw new Error("Nieobsługiwana wersja pliku eksportu.");
  }

  if (!Array.isArray(obj.progress)) {
    throw new Error("Brak listy postępu w pliku importu.");
  }

  if (obj.progress.length > MAX_IMPORT_PROGRESS_ITEMS) {
    throw new Error(
      `Plik importu zawiera zbyt wiele wpisów (maksymalnie ${MAX_IMPORT_PROGRESS_ITEMS}).`
    );
  }

  const rawSession = (obj.session && typeof obj.session === "object" && !Array.isArray(obj.session)
    ? obj.session
    : {}) as Partial<SessionState>;

  const normalizedSession = normalizeStoredSession(rawSession);
  const { key: _omitKey, ...sessionWithoutKey } = normalizedSession;

  const catalogVersion =
    typeof obj.catalogVersion === "string" && obj.catalogVersion.trim().length > 0
      ? obj.catalogVersion.trim().slice(0, 64)
      : "unknown";

  const examHistory =
    obj.examHistory !== undefined ? sanitizeExamHistoryList(obj.examHistory) : [];

  return {
    schemaVersion: 1,
    exportedAt: sanitizeTimestamp(obj.exportedAt) ?? Date.now(),
    catalogVersion,
    session: sessionWithoutKey,
    progress: obj.progress.map(sanitizeProgressItem),
    ...(examHistory.length > 0 ? { examHistory } : {}),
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
