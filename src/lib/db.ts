import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  FilterMode,
  ProgressExportV1,
  QuestionProgress,
  SessionState,
} from "../types";

export const DB_NAME = "prawo-jazdy-a-db";
export const DB_VERSION = 1;

interface PrawoJazdyDB extends DBSchema {
  progress: {
    key: string;
    value: QuestionProgress;
  };
  meta: {
    key: string;
    value: SessionState;
  };
}

const VALID_FILTERS: ReadonlySet<FilterMode> = new Set([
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

export async function openAppDb(): Promise<IDBPDatabase<PrawoJazdyDB>> {
  return openDB<PrawoJazdyDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("progress")) {
        db.createObjectStore("progress", { keyPath: "questionId" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    },
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore storage persistence errors on unsupported browsers
  }
  return false;
}

export async function getAllProgress(): Promise<Map<string, QuestionProgress>> {
  const db = await openAppDb();
  try {
    const rows = await db.getAll("progress");
    const map = new Map<string, QuestionProgress>();
    for (const row of rows) {
      map.set(row.questionId, row);
    }
    return map;
  } finally {
    db.close();
  }
}

export async function getProgress(questionId: string): Promise<QuestionProgress | undefined> {
  const db = await openAppDb();
  try {
    return await db.get("progress", questionId);
  } finally {
    db.close();
  }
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

export async function recordAnswer(
  questionId: string,
  choiceKey: string,
  isCorrect: boolean,
  now = Date.now()
): Promise<QuestionProgress> {
  const db = await openAppDb();
  try {
    const tx = db.transaction("progress", "readwrite");
    const existing = await tx.store.get(questionId);
    const updated = applyAnswerToProgress(existing, questionId, choiceKey, isCorrect, now);

    await tx.store.put(updated);
    await tx.done;
    return updated;
  } finally {
    db.close();
  }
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

export async function clearAnswer(
  questionId: string,
  now = Date.now()
): Promise<QuestionProgress> {
  const db = await openAppDb();
  try {
    const tx = db.transaction("progress", "readwrite");
    const existing = await tx.store.get(questionId);
    const updated = clearAnswerFromProgress(existing, questionId, now);

    await tx.store.put(updated);
    await tx.done;
    return updated;
  } finally {
    db.close();
  }
}

export async function setNeedsReview(
  questionId: string,
  needsReview: boolean,
  now = Date.now()
): Promise<QuestionProgress> {
  const db = await openAppDb();
  try {
    const tx = db.transaction("progress", "readwrite");
    const existing = (await tx.store.get(questionId)) ?? createEmptyProgress(questionId, now);
    const updated: QuestionProgress = {
      ...existing,
      needsReview,
      updatedAt: now,
    };
    await tx.store.put(updated);
    await tx.done;
    return updated;
  } finally {
    db.close();
  }
}

export async function setNeedsExplanation(
  questionId: string,
  needsExplanation: boolean,
  now = Date.now()
): Promise<QuestionProgress> {
  const db = await openAppDb();
  try {
    const tx = db.transaction("progress", "readwrite");
    const existing = (await tx.store.get(questionId)) ?? createEmptyProgress(questionId, now);
    const updated: QuestionProgress = {
      ...existing,
      needsExplanation,
      updatedAt: now,
    };
    await tx.store.put(updated);
    await tx.done;
    return updated;
  } finally {
    db.close();
  }
}

export async function getSession(): Promise<SessionState> {
  const db = await openAppDb();
  try {
    const stored = await db.get("meta", "session");
    if (!stored) return createDefaultSession();
    return {
      key: "session",
      activeFilter: VALID_FILTERS.has(stored.activeFilter) ? stored.activeFilter : "all",
      currentQuestionId: stored.currentQuestionId ?? null,
      lastByFilter: stored.lastByFilter ?? {},
      searchQuery: typeof stored.searchQuery === "string" ? stored.searchQuery : "",
      searchQuestionId:
        typeof stored.searchQuestionId === "string" ? stored.searchQuestionId : null,
      updatedAt: stored.updatedAt ?? Date.now(),
    };
  } finally {
    db.close();
  }
}

let dbEpoch = 0;

export async function saveSession(session: SessionState): Promise<void> {
  const epoch = dbEpoch;
  const db = await openAppDb();
  try {
    if (epoch !== dbEpoch) return;
    await db.put("meta", {
      ...session,
      key: "session",
    });
  } finally {
    db.close();
  }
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

function sanitizeProgressItem(raw: unknown): QuestionProgress {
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
    : {}) as Record<string, unknown>;

  const activeFilter = VALID_FILTERS.has(rawSession.activeFilter as FilterMode)
    ? (rawSession.activeFilter as FilterMode)
    : "all";

  const lastByFilter: Partial<Record<FilterMode, string>> = {};
  if (rawSession.lastByFilter && typeof rawSession.lastByFilter === "object") {
    for (const [k, v] of Object.entries(rawSession.lastByFilter as Record<string, unknown>)) {
      if (VALID_FILTERS.has(k as FilterMode) && typeof v === "string") {
        lastByFilter[k as FilterMode] = v;
      }
    }
  }

  return {
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === "number" ? obj.exportedAt : Date.now(),
    catalogVersion: typeof obj.catalogVersion === "string" ? obj.catalogVersion : "unknown",
    session: {
      activeFilter,
      currentQuestionId:
        typeof rawSession.currentQuestionId === "string" ? rawSession.currentQuestionId : null,
      lastByFilter,
      searchQuery: typeof rawSession.searchQuery === "string" ? rawSession.searchQuery : "",
      searchQuestionId:
        typeof rawSession.searchQuestionId === "string" ? rawSession.searchQuestionId : null,
      updatedAt: typeof rawSession.updatedAt === "number" ? rawSession.updatedAt : Date.now(),
    },
    progress: obj.progress.map(sanitizeProgressItem),
  };
}

function mergeProgressItems(local: QuestionProgress, incoming: QuestionProgress): QuestionProgress {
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

export async function importProgressPayload(
  payload: ProgressExportV1,
  mode: "replace" | "merge"
): Promise<{ progressMap: Map<string, QuestionProgress>; session: SessionState }> {
  const db = await openAppDb();
  try {
    const tx = db.transaction(["progress", "meta"], "readwrite");
    const progressStore = tx.objectStore("progress");
    const metaStore = tx.objectStore("meta");

    const nextMap = new Map<string, QuestionProgress>();

    if (mode === "replace") {
      await progressStore.clear();
      for (const item of payload.progress) {
        await progressStore.put(item);
        nextMap.set(item.questionId, item);
      }
      const nextSession: SessionState = {
        key: "session",
        ...payload.session,
      };
      await metaStore.put(nextSession);
      await tx.done;
      return { progressMap: nextMap, session: nextSession };
    }

    // Merge mode
    const existingRows = await progressStore.getAll();
    for (const row of existingRows) {
      nextMap.set(row.questionId, row);
    }

    for (const incoming of payload.progress) {
      const existing = nextMap.get(incoming.questionId);
      const merged = existing ? mergeProgressItems(existing, incoming) : incoming;
      await progressStore.put(merged);
      nextMap.set(merged.questionId, merged);
    }

    const existingSession = (await metaStore.get("session")) ?? createDefaultSession(0);
    const nextSession: SessionState =
      payload.session.updatedAt >= existingSession.updatedAt
        ? {
            key: "session",
            ...payload.session,
            lastByFilter: {
              ...existingSession.lastByFilter,
              ...payload.session.lastByFilter,
            },
          }
        : existingSession;

    await metaStore.put(nextSession);
    await tx.done;
    return { progressMap: nextMap, session: nextSession };
  } finally {
    db.close();
  }
}

export async function clearAllProgress(): Promise<void> {
  dbEpoch++;
  const db = await openAppDb();
  try {
    const tx = db.transaction(["progress", "meta"], "readwrite");
    await tx.objectStore("progress").clear();
    await tx.objectStore("meta").clear();
    await tx.done;
  } finally {
    db.close();
  }
}
