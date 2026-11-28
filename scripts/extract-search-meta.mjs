import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_MODEL = "gemini-3.8-flash";
const DEFAULT_BATCH_SIZE = 4;
const DEFAULT_DELAY_MS = 4500;
const DEFAULT_MEDIA_DIR = "local-media";
const DEFAULT_OUTPUT_PATH = path.join("public", "data", "search-meta.json");
const QUESTIONS_PATH = path.join("public", "data", "questions.json");
const MAX_INLINE_BYTES_PER_BATCH = 12 * 1024 * 1024; // stay safely below Gemini's 20 MB request limit
const MAX_SINGLE_RAW_VIDEO_BYTES = 14 * 1024 * 1024;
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
              "3 do 8 precyzyjnych słów kluczowych po polsku w formie podstawowej (mianownik l.poj. lub bezokolicznik), małymi literami — WYŁĄCZNIE istotnych dla sedna pytania (bez przypadkowego tła).",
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
              "1–2 zwięzłe zdania po polsku opisujące WYŁĄCZNIE sytuację istotną dla pytania (bez wymieniania nieistotnych obiektów w tle, np. odległego tramwaju czy przypadkowych aut).",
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
Ekstrakcja metadanych wyszukiwania (tagi, znaki, opis mediów) przez Gemini API.

Użycie:
  npm run meta:extract -- [opcje]
  node scripts/extract-search-meta.mjs [opcje]

Zmienne środowiskowe (można wpisać w pliku .env):
  GEMINI_API_KEY       Klucz API z Google AI Studio (wymagany poza --dry-run / --stats)
  GEMINI_MODEL         Domyślny model (domyślnie: ${DEFAULT_MODEL})
  VITE_MEDIA_BASE_URL  Opcjonalny fallback URL, gdy pliku nie ma w local-media/

