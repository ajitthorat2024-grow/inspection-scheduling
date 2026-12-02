import type { P2CollectionName, P2CollectionStore, P2Collections } from "@/server/p2/store/collections";

/** In-memory P2CollectionStore for tests. Values are deep-copied in and out, like a real store. */
export function createMemoryCollectionStore(initial: Partial<P2Collections> = {}): P2CollectionStore {
  const data = new Map<P2CollectionName, string>(
    Object.entries(initial).map(([name, value]) => [name as P2CollectionName, JSON.stringify(value)]),
  );
  return {
    async read<K extends P2CollectionName>(name: K) {
      const raw = data.get(name);
      return raw === undefined ? null : (JSON.parse(raw) as P2Collections[K]);
    },
    async write<K extends P2CollectionName>(name: K, value: P2Collections[K]) {
      data.set(name, JSON.stringify(value));
    },
  };
}
