import type { Question, QuestionSearchMeta } from "./types";

export interface IndexedQuestion {
  question: Question;
  meta: QuestionSearchMeta | null;
  idNorm: string;
  signTokens: Set<string>;
  tagPhrases: string[];
  tagTokens: string[];
  tagStems: Set<string>;
  tagStemSeqs: string[][];
  textTokens: string[];
  textStems: Set<string>;
  textStemSeq: string[];
  choiceTokens: string[];
  choiceStems: Set<string>;
  choiceStemSeqs: string[][];
  summaryTokens: string[];
  summaryStems: Set<string>;
  summaryStemSeq: string[];
}

export interface SearchIndex {
  byId: Map<string, IndexedQuestion>;
  hasMeta: boolean;
  metaCount: number;
}

export interface SearchMatch {
  question: Question;
  score: number;
  matchedViaMeta: boolean;
}

export interface SuggestedTopic {
  label: string;
  query: string;
  count: number;
}

const POLISH_CHAR_MAP: Record<string, string> = {
  ą: "a",
  ć: "c",
  ę: "e",
  ł: "l",
  ń: "n",
  ó: "o",
  ś: "s",
  ź: "z",
  ż: "z",
};

const SIGN_CODE_RE = /^[a-z]-\d+[a-z]?$/;
const COMPACT_SIGN_CODE_RE = /^[a-z]\d+[a-z]?$/;

const NON_ASCII_RE = /[^\x00-\x7f]/;

/**
 * Normalizes Polish text to lowercase ASCII for diacritic-insensitive matching.
 */
