import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JournalEntry } from "./types";

const stored = vi.hoisted(() => new Map<string, JournalEntry>());

vi.mock("./db", () => ({
  addJournal: vi.fn(async (entry: JournalEntry) => {
    stored.set(entry.id, entry);
  }),
  listJournal: vi.fn(async () => Array.from(stored.values())),
}));

import { begin, list, mark, record } from "./journal";

beforeEach(() => {
  stored.clear();
  vi.clearAllMocks();
});

describe("journal", () => {
  it("records an intent as unknown before any submission", async () => {
    const id = await begin("claim", "claim validated", "rho:id:claim");
    const entries = await list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id,
      kind: "claim",
      summary: "claim validated",
      uri: "rho:id:claim",
      status: "unknown",
    });
  });

  it("gives every intent a distinct stable id", async () => {
    const first = await begin("claim", "one");
    const second = await begin("claim", "two");
    expect(first).not.toBe(second);
    expect((await list()).map((entry) => entry.id).sort()).toEqual(
      [first, second].sort(),
    );
  });

  it("updates the same row with the deploy outcome and the discovered URI", async () => {
    const id = await begin("claim", "claim created");
    await mark(id, {
      status: "finalized",
      deployId: "00",
      blockNumber: 9,
      uri: "rho:id:new",
    });
    const [entry] = await list();
    expect(entry).toMatchObject({
      id,
      status: "finalized",
      deployId: "00",
      blockNumber: 9,
      uri: "rho:id:new",
    });
  });

  it("keeps an unresolved deploy as unknown with its deploy id", async () => {
    const id = await begin("claim", "claim created");
    await mark(id, { status: "unknown", deployId: "aa" });
    expect((await list())[0]).toMatchObject({
      status: "unknown",
      deployId: "aa",
    });
  });

  it("ignores a mark for an id it does not have", async () => {
    await expect(mark("missing", { status: "failed" })).resolves.toBeUndefined();
    expect(await list()).toEqual([]);
  });

  it("uses a supplied id when one is given", async () => {
    const id = await record({ id: "fixed", kind: "claim", status: "unknown", summary: "x" });
    expect(id).toBe("fixed");
    expect((await list())[0]?.id).toBe("fixed");
  });
});
