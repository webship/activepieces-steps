#!/usr/bin/env bash
# The demo of this pack's own suite: the Community Edition of a release, from its official image on GHCR by digest (the
# app and its worker in one container, capped at 4 GB: it starts at about 1.3 GB and came to 2.6 GB with the piece
# sync and two runs of the suite; a 2 GB cap stopped it once), with PostgreSQL by digest beside it (512 MB), on a network of their own, at 127.0.0.1 only.
# The first account signed up is the platform's administrator; the member joins by an invitation the administrator
# makes. Their passwords come from a file only you can read (one line), never from a command line; without one, the
# demo password of cucumber.js is used: the demo answers on 127.0.0.1 only.
#   [ACTIVEPIECES_DEMO_PASSWORD_FILE=…] bash .github/scripts/build-demo.sh <line>   (0.94.0-hotfix.1, 0.93.0)
set -uo pipefail
LINE="${1:-0.94.0-hotfix.1}"
case "${LINE}" in
  0.94.0-hotfix.1) IMAGE='ghcr.io/activepieces/activepieces@sha256:a5c27a6de7f3de4ba0192f43a0e6860f83254fb43b2bf5ab83965c44cc97d132' ;;
  0.93.0) IMAGE='ghcr.io/activepieces/activepieces@sha256:151c2a4326c30a6a8086297136644da9b58072212c35bca7c87dcb5724e7d687' ;;
  *) echo "No line ${LINE}: the demo has 0.94.0-hotfix.1 and 0.93.0." ; exit 1 ;;
esac
PG='docker.io/library/postgres@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73'   # 17.12-alpine
PORT="${ACTIVEPIECES_DEMO_PORT:-8792}"
URL="http://127.0.0.1:${PORT}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TAG="${LINE//./-}" ; NAME="activepieces-steps-${TAG}" ; NET="${NAME}-net" ; DIR="${ROOT}/demo-app/${TAG}"
docker rm -f "${NAME}" "${NAME}-db" > /dev/null 2>&1 ; docker network rm "${NET}" > /dev/null 2>&1
rm -rf "${DIR}" ; mkdir -p "${DIR}" ; chmod 700 "${DIR}"
umask 077
if [ -n "${ACTIVEPIECES_DEMO_PASSWORD_FILE:-}" ] ; then
  [ -s "${ACTIVEPIECES_DEMO_PASSWORD_FILE}" ] || { echo "ACTIVEPIECES_DEMO_PASSWORD_FILE names no file with a password in it." ; exit 1 ; }
  tr -d '\n' < "${ACTIVEPIECES_DEMO_PASSWORD_FILE}" > "${DIR}/password"
else
  printf '%s' 'dD.123123ddd' > "${DIR}/password"
fi
DBPASS="$(openssl rand -hex 24)"
printf 'POSTGRES_USER=activepieces\nPOSTGRES_DB=activepieces\nPOSTGRES_PASSWORD=%s\n' "${DBPASS}" > "${DIR}/db.env"
{ echo 'AP_EDITION=ce' ; echo 'AP_TELEMETRY_ENABLED=false' ; echo 'AP_REDIS_TYPE=MEMORY'
  echo "AP_FRONTEND_URL=${URL}" ; echo "AP_ENCRYPTION_KEY=$(openssl rand -hex 16)" ; echo "AP_JWT_SECRET=$(openssl rand -hex 32)"
  echo 'AP_DB_TYPE=POSTGRES' ; echo 'AP_POSTGRES_HOST=db' ; echo 'AP_POSTGRES_PORT=5432' ; echo 'AP_POSTGRES_DATABASE=activepieces'
  echo 'AP_POSTGRES_USERNAME=activepieces' ; echo "AP_POSTGRES_PASSWORD=${DBPASS}" ; } > "${DIR}/app.env"
unset DBPASS
docker network create "${NET}" > /dev/null || exit 1
docker run -d --name "${NAME}-db" --network "${NET}" --network-alias db --memory 512m --memory-swap 512m \
  --env-file "${DIR}/db.env" "${PG}" > /dev/null || exit 1
for i in $(seq 1 60) ; do docker exec "${NAME}-db" pg_isready -U activepieces -q && break ; sleep 1 ; done
docker run -d --name "${NAME}" --network "${NET}" --memory 4g --memory-swap 4g -p "127.0.0.1:${PORT}:80" \
  --env-file "${DIR}/app.env" "${IMAGE}" > /dev/null || exit 1
for i in $(seq 1 150) ; do curl -sf "${URL}/api/v1/flags" > /dev/null && break ; sleep 2 ; done
curl -sf "${URL}/api/v1/flags" > /dev/null || { echo "The demo of ${LINE} did not answer." ; docker logs --tail 40 "${NAME}" 2>&1 | sed -E 's/eyJ[A-Za-z0-9._-]+/…/g' ; exit 1 ; }

# The accounts, through the platform's own API: the bodies and the session header go through files of ${DIR}.
python3 - "${DIR}" <<'PY'
import json, sys, urllib.request
d = sys.argv[1]
url = open(f'{d}/app.env').read().split('AP_FRONTEND_URL=')[1].split('\n')[0]
password = open(f'{d}/password').read()
def call(method, path, data, token=None):
    req = urllib.request.Request(url + path, method=method, data=json.dumps(data).encode(), headers={'content-type': 'application/json', **({'authorization': f'Bearer {token}'} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        return e.code, {}
def person(first, email):
    return {'firstName': first, 'lastName': 'Demo', 'email': email, 'password': password, 'trackEvents': False, 'newsLetter': False}
status, admin = call('POST', '/api/v1/authentication/sign-up', person('Administrator', 'administrator@example.com'))
if status != 200: sys.exit(f'The administrator was not made (the platform answered {status}).')
status, inv = call('POST', '/api/v1/user-invitations', {'type': 'PLATFORM', 'email': 'member@example.com', 'platformRole': 'MEMBER'}, admin['token'])
if status not in (200, 201) or 'link' not in inv: sys.exit(f'The member was not invited (the platform answered {status}).')
token = inv['link'].split('token=')[1].split('&')[0]
status, _ = call('POST', '/api/v1/user-invitations/accept', {'invitationToken': token})
status, _ = call('POST', '/api/v1/authentication/sign-up', person('Member', 'member@example.com'))
if status != 200: sys.exit(f'The member was not made (the platform answered {status}).')
print('The demo: administrator@example.com (platform admin) and member@example.com (member).')
PY
[ $? -eq 0 ] || exit 1

# At its first start the platform fetches the pieces' metadata: the suite needs Webhook and Activepieces Platform (its
# connection's form). Code, Router and Loop are built in.
for piece in webhook activepieces ; do
  for i in $(seq 1 200) ; do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "${URL}/api/v1/pieces/@activepieces/piece-${piece}")" = 200 ] && break ; sleep 3
  done
done
if [ "$(curl -s -o /dev/null -w '%{http_code}' "${URL}/api/v1/pieces/@activepieces/piece-activepieces")" = 200 ] ; then
  echo "The demo of the Community Edition ${LINE} is up at ${URL}." ; exit 0
fi
echo "The demo of ${LINE} answers, but has not listed its pieces yet." ; exit 1
