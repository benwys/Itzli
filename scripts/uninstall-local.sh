#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  -h|--help)
    printf 'Usage: %s\n' "${0##*/}"
    exit 0
    ;;
  '') ;;
  *) printf 'Usage: %s\n' "${0##*/}" >&2; exit 2 ;;
esac

app_dir="$HOME/.local/lib/itzli"
launcher="$HOME/.local/bin/itzli"
data_root="${XDG_DATA_HOME:-$HOME/.local/share}"
desktop="$data_root/applications/itzli.desktop"
icons="$data_root/icons/hicolor"

if [[ -L "$app_dir" || ! -f "$app_dir/.itzli-local-install" ]]; then
  printf 'No installation managed by this script at %s.\n' "$app_dir"
  exit 0
fi

if [[ -f "$launcher" && ! -L "$launcher" ]] && grep -Fxq '# Managed by Itzli local installer.' "$launcher"; then
  rm -f -- "$launcher"
fi
rm -f -- "$desktop" "$icons/scalable/apps/itzli.svg"
for icon in "$app_dir"/share/itzli/icons/*.png; do
  [[ -f "$icon" ]] || continue
  size="${icon##*/}"
  rm -f -- "$icons/${size%.png}/apps/itzli.png"
done
rm -rf -- "$app_dir"
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${desktop%/*}" || true
fi
if [[ -d "$icons" ]] && command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache --ignore-theme-index --quiet "$icons" || true
fi

printf '%s\n' 'Uninstalled Itzli. Your settings and CSS snippets are still available.'
