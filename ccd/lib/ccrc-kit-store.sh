# ccrc-kit-store.sh -- the kit package store, `~/.ccrc/kit`, and the plugin versions install stages into it (Kit W24, D-9903).
#
# SOURCED by ccd/ccrc (beside lib/ccrc-graphify-engine.sh), never run. Functions only. Bash 3.2 subset: no associative arrays,
# no mapfile, no case-changing expansions. It needs from the sourcing shell what ccrc already holds: `_plat_sha256`, `_plat_mv_notdir`,
# `_set_df` (the one reader the floor and the settings read share, and through it `_plat_timeout`), `CCD_OS` (`linux` or `darwin`), and jq, find, cp and stat on the PATH.
#
# ONE OWNER: this file decides what is staged and why a version is not; `_inst_kit_store` (ccd/ccrc) only creates the store and asks.
# Staging reads the rostered lanes' own plugin caches (`<config dir>/plugins/cache/<marketplace>/<plugin>/<version>/`, named
# by `plugins/installed_plugins.json`) and writes ONLY under `~/.ccrc/kit` (R7: no home is edited). The layout, which ccd's
# census (`_kit_store_list`) reads and skips every dot entry of:
#   ~/.ccrc/kit/<plugin>@<marketplace>/<version>/        the staged copy, never rewritten once there
#   ~/.ccrc/kit/<name>/.<version>.sha256                  the digest staged (`_kit_tree_digest`), one line
#   ~/.ccrc/kit/<name>/.<version>.list                    the size listing staged (`_kit_tree_listing`)
#   ~/.ccrc/kit/<name>/.stage.<pid>, ~/.ccrc/kit/.work.<pid>   work areas, removed before the run ends (a killed run's, by `_kit_store_sweep`)
#
# THE RULES, in this order, for every install record of every lane:
#   1 the name fits the route's name grammar and the version is concrete (name-outside-grammar, version-not-concrete)
#   2 `installPath`, resolved, is `<resolved plugins/cache>/<marketplace>/<plugin>/<version>` (install-path-mismatch)
#   -- a version already in the store stops here (rule 5): nothing of its content is read --
#   3 a manifest that states a version states this one (manifest-version-mismatch)
#   4 a 12-to-40-hex version is a prefix of the recorded `gitCommitSha` (commit-mismatch)
#   5 a version already in the store is left as it is: each lane copy's size listing is compared with the one recorded at
#     staging, and only a copy whose listing differs is digested (`kept`, or store-differs, reported and never rewritten).
#     THE LIMIT: a same-size change to a kept version is not seen until its listing changes; the bytes staged stay as they were.
#   6 every proven copy of a version not yet staged has one digest across the lanes (copies-differ)
#   7 the copy goes to a stage directory, its digest is checked again, it is renamed into place, and then the sidecars are written.
#     A failed copy is read as a full disk: it sets `_KS_STOP=disk-full`, and the floor (`_kit_store_room`) sets `disk-low` or
#     `disk-unmeasured`; a stop leaves every later version not staged, and `_kit_store_stage` returns 4. A `mkdir` or a sidecar
#     write that fails reads `stage-failed`: it sets no stop and does not degrade the step. Inodes are not read (follow-up
#     `kit-store-stop-scope-1`).
# A per-package refusal never stops the rest; only a stop does. The three runtime markers Claude Code writes into a cached version (`.in_use`,
# `.links_materialized`, `.orphaned_at`) are left out of a copy, its listing and its digest, at the top level only.

# The concrete version grammar as an ERE: `KIT_CONCRETE_VERSION_RE` (shared/kit.ts) with each `(?:` written `(`. A test holds
# the two equal. The route grammar's 64-byte bound is applied by `_kit_store_version_ok`.
KIT_CONCRETE_VERSION_ERE='^([0-9]+(\.[0-9]+)*([-+][0-9A-Za-z.-]+)?|[0-9a-f]{7,40})$'
KIT_STORE_NAME_ERE='^[a-z0-9_@][a-z0-9._@-]{0,95}$'
# Doctor's disk check FAILs under 2 GiB free (and at 92% of bytes or inodes, which the floor does not read). The floor counts the
# apparent bytes of a version's regular files, not blocks or inodes, and is read again before each version, so a version is staged
# only if its bytes plus this headroom fit in the free space read just before it: the overshoot is at most one version.
KIT_STORE_HEADROOM_KB=2097152

