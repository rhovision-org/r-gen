import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../wasm", () => ({ initWasm: vi.fn(), Rgen: class {} }));
vi.mock("./db", () => ({ listKeystores: vi.fn(async () => []) }));
vi.mock("./genesis", () => ({ verifyGenesis: vi.fn() }));

import { verifyGenesis } from "./genesis";
import { TESTNET } from "./network";
import { useWallet } from "./store";

function fakeClient() {
  return {
    status: vi.fn(async () =>
      JSON.stringify({
        networkId: TESTNET.expectedNetworkId,
        shardId: TESTNET.shard,
      }),
    ),
    resolve_all: vi.fn(async () => JSON.stringify({})),
    set_chain_identity: vi.fn(),
    clear_chain_identity: vi.fn(),
  };
}

function installClient(client: ReturnType<typeof fakeClient>) {
  useWallet.setState({
    client: client as never,
    node: TESTNET.node,
    profile: TESTNET,
    manifest: JSON.stringify({ root_uri: "rho:id:root" }),
    readiness: { state: "idle" },
    status: "unlocked",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("readiness", () => {
  it("verifies the pinned genesis before resolving the contracts", async () => {
    const client = fakeClient();
    installClient(client);
    vi.mocked(verifyGenesis).mockResolvedValue(TESTNET.genesis!);

    await useWallet.getState().refreshReadiness();

    expect(verifyGenesis).toHaveBeenCalledWith(TESTNET.node, TESTNET);
    expect(client.resolve_all).toHaveBeenCalled();
    expect(client.set_chain_identity).toHaveBeenCalledWith(TESTNET.expectedNetworkId, TESTNET.shard, TESTNET.genesis);
    expect(useWallet.getState().readiness.state).toBe("ready");
  });

  it("keeps writes disabled when the genesis does not match the pin", async () => {
    const client = fakeClient();
    installClient(client);
    vi.mocked(verifyGenesis).mockRejectedValue(
      new Error("genesis mismatch: expected aa, node reports bb"),
    );

    await useWallet.getState().refreshReadiness();

    const readiness = useWallet.getState().readiness;
    expect(readiness.state).toBe("error");
    expect(readiness.error).toMatch(/genesis mismatch/);
    expect(client.resolve_all).not.toHaveBeenCalled();
    expect(client.set_chain_identity).not.toHaveBeenCalled();
    expect(client.clear_chain_identity).toHaveBeenCalled();
    expect(useWallet.getState().writesReady()).toBe(false);
  });
});
