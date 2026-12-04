#!/usr/bin/env bash
# chai-book-blog 一键部署脚本
# 用法: ./deploy.sh [--env API_TOKEN]
# 流程: 重新生成书籍数据 -> Astro 构建 -> Wrangler 部署到 Cloudflare Pages
set -e
cd "$(dirname "$0")"

echo "① 重新生成书籍数据(扫描 books 目录)..."
node scripts/build-books-data.mjs

echo "② Astro 构建..."
npm run build

echo "③ 部署到 Cloudflare Pages..."
# token 来源优先级: 环境变量 > 命令行 > .cf-token 文件(建议 chmod 600)
if [ -z "${CLOUDFLARE_API_TOKEN:-}" ] && [ -f ".cf-token" ]; then
  export CLOUDFLARE_API_TOKEN="$(cat .cf-token)"
fi
if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
  echo "❌ 未找到 Cloudflare token。请执行: export CLOUDFLARE_API_TOKEN=xxx 或 ./deploy.sh --env xxx"
  exit 1
fi

npx wrangler pages deploy dist --project-name chai-book-blog --branch=master --commit-dirty=true

echo "✅ 部署完成: https://chai-book-blog.pages.dev/"
