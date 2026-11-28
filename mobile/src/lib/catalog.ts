import type { QuestionCatalog, QuestionSearchMeta } from "../../../shared/types";
import { parseSearchMetaCatalog } from "../../../shared/catalog-core";
import rawQuestionsCatalog from "../../../public/data/questions.json";
import rawSearchMetaCatalog from "../../../public/data/search-meta.json";

export function loadBundledCatalog(): QuestionCatalog {
  return rawQuestionsCatalog as unknown as QuestionCatalog;
}

export function loadBundledSearchMeta(): Record<string, QuestionSearchMeta> {
  return parseSearchMetaCatalog(rawSearchMetaCatalog);
}
