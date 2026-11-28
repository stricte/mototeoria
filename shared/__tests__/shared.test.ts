import { describe, expect, it } from "vitest";
import {
  mergeSessionStates,
  normalizeStoredSession,
  parseSearchMetaCatalog,
  resolveMediaUrlWithBase,
} from "../index";

describe("shared pure helpers", () => {
  it("resolves relative media paths against an optional base URL", () => {
    expect(resolveMediaUrlWithBase(null, "https://mototeoria.softica.pl")).toBeNull();
    expect(resolveMediaUrlWithBase("media/abc.mp4", "")).toBe("/media/abc.mp4");
    expect(resolveMediaUrlWithBase("/media/abc.mp4", "https://mototeoria.softica.pl/")).toBe(
      "https://mototeoria.softica.pl/media/abc.mp4"
    );
    expect(resolveMediaUrlWithBase("media/abc.jpg", "https://mototeoria.softica.pl")).toBe(
      "https://mototeoria.softica.pl/media/abc.jpg"
    );
  });

  it("parses valid search-meta catalogs and ignores malformed entries", () => {
    expect(parseSearchMetaCatalog(null)).toEqual({});
    expect(parseSearchMetaCatalog({ items: [] })).toEqual({});

    const parsed = parseSearchMetaCatalog({
      items: {
        "101": { tags: ["policjant", 123], signs: ["B-20"], summary: "Kontrola ruchu" },
        "102": "invalid",
      },
    });
    expect(parsed).toEqual({
      "101": { tags: ["policjant"], signs: ["B-20"], summary: "Kontrola ruchu" },
    });
  });

  it("normalizes and merges session states safely", () => {
    const normalized = normalizeStoredSession(
      {
        activeFilter: "invalid-filter" as never,
        currentQuestionId: "42",
        lastByFilter: { all: "42", bogus: "99" } as never,
        searchQuery: "tramwaj",
        searchQuestionId: "42",
        updatedAt: 1000,
      },
      2000
    );
    expect(normalized.activeFilter).toBe("all");
    expect(normalized.lastByFilter).toEqual({ all: "42" });
    expect(normalized.searchQuery).toBe("tramwaj");

    const merged = mergeSessionStates(normalized, {
      activeFilter: "unanswered",
      currentQuestionId: "77",
      lastByFilter: { unanswered: "77" },
      searchQuery: "",
      searchQuestionId: null,
      updatedAt: 2000,
    });
    expect(merged.activeFilter).toBe("unanswered");
    expect(merged.lastByFilter).toEqual({ all: "42", unanswered: "77" });
  });
});
