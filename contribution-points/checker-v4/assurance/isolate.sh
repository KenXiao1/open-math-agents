#!/usr/bin/env bash
# Linux x86_64. Isolate already-staged private research files; no live source reads.
set -euo pipefail
D=$(cd -P -- "$(dirname -- "$0")/.." && pwd)
[[ $(uname -sm) == 'Linux x86_64' ]] || { echo 'HOLD: Linux x86_64 isolation required' >&2; exit 2; }
node=$(realpath -- "${LTS_NODE:-$(command -v node)}")
py=$(realpath -- "${LTS_PYTHON:-/usr/bin/python3}")
std=$("$py" -I -S -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')
[[ "$std" == /usr/lib/python3.13 ]] || { echo 'HOLD: Linux system Python 3.13 runtime path expected' >&2; exit 2; }
filter="$D/assurance/socket-deny.bpf"
[[ $(sha256sum -- "$filter" | cut -d' ' -f1) == 02b378ee4adcd8e0fd419e1276a6b22d350967d22e08e6fe1098ff12f30f24f7 ]]
case "${1-}" in
  node) bin=/usr/bin/node;;
  python) bin=/usr/bin/python3;;
  *) echo 'Usage: isolate.sh <node|python> <staged-relative-entry> [args...]' >&2; exit 2;;
esac
shift
[[ "${1-}" =~ ^(runtime|assurance|independent|core|adapter|capture|corpus|engine|fidelity|integration|valuation|prior-v3)/[a-zA-Z0-9._/-]+$ && "${1-}" != *..* && -f "$D/$1" ]] || { echo 'Unknown staged entry' >&2; exit 2; }
scratch=()
if [[ "$bin" == /usr/bin/node && "$1" == runtime/test-controls.mjs ]]; then
  # Fictional installer controls only; never grant real reader a write mount.
  scratch=(--tmpfs /tmp)
fi
if [[ "$bin" == /usr/bin/python3 ]]; then set -- -I -S -B "$@"; fi
exec 9< "$filter"
exec /usr/bin/timeout 120s /usr/bin/unshare -Urn -- /usr/bin/bwrap --unshare-all --share-net --die-with-parent --new-session --cap-drop ALL \
    --clearenv --setenv HOME /nonexistent --setenv PATH /usr/bin --setenv LANG C \
    --dir /usr --dir /usr/bin --dir /usr/lib --dir /usr/lib64 \
    --ro-bind "$node" /usr/bin/node --ro-bind "$py" /usr/bin/python3 \
    --ro-bind "$std" "$std" --ro-bind /usr/lib/x86_64-linux-gnu /usr/lib/x86_64-linux-gnu \
    --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
    --ro-bind "$(realpath /lib64/ld-linux-x86-64.so.2)" /usr/lib64/ld-linux-x86-64.so.2 \
    --dev /dev "${scratch[@]}" --proc /proc --remount-ro /proc --ro-bind "$D" /work --remount-ro / --seccomp 9 \
    --chdir /work "$bin" "$@"
