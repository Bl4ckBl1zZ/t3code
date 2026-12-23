#!/usr/bin/env bash
# Installs this fork's server on Linux and keeps it up to date.
#
#   git clone --depth 1 https://github.com/Bl4ckBl1zZ/t3code && bash t3code/scripts/t3-fork.sh install
#
# Builds the newest fork-v* release from source and runs it as a systemd user
# service. An hourly timer builds newer releases and switches to them while no
# agent is running. A release that does not start is rolled back together with
# the database. Everything but the data directory (T3CODE_HOME, default ~/.t3)
# lives in ~/.local/share/t3code-fork.
set -euo pipefail
shopt -s inherit_errexit

REPOSITORY="https://github.com/Bl4ckBl1zZ/t3code.git"
RELEASES_PAGE="https://github.com/Bl4ckBl1zZ/t3code/releases"
PORT=3773
# How long a new release may take to start, database migrations included.
START_TIMEOUT=900

ROOT="${XDG_DATA_HOME:-${HOME:?}/.local/share}/t3code-fork"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
COMMAND_PATH="$HOME/.local/bin/t3"
COMMAND_MARKER="# Written by t3-fork.sh"
SERVER_UNIT="t3code-fork.service"
UPDATE_UNIT="t3code-fork-update.service"
UPDATE_TIMER="t3code-fork-update.timer"

SELF="$(readlink -f -- "${BASH_SOURCE[0]}")"
SERVER_LOG="$ROOT/server.log"
UPDATE_LOG="$ROOT/update.log"
FAILED_FILE="$ROOT/failed-version"
# Exists while a switch is unfinished. Line 1: old version (may be empty), line 2: new version.
TRIAL_FILE="$ROOT/trial"
BACKUP_DIR="$ROOT/database-backup"

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
fail() {
  printf 't3-fork: %s\n' "$*" >&2
  exit 1
}

# --- State -------------------------------------------------------------------

data_home() {
  if [[ -f "$ROOT/data-home" ]]; then cat "$ROOT/data-home"; else printf '%s' "$HOME/.t3"; fi
}
database_dir() { printf '%s/userdata' "$(data_home)"; }
release_dir() { printf '%s/releases/%s' "$ROOT" "${1:?}"; }
current_version() {
  if [[ -L "$ROOT/current" ]]; then basename -- "$(readlink -- "$ROOT/current")"; fi
}
use_version() {
  ln -sfn -- "releases/$1" "$ROOT/current.new"
  mv -fT -- "$ROOT/current.new" "$ROOT/current"
}
unit_property() { systemctl --user show --property="$1" --value "$SERVER_UNIT"; }

newest_version() {
  local tags
  tags="$(git ls-remote --tags --refs "$REPOSITORY" 'refs/tags/fork-v*')" || return 1
  sed -n 's#^.*refs/tags/fork-v\([0-9]*\.[0-9]*\.[0-9]*\)$#\1#p' <<<"$tags" | sort -V | tail -n 1
}
is_newer() { [[ "$1" != "$2" && "$(printf '%s\n' "$1" "$2" | sort -V | tail -n 1)" == "$1" ]]; }

# Runs a script from stdin with the Node of version $1.
release_node() {
  local version="$1"
  shift
  "$(release_dir "$version")/.t3-fork-node/bin/node" --no-warnings --input-type=module - "$@"
}

# --- Build -------------------------------------------------------------------

