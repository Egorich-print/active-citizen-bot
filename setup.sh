#!/bin/bash
# Build the browser extension without installing the legacy CLI dependencies.
cd -- "$(dirname -- "$0")" || exit 1
exec node build.cjs
