import { isLoopbackNode, type NetworkProfile } from "./network";

const HEX64 = /^[0-9a-f]{64}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isHex64(value: unknown): value is string {
  return typeof value === "string" && HEX64.test(value);
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

function assertMatch(expected: string, actual: string, shard: string): void {
  if (expected.toLowerCase() !== actual.toLowerCase()) {
    throw new Error(
      `genesis mismatch: expected ${expected}, node reports ${actual} for shard ${shard}`,
    );
  }
}

/**
 * Verify the node's genesis against the profile's pin before a write is allowed.
 *
 * Only an explicitly local, loopback devnet may discover its genesis. A remote
 * profile requires a reviewed pin. Newer nodes report a per-shard `genesisHash`; the historical Rholo build
 * reports only heights, so the fallback reads block zero on the primary shard.
 *
 * This fails closed: an unverifiable pin disables writes rather than silently trusting
 * an endpoint that may have been replaced.
 */
export async function verifyGenesis(
  node: string,
  profile: NetworkProfile,
): Promise<string> {
  const pin = profile.genesis;
  if (!pin && (profile.name !== "devnet" || !isLoopbackNode(node))) throw new Error("remote writes require a reviewed genesis pin");
  if (pin && !isHex64(pin)) throw new Error(`genesis pin is not a 64-hex hash: ${pin}`);

  const base = node.replace(/\/+$/, "");
  let shards: unknown[] | null = null;
  try {
    const payload = await getJson(`${base}/api/v1/shards`);
    const list = Array.isArray(payload)
      ? payload
      : isRecord(payload) && Array.isArray(payload.shards)
        ? payload.shards
        : null;
    shards = list;
  } catch {
    // The shard route is absent on older nodes; block zero below is the fallback.
  }

  if (shards) {
    const entry = shards.find(
      (candidate) => isRecord(candidate) && candidate.shardId === profile.shard,
    );
    if (!isRecord(entry)) {
      throw new Error(`cannot identify shard ${profile.shard} in /api/v1/shards`);
    }
    if (typeof entry.genesisHash === "string") {
      if (!isHex64(entry.genesisHash)) {
        throw new Error(
          `shard ${profile.shard} reported a malformed genesis hash: ${entry.genesisHash}`,
        );
      }
      if (pin) assertMatch(pin, entry.genesisHash, profile.shard);
      return entry.genesisHash.toLowerCase();
    }
    if (entry.primary === false) {
      throw new Error(
        `cannot verify shard ${profile.shard}: the node reports no genesis for a non-primary shard`,
      );
    }
  }

  // Oldest supported node: the primary shard's genesis is block zero.
  const payload = await getJson(`${base}/api/blocks/0/0`);
  const block = Array.isArray(payload) ? payload[0] : payload;
  if (!isRecord(block)) throw new Error("block-zero read returned no block");
  if (block.blockNumber !== 0) {
    throw new Error(
      `block-zero read returned height ${String(block.blockNumber)}, not 0`,
    );
  }
  if (!isHex64(block.blockHash)) {
    throw new Error("block-zero read returned no 64-hex block hash");
  }
  if (pin) assertMatch(pin, block.blockHash, profile.shard);
  return block.blockHash.toLowerCase();
}
