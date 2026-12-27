#!/bin/bash
# Build the demo and make it the whole of the gh-pages branch, which GitHub Pages serves.
# The branch is always one commit. It is only ever written by this script.
set -euo pipefail
cd "$(dirname "$0")"
./build-site.sh
export GIT_INDEX_FILE="$PWD/.git/site-index"; rm -f "$GIT_INDEX_FILE"
git --work-tree=site add -A -f .
commit=$(git commit-tree "$(git write-tree)" -m "Demo built from $(git rev-parse --short HEAD)")
rm -f "$GIT_INDEX_FILE"
git push --force origin "$commit:refs/heads/gh-pages"
