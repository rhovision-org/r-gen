# Third-party notices

r-gen is AGPL-3.0-only. The Pareto core has no r-cash or ERTP dependency.

- **rholo** (RNodeRust), AGPL-3.0 — the node, Rholang runtime, registry, and native system
  channels. The Rust client pins `rchain-crypto` at
  `841cb842876369deaa63e3b3e26c20d60e6c74c6`. The verification node is
  `e2d073dcd02f1e560ccb84749937138a1e184b0b`.
- Rust crates in `Cargo.lock`; their licences are recorded by the crates themselves.
  `vendor/crypto_box-0.9.1` is the crates.io release (Apache-2.0 OR MIT), with only its
  `curve25519-dalek` constraint changed for RUSTSEC-2026-0620; its licence files travel
  with it.
- The papers under `docs/papers/` are **third-party copyrighted works, not AGPL**. They are
  already public on Arweave and the authors' websites and are included here as cited
  reference material. Per-paper authors, venues, copyright holders and SHA-256 are in
  `docs/papers/manifest.json`.

| Paper | Authors | Venue | Copyright |
|---|---|---|---|
| The Innovation Bank | Daniel R. Robles, Bradley E. Layton | ASME IMECE 2020 | ASME |
| A New Perspective of Accelerated Bridge Construction | Joan Zhong-Brisbois, Daniel Robles | IBC 19-10 | authors |
| BIM+Blockchain | Malachy Mathews, Dan Robles, Brian Bowe | CITA BIM Gathering 2017 | CC BY-NC-SA 3.0 |
| Insurance: The Highest and Best Use Case for Blockchain Technology | Daniel R. Robles | NAIC CIPR, July 2016 | NAIC |
| Blockchain Technology: Implications and Opportunities For Professional Engineers | Daniel R. Robles (for NSPE) | NSPE FinTech Task Force, 2016 | NSPE |
| The Revolutionary Blockchain | Daniel R. Robles, Matthew E. Bowers | ASCE Grand Challenge 2017 | authors |
| CAASE18 Final Agenda | NAFEMS | CAASE18 | NAFEMS (included, uncited) |

The PDFs are included as reference material. The paper copyrights are separate from the
AGPL-3.0-only software licence; see `docs/papers/README.md`.
