# r-gen — CoEngineers / Ingenesist contracts and proofs

**Devnet-only, no real value. Phase 1 audit recorded; Phase 2 partial; Phase 3 pending; independent review pending.**

r-gen is the first reasonably complete suite of Rholang contracts, paired with a Lean 4 model,
for the **CoEngineers and Ingenesist Project** vision set out in Dan Robles' papers:
engineering work becomes a claim, validation is its quality, the claim+validation pair is a
K-Asset, and qualifications, adjudication, and provenance stay with the asset.

The project is **r-gen**. The Lean namespace remains `RGen` because Lean identifiers cannot
contain a hyphen.

**Documentation:** <https://rhovision-org.github.io/r-gen/>

The suite expresses **claims**, **validations**, **value propositions**, **K-Assets**,
qualifications, adjudication, and asset-bound provenance. The "Pareto" test is the internal
design criterion for what stays in the core: remove a primitive and ask whether the remaining
set can still express the papers' claim → validation → approval handshake and the K-Asset. It
is not the public purpose of the repo. It deliberately does **not** tokenise, price, pay,
score risk, run panels, or administer a governance layer.

A value proposition uses three domain-neutral terms: a **quantity** (an amount and its unit,
including time or effort such as hours or days), a **quality** (what the good or work is), and a
**variance** (declared dispersion in each branch). The same description covers physical goods,
offered labour and completed labour. An offered-labour proposition is the offer; a
completed-labour claim references it with the realized quantity, validation supplies the realized
quality, and the K-Asset is the completed instance. The schema and lifecycle are in
`docs/src/reference/variance-model.md`.

> The fundamental problem is that the value of engineering is invisible — there is little or
> no accounting of 'true' engineering value in society because there are few tools that
> accurately measure it. — Robles & Bowers, *Blockchain Engineering Stewardship* (2017)

> The claim serves as the quantity (definition) and the validation serves as the quality
> (characteristics). — Robles & Layton, *The Innovation Bank* (IMECE2020-23015, p.5)

> Each pairing forms a single node with two branches constituting a knowledge asset —
> 'K-asset' — which is memorialized by the creation of an electronic token awarded to each
> participant in a pair. — *The Innovation Bank*, p.4

The full quote-to-primitive map, including what was removed and why, is
`docs/src/reference/pareto-ledger.md`. Each primitive has a page under `docs/src/primitives/`
with paper quotes, code references, and Lean theorem names; the row-by-row linkage is
`docs/src/reference/paper-to-code.md`. The Pareto minimal set is `spec/pareto.yaml`,
checked by `tools/check_pareto.py`. The papers are indexed at `docs/papers/README.md`; the
code headers use citation keys and page numbers.

## Part of the RhoVision collective intelligence

