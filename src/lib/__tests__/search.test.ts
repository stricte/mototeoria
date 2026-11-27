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
    text: "Jak powinieneś się zachować widząc pojazd na sygnałach świetlnych?",
    section: "specjalistyczny",
    points: 3,
    choices: { A: "Ustąpić pierwszeństwa", B: "Przyspieszyć", C: "Zatrąbić" },
    answer: "A",
    sourceMedia: "ambulance.jpg",
    media: "media/2222222222222222.jpg",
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
    tags: ["pojazd uprzywilejowany", "pierwszeństwo", "skrzyżowanie"],
    signs: ["B-20"],
    summary: "Na skrzyżowanie wjeżdża pojazd uprzywilejowany z włączonymi światłami błyskowymi.",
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
    expect(stemPolishToken("tramwajowy")).toBe("tramwaj");

    expect(stemPolishToken("pieszy")).toBe("piesz");
    expect(stemPolishToken("pieszych")).toBe("piesz");
    expect(stemPolishToken("piesi")).toBe("piesz");

    expect(stemPolishToken("dziecko")).toBe("dzieck");
    expect(stemPolishToken("dzieci")).toBe("dzieck");
  });

  it("finds visual-only police questions via base form, inflections, synonyms, and ranks direct matches first", () => {
    const base = searchQuestions(SAMPLE_QUESTIONS, "policjant", index);
    expect(base.map((m) => m.question.id)).toEqual(["201", "109"]);
    // Direct "policjant" tag (#201) outranks synonym "kierowanie ruchem" (#109)
    expect(base[0].score).toBeGreaterThan(base[1].score);
    expect(base[0].matchedViaMeta).toBe(true);

    // Inflected Polish forms
    expect(searchQuestions(SAMPLE_QUESTIONS, "policjantem", index)[0]?.question.id).toBe("201");
    expect(searchQuestions(SAMPLE_QUESTIONS, "policjanci", index)[0]?.question.id).toBe("201");
    expect(searchQuestions(SAMPLE_QUESTIONS, "policja", index)[0]?.question.id).toBe("201");

    // Prefix typing while user is still typing
    expect(searchQuestions(SAMPLE_QUESTIONS, "policj", index)[0]?.question.id).toBe("201");
  });

  it("matches visual-only tram questions even when question text is generic", () => {
    const results = searchQuestions(SAMPLE_QUESTIONS, "tramwajem", index);
    expect(results.map((m) => m.question.id)).toEqual(["99"]);
  });

  it("matches road sign codes with or without hyphen and case-insensitively", () => {
    expect(searchQuestions(SAMPLE_QUESTIONS, "S-2", index).map((m) => m.question.id)).toContain(
      "475"
    );
    expect(searchQuestions(SAMPLE_QUESTIONS, "s2", index).map((m) => m.question.id)).toContain(
      "475"
    );
    expect(searchQuestions(SAMPLE_QUESTIONS, "B-20", index)[0]?.question.id).toBe("800");
    expect(searchQuestions(SAMPLE_QUESTIONS, "b20", index)[0]?.question.id).toBe("800");
    expect(searchQuestions(SAMPLE_QUESTIONS, "d17", index)[0]?.question.id).toBe("99");
  });

  it("expands domain synonyms like karetka -> pojazd uprzywilejowany and zebra -> przejście dla pieszych", () => {
    const ambulance = searchQuestions(SAMPLE_QUESTIONS, "karetka", index);
    expect(ambulance.map((m) => m.question.id)).toEqual(["800"]);

    const zebra = searchQuestions(SAMPLE_QUESTIONS, "zebra", index);
    expect(zebra.map((m) => m.question.id)).toEqual(expect.arrayContaining(["109", "475"]));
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
    const tramTopic = topics.find((t) => t.query === "tramwaj");
    expect(policeTopic?.count).toBe(2);
    expect(tramTopic?.count).toBe(1);
  });
});