Opcje:
  --limit=N            Przetwórz maksymalnie N zaległych pytań (np. --limit=8 na test)
  --ids=99,100,109     Przetwórz tylko wskazane numery ID pytań
  --batch-size=N       Liczba pytań w jednym wywołaniu API (domyślnie: ${DEFAULT_BATCH_SIZE}, max: 12)
  --delay-ms=MS        Odstęp między wywołaniami API w ms (domyślnie: ${DEFAULT_DELAY_MS})
  --model=NAZWA        Nazwa modelu Gemini (np. gemini-2.5-flash, gemini-2.5-flash-lite)
  --video-mode=TRYB    auto | frames | raw (domyślnie: auto; frames wymaga ffmpeg)
  --media-dir=ŚCIEŻKA  Katalog z lokalnymi mediami (domyślnie: ${DEFAULT_MEDIA_DIR})
  --media-base-url=URL Opcjonalny URL serwera mediów jako fallback (np. https://...)
  --output=ŚCIEŻKA     Plik wynikowy JSON (domyślnie: ${DEFAULT_OUTPUT_PATH})
  --force              Przetwórz ponownie nawet pytania już obecne w pliku wynikowym
  --allow-missing-media Kontynuuj mimo brakujących plików mediów (tylko analiza tekstu)
  --dry-run            Sprawdź konfigurację, media i liczbę paczek bez wywołań API
  --stats              Pokaż statystyki obecnego pliku wynikowego
  --help, -h           Pokaż tę pomoc

Przykłady:
  # 1. Sprawdzenie mediów i konfiguracji bez użycia API:
  npm run meta:extract -- --dry-run

  # 2. Test na 8 pytaniach:
  npm run meta:extract -- --limit=8

  # 3. Pełne przetworzenie wszystkich pytań (z automatycznym wznawianiem):
  npm run meta:extract
`.trim());
}

function parseArgs(argv) {
  const opts = {
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    batchSize: DEFAULT_BATCH_SIZE,
    delayMs: DEFAULT_DELAY_MS,
    limit: null,
    ids: null,
    videoMode: "auto",
    mediaDir: DEFAULT_MEDIA_DIR,
    mediaBaseUrl: process.env.VITE_MEDIA_BASE_URL?.trim() || "",
    output: DEFAULT_OUTPUT_PATH,
    force: false,
    allowMissingMedia: false,
    dryRun: false,
    stats: false,
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--force") {
      opts.force = true;
    } else if (arg === "--allow-missing-media") {
      opts.allowMissingMedia = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--stats") {
      opts.stats = true;
    } else if (arg.startsWith("--model=")) {
      opts.model = arg.slice("--model=".length).trim();
    } else if (arg.startsWith("--batch-size=")) {
      const n = Number.parseInt(arg.slice("--batch-size=".length), 10);
      if (Number.isFinite(n) && n >= 1) opts.batchSize = Math.min(12, n);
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
    } else if (arg.startsWith("--video-mode=")) {
      const mode = arg.slice("--video-mode=".length).trim();
      if (mode === "auto" || mode === "frames" || mode === "raw") {
        opts.videoMode = mode;
      } else {
        throw new Error(`Nieznany tryb --video-mode=${mode} (dozwolone: auto, frames, raw).`);
      }
    } else if (arg.startsWith("--media-dir=")) {
      opts.mediaDir = arg.slice("--media-dir=".length).trim();
    } else if (arg.startsWith("--media-base-url=")) {
      opts.mediaBaseUrl = arg.slice("--media-base-url=".length).trim();
    } else if (arg.startsWith("--output=")) {
      opts.output = arg.slice("--output=".length).trim();
    } else {
      throw new Error(`Nieznana opcja: ${arg}. Użyj --help aby zobaczyć listę opcji.`);
    }
  }

  return opts;
}

function hasCommand(cmd) {
  const res = spawnSync(cmd, ["-version"], {
    stdio: "ignore",
    shell: false,
  });
  return !res.error && res.status === 0;
}

function probeVideoDuration(filePath) {
  const res = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf8", maxBuffer: 1024 * 1024 }
  );
  if (res.error || res.status !== 0) return null;
  const val = Number.parseFloat((res.stdout || "").trim());
  return Number.isFinite(val) && val > 0 ? val : null;
}

/**
 * Extracts a 2x2 chronological contact sheet (4 frames) from an MP4 file as a JPEG Buffer.
 * Much smaller and cheaper in tokens than sending raw MP4.
 */
function extractVideoContactSheet(filePath, hasFfprobe) {
  const duration = hasFfprobe ? probeVideoDuration(filePath) : null;
  const fpsExpr = duration ? (4 / Math.max(duration, 0.5)).toFixed(4) : "1";

  const vf = `fps=${fpsExpr},scale=512:-2,tile=2x2`;
  const res = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      filePath,
      "-vf",
      vf,
      "-frames:v",
      "1",
      "-q:v",
      "4",
      "-f",
      "image2pipe",
      "-vcodec",
      "mjpeg",
      "pipe:1",
    ],
    { maxBuffer: 10 * 1024 * 1024 }
  );

  if (!res.error && res.status === 0 && res.stdout && res.stdout.length > 500) {
    return res.stdout;
  }

  // Fallback for very short or unusual clips: take first frame
  const fallback = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      filePath,
      "-vf",
      "scale=640:-2",
      "-frames:v",
      "1",
      "-q:v",
      "4",
      "-f",
      "image2pipe",
      "-vcodec",
      "mjpeg",
      "pipe:1",
    ],
    { maxBuffer: 10 * 1024 * 1024 }
  );

  if (!fallback.error && fallback.status === 0 && fallback.stdout && fallback.stdout.length > 500) {
    return fallback.stdout;
  }

  return null;
}

function resolveLocalMediaFile(mediaDir, mediaRelPath) {
  if (!mediaRelPath) return null;
  const candidate1 = path.resolve(mediaDir, mediaRelPath);
  if (fs.existsSync(candidate1)) return candidate1;
  const candidate2 = path.resolve(mediaDir, path.basename(mediaRelPath));
  if (fs.existsSync(candidate2)) return candidate2;
  return null;
}

async function fetchRemoteMedia(mediaBaseUrl, mediaRelPath) {
  if (!mediaBaseUrl || !mediaRelPath) return null;
  const normalized = mediaRelPath.startsWith("/") ? mediaRelPath : `/${mediaRelPath}`;
  const url = `${mediaBaseUrl.replace(/\/+$/, "")}${normalized}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

/**
 * Loads media payload for Gemini inline_data, with in-memory cache for shared media files.
 */
async function loadMediaPayload(question, ctx) {
  if (!question.media) {
    return { kind: "none", mimeType: null, buffer: null, note: "brak mediów" };
  }

  if (ctx.mediaCache.has(question.media)) {
    return ctx.mediaCache.get(question.media);
  }

  const isVideo = question.media.toLowerCase().endsWith(".mp4");
  const localFile = resolveLocalMediaFile(ctx.mediaDir, question.media);

  let result;

  if (isVideo) {
    if (ctx.useFfmpegFrames && localFile) {
      const sheet = extractVideoContactSheet(localFile, ctx.hasFfprobe);
      if (sheet) {
        result = {
          kind: "video-frames",
          mimeType: "image/jpeg",
          buffer: sheet,
          note: "film (siatka 2x2 z 4 klatek ułożonych chronologicznie: góra-lewo, góra-prawo, dół-lewo, dół-prawo)",
        };
      }
    }

    if (!result) {
      let buf = localFile ? fs.readFileSync(localFile) : null;
      if (!buf && ctx.mediaBaseUrl) {
        buf = await fetchRemoteMedia(ctx.mediaBaseUrl, question.media);
      }

      if (!buf) {
        result = {
          kind: "missing",
          mimeType: null,
          buffer: null,
          note: `brak pliku wideo (${question.media})`,
        };
      } else if (buf.length > MAX_SINGLE_RAW_VIDEO_BYTES) {
        result = {
          kind: "too-large",
          mimeType: null,
          buffer: null,
          note: `plik wideo zbyt duży (${(buf.length / 1024 / 1024).toFixed(1)} MB) — zainstaluj ffmpeg, aby wysyłać klatki`,
        };
      } else {
        result = {
          kind: "video-raw",
          mimeType: "video/mp4",
          buffer: buf,
          note: "film MP4",
        };
      }
    }
  } else {
    let buf = localFile ? fs.readFileSync(localFile) : null;
    if (!buf && ctx.mediaBaseUrl) {
      buf = await fetchRemoteMedia(ctx.mediaBaseUrl, question.media);
    }

    if (!buf) {
      result = {
        kind: "missing",
        mimeType: null,
        buffer: null,
        note: `brak pliku obrazu (${question.media})`,
      };
    } else {
      result = {
        kind: "image",
        mimeType: "image/jpeg",
        buffer: buf,
        note: "zdjęcie",
      };
    }
  }

  // Keep cache bounded (~64 entries) so memory stays low even for raw videos
  if (ctx.mediaCache.size > 64) {
    const firstKey = ctx.mediaCache.keys().next().value;
    ctx.mediaCache.delete(firstKey);
  }
  ctx.mediaCache.set(question.media, result);
  return result;
}

function loadOutputStore(outputPath, catalogVersion, model) {
  const absPath = path.resolve(outputPath);
  if (fs.existsSync(absPath)) {
    const parsed = JSON.parse(fs.readFileSync(absPath, "utf8"));
    return {
      schemaVersion: 1,
      catalogVersion: parsed.catalogVersion || catalogVersion,
      model: parsed.model || model,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      items: parsed.items && typeof parsed.items === "object" ? parsed.items : {},
    };
  }
  return {
    schemaVersion: 1,
    catalogVersion,
    model,
    updatedAt: new Date().toISOString(),
    items: {},
  };
}

function saveOutputStore(outputPath, store, questionOrder) {
  const absPath = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });

  // Deterministic key order matching questions.json so git diffs stay clean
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
    schemaVersion: 1,
    catalogVersion: store.catalogVersion,
    model: store.model,
    updatedAt: new Date().toISOString(),
    items: orderedItems,
  };

  const tmpPath = `${absPath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.renameSync(tmpPath, absPath);
}

function normalizeStringList(list, { lowercase = false, maxItems = 16 } = {}) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    if (typeof raw !== "string") continue;
    let cleaned = raw.trim().replace(/\s+/g, " ");
    if (!cleaned) continue;
    if (lowercase) cleaned = cleaned.toLowerCase();
    const dedupKey = cleaned.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function buildBatchParts(batchWithMedia) {
  const parts = [
    {
      text: `Jesteś ekspertem od polskich przepisów ruchu drogowego i egzaminu na prawo jazdy kat. A.
