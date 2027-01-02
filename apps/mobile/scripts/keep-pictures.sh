#!/usr/bin/env bash
# keep-pictures.sh <folder> <branch>: puts the pictures of a run onto a branch that shares nothing with the code. Wants TOKEN.
set -euo pipefail
[ -d "$1" ] || { echo "No pictures"; exit 0; }
cd "$1"
for log in stage.log serve.log; do
  [ -f "${RUNNER_TEMP:-/tmp}/$log" ] && tail -n 400 "${RUNNER_TEMP:-/tmp}/$log" > "$log"
done
if command -v sips > /dev/null; then
  find . -name '*.png' -exec sips --resampleHeight 1400 -s format jpeg -s formatOptions 75 {} --out {}.jpg \; > /dev/null
  find . -name '*.png' -delete
elif command -v convert > /dev/null; then
  find . -name '*.png' -exec convert {} -quality 78 {}.jpg \;
  find . -name '*.png' -delete
fi
git init -q -b kept
git add -A
git -c user.name="Native" -c user.email="native@localhost" commit -q -m "Pictures of $2"
git push -q -f "https://x-access-token:${TOKEN}@github.com/${GITHUB_REPOSITORY}" "HEAD:refs/heads/$2"
echo "They are on the branch $2."