export function normalizePolish(input: string): string {
  const lowered = input.toLowerCase();
  if (!NON_ASCII_RE.test(lowered)) return lowered;
  const replaced = lowered.replace(/[ąćęłńóśźż]/g, (ch) => POLISH_CHAR_MAP[ch] ?? ch);
  if (!NON_ASCII_RE.test(replaced)) return replaced;
  return replaced.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function extractRawTokensFromNormalized(normalized: string): string[] {
  return normalized.match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
}

function extractRawTokens(input: string): string[] {
  return extractRawTokensFromNormalized(normalizePolish(input));
}

function expandSignTokens(raw: string[]): string[] {
  if (raw.length === 0) return [];

  const tokens: string[] = [];
  for (const tok of raw) {
    tokens.push(tok);
    if (SIGN_CODE_RE.test(tok)) {
      // Allow "b20" to match "b-20"
      tokens.push(tok.replace(/-/g, ""));
    }
  }
  return tokens;
}

/**
 * Tokenizes normalized text while preserving road sign codes like "b-20" or "d-6b".
 */
export function tokenize(input: string): string[] {
  return expandSignTokens(extractRawTokens(input));
}

const POLISH_IRREGULAR_STEMS: Record<string, string> = {
  piesi: "piesz",
  pieszych: "piesz",
  pieszego: "piesz",
  pieszemu: "piesz",
  pieszym: "piesz",
  dzieci: "dzieck",
  dzieciom: "dzieck",
  dziecmi: "dzieck",
  dziecka: "dzieck",
  dzieckiem: "dzieck",
  swiatel: "swiatl",
  swiatlo: "swiatl",
  swiatla: "swiatl",
  swiatlami: "swiatl",
  skrecic: "skret",
  skrecac: "skret",
  skrecajac: "skret",
  skrecaniu: "skret",
  skrecania: "skret",
  skrecanie: "skret",
  zatrzymac: "zatrzym",
  zatrzymujac: "zatrzym",
  zatrzymanie: "zatrzym",
  zatrzymania: "zatrzym",
  zatrzymaniu: "zatrzym",
  zatrzymaniem: "zatrzym",
  ustapic: "ustap",
  ustapienie: "ustap",
  ustapienia: "ustap",
  ustapieniu: "ustap",
  ustepowac: "ustap",
  ustepujac: "ustap",
  kierowanie: "kierowan",
  kierowania: "kierowan",
  kierowaniu: "kierowan",
  kierowaniem: "kierowan",
  tramwajowy: "tramwajow",
  tramwajowa: "tramwajow",
  tramwajowe: "tramwajow",
  tramwajowego: "tramwajow",
  tramwajowym: "tramwajow",
  tramwajowej: "tramwajow",
  tramwajowych: "tramwajow",
};

// Ordered longest-first for greedy suffix stripping
const POLISH_SUFFIXES: readonly string[] = [
  "owego",
  "owymi",
  "owych",
  "owemu",
  "aniem",
  "aniach",
  "aniami",
  "enia",
  "eniu",
  "enie",
  "eniem",
  "ania",
  "aniu",
  "anie",
  "ajac",
  "ujac",
  "iami",
  "iach",
  "owie",
  "owej",
  "owym",
  "owac",
  "ami",
  "ach",
  "owi",
  "iem",
  "ego",
  "emu",
  "ych",
  "ymi",
  "owe",
  "owy",
  "owa",
  "ow",
  "om",
  "em",
  "ej",
  "ym",
  "im",
  "ac",
  "ic",
  "yc",
  "ec",
  "an",
  "a",
  "e",
  "i",
  "o",
  "u",
  "y",
];

const STEM_CACHE = new Map<string, string>();
const MAX_STEM_CACHE_SIZE = 16000;

function stemNormalizedToken(norm: string): string {
  const cached = STEM_CACHE.get(norm);
  if (cached !== undefined) return cached;

  let result = norm;
  if (
    norm.length > 3 &&
    !/^\d+$/.test(norm) &&
    !SIGN_CODE_RE.test(norm) &&
    !COMPACT_SIGN_CODE_RE.test(norm)
  ) {
    if (POLISH_IRREGULAR_STEMS[norm]) {
      result = POLISH_IRREGULAR_STEMS[norm];
    } else if (norm.endsWith("nci") && norm.length >= 6) {
      result = `${norm.slice(0, -3)}nt`; // policjanci -> policjant
    } else if (norm.endsWith("sci") && norm.length >= 6) {
      result = `${norm.slice(0, -3)}st`; // rowerzysci -> rowerzyst, motocyklisci -> motocyklist
    } else if (norm.endsWith("dzie") && norm.length >= 7) {
      result = `${norm.slice(0, -4)}d`; // rondzie -> rond, przejezdzie -> przejezd
    } else {
      for (const suffix of POLISH_SUFFIXES) {
        if (norm.endsWith(suffix)) {
          const stem = norm.slice(0, -suffix.length);
          const minStemLen = suffix.length >= 3 ? 3 : 4;
          if (stem.length >= minStemLen) {
            result = stem;
            break;
          }
        }
      }
    }
  }

  if (STEM_CACHE.size < MAX_STEM_CACHE_SIZE) {
    STEM_CACHE.set(norm, result);
  }
  return result;
}

/**
 * Lightweight rule-based Polish stemmer tailored for driving exam vocabulary.
 * Keeps road-sign codes and short words untouched.
 */
export function stemPolishToken(token: string): string {
  const norm = normalizePolish(token).trim();
  return stemNormalizedToken(norm);
}

/**
 * Tight bidirectional synonym groups tailored for Polish driving license exam (kat. A).
 * Multi-word phrases are matched ONLY as contiguous sequences within a single field
 * to prevent cross-sentence false positives (e.g. "kierujący ... ruchu").
 */
const RAW_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["policjant", "funkcjonariusz", "mundurowy"],
  ["kierowanie ruchem", "kierujacy ruchem", "sygnaly reczne", "osoba uprawniona"],
  ["karetka", "ambulans", "pogotowie"],
  ["rondo", "ruch okrezny", "skrzyzowanie o ruchu okreznym", "c-12"],
  ["zebra", "przejscie dla pieszych", "d-6", "d-6b"],
  ["stop", "b-20", "znak stop"],
  ["ustap", "ustapienie pierwszenstwa", "a-7"],
  ["swiatla", "sygnalizator", "sygnalizacja swietlna", "s-1", "s-2", "s-3"],
  ["strzalka", "strzalka warunkowa", "s-2", "sygnalizator kierunkowy", "s-3"],
  ["tramwaj", "przejazd tramwajowy", "przystanek tramwajowy", "d-17"],
  ["pociag", "przejazd kolejowy", "rogatki", "krzyz sw andrzeja", "g-3", "g-4"],
  ["rower", "rowerzysta", "droga dla rowerow", "sciezka rowerowa", "c-13", "d-6a"],
  ["motocykl", "motocyklista", "jednoslad"],
  ["dziecko", "dzieci", "szkola", "agatka", "t-27", "a-17"],
  ["autostrada", "droga ekspresowa", "d-9", "d-7"],
  ["ciagla", "linia ciagla", "linia podwojna ciagla", "p-2", "p-4"],
  ["parkowanie", "postoj", "zatrzymanie", "parking", "b-35", "b-36", "d-18"],
  ["pierwsza pomoc", "resuscytacja", "rko", "krwotok", "poszkodowany", "112"],
  ["alkohol", "trzezwosc", "promile", "nietrzezwy"],
  ["ciagnik", "traktor", "pojazd wolnobiezny"],
  ["ciezarowka", "samochod ciezarowy", "tir"],
  ["jednokierunkowa", "droga jednokierunkowa", "d-3"],
  ["strefa zamieszkania", "d-40"],
  ["strefa ruchu", "d-52"],
  ["obszar zabudowany", "d-42", "teren zabudowany"],
  ["tunel", "d-37"],
  ["holowanie", "trojkat ostrzegawczy"],
  ["wyprzedzanie", "b-25"],
  ["zawracanie", "b-23"],
];

