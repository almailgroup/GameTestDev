#!/bin/bash
# Nation 965's session server, put on a computer that runs other things as well (Ubuntu, systemd). Run it again to update it.
#
#   install.sh             everything into /opt/nation965, with its own Node; listening on 127.0.0.1:7100, inside this computer only
#   install.sh web NAME    then its secure address, as a site of CloudPanel's own (NAME has to point at this computer already)
#   install.sh remove      all of it gone again (not the site: that's CloudPanel's to delete)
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
  command -v clpctl > /dev/null || die "CloudPanel's clpctl isn't here"
  local mine its; mine=$(curl -4 -fsS -m 10 https://api.ipify.org); its=$(getent ahostsv4 "$host" | awk 'NR==1 { print $1 }')
  # (its own name is often given as 127.0.1.1 in /etc/hosts: asked of the outside then)
  case "$its" in 127.*|"") its=$(curl -fsS -m 10 "https://dns.google/resolve?name=$host&type=A" | grep -oE '"data":"[0-9.]+"' | grep -oE '[0-9.]+' | tail -1 || true);; esac
  [ "$its" = "$mine" ] || die "$host points at '${its:-nothing}', and this computer is $mine"
  if grep -rlqE "server_name[^;]*[[:space:]]$host[;[:space:]]" /etc/nginx/sites-enabled/ 2> /dev/null; then echo "There's a site called $host already: left as it is."
  else clpctl site:add:reverse-proxy --domainName="$host" --reverseProxyUrl="http://127.0.0.1:$PORT" --siteUser=nation965web --siteUserPassword="$(head -c 24 /dev/urandom | base64 | tr -d '/+=')"; fi
  clpctl lets-encrypt:install:certificate --domainName="$host"
  curl -fsS -m 15 "https://$host/status" && echo && echo "DONE. The address is wss://$host/play"
}
remove_it() {
  [ -e $DIR/.nation965 ] || die "it isn't here"
  systemctl disable -q --now $NAME.socket $NAME.service 2> /dev/null || true; rm -f /etc/systemd/system/$NAME.socket /etc/systemd/system/$NAME.service; systemctl daemon-reload
  rm -rf /opt/nation965; userdel $NAME 2> /dev/null || true; echo "DONE. It's gone."
}
main "$@"
