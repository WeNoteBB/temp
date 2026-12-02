import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import type { Db } from "./client";
import {
  appMeta,
  curriculumEditions,
  curriculumNodes,
  curriculumVolumes
} from "./schema";
import type { SubjectCode } from "../../shared/types";

const CURRICULUM_VERSION = "2026-11-30-v1";

interface RawSection {
  title: string;
}

interface RawLesson {
  title: string;
  sections?: RawSection[];
}

interface RawUnit {
  title: string;
  lessons: RawLesson[];
}

interface RawBook {
  stage: "primary" | "junior";
  subject: SubjectCode;
  edition: string;
  grade: number;
  volume: "上册" | "下册" | "全一册";
  title: string;
  units: RawUnit[];
  source?: string;
}

interface CurriculumFile {
  books: RawBook[];
}

const EDITION_CODE: Record<string, string> = {
  统编版: "unified",
  人教版: "pep",
  "人教版 PEP（三年级起点）": "pep",
  北师大版: "bsd",
  "北师大版（2024修订·印前样本）": "bsd-2024",
  "外研社版（孙有中）": "fltrp",
  苏教版: "sj"
};

const EDITION_NAME: Record<string, string> = {
  统编版: "统编版",
  人教版: "人教版",
  "人教版 PEP（三年级起点）": "人教PEP",
  北师大版: "北师大版",
  "北师大版（2024修订·印前样本）": "北师大版（2024）",
  "外研社版（孙有中）": "外研版",
  苏教版: "苏教版"
};

const PUBLISHER: Record<string, string> = {
  统编版: "人民教育出版社",
  人教版: "人民教育出版社",
  "人教版 PEP（三年级起点）": "人民教育出版社",
  北师大版: "北京师范大学出版社",
  "北师大版（2024修订·印前样本）": "北京师范大学出版社",
  "外研社版（孙有中）": "外语教学与研究出版社",
  苏教版: "江苏凤凰教育出版社"
};

function volumeCode(volume: string) {
  if (volume === "上册") return "up";
  if (volume === "下册") return "down";
  return "full";
}

function volumeSort(volume: string) {
  if (volume === "全一册") return 0;
  return volume === "上册" ? 1 : 2;
}

function loadBooks(): RawBook[] {
  const raw = readFileSync(new URL("./data/curriculum.json", import.meta.url), "utf8");
  return (JSON.parse(raw) as CurriculumFile).books.filter(
    (book) => !book.edition.includes("印前样本")
  );
}

export function seedCurriculum(db: Db) {
  const current = db.select().from(appMeta).where(eq(appMeta.key, "curriculum_version")).get();
  if (current?.value === CURRICULUM_VERSION) return;

  const books = loadBooks();
  const editionOrder = new Map<string, number>();
  const volumeOrder = new Map<string, number>();
  let editions = 0;
  let volumes = 0;
  let nodes = 0;

  db.transaction((tx) => {
    for (const book of books) {
      const editionCode = EDITION_CODE[book.edition];
      if (!editionCode) continue;
      const editionId = `${book.stage}-${book.subject}-${editionCode}`;
      const editionKey = `${book.stage}|${book.subject}|${book.edition}`;
      if (!editionOrder.has(editionKey)) editionOrder.set(editionKey, editionOrder.size);

      tx.insert(curriculumEditions)
        .values({
          id: editionId,
          code: editionId,
          name: EDITION_NAME[book.edition] ?? book.edition,
          subjectCode: book.subject,
          stage: book.stage,
          publisher: PUBLISHER[book.edition] ?? null,
          source: book.source ?? "kebiao",
          sort: editionOrder.get(editionKey) ?? 0
        })
        .onConflictDoUpdate({
          target: curriculumEditions.id,
          set: {
            name: EDITION_NAME[book.edition] ?? book.edition,
            publisher: PUBLISHER[book.edition] ?? null,
            source: book.source ?? "kebiao"
          }
        })
        .run();
      editions++;

      const volumeId = `${editionId}-g${book.grade}-${volumeCode(book.volume)}`;
      const volumeKey = `${editionId}|${book.grade}|${book.volume}`;
      if (!volumeOrder.has(volumeKey)) volumeOrder.set(volumeKey, volumeOrder.size);
      tx.insert(curriculumVolumes)
        .values({
          id: volumeId,
          editionId,
          grade: book.grade,
          volume: book.volume,
          title: book.title,
          sort: volumeOrder.get(volumeKey) ?? volumeSort(book.volume)
        })
        .onConflictDoUpdate({
          target: curriculumVolumes.id,
          set: { title: book.title, grade: book.grade, volume: book.volume }
        })
        .run();
      volumes++;

      book.units.forEach((unit, unitIndex) => {
        const unitId = `${volumeId}-u${unitIndex + 1}`;
        tx.insert(curriculumNodes)
          .values({
            id: unitId,
            volumeId,
            parentId: null,
            kind: "unit",
            name: unit.title,
            sort: unitIndex
          })
          .onConflictDoUpdate({
            target: curriculumNodes.id,
            set: { name: unit.title, sort: unitIndex }
          })
          .run();
        nodes++;

        (unit.lessons ?? []).forEach((lesson, lessonIndex) => {
          const lessonId = `${unitId}-l${lessonIndex + 1}`;
          tx.insert(curriculumNodes)
            .values({
              id: lessonId,
              volumeId,
              parentId: unitId,
              kind: "lesson",
              name: lesson.title,
              sort: lessonIndex
            })
            .onConflictDoUpdate({
              target: curriculumNodes.id,
              set: { name: lesson.title, sort: lessonIndex, parentId: unitId }
            })
            .run();
          nodes++;

          (lesson.sections ?? []).forEach((section, sectionIndex) => {
            const sectionId = `${lessonId}-s${sectionIndex + 1}`;
            tx.insert(curriculumNodes)
              .values({
                id: sectionId,
                volumeId,
                parentId: lessonId,
                kind: "section",
                name: section.title,
                sort: sectionIndex
              })
              .onConflictDoUpdate({
                target: curriculumNodes.id,
                set: { name: section.title, sort: sectionIndex, parentId: lessonId }
              })
              .run();
            nodes++;
          });
        });
      });
    }

    tx.insert(appMeta)
      .values({ key: "curriculum_version", value: CURRICULUM_VERSION, updatedAt: Date.now() })
      .onConflictDoUpdate({
        target: appMeta.key,
        set: { value: CURRICULUM_VERSION, updatedAt: Date.now() }
      })
      .run();
  });

  console.log(`curriculum seeded: ${editions} editions, ${volumes} volumes, ${nodes} nodes`);
}
