#!/bin/sh
set -eu

cd "$(git rev-parse --show-toplevel)"
for path in .env .env.local docs/assignment-brief.pdf; do
  if ! git check-ignore -q "$path"; then
    echo "Public release blocked. Git must ignore $path." >&2
    exit 1
  fi
done

paths=$(git ls-files && git log --all --format= --name-only --no-renames)
forbidden=$(printf '%s\n' "$paths" | awk '
  /(^|\/)\.env($|[. -])/ && $0 !~ /(^|\/)\.env\.example$/ {print}
  tolower($0) ~ /(^|\/)(assignment-brief|ai end term)\.pdf$/ {print}
' | sort -u)
if [ -n "$forbidden" ]; then
  echo "Public release blocked. A private attachment or environment file is tracked or exists in history." >&2
  exit 1
fi

scanner=${GITLEAKS_BIN:-gitleaks}
if ! command -v "$scanner" >/dev/null 2>&1; then
  echo "Install Gitleaks or set GITLEAKS_BIN to its executable before pushing." >&2
  exit 1
fi
"$scanner" git --redact=100 --log-opts=--all .
git log --all --format=%B | "$scanner" stdin --redact=100
"$scanner" git --staged --redact=100 .