Twoim zadaniem jest przygotowanie PRECYZYJNYCH metadanych do wyszukiwarki pytań egzaminacyjnych.
Użytkownik będzie filtrował pytania po tematach (np. "policjant", "tramwaj", "rondo", "znak stop", "przejazd kolejowy", "karetka") — chce dostać TYLKO pytania, które FAKTYCZNIE dotyczą danego tematu, a NIE pytania, na których dany obiekt stoi przypadkowo w dalekim tle.

ZŁOTA ZASADA ISTOTNOŚCI (najpierw przeczytaj treść pytania!):
- Jeśli pytanie jest KONKRETNE (np. „Czy widoczna na jezdni linia złożona z trójkątów wyznacza miejsce warunkowego zatrzymania?”, „Czy w tej sytuacji masz prawo wyprzedzać samochód ciężarowy?”, „Czy ten znak ostrzega o zwężeniu?”) → taguj, wypisuj znaki i opisuj WYŁĄCZNIE elementy, o które pyta treść pytania lub które decydują o odpowiedzi. IGNORUJ przypadkowe tło (np. tramwaj przejeżdżający w oddali, puste tory z boku jezdni, rowerzystę w tle, pasy na sąsiednim wlocie, ciężarówkę jadącą przed nami przy pytaniu o znak).
- Jeśli pytanie jest OGÓLNE / SYTUACYJNE (np. „Czy w tej sytuacji masz obowiązek zatrzymać pojazd?”, „Czy masz prawo kontynuować jazdę?”, „Czy masz pierwszeństwo?”) → kluczowy obiekt na zdjęciu/filmie, który rozstrzyga o odpowiedzi (np. policjant, tramwaj na przystanku bez wysepki, pieszy na pasach, osoba z tarczą STOP, znak B-20, czerwone światło) JEST sednem pytania i MUSI trafić do "tags", "signs" i "summary".

