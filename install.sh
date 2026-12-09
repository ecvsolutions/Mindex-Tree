#!/usr/bin/env bash
# Cài skill mindex-tree cho nhiều AI agent bằng cách copy thư mục skills/mindex-tree.
# Dùng: ./install.sh <claude|codex|antigravity|gemini|copilot> [--global]
#   mặc định cài vào dự án hiện tại (cwd); --global cài cho cả máy.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)/skills/mindex-tree"
AGENT="${1:-}"; SCOPE="${2:-project}"
[ "$SCOPE" = "--global" ] && SCOPE=global
case "$AGENT:$SCOPE" in
  claude:project)      DEST=".claude/skills" ;;
  claude:global)       DEST="$HOME/.claude/skills" ;;
  codex:project)       DEST=".agents/skills" ;;
  codex:global)        DEST="$HOME/.agents/skills" ;;
  antigravity:project) DEST=".agent/skills" ;;
  antigravity:global)  DEST="$HOME/.gemini/antigravity/skills" ;;
  gemini:project)      DEST=".gemini/skills" ;;
  gemini:global)       DEST="$HOME/.gemini/skills" ;;
  copilot:project)     DEST=".github/skills" ;;
  copilot:global)      DEST="$HOME/.copilot/skills" ;;
  *) echo "Dùng: $0 <claude|codex|antigravity|gemini|copilot> [--global]"; exit 1 ;;
esac
mkdir -p "$DEST" && rm -rf "$DEST/mindex-tree" && cp -r "$SRC" "$DEST/mindex-tree"
echo "✔ Đã cài vào $DEST/mindex-tree"
