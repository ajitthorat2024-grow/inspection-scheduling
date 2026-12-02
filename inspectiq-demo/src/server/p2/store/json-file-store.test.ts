/** @jest-environment node */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createJsonFileCollectionStore, renameWithRetry } from "@/server/p2/store/json-file-store";

describe("renameWithRetry", () => {
  const locked = () => Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });

  it("retries while the target is briefly locked (Windows EPERM) and then succeeds", async () => {
    let calls = 0;
    await renameWithRetry("a", "b", async () => {
      calls += 1;
      if (calls < 3) throw locked();
    }, async () => undefined);
    expect(calls).toBe(3);
  });

  it("gives up after repeated locks and does not retry other errors", async () => {
    let calls = 0;
    await expect(renameWithRetry("a", "b", async () => { calls += 1; throw locked(); }, async () => undefined)).rejects.toThrow(/EPERM/);
    expect(calls).toBe(8);
    calls = 0;
    const enoent = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    await expect(renameWithRetry("a", "b", async () => { calls += 1; throw enoent; }, async () => undefined)).rejects.toThrow(/ENOENT/);
    expect(calls).toBe(1);
  });
});

describe("createJsonFileCollectionStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "p2-store-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns null for a collection that was never written", async () => {
    const store = createJsonFileCollectionStore(dir);
    expect(await store.read("p2_schedule_proposals")).toBeNull();
  });

  it("round-trips a collection and leaves no temp files behind", async () => {
    const store = createJsonFileCollectionStore(path.join(dir, "nested"));
    const absence = {
      id: "a1",
      inspectorId: "ABC",
      inspectorName: "Ann Bee",
      date: "2026-09-23",
      note: null,
      createdAt: "2026-09-24T09:00:00.000Z",
    };
    await store.write("p2_inspector_availability", [absence]);
    await store.write("p2_inspector_availability", [absence, { ...absence, id: "a2" }]);

    expect(await store.read("p2_inspector_availability")).toHaveLength(2);
    expect(await readdir(path.join(dir, "nested"))).toEqual(["p2_inspector_availability.json"]);
  });
});
