import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { P2CollectionName, P2CollectionStore, P2Collections } from "@/server/p2/store/collections";

/**
 * One JSON file per collection (`<dir>/<collection>.json`). Writes go to a
 * temp file first and are then renamed over the target, so a crash mid-write
 * never leaves a half-written collection behind.
 *
 * No "server-only" import so the standalone import script can use it; the
 * app only reaches it through the server-only repository.
 */
export function createJsonFileCollectionStore(dir: string): P2CollectionStore {
  const fileFor = (name: P2CollectionName) => path.join(dir, `${name}.json`);

  return {
    async read<K extends P2CollectionName>(name: K): Promise<P2Collections[K] | null> {
      try {
        return JSON.parse(await readFile(fileFor(name), "utf8")) as P2Collections[K];
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },

    async write<K extends P2CollectionName>(name: K, value: P2Collections[K]): Promise<void> {
      await mkdir(dir, { recursive: true });
      const target = fileFor(name);
      const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
      await renameWithRetry(temp, target);
    },
  };
}

const TRANSIENT_LOCK_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);
const RENAME_ATTEMPTS = 8;

/**
 * On Windows, replacing a file fails with EPERM/EACCES/EBUSY while another
 * process (antivirus scan, editor, indexer) briefly holds it open. Retries
 * with a short back-off before giving up; the temp file is removed on failure.
 */
export async function renameWithRetry(
  from: string,
  to: string,
  renameFn: (from: string, to: string) => Promise<void> = rename,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await renameFn(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (!code || !TRANSIENT_LOCK_CODES.has(code) || attempt >= RENAME_ATTEMPTS) {
        await rm(from, { force: true }).catch(() => undefined);
        throw err;
      }
      await sleep(Math.min(50 * 2 ** (attempt - 1), 2000));
    }
  }
}

/** Default location, relative to the app root (the Next.js / script working directory). */
export function defaultP2DataDir(): string {
  return process.env.P2_DATA_DIR ?? path.join(process.cwd(), "data", "p2");
}
