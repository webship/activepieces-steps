#!/usr/bin/env bash
# Remove the demo of a line (its containers, its network, its files):   bash .github/scripts/remove-demo.sh <line>
set -uo pipefail
LINE="${1:-0.94.0-hotfix.1}"
case "${LINE}" in 0.94.0-hotfix.1|0.93.0) ;; *) echo "No line ${LINE}: the demo has 0.94.0-hotfix.1 and 0.93.0." ; exit 1 ;; esac
ROOT="$(cd "$(dirname "$0")/../.." && pwd)" ; TAG="${LINE//./-}" ; NAME="activepieces-steps-${TAG}"
docker rm -f "${NAME}" "${NAME}-db" > /dev/null 2>&1 ; docker network rm "${NAME}-net" > /dev/null 2>&1
rm -rf "${ROOT}/demo-app/${TAG}"
echo "The demo of the Community Edition ${LINE} is removed."
