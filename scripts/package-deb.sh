#!/usr/bin/env bash
# Normalize Tauri's generated Debian name to the executable and app ID.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
arch=$(dpkg --print-architecture)
if [[ "$arch" != amd64 ]]; then
  echo "This packaging script targets Ubuntu amd64." >&2
  exit 1
fi
npm run tauri build -- --bundles deb
input="src-tauri/target/release/bundle/deb/WusDev Cleaner_${version}_${arch}.deb"
out="wusdev-cleaner_${version}_${arch}.deb"
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
dpkg-deb --raw-extract "$input" "$tmp"
test "$(dpkg-deb --field "$input" Version)" = "$version"
test "$(dpkg-deb --field "$input" Architecture)" = "$arch"
test -x "$tmp/usr/bin/wusdev-cleaner"
cmp LICENSE "$tmp/usr/share/doc/wusdev-cleaner/copyright"
sed -i -e 's/^Package: wus-dev-cleaner$/Package: wusdev-cleaner/' \
  -e 's/^Depends: .*/Depends: libwebkit2gtk-4.1-0, libgtk-3-0t64, libsqlite3-0, libgdk-pixbuf-2.0-0, pkexec, curl/' \
  -e '/^ (none)$/d' "$tmp/DEBIAN/control"
grep -qx 'Package: wusdev-cleaner' "$tmp/DEBIAN/control"
mkdir -p release
dpkg-deb --root-owner-group --build "$tmp" "release/$out"
cd release
sha256sum "$out" > SHA256SUMS
sha256sum --check SHA256SUMS
