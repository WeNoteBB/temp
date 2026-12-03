export type SubjectCode = "chinese" | "math" | "english";
export type Stage = "primary" | "junior" | "senior" | "other";
export type NotebookStage = Exclude<Stage, "other">;
export type TagDimension = "grade" | "unit" | "type" | "error_reason" | "difficulty" | "source";
export type AttemptResult = "correct" | "wrong";
export type TargetType = "question" | "variant";
export type BBox = [number, number, number, number];
export type QuestionType = "choice" | "fill" | "subjective";
export type GradeSource = "manual" | "auto" | "ai";

export interface QuestionOption {
  label: string;
  textMd: string;
}

export interface AiGrade {
  result: "correct" | "wrong" | "partial";
  feedback: string;
  model?: string;
  createdAt: number;
}

export interface User {
  id: string;
  phone: string;
  role: "student" | "parent" | "admin";
}

export interface Subject {
  id: number;
  code: SubjectCode;
  name: string;
  sort: number;
}

export interface CurriculumEdition {
  id: string;
  code: string;
  name: string;
  subjectCode: SubjectCode;
  stage: NotebookStage;
  publisher: string | null;
  sort: number;
}

export interface CurriculumVolume {
  id: string;
  editionId: string;
  grade: number;
  volume: "上册" | "下册" | "全一册";
  title: string;
  sort: number;
}

export interface CurriculumNode {
  id: string;
  volumeId: string;
  parentId: string | null;
  kind: "unit" | "lesson" | "section";
  name: string;
  sort: number;
}

export interface Notebook {
  id: string;
  userId: string;
  title: string;
  subjectId: number;
  stage: Stage;
  grade: number | null;
  editionId: string | null;
  color: string;
  intro: string | null;
  sort: number;
  createdAt: number;
  updatedAt: number;
  questionCount?: number;
}

export interface NotebookChapter {
  id: string;
  notebookId: string;
  parentId: string | null;
  curriculumNodeId: string | null;
  name: string;
  sort: number;
}

export interface Tag {
  id: string;
  userId: string | null;
  dimension: TagDimension;
  name: string;
  parentId: string | null;
  color: string | null;
  sort: number;
  active: boolean;
}

export interface QuestionAsset {
  id: string;
  questionId: string;
  kind: "figure" | "table" | "page" | "thumb";
  ossKey: string;
  width: number | null;
  height: number | null;
  bbox: BBox | null;
  sort: number;
}

export interface Attempt {
  id: string;
  userId: string;
  targetType: TargetType;
  targetId: string;
  result: AttemptResult;
  durationMs: number | null;
  imageKey: string | null;
  mode: "original" | "board" | null;
  note: string | null;
  answerText: string | null;
  audioKey: string | null;
  transcript: string | null;
  gradeSource: GradeSource;
  aiFeedback: string | null;
  createdAt: number;
}

export type Mastery = "new" | "learning" | "mastered";

export interface Question {
  id: string;
  userId: string;
  subjectId: number;
  notebookId: string | null;
  chapterId: string | null;
  stemMd: string;
  stemPlain: string;
  source: string | null;
  captureId: string | null;
  pageNo: number | null;
  pageBbox: BBox | null;
  thumbKey: string | null;
  originalKey: string | null;
  answerKey: string | null;
  answerText: string | null;
  questionType: QuestionType;
  options: QuestionOption[] | null;
  blankCount: number;
  retellMd: string | null;
  summaryMd: string | null;
  retellAudioKey: string | null;
  aiGrade: AiGrade | null;
  status: "active" | "archived" | "deleted";
  createdAt: number;
  updatedAt: number;
  tags: Tag[];
  assets: QuestionAsset[];
  attemptCount: number;
  wrongCount: number;
  lastAttempt: Attempt | null;
  mastery: Mastery;
}

export interface Variant {
  id: string;
  userId: string;
  questionId: string;
  stemMd: string;
  options: Array<{ label: string; textMd: string }> | null;
  answerMd: string;
  explanationMd: string;
  difficulty: number;
  knowledgePoints: string[];
  status: "draft" | "saved" | "deleted";
  model: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface Stats {
  totalQuestions: number;
  totalAttempts: number;
  correctRate: number;
  streakDays: number;
  bySubject: Array<{
    subjectId: number;
    name: string;
    questions: number;
    attempts: number;
    correctRate: number;
  }>;
  byTag: Array<{ tagId: string; name: string; questions: number; correctRate: number }>;
  trend: Array<{ date: string; questions: number; attempts: number }>;
}

export interface PageExtraction {
  questions: Array<{
    no?: string;
    bbox: BBox;
    stemMd: string;
    options?: Array<{ label: string; textMd: string }>;
    subquestions?: Array<{ no: string; stemMd: string; bbox?: BBox }>;
    figures?: Array<{ bbox: BBox; kind: "figure" | "table" }>;
    confidence: number;
  }>;
  provider: string;
  raw: unknown;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErr {
  ok: false;
  error: { code: string; message: string };
}

export type ApiResult<T> = ApiOk<T> | ApiErr;

export type CaptureStatus = "uploaded" | "processing" | "review" | "confirmed" | "failed";

export interface CaptureQuestion {
  clientId: string;
  no?: string;
  bbox: BBox;
  stemMd: string;
  questionType?: QuestionType;
  options?: QuestionOption[];
  blankCount?: number;
  answerText?: string;
  subquestions?: Array<{ no: string; stemMd: string; bbox?: BBox }>;
  figures?: Array<{ bbox: BBox; kind: "figure" | "table" }>;
  confidence: number;
}

export interface CaptureResult {
  questions: CaptureQuestion[];
  provider: string;
  raw: unknown;
}

export interface Capture {
  id: string;
  subjectId: number;
  notebookId: string | null;
  chapterId: string | null;
  pageKey: string;
  status: CaptureStatus;
  provider: string | null;
  result: CaptureResult | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}
