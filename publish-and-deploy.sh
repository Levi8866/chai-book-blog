#!/usr/bin/env bash
# 2026-11-21 Vex: 1.9G 主机上 Astro build 与 gateway 抢内存会被 OOM 杀（日志停在 Building static entrypoints）。显式限堆。
# 2026-11-26 实测：exec 宿主内存限额约 492MiB，640 堆的 astro build 起步即被 SIGKILL（11-24 起连续 3 天发布全灭）。
# 440 堆 + 直调 astro（跳过 npm 包装层）实测 138 页 7.6s 构建成功。勿回调 640。
export NODE_OPTIONS=" --max-old-space-size=440"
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
# 2026-11-26: 直调 astro.js，省掉 npm 包装层 ~60-100MB，降低撞 exec 内存限额风险
run node ./node_modules/astro/astro.js build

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

# ④ 部署到 Cloudflare Pages（直传 API，替代 wrangler）
# 为什么不用 wrangler（2026-11-18 实测）：本机 1.9G 内存、gateway 常驻 ~1.1G，
# `wrangler pages deploy` 各形式均被宿主内存上限杀死（467–581 MiB 即挂），
# 且 --api-token 参数不被当前版本接受。改用 scripts/cf-pages-upload.mjs：
# 先上传全部资源（服务端按 hash 去重，未变化的文件秒过）→ 再创建部署。
if [ "${SKIP_UPLOAD:-0}" = "1" ]; then
  echo "[$(ts)] ⏭ 跳过上传（SKIP_UPLOAD=1），直接用现有 manifest 建部署" >&2
  run node scripts/cf-pages-upload.mjs --dist dist --project chai-book-blog --branch master --manifest-only
else
  run node scripts/cf-pages-upload.mjs --dist dist --project chai-book-blog --branch master --max-batch-mb 8
fi

# ⑤ 线上校验
COVER="$([ "$NEED_DRAFT" = "yes" ] && [ -n "$SLUG" ] && echo "books/$SLUG/" || echo "")"
HTTP=$(curl -s -o /tmp/online-check-$$.html -w "%{http_code}" --max-time 20 "https://chai-book-blog.pages.dev/$COVER")
# 2026-11-26: 本站对任意未知 slug 返回 200+首页（软404，已用假 slug 实测），单看 HTTP 200 不能证明页面上线。
# 与首页内容比对：完全一致 = 软404 = 未上线。
SOFT404="no"
if [ -n "$COVER" ] && [ "$HTTP" = "200" ]; then
  curl -s --max-time 20 "https://chai-book-blog.pages.dev/" -o /tmp/online-home-$$.html
  if cmp -s /tmp/online-check-$$.html /tmp/online-home-$$.html; then SOFT404="yes"; fi
  rm -f /tmp/online-home-$$.html
fi
echo "[$(ts)] 线上校验 $COVER -> HTTP $HTTP soft404=$SOFT404" >&2
if [ "$HTTP" = "200" ] && [ "$SOFT404" = "no" ]; then
  echo "ONLINE_OK" >&2
else
  echo "⚠️ 线上校验未过（HTTP=$HTTP soft404=$SOFT404，可能CDN传播中或页面未上线，稍后再查）" >&2
fi
rm -f /tmp/online-check-$$.html

echo "[$(ts)] ✅ 发布+部署完成" >&2
echo "DONE"
