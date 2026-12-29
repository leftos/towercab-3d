#!/bin/sh
# Runs one whole-project check of a push, given as this script's arguments, and lets the push of a backup branch through
# unchecked: its code is checked when it is pushed on the default branch or a feat/ branch. Copy it to tools/hooks/ and name
# it in the entry of each pre-push check (prek.toml), such as: sh tools/hooks/push-check.sh pnpm typecheck
#
# prek sets PRE_COMMIT_REMOTE_BRANCH to the full ref; without one (a run by hand) the check runs. A push naming several
# branches is judged by the first that prek reads, so push the default branch on its own.
case ${PRE_COMMIT_REMOTE_BRANCH:-} in
    refs/heads/main | refs/heads/master | refs/heads/feat/*) ;;
    refs/heads/*)
        echo "push-check: skipped, $PRE_COMMIT_REMOTE_BRANCH is a backup branch"
        exit 0
        ;;
esac
exec "$@"