# STRICTER THAN THE ROUTE GRAMMAR, on purpose, because a name or version here becomes a directory name in the store: a name
# does not start with `-` (an option to any tool handed it) or `.` (ccd's census skips dot entries, so it would be invisible and
# could pose as a work area), and a version holds no `..` (no path segment of its own, `1.0-..`).
_kit_store_name_ok() { local LC_ALL=C; [[ "$1" =~ $KIT_STORE_NAME_ERE ]]; }
_kit_store_version_ok() { local LC_ALL=C; [[ "$1" =~ $KIT_CONCRETE_VERSION_ERE && "$1" != *..* ]] && [ "${#1}" -le 64 ]; }

_kit_store_create() {   # rc 0 when ~/.ccrc/kit stands as a directory of mode 0700 after it; rc 1 and a reason line otherwise
  local d="$HOME/.ccrc/kit"
  { [ ! -L "$d" ] && mkdir -p -- "$d" && chmod 700 -- "$d" && [ -d "$d" ]; } 2>/dev/null && return 0   # a link is no store: `chmod` would follow it
  echo "install: kit store: WARN — could not make ~/.ccrc/kit a directory of mode 0700; no package is staged"
  return 1
}

# The regular files of a tree as `<path> <bytes>` and its links as `<path> -> <target>`, relative, the top-level markers left
# out, unsorted. `find -printf` is GNU's; macOS has none, so its arm asks `stat`. Both read no file's content.
_kit_tree_entries() {   # <dir> -> lines; rc 1 when the tree cannot be walked all the way
  local out
  if [ "${CCD_OS-}" = darwin ]; then
    out=$(cd -- "$1" 2>/dev/null && find . \( -path ./.in_use -o -path ./.links_materialized -o -path ./.orphaned_at \) -prune -o \
      -type f -exec stat -f '%N %z' {} + -o -type l -exec stat -f '%N -> %Y' {} +) || return 1
  else
    out=$(cd -- "$1" 2>/dev/null && find . \( -path ./.in_use -o -path ./.links_materialized -o -path ./.orphaned_at \) -prune -o \
      -type f -printf '%p %s\n' -o -type l -printf '%p -> %l\n') || return 1
  fi
  [ -z "$out" ] || printf '%s\n' "$out" | cut -c3-
}

_kit_tree_listing() {   # <dir> -> sorted `<path> <bytes>` lines, content never read; rc 1 when the tree cannot be walked
  local out
  out=$(_kit_tree_entries "$1") || return 1
  [ -z "$out" ] || printf '%s\n' "$out" | LC_ALL=C sort
}

_kit_tree_digest() {   # <dir> -> sha256 hex over the sorted `<path> <sha256>` lines; rc 1 when the tree cannot be read
  local sums links all
  # `find -exec` runs a program, never a shell function, so this names the two programs `_plat_sha256` chooses between.
  if [ "${CCD_OS-}" = darwin ]; then
    sums=$(cd -- "$1" 2>/dev/null && find . \( -path ./.in_use -o -path ./.links_materialized -o -path ./.orphaned_at \) -prune -o \
      -type f -exec shasum -a 256 {} +) || return 1
  else
    sums=$(cd -- "$1" 2>/dev/null && find . \( -path ./.in_use -o -path ./.links_materialized -o -path ./.orphaned_at \) -prune -o \
      -type f -exec sha256sum {} +) || return 1
  fi
  links=$(_kit_tree_entries "$1" | grep -- ' -> ') || links=""
  all=$({ [ -z "$sums" ] || printf '%s\n' "$sums" | awk '{ h = $1; sub(/^[^ ]+ +\.\//, ""); print $0 " " h }'
          [ -z "$links" ] || printf '%s\n' "$links"; } | LC_ALL=C sort) || return 1
  printf '%s\n' "$all" | _plat_sha256 | cut -d' ' -f1
}

