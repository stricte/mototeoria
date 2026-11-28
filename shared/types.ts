export type QuestionSection = "podstawowy" | "specjalistyczny";

export interface Question {
  id: string;
  text: string;
  section: QuestionSection;
  points: number;
  choices: Record<string, string>;
  answer: string;
  sourceMedia: string | null;
  media: string | null;
  mediaSource?: string;
}

export interface QuestionCatalog {
  version: string;
  category: string;
  questions: Question[];
}

export interface QuestionSearchMeta {
  tags: string[];
  signs: string[];
  summary: string;
}

export interface SearchMetaCatalog {
  schemaVersion: number;
  catalogVersion: string;
  model?: string;
  updatedAt?: string;
  items: Record<string, QuestionSearchMeta>;
}

export type FilterMode =
  | "all"
  | "unanswered"
  | "podstawowy"
  | "specjalistyczny"
  | "review"
  | "explanation";

export interface QuestionProgress {
  questionId: string;
  lastAnswer: string | null;
  isCorrect: boolean | null;
  answeredAt: number | null;
  firstAnsweredAt: number | null;
  attempts: number;
  wrongCount: number;
  needsReview: boolean;
  needsExplanation: boolean;
  updatedAt: number;
}

export interface SessionState {
  key: "session";
  activeFilter: FilterMode;
  currentQuestionId: string | null;
  lastByFilter: Partial<Record<FilterMode, string>>;
  searchQuery?: string;
  searchQuestionId?: string | null;
  updatedAt: number;
}

export interface ProgressExportV1 {
  schemaVersion: 1;
  exportedAt: number;
  catalogVersion: string;
  session: Omit<SessionState, "key">;
  progress: QuestionProgress[];
}

export interface CatalogStats {
  total: number;
  answered: number;
  correct: number;
  reviewCount: number;
  explanationCount: number;
  basicTotal: number;
  basicAnswered: number;
  specialistTotal: number;
  specialistAnswered: number;
}
