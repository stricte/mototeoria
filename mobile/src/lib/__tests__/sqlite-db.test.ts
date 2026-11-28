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
});