# Prints the folder of the Node version that the checkout in $1 pins.
ensure_node() {
  local version arch name target staging
  version="$(sed -n '/"engines"/,/}/s/.*"node": *"\([0-9][0-9.]*\)".*/\1/p' "$1/package.json")"
  [[ -n "$version" ]] || fail "package.json pins no exact Node version"
  case "$(uname -m)" in
    x86_64) arch=x64 ;;
    aarch64) arch=arm64 ;;
    *) fail "unsupported architecture $(uname -m)" ;;
  esac
  target="$ROOT/node/v$version"
  if [[ ! -x "$target/bin/node" ]]; then
    name="node-v$version-linux-$arch"
    log "Downloading Node $version" >&2
    mkdir -p "$ROOT/node"
    staging="$(mktemp -d "$ROOT/node/.staging-XXXXXX")"
    curl -fsSL --retry 3 -o "$staging/$name.tar.gz" "https://nodejs.org/dist/v$version/$name.tar.gz"
    curl -fsSL --retry 3 -o "$staging/SHASUMS256.txt" "https://nodejs.org/dist/v$version/SHASUMS256.txt"
    (cd "$staging" && grep -F "  $name.tar.gz" SHASUMS256.txt | sha256sum --check --quiet -) >&2 ||
      fail "checksum mismatch for $name.tar.gz"
    tar -xzf "$staging/$name.tar.gz" -C "$staging"
    rm -rf -- "${ROOT:?}/node/v${version:?}"
    mv -T -- "$staging/$name" "$target"
    rm -rf -- "${staging:?}"
  fi
  printf '%s' "$target"
}

# Builds the checkout in $1. The updater runs this from the release being
# built, so a release brings its own build steps and public values.
build_checkout() {
  local dir="$1" version="$2" node pnpm_version pnpm
  node="$(ensure_node "$dir")"
  ln -sfn -- "$node" "$dir/.t3-fork-node"
  export PATH="$node/bin:$PATH"
  # In the caller's shell these would skip dev dependencies or change the baked-in version.
  unset NODE_ENV NODE_OPTIONS APP_VERSION
  export CI=1

  pnpm_version="$(sed -n 's/.*"packageManager": *"pnpm@\([0-9.]*\).*/\1/p' "$dir/package.json")"
  [[ -n "$pnpm_version" ]] || fail "package.json pins no pnpm version"
  pnpm="$ROOT/pnpm/$pnpm_version"
  if [[ ! -x "$pnpm/bin/pnpm" ]]; then
    npm install --global --prefix "$pnpm" --no-audit --no-fund "pnpm@$pnpm_version"
  fi
  export PATH="$pnpm/bin:$PATH"

  # The public Clerk and relay values of the fork's GitHub `production`
  # environment, which fork-macos-release.yml bakes into the desktop builds.
  # .env.example holds upstream's. None of these are secrets.
  export T3CODE_CLERK_PUBLISHABLE_KEY="pk_test_YnVyc3Rpbmctc2xvdGgtMTguY2xlcmsuYWNjb3VudHMuZGV2JA"
  export T3CODE_CLERK_JWT_TEMPLATE="t3-relay"
  export T3CODE_CLERK_CLI_OAUTH_CLIENT_ID="0NxmuGYvLTkJbVoo"
  export T3CODE_RELAY_URL="https://relay.8u9yhy8fewf.org"
  # Same meaning as in fork-macos-release.yml.
  export T3CODE_RELEASE_REPOSITORY="Bl4ckBl1zZ/t3code"
  export T3CODE_HOSTED_APP_URL="none"
  export T3CODE_TELEMETRY_ENABLED="false"

  cd -- "$dir"
  pnpm install --frozen-lockfile --store-dir "$ROOT/pnpm-store" \
    --filter=t3... --filter=@t3tools/web... --filter=@t3tools/scripts...
  node scripts/update-release-package-versions.ts "$version"
  apps/server/node_modules/.bin/vp run --filter t3 build
  # Optional: without it the server shows no per-process CPU and memory use.
  if command -v cargo >/dev/null; then
    cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml ||
      log "The resource monitor did not build; continuing without it."
  else
    log "No cargo found; building without the resource monitor."
  fi
  node apps/server/dist/bin.mjs --version
  [[ -f apps/server/dist/client/index.html ]] || fail "the build has no web client"
}

ensure_built() {
  local version="${1:?}" dir builder
  dir="$(release_dir "$version")"
  [[ ! -f "$dir/.t3-fork-built" ]] || return 0
  log "Downloading fork-v$version"
  rm -rf -- "${ROOT:?}/releases/${version:?}"
  mkdir -p "$ROOT/releases"
  git -c advice.detachedHead=false clone --quiet --depth 1 --filter=blob:none --no-checkout \
    --branch "fork-v$version" "$REPOSITORY" "$dir"
  git -C "$dir" sparse-checkout set --no-cone '/*' '!/.repos/'
  git -C "$dir" checkout --quiet
  builder="$dir/scripts/t3-fork.sh"
  [[ -f "$builder" ]] || builder="$SELF"
  log "Building fork-v$version. This takes several minutes."
  if ! bash "$builder" __build "$dir" "$version" 9>&-; then
    printf '%s\n' "$version" >"$FAILED_FILE"
    fail "fork-v$version did not build. Fix the error above, then retry"
  fi
  touch "$dir/.t3-fork-built"
}