# The apparent bytes of a tree's regular files (links and everything else count 0), the top-level markers left out. It is its own pass,
# not a reading of the listing: the listing has no type tag, so a regular file NAMED `x -> y` would read as a link there.
_kit_tree_bytes() {   # <dir> -> the sum; rc 1 when the tree cannot be walked all the way
  local out
  if [ "${CCD_OS-}" = darwin ]; then
    out=$(cd -- "$1" 2>/dev/null && find . \( -path ./.in_use -o -path ./.links_materialized -o -path ./.orphaned_at \) -prune -o \
      -type f -exec stat -f '%z' {} +) || return 1
  else
    out=$(cd -- "$1" 2>/dev/null && find . \( -path ./.in_use -o -path ./.links_materialized -o -path ./.orphaned_at \) -prune -o \
      -type f -printf '%s\n') || return 1
  fi
  printf '%s\n' "$out" | awk '{ s += $1 } END { print s + 0 }'
}

# <name@version> <outcome>; under `_kit_store_place` (`_KS_CAPTURE=1`) the outcome is kept in `_KS_SAID` instead of printed
_kit_store_say() { if [ "${_KS_CAPTURE-}" = 1 ]; then _KS_SAID="$2"; else echo "install: kit store: $1 $2"; fi; }

# Rule 3 and 4 for one lane copy (`<dir> <version> <commit>`): prints the refusal word and returns 1, or returns 0.
_kit_store_prove() {
  local m="$1/.claude-plugin/plugin.json" got
  if [ -e "$m" ] || [ -L "$m" ]; then
    # `-` states no version, `v<version>` a string, `x` anything else; a manifest jq cannot read proves nothing.
    got=$(jq -r 'if type == "object" and has("version") then (if (.version | type) == "string" then "v" + .version else "x" end) else "-" end' "$m" 2>/dev/null) || got="x"
    [ "$got" = "-" ] || [ "$got" = "v$2" ] || { echo manifest-version-mismatch; return 1; }
  fi
  if [[ "$2" =~ ^[0-9a-f]{12,40}$ && -n "$3" && "$3" != "$2"* ]]; then echo commit-mismatch; return 1; fi
  return 0
}

# One version already in the store (rule 5). Reads the globals of `_kit_store_group`; the store's content is never read here
# unless a lane copy's size listing differs from the staged one.
_kit_store_have() {
  local n="$_KS_NAME" v="$_KS_VERSION" i got want_list="" want_sum="" differ="" unread=""
  [ ! -f "$_KS_STORE/$n/.$v.list" ] || want_list=$(cat -- "$_KS_STORE/$n/.$v.list" 2>/dev/null)
  [ ! -f "$_KS_STORE/$n/.$v.sha256" ] || want_sum=$(cat -- "$_KS_STORE/$n/.$v.sha256" 2>/dev/null)
  for i in "${!_KS_LANES[@]}"; do
    if got=$(_kit_tree_listing "${_KS_PATHS[$i]}") && [ -n "$want_list" ] && [ "$got" = "$want_list" ]; then continue; fi
    if got=$(_kit_tree_digest "${_KS_PATHS[$i]}"); then
      [ -n "$want_sum" ] && [ "$got" = "$want_sum" ] || differ="${differ:+$differ, }${_KS_LANES[$i]}"
    else unread="${unread:+$unread, }${_KS_LANES[$i]}"; fi
  done
  if [ -n "$differ" ]; then _kit_store_say "$n@$v" "not staged — store-differs ($differ)"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1))
  elif [ -n "$unread" ]; then _kit_store_say "$n@$v" "not staged — copy-unreadable ($unread)"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1))
  else _kit_store_say "$n@$v" kept; KIT_STORE_KEPT=$((KIT_STORE_KEPT + 1)); fi
}

