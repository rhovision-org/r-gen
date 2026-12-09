# Application testing: writes, settlement and acceptance

This page records the testing doctrine learned from hardening the RhoGov browser client in
[rhogov#143](https://github.com/rhovision-org/rhogov/pull/143),
[rhogov#144](https://github.com/rhovision-org/rhogov/pull/144) and
[rhovision-org/rhogov#145](https://github.com/rhovision-org/rhogov/pull/145). The protocol
details are RhoGov's; the rules below are general to any app that signs a chain write.

The short version: **submission is not settlement, an ambiguous reply is not a failure you
may retry, and a green test is evidence only for the exact artifacts and chain identity it
ran against.**

## Three outcomes, not two

| Boundary | What the app knows | What it may claim |
|---|---|---|
| Before signing | Nothing has been sent. | An intent exists. |
| Signed and in flight | The node may have accepted, rejected, or never seen it. | Unresolved. Keep the receipt and the deploy id. |
| Finalised | A block exists and its status is terminal. | Included success, or finalised error. An error still charges fees. |

A client that collapses these into "success" and "failure" will retry a write that already
landed, or show an error for a write that will finalise. Model the middle state explicitly.

## The rules

### 1. Journal the intent before submission

Persist the attempt *before* the network call, with a stable local id. On a resolved reply,
update the same row with the deploy id, block and outcome. On a timeout, 503, dropped
response or unfinalised inclusion, keep the row `unknown` and keep the deploy id when the
node reported one.

The point is recoverability: a reload, another tab or a crash must not erase the fact that a
write may exist. Reconcile with the node's deploy-status read; never auto-retry a signed
write. A finalised error is terminal and still reports its fee.

### 2. Persist the signed body where the platform allows it

RhoGov stores the signed deploy before sending, so a lost HTTP response can be resumed with
the same id. That is the strongest form of this rule. A platform that signs and submits in
one opaque call cannot resume the exact bytes; it must still persist the intent and the
deploy id, and must state that limit. Do not invent an id, and do not claim resumability the
API cannot provide.

### 3. Bind the write to an independently pinned chain identity

Before signing, compare the node's network id, shard and genesis to values the client
already holds. "The node said so" is not a pin: a replacement chain can be served from the
same endpoint. A mismatch stops before signing, not after the deploy is lost.

Prefer capability checks over exact build strings when choosing a protocol variant, and pin
a reviewed fixture for tests. A genesis-bound signature only proves what the key signed; it
does not prove the node is the chain the user intended.

Rollout order matters: a client that starts signing a new format before its nodes admit it
breaks every write. Land the node change and pin the fixture first, then upgrade the
client.

### 4. Assert idempotency, do not assume it

After a retry, reload or recovery, count the writes that reached the node. "It succeeded"
does not prove "it succeeded once". Assert exactly one submit for one intent, and tie any
derived artifacts (contract URIs, receipts, provisioned resources) to the inclusion block
that finalised the write.

### 5. Isolate the fixtures

Shared-chain browser tests are stateful. A spec must mint its own identities and assert its
own preconditions; it must not depend on a name, membership, credential or claim another
spec created. Fresh keys, explicit preconditions and per-spec contexts are cheaper than
debugging a green run that only passes in suite order.

Pace direct and browser traffic against the node's admission budget. A fixture with one
execution slot will fail intermittently if two specs explore at once. Treat harness
lifecycle errors — disposed contexts, routes after teardown, a close event racing an
in-flight fetch — as harness bugs to fix, not product failures to retry.

### 6. Pin every artifact the acceptance run claims

A release-candidate run must compare the served frontend bytes and version, the node binary
digest and source commit, and the network, shard and genesis before submitting anything.
Missing inputs fail closed with a non-zero exit; the runner never silently tests a default.
A prior green run applies only to the head it ran on. After a merge, rebase or synchronization
commit, rerun the acceptance path.

### 7. Keep the flake gate meaningful

A retry-only pass is flaky, not green. Keep the first attempt's trace, report the retry, and
do not count it as release evidence. Investigate a timeout with its trace instead of
extending it. A skipped or unreachable step is never a pass; exit 2 is the correct result
when the fixture cannot run.

## How r-gen applies this

| Rule | r-gen |
|---|---|
| Intent before submission | `web/src/lib/journal.ts:begin` writes `unknown` first; `web/src/lib/write.ts:attempt` marks the outcome. |
| Ambiguous is not failure | `SdkError::wire_code` (`crates/rgen-sdk/src/error.rs`) is the single browser vocabulary: `refused` and `deploy` are finalised; `unknown`, `chain` and `decode` remain unresolved. |
| Reconcile, never retry | `web/src/routes/Activity.tsx` offers `deploy_status` reconciliation; `AGENTS.md` forbids auto-retrying a signed write. |
| Pinned chain identity | `web/src/lib/genesis.ts:verifyGenesis` checks network, shard and genesis; `store.ts:refreshReadiness` disables writes on a mismatch. |
| Idempotency | Native installs reuse the write-ahead op cache under one `OpId`; the browser labels one journal row per intent. |
| Fixture isolation | `harness/` suites and the seeded devnet use fresh actor keys; Playwright runs against a seeded devnet, never the testnet. |
| Fail closed | A suite that cannot reach a healthy devnet exits 2; the same rule applies to a missing acceptance pin. |

## What each test layer must assert

- **Rust unit** — error classification and op-id shape. Assert the wire code and deploy id
  for finalised, unresolved and pre-submission errors. These tests need no node.
- **Vitest / jsdom** — journal transitions and failure parsing. Assert that the intent is
  written before the write call, that an unresolved code stays `unknown`, that a finalised
  refusal becomes `refused`, and that a journal failure never changes the write result.
  jsdom has no IndexedDB; mock the database module.
- **Genesis unit** — matching pin, replacement chain, malformed hash, block-zero fallback
  and a non-primary shard. Stub `fetch`; assert the failure is closed, not skipped.
- **WASM smoke** — the signed call still builds and replies after a facade change.
- **Seeded devnet / Playwright** — the UI waits for finality and re-reads the entity. It
  never asserts success from the UI alone. Fault-injection journeys (drop the response,
  reload, resume) belong here once the harness can inject the fault; until then they are a
  documented gap, not an implied pass.

## Known limits

- The r-gen browser signs and submits inside one WASM call, so it cannot resume the exact
  signed body. It persists intent plus deploy id; a reload mid-write leaves an `unknown`
  row with no reconcile button until a deploy id exists.
- `verifyGenesis` runs at readiness, not immediately before every signature. A node reset
  during a long-lived session is caught by re-reads and the network-id pin, not by a fresh
  genesis check.
- The block-zero fallback assumes the configured shard is the node's primary shard when the
  shard list is unavailable. A non-primary shard without a per-shard hash fails closed.
- No dropped-response Playwright journey exists yet. See
  [local-devnet testing](../guides/devnet-testing.md) for the current tiers and gaps.

## Review checklist

- Does the write persist an intent before it is sent?
- Does every failure path keep enough information to reconcile?
- Is an ambiguous outcome still ambiguous, with the deploy id retained?
- Does the app verify the pinned chain identity before signing?
- Does the test assert one submit and a finalised re-read, not just a success toast?
- Are the fixtures fresh and self-asserting?
- Are the acceptance artifacts pinned, and does a missing pin fail closed?
- Would a retry-only pass be reported as flaky rather than green?
