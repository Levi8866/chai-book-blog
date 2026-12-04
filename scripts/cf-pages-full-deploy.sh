#!/usr/bin/env bash
# 全量部署驱动：分片哈希（每片 100 文件，绕开 exec 内存上限）+ 单次上传建部署。
#
# 为什么需要这个驱动（2026-11-18）：
#   blake3 全量哈希 724 文件会让 Node RSS 涨到 200MB+，而本机 exec 上限只有约 300MB，
#   宿主会直接 SIGKILL。拆成每片 100 文件后单片 RSS 约 100MB，稳定通过。
#   哈希产物写到 MANIFEST，随后用 --reuse-manifest 一次性上传 + 建部署。
#
# 用法：bash scripts/cf-pages-full-deploy.sh [dist 目录]
set -euo pipefail
cd "$(dirname "$0")/.."
DIST="${1:-dist}"
MAN="${MAN_OUT:-/tmp/cf-full-manifest.json}"
CHUNK="${CHUNK:-40}"
TOTAL=$(find "$DIST" -type f | wc -l)
echo "[$(date +%H:%M:%S)] 全量部署：$DIST 共 $TOTAL 个文件，分片 $CHUNK"

rm -f "$MAN"
first=1
for ((i=0; i<TOTAL; i+=CHUNK)); do
  if [ "$first" = "1" ]; then
    node --max-old-space-size=150 scripts/cf-pages-upload.mjs --dist "$DIST" \
      --hash-chunk "$i" --hash-count "$CHUNK" --manifest-out "$MAN"
    first=0
  else
    node --max-old-space-size=150 scripts/cf-pages-upload.mjs --dist "$DIST" \
      --hash-chunk "$i" --hash-count "$CHUNK" --manifest-in "$MAN" --manifest-out "$MAN.tmp" \
      && mv "$MAN.tmp" "$MAN"
  fi
  echo "[$(date +%H:%M:%S)] 哈希进度 $(( i < TOTAL ? i+CHUNK : TOTAL ))/$TOTAL"
done

echo "[$(date +%H:%M:%S)] 哈希完成 -> $MAN，开始上传并建部署"
node --max-old-space-size=150 scripts/cf-pages-upload.mjs --dist "$DIST" \
  --reuse-manifest "$MAN" --max-batch-mb "${MAX_BATCH_MB:-2}"
