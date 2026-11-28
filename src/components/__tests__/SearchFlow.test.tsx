import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { clearAllProgress } from "../../lib/db";
import type { Question, QuestionCatalog, SearchMetaCatalog } from "../../types";

const QUESTIONS: Question[] = [
  {
    id: "99",
    text: "Czy w tej sytuacji masz obowiązek zatrzymać pojazd?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "T",
    sourceMedia: "AK_D05_06_org.wmv",
    media: null,
  },
  {
    id: "201",
    text: "Czy w tej sytuacji wolno Ci wjechać na skrzyżowanie?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "N",
    sourceMedia: "police.mp4",
    media: null,
  },
  {
    id: "202",
    text: "Czy w tej sytuacji możesz skręcić w lewo?",
    section: "specjalistyczny",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "N",
    sourceMedia: "police2.mp4",
    media: null,
  },
];

const SEARCH_META: SearchMetaCatalog = {
  schemaVersion: 1,
  catalogVersion: "test",
  items: {
    "99": {
      tags: ["tramwaj", "przystanek", "pieszy"],
      signs: ["D-17"],
      summary: "Tramwaj zatrzymuje się na przystanku bez wysepki.",
    },
    "201": {
      tags: ["policjant", "kierowanie ruchem", "skrzyżowanie"],
      signs: ["S-1"],
      summary: "Policjant stoi przodem z podniesioną ręką.",
    },
    "202": {
      tags: ["policjant", "kierowanie ruchem", "skręt w lewo"],
      signs: [],
      summary: "Policjant kieruje ruchem na skrzyżowaniu.",
    },
  },
};

function stubFetch(includeSearchMeta = true) {
  const catalog: QuestionCatalog = {
    version: "test",
    category: "A",
    questions: QUESTIONS,
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("search-meta.json")) {
        if (!includeSearchMeta) {
          return { ok: false, status: 404, json: async () => ({}) };
        }
        return { ok: true, status: 200, json: async () => SEARCH_META };
      }
      return { ok: true, status: 200, json: async () => catalog };
    })
  );
}

