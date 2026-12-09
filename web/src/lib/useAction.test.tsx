import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./write", () => ({ attempt: vi.fn() }));

import { attempt } from "./write";
import { useAction } from "./useAction";

const attemptMock = vi.mocked(attempt);

const receipt = {
  deployId: "00",
  finalized: true,
  blockHash: "ab",
  blockNumber: 9,
  termBytes: 42,
  status: "processedWithSuccess",
};

function wrapperFor(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

async function runAction() {
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useAction("claim", "rho:id:claim"), {
    wrapper: wrapperFor(queryClient),
  });
  await act(async () => {
    await result.current.run("claim validated", async () => "{}");
  });
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useAction", () => {
  it("shows an unresolved write as an error, not a refusal", async () => {
    const wire = JSON.stringify({
      ok: false,
      code: "unknown",
      message: "deploy aa did not settle",
      deployId: "aa",
    });
    attemptMock.mockResolvedValue({
      ok: false,
      failure: { code: "unknown", message: "deploy aa did not settle", deployId: "aa" },
      cause: wire,
    });

    const result = await runAction();
    expect(result.current.error).toBe("deploy aa did not settle");
    expect(result.current.refusal).toBeNull();
    expect(result.current.receipt).toBeNull();
  });

  it("shows a finalised contract refusal as a refusal", async () => {
    attemptMock.mockResolvedValue({
      ok: false,
      failure: { code: "refused", message: "not open" },
      cause: new Error("not open"),
    });

    const result = await runAction();
    expect(result.current.refusal).toBe("not open");
    expect(result.current.error).toBeNull();
  });

  it("sets the receipt on success", async () => {
    attemptMock.mockResolvedValue({
      ok: true,
      envelope: { ok: true, data: {}, deploy: receipt },
    });

    const result = await runAction();
    expect(result.current.receipt?.deployId).toBe("00");
    expect(result.current.error).toBeNull();
  });
});
