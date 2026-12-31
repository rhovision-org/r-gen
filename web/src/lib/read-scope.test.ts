import { describe, expect, it, vi } from "vitest";
import { captureReadScope, checkedRead, readScopeKey, type ReadScopeSource } from "./read-scope";

const fixture = (): ReadScopeSource => ({
  client: {}, node: "http://127.0.0.1:40403",
  readiness: { state: "ready", networkId: "fixture", shard: "/root", genesis: "ab".repeat(32), root: "rho:id:root" },
});

describe("read observation scope", () => {
  it("isolates a replaced client even if its URL and chain identity are identical", () => {
    const first = fixture();
    const second = { ...first, client: {} };
    expect(readScopeKey(captureReadScope(first))).toEqual(readScopeKey(captureReadScope(first)));
    expect(readScopeKey(captureReadScope(first))).not.toEqual(readScopeKey(captureReadScope(second)));
  });

  it("does not start a queued read after readiness, client, shard or genesis changes", async () => {
    const original = fixture();
    const captured = captureReadScope(original);
    const work = vi.fn(async () => "approved");
    for (const current of [
      { ...original, client: {} },
      { ...original, readiness: { ...original.readiness, state: "checking" } },
      { ...original, readiness: { ...original.readiness, shard: "/other" } },
      { ...original, readiness: { ...original.readiness, genesis: "cd".repeat(32) } },
    ]) {
      await expect(checkedRead(captured, () => current, work)).rejects.toMatchObject({ name: "AbortError" });
    }
    expect(work).not.toHaveBeenCalled();
  });

  it("discards an old in-flight result rather than attributing it to the new client", async () => {
    let current = fixture();
    const captured = captureReadScope(current);
    await expect(checkedRead(captured, () => current, async () => {
      current = { ...current, client: {} };
      return "approved";
    })).rejects.toMatchObject({ name: "AbortError" });
    await expect(checkedRead(captureReadScope(current), () => current, async () => "approved")).resolves.toBe("approved");
  });
});
