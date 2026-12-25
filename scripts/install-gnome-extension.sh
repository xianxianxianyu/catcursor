#!/usr/bin/env bash
set -euo pipefail

UUID="catcursor@xianxianxianyu.github.io"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="${REPO_ROOT}/packages/gnome-extension"
DEST_BASE="${HOME}/.local/share/gnome-shell/extensions"
DEST_DIR="${DEST_BASE}/${UUID}"

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}"

MODE="${1:---pack}"

mkdir -p "${DEST_BASE}"

if [[ "${MODE}" == "--symlink" ]]; then
  if [[ -L "${DEST_DIR}" || -d "${DEST_DIR}" ]]; then
    rm -rf "${DEST_DIR}"
  fi
  ln -s "${SRC_DIR}" "${DEST_DIR}"
  echo "Symlinked catcursor GNOME Shell extension to: ${DEST_DIR}"
elif [[ "${MODE}" == "--copy" ]] || ! command -v gnome-extensions >/dev/null 2>&1; then
  if [[ -L "${DEST_DIR}" || -d "${DEST_DIR}" ]]; then
    rm -rf "${DEST_DIR}"
  fi
  mkdir -p "${DEST_DIR}"
  cp "${SRC_DIR}/metadata.json" "${SRC_DIR}/extension.js" "${SRC_DIR}/prefs.js" "${DEST_DIR}/"
  echo "Copied catcursor GNOME Shell extension to: ${DEST_DIR}"
else
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "${TMP_DIR}"' EXIT
  gnome-extensions pack --force --out-dir "${TMP_DIR}" "${SRC_DIR}"
  BUNDLE="${TMP_DIR}/${UUID}.shell-extension.zip"
  if [[ ! -f "${BUNDLE}" ]]; then
    echo "Error: expected packed bundle not found at ${BUNDLE}" >&2
    exit 1
  fi
  # Remove any previous symlink so gnome-extensions install replaces cleanly
  if [[ -L "${DEST_DIR}" ]]; then
    rm -f "${DEST_DIR}"
  fi
  gnome-extensions install --force "${BUNDLE}"
  echo "Packed and installed catcursor GNOME Shell extension via gnome-extensions CLI: ${DEST_DIR}"
fi

echo ""
echo "Next steps (never restarts or kills your live gnome-shell session):"
echo "  1. Enable via: gnome-extensions enable ${UUID}"
echo "  2. Inspect status: gnome-extensions info ${UUID}"
echo "  3. On Wayland, log out & log back in once if GNOME Shell has not yet discovered a newly installed UUID."
echo "  4. Click the paw icon (🐾) in the top bar to switch pets, mode, size, or pause/resume."
