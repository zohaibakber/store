#!/usr/bin/env bash
set -euo pipefail

VERSION="0.4.0"
ENTRY="desktop.main"
OUT_DIR="dist-package/linux"
WGPU_SO="${WGPU_NATIVE_SO:-/usr/local/lib/libwgpu_native.so}"
BLOOD_BIN=""
PREBUILT_BIN=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --entry) ENTRY="$2"; shift 2 ;;
    --out-dir) OUT_DIR="$2"; shift 2 ;;
    --wgpu) WGPU_SO="$2"; shift 2 ;;
    --blood) BLOOD_BIN="$2"; shift 2 ;;
    --binary) PREBUILT_BIN="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

if [[ -z "$BLOOD_BIN" ]]; then
  if [[ -x "$HOME/.cache/store-blood-port/bin/bl" ]]; then
    BLOOD_BIN="$HOME/.cache/store-blood-port/bin/bl"
  else
    BLOOD_BIN="blood"
  fi
fi

mkdir -p "$OUT_DIR"
APPDIR="$OUT_DIR/AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin/fonts" "$APPDIR/usr/lib"

BIN_OUT="$APPDIR/usr/bin/tabaaq"
if [[ -n "$PREBUILT_BIN" ]]; then
  cp "$PREBUILT_BIN" "$BIN_OUT"
else
  RELEASE="$ROOT/pkg/desktop/release.blood"
  cp "$RELEASE" "$OUT_DIR/release.blood.keep"
  sed -i "s/^pub const VERSION: str = .*/pub const VERSION: str = \"$VERSION\"/" "$RELEASE"
  built=0
  "$BLOOD_BIN" build "$ENTRY" -o "$BIN_OUT" || built=$?
  mv "$OUT_DIR/release.blood.keep" "$RELEASE"
  [[ $built -eq 0 ]] || exit "$built"
  grep -aqF -- "$VERSION" "$BIN_OUT" || { echo "the app does not carry version $VERSION" >&2; exit 1; }
fi
chmod 0755 "$BIN_OUT"

cp "$ROOT"/pkg/kit/fonts/*.ttf "$APPDIR/usr/bin/fonts/"

if [[ ! -f "$WGPU_SO" ]]; then
  echo "missing libwgpu_native.so at $WGPU_SO" >&2
  exit 1
fi
cp "$WGPU_SO" "$APPDIR/usr/lib/libwgpu_native.so"
chmod 0755 "$APPDIR/usr/lib/libwgpu_native.so"

for icon_path in "$ROOT"/apps/desktop/assets/prod/icons/*.png; do
  size="$(basename "$icon_path" .png)"
  mkdir -p "$APPDIR/usr/share/icons/hicolor/${size}/apps"
  cp "$icon_path" "$APPDIR/usr/share/icons/hicolor/${size}/apps/tabaaq.png"
done
cp "$ROOT/apps/desktop/assets/prod/icons/256x256.png" "$APPDIR/tabaaq.png"
ln -sf tabaaq.png "$APPDIR/.DirIcon"

cat > "$APPDIR/Tabaaq.desktop" <<'EOF'
[Desktop Entry]
Name=Tabaaq
Comment=Tabaaq inventory desktop app
Exec=tabaaq %U
Terminal=false
Type=Application
Icon=tabaaq
StartupWMClass=Tabaaq
Categories=Office;
EOF

cat > "$APPDIR/AppRun" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export LD_LIBRARY_PATH="$HERE/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export STORE_FONTS="${STORE_FONTS:-$HERE/usr/bin/fonts}"
exec "$HERE/usr/bin/tabaaq" "$@"
EOF
chmod 0755 "$APPDIR/AppRun"

ARTIFACT="$OUT_DIR/Tabaaq-Linux-${VERSION}.AppImage"
rm -f "$ARTIFACT"

TOOL=""
CLEAN_TMP=""
if [[ -n "${APPIMAGETOOL:-}" && -x "$APPIMAGETOOL" ]]; then
  TOOL="$APPIMAGETOOL"
elif command -v appimagetool >/dev/null 2>&1; then
  TOOL="$(command -v appimagetool)"
elif [[ -x "$HOME/.cache/tauri/linuxdeploy-plugin-appimage.AppImage" ]]; then
  CLEAN_TMP="$(mktemp -d)"
  trap 'rm -rf "$CLEAN_TMP"' EXIT
  (
    cd "$CLEAN_TMP"
    "$HOME/.cache/tauri/linuxdeploy-plugin-appimage.AppImage" --appimage-extract >/dev/null
  )
  TOOL="$CLEAN_TMP/squashfs-root/usr/bin/appimagetool"
else
  echo "appimagetool not found (set APPIMAGETOOL or install appimagetool)" >&2
  exit 1
fi

ARCH=x86_64 APPIMAGE_EXTRACT_AND_RUN=1 "$TOOL" "$APPDIR" "$ARTIFACT"
chmod 0755 "$ARTIFACT"

python3 "$ROOT/tools/package/make-manifest.py" "$VERSION" "$ARTIFACT" "$OUT_DIR/latest-linux.yml"
echo "built $ARTIFACT"
