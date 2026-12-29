#!/usr/bin/env bash
# メモの地図(memo/map)の画面の検査。架空の行だけの頁を一時に作り、WebKit と Chromium で動かして確かめる。
#
#   bash apps/web/src/app/memo/map/test/screen.sh [screen-check.mjs の引数]
#   例: … screen.sh --only S3 --engine webkit      … screen.sh --shots /tmp/shots      … screen.sh --measure
#
# - 頁(apps/web/src/app/(app)/zz-memo-map/)は、ここが作って、終わりと中断で必ず消す。repo に残さない。
# - 秘密を 1 つも使わない。下の env はすべて偽の値。地図は、台本が要求から鍵を外した本物の Google の地図(framework-traps.md)で、
#   maps.googleapis.com と maps.gstatic.com につながる機械で走らせる。店名の要求と位置は、台本が答える。
# - 先に `pnpm install --frozen-lockfile` を済ませておく。WebKit の配布元は cdn.playwright.dev。
set -uo pipefail
root="$(cd "$(dirname "$0")/../../../../../../.." && pwd)"
cd "$root" || exit 1
page="apps/web/src/app/(app)/zz-memo-map"
if [ -e "$page" ]; then echo "$page が既に在る。ほかの検査が動いているか、前の残り。確かめてから消す"; exit 1; fi
if [ -e apps/web/.next/dev/lock ]; then echo "apps/web で next dev が動いている。止めてからやり直す"; exit 1; fi
port="$(node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
log="$(mktemp)"
server=""
cleanup() {
  if [ -n "$server" ]; then
    kill -- "-$server" 2>/dev/null
    for _ in $(seq 1 50); do kill -0 -- "-$server" 2>/dev/null || break; sleep 0.1; done
    kill -9 -- "-$server" 2>/dev/null
  fi
  rm -f "$page/page.tsx"
  rmdir "$page" 2>/dev/null
  # next dev が書いた型の一覧は、消えた頁を指したまま残り、typecheck を落とす。
  rm -rf apps/web/.next/dev/types
  rm -f "$log"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

export NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=fake
export NEXT_PUBLIC_APP_URL=http://localhost:$port
export NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=fake
export NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID=DEMO_MAP_ID
export NEXT_PUBLIC_FIREBASE_API_KEY=fake
export NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=fake
export NEXT_PUBLIC_FIREBASE_PROJECT_ID=fake
export SUPABASE_SECRET_KEY=fake
export GOOGLE_PLACES_API_KEY=fake
export SESSION_ENCRYPTION_KEYS="k1:$(head -c32 /dev/zero | base64)"

pnpm --filter @harema/line-metrics exec playwright install --with-deps chromium webkit > "$log" 2>&1 || { tail -n 20 "$log"; exit 1; }

mkdir "$page"
cat > "$page/page.tsx" <<'PAGE'
import { MemoMapFixture } from '@/app/memo/map/test/fixture'

export default async function Page({ searchParams }: { searchParams: Promise<{ rows?: string; off?: string }> }) {
  const { rows = 'A', off } = await searchParams
  return <MemoMapFixture rows={rows} off={off !== undefined} />
}
PAGE
setsid pnpm --dir apps/web exec next dev -p "$port" > "$log" 2>&1 &
server=$!
ok=false
for _ in $(seq 1 90); do curl -sf -o /dev/null "http://localhost:$port/zz-memo-map" && { ok=true; break; }; sleep 1; done
if [ "$ok" != true ]; then echo "next dev が応答しない"; tail -n 40 "$log"; exit 1; fi

node --import "$root/apps/web/src/lib/mobile-api/test/register-ts-resolve.mjs" "$root/apps/web/src/app/memo/map/test/screen-check.mjs" --base-url "http://localhost:$port" "$@"
rc=$?
if [ "$rc" != 0 ]; then echo "--- next dev の終わりの 20 行"; tail -n 20 "$log"; fi
exit "$rc"
