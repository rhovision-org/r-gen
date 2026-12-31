#!/usr/bin/env python3
"""Read a disposable loopback node identity; no writes or public endpoint access."""
import json
import re
import urllib.request

BASE = "http://127.0.0.1:40403"
HEX = re.compile(r"^[0-9a-fA-F]{64}$")
NET = re.compile(r"^[A-Za-z0-9._:-]+$")


def validate(status, topology, blocks):
    network = status.get("networkId", "")
    shard = status.get("shardId")
    if not isinstance(network, str) or not NET.fullmatch(network) or shard != "/root":
        raise ValueError("disposable node must identify its network and /root shard")
    rows = [r for r in topology.get("shards", []) if r.get("shardId") == shard]
    zeros = [r for r in blocks if r.get("blockNumber") == 0]
    if topology.get("primaryShard") != shard or len(rows) != 1 or len(zeros) != 1:
        raise ValueError("cannot establish unique primary shard genesis")
    genesis = rows[0].get("genesisHash", "")
    block_zero = zeros[0].get("blockHash", "")
    if not isinstance(genesis, str) or not HEX.fullmatch(genesis) or not isinstance(block_zero, str) or genesis.lower() != block_zero.lower():
        raise ValueError("topology genesis does not match block zero")
    return network, genesis.lower()


def read(path):
    with urllib.request.urlopen(BASE + path, timeout=7) as response:
        return json.load(response)


if __name__ == "__main__":
    network, genesis = validate(read("/api/status"), read("/api/v1/shards"), read("/api/blocks/0/0"))
    print("RGEN_NETWORK_ID=" + network)
    print("RGEN_GENESIS=" + genesis)
