import { describe, expect, it } from "vitest";
import type { Question, QuestionSearchMeta } from "../../types";
import {
  buildSearchIndex,
  getSuggestedTopics,
  normalizePolish,
  searchQuestions,
  stemPolishToken,
} from "../search";

const SAMPLE_QUESTIONS: Question[] = [
  {
    id: "99",
    text: "Czy w tej sytuacji masz obowiązek zatrzymać pojazd?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "T",
    sourceMedia: "AK_D05_06_org.wmv",
    media: "media/6c42e4216527439c.mp4",
  },
  {
    id: "109",
    text: "Czy w przedstawionej sytuacji masz prawo kontynuować jazdę?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "N",
    sourceMedia: "AK_D11_43org.wmv",
    media: "media/fe418fd63ddccc1e.mp4",
  },
  {
    id: "201",
    text: "Czy w tej sytuacji wolno Ci wjechać na skrzyżowanie?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "N",
    sourceMedia: "police.mp4",
    media: "media/1111111111111111.mp4",
  },
  {
    id: "475",
    text: "Czy w tej sytuacji wolno Ci skręcić w prawo bez zatrzymania się przed sygnalizatorem?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "N",
    sourceMedia: "0118D14MM_a_org.jpg",
    media: "media/87794837232e4118.jpg",
  },
  {
    id: "800",
    text: "Jak powinieneś się zachować widząc ambulans na sygnałach świetlnych?",
    section: "specjalistyczny",
    points: 3,
    choices: { A: "Ustąpić pierwszeństwa", B: "Przyspieszyć", C: "Zatrąbić" },
    answer: "A",
    sourceMedia: "ambulance.jpg",
    media: "media/2222222222222222.jpg",
  },
  {
    id: "1133",
    text: "Czy w przedstawionej sytuacji masz obowiązek zmniejszyć prędkość, aby umożliwić kierującemu autobusem włączenie się do ruchu?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "T",
    sourceMedia: "bus.mp4",
    media: "media/3333333333333333.mp4",
  },
  {
    id: "1482",
    text: "Czy w tej sytuacji wyprzedzanie przed przejazdem kolejowym jest zabronione?",
    section: "podstawowy",
    points: 3,
    choices: { T: "Tak", N: "Nie" },
    answer: "T",
    sourceMedia: "rail.jpg",
    media: "media/4444444444444444.jpg",
  },
  {
    id: "3232",
    text: "Czy kierujący pojazdem po spożyciu alkoholu może mieć trudności w wykonywaniu czynności?",
    section: "podstawowy",
    points: 2,
    choices: { T: "Tak", N: "Nie" },
    answer: "T",
    sourceMedia: null,
    media: null,
  },
  {
    id: "3673",
    text: "Czy po udzieleniu pomocy rannym wolno Ci oddalić się przed przybyciem Policji?",
    section: "podstawowy",
    points: 1,
    choices: { T: "Tak", N: "Nie" },
    answer: "N",
    sourceMedia: "crash.jpg",
    media: "media/5555555555555555.jpg",
  },
];

