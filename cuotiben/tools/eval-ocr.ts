import { readdir, readFile, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import type { SubjectCode } from "../shared/types";
import { loadConfig } from "../server/config";
import { createOcrProvider } from "../server/providers/ocr";

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function mimeOf(path: string) {
  const ext = extname(path).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

async function main() {
  const dir = process.argv[2];
  const subject = (process.argv[3] ?? "math") as SubjectCode;
  if (!dir) {
    console.error("用法：npm run eval:ocr -- <图片目录> [chinese|math|english]");
    process.exitCode = 2;
    return;
  }

  const config = loadConfig();
  const provider = createOcrProvider(config);
  const files = (await readdir(dir))
    .filter((file) => IMAGE_EXT.has(extname(file).toLowerCase()))
    .sort();
  if (files.length === 0) {
    console.error("目录里没有图片");
    process.exitCode = 2;
    return;
  }

  const results = [];
  for (const file of files) {
    const path = resolve(join(dir, file));
    const started = Date.now();
    try {
      const result = await provider.extractPage({
        image: await readFile(path),
        mimeType: mimeOf(path),
        subjectCode: subject
      });
      results.push({
        file,
        ok: true,
        ms: Date.now() - started,
        provider: result.provider,
        count: result.questions.length,
        lowConfidence: result.questions.filter((q) => q.confidence < 0.6).length,
        stems: result.questions.map((q) => q.stemMd.slice(0, 120))
      });
      console.log(`${file}: ${result.questions.length} 题 / ${Date.now() - started}ms`);
    } catch (error) {
      results.push({
        file,
        ok: false,
        ms: Date.now() - started,
        error: error instanceof Error ? error.message : String(error)
      });
      console.log(`${file}: 失败`);
    }
  }

  const out = `ocr-eval-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await writeFile(out, JSON.stringify({ generatedAt: Date.now(), subject, results }, null, 2));
  const ok = results.filter((r) => r.ok);
  const total = ok.reduce((sum, r) => sum + (r.count ?? 0), 0);
  console.log(`\n完成：${ok.length}/${results.length} 页成功，共 ${total} 题`);
  console.log(`报告：${out}`);
}

void main();
