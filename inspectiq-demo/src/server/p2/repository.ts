import "server-only";
import { P2Repository } from "@/server/p2/repository-core";
import { createJsonFileCollectionStore, defaultP2DataDir } from "@/server/p2/store/json-file-store";

export { P2InputError, P2Repository } from "@/server/p2/repository-core";
export type { P2KnownInspector, P2SourceSummary } from "@/server/p2/repository-core";

/**
 * The app's single P2 repository. Kept on globalThis so every route handler
 * and page in the process shares one instance — and therefore one write
 * queue — even where Next.js bundles modules separately per route.
 */
const globalKey = Symbol.for("inspectiq.p2.repository");
type GlobalWithRepository = typeof globalThis & { [globalKey]?: P2Repository };

export function getP2Repository(): P2Repository {
  const g = globalThis as GlobalWithRepository;
  g[globalKey] ??= new P2Repository(createJsonFileCollectionStore(defaultP2DataDir()));
  return g[globalKey];
}
