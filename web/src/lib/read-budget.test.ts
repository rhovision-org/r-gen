import { describe, expect, it } from "vitest";
import { createReadBudget } from "./read-budget";
import { catalogueStatus } from "./catalogue";
import { failureOf } from "./api";

function limited(seconds: number, deployId: string | null = null): string {
  return JSON.stringify({
    ok: false, code: "chain", deployId, message: "explore execution budget exhausted",
    retryAfterSeconds: seconds,
  });
}

function fixture() {
  let now = 0;
  return {
    read: createReadBudget({ now: () => now, sleep: async (ms) => { now += ms; } }),
    now: () => now,
  };
}

describe("bounded read-only explore budget", () => {
  it("serializes all fourteen catalogue reads and returns limited peers to the tail", async () => {
    const { read, now } = fixture();
    const starts: { id: number; at: number; limited: boolean }[] = [];
    const attempts = Array<number>(14).fill(0);
    let inFlight = 0;
    let peak = 0;
    const values = await Promise.all(Array.from({ length: 14 }, (_, id) => read(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      const at = now();
      await Promise.resolve();
      inFlight--;
      const attempt = (attempts[id] ?? 0) + 1;
      attempts[id] = attempt;
      const rejected = id % 3 === 0 && attempt === 1 || id === 9 && attempt === 2;
      starts.push({ id, at, limited: rejected });
      if (rejected) throw limited(1);
      return id === 9 ? "approved" : "read";
    })));
    expect(peak).toBe(1);
    expect(starts.slice(0, 14).map((row) => row.id)).toEqual(Array.from({ length: 14 }, (_, id) => id));
    for (let index = 0; index + 1 < starts.length; index++) {
      const previous = starts[index]!;
      const next = starts[index + 1]!;
      if (previous.limited) expect(next.at - previous.at).toBeGreaterThanOrEqual(1_000);
    }
    expect(values[9]).toBe("approved");
    expect(attempts[9]).toBe(3);
    expect(attempts.every((count) => count <= 4)).toBe(true);
  });

  it("honors server delay, then exponential backoff, and stops after four attempts", async () => {
    const { read, now } = fixture();
    const starts: number[] = [];
    await expect(read(async () => { starts.push(now()); throw limited(3); })).rejects.toBe(limited(3));
    expect(starts).toEqual([0, 3_000, 6_000, 10_000]);
  });

  it("never probes sooner than a long cooldown or retries a signed outcome", async () => {
    const { read } = fixture();
    let calls = 0;
    await expect(read(async () => { calls++; throw limited(60); })).rejects.toBe(limited(60));
    await expect(read(async () => { calls++; return "unexpected"; })).rejects.toBe(limited(60));
    expect(calls).toBe(1);
    const other = fixture();
    let submitted = 0;
    await expect(other.read(async () => { submitted++; throw limited(1, "already-submitted"); })).rejects.toBe(limited(1, "already-submitted"));
    expect(submitted).toBe(1);
  });

  it("does not retry an untyped transport failure or report unavailable as missing", async () => {
    const { read } = fixture();
    let calls = 0;
    await expect(read(async () => { calls++; throw new Error("offline"); })).rejects.toThrow("offline");
    expect(calls).toBe(1);
    expect(failureOf(limited(2))?.retryAfterSeconds).toBe(2);
    expect(catalogueStatus("kasset", undefined, true)).toBe("unavailable");
    expect(catalogueStatus("kasset", { status: "approved" }, true)).toBe("unavailable");
    expect(catalogueStatus("kasset", { status: "approved" }, false)).toBe("approved");
    expect(catalogueStatus("provenance", undefined, false)).toBeUndefined();
  });
});

describe("read age and cancellation", () => {
  it("bounds sustained 429 across all fourteen queued cards, not just each cooldown", async () => {
    const { read, now } = fixture();
    const starts: number[] = [];
    const results = await Promise.allSettled(Array.from({ length: 14 }, () =>
      read(async () => { starts.push(now()); throw limited(1); })));
    expect(results.every((result) => result.status === "rejected")).toBe(true);
    expect(starts.every((time) => time < 45_000)).toBe(true);
    expect(now()).toBeLessThanOrEqual(45_000);
  });

  it("discards an expired slow observation and refuses a queued peer past its deadline", async () => {
    let now = 0;
    const read = createReadBudget({ now: () => now, sleep: async (ms) => { now += ms; } });
    let queuedCalls = 0;
    const first = read(async () => { now = 46_000; return "stale"; });
    const second = read(async () => { queuedCalls++; return "unexpected"; });
    await expect(first).rejects.toThrow(/deadline expired/);
    await expect(second).rejects.toThrow(/deadline expired/);
    expect(queuedCalls).toBe(0);
  });

  it("never starts a queued read after its query is cancelled", async () => {
    const { read } = fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const first = read(async () => { await gate; return "first"; });
    const controller = new AbortController();
    let calls = 0;
    const second = read(async () => { calls++; return "unexpected"; }, controller.signal);
    controller.abort();
    release();
    await expect(first).resolves.toBe("first");
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    expect(calls).toBe(0);
  });
});
