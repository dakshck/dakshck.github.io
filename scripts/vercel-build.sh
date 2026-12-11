#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none
fi
rustup show active-toolchain
rustup target add wasm32-unknown-unknown
if ! command -v trunk >/dev/null || [[ "$(trunk --version)" != *"0.22.2"* ]]; then
  cargo install --locked trunk --version 0.22.2
fi
npm run build
