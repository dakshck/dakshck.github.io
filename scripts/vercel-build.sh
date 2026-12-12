#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none
fi
rustup show active-toolchain
rustup target add wasm32-unknown-unknown
if ! command -v trunk >/dev/null || [[ "$(trunk --version)" != *"0.22.2"* ]]; then
  # Use the pinned static release instead of building Trunk's dependency tree.
  tmpdir="$(mktemp -d)"
  trap 'rm -f "$tmpdir/trunk.tar.gz"' EXIT
  curl --proto '=https' --tlsv1.2 --retry 3 -fsSL \
    https://github.com/trunk-rs/trunk/releases/download/v0.22.2/trunk-x86_64-unknown-linux-musl.tar.gz \
    -o "$tmpdir/trunk.tar.gz"
  echo "4a90216d93c553f3d8b7401fce0dee588e0fb1eb1c6a379ebac81fabe820f25b  $tmpdir/trunk.tar.gz" | sha256sum -c -
  tar -xzf "$tmpdir/trunk.tar.gz" -C "$tmpdir" trunk
  export PATH="$tmpdir:$PATH"
  trunk --version
fi
npm run build
