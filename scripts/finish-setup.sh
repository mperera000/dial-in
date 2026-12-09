#!/bin/zsh
# Deploys Dial In and wires up Vapi once the key files exist. Never prints a key.
# Usage: scripts/finish-setup.sh            (first run links the Vercel project "dial-in")
#        APP=https://your-domain scripts/finish-setup.sh   (to force the public URL)
set -e
cd "$(dirname "$0")/.."

need() { [ -s "$1" ] || { echo "Missing $1. Run: scripts/save-key.sh $2"; exit 1; }; }
need ~/.dialin-vapi-private-key vapi-private
need ~/.dialin-vapi-public-key vapi-public
[ -s ~/.dialin-tool-secret ] || scripts/make-tool-secret.sh
# No database in v1: Vapi keeps every call, search and scorecard (read them with scripts/metrics.mjs).
# Supabase is optional: if both keys are saved, searches and scorecards are also written there.
HAS_DB=""
[ -s ~/.dialin-supabase-url-key ] && [ -s ~/.dialin-supabase-secret-key ] && HAS_DB=1

echo "== Local checks"
npm test --silent | tail -1
node scripts/test-search.mjs | grep -E "Right page first|Gate"

echo "== Vercel project"
[ -f .vercel/project.json ] || vercel link --yes --project dial-in >/dev/null
setenv() { # name file
  vercel env rm "$1" production --yes >/dev/null 2>&1 || true
  tr -d '\n' < "$2" | vercel env add "$1" production >/dev/null 2>&1
  echo "set $1"
}
setenv VAPI_PUBLIC_KEY ~/.dialin-vapi-public-key
setenv VAPI_PRIVATE_KEY ~/.dialin-vapi-private-key
setenv TOOL_SECRET ~/.dialin-tool-secret
if [ -n "$HAS_DB" ]; then
  setenv SUPABASE_URL ~/.dialin-supabase-url-key
  setenv SUPABASE_SECRET_KEY ~/.dialin-supabase-secret-key
fi

echo "== First deploy (to get the public URL)"
out=$(vercel deploy --prod --yes 2>&1)
if [ -z "$APP" ]; then
  APP=$(print -r -- "$out" | grep -oE 'https://[a-z0-9.-]+\.vercel\.app' | grep -v -- '-[a-z0-9]\{9\}-' | head -1)
  [ -n "$APP" ] || APP=$(print -r -- "$out" | grep -oE 'https://[a-z0-9.-]+\.vercel\.app' | tail -1)
fi
echo "app: $APP"

echo "== Vapi scorecard and assistant"
node scripts/create-structured-output.mjs
node scripts/create-assistant.mjs "$APP"
setenv VAPI_ASSISTANT_ID ~/.dialin-assistant-id

echo "== Final deploy"
vercel deploy --prod --yes >/dev/null 2>&1 && echo "deployed $APP"

echo "== Live checks"
curl -s -o /dev/null -w "tools without secret: %{http_code} (want 401)\n" -X POST "$APP/api/vapi-tools" -H 'Content-Type: application/json' -d '{}'
curl -s -X POST "$APP/api/vapi-tools" -H 'Content-Type: application/json' -H "x-tool-secret: $(cat ~/.dialin-tool-secret)" \
  -d '{"message":{"type":"tool-calls","call":{"id":"smoke-test"},"toolCallList":[{"id":"c1","function":{"name":"find_setting","arguments":{"query":"focus mode"}}}]}}' \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s).results[0];const o=JSON.parse(r.result);console.log("live find_setting:",o.found?o.topic.title:"NOT FOUND","|",(o.topic?.menu_paths?.[0]||[]).join(" > "))})'
curl -s "$APP/api/search?q=animal%20eye%20autofocus" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);console.log("live search:",r.topic?.title,"| match",r.confidence)})'
curl -s "$APP/api/config" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s);console.log("config: publicKey",c.publicKey?"set":"MISSING","| assistantId",c.assistantId?"set":"MISSING")})'
echo "Open $APP and press Start talking."
