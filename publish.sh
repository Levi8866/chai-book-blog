#!/usr/bin/env bash
# 拆书发布工作流快捷入口
# 用法:
#   ./publish.sh <book-slug>   生成某一本(从本地 books/<slug>)
#   ./publish.sh --recent      生成最近拆的 3 本
#   ./publish.sh --all         生成全部已拆书
#   ./publish.sh --list        列出可发布的书(slug)
# 产物: dist/publish/<slug>/{wechat,zhihu,toutiao,xhs}.md
set -e
cd "$(dirname "$0")"

BOOKS_DIR="${HOME}/.openclaw/workspace/books"

case "$1" in
  --list)
    echo "可发布的书（slug）："
    for d in "$BOOKS_DIR"/*/; do
      [ -d "$d" ] || continue
      slug=$(basename "$d")
      title=$(grep -m1 '^# ' "$d"*formatted.md "$d"LIGHT_notes.md "$d"*.md 2>/dev/null | head -1 | sed 's/^# //')
      printf "  %-28s %s\n" "$slug" "${title}"
    done
    ;;
  --recent|--all)
    node scripts/publish-drafts.mjs "$1"
    ;;
  -*|"")
    echo "💡 用法: ./publish.sh <book-slug> | --recent | --all | --list"
    exit 1
    ;;
  *)
    node scripts/publish-drafts.mjs "$1"
    ;;
esac

echo ""
echo "✅ 草稿输出目录: dist/publish/"