# --- Database ----------------------------------------------------------------

# Copies the database out (backup) or back (restore). Holds the server's
# ownership lock (serverOwnership.ts) meanwhile, so it never touches files that
# another server has open, and exits 1 if one does.
copy_database() {
  release_node "$2" "$1" "$(database_dir)" "$BACKUP_DIR" <<'JS'
import * as fs from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [action, stateDir, backupDir] = process.argv.slice(2);
const main = "statev2.sqlite";
const files = [main, `${main}-wal`];
const sync = (path) => {
  const fd = fs.openSync(path, "r");
  fs.fsyncSync(fd);
  fs.closeSync(fd);
};
const copy = (from, to) => {
  fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
  sync(to);
};

fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
const lock = new DatabaseSync(join(stateDir, "server-owner.sqlite"));
try {
  lock.exec("PRAGMA busy_timeout = 5000; BEGIN EXCLUSIVE;");
} catch {
  console.error(`Another T3 Code server is using ${stateDir}. Stop it and retry.`);
  process.exit(1);
}

if (action === "backup") {
  fs.mkdirSync(backupDir, { mode: 0o700 });
  for (const file of files) {
    if (fs.existsSync(join(stateDir, file))) copy(join(stateDir, file), join(backupDir, file));
  }
  fs.writeFileSync(join(backupDir, "complete"), "");
  sync(join(backupDir, "complete"));
  sync(backupDir);
} else {
  // Copy first: a full disk must not cost the database that is still there.
  for (const file of files) {
    if (fs.existsSync(join(backupDir, file))) {
      copy(join(backupDir, file), join(stateDir, `${file}.restore`));
    }
  }
  for (const suffix of ["-wal", "-shm", ""]) fs.rmSync(join(stateDir, main + suffix), { force: true });
  for (const file of files) {
    const restored = join(stateDir, `${file}.restore`);
    if (fs.existsSync(restored)) fs.renameSync(restored, join(stateDir, file));
  }
  sync(stateDir);
}
JS
}

# Whether an agent is working. Same query as hasAgentWork in
# apps/server/src/desktopUpdate/DesktopAgentActivity.ts; keep them in step.
# Any error counts as working.
agents_running() {
  ! release_node "$1" "$(database_dir)/statev2.sqlite" <<'JS'
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(process.argv[2], { readOnly: true, timeout: 10_000 });
const { busy } = db
  .prepare(
    `SELECT (
      EXISTS (
        SELECT 1 FROM orchestration_v2_projection_runs
        WHERE status IN ('preparing', 'starting', 'running', 'waiting')
          OR (status = 'queued' AND CASE WHEN json_valid(payload_json)
            THEN json_extract(payload_json, '$.queueHeld') IS NOT 1
            ELSE 1 END)
      )
      OR EXISTS (
        SELECT 1 FROM orchestration_v2_projection_provider_threads
        WHERE CASE WHEN json_valid(payload_json)
          THEN json_array_length(payload_json, '$.pendingBackgroundTasks') > 0
          ELSE 0 END
      )
    ) AS busy`,
  )
  .get();
process.exit(busy === 0 ? 0 : 1);
JS
}

# --- Switching versions ------------------------------------------------------

# Exits 0 once the server with PID $2 runs version $1 and answers requests.
server_answers() {
  release_node "$1" "$(database_dir)/server-runtime.json" "$1" "$2" 2>/dev/null <<'JS'
import { readFileSync } from "node:fs";

const [path, version, pid] = process.argv.slice(2);
const state = JSON.parse(readFileSync(path, "utf8"));
if (state.pid !== Number(pid) || state.serverVersion !== version) process.exit(1);
const response = await fetch(`${state.origin}/.well-known/t3/environment`, {
  signal: AbortSignal.timeout(5_000),
});
process.exit(response.ok ? 0 : 1);
JS
}

