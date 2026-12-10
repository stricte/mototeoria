import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildExportPayload,
  parseAndValidateExport,
} from "../../../../shared/progress-core";
import {
  createProgressStore,
  type ProgressStore,
  type SqliteBindValue,
  type SqliteDriver,
} from "../sqlite-db";

function createNodeSqliteDriver(db: DatabaseSync): SqliteDriver {
  return {
    async execAsync(source: string) {
      db.exec(source);
    },
    async runAsync(source: string, ...params: SqliteBindValue[]) {
      return db.prepare(source).run(...params);
    },
    async getFirstAsync<T>(source: string, ...params: SqliteBindValue[]) {
      const row = db.prepare(source).get(...params);
      return (row as T | undefined) ?? null;
    },
    async getAllAsync<T>(source: string, ...params: SqliteBindValue[]) {
      return db.prepare(source).all(...params) as T[];
    },
    async withTransactionAsync(task: () => Promise<void>) {
      db.exec("BEGIN");
      try {
        await task();
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}

describe("mobile sqlite-db (real SQLite)", () => {
  let rawDb: DatabaseSync;
  let store: ProgressStore;

  beforeEach(() => {
    rawDb = new DatabaseSync(":memory:");
    const driver = createNodeSqliteDriver(rawDb);
    store = createProgressStore(async () => driver);
  });

  afterEach(() => {
    rawDb.close();
  });

  it("records answers, preserves needsReview on subsequent correct answer, and supports clearAnswer", async () => {
    const wrong = await store.recordAnswer("1001", "N", false, 1_000);
    expect(wrong.lastAnswer).toBe("N");
    expect(wrong.isCorrect).toBe(false);
    expect(wrong.attempts).toBe(1);
    expect(wrong.wrongCount).toBe(1);
    expect(wrong.needsReview).toBe(true);

    const corrected = await store.recordAnswer("1001", "T", true, 2_000);
    expect(corrected.lastAnswer).toBe("T");
    expect(corrected.isCorrect).toBe(true);
    expect(corrected.attempts).toBe(2);
    expect(corrected.wrongCount).toBe(1);
    expect(corrected.firstAnsweredAt).toBe(1_000);
    expect(corrected.answeredAt).toBe(2_000);
    // Answering correctly never auto-clears needsReview
    expect(corrected.needsReview).toBe(true);

    const cleared = await store.clearAnswer("1001", 3_000);
    expect(cleared.lastAnswer).toBeNull();
    expect(cleared.isCorrect).toBeNull();
    expect(cleared.attempts).toBe(2);

    const reloaded = await store.getProgress("1001");
    expect(reloaded).toEqual(cleared);
  });

  it("persists review and explanation flags and session search state", async () => {
    await store.setNeedsReview("2002", true, 500);
    await store.setNeedsExplanation("2002", true, 600);

    const item = await store.getProgress("2002");
    expect(item?.needsReview).toBe(true);
    expect(item?.needsExplanation).toBe(true);

    await store.saveSession({
      key: "session",
      activeFilter: "unanswered",
      currentQuestionId: "2002",
      lastByFilter: { all: "1001", unanswered: "2002" },
      searchQuery: "policjant",
      searchQuestionId: "2002",
      updatedAt: 9_000,
    });

    const session = await store.getSession();
    expect(session.activeFilter).toBe("unanswered");
    expect(session.currentQuestionId).toBe("2002");
    expect(session.lastByFilter).toEqual({ all: "1001", unanswered: "2002" });
    expect(session.searchQuery).toBe("policjant");
    expect(session.searchQuestionId).toBe("2002");
  });

  it("supports ProgressExportV1 round-trip compatible with web IndexedDB (replace & merge)", async () => {
    await store.recordAnswer("10", "T", true, 1_000);
    await store.recordAnswer("20", "A", false, 2_000);
    await store.saveSession({
      key: "session",
      activeFilter: "review",
      currentQuestionId: "20",
      lastByFilter: { all: "10", review: "20" },
      searchQuery: "tramwaj",
      searchQuestionId: "20",
      updatedAt: 2_500,
    });

    const initialMap = await store.getAllProgress();
    const initialSession = await store.getSession();
    const exportedJson = JSON.stringify(buildExportPayload(initialSession, initialMap, "07.2026", 3_000));
    const parsed = parseAndValidateExport(exportedJson);

    // Clear and restore via replace
    await store.clearAllProgress();
    expect((await store.getAllProgress()).size).toBe(0);

    const replaced = await store.importProgressPayload(parsed, "replace");
    expect(replaced.progressMap.size).toBe(2);
    expect(replaced.progressMap.get("20")?.needsReview).toBe(true);
    expect(replaced.session.searchQuery).toBe("tramwaj");

    // Merge incoming newer answer for #20 + new question #30
    const incomingPayload = parseAndValidateExport(
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: 5_000,
        catalogVersion: "07.2026",
        session: {
          activeFilter: "all",
          currentQuestionId: "30",
          lastByFilter: { all: "30" },
          searchQuery: "",
          searchQuestionId: null,
          updatedAt: 5_000,
        },
        progress: [
          {
            questionId: "20",
            lastAnswer: "B",
            isCorrect: true,
            answeredAt: 4_500,
            firstAnsweredAt: 4_500,
            attempts: 3,
            wrongCount: 1,
            needsReview: false,
            needsExplanation: true,
            updatedAt: 4_500,
          },
          {
            questionId: "30",
            lastAnswer: "T",
            isCorrect: true,
            answeredAt: 4_800,
            firstAnsweredAt: 4_800,
            attempts: 1,
            wrongCount: 0,
            needsReview: false,
            needsExplanation: false,
            updatedAt: 4_800,
          },
        ],
      })
    );

    const merged = await store.importProgressPayload(incomingPayload, "merge");
    expect(merged.progressMap.size).toBe(3);
    const q20 = merged.progressMap.get("20");
    expect(q20?.lastAnswer).toBe("B");
    expect(q20?.isCorrect).toBe(true);
    expect(q20?.firstAnsweredAt).toBe(2_000);
    expect(q20?.needsReview).toBe(true);
    expect(q20?.needsExplanation).toBe(true);
    expect(merged.session.lastByFilter).toEqual({ all: "30", review: "20" });
  });

  it("batches multi-chunk progress imports (125 items) accurately in replace and merge modes", async () => {
    let runAsyncCalls = 0;
    const baseDriver = createNodeSqliteDriver(rawDb);
    const countingDriver: SqliteDriver = {
      ...baseDriver,
      async runAsync(source: string, ...params: SqliteBindValue[]) {
        runAsyncCalls++;
        return baseDriver.runAsync(source, ...params);
      },
    };
    const countedStore = createProgressStore(async () => countingDriver);
    await countedStore.init();

    const makeItems = (startId: number, count: number, timestampBase: number, answer: string) =>
      Array.from({ length: count }, (_, idx) => {
        const id = String(startId + idx);
        const isCorrect = idx % 3 !== 0;
        return {
          questionId: id,
          lastAnswer: answer,
          isCorrect,
          answeredAt: timestampBase + idx,
          firstAnsweredAt: timestampBase + idx,
          attempts: 1,
          wrongCount: isCorrect ? 0 : 1,
          needsReview: !isCorrect,
          needsExplanation: idx % 5 === 0,
          updatedAt: timestampBase + idx,
        };
      });

    const replacePayload = parseAndValidateExport(
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: 10_000,
        catalogVersion: "07.2026",
        session: {
          activeFilter: "all",
          currentQuestionId: "1001",
          lastByFilter: { all: "1001" },
          searchQuery: "",
          searchQuestionId: null,
          updatedAt: 10_000,
        },
        progress: makeItems(1000, 125, 1_000, "T"),
      })
    );

    runAsyncCalls = 0;
    const replaced = await countedStore.importProgressPayload(replacePayload, "replace");
    expect(replaced.progressMap.size).toBe(125);
    // 1 DELETE + 3 batched INSERTs (50 + 50 + 25) + 1 meta UPSERT = 5 statements (not 127!)
    expect(runAsyncCalls).toBe(5);

    const reloadedAfterReplace = await countedStore.getAllProgress();
    expect(reloadedAfterReplace.size).toBe(125);
    expect(reloadedAfterReplace.get("1000")).toEqual(replacePayload.progress[0]);
    expect(reloadedAfterReplace.get("1124")).toEqual(replacePayload.progress[124]);

    // Merge 125 incoming items: 50 overlapping (1075..1124) with newer answers + 75 brand new (1125..1199)
    const mergePayload = parseAndValidateExport(
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: 20_000,
        catalogVersion: "07.2026",
        session: {
          activeFilter: "review",
          currentQuestionId: "1199",
          lastByFilter: { review: "1199" },
          searchQuery: "",
          searchQuestionId: null,
          updatedAt: 20_000,
        },
        progress: makeItems(1075, 125, 5_000, "N"),
      })
    );

    runAsyncCalls = 0;
    const merged = await countedStore.importProgressPayload(mergePayload, "merge");
    expect(merged.progressMap.size).toBe(200);
    // 3 batched INSERTs (50 + 50 + 25) + 1 meta UPSERT = 4 statements (not 126!)
    expect(runAsyncCalls).toBe(4);

    const reloadedAfterMerge = await countedStore.getAllProgress();
    expect(reloadedAfterMerge.size).toBe(200);
    // Overlapping item #1075 kept earlier firstAnsweredAt and took newer lastAnswer "N"
    const overlap = reloadedAfterMerge.get("1075");
    expect(overlap?.lastAnswer).toBe("N");
    expect(overlap?.firstAnsweredAt).toBe(1_075);
    expect(overlap?.answeredAt).toBe(5_000);
    // Brand new item #1199 persisted accurately
    expect(reloadedAfterMerge.get("1199")?.lastAnswer).toBe("N");
  });

  it("persists exam_history, supports markManyNeedsReview, and round-trips examHistory in backup merge/replace", async () => {
    const exam1 = {
      id: "exam_m1",
      startedAt: 1_000,
      finishedAt: 2_000,
      durationMs: 1_000,
      score: 3,
      maxScore: 3,
      passThreshold: 68,
      passed: false,
      finishReason: "completed" as const,
      basicScore: 3,
      basicMaxScore: 3,
      basicCorrect: 1,
      basicTotal: 1,
      specialistScore: 0,
      specialistMaxScore: 0,
      specialistCorrect: 0,
      specialistTotal: 0,
      answers: [
        {
          questionId: "99",
          section: "podstawowy" as const,
          points: 3,
          selectedChoice: "T",
          correctAnswer: "T",
          isCorrect: true,
          earnedPoints: 3,
          timedOut: false,
        },
      ],
    };

    const saved = await store.saveExamHistoryEntry(exam1);
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe("exam_m1");

    // Batch mark needsReview without setting lastAnswer
    await store.markManyNeedsReview(["99", "201", "99"], 3_000);
    const p99 = await store.getProgress("99");
    const p201 = await store.getProgress("201");
    expect(p99?.needsReview).toBe(true);
    expect(p99?.lastAnswer).toBeNull();
    expect(p201?.needsReview).toBe(true);

    // Export and import (merge & replace)
    const session = await store.getSession();
    const map = await store.getAllProgress();
    const exported = JSON.stringify(
      buildExportPayload(session, map, "07.2026", 4_000, saved)
    );
    const parsed = parseAndValidateExport(exported);
    expect(parsed.examHistory).toHaveLength(1);

    const exam2 = { ...exam1, id: "exam_m2", finishedAt: 5_000 };
    await store.saveExamHistoryEntry(exam2);
    const merged = await store.importProgressPayload(parsed, "merge");
    expect(merged.examHistory.map((e) => e.id)).toEqual(["exam_m2", "exam_m1"]);

    const replaced = await store.importProgressPayload(parsed, "replace");
    expect(replaced.examHistory.map((e) => e.id)).toEqual(["exam_m1"]);

    const afterDelete = await store.deleteExamHistoryEntry("exam_m1");
    expect(afterDelete).toHaveLength(0);
  });

  it("serializes concurrent SQLite write transactions after clearAllProgress without nested-transaction rollbacks", async () => {
    const makeExam = (id: string, finishedAt: number) => ({
      id,
      startedAt: finishedAt - 1_000,
      finishedAt,
      durationMs: 1_000,
      score: 0,
      maxScore: 3,
      passThreshold: 68,
      passed: false,
      finishReason: "completed" as const,
      basicScore: 0,
      basicMaxScore: 3,
      basicCorrect: 0,
      basicTotal: 1,
      specialistScore: 0,
      specialistMaxScore: 0,
      specialistCorrect: 0,
      specialistTotal: 0,
      answers: [
        {
          questionId: "501",
          section: "podstawowy" as const,
          points: 3,
          selectedChoice: "N",
          correctAnswer: "T",
          isCorrect: false,
          earnedPoints: 0,
          timedOut: false,
        },
      ],
    });

    // Simulate previous exams, then full progress reset
    await store.saveExamHistoryEntry(makeExam("exam_before_reset", 1_000));
    await store.clearAllProgress();
    expect(await store.getAllExamHistory()).toHaveLength(0);

    // Trigger concurrent SQLite transactions (previously threw "cannot start a transaction
    // within a transaction" in expo-sqlite and rolled back exam_history!)
    const [savedHistory, markedReview] = await Promise.all([
      store.saveExamHistoryEntry(makeExam("exam_after_reset", 2_000)),
      store.markManyNeedsReview(["501", "502"], 2_000),
      store.saveSession({
        key: "session",
        activeFilter: "all",
        currentQuestionId: "501",
        lastByFilter: { all: "501" },
        searchQuery: "",
        searchQuestionId: null,
        updatedAt: 2_000,
      }),
    ]);

    expect(savedHistory.map((e) => e.id)).toEqual(["exam_after_reset"]);
    expect(markedReview).toHaveLength(2);

    const reloadedHistory = await store.getAllExamHistory();
    expect(reloadedHistory.map((e) => e.id)).toEqual(["exam_after_reset"]);
    expect((await store.getProgress("501"))?.needsReview).toBe(true);
    expect((await store.getProgress("502"))?.needsReview).toBe(true);
  });
});
