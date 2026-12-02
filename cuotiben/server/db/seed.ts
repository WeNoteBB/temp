import { eq } from "drizzle-orm";
import type { Db } from "./client";
import { invites, subjects, tags } from "./schema";

const PRESET_TAGS: Array<[string, string, string[]]> = [
  [
    "grade",
    "年级",
    [
      "小学一年级",
      "小学二年级",
      "小学三年级",
      "小学四年级",
      "小学五年级",
      "小学六年级",
      "初一",
      "初二",
      "初三"
    ]
  ],
  ["type", "题型", ["选择题", "填空题", "阅读理解", "计算题", "作文", "完形填空"]],
  ["error_reason", "错因", ["粗心", "概念不清", "计算错误", "审题错误", "不会做"]],
  ["difficulty", "难度", ["易", "中", "难"]],
  ["source", "来源", ["教材", "试卷", "作业"]]
];

export function seed(db: Db, devInviteCode = "FAMILY") {
  const now = Date.now();
  const subjectRows = [
    { code: "chinese" as const, name: "语文", sort: 1 },
    { code: "math" as const, name: "数学", sort: 2 },
    { code: "english" as const, name: "英语", sort: 3 }
  ];
  for (const s of subjectRows) {
    db.insert(subjects).values(s).onConflictDoNothing().run();
  }
  for (const [dimension, prefix, names] of PRESET_TAGS) {
    names.forEach((name, i) => {
      db.insert(tags)
        .values({
          id: `preset:${dimension}:${i + 1}`,
          userId: null,
          dimension: dimension as "grade" | "unit" | "type" | "error_reason" | "difficulty" | "source",
          name: `${prefix}·${name}`,
          sort: i
        })
        .onConflictDoNothing()
        .run();
    });
  }
  const existing = db.select().from(invites).where(eq(invites.code, devInviteCode)).get();
  if (!existing) {
    db.insert(invites).values({ code: devInviteCode, note: "开发用家庭码", createdAt: now }).run();
  }
}
