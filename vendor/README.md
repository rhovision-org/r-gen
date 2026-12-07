# Pinned cryptographic dependencies

These are the original crates.io releases with a dependency version change in each
normalized manifest for RUSTSEC-2026-0620. The Rust source and upstream tests match the
release archives. The included `Cargo.toml.orig` and `.cargo_vcs_info.json` identify the
original manifest and source revision.

| Release | crates.io archive SHA-256 | Manifest change |
| --- | --- | --- |
| `crypto_box 0.9.1` | `16182b4f39a82ec8a6851155cc4c0cda3065bb1db33651726a29e1951de0f009` | `curve25519-dalek` from 4 to 5.1 |

The patch is applied through `[patch.crates-io]` in the workspace `Cargo.toml`. Remove it
when an upstream release supports the corrected Dalek version and passes the wire
compatibility tests.
