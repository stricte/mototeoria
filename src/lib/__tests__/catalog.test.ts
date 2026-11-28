import { describe, expect, it } from "vitest";
import type { Question, QuestionProgress } from "../../types";
import {
  computeCatalogStats,
  formatQuestionPath,
  getFilteredQuestions,
  parseQuestionIdFromPath,
} from "../catalog";
import { createEmptyProgress } from "../db";

const SAMPLE_QUESTIONS: Question[] = [
  {
    id: "99",
    text: "Czy w tej sytuacji masz obowiązek zatrzymać pojazd?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "T",
    sourceMedia: "AK_D05_06_org.wmv",
    media: "media/6c42e4216527439c.mp4",
  },
  {
    id: "4600",
    text: "Czy numer telefonu 112 jest ogólnopolskim numerem alarmowym?",
    section: "specjalistyczny",
    points: 1,
    choices: { T: "Tak", N: "Nie" },
    answer: "T",
    sourceMedia: null,
    media: null,
  },
  {
    id: "6471",
    text: "Z jaką maksymalną dopuszczalną prędkością masz prawo jechać motocyklem?",
    section: "specjalistyczny",
    points: 3,
    choices: { A: "130 km/h.", B: "140 km/h.", C: "150 km/h." },
    answer: "B",
    sourceMedia: "3A101.jpg",
    media: "media/ab4f8b1e7603e427.jpg",
  },
];

describe("Catalog filtering, stats, and deep links", () => {
  it("parses and formats /pytanie/<id> permanent URLs", () => {
    expect(parseQuestionIdFromPath("/pytanie/6471")).toBe("6471");
    expect(parseQuestionIdFromPath("/pytanie/4600/")).toBe("4600");
    expect(parseQuestionIdFromPath("/")).toBeNull();
    expect(formatQuestionPath("6471")).toBe("/pytanie/6471");
  });

  it("filters across all 5 views and handles specialist T/N and A/B/C shapes", () => {
    const progress = new Map<string, QuestionProgress>([
      [
        "99",
        {
          ...createEmptyProgress("99"),
          lastAnswer: "N",
          isCorrect: false,
          needsReview: true,
        },
      ],
      [
        "4600",
        {
          ...createEmptyProgress("4600"),
          lastAnswer: "T",
          isCorrect: true,
          needsExplanation: true,
        },
      ],
    ]);

    expect(getFilteredQuestions(SAMPLE_QUESTIONS, "all", progress)).toHaveLength(3);
    expect(getFilteredQuestions(SAMPLE_QUESTIONS, "unanswered", progress).map((q) => q.id)).toEqual(
      ["6471"]
    );
    // Question with progress record but cleared lastAnswer (retry) also counts as unanswered
    const withCleared = new Map(progress);
    withCleared.set("99", { ...createEmptyProgress("99"), lastAnswer: null, needsReview: true });
    expect(
      getFilteredQuestions(SAMPLE_QUESTIONS, "unanswered", withCleared).map((q) => q.id)
    ).toEqual(["99", "6471"]);

    expect(getFilteredQuestions(SAMPLE_QUESTIONS, "podstawowy", progress).map((q) => q.id)).toEqual([
      "99",
    ]);
    expect(
      getFilteredQuestions(SAMPLE_QUESTIONS, "specjalistyczny", progress).map((q) => q.id)
    ).toEqual(["4600", "6471"]);
    expect(getFilteredQuestions(SAMPLE_QUESTIONS, "review", progress).map((q) => q.id)).toEqual([
      "99",
    ]);
    expect(
      getFilteredQuestions(SAMPLE_QUESTIONS, "explanation", progress).map((q) => q.id)
    ).toEqual(["4600"]);

    // Specialist question #4600 uses T/N while #6471 uses A/B/C
    expect(Object.keys(SAMPLE_QUESTIONS[1].choices)).toEqual(["T", "N"]);
    expect(Object.keys(SAMPLE_QUESTIONS[2].choices)).toEqual(["A", "B", "C"]);

    const stats = computeCatalogStats(SAMPLE_QUESTIONS, progress);
    expect(stats).toEqual({
      total: 3,
      answered: 2,
      correct: 1,
      reviewCount: 1,
      explanationCount: 1,
      basicTotal: 1,
      basicAnswered: 1,
      specialistTotal: 2,
      specialistAnswered: 1,
    });
  });
});