interface SynonymPhraseSpec {
  tokens: string[];
  stems: string[];
  compactSign: string | null;
}

interface NormalizedSynonymGroup {
  phrases: string[];
  stemmedPhraseKeys: Set<string>;
  phraseSpecs: SynonymPhraseSpec[];
  singleStems: Set<string>;
}

const SYNONYM_GROUPS: NormalizedSynonymGroup[] = RAW_SYNONYM_GROUPS.map((group) => {
  const phrases = group.map((item) => normalizePolish(item).trim());
  const stemmedPhraseKeys = new Set<string>();
  const singleStems = new Set<string>();
  const phraseSpecs: SynonymPhraseSpec[] = [];

  for (const p of phrases) {
    const tokens = extractRawTokensFromNormalized(p);
    const stems = tokens.map(stemNormalizedToken);
    const compactSign =
      tokens.length === 1 && SIGN_CODE_RE.test(tokens[0])
        ? tokens[0].replace(/-/g, "")
        : null;
    phraseSpecs.push({ tokens, stems, compactSign });
    stemmedPhraseKeys.add(stems.join(" "));
    if (tokens.length === 1) {
      singleStems.add(stems[0]);
      singleStems.add(tokens[0]);
    }
  }
  return { phrases, stemmedPhraseKeys, phraseSpecs, singleStems };
});

/**
 * Checks if two strings are within Damerau-Levenshtein edit distance 1
 * (handles single typo: missing char, extra char, substituted char, or adjacent swap).
 */
function isEditDistanceOne(a: string, b: string): boolean {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (a === b) return true;

  let i = 0;
  let j = 0;
  let edits = 0;

  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }

    edits++;
    if (edits > 1) return false;

    if (la === lb) {
      // Adjacent transposition check (e.g. "tramwja" vs "tramwaj")
      if (i + 1 < la && a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2;
        j += 2;
      } else {
        i++;
        j++;
      }
    } else if (la > lb) {
      i++;
    } else {
      j++;
    }
  }

  return true;
}

