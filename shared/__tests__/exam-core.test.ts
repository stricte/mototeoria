import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  collectRecentExamQuestionIds,
  computeExamDetailedStats,
  createExamSession,
  evaluateExamAnswers,
  examReducer,
  formatExamClockMmSs,
  generateExamQuestions,
  getExamAutoReviewQuestionIds,
  mergeExamHistory,
  WORD_EXAM_CONFIG,
} from "../exam-core";
import { buildExportPayload, createDefaultSession, parseAndValidateExport } from "../progress-core";
import type { ExamHistoryEntry, ExamQuestionAnswer, Question, QuestionCatalog } from "../types";

const REAL_CATALOG: QuestionCatalog = JSON.parse(
  readFileSync(resolve(process.cwd(), "public/data/questions.json"), "utf8")
);

function makeTestQuestion(overrides: Partial<Question> & { id: string }): Question {
  const section = overrides.section ?? "podstawowy";
  return {
    text: `Pytanie testowe #${overrides.id}`,
    section,
    points: 3,
    choices:
      section === "podstawowy"
        ? { T: "Tak", N: "Nie" }
        : { A: "Opcja A", B: "Opcja B", C: "Opcja C" },
    answer: section === "podstawowy" ? "T" : "A",
    sourceMedia: null,
    media: null,
    ...overrides,
  };
}

describe("WORD state exam generator (shared/exam-core)", () => {
  it("draws exact WORD kat. A distribution across 100 runs with zero duplicate IDs, media, or text+media", () => {
    for (let run = 0; run < 100; run++) {
      const sheet = generateExamQuestions(REAL_CATALOG.questions);
      expect(sheet).toHaveLength(WORD_EXAM_CONFIG.totalQuestions);

      // Unique IDs
      const ids = new Set(sheet.map((q) => q.id));
      expect(ids.size).toBe(32);

      // Zero duplicate media files within the same exam
      const nonNullMedia = sheet.map((q) => q.media).filter((m): m is string => Boolean(m));
      expect(new Set(nonNullMedia).size).toBe(nonNullMedia.length);

      // Zero duplicate (normalized text + media) pairs within the same exam
      const textMediaKeys = sheet.map(
        (q) => `${q.text.trim().toLowerCase().replace(/\s+/g, " ")}||${q.media ?? ""}`
      );
      expect(new Set(textMediaKeys).size).toBe(32);

      // First 20 are basic TAK/NIE, last 12 are specialist A/B/C
      const basic = sheet.slice(0, 20);
      const spec = sheet.slice(20);

      expect(basic.every((q) => q.section === "podstawowy")).toBe(true);
      expect(basic.every((q) => "T" in q.choices && "N" in q.choices)).toBe(true);
      expect(spec.every((q) => q.section === "specjalistyczny")).toBe(true);
      expect(spec.every((q) => "A" in q.choices && "B" in q.choices && "C" in q.choices)).toBe(
        true
      );

      // Exact point buckets: basic 10x3, 6x2, 4x1 (=46); specialist 6x3, 4x2, 2x1 (=28)
      const countPoints = (list: Question[], pts: number) =>
        list.filter((q) => q.points === pts).length;

      expect(countPoints(basic, 3)).toBe(10);
      expect(countPoints(basic, 2)).toBe(6);
      expect(countPoints(basic, 1)).toBe(4);
      expect(countPoints(spec, 3)).toBe(6);
      expect(countPoints(spec, 2)).toBe(4);
      expect(countPoints(spec, 1)).toBe(2);

      const totalPoints = sheet.reduce((sum, q) => sum + q.points, 0);
      expect(totalPoints).toBe(WORD_EXAM_CONFIG.maxScore); // 74
    }
  });

  it("avoids repeating questions across 10 consecutive exams using a 5-exam rolling history window", () => {
    const history: ExamHistoryEntry[] = [];
    const drawnSets: Set<string>[] = [];

    for (let examIdx = 0; examIdx < 10; examIdx++) {
      const recentIds = collectRecentExamQuestionIds(history, 5);
      const sheet = generateExamQuestions(REAL_CATALOG.questions, Math.random, {
        recentQuestionIds: recentIds,
      });
      const currentIds = new Set(sheet.map((q) => q.id));

      // Must not overlap with any of the previous 5 exams
      for (const id of currentIds) {
        expect(recentIds.has(id)).toBe(false);
      }

      drawnSets.push(currentIds);
      const finishedAt = 10_000 + examIdx * 1000;
      const answers: ExamQuestionAnswer[] = sheet.map((q) => ({
        questionId: q.id,
        section: q.section,
        points: q.points,
        selectedChoice: q.answer,
        correctAnswer: q.answer,
        isCorrect: true,
        earnedPoints: q.points,
        timedOut: false,
      }));
      history.unshift(
        evaluateExamAnswers(`exam_seq_${examIdx}`, answers, finishedAt - 500, finishedAt, "completed")
      );
    }

    expect(drawnSets).toHaveLength(10);
  });

  it("ignores unreached questions from ended_early exams in collectRecentExamQuestionIds and falls back gracefully on minimal catalogs", () => {
    const endedEarly = evaluateExamAnswers(
      "exam_early",
      [
        {
          questionId: "seen_1",
          section: "podstawowy",
          points: 3,
          selectedChoice: "T",
          correctAnswer: "T",
          isCorrect: true,
          earnedPoints: 3,
          timedOut: false,
        },
        {
          questionId: "unreached_2",
          section: "podstawowy",
          points: 3,
          selectedChoice: null,
          correctAnswer: "T",
          isCorrect: false,
          earnedPoints: 0,
          timedOut: false,
        },
      ],
      1000,
      2000,
      "ended_early"
    );

    const recent = collectRecentExamQuestionIds([endedEarly], 5);
    expect(recent.has("seen_1")).toBe(true);
    expect(recent.has("unreached_2")).toBe(false);

    // Passing ALL IDs as recent on a minimal 32-question catalog must still succeed
    const minimalSheet = generateExamQuestions(REAL_CATALOG.questions);
    const allIds = new Set(minimalSheet.map((q) => q.id));
    const redrawn = generateExamQuestions(minimalSheet, Math.random, {
      recentQuestionIds: allIds,
    });
    expect(redrawn).toHaveLength(32);
    expect(new Set(redrawn.map((q) => q.id)).size).toBe(32);
  });
});