ZASADY SZCZEGÓŁOWE:
1. Analizuj treść pytania i odpowiedzi razem ze zdjęciem lub filmem (dla filmu w siatce 2x2 czytaj 4 klatki chronologicznie: góra-lewo → góra-prawo → dół-lewo → dół-prawo).
2. Pole "tags": podaj 3–8 PRECYZYJNYCH tagów po polsku, MAŁYMI LITERAMI, w FORMIE PODSTAWOWEJ (mianownik l.poj. lub bezokolicznik). Lepiej podać 4 trafne tagi niż 10 z szumem z tła!
   Preferuj poniższe nazwy kanoniczne, gdy są ISTOTNE dla pytania:
- ${CANONICAL_TAGS_GUIDE}
   SUROWE REGUŁY ANTY-SZUMOWE:
   - "policjant": TYLKO gdy w sytuacji uczestniczy policjant (dla pracownika robót drogowych lub osoby z tarczą STOP przy szkole użyj "kierowanie ruchem" i "sygnały ręczne", NIE dodawaj "policjant").
   - "tramwaj": TYLKO gdy tramwaj, przystanek tramwajowy lub przejazd tramwajowy ma znaczenie dla pytania — NIGDY dla pustych torów w tle ani tramwaju jadącego gdzieś w oddali przy pytaniu o linię poziomą czy ciężarówkę.
   - "autostrada": TYLKO gdy pytanie dotyczy autostrady, drogi ekspresowej, pasa awaryjnego lub bramek (NIE dla każdej zwykłej drogi dwupasmowej).
   - "przejście dla pieszych": TYLKO gdy pytanie dotyczy pieszych lub zachowania przed przejściem (NIE tylko dlatego, że na skrzyżowaniu z policjantem namalowano pasy).
   - "rowerzysta" / "autobus" / "ciężarówka" / "karetka": TYLKO gdy dany pojazd odgrywa rolę w sytuacji z pytania (NIE gdy jedzie przypadkowo w tle).
