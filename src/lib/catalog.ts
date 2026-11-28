import type { QuestionCatalog, QuestionSearchMeta } from "../types";
import { parseSearchMetaCatalog, resolveMediaUrlWithBase } from "../../shared/catalog-core";

export {
  FILTER_LABELS,
  buildQuestionIndex,
  computeCatalogStats,
  formatQuestionPath,
  formatTimestampPl,
  getFilteredQuestions,
  parseQuestionIdFromPath,
  parseSearchMetaCatalog,
  resolveMediaUrlWithBase,
} from "../../shared/catalog-core";

export async function fetchCatalog(): Promise<QuestionCatalog> {
  const response = await fetch("/data/questions.json");
  if (!response.ok) {
    throw new Error(`Nie udało się pobrać katalogu pytań (HTTP ${response.status}).`);
  }
  return (await response.json()) as QuestionCatalog;
}

export async function fetchSearchMeta(): Promise<Record<string, QuestionSearchMeta>> {
  try {
    const response = await fetch("/data/search-meta.json");
    if (!response.ok) return {};
    const parsed: unknown = await response.json();
    return parseSearchMetaCatalog(parsed);
  } catch {
    return {};
  }
}

export const DEFAULT_WEB_MEDIA_BASE_URL = "https://mototeoria-media.softica.pl";

export function resolveMediaUrl(mediaPath: string | null): string | null {
  const configured = import.meta.env.VITE_MEDIA_BASE_URL?.trim();
  const baseUrl = configured || (import.meta.env.PROD ? DEFAULT_WEB_MEDIA_BASE_URL : "");
  return resolveMediaUrlWithBase(mediaPath, baseUrl);
}