# Rule 7: copy `<src>` (proven, digest `<digest>`) into `<name>/<version>`, the rename first, then the sidecars: a rename that
# lost to a concurrent run never rewrites what the winner recorded. A crash before the rename leaves a stage directory, which the
# next run removes; the `.sha256` is written first, so a crash between the rename and that write leaves both sidecars missing and
# every later run reads an empty digest: `store-differs` (follow-up `kit-store-sidecar-1`). No version directory is ever partial.
# A name directory that is a link is refused: nothing is written through it. A failed copy is read as a full disk: it stops that
# version's copying, sets `_KS_STOP=disk-full` (every later version is then not staged) and returns 1.
_kit_store_put() {
  local src="$1" digest="$2" n="$_KS_NAME" v="$_KS_VERSION" nd="$_KS_STORE/$_KS_NAME" e why="" list bytes
  local stage="$nd/.stage.$$" dest="$nd/$v"
  [ ! -L "$nd" ] && mkdir -p -- "$nd" && rm -rf -- "$stage" && mkdir -- "$stage" || why="stage-failed"
  if [ -z "$why" ]; then
    while IFS= read -r -d '' e; do cp -a -- "$e" "$stage/" || { why="copy-failed"; _KS_STOP=disk-full; break; }
    done < <(find "$src" -mindepth 1 -maxdepth 1 ! -name .in_use ! -name .links_materialized ! -name .orphaned_at -print0)
  fi
  [ -n "$why" ] || [ "$(_kit_tree_digest "$stage")" = "$digest" ] || why="copy-changed"
  [ -n "$why" ] || list=$(_kit_tree_listing "$stage") || why="stage-failed"
  # `_plat_mv_notdir` (ccrc's) never nests: GNU `mv -fT` refuses a non-empty `$dest`, macOS refuses a directory it sees first. A
  # version that appears after that look on macOS takes the stage as a child: seen by its name, removed, and refused.
  if [ -z "$why" ]; then
    if ! _plat_mv_notdir "$stage" "$dest" 2>/dev/null; then [ -e "$dest" ] && why="store-differs" || why="stage-failed"
    elif [ -e "$dest/.stage.$$" ]; then rm -rf -- "${dest:?}/.stage.$$"; why="store-differs"; fi
  fi
  [ -n "$why" ] || { printf '%s\n' "$digest" > "$nd/.$v.sha256.tmp.$$" && mv -f -- "$nd/.$v.sha256.tmp.$$" "$nd/.$v.sha256" \
    && printf '%s\n' "$list" > "$nd/.$v.list.tmp.$$" && mv -f -- "$nd/.$v.list.tmp.$$" "$nd/.$v.list"; } || why="stage-failed"
  if [ -n "$why" ]; then
    chmod -R u+rwx -- "$stage" 2>/dev/null; rm -rf -- "$stage"; rm -f -- "$nd/.$v.sha256.tmp.$$" "$nd/.$v.list.tmp.$$"
    _kit_store_say "$n@$v" "not staged — $why"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1))
    [ "$why" != copy-failed ]; return   # rc 1 only for the copy that failed
  fi
  bytes=$(_kit_tree_bytes "$dest") || { bytes=0; KIT_STORE_UNMEASURED=$((KIT_STORE_UNMEASURED + 1)); }   # 0 is empty, never "not measured"
  KIT_STORE_STAGED=$((KIT_STORE_STAGED + 1)); KIT_STORE_BYTES=$((KIT_STORE_BYTES + bytes))
  _kit_store_say "$n@$v" staged
}

