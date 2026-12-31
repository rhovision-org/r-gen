#!/usr/bin/env bash
# Isolate the hosted runner's toolchain from its preinstalled Rust components.
set -euo pipefail

: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GITHUB_ENV:?GITHUB_ENV is required}"
: "${GITHUB_PATH:?GITHUB_PATH is required}"

toolchain=1.95.0
rust_home=$(mktemp -d "$RUNNER_TEMP/rgen-devnet-rust.XXXXXX")
export RUSTUP_HOME="$rust_home/rustup"
export CARGO_HOME="$rust_home/cargo"
mkdir -p "$RUSTUP_HOME" "$CARGO_HOME/bin"

# The workspace toolchain file requires rustfmt and clippy. The web build also
# targets Wasm. Install all of them once, rather than letting cargo implicitly
# add components to a partial toolchain from the runner image.
rustup toolchain install "$toolchain" --profile minimal --no-self-update \
  --component rustfmt --component clippy --target wasm32-unknown-unknown
export RUSTUP_TOOLCHAIN="$toolchain"
rustup show active-toolchain
rustc --version
cargo --version
cargo fmt --version
cargo clippy --version
rustup target list --installed | grep -Fx wasm32-unknown-unknown

# Keep the same pinned toolchain and isolated homes for CLI and subsequent
# devnet/web steps. Publish only after the install and component probes succeed.
printf 'RUSTUP_HOME=%s\nCARGO_HOME=%s\nRUSTUP_TOOLCHAIN=%s\n' \
  "$RUSTUP_HOME" "$CARGO_HOME" "$RUSTUP_TOOLCHAIN" >> "$GITHUB_ENV"
printf '%s\n' "$CARGO_HOME/bin" >> "$GITHUB_PATH"