describe("WORD exam state machine & timing rules", () => {
  it("enforces basic video flow: 20s reading -> START -> 1x video (paused while buffering) -> 15s answering -> forward-only", () => {
    const q1 = makeTestQuestion({
      id: "v1",
      section: "podstawowy",
      points: 3,
      answer: "T",
      media: "media/clip.mp4",
    });
    const q2 = makeTestQuestion({
      id: "p2",
      section: "podstawowy",
      points: 2,
      answer: "N",
      media: "media/photo.jpg",
    });
    const q3 = makeTestQuestion({
      id: "s3",
      section: "specjalistyczny",
      points: 3,
      answer: "B",
      media: null,
    });

    let state = createExamSession([q1, q2, q3], 10_000);
    expect(state.phase).toBe("reading");
    expect(state.phaseRemainingMs).toBe(20_000);
    expect(state.globalRemainingMs).toBe(25 * 60 * 1000);

    // Cannot select choice or skip ahead during reading phase
    state = examReducer(state, { type: "SELECT_CHOICE", choiceKey: "T" });
    expect(state.selectedChoice).toBeNull();
    state = examReducer(state, { type: "CONFIRM_NEXT", now: 11_000 });
    expect(state.currentIndex).toBe(0);

    // Tick 5 seconds in reading phase
    state = examReducer(state, { type: "TICK", deltaMs: 5_000, now: 15_000 });
    expect(state.phaseRemainingMs).toBe(15_000);
    expect(state.globalRemainingMs).toBe(25 * 60 * 1000 - 5_000);

    // Click START -> enters playing with buffering = true
    state = examReducer(state, { type: "START_MEDIA_EARLY" });
    expect(state.phase).toBe("playing");
    expect(state.isBuffering).toBe(true);

    // While buffering, global timer does NOT decrease
    const globalBeforeBuffering = state.globalRemainingMs;
    state = examReducer(state, { type: "TICK", deltaMs: 4_000, now: 19_000 });
    expect(state.globalRemainingMs).toBe(globalBeforeBuffering);

    // Playback begins -> global ticks, per-question timer stays 0 during video
    state = examReducer(state, { type: "SET_BUFFERING", isBuffering: false });
    state = examReducer(state, { type: "TICK", deltaMs: 6_000, now: 25_000 });
    expect(state.globalRemainingMs).toBe(globalBeforeBuffering - 6_000);
    expect(state.phase).toBe("playing");

    // User selects answer while video plays (allowed in WORD), then changes it after video ends
    state = examReducer(state, { type: "SELECT_CHOICE", choiceKey: "N" });
    expect(state.selectedChoice).toBe("N");

    state = examReducer(state, { type: "VIDEO_ENDED" });
    expect(state.phase).toBe("answering");
    expect(state.phaseRemainingMs).toBe(15_000);
    expect(state.selectedChoice).toBe("N"); // preserved across video end

    state = examReducer(state, { type: "SELECT_CHOICE", choiceKey: "T" });
    state = examReducer(state, { type: "CONFIRM_NEXT", now: 28_000 });

    // Advanced to q2 (basic photo)
    expect(state.currentIndex).toBe(1);
    expect(state.phase).toBe("reading");
    expect(state.phaseRemainingMs).toBe(20_000);
    expect(state.answers).toHaveLength(1);
    expect(state.answers[0]).toMatchObject({
      questionId: "v1",
      selectedChoice: "T",
      isCorrect: true,
      earnedPoints: 3,
      timedOut: false,
    });

    // q2 reading timer expires automatically -> answering (15s) directly for photo
    state = examReducer(state, { type: "TICK", deltaMs: 20_000, now: 48_000 });
    expect(state.phase).toBe("answering");
    expect(state.phaseRemainingMs).toBe(15_000);

    // q2 answering timer expires with no choice -> recorded as timedOut, 0 pts, moves to q3 (specialist)
    state = examReducer(state, { type: "TICK", deltaMs: 15_000, now: 63_000 });
    expect(state.currentIndex).toBe(2);
    expect(state.phase).toBe("answering"); // Specialist starts directly in answering (50s)
    expect(state.phaseRemainingMs).toBe(50_000);
    expect(state.answers[1]).toMatchObject({
      questionId: "p2",
      selectedChoice: null,
      isCorrect: false,
      earnedPoints: 0,
      timedOut: true,
    });

    // Answer q3 correctly and finish exam
    state = examReducer(state, { type: "SELECT_CHOICE", choiceKey: "B" });
    state = examReducer(state, { type: "CONFIRM_NEXT", now: 70_000 });
    expect(state.status).toBe("finished");
    expect(state.finishReason).toBe("completed");
    expect(state.result?.score).toBe(6);
    expect(state.result?.maxScore).toBe(8);
    expect(state.result?.answers).toHaveLength(3);
  });

  it("finishes exam immediately on 25-minute global timeout and scores remaining questions as timed out", () => {
    const q1 = makeTestQuestion({ id: "1", section: "podstawowy", points: 3, answer: "T" });
    const q2 = makeTestQuestion({ id: "2", section: "specjalistyczny", points: 3, answer: "A" });

    let state = createExamSession([q1, q2], 1_000);
    state = examReducer(state, { type: "START_MEDIA_EARLY" });
    state = examReducer(state, { type: "SELECT_CHOICE", choiceKey: "T" });

    // Expire full 25 minutes
    state = examReducer(state, {
      type: "TICK",
      deltaMs: WORD_EXAM_CONFIG.totalDurationMs,
      now: 1_000 + WORD_EXAM_CONFIG.totalDurationMs,
    });

    expect(state.status).toBe("finished");
    expect(state.finishReason).toBe("time_expired");
    expect(state.result?.answers).toHaveLength(2);
    // Current question preserved its selected answer
    expect(state.result?.answers[0].isCorrect).toBe(true);
    expect(state.result?.answers[0].earnedPoints).toBe(3);
    // Unreached question marked timed out with 0 points
    expect(state.result?.answers[1].selectedChoice).toBeNull();
    expect(state.result?.answers[1].timedOut).toBe(true);
    expect(state.result?.answers[1].earnedPoints).toBe(0);
  });

  it("evaluates exact WORD passing threshold: 67 pkt = NEGATYWNY, 68 pkt = POZYTYWNY", () => {
    const sheet = generateExamQuestions(REAL_CATALOG.questions);

    // Build 68/74 (miss two 3-pt questions -> 68)
    const answers68: ExamQuestionAnswer[] = [];
    let missedThree = 0;
    for (const q of sheet) {
      const shouldMiss = q.points === 3 && missedThree < 2;
      if (shouldMiss) missedThree++;
      const wrongChoice = Object.keys(q.choices).find((k) => k !== q.answer)!;
      const pick = shouldMiss ? wrongChoice : q.answer;
      answers68.push({
        questionId: q.id,
        section: q.section,
        points: q.points,
        selectedChoice: pick,
        correctAnswer: q.answer,
        isCorrect: !shouldMiss,
        earnedPoints: shouldMiss ? 0 : q.points,
        timedOut: false,
      });
    }

    const res68 = evaluateExamAnswers("exam_68", answers68, 1000, 61000, "completed");
    expect(res68.score).toBe(68);
    expect(res68.maxScore).toBe(74);
    expect(res68.passed).toBe(true);

    // Miss one additional 1-pt question -> 67/74
    const answers67 = answers68.map((a) => ({ ...a }));
    const onePtIdx = answers67.findIndex((a) => a.points === 1 && a.isCorrect);
    answers67[onePtIdx] = {
      ...answers67[onePtIdx],
      selectedChoice: null,
      isCorrect: false,
      earnedPoints: 0,
      timedOut: true,
    };

    const res67 = evaluateExamAnswers("exam_67", answers67, 1000, 61000, "completed");
    expect(res67.score).toBe(67);
    expect(res67.passed).toBe(false);

    const stats67 = computeExamDetailedStats(res67);
    expect(stats67.incorrectQuestionIds).toHaveLength(3);
    expect(stats67.totalTimedOut).toBe(1);
    expect(formatExamClockMmSs(WORD_EXAM_CONFIG.totalDurationMs)).toBe("25:00");
  });

  it("preserves backup compatibility with schemaVersion 1 with and without examHistory", () => {
    const session = createDefaultSession(1000);
    const entry = evaluateExamAnswers(
      "exam_abc_1",
      [
        {
          questionId: "99",
          section: "podstawowy",
          points: 3,
          selectedChoice: "T",
          correctAnswer: "T",
          isCorrect: true,
          earnedPoints: 3,
          timedOut: false,
        },
      ],
      1000,
      2000,
      "completed"
    );

    const withHistory = buildExportPayload(session, new Map(), "07.2026", 3000, [entry]);
    const parsedWith = parseAndValidateExport(JSON.stringify(withHistory));
    expect(parsedWith.examHistory).toHaveLength(1);
    expect(parsedWith.examHistory?.[0].id).toBe("exam_abc_1");

    // Legacy v1 JSON without examHistory still parses cleanly
    const legacy = buildExportPayload(session, new Map(), "07.2026", 3000);
    expect(legacy.examHistory).toBeUndefined();
    const parsedLegacy = parseAndValidateExport(JSON.stringify(legacy));
    expect(parsedLegacy.examHistory).toBeUndefined();

    // Merge deduplicates by id and sorts newest first
    const newerEntry = { ...entry, id: "exam_abc_2", finishedAt: 5000 };
    const merged = mergeExamHistory([entry], [entry, newerEntry]);
    expect(merged.map((e) => e.id)).toEqual(["exam_abc_2", "exam_abc_1"]);
  });

  it("selects auto-review question IDs accurately for completed vs ended_early exams", () => {
    const baseAnswers: ExamQuestionAnswer[] = [
      {
        questionId: "q_ok",
        section: "podstawowy",
        points: 3,
        selectedChoice: "T",
        correctAnswer: "T",
        isCorrect: true,
        earnedPoints: 3,
        timedOut: false,
      },
      {
        questionId: "q_wrong",
        section: "podstawowy",
        points: 3,
        selectedChoice: "N",
        correctAnswer: "T",
        isCorrect: false,
        earnedPoints: 0,
        timedOut: false,
      },
      {
        questionId: "q_timeout",
        section: "podstawowy",
        points: 2,
        selectedChoice: null,
        correctAnswer: "T",
        isCorrect: false,
        earnedPoints: 0,
        timedOut: true,
      },
      {
        questionId: "q_unreached_or_skipped",
        section: "specjalistyczny",
        points: 3,
        selectedChoice: null,
        correctAnswer: "A",
        isCorrect: false,
        earnedPoints: 0,
        timedOut: false,
      },
    ];

    const endedEarly = evaluateExamAnswers("exam_early", baseAnswers, 1000, 5000, "ended_early");
    expect(getExamAutoReviewQuestionIds(endedEarly)).toEqual(["q_wrong", "q_timeout"]);

    const completed = evaluateExamAnswers("exam_done", baseAnswers, 1000, 5000, "completed");
    expect(getExamAutoReviewQuestionIds(completed)).toEqual([
      "q_wrong",
      "q_timeout",
      "q_unreached_or_skipped",
    ]);
  });
});
