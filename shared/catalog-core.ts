import type {
  CatalogStats,
  FilterMode,
  Question,
  QuestionProgress,
  QuestionSearchMeta,
} from "./types";

export function parseSearchMetaCatalog(parsed: unknown): Record<string, QuestionSearchMeta> {
  if (!parsed || typeof parsed !== "object") return {};
  const rawItems = (parsed as { items?: unknown }).items;
  if (!rawItems || typeof rawItems !== "object" || Array.isArray(rawItems)) return {};

  const result: Record<string, QuestionSearchMeta> = {};
  for (const [id, entry] of Object.entries(rawItems as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    result[id] = {
      tags: Array.isArray(e.tags) ? e.tags.filter((t): t is string => typeof t === "string") : [],
      signs: Array.isArray(e.signs)
        ? e.signs.filter((s): s is string => typeof s === "string")
        : [],
      summary: typeof e.summary === "string" ? e.summary : "",
    };
  }
  return result;
}

export function buildQuestionIndex(questions: Question[]): Map<string, Question> {
  const index = new Map<string, Question>();
  for (const q of questions) {
    index.set(q.id, q);
  }
  return index;
}

export function getFilteredQuestions(
  questions: Question[],
  filter: FilterMode,
  progressMap: Map<string, QuestionProgress>
): Question[] {
  switch (filter) {
    case "all":
      return questions;
    case "unanswered":
      return questions.filter((q) => {
        const p = progressMap.get(q.id);
        return !p || p.lastAnswer === null;
      });
    case "podstawowy":
      return questions.filter((q) => q.section === "podstawowy");
    case "specjalistyczny":
      return questions.filter((q) => q.section === "specjalistyczny");
    case "review":
      return questions.filter((q) => progressMap.get(q.id)?.needsReview === true);
    case "explanation":
      return questions.filter((q) => progressMap.get(q.id)?.needsExplanation === true);
  }
}

export function computeCatalogStats(
  questions: Question[],
  progressMap: Map<string, QuestionProgress>
): CatalogStats {
  let answered = 0;
  let correct = 0;
  let reviewCount = 0;
  let explanationCount = 0;
  let basicTotal = 0;
  let basicAnswered = 0;
  let specialistTotal = 0;
  let specialistAnswered = 0;

  for (const q of questions) {
    if (q.section === "podstawowy") basicTotal++;
    else specialistTotal++;

    const p = progressMap.get(q.id);
    if (!p) continue;

    if (p.lastAnswer !== null) {
      answered++;
      if (p.isCorrect) correct++;
      if (q.section === "podstawowy") basicAnswered++;
      else specialistAnswered++;
    }
    if (p.needsReview) reviewCount++;
    if (p.needsExplanation) explanationCount++;
  }

  return {
    total: questions.length,
    answered,
    correct,
    reviewCount,
    explanationCount,
    basicTotal,
    basicAnswered,
    specialistTotal,
    specialistAnswered,
  };
}

export function isSafeMediaBaseUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveMediaUrlWithBase(
  mediaPath: string | null,
  baseUrl?: string | null
): string | null {
  if (!mediaPath) return null;
  const normalized = mediaPath.startsWith("/") ? mediaPath : `/${mediaPath}`;
  const trimmedBase = baseUrl?.trim();
  if (!trimmedBase) return normalized;
  if (!isSafeMediaBaseUrl(trimmedBase)) return normalized;
  return `${trimmedBase.replace(/\/+$/, "")}${normalized}`;
}

export function parseQuestionIdFromPath(pathname: string): string | null {
  const match = /^\/pytanie\/([^/?#]+)\/?$/.exec(pathname.trim());
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function formatQuestionPath(questionId: string): string {
  return `/pytanie/${encodeURIComponent(questionId)}`;
}

const PL_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("pl-PL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatTimestampPl(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return "—";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return PL_DATE_TIME_FORMATTER.format(date);
  } catch {
    return "—";
  }
}

export const FILTER_LABELS: Record<FilterMode, string> = {
  all: "Wszystkie",
  unanswered: "Bez odpowiedzi",
  podstawowy: "Podstawowe",
  specjalistyczny: "Specjalistyczne",
  review: "Do powtórki",
  explanation: "Do wyjaśnienia",
};