# Starts the server and waits until version $1 has answered twice, 5 s apart.
# systemd restarts a crashed server, so a new PID counts as a failed start.
start_server() {
  local version="$1" pid deadline answers=0
  if [[ "$(unit_property ActiveState)" != active ]]; then
    # The server prints a pairing code on every start, so only the owner may read this.
    [[ ! -f "$SERVER_LOG" ]] || mv -f -- "$SERVER_LOG" "$SERVER_LOG.1"
    (umask 077 && : >"$SERVER_LOG")
    systemctl --user reset-failed "$SERVER_UNIT" 2>/dev/null || true
    systemctl --user start "$SERVER_UNIT" || return 1
  fi
  pid="$(unit_property MainPID)"
  deadline=$((SECONDS + START_TIMEOUT))
  while ((SECONDS < deadline)); do
    if [[ "$(unit_property ActiveState)" != active || "$(unit_property MainPID)" != "$pid" ]]; then
      log "The server stopped during startup. Log: $SERVER_LOG"
      return 1
    fi
    if server_answers "$version" "$pid"; then
      answers=$((answers + 1))
      ((answers < 2)) || return 0
    fi
    sleep 5
  done
  log "The server was not ready after $START_TIMEOUT seconds. Log: $SERVER_LOG"
  return 1
}

