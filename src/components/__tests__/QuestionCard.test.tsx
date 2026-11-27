import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Question, QuestionProgress } from "../../types";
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

const secondQuestion: Question = {
  id: "102",
  text: "Czy można wyprzedzać na skrzyżowaniu?",
  section: "podstawowy",
  points: 2,
  choices: {
    T: "Tak",
    N: "Nie",
  },
  answer: "N",
  sourceMedia: null,
  media: null,
};

function makeProgress(
  questionId: string,
  lastAnswer: string,
  isCorrect: boolean,
  overrides: Partial<QuestionProgress> = {}
): QuestionProgress {
  return {
    questionId,
    lastAnswer,
    isCorrect,
    answeredAt: 1_700_000_000_000,
    firstAnsweredAt: 1_700_000_000_000,
    attempts: 1,
    wrongCount: isCorrect ? 0 : 1,
    needsReview: !isCorrect,
    needsExplanation: false,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe("QuestionCard retry selection", () => {
  it("does not flash the previous wrong selection while the new answer is being saved", () => {
    const onSelectAnswer = vi.fn();
    const initialProgress = makeProgress("101", "B", false);

    const { rerender } = render(
      <QuestionCard
        question={sampleQuestion}
        progress={initialProgress}
        onSelectAnswer={onSelectAnswer}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );

    const choiceA = screen.getByRole("button", { name: /Motocykl/ });
    const choiceB = screen.getByRole("button", { name: /Tramwaj/ });

    // Initial saved wrong answer B is highlighted in rose
    expect(choiceB.className).toContain("border-rose-500");
    expect(screen.getByText(/Błędna odpowiedź/)).toBeInTheDocument();

    // Retry resets visual selection
    fireEvent.click(screen.getByRole("button", { name: /Spróbuj ponownie/ }));
    expect(choiceA).not.toBeDisabled();
    expect(choiceB).not.toBeDisabled();
    expect(choiceB.className).not.toContain("border-rose-500");
    expect(screen.queryByText(/Błędna odpowiedź/)).not.toBeInTheDocument();

    // Click new answer A before progress prop updates (simulating async IndexedDB save)
    fireEvent.click(choiceA);
    expect(onSelectAnswer).toHaveBeenCalledWith("A");

    // Must immediately show feedback for A, never flashing old wrong answer B
    expect(screen.getByText("Poprawna odpowiedź!")).toBeInTheDocument();
    expect(screen.queryByText(/Błędna odpowiedź/)).not.toBeInTheDocument();
    expect(choiceB.className).not.toContain("border-rose-500");
    expect(choiceA.className).toContain("border-emerald-500");

    // Once persisted progress arrives, feedback stays consistent
    rerender(
      <QuestionCard
        question={sampleQuestion}
        progress={makeProgress("101", "A", true, {
          attempts: 2,
          wrongCount: 1,
          needsReview: true,
          updatedAt: 1_700_000_005_000,
        })}
        onSelectAnswer={onSelectAnswer}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );
    expect(screen.getByText("Poprawna odpowiedź!")).toBeInTheDocument();
    expect(choiceB.className).not.toContain("border-rose-500");
  });

  it("does not flash the previous correct selection when retrying with a wrong answer", () => {
    const onSelectAnswer = vi.fn();
    const initialProgress = makeProgress("101", "A", true);

    render(
      <QuestionCard
        question={sampleQuestion}
        progress={initialProgress}
        onSelectAnswer={onSelectAnswer}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );

    expect(screen.getByText("Poprawna odpowiedź!")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Spróbuj ponownie/ }));
    const choiceC = screen.getByRole("button", { name: /Rower/ });
    fireEvent.click(choiceC);

    expect(onSelectAnswer).toHaveBeenCalledWith("C");
    expect(screen.getByText(/Błędna odpowiedź/)).toBeInTheDocument();
    expect(screen.queryByText("Poprawna odpowiedź!")).not.toBeInTheDocument();
    expect(choiceC.className).toContain("border-rose-500");
  });

  it("clears retry mode when switching to another question and returning", () => {
    const progress1 = makeProgress("101", "B", false);
    const progress2 = makeProgress("102", "N", true);

    const { rerender } = render(
      <QuestionCard
        question={sampleQuestion}
        progress={progress1}
        onSelectAnswer={vi.fn()}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Spróbuj ponownie/ }));
    expect(screen.queryByText(/Błędna odpowiedź/)).not.toBeInTheDocument();

    // Switch to Q2: saved feedback for Q2 is shown immediately
    rerender(
      <QuestionCard
        question={secondQuestion}
        progress={progress2}
        onSelectAnswer={vi.fn()}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );
    expect(screen.getByText("Poprawna odpowiedź!")).toBeInTheDocument();

    // Return to Q1: saved feedback for Q1 is shown (retry state was reset)
    rerender(
      <QuestionCard
        question={sampleQuestion}
        progress={progress1}
        onSelectAnswer={vi.fn()}
        onToggleReview={vi.fn()}
        onToggleExplanation={vi.fn()}
        onShare={vi.fn()}
      />
    );
    expect(screen.getByText(/Błędna odpowiedź/)).toBeInTheDocument();
  });
});
