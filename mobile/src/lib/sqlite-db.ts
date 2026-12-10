import type {
  ExamHistoryEntry,
  ProgressExportV1,
  QuestionProgress,
  SessionState,
} from "../../../shared/types";
import {
  MAX_EXAM_HISTORY_ITEMS,
  mergeExamHistory,
  sanitizeExamHistoryEntry,
  sanitizeExamHistoryList,
} from "../../../shared/exam-core";
import {
  applyAnswerToProgress,
  clearAnswerFromProgress,
  createDefaultSession,
  createEmptyProgress,
  mergeProgressItems,
  mergeSessionStates,
  normalizeStoredSession,
} from "../../../shared/progress-core";

export const SQLITE_DB_NAME = "mototeoria.db";

export type SqliteBindValue = string | number | null;

export interface SqliteDriver {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: SqliteBindValue[]): Promise<unknown>;
  getFirstAsync<T>(source: string, ...params: SqliteBindValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: SqliteBindValue[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

interface ProgressRow {
  question_id: string;
  last_answer: string | null;
  is_correct: number | null;
  answered_at: number | null;
  first_answered_at: number | null;
  attempts: number;
  wrong_count: number;
  needs_review: number;
  needs_explanation: number;
  updated_at: number;
}

interface MetaRow {
  key: string;
  value: string;
}

interface ExamHistoryRow {
  id: string;
  finished_at: number;
  payload: string;
}

const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS progress (
  question_id TEXT PRIMARY KEY NOT NULL,
  last_answer TEXT,
  is_correct INTEGER,
  answered_at INTEGER,
  first_answered_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  needs_review INTEGER NOT NULL DEFAULT 0,
  needs_explanation INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS exam_history (
  id TEXT PRIMARY KEY NOT NULL,
  finished_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);
`;

const PROGRESS_BATCH_CHUNK_SIZE = 50;
const SINGLE_ROW_PLACEHOLDERS = "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";

const UPSERT_PROGRESS_PREFIX = `
INSERT INTO progress (
  question_id,
  last_answer,
  is_correct,
  answered_at,
  first_answered_at,
  attempts,
  wrong_count,
  needs_review,
  needs_explanation,
  updated_at
) VALUES `;

const UPSERT_PROGRESS_SUFFIX = `
ON CONFLICT(question_id) DO UPDATE SET
  last_answer = excluded.last_answer,
  is_correct = excluded.is_correct,
  answered_at = excluded.answered_at,
  first_answered_at = excluded.first_answered_at,
  attempts = excluded.attempts,
  wrong_count = excluded.wrong_count,
  needs_review = excluded.needs_review,
  needs_explanation = excluded.needs_explanation,
  updated_at = excluded.updated_at
`;

function buildBatchUpsertSql(rowCount: number): string {
  const placeholders = new Array<string>(rowCount).fill(SINGLE_ROW_PLACEHOLDERS).join(", ");
  return `${UPSERT_PROGRESS_PREFIX}${placeholders}${UPSERT_PROGRESS_SUFFIX}`;
}

const UPSERT_PROGRESS_SQL = buildBatchUpsertSql(1);
const FULL_BATCH_UPSERT_SQL = buildBatchUpsertSql(PROGRESS_BATCH_CHUNK_SIZE);

const UPSERT_META_SQL = `
INSERT INTO meta (key, value) VALUES (?, ?)
ON CONFLICT(key) DO UPDATE SET value = excluded.value
`;

const UPSERT_EXAM_SQL = `
INSERT INTO exam_history (id, finished_at, payload) VALUES (?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  finished_at = excluded.finished_at,
  payload = excluded.payload
`;

function rowToProgress(row: ProgressRow): QuestionProgress {
  return {
    questionId: row.question_id,
    lastAnswer: row.last_answer,
    isCorrect: row.is_correct === null ? null : row.is_correct === 1,
    answeredAt: row.answered_at,
    firstAnsweredAt: row.first_answered_at,
    attempts: row.attempts,
    wrongCount: row.wrong_count,
    needsReview: row.needs_review === 1,
    needsExplanation: row.needs_explanation === 1,
    updatedAt: row.updated_at,
  };
}

function progressToParams(item: QuestionProgress): SqliteBindValue[] {
  return [
    item.questionId,
    item.lastAnswer,
    item.isCorrect === null ? null : item.isCorrect ? 1 : 0,
    item.answeredAt,
    item.firstAnsweredAt,
    item.attempts,
    item.wrongCount,
    item.needsReview ? 1 : 0,
    item.needsExplanation ? 1 : 0,
    item.updatedAt,
  ];
}

function parseExamRows(rows: ExamHistoryRow[]): ExamHistoryEntry[] {
  const entries: ExamHistoryEntry[] = [];
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.payload);
      const clean = sanitizeExamHistoryEntry(parsed);
      if (clean) entries.push(clean);
    } catch {
      // Ignore malformed rows
    }
  }
  return sanitizeExamHistoryList(entries);
}

export interface ProgressStore {
  init(): Promise<void>;
  getAllProgress(): Promise<Map<string, QuestionProgress>>;
  getProgress(questionId: string): Promise<QuestionProgress | undefined>;
  recordAnswer(
    questionId: string,
    choiceKey: string,
    isCorrect: boolean,
    now?: number
  ): Promise<QuestionProgress>;
  clearAnswer(questionId: string, now?: number): Promise<QuestionProgress>;
  setNeedsReview(
    questionId: string,
    needsReview: boolean,
    now?: number
  ): Promise<QuestionProgress>;
  markManyNeedsReview(questionIds: string[], now?: number): Promise<QuestionProgress[]>;
  setNeedsExplanation(
    questionId: string,
    needsExplanation: boolean,
    now?: number
  ): Promise<QuestionProgress>;
  getAllExamHistory(): Promise<ExamHistoryEntry[]>;
  saveExamHistoryEntry(entry: ExamHistoryEntry): Promise<ExamHistoryEntry[]>;
  deleteExamHistoryEntry(id: string): Promise<ExamHistoryEntry[]>;
  getSession(): Promise<SessionState>;
  saveSession(session: SessionState): Promise<void>;
  importProgressPayload(
    payload: ProgressExportV1,
    mode: "replace" | "merge"
  ): Promise<{
    progressMap: Map<string, QuestionProgress>;
    session: SessionState;
    examHistory: ExamHistoryEntry[];
  }>;
  clearAllProgress(): Promise<void>;
}

export function createProgressStore(getDriver: () => Promise<SqliteDriver>): ProgressStore {
  let initializedPromise: Promise<void> | null = null;
  let dbEpoch = 0;
  // Serialize all write transactions/statements on the shared expo-sqlite connection.
  // expo-sqlite's `withTransactionAsync` executes raw BEGIN/COMMIT/ROLLBACK on the shared
  // handle, so overlapping calls throw "cannot start a transaction within a transaction"
  // and roll back active writes.
  let writeQueue: Promise<void> = Promise.resolve();

  function runSerializedWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(task, task);
    writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async function ensureReady(): Promise<SqliteDriver> {
    const driver = await getDriver();
    if (!initializedPromise) {
      initializedPromise = driver.execAsync(SCHEMA_SQL).catch((err) => {
        initializedPromise = null;
        throw err;
      });
    }
    await initializedPromise;
    return driver;
  }

  async function readProgressRow(
    driver: SqliteDriver,
    questionId: string
  ): Promise<QuestionProgress | undefined> {
    const row = await driver.getFirstAsync<ProgressRow>(
      "SELECT * FROM progress WHERE question_id = ?",
      questionId
    );
    return row ? rowToProgress(row) : undefined;
  }

  async function writeProgressRow(driver: SqliteDriver, item: QuestionProgress): Promise<void> {
    await driver.runAsync(UPSERT_PROGRESS_SQL, ...progressToParams(item));
  }

  async function writeProgressBatch(
    driver: SqliteDriver,
    items: QuestionProgress[]
  ): Promise<void> {
    if (items.length === 0) return;

    for (let offset = 0; offset < items.length; offset += PROGRESS_BATCH_CHUNK_SIZE) {
      const end = Math.min(offset + PROGRESS_BATCH_CHUNK_SIZE, items.length);
      const count = end - offset;
      const sql =
        count === PROGRESS_BATCH_CHUNK_SIZE
          ? FULL_BATCH_UPSERT_SQL
          : count === 1
            ? UPSERT_PROGRESS_SQL
            : buildBatchUpsertSql(count);

      const params: SqliteBindValue[] = [];
      for (let i = offset; i < end; i++) {
        params.push(...progressToParams(items[i]));
      }
      await driver.runAsync(sql, ...params);
    }
  }

  async function readStoredSession(driver: SqliteDriver): Promise<SessionState | null> {
    const row = await driver.getFirstAsync<MetaRow>(
      "SELECT key, value FROM meta WHERE key = ?",
      "session"
    );
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.value) as Partial<SessionState>;
      return normalizeStoredSession(parsed);
    } catch {
      return null;
    }
  }

  async function readAllExamHistory(driver: SqliteDriver): Promise<ExamHistoryEntry[]> {
    const rows = await driver.getAllAsync<ExamHistoryRow>(
      "SELECT id, finished_at, payload FROM exam_history ORDER BY finished_at DESC"
    );
    return parseExamRows(rows);
  }

  return {
    async init(): Promise<void> {
      await ensureReady();
    },

    async getAllProgress(): Promise<Map<string, QuestionProgress>> {
      const driver = await ensureReady();
      const rows = await driver.getAllAsync<ProgressRow>("SELECT * FROM progress");
      const map = new Map<string, QuestionProgress>();
      for (const row of rows) {
        const item = rowToProgress(row);
        map.set(item.questionId, item);
      }
      return map;
    },

    async getProgress(questionId: string): Promise<QuestionProgress | undefined> {
      const driver = await ensureReady();
      return readProgressRow(driver, questionId);
    },

    async recordAnswer(
      questionId: string,
      choiceKey: string,
      isCorrect: boolean,
      now = Date.now()
    ): Promise<QuestionProgress> {
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        let updated!: QuestionProgress;
        await driver.withTransactionAsync(async () => {
          const existing = await readProgressRow(driver, questionId);
          updated = applyAnswerToProgress(existing, questionId, choiceKey, isCorrect, now);
          await writeProgressRow(driver, updated);
        });
        return updated;
      });
    },

    async clearAnswer(questionId: string, now = Date.now()): Promise<QuestionProgress> {
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        let updated!: QuestionProgress;
        await driver.withTransactionAsync(async () => {
          const existing = await readProgressRow(driver, questionId);
          updated = clearAnswerFromProgress(existing, questionId, now);
          await writeProgressRow(driver, updated);
        });
        return updated;
      });
    },

    async setNeedsReview(
      questionId: string,
      needsReview: boolean,
      now = Date.now()
    ): Promise<QuestionProgress> {
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        let updated!: QuestionProgress;
        await driver.withTransactionAsync(async () => {
          const existing =
            (await readProgressRow(driver, questionId)) ?? createEmptyProgress(questionId, now);
          updated = {
            ...existing,
            needsReview,
            updatedAt: now,
          };
          await writeProgressRow(driver, updated);
        });
        return updated;
      });
    },

    async markManyNeedsReview(
      questionIds: string[],
      now = Date.now()
    ): Promise<QuestionProgress[]> {
      const uniqueIds = Array.from(new Set(questionIds.filter((id) => id.trim().length > 0)));
      if (uniqueIds.length === 0) return [];
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        const updatedItems: QuestionProgress[] = [];
        await driver.withTransactionAsync(async () => {
          for (const questionId of uniqueIds) {
            const existing =
              (await readProgressRow(driver, questionId)) ?? createEmptyProgress(questionId, now);
            updatedItems.push({
              ...existing,
              needsReview: true,
              updatedAt: now,
            });
          }
          await writeProgressBatch(driver, updatedItems);
        });
        return updatedItems;
      });
    },

    async setNeedsExplanation(
      questionId: string,
      needsExplanation: boolean,
      now = Date.now()
    ): Promise<QuestionProgress> {
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        let updated!: QuestionProgress;
        await driver.withTransactionAsync(async () => {
          const existing =
            (await readProgressRow(driver, questionId)) ?? createEmptyProgress(questionId, now);
          updated = {
            ...existing,
            needsExplanation,
            updatedAt: now,
          };
          await writeProgressRow(driver, updated);
        });
        return updated;
      });
    },

    async getAllExamHistory(): Promise<ExamHistoryEntry[]> {
      const driver = await ensureReady();
      return readAllExamHistory(driver);
    },

    async saveExamHistoryEntry(entry: ExamHistoryEntry): Promise<ExamHistoryEntry[]> {
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        let updated: ExamHistoryEntry[] = [];
        await driver.withTransactionAsync(async () => {
          await driver.runAsync(UPSERT_EXAM_SQL, entry.id, entry.finishedAt, JSON.stringify(entry));
          const all = await readAllExamHistory(driver);
          if (all.length > MAX_EXAM_HISTORY_ITEMS) {
            for (const stale of all.slice(MAX_EXAM_HISTORY_ITEMS)) {
              await driver.runAsync("DELETE FROM exam_history WHERE id = ?", stale.id);
            }
          }
          updated = all.slice(0, MAX_EXAM_HISTORY_ITEMS);
        });
        return updated;
      });
    },

    async deleteExamHistoryEntry(id: string): Promise<ExamHistoryEntry[]> {
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        let remaining: ExamHistoryEntry[] = [];
        await driver.withTransactionAsync(async () => {
          await driver.runAsync("DELETE FROM exam_history WHERE id = ?", id);
          remaining = await readAllExamHistory(driver);
        });
        return remaining;
      });
    },

    async getSession(): Promise<SessionState> {
      const driver = await ensureReady();
      const stored = await readStoredSession(driver);
      return stored ?? createDefaultSession();
    },

    async saveSession(session: SessionState): Promise<void> {
      const epoch = dbEpoch;
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        if (epoch !== dbEpoch) return;
        const normalized: SessionState = {
          ...session,
          key: "session",
        };
        await driver.runAsync(UPSERT_META_SQL, "session", JSON.stringify(normalized));
      });
    },

    async importProgressPayload(
      payload: ProgressExportV1,
      mode: "replace" | "merge"
    ): Promise<{
      progressMap: Map<string, QuestionProgress>;
      session: SessionState;
      examHistory: ExamHistoryEntry[];
    }> {
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        const nextMap = new Map<string, QuestionProgress>();
        let nextSession: SessionState = createDefaultSession();
        const incomingExams = sanitizeExamHistoryList(payload.examHistory ?? []);
        let nextExamHistory: ExamHistoryEntry[] = incomingExams;

        await driver.withTransactionAsync(async () => {
          if (mode === "replace") {
            await driver.runAsync("DELETE FROM progress");
            for (const item of payload.progress) {
              nextMap.set(item.questionId, item);
            }
            await writeProgressBatch(driver, Array.from(nextMap.values()));
            nextSession = {
              key: "session",
              ...payload.session,
            };
            await driver.runAsync(UPSERT_META_SQL, "session", JSON.stringify(nextSession));

            const existingExams = await readAllExamHistory(driver);
            if (existingExams.length > 0 || incomingExams.length > 0) {
              await driver.runAsync("DELETE FROM exam_history");
              for (const exam of incomingExams) {
                await driver.runAsync(
                  UPSERT_EXAM_SQL,
                  exam.id,
                  exam.finishedAt,
                  JSON.stringify(exam)
                );
              }
            }
            nextExamHistory = incomingExams;
            return;
          }

          // Merge mode
          const existingRows = await driver.getAllAsync<ProgressRow>("SELECT * FROM progress");
          for (const row of existingRows) {
            const item = rowToProgress(row);
            nextMap.set(item.questionId, item);
          }

          const updatedItems = new Map<string, QuestionProgress>();
          for (const incoming of payload.progress) {
            const existing = nextMap.get(incoming.questionId);
            const merged = existing ? mergeProgressItems(existing, incoming) : incoming;
            nextMap.set(merged.questionId, merged);
            updatedItems.set(merged.questionId, merged);
          }
          await writeProgressBatch(driver, Array.from(updatedItems.values()));

          const existingSession = (await readStoredSession(driver)) ?? createDefaultSession(0);
          nextSession = mergeSessionStates(existingSession, payload.session);
          await driver.runAsync(UPSERT_META_SQL, "session", JSON.stringify(nextSession));

          const existingExams = await readAllExamHistory(driver);
          if (incomingExams.length === 0) {
            nextExamHistory = existingExams;
          } else {
            nextExamHistory = mergeExamHistory(existingExams, incomingExams);
            await driver.runAsync("DELETE FROM exam_history");
            for (const exam of nextExamHistory) {
              await driver.runAsync(
                UPSERT_EXAM_SQL,
                exam.id,
                exam.finishedAt,
                JSON.stringify(exam)
              );
            }
          }
        });

        return { progressMap: nextMap, session: nextSession, examHistory: nextExamHistory };
      });
    },

    async clearAllProgress(): Promise<void> {
      dbEpoch++;
      return runSerializedWrite(async () => {
        const driver = await ensureReady();
        await driver.withTransactionAsync(async () => {
          await driver.runAsync("DELETE FROM progress");
          await driver.runAsync("DELETE FROM meta");
          await driver.runAsync("DELETE FROM exam_history");
        });
      });
    },
  };
}

let defaultDriverPromise: Promise<SqliteDriver> | null = null;

async function getExpoSqliteDriver(): Promise<SqliteDriver> {
  if (!defaultDriverPromise) {
    defaultDriverPromise = import("expo-sqlite")
      .then((SQLite) => SQLite.openDatabaseAsync(SQLITE_DB_NAME))
      .then((db) => db as unknown as SqliteDriver)
      .catch((err) => {
        defaultDriverPromise = null;
        throw err;
      });
  }
  return defaultDriverPromise;
}

export const mobileDb: ProgressStore = createProgressStore(getExpoSqliteDriver);
