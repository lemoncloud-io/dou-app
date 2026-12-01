#!/bin/sh
set -eu

REPO="lemoncloud-io/dou-app"
TAG="${DOU_RELEASE_TAG:-cli}"
DIR="${DOU_INSTALL_DIR:-$HOME/.local/bin}"
BASE="${DOU_DOWNLOAD_BASE:-https://github.com/$REPO/releases/download/$TAG}"

fail() {
    printf 'dou install: %s\n' "$1" >&2
    exit 1
}

[ "$(uname -s)" = "Darwin" ] || fail "only macOS is supported for now"
case "$(uname -m)" in
    arm64) ARCH=arm64 ;;
    x86_64) ARCH=x64 ;;
    *) fail "unsupported processor: $(uname -m)" ;;
esac

ASSET="dou-darwin-$ARCH.tar.gz"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

printf 'Downloading %s from %s\n' "$ASSET" "$TAG"
curl -fsSL "$BASE/$ASSET" -o "$WORK/$ASSET" || fail "the download failed"
curl -fsSL "$BASE/SHA256SUMS" -o "$WORK/SHA256SUMS" || fail "the checksum list could not be downloaded"

EXPECTED="$(awk -v name="$ASSET" '$2 == name { print $1 }' "$WORK/SHA256SUMS")"
ACTUAL="$(shasum -a 256 "$WORK/$ASSET" | awk '{ print $1 }')"
[ -n "$EXPECTED" ] && [ "$EXPECTED" = "$ACTUAL" ] || fail "the checksum does not match; nothing was installed"

tar -xzf "$WORK/$ASSET" -C "$WORK"
[ -f "$WORK/dou" ] || fail "the archive has no dou executable"
chmod 755 "$WORK/dou"
"$WORK/dou" --version </dev/null >/dev/null 2>&1 || fail "the downloaded dou does not run on this Mac"

mkdir -p "$DIR"
PREVIOUS=""
[ -x "$DIR/dou" ] && PREVIOUS="$("$DIR/dou" --version </dev/null 2>/dev/null || true)"
cp "$WORK/dou" "$DIR/.dou.new"
mv -f "$DIR/.dou.new" "$DIR/dou"
VERSION="$("$DIR/dou" --version </dev/null)"
printf 'Installed dou %s to %s/dou\n' "$VERSION" "$DIR"

case ":$PATH:" in
    *":$DIR:"*) ;;
    *)
        printf '\n%s is not on your PATH. Add it with:\n' "$DIR"
        printf '  echo '"'"'export PATH="%s:$PATH"'"'"' >> ~/.zshrc && source ~/.zshrc\n' "$DIR"
        ;;
esac

if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$VERSION" ]; then
    printf '\nUpdated from %s. If the background service is running, restart it with: dou start\n' "$PREVIOUS"
else
    printf '\nNext: dou login, then dou start and dou connect claude\n'
fi
