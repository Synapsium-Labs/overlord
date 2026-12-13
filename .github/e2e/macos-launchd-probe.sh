#!/bin/bash
# macos-launchd-probe.sh user|root <uid>
#
# TEMPORARY DIAGNOSTIC (effortless install wave 13, D-9600): measures why `launchctl bootstrap user/<uid>` answers
# `5: Input/output error` for the fresh user reached over an ssh login. It bootstraps small throwaway jobs that differ
# in one key each and prints launchctl's answer for each. Nothing of the product runs here. Bash 3.2 subset.
#   user: run as the fresh user, through the driver's ssh login.
#   root: run by the runner with sudo, after `user`: the same bootstrap as root for launchd's richer errors, and
#         launchd's own log lines about the probe labels.
set -u
mode="${1:-}"; uid="${2:-}"
[ -n "$uid" ] || { echo "usage: macos-launchd-probe.sh user|root <uid>" >&2; exit 2; }

say() { printf 'probe: %s\n' "$*"; }

# <file> <label> <extra keys...>
mkplist() {
  local f="$1" label="$2"; shift 2
  {
    echo '<?xml version="1.0" encoding="UTF-8"?>'
    echo '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">'
    echo '<plist version="1.0">'
    echo '<dict>'
    echo "  <key>Label</key><string>$label</string>"
    echo '  <key>ProgramArguments</key><array><string>/bin/sleep</string><string>300</string></array>'
    echo '  <key>RunAtLoad</key><true/>'
    local k
    for k in "$@"; do echo "  $k"; done
    echo '</dict>'
    echo '</plist>'
  } > "$f"
}

PRODUCT_KEYS='<key>KeepAlive</key><true/>|<key>ThrottleInterval</key><integer>3</integer>|<key>ProcessType</key><string>Background</string>|<key>EnvironmentVariables</key><dict><key>PATH</key><string>/usr/bin:/bin</string></dict>|<key>SoftResourceLimits</key><dict><key>Core</key><integer>0</integer></dict>|<key>HardResourceLimits</key><dict><key>Core</key><integer>0</integer></dict>'

variants() {
  # name|keys separated by |
  echo 'A-bare|'
  echo "B-processtype-bg|<key>ProcessType</key><string>Background</string>"
  echo "C-limitload-bg|<key>LimitLoadToSessionType</key><string>Background</string>"
  echo "D-limitload-aqua|<key>LimitLoadToSessionType</key><string>Aqua</string>"
  echo "E-limitload-array|<key>LimitLoadToSessionType</key><array><string>Aqua</string><string>Background</string></array>"
  echo "P-product|$PRODUCT_KEYS"
  echo "Q-product-limitload-bg|$PRODUCT_KEYS|<key>LimitLoadToSessionType</key><string>Background</string>"
}

if [ "$mode" = user ]; then
  say "id: $(id)"
  say "console owner: $(stat -f %Su /dev/console 2>&1)"
  say "managername: $(launchctl managername 2>&1) manageruid: $(launchctl manageruid 2>&1) managerpid: $(launchctl managerpid 2>&1)"
  launchctl print "gui/$uid" > /dev/null 2>&1; say "print gui/$uid rc=$?"
  launchctl print "user/$uid" > "${TMPDIR:-/tmp}/probe-user-domain.txt" 2>&1; say "print user/$uid rc=$?"
  sed -n '1,30p' "${TMPDIR:-/tmp}/probe-user-domain.txt" | sed 's/^/probe:   /'
  dir="$HOME/Library/LaunchAgents"; mkdir -p "$dir"
  variants | while IFS= read -r row; do
    name="${row%%|*}"; keys="${row#*|}"
    label="app.ccrc.probe.$name"; f="$dir/$label.plist"
    old_ifs="$IFS"; IFS='|'; set -- $keys; IFS="$old_ifs"
    mkplist "$f" "$label" "$@"
    plutil -lint "$f" > /dev/null 2>&1 || say "$name: plutil -lint refused the plist"
    for dom in "user/$uid" "gui/$uid"; do
      out="$(launchctl bootstrap "$dom" "$f" 2>&1)"; rc=$?
      state="$(launchctl print "$dom/$label" 2>/dev/null | sed -n 's/^[[:space:]]*state = //p' | head -1)"
      say "$name in $dom: bootstrap rc=$rc out=[$(printf '%s' "$out" | tr '\n' ' ')] state=[${state:-none}]"
      launchctl bootout "$dom/$label" > /dev/null 2>&1
    done
  done
  # The legacy verb chooses the domain itself.
  f="$dir/app.ccrc.probe.A-bare.plist"
  out="$(launchctl load "$f" 2>&1)"; rc=$?
  say "legacy load A-bare: rc=$rc out=[$(printf '%s' "$out" | tr '\n' ' ')] list=[$(launchctl list 2>/dev/null | grep app.ccrc.probe | tr '\n' ' ')]"
  launchctl unload "$f" > /dev/null 2>&1
  rm -f "$dir"/app.ccrc.probe.*.plist
  exit 0
fi

if [ "$mode" = root ]; then
  home=/Users/e2e-user; dir="$home/Library/LaunchAgents"
  sudo mkdir -p "$dir"
  variants | while IFS= read -r row; do
    name="${row%%|*}"; keys="${row#*|}"
    case "$name" in A-bare|C-limitload-bg|P-product|Q-product-limitload-bg) ;; *) continue ;; esac
    label="app.ccrc.probe.$name"; f="$dir/$label.plist"; t="$(mktemp)"
    old_ifs="$IFS"; IFS='|'; set -- $keys; IFS="$old_ifs"
    mkplist "$t" "$label" "$@"
    sudo cp "$t" "$f"; sudo chown e2e-user "$f"; sudo chmod 644 "$f"; rm -f "$t"
    out="$(sudo launchctl bootstrap "user/$uid" "$f" 2>&1)"; rc=$?
    say "root $name in user/$uid: bootstrap rc=$rc out=[$(printf '%s' "$out" | tr '\n' ' ')]"
    sudo launchctl bootout "user/$uid/$label" > /dev/null 2>&1
    sudo rm -f "$f"
  done
  f="$dir/app.ccrc.ccrc.plist"
  if [ -f "$f" ]; then
    say "root: the product job file:"
    sed 's/^/probe:   /' "$f"
    out="$(sudo launchctl bootstrap "user/$uid" "$f" 2>&1)"; rc=$?
    say "root product app.ccrc.ccrc in user/$uid: bootstrap rc=$rc out=[$(printf '%s' "$out" | tr '\n' ' ')]"
    sudo launchctl print "user/$uid/app.ccrc.ccrc" 2>&1 | sed -n '1,40p' | sed 's/^/probe:   /'
    sudo launchctl bootout "user/$uid/app.ccrc.ccrc" > /dev/null 2>&1
  fi
  say "launchd log lines naming the probe and the product labels (last 60 min):"
  sudo log show --last 60m --style compact --predicate 'eventMessage CONTAINS "app.ccrc"' 2>&1 | tail -n 120 | sed 's/^/probe:   /'
  exit 0
fi
echo "macos-launchd-probe.sh: mode is user or root, not '$mode'" >&2
exit 2
