#!/bin/sh
# Installs Privytics on this server, or updates it.
#
#   curl -fsSL https://github.com/sergiarguimbau/privytics/releases/latest/download/install.sh | sh
#
# It asks for one thing: the address. It writes docker-compose.yml and .env to
# one folder and starts them with Docker. Run it again to update.
#
# To answer in advance:
#   PRIVYTICS_URL    https://analytics.example.com, or http://localhost to try it
#   PRIVYTICS_PORT   a free local port, if your own web server handles HTTPS
#   PRIVYTICS_DIR    the folder (default: ~/privytics-server)
set -eu

SOURCE="${PRIVYTICS_SOURCE:-https://github.com/sergiarguimbau/privytics/releases/latest/download}"
GUIDE="https://privytics.com/blog/self-host-privytics"
# The first start creates two databases, which a small server does slowly.
START_TIMEOUT_SECONDS=900
REACH_ATTEMPTS=20

fail() {
  echo "error: $*" >&2
  exit 1
}

secret() {
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

check_docker() {
  command -v curl >/dev/null 2>&1 || fail "curl is required"
  command -v docker >/dev/null 2>&1 ||
    fail "Docker is not installed. Get it from https://docs.docker.com/engine/install/ and run this again."
  docker info >/dev/null 2>&1 ||
    fail "Docker is not running, or this user may not use it. Start it, or run this again as root."
  docker compose version >/dev/null 2>&1 ||
    fail "Docker Compose is missing. See https://docs.docker.com/compose/install/linux/"
}

ask_url() {
  # Under `curl | sh` stdin is this script, so the question goes to the terminal.
  (: </dev/tty) 2>/dev/null ||
    fail "set PRIVYTICS_URL, for example: curl -fsSL $SOURCE/install.sh | PRIVYTICS_URL=https://analytics.example.com sh"
  printf 'Address for Privytics, such as https://analytics.example.com\n(or http://localhost to try it on this computer): ' >/dev/tty
  read -r PRIVYTICS_URL </dev/tty
}

# Prints the lines of .env that depend on the address.
address_settings() {
  url="${PRIVYTICS_URL%/}"
  case "$url" in
    http://* | https://*) ;;
    localhost*) url="http://$url" ;;
    *) url="https://$url" ;;
  esac
  host="${url#*://}"
  port=""
  case "$host" in
    *:*)
      port="${host##*:}"
      host="${host%:*}"
      ;;
  esac
  case "$host" in
    "" | *[!A-Za-z0-9.-]*) fail "\"$PRIVYTICS_URL\" is not an address like https://analytics.example.com" ;;
  esac
  case "$port${PRIVYTICS_PORT:-}" in
    *[!0-9]*) fail "a port is a number" ;;
  esac

  echo "PRIVYTICS_URL=$url"
  if [ -n "${PRIVYTICS_PORT:-}" ]; then
    # Your own web server handles HTTPS and forwards everything to this port.
    echo "SITE_ADDRESS=:80"
    echo "HTTP_BIND=127.0.0.1:$PRIVYTICS_PORT"
    echo "HTTPS_BIND=127.0.0.1:"
    echo "TRUSTED_PROXIES=private_ranges"
  elif [ "$url" != "${url#http://}" ]; then
    [ "$host" != localhost ] || port="127.0.0.1:${port:-80}"
    echo "SITE_ADDRESS=:80"
    echo "HTTP_BIND=${port:-80}"
    echo "HTTPS_BIND=127.0.0.1:"
  elif [ -n "$port" ]; then
    fail "leave out the port. If your own web server handles HTTPS, set PRIVYTICS_PORT too: $GUIDE"
  fi
}

# A second install would share the data of the first one, with a new password
# that does not open it.
check_first_install() {
  ! docker volume inspect privytics-server_postgres >/dev/null 2>&1 || fail "Privytics is already installed on this server, but not in $dir.
If it is in another folder, run this again with PRIVYTICS_DIR set to that folder, as the user who installed it.
If $dir/.env was lost, put it back from your copy.
To start over and delete all its data: docker compose -p privytics-server down --volumes; docker volume rm -f privytics-server_postgres privytics-server_clickhouse"
}

