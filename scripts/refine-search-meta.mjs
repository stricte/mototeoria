import fs from "node:fs";
import path from "node:path";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_BATCH_SIZE = 20;
const DEFAULT_DELAY_MS = 4500;
const QUESTIONS_PATH = path.join("public", "data", "questions.json");
const DEFAULT_META_PATH = path.join("public", "data", "search-meta.json");
const DEFAULT_CHECKPOINT_PATH = ".search-meta-refined.json";
const MAX_RETRIES = 5;

const CANONICAL_TAGS_GUIDE = [
  "Uczestnicy i służby: policjant, kierowanie ruchem, pieszy, dziecko, rowerzysta, motocykl, tramwaj, autobus, ciężarówka, karetka, straż pożarna, pojazd uprzywilejowany, pojazd wolnobieżny, zwierzę, kolumna pieszych, osoba niepełnosprawna",
  "Infrastruktura: skrzyżowanie, skrzyżowanie równorzędne, rondo, przejście dla pieszych, przejazd kolejowy, przejazd tramwajowy, autostrada, droga ekspresowa, obszar zabudowany, strefa zamieszkania, strefa ruchu, tunel, most, wiadukt, torowisko, pas ruchu, buspas, droga dla rowerów, pobocze, chodnik, przystanek, parking, droga jednokierunkowa, droga gruntowa",
  "Sygnalizacja i znaki: sygnalizacja świetlna, strzałka warunkowa, znaki ostrzegawcze, znaki zakazu, znaki nakazu, znaki informacyjne, znaki poziome, linia ciągła, linia przerywana, sygnały ręczne, sygnał dźwiękowy",
  "Manewry i zagadnienia: pierwszeństwo, ustąpienie pierwszeństwa, zatrzymanie, postój, parkowanie, wyprzedzanie, omijanie, wymijanie, zawracanie, cofanie, skręt w lewo, skręt w prawo, zmiana pasa ruchu, włączanie się do ruchu, prędkość, hamowanie, poślizg, odstęp, holowanie, wypadek, kolizja, pierwsza pomoc, resuscytacja, krwotok, alkohol, światła, technika jazdy motocyklem, wyposażenie motocykla, ładunek, pasażer, dokumenty, uprawnienia, kask",
  "Warunki: noc, zmierzch, deszcz, mgła, śnieg, gołoledź, roboty drogowe, ograniczona widoczność, zakręt, wzniesienie",
].join("\n- ");

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: {
            type: "STRING",
            description: "Dokładny numer ID pytania z wejścia.",
          },
          tags: {
            type: "ARRAY",
            items: { type: "STRING" },
            description:
              "3 do 8 precyzyjnych tagów po polsku (mianownik l.poj. lub bezokolicznik, małe litery) — WYŁĄCZNIE istotnych dla treści pytania i poprawnej odpowiedzi, bez przypadkowego tła.",
          },
          signs: {
            type: "ARRAY",
            items: { type: "STRING" },
            description:
              "Wyłącznie znaki, sygnalizatory lub znaki poziome istotne dla odpowiedzi na pytanie (np. B-20, STOP, A-7, D-6, S-2, P-13). Pusta tablica jeśli brak.",
          },
          summary: {
            type: "STRING",
            description:
              "1–2 zwięzłe zdania po polsku opisujące wyłącznie sedno sytuacji z pytania, bez wspominania o przypadkowych obiektach w tle.",
          },
        },
        required: ["id", "tags", "signs", "summary"],
      },
    },
  },
  required: ["items"],
};

