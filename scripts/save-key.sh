#!/bin/zsh
# Saves one Dial In key from a hidden prompt (paste with Cmd+V, then Enter),
# then checks it with the service. Never prints the key.
# Usage: save-key.sh vapi-private | vapi-public | supabase-url | supabase-secret
# Save supabase-url before supabase-secret: the secret is checked against that project.
name="$1"
case "$name" in
  vapi-private|vapi-public|supabase-url|supabase-secret) ;;
  *) echo "Usage: save-key.sh vapi-private|vapi-public|supabase-url|supabase-secret"; exit 1 ;;
esac
file="$HOME/.dialin-$name-key"
read -rs "key?Paste your $name, then press Enter: "
echo
# Strip bracketed-paste markers, then anything that can't be part of the value.
key="${key//$'\e'\[200~/}"
key="${key//$'\e'\[201~/}"
if [ "$name" = "supabase-url" ]; then
  key="${key//[^A-Za-z0-9.:\/-]/}"
  key="${key%/}"
else
  key="${key//[^A-Za-z0-9._-]/}"
fi
if [ -z "$key" ]; then echo "Nothing pasted. Try again."; exit 1; fi
print -rn -- "$key" > "$file" && chmod 600 "$file"

case "$name" in
  vapi-private) code=$(curl -s -o /dev/null -w "%{http_code}" "https://api.vapi.ai/assistant?limit=1" -H "Authorization: Bearer $key") ;;
  vapi-public)  [[ "$key" =~ ^[0-9a-fA-F-]{36}$ ]] && code=200 || code="not a Vapi public key format" ;;
  supabase-url) [[ "$key" =~ ^https://[a-z0-9]+\.supabase\.co$ ]] && code=200 || code="expected https://<project>.supabase.co" ;;
  supabase-secret)
    url_file="$HOME/.dialin-supabase-url-key"
    if [ ! -s "$url_file" ]; then code="save supabase-url first"; else
      url=$(cat "$url_file")
      code=$(curl -s -o /dev/null -w "%{http_code}" "$url/rest/v1/call_scorecards?select=call_id&limit=1" -H "apikey: $key" -H "Authorization: Bearer $key")
      # 404 means the key works but schema.sql hasn't been run yet.
      [ "$code" = "404" ] && code=200 && echo "(Key works. Run supabase/schema.sql next.)"
    fi ;;
esac

if [ "$code" = "200" ]; then
  echo "✅ $name saved and working."
else
  echo "❌ $name saved but rejected ($code). Copy it again from the dashboard and rerun."
fi