function indexSingleText(input: string): {
  tokens: string[];
  stems: Set<string>;
  stemSeq: string[];
} {
  const norm = normalizePolish(input);
  const raw = extractRawTokensFromNormalized(norm);
  const tokenSet = new Set<string>();
  const stems = new Set<string>();
  const stemSeq: string[] = new Array(raw.length);

  for (let i = 0; i < raw.length; i++) {
    const tok = raw[i];
    const stem = stemNormalizedToken(tok);
    stemSeq[i] = stem;
    tokenSet.add(tok);
    stems.add(tok);
    stems.add(stem);
    if (SIGN_CODE_RE.test(tok)) {
      const compact = tok.replace(/-/g, "");
      tokenSet.add(compact);
      stems.add(compact);
    }
  }

  return { tokens: Array.from(tokenSet), stems, stemSeq };
}

function indexTextList(inputs: string[]): {
  phrases: string[];
  tokens: string[];
  stems: Set<string>;
  stemSeqs: string[][];
} {
  const phrases: string[] = new Array(inputs.length);
  const tokenSet = new Set<string>();
  const stems = new Set<string>();
  const stemSeqs: string[][] = new Array(inputs.length);

  for (let idx = 0; idx < inputs.length; idx++) {
    const norm = normalizePolish(inputs[idx]);
    phrases[idx] = norm;
    const raw = extractRawTokensFromNormalized(norm);
    const seq: string[] = new Array(raw.length);

    for (let i = 0; i < raw.length; i++) {
      const tok = raw[i];
      const stem = stemNormalizedToken(tok);
      seq[i] = stem;
      tokenSet.add(tok);
      stems.add(tok);
      stems.add(stem);
      if (SIGN_CODE_RE.test(tok)) {
        const compact = tok.replace(/-/g, "");
        tokenSet.add(compact);
        stems.add(compact);
      }
    }
    stemSeqs[idx] = seq;
  }

  return { phrases, tokens: Array.from(tokenSet), stems, stemSeqs };
}

export function buildSearchIndex(
  questions: Question[],
  searchMeta: Record<string, QuestionSearchMeta> = {}
): SearchIndex {
  const byId = new Map<string, IndexedQuestion>();
  let metaCount = 0;

  for (const question of questions) {
    const meta = searchMeta[question.id] ?? null;
    if (meta) metaCount++;

    const signTokens = new Set<string>();
    if (meta && meta.signs.length > 0) {
      for (const s of meta.signs) {
        for (const tok of tokenize(s)) {
          signTokens.add(tok);
          signTokens.add(stemNormalizedToken(tok));
        }
      }
    }

    const tagData =
      meta && meta.tags.length > 0
        ? indexTextList(meta.tags)
        : { phrases: [], tokens: [], stems: new Set<string>(), stemSeqs: [] };

    const textData = indexSingleText(question.text);
    const choiceData = indexTextList(Object.values(question.choices));
    const summaryData = meta?.summary
      ? indexSingleText(meta.summary)
      : { tokens: [], stems: new Set<string>(), stemSeq: [] };

    byId.set(question.id, {
      question,
      meta,
      idNorm: question.id.toLowerCase(),
      signTokens,
      tagPhrases: tagData.phrases,
      tagTokens: tagData.tokens,
      tagStems: tagData.stems,
      tagStemSeqs: tagData.stemSeqs,
      textTokens: textData.tokens,
      textStems: textData.stems,
      textStemSeq: textData.stemSeq,
      choiceTokens: choiceData.tokens,
      choiceStems: choiceData.stems,
      choiceStemSeqs: choiceData.stemSeqs,
      summaryTokens: summaryData.tokens,
      summaryStems: summaryData.stems,
      summaryStemSeq: summaryData.stemSeq,
    });
  }

  return {
    byId,
    hasMeta: metaCount > 0,
    metaCount,
  };
}

function hasPrefixMatch(tokens: string[], needle: string, minLength: number): boolean {
  if (needle.length < minLength) return false;
  for (const tok of tokens) {
    if (tok.startsWith(needle)) return true;
  }
  return false;
}

function hasFuzzyMatch(tokens: string[], needle: string): boolean {
  if (needle.length < 5) return false;
  for (const tok of tokens) {
    if (tok.length >= 5 && isEditDistanceOne(tok, needle)) {
      return true;
    }
  }
  return false;
}

function hasContiguousSubsequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || haystack.length < needle.length) return false;
  const limit = haystack.length - needle.length;
  for (let i = 0; i <= limit; i++) {
    let matched = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function scoreDirectToken(
  doc: IndexedQuestion,
  rawToken: string,
  stem: string,
  allowLooseMatch = true,
  allowTypo = true
): { score: number; viaMeta: boolean } {
  let score = 0;
  let viaMeta = false;

  // 1. Question ID match
  if (doc.idNorm === rawToken) {
    score = Math.max(score, 100);
  } else if (
    allowLooseMatch &&
    rawToken.length >= 2 &&
    /^\d+$/.test(rawToken) &&
    doc.idNorm.includes(rawToken)
  ) {
    score = Math.max(score, 30);
  }

  // 2. Road signs / signals match (e.g. B-20, S-2, D-6, STOP)
  if (doc.signTokens.has(rawToken) || doc.signTokens.has(stem)) {
    score = Math.max(score, 42);
    viaMeta = true;
  }

  // 3. Tags match
  if (doc.tagStems.has(rawToken) || doc.tagStems.has(stem)) {
    score = Math.max(score, 32);
    viaMeta = true;
  } else if (
    allowLooseMatch &&
    (hasPrefixMatch(doc.tagTokens, rawToken, 5) ||
      hasPrefixMatch(doc.tagTokens, stem, 5))
  ) {
    score = Math.max(score, 22);
    viaMeta = true;
  }

  // 4. Question text match
  if (doc.textStems.has(rawToken) || doc.textStems.has(stem)) {
    score = Math.max(score, 26);
  } else if (
    allowLooseMatch &&
    (hasPrefixMatch(doc.textTokens, rawToken, 5) ||
      hasPrefixMatch(doc.textTokens, stem, 5))
  ) {
    score = Math.max(score, 16);
  }

  // 5. Media visual summary match (exact/stemmed only — avoid prefix drift onto adjectives like "tramwajowym")
  if (doc.summaryStems.has(rawToken) || doc.summaryStems.has(stem)) {
    score = Math.max(score, 20);
    viaMeta = true;
  }

  // 6. Choices match
  if (doc.choiceStems.has(rawToken) || doc.choiceStems.has(stem)) {
    score = Math.max(score, 15);
  }

  // 7. Single-typo fuzzy fallback for longer words (e.g. "policjnat", "tramwja")
  if (allowLooseMatch && allowTypo && score === 0 && rawToken.length >= 5) {
    if (hasFuzzyMatch(doc.tagTokens, rawToken) || hasFuzzyMatch(doc.summaryTokens, rawToken)) {
      score = 10;
      viaMeta = true;
    } else if (hasFuzzyMatch(doc.textTokens, rawToken)) {
      score = 9;
    }
  }

  return { score, viaMeta };
}

/**
 * Matches a synonym term or multi-word phrase strictly:
 * - Single-word synonyms match exact/stemmed tokens (no loose prefix/fuzzy drift).
 * - Multi-word synonyms must appear as a contiguous stemmed phrase inside the same field.
 */
function scoreSynonymPhrase(
  doc: IndexedQuestion,
  spec: SynonymPhraseSpec
): { score: number; viaMeta: boolean } {
  const { tokens, stems, compactSign } = spec;
  if (tokens.length === 0) return { score: 0, viaMeta: false };

  if (tokens.length === 1) {
    let best = scoreDirectToken(doc, tokens[0], stems[0], false);
    if (compactSign) {
      const compactRes = scoreDirectToken(doc, compactSign, compactSign, false);
      if (compactRes.score > best.score) best = compactRes;
    }
    return best;
  }

  for (let i = 0; i < doc.tagStemSeqs.length; i++) {
    if (hasContiguousSubsequence(doc.tagStemSeqs[i], stems)) {
      return { score: 34, viaMeta: true };
    }
  }
  if (hasContiguousSubsequence(doc.textStemSeq, stems)) {
    return { score: 26, viaMeta: false };
  }
  if (hasContiguousSubsequence(doc.summaryStemSeq, stems)) {
    return { score: 20, viaMeta: true };
  }
  for (let i = 0; i < doc.choiceStemSeqs.length; i++) {
    if (hasContiguousSubsequence(doc.choiceStemSeqs[i], stems)) {
      return { score: 15, viaMeta: false };
    }
  }

  return { score: 0, viaMeta: false };
}

function findSynonymGroupsForToken(token: string, stem: string): NormalizedSynonymGroup[] {
  const matches: NormalizedSynonymGroup[] = [];
  for (const group of SYNONYM_GROUPS) {
    if (group.singleStems.has(token) || group.singleStems.has(stem)) {
      matches.push(group);
    }
  }
  return matches;
}

function findSynonymGroupsForPhrase(
  normQuery: string,
  queryStems: string[]
): NormalizedSynonymGroup[] {
  const stemmedKey = queryStems.join(" ");
  const matches: NormalizedSynonymGroup[] = [];
  for (const group of SYNONYM_GROUPS) {
    if (group.phrases.includes(normQuery) || group.stemmedPhraseKeys.has(stemmedKey)) {
      matches.push(group);
    }
  }
  return matches;
}

function runSearch(
  questions: Question[],
  rawQuery: string,
  index: SearchIndex,
  options: { allowTypo: boolean; sortResults: boolean }
): SearchMatch[] {
  const cleaned = rawQuery.trim().replace(/^#/, "");
  if (!cleaned) {
    return questions.map((question) => ({ question, score: 0, matchedViaMeta: false }));
  }

  const normQuery = normalizePolish(cleaned);
  const rawTokens = extractRawTokensFromNormalized(normQuery);
  // Filter out 1-char standalone noise unless the entire query is 1 token
  const queryTokens =
    rawTokens.length > 1 ? rawTokens.filter((t) => t.length >= 2) : rawTokens;

  if (queryTokens.length === 0) {
    return questions.map((question) => ({ question, score: 0, matchedViaMeta: false }));
  }

  const tokenSpecs = queryTokens.map((tok) => {
    const stem = stemNormalizedToken(tok);
    const compactSign = SIGN_CODE_RE.test(tok) ? tok.replace(/-/g, "") : null;
    const synonymGroups = findSynonymGroupsForToken(tok, stem);
    return { tok, stem, compactSign, synonymGroups };
  });

  const phraseSynonymGroups =
    queryTokens.length > 1
      ? findSynonymGroupsForPhrase(
          normQuery,
          tokenSpecs.map((s) => s.stem)
        )
      : [];

  const results: SearchMatch[] = [];

  for (const question of questions) {
    const doc = index.byId.get(question.id);
    if (!doc) continue;

    // 1. Check exact multi-word phrase match in tags for a strong boost
    let phraseBonus = 0;
    let matchedViaMeta = false;
    if (doc.tagPhrases.includes(normQuery)) {
      phraseBonus = 25;
      matchedViaMeta = true;
    }

    // 2. Evaluate AND across all query tokens (each token can match directly or via synonym)
    let allTokensMatched = true;
    let totalScore = phraseBonus;

    for (const spec of tokenSpecs) {
      let best = scoreDirectToken(doc, spec.tok, spec.stem, true, options.allowTypo);

      if (spec.compactSign) {
        const compactRes = scoreDirectToken(
          doc,
          spec.compactSign,
          spec.compactSign,
          false,
          false
        );
        if (compactRes.score > best.score) best = compactRes;
      }

      // Check synonym expansions (weighted lower so direct matches always rank first)
      for (const group of spec.synonymGroups) {
        for (const altSpec of group.phraseSpecs) {
          const altRes = scoreSynonymPhrase(doc, altSpec);
          const weighted = altRes.score * 0.55;
          if (weighted > best.score) {
            best = { score: weighted, viaMeta: altRes.viaMeta };
          }
        }
      }

      if (best.score === 0) {
        allTokensMatched = false;
        break;
      }

      totalScore += best.score;
      if (best.viaMeta) matchedViaMeta = true;
    }

    // 3. Fallback for multi-word synonym phrase queries (e.g. "ruch okrezny" -> "rondo")
    if (!allTokensMatched && phraseSynonymGroups.length > 0) {
      let bestPhraseSyn = 0;
      let synViaMeta = false;
      for (const group of phraseSynonymGroups) {
        for (const altSpec of group.phraseSpecs) {
          const altRes = scoreSynonymPhrase(doc, altSpec);
          const weighted = altRes.score * 0.6;
          if (weighted > bestPhraseSyn) {
            bestPhraseSyn = weighted;
            synViaMeta = altRes.viaMeta;
          }
        }
      }
      if (bestPhraseSyn > 0) {
        allTokensMatched = true;
        totalScore = bestPhraseSyn;
        matchedViaMeta = synViaMeta;
      }
    }

    if (allTokensMatched && totalScore > 0) {
      results.push({ question, score: totalScore, matchedViaMeta });
    }
  }

  if (options.sortResults) {
    results.sort((a, b) => b.score - a.score);
  }
  return results;
}

/**
 * Searches and ranks questions matching the given Polish query.
 * Handles diacritics, Polish inflections, road sign codes, typos, synonyms, and visual media metadata.
 */
export function searchQuestions(
  questions: Question[],
  rawQuery: string,
  index: SearchIndex
): SearchMatch[] {
  return runSearch(questions, rawQuery, index, { allowTypo: true, sortResults: true });
}

const CURATED_TOPICS: readonly { label: string; query: string }[] = [
  { label: "Policjant", query: "policjant" },
  { label: "Kierowanie ruchem", query: "kierowanie ruchem" },
  { label: "Tramwaj", query: "tramwaj" },
  { label: "Piesi / pasy", query: "przejście dla pieszych" },
  { label: "Sygnalizacja", query: "sygnalizacja świetlna" },
  { label: "Rondo", query: "rondo" },
  { label: "Przejazd kolejowy", query: "przejazd kolejowy" },
  { label: "Wyprzedzanie", query: "wyprzedzanie" },
  { label: "Pierwszeństwo", query: "pierwszeństwo" },
  { label: "Zatrzymanie", query: "zatrzymanie" },
  { label: "Rowerzysta", query: "rowerzysta" },
  { label: "Autostrada", query: "autostrada" },
  { label: "Motocykl", query: "motocykl" },
  { label: "Pierwsza pomoc", query: "pierwsza pomoc" },
  { label: "Znaki zakazu", query: "znaki zakazu" },
];

interface PrecomputedTopic {
  label: string;
  query: string;
  matchIds: Set<string>;
}

const topicMatchCache = new WeakMap<SearchIndex, PrecomputedTopic[]>();

function getPrecomputedTopics(index: SearchIndex): PrecomputedTopic[] {
  const cached = topicMatchCache.get(index);
  if (cached) return cached;

  const allIndexedQuestions: Question[] = [];
  for (const entry of index.byId.values()) {
    allIndexedQuestions.push(entry.question);
  }

  const computed: PrecomputedTopic[] = CURATED_TOPICS.map((topic) => {
    const matches = runSearch(allIndexedQuestions, topic.query, index, {
      allowTypo: false,
      sortResults: false,
    });
    return {
      label: topic.label,
      query: topic.query,
      matchIds: new Set(matches.map((m) => m.question.id)),
    };
  });

  topicMatchCache.set(index, computed);
  return computed;
}

export function getSuggestedTopics(
  questions: Question[],
  index: SearchIndex
): SuggestedTopic[] {
  const topics = getPrecomputedTopics(index);
  const counts = new Int32Array(topics.length);

  for (const q of questions) {
    for (let i = 0; i < topics.length; i++) {
      if (topics[i].matchIds.has(q.id)) {
        counts[i]++;
      }
    }
  }

  const result: SuggestedTopic[] = [];
  for (let i = 0; i < topics.length; i++) {
    if (counts[i] > 0) {
      result.push({
        label: topics[i].label,
        query: topics[i].query,
        count: counts[i],
      });
    }
  }
  return result;
}