const SAMPLE_META: Record<string, QuestionSearchMeta> = {
  "99": {
    tags: [
      "tramwaj",
      "przystanek",
      "pieszy",
      "pasażer",
      "zatrzymanie",
      "ustąpienie pierwszeństwa",
      "torowisko",
    ],
    signs: ["D-17", "P-14"],
    summary:
      "Zbliżamy się do przystanku tramwajowego bez wysepki, gdzie tramwaj zatrzymuje się dla pasażerów.",
  },
  "109": {
    tags: [
      "kierowanie ruchem",
      "przejście dla pieszych",
      "pieszy",
      "dziecko",
      "zatrzymanie",
      "sygnały ręczne",
    ],
    signs: ["STOP", "D-6", "T-27"],
    summary: "Osoba nadzorująca przejście dzieci wchodzi na pasy i unosi tarczę ze znakiem STOP.",
  },
  "201": {
    tags: ["policjant", "kierowanie ruchem", "skrzyżowanie", "zatrzymanie", "sygnały ręczne"],
    signs: ["S-1"],
    summary: "Policjant na skrzyżowaniu stoi przodem do kierującego z podniesioną ręką.",
  },
  "475": {
    tags: [
      "sygnalizacja świetlna",
      "strzałka warunkowa",
      "skręt w prawo",
      "przejście dla pieszych",
      "pieszy",
    ],
    signs: ["S-1", "S-2", "D-6b", "P-10"],
    summary: "Sygnalizator nadaje światło czerwone wraz z zieloną strzałką warunkową w prawo (S-2).",
  },
  "800": {
    tags: ["pojazd uprzywilejowany", "ambulans", "pierwszeństwo", "skrzyżowanie"],
    signs: ["B-20"],
    summary: "Na skrzyżowanie wjeżdża ambulans z włączonymi światłami błyskowymi.",
  },
  "1133": {
    tags: ["autobus", "włączanie się do ruchu", "obszar zabudowany", "pas ruchu"],
    signs: [],
    summary: "Kierujący mija zielony autobus przygotowujący się do ruszenia z przystanku.",
  },
  "1482": {
    tags: ["przejazd kolejowy", "wyprzedzanie", "torowisko", "zatrzymanie"],
    signs: ["G-3"],
    summary: "Dojazd do przejazdu kolejowego bez zapór przez torowisko.",
  },
  "3232": {
    tags: ["alkohol", "czas reakcji", "bezpieczeństwo ruchu drogowego"],
    signs: [],
    summary: "Pytanie teoretyczne o wpływ alkoholu na kierującego i stopień koncentracji.",
  },
  "3673": {
    tags: ["wypadek", "kolizja", "policja", "pierwsza pomoc"],
    signs: [],
    summary: "Skutek wypadku drogowego z udziałem samochodu osobowego oraz przyczepy.",
  },
};

