#!/usr/bin/env bash
set -euo pipefail

set_default=false
case "${1:-}" in
  --set-default) set_default=true ;;
  -h|--help)
    printf 'Usage: %s [--set-default]\n' "${0##*/}"
    exit 0
    ;;
  '') ;;
  *) printf 'Usage: %s [--set-default]\n' "${0##*/}" >&2; exit 2 ;;
esac
if (( $# > 1 )); then
  printf 'Usage: %s [--set-default]\n' "${0##*/}" >&2
  exit 2
fi
if "$set_default" && ! command -v xdg-mime >/dev/null 2>&1; then
  printf '%s\n' '--set-default requires xdg-mime (xdg-utils).' >&2
  exit 1
fi

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
unpacked="$root/dist/linux-unpacked"
metadata="$unpacked/share/itzli"
app_dir="$HOME/.local/lib/itzli"
launcher="$HOME/.local/bin/itzli"
data_root="${XDG_DATA_HOME:-$HOME/.local/share}"
desktop="$data_root/applications/itzli.desktop"
icons="$data_root/icons/hicolor"

if [[ ! -x "$unpacked/itzli" || ! -f "$unpacked/resources/app.asar" || ! -f "$metadata/itzli.desktop" ]]; then
  printf '%s\n' 'Run pnpm dist in the Itzli checkout before installing.' >&2
  exit 1
fi
if [[ -L "$app_dir" || ( -e "$app_dir" && ! -f "$app_dir/.itzli-local-install" ) ]]; then
  printf 'Refusing to replace an unmanaged installation at %s.\n' "$app_dir" >&2
  exit 1
fi
if [[ -L "$launcher" ]] || {
  [[ -e "$launcher" ]] && { [[ ! -f "$launcher" ]] || ! grep -Fxq '# Managed by Itzli local installer.' "$launcher"; }
}; then
  printf 'Refusing to replace an unmanaged launcher at %s.\n' "$launcher" >&2
  exit 1
fi

mkdir -p -- "${app_dir%/*}"
stage="$(mktemp -d "${app_dir%/*}/.itzli.XXXXXX")"
cleanup() {
  if [[ -d "$stage/previous" && ! -e "$app_dir" ]]; then
    if ! mv -T -- "$stage/previous" "$app_dir"; then
      printf 'Previous installation remains at %s.\n' "$stage/previous" >&2
      return 1
    fi
  fi
  rm -rf -- "$stage"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

cp -a -- "$unpacked" "$stage/app"
touch -- "$stage/app/.itzli-local-install"
if [[ -d "$app_dir" ]]; then
  mv -T -- "$app_dir" "$stage/previous"
fi
mv -T -- "$stage/app" "$app_dir"
metadata="$app_dir/share/itzli"

cat > "$stage/launcher" <<'LAUNCHER'
#!/bin/sh
# Managed by Itzli local installer.
exec "$HOME/.local/lib/itzli/itzli" "$@"
LAUNCHER
install -Dm755 -- "$stage/launcher" "$launcher"
install -Dm644 -- "$metadata/itzli.desktop" "$desktop"

if [[ -f "$metadata/icon.svg" ]]; then
  install -Dm644 -- "$metadata/icon.svg" "$icons/scalable/apps/itzli.svg"
fi
for icon in "$metadata"/icons/*.png; do
  [[ -f "$icon" ]] || continue
  size="${icon##*/}"
  install -Dm644 -- "$icon" "$icons/${size%.png}/apps/itzli.png"
done

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${desktop%/*}" || true
fi
if [[ -d "$icons" ]] && command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache --ignore-theme-index --quiet "$icons" || true
fi
if "$set_default"; then
  xdg-mime default itzli.desktop text/markdown text/x-markdown
fi

printf 'Installed Itzli at %s.\n' "$launcher"
