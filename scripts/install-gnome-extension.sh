#!/usr/bin/env bash
set -euo pipefail

UUID="catcursor@xianxianxianyu.github.io"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="${REPO_ROOT}/packages/gnome-extension"
DEST_BASE="${HOME}/.local/share/gnome-shell/extensions"
DEST_DIR="${DEST_BASE}/${UUID}"

MODE="${1:-symlink}"

mkdir -p "${DEST_BASE}"

if [[ -L "${DEST_DIR}" || -d "${DEST_DIR}" ]]; then
  rm -rf "${DEST_DIR}"
fi

if [[ "${MODE}" == "--copy" ]]; then
  mkdir -p "${DEST_DIR}"
  cp "${SRC_DIR}/metadata.json" "${SRC_DIR}/extension.js" "${SRC_DIR}/prefs.js" "${DEST_DIR}/"
  echo "Copied catcursor GNOME Shell extension to: ${DEST_DIR}"
else
  ln -s "${SRC_DIR}" "${DEST_DIR}"
  echo "Symlinked catcursor GNOME Shell extension to: ${DEST_DIR}"
fi

echo ""
echo "Next steps (does not restart your live GNOME session automatically):"
echo "  1. Enable via: gnome-extensions enable ${UUID}"
echo "  2. On Wayland, log out & log back in once if GNOME Shell has not yet discovered the new UUID."
echo "  3. Look for the paw icon (🐾) in the top bar to pick from all 6 pets."
