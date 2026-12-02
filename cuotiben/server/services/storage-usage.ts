import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

export interface StorageUsage {
  files: number;
  bytes: number;
}

export async function getStorageUsage(uploadDir: string, userId: string): Promise<StorageUsage> {
  let files = 0;
  let bytes = 0;

  async function walk(dir: string) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const info = await stat(full);
        files += 1;
        bytes += info.size;
      }
    }
  }

  await walk(join(uploadDir, "u", userId));
  return { files, bytes };
}
