import { rm } from "node:fs/promises";

export default async function globalSetup() {
  await Promise.all([
    rm("data/e2e.db", { force: true }),
    rm("data/e2e.db-shm", { force: true }),
    rm("data/e2e.db-wal", { force: true }),
    rm("data/e2e-uploads", { recursive: true, force: true })
  ]);
}
