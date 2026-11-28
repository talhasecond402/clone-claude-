#!/usr/bin/env bash
set -euo pipefail

# Helper script to create a GitHub repository and push Verdant Desktop
# Usage:
#   GITHUB_TOKEN=ghp_yourtoken ./scripts/push-to-github.sh verdant-claude-desktop public
# Or if you already created an empty repo on github.com:
#   git remote add origin https://github.com/YOUR_USER/verdant-claude-desktop.git
#   git push -u origin main

REPO_NAME="${1:-verdant-claude-desktop}"
VISIBILITY="${2:-private}"

if [ -z "${GITHUB_TOKEN:-}" ]; then
  echo "Error: Set GITHUB_TOKEN (Personal Access Token with 'repo' scope) first."
  echo "Example: GITHUB_TOKEN=ghp_xxx ./scripts/push-to-github.sh ${REPO_NAME} ${VISIBILITY}"
  exit 1
fi

PRIVATE_FLAG="true"
if [ "$VISIBILITY" = "public" ]; then
  PRIVATE_FLAG="false"
fi

echo "Creating GitHub repository '${REPO_NAME}' (private=${PRIVATE_FLAG})..."
RESPONSE=$(curl -sS -X POST https://api.github.com/user/repos \
  -H "Authorization: Bearer ${GITHUB_TOKEN}" \
  -H "Accept: application/vnd.github+json" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  -d "{\"name\":\"${REPO_NAME}\",\"description\":\"Verdant — Emerald Claude Desktop Max Clone with Cowork, Claude Code, Multi-Agent Live Inspector, FreeLLMAPI Gateway & REA MCP\",\"private\":${PRIVATE_FLAG}}")

CLONE_URL=$(node -e "const d = JSON.parse(process.argv[1]); if (!d.clone_url) { console.error(d.message || d); process.exit(1); } console.log(d.clone_url);" "$RESPONSE")
HTML_URL=$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.html_url);" "$RESPONSE")

AUTH_URL="${CLONE_URL/https:\/\//https:\/\/x-access-token:${GITHUB_TOKEN}@}"
git branch -M main
git push -u "$AUTH_URL" main
git remote remove origin 2>/dev/null || true
git remote add origin "$CLONE_URL"

echo "Done! Repository live at: ${HTML_URL}"
