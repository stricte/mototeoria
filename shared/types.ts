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

export type ExamFinishReason = "completed" | "time_expired" | "ended_early";

export interface ExamQuestionAnswer {
  questionId: string;
  section: QuestionSection;
  points: number;
  selectedChoice: string | null;
  correctAnswer: string;
  isCorrect: boolean;
  earnedPoints: number;
  timedOut: boolean;
}

export interface ExamHistoryEntry {
  id: string;
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  score: number;
  maxScore: number;
  passThreshold: number;
  passed: boolean;
  finishReason: ExamFinishReason;
  basicScore: number;
  basicMaxScore: number;
  basicCorrect: number;
  basicTotal: number;
  specialistScore: number;
  specialistMaxScore: number;
  specialistCorrect: number;
  specialistTotal: number;
  answers: ExamQuestionAnswer[];
}

export interface ProgressExportV1 {
  schemaVersion: 1;
  exportedAt: number;
  catalogVersion: string;
  session: Omit<SessionState, "key">;
  progress: QuestionProgress[];
  examHistory?: ExamHistoryEntry[];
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
