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

/**
 * Normalizes Polish text to lowercase ASCII for diacritic-insensitive matching.
 */
export function normalizePolish(input: string): string {
  return input
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (ch) => POLISH_CHAR_MAP[ch] ?? ch)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function extractRawTokens(input: string): string[] {
  return normalizePolish(input).match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
}

/**
 * Tokenizes normalized text while preserving road sign codes like "b-20" or "d-6b".
 */
export function tokenize(input: string): string[] {
  const raw = extractRawTokens(input);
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

/**
 * Lightweight rule-based Polish stemmer tailored for driving exam vocabulary.
 * Keeps road-sign codes and short words untouched.
 */
export function stemPolishToken(token: string): string {
  const norm = normalizePolish(token).trim();
  if (norm.length <= 3) return norm;
  if (/^\d+$/.test(norm) || SIGN_CODE_RE.test(norm) || COMPACT_SIGN_CODE_RE.test(norm)) {
    return norm;
  }

  if (POLISH_IRREGULAR_STEMS[norm]) {
    return POLISH_IRREGULAR_STEMS[norm];
  }

  // Consonant alternations before plural/locative endings
  if (norm.endsWith("nci") && norm.length >= 6) {
    return `${norm.slice(0, -3)}nt`; // policjanci -> policjant
  }
  if (norm.endsWith("sci") && norm.length >= 6) {
    return `${norm.slice(0, -3)}st`; // rowerzysci -> rowerzyst, motocyklisci -> motocyklist
  }
  if (norm.endsWith("dzie") && norm.length >= 7) {
    return `${norm.slice(0, -4)}d`; // rondzie -> rond, przejezdzie -> przejezd
  }

  for (const suffix of POLISH_SUFFIXES) {
    if (norm.endsWith(suffix)) {
      const stem = norm.slice(0, -suffix.length);
      const minStemLen = suffix.length >= 3 ? 3 : 4;
      if (stem.length >= minStemLen) {
        return stem;
      }
    }
  }

  return norm;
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

interface NormalizedSynonymGroup {
  phrases: string[];
  stemmedPhraseKeys: Set<string>;
  phraseTokenSeqs: string[][];
  singleStems: Set<string>;
}

const SYNONYM_GROUPS: NormalizedSynonymGroup[] = RAW_SYNONYM_GROUPS.map((group) => {
  const phrases = group.map((item) => normalizePolish(item).trim());
  const phraseTokenSeqs = phrases.map((p) => extractRawTokens(p));
  const stemmedPhraseKeys = new Set<string>();
  const singleStems = new Set<string>();
  for (const toks of phraseTokenSeqs) {
    stemmedPhraseKeys.add(toks.map(stemPolishToken).join(" "));
    if (toks.length === 1) {
      singleStems.add(stemPolishToken(toks[0]));
      singleStems.add(toks[0]);
    }
  }
  return { phrases, stemmedPhraseKeys, phraseTokenSeqs, singleStems };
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

function buildStemSet(tokens: string[]): Set<string> {
  const stems = new Set<string>();
  for (const tok of tokens) {
    stems.add(tok);
    stems.add(stemPolishToken(tok));
  }
  return stems;
}

function toStemSequence(input: string): string[] {
  return extractRawTokens(input).map(stemPolishToken);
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
    if (meta) {
      for (const s of meta.signs) {
        for (const tok of tokenize(s)) {
          signTokens.add(tok);
          signTokens.add(stemPolishToken(tok));
        }
      }
    }

    const tagPhrases = meta ? meta.tags.map((t) => normalizePolish(t)) : [];
    const tagTokens = meta ? meta.tags.flatMap((t) => tokenize(t)) : [];
    const tagStems = buildStemSet(tagTokens);
    const tagStemSeqs = meta ? meta.tags.map(toStemSequence) : [];

    const textTokens = tokenize(question.text);
    const textStems = buildStemSet(textTokens);
    const textStemSeq = toStemSequence(question.text);

    const choiceValues = Object.values(question.choices);
    const choiceTokens = choiceValues.flatMap((c) => tokenize(c));
    const choiceStems = buildStemSet(choiceTokens);
    const choiceStemSeqs = choiceValues.map(toStemSequence);

    const summaryTokens = meta?.summary ? tokenize(meta.summary) : [];
    const summaryStems = buildStemSet(summaryTokens);
    const summaryStemSeq = meta?.summary ? toStemSequence(meta.summary) : [];

    byId.set(question.id, {
      question,
      meta,
      idNorm: question.id.toLowerCase(),
      signTokens,
      tagPhrases,
      tagTokens,
      tagStems,
      tagStemSeqs,
      textTokens,
      textStems,
      textStemSeq,
      choiceTokens,
      choiceStems,
      choiceStemSeqs,
      summaryTokens,
      summaryStems,
      summaryStemSeq,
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
  allowLooseMatch = true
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
  if (allowLooseMatch && score === 0 && rawToken.length >= 5) {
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
  phraseTokens: string[]
): { score: number; viaMeta: boolean } {
  if (phraseTokens.length === 0) return { score: 0, viaMeta: false };

  if (phraseTokens.length === 1) {
    const tok = phraseTokens[0];
    const stem = stemPolishToken(tok);
    let best = scoreDirectToken(doc, tok, stem, false);
    if (SIGN_CODE_RE.test(tok)) {
      const compact = tok.replace(/-/g, "");
      const compactRes = scoreDirectToken(doc, compact, compact, false);
      if (compactRes.score > best.score) best = compactRes;
    }
    return best;
  }

  const needleStems = phraseTokens.map(stemPolishToken);

  if (doc.tagStemSeqs.some((seq) => hasContiguousSubsequence(seq, needleStems))) {
    return { score: 34, viaMeta: true };
  }
  if (hasContiguousSubsequence(doc.textStemSeq, needleStems)) {
    return { score: 26, viaMeta: false };
  }
  if (hasContiguousSubsequence(doc.summaryStemSeq, needleStems)) {
    return { score: 20, viaMeta: true };
  }
  if (doc.choiceStemSeqs.some((seq) => hasContiguousSubsequence(seq, needleStems))) {
    return { score: 15, viaMeta: false };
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
  queryTokens: string[]
): NormalizedSynonymGroup[] {
  const stemmedKey = queryTokens.map(stemPolishToken).join(" ");
  const matches: NormalizedSynonymGroup[] = [];
  for (const group of SYNONYM_GROUPS) {
    if (group.phrases.includes(normQuery) || group.stemmedPhraseKeys.has(stemmedKey)) {
      matches.push(group);
    }
  }
  return matches;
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
  const cleaned = rawQuery.trim().replace(/^#/, "");
  if (!cleaned) {
    return questions.map((question) => ({ question, score: 0, matchedViaMeta: false }));
  }

  const normQuery = normalizePolish(cleaned);
  const rawTokens = normQuery.match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  // Filter out 1-char standalone noise unless the entire query is 1 token
  const queryTokens =
    rawTokens.length > 1 ? rawTokens.filter((t) => t.length >= 2) : rawTokens;

  if (queryTokens.length === 0) {
    return questions.map((question) => ({ question, score: 0, matchedViaMeta: false }));
  }

  const tokenSpecs = queryTokens.map((tok) => {
    const stem = stemPolishToken(tok);
    const compactSign = SIGN_CODE_RE.test(tok) ? tok.replace(/-/g, "") : null;
    const synonymGroups = findSynonymGroupsForToken(tok, stem);
    return { tok, stem, compactSign, synonymGroups };
  });

  const phraseSynonymGroups =
    queryTokens.length > 1 ? findSynonymGroupsForPhrase(normQuery, queryTokens) : [];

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
      let best = scoreDirectToken(doc, spec.tok, spec.stem, true);

      if (spec.compactSign) {
        const compactRes = scoreDirectToken(doc, spec.compactSign, spec.compactSign, false);
        if (compactRes.score > best.score) best = compactRes;
      }

      // Check synonym expansions (weighted lower so direct matches always rank first)
      for (const group of spec.synonymGroups) {
        for (const altTokens of group.phraseTokenSeqs) {
          const altRes = scoreSynonymPhrase(doc, altTokens);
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
        for (const altTokens of group.phraseTokenSeqs) {
          const altRes = scoreSynonymPhrase(doc, altTokens);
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

  results.sort((a, b) => b.score - a.score);
  return results;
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
    const matches = searchQuestions(allIndexedQuestions, topic.query, index);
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
