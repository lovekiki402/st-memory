#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
git pull --ff-only
node install.cjs
node install.cjs check
