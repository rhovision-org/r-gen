export interface NetworkProfile {
  name: "devnet" | "testnet" | "custom";
  node: string;
  shard: string;
  phloLimit: number;
  phloPrice: number;
  manifestPath: string;
  faucetUrl: string;
  expectedNetworkId?: string;
  genesis?: string;
}

export const DEVNET: NetworkProfile = {
  name: "devnet",
  node: "http://localhost:40403",
  shard: "/root",
  phloLimit: 8_000_000,
  phloPrice: 1,
  manifestPath: "devnet.json",
  faucetUrl: "http://localhost:40403/api/v1/faucet",
};

export const TESTNET: NetworkProfile = {
  name: "testnet",
  node: "https://testnet.rhobot.net",
  shard: "/testnet",
  phloLimit: 8_000_000,
  phloPrice: 1,
  manifestPath: "testnet-d1.json",
  faucetUrl: "https://testnet.rhobot.net/api/faucet",
  expectedNetworkId: "testnet-b8ff68fc33437e42",
  genesis: "b8ff68fc33437e42528a340d8e69b13ccc4fc6be25b6bb8848362d7e77e38919",
};

const TESTNET_HINTS = ["rhobot.net", "164.90.140.144", "167.99.43.214"];

function hostname(node: string): string {
  try {
    const url = new URL(node);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return "";
    return url.hostname;
  } catch { return ""; }
}

export function isLoopbackNode(node: string): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname(node));
}

export function isTestnetNode(node: string): boolean {
  const host = hostname(node);
  return TESTNET_HINTS.some((hint) => host === hint || (hint === "rhobot.net" && host.endsWith(".rhobot.net")));
}

export function networkForNode(node: string): NetworkProfile {
  if (isTestnetNode(node)) return { ...TESTNET, node };
  if (isLoopbackNode(node)) {
    return { ...DEVNET, node };
  }
  return {
    name: "custom",
    node,
    shard: "/root",
    phloLimit: 8_000_000,
    phloPrice: 1,
    manifestPath: "devnet.json",
    faucetUrl: `${node.replace(/\/$/, "")}/api/v1/faucet`,
  };
}

export function manifestUrl(profile: NetworkProfile): string {
  const base = import.meta.env.BASE_URL || "/";
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return `${prefix}${profile.manifestPath.replace(/^\//, "")}`;
}

export function isRhoUri(value: string): boolean {
  return /^rho:id:[A-Za-z0-9:_/-]+$/.test(value.trim());
}
