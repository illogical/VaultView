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

exec "$@"
