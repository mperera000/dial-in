#!/bin/zsh
# Creates the shared secret Vapi sends to our webhooks (x-tool-secret header).
# Keeps an existing secret so the assistant and Vercel stay in sync. Never prints it.
file="$HOME/.dialin-tool-secret"
if [ -s "$file" ]; then
  echo "✅ Tool secret already exists ($file). Delete it first to rotate."
  exit 0
fi
openssl rand -hex 32 | tr -d '\n' > "$file" && chmod 600 "$file"
echo "✅ Tool secret created at $file."
