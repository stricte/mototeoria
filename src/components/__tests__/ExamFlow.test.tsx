import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { clearAllProgress, getAllExamHistory, getAllProgress } from "../../lib/db";
import type { Question, QuestionCatalog } from "../../types";

function buildFullWordTestCatalog(): Question[] {
  const list: Question[] = [];
  let seq = 1;
  const pushBasic = (points: number, count: number) => {
    for (let i = 0; i < count; i++) {
      list.push({
        id: `B${seq++}`,
        text: `Pytanie podstawowe ${seq} za ${points} pkt?`,
        section: "podstawowy",
        points,
        choices: { T: "Tak", N: "Nie" },
        answer: "T",
        sourceMedia: null,
        media: null,
      });
    }
  };
  const pushSpec = (points: number, count: number) => {
    for (let i = 0; i < count; i++) {
      list.push({
        id: `S${seq++}`,
        text: `Pytanie specjalistyczne ${seq} za ${points} pkt?`,
        section: "specjalistyczny",
        points,
        choices: { A: "Odpowiedź A", B: "Odpowiedź B", C: "Odpowiedź C" },
        answer: "A",
        sourceMedia: null,
        media: null,
      });
    }
  };

  pushBasic(3, 10);
  pushBasic(2, 6);
  pushBasic(1, 4);
  pushSpec(3, 6);
  pushSpec(2, 4);
  pushSpec(1, 2);
  return list;
}

function stubCatalogFetch(questions: Question[]) {
  const catalog: QuestionCatalog = {
    version: "test-exam",
    category: "A",
    questions,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("search-meta.json")) {
        return { ok: false, status: 404, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => catalog };
    })
  );
}

describe("Exam mode end-to-end flow on Web", () => {
  beforeEach(async () => {
    await clearAllProgress();
    window.history.replaceState(null, "", "/");
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  it("runs WORD exam flow, saves history, keeps study answers isolated, and adds mistakes to review on click", async () => {
    const questions = buildFullWordTestCatalog();
    stubCatalogFetch(questions);

    render(<App />);

    // Wait for study mode to render
    await waitFor(() => {
      expect(screen.getByText(/Rozwiązano 0 \/ 32/i)).toBeInTheDocument();
    });

    // Open Exam mode
    fireEvent.click(screen.getByRole("button", { name: /Otwórz tryb egzaminu państwowego/i }));

    expect(screen.getByText("Państwowy egzamin teoretyczny")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Rozpocznij egzamin/i }));

    // Basic question 1 starts in 20s reading phase with answers locked
    expect(screen.getByText(/Podstawowe 1\/20/i)).toBeInTheDocument();
    expect(screen.getByText(/Czas na zapoznanie się z pytaniem/i)).toBeInTheDocument();

    const takBtn = screen.getByRole("button", { name: /^T\s*Tak$/i });
    expect(takBtn).toBeDisabled();

    // Click START to reveal/unlock answering phase (15s)
    fireEvent.click(screen.getByRole("button", { name: /START · Pokaż materiał teraz/i }));
    expect(screen.getByText(/Czas na udzielenie odpowiedzi/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^T\s*Tak$/i })).not.toBeDisabled();

    // Pick wrong answer ("Nie") — no correctness feedback is revealed during exam
    fireEvent.click(screen.getByRole("button", { name: /^N\s*Nie$/i }));
    expect(screen.queryByText(/Błędna odpowiedź/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Poprawna odpowiedź/i)).not.toBeInTheDocument();

    // Advance to question 2 (cannot go back)
    fireEvent.click(screen.getByRole("button", { name: /Następne pytanie/i }));
    expect(screen.getByText(/Podstawowe 2\/20/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Poprzednie/i })).not.toBeInTheDocument();

    // Finish exam early via confirmation modal
    fireEvent.click(screen.getByRole("button", { name: /^Zakończ$/i }));
    expect(screen.getByText("Zakończyć egzamin teraz?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Zakończ i sprawdź wynik/i }));

    // Summary shows NEGATYWNY (0/74) and saves to IndexedDB history
    await waitFor(() => {
      expect(screen.getByText("WYNIK NEGATYWNY")).toBeInTheDocument();
    });

    await waitFor(async () => {
      const history = await getAllExamHistory();
      expect(history).toHaveLength(1);
      expect(history[0].passed).toBe(false);
      expect(history[0].score).toBe(0);
      expect(history[0].finishReason).toBe("ended_early");
    });

    // Wrongly answered Q1 is AUTOMATICALLY added to "Do powtórki" (without touching lastAnswer),
    // while the 31 unreached questions from ending early are NOT auto-added
    await waitFor(async () => {
      const progressAuto = await getAllProgress();
      expect(progressAuto.size).toBe(1);
      const [onlyItem] = Array.from(progressAuto.values());
      expect(onlyItem.needsReview).toBe(true);
      expect(onlyItem.lastAnswer).toBeNull();
    });

    // Remaining 31 unreached questions can still be added manually if desired
    fireEvent.click(
      screen.getByRole("button", { name: /Dodaj pozostałe pominięte do powtórek \(31\)/i })
    );

    await waitFor(() => {
      expect(screen.getByText(/Błędne dodane do „Do powtórki”/i)).toBeInTheDocument();
    });

    // Return to study mode: answered stays 0/32, while "Do powtórki" now has all 32
    fireEvent.click(screen.getByRole("button", { name: /Wróć do nauki/i }));
    await waitFor(() => {
      expect(screen.getByText(/Rozwiązano 0 \/ 32/i)).toBeInTheDocument();
    });

    const progressAfter = await getAllProgress();
    expect(progressAfter.size).toBe(32);
    for (const item of progressAfter.values()) {
      expect(item.needsReview).toBe(true);
      expect(item.lastAnswer).toBeNull();
    }
  });
});
