#!/bin/bash
# Nation 965's session server, put on a computer that runs other things as well (Ubuntu, systemd). Run it again to update it.
#
#   install.sh             everything into /opt/nation965, with its own Node; listening on 127.0.0.1:7100, inside this computer only
#   install.sh web NAME    then its secure address, as one new file among nginx's sites, with a certificate from Let's Encrypt (NAME has to point at this computer already)
#   install.sh remove      all of it gone again (the certificate stays: certbot delete)
#
# Nothing that's already here is changed: not the Node other apps use, not their ports, not nginx's other sites, not the firewall.
# There are no secrets in it: players are checked with Supabase's public keys.
set -euo pipefail
DIR=/opt/nation965; PORT=7100; NAME=nation965
NODE=v24.24.0; SUM=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17
FROM=${FROM:-https://raw.githubusercontent.com/almailgroup/Nation965/main/server}
die() { echo "STOPPED: $*" >&2; exit 1; }
main() {
  [ "$(id -u)" = 0 ] || die "run it as root"
  case "${1:-install}" in install) install_it;; web) web_it "${2:-}";; remove) remove_it;; *) die "install, web NAME or remove";; esac
}
install_it() {
  [ "$(uname -m)" = x86_64 ] || die "this isn't a 64-bit Intel or AMD computer"
  command -v systemctl > /dev/null || die "there's no systemd here"
  # (the port's ours, or nobody's)
  if ! systemctl is-active -q $NAME.socket && ss -Hltn "sport = :$PORT" | grep -q .; then die "port $PORT is already used by something else"; fi
  if [ -e $DIR ] && [ ! -e $DIR/.nation965 ]; then die "$DIR is there already and isn't this server's"; fi
  id $NAME > /dev/null 2>&1 || useradd --system --no-create-home --home-dir $DIR --shell /usr/sbin/nologin $NAME
  mkdir -p $DIR; touch $DIR/.nation965; local tmp; tmp=$(mktemp -d); trap "rm -rf '$tmp'" EXIT
  if [ "$($DIR/node/bin/node -v 2> /dev/null || true)" != $NODE ]; then
    echo "Node $NODE, for this server alone ..."
    curl -fsSL "https://nodejs.org/dist/$NODE/node-$NODE-linux-x64.tar.xz" -o "$tmp/node.tar.xz"
    echo "$SUM  $tmp/node.tar.xz" | sha256sum -c --quiet - || die "the Node download isn't what it should be"
    mkdir "$tmp/node"; tar -xJf "$tmp/node.tar.xz" -C "$tmp/node" --strip-components=1 --no-same-owner; rm -rf $DIR/node; mv "$tmp/node" $DIR/node
  fi
  echo "The server ..."
  mkdir "$tmp/server"; for f in package.json package-lock.json server.mjs session.mjs who.mjs; do curl -fsSL "$FROM/$f" -o "$tmp/server/$f"; done
  (cd "$tmp/server"; PATH=$DIR/node/bin:$PATH npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error --cache "$tmp/npm")
  rm -rf $DIR/server; mv "$tmp/server" $DIR/server; chown -R root:root $DIR; chmod -R go=rX $DIR
  curl -fsSL "$FROM/deploy/$NAME.socket" -o /etc/systemd/system/$NAME.socket; curl -fsSL "$FROM/deploy/$NAME.service" -o /etc/systemd/system/$NAME.service
  systemctl daemon-reload; systemctl stop $NAME.service 2> /dev/null || true; systemctl enable -q $NAME.socket; systemctl restart $NAME.socket
  local s; s=$(curl -fsS -m 15 http://127.0.0.1:$PORT/status) || { journalctl -u $NAME -n 20 --no-pager; die "it doesn't answer"; }
  echo "It answers: $s"; echo "DONE. It's in $DIR, on 127.0.0.1:$PORT. It stops when nobody's playing and starts by itself when somebody comes."
}
web_it() {
  local host=$1; [[ $host =~ ^[a-z0-9.-]+\.[a-z]+$ ]] || die "which name? (install.sh web play.example.com)"
  command -v nginx > /dev/null || die "nginx isn't here"; command -v certbot > /dev/null || die "certbot isn't here (it gets the certificate)"
  nginx -t 2> /dev/null || die "nginx's own settings have a mistake in them already: nothing's been changed"
  local mine its all; mine=$(curl -4 -fsS -m 10 https://api.ipify.org)
  # (its own name is often given as 127.0.1.1 in /etc/hosts: asked of the outside)
  its=$(curl -fsS -m 10 "https://dns.google/resolve?name=$host&type=A" | grep -oE '"data":"[0-9.]+"' | grep -oE '[0-9.]+' | tail -1 || true)
  [ "$its" = "$mine" ] || die "$host points at '${its:-nothing}', and this computer is $mine"
  all=$(nginx -T 2> /dev/null)
  if [ ! -e /etc/nginx/sites-enabled/$NAME.conf ] && [ ! -e /etc/nginx/conf.d/$NAME.conf ] && grep -qE "^[[:space:]]*server_name([^;]*[[:space:]])?[[:space:]]*${host//./\\.}[;[:space:]]" <<< "$all"; then die "nginx has a site called $host already"; fi
  # (where its other sites are: a folder it really reads)
  if grep -qE "include[[:space:]]+[^;]*sites-enabled/\*;" <<< "$all"; then SITE=/etc/nginx/sites-enabled/$NAME.conf; elif grep -qE "include[[:space:]]+[^;]*sites-enabled/\*\.conf;" <<< "$all"; then SITE=/etc/nginx/sites-enabled/$NAME.conf; elif grep -qE "include[[:space:]]+[^;]*conf\.d/\*\.conf;" <<< "$all"; then SITE=/etc/nginx/conf.d/$NAME.conf; else die "nginx reads neither sites-enabled nor conf.d"; fi
  local v6=""; if grep -qE "listen[[:space:]]+\[::\]:443" <<< "$all"; then v6=yes; fi
  mkdir -p $DIR/web; chmod 755 $DIR/web
  if [ ! -e "/etc/letsencrypt/live/$host/fullchain.pem" ]; then
    site "$(plain "$host" "$v6")"
    certbot certonly --non-interactive --agree-tos --register-unsafely-without-email --webroot -w $DIR/web -d "$host" --cert-name "$host" --deploy-hook "systemctl reload nginx" || { rm -f "$SITE"; nginx -t 2> /dev/null && systemctl reload nginx; die "no certificate: the site's been taken away again"; }
  fi
  site "$(plain "$host" "$v6")
$(secure "$host" "$v6")"
  local s; sleep 1; s=$(curl -fsS -m 15 "https://$host/status") || die "https://$host/status doesn't answer (the site's in $SITE)"
  echo "It answers: $s"; echo "DONE. The address is wss://$host/play (its site is $SITE)"
}
SITE=""
# puts the site's file there and has nginx read it; if nginx won't have it, all's put back as it was
site() {
  local was=""; if [ -e "$SITE" ]; then was=$(cat "$SITE"); fi
  printf '%s\n' "$1" > "$SITE"
  if ! nginx -t 2> /tmp/nation965-nginx.txt; then cat /tmp/nation965-nginx.txt; if [ -n "$was" ]; then printf '%s\n' "$was" > "$SITE"; else rm -f "$SITE"; fi; die "nginx wouldn't take the site: it's been taken away again, and nothing else was touched"; fi
  systemctl reload nginx; sleep 1
}
plain() { cat <<EOT
# Nation 965's session server (server/deploy/install.sh made this; "install.sh remove" takes it away)
server {
  listen 80;${2:+
  listen [::]:80;}
  server_name $1;
  location /.well-known/acme-challenge/ { root $DIR/web; }
  location / { return 301 https://\$host\$request_uri; }
}
EOT
}
secure() { cat <<EOT
server {
  listen 443 ssl;${2:+
  listen [::]:443 ssl;}
  server_name $1;
  ssl_certificate /etc/letsencrypt/live/$1/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/$1/privkey.pem;
  access_log off;
  location = /play {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host \$host;
    proxy_read_timeout 90s;
    proxy_buffering off;
  }
  location = /status { proxy_pass http://127.0.0.1:$PORT; }
  location / { return 404; }
}
EOT
}
remove_it() {
  [ -e $DIR/.nation965 ] || die "it isn't here"
  systemctl disable -q --now $NAME.socket $NAME.service 2> /dev/null || true; rm -f /etc/systemd/system/$NAME.socket /etc/systemd/system/$NAME.service; systemctl daemon-reload
  rm -f /etc/nginx/sites-enabled/nation965.conf /etc/nginx/conf.d/nation965.conf; if nginx -t 2> /dev/null; then systemctl reload nginx; fi
  rm -rf /opt/nation965; userdel $NAME 2> /dev/null || true; echo "DONE. It's gone."
}
main "$@"
