#!/usr/bin/env bash
# Push a workflow's new commit to main. Another workflow or a merged PR can land between the pull and the push,
# and GitHub then rejects the push, so take in the new commits and try again a few times.
# A real conflict (both sides changed the same lines) stops the run at once, since trying again can't fix it.
set -euo pipefail

tries=6
for i in $(seq "$tries"); do
  if ! git pull --rebase --autostash origin main; then
    if [ -d "$(git rev-parse --git-path rebase-merge)" ] || [ -d "$(git rev-parse --git-path rebase-apply)" ]; then
      git rebase --abort
      echo "::error::main changed the same lines as this run. Start a new run from the latest main."
      exit 1
    fi
  elif git push origin HEAD:main; then
    exit 0
  fi
  if [ "$i" -lt "$tries" ]; then
    echo "Push $i of $tries didn't go through. Trying again."
    sleep $((i * 2 + RANDOM % 3))
  fi
done
echo "::error::Couldn't push to main after $tries tries."
exit 1
