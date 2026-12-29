#!/usr/bin/env bash
set -eu
: "${BLOOD_WASM_LD:=$HOME/.rustup/toolchains/stable-x86_64-unknown-linux-gnu/lib/rustlib/x86_64-unknown-linux-gnu/bin/gcc-ld/wasm-ld}"
export BLOOD_WASM_LD
exec "${BL:-$HOME/.cache/store-blood-port/bin/bl}" build edge --emit cdylib \
  --target wasm32-unknown-unknown --opt s -o "${1:?output .wasm path required}"
