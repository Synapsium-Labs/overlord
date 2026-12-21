#!/usr/bin/env bash
# macos-user.sh <env-out> <intel|arm64>
#
# Makes the fresh admin user the macOS install-proof legs install as, and makes the hosted runner look like a clean
# machine to that user (effortless install wave 11, call 5008, D-9450, D-9470). Called by
# .github/workflows/install-e2e.yml's `macos` job, on a hosted macOS runner only: it adds a user, uninstalls formulae
# and changes the ownership of the brew prefix, so it must never run on a person's machine.
#
# It runs after brew's bash was installed for the build, and uninstalls that bash too, so this script stays in the
# bash 3.2 subset (no mapfile, no `local -A`, no `${x,,}`); the workflow starts it with /bin/bash.
#
# The driver reaches this user through an ssh login to localhost, which is what an ssh-only Mac really is. A process
# reached through sudo stays in the runner's own login session, where launchd refuses the install's user units
# (`Bootstrap failed: 5: Input/output error`), so neither sudo nor `launchctl asuser` reaches the user here, and nothing
# of the installer runs as root.
#
# What it does:
#   1. makes a random password (`openssl rand -hex 16`) and prints `::add-mask::<password>` BEFORE anything uses it, so
#      no log shows it;
#   2. `sudo sysadminctl -addUser e2e-user -password <pw> -admin -home /Users/e2e-user`, then
#      `sudo createhomedir -c -u e2e-user`; it checks with `id` that the user exists, and prints an `::error::` and
#      exits 1 when sysadminctl made none;
#   3. as the runner, `brew uninstall --ignore-dependencies --force` for each formula the bootstrap installs
#      (git bash tmux flock jq coreutils gh), so the one command has to install them (D-9450: a hosted runner is not a
#      clean machine); on `intel` also `node` and every installed `node@*`;
#   4. `sudo chown -R e2e-user "$(brew --prefix)"`: brew installs run as the person (D-9470) and refuse a prefix they
#      cannot write;
#   5. sets up the ssh login: an ed25519 key pair under $RUNNER_TEMP (runner-owned, private key mode 0600); the public
#      key as /Users/e2e-user/.ssh/authorized_keys, owned by e2e-user (directory 0700, file 0600); Remote Login on (when
#      127.0.0.1:22 does not answer: `launchctl enable` and `launchctl bootstrap` of system/com.openssh.sshd, an
#      "already bootstrapped" answer tolerated, the port judged afterwards, up to 30 s, or an `::error::` and exit 1);
#      e2e-user added to the group com.apple.access_ssh when it exists (Remote Login limited to named users admits only
#      that group); an ssh config file under $RUNNER_TEMP (Host e2e-mac, BatchMode yes); and the proof, `ssh -F <cfg>
#      e2e-mac true`, which must exit 0 or it prints an `::error::` with ssh's own words and exits 1;
#   6. on `intel` only, checks, through that same ssh login (sshd's clean environment, then the login shell's own PATH),
#      that no `node` is found (the private Node is what the install must use). When one is, it prints
#      `::error::Node is on the fresh user's PATH (<path>)` and which of /etc/paths, /etc/paths.d/*, /etc/profile,
#      /etc/zprofile, /etc/bashrc and the user's own dotfiles mention that node's directory, and exits 1;
#   7. writes <env-out> (mode 600): E2E_USER=e2e-user, E2E_PASSWORD=<pw>, E2E_SSH_CONFIG=<cfg> and E2E_SSH_HOST=e2e-mac.
set -euo pipefail

[ "$#" -eq 2 ] || { echo "usage: macos-user.sh <env-out> <intel|arm64>" >&2; exit 2; }
envout="$1"
arch="$2"
case "$arch" in
  intel | arm64) ;;
  *) echo "macos-user.sh: the architecture is intel or arm64, not '$arch'" >&2; exit 2 ;;
esac
[ -n "${RUNNER_TEMP:-}" ] || { echo "::error::macos-user.sh: RUNNER_TEMP is not set; this script runs on a CI runner only"; exit 1; }

user=e2e-user
host=e2e-mac
home="/Users/$user"
key="$RUNNER_TEMP/e2e-mac-key"
cfg="$RUNNER_TEMP/e2e-mac-ssh-config"
password="$(openssl rand -hex 16)"
echo "::add-mask::$password"

sudo sysadminctl -addUser "$user" -password "$password" -admin -home "$home"
id "$user" > /dev/null 2>&1 || { echo "::error::sysadminctl did not make the user $user"; exit 1; }
sudo createhomedir -c -u "$user"

for formula in git bash tmux flock jq coreutils gh; do
  brew uninstall --ignore-dependencies --force "$formula" < /dev/null || true