finish_switch() {
  local version="${1:?}" path name node
  rm -f -- "${TRIAL_FILE:?}" "${FAILED_FILE:?}"
  rm -rf -- "${BACKUP_DIR:?}"
  # The release may bring a newer copy of this script, with newer units.
  install_script "$(release_dir "$version")/scripts/t3-fork.sh"
  bash "$ROOT/t3-fork.sh" __write-units
  # The database has moved on, so an older release is no longer a way back.
  for path in "$ROOT"/releases/*; do
    name="$(basename -- "$path")"
    [[ "$name" == "$version" ]] || rm -rf -- "${ROOT:?}/releases/${name:?}"
  done
  node="$(basename -- "$(readlink -- "$ROOT/current/.t3-fork-node")")"
  for path in "$ROOT"/node/*; do
    name="$(basename -- "$path")"
    [[ "$name" == "$node" ]] || rm -rf -- "${ROOT:?}/node/${name:?}"
  done
}

# Undoes the switch in TRIAL_FILE. Safe to repeat if it was interrupted.
roll_back() {
  local old="$1" new="$2"
  systemctl --user stop "$SERVER_UNIT"
  if [[ "$(current_version)" == "$new" && -f "$BACKUP_DIR/complete" ]]; then
    log "Restoring the database from before fork-v$new"
    copy_database restore "$new" || fail "could not restore the database. The backup is in $BACKUP_DIR"
  fi
  if [[ -z "$old" ]]; then
    rm -f -- "${ROOT:?}/current" "${TRIAL_FILE:?}"
    rm -rf -- "${BACKUP_DIR:?}"
    return
  fi
  use_version "$old"
  # On failure the backup stays, in case the old version cannot open the restored database.
  start_server "$old" ||
    fail "fork-v$old did not start again either. Backup, if one was made: $BACKUP_DIR"
  rm -f -- "${TRIAL_FILE:?}"
  rm -rf -- "${BACKUP_DIR:?}"
  log "Back on fork-v$old"
}

fail_switch() {
  local old="$1" new="$2"
  printf '%s\n' "$new" >"$FAILED_FILE"
  if [[ -f "$SERVER_LOG" ]]; then cp -p -- "$SERVER_LOG" "$ROOT/failed-start.log"; fi
  roll_back "$old" "$new"
  fail "fork-v$new did not start and was rolled back. Log: $ROOT/failed-start.log"
}

switch_to() {
  local new="$1" old
  old="$(current_version)"
  log "Switching to fork-v$new${old:+ from fork-v$old}"
  rm -rf -- "${BACKUP_DIR:?}"
  printf '%s\n%s\n' "$old" "$new" >"$TRIAL_FILE"
  systemctl --user stop "$SERVER_UNIT"
  if ! copy_database backup "$new"; then
    roll_back "$old" "$new"
    fail "could not back up the database, so nothing was changed"
  fi
  use_version "$new"
  start_server "$new" || fail_switch "$old" "$new"
  finish_switch "$new"
  log "Running fork-v$new on port $PORT"
}

# Settles a switch that a reboot or a stopped updater interrupted.
settle_interrupted_switch() {
  local old new
  [[ -f "$TRIAL_FILE" ]] || return 0
  { read -r old && read -r new; } <"$TRIAL_FILE" || fail "$TRIAL_FILE is damaged"
  log "Finishing the interrupted switch to fork-v$new"
  if [[ "$(current_version)" != "$new" ]]; then
    roll_back "$old" "$new"
  elif start_server "$new"; then
    finish_switch "$new"
  else
    fail_switch "$old" "$new"
  fi
}

take_lock() {
  exec 9>"$ROOT/lock"
  flock -n 9 || fail "another install or update is running. Log: $UPDATE_LOG"
}

# What the update unit runs.
run_update() {
  local current newest
  take_lock
  settle_interrupted_switch
  current="$(current_version)"
  [[ -n "$current" ]] || fail "no version is installed. Run $ROOT/t3-fork.sh install"
  newest="$(newest_version)" || fail "could not reach $REPOSITORY"
  if [[ -z "$newest" ]] || ! is_newer "$newest" "$current"; then
    log "fork-v$current is the newest release"
    return
  fi
  if [[ "$(cat "$FAILED_FILE" 2>/dev/null || true)" == "$newest" ]]; then
    log "Skipping fork-v$newest, which failed before. Retry with \`t3 update\`."
    return
  fi
  if [[ "$(unit_property ActiveState)" == inactive ]]; then
    log "The server is stopped, so fork-v$newest is not installed. Start it with \`t3 service start\`."
    return
  fi
  ensure_built "$newest"
  # A server that keeps crashing runs no agents, and an update may fix it.
  if [[ "$(unit_property ActiveState)" == active ]] && agents_running "$current"; then
    log "fork-v$newest is ready. An agent is running, so the next hourly check tries again."
    return
  fi
  switch_to "$newest"
}

# --- Setup -------------------------------------------------------------------

install_script() {
  [[ -f "$1" && ! "$1" -ef "$ROOT/t3-fork.sh" ]] || return 0
  # Renamed into place: bash is still reading the old file.
  install -m 755 -- "$1" "$ROOT/t3-fork.sh.new"
  mv -f -- "$ROOT/t3-fork.sh.new" "$ROOT/t3-fork.sh"
}

write_units() {
  mkdir -p "$UNIT_DIR"
  # Resource settings follow the service that upstream's bootService.ts writes.
  cat >"$UNIT_DIR/$SERVER_UNIT" <<UNIT
[Unit]
Description=T3 Code server (Bl4ckBl1zZ fork)
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
Type=simple
WorkingDirectory=%h
Environment=T3CODE_HOME=$(data_home)
ExecStart=$ROOT/current/.t3-fork-node/bin/node $ROOT/current/apps/server/dist/bin.mjs serve --lan --port $PORT
KillMode=mixed
OOMPolicy=continue
Restart=always
RestartSec=5
CPUWeight=1000
IOWeight=1000
MemoryLow=1536M
OOMScoreAdjust=100
StandardOutput=append:$SERVER_LOG
StandardError=append:$SERVER_LOG

[Install]
WantedBy=default.target
UNIT
  # The PATH of the installing shell, so the build finds git and cargo.
  cat >"$UNIT_DIR/$UPDATE_UNIT" <<UNIT
[Unit]
Description=Update the T3 Code server (Bl4ckBl1zZ fork)

[Service]
Type=oneshot
ExecStart=/usr/bin/env bash $ROOT/t3-fork.sh __run-update
Environment="PATH=${PATH//%/%%}"
Nice=10
CPUWeight=20
IOWeight=20
OOMScoreAdjust=500
StandardOutput=append:$UPDATE_LOG
StandardError=append:$UPDATE_LOG
UNIT
  cat >"$UNIT_DIR/$UPDATE_TIMER" <<UNIT
[Unit]
Description=Check for a new T3 Code release every hour (Bl4ckBl1zZ fork)

[Timer]
OnCalendar=hourly
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl --user daemon-reload
}

write_command() {
  mkdir -p "$(dirname -- "$COMMAND_PATH")"
  printf '#!/bin/sh\n%s\nexec bash "%s" __cli "$@"\n' "$COMMAND_MARKER" "$ROOT/t3-fork.sh" \
    >"$COMMAND_PATH.new"
  chmod 755 "$COMMAND_PATH.new"
  mv -f -- "$COMMAND_PATH.new" "$COMMAND_PATH"
}
owns_command() { grep -qsxF "$COMMAND_MARKER" "$COMMAND_PATH"; }

install_fork() {
  local tool newest on_path
  [[ "$(uname -s)" == Linux ]] || fail "this installer is for Linux"
  [[ $EUID -ne 0 ]] || fail "run this as the user who runs the agents, not as root"
  for tool in git curl tar sha256sum flock systemctl; do
    command -v "$tool" >/dev/null || fail "$tool is required"
  done
  [[ "$ROOT$HOME${T3CODE_HOME:-}" =~ ^[A-Za-z0-9_./@+-]+$ ]] ||
    fail "paths with spaces or special characters are not supported"
  [[ "${T3CODE_HOME:-/}" == /* ]] || fail "T3CODE_HOME must be an absolute path"
  systemctl --user show-environment >/dev/null 2>&1 ||
    fail "no systemd user session. Sign in over SSH or a console as this user (not with su), then retry"
  if systemctl --user cat t3code.service >/dev/null 2>&1; then
    fail "the official T3 Code service is installed. Remove it with \`t3 service uninstall\`, then retry. Your threads are kept"
  fi
  if [[ -e "$COMMAND_PATH" || -L "$COMMAND_PATH" ]] && ! owns_command; then
    fail "another t3 is at $COMMAND_PATH. Remove it, then retry"
  fi

  mkdir -p "$ROOT"
  chmod 700 "$ROOT"
  take_lock
  if [[ ! -f "$ROOT/data-home" ]]; then
    printf '%s' "${T3CODE_HOME:-$HOME/.t3}" >"$ROOT/data-home"
  fi
  install_script "$SELF"
  write_units
  settle_interrupted_switch

  if [[ -z "$(current_version)" ]]; then
    newest="$(newest_version)" || fail "could not reach $REPOSITORY"
    [[ -n "$newest" ]] || fail "no release found on $RELEASES_PAGE"
    ensure_built "$newest"
    switch_to "$newest"
  else
    start_server "$(current_version)" || fail "the installed server does not start"
    log "fork-v$(current_version) is already installed. Update it with \`t3 update\`."
  fi
  write_command
  systemctl --user enable --quiet "$SERVER_UNIT"
  systemctl --user enable --quiet --now "$UPDATE_TIMER"

  if [[ "$(loginctl show-user "$(id -un)" --property=Linger --value 2>/dev/null)" != yes ]] &&
    ! loginctl enable-linger 2>/dev/null; then
    printf '\nThe server stops when you sign out. To keep it running, run:\n  sudo loginctl enable-linger %s\n' "$(id -un)"
  fi
  on_path="$(command -v t3 || true)"
  if [[ -z "$on_path" ]]; then
    printf '\nAdd %s to your PATH to use the t3 command.\n' "$(dirname -- "$COMMAND_PATH")"
  elif [[ ! "$on_path" -ef "$COMMAND_PATH" ]]; then
    printf '\nAnother t3 at %s runs first. Remove it, or run %s.\n' "$on_path" "$COMMAND_PATH"
  fi
  printf '\nT3 Code is running on port %s.\n  t3 pair      connect a device on your network\n  t3 connect   connect your devices from anywhere\n' "$PORT"
}

uninstall_fork() {
  local data
  data="$(data_home)"
  # The updater first, so it cannot start the server again.
  systemctl --user disable --now "$UPDATE_TIMER" 2>/dev/null || true
  systemctl --user stop "$UPDATE_UNIT" 2>/dev/null || true
  if [[ -f "$TRIAL_FILE" ]]; then
    fail "an update was interrupted. Run $ROOT/t3-fork.sh install to settle it, then uninstall"
  fi
  systemctl --user disable --now "$SERVER_UNIT" 2>/dev/null || true
  rm -f -- "${UNIT_DIR:?}/${SERVER_UNIT:?}" "${UNIT_DIR:?}/${UPDATE_UNIT:?}" "${UNIT_DIR:?}/${UPDATE_TIMER:?}"
  systemctl --user daemon-reload
  if owns_command; then rm -f -- "${COMMAND_PATH:?}"; fi
  rm -rf -- "${ROOT:?}"
  printf 'Removed T3 Code. Your projects and threads are still in %s.\n' "$data"
}

# The update runs in its own unit: started from a T3 Code terminal, it would
# otherwise die with the server it restarts.
request_update() {
  local tail_pid status=0
  [[ -L "$ROOT/current" ]] || fail "T3 Code is not installed. Run $SELF install"
  rm -f -- "${FAILED_FILE:?}"
  touch "$UPDATE_LOG"
  tail -n 0 -F "$UPDATE_LOG" 2>/dev/null &
  tail_pid=$!
  systemctl --user start "$UPDATE_UNIT" || status=$?
  sleep 1
  kill "$tail_pid" 2>/dev/null || true
  return "$status"
}

# --- The t3 command ----------------------------------------------------------

refuse() { fail "\`t3 $1\` would install official T3 Code, not this fork. $2"; }

run_cli() {
  local arg skip=false for_request=false help=false words=() link_args=()
  for arg in "$@"; do
    if "$skip"; then
      skip=false
      continue
    fi
    case "$arg" in
      --for | --for=*) for_request=true ;;
      -h | --help) help=true ;;
      # Flags whose value is the next word.
      --mode | --port | --host | --base-dir | --dev-url | --bootstrap-fd | --tailscale-serve-port | --log-level) skip=true ;;
      -*) ;;
      *) words+=("$arg") ;;
    esac
  done

  case "${words[0]:-}" in
    up) refuse up "The server already runs in the background with local network access. Use \`t3 pair\` or \`t3 connect\`." ;;
    install) refuse install "This command is already installed." ;;
    uninstall) fail "to remove this fork, run $ROOT/t3-fork.sh uninstall" ;;
    update)
      request_update
      return
      ;;
    service)
      case "${words[1]:-}" in
        start | stop | restart | status)
          exec systemctl --user "${words[1]}" "$SERVER_UNIT"
          ;;
        install | update) refuse "service ${words[1]}" "The service is already installed. Update it with \`t3 update\`." ;;
        *) fail "use \`t3 service start\`, \`stop\`, \`restart\` or \`status\`" ;;
      esac
      ;;
    connect)
      # Plain `t3 connect` is `t3 up --connect`, and `--for` also installs the official service.
      if "$for_request"; then
        refuse "connect --for" "Use \`t3 connect\` and sign in from any device."
      fi
      if [[ ${#words[@]} -eq 1 ]] && ! "$help"; then
        for arg in "$@"; do
          link_args+=("$arg")
          [[ "$arg" != connect ]] || link_args+=(link)
        done
        set -- "${link_args[@]}"
      fi
      ;;
  esac
  [[ -L "$ROOT/current" ]] || fail "T3 Code is not installed. Run $ROOT/t3-fork.sh install"
  T3CODE_HOME="${T3CODE_HOME:-$(data_home)}"
  export T3CODE_HOME
  exec "$ROOT/current/.t3-fork-node/bin/node" "$ROOT/current/apps/server/dist/bin.mjs" "$@"
}

case "${1:-}" in
  install) install_fork ;;
  update) request_update ;;
  uninstall) uninstall_fork ;;
  __cli)
    shift
    run_cli "$@"
    ;;
  __build) build_checkout "$2" "$3" ;;
  __write-units) write_units ;;
  __run-update) run_update ;;
  *)
    printf 'Usage: t3-fork.sh install | update | uninstall\n' >&2
    exit 2
    ;;
esac
