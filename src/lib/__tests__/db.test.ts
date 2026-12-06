import { beforeEach, describe, expect, it } from "vitest";
import { evaluateExamAnswers } from "../../../shared/exam-core";
import {
  buildExportPayload,
  clearAllProgress,
  clearAnswer,
  deleteExamHistoryEntry,
  getAllExamHistory,
  getAllProgress,
  getMostRecentlyAnswered,
  getProgress,
  getSession,
  importProgressPayload,
  markManyNeedsReview,
  parseAndValidateExport,
  recordAnswer,
  saveExamHistoryEntry,
  saveSession,
  setNeedsExplanation,
  setNeedsReview,
} from "../db";

describe("IndexedDB progress & session persistence", () => {
  beforeEach(async () => {
    await clearAllProgress();
  });

  it("restores #500 acceptance criterion: question, saved answer, and active filter", async () => {
    await recordAnswer("500", "T", true, 1_700_000_000_500);
    await saveSession({
      key: "session",
      activeFilter: "podstawowy",
      currentQuestionId: "500",
      lastByFilter: { podstawowy: "500" },
      updatedAt: 1_700_000_000_500,
    });

    const restoredSession = await getSession();
    const restoredProgress = await getProgress("500");

    expect(restoredSession.activeFilter).toBe("podstawowy");
    expect(restoredSession.currentQuestionId).toBe("500");
    expect(restoredProgress?.lastAnswer).toBe("T");
    expect(restoredProgress?.isCorrect).toBe(true);
    expect(restoredProgress?.answeredAt).toBe(1_700_000_000_500);
  });

  it("adds wrong answers to review and NEVER auto-clears on later correct answer", async () => {
    const wrong = await recordAnswer("99", "N", false, 1000);
    expect(wrong.needsReview).toBe(true);
    expect(wrong.wrongCount).toBe(1);
    expect(wrong.attempts).toBe(1);

    // Correct answer later must keep needsReview = true
    const retriedCorrect = await recordAnswer("99", "T", true, 2000);
    expect(retriedCorrect.isCorrect).toBe(true);
    expect(retriedCorrect.needsReview).toBe(true);
    expect(retriedCorrect.attempts).toBe(2);
    expect(retriedCorrect.wrongCount).toBe(1);

    // Manual clear turns off needsReview
    const cleared = await setNeedsReview("99", false, 3000);
    expect(cleared.needsReview).toBe(false);
  });

  it("toggles 'Do wyjaśnienia' on unanswered, wrong, and correct questions", async () => {
    const onUnanswered = await setNeedsExplanation("100", true, 1000);
    expect(onUnanswered.lastAnswer).toBeNull();
    expect(onUnanswered.needsExplanation).toBe(true);

    await recordAnswer("352", "N", true, 1500);
    const onCorrect = await setNeedsExplanation("352", true, 2000);
    expect(onCorrect.isCorrect).toBe(true);
    expect(onCorrect.needsExplanation).toBe(true);

    const toggledOff = await setNeedsExplanation("352", false, 2500);
    expect(toggledOff.needsExplanation).toBe(false);
  });

  it("identifies the most recently answered question by answeredAt timestamp", async () => {
    await recordAnswer("99", "T", true, 1000);
    await recordAnswer("4600", "T", true, 5000);
    await recordAnswer("352", "N", false, 3000);
    // Flagging an unanswered question should not change latest answeredAt
    await setNeedsExplanation("6471", true, 9000);

    const all = await getAllProgress();
    const recent = getMostRecentlyAnswered(all);
    expect(recent?.questionId).toBe("4600");
    expect(recent?.answeredAt).toBe(5000);
  });

  it("round-trips export and import in both replace and merge modes", async () => {
    await recordAnswer("99", "T", true, 1000);
    await setNeedsExplanation("99", true, 1200);
    await saveSession({
      key: "session",
      activeFilter: "all",
      currentQuestionId: "99",
      lastByFilter: { all: "99" },
      updatedAt: 1200,
    });

    const mapBefore = await getAllProgress();
    const sessionBefore = await getSession();
    const exportedJson = JSON.stringify(
      buildExportPayload(sessionBefore, mapBefore, "07.2026", 1500)
    );
    const parsed = parseAndValidateExport(exportedJson);

    // Prepare different local state before merge
    await clearAllProgress();
    await recordAnswer("99", "N", false, 2000); // newer answer on 99
    await recordAnswer("6471", "B", true, 2500);

    const merged = await importProgressPayload(parsed, "merge");
    const merged99 = merged.progressMap.get("99");
    expect(merged99?.lastAnswer).toBe("N"); // newer timestamp wins
    expect(merged99?.needsExplanation).toBe(true); // union of flags
    expect(merged99?.needsReview).toBe(true); // union of flags
    expect(merged.progressMap.get("6471")?.lastAnswer).toBe("B");

    // Replace mode overwrites local state completely
    const replaced = await importProgressPayload(parsed, "replace");
    expect(replaced.progressMap.size).toBe(1);
    expect(replaced.progressMap.get("99")?.lastAnswer).toBe("T");
    expect(replaced.progressMap.has("6471")).toBe(false);
    expect(replaced.session.currentQuestionId).toBe("99");
  });

  it("clears lastAnswer and isCorrect on retry while preserving flags and history", async () => {
    await recordAnswer("99", "N", false, 1000);
    await setNeedsExplanation("99", true, 1500);

    const cleared = await clearAnswer("99", 2000);
    expect(cleared.lastAnswer).toBeNull();
    expect(cleared.isCorrect).toBeNull();
    expect(cleared.needsReview).toBe(true);
    expect(cleared.needsExplanation).toBe(true);
    expect(cleared.attempts).toBe(1);
    expect(cleared.wrongCount).toBe(1);
    expect(cleared.firstAnsweredAt).toBe(1000);
    expect(cleared.updatedAt).toBe(2000);

    const persisted = await getProgress("99");
    expect(persisted?.lastAnswer).toBeNull();
    expect(persisted?.isCorrect).toBeNull();
    expect(persisted?.needsReview).toBe(true);
  });

  it("persists and round-trips activeFilter, searchQuery, and searchQuestionId in IndexedDB and export", async () => {
    await saveSession({
      key: "session",
      activeFilter: "unanswered",
      currentQuestionId: "99",
      lastByFilter: { all: "99", unanswered: "201" },
      searchQuery: "policjant",
      searchQuestionId: "202",
      updatedAt: 5000,
    });

    const restored = await getSession();
    expect(restored.activeFilter).toBe("unanswered");
    expect(restored.searchQuery).toBe("policjant");
    expect(restored.searchQuestionId).toBe("202");

    const exportedJson = JSON.stringify(
      buildExportPayload(restored, new Map(), "07.2026", 6000)
    );
    const parsed = parseAndValidateExport(exportedJson);
    expect(parsed.session.activeFilter).toBe("unanswered");
    expect(parsed.session.searchQuery).toBe("policjant");
    expect(parsed.session.searchQuestionId).toBe("202");
  });

  it("persists examHistory in IndexedDB v2, supports markManyNeedsReview, and merges/replaces examHistory on backup import", async () => {
    const exam1 = evaluateExamAnswers(
      "exam_web_1",
      [
        {
          questionId: "99",
          section: "podstawowy",
          points: 3,
          selectedChoice: "N",
          correctAnswer: "T",
          isCorrect: false,
          earnedPoints: 0,
          timedOut: false,
        },
      ],
      1000,
      2000,
      "completed"
    );

    await saveExamHistoryEntry(exam1);
    expect((await getAllExamHistory()).map((e) => e.id)).toEqual(["exam_web_1"]);

    await markManyNeedsReview(["99", "352", "99"], 2500);
    expect((await getProgress("99"))?.needsReview).toBe(true);
    expect((await getProgress("99"))?.lastAnswer).toBeNull();
    expect((await getProgress("352"))?.needsReview).toBe(true);

    const exportedJson = JSON.stringify(
      buildExportPayload(
        await getSession(),
        await getAllProgress(),
        "07.2026",
        3000,
        await getAllExamHistory()
      )
    );
    const parsed = parseAndValidateExport(exportedJson);

    const exam2 = { ...exam1, id: "exam_web_2", finishedAt: 4000 };
    await saveExamHistoryEntry(exam2);

    const merged = await importProgressPayload(parsed, "merge");
    expect(merged.examHistory.map((e) => e.id)).toEqual(["exam_web_2", "exam_web_1"]);

    const replaced = await importProgressPayload(parsed, "replace");
    expect(replaced.examHistory.map((e) => e.id)).toEqual(["exam_web_1"]);

    const remaining = await deleteExamHistoryEntry("exam_web_1");
    expect(remaining).toHaveLength(0);
  });
});
