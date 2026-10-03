#!/usr/bin/env bash
# 拆书发布+部署一体化脚本（A方案：从 agentTurn 剥出的独立发布步骤）
#
# 职责：拆书归档完成后，独立执行「博客构建部署 + 生成4平台发布草稿 + 线上校验」
# 设计目的：把重 exec 从 flash 的单个 agentTurn 里剥出，降低单次运行负载与超时风险
#
# 用法：
#   ./publish-and-deploy.sh <book-slug>    # 只发布指定本书（新拆的这本）
#   ./publish-and-deploy.sh --recent       # 发布最近3本 + 全量构建部署
#   ./publish-and-deploy.sh --all          # 发布全部 + 全量构建部署
#   ./publish-and-deploy.sh --deploy-only  # 只重新构建+部署（不发草稿）
set -e
cd "$(dirname "$0")"
LOG=/root/.openclaw/logs/publish-deploy.log
mkdir -p "$(dirname "$LOG")"
ts() { date '+%Y-%m-%d %H:%M:%S'; }

# 并发保护：多本书同时发布时会互相覆盖 dist/ 输出目录（2026-09-27 实测《资本论》与《国富论》互踩）
# 用 flock 串行化构建+部署段，后到者等待，避免交叉污染
LOCK=/tmp/chai-book-blog-deploy.lock
exec 9>"$LOCK"
if ! flock -w 900 9; then
  echo "[$(ts)] ❌ 等待部署锁超时(900s)，另有发布任务长时间占用" >&2
  exit 1
fi
echo "[$(ts)] 🔒 已获得部署锁" >&2

echo "[$(ts)] ===== publish-and-deploy.sh 启动: $1 =====" >&2

run() {
  echo "[$(ts)] ▶ $*" >&2
  if "$@"; then
    echo "[$(ts)] ✅ OK: $*" >&2
  else
    code=$?
    echo "[$(ts)] ❌ 失败: $* (exit=$code)" >&2
    echo "ERROR_WRAPPER: 命令失败 $*" >&2
    python3 "$MONITOR" publish_check "$code" "$SLUG" >&2 2>/dev/null
    return 1
  fi
}

MODE="${1:---deploy-only}"
SLUG=""
MONITOR="/root/.openclaw/scripts/blog-publish-monitor.py"

case "$MODE" in
  */*) SLUG="$MODE"; MODE="single" ;;
esac
# 统一使用裸 slug（去掉可能带的 books/ 前缀），供 publish/tts/COVER 复用
SLUG="${SLUG#books/}"

# 只有拿到有效 slug 或 --recent/--all 时才生成草稿；否则仅部署
NEED_DRAFT="no"
case "$MODE" in
  single) NEED_DRAFT="yes" ;;
  --recent|--all) NEED_DRAFT="yes" ;;
esac

# ① 重新生成书籍数据（扫描 books 目录，新书自动入列）+ 抽取可复用思维模型
run node scripts/build-books-data.mjs
run node scripts/extract-knowledge.mjs

# ② TTS 语音合成——必须在 build 之前，页面构建时检测 public/tts/<slug>/ 决定是否渲染播放器
if [ -n "$SLUG" ]; then
  run node scripts/tts-generate.mjs --book="$SLUG"
fi

# ③ Astro 构建（build 会清空 dist/，故草稿必须放在 build 之后生成）
run npm run build

# ②b 生成发布草稿（若需要）——必须在 build 后，否则 dist/publish 被清掉
if [ "$NEED_DRAFT" = "yes" ]; then
  case "$MODE" in
    single)
      run ./publish.sh "$SLUG"
      ;;
    --recent) run ./publish.sh --recent ;;
    --all) run ./publish.sh --all ;;
  esac
else
  echo "[$(ts)] 跳过草稿生成（--deploy-only）" >&2
fi

# ④ 部署到 Cloudflare Pages（token 来自 .cf-token）
export CLOUDFLARE_API_TOKEN="$(cat .cf-token)"
run npx wrangler pages deploy dist --project-name chai-book-blog --commit-dirty=true

# ⑤ 线上校验
COVER="$([ "$NEED_DRAFT" = "yes" ] && [ -n "$SLUG" ] && echo "books/$SLUG/" || echo "")"
HTTP=$(curl -s -o /dev/null -w "%{http_code}" --max-time 20 "https://chai-book-blog.pages.dev/$COVER")
echo "[$(ts)] 线上校验 $COVER -> HTTP $HTTP" >&2
[ "$HTTP" = "200" ] && echo "ONLINE_OK" >&2 || { echo "⚠️ 线上返回 $HTTP（可能仍需CDN传播，稍后再查）" >&2; }

echo "[$(ts)] ✅ 发布+部署完成" >&2
echo "DONE"