function loadDotEnv() {
  for (const filename of [".env", ".env.local"]) {
    const filePath = path.resolve(filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

function printHelp() {
  console.log(`
Powtórna, szybka analiza i czyszczenie metadanych wyszukiwania (tekst pytania + obecne metadane).
Usuwa z tagów, znaków i opisów przypadkowe tło (np. odległy tramwaj przy pytaniu o znak P-13),
zachowując kluczowe elementy wizualne istotne dla pytań sytuacyjnych.

Użycie:
  npm run meta:refine -- [opcje]
  node scripts/refine-search-meta.mjs [opcje]

Zmienne środowiskowe (można wpisać w pliku .env):
  GEMINI_API_KEY       Klucz API z Google AI Studio (wymagany poza --dry-run)
  GEMINI_REFINE_MODEL  Domyślny model (domyślnie: ${DEFAULT_MODEL})

Opcje:
  --limit=N            Przetwórz maksymalnie N zaległych pytań (np. --limit=20 na test)
  --ids=3073,748,1634  Przetwórz tylko wskazane numery ID pytań (ignoruje checkpoint)
  --batch-size=N       Liczba pytań w jednym wywołaniu API (domyślnie: ${DEFAULT_BATCH_SIZE}, max: 30)
  --delay-ms=MS        Odstęp między wywołaniami API w ms (domyślnie: ${DEFAULT_DELAY_MS})
  --model=NAZWA        Nazwa modelu Gemini (domyślnie: ${DEFAULT_MODEL})
  --meta=ŚCIEŻKA       Plik metadanych do wyczyszczenia (domyślnie: ${DEFAULT_META_PATH})
  --show-diff          Wypisuj w terminalu usunięte/dodane tagi dla każdego zmienionego pytania
  --force              Przetwórz ponownie wszystkie pytania (zignoruj checkpoint)
  --dry-run            Sprawdź liczbę pytań i paczek bez wywołań API
  --help, -h           Pokaż tę pomoc

Przykłady:
  # 1. Test na konkretnych pytaniach z podglądem różnic:
  npm run meta:refine -- --ids=3073,748,1634,99,2509 --show-diff

  # 2. Test na pierwszych 20 pytaniach:
  npm run meta:refine -- --limit=20 --show-diff

  # 3. Pełne wyczyszczenie całego katalogu (~72 zapytania, ~4-6 min, z wznawianiem):
  npm run meta:refine
`.trim());
}

function parseArgs(argv) {
  const opts = {
    model: process.env.GEMINI_REFINE_MODEL?.trim() || DEFAULT_MODEL,
    batchSize: DEFAULT_BATCH_SIZE,
    delayMs: DEFAULT_DELAY_MS,
    limit: null,
    ids: null,
    metaPath: DEFAULT_META_PATH,
    checkpointPath: DEFAULT_CHECKPOINT_PATH,
    showDiff: false,
    force: false,
    dryRun: false,
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--show-diff") {
      opts.showDiff = true;
    } else if (arg === "--force") {
      opts.force = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg.startsWith("--model=")) {
      opts.model = arg.slice("--model=".length).trim();
    } else if (arg.startsWith("--batch-size=")) {
      const n = Number.parseInt(arg.slice("--batch-size=".length), 10);
      if (Number.isFinite(n) && n >= 1) opts.batchSize = Math.min(30, n);
    } else if (arg.startsWith("--delay-ms=")) {
      const n = Number.parseInt(arg.slice("--delay-ms=".length), 10);
      if (Number.isFinite(n) && n >= 0) opts.delayMs = n;
    } else if (arg.startsWith("--limit=")) {
      const n = Number.parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(n) && n >= 1) opts.limit = n;
    } else if (arg.startsWith("--ids=")) {
      const ids = arg
        .slice("--ids=".length)
        .split(",")
        .map((s) => s.trim().replace(/^#/, ""))
        .filter(Boolean);
      opts.ids = new Set(ids);
    } else if (arg.startsWith("--meta=")) {
      opts.metaPath = arg.slice("--meta=".length).trim();
    } else {
      throw new Error(`Nieznana opcja: ${arg}. Użyj --help aby zobaczyć listę opcji.`);
    }
  }

  return opts;
}

function loadCheckpoint(checkpointPath) {
  const abs = path.resolve(checkpointPath);
  if (!fs.existsSync(abs)) return new Set();
  try {
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
    return new Set(Array.isArray(parsed.refinedIds) ? parsed.refinedIds : []);
  } catch {
    return new Set();
  }
}

function saveCheckpoint(checkpointPath, refinedSet, model) {
  const abs = path.resolve(checkpointPath);
  const payload = {
    model,
    updatedAt: new Date().toISOString(),
    refinedIds: [...refinedSet],
  };
  const tmp = `${abs}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.renameSync(tmp, abs);
}

function saveMetaStore(metaPath, store, questionOrder) {
  const absPath = path.resolve(metaPath);
  const orderedItems = {};
  for (const id of questionOrder) {
    if (store.items[id]) {
      orderedItems[id] = store.items[id];
    }
  }
  for (const id of Object.keys(store.items)) {
    if (!orderedItems[id]) {
      orderedItems[id] = store.items[id];
    }
  }

  const payload = {
    schemaVersion: store.schemaVersion || 1,
    catalogVersion: store.catalogVersion,
    model: store.model,
    updatedAt: new Date().toISOString(),
    items: orderedItems,
  };

  const tmpPath = `${absPath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.renameSync(tmpPath, absPath);
}

function normalizeStringList(list, { lowercase = false, maxItems = 10 } = {}) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    if (typeof raw !== "string") continue;
    let cleaned = raw.trim().replace(/\s+/g, " ");
    if (!cleaned) continue;
    if (lowercase) cleaned = cleaned.toLowerCase();
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function buildRefinePrompt(batch) {
  const header = `Jesteś rygorystycznym redaktorem bazy wyszukiwania pytań egzaminacyjnych na prawo jazdy kat. A w Polsce.
Otrzymujesz listę pytań wraz z ich TREŚCIĄ, odpowiedziami oraz OBECNYMI metadanymi (tags, signs, summary), które zostały wygenerowane wcześniej na podstawie zdjęć/filmów.

PROBLEM DO NAPRAWIENIA:
Poprzednia analiza często dodawała tagi i wzmianki o PRZYPADKOWYM TLE na zdjęciu/filmie, mimo że pytanie dotyczy czegoś zupełnie innego!

TWOJE ZADANIE — ZASTOSUJ ZŁOTĄ ZASADĘ ISTOTNOŚCI:
Dla każdego pytania przeczytaj NAJPIERW treść pytania, odpowiedzi i poprawną odpowiedź, a dopiero potem oceń obecne tags / signs / summary:

1. PYTANIE KONKRETNE (pyta wprost o konkretny znak, linię, manewr lub pojazd):
   - Przykład A: Pytanie „Czy widoczna na jezdni linia, złożona z trójkątów, wyznacza miejsce warunkowego zatrzymania się w celu ustąpienia pierwszeństwa?” — nawet jeśli w tle zdjęcia widać tramwaj, rowerzystę i samochody, pytanie dotyczy WYŁĄCZNIE linii warunkowego zatrzymania (P-13). USUŃ z tags i summary: "tramwaj", "rowerzysta", "samochód", "przejście dla pieszych"! Zostaw np.: ["znaki poziome", "linia warunkowego zatrzymania", "zatrzymanie", "ustąpienie pierwszeństwa"], signs: ["P-13"].
   - Przykład B: Pytanie „Czy w tej sytuacji masz prawo wyprzedzać samochód ciężarowy?” — jeśli w tle po lewej są tory/tramwaj, USUŃ "tramwaj" i "torowisko"!
   - Przykład C: Pytanie „Czy ten znak ostrzega o zwężeniu jezdni?” — jeśli przed nami jedzie ciężarówka, USUŃ "ciężarówka"!
   - Przykład D: Pytanie „Czy w tej sytuacji postąpiłeś właściwie, zmieniając pas ruchu?” na ulicy obok pustego torowiska — USUŃ "tramwaj" (i nie pisz w summary „torowiska tramwajowego”, jeśli tory nie wpływają na manewr)!

2. PYTANIE OGÓLNE / SYTUACYJNE (np. „Czy w tej sytuacji masz obowiązek zatrzymać pojazd?”, „Czy masz prawo kontynuować jazdę?”, „Czy masz pierwszeństwo?”):
   - Tutaj o odpowiedzi decyduje kluczowy obiekt ze zdjęcia/filmu opisany w summary/tags (np. policjant kierujący ruchem, tramwaj stojący na przystanku bez wysepki, pieszy wchodzący na pasy, osoba z tarczą STOP, znak B-20, czerwone światło).
   - TE KLUCZOWE OBIEKTY MUSISZ ZACHOWAĆ w tags, signs i summary — NIE usuwaj ich! Usuwaj tylko nieistotne tło (np. "przejście dla pieszych" przy pytaniu o sygnał ręczny policjanta na skrzyżowaniu, jeśli pytanie nie dotyczy pieszych).

3. SUROWE REGUŁY PORZĄDKOWE:
   - Pole "tags": 3–8 PRECYZYJNYCH tagów po polsku, małymi literami, w formie podstawowej (mianownik l.poj. / bezokolicznik). Preferuj nazwy kanoniczne:
- ${CANONICAL_TAGS_GUIDE}
   - "policjant": TYLKO gdy w sytuacji uczestniczy policjant (dla pracownika robót drogowych lub osoby z tarczą STOP przy szkole użyj "kierowanie ruchem" + "sygnały ręczne", BEZ "policjant").
   - "tramwaj": TYLKO gdy tramwaj, przystanek tramwajowy lub przejazd tramwajowy ma znaczenie dla pytania.
   - "autostrada": TYLKO gdy pytanie faktycznie dotyczy autostrady, drogi ekspresowej, pasa awaryjnego lub bramek (NIE zwykłej drogi wielopasmowej).
   - "przejście dla pieszych": TYLKO gdy pytanie dotyczy pieszych, przejścia lub zakazów związanych z przejściem.
   - "rowerzysta" / "autobus" / "ciężarówka" / "karetka": TYLKO gdy dany pojazd ma znaczenie dla odpowiedzi na pytanie.
   - Nie wymyślaj obiektów ani kodów znaków, których nie ma w treści pytania ani w obecnych metadanych.
   - Pole "summary": przepisz krótko (1–2 zdania), usuwając z niego wzmianki o przypadkowym tle (np. odległym tramwaju czy pustych torach), żeby wyszukiwarka nie łapała pytań po przypadkowym tle z opisu.
   - Zwróć JSON z tablicą "items" zawierającą dokładnie po jednym wpisie dla każdego poniższego pytania (zachowaj dokładne "id").`;

  const blocks = batch.map(({ question, meta }) => {
    const choicesText = Object.entries(question.choices || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(" | ");
    return [
      `\n=== PYTANIE ID: ${question.id} ===`,
      `Dział: ${question.section} (${question.points} pkt)`,
      `Treść: ${question.text}`,
      `Odpowiedzi: ${choicesText} (poprawna: ${question.answer})`,
      `Obecne tags: ${JSON.stringify(meta.tags || [])}`,
      `Obecne signs: ${JSON.stringify(meta.signs || [])}`,
      `Obecne summary: ${meta.summary || ""}`,
    ].join("\n");
  });

  return `${header}\n${blocks.join("\n")}`;
}

function parseRetryDelayMs(errorJson, retryAfterHeader) {
  if (retryAfterHeader) {
    const secs = Number.parseFloat(retryAfterHeader);
    if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs * 1000);
  }
  const details = errorJson?.error?.details;
  if (Array.isArray(details)) {
    for (const d of details) {
      if (typeof d?.retryDelay === "string") {
        const match = /^([\d.]+)s$/i.exec(d.retryDelay.trim());
        if (match) {
          const secs = Number.parseFloat(match[1]);
          if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs * 1000);
        }
      }
    }
  }
  return null;
}

function isDailyQuotaError(errorJson) {
  const msg = String(errorJson?.error?.message || "");
  const detailsStr = JSON.stringify(errorJson?.error?.details || "");
  return /PerDay|RequestsPerDay|daily/i.test(`${msg} ${detailsStr}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiRefineBatch(apiKey, model, batch) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const generationConfig = {
    temperature: 0.1,
    maxOutputTokens: 8192,
    responseMimeType: "application/json",
    responseSchema: RESPONSE_SCHEMA,
  };

  if (/^gemini-2\.5-flash/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const body = {
    contents: [{ role: "user", parts: [{ text: buildRefinePrompt(batch) }] }],
    generationConfig,
  };

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
      });
    } catch (netErr) {
      if (attempt === MAX_RETRIES) throw netErr;
      const waitMs = 3000 * attempt;
      console.warn(
        `  Błąd sieci (${netErr.message}). Ponawiam za ${(waitMs / 1000).toFixed(1)}s (${attempt}/${MAX_RETRIES})...`
      );
      await sleep(waitMs);
      continue;
    }

    const rawText = await response.text();
    let json = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      // handled below
    }

    if (!response.ok) {
      const status = response.status;
      const errMsg = json?.error?.message || rawText.slice(0, 300);

      if (status === 400 || status === 401 || status === 403 || status === 404) {
        const fatal = new Error(`Błąd API Gemini (HTTP ${status}): ${errMsg}`);
        fatal.fatal = true;
        throw fatal;
      }

      if (status === 429 && isDailyQuotaError(json)) {
        const quotaErr = new Error(
          `Wyczerpano dzienny limit zapytań Gemini API (HTTP 429): ${errMsg}`
        );
        quotaErr.dailyQuota = true;
        throw quotaErr;
      }

      if ((status === 429 || status === 500 || status === 503) && attempt < MAX_RETRIES) {
        const suggestedMs = parseRetryDelayMs(json, response.headers.get("retry-after"));
        const waitMs = Math.max(suggestedMs ?? 0, 5000 * attempt) + 1000;
        console.warn(
          `  HTTP ${status} (${errMsg.slice(0, 120)}). Czekam ${(waitMs / 1000).toFixed(1)}s i ponawiam (${attempt}/${MAX_RETRIES})...`
        );
        await sleep(waitMs);
        continue;
      }

      throw new Error(`Błąd API Gemini (HTTP ${status}): ${errMsg}`);
    }

    const candidateText = json?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("")
      .trim();

    if (!candidateText) {
      const finishReason = json?.candidates?.[0]?.finishReason || "UNKNOWN";
      if (attempt < MAX_RETRIES) {
        console.warn(
          `  Pusta odpowiedź modelu (finishReason=${finishReason}). Ponawiam (${attempt}/${MAX_RETRIES})...`
        );
        await sleep(3000 * attempt);
        continue;
      }
      throw new Error(`Model zwrócił pustą odpowiedź (finishReason=${finishReason}).`);
    }

    let parsed;
    try {
      parsed = JSON.parse(candidateText);
    } catch (parseErr) {
      if (attempt < MAX_RETRIES) {
        console.warn(
          `  Niepoprawny JSON z modelu (${parseErr.message}). Ponawiam (${attempt}/${MAX_RETRIES})...`
        );
        await sleep(2500 * attempt);
        continue;
      }
      throw new Error(`Nie udało się sparsować JSON z odpowiedzi modelu: ${parseErr.message}`);
    }

    if (!Array.isArray(parsed?.items)) {
      throw new Error("Odpowiedź modelu nie zawiera tablicy 'items'.");
    }

    return {
      items: parsed.items,
      usage: json?.usageMetadata || null,
    };
  }

  throw new Error("Nie udało się uzyskać odpowiedzi po maksymalnej liczbie prób.");
}

function diffLists(before, after) {
  const bSet = new Set(before);
  const aSet = new Set(after);
  const removed = before.filter((x) => !aSet.has(x));
  const added = after.filter((x) => !bSet.has(x));
  return { removed, added };
}

async function main() {
  loadDotEnv();
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    printHelp();
    return;
  }

  if (!fs.existsSync(QUESTIONS_PATH)) {
    throw new Error(`Nie znaleziono pliku katalogu: ${QUESTIONS_PATH}`);
  }
  const absMetaPath = path.resolve(opts.metaPath);
  if (!fs.existsSync(absMetaPath)) {
    throw new Error(
      `Nie znaleziono pliku metadanych: ${opts.metaPath}. Najpierw uruchom npm run meta:extract.`
    );
  }

  const catalog = JSON.parse(fs.readFileSync(QUESTIONS_PATH, "utf8"));
  const allQuestions = catalog.questions || [];
  const questionOrder = allQuestions.map((q) => q.id);
  const store = JSON.parse(fs.readFileSync(absMetaPath, "utf8"));
  if (!store.items || typeof store.items !== "object") {
    throw new Error(`Nieprawidłowy format pliku ${opts.metaPath} (brak obiektu 'items').`);
  }

  const refinedSet = opts.force ? new Set() : loadCheckpoint(opts.checkpointPath);

  let targetQuestions = allQuestions.filter((q) => Boolean(store.items[q.id]));
  if (opts.ids) {
    targetQuestions = targetQuestions.filter((q) => opts.ids.has(q.id));
  } else if (!opts.force) {
    targetQuestions = targetQuestions.filter((q) => !refinedSet.has(q.id));
  }
  if (opts.limit !== null) {
    targetQuestions = targetQuestions.slice(0, opts.limit);
  }

  const totalWithMeta = allQuestions.filter((q) => Boolean(store.items[q.id])).length;
  const estimatedBatches = Math.ceil(targetQuestions.length / opts.batchSize);

  console.log("=== Powtórna analiza i czyszczenie metadanych (Gemini — tryb tekstowy) ===");
  console.log(`Model:          ${opts.model}`);
  console.log(`Plik metadanych:${opts.metaPath} (${totalWithMeta}/${allQuestions.length} pytań)`);
  console.log(`Już oczyszcz.:  ${refinedSet.size}/${totalWithMeta}`);
  console.log(`Do analizy:     ${targetQuestions.length} pytań`);
  console.log(
    `Plan:           ~${estimatedBatches} zapytań API (batch=${opts.batchSize}, odstęp=${opts.delayMs} ms)`
  );

  if (targetQuestions.length === 0) {
    console.log("\nWszystkie wybrane pytania są już po powtórnej analizie. Użyj --force lub --ids=...");
    return;
  }

  if (opts.dryRun) {
    console.log("\n[DRY RUN] Zakończono bez wywołań API.");
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Brak GEMINI_API_KEY. Ustaw zmienną środowiskową GEMINI_API_KEY lub dopisz ją do pliku .env."
    );
  }

  let stopRequested = false;
  process.on("SIGINT", () => {
    if (stopRequested) process.exit(130);
    stopRequested = true;
    console.log("\nOtrzymano Ctrl+C — zapisuję bieżący postęp i kończę po obecnej paczce...");
  });

  let batchNum = 0;
  let processedThisRun = 0;
  let changedQuestions = 0;
  let totalTagsRemoved = 0;
  let totalTagsAdded = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const startedAt = Date.now();

  for (let cursor = 0; cursor < targetQuestions.length && !stopRequested; cursor += opts.batchSize) {
    const slice = targetQuestions.slice(cursor, cursor + opts.batchSize);
    const batch = slice.map((question) => ({
      question,
      meta: store.items[question.id],
    }));
    const batchIds = slice.map((q) => q.id);
    batchNum++;

    process.stdout.write(
      `[Paczka ${batchNum}/${estimatedBatches}] ${batch.length} pytań (#${batchIds[0]}..#${batchIds[batchIds.length - 1]})... `
    );

    try {
      const { items, usage } = await callGeminiRefineBatch(apiKey, opts.model, batch);
      const validIds = new Set(batchIds);
      let matched = 0;
      let batchRemoved = 0;
      let batchAdded = 0;
      let batchChanged = 0;
      const diffLines = [];

      for (const item of items) {
        const id = String(item.id || "").trim().replace(/^#/, "");
        if (!validIds.has(id)) continue;

        const prev = store.items[id];
        const nextTags = normalizeStringList(item.tags, { lowercase: true, maxItems: 10 });
        const nextSigns = normalizeStringList(item.signs, { lowercase: false, maxItems: 10 });
        const nextSummary = String(item.summary || "").trim().replace(/\s+/g, " ");

        // Guard against accidental empty tags wipe
        const finalTags = nextTags.length > 0 ? nextTags : prev.tags;
        const finalSummary = nextSummary || prev.summary;

        const tagDiff = diffLists(prev.tags || [], finalTags);
        const signDiff = diffLists(prev.signs || [], nextSigns);
        const summaryChanged = finalSummary !== (prev.summary || "");

        if (
          tagDiff.removed.length > 0 ||
          tagDiff.added.length > 0 ||
          signDiff.removed.length > 0 ||
          signDiff.added.length > 0 ||
          summaryChanged
        ) {
          batchChanged++;
          batchRemoved += tagDiff.removed.length;
          batchAdded += tagDiff.added.length;

          if (opts.showDiff) {
            const parts = [];
            if (tagDiff.removed.length) parts.push(`-tags:[${tagDiff.removed.join(", ")}]`);
            if (tagDiff.added.length) parts.push(`+tags:[${tagDiff.added.join(", ")}]`);
            if (signDiff.removed.length) parts.push(`-signs:[${signDiff.removed.join(", ")}]`);
            if (signDiff.added.length) parts.push(`+signs:[${signDiff.added.join(", ")}]`);
            if (summaryChanged) parts.push(`summary: "${finalSummary}"`);
            diffLines.push(`  #${id}: ${parts.join(" | ")}`);
          }
        }

        store.items[id] = {
          tags: finalTags,
          signs: nextSigns,
          summary: finalSummary,
        };
        refinedSet.add(id);
        matched++;
      }

      saveMetaStore(opts.metaPath, store, questionOrder);
      saveCheckpoint(opts.checkpointPath, refinedSet, opts.model);

      processedThisRun += matched;
      changedQuestions += batchChanged;
      totalTagsRemoved += batchRemoved;
      totalTagsAdded += batchAdded;

      if (usage) {
        totalInputTokens += usage.promptTokenCount || 0;
        totalOutputTokens += usage.candidatesTokenCount || 0;
      }

      const elapsedSec = Math.max(1, (Date.now() - startedAt) / 1000);
      console.log(
        `OK (${matched}/${batch.length}, zm. ${batchChanged}, -${batchRemoved}/+${batchAdded} tagów) | łącznie ${refinedSet.size}/${totalWithMeta} | ${(
          processedThisRun /
          (elapsedSec / 60)
        ).toFixed(0)} pyt./min`
      );

      for (const line of diffLines) {
        console.log(line);
      }

      const missingInBatch = batchIds.filter((id) => !refinedSet.has(id));
      if (missingInBatch.length > 0) {
        console.warn(
          `  Uwaga: model pominął ID: ${missingInBatch.join(", ")} (zostaną uzupełnione przy kolejnym uruchomieniu).`
        );
      }
    } catch (err) {
      console.log("BŁĄD");
      if (err.dailyQuota) {
        console.error(`\n${err.message}`);
        console.error(
          `Postęp został zapisany (${refinedSet.size}/${totalWithMeta} pytań). Uruchom skrypt ponownie później — wznowi od miejsca przerwania.`
        );
        process.exit(2);
      }
      if (err.fatal) {
        console.error(`\n${err.message}`);
        process.exit(1);
      }
      console.error(`  Pomijam paczkę po błędzie: ${err.message}`);
    }

    if (cursor + opts.batchSize < targetQuestions.length && !stopRequested && opts.delayMs > 0) {
      await sleep(opts.delayMs);
    }
  }

  console.log("\n=== Podsumowanie powtórnej analizy ===");
  console.log(`Przetworzono w tej sesji: ${processedThisRun}`);
  console.log(`Zmienionych pytań:        ${changedQuestions}`);
  console.log(`Tagi usunięte / dodane:   -${totalTagsRemoved} / +${totalTagsAdded}`);
  console.log(`Łącznie po analizie:      ${refinedSet.size} / ${totalWithMeta}`);
  if (totalInputTokens > 0 || totalOutputTokens > 0) {
    console.log(
      `Zużyte tokeny:            wejściowe ${totalInputTokens.toLocaleString("pl-PL")}, wyjściowe ${totalOutputTokens.toLocaleString("pl-PL")}`
    );
  }
}

main().catch((err) => {
  console.error(`Błąd: ${err.message}`);
  process.exit(1);
});