# Kit W25: place ONE checked package (`<src dir>`, an unpacked tree the caller proved) at `<name>/<version>`, for `ccrc testbox-admin
# kit-pull`. It writes nothing itself: `_kit_store_put` is the one writer, and the floor is `_kit_store_room`, as for staging. It
# prints `staged`, `kept` or `not staged — <word>`; rc 0 for staged or kept, 1 for a refusal and 4 for a stop (`disk-low`,
# `disk-unmeasured`, `disk-full`; `_KS_STOP` names it). A version already in the store is compared with `<src>` by its size listing
# and then its digest, both against the sidecars staged with it: both equal is `kept`, anything else `store-differs`, and the store
# is never rewritten (decision 14: a lane's staged copy of the same commit is such a version).
_kit_store_place() {   # <src dir> <name> <version>
  local src="$1" store="$HOME/.ccrc/kit" nd rc=0 digest list
  _KS_STORE="$store"; _KS_NAME="$2"; _KS_VERSION="$3"; _KS_STOP=""; _KS_SAID=""; _KS_CAPTURE=1
  KIT_STORE_STAGED=0; KIT_STORE_BYTES=0; KIT_STORE_KEPT=0; KIT_STORE_REFUSED=0; KIT_STORE_UNMEASURED=0
  nd="$store/$2"
  if ! _kit_store_name_ok "$2"; then _KS_SAID="not staged — name-outside-grammar"; rc=1
  elif ! _kit_store_version_ok "$3"; then _KS_SAID="not staged — version-not-concrete"; rc=1
  elif [ -L "$store" ] || [ ! -d "$store" ]; then _KS_SAID="not staged — store-missing"; rc=1
  elif [ -d "$nd/$3" ] || [ -L "$nd/$3" ]; then
    # A source whose listing or digest cannot be read is UNMEASURED (`copy-unreadable`, the word of the new-version arm), never a
    # measured difference (`store-differs`); only a version directory that is a link, or sidecars that differ or are absent, differ.
    if [ -d "$nd/$3" ] && [ ! -L "$nd/$3" ]; then
      if ! list=$(_kit_tree_listing "$src") || ! digest=$(_kit_tree_digest "$src"); then _KS_SAID="not staged — copy-unreadable"; rc=1
      elif [ -f "$nd/.$3.list" ] && [ -f "$nd/.$3.sha256" ] && [ "$list" = "$(cat -- "$nd/.$3.list" 2>/dev/null)" ] \
        && [ "$digest" = "$(cat -- "$nd/.$3.sha256" 2>/dev/null)" ]; then _KS_SAID=kept
      else _KS_SAID="not staged — store-differs"; rc=1; fi
    else _KS_SAID="not staged — store-differs"; rc=1; fi
  elif ! digest=$(_kit_tree_digest "$src"); then _KS_SAID="not staged — copy-unreadable"; rc=1
  else
    _kit_store_room "$src" && rc=0 || rc=$?
    case "$rc" in
      0) _kit_store_put "$src" "$digest" || :; [ "$_KS_SAID" = staged ] || rc=1; [ -z "$_KS_STOP" ] || rc=4 ;;
      2) _KS_SAID="not staged — copy-unreadable"; rc=1 ;;
      *) _KS_SAID="not staged — $_KS_STOP"; rc=4 ;;
    esac
  fi
  _KS_CAPTURE=0
  echo "$_KS_SAID"
  return "$rc"
}

# The floor: the apparent bytes of `<dir>`'s regular files (`_kit_tree_bytes`, no content read) in KiB, rounded up, plus
# `KIT_STORE_HEADROOM_KB` must fit in the free KiB of the store's filesystem, rounded down, from `_set_df` (the one reader the floor and the
# settings read share: a 10 s bound, anchored columns), which is read again before each version. rc 1 sets `_KS_STOP` (`disk-low`, or
# `disk-unmeasured`: a `df` that cannot be read, or a `_set_df` the shell lacks, is never room); rc 2: the tree could not be walked.
_kit_store_room() {   # <dir>
  local need free
  need=$(_kit_tree_bytes "$1") || return 2
  need=$(( (need + 1023) / 1024 + KIT_STORE_HEADROOM_KB ))
  free=$(_set_df "$_KS_STORE") || { _KS_STOP=disk-unmeasured; return 1; }
  [ $(( ${free%% *} / 1024 )) -ge "$need" ] || { _KS_STOP=disk-low; return 1; }
}

# One version not yet in the store (rules 3, 4, 6, 7).
_kit_store_new() {
  local n="$_KS_NAME" v="$_KS_VERSION" i why d first="" lanes="" differs=0 ok_lanes=()
  for i in "${!_KS_LANES[@]}"; do
    if why=$(_kit_store_prove "${_KS_PATHS[$i]}" "$v" "${_KS_SHAS[$i]}"); then
      if d=$(_kit_tree_digest "${_KS_PATHS[$i]}"); then
        [ -n "$first" ] || { first="$d"; _KS_FIRST="${_KS_PATHS[$i]}"; }
        [ "$d" = "$first" ] || differs=1
        ok_lanes+=("${_KS_LANES[$i]}")
      else _kit_store_say "$n@$v" "not staged — copy-unreadable (${_KS_LANES[$i]})"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1)); fi
    else _kit_store_say "$n@$v" "not staged — $why (${_KS_LANES[$i]})"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1)); fi
  done
  [ -n "$first" ] || return 0
  if [ "$differs" = 1 ]; then
    for i in "${ok_lanes[@]}"; do lanes="${lanes:+$lanes, }$i"; done
    _kit_store_say "$n@$v" "not staged — copies-differ ($lanes)"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1)); return 0
  fi
  _kit_store_room "$_KS_FIRST" || {
    [ "$?" = 2 ] && { _kit_store_say "$n@$v" "not staged — copy-unreadable"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1)); return 0; }
    _kit_store_say "$n@$v" "not staged — $_KS_STOP"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1)); return 1; }
  _kit_store_put "$_KS_FIRST" "$first"
}

