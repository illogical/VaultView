#!/bin/sh
# Container-only git settings, written to the container user's global
# gitconfig. They never touch the vault repo's own .git/config.
set -e

VAULT_ROOT="${VAULT_ROOT:-/vault}"

# The bind-mounted vault is owned by a different UID than the container
# user; without this git refuses to operate ("dubious ownership").
git config --global --add safe.directory "$VAULT_ROOT"

# Windows-host bind mounts report every file as mode 0777, and the vault is
# checked out on Windows with CRLF line endings (core.autocrlf=true there).
# Match both so `git status` inside the container agrees with the host.
git config --global core.fileMode false
git config --global core.autocrlf "${GIT_AUTOCRLF:-true}"

# The vault's index is written by Windows git, which stores inode/uid/dev as
# 0. Inside the container lstat reports real values, so every tracked file
# looked stat-dirty and was re-read on each `git status` (the server's status
# is read-only, so the refreshed index is never written back). Comparing only
# whole-second mtime and size cut status from ~2.7 s to ~1.5 s
# (docs/features/2026-12-22-fast-tree-and-hidden-entries.md). Trade-off: a
# same-second, same-size edit is missed until the file changes again.
git config --global core.checkStat minimal
git config --global core.trustctime false

# A global setting loses to the vault's own .git/config. A checkout made by
# Windows git has `filemode = true` there, so every tracked file would show as
# modified (436 of 436 in a scratch-copy test). Environment config outranks the
# repo's local config and writes nothing to disk, so it is set here as well.
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0=core.fileMode
export GIT_CONFIG_VALUE_0=false

exec "$@"