describe("Polish keyword search engine", () => {
  const index = buildSearchIndex(SAMPLE_QUESTIONS, SAMPLE_META);

  it("normalizes Polish diacritics and stems common inflections", () => {
    expect(normalizePolish("Żółte skrzyżowanie — Łódź")).toBe("zolte skrzyzowanie — lodz");

    expect(stemPolishToken("policjant")).toBe("policjant");
    expect(stemPolishToken("policjanta")).toBe("policjant");
    expect(stemPolishToken("policjantem")).toBe("policjant");
    expect(stemPolishToken("policjantowi")).toBe("policjant");
    expect(stemPolishToken("policjanci")).toBe("policjant");

    expect(stemPolishToken("tramwaj")).toBe("tramwaj");
    expect(stemPolishToken("tramwajem")).toBe("tramwaj");
    expect(stemPolishToken("tramwajowy")).toBe("tramwajow");
    expect(stemPolishToken("tramwajowym")).toBe("tramwajow");

    expect(stemPolishToken("pieszy")).toBe("piesz");
    expect(stemPolishToken("pieszych")).toBe("piesz");
    expect(stemPolishToken("piesi")).toBe("piesz");

    expect(stemPolishToken("dziecko")).toBe("dzieck");
    expect(stemPolishToken("dzieci")).toBe("dzieck");

    // "kierowanie" must not collapse onto "kierowca"
    expect(stemPolishToken("kierowanie")).toBe("kierowan");
    expect(stemPolishToken("kierowca")).toBe("kierowc");
  });

  it("finds visual-only police questions via base form and inflections without false positives", () => {
    const base = searchQuestions(SAMPLE_QUESTIONS, "policjant", index);
    expect(base.map((m) => m.question.id)).toEqual(["201"]);
    expect(base[0].matchedViaMeta).toBe(true);

    // Inflected Polish forms & prefix typing
    expect(searchQuestions(SAMPLE_QUESTIONS, "policjantem", index).map((m) => m.question.id)).toEqual(
      ["201"]
    );
    expect(searchQuestions(SAMPLE_QUESTIONS, "policjanci", index).map((m) => m.question.id)).toEqual(
      ["201"]
    );
    expect(searchQuestions(SAMPLE_QUESTIONS, "policj", index).map((m) => m.question.id)).toEqual(
      expect.arrayContaining(["201", "3673"])
    );

    // Regression: separate "kierujący" + "ruchu" (#1133, #3232) must NEVER match "policjant" or "kierowanie ruchem"
    const trafficControl = searchQuestions(SAMPLE_QUESTIONS, "kierowanie ruchem", index);
    expect(trafficControl.map((m) => m.question.id)).toEqual(expect.arrayContaining(["201", "109"]));
    expect(trafficControl.map((m) => m.question.id)).not.toContain("1133");
    expect(trafficControl.map((m) => m.question.id)).not.toContain("3232");
  });

  it("matches visual-only tram questions without pulling in railway crossings or background 'torowisko tramwajowe'", () => {
    const results = searchQuestions(SAMPLE_QUESTIONS, "tramwajem", index);
    expect(results.map((m) => m.question.id)).toEqual(["99"]);
    expect(results.map((m) => m.question.id)).not.toContain("1482");

    // Regression: a lane-change question whose summary only mentions background "torowiska tramwajowego" must NOT match "tramwaj"
    const bgTrackQuestion: Question = {
      id: "1634",
      text: "Czy w tej sytuacji postąpiłeś właściwie, zmieniając pas ruchu?",
      section: "podstawowy",
      points: 2,
      choices: { T: "Tak", N: "Nie" },
      answer: "T",
      sourceMedia: null,
      media: null,
    };
    const bgIndex = buildSearchIndex([bgTrackQuestion], {
      "1634": {
        tags: ["pas ruchu", "zmiana pasa ruchu", "torowisko"],
        signs: [],
        summary: "Kierowca zmienia pas ruchu na jezdni biegnącej równolegle do torowiska tramwajowego.",
      },
    });
    expect(searchQuestions([bgTrackQuestion], "tramwaj", bgIndex)).toEqual([]);
  });

  it("matches road sign codes with or without hyphen and avoids short prefix false positives like stop -> stopień", () => {
    expect(searchQuestions(SAMPLE_QUESTIONS, "S-2", index).map((m) => m.question.id)).toContain(
      "475"
    );
    expect(searchQuestions(SAMPLE_QUESTIONS, "s2", index).map((m) => m.question.id)).toContain(
      "475"
    );
    expect(searchQuestions(SAMPLE_QUESTIONS, "B-20", index)[0]?.question.id).toBe("800");
    expect(searchQuestions(SAMPLE_QUESTIONS, "b20", index)[0]?.question.id).toBe("800");
    expect(searchQuestions(SAMPLE_QUESTIONS, "d17", index)[0]?.question.id).toBe("99");

    // "stop" must match STOP / B-20 (#109, #800), NOT "stopień" (#3232)
    const stopMatches = searchQuestions(SAMPLE_QUESTIONS, "stop", index).map((m) => m.question.id);
    expect(stopMatches).toEqual(expect.arrayContaining(["109", "800"]));
    expect(stopMatches).not.toContain("3232");
  });

  it("expands domain synonyms accurately without broad false positives", () => {
    const ambulance = searchQuestions(SAMPLE_QUESTIONS, "karetka", index);
    expect(ambulance.map((m) => m.question.id)).toEqual(["800"]);

    // "zebra" matches przejście dla pieszych (#109, #475), NOT "pas ruchu" (#1133)
    const zebra = searchQuestions(SAMPLE_QUESTIONS, "zebra", index).map((m) => m.question.id);
    expect(zebra).toEqual(expect.arrayContaining(["109", "475"]));
    expect(zebra).not.toContain("1133");
  });

  it("tolerates single typos on longer keywords", () => {
    expect(searchQuestions(SAMPLE_QUESTIONS, "tramwja", index)[0]?.question.id).toBe("99");
    expect(searchQuestions(SAMPLE_QUESTIONS, "policjnat", index)[0]?.question.id).toBe("201");
  });

  it("matches multi-word queries with AND semantics and question IDs", () => {
    const multi = searchQuestions(SAMPLE_QUESTIONS, "strzalka prawo", index);
    expect(multi.map((m) => m.question.id)).toEqual(["475"]);

    const byId = searchQuestions(SAMPLE_QUESTIONS, "#475", index);
    expect(byId[0]?.question.id).toBe("475");
  });

  it("computes suggested topics with live counts", () => {
    const topics = getSuggestedTopics(SAMPLE_QUESTIONS, index);
    const policeTopic = topics.find((t) => t.query === "policjant");
    const trafficControlTopic = topics.find((t) => t.query === "kierowanie ruchem");
    const tramTopic = topics.find((t) => t.query === "tramwaj");
    expect(policeTopic?.count).toBe(1);
    expect(trafficControlTopic?.count).toBe(2);
    expect(tramTopic?.count).toBe(1);
  });
});