3. Pole "signs": wymień wyłącznie znaki, sygnalizatory lub znaki poziome istotne dla odpowiedzi (np. "B-20", "STOP", "A-7", "D-6", "S-2", "P-13"). Nie zgaduj kodów znaków i nie wypisuj nieistotnych znaków z dalekiego tła.
4. Pole "summary": 1–2 krótkie zdania po polsku opisujące wyłącznie sedno sytuacji (NIE wspominaj o przypadkowym tramwaju, torach ani autach w tle, jeśli nie mają znaczenia dla odpowiedzi!).
5. Zwróć obiekt JSON z tablicą "items" zawierającą dokładnie po jednym wpisie dla każdego pytania (zachowaj dokładne "id").`,
    },
  ];

  for (const { question, media } of batchWithMedia) {
    const choicesText = Object.entries(question.choices || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(" | ");

    parts.push({
      text: [
        `\n=== PYTANIE ID: ${question.id} ===`,
        `Dział: ${question.section} (${question.points} pkt)`,
        `Treść: ${question.text}`,
        `Odpowiedzi: ${choicesText} (poprawna: ${question.answer})`,
        `Załącznik: ${media.note}`,
      ].join("\n"),
    });

    if (media.buffer && media.mimeType) {
      parts.push({
        inline_data: {
          mime_type: media.mimeType,
          data: media.buffer.toString("base64"),
        },
      });
    }
  }

  return parts;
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

async function callGeminiBatch(apiKey, model, batchWithMedia) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const generationConfig = {
    temperature: 0.1,
    maxOutputTokens: 4096,
    responseMimeType: "application/json",
    responseSchema: RESPONSE_SCHEMA,
  };

  // Disable thinking tokens on Gemini 2.5 Flash models to keep extraction fast and cheap
  if (/^gemini-2\.5-flash/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const body = {
    contents: [{ role: "user", parts: buildBatchParts(batchWithMedia) }],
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

async function buildNextBatch(targetQuestions, startIdx, maxBatchSize, mediaCtx) {
  const batch = [];
  let totalBytes = 0;
  let idx = startIdx;

  while (idx < targetQuestions.length && batch.length < maxBatchSize) {
    const question = targetQuestions[idx];
    const media = await loadMediaPayload(question, mediaCtx);
    const itemBytes = media.buffer ? media.buffer.length : 0;
    const isRawVideo = media.kind === "video-raw";

    if (batch.length > 0 && totalBytes + itemBytes > MAX_INLINE_BYTES_PER_BATCH) {
      break;
    }

    batch.push({ question, media });
    totalBytes += itemBytes;
    idx++;

    // Cap raw-video requests to 1 video per request to stay fast and safe on token/payload limits
    if (isRawVideo) break;
  }

  return { batch, nextIdx: idx, totalBytes };
}

function printStats(catalog, store) {
  const total = catalog.questions.length;
  const doneIds = Object.keys(store.items).filter((id) =>
    catalog.questions.some((q) => q.id === id)
  );
  const tagCounts = new Map();
  let withSigns = 0;

  for (const id of doneIds) {
    const entry = store.items[id];
    for (const tag of entry.tags || []) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
    if (Array.isArray(entry.signs) && entry.signs.length > 0) {
      withSigns++;
    }
  }

  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);

  console.log(`Katalog: ${catalog.version} (${total} pytań)`);
  console.log(
    `Pokrycie: ${doneIds.length} / ${total} (${((doneIds.length / Math.max(1, total)) * 100).toFixed(1)}%)`
  );
  console.log(`Pytania z rozpoznanymi znakami: ${withSigns}`);
  console.log(`Unikalne tagi: ${tagCounts.size}`);
  if (topTags.length > 0) {
    console.log("\nTop 30 tagów:");
    for (const [tag, count] of topTags) {
      console.log(`  ${String(count).padStart(4)}  ${tag}`);
    }
  }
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

  const catalog = JSON.parse(fs.readFileSync(QUESTIONS_PATH, "utf8"));
  const allQuestions = catalog.questions || [];
  const questionOrder = allQuestions.map((q) => q.id);
  const store = loadOutputStore(opts.output, catalog.version, opts.model);

  if (opts.stats) {
    printStats(catalog, store);
    return;
  }

  const hasFfmpeg = hasCommand("ffmpeg");
  const hasFfprobe = hasCommand("ffprobe");

  if (opts.videoMode === "frames" && !hasFfmpeg) {
    throw new Error(
      "Wybrano --video-mode=frames, ale nie znaleziono ffmpeg w PATH. Zainstaluj ffmpeg lub użyj --video-mode=raw."
    );
  }

  const useFfmpegFrames =
    opts.videoMode === "frames" || (opts.videoMode === "auto" && hasFfmpeg);

  let targetQuestions = allQuestions;
  if (opts.ids) {
    targetQuestions = targetQuestions.filter((q) => opts.ids.has(q.id));
  }
  if (!opts.force) {
    targetQuestions = targetQuestions.filter((q) => !store.items[q.id]);
  }
  if (opts.limit !== null) {
    targetQuestions = targetQuestions.slice(0, opts.limit);
  }

  // Count media availability
  let localFound = 0;
  let missingLocal = 0;
  let noMedia = 0;
  for (const q of targetQuestions) {
    if (!q.media) {
      noMedia++;
    } else if (resolveLocalMediaFile(opts.mediaDir, q.media)) {
      localFound++;
    } else {
      missingLocal++;
    }
  }

  const alreadyDone = Object.keys(store.items).length;
  console.log("=== Ekstrakcja metadanych wyszukiwania (Gemini) ===");
  console.log(`Model:          ${opts.model}`);
  console.log(`Plik wynikowy:  ${opts.output} (już zapisane: ${alreadyDone}/${allQuestions.length})`);
  console.log(`Do przetworz.:  ${targetQuestions.length} pytań`);
  console.log(
    `Tryb wideo:     ${
      useFfmpegFrames
        ? `klatki 2x2 przez ffmpeg${hasFfprobe ? " + ffprobe" : ""}`
        : "surowe MP4 (brak ffmpeg — zainstaluj ffmpeg, aby przyspieszyć i zmniejszyć zużycie tokenów)"
    }`
  );
  console.log(
    `Media lokalne:  znaleziono ${localFound}, brak lokalnie ${missingLocal}, bez mediów ${noMedia} (katalog: ${opts.mediaDir})`
  );
  if (missingLocal > 0 && opts.mediaBaseUrl) {
    console.log(`Fallback URL:   ${opts.mediaBaseUrl}`);
  } else if (missingLocal > 0) {
    console.warn(
      `UWAGA: ${missingLocal} plików mediów nie znaleziono w "${opts.mediaDir}". Ustaw --media-dir=... lub --media-base-url=https://...`
    );
  }

  if (targetQuestions.length === 0) {
    console.log("\nWszystkie wybrane pytania są już przetworzone. Użyj --force lub --stats.");
    return;
  }

  const estimatedBatches = useFfmpegFrames
    ? Math.ceil(targetQuestions.length / opts.batchSize)
    : targetQuestions.filter((q) => q.media?.endsWith(".mp4")).length +
      Math.ceil(
        targetQuestions.filter((q) => !q.media?.endsWith(".mp4")).length / opts.batchSize
      );

  console.log(
    `Plan:           ~${estimatedBatches} zapytań API (batch=${opts.batchSize}, odstęp=${opts.delayMs} ms)`
  );

  if (opts.dryRun) {
    console.log("\n[DRY RUN] Zakończono bez wywołań API.");
    return;
  }

  if (missingLocal > 0 && !opts.mediaBaseUrl && !opts.allowMissingMedia) {
    throw new Error(
      `Brakuje ${missingLocal} plików mediów w katalogu "${opts.mediaDir}". ` +
        `Wskaż poprawny katalog przez --media-dir=..., podaj --media-base-url=https://... ` +
        `albo użyj --allow-missing-media (tylko analiza tekstu).`
    );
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

  const mediaCtx = {
    mediaDir: opts.mediaDir,
    mediaBaseUrl: opts.mediaBaseUrl,
    useFfmpegFrames,
    hasFfprobe,
    mediaCache: new Map(),
  };

  let cursor = 0;
  let batchNum = 0;
  let savedThisRun = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const startedAt = Date.now();

  while (cursor < targetQuestions.length && !stopRequested) {
    const { batch, nextIdx, totalBytes } = await buildNextBatch(
      targetQuestions,
      cursor,
      opts.batchSize,
      mediaCtx
    );
    const batchIds = batch.map((b) => b.question.id);
    batchNum++;

    const payloadKb = (totalBytes / 1024).toFixed(0);
    process.stdout.write(
      `[Paczka ${batchNum}] Pytania #${batchIds.join(", #")} (${batch.length} szt., media ${payloadKb} KB)... `
    );

    try {
      const { items, usage } = await callGeminiBatch(apiKey, opts.model, batch);
      const validIds = new Set(batchIds);
      let matched = 0;

      for (const item of items) {
        const id = String(item.id || "").trim().replace(/^#/, "");
        if (!validIds.has(id)) continue;

        store.items[id] = {
          tags: normalizeStringList(item.tags, { lowercase: true, maxItems: 14 }),
          signs: normalizeStringList(item.signs, { lowercase: false, maxItems: 10 }),
          summary: String(item.summary || "").trim().replace(/\s+/g, " "),
        };
        matched++;
      }

      store.model = opts.model;
      saveOutputStore(opts.output, store, questionOrder);
      savedThisRun += matched;

      if (usage) {
        totalInputTokens += usage.promptTokenCount || 0;
        totalOutputTokens += usage.candidatesTokenCount || 0;
      }

      const elapsedSec = Math.max(1, (Date.now() - startedAt) / 1000);
      const doneTotal = Object.keys(store.items).length;
      const missingInBatch = batchIds.filter((id) => !store.items[id]);

      console.log(
        `OK (${matched}/${batch.length}) | łącznie ${doneTotal}/${allQuestions.length} | ${(
          savedThisRun /
          (elapsedSec / 60)
        ).toFixed(1)} pyt./min`
      );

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
          `Postęp został zapisany (${Object.keys(store.items).length}/${allQuestions.length} pytań). Uruchom skrypt ponownie później — wznowi od miejsca przerwania.`
        );
        process.exit(2);
      }
      if (err.fatal) {
        console.error(`\n${err.message}`);
        process.exit(1);
      }
      console.error(`  Pomijam paczkę po błędzie: ${err.message}`);
    }

    cursor = nextIdx;

    if (cursor < targetQuestions.length && !stopRequested && opts.delayMs > 0) {
      await sleep(opts.delayMs);
    }
  }

  console.log("\n=== Podsumowanie ===");
  console.log(`Zapisano w tej sesji: ${savedThisRun}`);
  console.log(`Łącznie w pliku:      ${Object.keys(store.items).length} / ${allQuestions.length}`);
  if (totalInputTokens > 0 || totalOutputTokens > 0) {
    console.log(
      `Zużyte tokeny:        wejściowe ${totalInputTokens.toLocaleString("pl-PL")}, wyjściowe ${totalOutputTokens.toLocaleString("pl-PL")}`
    );
  }
}

main().catch((err) => {
  console.error(`Błąd: ${err.message}`);
  process.exit(1);
});