new_settings() {
  host="$(echo "$address" | sed -n 's#^PRIVYTICS_URL=[a-z]*://\([^:]*\).*#\1#p')"
  cat <<ENV

# Settings of this Privytics server. Keep a copy somewhere else: without these
# secrets a backup of the data is not complete.
# After a change, run: docker compose up -d

# Written by the installer. Do not change them.
POSTGRES_PASSWORD=$(secret)
ENCRYPTION_KEY=$(secret)
AUTH_SECRET=$(secret)
COOKIE_SECRET=$(secret)

# The first account is always allowed. After that, people need an invitation,
# unless this is true.
ALLOW_REGISTRATION=false
ALLOW_INVITATION=true

# Email, for password resets and alerts. Use Resend or your own SMTP server.
EMAIL_SENDER=no-reply@$host
#RESEND_API_KEY=
#SMTP_HOST=
#SMTP_PORT=587
# Keep the single quotes: without them a \$ in the password is lost.
#SMTP_USER=''
#SMTP_PASS=''

# The AI assistant works with your own key from either provider.
#ANTHROPIC_API_KEY=
#OPENAI_API_KEY=

# Countries and cities come from MaxMind's free GeoLite2 data, downloaded from a
# community copy on GitHub. With a free key from maxmind.com, from MaxMind itself.
#MAXMIND_LICENSE_KEY=
ENV
}

# Writes .env, or changes only the address in the one that is there.
write_env() {
  [ -n "${PRIVYTICS_URL:-}" ] || ask_url
  address="$(address_settings)"
  if [ -f .env ]; then
    rest="$(grep -Ev '^(PRIVYTICS_URL|SITE_ADDRESS|HTTP_BIND|HTTPS_BIND|TRUSTED_PROXIES)=' .env)"
  else
    rest="$(new_settings)"
  fi
  printf '%s\n%s\n' "$address" "$rest" >.env.new
  mv .env.new .env
}

# The certificate and the first page need a moment after the services are up.
wait_until_reachable() {
  attempt=0
  until curl -fsS -o /dev/null --max-time 5 "$1/api/healthcheck" 2>/dev/null; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt "$REACH_ATTEMPTS" ] || return 1
    sleep 3
  done
}

main() {
  check_docker

  dir="${PRIVYTICS_DIR:-$HOME/privytics-server}"
  new=1
  if [ -f "$dir/.env" ]; then
    grep -q '^PRIVYTICS_URL=' "$dir/.env" ||
      fail "$dir holds something else. Choose another folder with PRIVYTICS_DIR."
    new=0
  elif [ -d "$dir" ] && [ -n "$(ls -A "$dir")" ]; then
    fail "$dir is not empty. Choose another folder with PRIVYTICS_DIR."
  else
    check_first_install
  fi

  umask 077
  mkdir -p "$dir"
  cd "$dir"
  if [ "$new" = 1 ] || [ -n "${PRIVYTICS_URL:-}" ]; then
    write_env
  fi
  # Compose prefers these to the ones in .env, which are cleaned up.
  unset PRIVYTICS_URL PRIVYTICS_PORT POSTGRES_PASSWORD SITE_ADDRESS HTTP_BIND HTTPS_BIND TRUSTED_PROXIES
  curl -fsSL "$SOURCE/docker-compose.yml" -o docker-compose.yml.new ||
    fail "could not download docker-compose.yml from $SOURCE"
  docker compose --file docker-compose.yml.new config --quiet ||
    fail "Docker Compose does not accept the configuration. It needs version 2.23.1 or newer; this is $(docker compose version --short)."
  mv docker-compose.yml.new docker-compose.yml

  # A new install downloads the images when it starts.
  [ "$new" = 1 ] || docker compose pull
  if [ "$new" = 1 ]; then
    echo "Starting Privytics. The first time takes a few minutes."
  else
    echo "Updating Privytics."
  fi
  docker compose up --detach --wait --wait-timeout "$START_TIMEOUT_SECONDS" ||
    fail "Privytics did not start. To see why: cd $dir && docker compose ps && docker compose logs --tail 50
If ports 80 or 443 are already in use on this server, see $GUIDE
On your own computer, use another port: run this again with PRIVYTICS_URL=http://localhost:8080"

  url="$(sed -n 's/^PRIVYTICS_URL=//p' .env)"
  if grep -q '^TRUSTED_PROXIES=' .env; then
    echo "Your own web server must send $url to http://$(sed -n 's/^HTTP_BIND=//p' .env). Examples: $GUIDE"
  elif ! wait_until_reachable "$url"; then
    echo "Privytics is running, but $url does not answer yet."
    echo "Check that the domain points to this server and that ports 80 and 443 are open."
  fi
  echo
  echo "Privytics is running: $url"
  [ "$new" = 0 ] ||
    echo "Create your account now, before anyone else does: $url/onboarding"
  echo "Its files are in $dir. Keep a copy of .env."
  echo "To update, run this installer again${PRIVYTICS_DIR:+ with PRIVYTICS_DIR=$dir}."
}

# Everything runs from here, so a half-downloaded script does nothing.
main