RhoVision's vision is collective intelligence: autonomous people, and the bots that speak for them,
thinking and deciding together with no central server, so that a group is smarter than any one of its
members. **Autonomy is the key.** You own your identity, your story, your room and your vote; the
collective is what forms between members who stay themselves. **Trust is built, not assumed:** members vouch for each other, and those ratings form trust networks that weigh what each one says. **There is anonymity in numbers:** groups are people, and what a group shares outward is counts, statistics and results, protecting each member's privacy; anonymous voting within groups is planned for QuantumOS and for public or private chains. EIES research found four things a collective intelligence needs: **privacy, anonymity, autonomy and messaging**. Success follows Einstein's formula, A = x + y + z: work hard (easily), play hard, and keep your mouth shut. Whatever we say in public is a commitment open to criticism, so we speak freely in groups we trust. Personal goals and habits stay private ([success frameworks](https://github.com/rhovision-org/quantum-os/blob/main/docs/success-frameworks.md)). Joining it takes five moves:
**make your bot**, **open your room**, **invite people**, **form groups**, and **query your groups**.
[MyBot.md](https://github.com/rhovision-org/quantum-logical-framework/blob/main/MyBot.md#the-path-into-the-collective) walks through all five, starting with the bot.

**Where r-gen fits:** a community that judges work together needs the judgment to stay with the work. r-gen keeps a claim, its validations and its provenance attached to the asset, so a group's assessment travels with it.

| Repository | Live | Its part in the collective |
|---|---|---|
| [quantum-os](https://github.com/rhovision-org/quantum-os) | [rhovision-org.github.io/quantum-os](https://rhovision-org.github.io/quantum-os/) | **Your room.** Peer-to-peer rooms where you invite people, form groups, poll and decide, with AI agents as members. Your bot runs here |
| [quantum-logical-framework](https://github.com/rhovision-org/quantum-logical-framework) | [rhovision-org.github.io/quantum-logical-framework](https://rhovision-org.github.io/quantum-logical-framework/) | **The logic underneath**, machine-checked in Lean. Home of [MyBot.md](https://github.com/rhovision-org/quantum-logical-framework/blob/main/MyBot.md), the guide to making your bot |
| [rhogov](https://github.com/rhovision-org/rhogov) | [rhovision-org.github.io/rhogov](https://rhovision-org.github.io/rhogov/) | **Groups that outlast a room**: membership, liquid democracy, trust and councils on chain |
| [rholo](https://github.com/rhovision-org/rholo) | [rholo.org](https://rholo.org) | **The record**: the chain node that keeps what a group decides when it has to last. Opt-in; rooms work without it |
| [BYOID](https://github.com/rhovision-org/BYOID) | [rhovision-org.github.io/BYOID](https://rhovision-org.github.io/BYOID/) | **Your identity**, owned by you and carried into every room, group and app |
| [rhobuilder](https://github.com/rhovision-org/rhobuilder) | [rhovision-org.github.io/rhobuilder](https://rhovision-org.github.io/rhobuilder/) | **Your group's apps**: design the new part of a rholo app and reuse what already exists |
| [rhobuilder-studio](https://github.com/rhovision-org/rhobuilder-studio) | [rhovision-org.github.io/rhobuilder-studio](https://rhovision-org.github.io/rhobuilder-studio/) | **See an app design** and its races before anything is deployed, with no wallet |
| **r-gen** (this repository) | [rhovision-org.github.io/r-gen](https://rhovision-org.github.io/r-gen/) | **Work a community judges together**: claims, validations and provenance (CoEngineers and Ingenesist) |
| [rhovision-org.github.io](https://github.com/rhovision-org/rhovision-org.github.io) | [rhovision-org.github.io](https://rhovision-org.github.io/) | **Rholang documentation**, the language the collective's contracts are written in |
| [jimscarver.github.io](https://github.com/jimscarver/jimscarver.github.io) | [jimscarver.com](https://jimscarver.com/) | **Jim's site.** Talk to Jimbot, the first bot, at [jimscarver.com/talk](https://jimscarver.com/talk/) |

## Core (default install)

| Term | Primitive |
|---|---|
| `00_root.rho` | `GenRoot` — installer-gated client directory; not a runtime dependency |
| `10_identity.rho` | Per-address identity cell + first-writer-wins directory |
| `11_credentials.rho` | Genesis `Issuer` + per-credential cell + issued registry |
| `20_claim.rho` | Per-claim cell: work element, selection criteria, quantity/definition, clock, comments, value-proposition ref; creates the K-Asset on validation; private K-Asset library |
| `22_value.rho` | Per-value-proposition cell: quantity/quality/variance declaration; propose, validate, comment, withdraw, dispute |
| `30_oracle.rho` | Per-case cell: one credential-proved adjudicator, evidence, decide, execute via the subject's private capability |
| `40_provenance.rho` | Per-asset cell: anchors, comments, verify |

Seven deploy terms, 16 catalogue components, 10 state cells, acyclic. There is no r-cash or
ERTP dependency.

## Extensions (deliberately not core)

KAT/receipt and pricing, r-cash payments, SPE/insurability risk, oracle panels, admin
governance, human-readable handles, and Metcalfe/CAPM/WIKiD metrics. The core exposes
approval/decision facts; an extension consumes them without the core calling the extension.
The Pareto ledger states the paper basis and removal reason for each.

The repository also ships a reference web client (`web/`) and a WASM facade
(`crates/rgen-wasm`). They are consumers of the seven installed terms, not part of the
installed contract set, and they show no KAT, payment, risk or metrics data.

## Race freedom and concurrency

Every entity is a **factory-created linear cell** with one writer. Mutating arms consume
first (`for (@s <- state)`), evaluate every guard on the post-consume state, and re-post
exactly once on every path. A second operation on the same entity blocks, observes the new
state, and refuses; two operations cannot both observe the same pre-state and both commit.

Independent entities do not share a mutable cell. The only serialization points are identity
creation and credential issuance; neither is on the claim/validation hot path. Oracle cases
receive the subject's private `applyDecision` capability in their closure, so a decision
cannot be applied to another K-Asset.

Proved: `RGen.core_races_not_representable` — in every `Run` of the versioned-cell model,
no two events on one cell share an expected generation; `RGen.core_arm_authority` — every
arm's decision factors through its consumed cell; the pair matrix in `spec/flows/races.yaml`
classifies 32 arm pairs (19 exclusive, 11 ordered, 2 independent). See
`docs/src/reference/race-freedom-proof.md`. The behavioural suite
(`harness/concurrency_core.py`) is regression evidence only, not the proof. The claim is
precise: **no shared mutable cell across independent entities; one writer per entity** —
not an absolute optimality theorem.

## Quickstart

Prerequisites: Docker, Python 3.12, an rholo checkout at `../RNodeRust`, and `mdbook`.

```sh
make venv
make build-check
make spec-check
make lean-check
make check-pareto
make check-docs-links
make parse-check
make docs-check

export RHOLO_DIR=../RNodeRust
DEVNET_PREFIX=rgen make setup
make unit-core
make unit-race
make unit-all

# web client
npm --prefix web ci
npm --prefix web run dev
```

`make setup` is `devnet-up keys install sync-manifest`. The node needs 8 GB
(`DEVNET_NODE_MEMORY=8g`); 4 GB is OOM-killed with exit 137. `make keys` generates the
devnet's baked-in deployer plus fresh actor keys; no r-cash keys file is needed.
`DEVNET_PREFIX=rgen` starts an isolated `rgen-bootstrap` on 40403/40405 and leaves any
existing default devnet alone.

## Web client

`web/` is a reference application over the deployed contracts: React 18, Vite, strict
TypeScript, HashRouter, react-query and zustand. A Rust `rgen-wasm` facade owns the
secp256k1 key and returns JSON operation envelopes; the browser stores only an encrypted
Web3 v3 keystore in IndexedDB. There is no backend and no indexer: the chain is the
backend, entity URIs are share links, and the local journal plus the seeded catalogue are
the only lists.

It supports a local devnet and the public testnet at `https://testnet.rhobot.net` (network
`testnet-133b1d307b175012`, shard `/testnet`). Every screen re-reads chain state and every
action is a signed deploy. See `docs/src/guides/devnet.md`, `testnet.md` and `web.md`.

Demonstration seed:

```sh
make demo-seed     # real identities, credentials, VP, claims, K-Assets, case, provenance
make demo-verify   # re-reads every catalogue URI and its relationships
```

Devnet keystores are written to `.demo/keystores-devnet/` with the demo password
`rgen-demo-password`; testnet keys live under `.testnet/`. Both are gitignored.

## Verification

On 2026-11-04, node `e2d073d`, the 7-term core installed on a fresh isolated devnet and the ten
behavioural suites passed. The record is `docs/src/reference/verification.md`. The pre-Pareto
12-term prototype is on tag `legacy-2026-11-04`; its 12/12 suite result is the baseline, not
the target.

`make lean-check` builds the Lean 4 model (`spec/lean/`), rejects unproved declarations,
checks the 196 theorems listed in `RGen/Audit.lean` (only `propext` and `Quot.sound`; no
`Classical.choice`), and checks the emitted conformance corpus. `make spec-check` includes
`check_audit`, which ties every deployed arm, HAZOP row, claim, and improvement to an
evidence-backed finding. The audit is in `spec/audit`, `spec/hazop`, `spec/proofs`, and
`spec/improvements`; its pages start at `docs/src/reference/audit-charter.md`. The
model and its honest limits are described in `docs/src/reference/formal-model.md` and
`docs/src/reference/concurrency-and-proofs.md`. The deployed contracts use the proof-URI
design; the race-freedom theorem is `core_races_not_representable` and the pair matrix is
`spec/flows/races.yaml`.

## Non-goals

- No token sale, pricing, transfer, or ERTP in the core.
- No payments, risk scoring, panels, admin, handles, or metrics in the core.
- No off-chain indexer: the chain is the backend; clients carry URIs/capabilities.
- No refinement claim: Lean proves the model, and the flow manifest plus corpus is
  traceability, not a refinement theorem. Arms not yet mapped are listed as `owed`.
- No claim that the papers use "Pareto" or define a ValueProposition state machine; the
  ledger labels those as the user's framing/decision.

## Repository map

```
contracts/src/deploy/       7 core terms
contracts/src/lib/          Auth, Time, List, Scope, KAsset
harness/                    installer, keys, per-primitive + behavioural suites
docs/papers/                seven PDFs, extracts, manifest, copyright notice
docs/src/                   mdBook: primitive pages, paper-to-code, Pareto ledger, formal model
docs/src/primitives/        one paper-cited page per primitive
spec/lean/                  Lean 4 model, Pareto proof set, race-freedom, audit, corpus emitter
spec/pareto.yaml            Pareto core manifest and docs/theorem boundary
spec/flows/, spec/vectors/  arm-to-theorem manifest, race matrix, emitted corpus
spec/audit/, spec/hazop/    findings, arm dispositions, HAZOP worksheet
spec/proofs/, spec/improvements/  claim/divergence ledger and ranked Rholang backlog
spec/                       legacy/extension vector material
tools/                      build, parse, measure, formal, boundary/concurrency/citation checks
crates/                     rgen-core, rgen-keystore, rgen-sdk, rgen-cli, rgen-wasm
web/                        React/Vite reference client over the installed terms
harness/demo/               off-chain demo documents; only their hashes reach the chain
legacy/                     the tagged pre-Pareto 12-term implementation
```

## License and papers

r-gen is AGPL-3.0-only. The papers are third-party copyrighted works, already public on
Arweave and the authors' websites, and are **not** covered by the AGPL; they are included as
cited reference material. See `docs/papers/README.md` and `THIRD_PARTY_NOTICES.md`.
