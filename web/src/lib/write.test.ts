import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./journal", () => ({
  begin: vi.fn(),
  mark: vi.fn(),
}));

import * as journal from "./journal";
import { attempt, statusForCode } from "./write";

const begin = vi.mocked(journal.begin);
const mark = vi.mocked(journal.mark);

const receipt = {
  deployId: "00",
  finalized: true,
  blockHash: "ab",
  blockNumber: 9,
  termBytes: 42,
  status: "processedWithSuccess",
};

const accepted = (data: unknown = { uri: "rho:id:new" }) =>
  JSON.stringify({ ok: true, data, deploy: receipt });

beforeEach(() => {
  vi.clearAllMocks();
  begin.mockResolvedValue("entry-1");
  mark.mockResolvedValue(undefined);
});

describe("statusForCode", () => {
  it("keeps unresolved wire failures unknown", () => {
    expect(statusForCode("unknown")).toBe("unknown");
    expect(statusForCode("chain")).toBe("unknown");
    expect(statusForCode("decode")).toBe("unknown");
  });

  it("marks only finalised or provably pre-submission failures", () => {
    expect(statusForCode("refused")).toBe("refused");
    expect(statusForCode("deploy")).toBe("failed");
    expect(statusForCode("locked")).toBe("failed");
    expect(statusForCode("validation")).toBe("failed");
    expect(statusForCode("term")).toBe("failed");
  });
});

describe("attempt", () => {
  it("journals the intent before the write runs", async () => {
    const order: string[] = [];
    begin.mockImplementation(async () => {
      order.push("begin");
      return "entry-1";
    });
    const result = await attempt("claim", "claim created", undefined, async () => {
      order.push("write");
      return accepted();
    });
    expect(result.ok).toBe(true);
    expect(order).toEqual(["begin", "write"]);
  });

  it("marks a successful write finalized with the discovered URI", async () => {
    const result = await attempt<{ uri?: string }>(
      "claim",
      "claim created",
      undefined,
      async () => accepted(),
      (envelope) => ({ uri: envelope.data.uri }),
    );
    expect(result.ok).toBe(true);
    expect(mark).toHaveBeenCalledWith("entry-1", {
      uri: "rho:id:new",
      status: "finalized",
      deployId: "00",
      blockNumber: 9,
    });
  });

  it.each([
    ["refused", "refused"],
    ["deploy", "failed"],
    ["chain", "unknown"],
    ["decode", "unknown"],
    ["locked", "failed"],
    ["validation", "failed"],
    ["term", "failed"],
    ["something-new", "unknown"],
  ])("maps a %s failure to %s", async (code, status) => {
    const failure = JSON.stringify({
      ok: false,
      code,
      message: "failed",
      deployId: code === "validation" || code === "locked" ? null : "aa",
    });
    const result = await attempt("claim", "claim created", undefined, async () => {
      throw failure;
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure?.code).toBe(code);
    expect(result.cause).toBe(failure);
    expect(mark).toHaveBeenCalledWith(
      "entry-1",
      expect.objectContaining({
        status,
        deployId: code === "validation" || code === "locked" ? undefined : "aa",
      }),
    );
  });

  it("keeps a plain error unknown and returns the original cause", async () => {
    const cause = new Error("network down");
    const result = await attempt("claim", "claim created", undefined, async () => {
      throw cause;
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure).toBeNull();
    expect(result.cause).toBe(cause);
    expect(mark).toHaveBeenCalledWith(
      "entry-1",
      expect.objectContaining({ status: "unknown", deployId: undefined }),
    );
  });

  it("still runs the write when the journal cannot record the intent", async () => {
    begin.mockRejectedValue(new Error("IndexedDB refused"));
    const result = await attempt("claim", "claim created", undefined, async () => accepted());
    expect(result.ok).toBe(true);
    expect(mark).not.toHaveBeenCalled();
  });

  it("does not turn a successful write into a failure when mark fails", async () => {
    mark.mockRejectedValue(new Error("IndexedDB refused"));
    const result = await attempt("claim", "claim created", undefined, async () => accepted());
    expect(result.ok).toBe(true);
  });
});
