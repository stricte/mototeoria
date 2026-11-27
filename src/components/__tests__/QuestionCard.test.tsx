import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { clearAllProgress, getProgress } from "../../lib/db";
import type { Question, QuestionCatalog, QuestionProgress } from "../../types";
import { QuestionCard } from "../QuestionCard";

const sampleQuestion: Question = {
  id: "101",
  text: "Który pojazd ma pierwszeństwo?",
  section: "specjalistyczny",
  points: 3,
  choices: {
    A: "Motocykl",
    B: "Tramwaj",
    C: "Rower",
  },
  answer: "A",
  sourceMedia: null,
  media: null,
};

function makeProgress(
  questionId: string,
  lastAnswer: string | null,
  isCorrect: boolean | null,
  overrides: Partial<QuestionProgress> = {}
): QuestionProgress {
  return {
    questionId,
    lastAnswer,
    isCorrect,
    answeredAt: 1_700_000_000_000,
    firstAnsweredAt: 1_700_000_000_000,
    attempts: 1,
    wrongCount: isCorrect === false ? 1 : 0,
    needsReview: isCorrect === false,
    needsExplanation: false,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe("QuestionCard retry selection", () => {
  it("delegates retry to onRetryAnswer and renders reset state when progress.lastAnswer is null", () => {
    const onRetryAnswer = vi.fn();
    const initialProgress = makeProgress("101", "B", false);

    const { rerender } = render(
      <QuestionCard
        question={sampleQuestion}
        progress={initialProgress}
        onSelectAnswer={vi.fn()}
        onRetryAnswer={onRetryAnswer}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );

    const choiceB = screen.getByRole("button", { name: /Tramwaj/ });
    expect(choiceB.className).toContain("border-rose-500");
    expect(screen.getByText(/Błędna odpowiedź/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Spróbuj ponownie/ }));
    expect(onRetryAnswer).toHaveBeenCalledTimes(1);

    rerender(
      <QuestionCard
        question={sampleQuestion}
        progress={makeProgress("101", null, null, { wrongCount: 1, needsReview: true })}
        onSelectAnswer={vi.fn()}
        onRetryAnswer={onRetryAnswer}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );

    expect(choiceB).not.toBeDisabled();
    expect(choiceB.className).not.toContain("border-rose-500");
    expect(screen.queryByText(/Błędna odpowiedź/)).not.toBeInTheDocument();
  });
});

describe("App retry flow with IndexedDB persistence", () => {
  beforeEach(async () => {
    await clearAllProgress();
    window.history.replaceState(null, "", "/");

    const catalog: QuestionCatalog = {
      version: "test",
      category: "A",
      questions: [sampleQuestion],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => catalog,
      })
    );
  });

  it("clears lastAnswer immediately in UI and IndexedDB on retry and never flashes the old selection", async () => {
    render(<App />);

    const choiceA = await screen.findByRole("button", { name: /Motocykl/ });
    const choiceB = screen.getByRole("button", { name: /Tramwaj/ });

    // Select wrong answer B
    fireEvent.click(choiceB);
    expect(screen.getByText(/Błędna odpowiedź/)).toBeInTheDocument();
    expect(choiceB.className).toContain("border-rose-500");

    // Click retry -> clears immediately in UI and persists null in IndexedDB
    fireEvent.click(screen.getByRole("button", { name: /Spróbuj ponownie/ }));
    expect(choiceA).not.toBeDisabled();
    expect(choiceB).not.toBeDisabled();
    expect(choiceB.className).not.toContain("border-rose-500");
    expect(screen.queryByText(/Błędna odpowiedź/)).not.toBeInTheDocument();

    await waitFor(async () => {
      const savedAfterRetry = await getProgress("101");
      expect(savedAfterRetry?.lastAnswer).toBeNull();
      expect(savedAfterRetry?.isCorrect).toBeNull();
      expect(savedAfterRetry?.needsReview).toBe(true);
    });

    // Select correct answer A -> immediately shows A without flashing old wrong answer B
    fireEvent.click(choiceA);
    expect(screen.getByText("Poprawna odpowiedź!")).toBeInTheDocument();
    expect(screen.queryByText(/Błędna odpowiedź/)).not.toBeInTheDocument();
    expect(choiceB.className).not.toContain("border-rose-500");
    expect(choiceA.className).toContain("border-emerald-500");

    await waitFor(async () => {
      const savedAfterNewAnswer = await getProgress("101");
      expect(savedAfterNewAnswer?.lastAnswer).toBe("A");
      expect(savedAfterNewAnswer?.isCorrect).toBe(true);
      expect(savedAfterNewAnswer?.attempts).toBe(2);
      expect(savedAfterNewAnswer?.needsReview).toBe(true);
    });
  });
});