_kit_store_group() {   # one name@version's proven-so-far copies, in _KS_NAME, _KS_VERSION, _KS_LANES, _KS_PATHS, _KS_SHAS
  [ "${#_KS_LANES[@]}" -gt 0 ] || return 0
  # after a full or low disk nothing else is staged or checked, held versions included
  if [ -n "$_KS_STOP" ]; then _kit_store_say "$_KS_NAME@$_KS_VERSION" "not staged — $_KS_STOP"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1)); return 0; fi
  if [ -d "$_KS_STORE/$_KS_NAME/$_KS_VERSION" ]; then _kit_store_have; else _kit_store_new; fi
}

# Rules 1 and 2 for one lane: one record per install record, `name US version US lane US refusal US resolved path US commit`.
_kit_store_lane_records() {   # <lane> <config dir>; rc 1 when installed_plugins.json cannot be read
  local us=$'\037' lane="$1" cfg="$2" rows name version ip sha why real cache market plugin
  rows=$(jq -r '
    def clean: if type == "string" then gsub("[\u0000-\u001f\u007f]"; "?") else "" end;
    (if type != "object" then error("shape") elif has("plugins") then .plugins elif ((keys - ["version"]) | length) == 0 then {} else error("shape") end)
    | if type == "object" then to_entries[] else error("shape") end
    | .key as $k | (.value | if type == "array" then .[] else . end)
    | if type == "object" then [($k | clean), (.version | clean), (.installPath | clean), (.gitCommitSha | clean)] | join("\u001f") else error("shape") end
  ' "$cfg/plugins/installed_plugins.json" 2>/dev/null) || return 1
  [ -n "$rows" ] || return 0
  cache=$(cd -- "$cfg/plugins/cache" 2>/dev/null && pwd -P) || cache=""
  while IFS="$us" read -r name version ip sha; do
    why=""; real=""
    if ! _kit_store_name_ok "$name"; then why="name-outside-grammar"
    elif ! _kit_store_version_ok "$version"; then why="version-not-concrete"
    else
      market="${name#*@}"; plugin="${name%%@*}"
      if [ -n "$cache" ] && [ "$market" != "$name" ] && [[ "$market" != *@* && -n "$plugin" && -n "$market" && "$ip" == /* ]] \
        && real=$(cd -- "$ip" 2>/dev/null && pwd -P) && [ "$real" = "$cache/$market/$plugin/$version" ]; then :
      else why="install-path-mismatch"; real=""; fi
    fi
    printf '%s\037%s\037%s\037%s\037%s\037%s\n' "$name" "$version" "$lane" "$why" "$real" "$sha"
  done <<<"$rows"
}

# A run killed without a trap leaves `.work.<pid>`, `<name>/.stage.<pid>` and `<name>/.<version>.{sha256,list}.tmp.<pid>`. Each
# is removed when its pid is no longer alive (a live pid, which may be a recycled one, is left alone). Only entries named by a
# literal prefix under the store, with an all-digit pid suffix, one level down at most; every operand follows `--`.
_kit_store_sweep() {   # <store>, which exists
  local p pid
  for p in "$1"/.work.* "$1"/*/.stage.* "$1"/*/.*.sha256.tmp.* "$1"/*/.*.list.tmp.*; do
    [ -e "$p" ] || [ -L "$p" ] || continue
    [ ! -L "${p%/*}" ] || continue   # a name directory that is a link is not swept through
    pid="${p##*.}"
    [[ "$pid" =~ ^[0-9]+$ ]] || continue
    kill -0 "$pid" 2>/dev/null && continue
    [ -d "$p" ] && [ ! -L "$p" ] && chmod -R u+rwx -- "$p" 2>/dev/null
    rm -rf -- "$p"
  done
}

# The records file (or its sorted copy) under the work directory could not be written, a full disk say: nothing was staged, which
# is its own word and a degraded run, never a lane that "could not be read".
_kit_store_records_unwritable() {   # <work dir>
  _kit_store_say WARN "— records-unwritable: the records under ~/.ccrc/kit could not be written; nothing staged"
  rm -rf -- "$1"
}

_kit_store_stage() {   # rc 0 unless the store is missing (1), the roster cannot be read (2), the records cannot be written (3) or staging stopped (4: `disk-full`, `disk-low` or `disk-unmeasured`); prints one line per version, one summary
  local LC_ALL=C us=$'\037' store="$HOME/.ccrc/kit" work roster lane cfg recs name version why real sha key="" unm=""
  [ -d "$store" ] || { _kit_store_say WARN "— ~/.ccrc/kit is missing; nothing staged"; return 1; }
  roster=$( # shellcheck source=/dev/null
    . "$HOME/.ccrc/accounts.sh" 2>/dev/null || exit 1
    for lane in ${CCRC_ACCOUNTS[@]+"${CCRC_ACCOUNTS[@]}"}; do
      cfg=$(_ccrc_cfg_dir "$lane") && [ -n "$cfg" ] && printf '%s\037%s\n' "$lane" "$cfg"
    done; : ) || roster=""
  [ -n "$roster" ] || { _kit_store_say WARN "— no usable roster at ~/.ccrc/accounts.sh; nothing staged"; return 2; }
  _kit_store_sweep "$store"
  work="$store/.work.$$"
  rm -rf -- "$work"; mkdir -m 700 -- "$work" || { _kit_store_say WARN "— could not make a work directory under ~/.ccrc/kit; nothing staged"; return 1; }
  recs="$work/records"
  { : > "$recs"; } 2>/dev/null || { _kit_store_records_unwritable "$work"; return 3; }
  while IFS="$us" read -r lane cfg; do
    [ -n "$lane" ] || continue
    [ -e "$cfg/plugins/installed_plugins.json" ] || [ -L "$cfg/plugins/installed_plugins.json" ] || continue
    _kit_store_lane_records "$lane" "$cfg" >> "$recs" \
      || echo "install: kit store: lane-unreadable: $lane — its installed_plugins.json could not be read; nothing is staged from it"
  done <<<"$roster"
  KIT_STORE_STAGED=0; KIT_STORE_BYTES=0; KIT_STORE_KEPT=0; KIT_STORE_REFUSED=0; KIT_STORE_UNMEASURED=0
  _KS_STOP=""; _KS_STORE="$store"; _KS_LANES=(); _KS_PATHS=(); _KS_SHAS=(); _KS_NAME=""; _KS_VERSION=""
  { LC_ALL=C sort "$recs" > "$work/sorted"; } 2>/dev/null || { _kit_store_records_unwritable "$work"; return 3; }
  while IFS="$us" read -r name version lane why real sha; do
    if [ "$key" != "$name$us$version" ]; then
      _kit_store_group || :; key="$name$us$version"; _KS_NAME="$name"; _KS_VERSION="$version"; _KS_LANES=(); _KS_PATHS=(); _KS_SHAS=()
    fi
    if [ -n "$why" ]; then _kit_store_say "$name@$version" "not staged — $why ($lane)"; KIT_STORE_REFUSED=$((KIT_STORE_REFUSED + 1))
    else _KS_LANES+=("$lane"); _KS_PATHS+=("$real"); _KS_SHAS+=("$sha"); fi
  done < "$work/sorted"
  _kit_store_group || :
  rm -rf -- "$work"
  [ "$KIT_STORE_UNMEASURED" = 0 ] || unm=", $KIT_STORE_UNMEASURED unmeasured"   # versions placed whose bytes could not be read, not counted in the figure
  echo "install: kit store: $KIT_STORE_STAGED staged ($KIT_STORE_BYTES bytes${unm}), $KIT_STORE_KEPT kept, $KIT_STORE_REFUSED not staged at ~/.ccrc/kit (no home written)"
  [ -z "$_KS_STOP" ] || return 4
}
