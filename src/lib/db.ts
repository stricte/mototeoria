import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  ProgressExportV1,
  QuestionProgress,
  SessionState,
} from "../types";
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
    const nextSession = mergeSessionStates(existingSession, payload.session);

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
