import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  ExamHistoryEntry,
  ProgressExportV1,
  QuestionProgress,
  SessionState,
} from "../types";
import {
  MAX_EXAM_HISTORY_ITEMS,
  mergeExamHistory,
  sanitizeExamHistoryList,
} from "../../shared/exam-core";
import {
  applyAnswerToProgress,
  clearAnswerFromProgress,
  createDefaultSession,
  createEmptyProgress,
  mergeProgressItems,
  mergeSessionStates,
  normalizeStoredSession,
} from "../../shared/progress-core";

export {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_PROGRESS_ITEMS,
  MAX_SEARCH_QUERY_LENGTH,
  VALID_FILTERS,
  applyAnswerToProgress,
  buildExportPayload,
  clearAnswerFromProgress,
  createDefaultSession,
  createEmptyProgress,
  getMostRecentlyAnswered,
  mergeProgressItems,
  mergeSessionStates,
  normalizeStoredSession,
  parseAndValidateExport,
  sanitizeProgressItem,
} from "../../shared/progress-core";

export const DB_NAME = "prawo-jazdy-a-db";
export const DB_VERSION = 2;

interface PrawoJazdyDB extends DBSchema {
  progress: {
    key: string;
    value: QuestionProgress;
  };
  meta: {
    key: string;
    value: SessionState;
  };
  examHistory: {
    key: string;
    value: ExamHistoryEntry;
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
      if (!db.objectStoreNames.contains("examHistory")) {
        db.createObjectStore("examHistory", { keyPath: "id" });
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

export async function markManyNeedsReview(
  questionIds: string[],
  now = Date.now()
): Promise<QuestionProgress[]> {
  const uniqueIds = Array.from(new Set(questionIds.filter((id) => id.trim().length > 0)));
  if (uniqueIds.length === 0) return [];

  const db = await openAppDb();
  try {
    const tx = db.transaction("progress", "readwrite");
    const updatedItems: QuestionProgress[] = [];
    for (const questionId of uniqueIds) {
      const existing = (await tx.store.get(questionId)) ?? createEmptyProgress(questionId, now);
      const updated: QuestionProgress = {
        ...existing,
        needsReview: true,
        updatedAt: now,
      };
      await tx.store.put(updated);
      updatedItems.push(updated);
    }
    await tx.done;
    return updatedItems;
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

export async function getAllExamHistory(): Promise<ExamHistoryEntry[]> {
  const db = await openAppDb();
  try {
    const rows = await db.getAll("examHistory");
    return sanitizeExamHistoryList(rows);
  } finally {
    db.close();
  }
}

export async function saveExamHistoryEntry(
  entry: ExamHistoryEntry
): Promise<ExamHistoryEntry[]> {
  const db = await openAppDb();
  try {
    const tx = db.transaction("examHistory", "readwrite");
    await tx.store.put(entry);
    const all = sanitizeExamHistoryList(await tx.store.getAll());
    if (all.length > MAX_EXAM_HISTORY_ITEMS) {
      for (const stale of all.slice(MAX_EXAM_HISTORY_ITEMS)) {
        await tx.store.delete(stale.id);
      }
    }
    await tx.done;
    return all.slice(0, MAX_EXAM_HISTORY_ITEMS);
  } finally {
    db.close();
  }
}

export async function deleteExamHistoryEntry(id: string): Promise<ExamHistoryEntry[]> {
  const db = await openAppDb();
  try {
    const tx = db.transaction("examHistory", "readwrite");
    await tx.store.delete(id);
    const remaining = sanitizeExamHistoryList(await tx.store.getAll());
    await tx.done;
    return remaining;
  } finally {
    db.close();
  }
}

export async function getSession(): Promise<SessionState> {
  const db = await openAppDb();
  try {
    const stored = await db.get("meta", "session");
    return normalizeStoredSession(stored);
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

export async function importProgressPayload(
  payload: ProgressExportV1,
  mode: "replace" | "merge"
): Promise<{
  progressMap: Map<string, QuestionProgress>;
  session: SessionState;
  examHistory: ExamHistoryEntry[];
}> {
  const db = await openAppDb();
  try {
    const tx = db.transaction(["progress", "meta", "examHistory"], "readwrite");
    const progressStore = tx.objectStore("progress");
    const metaStore = tx.objectStore("meta");
    const examStore = tx.objectStore("examHistory");

    const nextMap = new Map<string, QuestionProgress>();
    const incomingExams = sanitizeExamHistoryList(payload.examHistory ?? []);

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

      await examStore.clear();
      for (const exam of incomingExams) {
        await examStore.put(exam);
      }

      await tx.done;
      return { progressMap: nextMap, session: nextSession, examHistory: incomingExams };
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
    const nextSession = mergeSessionStates(existingSession, payload.session);
    await metaStore.put(nextSession);

    const existingExams = sanitizeExamHistoryList(await examStore.getAll());
    const mergedExams = mergeExamHistory(existingExams, incomingExams);
    await examStore.clear();
    for (const exam of mergedExams) {
      await examStore.put(exam);
    }

    await tx.done;
    return { progressMap: nextMap, session: nextSession, examHistory: mergedExams };
  } finally {
    db.close();
  }
}

export async function clearAllProgress(): Promise<void> {
  dbEpoch++;
  const db = await openAppDb();
  try {
    const tx = db.transaction(["progress", "meta", "examHistory"], "readwrite");
    await tx.objectStore("progress").clear();
    await tx.objectStore("meta").clear();
    await tx.objectStore("examHistory").clear();
    await tx.done;
  } finally {
    db.close();
  }
}
