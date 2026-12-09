#!/usr/bin/env bash
# Cài skill mindex-tree bằng cách copy thư mục skills/mindex-tree.
# Dùng: ./install.sh <agent> [--global]   (mặc định: cài vào dự án hiện tại)
# agent: claude | codex | cursor | gemini | antigravity | copilot | windsurf | opencode | cline | universal
# "universal" = .agents/skills (chuẩn chung: Codex, Cursor, Gemini CLI, Antigravity, Copilot, Cline, OpenCode, Amp…)
# Đường dẫn theo bảng của vercel-labs/skills (docs/agents.md); công cụ có thể đổi → xem README.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)/skills/mindex-tree"
AGENT="${1:-}"; SCOPE="${2:-project}"
[ "$SCOPE" = "--global" ] && SCOPE=global
case "$AGENT:$SCOPE" in
  claude:project)      DEST=".claude/skills" ;;
  claude:global)       DEST="$HOME/.claude/skills" ;;
  codex:project|cursor:project|gemini:project|antigravity:project|copilot:project|cline:project|opencode:project|universal:project) DEST=".agents/skills" ;;
  codex:global|cline:global|universal:global) DEST="$HOME/.agents/skills" ;;
  cursor:global)       DEST="$HOME/.cursor/skills" ;;
  gemini:global)       DEST="$HOME/.gemini/skills" ;;
  antigravity:global)  DEST="$HOME/.gemini/config/skills" ;;
  copilot:global)      DEST="$HOME/.copilot/skills" ;;
  windsurf:project)    DEST=".windsurf/skills" ;;
  windsurf:global)     DEST="$HOME/.codeium/windsurf/skills" ;;
  opencode:global)     DEST="$HOME/.config/opencode/skills" ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
mkdir -p "$DEST" && rm -rf "$DEST/mindex-tree" && cp -r "$SRC" "$DEST/mindex-tree"
echo "✔ Đã cài vào $DEST/mindex-tree"
