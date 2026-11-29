import { describe, expect, it } from "vitest";
import {
  formatTimestampPl,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_PROGRESS_ITEMS,
  MAX_SEARCH_QUERY_LENGTH,
  mergeSessionStates,
  normalizeStoredSession,
  parseAndValidateExport,
  parseSearchMetaCatalog,
  resolveMediaUrlWithBase,
} from "../index";

describe("shared pure helpers", () => {
  it("resolves relative media paths against safe base URLs and rejects unsafe schemes", () => {
    expect(resolveMediaUrlWithBase(null, "https://mototeoria.softica.pl")).toBeNull();
    expect(resolveMediaUrlWithBase("media/abc.mp4", "")).toBe("/media/abc.mp4");
    expect(resolveMediaUrlWithBase("/media/abc.mp4", "https://mototeoria.softica.pl/")).toBe(
      "https://mototeoria.softica.pl/media/abc.mp4"
    );
    expect(resolveMediaUrlWithBase("media/abc.jpg", "https://mototeoria.softica.pl")).toBe(
      "https://mototeoria.softica.pl/media/abc.jpg"
    );
    expect(resolveMediaUrlWithBase("media/abc.jpg", "http://localhost:5173")).toBe(
      "http://localhost:5173/media/abc.jpg"
    );
    // Reject cleartext remote HTTP and dangerous URI schemes
    expect(resolveMediaUrlWithBase("media/abc.jpg", "http://insecure.example.com")).toBe(
      "/media/abc.jpg"
    );
    expect(resolveMediaUrlWithBase("media/abc.jpg", "javascript:alert(1)")).toBe("/media/abc.jpg");
  });

  it("formats timestamps safely without throwing on out-of-range or NaN values", () => {
    expect(formatTimestampPl(1e20)).toBe("—");
    expect(formatTimestampPl(-1e20)).toBe("—");
    expect(formatTimestampPl(Number.NaN)).toBe("—");
    expect(formatTimestampPl(Number.POSITIVE_INFINITY)).toBe("—");
    expect(formatTimestampPl(1_700_000_000_000)).toContain("2023");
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

  it("enforces bounds and sanitizes malicious JSON progress imports", () => {
    // Reject oversized file payloads
    expect(() => parseAndValidateExport(" ".repeat(MAX_IMPORT_FILE_BYTES + 1))).toThrow(
      /zbyt duży/
    );

    // Reject excessive progress entries
    const tooMany = JSON.stringify({
      schemaVersion: 1,
      progress: Array.from({ length: MAX_IMPORT_PROGRESS_ITEMS + 1 }, (_, i) => ({
        questionId: String(i + 1),
      })),
    });
    expect(() => parseAndValidateExport(tooMany)).toThrow(/zbyt wiele wpisów/);

    // Reject invalid questionId characters
    expect(() =>
      parseAndValidateExport(
        JSON.stringify({ schemaVersion: 1, progress: [{ questionId: "../evil" }] })
      )
    ).toThrow(/identyfikator/);

    // Sanitize out-of-range timestamps, huge counters, and oversized searchQuery
    const sanitized = parseAndValidateExport(
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: 1e20,
        session: {
          activeFilter: "all",
          searchQuery: "a".repeat(500),
          updatedAt: -999,
        },
        progress: [
          {
            questionId: "99",
            lastAnswer: "T",
            isCorrect: true,
            answeredAt: 1e20,
            firstAnsweredAt: -5,
            attempts: 999_999_999,
            wrongCount: -3,
            updatedAt: 1e20,
          },
        ],
      })
    );

    expect(sanitized.session.searchQuery).toHaveLength(MAX_SEARCH_QUERY_LENGTH);
    expect(formatTimestampPl(sanitized.exportedAt)).not.toBe("—");
    expect(sanitized.progress[0].answeredAt).toBeNull();
    expect(sanitized.progress[0].firstAnsweredAt).toBeNull();
    expect(sanitized.progress[0].attempts).toBe(1_000_000);
    expect(sanitized.progress[0].wrongCount).toBe(0);
  });
});