describe("App keyword search and filtering flow", () => {
  beforeEach(async () => {
    await clearAllProgress();
    window.history.replaceState(null, "", "/");
  });

  it("filters visual-only police questions via inflected query, preserves session bookmark, and shows tags only after answering", async () => {
    stubFetch(true);
    render(<App />);

    // Initial question is #99 (tram)
    expect(await screen.findByText(/Nr #99/)).toBeInTheDocument();
    // Tags must NOT appear before answering (no spoilers)
    expect(screen.queryByText("D-17")).not.toBeInTheDocument();

    // Open search panel and filter by inflected Polish word "policjantem"
    fireEvent.click(screen.getByRole("button", { name: /Szukaj pytań po słowach kluczowych/ }));
    const searchInput = screen.getByLabelText("Wyszukaj pytania po słowach kluczowych");
    fireEvent.change(searchInput, { target: { value: "policjantem" } });

    // Filtered to 2 police questions (#201 and #202)
    expect(await screen.findByText(/Nr #201/)).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 2 · #201/)).toBeInTheDocument();

    // Tags still hidden before answering #201
    expect(screen.queryByRole("button", { name: "policjant" })).not.toBeInTheDocument();

    // Answer #201 -> post-answer tags and signs now appear
    fireEvent.click(screen.getByRole("button", { name: /Nie/ }));
    expect(await screen.findByRole("button", { name: "S-1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "policjant" })).toBeInTheDocument();

    // Navigate to second filtered police question (#202)
    fireEvent.click(screen.getByRole("button", { name: /Następne/ }));
    expect(await screen.findByText(/Nr #202/)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 2 · #202/)).toBeInTheDocument();

    // Clear search filter -> returns to saved normal study position (#99)
    fireEvent.click(screen.getByRole("button", { name: "Wyczyść filtr" }));
    await waitFor(() => {
      expect(screen.getByText(/Nr #99/)).toBeInTheDocument();
      expect(screen.getByText(/1 \/ 3 · #99/)).toBeInTheDocument();
    });
  });

  it("works gracefully when search-meta.json is missing (404)", async () => {
    stubFetch(false);
    render(<App />);

    expect(await screen.findByText(/Nr #99/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Szukaj pytań po słowach kluczowych/ }));
    const searchInput = screen.getByLabelText("Wyszukaj pytania po słowach kluczowych");
    fireEvent.change(searchInput, { target: { value: "skrzyżowanie" } });

    expect(await screen.findByText(/Nr #201/)).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 1 · #201/)).toBeInTheDocument();
  });

  it("supports the 'Bez odpowiedzi' tab, keeps just-answered question visible until navigating, and combines with keyword search", async () => {
    stubFetch(true);
    render(<App />);

    // Answer #99 first in "Wszystkie"
    expect(await screen.findByText(/Nr #99/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Tak/ }));
    expect(await screen.findByText("Poprawna odpowiedź!")).toBeInTheDocument();

    // Switch to "Bez odpowiedzi" -> only #201 and #202 remain (count = 2)
    const unansweredTab = screen.getByRole("button", { name: /Bez odpowiedzi/ });
    expect(unansweredTab).toHaveTextContent("2");
    fireEvent.click(unansweredTab);

    expect(await screen.findByText(/Nr #201/)).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 2 · #201/)).toBeInTheDocument();

    // Answer #201 while in "Bez odpowiedzi": stays on #201 so user sees feedback, while badge drops to 1
    fireEvent.click(screen.getByRole("button", { name: /Nie/ }));
    expect(await screen.findByText("Poprawna odpowiedź!")).toBeInTheDocument();
    expect(screen.getByText(/Nr #201/)).toBeInTheDocument();
    expect(unansweredTab).toHaveTextContent("1");

    // Click "Następne" -> moves to #202 and removes #201 from unanswered list (now 1 / 1)
    fireEvent.click(screen.getByRole("button", { name: /Następne/ }));
    await waitFor(() => {
      expect(screen.getByText(/Nr #202/)).toBeInTheDocument();
      expect(screen.getByText(/1 \/ 1 · #202/)).toBeInTheDocument();
    });

    // Keyword search inside "Bez odpowiedzi": "policjant" matches #202, "tramwaj" has 0 unanswered matches
    fireEvent.click(screen.getByRole("button", { name: /Szukaj pytań po słowach kluczowych/ }));
    const searchInput = screen.getByLabelText("Wyszukaj pytania po słowach kluczowych");
    fireEvent.change(searchInput, { target: { value: "tramwaj" } });

    expect(await screen.findByText(/Brak pytań pasujących do „tramwaj”/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Szukaj we wszystkich" })).toBeInTheDocument();
  });

  it("persists active filter, search query, and current search question in IndexedDB across app reopen", async () => {
    stubFetch(true);
    const firstRender = render(<App />);

    expect(await screen.findByText(/Nr #99/)).toBeInTheDocument();

    // Switch to "Bez odpowiedzi", search "policjant", and step to 2nd match (#202)
    fireEvent.click(screen.getByRole("button", { name: /Bez odpowiedzi/ }));
    fireEvent.click(screen.getByRole("button", { name: /Szukaj pytań po słowach kluczowych/ }));
    fireEvent.change(screen.getByLabelText("Wyszukaj pytania po słowach kluczowych"), {
      target: { value: "policjant" },
    });

    expect(await screen.findByText(/Nr #201/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Następne/ }));
    expect(await screen.findByText(/Nr #202/)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 2 · #202/)).toBeInTheDocument();

    // Wait for IndexedDB session write to flush
    await waitFor(async () => {
      const { getSession } = await import("../../lib/db");
      const saved = await getSession();
      expect(saved.activeFilter).toBe("unanswered");
      expect(saved.searchQuery).toBe("policjant");
      expect(saved.searchQuestionId).toBe("202");
    });

    // Simulate closing and reopening the app (even with last URL /pytanie/202 in address bar)
    firstRender.unmount();
    render(<App />);

    expect(await screen.findByText(/Nr #202/)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 2 · #202/)).toBeInTheDocument();
    expect(screen.getByLabelText("Wyszukaj pytania po słowach kluczowych")).toHaveValue("policjant");
    // Should resume seamlessly without deep-link banner
    expect(screen.queryByText(/Otwarto z linku/)).not.toBeInTheDocument();
  });
});
