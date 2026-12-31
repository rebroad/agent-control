#!/usr/bin/env bash
# For Linux x86-64 with Docker, Python 3.12+, Node 22+ and npm.
set -euo pipefail
cd "$(dirname "$0")"
sha256sum -c SHA256SUMS
mapfile -t pins < images
names=(python node rust)
for i in 0 1 2; do
  image="${names[i]}@${pins[i]}"
  docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
done
if [[ ! -d .sdk ]]; then
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  archive=${BLOOD_ARCHIVE:-"$tmp/release.tar.gz"}
  if [[ -z ${BLOOD_ARCHIVE:-} ]]; then
    curl --fail --location --retry 3 --output "$archive" \
      https://github.com/anomalyco/blood/releases/download/v0.0.25/blood-0.0.25-linux-x86_64.tar.gz
  fi
  echo "0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84  $archive" | sha256sum -c -
  python3 - "$archive" "$tmp/sdk" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1]) as f:
    f.extractall(sys.argv[2], filter="data")
PY
  chmod -R a+rX "$tmp/sdk"
  mv "$tmp/sdk" .sdk
fi
python3 smoke.py
(cd ../../.. && npm ci --ignore-scripts --no-audit --no-fund)
