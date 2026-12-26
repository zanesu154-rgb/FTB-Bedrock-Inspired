#!/bin/sh
# Railway's console is a login shell: it resets PATH and loses the folder with node.
# The running service (process 1) still has the right one. The rest are Railpack's usual places.
service=$( { tr '\0' '\n' </proc/1/environ | sed -n 's/^PATH=//p'; } 2>/dev/null )
PATH="$service:$PATH:/mise/shims"
for folder in /mise/installs/node/*/bin; do PATH="$PATH:$folder"; done
export PATH
cd "$(dirname "$0")" || exit 1
exec node --import tsx admin.mjs "$@"
