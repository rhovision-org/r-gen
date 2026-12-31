import { afterEach, describe, expect, it, vi } from "vitest";
import { DEVNET, TESTNET } from "./network";
import { verifyGenesis } from "./genesis";

const PIN = "ab".repeat(32);
const profile = { ...TESTNET, genesis: PIN };

function reply(body: unknown, ok = true): Promise<Response> {
  return Promise.resolve({
    ok,
    status: ok ? 200 : 500,
    json: async () => body,
  } as unknown as Response);
}

function stubFetch() {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("verifyGenesis", () => {
  it("fails closed on a remote endpoint without a pin", async () => {
    const fetchMock = stubFetch();
    await expect(verifyGenesis("https://localhost.attacker.test", DEVNET)).rejects.toThrow(/reviewed genesis pin/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("discovers the genesis only on an exact loopback devnet", async () => {
    const fetchMock = stubFetch().mockResolvedValueOnce(
      reply({ shards: [{ shardId: DEVNET.shard, primary: true, genesisHash: PIN }] }),
    );
    await expect(verifyGenesis("http://localhost:40403", DEVNET)).resolves.toBe(PIN);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("accepts a per-shard genesis that matches the pin", async () => {
    const fetchMock = stubFetch().mockResolvedValueOnce(
      reply({
        primaryShard: profile.shard,
        shards: [{ shardId: profile.shard, primary: true, genesisHash: PIN }],
      }),
    );
    await expect(verifyGenesis("http://node", profile)).resolves.toBe(PIN);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/api/v1/shards");
  });

  it("stops on a replacement chain at the same shard", async () => {
    stubFetch().mockResolvedValueOnce(
      reply({
        shards: [
          {
            shardId: profile.shard,
            primary: true,
            genesisHash: "11".repeat(32),
          },
        ],
      }),
    );
    await expect(verifyGenesis("http://node", profile)).rejects.toThrow(
      /genesis mismatch/,
    );
  });

  it("rejects a malformed shard hash instead of falling back", async () => {
    const fetchMock = stubFetch().mockResolvedValueOnce(
      reply({
        shards: [{ shardId: profile.shard, primary: true, genesisHash: "nope" }],
      }),
    );
    await expect(verifyGenesis("http://node", profile)).rejects.toThrow(
      /malformed genesis hash/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("cannot identify a missing shard", async () => {
    stubFetch().mockResolvedValueOnce(
      reply({ shards: [{ shardId: "/other", primary: true, genesisHash: PIN }] }),
    );
    await expect(verifyGenesis("http://node", profile)).rejects.toThrow(
      /cannot identify shard/,
    );
  });

  it("falls back to block zero when the node reports no per-shard hash", async () => {
    const fetchMock = stubFetch()
      .mockResolvedValueOnce(
        reply({ shards: [{ shardId: profile.shard, primary: true }] }),
      )
      .mockResolvedValueOnce(reply([{ blockNumber: 0, blockHash: PIN }]));
    await expect(verifyGenesis("http://node", profile)).resolves.toBe(PIN);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/api/blocks/0/0");
  });

  it("does not use block zero to verify a non-primary shard", async () => {
    stubFetch().mockResolvedValueOnce(
      reply({ shards: [{ shardId: profile.shard, primary: false }] }),
    );
    await expect(verifyGenesis("http://node", profile)).rejects.toThrow(
      /non-primary shard/,
    );
  });

  it("falls back to block zero when the shard route is unavailable", async () => {
    const fetchMock = stubFetch()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(reply({ blockNumber: 0, blockHash: PIN }));
    await expect(verifyGenesis("http://node", profile)).resolves.toBe(PIN);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects when neither the shard nor block-zero read succeeds", async () => {
    stubFetch()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"));
    await expect(verifyGenesis("http://node", profile)).rejects.toThrow(/offline/);
  });

  it("rejects a block-zero read at the wrong height", async () => {
    stubFetch()
      .mockRejectedValueOnce(new Error("no shard route"))
      .mockResolvedValueOnce(reply([{ blockNumber: 5, blockHash: PIN }]));
    await expect(verifyGenesis("http://node", profile)).rejects.toThrow(
      /height 5, not 0/,
    );
  });

  it("rejects a block-zero read with no usable hash", async () => {
    stubFetch()
      .mockRejectedValueOnce(new Error("no shard route"))
      .mockResolvedValueOnce(reply([{ blockNumber: 0, blockHash: "short" }]));
    await expect(verifyGenesis("http://node", profile)).rejects.toThrow(
      /no 64-hex block hash/,
    );
  });
});