done
if [ "$arch" = intel ]; then
  nodes="$(brew list --formula -1 < /dev/null | grep -E '^node(@.*)?$' || true)"
  if [ -n "$nodes" ]; then
    while IFS= read -r formula; do
      brew uninstall --ignore-dependencies --force "$formula" < /dev/null || true
    done <<< "$nodes"
  fi
fi

sudo chown -R "$user" "$(brew --prefix)"

# The ssh login. The key pair belongs to the runner; the public key is the user's only way in.
[ -e "$key" ] || ssh-keygen -q -t ed25519 -N '' -C e2e -f "$key"
chmod 600 "$key"
sudo mkdir -p "$home/.ssh"
sudo cp "$key.pub" "$home/.ssh/authorized_keys"
sudo chown -R "$user:$(id -gn "$user")" "$home/.ssh"
sudo chmod 0700 "$home/.ssh"
sudo chmod 0600 "$home/.ssh/authorized_keys"

# Remote Login (sshd): on when 127.0.0.1:22 answers. Otherwise enable and bootstrap its launchd job, tolerating
# launchctl's own status ("already bootstrapped" is fine), and judge by the port.
sshd_up() { nc -z -w 2 127.0.0.1 22 > /dev/null 2>&1; }
if ! sshd_up; then
  enable_rc=0
  bootstrap_rc=0
  sudo launchctl enable system/com.openssh.sshd || enable_rc=$?
  sudo launchctl bootstrap system /System/Library/LaunchDaemons/ssh.plist || bootstrap_rc=$?
  deadline=$((SECONDS + 30))
  while ! sshd_up && [ "$SECONDS" -lt "$deadline" ]; do sleep 1; done
  sshd_up || {
    echo "::error::macos-user.sh: 127.0.0.1:22 did not answer within 30 s of turning Remote Login on (launchctl enable exited $enable_rc, bootstrap exited $bootstrap_rc)"
    exit 1
  }
fi
# Remote Login limited to named users admits only this group.
if dseditgroup -o read com.apple.access_ssh > /dev/null 2>&1; then
  sudo dseditgroup -o edit -a "$user" -t user com.apple.access_ssh
fi

{
  echo "Host $host"
  echo "  HostName 127.0.0.1"
  echo "  User $user"
  echo "  IdentityFile $key"
  echo "  StrictHostKeyChecking no"
  echo "  UserKnownHostsFile /dev/null"
  echo "  LogLevel ERROR"
  echo "  BatchMode yes"
} > "$cfg"

# The proof, asked for up to 30 s (the directory service may take a moment to admit a user it just made).
deadline=$((SECONDS + 30))
proved=""
measured=""
while [ "$SECONDS" -lt "$deadline" ]; do
  if measured="$(ssh -F "$cfg" -o ConnectTimeout=5 "$host" true 2>&1)"; then proved=yes; break; fi
  sleep 2
done
if [ -z "$proved" ]; then
  echo "::error::macos-user.sh: ssh to $user@127.0.0.1 did not log in: $(printf '%s' "$measured" | tr '\n' ' ')"
  exit 1
fi

if [ "$arch" = intel ]; then
  # Through the same ssh login the driver uses, so it sees the PATH the install will. One string, since ssh joins words.
  found="$(ssh -F "$cfg" -o ConnectTimeout=10 "$host" "/bin/bash -lc 'command -v node || true'")" || {
    echo "::error::macos-user.sh: the Intel node check's ssh login failed (exit $?)"
    exit 1
  }
  if [ -n "$found" ]; then
    nodedir="$(dirname "$found")"
    mentions=""
    for f in /etc/paths /etc/paths.d/* /etc/profile /etc/zprofile /etc/bashrc "$home"/.bash_profile "$home"/.bash_login "$home"/.profile "$home"/.bashrc "$home"/.zprofile "$home"/.zshrc "$home"/.zshenv "$home"/.zlogin; do
      if sudo grep -qsF -- "$nodedir" "$f"; then mentions="$mentions $f"; fi
    done
    [ -n "$mentions" ] || mentions=" none of /etc/paths, /etc/paths.d/*, /etc/profile, /etc/zprofile, /etc/bashrc or the user's own dotfiles"
    echo "::error::Node is on the fresh user's PATH ($found); its directory $nodedir is mentioned in:$mentions"
    exit 1
  fi
fi

umask 077
{
  echo "E2E_USER=$user"
  echo "E2E_PASSWORD=$password"
  echo "E2E_SSH_CONFIG=$cfg"
  echo "E2E_SSH_HOST=$host"
} > "$envout"
chmod 600 "$envout"
echo "macos-user.sh: made $user ($arch)"
